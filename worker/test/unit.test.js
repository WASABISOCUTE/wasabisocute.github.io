import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../src/index.js';
import {
    buildCorsHeaders,
    hashIp,
    timingSafeEqualString
} from '../src/security.js';
import {
    LIMITS,
    parsePositiveIntId,
    validateStatusPayload,
    validateSubmissionPayload
} from '../src/validation.js';

function createMockD1() {
    const submissions = [];
    const attempts = [];
    let nextSubId = 1;
    let nextAttId = 1;

    function prepare(sql) {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        let params = [];

        return {
            bind(...args) {
                params = args;
                return this;
            },
            async first() {
                if (normalized.startsWith('SELECT COUNT(*) AS count FROM submission_attempts')) {
                    const [ipHash, cutoff] = params;
                    const count = attempts.filter(
                        (a) => a.ip_hash === ipHash && a.created_at >= cutoff
                    ).length;
                    return { count };
                }
                if (normalized.startsWith('SELECT COUNT(*) AS count FROM submissions')) {
                    const filtered = filterSubmissions(normalized, params);
                    return { count: filtered.length };
                }
                if (normalized.includes('FROM submissions WHERE id = ?')) {
                    const [id] = params;
                    return submissions.find((s) => s.id === id) || null;
                }
                return null;
            },
            async all() {
                if (normalized.includes('FROM submissions')) {
                    const hasLimit = normalized.includes('LIMIT ? OFFSET ?');
                    const queryParams = hasLimit ? params.slice(0, -2) : params;
                    const filtered = filterSubmissions(normalized, queryParams);
                    filtered.sort((a, b) => b.id - a.id);
                    if (hasLimit) {
                        const limit = params[params.length - 2];
                        const offset = params[params.length - 1];
                        return { results: filtered.slice(offset, offset + limit) };
                    }
                    return { results: filtered };
                }
                return { results: [] };
            },
            async run() {
                if (normalized.startsWith('INSERT INTO submission_attempts')) {
                    attempts.push({
                        id: nextAttId++,
                        ip_hash: params[0],
                        created_at: Math.floor(Date.now() / 1000)
                    });
                    return { meta: { changes: 1, last_row_id: nextAttId - 1 } };
                }
                if (normalized.startsWith('DELETE FROM submission_attempts')) {
                    const cutoff = params[0];
                    let removed = 0;
                    for (let i = attempts.length - 1; i >= 0; i--) {
                        if (attempts[i].created_at < cutoff) {
                            attempts.splice(i, 1);
                            removed++;
                        }
                    }
                    return { meta: { changes: removed } };
                }
                if (normalized.startsWith('INSERT INTO submissions')) {
                    const [game_name, uid, name, message] = params;
                    const id = nextSubId++;
                    submissions.push({
                        id,
                        game_name,
                        uid,
                        name,
                        message,
                        created_at: new Date().toISOString().replace('T', ' ').slice(0, 19),
                        status: 'unread'
                    });
                    return { meta: { changes: 1, last_row_id: id } };
                }
                if (normalized.startsWith('UPDATE submissions SET status = ? WHERE id = ?')) {
                    const [status, id] = params;
                    const row = submissions.find((s) => s.id === id);
                    if (!row) return { meta: { changes: 0 } };
                    row.status = status;
                    return { meta: { changes: 1 } };
                }
                if (normalized.startsWith('DELETE FROM submissions WHERE id = ?')) {
                    const [id] = params;
                    const idx = submissions.findIndex((s) => s.id === id);
                    if (idx === -1) return { meta: { changes: 0 } };
                    submissions.splice(idx, 1);
                    return { meta: { changes: 1 } };
                }
                return { meta: { changes: 0 } };
            }
        };
    }

    function filterSubmissions(normalized, params) {
        let idx = 0;
        let result = submissions.slice();
        if (normalized.includes("status = 'unread'")) {
            result = result.filter((s) => s.status === 'unread');
        } else if (normalized.includes('status = ?')) {
            const st = params[idx++];
            result = result.filter((s) => s.status === st);
        }
        if (normalized.includes('LIKE ?')) {
            const q = String(params[idx++] || '').replace(/%/g, '').toLowerCase();
            idx += 3;
            result = result.filter((s) =>
                [s.game_name, s.uid, s.name, s.message].some((v) =>
                    String(v || '').toLowerCase().includes(q)
                )
            );
        }
        return result;
    }

    return { prepare, _submissions: submissions, _attempts: attempts };
}

test('validateSubmissionPayload normalizes defaults and rejects invalid inputs', () => {
    const valid = validateSubmissionPayload({
        game_name: '  Genshin Impact  ',
        uid: ' 890809370 ',
        name: '   ',
        message: '  Hello  '
    });
    assert.equal(valid.ok, true);
    assert.deepEqual(valid.value, {
        gameName: 'Genshin Impact',
        uid: '890809370',
        name: 'Anonymous',
        message: 'Hello',
        recaptchaToken: ''
    });

    assert.equal(validateSubmissionPayload(null).ok, false);
    assert.equal(validateSubmissionPayload({ game_name: 'GI', uid: '' }).ok, false);
    assert.equal(validateSubmissionPayload({ game_name: '', uid: '123' }).ok, false);
    assert.equal(
        validateSubmissionPayload({
            game_name: 'GI',
            uid: '1'.repeat(LIMITS.UID_MAX + 1)
        }).ok,
        false
    );
    assert.equal(
        validateSubmissionPayload({
            game_name: 'GI',
            uid: '123',
            message: 'a'.repeat(LIMITS.MESSAGE_MAX + 1)
        }).ok,
        false
    );
});

test('validateStatusPayload and parsePositiveIntId', () => {
    assert.equal(validateStatusPayload({ status: 'read' }).ok, true);
    assert.equal(validateStatusPayload({ status: 'unread' }).ok, true);
    assert.equal(validateStatusPayload({ status: 'deleted' }).ok, false);

    assert.equal(parsePositiveIntId('42'), 42);
    assert.equal(parsePositiveIntId('0'), null);
    assert.equal(parsePositiveIntId('-1'), null);
    assert.equal(parsePositiveIntId('abc'), null);
});

test('hashIp never exposes raw IP and respects salt and namespace', async () => {
    const h1 = await hashIp('203.0.113.10', 'salt-a', 'submit');
    const h2 = await hashIp('203.0.113.10', 'salt-a', 'submit');
    const h3 = await hashIp('203.0.113.10', 'salt-b', 'submit');
    const h4 = await hashIp('203.0.113.10', 'salt-a', 'admin-login');

    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.notEqual(h1, h4);
    assert.equal(h1.includes('203.0.113.10'), false);
    assert.equal(h1.length, 64);
});

test('timingSafeEqualString compares accurately', async () => {
    assert.equal(await timingSafeEqualString('secret-token-123', 'secret-token-123'), true);
    assert.equal(await timingSafeEqualString('secret-token-123', 'secret-token-124'), false);
    assert.equal(await timingSafeEqualString('short', 'much-longer-value'), false);
});

test('buildCorsHeaders restricts origin strictly and normalizes trailing slash', () => {
    const allowedReq = new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
        headers: { Origin: 'https://wasabisocute.github.io' }
    });
    const allowedHeaders = buildCorsHeaders(allowedReq, 'https://wasabisocute.github.io');
    assert.equal(allowedHeaders['Access-Control-Allow-Origin'], 'https://wasabisocute.github.io');
    assert.equal(allowedHeaders['Access-Control-Allow-Methods'], 'GET, POST, PATCH, DELETE, OPTIONS');
    assert.equal(allowedHeaders['Access-Control-Allow-Headers'], 'Content-Type, Authorization');
    assert.equal(allowedHeaders['Access-Control-Max-Age'], '86400');
    assert.equal(allowedHeaders['Vary'], 'Origin');

    const trailingSlashHeaders = buildCorsHeaders(allowedReq, 'https://wasabisocute.github.io/');
    assert.equal(trailingSlashHeaders['Access-Control-Allow-Origin'], 'https://wasabisocute.github.io');

    const evilReq = new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
        headers: { Origin: 'https://evil.example' }
    });
    const evilHeaders = buildCorsHeaders(evilReq, 'https://wasabisocute.github.io');
    assert.equal(evilHeaders['Access-Control-Allow-Origin'], undefined);
});

test('Worker handles OPTIONS preflight and POST CORS for allowed, unauthorized, and same-origin requests', async () => {
    const db = createMockD1();
    const env = {
        DB: db,
        ALLOWED_ORIGIN: 'https://wasabisocute.github.io/',
        RECAPTCHA: 'test-recaptcha-secret',
        ADMIN_TOKEN: 'super-secret-admin-token-123456',
        IP_HASH_SALT: 'test-salt-value',
        RATE_LIMIT_WINDOW_SECONDS: '900',
        CAPTCHA_THRESHOLD: '3',
        HARD_RATE_LIMIT: '15'
    };

    // Allowed OPTIONS preflight
    const preflightOk = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://wasabisocute.github.io',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'Content-Type'
            }
        }),
        env
    );
    assert.equal(preflightOk.status, 204);
    assert.equal(preflightOk.headers.get('Access-Control-Allow-Origin'), 'https://wasabisocute.github.io');
    assert.equal(preflightOk.headers.get('Access-Control-Allow-Methods'), 'GET, POST, PATCH, DELETE, OPTIONS');
    assert.equal(preflightOk.headers.get('Access-Control-Allow-Headers'), 'Content-Type, Authorization');
    assert.equal(preflightOk.headers.get('Access-Control-Max-Age'), '86400');
    assert.equal(preflightOk.headers.get('Vary'), 'Origin');

    // Unauthorized OPTIONS preflight
    const preflightEvil = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://evil.example',
                'Access-Control-Request-Method': 'POST'
            }
        }),
        env
    );
    assert.equal(preflightEvil.status, 403);
    assert.equal(preflightEvil.headers.get('Access-Control-Allow-Origin'), null);

    // Allowed POST with validation error still includes CORS header
    const postBadAllowed = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
            method: 'POST',
            headers: {
                Origin: 'https://wasabisocute.github.io',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ game_name: '', uid: '' })
        }),
        env
    );
    assert.equal(postBadAllowed.status, 400);
    assert.equal(postBadAllowed.headers.get('Access-Control-Allow-Origin'), 'https://wasabisocute.github.io');
    assert.notEqual(postBadAllowed.headers.get('Access-Control-Allow-Origin'), '*');

    // Allowed POST success includes CORS header
    const postOkAllowed = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
            method: 'POST',
            headers: {
                Origin: 'https://wasabisocute.github.io',
                'Content-Type': 'application/json',
                'CF-Connecting-IP': '198.51.100.20'
            },
            body: JSON.stringify({ game_name: 'Genshin Impact', uid: '890809370' })
        }),
        env
    );
    assert.equal(postOkAllowed.status, 201);
    assert.equal(postOkAllowed.headers.get('Access-Control-Allow-Origin'), 'https://wasabisocute.github.io');

    // Unauthorized POST is rejected with 403 and no ACAO header
    const postEvil = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
            method: 'POST',
            headers: {
                Origin: 'https://evil.example',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ game_name: 'Genshin Impact', uid: '890809370' })
        }),
        env
    );
    assert.equal(postEvil.status, 403);
    assert.equal(postEvil.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal((await postEvil.json()).error, 'ORIGIN_NOT_ALLOWED');

    // Same-origin admin login request from /admin is allowed
    const sameOriginLogin = await worker.fetch(
        new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/login', {
            method: 'POST',
            headers: {
                Origin: 'https://gameuid-api.wasabisocute.workers.dev',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ token: env.ADMIN_TOKEN })
        }),
        env
    );
    assert.equal(sameOriginLogin.status, 200);
});

test('Worker enforces rate limit, reCAPTCHA after 3 submissions, and admin auth', async () => {
    const db = createMockD1();
    const env = {
        DB: db,
        ALLOWED_ORIGIN: 'https://wasabisocute.github.io',
        RECAPTCHA: 'test-recaptcha-secret',
        ADMIN_TOKEN: 'super-secret-admin-token-123456',
        IP_HASH_SALT: 'test-salt-value',
        RATE_LIMIT_WINDOW_SECONDS: '900',
        CAPTCHA_THRESHOLD: '3',
        HARD_RATE_LIMIT: '5'
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('recaptcha/api/siteverify')) {
            const body = String(init && init.body);
            const ok = body.includes('response=valid-token');
            return new Response(JSON.stringify({ success: ok }), { status: 200 });
        }
        return originalFetch(url, init);
    };

    try {
        // Health check
        const healthRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/health'),
            env
        );
        assert.equal(healthRes.status, 200);

        // First 3 submissions succeed without CAPTCHA
        for (let i = 1; i <= 3; i++) {
            const res = await worker.fetch(
                new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Origin: 'https://wasabisocute.github.io',
                        'CF-Connecting-IP': '198.51.100.5'
                    },
                    body: JSON.stringify({
                        game_name: 'Genshin Impact',
                        uid: `80000000${i}`,
                        name: i === 1 ? '' : `User${i}`,
                        message: `msg ${i}`
                    })
                }),
                env
            );
            assert.equal(res.status, 201);
            assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://wasabisocute.github.io');
            const body = await res.json();
            assert.equal(body.ok, true);
            assert.equal(body.captchaRequiredNext, i === 3);
        }

        // Verify no raw IP is stored in submission_attempts
        assert.equal(
            db._attempts.every((a) => !a.ip_hash.includes('198.51.100.5')),
            true
        );

        // 4th submission without CAPTCHA token -> 403 CAPTCHA_REQUIRED
        const res4NoCap = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CF-Connecting-IP': '198.51.100.5'
                },
                body: JSON.stringify({ game_name: 'HSR', uid: '800000004' })
            }),
            env
        );
        assert.equal(res4NoCap.status, 403);
        assert.equal((await res4NoCap.json()).error, 'CAPTCHA_REQUIRED');

        // 4th submission with invalid CAPTCHA token -> 403 CAPTCHA_INVALID
        const res4BadCap = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CF-Connecting-IP': '198.51.100.5'
                },
                body: JSON.stringify({
                    game_name: 'HSR',
                    uid: '800000004',
                    recaptchaToken: 'bad-token'
                })
            }),
            env
        );
        assert.equal(res4BadCap.status, 403);
        assert.equal((await res4BadCap.json()).error, 'CAPTCHA_INVALID');

        // 5th attempt with valid CAPTCHA token succeeds
        const res5GoodCap = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CF-Connecting-IP': '198.51.100.5'
                },
                body: JSON.stringify({
                    game_name: 'HSR',
                    uid: '800000005',
                    recaptchaToken: 'valid-token'
                })
            }),
            env
        );
        assert.equal(res5GoodCap.status, 201);

        // 6th attempt hits hard rate limit (HARD_RATE_LIMIT = 5) -> 429
        const res6Limit = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/submissions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'CF-Connecting-IP': '198.51.100.5'
                },
                body: JSON.stringify({
                    game_name: 'HSR',
                    uid: '800000006',
                    recaptchaToken: 'valid-token'
                })
            }),
            env
        );
        assert.equal(res6Limit.status, 429);

        // Admin endpoint without token -> 401
        const unauthRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions'),
            env
        );
        assert.equal(unauthRes.status, 401);

        // Admin login
        const loginRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: env.ADMIN_TOKEN })
            }),
            env
        );
        assert.equal(loginRes.status, 200);

        const authHeaders = { Authorization: `Bearer ${env.ADMIN_TOKEN}` };

        // List submissions
        const listRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions', {
                headers: authHeaders
            }),
            env
        );
        assert.equal(listRes.status, 200);
        const listData = await listRes.json();
        assert.equal(listData.total, 4);
        assert.equal(listData.unreadCount, 4);

        // Mark #1 as read
        const patchRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions/1', {
                method: 'PATCH',
                headers: { ...authHeaders, 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'read' })
            }),
            env
        );
        assert.equal(patchRes.status, 200);

        // Inspect #1
        const getOneRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions/1', {
                headers: authHeaders
            }),
            env
        );
        assert.equal(getOneRes.status, 200);
        const oneData = await getOneRes.json();
        assert.equal(oneData.item.status, 'read');
        assert.equal(oneData.item.name, 'Anonymous');

        // Delete #1
        const delRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions/1', {
                method: 'DELETE',
                headers: authHeaders
            }),
            env
        );
        assert.equal(delRes.status, 200);

        const getAfterDel = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions/1', {
                headers: authHeaders
            }),
            env
        );
        assert.equal(getAfterDel.status, 404);

        // Admin HTML shell serves cleanly with CSP
        const adminHtmlRes = await worker.fetch(
            new Request('https://gameuid-api.wasabisocute.workers.dev/admin'),
            env
        );
        assert.equal(adminHtmlRes.status, 200);
        assert.equal(adminHtmlRes.headers.get('X-Frame-Options'), 'DENY');
        assert.ok((adminHtmlRes.headers.get('Content-Security-Policy') || '').includes("frame-ancestors 'none'"));
    } finally {
        globalThis.fetch = originalFetch;
    }
});

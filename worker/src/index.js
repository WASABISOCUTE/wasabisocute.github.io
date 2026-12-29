import { renderAdminHtml } from './admin-ui.js';
import {
    countRecentAttempts,
    createSubmission,
    deleteSubmissionById,
    getSubmissionById,
    listSubmissions,
    pruneOldAttempts,
    recordAttempt,
    updateSubmissionStatus
} from './db.js';
import {
    buildCorsHeaders,
    extractBearerToken,
    hashIp,
    isAllowedOrigin,
    normalizeOrigin,
    securityHeaders,
    timingSafeEqualString,
    verifyRecaptcha
} from './security.js';
import {
    LIMITS,
    parsePositiveIntId,
    validateStatusPayload,
    validateSubmissionPayload
} from './validation.js';

const encoder = new TextEncoder();

function getConfig(env) {
    return {
        allowedOrigin: normalizeOrigin(env.ALLOWED_ORIGIN || 'https://wasabisocute.github.io'),
        windowSeconds: Math.max(60, Number.parseInt(env.RATE_LIMIT_WINDOW_SECONDS || '900', 10) || 900),
        captchaThreshold: Math.max(1, Number.parseInt(env.CAPTCHA_THRESHOLD || '3', 10) || 3),
        hardRateLimit: Math.max(3, Number.parseInt(env.HARD_RATE_LIMIT || '15', 10) || 15)
    };
}

function jsonResponse(body, status, corsHeaders, extraHeaders = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...securityHeaders(),
            ...corsHeaders,
            ...extraHeaders
        }
    });
}

async function readJsonBody(request, maxBytes = LIMITS.MAX_BODY_BYTES) {
    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
        return {
            ok: false,
            status: 415,
            error: 'UNSUPPORTED_MEDIA_TYPE',
            message: 'Content-Type must be application/json.'
        };
    }

    const contentLengthHeader = request.headers.get('Content-Length');
    if (contentLengthHeader) {
        const declaredLength = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
            return {
                ok: false,
                status: 413,
                error: 'PAYLOAD_TOO_LARGE',
                message: `Request body exceeds ${maxBytes} bytes.`
            };
        }
    }

    let text;
    try {
        text = await request.text();
    } catch {
        return {
            ok: false,
            status: 400,
            error: 'INVALID_BODY',
            message: 'Unable to read request body.'
        };
    }

    if (encoder.encode(text).byteLength > maxBytes) {
        return {
            ok: false,
            status: 413,
            error: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds ${maxBytes} bytes.`
        };
    }

    try {
        return { ok: true, data: JSON.parse(text) };
    } catch {
        return {
            ok: false,
            status: 400,
            error: 'INVALID_JSON',
            message: 'Request body contains invalid JSON.'
        };
    }
}

async function isAdminAuthorized(request, env) {
    const configuredToken = env.ADMIN_TOKEN;
    if (!configuredToken || typeof configuredToken !== 'string' || configuredToken.length < 16) {
        return false;
    }
    const provided = extractBearerToken(request);
    if (!provided) return false;
    return timingSafeEqualString(provided, configuredToken);
}

async function handleCreateSubmission(request, env, ctx, corsHeaders, config) {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) {
        return jsonResponse(
            { ok: false, error: parsed.error, message: parsed.message },
            parsed.status,
            corsHeaders
        );
    }

    const validated = validateSubmissionPayload(parsed.data);
    if (!validated.ok) {
        return jsonResponse(
            { ok: false, error: validated.error, message: validated.message },
            400,
            corsHeaders
        );
    }

    const { gameName, uid, name, message, recaptchaToken } = validated.value;
    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipHash = await hashIp(clientIp, env.IP_HASH_SALT, 'submit');

    const attempts = await countRecentAttempts(env.DB, ipHash, config.windowSeconds);

    if (attempts >= config.hardRateLimit) {
        return jsonResponse(
            {
                ok: false,
                error: 'RATE_LIMITED',
                message: 'Too many submissions. Please try again later.'
            },
            429,
            corsHeaders,
            { 'Retry-After': String(config.windowSeconds) }
        );
    }

    if (attempts >= config.captchaThreshold) {
        if (!recaptchaToken) {
            return jsonResponse(
                {
                    ok: false,
                    error: 'CAPTCHA_REQUIRED',
                    captchaRequired: true,
                    message: 'Please complete the reCAPTCHA verification to continue.'
                },
                403,
                corsHeaders
            );
        }

        const verifyResult = await verifyRecaptcha(recaptchaToken, env.RECAPTCHA, clientIp);
        if (!verifyResult.success) {
            await recordAttempt(env.DB, ipHash);
            return jsonResponse(
                {
                    ok: false,
                    error: 'CAPTCHA_INVALID',
                    captchaRequired: true,
                    message: 'reCAPTCHA verification failed. Please try again.'
                },
                403,
                corsHeaders
            );
        }
    }

    await recordAttempt(env.DB, ipHash);
    const id = await createSubmission(env.DB, { gameName, uid, name, message });

    if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(pruneOldAttempts(env.DB).catch(() => {}));
    }

    return jsonResponse(
        {
            ok: true,
            id,
            captchaRequiredNext: attempts + 1 >= config.captchaThreshold
        },
        201,
        corsHeaders
    );
}

async function handleAdminLogin(request, env, corsHeaders, config) {
    const parsed = await readJsonBody(request, 2048);
    if (!parsed.ok) {
        return jsonResponse(
            { ok: false, error: parsed.error, message: parsed.message },
            parsed.status,
            corsHeaders
        );
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipHash = await hashIp(clientIp, env.IP_HASH_SALT, 'admin-login');
    const attempts = await countRecentAttempts(env.DB, ipHash, config.windowSeconds);
    if (attempts >= 10) {
        return jsonResponse(
            { ok: false, error: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' },
            429,
            corsHeaders,
            { 'Retry-After': String(config.windowSeconds) }
        );
    }

    const configuredToken = env.ADMIN_TOKEN;
    if (!configuredToken || typeof configuredToken !== 'string' || configuredToken.length < 16) {
        return jsonResponse(
            { ok: false, error: 'ADMIN_NOT_CONFIGURED', message: 'Admin authentication is not configured.' },
            503,
            corsHeaders
        );
    }

    const supplied =
        parsed.data && typeof parsed.data.token === 'string' ? parsed.data.token.trim() : '';
    const match = supplied.length > 0 && (await timingSafeEqualString(supplied, configuredToken));
    if (!match) {
        await recordAttempt(env.DB, ipHash);
        return jsonResponse(
            { ok: false, error: 'UNAUTHORIZED', message: 'Invalid administrator token.' },
            401,
            corsHeaders
        );
    }

    return jsonResponse({ ok: true }, 200, corsHeaders);
}

async function handleAdminRoutes(request, url, env, corsHeaders) {
    const authorized = await isAdminAuthorized(request, env);
    if (!authorized) {
        return jsonResponse(
            { ok: false, error: 'UNAUTHORIZED', message: 'Administrator authentication required.' },
            401,
            corsHeaders
        );
    }

    const path = url.pathname;

    if (path === '/api/admin/submissions') {
        if (request.method !== 'GET') {
            return jsonResponse(
                { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
                405,
                corsHeaders
            );
        }

        const rawStatus = url.searchParams.get('status') || 'all';
        const status = rawStatus === 'read' || rawStatus === 'unread' ? rawStatus : 'all';
        const query = url.searchParams.get('q') || '';
        const limitParam = Number.parseInt(url.searchParams.get('limit') || '', 10);
        const offsetParam = Number.parseInt(url.searchParams.get('offset') || '', 10);
        const limit = Number.isFinite(limitParam)
            ? Math.min(Math.max(limitParam, 1), LIMITS.MAX_LIST_LIMIT)
            : LIMITS.DEFAULT_LIST_LIMIT;
        const offset = Number.isFinite(offsetParam) ? Math.max(offsetParam, 0) : 0;

        const data = await listSubmissions(env.DB, { status, query, limit, offset });
        return jsonResponse({ ok: true, ...data, limit, offset }, 200, corsHeaders);
    }

    const idMatch = path.match(/^\/api\/admin\/submissions\/([^/]+)$/);
    if (idMatch) {
        const id = parsePositiveIntId(idMatch[1]);
        if (!id) {
            return jsonResponse(
                { ok: false, error: 'INVALID_ID', message: 'Submission ID must be a positive integer.' },
                400,
                corsHeaders
            );
        }

        if (request.method === 'GET') {
            const item = await getSubmissionById(env.DB, id);
            if (!item) {
                return jsonResponse(
                    { ok: false, error: 'NOT_FOUND', message: 'Submission not found.' },
                    404,
                    corsHeaders
                );
            }
            return jsonResponse({ ok: true, item }, 200, corsHeaders);
        }

        if (request.method === 'PATCH') {
            const parsed = await readJsonBody(request, 1024);
            if (!parsed.ok) {
                return jsonResponse(
                    { ok: false, error: parsed.error, message: parsed.message },
                    parsed.status,
                    corsHeaders
                );
            }
            const validated = validateStatusPayload(parsed.data);
            if (!validated.ok) {
                return jsonResponse(
                    { ok: false, error: validated.error, message: validated.message },
                    400,
                    corsHeaders
                );
            }
            const updated = await updateSubmissionStatus(env.DB, id, validated.value.status);
            if (!updated) {
                return jsonResponse(
                    { ok: false, error: 'NOT_FOUND', message: 'Submission not found.' },
                    404,
                    corsHeaders
                );
            }
            return jsonResponse({ ok: true, id, status: validated.value.status }, 200, corsHeaders);
        }

        if (request.method === 'DELETE') {
            const deleted = await deleteSubmissionById(env.DB, id);
            if (!deleted) {
                return jsonResponse(
                    { ok: false, error: 'NOT_FOUND', message: 'Submission not found.' },
                    404,
                    corsHeaders
                );
            }
            return jsonResponse({ ok: true, id }, 200, corsHeaders);
        }

        return jsonResponse(
            { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
            405,
            corsHeaders
        );
    }

    return jsonResponse(
        { ok: false, error: 'NOT_FOUND', message: 'Endpoint not found.' },
        404,
        corsHeaders
    );
}

export default {
    async fetch(request, env, ctx) {
        const config = getConfig(env);
        const url = new URL(request.url);
        const requestOrigin = normalizeOrigin(request.headers.get('Origin'));
        const isSameOrigin = Boolean(requestOrigin && requestOrigin === normalizeOrigin(url.origin));
        const originAllowed = isAllowedOrigin(request, config.allowedOrigin);
        const corsHeaders = buildCorsHeaders(request, config.allowedOrigin);

        if (url.pathname.startsWith('/api/') && requestOrigin && !isSameOrigin && !originAllowed) {
            return jsonResponse(
                { ok: false, error: 'ORIGIN_NOT_ALLOWED', message: 'Origin is not allowed.' },
                403,
                corsHeaders
            );
        }

        if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
            return new Response(null, {
                status: 204,
                headers: {
                    ...securityHeaders(),
                    ...corsHeaders
                }
            });
        }

        try {
            if (url.pathname === '/api/health') {
                if (request.method !== 'GET') {
                    return jsonResponse(
                        { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
                        405,
                        corsHeaders
                    );
                }
                return jsonResponse({ ok: true, service: 'gameuid-api' }, 200, corsHeaders);
            }

            if (url.pathname === '/api/submissions') {
                if (request.method !== 'POST') {
                    return jsonResponse(
                        { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
                        405,
                        corsHeaders
                    );
                }
                return await handleCreateSubmission(request, env, ctx, corsHeaders, config);
            }

            if (url.pathname === '/admin' || url.pathname === '/admin/') {
                if (request.method !== 'GET') {
                    return new Response('Method Not Allowed', { status: 405, headers: securityHeaders() });
                }
                return new Response(renderAdminHtml(), {
                    status: 200,
                    headers: {
                        'Content-Type': 'text/html; charset=utf-8',
                        'X-Frame-Options': 'DENY',
                        'X-Robots-Tag': 'noindex, nofollow',
                        'Content-Security-Policy':
                            "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
                        ...securityHeaders()
                    }
                });
            }

            if (url.pathname === '/api/admin/login') {
                if (request.method !== 'POST') {
                    return jsonResponse(
                        { ok: false, error: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' },
                        405,
                        corsHeaders
                    );
                }
                return await handleAdminLogin(request, env, corsHeaders, config);
            }

            if (url.pathname.startsWith('/api/admin/')) {
                return await handleAdminRoutes(request, url, env, corsHeaders);
            }

            return jsonResponse(
                { ok: false, error: 'NOT_FOUND', message: 'Not found.' },
                404,
                corsHeaders
            );
        } catch (err) {
            console.error('Unhandled worker error:', err);
            return jsonResponse(
                { ok: false, error: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
                500,
                corsHeaders
            );
        }
    }
};

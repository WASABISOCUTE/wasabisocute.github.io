const encoder = new TextEncoder();

/**
 * Compute a salted SHA-256 hex digest for a client IP.
 * Raw IP addresses are never stored or returned.
 */
export async function hashIp(ip, salt, namespace = 'submit') {
    const safeIp = typeof ip === 'string' && ip.trim() ? ip.trim() : 'unknown';
    const safeSalt = typeof salt === 'string' ? salt : '';
    const data = encoder.encode(`${namespace}:${safeSalt}:${safeIp}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
}

/**
 * Constant-time string comparison by hashing both values to fixed 32-byte digests
 * before XORing every byte.
 */
export async function timingSafeEqualString(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const [hashA, hashB] = await Promise.all([
        crypto.subtle.digest('SHA-256', encoder.encode(a)),
        crypto.subtle.digest('SHA-256', encoder.encode(b))
    ]);
    const bytesA = new Uint8Array(hashA);
    const bytesB = new Uint8Array(hashB);
    let diff = 0;
    for (let i = 0; i < bytesA.length; i++) {
        diff |= bytesA[i] ^ bytesB[i];
    }
    return diff === 0;
}

/**
 * Verify a Google reCAPTCHA v2 response token server-side.
 * Fails closed on missing secret, missing token, network error, or invalid response.
 */
export async function verifyRecaptcha(token, secret, remoteIp) {
    if (!token || typeof token !== 'string' || !token.trim()) {
        return { success: false, errorCodes: ['missing-input-response'] };
    }
    if (!secret || typeof secret !== 'string' || !secret.trim()) {
        return { success: false, errorCodes: ['missing-input-secret'] };
    }

    const body = new URLSearchParams();
    body.set('secret', secret);
    body.set('response', token.trim());
    if (remoteIp && remoteIp !== 'unknown') {
        body.set('remoteip', remoteIp);
    }

    try {
        const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: body.toString()
        });

        if (!res.ok) {
            return { success: false, errorCodes: [`http-${res.status}`] };
        }

        const data = await res.json();
        return {
            success: data && data.success === true,
            errorCodes: Array.isArray(data && data['error-codes']) ? data['error-codes'] : []
        };
    } catch {
        return { success: false, errorCodes: ['verification-request-failed'] };
    }
}

/**
 * Normalize an origin string by trimming whitespace and removing trailing slashes.
 */
export function normalizeOrigin(origin) {
    if (typeof origin !== 'string') return '';
    return origin.trim().replace(/\/+$/, '');
}

/**
 * Check whether the request's Origin header matches the allowed origin exactly.
 * Returns:
 * - true  if requestOrigin matches normalized allowedOrigin
 * - false otherwise
 */
export function isAllowedOrigin(request, allowedOrigin) {
    const requestOrigin = normalizeOrigin(request.headers.get('Origin'));
    const normalizedAllowed = normalizeOrigin(allowedOrigin);
    return Boolean(requestOrigin && normalizedAllowed && requestOrigin === normalizedAllowed);
}

/**
 * Build CORS headers restricted strictly to the configured production origin.
 * Never emits Access-Control-Allow-Origin: *.
 */
export function buildCorsHeaders(request, allowedOrigin) {
    const headers = {
        Vary: 'Origin'
    };

    const normalizedAllowed = normalizeOrigin(allowedOrigin);
    if (isAllowedOrigin(request, normalizedAllowed)) {
        headers['Access-Control-Allow-Origin'] = normalizedAllowed;
        headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
        headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
        headers['Access-Control-Max-Age'] = '86400';
    }

    return headers;
}

/**
 * Default security headers for all API responses.
 */
export function securityHeaders() {
    return {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store'
    };
}

/**
 * Extract bearer token from the Authorization header.
 */
export function extractBearerToken(request) {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) return '';
    return authHeader.slice(7).trim();
}

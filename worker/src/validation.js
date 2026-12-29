export const LIMITS = {
    MAX_BODY_BYTES: 8192,
    GAME_NAME_MIN: 1,
    GAME_NAME_MAX: 100,
    UID_MIN: 1,
    UID_MAX: 64,
    NAME_MAX: 64,
    MESSAGE_MAX: 500,
    RECAPTCHA_TOKEN_MAX: 4096,
    DEFAULT_LIST_LIMIT: 50,
    MAX_LIST_LIMIT: 100
};

/**
 * Validate and normalize a submission payload.
 * Returns { ok: true, value } or { ok: false, error, message }.
 */
export function validateSubmissionPayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            ok: false,
            error: 'INVALID_BODY',
            message: 'Request body must be a JSON object.'
        };
    }

    if (typeof raw.game_name !== 'string') {
        return {
            ok: false,
            error: 'INVALID_GAME_NAME',
            message: 'game_name must be a string.'
        };
    }
    const gameName = raw.game_name.trim();
    if (gameName.length < LIMITS.GAME_NAME_MIN || gameName.length > LIMITS.GAME_NAME_MAX) {
        return {
            ok: false,
            error: 'INVALID_GAME_NAME',
            message: `game_name must be between ${LIMITS.GAME_NAME_MIN} and ${LIMITS.GAME_NAME_MAX} characters.`
        };
    }

    if (typeof raw.uid !== 'string') {
        return {
            ok: false,
            error: 'INVALID_UID',
            message: 'uid must be a string.'
        };
    }
    const uid = raw.uid.trim();
    if (uid.length < LIMITS.UID_MIN || uid.length > LIMITS.UID_MAX) {
        return {
            ok: false,
            error: 'INVALID_UID',
            message: `uid must be between ${LIMITS.UID_MIN} and ${LIMITS.UID_MAX} characters.`
        };
    }

    let name = 'Anonymous';
    if (raw.name !== undefined && raw.name !== null) {
        if (typeof raw.name !== 'string') {
            return {
                ok: false,
                error: 'INVALID_NAME',
                message: 'name must be a string.'
            };
        }
        const trimmedName = raw.name.trim();
        if (trimmedName.length > LIMITS.NAME_MAX) {
            return {
                ok: false,
                error: 'INVALID_NAME',
                message: `name must be at most ${LIMITS.NAME_MAX} characters.`
            };
        }
        if (trimmedName.length > 0) {
            name = trimmedName;
        }
    }

    let message = '';
    if (raw.message !== undefined && raw.message !== null) {
        if (typeof raw.message !== 'string') {
            return {
                ok: false,
                error: 'INVALID_MESSAGE',
                message: 'message must be a string.'
            };
        }
        const trimmedMessage = raw.message.trim();
        if (trimmedMessage.length > LIMITS.MESSAGE_MAX) {
            return {
                ok: false,
                error: 'INVALID_MESSAGE',
                message: `message must be at most ${LIMITS.MESSAGE_MAX} characters.`
            };
        }
        message = trimmedMessage;
    }

    let recaptchaToken = '';
    if (raw.recaptchaToken !== undefined && raw.recaptchaToken !== null) {
        if (typeof raw.recaptchaToken !== 'string') {
            return {
                ok: false,
                error: 'INVALID_CAPTCHA_TOKEN',
                message: 'recaptchaToken must be a string.'
            };
        }
        const trimmedToken = raw.recaptchaToken.trim();
        if (trimmedToken.length > LIMITS.RECAPTCHA_TOKEN_MAX) {
            return {
                ok: false,
                error: 'INVALID_CAPTCHA_TOKEN',
                message: 'recaptchaToken exceeds maximum length.'
            };
        }
        recaptchaToken = trimmedToken;
    }

    return {
        ok: true,
        value: {
            gameName,
            uid,
            name,
            message,
            recaptchaToken
        }
    };
}

/**
 * Validate a submission status update payload.
 */
export function validateStatusPayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {
            ok: false,
            error: 'INVALID_BODY',
            message: 'Request body must be a JSON object.'
        };
    }
    if (raw.status !== 'read' && raw.status !== 'unread') {
        return {
            ok: false,
            error: 'INVALID_STATUS',
            message: "status must be 'read' or 'unread'."
        };
    }
    return {
        ok: true,
        value: { status: raw.status }
    };
}

/**
 * Parse a positive integer ID from a URL path segment.
 */
export function parsePositiveIntId(rawId) {
    if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
    const num = Number(rawId);
    if (!Number.isSafeInteger(num) || num <= 0) return null;
    return num;
}

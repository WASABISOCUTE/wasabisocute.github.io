/**
 * Parameterized D1 database helpers for the existing schema:
 * - submissions (id, game_name, uid, name, message, created_at, status)
 * - submission_attempts (id, ip_hash, created_at)
 */

export async function countRecentAttempts(db, ipHash, windowSeconds) {
    const cutoff = Math.floor(Date.now() / 1000) - windowSeconds;
    const row = await db
        .prepare('SELECT COUNT(*) AS count FROM submission_attempts WHERE ip_hash = ? AND created_at >= ?')
        .bind(ipHash, cutoff)
        .first();
    return Number((row && row.count) || 0);
}

export async function recordAttempt(db, ipHash) {
    await db
        .prepare('INSERT INTO submission_attempts (ip_hash) VALUES (?)')
        .bind(ipHash)
        .run();
}

export async function pruneOldAttempts(db, maxAgeSeconds = 86400) {
    const cutoff = Math.floor(Date.now() / 1000) - maxAgeSeconds;
    await db
        .prepare('DELETE FROM submission_attempts WHERE created_at < ?')
        .bind(cutoff)
        .run();
}

export async function createSubmission(db, { gameName, uid, name, message }) {
    const result = await db
        .prepare(
            `INSERT INTO submissions (game_name, uid, name, message, status)
             VALUES (?, ?, ?, ?, 'unread')`
        )
        .bind(gameName, uid, name, message)
        .run();
    return result.meta && result.meta.last_row_id ? result.meta.last_row_id : null;
}

export async function listSubmissions(db, { status = 'all', query = '', limit = 50, offset = 0 }) {
    const conditions = [];
    const params = [];

    if (status === 'read' || status === 'unread') {
        conditions.push('status = ?');
        params.push(status);
    }

    const trimmedQuery = typeof query === 'string' ? query.trim() : '';
    if (trimmedQuery.length > 0) {
        const pattern = `%${trimmedQuery}%`;
        conditions.push('(game_name LIKE ? OR uid LIKE ? OR name LIKE ? OR message LIKE ?)');
        params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const itemsStmt = db
        .prepare(
            `SELECT id, game_name, uid, name, message, created_at, status
             FROM submissions
             ${whereClause}
             ORDER BY created_at DESC, id DESC
             LIMIT ? OFFSET ?`
        )
        .bind(...params, limit, offset);

    const totalStmt = db
        .prepare(`SELECT COUNT(*) AS count FROM submissions ${whereClause}`)
        .bind(...params);

    const unreadStmt = db.prepare(
        `SELECT COUNT(*) AS count FROM submissions WHERE status = 'unread'`
    );

    const [itemsResult, totalRow, unreadRow] = await Promise.all([
        itemsStmt.all(),
        totalStmt.first(),
        unreadStmt.first()
    ]);

    return {
        items: Array.isArray(itemsResult && itemsResult.results) ? itemsResult.results : [],
        total: Number((totalRow && totalRow.count) || 0),
        unreadCount: Number((unreadRow && unreadRow.count) || 0)
    };
}

export async function getSubmissionById(db, id) {
    return db
        .prepare(
            `SELECT id, game_name, uid, name, message, created_at, status
             FROM submissions
             WHERE id = ?`
        )
        .bind(id)
        .first();
}

export async function updateSubmissionStatus(db, id, status) {
    const result = await db
        .prepare('UPDATE submissions SET status = ? WHERE id = ?')
        .bind(status, id)
        .run();
    return Boolean(result.meta && result.meta.changes > 0);
}

export async function deleteSubmissionById(db, id) {
    const result = await db
        .prepare('DELETE FROM submissions WHERE id = ?')
        .bind(id)
        .run();
    return Boolean(result.meta && result.meta.changes > 0);
}

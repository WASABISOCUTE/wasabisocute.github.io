/**
 * Self-contained Administrator Dashboard HTML served at GET /admin.
 * - Zero submission data embedded in HTML.
 * - All user-submitted fields rendered strictly with textContent (no innerHTML XSS risk).
 * - Admin token stored only in sessionStorage (cleared on logout / tab close).
 */
export function renderAdminHtml() {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Game UID Admin | WASABISOCUTE</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Fira+Code:wght@400;500&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #070712;
    --panel: rgba(16, 16, 36, 0.85);
    --border: rgba(120, 140, 255, 0.2);
    --text: #e2e8f0;
    --muted: #94a3b8;
    --accent: #6366f1;
    --accent-hover: #4f46e5;
    --success: #10b981;
    --warning: #f59e0b;
    --danger: #ef4444;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Plus Jakarta Sans', sans-serif;
    background: radial-gradient(circle at 50% 0%, #1e1e3f, #070712 65%, #020205);
    color: var(--text);
    min-height: 100vh;
    padding: 24px 16px 48px;
  }
  .container { max-width: 1120px; margin: 0 auto; }
  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 20px;
    backdrop-filter: blur(12px);
  }
  .login-wrap {
    max-width: 420px;
    margin: 12vh auto 0;
  }
  h1 { font-size: 22px; font-weight: 700; margin-bottom: 6px; }
  .subtitle { color: var(--muted); font-size: 13px; margin-bottom: 18px; }
  .input {
    width: 100%;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 11px 14px;
    color: #fff;
    font-size: 14px;
    outline: none;
  }
  .input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.2); }
  .btn {
    border: none;
    border-radius: 10px;
    padding: 10px 16px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    color: #fff;
    background: var(--accent);
    transition: background 0.15s, opacity 0.15s;
  }
  .btn:hover { background: var(--accent-hover); }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-ghost {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid var(--border);
  }
  .btn-ghost:hover { background: rgba(255, 255, 255, 0.12); }
  .btn-danger { background: rgba(239, 68, 68, 0.18); border: 1px solid rgba(239, 68, 68, 0.4); color: #fca5a5; }
  .btn-danger:hover { background: rgba(239, 68, 68, 0.3); }
  .btn-success { background: rgba(16, 185, 129, 0.18); border: 1px solid rgba(16, 185, 129, 0.4); color: #6ee7b7; }
  .btn-success:hover { background: rgba(16, 185, 129, 0.3); }
  .btn-block { width: 100%; margin-top: 12px; }
  .error-msg { color: #fca5a5; font-size: 13px; margin-top: 10px; min-height: 18px; }
  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  .topbar-actions { display: flex; gap: 8px; }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }
  .stat-box {
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 14px 16px;
  }
  .stat-label { font-size: 12px; color: var(--muted); }
  .stat-value { font-size: 24px; font-weight: 700; margin-top: 4px; }
  .controls {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
    margin-bottom: 14px;
  }
  .controls .input { flex: 1; min-width: 220px; }
  .tabs { display: flex; gap: 6px; }
  .tab {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--border);
    color: var(--muted);
    padding: 8px 14px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
  }
  .tab.active { background: rgba(99, 102, 241, 0.2); border-color: var(--accent); color: #fff; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td {
    text-align: left;
    padding: 12px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.07);
    vertical-align: top;
  }
  th { color: var(--muted); font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; }
  .mono { font-family: 'Fira Code', monospace; }
  .badge {
    display: inline-block;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
  }
  .badge-unread { background: rgba(245, 158, 11, 0.16); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.4); }
  .badge-read { background: rgba(16, 185, 129, 0.15); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); }
  .row-actions { display: flex; gap: 6px; flex-wrap: wrap; }
  .row-actions .btn { padding: 6px 10px; font-size: 12px; }
  .msg-preview { max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
  .pagination {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 14px;
    font-size: 13px;
    color: var(--muted);
  }
  .empty { text-align: center; padding: 36px 12px; color: var(--muted); }
  .hidden { display: none !important; }
  .modal-bg {
    position: fixed;
    inset: 0;
    background: rgba(2, 2, 8, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 50;
  }
  .modal { max-width: 560px; width: 100%; }
  .detail-grid { display: grid; gap: 10px; margin: 14px 0 18px; }
  .detail-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .detail-val {
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    padding: 10px 12px;
    margin-top: 4px;
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 13px;
  }
</style>
</head>
<body>
<div class="container">
  <section id="loginView" class="card login-wrap">
    <h1>WASABISOCUTE Admin</h1>
    <p class="subtitle">Enter your administrator token to manage Game UID submissions.</p>
    <form id="loginForm">
      <input id="tokenInput" class="input" type="password" placeholder="Administrator token" autocomplete="current-password" required>
      <button id="loginBtn" class="btn btn-block" type="submit">Sign In</button>
      <div id="loginError" class="error-msg"></div>
    </form>
  </section>

  <section id="dashboardView" class="hidden">
    <div class="topbar">
      <div>
        <h1>Game UID Submissions</h1>
        <p class="subtitle" style="margin-bottom:0;">Cloudflare D1 Administrator Console</p>
      </div>
      <div class="topbar-actions">
        <button id="refreshBtn" class="btn btn-ghost" type="button">Refresh</button>
        <button id="logoutBtn" class="btn btn-danger" type="button">Sign Out</button>
      </div>
    </div>

    <div class="stats">
      <div class="stat-box">
        <div class="stat-label">Matching Total</div>
        <div id="statTotal" class="stat-value">0</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">Unread</div>
        <div id="statUnread" class="stat-value">0</div>
      </div>
    </div>

    <div class="card">
      <div class="controls">
        <div class="tabs">
          <button class="tab active" data-status="all" type="button">All</button>
          <button class="tab" data-status="unread" type="button">Unread</button>
          <button class="tab" data-status="read" type="button">Read</button>
        </div>
        <input id="searchInput" class="input" type="search" placeholder="Search game, UID, name, or message...">
      </div>

      <div id="dashError" class="error-msg" style="margin-top:0;margin-bottom:8px;"></div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Status</th>
              <th>Game</th>
              <th>UID</th>
              <th>Name</th>
              <th>Message</th>
              <th>Created (UTC)</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="rowsBody"></tbody>
        </table>
      </div>

      <div class="pagination">
        <span id="pageInfo">Page 1</span>
        <div style="display:flex;gap:8px;">
          <button id="prevBtn" class="btn btn-ghost" type="button">Previous</button>
          <button id="nextBtn" class="btn btn-ghost" type="button">Next</button>
        </div>
      </div>
    </div>
  </section>
</div>

<div id="detailModal" class="modal-bg hidden">
  <div class="card modal">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
      <h2 style="font-size:18px;">Submission Details</h2>
      <button id="closeModalBtn" class="btn btn-ghost" type="button">Close</button>
    </div>
    <div class="detail-grid">
      <div><div class="detail-label">ID / Status</div><div id="dMeta" class="detail-val"></div></div>
      <div><div class="detail-label">Game</div><div id="dGame" class="detail-val"></div></div>
      <div><div class="detail-label">UID</div><div id="dUid" class="detail-val mono"></div></div>
      <div><div class="detail-label">Name</div><div id="dName" class="detail-val"></div></div>
      <div><div class="detail-label">Message</div><div id="dMessage" class="detail-val"></div></div>
      <div><div class="detail-label">Created At (UTC)</div><div id="dCreated" class="detail-val"></div></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
      <button id="dCopyBtn" class="btn btn-ghost" type="button">Copy UID</button>
      <button id="dToggleBtn" class="btn btn-success" type="button">Mark as Read</button>
      <button id="dDeleteBtn" class="btn btn-danger" type="button">Delete</button>
    </div>
  </div>
</div>

<script>
(() => {
  const TOKEN_KEY = 'gameuid_admin_token';
  const PAGE_SIZE = 50;
  let token = sessionStorage.getItem(TOKEN_KEY) || '';
  let statusFilter = 'all';
  let searchQuery = '';
  let offset = 0;
  let total = 0;
  let activeItem = null;
  let searchTimer = null;

  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const loginForm = document.getElementById('loginForm');
  const tokenInput = document.getElementById('tokenInput');
  const loginBtn = document.getElementById('loginBtn');
  const loginError = document.getElementById('loginError');
  const dashError = document.getElementById('dashError');
  const rowsBody = document.getElementById('rowsBody');
  const statTotal = document.getElementById('statTotal');
  const statUnread = document.getElementById('statUnread');
  const pageInfo = document.getElementById('pageInfo');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const searchInput = document.getElementById('searchInput');
  const refreshBtn = document.getElementById('refreshBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const detailModal = document.getElementById('detailModal');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const dMeta = document.getElementById('dMeta');
  const dGame = document.getElementById('dGame');
  const dUid = document.getElementById('dUid');
  const dName = document.getElementById('dName');
  const dMessage = document.getElementById('dMessage');
  const dCreated = document.getElementById('dCreated');
  const dCopyBtn = document.getElementById('dCopyBtn');
  const dToggleBtn = document.getElementById('dToggleBtn');
  const dDeleteBtn = document.getElementById('dDeleteBtn');

  function showLogin(msg = '') {
    token = '';
    sessionStorage.removeItem(TOKEN_KEY);
    dashboardView.classList.add('hidden');
    detailModal.classList.add('hidden');
    loginView.classList.remove('hidden');
    loginError.textContent = msg;
  }

  function showDashboard() {
    loginView.classList.add('hidden');
    dashboardView.classList.remove('hidden');
    loginError.textContent = '';
  }

  async function apiFetch(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, Object.assign({}, options, { headers }));
    if (res.status === 401) {
      showLogin('Session expired or invalid token.');
      throw new Error('Unauthorized');
    }
    return res;
  }

  async function loadSubmissions() {
    dashError.textContent = '';
    const params = new URLSearchParams({
      status: statusFilter,
      limit: String(PAGE_SIZE),
      offset: String(offset)
    });
    if (searchQuery) params.set('q', searchQuery);

    try {
      const res = await apiFetch('/api/admin/submissions?' + params.toString());
      const data = await res.json();
      if (!res.ok || !data.ok) {
        dashError.textContent = data.message || 'Failed to load submissions.';
        return;
      }
      total = data.total || 0;
      statTotal.textContent = String(total);
      statUnread.textContent = String(data.unreadCount || 0);
      renderRows(data.items || []);
      const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      pageInfo.textContent = 'Page ' + currentPage + ' of ' + totalPages;
      prevBtn.disabled = offset <= 0;
      nextBtn.disabled = offset + PAGE_SIZE >= total;
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        dashError.textContent = 'Network error while loading submissions.';
      }
    }
  }

  function renderRows(items) {
    rowsBody.textContent = '';
    if (!items.length) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 7;
      td.className = 'empty';
      td.textContent = 'No submissions found.';
      tr.appendChild(td);
      rowsBody.appendChild(tr);
      return;
    }

    items.forEach((item) => {
      const tr = document.createElement('tr');

      const tdStatus = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge ' + (item.status === 'read' ? 'badge-read' : 'badge-unread');
      badge.textContent = item.status;
      tdStatus.appendChild(badge);
      tr.appendChild(tdStatus);

      const tdGame = document.createElement('td');
      tdGame.textContent = item.game_name;
      tr.appendChild(tdGame);

      const tdUid = document.createElement('td');
      tdUid.className = 'mono';
      tdUid.textContent = item.uid;
      tr.appendChild(tdUid);

      const tdName = document.createElement('td');
      tdName.textContent = item.name || 'Anonymous';
      tr.appendChild(tdName);

      const tdMsg = document.createElement('td');
      tdMsg.className = 'msg-preview';
      tdMsg.textContent = item.message || '';
      tr.appendChild(tdMsg);

      const tdCreated = document.createElement('td');
      tdCreated.textContent = item.created_at;
      tr.appendChild(tdCreated);

      const tdActions = document.createElement('td');
      const wrap = document.createElement('div');
      wrap.className = 'row-actions';

      const viewBtn = document.createElement('button');
      viewBtn.className = 'btn btn-ghost';
      viewBtn.type = 'button';
      viewBtn.textContent = 'Inspect';
      viewBtn.addEventListener('click', () => openDetail(item.id));
      wrap.appendChild(viewBtn);

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'btn btn-success';
      toggleBtn.type = 'button';
      toggleBtn.textContent = item.status === 'read' ? 'Mark Unread' : 'Mark Read';
      toggleBtn.addEventListener('click', () => toggleStatus(item));
      wrap.appendChild(toggleBtn);

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-danger';
      delBtn.type = 'button';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => deleteItem(item));
      wrap.appendChild(delBtn);

      tdActions.appendChild(wrap);
      tr.appendChild(tdActions);
      rowsBody.appendChild(tr);
    });
  }

  async function openDetail(id) {
    dashError.textContent = '';
    try {
      const res = await apiFetch('/api/admin/submissions/' + encodeURIComponent(id));
      const data = await res.json();
      if (!res.ok || !data.ok) {
        dashError.textContent = data.message || 'Could not load submission.';
        return;
      }
      activeItem = data.item;
      dMeta.textContent = '#' + activeItem.id + ' — ' + activeItem.status;
      dGame.textContent = activeItem.game_name;
      dUid.textContent = activeItem.uid;
      dName.textContent = activeItem.name || 'Anonymous';
      dMessage.textContent = activeItem.message || '(empty)';
      dCreated.textContent = activeItem.created_at;
      dToggleBtn.textContent = activeItem.status === 'read' ? 'Mark as Unread' : 'Mark as Read';
      detailModal.classList.remove('hidden');
    } catch (err) {
      if (err.message !== 'Unauthorized') dashError.textContent = 'Failed to fetch submission.';
    }
  }

  async function toggleStatus(item) {
    const nextStatus = item.status === 'read' ? 'unread' : 'read';
    try {
      const res = await apiFetch('/api/admin/submissions/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        dashError.textContent = data.message || 'Failed to update status.';
        return;
      }
      if (activeItem && activeItem.id === item.id) {
        activeItem.status = nextStatus;
        dMeta.textContent = '#' + activeItem.id + ' — ' + nextStatus;
        dToggleBtn.textContent = nextStatus === 'read' ? 'Mark as Unread' : 'Mark as Read';
      }
      await loadSubmissions();
    } catch (err) {
      if (err.message !== 'Unauthorized') dashError.textContent = 'Failed to update status.';
    }
  }

  async function deleteItem(item) {
    if (!confirm('Delete submission #' + item.id + ' (' + item.uid + ')? This cannot be undone.')) {
      return;
    }
    try {
      const res = await apiFetch('/api/admin/submissions/' + encodeURIComponent(item.id), {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        dashError.textContent = data.message || 'Failed to delete submission.';
        return;
      }
      if (activeItem && activeItem.id === item.id) {
        activeItem = null;
        detailModal.classList.add('hidden');
      }
      await loadSubmissions();
    } catch (err) {
      if (err.message !== 'Unauthorized') dashError.textContent = 'Failed to delete submission.';
    }
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.textContent = '';
    const candidate = tokenInput.value.trim();
    if (!candidate) return;
    loginBtn.disabled = true;
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: candidate })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        loginError.textContent = data.message || 'Invalid token.';
        return;
      }
      token = candidate;
      sessionStorage.setItem(TOKEN_KEY, token);
      tokenInput.value = '';
      showDashboard();
      await loadSubmissions();
    } catch {
      loginError.textContent = 'Network error. Please try again.';
    } finally {
      loginBtn.disabled = false;
    }
  });

  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      btn.classList.add('active');
      statusFilter = btn.dataset.status;
      offset = 0;
      loadSubmissions();
    });
  });

  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = searchInput.value.trim();
      offset = 0;
      loadSubmissions();
    }, 250);
  });

  prevBtn.addEventListener('click', () => {
    if (offset > 0) {
      offset = Math.max(0, offset - PAGE_SIZE);
      loadSubmissions();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (offset + PAGE_SIZE < total) {
      offset += PAGE_SIZE;
      loadSubmissions();
    }
  });

  refreshBtn.addEventListener('click', loadSubmissions);
  logoutBtn.addEventListener('click', () => showLogin());
  closeModalBtn.addEventListener('click', () => { detailModal.classList.add('hidden'); activeItem = null; });
  detailModal.addEventListener('click', (e) => {
    if (e.target === detailModal) { detailModal.classList.add('hidden'); activeItem = null; }
  });
  dCopyBtn.addEventListener('click', () => {
    if (activeItem && navigator.clipboard) {
      navigator.clipboard.writeText(activeItem.uid).catch(() => {});
    }
  });
  dToggleBtn.addEventListener('click', () => { if (activeItem) toggleStatus(activeItem); });
  dDeleteBtn.addEventListener('click', () => { if (activeItem) deleteItem(activeItem); });

  if (token) {
    showDashboard();
    loadSubmissions();
  }
})();
</script>
</body>
</html>`;
}

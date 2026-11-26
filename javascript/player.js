const API = '../php/player.php';
const LOGIN = 'login.html';
const NAV = [
    { page: 'dashboard', icon: 'dash', label: 'My Dashboard', href: 'dashboard.html' },
    { page: 'profile', icon: 'profile', label: 'My Profile', href: 'profile.html' },
    { page: 'team', icon: 'teams', label: 'My Team', href: 'my-team.html' },
    { page: 'statistics', icon: 'stats', label: 'My Statistics', href: 'my-statistics.html' },
    { page: 'games', icon: 'games', label: 'Game Information', href: 'games.html' },
    { page: 'announcements', icon: 'announce', label: 'Announcements', href: 'announcements.html' },
    { page: 'logs', icon: 'logs', label: 'Logs', href: 'logs.html' }
];

document.addEventListener('DOMContentLoaded', () => {
    renderNav();
    checkAuth();
    initAnnouncementNotifications();
});

function renderNav() {
    if (!document.getElementById('player-sidebar')) {
        const aside = document.createElement('aside');
        aside.className = 'sidebar player-sidebar';
        aside.id = 'player-sidebar';
        aside.innerHTML = `<div class="sidebar-header sidebar-brand">
            <img src="../images/logo.jpg" alt="CSU">
            <h2>CSU Volleyball System</h2>
            <span class="role-badge">Player</span>
        </div><nav class="sidebar-nav player-nav" id="player-nav"></nav>`;
        document.body.prepend(aside);
    }
    const n = document.getElementById('player-nav');
    if (!n) return;
    const cur = document.body.dataset.page || '';
    n.innerHTML = NAV.map(i => {
        const count = i.page === 'announcements' ? '<span class="nav-count" id="nav-ann-count" hidden>0</span>' : '';
        return `<a href="${i.href}" class="${i.page === cur ? 'active' : ''}"><span class="nav-ic nav-ic-${i.icon}"></span><span class="nav-label">${i.label}</span>${count}</a>`;
    }).join('');
    const side = n.closest('.sidebar, .player-sidebar');
    if (side && !side.querySelector('.sidebar-foot')) {
        side.insertAdjacentHTML('beforeend', '<div class="sidebar-foot">Play together<br>Grow stronger</div>');
    }
}

async function api(action, options = {}) {
    const url = action.includes('=') || action.includes('.php') ? action : `${API}?action=${action}`;
    const res = await fetch(url, options);
    const data = await res.json();
    if (res.status === 401 || data.message === 'Please log in first.') {
        try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
        location.replace(LOGIN);
        return data;
    }
    if (data.redirect && res.status === 403) {
        location.replace(data.redirect);
        return data;
    }
    return data;
}

async function checkAuth() {
    try {
        const d = await api('session');
        if (d.status !== 'success') return;
        const name = (d.user.first_name || '') + ' ' + (d.user.last_name || d.user.username || 'Player');
        const el = document.getElementById('username');
        if (el) el.textContent = name.trim();
        window.PLAYER_DATA = d;
        if (typeof onPlayerReady === 'function') onPlayerReady(d);
        startPlayerLiveSync(d);
    } catch {
        try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
        location.replace(LOGIN);
    }
}

function logout() {
    ensureLogoutModal();
    document.getElementById('logoutModal')?.classList.add('show');
}

function closeLogoutModal() {
    document.getElementById('logoutModal')?.classList.remove('show');
}

function confirmLogout() {
    localStorage.removeItem('username');
    localStorage.removeItem('userLoggedIn');
    location.replace('../php/logout.php');
}

function ensureLogoutModal() {
    if (document.getElementById('logoutModal')) return;
    document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-overlay" id="logoutModal">
            <div class="modal logout-modal">
                <h3>Confirm Logout</h3>
                <p>Are you sure you want to logout?</p>
                <div class="logout-actions">
                    <button type="button" class="logout-cancel-btn" id="logoutCancelBtn">Cancel</button>
                    <button type="button" class="logout-confirm-btn" id="logoutConfirmBtn">Logout</button>
                </div>
            </div>
        </div>`);
    const overlay = document.getElementById('logoutModal');
    overlay.addEventListener('click', function(e) {
        if (e.target === overlay) closeLogoutModal();
    });
    document.getElementById('logoutCancelBtn').addEventListener('click', closeLogoutModal);
    document.getElementById('logoutConfirmBtn').addEventListener('click', confirmLogout);
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') closeLogoutModal();
    });
}

function alertBox(id, msg, type = 'success') {
    const e = document.getElementById(id);
    if (!e) return;
    e.innerHTML = `<div class="alert alert-${type}">${msg}</div>`;
    setTimeout(() => { e.innerHTML = ''; }, 4500);
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function badge(s) {
    return `<span class="badge badge-${esc(s)}">${esc(s || '-')}</span>`;
}

function fmtDate(d) {
    return d ? new Date(d).toLocaleString('en-PH') : '-';
}

function initials(user) {
    const a = (user.first_name || user.username || 'P').charAt(0);
    const b = (user.last_name || '').charAt(0);
    return (a + b).toUpperCase();
}

const SEEN_ANN_KEY = 'user_seen_ann_ids';
const TOAST_ANN_KEY = 'user_toasted_ann_ids';
window._annUnread = 0;

function initAnnouncementNotifications() {
    const bar = document.querySelector('.header-right');
    if (bar && !document.getElementById('sa-bell')) {
        const bell = document.createElement('button');
        bell.id = 'sa-bell';
        bell.type = 'button';
        bell.className = 'sa-bell';
        bell.title = 'Notifications';
        bell.innerHTML = '🔔<span class="sa-bell-count" id="sa-bell-count" hidden>0</span>';
        bell.onclick = toggleNotifyPanel;
        bar.insertBefore(bell, bar.firstChild);
    }
    if (!document.getElementById('sa-notify-panel')) {
        document.body.insertAdjacentHTML('beforeend', `
            <div class="sa-notify-panel" id="sa-notify-panel">
                <div class="sa-notify-head">Announcements <button type="button" onclick="toggleNotifyPanel(false)">✕</button></div>
                <div id="sa-ann-notify-list"><div class="sa-notify-empty">No announcements.</div></div>
            </div>
            <div class="sa-toast-stack" id="sa-toast-stack"></div>`);
    }
    refreshAnnouncementNotifications(true);
    setInterval(() => refreshAnnouncementNotifications(false), 6000);
}

function toggleNotifyPanel(force) {
    const p = document.getElementById('sa-notify-panel');
    if (!p) return;
    if (force === false) p.classList.remove('show');
    else if (force === true) p.classList.add('show');
    else p.classList.toggle('show');
}

function setBadgeCount(id, n) {
    const el = document.getElementById(id);
    if (!el) return;
    if (n > 0) { el.hidden = false; el.textContent = n; }
    else { el.hidden = true; el.textContent = '0'; }
}

function seenAnnIds() {
    try { return JSON.parse(localStorage.getItem(SEEN_ANN_KEY) || '[]'); } catch (e) { return []; }
}

function isAnnUnread(id) {
    return !seenAnnIds().includes(String(id));
}

function markAnnSeen(id) {
    markAllAnnSeen([id]);
    refreshAnnouncementNotifications(true);
    if (typeof window.onAnnRead === 'function') window.onAnnRead(id);
}

function markAllAnnSeen(ids) {
    const seen = seenAnnIds();
    let changed = false;
    ids.forEach(id => {
        const sid = String(id);
        if (!seen.includes(sid)) {
            seen.push(sid);
            changed = true;
        }
    });
    if (changed) localStorage.setItem(SEEN_ANN_KEY, JSON.stringify(seen));
}

function renderAnnNotifyList(items) {
    const list = document.getElementById('sa-ann-notify-list');
    if (!list) return;
    const seen = seenAnnIds();
    list.innerHTML = items.length
        ? items.map(a => {
            const unread = !seen.includes(String(a.id));
            const snippet = (a.body || '').length > 90 ? (a.body || '').slice(0, 90) + '…' : (a.body || '');
            return `<div class="sa-notify-item${unread ? ' unread' : ''}" onclick="openAnnouncementNotify(${a.id})">
                <b>📢 ${esc(a.title || 'Announcement')}</b>
                <span>${esc(snippet)}</span>
                <span>From Super Admin · ${fmtDate(a.created_at)}</span>
              </div>`;
        }).join('')
        : '<div class="sa-notify-empty">No announcements.</div>';
}

async function refreshAnnouncementNotifications(isFirst) {
    try {
        const d = await api('announcement_inbox');
        if (d.status !== 'success') return;
        const items = d.announcements || [];
        const ids = items.map(a => String(a.id));
        const seen = seenAnnIds();
        window._annUnread = items.filter(a => !seen.includes(String(a.id))).length;
        renderAnnNotifyList(items);
        setBadgeCount('sa-bell-count', window._annUnread);
        setBadgeCount('nav-ann-count', window._annUnread);
        const toasted = JSON.parse(sessionStorage.getItem(TOAST_ANN_KEY) || '[]');
        if (isFirst) {
            sessionStorage.setItem(TOAST_ANN_KEY, JSON.stringify(ids));
            return;
        }
        const fresh = items.filter(a => !toasted.includes(String(a.id)));
        sessionStorage.setItem(TOAST_ANN_KEY, JSON.stringify(ids));
        if (fresh.length) {
            fresh.forEach(showAnnouncementToast);
            if (typeof window.onNewAnnouncement === 'function') window.onNewAnnouncement();
        }
    } catch (e) {}
}

function showAnnouncementToast(a) {
    const stack = document.getElementById('sa-toast-stack');
    if (!stack) return;
    const t = document.createElement('div');
    t.className = 'sa-toast';
    t.innerHTML = `<strong>New announcement</strong>${esc(a.title || '')}<br><small>From Super Admin</small>`;
    t.onclick = () => openAnnouncementNotify(a.id);
    stack.appendChild(t);
    setTimeout(() => t.remove(), 8000);
}

function openAnnouncementNotify(id) {
    if (typeof window.openAnnouncementView === 'function') {
        window.openAnnouncementView(id);
        return;
    }
    location.href = 'announcements.html?open=' + encodeURIComponent(id);
}

const STAT_ICONS = {
    team: '<path d="M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>',
    jersey: '<path d="M8 3 3 6l2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
    position: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    status: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    games: '<circle cx="12" cy="12" r="9"/><path d="M12 3c3 3 3 15 0 18M3 12h18M5 6c4 2 10 2 14 0M5 18c4-2 10-2 14 0"/>',
    wins: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    losses: '<path d="m3 7 6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    rate: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    points: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    kills: '<path d="m14.5 3.5 6 6-11 11-6-6z"/><path d="m3 21 4-4M13 7l4 4"/>',
    aces: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    blocks: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    digs: '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v4m0-1V4.5a1.5 1.5 0 0 1 3 0V10m0-.5V6a1.5 1.5 0 0 1 3 0v6"/><path d="M7 11a1.5 1.5 0 0 0-3 0v3c0 4 3 7 7 7h1a6 6 0 0 0 6-6v-3a1.5 1.5 0 0 0-3 0"/>',
    assists: '<path d="M11 17a4 4 0 0 1-8 0V8h4M13 7a4 4 0 0 1 8 0v9h-4"/><path d="m8 12 3 3 5-6"/>',
    errors: '<path d="M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    coach: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    rank: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'
};

function statIcon(name) {
    return '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (STAT_ICONS[name] || '') + '</svg>';
}

document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = statIcon(el.dataset.icon); });

// Re-render when an admin changes this player's team, jersey, position or status.
function playerSignature(d) {
    const p = d && d.player;
    return p ? [p.id, p.team_id, p.team_name, p.jersey_number, p.position, p.status].join('|') : 'none';
}

function startPlayerLiveSync(first) {
    if (window.__playerLiveSync) return;
    window.__playerLiveSync = true;
    let last = playerSignature(first);
    setInterval(async () => {
        if (document.hidden) return;
        try {
            const d = await api('session');
            if (d.status !== 'success') return;
            const sig = playerSignature(d);
            if (sig === last) return;
            last = sig;
            window.PLAYER_DATA = d;
            if (typeof window.onPlayerLiveUpdate === 'function') window.onPlayerLiveUpdate(d);
            else if (typeof onPlayerReady === 'function') onPlayerReady(d);
        } catch (e) {}
    }, 5000);
}

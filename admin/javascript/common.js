const API = '../php/';
const LOGIN = '../../html/login.html';
window.ADMIN_PRIVS = [];
let _authResolve;
const adminAuthReady = new Promise(resolve => { _authResolve = resolve; });

const NAV = [
    { page: 'dashboard', icon: 'dash', label: 'Dashboard', href: 'dashboard.html' },
    { page: 'users-players', icon: 'users', label: 'Account Management', href: 'users-players.html' },
    { page: 'registrations', icon: 'register', label: 'User Registration', href: 'registrations.html' },
    { page: 'teams', icon: 'teams', label: 'Team Management', href: 'teams.html' },
    { page: 'games', icon: 'games', label: 'Games', href: 'games.html', needAny: ['schedule_game', 'update_score', 'cancel_game'] },
    { page: 'statistics', icon: 'stats', label: 'Statistics', href: 'statistics.html' },
    { page: 'announcements', icon: 'announce', label: 'Announcements', href: 'announcements.html' },
    { page: 'logs', icon: 'logs', label: 'Logs', href: 'logs.html' },
    { page: 'profile', icon: 'profile', label: 'My Profile', href: 'profile.html' }
];

document.addEventListener('DOMContentLoaded', () => { renderNav(); checkAuth(); watchSession(); initRegistrationNotifications(); initAnnouncementNotifications(); initRequestDecisionNotifications(); logCurrentModuleOpen(); });

function logCurrentModuleOpen() {
    const page = document.body && document.body.dataset ? document.body.dataset.page : '';
    if (!page) return;
    const fd = new FormData();
    fd.append('action', 'open_module');
    fd.append('module', page);
    fetch(API + 'audit_event.php', { method: 'POST', body: fd, credentials: 'same-origin' }).catch(() => {});
}

function whenAuthReady(fn) {
    return adminAuthReady.then(fn);
}

function hasPriv(key) {
    if (key === 'view_statistics' || key === 'approve_registration' || key === 'reject_registration') return true;
    return Array.isArray(window.ADMIN_PRIVS) && window.ADMIN_PRIVS.includes(key);
}

function privBtn(key, html) {
    return hasPriv(key) ? html : '';
}

function canActOnAccount(u) {
    const role = (u && u.role) || 'user';
    if (role === 'super_admin') return false;
    if (role !== 'admin') return true;
    const myId = String((window.ADMIN_USER && (window.ADMIN_USER.id_number || window.ADMIN_USER.id)) || '');
    const uid = String((u && (u.id_number || u.id)) || '');
    if (myId && uid && uid === myId) return true;
    return hasPriv('manage_other_admins');
}

function renderNav() {
    const n = document.getElementById('sidebar-nav');
    if (!n) return;
    const c = document.body.dataset.page || '';
    n.innerHTML = NAV.filter(i => !i.needAny || i.needAny.some(hasPriv)).map(i => {
        let count = '';
        if (i.page === 'registrations') count = '<span class="nav-count" id="nav-reg-count" hidden>0</span>';
        if (i.page === 'announcements') count = '<span class="nav-count" id="nav-ann-count" hidden>0</span>';
        return `<a href="${i.href}" class="${i.page === c ? 'active' : ''}"><span class="nav-ic nav-ic-${i.icon}"></span><span class="nav-label">${i.label}</span>${count}</a>`;
    }).join('');
    const side = n.closest('.sidebar');
    if (side && !side.querySelector('.sidebar-foot')) {
        side.insertAdjacentHTML('beforeend', '<div class="sidebar-foot">Play together<br>Grow stronger</div>');
    }
}

async function checkAuth() {
    try {
        const d = await fetch(API + 'session.php').then(r => r.json());
        if ((d.status === 'need_profile' || d.status === 'need_password' || d.status === 'need_questions' || d.status === 'wrong_panel') && d.redirect) {
            location.replace(d.redirect);
            return;
        }
        if (d.status !== 'success') {
            try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
            location.replace(LOGIN);
            return;
        }
        window.ADMIN_PRIVS = Array.isArray(d.user.privileges) ? d.user.privileges : [];
        window.ADMIN_USER = d.user || {};
        const e = document.getElementById('user-name');
        if (e) e.textContent = d.user.full_name || d.user.username;
        showTopbarWelcome(d.user);
        renderNav();
        _authResolve();
    } catch {
        try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
        location.replace(LOGIN);
    }
}

function showTopbarWelcome(user) {
    const name = String((user && (user.full_name || user.username)) || '').trim();
    const top = document.querySelector('.topbar > div');
    if (!top) return;
    let el = document.getElementById('welcome-user');
    if (!el) {
        el = document.createElement('span');
        el.id = 'welcome-user';
        el.className = 'topbar-welcome';
        top.insertBefore(el, top.firstChild);
    }
    const safe = String(name).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    el.innerHTML = name ? ('Welcome, <strong>' + safe + '</strong>') : '';
}

function watchSession() {
    if (window._sessionWatch) return;
    window._sessionWatch = setInterval(async () => {
        try {
            const r = await fetch(API + 'session.php', { cache: 'no-store' });
            const d = await r.json();
            if ((d.status === 'need_profile' || d.status === 'need_password' || d.status === 'need_questions' || d.status === 'wrong_panel') && d.redirect) {
                location.replace(d.redirect);
                return;
            }
            if (d.status !== 'success' || d.reason === 'logged_out') {
                try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
                location.replace(LOGIN);
            }
        } catch (e) {}
    }, 3000);
}

async function api(u, o = {}) { return fetch(API + u, o).then(r => r.json()); }

function alertBox(id, msg, t = 'success') {
    const e = document.getElementById(id);
    if (!e) return;
    e.innerHTML = `<div class="alert alert-${t}">${msg}</div>`;
    setTimeout(() => e.innerHTML = '', 4500);
}

function logout() {
    ensureLogoutModal();
    openModal('logoutModal');
}

function confirmLogout() {
    fetch('../../php/logout.php').then(() => {
        localStorage.removeItem('userLoggedIn');
        location.replace(LOGIN);
    });
}

function ensureLogoutModal() {
    if (document.getElementById('logoutModal')) return;
    document.body.insertAdjacentHTML('beforeend', `
        <div class="modal-overlay" id="logoutModal">
            <div class="modal logout-modal">
                <h3>Confirm Logout</h3>
                <p>Are you sure you want to logout?</p>
                <div class="action-btns">
                    <button type="button" class="btn btn-outline" onclick="closeModal('logoutModal')">Cancel</button>
                    <button type="button" class="btn btn-primary" onclick="confirmLogout()">Logout</button>
                </div>
            </div>
        </div>`);
    const overlay = document.getElementById('logoutModal');
    overlay.addEventListener('click', function(e) {
        if (e.target === overlay) closeModal('logoutModal');
    });
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') closeModal('logoutModal');
    });
}

function openModal(id) { document.getElementById(id)?.classList.add('show'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('show'); }

function recordDisplayName(id, type) {
    if (typeof userCache !== 'undefined' && userCache[id]) {
        const u = userCache[id];
        const n = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
        return n || u.username || 'this account';
    }
    return type === 'player' ? 'this player' : 'this account';
}

function askConfirm(title, message, confirmText, confirmClass, cancelText) {
    return new Promise(resolve => {
        if (!document.getElementById('confirmActionModal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div class="modal-overlay" id="confirmActionModal" style="z-index:1150">
                    <div class="modal logout-modal">
                        <h3 id="confirmActionTitle">Confirm</h3>
                        <p id="confirmActionMessage">Are you sure?</p>
                        <div class="action-btns" style="display:flex;justify-content:space-between;gap:.65rem;flex-wrap:wrap">
                            <button type="button" class="btn btn-outline" id="confirmActionCancel">Cancel</button>
                            <button type="button" class="btn btn-primary" id="confirmActionYes">Yes</button>
                        </div>
                    </div>
                </div>`);
        }
        const overlay = document.getElementById('confirmActionModal');
        const yesBtn = document.getElementById('confirmActionYes');
        const cancelBtn = document.getElementById('confirmActionCancel');
        document.getElementById('confirmActionTitle').textContent = title || 'Confirm';
        document.getElementById('confirmActionMessage').textContent = message || 'Are you sure?';
        yesBtn.textContent = confirmText || 'Yes';
        yesBtn.className = confirmClass || 'btn btn-primary';
        cancelBtn.textContent = cancelText || 'Cancel';
        cancelBtn.className = 'btn btn-outline';
        const finish = (ok) => {
            overlay.onclick = null;
            yesBtn.onclick = null;
            cancelBtn.onclick = null;
            closeModal('confirmActionModal');
            resolve(!!ok);
        };
        yesBtn.onclick = () => finish(true);
        cancelBtn.onclick = () => finish(false);
        overlay.onclick = (e) => { if (e.target === overlay) finish(false); };
        openModal('confirmActionModal');
    });
}
function badge(s) { return `<span class="badge badge-${s}">${s}</span>`; }
function roleBadge(r) {
    const m = { super_admin: 'badge-super', admin: 'badge-admin', user: 'badge-user' };
    const labels = { super_admin: 'Super Admin', admin: 'Administrator', user: 'User' };
    return `<span class="badge ${m[r] || 'badge-user'}">${labels[r] || r || 'User'}</span>`;
}
function fmtDate(d) { return d ? new Date(d).toLocaleString('en-PH') : '-'; }
function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function requestPreviewHtml(info) {
    if (!info) return '<em>Record not found</em>';
    const name = [info.first_name, info.middle_name, info.last_name, info.suffix].filter(Boolean).join(' ')
        || [info.first_name, info.last_name].filter(Boolean).join(' ')
        || '-';
    return `<div class="detail-box">
        <b>Name:</b> ${esc(name)}<br>
        <b>Username:</b> ${esc(info.username || '-')}<br>
        <b>Email:</b> ${esc(info.email || '-')}
    </div>`;
}

const REQUEST_COPY = {
    delete: {
        title: 'Send Delete Request to Super Admin',
        notice: 'This will <b>not</b> delete the record. Super Admin will review Name, Username, and Email.',
        btnClass: 'btn btn-danger',
        btnText: 'Send Delete Request'
    },
    block: {
        title: 'Send Block Request to Super Admin',
        notice: 'This will <b>not</b> block the account yet. Super Admin must approve first.',
        btnClass: 'btn btn-warning',
        btnText: 'Send Block Request'
    },
    unblock: {
        title: 'Send Unblock Request to Super Admin',
        notice: 'This will <b>not</b> unblock the account yet. Super Admin must approve first.',
        btnClass: 'btn btn-success',
        btnText: 'Send Unblock Request'
    }
};

function ensureDeleteModal() {
    if (document.getElementById('deleteRequestModal')) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="modal-overlay" id="deleteRequestModal"><div class="modal modal-wide">
        <h3 id="req-modal-title">Send Request to Super Admin</h3>
        <p class="notice" id="req-modal-notice"></p>
        <div id="delete-preview"></div>
        <div class="action-btns" style="margin-top:1rem">
            <button type="button" class="btn btn-danger" id="delete-submit-btn">Send to Super Admin</button>
            <button type="button" class="btn btn-outline" onclick="closeModal('deleteRequestModal')">Cancel</button>
        </div>
    </div></div>`;
    document.body.appendChild(wrap.firstElementChild);
}

function requestDelete(type, id) {
    return requestAdminAction('delete', type, id);
}

async function loadAccountForRequest(id) {
    const cached = (typeof userCache !== 'undefined' && userCache[id]) ? userCache[id] : null;
    if (cached) {
        const account = Object.assign({}, cached);
        account.full_name = [cached.first_name, cached.middle_name, cached.last_name, cached.suffix].filter(Boolean).join(' ')
            || [cached.first_name, cached.last_name].filter(Boolean).join(' ');
        return account;
    }
    try {
        const info = await api(`users.php?action=view&id=${encodeURIComponent(id)}`);
        if (info.status === 'success' && info.account) {
            const account = info.account;
            account.full_name = info.account.name || '';
            return account;
        }
    } catch (e) {}
    return null;
}

async function requestAdminAction(requestType, type, id) {
    const need = { delete: 'delete_user_player', block: 'block_user', unblock: 'unblock_user' }[requestType];
    if (need && !hasPriv(need)) {
        alertBox('alert-box', 'You do not have permission for this action.', 'error');
        return;
    }
    if (type === 'account') {
        const cached = (typeof userCache !== 'undefined' && userCache[id]) ? userCache[id] : null;
        if (cached && !canActOnAccount(cached)) {
            alertBox('alert-box', 'You cannot edit, block, or delete another Administrator unless Super Admin grants that privilege.', 'error');
            return;
        }
    }

    // Block / Unblock / Delete: one-step Request modal (account card + reason + password [+ ID for delete])
    if ((requestType === 'block' || requestType === 'unblock' || requestType === 'delete') && type === 'account') {
        if (typeof askAccountStatusAction !== 'function') {
            alertBox('alert-box', 'Could not open the confirmation form. Please refresh and try again.', 'error');
            return;
        }
        const account = await loadAccountForRequest(id);
        let confirmed;
        if (requestType === 'delete') {
            confirmed = await askAccountStatusAction({
                title: 'Request Delete',
                hint: 'Review this account, enter a reason, then submit for Super Administrator approval.',
                reasonPlaceholder: 'Why should Super Admin delete this account?',
                account: account,
                confirmLabel: 'Submit Request',
                confirmTone: 'request_delete',
                warningText: 'Deleting is permanent once approved. This request needs Super Administrator approval.'
            });
        } else {
            const isBlock = requestType === 'block';
            confirmed = await askAccountStatusAction({
                title: isBlock ? 'Request Block' : 'Request Unblock',
                hint: 'Review this account, enter a reason, then submit for Super Administrator approval.',
                reasonPlaceholder: isBlock
                    ? 'Why should Super Admin block this account?'
                    : 'Why should Super Admin unblock this account?',
                account: account,
                confirmLabel: 'Submit Request',
                confirmTone: isBlock ? 'request_block' : 'request_unblock',
                warningText: isBlock
                    ? 'This request needs Super Administrator approval before the account is blocked.'
                    : 'This request needs Super Administrator approval before the account is unblocked.'
            });
        }
        if (!confirmed) return;
        const fd = new FormData();
        fd.append('action', 'submit');
        fd.append('request_type', requestType);
        fd.append('target_type', type);
        fd.append('target_id', id);
        fd.append('reason', confirmed.reason || '');
        fd.append('confirm_password', confirmed.password || '');
        const res = await api('delete_request.php', { method: 'POST', body: fd });
        alertBox('alert-box', res.message, res.status === 'success' ? 'success' : 'error');
        if (res.status === 'success') {
            if (typeof loadUsers === 'function') loadUsers();
            if (typeof load === 'function' && typeof cur !== 'undefined') load(cur, typeof currentPage === 'number' ? currentPage : 1);
        }
        return;
    }

    if (typeof askLoginPassword !== 'function') {
        alertBox('alert-box', 'Could not open password confirmation. Please refresh and try again.', 'error');
        return;
    }
    const result = await askLoginPassword('Confirm Password', 'Enter your login password to continue.');
    if (!result) return;

    const fd = new FormData();
    fd.append('action', 'submit');
    fd.append('request_type', requestType);
    fd.append('target_type', type);
    fd.append('target_id', id);
    fd.append('confirm_password', typeof result === 'string' ? result : (result.password || ''));
    const res = await api('delete_request.php', { method: 'POST', body: fd });
    alertBox('alert-box', res.message, res.status === 'success' ? 'success' : 'error');
    if (res.status === 'success') {
        if (typeof loadUsers === 'function') loadUsers();
        if (typeof load === 'function' && typeof cur !== 'undefined') load(cur, typeof currentPage === 'number' ? currentPage : 1);
    }
}

async function cancelAdminRequest(requestType, type, id, requestId) {
    const label = requestType === 'unblock' ? 'Unblock' : (requestType === 'delete' ? 'Delete' : 'Block');
    const name = recordDisplayName(id, type);
    const ok = await askConfirm(
        'Cancel ' + label + ' Request',
        'Cancel your ' + label.toLowerCase() + ' request for ' + name + '?',
        'Cancel Request',
        'btn btn-danger',
        'Keep Request'
    );
    if (!ok) return;
    const fd = new FormData();
    fd.append('action', 'cancel');
    if (requestId) fd.append('request_id', String(requestId));
    fd.append('request_type', requestType);
    fd.append('target_type', type);
    fd.append('target_id', id);
    const res = await api('delete_request.php', { method: 'POST', body: fd });
    const already = res && (res.code === 'already_processed' || /already processed/i.test(String(res.message || '')));
    alertBox('alert-box', already ? 'This request was already processed.' : res.message,
        res.status === 'success' ? 'success' : 'error');
    if (typeof loadUsers === 'function') loadUsers();
}

const SEEN_REG_KEY = 'admin_seen_reg_ids';

function initRegistrationNotifications() {
    refreshRegistrationNotifications(true);
    setInterval(() => refreshRegistrationNotifications(false), 6000);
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

async function refreshRegistrationNotifications(isFirst) {
    try {
        const d = await api('registrations.php?action=notifications');
        if (d.status !== 'success') return;
        const items = d.items || [];
        setBadgeCount('nav-reg-count', items.length);
        setAdminBellTotal();
        const list = document.getElementById('sa-reg-notify-list');
        if (list) {
            list.innerHTML = items.length
                ? items.map(it => `<div class="sa-notify-item" onclick="location.href='registrations.html'">
                    <b>📝 New registration: ${esc(it.name || it.username)}</b>
                    <span>ID No.: ${esc(it.id_number || '-')} · Username: ${esc(it.username || '-')}</span>
                    <span>${fmtDate(it.created_at)}</span>
                  </div>`).join('')
                : '<div class="sa-notify-empty">No pending registrations.</div>';
        }
        const ids = items.map(it => String(it.id));
        const seen = JSON.parse(sessionStorage.getItem(SEEN_REG_KEY) || '[]');
        const fresh = items.filter(it => !seen.includes(String(it.id)));
        if (isFirst) {
            sessionStorage.setItem(SEEN_REG_KEY, JSON.stringify(ids));
            return;
        }
        sessionStorage.setItem(SEEN_REG_KEY, JSON.stringify(ids));
        if (fresh.length) {
            if (typeof window.onNewRegistration === 'function') window.onNewRegistration();
        }
    } catch (e) {}
}

function showRegistrationToast(it) {
    const stack = document.getElementById('sa-toast-stack');
    if (!stack) return;
    const t = document.createElement('div');
    t.className = 'sa-toast';
    t.innerHTML = `<strong>New user registration</strong>${esc(it.name || it.username)}<br><small>ID No.: ${esc(it.id_number || '-')} · ${esc(it.username || '')}</small>`;
    t.onclick = () => { location.href = 'registrations.html'; };
    stack.appendChild(t);
    setTimeout(() => t.remove(), 8000);
}

const SEEN_ANN_KEY = 'admin_seen_ann_ids';
const TOAST_ANN_KEY = 'admin_toasted_ann_ids';
window._annUnread = 0;

function setAdminBellTotal() {
    const reg = Number(document.getElementById('nav-reg-count')?.textContent || 0);
    setBadgeCount('sa-bell-count', reg + (window._annUnread || 0));
    setBadgeCount('nav-ann-count', window._annUnread || 0);
}

function initAnnouncementNotifications() {
    refreshAnnouncementNotifications(true);
    setInterval(() => refreshAnnouncementNotifications(false), 6000);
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
        const d = await api('announcements.php?action=inbox');
        if (d.status !== 'success') return;
        const items = d.announcements || [];
        const ids = items.map(a => String(a.id));
        const seen = seenAnnIds();
        window._annUnread = items.filter(a => !seen.includes(String(a.id))).length;
        renderAnnNotifyList(items);
        setAdminBellTotal();
        const toasted = JSON.parse(sessionStorage.getItem(TOAST_ANN_KEY) || '[]');
        if (isFirst) {
            sessionStorage.setItem(TOAST_ANN_KEY, JSON.stringify(ids));
            return;
        }
        const fresh = items.filter(a => !toasted.includes(String(a.id)));
        sessionStorage.setItem(TOAST_ANN_KEY, JSON.stringify(ids));
        if (fresh.length) {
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

/* ---- Request decision notifications (delete / block requests approved or rejected) ---- */
window._reqNotices = [];
window._reqUnread = null;

const REQ_ICON_BELL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
const REQ_ICON_OK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const REQ_ICON_NO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

function initRequestDecisionNotifications() {
    const host = document.querySelector('.topbar > div');
    if (!host || document.getElementById('req-bell')) return;
    const css = document.createElement('style');
    css.textContent = `
.req-bell{position:relative;display:inline-flex;align-items:center;justify-content:center;background:#fff;border:1px solid #E2E8F0;border-radius:10px;width:38px;height:38px;cursor:pointer;color:#475569;margin-right:.6rem;vertical-align:middle;transition:background .15s,border-color .15s,color .15s}
.req-bell:hover,.req-bell[aria-expanded="true"]{background:#F8FAFC;border-color:#CBD5E1;color:#0F172A}
.req-bell:focus-visible{outline:2px solid #F97316;outline-offset:2px}
.req-bell-count{position:absolute;top:-6px;right:-6px;background:#dc2626;color:#fff;min-width:18px;height:18px;border-radius:9px;font-size:.65rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;padding:0 .3rem;border:2px solid #fff;box-sizing:content-box}
.req-bell-count[hidden]{display:none}
.req-panel{position:fixed;width:380px;max-width:calc(100vw - 16px);max-height:min(520px,calc(100vh - 90px));display:none;flex-direction:column;background:#fff;border:1px solid #E2E8F0;border-radius:14px;box-shadow:0 12px 32px rgba(15,23,42,.14);z-index:1200;overflow:hidden}
.req-panel.show{display:flex;animation:reqPop .16s ease}
@keyframes reqPop{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.req-head{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.9rem 1rem;border-bottom:1px solid #F1F5F9}
.req-head h4{margin:0;font-size:.95rem;color:#0F172A}
.req-head .req-sub{display:block;font-size:.75rem;color:#64748B;margin-top:.1rem}
.req-link{background:none;border:none;padding:.25rem .4rem;border-radius:6px;color:#C2410C;font-size:.78rem;font-weight:600;cursor:pointer;transition:background .15s}
.req-link:hover:not(:disabled){background:#FFF7ED}
.req-link:disabled{color:#94A3B8;cursor:default}
.req-list{overflow-y:auto;flex:1}
.req-item{position:relative;display:flex;gap:.75rem;padding:.8rem 1rem .8rem 1.1rem;border-bottom:1px solid #F1F5F9;cursor:pointer;transition:background .15s}
.req-item:last-child{border-bottom:none}
.req-item:hover{background:#F8FAFC}
.req-item.unread{background:#FFFBF5}
.req-item.unread:hover{background:#FFF7ED}
.req-item.unread::before{content:"";position:absolute;left:.45rem;top:1.35rem;width:6px;height:6px;border-radius:50%;background:#F97316}
.req-ic{flex:none;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.req-ic.approved{background:#DCFCE7;color:#15803D}.req-ic.rejected{background:#FEE2E2;color:#B91C1C}
.req-body{min-width:0;flex:1}
.req-title{display:flex;align-items:center;justify-content:space-between;gap:.5rem;font-size:.86rem;font-weight:600;color:#0F172A}
.req-meta{font-size:.78rem;color:#64748B;margin-top:.15rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.req-foot{display:flex;align-items:center;justify-content:space-between;margin-top:.35rem;font-size:.74rem;color:#94A3B8}
.req-foot .req-link{padding:0 .2rem;font-size:.74rem}
.req-tag{flex:none;display:inline-block;padding:.05rem .5rem;border-radius:999px;font-size:.68rem;font-weight:700}
.req-tag.approved{background:#DCFCE7;color:#166534}.req-tag.rejected{background:#FEE2E2;color:#991B1B}.req-tag.pending{background:#FEF3C7;color:#92400E}
.req-empty{padding:2.2rem 1rem;text-align:center;color:#64748B;font-size:.85rem}
.req-empty svg{display:block;margin:0 auto .6rem;color:#CBD5E1}
.req-modal{position:fixed;inset:0;background:rgba(15,23,42,.45);display:none;align-items:center;justify-content:center;padding:1rem;z-index:1300}
.req-modal.show{display:flex}
.req-card{background:#fff;border-radius:14px;width:100%;max-width:480px;max-height:calc(100vh - 2rem);overflow-y:auto;box-shadow:0 20px 50px rgba(15,23,42,.25);animation:reqPop .16s ease}
.req-card-head{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:1rem 1.2rem;border-bottom:1px solid #F1F5F9}
.req-card-head h3{margin:0;font-size:1rem;color:#0F172A;display:flex;align-items:center;gap:.6rem}
.req-x{background:none;border:none;font-size:1.4rem;line-height:1;color:#64748B;cursor:pointer;border-radius:6px;padding:.1rem .45rem}
.req-x:hover{background:#F1F5F9;color:#0F172A}
.req-summary{margin:1rem 1.2rem 0;padding:.7rem .85rem;border-radius:10px;font-size:.85rem;line-height:1.5}
.req-summary.approved{background:#F0FDF4;color:#166534}.req-summary.rejected{background:#FEF2F2;color:#991B1B}
.req-dl{display:grid;grid-template-columns:140px 1fr;gap:.6rem 1rem;margin:0;padding:1rem 1.2rem;font-size:.85rem}
.req-dl dt{color:#64748B}.req-dl dd{margin:0;color:#0F172A;word-break:break-word}
.req-card-foot{display:flex;justify-content:flex-end;padding:.8rem 1.2rem;border-top:1px solid #F1F5F9}
@media(max-width:520px){.req-dl{grid-template-columns:1fr;gap:.1rem}.req-dl dd{margin-bottom:.5rem}}`;
    document.head.appendChild(css);
    host.insertAdjacentHTML('afterbegin', `<button type="button" class="req-bell" id="req-bell" title="Notifications" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${REQ_ICON_BELL}<span class="req-bell-count" id="req-bell-count" hidden>0</span></button>`);
    document.body.insertAdjacentHTML('beforeend', `<div class="req-panel" id="req-panel" role="dialog" aria-label="Notifications">
        <div class="req-head"><div><h4>Notifications</h4><span class="req-sub" id="req-sub">No unread</span></div><button type="button" class="req-link" id="req-read-all">Mark all as read</button></div>
        <div class="req-list" id="req-list"></div></div>
        <div class="req-modal" id="req-modal" role="dialog" aria-modal="true" aria-labelledby="req-modal-title"><div class="req-card" id="req-card"></div></div>`);
    document.getElementById('req-bell').addEventListener('click', e => { e.stopPropagation(); toggleRequestPanel(); });
    document.getElementById('req-panel').addEventListener('click', e => e.stopPropagation());
    document.addEventListener('click', () => toggleRequestPanel(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeRequestDetail(); toggleRequestPanel(false); } });
    window.addEventListener('resize', positionRequestPanel);
    document.getElementById('req-modal').addEventListener('click', e => { if (e.target.id === 'req-modal') closeRequestDetail(); });
    document.getElementById('req-read-all').addEventListener('click', async () => {
        await fetch(API + 'request_notifications.php?action=read_all', { credentials: 'same-origin' });
        refreshRequestDecisionNotifications();
    });
    refreshRequestDecisionNotifications();
    setInterval(refreshRequestDecisionNotifications, 6000);
}

function positionRequestPanel() {
    const p = document.getElementById('req-panel'), b = document.getElementById('req-bell');
    if (!p || !b) return;
    const r = b.getBoundingClientRect();
    const w = Math.min(380, window.innerWidth - 16);
    p.style.top = (r.bottom + 8) + 'px';
    p.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + 'px';
}

function toggleRequestPanel(force) {
    const p = document.getElementById('req-panel'), b = document.getElementById('req-bell');
    if (!p) return;
    const show = typeof force === 'boolean' ? force : !p.classList.contains('show');
    if (show) positionRequestPanel();
    p.classList.toggle('show', show);
    if (b) b.setAttribute('aria-expanded', String(show));
}

function reqTitle(n) {
    const k = String(n.request_type || 'delete');
    return k.charAt(0).toUpperCase() + k.slice(1) + ' Request ' + (n.decision === 'approved' ? 'Approved' : 'Rejected');
}

function reqTag(n) {
    return `<span class="req-tag ${n.decision === 'approved' ? 'approved' : 'rejected'}">${n.decision === 'approved' ? 'Approved' : 'Rejected'}</span>`;
}

function renderRequestNotices() {
    const list = document.getElementById('req-list');
    if (!list) return;
    const items = window._reqNotices;
    list.innerHTML = items.length ? items.map(n => {
        const ok = n.decision === 'approved';
        return `<div class="req-item${n.is_read ? '' : ' unread'}" data-id="${n.id}" role="button" tabindex="0">
            <div class="req-ic ${ok ? 'approved' : 'rejected'}">${ok ? REQ_ICON_OK : REQ_ICON_NO}</div>
            <div class="req-body">
                <div class="req-title"><span>${esc(reqTitle(n))}</span>${reqTag(n)}</div>
                <div class="req-meta">${esc(n.target_name)}${n.reviewer ? ' · by ' + esc(n.reviewer) : ''}</div>
                <div class="req-foot"><span>${fmtDate(n.created_at)}</span><button type="button" class="req-link">View details</button></div>
            </div></div>`;
    }).join('') : `<div class="req-empty">${REQ_ICON_BELL.replace('width="20" height="20"', 'width="32" height="32"')}No notifications yet.</div>`;
    list.querySelectorAll('.req-item').forEach(el => {
        const open = () => openRequestNotice(Number(el.dataset.id));
        el.addEventListener('click', open);
        el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
}

function openRequestNotice(id) {
    const n = window._reqNotices.find(x => x.id === id);
    if (!n) return;
    const ok = n.decision === 'approved';
    const me = (window.ADMIN_USER && (window.ADMIN_USER.full_name || window.ADMIN_USER.username)) || '—';
    const kind = String(n.request_type || 'delete');
    document.getElementById('req-card').innerHTML = `
        <div class="req-card-head"><h3 id="req-modal-title"><span class="req-ic ${ok ? 'approved' : 'rejected'}">${ok ? REQ_ICON_OK : REQ_ICON_NO}</span>${esc(reqTitle(n))}</h3><button type="button" class="req-x" aria-label="Close" onclick="closeRequestDetail()">&times;</button></div>
        <div class="req-summary ${ok ? 'approved' : 'rejected'}">${esc(n.message)}</div>
        <dl class="req-dl">
            <dt>Request type</dt><dd>${esc(kind.charAt(0).toUpperCase() + kind.slice(1))} account</dd>
            <dt>Target account</dt><dd>${esc(n.target_name)}</dd>
            <dt>Requested by</dt><dd>${esc(me)}</dd>
            <dt>Your reason</dt><dd>${esc(n.request_reason || '—')}</dd>
            <dt>Final decision</dt><dd>${reqTag(n)}</dd>
            <dt>Reviewed by</dt><dd>${esc(n.reviewer || '—')}</dd>
            <dt>Decision date</dt><dd>${n.reviewed_at ? fmtDate(n.reviewed_at) : '—'}</dd>
            ${!ok && n.rejection_reason ? `<dt>Rejection reason</dt><dd>${esc(n.rejection_reason)}</dd>` : ''}
        </dl>
        <div class="req-card-foot"><button type="button" class="btn" onclick="closeRequestDetail()">Close</button></div>`;
    document.getElementById('req-modal').classList.add('show');
    toggleRequestPanel(false);
    if (!n.is_read) {
        n.is_read = 1;
        fetch(API + 'request_notifications.php?action=read&id=' + id, { credentials: 'same-origin' }).then(refreshRequestDecisionNotifications).catch(() => {});
    }
}

function closeRequestDetail() {
    document.getElementById('req-modal')?.classList.remove('show');
}

async function refreshRequestDecisionNotifications() {
    try {
        const d = await api('request_notifications.php?action=list');
        if (d.status !== 'success') return;
        window._reqNotices = d.items || [];
        renderRequestNotices();
        const unread = d.unread || 0;
        setBadgeCount('req-bell-count', unread);
        const sub = document.getElementById('req-sub');
        if (sub) sub.textContent = unread ? unread + ' unread' : 'All caught up';
        const all = document.getElementById('req-read-all');
        if (all) all.disabled = !unread;
        // A new decision arrived: refresh the account table so statuses update without a manual reload.
        if (window._reqUnread !== null && unread > window._reqUnread && typeof loadUsers === 'function') loadUsers();
        window._reqUnread = unread;
    } catch (e) {}
}

const PAGE_SIZES = [5, 10, 15, 25, 50, 100, 250, 500, 100000];
const ALL_ROWS = 100000;
const ROWS_PREF_KEY = 'csu_rows_per_page';

function isValidPerPage(n) {
  return PAGE_SIZES.includes(n) || (n > 100 && n % 50 === 0 && n < ALL_ROWS);
}

function savedPerPage() {
    try {
        const n = parseInt(localStorage.getItem(ROWS_PREF_KEY) || '', 10);
        if (isValidPerPage(n)) return n;
    } catch (e) {}
    return 25;
}

function savePerPage(n) {
    const v = parseInt(n, 10);
    if (!isValidPerPage(v)) return;
    try { localStorage.setItem(ROWS_PREF_KEY, String(v)); } catch (e) {}
}

function currentPerPage(selectId) {
    const saved = savedPerPage();
    const el = document.getElementById(selectId || 'per-page');
    if (el) el.value = String(saved);
    return saved;
}

function pagerQuery(page, selectId) {
    return `page=${encodeURIComponent(page || 1)}&per_page=${currentPerPage(selectId)}`;
}

function paginateRows(rows, page, selectId) {
    const list = Array.isArray(rows) ? rows : [];
    const per = currentPerPage(selectId);
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / per) || 1);
    let p = Math.max(1, parseInt(page, 10) || 1);
    if (p > pages) p = pages;
    const start = (p - 1) * per;
    return { slice: list.slice(start, start + per), total, page: p, pages, per_page: per };
}

function renderTablePager(elId, data, onPageFn, selectId) {
    const el = document.getElementById(elId || 'pager');
    if (!el) return;
    const total = Number(data.total || 0);
    const pages = Number(data.pages || 1);
    const page = Number(data.page || 1);
    const sid = selectId || 'per-page';
    const per = savedPerPage();
    const start = total === 0 ? 0 : ((page - 1) * per) + 1;
    const end = Math.min(page * per, total);
    let from = Math.max(1, page - 2);
    let to = Math.min(pages, from + 4);
    from = Math.max(1, to - 4);
    // Steps: 5, 10, 15, 25, 50, 100, then +50 each. Show every step up to the first one that covers all rows.
    const steps = PAGE_SIZES.filter(n => n !== ALL_ROWS && n <= 100);
    for (let n = 150; n < total + 50; n += 50) steps.push(n);
    const top = steps.find(n => n >= total) || steps[steps.length - 1];
    const avail = steps.filter(n => n <= top);
    const sel = per === ALL_ROWS || !avail.includes(per) ? ALL_ROWS : per;
    const opts = avail.concat([ALL_ROWS]).map(n => `<option value="${n}"${n === sel ? ' selected' : ''}>${n === ALL_ROWS ? 'All' : n}</option>`).join('');
    let buttons = `<button type="button" class="page-btn" ${page <= 1 ? 'disabled' : ''} onclick="${onPageFn}(${page - 1})">Prev</button>`;
    for (let i = from; i <= to; i++) {
        buttons += `<button type="button" class="page-btn${i === page ? ' active' : ''}" onclick="${onPageFn}(${i})">${i}</button>`;
    }
    buttons += `<button type="button" class="page-btn" ${page >= pages ? 'disabled' : ''} onclick="${onPageFn}(${page + 1})">Next</button>`;
    const change = `savePerPage(this.value);${onPageFn}(1)`;
    const existing = document.getElementById(sid);
    const selectOutside = existing && !el.contains(existing);
    if (selectOutside) {
        existing.innerHTML = opts;
        existing.value = String(sel);
        existing.setAttribute('onchange', change);
    }
    const rowsHtml = selectOutside
        ? ''
        : `<label class="rows-label">Number of rows: <select id="${sid}" onchange="${change}">${opts}</select></label>`;
    el.innerHTML = `<div class="pager-left">${rowsHtml}<span class="page-info">Showing ${start}–${end} of ${total}</span></div><div class="page-btns">${buttons}</div>`;
}

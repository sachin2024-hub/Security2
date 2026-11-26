let cur = 'pending';
let currentPage = 1;

document.addEventListener('DOMContentLoaded', () => {
    whenAuthReady(() => load('pending', 1));
    document.getElementById('user-search')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchUsers();
    });
});

function tab(btn, f) {
    if (f === 'blocked') f = 'approved';
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    cur = f;
    load(f, 1);
}

function searchUsers() {
    load(cur, 1);
}

function resetFilters() {
    document.getElementById('user-search').value = '';
    document.getElementById('filter-month').value = '';
    document.getElementById('filter-date').value = '';
    load(cur, 1);
}

function activateTab(filter) {
    document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('onclick')?.includes(`'${filter}'`));
    });
    cur = filter;
    load(filter, 1);
}

function setActionsColumnVisible(visible) {
    const th = document.getElementById('reg-actions-th');
    if (th) th.hidden = !visible;
}

function syncRegCard(f) {
    const titles = {
        pending: 'Pending',
        approved: 'Approved Users',
        rejected: 'Rejected'
    };
    const icons = {
        pending: 'fa-solid fa-clock',
        approved: 'fa-solid fa-user-check',
        rejected: 'fa-solid fa-circle-xmark'
    };
    const titleEl = document.getElementById('reg-card-title');
    const iconEl = document.getElementById('reg-head-icon');
    if (titleEl) titleEl.textContent = titles[f] || 'User Registration';
    if (iconEl) iconEl.className = icons[f] || 'fa-solid fa-user-check';
}

function initialsFrom(r) {
    const fn = String(r.first_name || '').trim();
    const ln = String(r.last_name || '').trim();
    if (fn || ln) return ((fn.charAt(0) + ln.charAt(0)) || fn.charAt(0) || ln.charAt(0)).toUpperCase();
    return String(r.username || 'U').charAt(0).toUpperCase();
}

function emptyRow(showActions) {
    return `<tr><td colspan="${showActions ? 6 : 5}"><div class="reg-empty"><i class="fa-regular fa-folder-open"></i>No records.</div></td></tr>`;
}

function queryString(f, page) {
    const search = document.getElementById('user-search')?.value.trim() || '';
    const month = document.getElementById('filter-month')?.value || '';
    const date = document.getElementById('filter-date')?.value || '';
    return new URLSearchParams({
        action: 'list',
        filter: f,
        search,
        month,
        date,
        page: String(page || 1),
        per_page: String(currentPerPage('reg-per-page'))
    }).toString();
}

async function load(f, page) {
    if (page) currentPage = page;
    const showActions = f === 'pending';
    setActionsColumnVisible(showActions);
    syncRegCard(f);
    const d = await api(`registrations.php?${queryString(f, currentPage)}`);
    const rows = d.registrations || [];
    document.getElementById('tbody').innerHTML = rows.map(r => {
        let btns = '';
        if (showActions && r.source === 'pending' && r.approval_status === 'pending') {
            const rid = JSON.stringify(String(r.id ?? ''));
            const src = JSON.stringify(String(r.pending_source || 'registrations'));
            btns += `<button class="btn btn-sm btn-success" onclick='act("approve",${rid},${src})'>Approve</button><button class="btn btn-sm btn-danger" onclick='act("reject",${rid},${src})'>Reject</button>`;
        }
        const hasName = String(r.first_name || '').trim() || String(r.last_name || '').trim();
        const displayName = hasName ? [r.first_name, r.last_name].filter(Boolean).join(' ') : '';
        const actionCell = showActions ? `<td class="action-btns">${btns || ''}</td>` : '';
        return `<tr>
            <td>${esc(r.employee_id || '')}</td>
            <td><div class="row-user"><div class="row-avatar">${esc(initialsFrom(r))}</div><div><div class="row-name">${esc(displayName)}</div></div></div></td>
            <td>${esc(r.email)}</td>
            <td>${esc(r.username)}</td>
            <td>${fmtDate(r.created_at)}</td>
            ${actionCell}
        </tr>`;
    }).join('') || emptyRow(showActions);
    renderTablePager('pager', d, 'goRegPage', 'reg-per-page');
}

function goRegPage(p) {
    load(cur, p);
}

async function act(action, id, pendingSource) {
    const need = { approve: 'approve_registration', reject: 'reject_registration' }[action];
    if (need && !hasPriv(need)) {
        alertBox('alert-box', 'You do not have permission for this action.', 'error');
        return;
    }
    const copy = {
        approve: { title: 'Confirm Approve', hint: 'Enter your login password to approve this registration.', label: 'Approve' },
        reject: { title: 'Confirm Reject', hint: 'Enter your login password to reject this registration.', label: 'Reject' }
    };
    const msg = copy[action] || { title: 'Confirm Password', hint: 'Enter your login password to continue.' };
    const pw = await askLoginPassword(msg.title, msg.hint, {
        confirmLabel: msg.label,
        confirmTone: action === 'reject' ? 'block' : ''
    });
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', action);
    fd.append('id', id);
    fd.append('confirm_password', pw);
    if (pendingSource) fd.append('pending_source', pendingSource);
    const d = await api('registrations.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    load(cur, currentPage);
}

window.onNewRegistration = function () {
    if (cur === 'pending') load('pending', 1);
};

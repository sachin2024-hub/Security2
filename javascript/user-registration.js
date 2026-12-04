/* User Registration page, shared by the Super Administrator and Administrator panels.
   Components are functions that return markup; render* writes it.
   Requests go to the current panel's ../php/registrations.php through common.js api(). */

const PER_PAGE_OPTIONS = [5, 10, 25, 50];
const PER_PAGE_KEY = 'csu_reg_per_page';

const TABS = {
    pending: {
        label: 'Pending', icon: 'fa-clock',
        empty: ['fa-circle-check', 'All caught up!', 'No pending registrations right now.']
    },
    approved: {
        label: 'Approved', icon: 'fa-user-check',
        empty: ['fa-users', 'No approved users yet', 'Approved registrations will show up here.']
    },
    rejected: {
        label: 'Rejected', icon: 'fa-circle-xmark',
        empty: ['fa-inbox', 'Nothing rejected', 'Rejected registrations will show up here.']
    }
};

const state = {
    tab: 'pending',
    page: 1,
    perPage: savedRegPerPage(),
    search: '',
    from: '',
    to: '',
    sort: 'registered',
    dir: 'desc',
    rows: [],
    stats: null,
    selected: new Set(),
    busy: false
};

let requestSeq = 0;
let lastFocus = null;

function savedRegPerPage() {
    try {
        const n = parseInt(localStorage.getItem(PER_PAGE_KEY), 10);
        if ([5, 10, 25, 50].includes(n)) return n;
    } catch (e) {}
    return 10;
}

/* ── helpers ───────────────────────────────────────────── */

const rowKey = r => `${r.pending_source || r.source}:${r.id ?? r.id_number}`;
const roleName = role => ({ super_admin: 'Super Admin', admin: 'Administrator', user: 'User' })[role] || role;
const findRow = key => state.rows.find(r => rowKey(r) === key);
const fullNameOf = r => [r.first_name, r.last_name].filter(Boolean).join(' ') || r.username || 'Unnamed';
const canDecide = r => state.tab === 'pending' && r.source === 'pending' && r.approval_status === 'pending';

function initialsFrom(r) {
    const letters = String(r.first_name || '').trim().charAt(0) + String(r.last_name || '').trim().charAt(0);
    return (letters || String(r.username || 'U').charAt(0)).toUpperCase();
}

function parseDate(value) {
    if (!value) return null;
    const d = new Date(String(value).replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? null : d;
}

function fullDate(value) {
    const d = parseDate(value);
    return d ? d.toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short' }) : '—';
}

function relativeDate(value) {
    const d = parseDate(value);
    if (!d) return '—';
    const seconds = Math.round((d - Date.now()) / 1000);
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
    }
    return 'just now';
}

/* ── components ────────────────────────────────────────── */

function StatusFilter() {
    return `<label class="rg-status">
        <i class="fa-solid fa-list-check" aria-hidden="true"></i>
        <select id="rg-status" aria-label="Registration status">
            ${Object.entries(TABS).map(([key, t]) => `<option value="${key}"${state.tab === key ? ' selected' : ''}>${t.label}</option>`).join('')}
        </select>
    </label>`;
}

function FilterBar() {
    return `<form class="rg-filters" id="rg-filter-form" novalidate>
        <div class="rg-search">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
            <input type="search" id="rg-search" placeholder="Search by name, username, email, or ID No." aria-label="Search registrations" autocomplete="off">
        </div>
        ${StatusFilter()}
        <button type="button" class="rg-btn rg-btn-outline rg-filter-toggle" id="rg-filter-open" aria-controls="rg-filter-panel" aria-expanded="false">
            <i class="fa-solid fa-sliders" aria-hidden="true"></i> Filters
        </button>
        <div class="rg-filter-backdrop" id="rg-filter-backdrop"></div>
        <div class="rg-filter-panel" id="rg-filter-panel">
            <div class="rg-filter-head">
                <strong>Filters</strong>
                <button type="button" class="rg-icon-btn" id="rg-filter-close" aria-label="Close filters"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
            </div>
            <label class="rg-date">From <input type="date" id="rg-from"></label>
            <label class="rg-date">To <input type="date" id="rg-to"></label>
            <button type="submit" class="rg-btn rg-btn-solid"><i class="fa-solid fa-filter" aria-hidden="true"></i> Filter</button>
            <button type="button" class="rg-btn rg-btn-ghost" id="rg-reset">Reset</button>
        </div>
    </form>`;
}

function SortHeader(key, label) {
    const on = state.sort === key;
    const icon = on ? (state.dir === 'asc' ? 'fa-sort-up' : 'fa-sort-down') : 'fa-sort';
    const aria = on ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" aria-sort="${aria}"><button type="button" class="rg-sort${on ? ' on' : ''}" data-sort="${key}">${label} <i class="fa-solid ${icon}" aria-hidden="true"></i></button></th>`;
}

function RegistrationRow(r) {
    const key = esc(rowKey(r));
    const name = esc(fullNameOf(r));
    const status = state.tab;
    const checked = state.selected.has(rowKey(r));
    const check = state.tab === 'pending'
        ? `<td class="rg-col-check">${canDecide(r) ? `<input type="checkbox" class="rg-check" data-key="${key}" aria-label="Select ${name}"${checked ? ' checked' : ''}>` : ''}</td>`
        : '';
    const decide = canDecide(r)
        ? `<button type="button" class="rg-btn rg-btn-approve" data-act="approve" data-key="${key}">Approve</button>
           <button type="button" class="rg-btn rg-btn-reject" data-act="reject" data-key="${key}">Reject</button>`
        : '';
    return `<tr class="${checked ? 'selected' : ''}">
        ${check}
        <td data-label="User">
            <div class="rg-user">
                <span class="rg-avatar" aria-hidden="true">${esc(initialsFrom(r))}</span>
                <span><span class="rg-name">${name}</span><span class="rg-id">${esc(r.employee_id || 'No ID')}</span></span>
            </div>
        </td>
        <td data-label="Email">${esc(r.email || '—')}</td>
        <td data-label="Username">${esc(r.username || '—')}</td>
        <td data-label="Role"><span class="rg-pill pill-role">${esc(roleName(r.role || 'user'))}</span></td>
        <td data-label="Registered"><span title="${esc(fullDate(r.created_at))}">${esc(relativeDate(r.created_at))}</span></td>
        <td data-label="Status"><span class="rg-pill pill-${status}">${TABS[status].label}</span></td>
        <td data-label="Actions">
            <div class="rg-actions">
                ${decide}
                <button type="button" class="rg-icon-btn" data-act="view" data-key="${key}" aria-label="View details of ${name}" title="View details"><i class="fa-regular fa-eye" aria-hidden="true"></i></button>
            </div>
        </td>
    </tr>`;
}

function RegistrationTable(body) {
    const check = state.tab === 'pending'
        ? '<th scope="col" class="rg-col-check"><input type="checkbox" id="rg-check-all" aria-label="Select all on this page"></th>'
        : '';
    return `<table class="rg-table">
        <thead><tr>
            ${check}
            ${SortHeader('name', 'User')}
            <th scope="col">Email</th>
            <th scope="col">Username</th>
            <th scope="col">Role</th>
            ${SortHeader('registered', 'Registered')}
            <th scope="col">Status</th>
            <th scope="col">Actions</th>
        </tr></thead>
        <tbody>${body}</tbody>
    </table>`;
}

function SkeletonRows() {
    const cols = state.tab === 'pending' ? 8 : 7;
    const row = `<tr class="rg-skeleton" aria-hidden="true">${'<td><span></span></td>'.repeat(cols)}</tr>`;
    return row.repeat(Math.min(state.perPage, 5));
}

function EmptyState() {
    const filtered = state.search || state.from || state.to;
    const [icon, title, sub] = filtered
        ? ['fa-magnifying-glass', 'No matches', 'Try a different search or date range.']
        : TABS[state.tab].empty;
    return `<div class="rg-empty">
        <span><i class="fa-solid ${icon}" aria-hidden="true"></i></span>
        <h3>${title}</h3>
        <p>${sub}</p>
    </div>`;
}

function ErrorState(message) {
    return `<div class="rg-empty">
        <span><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></span>
        <h3>Could not load registrations</h3>
        <p>${esc(message || 'Please check your connection and try again.')}</p>
        <button type="button" class="rg-btn rg-btn-solid" data-act="retry">Try again</button>
    </div>`;
}

function BulkActionBar() {
    const n = state.selected.size;
    if (!n) return '';
    const off = state.busy ? ' disabled' : '';
    return `<div class="rg-bulk" role="toolbar" aria-label="Bulk actions">
        <strong>${n} selected</strong>
        <button type="button" class="rg-btn rg-btn-approve" data-bulk="approve"${off}>Approve all</button>
        <button type="button" class="rg-btn rg-btn-danger" data-bulk="reject"${off}>Reject all</button>
        <button type="button" class="rg-btn rg-btn-clear" data-bulk="clear"${off}>Clear</button>
    </div>`;
}

function Pagination(d) {
    const total = Number(d.total || 0);
    const pages = Number(d.pages || 1);
    const page = Number(d.page || 1);
    const start = total ? (page - 1) * state.perPage + 1 : 0;
    const end = Math.min(page * state.perPage, total);
    const first = Math.max(1, Math.min(page - 2, pages - 4));
    const last = Math.min(pages, first + 4);
    const button = (p, text, disabled, active) =>
        `<button type="button" class="page-btn${active ? ' active' : ''}" data-page="${p}"${disabled ? ' disabled' : ''}${active ? ' aria-current="page"' : ''}>${text}</button>`;
    let buttons = button(page - 1, 'Prev', page <= 1);
    for (let i = first; i <= last; i++) buttons += button(i, i, false, i === page);
    buttons += button(page + 1, 'Next', page >= pages);
    return `<label class="rg-rows">Rows per page
            <select id="rg-per-page">${PER_PAGE_OPTIONS.map(n => `<option value="${n}"${n === state.perPage ? ' selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <span class="rg-range">Showing ${start}–${end} of ${total}</span>
        <nav class="page-btns" aria-label="Pagination">${buttons}</nav>`;
}

function Toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `rg-toast ${type}`;
    el.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-circle-check' : 'fa-circle-exclamation'}" aria-hidden="true"></i><span>${esc(message)}</span>`;
    document.getElementById('rg-toasts').appendChild(el);
    setTimeout(() => el.remove(), 4500);
}

/* ── rendering and data ────────────────────────────────── */

function renderSummary() {
    const status = document.getElementById('rg-status');
    status.value = state.tab;
    Array.from(status.options).forEach(opt => {
        const count = state.stats ? ` (${Number(state.stats[opt.value] || 0)})` : '';
        const text = TABS[opt.value].label + count;
        if (opt.textContent !== text) opt.textContent = text;
    });
    const bell = document.getElementById('rg-bell');
    if (!bell) return;
    const pending = Number(state.stats?.pending || 0);
    const count = document.getElementById('rg-bell-count');
    count.hidden = !pending;
    count.textContent = pending > 99 ? '99+' : pending;
    bell.setAttribute('aria-label', `${pending} pending registrations`);
}

function renderSelection() {
    document.getElementById('rg-bulk').innerHTML = BulkActionBar();
    document.querySelectorAll('.rg-check').forEach(box => {
        box.checked = state.selected.has(box.dataset.key);
        box.closest('tr').classList.toggle('selected', box.checked);
    });
    const all = document.getElementById('rg-check-all');
    if (all) {
        const selectable = state.rows.filter(canDecide).length;
        all.disabled = !selectable;
        all.checked = selectable > 0 && state.selected.size === selectable;
        all.indeterminate = state.selected.size > 0 && state.selected.size < selectable;
    }
}

/** silent: background refresh that keeps the current rows on screen until new ones arrive. */
async function load({ silent = false } = {}) {
    const seq = ++requestSeq;
    const table = document.getElementById('rg-table');
    if (!silent) {
        state.rows = [];
        state.selected.clear();
        table.innerHTML = RegistrationTable(SkeletonRows());
        table.setAttribute('aria-busy', 'true');
        renderSelection();
    }
    const query = new URLSearchParams({
        action: 'list', filter: state.tab, search: state.search, from: state.from, to: state.to,
        sort: state.sort, dir: state.dir, page: state.page, per_page: state.perPage
    });
    let d = null;
    try { d = await api(`registrations.php?${query}`); } catch (e) {}
    if (seq !== requestSeq) return;
    table.removeAttribute('aria-busy');
    if (!d || d.status !== 'success') {
        if (!silent) table.innerHTML = ErrorState(d && d.message);
        return;
    }
    state.rows = d.registrations || [];
    state.page = Number(d.page || 1);
    state.stats = d.stats || state.stats;
    const keys = new Set(state.rows.filter(canDecide).map(rowKey));
    state.selected.forEach(k => { if (!keys.has(k)) state.selected.delete(k); });
    table.innerHTML = state.rows.length ? RegistrationTable(state.rows.map(RegistrationRow).join('')) : EmptyState();
    document.getElementById('rg-pager').innerHTML = Pagination(d);
    renderSummary();
    renderSelection();
}

function switchTab(tab) {
    if (!TABS[tab] || state.busy) return;
    state.tab = tab;
    state.page = 1;
    renderSummary();
    load();
}

/* ── approve / reject ──────────────────────────────────── */

function askRejectReason(hint) {
    const modal = document.getElementById('rejectModal');
    const reason = document.getElementById('reject-reason');
    const go = document.getElementById('reject-continue');
    const cancel = document.getElementById('reject-cancel');
    document.getElementById('reject-hint').textContent = hint;
    reason.value = '';
    openModal('rejectModal');
    setTimeout(() => reason.focus(), 50);
    return new Promise(resolve => {
        const done = value => {
            closeModal('rejectModal');
            go.onclick = cancel.onclick = modal.onclick = modal.onkeydown = null;
            resolve(value);
        };
        go.onclick = () => done(reason.value.trim());
        cancel.onclick = () => done(null);
        modal.onclick = e => { if (e.target === modal) done(null); };
        modal.onkeydown = e => { if (e.key === 'Escape') done(null); };
    });
}

async function decide(action, rows) {
    if (!rows.length || state.busy) return;
    // Only the Administrator panel defines privileges.
    if (typeof hasPriv === 'function' && !hasPriv(`${action}_registration`)) {
        Toast('You do not have permission for this action.', 'error');
        return;
    }
    const many = rows.length > 1;
    const subject = many ? `${rows.length} registrations` : fullNameOf(rows[0]);
    let reason = '';
    if (action === 'reject') {
        reason = await askRejectReason(`You are rejecting ${subject}.`);
        if (reason === null) return;
    }
    const verb = action === 'approve' ? 'Approve' : 'Reject';
    const password = await askLoginPassword(`Confirm ${verb}`, `Enter your login password to ${verb.toLowerCase()} ${subject}.`,
        { confirmLabel: verb, confirmTone: action === 'reject' ? 'block' : '' });
    if (!password) return;

    state.busy = true;
    renderSelection();
    const done = [];
    const failed = [];
    for (const r of rows) {
        const fd = new FormData();
        fd.append('action', action);
        fd.append('id', String(r.id ?? ''));
        fd.append('pending_source', r.pending_source || 'registrations');
        fd.append('confirm_password', password);
        if (reason) fd.append('rejection_reason', reason);
        let d = null;
        try { d = await api('registrations.php', { method: 'POST', body: fd }); } catch (e) {}
        if (d && d.status === 'success') done.push(r);
        else failed.push(`${fullNameOf(r)}: ${(d && d.message) || 'Request failed.'}`);
    }
    state.busy = false;

    const past = action === 'approve' ? 'approved' : 'rejected';
    if (done.length) Toast(done.length === 1 ? `${fullNameOf(done[0])} ${past}` : `${done.length} registrations ${past}`);
    failed.forEach(message => Toast(message, 'error'));
    closeDrawer();
    await load();
    if (typeof refreshRegistrationNotifications === 'function') refreshRegistrationNotifications(false);
}

/* ── details drawer ────────────────────────────────────── */

async function openDrawer(row) {
    const drawer = document.getElementById('rg-drawer');
    const body = document.getElementById('rg-drawer-body');
    lastFocus = document.activeElement;
    drawer.hidden = false;
    drawer.dataset.key = rowKey(row);
    body.innerHTML = '<p class="rg-muted">Loading details…</p>';
    document.getElementById('rg-drawer-close').focus();
    let d = null;
    try {
        d = await api(`registrations.php?${new URLSearchParams({ action: 'details', id: row.id, pending_source: row.pending_source || 'users' })}`);
    } catch (e) {}
    if (drawer.hidden || drawer.dataset.key !== rowKey(row)) return;
    if (!d || d.status !== 'success') {
        body.innerHTML = `<p class="rg-muted">${esc((d && d.message) || 'Could not load details.')}</p>`;
        return;
    }
    const a = d.registration;
    const list = items => `<dl>${items.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value || '—')}</dd></div>`).join('')}</dl>`;
    body.innerHTML = `
        <div class="rg-user rg-drawer-user">
            <span class="rg-avatar" aria-hidden="true">${esc(initialsFrom(a))}</span>
            <span><span class="rg-name">${esc([a.first_name, a.middle_name, a.last_name, a.suffix].filter(Boolean).join(' '))}</span>
            <span class="rg-pill pill-${state.tab}">${TABS[state.tab].label}</span></span>
        </div>
        <h3>Account</h3>
        ${list([['ID No.', a.id_number || row.employee_id], ['Username', a.username], ['Email', a.email], ['Phone', a.phone], ['Registered', fullDate(a.created_at)]])}
        <h3>Personal</h3>
        ${list([['Birthday', a.birthday], ['Age', a.age], ['Sex', a.gender]])}
        <h3>Address</h3>
        ${list([['Street / Purok', a.street], ['Barangay', a.barangay], ['City', a.city], ['Province', a.province], ['Country', a.country], ['Zip Code', a.zip_code]])}
        ${canDecide(row) ? `<div class="rg-drawer-actions">
            <button type="button" class="rg-btn rg-btn-approve" data-act="approve" data-key="${esc(rowKey(row))}">Approve</button>
            <button type="button" class="rg-btn rg-btn-reject" data-act="reject" data-key="${esc(rowKey(row))}">Reject</button>
        </div>` : ''}`;
}

function closeDrawer() {
    const drawer = document.getElementById('rg-drawer');
    if (drawer.hidden) return;
    drawer.hidden = true;
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
}

function setFilterDrawer(open) {
    document.getElementById('rg-filter-form').classList.toggle('open', open);
    document.getElementById('rg-filter-open').setAttribute('aria-expanded', String(open));
}

/* ── events ────────────────────────────────────────────── */

function bindEvents() {
    const form = document.getElementById('rg-filter-form');
    const search = document.getElementById('rg-search');
    const from = document.getElementById('rg-from');
    const to = document.getElementById('rg-to');
    let timer;

    const applyFilters = () => {
        clearTimeout(timer);
        if (from.value && to.value && from.value > to.value) {
            Toast('"From" date must be on or before the "To" date.', 'error');
            return;
        }
        state.search = search.value.trim();
        state.from = from.value;
        state.to = to.value;
        state.page = 1;
        setFilterDrawer(false);
        load();
    };

    form.addEventListener('submit', e => { e.preventDefault(); applyFilters(); });
    search.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            state.search = search.value.trim();
            state.page = 1;
            load();
        }, 300);
    });
    document.getElementById('rg-reset').addEventListener('click', () => {
        search.value = from.value = to.value = '';
        applyFilters();
    });
    document.getElementById('rg-filter-open').addEventListener('click', () => setFilterDrawer(true));
    document.getElementById('rg-filter-close').addEventListener('click', () => setFilterDrawer(false));
    document.getElementById('rg-filter-backdrop').addEventListener('click', () => setFilterDrawer(false));
    document.getElementById('rg-bell')?.addEventListener('click', () => switchTab('pending'));
    document.getElementById('rg-drawer-close').addEventListener('click', closeDrawer);
    document.getElementById('rg-drawer').addEventListener('click', e => { if (e.target.id === 'rg-drawer') closeDrawer(); });

    document.addEventListener('click', e => {
        const el = e.target.closest('[data-sort],[data-page],[data-act],[data-bulk]');
        if (!el || el === document.body) return;
        const data = el.dataset;
        if (data.sort) {
            state.dir = state.sort === data.sort ? (state.dir === 'asc' ? 'desc' : 'asc') : (data.sort === 'name' ? 'asc' : 'desc');
            state.sort = data.sort;
            state.page = 1;
            load();
        } else if (data.page && el.classList.contains('page-btn')) {
            state.page = Number(data.page);
            load();
        } else if (data.act === 'retry') load();
        else if (data.act) {
            const row = findRow(data.key);
            if (!row) return;
            if (data.act === 'view') openDrawer(row);
            else decide(data.act, [row]);
        } else if (data.bulk === 'clear') {
            state.selected.clear();
            renderSelection();
        } else if (data.bulk) {
            decide(data.bulk, state.rows.filter(r => state.selected.has(rowKey(r))));
        }
    });

    document.addEventListener('change', e => {
        if (e.target.id === 'rg-status') {
            switchTab(e.target.value);
        } else if (e.target.id === 'rg-per-page') {
            state.perPage = Number(e.target.value);
            try { localStorage.setItem(PER_PAGE_KEY, String(state.perPage)); } catch (err) {}
            state.page = 1;
            load();
        } else if (e.target.id === 'rg-check-all') {
            state.selected.clear();
            if (e.target.checked) state.rows.filter(canDecide).forEach(r => state.selected.add(rowKey(r)));
            renderSelection();
        } else if (e.target.classList.contains('rg-check')) {
            if (e.target.checked) state.selected.add(e.target.dataset.key);
            else state.selected.delete(e.target.dataset.key);
            renderSelection();
        }
    });

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || document.querySelector('.modal-overlay.show')) return;
        closeDrawer();
        setFilterDrawer(false);
    });
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('rg-filters').innerHTML = FilterBar();
    renderSummary();
    bindEvents();
    // The Administrator panel loads privileges first.
    if (typeof whenAuthReady === 'function') whenAuthReady(() => load());
    else load();
});

window.onNewRegistration = function () {
    if (!state.busy) load({ silent: true });
};

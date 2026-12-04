const PRIVILEGE_GROUPS = [
    {
        title: 'Users / Players',
        icon: '👥',
        items: [
            { key: 'approve_registration', label: 'Approve user registration' },
            { key: 'reject_registration', label: 'Reject user registration' },
            { key: 'edit_user_player', label: 'Edit user / player info' },
            { key: 'block_user', label: 'Block user' },
            { key: 'unblock_user', label: 'Unblock user' },
            { key: 'delete_user_player', label: 'Delete user / player' },
            { key: 'manage_other_admins', label: 'View, edit, block, and delete other Administrators' },
            { key: 'create_account', label: 'Create Administrator / User account', saLabel: 'Create Super Administrator / Administrator / User account' },
            { key: 'assign_admin_privileges', label: 'Assign privileges to Administrators they create' }
        ]
    },
    {
        title: 'Teams',
        icon: '🏐',
        items: [
            { key: 'create_team', label: 'Create team' },
            { key: 'edit_team', label: 'Edit team' },
            { key: 'delete_team', label: 'Delete team' },
            { key: 'assign_player', label: 'Assign player to team' },
                { key: 'assign_jersey', label: 'Assign jersey number' }
        ]
    },
    {
        title: 'Games',
        icon: '🗓️',
        items: [
            { key: 'schedule_game', label: 'Schedule game' },
            { key: 'update_score', label: 'Update score / mark completed' },
            { key: 'cancel_game', label: 'Cancel game' }
        ]
    },
    {
        title: 'Statistics',
        icon: '📈',
        items: [
            { key: 'view_statistics', label: 'View statistics', locked: true },
            { key: 'edit_statistics', label: 'Edit / encode player stats' }
        ]
    },
    {
        title: 'Announcements',
        icon: '📢',
        items: [
            { key: 'create_announcement', label: 'Create announcement' },
            { key: 'edit_announcement', label: 'Edit announcement' },
            { key: 'delete_announcement', label: 'Delete announcement' }
        ]
    }
];

// Every Administrator starts with these (mirrors defaultAdminPrivileges() in auth.php)
const DEFAULT_ADMIN_KEYS = [
    'approve_registration', 'reject_registration', 'view_statistics',
    'create_team', 'edit_team', 'assign_player', 'assign_jersey',
    'schedule_game', 'update_score', 'edit_statistics',
    'create_announcement', 'edit_announcement',
    'edit_user_player', 'block_user', 'unblock_user', 'delete_user_player'
];
const MAX_EXTRA = 1; // extra privileges allowed on top of the defaults
const ALL_PRIV_COUNT = PRIVILEGE_GROUPS.flatMap(g => g.items.filter(i => !i.locked)).length;
PRIVILEGE_GROUPS.forEach(g => g.items.forEach(i => {
    if (DEFAULT_ADMIN_KEYS.includes(i.key)) i.locked = true;
}));
const UNLOCKABLE = PRIVILEGE_GROUPS.flatMap(g => g.items.filter(i => !i.locked).map(i => i.key));
const LOCKED_KEYS = DEFAULT_ADMIN_KEYS.slice();

function isLockedKey(key) { return LOCKED_KEYS.includes(key); }

const PRIV_NOTE_INFO = '';

// Floating popup (above the modal) used for privilege errors; auto-hides.
function showPrivPopup(message, title) {
    let el = document.getElementById('priv-popup');
    if (el) el.remove();
    el = document.createElement('div');
    el.id = 'priv-popup';
    el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    el.innerHTML = '<div role="alertdialog" aria-modal="true" style="background:#fff;border-radius:14px;max-width:380px;width:100%;padding:24px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.3)">' +
        '<div style="width:52px;height:52px;margin:0 auto 12px;border-radius:50%;background:#fff7ed;color:#f97316;display:flex;align-items:center;justify-content:center;font-size:24px"><i class="fa-solid fa-triangle-exclamation"></i></div>' +
        '<h3 id="priv-popup-title" style="margin:0 0 8px;font-size:18px;color:#9a3412"></h3>' +
        '<p id="priv-popup-text" style="margin:0 0 18px;font-size:14px;color:#4b5563;line-height:1.5"></p>' +
        '<button type="button" style="background:#ea580c;color:#fff;border:0;border-radius:8px;padding:10px 28px;font-weight:600;cursor:pointer">OK</button></div>';
    el.querySelector('#priv-popup-title').textContent = title || 'Extra privilege limit reached';
    el.querySelector('#priv-popup-text').textContent = message;
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', e => { if (e.target === el || e.target.tagName === 'BUTTON') close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    el.querySelector('button').focus();
}

// Kept as a thin wrapper: only warnings are shown (as a popup); no inline note.
function setPrivNote(message, warn) {
    if (warn && message) showPrivPopup(message);
}

function extraCheckedBoxes() {
    return Array.from(document.querySelectorAll('input[name="priv"]:checked')).filter(b => !isLockedKey(b.value));
}

function privLabel(key) {
    for (const g of PRIVILEGE_GROUPS) {
        const it = g.items.find(i => i.key === key);
        if (it) return it.label;
    }
    return key;
}

function limitMessage(admin, tried) {
    const name = admin ? accountDisplayName(admin) : 'this person';
    const cur = extraCheckedBoxes();
    if (tried && cur.length) {
        return name + ' already has "' + privLabel(cur[0].value) + '". Turn it off first to add "' + privLabel(tried) + '".';
    }
    return 'Only ' + MAX_EXTRA + ' extra privilege is allowed for ' + name + '. Keep one and turn off the rest.';
}

function onPrivChange(box) {
    if (box.checked && extraCheckedBoxes().length > MAX_EXTRA) {
        box.checked = false;
        const admin = admins.find(a => privKey(a) === privKey(selectedId));
        showPrivPopup(limitMessage(admin, box.value));
        return;
    }
    syncGroupButtons();
}

function allPrivKeysToSave() {
    const keys = Array.from(document.querySelectorAll('input[name="priv"]:checked')).map(box => box.value);
    DEFAULT_ADMIN_KEYS.forEach(k => { if (!keys.includes(k)) keys.push(k); });
    return keys;
}

let admins = [];
let selectedId = '';
let openedFromUrl = false;
let privPage = 1;
let viewOnly = false;
let unblockPreviewMode = false;
let unblockRestoreRole = '';

const UNBLOCK_ROLE_HINTS = {
    super_admin: 'They are restored as Super Administrator with full, fixed privileges. Your account is auto-blocked after they log in.',
    admin: 'They return as an Administrator. Choose only the privileges they should have, then confirm.',
    user: 'They return as a User with normal user access. No privilege assignment is shown.'
};

function privKey(value) {
    if (value && typeof value === 'object') {
        return String(value.id_number || value.id || '');
    }
    return String(value ?? '');
}

document.addEventListener('DOMContentLoaded', () => {
    const heroPrivs = document.getElementById('hero-total-privs');
    if (heroPrivs) heroPrivs.textContent = String(ALL_PRIV_COUNT);
    if (document.getElementById('priv-groups')) renderGroups();
    document.getElementById('privForm')?.addEventListener('submit', savePrivileges);
    if (document.getElementById('admin-grid')) {
        loadAdmins();
        document.getElementById('search')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') loadAdmins(1);
        });
        document.getElementById('role-filter')?.addEventListener('change', () => loadAdmins(1));
    }
});

function privilegeItemLabel(item, forSuperAdmin) {
    return (forSuperAdmin && item.saLabel) ? item.saLabel : item.label;
}

function renderGroups(forSuperAdmin) {
    const wrap = document.getElementById('priv-groups');
    if (!wrap) return;
    wrap.innerHTML = PRIVILEGE_GROUPS.map((group, gi) => `
        <div class="priv-group">
            <div class="priv-group-head">
                <h4>${group.icon} ${esc(group.title)}</h4>
            </div>
            ${group.items.map(item => `
                <label class="priv-check${item.locked ? ' locked' : ''}">
                    <span class="priv-switch">
                        <input type="checkbox" name="priv" value="${esc(item.key)}" ${item.locked ? 'checked disabled' : ''} onchange="onPrivChange(this)">
                        <span></span>
                    </span>
                    <span>${esc(privilegeItemLabel(item, forSuperAdmin))}${item.locked ? ' <small>(default)</small>' : ''}</span>
                </label>
            `).join('')}
        </div>
    `).join('');
}

function toggleGroup(index) {
    const group = PRIVILEGE_GROUPS[index];
    const keys = group.items.filter(i => !i.locked).map(i => i.key);
    const boxes = keys.map(k => document.querySelector(`input[name="priv"][value="${k}"]`)).filter(Boolean);
    const allOn = boxes.every(b => b.checked);
    boxes.forEach(b => { b.checked = !allOn; });
    syncGroupButtons();
}

function syncGroupButtons() {
    document.querySelectorAll('.priv-group').forEach((el, gi) => {
        const keys = PRIVILEGE_GROUPS[gi].items.filter(i => !i.locked).map(i => i.key);
        const boxes = keys.map(k => document.querySelector(`input[name="priv"][value="${k}"]`)).filter(Boolean);
        const btn = el.querySelector('.priv-select-all');
        if (!btn || !boxes.length) return;
        btn.textContent = boxes.every(b => b.checked) ? 'Clear' : 'Select all';
    });
}

function matchesSearch(admin, q) {
    if (!q) return true;
    const hay = [
        admin.employee_id, admin.id_number, admin.first_name, admin.last_name,
        admin.username, admin.email
    ].join(' ').toLowerCase();
    return hay.includes(q);
}

function initials(admin) {
    const fn = (admin.first_name || '').trim();
    const ln = (admin.last_name || '').trim();
    const un = (admin.username || 'AD').trim();
    return ((fn[0] || un[0] || 'A') + (ln[0] || un[1] || 'D')).toUpperCase();
}

function accountDisplayName(admin) {
    const name = [admin.first_name, admin.last_name].filter(Boolean).join(' ').trim();
    return name || admin.username || 'Account';
}

function enabledCount(admin) {
    const current = Array.isArray(admin.privileges) ? admin.privileges : [];
    return UNLOCKABLE.filter(k => current.includes(k)).length;
}

async function loadAdmins(page) {
    if (page) privPage = page;
    const d = await api('privileges.php?action=list');
    admins = d.admins || [];
    const q = (document.getElementById('search')?.value || '').trim().toLowerCase();
    const role = document.getElementById('role-filter')?.value || '';
    const rows = admins.filter(admin => matchesSearch(admin, q) && (!role || admin.role === role));
    const pg = paginateRows(rows, privPage);
    privPage = pg.page;
    const grid = document.getElementById('admin-grid');
    const heroEl = document.getElementById('hero-total-admins');
    if (heroEl) heroEl.textContent = String(rows.length);
    if (!grid) return;
    if (!pg.slice.length) {
        grid.innerHTML = '<p class="priv-empty"><i class="fa-solid fa-users-slash" style="font-size:1.5rem;margin-bottom:.5rem;display:block;color:#c4b5fd"></i>No accounts found.</p>';
        renderTablePager('pager', pg, 'loadAdmins');
        return;
    }

    grid.innerHTML = pg.slice.map(admin => {
        const isSA = admin.role === 'super_admin';
        const n = isSA ? ALL_PRIV_COUNT : enabledCount(admin);
        const pct = isSA ? 100 : Math.min(100, Math.round((n / MAX_EXTRA) * 100));
        const status = admin.account_status || 'active';
        const blocked = status === 'blocked';
        const note = isSA
            ? `<p class="priv-sa-note${blocked ? ' blocked' : ''}">${blocked
                ? 'This Super Administrator is blocked and cannot log in.'
                : 'Super Administrators have full access. Privileges are view only.'}</p>`
            : '';
        const aid = JSON.stringify(privKey(admin));
        const action = (isSA || status === 'inactive')
            ? `<button type="button" class="btn-set-priv" onclick='openPrivileges(${aid}, true)'>
                <i class="fa-solid fa-eye"></i> View Privileges
            </button>`
            : `<button type="button" class="btn-set-priv" onclick='openPrivileges(${aid})'>
                <i class="fa-solid fa-sliders"></i> Set Privileges
            </button>`;
        return `<article class="priv-card${blocked ? ' is-blocked' : ''}">
            <div class="priv-card-top">
                <div class="priv-avatar">${esc(initials(admin))}</div>
                <div class="priv-card-meta">
                    <b>${esc(accountDisplayName(admin))}</b>
                    <div class="meta-id"><i class="fa-solid fa-id-badge" style="margin-right:.3rem;opacity:.7"></i>${esc(admin.employee_id || '-')} &middot; @${esc(admin.username)}</div>
                    <div class="meta-email"><i class="fa-solid fa-envelope" style="margin-right:.3rem;opacity:.6"></i>${esc(admin.email || '')}</div>
                </div>
                <div class="priv-card-badges">
                    ${roleBadge(admin.role)}
                    ${badge(status)}
                </div>
            </div>
            <div class="priv-meter">
                <div class="priv-meter-bar"><span style="width:${pct}%"></span></div>
                <div class="priv-meter-info">
                    <small><i class="fa-solid fa-toggle-on" style="margin-right:.3rem"></i>${isSA ? 'All privileges (full access)' : n + ' of ' + MAX_EXTRA + ' extra privilege used'}</small>
                    <span class="priv-pct">${pct}%</span>
                </div>
            </div>
            ${note}
            ${action}
        </article>`;
    }).join('');
    renderTablePager('pager', pg, 'loadAdmins');

    const wanted = privKey(new URLSearchParams(location.search).get('id') || '');
    if (!openedFromUrl && wanted && admins.some(a => privKey(a) === wanted)) {
        openedFromUrl = true;
        const target = admins.find(a => privKey(a) === wanted);
        openPrivileges(wanted, target && target.role === 'super_admin');
    }
}

function selectedUnblockRole() {
    return String(document.getElementById('priv-restore-role')?.value || unblockRestoreRole || '').trim();
}

function resetUnblockRestoreUi() {
    unblockPreviewMode = false;
    unblockRestoreRole = '';
    const sel = document.getElementById('priv-restore-role');
    if (sel) sel.value = '';
    const groups = document.getElementById('priv-groups');
    if (groups) groups.style.display = '';
    const userNote = document.getElementById('priv-user-note');
    if (userNote) userNote.hidden = true;
    const err = document.getElementById('priv-restore-role-error');
    if (err) err.textContent = '';
    if (sel) sel.classList.remove('input-error');
}

function bindUnblockRestoreRole() {
    const sel = document.getElementById('priv-restore-role');
    if (!sel || sel.dataset.bound === '1') return;
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => {
        sel.classList.remove('input-error');
        const err = document.getElementById('priv-restore-role-error');
        if (err) err.textContent = '';
        syncUnblockRestoreUi();
    });
}

function syncUnblockRestoreUi() {
    if (!unblockPreviewMode) return;
    const role = selectedUnblockRole();
    unblockRestoreRole = role;
    const groups = document.getElementById('priv-groups');
    const userNote = document.getElementById('priv-user-note');
    const banner = document.getElementById('priv-role-banner');
    const title = document.getElementById('priv-restore-title');
    const copy = document.getElementById('priv-restore-copy');
    const hint = document.getElementById('priv-restore-role-hint');
    const avatar = document.getElementById('priv-restore-avatar');
    if (hint) hint.textContent = UNBLOCK_ROLE_HINTS[role] || 'Select Super Administrator, Administrator, or User.';
    if (banner) {
        banner.classList.toggle('is-sa', role === 'super_admin');
        banner.classList.toggle('is-admin', role !== 'super_admin');
    }
    if (avatar) {
        const icon = role === 'super_admin' ? 'fa-shield-halved' : (role === 'user' ? 'fa-user' : 'fa-user-shield');
        avatar.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    }

    if (role === 'super_admin') {
        if (title) title.textContent = 'Super Administrator privileges';
        if (copy) copy.textContent = 'Full Super Administrator access is restored. These privileges are fixed and cannot be edited.';
        if (groups) groups.style.display = '';
        if (userNote) userNote.hidden = true;
        renderGroups(true);
        setPrivilegeViewMode(true);
        document.querySelectorAll('input[name="priv"]').forEach(box => {
            box.checked = true;
            box.disabled = true;
        });
        document.querySelectorAll('.priv-select-all').forEach(btn => { btn.style.display = 'none'; });
    } else if (role === 'admin') {
        if (title) title.textContent = 'Administrator privileges';
        if (copy) copy.textContent = 'Choose which Administrator privileges this account will have. Only selected privileges are granted.';
        if (groups) groups.style.display = '';
        if (userNote) userNote.hidden = true;
        renderGroups(false);
        setPrivilegeViewMode(false);
        document.querySelectorAll('input[name="priv"]').forEach(box => {
            box.checked = isLockedKey(box.value);
            box.disabled = isLockedKey(box.value);
        });
        syncGroupButtons();
    } else if (role === 'user') {
        if (title) title.textContent = 'User access';
        if (copy) copy.textContent = 'This account is restored with normal User permissions. Privilege assignment is not available.';
        if (groups) groups.style.display = 'none';
        if (userNote) userNote.hidden = false;
        setPrivilegeViewMode(true);
    } else {
        if (title) title.textContent = 'Restore Account';
        if (copy) copy.textContent = 'Select the role this account should have after unblock. Privileges update based on the role you choose.';
        if (groups) groups.style.display = 'none';
        if (userNote) userNote.hidden = true;
        setPrivilegeViewMode(true);
    }
}

function setPrivilegeViewMode(readOnly) {
    viewOnly = !!readOnly;
    document.querySelectorAll('input[name="priv"]').forEach(box => {
        box.disabled = viewOnly || isLockedKey(box.value);
    });
    document.querySelectorAll('.priv-select-all').forEach(btn => {
        btn.style.display = viewOnly ? 'none' : '';
    });
    const saveBtn = document.getElementById('priv-save-btn');
    const revokeBtn = document.getElementById('priv-revoke-btn');
    const closeBtn = document.getElementById('priv-close-btn');
    const unblockBtn = document.getElementById('priv-unblock-btn');
    const banner = document.getElementById('priv-role-banner');
    if (unblockPreviewMode) {
        if (saveBtn) saveBtn.style.display = 'none';
        if (revokeBtn) revokeBtn.style.display = 'none';
        if (unblockBtn) unblockBtn.style.display = '';
        if (closeBtn) closeBtn.textContent = 'Cancel';
        if (banner) banner.hidden = false;
        return;
    }
    if (unblockBtn) unblockBtn.style.display = 'none';
    if (banner) banner.hidden = true;
    if (saveBtn) saveBtn.style.display = viewOnly ? 'none' : '';
    if (revokeBtn) revokeBtn.style.display = viewOnly ? 'none' : '';
    if (closeBtn) closeBtn.textContent = viewOnly ? 'Close' : 'Cancel';
}

function openPrivileges(id, readOnly) {
    resetUnblockRestoreUi();
    selectedId = privKey(id);
    const admin = admins.find(a => privKey(a) === selectedId);
    if (!admin) {
        if (typeof alertBox === 'function') alertBox('alert-box', 'Unable to open privileges for this account.', 'error');
        return;
    }
    const isSA = admin.role === 'super_admin';
    renderGroups(isSA);
    setPrivilegeViewMode(readOnly || isSA || admin.account_status === 'inactive');
    document.getElementById('priv-title').textContent = accountDisplayName(admin);
    const status = admin.account_status || 'active';
    const sub = viewOnly
        ? `${admin.employee_id || ''} · ${admin.username} · View only${status === 'blocked' ? ' · blocked' : ''}`
        : `${admin.employee_id || ''} · ${admin.username}`;
    document.getElementById('priv-sub').textContent = sub;
    document.getElementById('priv-avatar').textContent = initials(admin);
    document.getElementById('priv-id').value = privKey(admin);
    const current = Array.isArray(admin.privileges) ? admin.privileges : [];
    document.querySelectorAll('input[name="priv"]').forEach(box => {
        if (isSA || isLockedKey(box.value)) {
            box.checked = true;
            return;
        }
        box.checked = current.includes(box.value);
    });
    syncGroupButtons();
    if (!isSA && !viewOnly) {
        setPrivNote(extraCheckedBoxes().length > MAX_EXTRA ? limitMessage(admin) : PRIV_NOTE_INFO, extraCheckedBoxes().length > MAX_EXTRA);
    }
    openModal('privModal');
}

async function savePrivileges(e) {
    e.preventDefault();
    if (unblockPreviewMode) {
        confirmFormerSaUnblock();
        return;
    }
    if (viewOnly) return;
    if (!selectedId) {
        alertBox('alert-box', 'Select an Administrator first.', 'error');
        return;
    }
    const admin = admins.find(a => privKey(a) === privKey(selectedId));
    if (admin && admin.role === 'super_admin') {
        alertBox('alert-box', 'Privileges cannot be changed for Super Administrators.', 'error');
        return;
    }
    if (extraCheckedBoxes().length > MAX_EXTRA) {
        setPrivNote(limitMessage(admin), true);
        return;
    }
    if (typeof askLoginPassword !== 'function') {
        showPrivPopup('Could not open the password confirmation. Please refresh and try again.', 'Could not save privileges');
        return;
    }
    const pw = await askLoginPassword('Confirm Privileges', 'Enter your login password to save these privileges.');
    if (!pw) return;
    const keys = allPrivKeysToSave();
    const fd = new FormData();
    fd.append('action', 'save');
    fd.append('id', String(selectedId));
    fd.append('privileges', keys.join(','));
    fd.append('confirm_password', pw);
    const d = await api('privileges.php', { method: 'POST', body: fd });
    if (d.status !== 'success') {
        showPrivPopup(d.message || 'Could not save privileges.', 'Could not save privileges');
        return;
    }
    alertBox('alert-box', d.message, 'success');
    if (d.status === 'success') {
        const admin = admins.find(a => privKey(a) === privKey(selectedId));
        if (admin) admin.privileges = d.privileges || keys;
        closeModal('privModal');
        if (document.getElementById('admin-grid')) loadAdmins();
    }
}

async function revokeAll() {
    if (viewOnly) return;
    if (!selectedId) {
        alertBox('alert-box', 'Select an Administrator first.', 'error');
        return;
    }
    const admin = admins.find(a => privKey(a) === privKey(selectedId));
    if (admin && admin.role === 'super_admin') {
        alertBox('alert-box', 'Privileges cannot be changed for Super Administrators.', 'error');
        return;
    }
    if (typeof askLoginPassword !== 'function') {
        showPrivPopup('Could not open the password confirmation. Please refresh and try again.', 'Could not revoke privileges');
        return;
    }
    const pw = await askLoginPassword('Confirm Revoke', 'Enter your login password to revoke privileges.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'revoke');
    fd.append('id', String(selectedId));
    fd.append('confirm_password', pw);
    const d = await api('privileges.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') {
        const admin = admins.find(a => privKey(a) === privKey(selectedId));
        if (admin) admin.privileges = DEFAULT_ADMIN_KEYS.slice();
        closeModal('privModal');
        if (document.getElementById('admin-grid')) loadAdmins();
    }
}

async function openAccountPrivileges(id) {
    if (typeof closeAcctMenus === 'function') closeAcctMenus();
    const d = await api('privileges.php?action=get&id=' + encodeURIComponent(id));
    if (d.status !== 'success' || !d.admin) {
        alertBox('alert-box', d.message || 'Unable to load privileges.', 'error');
        return;
    }
    const admin = d.admin;
    const key = privKey(admin);
    const idx = admins.findIndex(a => privKey(a) === key);
    if (idx >= 0) admins[idx] = admin;
    else admins.push(admin);
    openPrivileges(key, admin.role === 'super_admin');
}
window.openAccountPrivileges = openAccountPrivileges;

async function openFormerSaUnblockPreview(id) {
    if (typeof closeAcctMenus === 'function') closeAcctMenus();
    let admin = null;
    const d = await api('privileges.php?action=get&id=' + encodeURIComponent(id));
    if (d.status === 'success' && d.admin) {
        admin = d.admin;
    } else {
        const acc = await api('accounts.php?action=get&id=' + encodeURIComponent(id));
        if (acc.status !== 'success' || !acc.account) {
            alertBox('alert-box', acc.message || d.message || 'Unable to load this account.', 'error');
            return;
        }
        admin = acc.account;
        admin.privileges = String(admin.privileges || '').split(',').map(s => s.trim()).filter(Boolean);
    }
    const key = privKey(admin);
    const idx = admins.findIndex(a => privKey(a) === key);
    if (idx >= 0) admins[idx] = admin;
    else admins.push(admin);
    unblockPreviewMode = true;
    unblockRestoreRole = '';
    selectedId = key;
    bindUnblockRestoreRole();
    const sel = document.getElementById('priv-restore-role');
    if (sel) {
        sel.value = '';
        const saOpt = sel.querySelector('option[value="super_admin"]');
        const canSa = !(window.CSU_USER && window.CSU_USER.can_create_super_admin === false);
        if (saOpt) {
            saOpt.disabled = !canSa;
            saOpt.title = canSa ? '' : 'Another Super Administrator successor already exists.';
        }
    }
    const groups = document.getElementById('priv-groups');
    if (groups) {
        groups.innerHTML = '';
        groups.style.display = 'none';
    }
    const curRole = { super_admin: 'Super Administrator', admin: 'Administrator', user: 'User' }[admin.role] || 'User';
    document.getElementById('priv-title').textContent = 'Unblock Account';
    document.getElementById('priv-sub').textContent = `${accountDisplayName(admin)} · Current role: ${curRole}`;
    document.getElementById('priv-avatar').textContent = initials(admin);
    document.getElementById('priv-id').value = key;
    syncUnblockRestoreUi();
    const unblockBtn = document.getElementById('priv-unblock-btn');
    if (unblockBtn) unblockBtn.innerHTML = '<i class="fa-solid fa-lock-open"></i> Unblock Account';
    openModal('privModal');
}
window.openFormerSaUnblockPreview = openFormerSaUnblockPreview;

async function confirmFormerSaUnblock() {
    const id = privKey(document.getElementById('priv-id')?.value || selectedId || '');
    if (!id) {
        alertBox('alert-box', 'Account not found.', 'error');
        return;
    }
    const role = selectedUnblockRole();
    const roleSel = document.getElementById('priv-restore-role');
    const roleErr = document.getElementById('priv-restore-role-error');
    if (role !== 'super_admin' && role !== 'admin' && role !== 'user') {
        if (roleErr) roleErr.textContent = 'Select Super Administrator, Administrator, or User.';
        if (roleSel) roleSel.classList.add('input-error');
        return;
    }
    const labels = {
        super_admin: 'Super Administrator',
        admin: 'Administrator',
        user: 'User'
    };
    const admin = admins.find(a => privKey(a) === id) || {};
    const account = {
        ...admin,
        full_name: accountDisplayName(admin),
        role: admin.role || 'user',
        account_status: admin.account_status || 'blocked'
    };
    if (typeof askAccountStatusAction !== 'function' && typeof askLoginPassword !== 'function') {
        alertBox('alert-box', 'Could not open the confirmation form. Please refresh and try again.', 'error');
        return;
    }
    const confirmed = typeof askAccountStatusAction === 'function'
        ? await askAccountStatusAction({
            title: 'Unblock Account',
            hint: 'Restoring as ' + labels[role] + '. Enter a reason, then confirm with your password.',
            reasonPlaceholder: 'Why are you restoring this account as ' + labels[role] + '?',
            account: account,
            confirmLabel: 'Unblock Account',
            confirmTone: 'unblock'
        })
        : null;
    if (!confirmed) return;
    const fd = new FormData();
    fd.append('action', 'unblock');
    fd.append('id', String(id));
    fd.append('confirm_password', confirmed.password || '');
    fd.append('restore_role', role);
    fd.append('reason', confirmed.reason || '');
    if (role === 'admin') {
        if (extraCheckedBoxes().length > MAX_EXTRA) {
            setPrivNote(limitMessage(admin), true);
            return;
        }
        fd.append('privileges', allPrivKeysToSave().join(','));
    } else if (role === 'super_admin') {
        fd.append('privileges', UNLOCKABLE.concat(DEFAULT_ADMIN_KEYS).join(','));
    }
    const d = await api('accounts.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status !== 'success') return;
    if (window.CSU_USER && typeof d.can_create_super_admin === 'boolean') {
        window.CSU_USER.can_create_super_admin = d.can_create_super_admin;
    }
    resetUnblockRestoreUi();
    closeModal('privModal');
    if (typeof load === 'function') load();
}
window.confirmFormerSaUnblock = confirmFormerSaUnblock;

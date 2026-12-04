let userCache = {};
let userPage = 1;
let lastPendingBlockCount = 0;

document.addEventListener('DOMContentLoaded', () => {
    whenAuthReady(() => {
        const createBtn = document.getElementById('create-account-btn');
        if (createBtn && hasPriv('create_account')) createBtn.style.display = '';
        loadUsers(1);
    });
    document.getElementById('user-search')?.addEventListener('keydown', e => { if (e.key === 'Enter') loadUsers(1); });
    document.getElementById('user-role')?.addEventListener('change', () => loadUsers(1));
    document.getElementById('user-status')?.addEventListener('change', () => loadUsers(1));
    document.getElementById('editUserForm')?.addEventListener('submit', saveUserInfo);
    initClickableRows({ tbodyId: 'users-body', modalId: 'viewUserModal', open: viewUser });
    document.addEventListener('click', closeAcctMenus);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAcctMenus(); });
});

function closeAcctMenus() {
    document.querySelectorAll('.row-menu.open').forEach(el => el.classList.remove('open'));
}

function toggleAcctMenu(ev, id) {
    ev.stopPropagation();
    const menu = document.getElementById('acct-menu-' + id);
    if (!menu) return;
    const wasOpen = menu.classList.contains('open');
    closeAcctMenus();
    if (wasOpen) return;
    menu.classList.add('open');
    const list = menu.querySelector('.row-menu-list');
    if (!list) return;
    list.classList.remove('drop-up');
    const rect = list.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - 8) list.classList.add('drop-up');
}

async function openCreateAdmin() {
    if (!hasPriv('create_account')) {
        alertBox('alert-box', 'You do not have permission to create accounts. Ask Super Admin to enable it.', 'error');
        return;
    }
    const form = document.getElementById('registerForm');
    if (form) form.reset();
    document.querySelectorAll('#registerForm .error-message').forEach(el => { el.textContent = ''; });
    document.querySelectorAll('#registerForm .input-error').forEach(el => el.classList.remove('input-error'));
    if (typeof updateRolePrivilegePreview === 'function') updateRolePrivilegePreview('', 'create-role-priv-preview');
    if (typeof loadNextIdNumber === 'function') loadNextIdNumber();
    openModal('createAdminModal');
}

function myUserId() {
    return String((window.ADMIN_USER && (window.ADMIN_USER.id_number || window.ADMIN_USER.id)) || '');
}

/** Derive UI status from account_status + pending requests */
function accountUiStatus(u) {
    const st = String(u.account_status || 'active').toLowerCase();
    const pending = u.pending_requests || [];
    if (pending.includes('delete')) return 'pending_delete';
    if (st === 'blocked') {
        if (pending.includes('unblock')) return 'pending_unblock';
        return 'blocked';
    }
    if (pending.includes('block')) return 'pending_block';
    if (st === 'inactive') return 'inactive';
    return 'active';
}

function fmtPendingWhen(value) {
    if (!value) return '—';
    const parsed = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleString('en-PH', {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit'
    }) + ' (PHT)';
}

function accountStatusBadge(u) {
    const key = accountUiStatus(u);
    const map = {
        active: { label: 'Active', cls: 'badge-status-active', icon: '' },
        pending_block: { label: 'Pending Block', cls: 'badge-status-pending', icon: 'fa-clock' },
        pending_unblock: { label: 'Pending Unblock', cls: 'badge-status-pending', icon: 'fa-clock' },
        pending_delete: { label: 'Pending Delete', cls: 'badge-status-pending-delete', icon: 'fa-trash' },
        blocked: { label: 'Blocked', cls: 'badge-status-blocked', icon: '' },
        inactive: { label: 'Inactive', cls: 'badge-status-inactive', icon: '' }
    };
    const m = map[key] || map.active;
    const pendingInfo = key === 'pending_block' ? (u.pending_block || null)
        : (key === 'pending_unblock' ? (u.pending_unblock || null)
            : (key === 'pending_delete' ? (u.pending_delete || null) : null));
    const iconHtml = m.icon ? `<i class="fa-solid ${m.icon}" aria-hidden="true"></i> ` : '';
    if (!pendingInfo) {
        return `<span class="badge ${m.cls}">${iconHtml}${esc(m.label)}</span>`;
    }
    const tipId = 'tip-' + esc(String(u.id || u.id_number || Math.random()).replace(/[^a-zA-Z0-9_-]/g, ''));
    const typeLabel = key === 'pending_delete' ? 'Delete' : (key === 'pending_unblock' ? 'Unblock' : 'Block');
    const by = pendingInfo.requested_by_name || pendingInfo.requested_by || '—';
    const when = fmtPendingWhen(pendingInfo.created_at || pendingInfo.requested_at);
    const reason = pendingInfo.reason || '—';
    return `<span class="status-tip-wrap">
      <button type="button" class="badge ${m.cls} status-tip-trigger" aria-describedby="${tipId}"
        title="${esc(typeLabel)} · Requested by ${esc(by)} · ${esc(when)}">
        ${iconHtml}${esc(m.label)}
      </button>
      <span class="status-tip" role="tooltip" id="${tipId}">
        <span class="status-tip-row"><strong>Request type</strong> ${esc(typeLabel)}</span>
        <span class="status-tip-row"><strong>Requested by</strong> ${esc(by)}</span>
        <span class="status-tip-row"><strong>Date</strong> ${esc(when)}</span>
        <span class="status-tip-row"><strong>Reason</strong> ${esc(reason)}</span>
      </span>
    </span>`;
}

function updatePendingBlockChip(count) {
    lastPendingBlockCount = Number(count) || 0;
    const chip = document.getElementById('pending-block-count');
    const opt = document.getElementById('opt-pending-block');
    if (chip) {
        if (lastPendingBlockCount > 0) {
            chip.hidden = false;
            chip.textContent = String(lastPendingBlockCount);
            chip.setAttribute('aria-label', lastPendingBlockCount + ' pending block requests');
        } else {
            chip.hidden = true;
            chip.textContent = '';
        }
    }
    if (opt) {
        opt.textContent = lastPendingBlockCount > 0
            ? `Pending Block (${lastPendingBlockCount})`
            : 'Pending Block';
    }
}

function updatePendingDeleteOpt(count) {
    const n = Number(count) || 0;
    const opt = document.getElementById('opt-pending-delete');
    if (opt) {
        opt.textContent = n > 0 ? `Pending Delete (${n})` : 'Pending Delete';
    }
}

async function loadUsers(page) {
    if (page) userPage = page;
    const search = encodeURIComponent(document.getElementById('user-search').value.trim());
    const role = encodeURIComponent(document.getElementById('user-role')?.value || '');
    const status = encodeURIComponent(document.getElementById('user-status')?.value || '');
    const d = await api(`users.php?search=${search}&role=${role}&status=${status}&${pagerQuery(userPage, 'users-per-page')}`);
    userCache = {};
    updatePendingBlockChip(d.pending_block_count);
    updatePendingDeleteOpt(d.pending_delete_count);
    const myId = myUserId();
    const canSeeOtherAdmins = hasPriv('view_other_admins') || hasPriv('manage_other_admins');
    const rows = (d.users || []).filter(u => {
        const uid = String(u.id || u.id_number || '');
        if (myId && uid === myId) return false;
        if ((u.role || 'user') !== 'admin') return true;
        if (canSeeOtherAdmins) return true;
        return myId && String(u.created_by || '') === myId;
    });
    document.getElementById('users-body').innerHTML = rows.map(u => {
        const uid = String(u.id || u.id_number || '');
        const qid = JSON.stringify(uid);
        userCache[uid] = u;
        const pending = u.pending_requests || [];
        const canManage = canActOnAccount(u);
        const uiStatus = accountUiStatus(u);
        const isBlocked = u.account_status === 'blocked';
        // View only while Inactive (not yet logged in) or while an Administrator profile is incomplete
        const viewOnly = uiStatus === 'inactive'
            || (u.role === 'admin' && u.registration_status && u.registration_status !== 'complete');
        const hasPending = pending.length > 0;
        const pendingBlock = u.pending_block || null;
        const pendingUnblock = u.pending_unblock || null;
        const pendingDelete = u.pending_delete || null;
        const iAmRequester = (info) => info && myId && String(info.requested_by || '') === myId;

        const items = [
            `<button type="button" class="row-menu-item view" onclick='closeAcctMenus();viewUser(${qid})'><i class="fa-solid fa-eye"></i> View</button>`
        ];

        if (uiStatus === 'pending_delete') {
            if (canManage && iAmRequester(pendingDelete)) {
                const rid = pendingDelete?.id || 0;
                items.push(`<button type="button" class="row-menu-item cancel-req" onclick='closeAcctMenus();cancelAdminRequest("delete","account",${qid},${rid})'><i class="fa-solid fa-rotate-left"></i> Cancel Delete Request</button>`);
            }
        } else if (uiStatus === 'pending_block') {
            if (canManage && iAmRequester(pendingBlock)) {
                const rid = pendingBlock?.id || 0;
                items.push(`<button type="button" class="row-menu-item cancel-req" onclick='closeAcctMenus();cancelAdminRequest("block","account",${qid},${rid})'><i class="fa-solid fa-rotate-left"></i> Cancel Block Request</button>`);
            }
        } else if (uiStatus === 'pending_unblock') {
            if (canManage && iAmRequester(pendingUnblock)) {
                const rid = pendingUnblock?.id || 0;
                items.push(`<button type="button" class="row-menu-item cancel-req" onclick='closeAcctMenus();cancelAdminRequest("unblock","account",${qid},${rid})'><i class="fa-solid fa-rotate-left"></i> Cancel Unblock Request</button>`);
            }
        } else if (viewOnly) {
            // View only: no Edit, Block, Delete, or Privileges until the account is Active
        } else {
            // Active or Blocked — no pending request
            if (canManage && hasPriv('edit_user_player') && !isBlocked) {
                items.push(`<button type="button" class="row-menu-item edit" onclick='closeAcctMenus();editUser(${qid})'><i class="fa-solid fa-pen"></i> Edit</button>`);
            }
            const ownedAdmin = u.role === 'admin' && myId && String(u.created_by || '') === myId && uid !== myId;
            if (ownedAdmin && !isBlocked && hasPriv('assign_admin_privileges')) {
                items.push(`<button type="button" class="row-menu-item priv" onclick='openAccountPrivileges(${qid})'><i class="fa-solid fa-user-shield"></i> Manage Privileges</button>`);
            }
            if (canManage && isBlocked && hasPriv('unblock_user') && !hasPending) {
                items.push(`<button type="button" class="row-menu-item unblock" onclick='closeAcctMenus();requestAdminAction("unblock","account",${qid})'><i class="fa-solid fa-lock-open"></i> Request Unblock</button>`);
            } else if (canManage && !isBlocked && hasPriv('block_user') && !hasPending) {
                items.push(`<button type="button" class="row-menu-item block" onclick='closeAcctMenus();requestAdminAction("block","account",${qid})'><i class="fa-solid fa-ban"></i> Request Block</button>`);
            }
            if (canManage && hasPriv('delete_user_player') && !hasPending) {
                items.push(`<div class="row-menu-divider" role="separator"></div>`);
                items.push(`<button type="button" class="row-menu-item delete" onclick='closeAcctMenus();requestDelete("account",${qid})'><i class="fa-solid fa-trash"></i> Request Delete</button>`);
            }
        }

        const canEdit = canManage && hasPriv('edit_user_player') && !isBlocked && !hasPending;
        // The whole row opens the details; Edit stays available in the three-dot menu and in the details modal.
        const fullName = ((u.first_name || '') + ' ' + (u.last_name || '')).trim();
        const nameCell = esc(fullName);
        const rowCls = uiStatus === 'pending_delete' ? ' class="row-pending-delete"'
            : ((uiStatus === 'pending_block' || uiStatus === 'pending_unblock') ? ' class="row-pending"' : '');
        return `<tr${rowCls} data-row-id="${esc(uid)}" tabindex="0" aria-label="View details for ${esc(fullName || u.username || 'account')}">
            <td>${esc(u.employee_id || '')}</td>
            <td>${nameCell}</td>
            <td>${esc(u.username || '')}</td>
            <td>${esc((u.email && String(u.email).indexOf('@csu.invalid') === -1) ? u.email : '')}</td>
            <td>${roleBadge(u.role || 'user')}</td>
            <td>${accountStatusBadge(u)}</td>
            <td>
                <div class="row-menu" id="acct-menu-${esc(uid)}">
                    <button type="button" class="row-menu-btn" onclick='toggleAcctMenu(event,${qid})' title="Actions" aria-label="Open actions for ${esc((u.first_name || '') + ' ' + (u.last_name || ''))}">
                        <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
                    </button>
                    <div class="row-menu-list" onclick="event.stopPropagation()">${items.join('')}</div>
                </div>
            </td></tr>`;
    }).join('') || '<tr><td colspan="7">No accounts found.</td></tr>';
    renderTablePager('users-pager', d, 'loadUsers', 'users-per-page');
}

function fillAgeFromBirthday(dateId, ageId) {
    const v = document.getElementById(dateId)?.value;
    const ageEl = document.getElementById(ageId);
    if (!v || !ageEl) return;
    const b = new Date(v), t = new Date();
    let age = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) age--;
    ageEl.value = age >= 0 ? age : '';
}

async function editUser(id) {
    if (!hasPriv('edit_user_player')) {
        alertBox('alert-box', 'You do not have permission to edit accounts.', 'error');
        return;
    }
    const cached = userCache[id];
    if (cached && !canActOnAccount(cached)) {
        alertBox('alert-box', 'You cannot edit another Administrator unless Super Admin grants that privilege.', 'error');
        return;
    }
    const d = await api(`users.php?action=get&id=${id}`);
    if (d.status !== 'success') {
        alertBox('alert-box', d.message || 'Unable to load account.', 'error');
        return;
    }
    const u = d.account || {};
    if (u.account_status === 'blocked') {
        alertBox('alert-box', 'This account is blocked. Unblock it before editing.', 'error');
        return;
    }
    if (u.account_status === 'inactive') {
        alertBox('alert-box', 'This account is view-only until it logs in and becomes Active.', 'error');
        return;
    }
    if ((u.pending_requests || []).length || (cached && (cached.pending_requests || []).length)) {
        alertBox('alert-box', 'This account has a pending request and is read-only until it is resolved.', 'error');
        return;
    }
    document.getElementById('u-id').value = u.id_number || u.id || '';
    document.getElementById('u-idn').value = u.id_number || u.employee_id || '';
    document.getElementById('u-fn').value = u.first_name || '';
    document.getElementById('u-mn').value = u.middle_name || '';
    document.getElementById('u-ln').value = u.last_name || '';
    document.getElementById('u-sx').value = u.suffix || '';
    document.getElementById('u-bd').value = u.birthday || '';
    document.getElementById('u-age').value = u.age || '';
    document.getElementById('u-gd').value = u.gender || '';
    document.getElementById('u-em').value = u.email || '';
    const emailInput = document.getElementById('u-em');
    if (emailInput) {
        emailInput.dataset.originalEmail = u.email || '';
        emailInput.classList.remove('input-error');
        if (u.email) emailInput.classList.add('input-success');
    }
    const emailErr = document.getElementById('u-em-err');
    if (emailErr) emailErr.textContent = '';
    document.getElementById('u-un').value = u.username || '';
    document.getElementById('u-st').value = u.street || '';
    document.getElementById('u-br').value = u.barangay || '';
    document.getElementById('u-ct').value = u.city || '';
    document.getElementById('u-pv').value = u.province || '';
    document.getElementById('u-co').value = u.country || '';
    document.getElementById('u-zp').value = u.zip_code || '';
    openModal('editUserModal');
}

async function saveUserInfo(e) {
    e.preventDefault();
    if (!hasPriv('edit_user_player')) {
        alertBox('alert-box', 'You do not have permission to edit accounts.', 'error');
        return;
    }
    const pw = await askLoginPassword('Confirm Edit', 'Enter your login password to save these changes.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'update');
    fd.append('confirm_password', pw);
    const d = await api('users.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('editUserModal'); loadUsers(); }
}

async function viewUser(id) {
    const d = await api(`users.php?action=view&id=${id}`);
    if (d.status !== 'success') {
        alertBox('alert-box', d.message || 'Unable to load account.', 'error');
        return;
    }
    const a = d.account || {};
    const cached = userCache[id];
    const name = a.name && a.name !== '-' ? a.name : '';
    const initials = ((a.first_name || 'A').charAt(0) + (a.last_name || '').charAt(0)).toUpperCase();
    const emailText = (a.email && String(a.email).indexOf('@csu.invalid') === -1) ? a.email : '';
    const roleLabel = { super_admin: 'Super Admin', admin: 'Administrator', user: 'User' }[a.role || (cached && cached.role) || 'user'] || 'User';
    const field = (label, value) => `<div class="vd-field"><span>${label}</span><strong>${esc(value || '')}</strong></div>`;
    const statusHtml = cached ? accountStatusBadge(Object.assign({}, cached, { account_status: a.account_status || cached.account_status }))
        : `<span class="badge badge-status-active">${esc(a.account_status || 'active')}</span>`;
    const fmtDT = (v) => {
        if (!v) return '';
        const d = new Date(String(v).replace(' ', 'T'));
        return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
    };
    const shown = (v) => (v === null || v === undefined || String(v).trim() === '') ? '—' : String(v);
    const fieldOk = (label, value) => `<div class="vd-field"><span>${label}</span><strong>${esc(shown(value))}</strong></div>`;
    const approvalLabel = { approved: 'Approved', pending: 'Pending', rejected: 'Rejected' }[a.approval_status] || '';
    const address = [a.street, a.barangay, a.city, a.province, a.country, a.zip_code].filter(v => v && String(v).trim() !== '').join(', ');
    const personal = a.personal_visible
        ? `${fieldOk('Full Name', name)}
           ${fieldOk('Employee ID', a.id_number)}
           ${fieldOk('Birthday', a.birthday)}
           ${fieldOk('Age', a.age)}
           ${fieldOk('Sex', a.gender)}
           <div class="vd-field" style="grid-column:1/-1"><span>Address</span><strong>${esc(shown(address))}</strong></div>`
        : `${fieldOk('Full Name', name)}
           ${fieldOk('Employee ID', a.id_number)}`;
    document.getElementById('view-user-body').innerHTML = `
        <div class="vd-hero">
            <div class="vd-avatar">${esc(initials)}</div>
            <div>
                <p class="vd-kicker">Employee ID ${esc(shown(a.id_number))}</p>
                <h4>${esc(name)}</h4>
                <div class="vd-hero-meta">${roleBadge(a.role || (cached && cached.role) || 'user')} ${statusHtml}</div>
            </div>
        </div>
        <div class="vd-section">
            <h4>Personal Information</h4>
            <div class="vd-grid">${personal}</div>
            ${a.personal_visible ? '' : '<p class="vd-note">More personal details are shown to administrators who have the Edit Account privilege.</p>'}
        </div>
        <div class="vd-section">
            <h4>Account Information</h4>
            <div class="vd-grid">
                ${fieldOk('Username', a.username)}
                ${fieldOk('Email Address', emailText)}
                ${fieldOk('Account Role', roleLabel)}
                <div class="vd-field"><span>Account Status</span><strong>${statusHtml}</strong></div>
            </div>
        </div>
        <div class="vd-section">
            <h4>Administrative Information</h4>
            <div class="vd-grid">
                ${fieldOk('Account Created', fmtDT(a.created_at))}
                ${fieldOk('Last Login', fmtDT(a.last_login) || 'No login recorded')}
                ${fieldOk('Approval Status', approvalLabel)}
                ${a.created_by_label ? fieldOk('Created By', a.created_by_label) : ''}
            </div>
        </div>`;
    const editBtn = document.getElementById('view-user-edit-btn');
    if (editBtn) {
        const blocked = a.account_status === 'blocked' || (cached && cached.account_status === 'blocked');
        const pending = (cached && (cached.pending_requests || []).length) || 0;
        const viewOnly = (a.account_status || (cached && cached.account_status)) === 'inactive'
            || (a.role === 'admin' && a.registration_status && a.registration_status !== 'complete');
        const canEdit = hasPriv('edit_user_player') && (!cached || canActOnAccount(cached)) && !blocked && !pending && !viewOnly;
        editBtn.style.display = canEdit ? '' : 'none';
        editBtn.disabled = !canEdit;
        editBtn.title = '';
        editBtn.onclick = canEdit ? () => { closeModal('viewUserModal'); editUser(id); } : null;
    }
    openModal('viewUserModal');
}

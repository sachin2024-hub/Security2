let currentPage = 1;
let accountCache = {};

function accountUiStatus(a) {
  const st = String(a.account_status || 'active').toLowerCase();
  const pending = a.pending_requests || [];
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

function statusLabel(a) {
  const key = typeof a === 'object' ? accountUiStatus(a) : String(a || 'active');
  const map = {
    active: { label: 'Active', cls: 'badge-status-active', icon: '' },
    pending_block: { label: 'Pending Block', cls: 'badge-status-pending', icon: 'fa-clock' },
    pending_unblock: { label: 'Pending Unblock', cls: 'badge-status-pending', icon: 'fa-clock' },
    pending_delete: { label: 'Pending Delete', cls: 'badge-status-pending-delete', icon: 'fa-trash' },
    blocked: { label: 'Blocked', cls: 'badge-status-blocked', icon: '' },
    inactive: { label: 'Inactive', cls: 'badge-status-inactive', icon: '' }
  };
  const m = map[key] || map.active;
  const iconHtml = m.icon ? `<i class="fa-solid ${m.icon}" aria-hidden="true"></i> ` : '';
  if (typeof a !== 'object') {
    return `<span class="badge ${m.cls}">${iconHtml}${esc(m.label)}</span>`;
  }
  const pendingInfo = key === 'pending_block' ? (a.pending_block || null)
    : (key === 'pending_unblock' ? (a.pending_unblock || null)
      : (key === 'pending_delete' ? (a.pending_delete || null) : null));
  if (!pendingInfo) {
    return `<span class="badge ${m.cls}">${iconHtml}${esc(m.label)}</span>`;
  }
  const typeLabel = key === 'pending_delete' ? 'Delete' : (key === 'pending_unblock' ? 'Unblock' : 'Block');
  const by = pendingInfo.requested_by_name || pendingInfo.requested_by || '—';
  const when = fmtPendingWhen(pendingInfo.created_at || pendingInfo.requested_at);
  const reason = pendingInfo.reason || '—';
  const tipId = 'sa-tip-' + esc(String(a.id || a.id_number || '').replace(/[^a-zA-Z0-9_-]/g, ''));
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
  const n = Number(count) || 0;
  const chip = document.getElementById('pending-block-count');
  const opt = document.getElementById('opt-pending-block');
  if (chip) {
    if (n > 0) {
      chip.hidden = false;
      chip.textContent = String(n);
    } else {
      chip.hidden = true;
      chip.textContent = '';
    }
  }
  if (opt) {
    opt.textContent = n > 0 ? `Pending Block (${n})` : 'Pending Block';
  }
}

function accountKey(a) {
  return String((a && (a.id != null && a.id !== '' ? a.id : a.id_number)) || '');
}

function jsStr(v) {
  return JSON.stringify(String(v ?? ''));
}

function displayRole(a) {
  if (Number(a && a.designated_super_admin) === 1) return 'super_admin';
  if ((a.role || '') === 'super_admin') return 'super_admin';
  // Former Super Admin stays Super Admin while blocked; becomes Admin only after Unblock.
  if (Number(a && a.former_super_admin) === 1 && (a.account_status || '') === 'blocked') return 'super_admin';
  if (Number(a && a.former_super_admin) === 1) return 'admin';
  return a.role || 'user';
}

document.addEventListener('DOMContentLoaded', () => {
  load(1);
  const search = document.getElementById('search');
  const role = document.getElementById('role-filter');
  const status = document.getElementById('status-filter');
  let timer;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 150);
  });
  role.addEventListener('change', () => load(1));
  status.addEventListener('change', () => load(1));
  document.addEventListener('click', closeAcctMenus);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAcctMenus(); });
  setInterval(() => {
    if (document.querySelector('.modal-overlay.show, .row-menu.open')) return;
    load();
  }, 4000);
  if (new URLSearchParams(location.search).get('create') === '1') {
    openCreateAdmin();
  }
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
async function load(page){
  if (page) currentPage = page;
  try {
    const d=await api(`accounts.php?action=list&search=${encodeURIComponent(document.getElementById('search').value)}&role=${encodeURIComponent(document.getElementById('role-filter').value)}&status=${encodeURIComponent(document.getElementById('status-filter').value)}&${pagerQuery(currentPage)}`);
    if (!d || d.status !== 'success') {
      document.getElementById('tbody').innerHTML='<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:2rem">'+(d && d.message ? esc(d.message) : 'Could not load accounts.')+'</td></tr>';
      return;
    }
    // A refresh that was already in flight must not wipe a menu opened meanwhile.
    if (!page && document.querySelector('.row-menu.open')) return;
    updatePendingBlockChip(d.pending_block_count);
    accountCache = {};
    document.getElementById('tbody').innerHTML=(d.accounts||[]).map(a=>{
    const id = accountKey(a);
    const qid = jsStr(id);
    accountCache[id] = a;
    const hasName = String(a.first_name || '').trim() || String(a.last_name || '').trim();
    const displayName = hasName ? [a.first_name, a.last_name].filter(Boolean).join(' ') : '';
    const initials = (hasName
      ? ((a.first_name || '').charAt(0) + (a.last_name || '').charAt(0))
      : (a.username || 'A').charAt(0)).toUpperCase();
    const emailText = (a.email && String(a.email).indexOf('@csu.invalid') === -1) ? a.email : '';
    const role = displayRole(a);
    const isFormerSa = Number(a.former_super_admin) === 1 || role === 'super_admin';
    const privItem = (a.account_status !== 'blocked' && (role === 'super_admin' || role === 'admin' || isFormerSa))
      ? `<button type="button" class="row-menu-item priv" onclick='closeAcctMenus();openAccountPrivileges(${qid})'><i class="fa-solid fa-user-shield"></i> Manage Privileges</button>`
      : '';
    const isBlocked = a.account_status === 'blocked';
    const pending = a.pending_requests || [];
    const hasPending = pending.length > 0;
    const pendingBlock = a.pending_block || null;
    const pendingUnblock = a.pending_unblock || null;
    const pendingDelete = a.pending_delete || null;
    const uiStatus = accountUiStatus(a);
    // View only while Inactive (not yet logged in) or while an Administrator profile is incomplete
    const viewOnly = Number(a.pending_registration) === 1
      || uiStatus === 'inactive'
      || (role === 'admin' && a.registration_status && a.registration_status !== 'complete');

    let actionItems = '';
    if (uiStatus === 'pending_block' && pendingBlock?.id) {
      actionItems = `
        <button type="button" class="row-menu-item approve" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingBlock.id)},"approve","block")'><i class="fa-solid fa-check"></i> Approve Block</button>
        <button type="button" class="row-menu-item reject" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingBlock.id)},"reject","block")'><i class="fa-solid fa-xmark"></i> Reject Request</button>`;
    } else if (uiStatus === 'pending_unblock' && pendingUnblock?.id) {
      actionItems = `
        <button type="button" class="row-menu-item approve" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingUnblock.id)},"approve","unblock")'><i class="fa-solid fa-check"></i> Approve Unblock</button>
        <button type="button" class="row-menu-item reject" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingUnblock.id)},"reject","unblock")'><i class="fa-solid fa-xmark"></i> Reject Request</button>`;
    } else if (uiStatus === 'pending_delete' && pendingDelete?.id) {
      actionItems = `
        <button type="button" class="row-menu-item approve" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingDelete.id)},"approve","delete")'><i class="fa-solid fa-check"></i> Approve Delete</button>
        <button type="button" class="row-menu-item reject" onclick='closeAcctMenus();reviewPendingRequest(${Number(pendingDelete.id)},"reject","delete")'><i class="fa-solid fa-xmark"></i> Reject Request</button>`;
    } else if (isBlocked) {
      actionItems = `<button type="button" class="row-menu-item unblock" onclick='closeAcctMenus();act("unblock",${qid},${jsStr(role)},${isFormerSa ? 1 : 0})'><i class="fa-solid fa-lock-open"></i> Unblock</button>`;
    } else {
      actionItems = `<button type="button" class="row-menu-item block" onclick='closeAcctMenus();act("block",${qid})'><i class="fa-solid fa-ban"></i> Block Account</button>`;
    }

    const editItem = (!hasPending && !isBlocked && !viewOnly)
      ? `<button type="button" class="row-menu-item edit" onclick='closeAcctMenus();edit(${qid})'><i class="fa-solid fa-pen"></i> Edit</button>`
      : '';
    const deleteItem = (!hasPending && !viewOnly)
      ? `<div class="row-menu-divider" role="separator"></div>
         <button type="button" class="row-menu-item delete" onclick='closeAcctMenus();act("delete",${qid})'><i class="fa-solid fa-trash"></i> Delete Account</button>`
      : '';
    const rowCls = uiStatus === 'pending_delete' ? ' class="row-pending-delete"'
      : ((uiStatus === 'pending_block' || uiStatus === 'pending_unblock') ? ' class="row-pending"' : '');
    return `<tr${rowCls} data-row-id="${esc(id)}" tabindex="0" aria-label="View details for ${esc(displayName || a.username || 'account')}">
      <td><div class="row-user"><div class="row-avatar">${initials}</div><div><div class="row-name">${esc(displayName)}</div><div class="row-id">${esc(a.employee_id || '')}</div></div></div></td>
      <td>${esc(a.username)}</td>
      <td>${esc(emailText)}</td>
      <td>${roleBadge(displayRole(a))}</td>
      <td>${statusLabel(a)}</td>
      <td>
        <div class="row-menu" id="acct-menu-${esc(id)}">
          <button type="button" class="row-menu-btn" onclick='toggleAcctMenu(event,${qid})' title="Actions" aria-label="Open actions for ${esc(displayName || a.username || 'account')}">
            <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
          </button>
          <div class="row-menu-list" onclick="event.stopPropagation()">
            <button type="button" class="row-menu-item view" onclick='closeAcctMenus();viewDetails(${qid})'><i class="fa-solid fa-eye"></i> View</button>
            ${editItem}
            ${!hasPending && !viewOnly ? privItem : ''}
            ${viewOnly ? '' : actionItems}
            ${deleteItem}
          </div>
        </div>
      </td>
    </tr>`;
  }).join('')||'<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:2rem">No accounts found.</td></tr>';
    renderTablePager('pager', d, 'load');
  } catch (err) {
    document.getElementById('tbody').innerHTML='<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:2rem">Could not load accounts.</td></tr>';
  }
}

async function reviewPendingRequest(requestId, action, kind) {
  const kindName = kind || 'block';
  const copy = {
    approve: {
      block: { title: 'Confirm Approve Block', hint: 'Enter your login password to block this user.' },
      unblock: { title: 'Confirm Approve Unblock', hint: 'Enter your login password to unblock this user.' },
      delete: { title: 'Confirm Approve Delete', hint: 'Enter your login password to soft-delete this account.' }
    },
    reject: {
      block: { title: 'Confirm Reject', hint: 'Enter your login password to reject this request.' },
      unblock: { title: 'Confirm Reject', hint: 'Enter your login password to reject this request.' },
      delete: { title: 'Reject Delete Request', hint: 'Enter a short reason and your password to reject this delete request.' }
    }
  };
  let pw = '';
  let rejectionReason = '';
  if (action === 'reject' && kindName === 'delete') {
    const result = await askLoginPassword(
      copy.reject.delete.title,
      copy.reject.delete.hint,
      { requireReason: true, reasonPlaceholder: 'Why are you rejecting this delete request?', confirmLabel: 'Reject Request' }
    );
    if (!result) return;
    pw = typeof result === 'string' ? result : (result.password || '');
    rejectionReason = typeof result === 'object' ? (result.reason || '') : '';
  } else {
    const msg = action === 'approve'
      ? (copy.approve[kindName] || copy.approve.block)
      : (copy.reject[kindName] || copy.reject.block);
    pw = await askLoginPassword(msg.title, msg.hint);
    if (!pw) return;
    if (typeof pw === 'object') pw = pw.password || '';
  }
  const fd = new FormData();
  fd.append('action', action);
  fd.append('id', String(requestId));
  fd.append('confirm_password', pw);
  if (rejectionReason) fd.append('rejection_reason', rejectionReason);
  const d = await api('delete_requests.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  if (d.status === 'success') {
    await load();
    if (typeof refreshDeleteNotifications === 'function') refreshDeleteNotifications(true);
  }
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
let pendingEditPassword = '';

async function edit(id) {
  const d = await api(`accounts.php?action=get&id=${id}`);
  if (d.status !== 'success') { alertBox('alert-box', d.message || 'Unable to load account.', 'error'); return; }
  const a = d.account || {};
  if (a.account_status === 'blocked') {
    alertBox('alert-box', 'This account is blocked. Unblock it before editing.', 'error');
    return;
  }
  if (a.account_status === 'inactive') {
    alertBox('alert-box', 'This account is view-only until it logs in and becomes Active.', 'error');
    return;
  }
  document.getElementById('e-id').value = a.id || a.id_number || '';
  document.getElementById('e-idn').value = a.id_number || a.employee_id || '';
  document.getElementById('e-fn').value = a.first_name || '';
  document.getElementById('e-mn').value = a.middle_name || '';
  document.getElementById('e-ln').value = a.last_name || '';
  document.getElementById('e-sx').value = a.suffix || '';
  document.getElementById('e-bd').value = a.birthday || '';
  document.getElementById('e-age').value = a.age || '';
  document.getElementById('e-gd').value = a.gender || '';
  document.getElementById('e-em').value = a.email || '';
  const emailInput = document.getElementById('e-em');
  if (emailInput) {
    emailInput.dataset.originalEmail = a.email || '';
    emailInput.classList.remove('input-error');
    emailInput.classList.add(a.email ? 'input-success' : '');
  }
  const emailErr = document.getElementById('e-em-err');
  if (emailErr) emailErr.textContent = '';
  document.getElementById('e-un').value = a.username || '';
  document.getElementById('e-role').value = Number(a.designated_super_admin) === 1 ? 'super_admin' : (a.role || 'user');
  if (typeof updateRolePrivilegePreview === 'function') {
    const selected = String(a.privileges || '').split(',').map(s => s.trim()).filter(Boolean);
    updateRolePrivilegePreview(document.getElementById('e-role').value, 'edit-role-priv-preview', { selected: selected });
  }
  document.getElementById('e-st').value = a.street || '';
  document.getElementById('e-br').value = a.barangay || '';
  document.getElementById('e-ct').value = a.city || '';
  document.getElementById('e-pv').value = a.province || '';
  document.getElementById('e-co').value = a.country || '';
  document.getElementById('e-zp').value = a.zip_code || '';
  if (typeof clearEditErrors === 'function') clearEditErrors();
  openModal('editModal');
}
async function viewDetails(id) {
  const cached = accountCache[id];
  const d = (cached && Number(cached.pending_registration) === 1)
    ? { status: 'success', account: cached }
    : await api(`accounts.php?action=get&id=${id}`);
  if (d.status !== 'success') { alertBox('alert-box', d.message || 'Unable to load account.', 'error'); return; }
  const a = d.account || {};
  const name = [a.first_name, a.middle_name, a.last_name, a.suffix].filter(Boolean).join(' ');
  try {
    const fd = new FormData();
    fd.append('action', 'view_record');
    fd.append('type', 'account');
    fd.append('id', String(a.id_number || id));
    fd.append('name', name || ('Account ' + id));
    fetch(API + 'audit_event.php', { method: 'POST', body: fd, credentials: 'same-origin' }).catch(() => {});
  } catch (e) {}
  const initials = ((a.first_name || 'A').charAt(0) + (a.last_name || '').charAt(0)).toUpperCase();
  const fmtDT = (v) => {
    if (!v) return '';
    const d = new Date(String(v).replace(' ', 'T'));
    return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
  };
  const field = (label, value, full = '') => `<div class="vd-field${full}"><span>${label}</span><strong>${esc((value === null || value === undefined || String(value).trim() === '') ? '—' : value)}</strong></div>`;
  const emailText = (a.email && String(a.email).indexOf('@csu.invalid') === -1) ? a.email : '';
  const role = displayRole(a);
  let privSection = '';
  if (typeof window.renderPrivilegeSummary === 'function') {
    const privKeys = String(a.privileges || '').split(',').map(s => s.trim()).filter(Boolean);
    const privHtml = window.renderPrivilegeSummary(role, privKeys);
    if (privHtml) privSection = `<div class="vd-section"><h4>Privileges</h4>${privHtml}</div>`;
  }
  document.getElementById('view-details-body').innerHTML = `
    <div class="vd-hero">
      <div class="vd-avatar">${esc(initials)}</div>
      <div>
        <p class="vd-kicker">Account Details</p>
        <h4>${esc(name)}</h4>
        <div class="vd-hero-meta">${roleBadge(role)} ${badge(a.account_status || 'active')}</div>
      </div>
    </div>
    <div class="vd-section">
      <h4>Personal Information</h4>
      <div class="vd-grid">
        ${field('ID Number', a.id_number || a.employee_id)}
        ${field('First Name', a.first_name)}
        ${field('Middle Name', a.middle_name)}
        ${field('Last Name', a.last_name)}
        ${field('Suffix', a.suffix)}
        ${field('Birthday', a.birthday)}
        ${field('Age', a.age)}
        ${field('Sex', a.gender)}
      </div>
    </div>
    <div class="vd-section">
      <h4>Account Information</h4>
      <div class="vd-grid">
        ${field('Username', a.username)}
        ${field('Email Address', emailText)}
        ${field('Account Role', fmtRole(role))}
        <div class="vd-field"><span>Account Status</span><strong>${badge(a.account_status || 'active')}</strong></div>
      </div>
    </div>
    <div class="vd-section">
      <h4>Administrative Information</h4>
      <div class="vd-grid">
        ${field('Account Created', fmtDT(a.created_at))}
        ${field('Last Login', fmtDT(a.last_login) || 'No login recorded')}
        ${field('Approval Status', { approved: 'Approved', pending: 'Pending', rejected: 'Rejected' }[a.approval_status] || '')}
        ${field('Registration Status', a.registration_status)}
        ${a.created_by_label ? field('Created By', a.created_by_label) : ''}
      </div>
    </div>
    <div class="vd-section">
      <h4>Address Information</h4>
      <div class="vd-grid">
        ${field('Street / Purok', a.street)}
        ${field('Barangay', a.barangay)}
        ${field('City', a.city)}
        ${field('Province', a.province)}
        ${field('Country', a.country)}
        ${field('Zip Code', a.zip_code)}
      </div>
    </div>
    ${privSection}`;
  const viewEditBtn = document.getElementById('view-edit-btn');
  if (viewEditBtn) {
    const blocked = a.account_status === 'blocked';
    const viewOnly = a.account_status === 'inactive'
      || (a.role === 'admin' && a.registration_status && a.registration_status !== 'complete');
    viewEditBtn.disabled = blocked || viewOnly;
    viewEditBtn.title = viewOnly
      ? 'View only until this account logs in and becomes Active'
      : (blocked ? 'Unblock the account before editing' : '');
    viewEditBtn.onclick = (blocked || viewOnly) ? null : () => { closeModal('viewModal'); edit(id); };
  }
  openModal('viewModal');
}
async function openCreateAdmin() {
  const form = document.getElementById('registerForm');
  if (form) form.reset();
  document.querySelectorAll('#registerForm .error-message').forEach(el => { el.textContent = ''; });
  document.querySelectorAll('#registerForm .input-error').forEach(el => el.classList.remove('input-error'));
  if (typeof updateRolePrivilegePreview === 'function') updateRolePrivilegePreview('', 'create-role-priv-preview');
  if (typeof loadNextIdNumber === 'function') loadNextIdNumber();
  try {
    const d = await api('session.php');
    if (d && d.status === 'success' && d.user) window.CSU_USER = d.user;
  } catch (e) {}
  openModal('createAdminModal');
}
if (typeof initClickableRows === 'function') initClickableRows({ tbodyId: 'tbody', modalId: 'viewModal', open: viewDetails });
document.getElementById('editForm').onsubmit = async e => {
  e.preventDefault();
  if (typeof validateEditForm === 'function' && !validateEditForm()) {
    alertBox('alert-box', 'Please fix the highlighted fields before saving.', 'error');
    return;
  }
  const pw = await askLoginPassword('Confirm Edit', 'Enter your login password to save these changes.');
  if (!pw) return;
  pendingEditPassword = pw;
  const hiddenPw = document.getElementById('e-confirm-password');
  if (hiddenPw) hiddenPw.value = pendingEditPassword;
  const fd = new FormData(e.target); fd.append('action', 'update');
  const chosenRole = document.getElementById('e-role')?.value;
  if (chosenRole === 'admin' && typeof getRolePrivilegeSelection === 'function') {
    fd.append('privileges', getRolePrivilegeSelection('edit-role-priv-preview').join(','));
  }
  const accountId = String(document.getElementById('e-id')?.value || '');
  const myId = String((window.CSU_USER && (window.CSU_USER.id_number || window.CSU_USER.id)) || '');
  const d = await api('accounts.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  if (d.status === 'success') {
    pendingEditPassword = '';
    if (hiddenPw) hiddenPw.value = '';
    if (chosenRole === 'super_admin' && accountId !== myId && window.CSU_USER) {
      window.CSU_USER.can_create_super_admin = false;
    }
    closeModal('editModal');
    load();
  }
};
async function act(action, id, accountRole, formerSa) {
  const restoreAsAdmin = action === 'unblock';
  if (restoreAsAdmin && typeof openFormerSaUnblockPreview === 'function') {
    openFormerSaUnblockPreview(id);
    return;
  }

  // Load account so Block/Unblock modal can show name, ID, and role.
  let account = null;
  if (action === 'block' || action === 'unblock' || action === 'delete') {
    const info = await api(`accounts.php?action=get&id=${encodeURIComponent(id)}`);
    if (info.status === 'success' && info.account) {
      account = info.account;
      account.full_name = [account.first_name, account.middle_name, account.last_name, account.suffix].filter(Boolean).join(' ');
      account.role = displayRole(account);
    }
  }

  if (action === 'block' || action === 'unblock') {
    if (typeof askAccountStatusAction !== 'function') {
      alertBox('alert-box', 'Could not open the confirmation form. Please refresh and try again.', 'error');
      return;
    }
    const confirmed = await askAccountStatusAction({
      title: action === 'block' ? 'Block Account' : 'Unblock Account',
      hint: action === 'block'
        ? 'Review this account, enter a reason for blocking, then confirm with your password.'
        : 'Review this account, enter a reason for unblocking, then confirm with your password.',
      reasonPlaceholder: action === 'block'
        ? 'Why are you blocking this account?'
        : 'Why are you unblocking this account?',
      account: account,
      confirmLabel: action === 'block' ? 'Block Account' : 'Unblock Account',
      confirmTone: action
    });
    if (!confirmed) return;
    const fd = new FormData();
    fd.append('action', action);
    fd.append('id', id);
    fd.append('confirm_password', confirmed.password || '');
    fd.append('reason', confirmed.reason || '');
    const d = await api('accounts.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success' && window.CSU_USER && typeof d.can_create_super_admin === 'boolean') {
      window.CSU_USER.can_create_super_admin = d.can_create_super_admin;
    } else if (d.status === 'success' && action === 'block' && window.CSU_USER) {
      try {
        const s = await api('session.php');
        if (s && s.status === 'success' && s.user) window.CSU_USER = s.user;
      } catch (e) {}
    }
    await load();
    return;
  }

  let details = null;
  if (action === 'delete') {
    if (typeof askActionDetails !== 'function') {
      alertBox('alert-box', 'Could not open the confirmation form. Please refresh and try again.', 'error');
      return;
    }
    details = await askActionDetails({
      title: 'Delete Account',
      hint: 'Enter a reason, then confirm with your password.',
      requireFile: false,
      reasonPlaceholder: 'Why are you deleting this account?'
    });
    if (!details) return;
  }
  const result = await askLoginPassword(
    'Confirm Delete',
    'Enter your login password to permanently delete this account.',
    account ? { account: account } : undefined
  );
  if (!result) return;
  const fd = new FormData();
  fd.append('action', action);
  fd.append('id', id);
  fd.append('confirm_password', typeof result === 'string' ? result : (result.password || ''));
  if (details) {
    fd.append('reason', details.reason || '');
    if (details.file) fd.append('attachment', details.file);
  }
  const d = await api('accounts.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  if (d.status === 'success' && window.CSU_USER && typeof d.can_create_super_admin === 'boolean') {
    window.CSU_USER.can_create_super_admin = d.can_create_super_admin;
  }
  await load();
}

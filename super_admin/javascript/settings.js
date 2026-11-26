let settingsData = { roles: [], privileges: [], settings: [] };
let rolePage = 1, privPage = 1, setPage = 1;

document.addEventListener('DOMContentLoaded', () => load(1));

async function load() {
  const d = await api('settings.php?action=get');
  if (d.status !== 'success') return;
  settingsData = d;
  document.getElementById('priv-role').innerHTML = (d.roles || []).map(r => `<option value="${r.id}">${r.name}</option>`).join('');
  renderRoles(rolePage);
  renderPrivs(privPage);
  renderSettings(setPage);
}

function renderRoles(page) {
  if (page) rolePage = page;
  const pg = paginateRows(settingsData.roles || [], rolePage, 'role-per-page');
  rolePage = pg.page;
  document.getElementById('roles').innerHTML = pg.slice.map(r =>
    `<tr><td>${r.id}</td><td>${r.name}</td><td>${r.description || '-'}</td><td>${r.id <= 3 ? 'Default' : `<button class="btn btn-sm btn-primary" onclick='editRole(${JSON.stringify(r)})'>Edit</button> <button class="btn btn-sm btn-danger" onclick="delRole(${r.id})">Delete</button>`}</td></tr>`
  ).join('') || '<tr><td colspan="4">No roles.</td></tr>';
  renderTablePager('role-pager', pg, 'renderRoles', 'role-per-page');
}

function renderPrivs(page) {
  if (page) privPage = page;
  const pg = paginateRows(settingsData.privileges || [], privPage, 'priv-per-page');
  privPage = pg.page;
  document.getElementById('privs').innerHTML = pg.slice.map(p =>
    `<tr><td>${p.role_name}</td><td>${p.privilege_key}</td><td><button class="btn btn-sm btn-danger" onclick="rmPriv(${p.id})">Remove</button></td></tr>`
  ).join('') || '<tr><td colspan="3">No privileges.</td></tr>';
  renderTablePager('priv-pager', pg, 'renderPrivs', 'priv-per-page');
}

function renderSettings(page) {
  if (page) setPage = page;
  const pg = paginateRows(settingsData.settings || [], setPage, 'set-per-page');
  setPage = pg.page;
  document.getElementById('settings').innerHTML = pg.slice.map(s =>
    `<tr><td>${s.setting_key}</td><td><input id="s-${s.setting_key}" value="${s.setting_value}" style="width:100%;padding:.4rem;border:1px solid #cbd5e1;border-radius:6px"></td><td><button class="btn btn-sm btn-primary" onclick="saveSet('${s.setting_key}')">Save</button></td></tr>`
  ).join('') || '<tr><td colspan="3">No settings.</td></tr>';
  renderTablePager('set-pager', pg, 'renderSettings', 'set-per-page');
}

function newRole() {
  document.getElementById('roleForm').reset();
  document.getElementById('r-id').value = '';
  document.getElementById('roleTitle').textContent = 'Add Role';
  openModal('roleModal');
}
function editRole(r) {
  document.getElementById('r-id').value = r.id;
  document.getElementById('r-name').value = r.name;
  document.getElementById('r-desc').value = r.description || '';
  document.getElementById('roleTitle').textContent = 'Edit Role';
  openModal('roleModal');
}
document.getElementById('roleForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  fd.append('action', fd.get('id') ? 'update_role' : 'add_role');
  const d = await api('settings.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  if (d.status === 'success') { closeModal('roleModal'); load(); }
};
document.getElementById('privForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  fd.append('action', 'add_privilege');
  const d = await api('settings.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  if (d.status === 'success') { closeModal('privModal'); e.target.reset(); load(); }
};
async function delRole(id) {
  if (!confirm('Delete role?')) return;
  const fd = new FormData();
  fd.append('action', 'delete_role');
  fd.append('id', id);
  const d = await api('settings.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  load();
}
async function rmPriv(id) {
  const fd = new FormData();
  fd.append('action', 'remove_privilege');
  fd.append('id', id);
  const d = await api('settings.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
  load();
}
async function saveSet(k) {
  const fd = new FormData();
  fd.append('action', 'update_setting');
  fd.append('setting_key', k);
  fd.append('setting_value', document.getElementById('s-' + k).value);
  const d = await api('settings.php', { method: 'POST', body: fd });
  alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
}

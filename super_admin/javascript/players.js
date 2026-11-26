let currentPage = 1;
let statusFilter = '';
let teams = [];
let searchTimer = null;
let loadSeq = 0;
const AVATAR_COLORS = ['#f97316', '#0ea5e9', '#8b5cf6', '#10b981', '#ec4899', '#eab308', '#6366f1', '#14b8a6'];

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => load(1), 300);
  });
  document.querySelectorAll('#status-chips .pl-chip, .pl-stat').forEach(el =>
    el.addEventListener('click', () => setStatus(el.dataset.filter)));
  const qs=new URLSearchParams(location.search).get('status');
  if(['active','injured','inactive'].includes(qs)){ setStatus(qs); } else { load(1); }
  loadTeams();
  loadStats();
  document.addEventListener('click', closeMenus);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
  window.addEventListener('scroll', closeMenus, true);
  window.addEventListener('resize', closeMenus);
});

function closeMenus() {
  document.querySelectorAll('.pl-menu.open').forEach(el => el.classList.remove('open'));
}

function toggleMenu(ev, id) {
  ev.stopPropagation();
  const menu = document.getElementById('pl-menu-' + id);
  if (!menu) return;
  const wasOpen = menu.classList.contains('open');
  closeMenus();
  if (wasOpen) return;
  menu.classList.add('open');
  const btn = menu.querySelector('.pl-menu-btn');
  const list = menu.querySelector('.pl-menu-list');
  const b = btn.getBoundingClientRect();
  const h = list.offsetHeight, w = list.offsetWidth;
  const top = (b.bottom + 6 + h > window.innerHeight - 8) ? b.top - 6 - h : b.bottom + 6;
  list.style.top = Math.max(8, top) + 'px';
  list.style.left = Math.max(8, b.right - w) + 'px';
}

function setStatus(value) {
  statusFilter = value || '';
  document.querySelectorAll('#status-chips .pl-chip, .pl-stat').forEach(el =>
    el.classList.toggle('active', (el.dataset.filter || '') === statusFilter));
  load(1);
}

function initials(p) {
  return ((p.first_name || '').charAt(0) + (p.last_name || '').charAt(0)).toUpperCase() || '?';
}
function avatarColor(p) {
  const seed = String(p.id || 0) + (p.first_name || '');
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
function fullName(p) { return `${p.first_name || ''} ${p.last_name || ''}`.trim(); }
function notify(d) { alertBox('alert-box', esc(d.message || 'Done.'), d.status === 'success' ? 'success' : 'error'); }

async function loadTeams() {
  const d = await api('teams.php?action=list&per_page=500');
  teams = d.teams || [];
  document.getElementById('f-team').innerHTML = '<option value="">Unassigned</option>' +
    teams.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
}

async function loadStats() {
  const keys = { all: '', active: 'active', injured: 'injured', inactive: 'inactive' };
  await Promise.all(Object.entries(keys).map(async ([k, s]) => {
    const d = await api(`players.php?action=list&status=${s}&page=1&per_page=5`);
    document.getElementById('st-' + k).textContent = d.total ?? 0;
  }));
}

function skeletonRows() {
  const row = '<tr class="pl-skel">' + '<td><i></i></td>'.repeat(6) + '</tr>';
  return row.repeat(4);
}

async function load(page) {
  if (page) currentPage = page;
  const seq = ++loadSeq;
  const tbody = document.getElementById('tbody');
  tbody.innerHTML = skeletonRows();
  const q = encodeURIComponent(document.getElementById('search').value.trim());
  const d = await api(`players.php?action=list&search=${q}&status=${statusFilter}&${pagerQuery(currentPage)}`);
  if (seq !== loadSeq) return; // a newer request superseded this one
  const list = d.players || [];
  tbody.innerHTML = list.map(p => `<tr>
    <td><div class="pl-person"><div class="pl-avatar" style="background:${avatarColor(p)}">${esc(initials(p))}</div>
      <div><strong>${esc(fullName(p))}</strong><small>${esc(p.employee_id)}</small></div></div></td>
    <td>${p.position ? `<span class="pl-pos">${esc(p.position)}</span>` : '<span class="pl-team none">–</span>'}</td>
    <td>${p.jersey_number ? `<span class="pl-jersey">${esc(p.jersey_number)}</span>` : '<span class="pl-team none">–</span>'}</td>
    <td>${p.account_status === 'blocked' ? '<span class="pl-status blocked" title="This account is blocked in Account Management">blocked</span>' : `<span class="pl-status ${esc(p.status)}">${esc(p.status)}</span>`}</td>
    <td>${p.team_name ? `<span class="pl-team">${esc(p.team_name)}</span>` : '<span class="pl-team none">Unassigned</span>'}</td>
    <td style="text-align:right"><div class="pl-menu" id="pl-menu-${p.id}">
      <button type="button" class="pl-menu-btn" onclick="toggleMenu(event, ${p.id})" title="Actions" aria-label="Open actions for ${esc(fullName(p))}">&#8942;</button>
      <div class="pl-menu-list" onclick="event.stopPropagation()">
        <button type="button" class="pl-menu-item view" onclick="closeMenus();viewP(${p.id})">View</button>
        <button type="button" class="pl-menu-item edit" onclick="closeMenus();editP(${p.id})">Edit</button>
        <button type="button" class="pl-menu-item team" onclick="closeMenus();teamP(${p.id})">Team</button>
      </div>
    </div></td></tr>`).join('') ||
    `<tr><td colspan="6" class="pl-empty"><b>No players found</b>Try a different search or status filter.</td></tr>`;
  renderTablePager('pager', d, 'load');
}

async function fetchPlayer(id) {
  const d = await api(`players.php?action=get&id=${id}`);
  return d.player || null;
}

async function viewP(id) {
  const p = await fetchPlayer(id);
  if (!p) return notify({ status: 'error', message: 'Player not found.' });
  try {
    const fd = new FormData();
    fd.append('action', 'view_record');
    fd.append('type', 'player');
    fd.append('id', String(p.id || id));
    fd.append('name', fullName(p) || ('Player ' + id));
    fetch(API + 'audit_event.php', { method: 'POST', body: fd, credentials: 'same-origin' }).catch(() => {});
  } catch (e) {}
  const fact = (label, val) => `<div class="pl-fact"><span>${label}</span><b>${esc(val || '–')}</b></div>`;
  document.getElementById('viewBody').innerHTML = `
    <div class="pl-profile"><div class="pl-avatar" style="background:${avatarColor(p)}">${esc(initials(p))}</div>
      <div><h4>${esc(fullName(p))}</h4><small>${esc(p.employee_id)}</small>
      <div style="margin-top:.35rem"><span class="pl-status ${esc(p.status)}">${esc(p.status)}</span></div></div></div>
    <div class="pl-facts">
      ${fact('Position', p.position)}${fact('Jersey #', p.jersey_number)}
      ${fact('Team', p.team_name || 'Unassigned')}${fact('Phone', p.phone)}
      <div class="pl-fact" style="grid-column:1/-1"><span>Email</span><b>${esc(p.email || '–')}</b></div>
    </div>`;
  openModal('viewModal');
}

function openAdd() {
  const f = document.getElementById('playerForm');
  f.reset();
  document.getElementById('f-id').value = '';
  document.getElementById('formTitle').textContent = 'Add Player';
  document.getElementById('f-submit').textContent = 'Add Player';
  openModal('formModal');
  document.getElementById('f-fn').focus();
}

async function editP(id) {
  const p = await fetchPlayer(id);
  if (!p) return notify({ status: 'error', message: 'Player not found.' });
  document.getElementById('formTitle').textContent = 'Update Player';
  document.getElementById('f-submit').textContent = 'Save changes';
  document.getElementById('f-id').value = p.id;
  document.getElementById('f-fn').value = p.first_name || '';
  document.getElementById('f-ln').value = p.last_name || '';
  document.getElementById('f-em').value = p.email || '';
  document.getElementById('f-ph').value = p.phone || '';
  const pos = document.getElementById('f-pos');
  if (p.position && ![...pos.options].some(o => o.value === p.position)) pos.add(new Option(p.position, p.position));
  pos.value = p.position || 'Setter';
  document.getElementById('f-jer').value = p.jersey_number || '';
  document.getElementById('f-st').value = p.status || 'active';
  document.getElementById('f-team').value = p.team_id || '';
  openModal('formModal');
}

document.getElementById('playerForm').onsubmit = async e => {
  e.preventDefault();
  const btn = document.getElementById('f-submit');
  const fd = new FormData(e.target);
  const editing = !!fd.get('id');
  fd.append('action', editing ? 'update' : 'add');
  if (editing) {
    const pw = await askLoginPassword('Confirm Edit', 'Enter your login password to save these changes.');
    if (!pw) return;
    fd.append('confirm_password', typeof pw === 'string' ? pw : (pw.password || ''));
  }
  btn.disabled = true;
  try {
    const d = await api('players.php', { method: 'POST', body: fd });
    notify(d);
    if (d.status === 'success') {
      closeModal('formModal');
      load(editing ? currentPage : 1);
      loadStats();
    }
  } finally { btn.disabled = false; }
};

async function teamP(id) {
  const p = await fetchPlayer(id);
  if (!p) return notify({ status: 'error', message: 'Player not found.' });
  const sel = document.getElementById('t-select');
  sel.innerHTML = teams.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
  if (p.team_id) sel.value = p.team_id;
  document.getElementById('teamIntro').innerHTML = p.team_name
    ? `<b>${esc(fullName(p))}</b> is currently on <b>${esc(p.team_name)}</b>.`
    : `<b>${esc(fullName(p))}</b> is not assigned to a team yet.`;
  document.getElementById('t-save').textContent = p.team_id ? 'Move player' : 'Assign';
  document.getElementById('t-remove').style.display = p.team_id ? '' : 'none';
  document.getElementById('t-save').disabled = !teams.length;
  document.getElementById('t-save').onclick = () => teamAction(id, 'assign_team', sel.value);
  document.getElementById('t-remove').onclick = () => teamAction(id, 'remove_team');
  openModal('teamModal');
}

async function teamAction(id, action, teamId) {
  const fd = new FormData();
  fd.append('action', action);
  fd.append('id', id);
  if (teamId) fd.append('team_id', teamId);
  const d = await api('players.php', { method: 'POST', body: fd });
  notify(d);
  if (d.status === 'success') { closeModal('teamModal'); load(); }
}

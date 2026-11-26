const API='../php/'; const LOGIN='../../html/login.html';
const NAV=[
  {page:'dashboard',icon:'dash',label:'Dashboard',href:'dashboard.html'},
  {page:'accounts',icon:'accounts',label:'Account Management',href:'accounts.html'},
  {page:'registrations',icon:'register',label:'User Registration',href:'registrations.html'},
  {page:'delete-requests',icon:'requests',label:'Request Management',href:'delete-requests.html'},
  {page:'players',icon:'players',label:'Player Management',href:'players.html'},
  {page:'teams',icon:'teams',label:'Team Management',href:'teams.html'},
  {page:'statistics',icon:'stats',label:'Statistics',href:'statistics.html'},
  {page:'announcements',icon:'announce',label:'Announcements',href:'announcements.html'},
  {page:'logs',icon:'logs',label:'Logs',href:'logs.html'},
  {page:'settings',icon:'settings',label:'System Settings',href:'settings.html'},
  {page:'profile',icon:'profile',label:'My Profile',href:'profile.html'}
];
document.addEventListener('DOMContentLoaded',()=>{renderNav();checkAuth();watchSession();initDeleteNotifications();initRegistrationNotifications();logCurrentModuleOpen();});

function logCurrentModuleOpen(){
  const page=document.body&&document.body.dataset?document.body.dataset.page:'';
  if(!page)return;
  // Server dedupes identical module opens within 90s (ignores AJAX/poll noise).
  const fd=new FormData();
  fd.append('action','open_module');
  fd.append('module',page);
  fetch(API+'audit_event.php',{method:'POST',body:fd,credentials:'same-origin'}).catch(()=>{});
}
function renderNav(){
  const n=document.getElementById('sidebar-nav');
  if(!n)return;
  const c=document.body.dataset.page||'';
  n.innerHTML=NAV.map(i=>{
    let count='';
    if(i.page==='delete-requests') count='<span class="nav-count" id="nav-del-count" hidden>0</span>';
    if(i.page==='registrations') count='<span class="nav-count" id="nav-reg-count" hidden>0</span>';
    return `<a href="${i.href}" class="${i.page===c?'active':''}"${i.page===c?' aria-current="page"':''}><span class="nav-ic nav-ic-${i.icon}"></span><span class="nav-label">${i.label}</span>${count}</a>`;
  }).join('');
  const side=n.closest('.sidebar');
  if(side&&!side.querySelector('.sidebar-foot')){
    side.insertAdjacentHTML('beforeend','<div class="sidebar-foot">Play together<br>Grow stronger</div>');
  }
}
async function checkAuth(){
  try{
    const d=await fetch(API+'session.php').then(r=>r.json());
    if((d.status==='need_profile'||d.status==='need_password'||d.status==='need_questions')&&d.redirect){location.replace(d.redirect);return;}
    if(d.status!=='success'){try{localStorage.removeItem('userLoggedIn');}catch(e){}location.replace(LOGIN);return;}
    window.CSU_USER=d.user||{};
    const e=document.getElementById('user-name');
    if(e)e.textContent=d.user.full_name||d.user.username;
    showTopbarWelcome(d.user);
  }catch{try{localStorage.removeItem('userLoggedIn');}catch(e){}location.replace(LOGIN);}
}
function forceLoginRedirect(){
  try{localStorage.removeItem('userLoggedIn');}catch(e){}
  location.replace(LOGIN);
}
function watchSession(){
  if(window._sessionWatch)return;
  const ping=async()=>{
    try{
      const r=await fetch(API+'session.php',{cache:'no-store'});
      const d=await r.json();
      if((d.status==='need_profile'||d.status==='need_password'||d.status==='need_questions')&&d.redirect){
        location.replace(d.redirect);
        return;
      }
      if(d.status!=='success'||d.reason==='logged_out'){
        forceLoginRedirect();
      }
    }catch(e){}
  };
  ping();
  window._sessionWatch=setInterval(ping,2000);
}
function showTopbarWelcome(user){
  const name=String((user&&(user.full_name||user.username))||'').trim();
  const top=document.querySelector('.topbar > div');
  if(!top)return;
  let el=document.getElementById('welcome-user');
  if(!el){
    el=document.createElement('span');
    el.id='welcome-user';
    el.className='topbar-welcome';
    top.insertBefore(el, top.firstChild);
  }
  el.innerHTML=name?('Welcome, <strong>'+esc(name)+'</strong>'):'';
}
async function api(u,o={}){return fetch(API+u,o).then(r=>r.json());}
function alertBox(id,msg,t='success'){const e=document.getElementById(id);if(!e)return;e.innerHTML=`<div class="alert alert-${t}">${msg}</div>`;setTimeout(()=>e.innerHTML='',4500);}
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
function openModal(id){document.getElementById(id)?.classList.add('show');}
function closeModal(id){document.getElementById(id)?.classList.remove('show');}
function badge(s){return `<span class="badge badge-${s}">${s}</span>`;}
function roleBadge(r){const m={super_admin:'badge-super',admin:'badge-admin',user:'badge-user'};return `<span class="badge ${m[r]||''}">${fmtRole(r)}</span>`;}
function fmtRole(r){return{super_admin:'Super Admin',admin:'Administrator',user:'User'}[r]||r;}
function fmtDate(d){return d?new Date(d).toLocaleString('en-PH'):'-';}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function targetBox(info,type){
  if(!info||!(info.id||info.first_name||info.username))return'<em>Record not found</em>';
  if(type==='player'){
    return`<div class="detail-box compact-info">
      <div class="ci-name">${esc(info.first_name)} ${esc(info.last_name)}</div>
      <div class="ci-grid">
        <span>ID</span><b>${esc(info.id_number||info.employee_id||'-')}</b>
        <span>Email</span><b>${esc(info.email||'-')}</b>
        <span>Phone</span><b>${esc(info.phone||'-')}</b>
        <span>Pos</span><b>${esc(info.position||'-')} #${esc(info.jersey_number||'-')}</b>
        <span>Team</span><b>${esc(info.team_name||'Unassigned')}</b>
        <span>Status</span><b>${esc(info.status||'-')}</b>
      </div>
    </div>`;
  }
  const name=[info.first_name,info.middle_name,info.last_name,info.suffix].filter(Boolean).join(' ');
  const address=[info.street,info.barangay,info.city,info.province,info.country,info.zip_code].filter(Boolean).join(', ');
  return`<div class="detail-box compact-info">
    <div class="ci-name">${esc(name||'-')}</div>
    <div class="ci-grid">
      <span>ID</span><b>${esc(info.id_number||info.employee_id||'-')}</b>
      <span>User</span><b>${esc(info.username||'-')}</b>
      <span>Email</span><b>${esc(info.email||'-')}</b>
      <span>Birth</span><b>${esc(info.birthday||'-')} · ${esc(info.age||'-')} · ${esc(info.gender||'-')}</b>
      <span>Role</span><b>${esc(fmtRole(info.role||'user'))} · ${esc(info.account_status||'-')}</b>
    </div>
    ${address ? `<div class="ci-addr">${esc(address)}</div>` : ''}
  </div>`;
}

const SEEN_DEL_KEY = 'sa_seen_delete_ids';

function initDeleteNotifications() {
  refreshDeleteNotifications(true);
  setInterval(() => refreshDeleteNotifications(false), 6000);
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

function setBellTotal() {
  const del = Number(document.getElementById('nav-del-count')?.textContent || 0);
  setBadgeCount('sa-bell-count', del);
}

function setNotifyCount(n) {
  setBadgeCount('nav-del-count', n);
  setBellTotal();
}

async function refreshDeleteNotifications(isFirst) {
  try {
    const d = await api('delete_requests.php?action=notifications');
    if (d.status !== 'success') return;
    const items = d.items || [];
    const prevCount = Number(document.getElementById('nav-del-count')?.textContent || 0);
    setNotifyCount(items.length);
    const ids = items.map(it => String(it.id));
    const seen = JSON.parse(sessionStorage.getItem(SEEN_DEL_KEY) || '[]');
    const fresh = items.filter(it => !seen.includes(String(it.id)));
    const removed = !isFirst && items.length < prevCount;
    sessionStorage.setItem(SEEN_DEL_KEY, JSON.stringify(ids));
    if (!isFirst && (fresh.length || removed) && typeof window.onNewDeleteRequest === 'function') {
      window.onNewDeleteRequest();
    }
  } catch (e) {}
}

function showDeleteToast(it) {
  const stack = document.getElementById('sa-toast-stack');
  if (!stack) return;
  const t = document.createElement('div');
  t.className = 'sa-toast';
  const kind = it.request_type || 'delete';
  const title = kind === 'block' ? 'New block request' : (kind === 'unblock' ? 'New unblock request' : 'New delete request');
  t.innerHTML = `<strong>${esc(title)}</strong>${esc(it.name)}`;
  t.onclick = () => { location.href = 'delete-requests.html'; };
  stack.appendChild(t);
  setTimeout(() => t.remove(), 8000);
}

const SEEN_REG_KEY = 'sa_seen_reg_ids';

function initRegistrationNotifications() {
  refreshRegistrationNotifications(true);
  setInterval(() => refreshRegistrationNotifications(false), 6000);
}

async function refreshRegistrationNotifications(isFirst) {
  try {
    const d = await api('registrations.php?action=notifications');
    if (d.status !== 'success') return;
    const items = d.items || [];
    setBadgeCount('nav-reg-count', items.length);
    const ids = items.map(it => String(it.id));
    const seen = JSON.parse(sessionStorage.getItem(SEEN_REG_KEY) || '[]');
    const fresh = items.filter(it => !seen.includes(String(it.id)));
    sessionStorage.setItem(SEEN_REG_KEY, JSON.stringify(ids));
    if (!isFirst && fresh.length && typeof window.onNewRegistration === 'function') {
      window.onNewRegistration();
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

/*
 * Login Sessions view + CSV export for the Administrator and Super Administrator Logs pages.
 * Shows ID No., Full Name, Role, Time In, Time Out, Duration and IP / Device, with Month + Date filters and pagination.
 * Depends on the panel's common.js (api, esc, currentPerPage, renderTablePager) and logs.js (filterParams).
 */
(function () {
    const style = document.createElement('style');
    style.textContent = `
.logs-tabs{display:flex;gap:.5rem;margin:0 0 1rem;flex-wrap:wrap}
.logs-tab{border:1px solid #e2e8f0;background:#fff;color:#334155;padding:.55rem 1rem;border-radius:10px;font-weight:600;font-size:.85rem;cursor:pointer}
.logs-tab.active{background:#0F172A;color:#fff;border-color:#0F172A}
.sess-note{display:block;font-size:.68rem;color:#64748b}
#sessions-panel tbody td:first-child{white-space:nowrap}
.logs-live{margin-left:auto;display:inline-flex;align-items:center;gap:.45rem;font-size:.78rem;font-weight:700;color:#166534;background:#dcfce7;border:1px solid #bbf7d0;border-radius:999px;padding:.35rem .8rem;cursor:pointer;user-select:none}
.logs-live .dot{width:8px;height:8px;border-radius:50%;background:#16a34a;animation:logsPulse 1.4s ease-in-out infinite}
.logs-live.paused{color:#475569;background:#f1f5f9;border-color:#e2e8f0}
.logs-live.paused .dot{background:#94a3b8;animation:none}
@keyframes logsPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.7)}}
.sessions-actions{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap}
`;
    document.head.appendChild(style);

    let sPage = 1;
    let sSort = 'date';
    let sDir = 'desc';
    let loadedOnce = false;
    let sTimer = null;

    function val(id) {
        const el = document.getElementById(id);
        return el ? el.value : '';
    }

    function fmtTime(value) {
        if (!value) return '—';
        const d = new Date(String(value).replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return esc(value);
        return d.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'medium' });
    }

    function sessionParams(extra) {
        const qs = new URLSearchParams({
            page: String(sPage),
            per_page: String(currentPerPage('sessions-per-page')),
            search: val('sess-search').trim(),
            role: val('sess-role'),
            month: val('sess-month'),
            date: val('sess-date'),
            sort: sSort,
            dir: sDir
        });
        Object.keys(extra || {}).forEach(k => qs.set(k, extra[k]));
        return qs;
    }

    function buildSessionsPanel() {
        if (document.getElementById('sessions-panel')) return;
        const main = document.querySelector('main.page');
        if (!main) return;
        const roleSel = document.getElementById('filter-role');
        const roleOptions = roleSel ? roleSel.innerHTML : '<option value="">All Roles</option>';
        const panel = document.createElement('div');
        panel.className = 'card logs-card';
        panel.id = 'sessions-panel';
        panel.style.display = 'none';
        panel.innerHTML = `
<div class="card-header"><h3>Login Sessions (Time In / Time Out)</h3></div>
<div class="search-bar filter-bar">
  <div class="form-group search-grow"><label for="sess-search">Search</label>
    <input type="text" id="sess-search" placeholder="ID Number or Full Name" autocomplete="off"></div>
  <div class="form-group"><label for="sess-role">Role</label><select id="sess-role">${roleOptions}</select></div>
  <div class="form-group"><label for="sess-month">Month</label><input type="month" id="sess-month"></div>
  <div class="form-group"><label for="sess-date">Date</label><input type="date" id="sess-date"></div>
  <div class="sessions-actions">
    <button class="btn btn-filter" type="button" onclick="applySessionFilters()">Filter</button>
    <button class="btn btn-reset" type="button" onclick="resetSessionFilters()">Reset</button>
  </div>
</div>
<div class="logs-table-wrap table-wrap">
  <table class="data-table">
    <thead><tr>
      <th>ID No.</th>
      <th class="sortable" onclick="sortSessions('name')">Full Name</th>
      <th class="sortable" onclick="sortSessions('role')">Role</th>
      <th class="sortable" onclick="sortSessions('date')">Time In</th>
      <th class="sortable" onclick="sortSessions('out')">Time Out</th>
      <th>Duration</th><th>IP / Device</th>
    </tr></thead>
    <tbody id="sessions-body"><tr><td colspan="7">Loading...</td></tr></tbody>
  </table>
</div>
<div id="sessions-pager" class="pager"></div>`;
        main.appendChild(panel);
        const search = document.getElementById('sess-search');
        search.addEventListener('input', () => { clearTimeout(sTimer); sTimer = setTimeout(applySessionFilters, 300); });
        ['sess-role', 'sess-month', 'sess-date'].forEach(id => {
            document.getElementById(id).addEventListener('change', applySessionFilters);
        });
    }

    function buildTabs() {
        if (document.querySelector('.logs-tabs')) return;
        const main = document.querySelector('main.page');
        const activity = document.querySelector('main.page > .logs-card');
        if (!main || !activity) return;
        activity.id = activity.id || 'activity-panel';
        const tabs = document.createElement('div');
        tabs.className = 'logs-tabs';
        tabs.setAttribute('role', 'tablist');
        tabs.innerHTML = '<button type="button" class="logs-tab" id="tab-sessions" role="tab" onclick="showLogsTab(\'sessions\')">Login Sessions</button>'
            + '<button type="button" class="logs-tab" id="tab-activity" role="tab" onclick="showLogsTab(\'activity\')">Activity Logs</button>';
        main.insertBefore(tabs, main.firstChild);
    }

    // Live updates: quietly re-fetch the visible tab so new logins, logouts and actions appear on their own.
    let liveOn = true;
    function toggleLive() {
        liveOn = !liveOn;
        if (liveOn) liveTick();
    }

    function liveTick() {
        if (!liveOn || document.hidden) return;
        if (document.querySelector('.modal-overlay.show, .row-menu.open')) return;
        const tab = document.getElementById('tab-sessions');
        if (tab && tab.classList.contains('active')) {
            window.loadSessions();
        } else if (typeof loadLogs === 'function') {
            loadLogs();
        }
    }

    window.showLogsTab = function (tab) {
        const sessions = tab === 'sessions';
        const act = document.getElementById('activity-panel');
        const sp = document.getElementById('sessions-panel');
        if (act) act.style.display = sessions ? 'none' : '';
        if (sp) sp.style.display = sessions ? '' : 'none';
        document.getElementById('tab-activity').classList.toggle('active', !sessions);
        document.getElementById('tab-sessions').classList.toggle('active', sessions);
        try { history.replaceState(null, '', sessions ? location.pathname + location.search : '#activity'); } catch (e) {}
        if (sessions && !loadedOnce) {
            loadedOnce = true;
            loadSessions(1);
        }
    };

    window.loadSessions = function (page) {
        if (page) sPage = page;
        const body = document.getElementById('sessions-body');
        api('logs.php?action=sessions&' + sessionParams().toString()).then(data => {
            if (!body) return;
            if (data.status !== 'success') {
                body.innerHTML = `<tr><td colspan="7">${esc(data.message || 'Unable to load login sessions.')}</td></tr>`;
                return;
            }
            if (!data.logs.length) {
                body.innerHTML = '<tr><td colspan="7">No login sessions found for the selected filters.</td></tr>';
            } else {
                body.innerHTML = data.logs.map(r => {
                    const out = r.time_out ? fmtTime(r.time_out) : '—';
                    const dev = [r.browser, r.device].filter(Boolean).join(' on ') || '—';
                    return `<tr>
<td>${esc(r.id_number || '-')}</td>
<td>${esc(r.full_name || '-')}</td>
<td>${esc(r.role_label || r.role || '')}</td>
<td>${fmtTime(r.time_in)}</td>
<td>${out}</td>
<td>${esc(r.duration_label || '')}</td>
<td>${esc(String(r.ip_address || '—').replace(/^(::1|0:0:0:0:0:0:0:1)$/, '127.0.0.1').replace(/^::ffff:/i, ''))}<span class="sess-note">${esc(dev)}</span></td>
</tr>`;
                }).join('');
            }
            renderTablePager('sessions-pager', data, 'goSessionsPage', 'sessions-per-page');
        });
    };

    window.goSessionsPage = function (p) { window.loadSessions(p); };
    window.applySessionFilters = function () { window.loadSessions(1); };
    window.resetSessionFilters = function () {
        ['sess-search', 'sess-role', 'sess-month', 'sess-date'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
        sSort = 'date'; sDir = 'desc';
        window.loadSessions(1);
    };
    window.sortSessions = function (field) {
        if (sSort === field) sDir = sDir === 'asc' ? 'desc' : 'asc';
        else { sSort = field; sDir = field === 'date' || field === 'out' ? 'desc' : 'asc'; }
        window.loadSessions(1);
    };

    window.exportSessionsCsv = function () {
        location.href = API + 'logs.php?action=export&type=sessions&' + sessionParams().toString();
    };

    function exportActivityCsv() {
        if (typeof filterParams !== 'function') return;
        const qs = filterParams();
        qs.set('action', 'export');
        qs.set('type', 'activity');
        qs.set('page', '1');
        qs.set('per_page', '100');
        location.href = API + 'logs.php?' + qs.toString();
    }
    window.exportActivityCsv = exportActivityCsv;

    document.addEventListener('DOMContentLoaded', () => {
        buildTabs();
        buildSessionsPanel();
        // Login Sessions is the default view; the audit trail opens only via #activity.
        window.showLogsTab(location.hash === '#activity' ? 'activity' : 'sessions');
        setInterval(liveTick, 4000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) liveTick(); });
    });
})();

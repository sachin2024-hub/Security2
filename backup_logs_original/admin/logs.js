let currentPage = 1;
let currentSort = 'date';
let currentDir = 'desc';
let searchTimer = null;
/** @type {object|null} */
let lastPagerMeta = null;

document.addEventListener('DOMContentLoaded', () => {
    bindLiveFilters();
    document.addEventListener('click', () => closeLogMenus());
    loadLogs(1);
});

function bindLiveFilters() {
    const search = document.getElementById('filter-search');
    if (search) {
        search.addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => applyFilters(), 250);
        });
        search.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(searchTimer);
                applyFilters();
            }
        });
    }
    ['filter-role', 'filter-action', 'filter-module', 'filter-status']
        .forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('change', () => applyFilters());
        });
    ['filter-date-from', 'filter-date-to', 'filter-month', 'filter-date'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => applyFilters());
    });
    const preset = document.getElementById('filter-date-preset');
    if (preset) {
        preset.addEventListener('change', () => {
            if (preset.value !== 'custom') {
                const from = document.getElementById('filter-date-from');
                const to = document.getElementById('filter-date-to');
                if (from) from.value = '';
                if (to) to.value = '';
                clearDateRangeError();
            }
            syncCustomDateVisibility();
            if (preset.value !== 'custom') applyFilters();
            else renderFilterChips();
        });
    }
}

/* ---- Date filter helpers (Asia/Manila) ---- */

function manilaTodayYmd() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

function addDaysYmd(ymd, days) {
    const parts = String(ymd).split('-').map(Number);
    if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return '';
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
}

function formatChipDate(ymd) {
    if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
    const parts = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.toLocaleDateString('en-PH', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
}

/** Resolve current date filter to { from, to } Y-m-d in PHT, or null if All Time / incomplete custom. */
function resolveDateRange() {
    const preset = document.getElementById('filter-date-preset')?.value || '';
    if (!preset) return null;
    const today = manilaTodayYmd();
    if (preset === 'today') return { from: today, to: today };
    if (preset === 'yesterday') {
        const y = addDaysYmd(today, -1);
        return { from: y, to: y };
    }
    if (preset === 'last7' || preset === 'week') return { from: addDaysYmd(today, -6), to: today };
    if (preset === 'last30') return { from: addDaysYmd(today, -29), to: today };
    if (preset === 'month') return { from: today.slice(0, 8) + '01', to: today };
    if (preset === 'custom') {
        const from = document.getElementById('filter-date-from')?.value || '';
        const to = document.getElementById('filter-date-to')?.value || '';
        if (!from && !to) return null;
        return { from, to };
    }
    return null;
}

function formatDateChipLabel(range) {
    if (!range) return '';
    const fromLabel = formatChipDate(range.from);
    const toLabel = formatChipDate(range.to);
    if (fromLabel && toLabel) {
        if (range.from === range.to) return fromLabel;
        const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
        if (sameYear) {
            const fromShort = formatChipDate(range.from).replace(/,?\s*\d{4}$/, '');
            return fromShort + ' – ' + toLabel;
        }
        return fromLabel + ' – ' + toLabel;
    }
    return fromLabel || toLabel || '';
}

function setDateRangeError(msg) {
    const el = document.getElementById('date-range-error');
    if (!el) return;
    if (msg) {
        el.textContent = msg;
        el.hidden = false;
    } else {
        el.textContent = '';
        el.hidden = true;
    }
}

function clearDateRangeError() {
    setDateRangeError('');
}

/** @returns {boolean} true if date filter is valid (or inactive) */
function validateDateFilter() {
    const preset = document.getElementById('filter-date-preset')?.value || '';
    if (preset !== 'custom') {
        clearDateRangeError();
        return true;
    }
    const from = document.getElementById('filter-date-from')?.value || '';
    const to = document.getElementById('filter-date-to')?.value || '';
    if (from && to && from > to) {
        setDateRangeError('From date cannot be later than To date.');
        return false;
    }
    clearDateRangeError();
    return true;
}

function syncCustomDateVisibility() {
    const custom = (document.getElementById('filter-date-preset')?.value || '') === 'custom';
    const fromWrap = document.getElementById('custom-from-wrap');
    const toWrap = document.getElementById('custom-to-wrap');
    if (fromWrap) fromWrap.style.display = custom ? '' : 'none';
    if (toWrap) toWrap.style.display = custom ? '' : 'none';
}

function filterParams() {
    const preset = document.getElementById('filter-date-preset')?.value || '';
    const qs = new URLSearchParams({
        page: String(currentPage),
        per_page: String(currentPerPage()),
        search: document.getElementById('filter-search')?.value?.trim() || '',
        role: document.getElementById('filter-role')?.value || '',
        action_filter: document.getElementById('filter-action')?.value || '',
        module: document.getElementById('filter-module')?.value || '',
        status: document.getElementById('filter-status')?.value || '',
        date_preset: preset === 'custom' ? '' : preset,
        sort: currentSort,
        dir: currentDir
    });
    // A chosen month or specific date takes priority over the preset/range.
    const monthVal = document.getElementById('filter-month')?.value || '';
    const dateVal = document.getElementById('filter-date')?.value || '';
    if (dateVal || monthVal) {
        qs.set('date_preset', '');
        if (dateVal) qs.set('date', dateVal); else qs.set('month', monthVal);
    } else if (preset === 'custom') {
        qs.set('date_from', document.getElementById('filter-date-from')?.value || '');
        qs.set('date_to', document.getElementById('filter-date-to')?.value || '');
    }
    return qs;
}

function loadLogs(page) {
    if (!validateDateFilter()) {
        renderFilterChips();
        return;
    }
    if (page) currentPage = page;
    updateSortIndicators();
    renderFilterChips();
    api('logs.php?' + filterParams().toString()).then(renderLogs);
}

function refreshLogs() {
    loadLogs(currentPage);
}

function applyFilters() {
    loadLogs(1);
}

function resetFilters() {
    ['filter-search', 'filter-role', 'filter-action', 'filter-module', 'filter-status', 'filter-date-preset', 'filter-date-from', 'filter-date-to', 'filter-month', 'filter-date']
        .forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
    clearDateRangeError();
    currentSort = 'date';
    currentDir = 'desc';
    syncCustomDateVisibility();
    loadLogs(1);
}

function clearFilter(key) {
    const map = {
        search: 'filter-search',
        role: 'filter-role',
        action: 'filter-action',
        module: 'filter-module',
        status: 'filter-status',
        date: 'filter-date-preset'
    };
    const id = map[key];
    if (id) {
        const el = document.getElementById(id);
        if (el) el.value = '';
    }
    if (key === 'date') {
        const from = document.getElementById('filter-date-from');
        const to = document.getElementById('filter-date-to');
        if (from) from.value = '';
        if (to) to.value = '';
        clearDateRangeError();
        syncCustomDateVisibility();
    }
    applyFilters();
}

function toggleSort(field) {
    if (currentSort === field) {
        currentDir = currentDir === 'asc' ? 'desc' : 'asc';
    } else {
        currentSort = field;
        currentDir = field === 'date' ? 'desc' : 'asc';
    }
    loadLogs(1);
}

function updateSortIndicators() {
    document.querySelectorAll('#logs-table th.sortable').forEach(th => {
        const ind = th.querySelector('.sort-ind');
        if (!ind) return;
        if (th.dataset.sort === currentSort) {
            ind.textContent = currentDir === 'asc' ? '▲' : '▼';
        } else {
            ind.textContent = '';
        }
    });
}

function renderFilterChips() {
    const box = document.getElementById('filter-chips');
    if (!box) return;
    const chips = [];
    const search = document.getElementById('filter-search')?.value?.trim() || '';
    const role = document.getElementById('filter-role');
    const action = document.getElementById('filter-action');
    const module = document.getElementById('filter-module');
    const status = document.getElementById('filter-status');
    const preset = document.getElementById('filter-date-preset');
    if (search) chips.push({ key: 'search', label: 'Search: ' + search });
    if (role?.value) chips.push({ key: 'role', label: 'Role: ' + (role.options[role.selectedIndex]?.text || role.value) });
    if (action?.value) chips.push({ key: 'action', label: 'Action: ' + (action.options[action.selectedIndex]?.text || action.value) });
    if (module?.value) chips.push({ key: 'module', label: 'Module: ' + (module.options[module.selectedIndex]?.text || module.value) });
    if (status?.value) chips.push({ key: 'status', label: 'Status: ' + (status.options[status.selectedIndex]?.text || status.value) });
    if (preset?.value) {
        const range = resolveDateRange();
        const dateLabel = formatDateChipLabel(range);
        if (dateLabel) {
            chips.push({ key: 'date', label: dateLabel });
        } else if (preset.value !== 'custom') {
            chips.push({ key: 'date', label: preset.options[preset.selectedIndex]?.text || preset.value });
        }
    }
    box.innerHTML = chips.map(c => `
      <span class="filter-chip">
        ${esc(c.label)}
        <button type="button" onclick="clearFilter('${c.key}')" aria-label="Remove ${esc(c.label)} filter">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </span>`).join('');
}

function fmtRoleLabel(role) {
    if (role === 'super_admin') return 'Super Admin';
    if (role === 'admin') return 'Administrator';
    return 'User';
}

function parseLogDate(value) {
    if (!value) return null;
    const parsed = new Date(String(value).replace(' ', 'T'));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function fmtDateLine(value) {
    const parsed = parseLogDate(value);
    if (!parsed) return { date: '—', time: '', title: '' };
    return {
        date: parsed.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }),
        time: parsed.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }),
        title: parsed.toLocaleString('en-PH', { dateStyle: 'full', timeStyle: 'long' }) + ' (PHT)'
    };
}

function truncateText(text, max) {
    const s = String(text || '');
    if (s.length <= max) return s;
    return s.slice(0, max - 1) + '…';
}

function logStatusBadge(status) {
    const label = String(status || 'Success');
    const key = label.toLowerCase();
    let cls = 'badge-success';
    if (key === 'failed' || key === 'denied') cls = 'badge-failed';
    else if (key === 'active') cls = 'badge-active';
    return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function actionBadge(action, actionKey) {
    const label = String(action || '—');
    const key = String(actionKey || label).toLowerCase().replace(/\s+/g, '_');
    let cls = 'act-badge-default';
    // Delete-request lifecycle colors
    if (key === 'request_delete' || key.includes('delete_requested') || label.toLowerCase() === 'delete requested') {
        cls = 'act-badge-req-amber';
    } else if (key === 'approve_delete' || key === 'delete_account' || label.toLowerCase() === 'delete approved') {
        cls = 'act-badge-req-darkred';
    } else if (key === 'reject_delete' || label.toLowerCase() === 'delete rejected') {
        cls = 'act-badge-req-gray';
    } else if (key === 'delete_request_cancelled' || label.toLowerCase().includes('delete request cancelled')) {
        cls = 'act-badge-req-gray';
    } else if (key.includes('request_') || (key.includes('_request') && !key.includes('cancelled'))) {
        cls = 'act-badge-req-amber';
    } else if (key.includes('block') && !key.includes('unblock')) cls = 'act-badge-block';
    else if (key.includes('unblock')) cls = 'act-badge-unblock';
    else if (key.includes('open_module') || label.toLowerCase().includes('open module')) cls = 'act-badge-open';
    else if (key.includes('login') || key.includes('logout')) cls = 'act-badge-auth';
    else if (key.includes('delete') || key.includes('reject')) cls = 'act-badge-delete';
    else if (key.includes('update') || key.includes('edit') || key.includes('change') || key.includes('create') || key.includes('add') || key.includes('approve')) cls = 'act-badge-edit';
    return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function affectedDisplay(row) {
    const actionKey = String(row.action_key || row.action || '').toLowerCase();
    const target = String(row.target || '').trim();
    const module = String(row.module || '').trim();
    const targetType = String(row.target_type || '').toLowerCase();
    if (!target || target === '—' || target === '-') return '—';
    if (actionKey === 'open_module' || targetType === 'module') return '—';
    if (module && target.toLowerCase() === module.toLowerCase()) return '—';
    if (module && target.toLowerCase() === (module + ' module').toLowerCase()) return '—';
    return target;
}

function deviceIcon(browser, device) {
    const b = String(browser || '').toLowerCase();
    const d = String(device || '').toLowerCase();
    let icon = 'fa-globe';
    if (b.includes('edge')) icon = 'fa-brands fa-edge';
    else if (b.includes('chrome')) icon = 'fa-brands fa-chrome';
    else if (b.includes('firefox')) icon = 'fa-brands fa-firefox-browser';
    else if (b.includes('safari')) icon = 'fa-brands fa-safari';
    else if (d.includes('windows')) icon = 'fa-brands fa-windows';
    else if (d.includes('mac') || d.includes('ios')) icon = 'fa-brands fa-apple';
    else if (d.includes('android')) icon = 'fa-brands fa-android';
    return icon;
}

function closeLogMenus() {
    document.querySelectorAll('.row-menu.open').forEach(m => m.classList.remove('open'));
}

function toggleLogMenu(event, id) {
    event.stopPropagation();
    const menu = document.getElementById('log-menu-' + id);
    if (!menu) return;
    const wasOpen = menu.classList.contains('open');
    closeLogMenus();
    if (!wasOpen) {
        menu.classList.add('open');
        const list = menu.querySelector('.row-menu-list');
        if (list) {
            list.classList.remove('drop-up');
            const rect = list.getBoundingClientRect();
            if (rect.bottom > window.innerHeight - 8) list.classList.add('drop-up');
        }
    }
}

function renderLogs(data) {
    const body = document.getElementById('logs-body');
    if (!body) return;
    lastPagerMeta = data;
    if (data.status !== 'success') {
        body.innerHTML = `<tr><td colspan="9">${esc(data.message || 'Unable to load logs.')}</td></tr>`;
        return;
    }
    if (!data.logs.length) {
        body.innerHTML = `<tr><td colspan="9">
          <div class="log-empty">
            <div><i class="fa-regular fa-folder-open" aria-hidden="true"></i></div>
            <strong>No logs match your filters.</strong>
            <p>Try adjusting search or clearing active filters.</p>
            <button type="button" class="btn btn-reset" onclick="resetFilters()">Clear filters</button>
          </div>
        </td></tr>`;
        renderTablePager('pager', data, 'loadLogs');
        return;
    }
    body.innerHTML = data.logs.map(row => {
        const id = Number(row.id || 0);
        const details = row.details || '—';
        const dt = fmtDateLine(row.happened_at);
        const ip = row.ip_address && row.ip_address !== '—' ? row.ip_address : '—';
        const browser = row.browser && row.browser !== '—' ? row.browser : '';
        const device = row.device && row.device !== '—' ? row.device : '';
        const deviceLine = [browser, device].filter(Boolean).join(' · ') || (row.device_label && row.device_label !== '—' ? row.device_label : '');
        const affected = affectedDisplay(row);
        const idn = row.id_number || '—';
        const name = row.full_name || '—';
        const roleText = fmtRoleLabel(row.role);
        return `<tr tabindex="0" data-log-id="${id}" onclick="onLogRowActivate(event, ${id})" onkeydown="onLogRowKey(event, ${id})">
            <td>
              <div class="log-user-name">${esc(name)}</div>
              <div class="log-user-sub">${esc(idn)} · ${esc(roleText)}</div>
            </td>
            <td>${actionBadge(row.action, row.action_key)}</td>
            <td class="col-module">${esc(row.module || '—')}</td>
            <td>${esc(affected)}</td>
            <td class="log-details" title="${esc(details)}">${esc(truncateText(details, 72))}</td>
            <td class="log-datetime" title="${esc(dt.title)}">
              <div class="log-date">${esc(dt.date)}</div>
              <div class="log-time">${esc(dt.time)}</div>
            </td>
            <td class="log-ipdev col-ip">
              <div class="log-ip">${esc(ip)}</div>
              ${deviceLine ? `<div class="log-device"><i class="${deviceIcon(browser, device)}" aria-hidden="true"></i><span>${esc(deviceLine)}</span></div>` : ''}
            </td>
            <td>${logStatusBadge(row.status)}</td>
            <td onclick="event.stopPropagation()">
              <div class="row-menu" id="log-menu-${id}">
                <button type="button" class="row-menu-btn" onclick="toggleLogMenu(event,${id})" title="Actions" aria-label="Row actions">
                  <i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
                </button>
                <div class="row-menu-list" onclick="event.stopPropagation()">
                  <button type="button" class="row-menu-item view" onclick="closeLogMenus();viewLogDetails(${id})">
                    <i class="fa-solid fa-eye" aria-hidden="true"></i> View Details
                  </button>
                </div>
              </div>
            </td>
        </tr>`;
    }).join('');
    renderTablePager('pager', data, 'loadLogs');
}

function onLogRowActivate(event, id) {
    if (event.target.closest('.row-menu')) return;
    viewLogDetails(id);
}

function onLogRowKey(event, id) {
    if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        viewLogDetails(id);
    }
}

async function viewLogDetails(id) {
    const data = await api('logs.php?action=get&id=' + encodeURIComponent(id));
    if (data.status !== 'success' || !data.log) {
        if (typeof alertBox === 'function') {
            alertBox('alert-box', data.message || 'Unable to load log details.', 'error');
        }
        return;
    }
    const log = data.log;
    const body = document.getElementById('audit-details-body');
    const dt = fmtDateLine(log.happened_at);
    const rawDetails = String(log.details || "");
    const reasonMatch = rawDetails.match(/\s*[—-]?\s*Reason:\s*([\s\S]+)$/i);
    const descText = (reasonMatch ? rawDetails.slice(0, reasonMatch.index) : rawDetails).trim();
    const reasonText = reasonMatch ? reasonMatch[1].trim() : "";
    const roleHtml = typeof roleBadge === 'function' ? roleBadge(log.role) : esc(fmtRoleLabel(log.role));
    body.innerHTML = `
      <div class="vd-section">
        <div class="vd-kicker">Performed By</div>
        <div class="vd-grid">
          <div class="vd-item"><label>ID Number</label><div>${esc(log.id_number || '—')}</div></div>
          <div class="vd-item"><label>Full Name</label><div>${esc(log.full_name || '—')}</div></div>
          <div class="vd-item"><label>Role</label><div>${roleHtml}</div></div>
        </div>
      </div>
      <div class="vd-section">
        <div class="vd-kicker">Activity</div>
        <div class="vd-grid">
          <div class="vd-item"><label>Action</label><div>${actionBadge(log.action, log.action_key)}</div></div>
          <div class="vd-item"><label>Module</label><div>${esc(log.module || '—')}</div></div>
          <div class="vd-item"><label>Result</label><div>${logStatusBadge(log.status)}</div></div>
          <div class="vd-item vd-full"><label>Description</label><div>${esc(descText || "—")}</div></div>
          ${reasonText ? `<div class="vd-item vd-full vd-reason"><label>Reason</label><div>${esc(reasonText)}</div></div>` : ""}
        </div>
      </div>
      <div class="vd-section">
        <div class="vd-kicker">Affected Record</div>
        <div class="vd-grid">
          ${log.target_id ? `<div class="vd-item"><label>Record ID</label><div>${esc(log.target_id)}</div></div>` : ""}
          <div class="vd-item"><label>Name / Title</label><div>${esc(affectedDisplay(log))}</div></div>
          ${log.target_type ? `<div class="vd-item"><label>Type</label><div>${esc(log.target_type)}</div></div>` : ""}
        </div>
      </div>
      <div class="vd-section">
        <div class="vd-kicker">Technical</div>
        <div class="vd-grid">
          <div class="vd-item"><label>Date</label><div title="${esc(dt.title)}">${esc(log.date_label || dt.date)}</div></div>
          <div class="vd-item"><label>Time</label><div>${esc(log.time_label || dt.time)} <span style="color:#64748B;font-weight:500">(PHT)</span></div></div>
          <div class="vd-item"><label>IP</label><div>${esc(log.ip_address || '—')}</div></div>
          <div class="vd-item"><label>Device</label><div>${esc(log.device || '—')}</div></div>
          <div class="vd-item"><label>Browser</label><div>${esc(log.browser || '—')}</div></div>
        </div>
      </div>`;
    document.getElementById('audit-drawer-overlay')?.classList.add('show');
}

function closeAuditDrawer() {
    document.getElementById('audit-drawer-overlay')?.classList.remove('show');
}

function onDrawerOverlayClick(event) {
    if (event.target === event.currentTarget) closeAuditDrawer();
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeAuditDrawer();
        closeLogMenus();
    }
});

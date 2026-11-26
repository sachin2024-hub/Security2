let currentPage = 1;

document.addEventListener('DOMContentLoaded', () => loadLogs(1));

async function loadLogs(page) {
    if (page) currentPage = page;
    const month = document.getElementById('filter-month').value;
    const date = document.getElementById('filter-date').value;
    const qs = new URLSearchParams({ page: String(currentPage), month, date });
    const res = await fetch('../php/logs.php?' + qs.toString());
    const data = await res.json();
    if (res.status === 401 || data.message === 'Please log in first.') {
        location.replace('login.html');
        return;
    }
    if (data.redirect && res.status === 403) {
        location.replace(data.redirect);
        return;
    }
    renderLogs(data);
}

function applyFilters() {
    loadLogs(1);
}

function resetFilters() {
    document.getElementById('filter-month').value = '';
    document.getElementById('filter-date').value = '';
    loadLogs(1);
}

function fmtLogTime(value) {
    if (!value) return '—';
    const parsed = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(parsed.getTime())) return esc(value);
    return parsed.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'medium' });
}

function renderLogs(data) {
    const body = document.getElementById('logs-body');
    if (!body) return;
    if (data.status !== 'success') {
        body.innerHTML = `<tr><td colspan="4">${esc(data.message || 'Unable to load logs.')}</td></tr>`;
        return;
    }
    if (!data.logs.length) {
        body.innerHTML = '<tr><td colspan="4">No login records found for the selected filter.</td></tr>';
        renderPager(data);
        return;
    }
    body.innerHTML = data.logs.map(row => {
        const out = row.time_out
            ? fmtLogTime(row.time_out)
            : '<span class="badge badge-active">Active</span>';
        return `<tr>
            <td>${esc(row.id_number || '-')}</td>
            <td>${esc(row.full_name || '-')}</td>
            <td>${fmtLogTime(row.time_in)}</td>
            <td>${out}</td>
        </tr>`;
    }).join('');
    renderPager(data);
}

function renderPager(data) {
    const el = document.getElementById('pager');
    if (!el) return;
    const total = data.total || 0;
    const pages = data.pages || 1;
    const page = data.page || 1;
    const per = data.per_page || 10;
    const start = total === 0 ? 0 : ((page - 1) * per) + 1;
    const end = Math.min(page * per, total);
    let from = Math.max(1, page - 2);
    let to = Math.min(pages, from + 4);
    from = Math.max(1, to - 4);
    let buttons = `<button class="page-btn" ${page <= 1 ? 'disabled' : ''} onclick="loadLogs(${page - 1})">Prev</button>`;
    for (let i = from; i <= to; i++) {
        buttons += `<button class="page-btn ${i === page ? 'active' : ''}" onclick="loadLogs(${i})">${i}</button>`;
    }
    buttons += `<button class="page-btn" ${page >= pages ? 'disabled' : ''} onclick="loadLogs(${page + 1})">Next</button>`;
    el.innerHTML = `<span class="page-info">Showing ${start}–${end} of ${total}</span><div class="page-btns">${buttons}</div>`;
}

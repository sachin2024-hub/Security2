let cur = 'pending';
let currentPage = 1;

document.addEventListener('DOMContentLoaded', () => {
    load('pending', 1);
    setInterval(() => {
        if (document.querySelector('.modal-overlay.show')) return;
        load(cur, currentPage);
        if (typeof refreshDeleteNotifications === 'function') refreshDeleteNotifications(true);
    }, 10000);
});

const LIST_HEADINGS = {
    pending:   ['Pending requests', 'These are waiting for your decision.'],
    approved:  ['Approved requests', 'Requests that were accepted.'],
    rejected:  ['Rejected requests', 'Requests that were declined.'],
    cancelled: ['Cancelled requests', 'Requests withdrawn before a decision.'],
    all:       ['All requests', 'Every request, newest first.']
};

function tab(btn, f) {
    document.querySelectorAll('.rm-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    cur = f;
    const [title, sub] = LIST_HEADINGS[f] || LIST_HEADINGS.all;
    document.getElementById('rm-title').textContent = title;
    document.getElementById('rm-sub').textContent = sub;
    load(f, 1);
}

function goReqPage(p) { load(cur, p); }

async function load(f, page) {
    if (f) cur = f;
    if (page) currentPage = page;
    const kind = encodeURIComponent(document.getElementById('type-filter')?.value || '');
    const d = await api(`delete_requests.php?action=list&filter=${cur}&request_type=${kind}&${pagerQuery(currentPage)}`);
    renderCards(d.requests || []);
    renderCounts(d.counts);
    renderTablePager('pager', d, 'goReqPage');
}

function renderCards(requests) {
    const wrap = document.getElementById('req-cards');
    if (!wrap) return;

    if (!requests.length) {
        const caughtUp = cur === 'pending';
        wrap.innerHTML = `<div class="req-empty">
            <i class="fa-solid ${caughtUp ? 'fa-circle-check' : 'fa-inbox'}"></i>
            <p>${caughtUp ? 'No pending requests. You are all caught up.' : 'No requests found.'}</p>
        </div>`;
        return;
    }

    wrap.innerHTML = `
        <div class="rm-cols rm-colhead">
            <span>Account</span><span>Request</span><span>Requested by</span><span>Decision</span>
        </div>
        ${requests.map(r => buildRow(r)).join('')}`;
}

function renderCounts(counts) {
    if (!counts) return;
    document.querySelectorAll('[data-count]').forEach(el => {
        el.textContent = Number(counts[el.dataset.count] || 0);
    });
}

const REQUEST_KINDS = {
    delete: {
        icon: 'fa-trash-can', label: 'Delete account',
        effect: 'Approving will delete this account.'
    },
    block: {
        icon: 'fa-ban', label: 'Block account',
        effect: 'Approving will stop this person from logging in.'
    },
    unblock: {
        icon: 'fa-lock-open', label: 'Unblock account',
        effect: 'Approving will let this person log in again.'
    }
};

const REQUEST_STATUS = {
    pending:   { icon: 'fa-clock',        label: 'Pending' },
    approved:  { icon: 'fa-circle-check', label: 'Approved' },
    rejected:  { icon: 'fa-circle-xmark', label: 'Rejected' },
    cancelled: { icon: 'fa-ban',          label: 'Cancelled' }
};

function fullName(...parts) {
    return parts.filter(Boolean).join(' ').trim();
}

function initialsOf(name) {
    const words = name.split(/\s+/).filter(Boolean);
    return ((words[0] || '?').charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : '')).toUpperCase();
}

function requestDate(value) {
    const date = value ? new Date(value) : null;
    if (!date || isNaN(date)) return '-';
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function timeAgo(value) {
    const date = value ? new Date(value) : null;
    if (!date || isNaN(date)) return '';
    const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
    if (minutes < 1) return 'just now';
    const [count, unit] = minutes < 60 ? [minutes, 'minute']
        : (minutes < 1440 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day']);
    return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

function buildRow(r) {
    const info     = r.target_info || {};
    const kindName = REQUEST_KINDS[r.request_type] ? r.request_type : 'delete';
    const kind     = REQUEST_KINDS[kindName];
    const status   = REQUEST_STATUS[r.status] ? r.status : 'pending';
    const state    = REQUEST_STATUS[status];

    const found      = !!(info.id || info.id_number || info.first_name || info.username);
    const targetName = fullName(info.first_name, info.middle_name, info.last_name, info.suffix) || info.username || 'Record not found';
    const idLine     = [info.employee_id || info.id_number, info.username ? '@' + info.username : ''].filter(Boolean).join(' · ');
    const reqName    = fullName(r.rf, r.rl) || r.run || 'Unknown';
    const reqLine    = [r.reid, r.run ? '@' + r.run : ''].filter(Boolean).join(' · ');

    let decision = '';
    if (status === 'pending') {
        decision = `
            <button type="button" class="rm-btn rm-btn-approve" title="${kind.effect}" onclick="act('approve',${Number(r.id)},'${kindName}')">
                <i class="fa-solid fa-check"></i> Approve
            </button>
            <button type="button" class="rm-btn rm-btn-reject" onclick="act('reject',${Number(r.id)},'${kindName}')">
                <i class="fa-solid fa-xmark"></i> Reject
            </button>`;
    } else {
        const reviewer = fullName(r.vf, r.vl) || (status === 'cancelled' ? 'the requester' : 'Unknown');
        decision = `
            <div class="rm-result">
                <span class="rm-status ${status}"><i class="fa-solid ${state.icon}"></i> ${state.label}</span>
                <small>by ${esc(reviewer)}</small>
                <small>${requestDate(r.reviewed_at || r.cancelled_at)}</small>
                ${status === 'rejected' && r.rejection_reason ? `<small class="rm-why">Why: ${esc(r.rejection_reason)}</small>` : ''}
            </div>`;
    }

    return `
    <article class="rm-cols rm-row rm-${kindName}">
        <div class="rm-account">
            <span class="rm-avatar">${found ? esc(initialsOf(targetName)) : '?'}</span>
            <div>
                <div class="rm-name">${esc(targetName)}${found && r.account_type ? ` <span class="rm-role">${esc(r.account_type)}</span>` : ''}</div>
                ${idLine ? `<div class="rm-meta">${esc(idLine)}</div>` : ''}
                ${info.email ? `<div class="rm-meta">${esc(info.email)}</div>` : ''}
            </div>
        </div>
        <div class="rm-request">
            <span class="rm-chip"><i class="fa-solid ${kind.icon}"></i> ${kind.label}</span>
            ${r.reason ? `<p class="rm-reason">&ldquo;${esc(r.reason)}&rdquo;</p>` : ''}
            ${r.evidence_file ? `<a class="rm-file" href="../../${esc(r.evidence_file)}" target="_blank" rel="noopener">
                <i class="fa-solid fa-paperclip"></i> ${esc(r.evidence_name || 'View attached file')}
            </a>` : ''}
        </div>
        <div class="rm-by">
            <div class="rm-name">${esc(reqName)}</div>
            ${reqLine ? `<div class="rm-meta">${esc(reqLine)}</div>` : ''}
            <div class="rm-time" title="${requestDate(r.created_at)}">
                <i class="fa-regular fa-clock"></i> ${timeAgo(r.created_at) || '-'} &middot; #${Number(r.id)}
            </div>
        </div>
        <div class="rm-decision">${decision}</div>
    </article>`;
}

async function act(action, id, kind) {
    const kindName = kind || 'delete';
    const copy = {
        approve: {
            delete: { title: 'Confirm Approve Delete', hint: 'Enter your login password to soft-delete this account (sets deletedAt).' },
            block: { title: 'Confirm Approve Block', hint: 'Enter your login password to block this user.' },
            unblock: { title: 'Confirm Approve Unblock', hint: 'Enter your login password to unblock this user.' }
        },
        reject: {
            delete: { title: 'Reject Delete Request', hint: 'Enter a short reason and your password to reject this delete request.' },
            block: { title: 'Confirm Reject', hint: 'Enter your login password to reject this request.' },
            unblock: { title: 'Confirm Reject', hint: 'Enter your login password to reject this request.' }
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
            ? (copy.approve[kindName] || copy.approve.delete)
            : (copy.reject[kindName] || copy.reject.delete);
        const result = await askLoginPassword(msg.title, msg.hint);
        if (!result) return;
        pw = typeof result === 'string' ? result : (result.password || '');
    }

    const fd = new FormData();
    fd.append('action', action);
    fd.append('id', id);
    fd.append('confirm_password', pw);
    if (rejectionReason) fd.append('rejection_reason', rejectionReason);
    const d = await api('delete_requests.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success' && action === 'approve') {
        const btn = [...document.querySelectorAll('.rm-tab')].find(b => b.getAttribute('onclick')?.includes("'approved'"));
        if (btn) { tab(btn, 'approved'); }
        else load('approved', 1);
    } else {
        load(cur, currentPage);
    }
    if (typeof refreshDeleteNotifications === 'function') refreshDeleteNotifications(true);
}

window.onNewDeleteRequest = function () {
    if (cur === 'pending' || cur === 'all') load(cur, 1);
};

let items = [];
let editing = false;
let currentPage = 1;
let openedFromUrl = false;

document.addEventListener('DOMContentLoaded', () => whenAuthReady(() => {
    loadAnnouncements();
    document.getElementById('annForm').addEventListener('submit', saveAnnouncement);
    window.onAnnRead = () => renderTable();
    window.openAnnouncementView = openAnnouncementView;
}));

function audienceBadge(audience) {
    const key = audience || 'everyone';
    const label = { everyone: 'Everyone', admin: 'Admins only', user: 'Users only' }[key] || 'Everyone';
    return `<span class="aud-badge aud-${key}">${esc(label)}</span>`;
}

function statusBadge(unread) {
    return unread
        ? '<span class="read-pill new">● NEW</span>'
        : '<span class="read-pill read">✓ Read</span>';
}

async function loadAnnouncements(page) {
    if (page) currentPage = page;
    const d = await api('announcements.php?action=list');
    items = d.announcements || [];
    renderTable();
    if (!openedFromUrl) {
        const openId = new URLSearchParams(location.search).get('open');
        if (openId) {
            openedFromUrl = true;
            openAnnouncementView(openId);
        }
    }
}

function renderTable() {
    const pg = paginateRows(items, currentPage);
    currentPage = pg.page;
    document.getElementById('tbody').innerHTML = pg.slice.map(a => {
        const unread = isAnnUnread(a.id);
        const snippet = (a.body || '').length > 80 ? (a.body || '').slice(0, 80) + '…' : (a.body || '');
        const actions = [`<button class="btn btn-sm btn-outline" onclick="openAnnouncementView(${a.id})">Open</button>`];
        if (a.can_edit) {
            actions.push(`<button class="btn btn-sm btn-primary" onclick="openEdit(${a.id})">Edit</button>`);
            actions.push(`<button class="btn btn-sm btn-danger" onclick="deleteAnn(${a.id})">Delete</button>`);
        }
        return `<tr class="${unread ? 'ann-row-unread' : 'ann-row-read'}">
            <td>${statusBadge(unread)}</td>
            <td class="ann-title-cell">${esc(a.title)}</td>
            <td>${esc(snippet)}</td>
            <td>${audienceBadge(a.audience)}</td>
            <td>${esc(a.poster_name || '-')}</td>
            <td>${fmtDate(a.created_at)}</td>
            <td class="action-btns">${actions.join('')}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="7">No announcements yet.</td></tr>';
    renderTablePager('pager', pg, 'loadAnnouncements');
}

function openAnnouncementView(id) {
    const a = items.find(x => Number(x.id) === Number(id));
    if (!a) {
        location.href = 'announcements.html?open=' + encodeURIComponent(id);
        return;
    }
    document.getElementById('view-status').innerHTML = statusBadge(isAnnUnread(a.id));
    document.getElementById('view-title').textContent = a.title || 'Announcement';
    document.getElementById('view-meta').textContent = `${a.poster_name || 'Super Admin'} · ${fmtDate(a.created_at)}`;
    document.getElementById('view-body').textContent = a.body || '';
    openModal('annViewModal');
    markAnnSeen(a.id);
}

function openCreate() {
    editing = false;
    document.getElementById('ann-title').textContent = 'Announce to Users';
    document.getElementById('annForm').reset();
    document.getElementById('a-id').value = '';
    openModal('annModal');
}

function openEdit(id) {
    const a = items.find(x => Number(x.id) === Number(id));
    if (!a || !a.can_edit) return;
    editing = true;
    document.getElementById('ann-title').textContent = 'Edit Announcement';
    document.getElementById('a-id').value = a.id;
    document.getElementById('a-title').value = a.title || '';
    document.getElementById('a-body').value = a.body || '';
    openModal('annModal');
}

async function saveAnnouncement(e) {
    e.preventDefault();
    const pw = await askLoginPassword(
        editing ? 'Confirm Edit' : 'Confirm Announcement',
        editing
            ? 'Enter your login password to save these announcement changes.'
            : 'Enter your login password to post this announcement.'
    );
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', editing ? 'update' : 'create');
    fd.append('confirm_password', pw);
    const d = await api('announcements.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('annModal'); loadAnnouncements(); }
}

async function deleteAnn(id) {
    const pw = await askLoginPassword('Confirm Delete', 'Enter your login password to delete this announcement.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'delete');
    fd.append('id', String(id));
    fd.append('confirm_password', pw);
    const d = await api('announcements.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') loadAnnouncements();
}

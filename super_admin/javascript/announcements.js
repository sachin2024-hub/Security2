let items = [];
let editing = false;
let currentPage = 1;

document.addEventListener('DOMContentLoaded', () => {
    loadAnnouncements();
    document.getElementById('annForm').addEventListener('submit', saveAnnouncement);
});

function audienceBadge(audience) {
    const key = audience || 'everyone';
    const label = { everyone: 'Everyone', admin: 'Admins only', user: 'Users only' }[key] || 'Everyone';
    return `<span class="aud-badge aud-${key}">${esc(label)}</span>`;
}

function sentBadge() {
    return '<span class="sent-pill">✓ Sent</span>';
}

async function loadAnnouncements(page) {
    if (page) currentPage = page;
    const d = await api('announcements.php?action=list');
    items = d.announcements || [];
    const pg = paginateRows(items, currentPage);
    currentPage = pg.page;
    const box = document.getElementById('ann-list');
    box.innerHTML = pg.slice.length
        ? pg.slice.map(a => {
            const snippet = (a.body || '').length > 140 ? (a.body || '').slice(0, 140) + '…' : (a.body || '');
            return `<article class="ann-card">
                <div>
                    <div class="ann-card-top">${sentBadge()} ${audienceBadge(a.audience)}</div>
                    <h4>${esc(a.title)}</h4>
                    <p>${esc(snippet)}</p>
                    <div class="ann-card-meta">${esc(a.poster_name || 'System')} · ${fmtDate(a.created_at)}</div>
                </div>
                <div class="ann-card-actions">
                    <button class="btn btn-sm btn-primary" onclick="openEdit(${a.id})">Edit</button>
                    <button class="btn btn-sm btn-danger" onclick="deleteAnn(${a.id})">Delete</button>
                </div>
            </article>`;
        }).join('')
        : '<p class="ann-empty">No announcements yet. Create one to send it to Admin or Users.</p>';
    renderTablePager('pager', pg, 'loadAnnouncements');
}

function openCreate() {
    editing = false;
    document.getElementById('ann-title').textContent = 'Create Announcement';
    document.getElementById('annForm').reset();
    document.getElementById('a-id').value = '';
    document.getElementById('a-audience').value = 'everyone';
    openModal('annModal');
}

function openEdit(id) {
    const a = items.find(x => Number(x.id) === Number(id));
    if (!a) return;
    editing = true;
    document.getElementById('ann-title').textContent = 'Edit Announcement';
    document.getElementById('a-id').value = a.id;
    document.getElementById('a-title').value = a.title || '';
    document.getElementById('a-body').value = a.body || '';
    document.getElementById('a-audience').value = ['everyone', 'admin', 'user'].includes(a.audience) ? a.audience : 'everyone';
    openModal('annModal');
}

async function saveAnnouncement(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    fd.append('action', editing ? 'update' : 'create');
    const d = await api('announcements.php', { method: 'POST', body: fd });
    const ok = d.status === 'success';
    alertBox('alert-box', ok && !editing ? 'Announcement sent.' : d.message, ok ? 'success' : 'error');
    if (ok) {
        closeModal('annModal');
        loadAnnouncements();
    }
}

async function deleteAnn(id) {
    if (!confirm('Delete this announcement?')) return;
    const fd = new FormData();
    fd.append('action', 'delete');
    fd.append('id', String(id));
    const d = await api('announcements.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') loadAnnouncements();
}

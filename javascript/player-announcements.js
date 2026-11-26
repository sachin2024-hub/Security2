let annItems = [];

async function onPlayerReady() {
    const d = await api('announcements');
    if (d.status !== 'success') return;
    annItems = d.announcements || [];
    renderPlayerAnnouncements();
    window.onAnnRead = () => renderPlayerAnnouncements();
    window.openAnnouncementView = openAnnouncementView;
    const openId = new URLSearchParams(location.search).get('open');
    if (openId) openAnnouncementView(openId);
}

function statusBadge(unread) {
    return unread
        ? '<span class="read-pill new">● NEW</span>'
        : '<span class="read-pill read">✓ Read</span>';
}

function renderPlayerAnnouncements() {
    const box = document.getElementById('list');
    if (!box) return;
    box.innerHTML = annItems.length
        ? annItems.map(a => {
            const unread = isAnnUnread(a.id);
            return `<div class="announce-item ${unread ? 'unread' : 'read'}" onclick="openAnnouncementView(${a.id})">
                <p class="announce-head">${statusBadge(unread)} ${badge(a.type || a.audience || 'team')} <b>${esc(a.title)}</b></p>
                <p>${esc(a.body)}</p>
                <p class="muted">${a.event_date ? fmtDate(a.event_date) : fmtDate(a.created_at)}</p>
              </div>`;
        }).join('')
        : '<p>No announcements yet.</p>';
}

function openAnnouncementView(id) {
    const a = annItems.find(x => Number(x.id) === Number(id));
    if (!a) return;
    document.getElementById('view-status').innerHTML = statusBadge(isAnnUnread(a.id));
    document.getElementById('view-title').textContent = a.title || 'Announcement';
    document.getElementById('view-meta').textContent = fmtDate(a.created_at);
    document.getElementById('view-body').textContent = a.body || '';
    document.getElementById('annViewModal')?.classList.add('show');
    markAnnSeen(a.id);
}

function closeAnnView() {
    document.getElementById('annViewModal')?.classList.remove('show');
}

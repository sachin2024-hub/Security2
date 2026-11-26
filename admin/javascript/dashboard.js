document.addEventListener('DOMContentLoaded', () => whenAuthReady(async () => {
    const d = await api('dashboard.php');
    if (d.status !== 'success') return;
    const s = d.stats;
    document.getElementById('total-players').textContent = s.total_players;
    document.getElementById('active-players').textContent = s.active_players;
    document.getElementById('injured-players').textContent = s.injured_players;
    document.getElementById('team-ranking').textContent = s.team_ranking !== '-' ? '#' + s.team_ranking : '-';
    document.getElementById('win-rate').textContent = s.win_rate + '%';
    document.getElementById('overall-record').textContent = s.total_wins + 'W - ' + s.total_losses + 'L';
    document.getElementById('pending-reg').textContent = s.pending_registrations;

    const extra = [];
    if (hasPriv('schedule_game') || hasPriv('update_score') || hasPriv('cancel_game')) {
        extra.push('<a href="games.html" class="btn btn-success">Games</a>');
    }
    extra.push('<a href="announcements.html" class="btn btn-primary">Announcements</a>');
    if (extra.length) {
        document.querySelector('.action-btns')?.insertAdjacentHTML('beforeend', extra.join(''));
    }
    renderDashAnnouncements(d.announcements || []);
    window.onNewAnnouncement = async () => {
        const again = await api('dashboard.php');
        if (again.status === 'success') renderDashAnnouncements(again.announcements || []);
    };
}));

function renderDashAnnouncements(items) {
    const box = document.getElementById('dash-announcements');
    if (!box) return;
    box.innerHTML = items.length
        ? items.map(a => `<div class="dash-ann-item">
            <b>${esc(a.title)}</b>
            <p>${esc(a.body)}</p>
            <small>${esc(a.poster_name || 'Super Admin')} · ${fmtDate(a.created_at)} · ${esc(a.audience_label || '')}</small>
          </div>`).join('')
        : '<p style="color:#64748b;margin:0">No Super Admin announcements yet.</p>';
}

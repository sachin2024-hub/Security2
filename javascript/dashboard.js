async function onPlayerReady() {
    const d = await api('dashboard');
    if (d.status !== 'success') return;
    const p = d.player || {};
    const s = d.stats || {};
    document.getElementById('my-team').textContent = p.team_name || 'Unassigned';
    document.getElementById('my-jersey').textContent = p.jersey_number ? '#' + p.jersey_number : '-';
    document.getElementById('my-position').textContent = p.position || '-';
    document.getElementById('my-status').textContent = p.status || 'Not a listed player yet';
    document.getElementById('games-played').textContent = s.games_played ?? 0;
    document.getElementById('wins').textContent = s.wins ?? 0;
    document.getElementById('losses').textContent = s.losses ?? 0;
    document.getElementById('win-rate').textContent = (s.win_rate ?? 0) + '%';
    document.getElementById('personal-stats').innerHTML = [
        ['points', s.points, 'Points'],
        ['kills', s.kills, 'Attacks / Kills'],
        ['aces', s.aces, 'Aces'],
        ['blocks', s.blocks, 'Blocks'],
        ['digs', s.digs, 'Digs'],
        ['assists', s.assists, 'Assists'],
        ['errors', s.errors, 'Errors'],
        ['rate', (s.win_rate ?? 0) + '%', 'Win Rate']
    ].map(([icon, val, label]) =>
        `<a class="stat-card" href="my-statistics.html"><div class="stat-icon">${statIcon(icon)}</div><div><div class="stat-number">${val ?? 0}</div><div class="stat-label">${label}</div></div></a>`
    ).join('');
    const box = document.getElementById('dash-announcements');
    if (box) {
        const items = (d.announcements || []).slice(0, 6);
        box.innerHTML = items.length
            ? items.map(a => `<div class="announce-item">
                <p>${badge(a.audience === 'user' ? 'users' : (a.audience || 'everyone'))} <b>${esc(a.title)}</b></p>
                <p>${esc(a.body)}</p>
                <p class="muted">${fmtDate(a.created_at)}</p>
              </div>`).join('')
            : '<p>No announcements yet.</p>';
    }
    window.onNewAnnouncement = onPlayerReady;
}

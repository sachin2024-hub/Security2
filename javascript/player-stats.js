async function onPlayerReady() {
    const d = await api('statistics');
    if (d.status !== 'success') return;
    const s = d.stats || {};
    const items = [
        ['games', s.games_played, 'Games Played'],
        ['points', s.points, 'Points'],
        ['kills', s.kills, 'Attacks / Kills'],
        ['aces', s.aces, 'Aces'],
        ['blocks', s.blocks, 'Blocks'],
        ['digs', s.digs, 'Digs'],
        ['assists', s.assists, 'Assists'],
        ['errors', s.errors, 'Errors'],
        ['rate', (s.win_rate ?? 0) + '%', 'Win Rate']
    ];
    document.getElementById('stats-grid').innerHTML = items.map(([icon, val, label]) =>
        `<div class="stat-card"><div class="stat-icon">${statIcon(icon)}</div><div><div class="stat-number">${val ?? 0}</div><div class="stat-label">${label}</div></div></div>`
    ).join('');
}

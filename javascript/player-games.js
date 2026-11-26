async function onPlayerReady() {
    const d = await api('games');
    if (d.status !== 'success') return;
    const g = d.games || {};
    const teamId = d.player && d.player.team_id;
    document.getElementById('upcoming').innerHTML = (g.upcoming || []).map(row =>
        `<tr><td>${fmtDate(row.schedule_date)}</td><td>${esc(row.t1n)} vs ${esc(row.t2n)}</td>
        <td>${esc(row.venue || '-')}</td><td>${badge(row.status)}</td></tr>`
    ).join('') || '<tr><td colspan="4">No upcoming games.</td></tr>';
    document.getElementById('previous').innerHTML = (g.previous || []).map(row => {
        const score = `${row.team1_score} - ${row.team2_score}`;
        let result = '-';
        if (teamId && row.winner_team_id) result = Number(row.winner_team_id) === Number(teamId) ? 'Win' : 'Loss';
        else if (row.winner_team_id) result = Number(row.winner_team_id) === Number(row.team1_id) ? row.t1n : row.t2n;
        return `<tr><td>${fmtDate(row.schedule_date)}</td><td>${esc(row.t1n)} vs ${esc(row.t2n)}</td>
        <td>${esc(score)}</td><td>${esc(result)}</td></tr>`;
    }).join('') || '<tr><td colspan="4">No previous games.</td></tr>';
}

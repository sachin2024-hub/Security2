async function onPlayerReady() {
    const d = await api('team');
    if (d.status !== 'success') return;
    const t = (d.team && d.team.team) || null;
    const perf = (d.team && d.team.performance) || {};
    const mates = (d.team && d.team.teammates) || [];
    if (!t) {
        document.getElementById('team-stats').innerHTML = '<div class="glass-card">You are not assigned to a team yet.</div>';
        document.getElementById('mates').innerHTML = '<tr><td colspan="4">No teammates to show.</td></tr>';
        return;
    }
    document.getElementById('team-stats').innerHTML = `
        <div class="stat-card"><div class="stat-icon">${statIcon('team')}</div><div><div class="stat-number">${esc(t.name)}</div><div class="stat-label">Team Name</div></div></div>
        <div class="stat-card"><div class="stat-icon">${statIcon('coach')}</div><div><div class="stat-number">${esc(t.coach || '-')}</div><div class="stat-label">Coach</div></div></div>
        <div class="stat-card"><div class="stat-icon">${statIcon('rank')}</div><div><div class="stat-number">#${esc(perf.ranking || t.ranking || '-')}</div><div class="stat-label">Team Ranking</div></div></div>
        <div class="stat-card"><div class="stat-icon">${statIcon('rate')}</div><div><div class="stat-number">${perf.wins || 0}W - ${perf.losses || 0}L (${perf.win_rate || 0}%)</div><div class="stat-label">Team Performance</div></div></div>`;
    document.getElementById('mates').innerHTML = mates.map(m =>
        `<tr><td>#${esc(m.jersey_number || '-')}</td><td>${esc(m.first_name)} ${esc(m.last_name)}</td>
        <td>${esc(m.position || '-')}</td><td>${badge(m.status)}</td></tr>`
    ).join('') || '<tr><td colspan="4">No teammates yet.</td></tr>';
}

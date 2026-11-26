let statsData = { player_stats: [], team_stats: [], games: [] };
let pPage = 1, tPage = 1, gPage = 1, rPage = 1;

// Dashboard shortcuts: statistics.html?status=active|injured filters players,
// statistics.html#team|games|records opens that tab.
const PLAYER_STATUS_FILTERS = ['active', 'injured', 'inactive'];
let playerStatusFilter = (() => {
    const v = new URLSearchParams(location.search).get('status');
    return PLAYER_STATUS_FILTERS.includes(v) ? v : '';
})();

function openTabFromHash() {
    const id = (location.hash || '').replace('#', '');
    if (!['player', 'team', 'games', 'records'].includes(id)) return;
    const btn = Array.from(document.querySelectorAll('.tabs .tab-btn'))
        .find(b => (b.getAttribute('onclick') || '').includes("'" + id + "'"));
    if (btn) showTab(btn, id);
}

document.addEventListener('DOMContentLoaded', () => whenAuthReady(async () => {
    await loadStats();
    openTabFromHash();
}));

async function loadStats() {
    const d = await api('statistics.php');
    if (d.status !== 'success') return;
    statsData = d;
    document.getElementById('ov-wins').textContent = d.overall.total_wins;
    document.getElementById('ov-losses').textContent = d.overall.total_losses;
    document.getElementById('ov-rate').textContent = d.overall.win_rate + '%';
    const editTh = document.getElementById('stats-edit-th');
    if (editTh) editTh.style.display = hasPriv('edit_statistics') ? '' : 'none';
    renderPStats(pPage);
    renderTStats(tPage);
    renderGStats(gPage);
    renderRStats(rPage);
}

function renderPStats(page) {
    if (page) pPage = page;
    const canEdit = hasPriv('edit_statistics');
    const allPlayers = statsData.player_stats || [];
    const shown = playerStatusFilter
        ? allPlayers.filter(p => String(p.status || '').toLowerCase() === playerStatusFilter)
        : allPlayers;
    const note = document.getElementById('p-filter-note');
    if (note) {
        note.hidden = !playerStatusFilter;
        note.innerHTML = playerStatusFilter
            ? 'Showing ' + esc(playerStatusFilter) + ' players only (' + shown.length + ') <a href="statistics.html">Show all players</a>'
            : '';
    }
    const pg = paginateRows(shown, pPage, 'p-per-page');
    pPage = pg.page;
    document.getElementById('pstats').innerHTML = pg.slice.map(p =>
        `<tr><td>${esc(p.first_name)} ${esc(p.last_name)}</td><td>${badge(p.status)}</td>
        <td>${p.games_played || 0}</td><td>${p.points || 0}</td><td>${p.kills || 0}</td>
        <td>${p.aces || 0}</td><td>${p.blocks || 0}</td><td>${p.digs || 0}</td>
        <td>${p.assists || 0}</td><td>${p.errors || 0}</td>
        ${canEdit ? `<td><button class="btn btn-sm btn-primary" onclick='editStats(${JSON.stringify(p)})'>Edit</button></td>` : ''}</tr>`
    ).join('') || `<tr><td colspan="${canEdit ? 11 : 10}">${playerStatusFilter ? 'No ' + esc(playerStatusFilter) + ' players.' : 'No player statistics yet.'}</td></tr>`;
    renderTablePager('p-pager', pg, 'renderPStats', 'p-per-page');
}

function renderTStats(page) {
    if (page) tPage = page;
    const pg = paginateRows(statsData.team_stats || [], tPage, 't-per-page');
    tPage = pg.page;
    document.getElementById('tstats').innerHTML = pg.slice.map(t => {
        const wins = Number(t.wins || 0);
        const losses = Number(t.losses || 0);
        const total = Number(t.total_games || (wins + losses));
        const rate = total ? Math.round((wins / total) * 100) : 0;
        return `<tr><td>${esc(t.name || '-')}</td><td>#${t.ranking || '-'}</td>
        <td>${wins}</td><td>${losses}</td><td>${total}</td><td>${rate}%</td></tr>`;
    }).join('') || '<tr><td colspan="6">No team statistics yet.</td></tr>';
    renderTablePager('t-pager', pg, 'renderTStats', 't-per-page');
}

function renderGStats(page) {
    if (page) gPage = page;
    const pg = paginateRows(statsData.games || [], gPage, 'g-per-page');
    gPage = pg.page;
    document.getElementById('games').innerHTML = pg.slice.map(g =>
        `<tr><td>${fmtDate(g.schedule_date)}</td>
        <td>${esc(g.t1n)} vs ${esc(g.t2n)}</td>
        <td>${g.team1_score} - ${g.team2_score}</td>
        <td>${badge(g.status === 'completed' ? 'approved' : (g.status === 'cancelled' ? 'rejected' : 'pending'))}</td></tr>`
    ).join('') || '<tr><td colspan="4">No game results yet.</td></tr>';
    renderTablePager('g-pager', pg, 'renderGStats', 'g-per-page');
}

function renderRStats(page) {
    if (page) rPage = page;
    const pg = paginateRows(statsData.team_stats || [], rPage, 'r-per-page');
    rPage = pg.page;
    document.getElementById('records').innerHTML = pg.slice.map(t => {
        const wins = Number(t.wins || 0);
        const losses = Number(t.losses || 0);
        const total = wins + losses;
        const rate = total ? Math.round((wins / total) * 100) : 0;
        return `<tr><td>${esc(t.name || '-')}</td><td>${wins}</td><td>${losses}</td>
        <td>${wins}W - ${losses}L</td><td>${rate}%</td></tr>`;
    }).join('') || '<tr><td colspan="5">No win/loss records yet.</td></tr>';
    renderTablePager('r-pager', pg, 'renderRStats', 'r-per-page');
}

function showTab(btn, id) {
    document.querySelectorAll('.tabs .tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    ['player', 'team', 'games', 'records'].forEach(t => {
        document.getElementById('tab-' + t).style.display = t === id ? 'block' : 'none';
    });
}

function editStats(p) {
    if (!hasPriv('edit_statistics')) return;
    document.getElementById('st-id').value = p.player_id;
    document.getElementById('st-name').textContent = `${p.first_name} ${p.last_name}`;
    ['games_played', 'points', 'kills', 'aces', 'blocks', 'digs', 'assists', 'errors'].forEach(k => {
        const el = document.getElementById('st-' + k);
        if (el) el.value = p[k] || 0;
    });
    openModal('statsModal');
}

document.getElementById('statsForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!hasPriv('edit_statistics')) return;
    const pw = await askLoginPassword('Confirm Edit', 'Enter your login password to save these statistics.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'update_player_stats');
    fd.append('confirm_password', pw);
    const d = await api('statistics.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('statsModal'); loadStats(); }
});

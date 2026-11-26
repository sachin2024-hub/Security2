let statsData = { player_stats: [], team_stats: [], games: [] };
let pPage = 1, tPage = 1, gPage = 1;

const GAME_STATUS = {
  completed: ['Completed', 'done'],
  scheduled: ['Scheduled', 'wait'],
  cancelled: ['Cancelled', 'bad']
};

document.addEventListener('DOMContentLoaded', async () => {
  let d;
  try { d = await api('statistics.php'); } catch (e) { d = null; }
  if (!d || d.status !== 'success') {
    ['pstats', 'tstats', 'games'].forEach(id => {
      const cols = id === 'pstats' ? 10 : id === 'tstats' ? 5 : 4;
      document.getElementById(id).innerHTML = `<tr><td colspan="${cols}" class="st-empty">Could not load statistics. Please refresh the page.</td></tr>`;
    });
    return;
  }
  statsData = d;
  document.getElementById('ov-wins').textContent = d.overall.total_wins;
  document.getElementById('ov-losses').textContent = d.overall.total_losses;
  document.getElementById('ov-rate').textContent = d.overall.win_rate + '%';
  renderPStats(1);
  renderTStats(1);
  renderGStats(1);
});

function statusPill(s) {
  const key = String(s || '').toLowerCase();
  return `<span class="st-pill ${esc(key)}">${esc(key)}</span>`;
}

function renderPStats(page) {
  if (page) pPage = page;
  const pg = paginateRows(statsData.player_stats || [], pPage, 'p-per-page');
  pPage = pg.page;
  document.getElementById('pstats').innerHTML = pg.slice.map(p =>
    `<tr><td class="st-strong">${esc(p.first_name)} ${esc(p.last_name)}</td><td>${statusPill(p.status)}</td><td>${esc(p.games_played)}</td><td>${esc(p.points)}</td><td>${esc(p.kills)}</td><td>${esc(p.aces)}</td><td>${esc(p.blocks)}</td><td>${esc(p.digs)}</td><td>${esc(p.assists)}</td><td>${esc(p.errors)}</td></tr>`
  ).join('') || '<tr><td colspan="10" class="st-empty">No player statistics yet.</td></tr>';
  renderTablePager('p-pager', pg, 'renderPStats', 'p-per-page');
}

function renderTStats(page) {
  if (page) tPage = page;
  const pg = paginateRows(statsData.team_stats || [], tPage, 't-per-page');
  tPage = pg.page;
  document.getElementById('tstats').innerHTML = pg.slice.map(t =>
    `<tr><td class="st-strong">${esc(t.name)}</td><td><span class="st-rank">#${esc(t.ranking)}</span></td><td>${esc(t.wins)}</td><td>${esc(t.losses)}</td><td>${esc(t.total_games)}</td></tr>`
  ).join('') || '<tr><td colspan="5" class="st-empty">No team statistics yet.</td></tr>';
  renderTablePager('t-pager', pg, 'renderTStats', 't-per-page');
}

function renderGStats(page) {
  if (page) gPage = page;
  const pg = paginateRows(statsData.games || [], gPage, 'g-per-page');
  gPage = pg.page;
  document.getElementById('games').innerHTML = pg.slice.map(g => {
    const [label, cls] = GAME_STATUS[String(g.status || '').toLowerCase()] || [g.status || '-', 'wait'];
    return `<tr><td>${esc(fmtDate(g.schedule_date))}</td><td class="st-strong">${esc(g.t1n)} vs ${esc(g.t2n)}</td><td>${esc(g.team1_score)} - ${esc(g.team2_score)}</td><td><span class="st-pill ${cls}">${esc(label)}</span></td></tr>`;
  }).join('') || '<tr><td colspan="4" class="st-empty">No game results yet.</td></tr>';
  renderTablePager('g-pager', pg, 'renderGStats', 'g-per-page');
}

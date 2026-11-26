let games = [];
let teams = [];
let currentPage = 1;

document.addEventListener('DOMContentLoaded', () => whenAuthReady(() => {
    if (!hasPriv('schedule_game') && !hasPriv('update_score') && !hasPriv('cancel_game')) {
        location.replace('dashboard.html');
        return;
    }
    const btn = document.getElementById('schedule-btn');
    if (btn) btn.style.display = hasPriv('schedule_game') ? '' : 'none';
    loadGames(1);
    document.getElementById('scheduleForm').addEventListener('submit', scheduleGame);
    document.getElementById('scoreForm').addEventListener('submit', saveScore);
}));

async function loadGames(page) {
    if (page) currentPage = page;
    const d = await api('games.php?action=list&' + pagerQuery(currentPage));
    games = d.games || [];
    teams = d.teams || [];
    fillTeamSelects();
    document.getElementById('tbody').innerHTML = games.map(g => {
        const status = g.status || 'scheduled';
        const badgeKind = status === 'completed' ? 'approved' : (status === 'cancelled' ? 'rejected' : 'pending');
        let btns = '';
        if (status !== 'cancelled' && status !== 'completed') {
            btns += privBtn('update_score', `<button class="btn btn-sm btn-primary" onclick="openScore(${g.id})">Update Score</button>`);
            btns += privBtn('cancel_game', `<button class="btn btn-sm btn-danger" onclick="cancelGame(${g.id})">Cancel</button>`);
        } else if (status === 'completed') {
            btns += privBtn('update_score', `<button class="btn btn-sm btn-outline" onclick="openScore(${g.id})">View / Edit Score</button>`);
        }
        return `<tr>
            <td>${fmtDate(g.schedule_date)}</td>
            <td>${esc(g.t1n)} vs ${esc(g.t2n)}</td>
            <td>${esc(g.venue || '-')}</td>
            <td>${g.team1_score} - ${g.team2_score}</td>
            <td>${badge(badgeKind)}</td>
            <td class="action-btns">${btns || '-'}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="6">No games yet.</td></tr>';
    renderTablePager('pager', d, 'loadGames');
}

function fillTeamSelects() {
    const opts = teams.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    document.getElementById('g-t1').innerHTML = '<option value="">Select team</option>' + opts;
    document.getElementById('g-t2').innerHTML = '<option value="">Select team</option>' + opts;
}

async function scheduleGame(e) {
    e.preventDefault();
    if (!hasPriv('schedule_game')) return;
    const pw = await askLoginPassword('Confirm Schedule', 'Enter your login password to schedule this game.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'schedule');
    fd.append('confirm_password', pw);
    const d = await api('games.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('scheduleModal'); e.target.reset(); loadGames(1); }
}

function openScore(id) {
    if (!hasPriv('update_score')) return;
    const g = games.find(x => Number(x.id) === Number(id));
    if (!g) return;
    document.getElementById('sc-id').value = g.id;
    document.getElementById('sc-match').textContent = `${g.t1n} vs ${g.t2n}`;
    document.getElementById('sc-l1').textContent = g.t1n;
    document.getElementById('sc-l2').textContent = g.t2n;
    document.getElementById('sc-s1').value = g.team1_score || 0;
    document.getElementById('sc-s2').value = g.team2_score || 0;
    document.getElementById('sc-done').checked = g.status === 'completed';
    document.getElementById('sc-done').disabled = g.status === 'completed';
    openModal('scoreModal');
}

async function saveScore(e) {
    e.preventDefault();
    if (!hasPriv('update_score')) return;
    const pw = await askLoginPassword('Confirm Score Update', 'Enter your login password to save this score.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'update_score');
    fd.append('confirm_password', pw);
    if (!document.getElementById('sc-done').checked) fd.delete('mark_completed');
    const d = await api('games.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('scoreModal'); loadGames(); }
}

async function cancelGame(id) {
    if (!hasPriv('cancel_game')) return;
    const pw = await askLoginPassword('Confirm Cancel', 'Enter your login password to cancel this game.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'cancel');
    fd.append('id', String(id));
    fd.append('confirm_password', pw);
    const d = await api('games.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') loadGames();
}

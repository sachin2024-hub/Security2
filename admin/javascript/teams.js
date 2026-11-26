let currentTeamId = null;
let assignCtl = null;
let teamsCache = [];
let currentPage = 1;
let rosterPage = 1;
let rosterPlayers = [];

document.addEventListener('DOMContentLoaded', () => whenAuthReady(() => {
    const createBtn = document.getElementById('create-team-btn');
    if (createBtn) createBtn.style.display = hasPriv('create_team') ? '' : 'none';
    const assignBar = document.getElementById('assign-bar');
    if (assignBar) assignBar.style.display = hasPriv('assign_player') ? '' : 'none';
    const jerInput = document.getElementById('assign-jersey');
    if (jerInput) jerInput.style.display = hasPriv('assign_jersey') ? '' : 'none';
    const assignCard = document.getElementById('assign-card');
    if (assignCard && hasPriv('assign_player') && hasPriv('assign_jersey')) {
        assignCard.style.display = '';
        document.getElementById('tab-assign-btn').style.display = '';
        assignCtl = AssignCard.init({
            el: assignCard,
            api,
            notify: (m, t) => alertBox('alert-box', m, t),
            jerseyAllowed: () => hasPriv('assign_jersey'),
            askPassword: () => askLoginPassword('Confirm Assign', 'Enter your login password to assign the selected players.'),
            onDone: () => { loadTeams(); if (currentTeamId) { loadRoster(); loadUnassigned(); } }
        });
    }
    loadTeams(1);
}));

async function loadTeams(page) {
    if (page) currentPage = page;
    const d = await api('teams.php?action=list&' + pagerQuery(currentPage));
    teamsCache = d.teams || [];
    document.getElementById('teams-body').innerHTML = teamsCache.map(t => {
        const wins = Number(t.wins || 0);
        const losses = Number(t.losses || 0);
        const total = wins + losses;
        const rate = total ? Math.round((wins / total) * 100) : 0;
        return `<tr>
            <td>#${t.ranking || '-'}</td><td>${esc(t.name || '-')}</td><td>${esc(t.coach || '-')}</td>
            <td>${t.player_count || 0}</td><td>${wins}</td><td>${losses}</td><td>${rate}%</td>
            <td class="action-btns">
                ${privBtn('edit_team', `<button class="btn btn-sm btn-primary" onclick="editTeam(${t.id})">Update</button>`)}
                ${privBtn('assign_player', `<button class="btn btn-sm btn-accent" onclick="managePlayers(${t.id})">Manage Players</button>`)}
                <button class="btn btn-sm btn-outline" onclick="viewPerformance(${t.id})">Performance</button>
                ${privBtn('delete_team', `<button class="btn btn-sm btn-danger" onclick="deleteTeam(${t.id})">Delete</button>`)}
            </td></tr>`;
    }).join('') || '<tr><td colspan="8">No teams found.</td></tr>';
    renderTablePager('pager', d, 'loadTeams');
}

function teamById(id) {
    return teamsCache.find(t => Number(t.id) === Number(id)) || {};
}

function editTeam(id) {
    if (!hasPriv('edit_team')) return;
    const t = teamById(id);
    document.getElementById('t-id').value = t.id;
    document.getElementById('t-name').value = t.name || '';
    document.getElementById('t-coach').value = t.coach || '';
    document.getElementById('t-rank').value = t.ranking || 0;
    openModal('editTeamModal');
}

async function deleteTeam(id) {
    if (!hasPriv('delete_team')) return;
    const pw = await askLoginPassword('Confirm Delete', 'Enter your login password to delete this team.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'delete');
    fd.append('id', String(id));
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') loadTeams();
}

document.getElementById('createTeamForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!hasPriv('create_team')) return;
    const pw = await askLoginPassword('Confirm Create Team', 'Enter your login password to create this team.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'create');
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('createTeamModal'); e.target.reset(); loadTeams(1); }
});

document.getElementById('editTeamForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!hasPriv('edit_team')) return;
    const pw = await askLoginPassword('Confirm Edit', 'Enter your login password to save these team changes.');
    if (!pw) return;
    const fd = new FormData(e.target);
    fd.append('action', 'update');
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { closeModal('editTeamModal'); loadTeams(); }
});

async function managePlayers(teamId) {
    if (!hasPriv('assign_player')) return;
    currentTeamId = teamId;
    rosterPage = 1;
    const t = teamById(teamId);
    document.getElementById('roster-title').textContent = 'Players in ' + (t.name || 'Team');
    document.getElementById('roster-card').style.display = 'block';
    await loadRoster();
    await loadUnassigned();
}

function closeRoster() {
    currentTeamId = null;
    document.getElementById('roster-card').style.display = 'none';
}

async function loadRoster(page) {
    if (page) rosterPage = page;
    const d = await api(`teams.php?action=players&id=${currentTeamId}`);
    rosterPlayers = d.players || [];
    const pg = paginateRows(rosterPlayers, rosterPage, 'roster-per-page');
    rosterPage = pg.page;
    document.getElementById('roster-body').innerHTML = pg.slice.map(p =>
        `<tr><td>${esc(p.employee_id || '-')}</td><td>${esc(p.first_name)} ${esc(p.last_name)}</td>
        <td>${esc(p.position || '-')}</td><td>${esc(p.jersey_number || '-')}</td><td>${badge(p.status)}</td>
        <td>${privBtn('assign_jersey', `<button class="btn btn-sm btn-accent" onclick="setJersey(${p.id}, ${Number(p.jersey_number) || 0})">Set Jersey</button>`)} ${privBtn('assign_player', `<button class="btn btn-sm btn-danger" onclick="removeFromTeam(${p.id})">Remove</button>`)}</td></tr>`
    ).join('') || '<tr><td colspan="6">No players in this team.</td></tr>';
    renderTablePager('roster-pager', pg, 'loadRoster', 'roster-per-page');
}

async function loadUnassigned() {
    const d = await api('teams.php?action=unassigned');
    const sel = document.getElementById('unassigned-select');
    sel.innerHTML = '<option value="">Select unassigned player...</option>' +
        (d.players || []).map(p => `<option value="${p.id}">${esc(p.first_name)} ${esc(p.last_name)} (${esc(p.employee_id || 'N/A')})</option>`).join('');
}

async function assignSelected() {
    if (!hasPriv('assign_player')) return;
    const pid = document.getElementById('unassigned-select').value;
    if (!pid || !currentTeamId) return;
    const pw = await askLoginPassword('Confirm Assign', 'Enter your login password to assign this player.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'assign_player');
    fd.append('player_id', pid);
    fd.append('team_id', currentTeamId);
    fd.append('jersey_number', document.getElementById('assign-jersey').value);
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { document.getElementById('assign-jersey').value = ''; loadRoster(); loadUnassigned(); loadTeams(); }
}

async function setJersey(playerId, current) {
    if (!hasPriv('assign_jersey')) return;
    const num = prompt('Jersey number (1-99):', current || '');
    if (num === null || num.trim() === '') return;
    const pw = await askLoginPassword('Confirm Jersey', 'Enter your login password to assign this jersey number.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'set_jersey');
    fd.append('player_id', playerId);
    fd.append('jersey_number', num.trim());
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') loadRoster();
}

async function removeFromTeam(playerId) {
    if (!hasPriv('assign_player')) return;
    const pw = await askLoginPassword('Confirm Remove', 'Enter your login password to remove this player from the team.');
    if (!pw) return;
    const fd = new FormData();
    fd.append('action', 'remove_player');
    fd.append('player_id', playerId);
    fd.append('confirm_password', pw);
    const d = await api('teams.php', { method: 'POST', body: fd });
    alertBox('alert-box', d.message, d.status === 'success' ? 'success' : 'error');
    if (d.status === 'success') { loadRoster(); loadUnassigned(); loadTeams(); }
}

async function viewPerformance(teamId) {
    const d = await api(`teams.php?action=performance&id=${teamId}`);
    if (d.status !== 'success') return;
    const p = d.performance || {};
    document.getElementById('perf-content').innerHTML = `<p><b>${esc(p.name || '-')}</b> | Coach: ${esc(p.coach || '-')}<br>
        Wins: ${p.wins || 0} | Losses: ${p.losses || 0} | Win Rate: ${p.win_rate || 0}% | Rank: #${p.ranking || '-'}</p>
        <table class="data-table"><thead><tr><th>Player</th><th>Position</th><th>Jersey</th><th>Status</th></tr></thead>
        <tbody>${(p.players || []).map(pl => `<tr><td>${esc(pl.first_name)} ${esc(pl.last_name)}</td><td>${esc(pl.position || '-')}</td>
        <td>${esc(pl.jersey_number || '-')}</td><td>${badge(pl.status)}</td></tr>`).join('') || '<tr><td colspan="4">No players.</td></tr>'}</tbody></table>`;
    openModal('perfModal');
}

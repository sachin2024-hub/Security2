// Shared "Assign Players to Team" card for the Admin and Super Admin Teams pages.
// AssignCard.init({ el, api, notify, jerseyAllowed, askPassword, onDone })
(function () {
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function initials(p) {
        return ((p.first_name || '?').charAt(0) + (p.last_name || '').charAt(0)).toUpperCase();
    }

    function init(cfg) {
        const root = typeof cfg.el === 'string' ? document.getElementById(cfg.el) : cfg.el;
        if (!root) return null;
        const POSITIONS = ['Setter', 'Outside Hitter', 'Middle Blocker', 'Opposite Hitter', 'Libero'];
        let players = [];
        const picked = new Map(); // id -> { jersey, position }

        root.className = 'ac-card';
        root.innerHTML = `
            <div class="ac-head">
                <div class="ac-head-ico"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg></div>
                <div><h3>Assign Players to Team</h3><p>Pick a team, then select players to add or move, and set their position and jersey.</p></div>
            </div>
            <div class="ac-body">
                <div class="ac-step"><span>1</span>Choose team</div>
                <select class="ac-team"><option value="">Select team...</option></select>
                <div class="ac-panel" hidden>
                    <div class="ac-step"><span>2</span>Select players</div>
                    <div class="ac-tools">
                        <input class="ac-search" type="search" placeholder="Search by name or ID...">
                        <select class="ac-filter"><option value="all">All players</option><option value="none">Unassigned</option><option value="here">In this team</option><option value="other">In other teams</option></select>
                        <button type="button" class="ac-all">Select all</button>
                        <span class="ac-count">0 selected</span>
                    </div>
                    <div class="ac-list"></div>
                    <div class="ac-foot"><button type="button" class="ac-submit" disabled>Assign Players</button></div>
                </div>
            </div>`;

        const q = s => root.querySelector(s);
        const teamSel = q('.ac-team'), panel = q('.ac-panel'), list = q('.ac-list');
        const search = q('.ac-search'), filter = q('.ac-filter'), count = q('.ac-count'), submit = q('.ac-submit'), allBtn = q('.ac-all');
        const jerseyOn = () => !!cfg.jerseyAllowed();

        const teamOf = p => Number(p.team_id) > 0 ? String(p.team_id) : '';

        function visible() {
            const term = search.value.trim().toLowerCase();
            const f = filter.value, here = teamSel.value;
            return players.filter(p => {
                if (term && !(`${p.first_name} ${p.last_name} ${p.employee_id || ''}`).toLowerCase().includes(term)) return false;
                const t = teamOf(p);
                if (f === 'none') return !t;
                if (f === 'here') return t && t === here;
                if (f === 'other') return t && t !== here;
                return true;
            });
        }

        function updateCount() {
            const n = picked.size;
            count.textContent = n + ' selected';
            submit.disabled = n === 0;
            submit.textContent = n > 1 ? `Save ${n} Players` : 'Save Player';
            const vis = visible();
            allBtn.textContent = vis.length && vis.every(p => picked.has(String(p.id))) ? 'Clear all' : 'Select all';
        }

        function badge(p) {
            const t = teamOf(p);
            if (!t) return '<span class="ac-badge none">Unassigned</span>';
            if (t === teamSel.value) return '<span class="ac-badge here">In this team</span>';
            return `<span class="ac-badge other" title="Will be moved to the selected team">${esc(p.team_name || 'Team #' + t)}</span>`;
        }

        function render() {
            const vis = visible();
            if (!players.length) { list.innerHTML = '<div class="ac-empty">No players available.</div>'; updateCount(); return; }
            if (!vis.length) { list.innerHTML = '<div class="ac-empty">No players match your filter.</div>'; updateCount(); return; }
            list.innerHTML = vis.map(p => {
                const id = String(p.id), cur = picked.get(id), on = !!cur;
                const saved = defaults(id);
                const pos = cur ? cur.position : saved.position;
                const jer = cur ? cur.jersey : saved.jersey;
                return `<label class="ac-row${on ? ' sel' : ''}" data-id="${esc(id)}">
                    <input type="checkbox" ${on ? 'checked' : ''}>
                    <span class="ac-av">${esc(initials(p))}</span>
                    <span class="ac-info"><b>${esc(p.first_name)} ${esc(p.last_name)}</b><small>${esc(p.employee_id || 'No ID')}</small></span>
                    ${badge(p)}
                    <select class="ac-pos" ${on ? '' : 'disabled'}>
                        <option value="" disabled hidden ${pos ? '' : 'selected'}>Select position</option>
                        ${POSITIONS.map(o => `<option value="${o}" ${o === pos ? 'selected' : ''}>${o}</option>`).join('')}
                    </select>
                    ${jerseyOn() ? `<input class="ac-jer" type="number" min="1" max="99" placeholder="Jersey #" value="${esc(jer)}" ${on ? '' : 'disabled'}>` : ''}
                </label>`;
            }).join('');
            updateCount();
        }

        const defaults = id => {
            const p = players.find(x => String(x.id) === id) || {};
            return { jersey: p.jersey_number ? String(p.jersey_number) : '', position: POSITIONS.includes(p.position) ? p.position : '' };
        };

        async function loadTeams() {
            const d = await cfg.api('teams.php?action=list&page=1&per_page=500');
            const cur = teamSel.value;
            teamSel.innerHTML = '<option value="">Select team...</option>' +
                (d.teams || []).map(t => `<option value="${t.id}">${esc(t.name)} (${t.player_count || 0} players)</option>`).join('');
            teamSel.value = cur;
        }

        async function loadPlayers() {
            const d = await cfg.api('teams.php?action=assignable');
            players = d.players || [];
            for (const id of [...picked.keys()]) if (!players.some(p => String(p.id) === id)) picked.delete(id);
            render();
        }

        teamSel.addEventListener('change', async () => {
            picked.clear();
            if (!teamSel.value) { panel.hidden = true; return; }
            panel.hidden = false;
            filter.value = 'all';
            await loadPlayers();
        });
        search.addEventListener('input', render);
        filter.addEventListener('change', render);
        allBtn.addEventListener('click', () => {
            const vis = visible();
            const allOn = vis.length && vis.every(p => picked.has(String(p.id)));
            vis.forEach(p => { const id = String(p.id); if (allOn) picked.delete(id); else if (!picked.has(id)) picked.set(id, defaults(id)); });
            render();
        });
        list.addEventListener('change', e => {
            const row = e.target.closest('.ac-row');
            if (!row || e.target.type !== 'checkbox') return;
            const id = row.dataset.id;
            if (e.target.checked) picked.set(id, picked.get(id) || defaults(id)); else picked.delete(id);
            row.classList.toggle('sel', e.target.checked);
            const j = row.querySelector('.ac-jer'), ps = row.querySelector('.ac-pos');
            const cur = picked.get(id);
            const saved = defaults(id);
            if (ps) { ps.disabled = !e.target.checked; ps.value = cur ? cur.position : saved.position; }
            if (j) { j.disabled = !e.target.checked; j.value = cur ? cur.jersey : saved.jersey; }
            updateCount();
        });
        list.addEventListener('input', e => {
            const row = e.target.closest('.ac-row'), cur = row && picked.get(row.dataset.id);
            if (!cur) return;
            if (e.target.classList.contains('ac-jer')) cur.jersey = e.target.value;
            if (e.target.classList.contains('ac-pos')) cur.position = e.target.value;
        });

        submit.addEventListener('click', async () => {
            if (!teamSel.value || !picked.size) return;
            let pw = null;
            if (cfg.askPassword) {
                pw = await cfg.askPassword();
                if (!pw) return;
            }
            const payload = [...picked.entries()].map(([id, v]) => ({ player_id: id, jersey_number: jerseyOn() ? v.jersey : '', position: v.position }));
            const fd = new FormData();
            fd.append('action', 'assign_players');
            fd.append('team_id', teamSel.value);
            fd.append('players', JSON.stringify(payload));
            if (pw) fd.append('confirm_password', pw);
            submit.disabled = true;
            const d = await cfg.api('teams.php', { method: 'POST', body: fd });
            cfg.notify(d.message, d.status === 'success' ? 'success' : 'error');
            if (d.status === 'success') {
                picked.clear();
                await Promise.all([loadTeams(), loadPlayers()]);
                if (cfg.onDone) cfg.onDone();
            } else {
                updateCount();
            }
        });

        loadTeams();
        return { reloadTeams: loadTeams, reloadPlayers: loadPlayers };
    }

    window.AssignCard = { init };
})();

// Page tabs: <button class="pg-tab" data-tab="x"> shows <div id="pane-x">.
document.addEventListener('DOMContentLoaded', () => {
    const tabs = document.querySelector('.pg-tabs');
    if (!tabs) return;
    const show = name => {
        tabs.querySelectorAll('.pg-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
        document.querySelectorAll('[id^="pane-"]').forEach(p => { p.hidden = p.id !== 'pane-' + name; });
        try { sessionStorage.setItem('teamsTab', name); } catch (e) {}
    };
    tabs.addEventListener('click', e => {
        const b = e.target.closest('.pg-tab');
        if (b) show(b.dataset.tab);
    });
    let saved = 'teams';
    try { saved = sessionStorage.getItem('teamsTab') || 'teams'; } catch (e) {}
    // The assign tab can be hidden for admins without the privileges, so wait for the page scripts to decide.
    setTimeout(() => {
        const btn = tabs.querySelector(`.pg-tab[data-tab="${saved}"]`);
        show(btn && btn.style.display !== 'none' ? saved : 'teams');
    }, 600);
});

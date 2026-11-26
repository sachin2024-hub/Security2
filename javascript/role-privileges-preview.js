(function () {
    // Privilege catalog, grouped for a clean, organized layout.
    const PRIVILEGE_GROUPS = [
        {
            title: 'Users & Players',
            icon: 'fa-users',
            items: [
                { key: 'approve_registration', label: 'Approve registrations', locked: true },
                { key: 'reject_registration', label: 'Reject registrations', locked: true },
                { key: 'edit_user_player', label: 'Edit user / player info' },
                { key: 'block_user', label: 'Block user' },
                { key: 'unblock_user', label: 'Unblock user' },
                { key: 'delete_user_player', label: 'Delete user / player' },
                { key: 'manage_other_admins', label: 'View, edit, block, and delete other Administrators' },
                { key: 'create_account', label: 'Create Administrator / User account', saLabel: 'Create Super Administrator / Administrator / User account' },
                { key: 'assign_admin_privileges', label: 'Assign Administrator privileges' }
            ]
        },
        {
            title: 'Teams',
            icon: 'fa-people-group',
            items: [
                { key: 'create_team', label: 'Create team' },
                { key: 'edit_team', label: 'Edit team' },
                { key: 'delete_team', label: 'Delete team' },
                { key: 'assign_player', label: 'Assign player to team' },
                { key: 'assign_jersey', label: 'Assign jersey number' }
            ]
        },
        {
            title: 'Games',
            icon: 'fa-volleyball',
            items: [
                { key: 'schedule_game', label: 'Schedule game' },
                { key: 'update_score', label: 'Update score' },
                { key: 'cancel_game', label: 'Cancel game' }
            ]
        },
        {
            title: 'Statistics',
            icon: 'fa-chart-line',
            items: [
                { key: 'view_statistics', label: 'View statistics', locked: true },
                { key: 'edit_statistics', label: 'Encode player stats' }
            ]
        },
        {
            title: 'Announcements',
            icon: 'fa-bullhorn',
            items: [
                { key: 'create_announcement', label: 'Create announcement' },
                { key: 'edit_announcement', label: 'Edit announcement' },
                { key: 'delete_announcement', label: 'Delete announcement' }
            ]
        }
    ];

    // Starting set for a brand-new Administrator (mirrors defaultAdminPrivileges() in auth.php)
    const DEFAULT_ADMIN_KEYS = [
        'approve_registration', 'reject_registration', 'view_statistics',
        'create_team', 'edit_team', 'assign_player', 'assign_jersey',
        'schedule_game', 'update_score', 'edit_statistics',
        'create_announcement', 'edit_announcement',
        'edit_user_player', 'block_user', 'unblock_user', 'delete_user_player'
    ];

    const ALL_KEYS = PRIVILEGE_GROUPS.flatMap(g => g.items.map(i => i.key));
    // Default Administrator privileges are always on and cannot be unchecked
    PRIVILEGE_GROUPS.forEach(g => g.items.forEach(i => {
        if (DEFAULT_ADMIN_KEYS.indexOf(i.key) !== -1) i.locked = true;
    }));
    const UNLOCKABLE = PRIVILEGE_GROUPS.flatMap(g => g.items.filter(i => !i.locked).map(i => i.key));

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function actorIsSuperAdmin() {
        if (window.CSU_USER && window.CSU_USER.role === 'super_admin') return true;
        return !!document.querySelector('#role option[value="super_admin"], #e-role option[value="super_admin"]');
    }

    function canAssign() {
        if (actorIsSuperAdmin()) return true;
        return typeof window.hasPriv === 'function' && window.hasPriv('assign_admin_privileges');
    }

    function assignableKeys() {
        if (actorIsSuperAdmin()) return UNLOCKABLE.slice();
        const mine = Array.isArray(window.ADMIN_PRIVS) ? window.ADMIN_PRIVS : [];
        return UNLOCKABLE.filter(k => mine.indexOf(k) !== -1);
    }

    function toList(raw) {
        if (Array.isArray(raw)) return raw.map(String).map(s => s.trim()).filter(Boolean);
        return String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
    }

    function switchRow(item, opts) {
        const checked = opts.checked || opts.forceOn;
        const disabled = opts.disabled;
        return `
            <label class="rpp-row${disabled ? ' is-locked' : ''}">
                <span class="rpp-switch">
                    <input type="checkbox" name="role_priv" value="${esc(item.key)}"${item.single ? ' data-single="1"' : ''}
                        ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
                    <span class="rpp-track"></span>
                </span>
                <span class="rpp-text">${esc((opts.mode === 'super_admin' && item.saLabel) ? item.saLabel : item.label)}${item.locked ? ' <em>always on</em>' : (opts.extra ? ' <em>extra</em>' : (item.single ? ' <em>only one admin</em>' : ''))}</span>
            </label>`;
    }

    function groupHtml(group, opts) {
        const rows = group.items.filter(item => {
            // Create Account only lists the default privileges; the rest appear when editing
            // Create/Update Account: defaults, plus any extra already granted in Manage Privileges (read-only)
            if (opts.defaultsOnly) {
                return DEFAULT_ADMIN_KEYS.indexOf(item.key) !== -1 || !!opts.selectedSet[item.key]
                    || opts.assignable.indexOf(item.key) !== -1;
            }
            if (opts.mode === 'super_admin') return true;
            if (item.locked) return true;
            return opts.assignable.indexOf(item.key) !== -1;
        });
        if (!rows.length) return '';
        return `
            <section class="rpp-group">
                <header class="rpp-group-head"><i class="fa-solid ${group.icon}"></i>${esc(group.title)}</header>
                <div class="rpp-group-rows">
                    ${rows.map(item => switchRow(item, {
                        mode: opts.mode,
                        checked: opts.selectedSet[item.key],
                        forceOn: opts.mode === 'super_admin' || item.locked,
                        disabled: opts.mode === 'super_admin' || item.locked || !opts.interactive,
                        extra: opts.defaultsOnly && DEFAULT_ADMIN_KEYS.indexOf(item.key) === -1
                    })).join('')}
                </div>
            </section>`;
    }

    // Popup modal shown when more than one extra privilege is chosen
    function showLimitModal(message) {
        const old = document.getElementById('rpp-limit-modal');
        if (old) old.remove();
        const overlay = document.createElement('div');
        overlay.id = 'rpp-limit-modal';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
        overlay.innerHTML = `
            <div role="alertdialog" aria-modal="true" style="background:#fff;border-radius:14px;max-width:400px;width:100%;padding:24px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.3);font-family:inherit;">
                <div style="width:52px;height:52px;margin:0 auto 12px;border-radius:50%;background:#fef2f2;color:#dc2626;display:flex;align-items:center;justify-content:center;font-size:24px;"><i class="fa-solid fa-triangle-exclamation"></i></div>
                <h3 style="margin:0 0 8px;font-size:18px;color:#111827;">Privilege limit reached</h3>
                <p style="margin:0 0 18px;font-size:14px;color:#4b5563;line-height:1.5;">${esc(message)}</p>
                <button type="button" style="background:#ea580c;color:#fff;border:0;border-radius:8px;padding:10px 28px;font-weight:600;cursor:pointer;">OK</button>
            </div>`;
        const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
        const onKey = e => { if (e.key === 'Escape') close(); };
        overlay.addEventListener('click', e => { if (e.target === overlay || e.target.tagName === 'BUTTON') close(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(overlay);
        overlay.querySelector('button').focus();
    }

    function countEnabled(el) {
        return el.querySelectorAll('input[name="role_priv"]:checked').length;
    }

    function refreshMeter(el) {
        const meter = el.querySelector('.rpp-meter-value');
        if (!meter) return;
        const total = el.querySelectorAll('input[name="role_priv"]').length;
        meter.textContent = countEnabled(el) + ' / ' + total + ' enabled';
    }

    /**
     * Render the privilege panel for a role.
     * @param {string} role  'admin' | 'super_admin' | 'user' | ''
     * @param {string|HTMLElement} target  container id or node
     * @param {{ selected?: string[]|string }=} options
     */
    window.updateRolePrivilegePreview = function (role, target, options) {
        const el = typeof target === 'string' ? document.getElementById(target) : target;
        if (!el) return;
        options = options || {};
        const r = (role || '').trim();

        if (r !== 'admin' && r !== 'super_admin') {
            el.hidden = true;
            el.innerHTML = '';
            el.classList.remove('rpp-open', 'is-sa', 'is-admin');
            syncEditSide(el, false);
            return;
        }

        const isSA = r === 'super_admin';
        const interactive = !isSA && canAssign();
        const assignable = isSA ? ALL_KEYS : assignableKeys();

        const selected = options.selected === undefined ? DEFAULT_ADMIN_KEYS : toList(options.selected);
        const selectedSet = {};
        if (isSA) {
            ALL_KEYS.forEach(k => { selectedSet[k] = true; });
        } else {
            selected.forEach(k => { selectedSet[k] = true; });
            DEFAULT_ADMIN_KEYS.forEach(k => { selectedSet[k] = true; });
        }

        // Create/Update Account only list the default privileges; extras live in Manage Privileges
        const createMode = !isSA && (el.id === 'create-role-priv-preview' || el.id === 'edit-role-priv-preview');
        const bodyOpts = { mode: r, interactive, assignable, selectedSet, defaultsOnly: createMode };
        const groups = PRIVILEGE_GROUPS.map(g => groupHtml(g, bodyOpts)).join('');

        const headBadge = isSA
            ? `<span class="rpp-badge rpp-badge-sa"><i class="fa-solid fa-lock"></i> Full access</span>`
            : (!interactive
                ? `<span class="rpp-badge rpp-badge-muted"><i class="fa-solid fa-circle-info"></i> View only</span>`
                : '');

        const toolbar = interactive && !createMode
            ? `<div class="rpp-toolbar">
                    <span class="rpp-meter"><i class="fa-solid fa-toggle-on"></i> <span class="rpp-meter-value"></span></span>
                    <span class="rpp-toolbar-btns">
                        <button type="button" class="rpp-bulk" data-act="all">Enable all</button>
                        <button type="button" class="rpp-bulk" data-act="clear">Clear</button>
                    </span>
               </div>`
            : '';

        const subtitle = isSA
            ? 'Super Administrators always have complete control. Every privilege is enabled and cannot be changed.'
            : (createMode
                ? 'Default privileges are always on. You may add only one extra privilege to an Administrator.'
                : interactive
                ? 'Choose the privileges to grant this Administrator. View statistics is always included.'
                : 'These are the privileges this Administrator can be granted. Ask Super Admin to assign them.');

        el.hidden = false;
        el.classList.add('rpp-open');
        el.classList.toggle('is-sa', isSA);
        el.classList.toggle('is-admin', !isSA);
        el.innerHTML = `
            <div class="rpp-head">
                <span class="rpp-avatar"><i class="fa-solid ${isSA ? 'fa-shield-halved' : 'fa-user-shield'}"></i></span>
                <div class="rpp-head-text">
                    <strong>${isSA ? 'Super Administrator privileges' : 'Administrator privileges'}</strong>
                    <p>${subtitle}</p>
                </div>
                ${headBadge}
            </div>
            ${toolbar}
            <div class="rpp-body">${groups}</div>`;

        syncEditSide(el, true);
        el.dataset.limitExtra = createMode ? '1' : '';

        if (interactive) {
            refreshMeter(el);
            if (!el.dataset.bound) {
                el.dataset.bound = '1';
                el.addEventListener('change', e => {
                    if (e.target && e.target.name === 'role_priv') {
                        // Create/Update Account: only one extra privilege may be added
                        if (el.dataset.limitExtra === '1' && e.target.checked && !e.target.disabled) {
                            const extras = el.querySelectorAll('input[name="role_priv"]:checked:not(:disabled)');
                            if (extras.length > 1) {
                                e.target.checked = false;
                                showLimitModal('Only one extra privilege can be added to an Administrator. Uncheck the other one first.');
                            }
                        }
                        refreshMeter(el);
                    }
                });
                el.addEventListener('click', e => {
                    const btn = e.target.closest('.rpp-bulk');
                    if (!btn || !el.contains(btn)) return;
                    e.preventDefault();
                    if (el.dataset.limitExtra === '1') return;
                    const on = btn.dataset.act === 'all';
                    el.querySelectorAll('input[name="role_priv"]:not(:disabled)').forEach(cb => {
                        // "Enable all" skips privileges only one Administrator may hold
                        cb.checked = on && !cb.dataset.single;
                    });
                    refreshMeter(el);
                });
            }
        }
    };

    // When the panel lives inside a side drawer (Create/Update Account), mirror
    // its visibility onto the drawer + modal layout + the "View privileges" toggle.
    function setSideOpen(side, open) {
        if (!side) return;
        const modal = side.closest('.modal');
        const toggleBtn = modal ? modal.querySelector('.rpp-toggle-btn') : null;
        side.hidden = !open;
        if (modal) modal.classList.toggle('has-side', !!open);
        if (toggleBtn) {
            const span = toggleBtn.querySelector('span');
            if (span) span.textContent = open ? 'Hide privileges' : 'View privileges';
        }
    }
    window.setPrivilegeSideOpen = setSideOpen;

    function syncEditSide(el, show) {
        const side = el.closest('.rpp-side');
        if (!side) return;
        const modal = side.closest('.modal');
        const toggleWrap = modal ? modal.querySelector('.rpp-toggle-wrap') : null;
        setSideOpen(side, show);
        if (toggleWrap) toggleWrap.hidden = !show;
    }

    // Collect selected privilege keys from a panel (safe when hidden).
    window.getRolePrivilegeSelection = function (target) {
        const el = typeof target === 'string' ? document.getElementById(target) : target;
        if (!el || el.hidden) return [];
        const keys = [];
        el.querySelectorAll('input[name="role_priv"]').forEach(cb => {
            if (cb.checked || cb.value === 'view_statistics') keys.push(cb.value);
        });
        DEFAULT_ADMIN_KEYS.forEach(function (k) {
            if (keys.indexOf(k) === -1) keys.push(k);
        });
        return Array.from(new Set(keys));
    };

    // Read-only privilege summary for the "View details" modal. Returns grouped
    // chips of granted privileges (all for super admin, selected for admin, none
    // for user). Empty string when there is nothing to show.
    window.renderPrivilegeSummary = function (role, keys) {
        const r = role === 'super_admin' ? 'super_admin' : (role === 'admin' ? 'admin' : 'user');
        if (r === 'user') return '';
        const isSA = r === 'super_admin';
        const granted = new Set(isSA ? ALL_KEYS : (Array.isArray(keys) ? keys : []));
        granted.add('view_statistics');
        const groupsHtml = PRIVILEGE_GROUPS.map(function (g) {
            const items = g.items.filter(function (it) { return granted.has(it.key); });
            if (!items.length) return '';
            const chips = items.map(function (it) {
                const label = (isSA && it.saLabel) ? it.saLabel : it.label;
                return '<span class="vd-priv-chip"><i class="fa-solid fa-check"></i>' + esc(label) + '</span>';
            }).join('');
            return '<div class="vd-priv-group"><p class="vd-priv-title"><i class="fa-solid ' + g.icon +
                '"></i> ' + esc(g.title) + '</p><div class="vd-priv-chips">' + chips + '</div></div>';
        }).join('');
        const note = isSA
            ? '<p class="vd-priv-note"><i class="fa-solid fa-lock"></i> Full system access — privileges cannot be removed.</p>'
            : '';
        return note + groupsHtml;
    };

    window.bindRolePrivilegePreview = function (selectId, previewId) {
        const sel = document.getElementById(selectId);
        const preview = document.getElementById(previewId);
        if (!sel || !preview) return;
        const sync = () => window.updateRolePrivilegePreview(sel.value, preview);
        if (sel.dataset.rppBound !== '1') {
            sel.dataset.rppBound = '1';
            sel.addEventListener('change', sync);
        }
        sync();
    };

    document.addEventListener('DOMContentLoaded', function () {
        if (document.getElementById('role') && document.getElementById('create-role-priv-preview')) {
            window.bindRolePrivilegePreview('role', 'create-role-priv-preview');
        }
        if (document.getElementById('e-role') && document.getElementById('edit-role-priv-preview')) {
            window.bindRolePrivilegePreview('e-role', 'edit-role-priv-preview');
        }
        // Close buttons + "View/Hide privileges" toggles for any side drawer.
        document.querySelectorAll('.rpp-side-close').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setSideOpen(btn.closest('.rpp-side'), false);
            });
        });
        document.querySelectorAll('.rpp-toggle-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                const modal = btn.closest('.modal');
                const side = modal ? modal.querySelector('.rpp-side') : null;
                setSideOpen(side, side ? side.hidden : true);
            });
        });
    });
})();

(function () {
    let confirmPwResolve = null;
    let confirmPwRequireReason = false;
    let confirmPwChooseRole = false;
    let confirmPwRequireConfirmId = false;
    let confirmPwExpectedId = '';
    let confirmPwSubmitLabelDefault = 'Confirm';
    let confirmPwTone = '';

    function confirmPwVerifyUrl() {
        return '../../php/verify_login_password.php';
    }

    const ROLE_HINTS = {
        super_admin: 'They take over as Super Administrator. Your account is auto-blocked after they log in.',
        admin: 'They return as an Administrator and can log in immediately.',
        user: 'They return as a User and can log in immediately.'
    };

    const ROLE_FIELD_HTML = `
          <div class="form-group" id="confirmRoleGroup" style="display:none">
            <label for="confirmRestoreRole">Restore as <span class="required">*</span></label>
            <select id="confirmRestoreRole">
              <option value="">Select role</option>
              <option value="super_admin">Super Administrator</option>
              <option value="admin">Administrator</option>
              <option value="user">User</option>
            </select>
            <p class="slim-hint" id="confirmRestoreRoleHint" style="margin:.35rem 0 0"></p>
            <div id="confirmRestoreRoleError" class="error-message"></div>
          </div>`;

    const ACCOUNT_SUMMARY_HTML = `<div id="confirmAccountSummary" class="confirm-acct-summary" style="display:none"></div>`;

    function roleLabel(role) {
        if (role === 'super_admin') return 'Super Administrator';
        if (role === 'admin') return 'Administrator';
        return 'User';
    }

    function roleBadgeHtml(role) {
        const map = { super_admin: 'badge-super', admin: 'badge-admin', user: 'badge-user' };
        const cls = map[role] || 'badge-user';
        const escFn = typeof esc === 'function' ? esc : function (s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        };
        return '<span class="badge ' + cls + '">' + escFn(roleLabel(role)) + '</span>';
    }

    function statusBadgeHtml(status) {
        const s = String(status || 'active').toLowerCase();
        const label = s === 'blocked' ? 'Blocked' : (s === 'inactive' ? 'Inactive' : 'Active');
        const cls = s === 'blocked' ? 'badge-blocked' : (s === 'inactive' ? 'badge-inactive' : 'badge-active');
        return '<span class="badge ' + cls + '">' + label + '</span>';
    }

    function fillAccountSummary(account) {
        const box = document.getElementById('confirmAccountSummary');
        if (!box) return;
        if (!account) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        const escFn = typeof esc === 'function' ? esc : function (s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        };
        const name = String(account.full_name || account.name ||
            [account.first_name, account.middle_name, account.last_name, account.suffix].filter(Boolean).join(' ') ||
            account.username || 'Account').trim();
        const idn = String(account.id_number || account.employee_id || account.id || '—');
        const role = account.role || 'user';
        const status = account.account_status || account.status || 'active';
        const parts = name.split(/\s+/).filter(Boolean);
        const initials = ((parts[0] || 'A').charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
        box.innerHTML =
            '<div class="cas-avatar">' + escFn(initials) + '</div>' +
            '<div>' +
            '<div class="cas-name">' + escFn(name) + '</div>' +
            '<div class="cas-meta">' +
            '<span class="cas-id">ID: ' + escFn(idn) + '</span>' +
            roleBadgeHtml(role) +
            statusBadgeHtml(status) +
            '</div></div>';
        box.style.display = '';
    }

    function ensureAccountSummaryField() {
        if (document.getElementById('confirmAccountSummary')) return;
        const hint = document.getElementById('confirmPwHint');
        if (!hint || !hint.parentNode) return;
        hint.insertAdjacentHTML('afterend', ACCOUNT_SUMMARY_HTML);
    }

    function ensureBlockWarningField() {
        if (document.getElementById('confirmBlockWarning')) return;
        const summary = document.getElementById('confirmAccountSummary');
        const anchor = summary || document.getElementById('confirmPwHint');
        if (!anchor || !anchor.parentNode) return;
        const html = `<div id="confirmBlockWarning" class="confirm-block-warning" role="note" aria-hidden="true">
            <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
            <span>This user will no longer be able to log in after being blocked.</span>
          </div>`;
        if (summary) summary.insertAdjacentHTML('afterend', html);
        else anchor.insertAdjacentHTML('afterend', html);
    }

    function setBlockWarningVisible(on, message) {
        const warn = document.getElementById('confirmBlockWarning');
        if (!warn) return;
        const span = warn.querySelector('span');
        if (span && message) span.textContent = message;
        else if (span && !message) {
            span.textContent = 'This user will no longer be able to log in after being blocked.';
        }
        warn.style.display = on ? 'flex' : 'none';
        warn.setAttribute('aria-hidden', on ? 'false' : 'true');
    }

    function ensureConfirmIdField() {
        if (document.getElementById('confirmIdGroup')) return;
        const pwGroup = document.getElementById('confirmLoginPassword')?.closest('.form-group');
        const reasonGroup = document.getElementById('confirmReasonGroup');
        const anchor = pwGroup || reasonGroup;
        if (!anchor || !anchor.parentNode) return;
        const html = `<div class="form-group" id="confirmIdGroup" style="display:none">
            <label for="confirmEmployeeId">Type the Employee ID to confirm <span class="required">*</span></label>
            <input type="text" id="confirmEmployeeId" autocomplete="off" aria-required="true" placeholder="e.g. 2026-0041">
            <div id="confirmEmployeeIdError" class="error-message"></div>
          </div>`;
        if (pwGroup) pwGroup.insertAdjacentHTML('afterend', html);
        else if (reasonGroup) reasonGroup.insertAdjacentHTML('afterend', html);
        else anchor.insertAdjacentHTML('beforebegin', html);
    }

    function syncBlockSubmitEnabled() {
        const submitBtn = document.getElementById('confirmPwSubmit');
        if (!submitBtn) return;
        const gatedTones = ['block', 'request_block', 'request_delete', 'delete'];
        const needsGate = gatedTones.indexOf(confirmPwTone) !== -1 && confirmPwRequireReason;
        if (!needsGate && !confirmPwRequireConfirmId) {
            submitBtn.disabled = false;
            return;
        }
        const reason = ((document.getElementById('confirmActionReason') || {}).value || '').trim();
        const password = ((document.getElementById('confirmLoginPassword') || {}).value || '').trim();
        const typedId = ((document.getElementById('confirmEmployeeId') || {}).value || '').trim();
        let ok = true;
        if (confirmPwRequireReason) ok = ok && reason.length >= 5 && password !== '';
        if (confirmPwRequireConfirmId) {
            ok = ok && typedId !== '' && password !== ''
                && typedId === String(confirmPwExpectedId || '');
        }
        if (!confirmPwRequireReason && confirmPwRequireConfirmId) {
            ok = typedId !== '' && password !== '' && typedId === String(confirmPwExpectedId || '');
        }
        submitBtn.disabled = !ok;
    }

    function ensureConfirmPasswordModal() {
        if (document.getElementById('confirmPasswordModal')) {
            ensureReasonField();
            ensureRoleField();
            ensureAccountSummaryField();
            ensureBlockWarningField();
            ensureConfirmIdField();
            return;
        }
        document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-overlay" id="confirmPasswordModal" style="z-index:2100">
        <div class="modal create-slim-modal">
          <h3 id="confirmPwTitle">Confirm Password</h3>
          <p class="slim-hint" id="confirmPwHint">Enter the same password you used to log in.</p>
          ${ACCOUNT_SUMMARY_HTML}
          <div id="confirmBlockWarning" class="confirm-block-warning" role="note" aria-hidden="true">
            <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
            <span>This user will no longer be able to log in after being blocked.</span>
          </div>
          ${ROLE_FIELD_HTML}
          <div class="form-group" id="confirmReasonGroup" style="display:none">
            <label for="confirmActionReason">Reason <span class="required">*</span></label>
            <textarea id="confirmActionReason" rows="3" maxlength="500" placeholder="Explain why you are doing this action..." aria-required="true"></textarea>
            <div id="confirmActionReasonError" class="error-message"></div>
          </div>
          <div class="form-group">
            <label for="confirmLoginPassword">Password <span class="required">*</span></label>
            <div class="input-container">
              <input type="password" id="confirmLoginPassword" autocomplete="current-password" aria-required="true">
              <i class="fa-solid fa-eye" id="toggleConfirmLoginPassword" title="Show or hide password" role="button" tabindex="0" aria-label="Show password"></i>
            </div>
            <div id="confirmLoginPasswordError" class="error-message"></div>
          </div>
          <div class="action-btns" style="margin-top:1rem">
            <button type="button" class="btn btn-outline" id="confirmPwCancel">Cancel</button>
            <button type="button" class="btn btn-success" id="confirmPwSubmit">Confirm</button>
          </div>
        </div>
      </div>`);
        bindConfirmPasswordModal();
    }

    function ensureReasonField() {
        if (document.getElementById('confirmReasonGroup')) return;
        const hint = document.getElementById('confirmPwHint');
        if (!hint || !hint.parentNode) return;
        hint.insertAdjacentHTML('afterend', `
          <div class="form-group" id="confirmReasonGroup" style="display:none">
            <label for="confirmActionReason">Reason <span class="required">*</span></label>
            <textarea id="confirmActionReason" rows="3" maxlength="500" placeholder="Explain why you are doing this action..."></textarea>
            <div id="confirmActionReasonError" class="error-message"></div>
          </div>`);
    }

    function ensureRoleField() {
        if (document.getElementById('confirmRoleGroup')) return;
        const hint = document.getElementById('confirmPwHint');
        if (!hint || !hint.parentNode) return;
        hint.insertAdjacentHTML('afterend', ROLE_FIELD_HTML);
    }

    function syncRestoreRoleHint() {
        const sel = document.getElementById('confirmRestoreRole');
        const hint = document.getElementById('confirmRestoreRoleHint');
        if (!hint) return;
        hint.textContent = ROLE_HINTS[(sel && sel.value) || ''] || '';
    }

    function bindConfirmPasswordToggle() {
        const toggle = document.getElementById('toggleConfirmLoginPassword');
        const input = document.getElementById('confirmLoginPassword');
        if (!toggle || !input || toggle.dataset.bound === '1') return;
        toggle.dataset.bound = '1';
        toggle.addEventListener('click', function (e) {
            e.preventDefault();
            const hide = input.type === 'text';
            input.type = hide ? 'password' : 'text';
            if (toggle.tagName === 'BUTTON') {
                toggle.textContent = hide ? 'Show' : 'Hide';
            } else {
                toggle.classList.toggle('fa-eye', hide);
                toggle.classList.toggle('fa-eye-slash', !hide);
                toggle.setAttribute('aria-label', hide ? 'Show password' : 'Hide password');
            }
        });
    }

    function bindConfirmPasswordModal() {
        ensureReasonField();
        ensureRoleField();
        ensureAccountSummaryField();
        ensureBlockWarningField();
        ensureConfirmIdField();
        bindConfirmPasswordToggle();
        const overlay = document.getElementById('confirmPasswordModal');
        if (overlay) overlay.style.zIndex = '2100';
        if (overlay && overlay.dataset.bound === '1') return;
        if (overlay) overlay.dataset.bound = '1';
        document.getElementById('confirmPwSubmit')?.addEventListener('click', submitConfirmPassword);
        document.getElementById('confirmPwCancel')?.addEventListener('click', function () {
            closeConfirmPasswordModal('');
        });
        document.getElementById('confirmLoginPassword')?.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                if ((confirmPwTone === 'block' || confirmPwTone === 'request_block' || confirmPwTone === 'request_delete') && document.getElementById('confirmPwSubmit')?.disabled) return;
                submitConfirmPassword();
            }
        });
        document.getElementById('confirmLoginPassword')?.addEventListener('input', function () {
            this.classList.remove('input-error');
            const err = document.getElementById('confirmLoginPasswordError');
            if (err) err.textContent = '';
            syncBlockSubmitEnabled();
        });
        document.getElementById('confirmActionReason')?.addEventListener('input', function () {
            this.classList.remove('input-error');
            const err = document.getElementById('confirmActionReasonError');
            if (err) err.textContent = '';
            syncBlockSubmitEnabled();
        });
        document.getElementById('confirmEmployeeId')?.addEventListener('input', function () {
            this.classList.remove('input-error');
            const err = document.getElementById('confirmEmployeeIdError');
            if (err) err.textContent = '';
            syncBlockSubmitEnabled();
        });
        const roleSel = document.getElementById('confirmRestoreRole');
        if (roleSel && roleSel.dataset.bound !== '1') {
            roleSel.dataset.bound = '1';
            roleSel.addEventListener('change', function () {
                this.classList.remove('input-error');
                const err = document.getElementById('confirmRestoreRoleError');
                if (err) err.textContent = '';
                syncRestoreRoleHint();
            });
        }
        if (overlay) {
            overlay.addEventListener('click', function (e) {
                if (e.target === overlay) closeConfirmPasswordModal('');
            });
        }
    }

    function closeConfirmPasswordModal(result) {
        const input = document.getElementById('confirmLoginPassword');
        const err = document.getElementById('confirmLoginPasswordError');
        const reason = document.getElementById('confirmActionReason');
        const reasonErr = document.getElementById('confirmActionReasonError');
        const reasonGroup = document.getElementById('confirmReasonGroup');
        const roleGroup = document.getElementById('confirmRoleGroup');
        const roleSel = document.getElementById('confirmRestoreRole');
        const roleErr = document.getElementById('confirmRestoreRoleError');
        const roleHint = document.getElementById('confirmRestoreRoleHint');
        const toggle = document.getElementById('toggleConfirmLoginPassword');
        const submitBtn = document.getElementById('confirmPwSubmit');
        const overlay = document.getElementById('confirmPasswordModal');
        fillAccountSummary(null);
        setBlockWarningVisible(false);
        if (overlay) overlay.classList.remove('is-block-action');
        confirmPwTone = '';
        if (input) {
            input.value = '';
            input.type = 'password';
            input.classList.remove('input-error');
        }
        if (err) err.textContent = '';
        if (reason) {
            reason.value = '';
            reason.classList.remove('input-error');
        }
        if (reasonErr) reasonErr.textContent = '';
        if (reasonGroup) reasonGroup.style.display = 'none';
        if (roleGroup) roleGroup.style.display = 'none';
        if (roleSel) {
            roleSel.value = '';
            roleSel.classList.remove('input-error');
        }
        if (roleErr) roleErr.textContent = '';
        if (roleHint) roleHint.textContent = '';
        confirmPwRequireReason = false;
        confirmPwChooseRole = false;
        confirmPwRequireConfirmId = false;
        confirmPwExpectedId = '';
        const idGroup = document.getElementById('confirmIdGroup');
        const idEl = document.getElementById('confirmEmployeeId');
        const idErr = document.getElementById('confirmEmployeeIdError');
        if (idGroup) idGroup.style.display = 'none';
        if (idEl) {
            idEl.value = '';
            idEl.classList.remove('input-error');
        }
        if (idErr) idErr.textContent = '';
        if (submitBtn) {
            submitBtn.textContent = confirmPwSubmitLabelDefault;
            submitBtn.classList.remove('btn-block-act', 'btn-unblock-act');
            submitBtn.classList.add('btn-success');
            submitBtn.disabled = false;
        }
        if (toggle) {
            if (toggle.tagName === 'BUTTON') toggle.textContent = 'Show';
            toggle.classList.add('fa-eye');
            toggle.classList.remove('fa-eye-slash');
            toggle.setAttribute('aria-label', 'Show password');
            toggle.setAttribute('title', 'Show password');
        }
        if (typeof closeModal === 'function') closeModal('confirmPasswordModal');
        const resolve = confirmPwResolve;
        confirmPwResolve = null;
        if (resolve) resolve(result);
    }

async function submitConfirmPassword() {
        if (confirmPwTone === 'block' || confirmPwTone === 'request_block' || confirmPwTone === 'request_delete') {
            syncBlockSubmitEnabled();
            const submitBtn = document.getElementById('confirmPwSubmit');
            if (submitBtn && submitBtn.disabled) return;
        }
        const input = document.getElementById('confirmLoginPassword');
        const err = document.getElementById('confirmLoginPasswordError');
        const reasonEl = document.getElementById('confirmActionReason');
        const reasonErr = document.getElementById('confirmActionReasonError');
        const roleSel = document.getElementById('confirmRestoreRole');
        const roleErr = document.getElementById('confirmRestoreRoleError');
        const idEl = document.getElementById('confirmEmployeeId');
        const idErr = document.getElementById('confirmEmployeeIdError');
        const pw = (input && input.value) || '';
        const reason = ((reasonEl && reasonEl.value) || '').trim();
        const role = ((roleSel && roleSel.value) || '').trim();
        const typedId = ((idEl && idEl.value) || '').trim();

        if (confirmPwChooseRole) {
            if (!role || (role !== 'super_admin' && role !== 'admin' && role !== 'user')) {
                if (roleErr) roleErr.textContent = 'Select Super Administrator, Administrator, or User.';
                if (roleSel) roleSel.classList.add('input-error');
                return;
            }
        }

        if (confirmPwRequireReason) {
            if (reason === '') {
                if (reasonErr) reasonErr.textContent = 'Reason is required.';
                if (reasonEl) reasonEl.classList.add('input-error');
                return;
            }
            if (reason.length < 5) {
                if (reasonErr) reasonErr.textContent = 'Please enter a clearer reason (at least 5 characters).';
                if (reasonEl) reasonEl.classList.add('input-error');
                return;
            }
        }

        if (confirmPwRequireConfirmId) {
            if (typedId === '' || typedId !== String(confirmPwExpectedId || '')) {
                if (idErr) idErr.textContent = 'Type the Employee ID exactly to confirm (' + (confirmPwExpectedId || '') + ').';
                if (idEl) idEl.classList.add('input-error');
                return;
            }
        }

        if (pw.trim() === '') {
            if (err) err.textContent = 'Password is required. Enter the same password you used to log in.';
            if (input) input.classList.add('input-error');
            return;
        }
        const fd = new FormData();
        fd.append('confirm_password', pw);
        let d = null;
        try {
            d = await fetch(confirmPwVerifyUrl(), {
                method: 'POST',
                body: fd,
                credentials: 'same-origin'
            }).then(function (r) { return r.json(); });
        } catch (e) {
            d = null;
        }
        if (!d || d.status !== 'success') {
            if (err) err.textContent = (d && d.message) || 'Password is incorrect. Enter the same password you used to log in.';
            if (input) input.classList.add('input-error');
            return;
        }
        if (confirmPwRequireReason || confirmPwRequireConfirmId) {
            closeConfirmPasswordModal({ password: pw, reason: reason, confirm_id: typedId });
        } else if (confirmPwChooseRole) {
            closeConfirmPasswordModal({ password: pw, role: role });
        } else {
            closeConfirmPasswordModal(pw);
        }
    }

    /**
     * @param {string} title
     * @param {string} hint
     * @param {{ requireReason?: boolean, reasonPlaceholder?: string, chooseRole?: boolean, account?: object, confirmLabel?: string, confirmTone?: string }=} options
     * @returns {Promise<string|{password:string,reason?:string,role?:string}>}
     */
    window.askLoginPassword = function (title, hint, options) {
        ensureConfirmPasswordModal();
        bindConfirmPasswordModal();
        options = options || {};
        confirmPwRequireReason = !!options.requireReason;
        confirmPwChooseRole = !!options.chooseRole;
        confirmPwRequireConfirmId = !!options.requireConfirmId;
        confirmPwExpectedId = String(options.expectedConfirmId || '');
        confirmPwTone = options.confirmTone || '';
        const titleEl = document.getElementById('confirmPwTitle');
        const hintEl = document.getElementById('confirmPwHint');
        const input = document.getElementById('confirmLoginPassword');
        const err = document.getElementById('confirmLoginPasswordError');
        const reasonGroup = document.getElementById('confirmReasonGroup');
        const reasonEl = document.getElementById('confirmActionReason');
        const reasonErr = document.getElementById('confirmActionReasonError');
        const roleGroup = document.getElementById('confirmRoleGroup');
        const roleSel = document.getElementById('confirmRestoreRole');
        const roleErr = document.getElementById('confirmRestoreRoleError');
        const idGroup = document.getElementById('confirmIdGroup');
        const idEl = document.getElementById('confirmEmployeeId');
        const idErr = document.getElementById('confirmEmployeeIdError');
        const submitBtn = document.getElementById('confirmPwSubmit');
        const overlay = document.getElementById('confirmPasswordModal');
        if (titleEl) titleEl.textContent = title || 'Confirm Password';
        if (hintEl) hintEl.textContent = hint || 'Enter the same password you used to log in.';
        if (err) err.textContent = '';
        if (reasonErr) reasonErr.textContent = '';
        if (roleErr) roleErr.textContent = '';
        if (idErr) idErr.textContent = '';
        fillAccountSummary(options.account || null);
        if (overlay) {
            overlay.classList.toggle('is-block-action',
                confirmPwTone === 'block' || confirmPwTone === 'request_block' || confirmPwTone === 'request_delete');
        }
        const warnMsg = options.warningText
            || (confirmPwTone === 'request_block'
                ? 'This request needs Super Administrator approval before the account is blocked.'
                : (confirmPwTone === 'request_delete'
                    ? 'Deleting is permanent once approved. This request needs Super Administrator approval.'
                    : ''));
        setBlockWarningVisible(
            (confirmPwTone === 'block' || confirmPwTone === 'request_block' || confirmPwTone === 'request_delete') && !!options.account,
            warnMsg || undefined
        );
        if (input) {
            input.value = '';
            input.type = 'password';
            input.classList.remove('input-error');
        }
        if (reasonEl) {
            reasonEl.value = '';
            reasonEl.classList.remove('input-error');
            reasonEl.placeholder = options.reasonPlaceholder || 'Explain why you are doing this action...';
        }
        if (reasonGroup) {
            reasonGroup.style.display = confirmPwRequireReason ? '' : 'none';
        }
        if (idEl) {
            idEl.value = '';
            idEl.classList.remove('input-error');
            idEl.placeholder = options.confirmIdPlaceholder || ('e.g. ' + (confirmPwExpectedId || '2026-0041'));
        }
        if (idGroup) {
            idGroup.style.display = confirmPwRequireConfirmId ? '' : 'none';
        }
        if (roleSel) {
            roleSel.value = '';
            roleSel.classList.remove('input-error');
        }
        if (roleGroup) {
            roleGroup.style.display = confirmPwChooseRole ? '' : 'none';
        }
        if (submitBtn) {
            submitBtn.textContent = options.confirmLabel || confirmPwSubmitLabelDefault;
            submitBtn.classList.remove('btn-block-act', 'btn-unblock-act');
            if (options.confirmTone === 'block' || options.confirmTone === 'request_block' || options.confirmTone === 'request_delete') {
                submitBtn.classList.add('btn-block-act');
            }
            if (options.confirmTone === 'unblock' || options.confirmTone === 'request_unblock') submitBtn.classList.add('btn-unblock-act');
            submitBtn.disabled = false;
        }
        syncBlockSubmitEnabled();
        syncRestoreRoleHint();
        const toggle = document.getElementById('toggleConfirmLoginPassword');
        if (toggle) {
            toggle.classList.add('fa-eye');
            toggle.classList.remove('fa-eye-slash');
            toggle.setAttribute('aria-label', 'Show password');
            toggle.setAttribute('title', 'Show password');
        }
        if (typeof openModal === 'function') openModal('confirmPasswordModal');
        setTimeout(function () {
            if (confirmPwChooseRole && roleSel) roleSel.focus();
            else if (confirmPwRequireReason && reasonEl) reasonEl.focus();
            else if (input) input.focus();
        }, 50);
        return new Promise(function (resolve) {
            confirmPwResolve = resolve;
        });
    };

    /**
     * One-step Block/Unblock/Delete confirmation: account info + reason + password (+ optional ID).
     */
    window.askAccountStatusAction = function (options) {
        options = options || {};
        return window.askLoginPassword(
            options.title || 'Confirm',
            options.hint || 'Review the account, enter a reason, then confirm with your password.',
            {
                requireReason: true,
                reasonPlaceholder: options.reasonPlaceholder || 'Explain why you are doing this action...',
                account: options.account || null,
                confirmLabel: options.confirmLabel || 'Confirm',
                confirmTone: options.confirmTone || '',
                warningText: options.warningText || '',
                requireConfirmId: !!options.requireConfirmId,
                expectedConfirmId: options.expectedConfirmId || '',
                confirmIdPlaceholder: options.confirmIdPlaceholder || ''
            }
        ).then(function (result) {
            if (!result) return null;
            if (typeof result === 'string') {
                return { password: result, reason: '', confirm_id: '' };
            }
            return result;
        });
    };

    window.closeConfirmPasswordModal = closeConfirmPasswordModal;

    let actionDetailsResolve = null;

    function ensureActionDetailsModal() {
        if (document.getElementById('actionDetailsModal')) return;
        document.body.insertAdjacentHTML('beforeend', `
      <div class="modal-overlay" id="actionDetailsModal" style="z-index:2090">
        <div class="modal create-slim-modal">
          <h3 id="actionDetailsTitle">Confirm</h3>
          <p id="actionDetailsHint" class="slim-hint">Please complete the required details.</p>
          <div class="form-group" id="actionDetailsFileGroup" style="display:none">
            <label for="actionDetailsFile">Attach file <span class="required">*</span></label>
            <input type="file" id="actionDetailsFile" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.txt">
            <p class="slim-hint" style="margin:.35rem 0 0">PDF, image, Word, or TXT. Max 5 MB.</p>
            <div id="actionDetailsFileError" class="error-message"></div>
          </div>
          <div class="form-group">
            <label for="actionDetailsReason">Reason <span class="required">*</span></label>
            <textarea id="actionDetailsReason" rows="3" maxlength="500" placeholder="Explain why you are doing this action..."></textarea>
            <div id="actionDetailsReasonError" class="error-message"></div>
          </div>
          <div class="action-btns" style="margin-top:1rem">
            <button type="button" class="btn btn-primary" id="actionDetailsContinue">Continue</button>
            <button type="button" class="btn btn-outline" id="actionDetailsCancel">Cancel</button>
          </div>
        </div>
      </div>`);
        bindActionDetailsModal();
    }

    function closeActionDetailsModal(result) {
        const fileEl = document.getElementById('actionDetailsFile');
        const reasonEl = document.getElementById('actionDetailsReason');
        const fileErr = document.getElementById('actionDetailsFileError');
        const reasonErr = document.getElementById('actionDetailsReasonError');
        if (fileEl) {
            fileEl.value = '';
            fileEl.classList.remove('input-error');
        }
        if (reasonEl) {
            reasonEl.value = '';
            reasonEl.classList.remove('input-error');
        }
        if (fileErr) fileErr.textContent = '';
        if (reasonErr) reasonErr.textContent = '';
        if (typeof closeModal === 'function') closeModal('actionDetailsModal');
        const resolve = actionDetailsResolve;
        actionDetailsResolve = null;
        if (resolve) resolve(result || null);
    }

    function bindActionDetailsModal() {
        const overlay = document.getElementById('actionDetailsModal');
        if (!overlay || overlay.dataset.bound === '1') return;
        overlay.dataset.bound = '1';
        document.getElementById('actionDetailsContinue')?.addEventListener('click', function () {
            const requireFile = overlay.dataset.requireFile === '1';
            const fileEl = document.getElementById('actionDetailsFile');
            const reasonEl = document.getElementById('actionDetailsReason');
            const fileErr = document.getElementById('actionDetailsFileError');
            const reasonErr = document.getElementById('actionDetailsReasonError');
            const reason = ((reasonEl && reasonEl.value) || '').trim();
            const file = fileEl && fileEl.files && fileEl.files[0] ? fileEl.files[0] : null;
            if (fileErr) fileErr.textContent = '';
            if (reasonErr) reasonErr.textContent = '';
            if (fileEl) fileEl.classList.remove('input-error');
            if (reasonEl) reasonEl.classList.remove('input-error');
            if (requireFile && !file) {
                if (fileErr) fileErr.textContent = 'Please attach a file.';
                if (fileEl) fileEl.classList.add('input-error');
                return;
            }
            if (file && file.size > 5 * 1024 * 1024) {
                if (fileErr) fileErr.textContent = 'Attached file must be 5 MB or smaller.';
                if (fileEl) fileEl.classList.add('input-error');
                return;
            }
            if (reason === '') {
                if (reasonErr) reasonErr.textContent = 'Reason is required.';
                if (reasonEl) reasonEl.classList.add('input-error');
                return;
            }
            if (reason.length < 5) {
                if (reasonErr) reasonErr.textContent = 'Please enter a clearer reason (at least 5 characters).';
                if (reasonEl) reasonEl.classList.add('input-error');
                return;
            }
            const payload = { reason: reason, file: file };
            const resolve = actionDetailsResolve;
            actionDetailsResolve = null;
            if (fileEl) {
                fileEl.value = '';
                fileEl.classList.remove('input-error');
            }
            if (reasonEl) {
                reasonEl.value = '';
                reasonEl.classList.remove('input-error');
            }
            if (typeof closeModal === 'function') closeModal('actionDetailsModal');
            if (resolve) resolve(payload);
        });
        document.getElementById('actionDetailsCancel')?.addEventListener('click', function () {
            closeActionDetailsModal(null);
        });
        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) closeActionDetailsModal(null);
        });
        document.getElementById('actionDetailsReason')?.addEventListener('input', function () {
            this.classList.remove('input-error');
            const err = document.getElementById('actionDetailsReasonError');
            if (err) err.textContent = '';
        });
        document.getElementById('actionDetailsFile')?.addEventListener('change', function () {
            this.classList.remove('input-error');
            const err = document.getElementById('actionDetailsFileError');
            if (err) err.textContent = '';
        });
    }

    /**
     * @param {{ title?: string, hint?: string, requireFile?: boolean, reasonPlaceholder?: string }=} options
     * @returns {Promise<{reason:string,file:File|null}|null>}
     */
    window.askActionDetails = function (options) {
        ensureActionDetailsModal();
        bindActionDetailsModal();
        options = options || {};
        const overlay = document.getElementById('actionDetailsModal');
        const titleEl = document.getElementById('actionDetailsTitle');
        const hintEl = document.getElementById('actionDetailsHint');
        const fileGroup = document.getElementById('actionDetailsFileGroup');
        const reasonEl = document.getElementById('actionDetailsReason');
        if (overlay) overlay.dataset.requireFile = options.requireFile ? '1' : '0';
        if (titleEl) titleEl.textContent = options.title || 'Confirm';
        if (hintEl) hintEl.textContent = options.hint || 'Please complete the required details.';
        if (fileGroup) fileGroup.style.display = options.requireFile ? '' : 'none';
        if (reasonEl) reasonEl.placeholder = options.reasonPlaceholder || 'Explain why you are doing this action...';
        if (typeof openModal === 'function') openModal('actionDetailsModal');
        setTimeout(function () {
            if (options.requireFile) {
                const fileEl = document.getElementById('actionDetailsFile');
                if (fileEl) fileEl.focus();
            } else if (reasonEl) reasonEl.focus();
        }, 50);
        return new Promise(function (resolve) {
            actionDetailsResolve = resolve;
        });
    };

    document.addEventListener('DOMContentLoaded', function () {
        if (document.getElementById('confirmPasswordModal')) bindConfirmPasswordModal();
        bindActionDetailsModal();
    });
})();

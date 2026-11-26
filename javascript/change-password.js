let passwordExists = false;
let uniqueCheckToken = 0;

function checkPasswordStrength(password) {
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
    const length = password.length;

    if (length < 8 || [hasLower, hasUpper, hasNumber, hasSpecial].filter(Boolean).length <= 1) {
        return { strength: 'weak', color: '#dc3545', message: 'Weak' };
    }
    if (length >= 8 && length < 12 && (hasLower || hasUpper) && hasNumber && !hasSpecial) {
        return { strength: 'medium', color: '#fd7e14', message: 'Medium' };
    }
    if (length >= 8 && hasLower && hasUpper && hasNumber && hasSpecial) {
        return { strength: 'strong', color: '#28a745', message: 'Strong' };
    }
    if (length >= 8 && [hasLower, hasUpper, hasNumber, hasSpecial].filter(Boolean).length >= 2) {
        return { strength: 'medium', color: '#fd7e14', message: 'Medium' };
    }
    return { strength: 'weak', color: '#dc3545', message: 'Weak' };
}

function setError(input, errorEl, message) {
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.remove('is-success');
        errorEl.style.color = '';
        errorEl.style.fontWeight = '700';
    }
    if (input) {
        input.classList.add('input-error');
        input.classList.remove('input-success');
        input.style.borderColor = '#e11d48';
        input.style.backgroundColor = '';
    }
}

function setSuccess(input, errorEl, message) {
    if (errorEl) {
        errorEl.textContent = message || '';
        errorEl.classList.toggle('is-success', !!message);
        errorEl.style.color = '';
        errorEl.style.fontWeight = message ? '700' : '';
        if (!message) errorEl.classList.remove('is-success');
    }
    if (input) {
        input.classList.remove('input-error');
        input.classList.add('input-success');
        input.style.borderColor = '#0f766e';
        input.style.backgroundColor = '#ecfdf5';
    }
}

function clearStrength() {
    const strength = document.getElementById('passwordStrength');
    if (!strength) return;
    strength.textContent = '';
    strength.style.color = '';
}

function showStrength(password) {
    const input = document.getElementById('new_password');
    const error = document.getElementById('passwordError');
    const strength = document.getElementById('passwordStrength');
    const result = checkPasswordStrength(password);
    if (error) error.textContent = '';
    if (strength) {
        strength.textContent = result.message;
        strength.style.color = result.color;
        strength.style.fontWeight = '700';
    }
    if (input) {
        input.style.borderColor = result.color;
        input.classList.remove('input-error');
        if (result.strength === 'strong') {
            input.classList.add('input-success');
        } else {
            input.classList.remove('input-success');
        }
    }
    return result.strength === 'strong';
}

let uniqueCheckTimer = 0;

function localPasswordState() {
    const input = document.getElementById('new_password');
    const value = input ? input.value : '';
    const min = 8;
    const max = 20;

    if (value.length > 0 && value[0] === ' ') {
        return { ok: false, message: 'Spaces are not allowed in the password.' };
    }
    if (value.length === 0 || value.trim() === '') {
        return { ok: false, message: 'Password is required.', empty: true };
    }
    if (/\s/.test(value)) {
        return { ok: false, message: 'Spaces are not allowed in password.' };
    }
    if (value.length < min) {
        return { ok: false, message: 'Minimum ' + min + ' characters required.' };
    }
    if (value.length > max) {
        input.value = value.substring(0, max);
        return { ok: true, value: input.value };
    }
    return { ok: true, value: value };
}

function passwordMeetsRegisterPolicy(value) {
    return /[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
}

function passwordIssues(value) {
    const issues = [];
    if (!value) return ['Enter your new password.'];
    if (value.length < 8) issues.push('Use at least 8 characters.');
    if (value.length > 20) issues.push('Use no more than 20 characters.');
    if (!/[A-Z]/.test(value)) issues.push('Add an uppercase letter (A-Z).');
    if (!/[a-z]/.test(value)) issues.push('Add a lowercase letter (a-z).');
    if (!/\d/.test(value)) issues.push('Add a number (0-9).');
    if (!/[^A-Za-z0-9]/.test(value)) issues.push('Add a special character (e.g. ! @ # $).');
    return issues;
}

function validateNewPassword(fromSubmit) {
    const input = document.getElementById('new_password');
    const error = document.getElementById('passwordError');
    if (!input) return false;

    const state = localPasswordState();
    const touched = fromSubmit || input.classList.contains('touched') || input.dataset.wasTouched === 'true';

    if (uniqueCheckTimer) {
        clearTimeout(uniqueCheckTimer);
        uniqueCheckTimer = 0;
    }

    if (state.empty && !touched) {
        if (error) error.textContent = '';
        input.classList.remove('input-error', 'input-success');
        clearStrength();
        passwordExists = false;
        return false;
    }

    if (!state.ok) {
        setError(input, error, state.message);
        clearStrength();
        passwordExists = true;
        return false;
    }

    passwordExists = false;
    showStrength(state.value);

    if (!passwordMeetsRegisterPolicy(state.value)) {
        // The checklist below the field shows exactly which rules are missing
        if (fromSubmit) {
            input.classList.add('input-error');
            input.style.borderColor = '#e11d48';
        }
        return false;
    }

    return true;
}

function updateChecklist(value) {
    const list = document.getElementById('pwChecklist');
    if (!list) return;
    list.classList.toggle('show', value.length > 0);
    const rules = {
        length: value.length >= 8 && value.length <= 20,
        upper: /[A-Z]/.test(value),
        lower: /[a-z]/.test(value),
        number: /\d/.test(value),
        special: /[^A-Za-z0-9\s]/.test(value)
    };
    list.querySelectorAll('li').forEach(function (li) {
        li.classList.toggle('ok', !!rules[li.dataset.rule]);
    });
}

function checkPasswordUnique(password) {
    const input = document.getElementById('new_password');
    const error = document.getElementById('passwordError');
    const token = ++uniqueCheckToken;

    fetch('../php/check_user.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'password=' + encodeURIComponent(password)
    })
        .then(function (res) { return res.json(); })
        .then(function (data) {
            if (token !== uniqueCheckToken) return;
            if (input.value.trim() !== password) return;

            const again = localPasswordState();
            if (!again.ok) return;

            if (data.status === 'password_exists') {
                setError(input, error, data.message || 'Password already exists!');
                clearStrength();
                passwordExists = true;
                return;
            }

            passwordExists = false;
            showStrength(password);
        })
        .catch(function () {
            if (token !== uniqueCheckToken) return;
            passwordExists = false;
            showStrength(password);
        });
}

function passwordIsReady() {
    const state = localPasswordState();
    return state.ok && !passwordExists;
}

function validateConfirmPassword(fromSubmit) {
    const passwordInput = document.getElementById('new_password');
    const input = document.getElementById('confirm_password');
    const error = document.getElementById('confirmPasswordError');
    if (!input) return false;

    const password = passwordInput ? passwordInput.value : '';
    const confirmRaw = input.value;
    const wasTouched = fromSubmit || input.classList.contains('touched') || input.dataset.wasTouched === 'true';

    if ((confirmRaw.length === 0 || confirmRaw.trim() === '') && wasTouched) {
        setError(input, error, 'Confirm password is required.');
        return false;
    }

    if (confirmRaw.length === 0 || confirmRaw.trim() === '') {
        if (error) {
            error.textContent = '';
            error.classList.remove('is-success');
        }
        input.classList.remove('input-error', 'input-success');
        input.style.borderColor = '';
        input.style.backgroundColor = '';
        return !fromSubmit;
    }

    if (confirmRaw[0] === ' ') {
        setError(input, error, 'Spaces are not allowed at the beginning.');
        return false;
    }

    if (/\s/.test(confirmRaw)) {
        setError(input, error, 'Spaces are not allowed in password.');
        return false;
    }

    if (password !== confirmRaw) {
        setError(input, error, 'Passwords do not match!');
        return false;
    }

    setSuccess(input, error, 'Passwords match!');
    return true;
}

function maskAccountText(value) {
    const text = String(value || '').trim();
    if (!text) return '********';
    if (text.length <= 4) {
        return text.charAt(0) + '***' + (text.length > 1 ? text.slice(-1) : '');
    }
    return text.slice(0, 2) + '***' + text.slice(-2);
}

function bindMaskedReveal(span, toggle, getValue) {
    let visible = false;
    function render() {
        const value = String(getValue() || '').trim();
        if (!span) return;
        if (!value) {
            span.textContent = '********';
        } else {
            span.textContent = visible ? value : maskAccountText(value);
        }
        if (!toggle) return;
        const icon = toggle.querySelector('i');
        if (icon) {
            icon.classList.toggle('fa-eye', !visible);
            icon.classList.toggle('fa-eye-slash', visible);
        }
        toggle.setAttribute('aria-label', visible ? 'Hide' : 'Show');
        toggle.setAttribute('title', visible ? 'Hide' : 'Show');
    }
    if (toggle && toggle.dataset.bound !== '1') {
        toggle.dataset.bound = '1';
        toggle.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            visible = !visible;
            render();
        });
    }
    return render;
}

function bindPasswordToggle(toggleId, inputId) {
    const toggle = document.getElementById(toggleId);
    const input = document.getElementById(inputId);
    if (!toggle || !input || toggle.dataset.bound === '1') return;
    toggle.dataset.bound = '1';
    toggle.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        const hide = input.type === 'text';
        input.type = hide ? 'password' : 'text';
        toggle.classList.toggle('fa-eye', hide);
        toggle.classList.toggle('fa-eye-slash', !hide);
    });
}

document.addEventListener('DOMContentLoaded', function () {
    const idDisplay = document.getElementById('idDisplay');
    const usernameDisplay = document.getElementById('usernameDisplay');
    let realId = '';
    let realUsername = '';
    const renderId = bindMaskedReveal(idDisplay, document.getElementById('toggleIdNumber'), function () {
        return realId;
    });
    const renderUsername = bindMaskedReveal(usernameDisplay, document.getElementById('toggleUsername'), function () {
        return realUsername;
    });
    const form = document.getElementById('changePasswordForm');
    const messageDiv = document.getElementById('message');
    const passwordInput = document.getElementById('new_password');
    const confirmInput = document.getElementById('confirm_password');
    const submitBtn = form.querySelector('button[type="submit"]');

    const params = new URLSearchParams(window.location.search);
    const accountId = params.get('id') || localStorage.getItem('forgotPasswordID') || localStorage.getItem('currentUserID') || '';
    realId = accountId;
    renderId();
    renderUsername();
    if (accountId) {
        fetch('../php/get-user-data.php?id=' + encodeURIComponent(accountId))
            .then(function (r) { return r.json(); })
            .then(function (d) {
                realUsername = (d && d.status === 'success' && d.user && d.user.username) || '';
                renderUsername();
            })
            .catch(function () {});
    }

    bindPasswordToggle('toggleNewPassword', 'new_password');
    bindPasswordToggle('toggleConfirmPassword', 'confirm_password');

    function markTouched(el) {
        el.classList.add('touched');
        el.dataset.wasTouched = 'true';
    }

    function formIsValid() {
        return passwordIssues(passwordInput.value).length === 0 &&
            !/\s/.test(passwordInput.value) &&
            confirmInput.value === passwordInput.value;
    }

    function refreshForm() {
        clearMessage();
        updateChecklist(passwordInput.value);
        submitBtn.disabled = !formIsValid();
    }

    function clearMessage() {
        messageDiv.textContent = '';
        messageDiv.className = 'message';
        messageDiv.style.display = '';
    }

    submitBtn.disabled = true;

    passwordInput.addEventListener('input', function () {
        markTouched(passwordInput);
        validateNewPassword(false);
        if (confirmInput.classList.contains('touched') || confirmInput.value !== '') {
            validateConfirmPassword(false);
        }
        refreshForm();
    });
    passwordInput.addEventListener('blur', function () {
        // Don't flag an untouched, empty field just because focus moved away (e.g. clicking the eye icon)
        if (passwordInput.value === '') return;
        markTouched(passwordInput);
        validateNewPassword(false);
    });

    confirmInput.addEventListener('focus', function () {
        markTouched(confirmInput);
    });
    confirmInput.addEventListener('input', function () {
        markTouched(confirmInput);
        validateConfirmPassword(false);
        refreshForm();
    });
    confirmInput.addEventListener('blur', function () {
        if (confirmInput.value === '') return;
        markTouched(confirmInput);
        validateConfirmPassword(false);
    });

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        markTouched(passwordInput);
        markTouched(confirmInput);

        validateNewPassword(true);
        const isConfirmValid = validateConfirmPassword(true);
        const state = localPasswordState();
        if (!state.ok || passwordIssues(passwordInput.value).length || !isConfirmValid || passwordExists) {
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Changing Password...';

        fetch(form.action, { method: 'POST', body: new FormData(form) })
            .then(function (response) {
                return response.json();
            })
            .then(function (data) {
                if (!data) return;
                if (data.success || (data.redirect && data.status !== 'error')) {
                    showMessage(data.message || 'Password changed.', 'success');
                    if (data.redirect) {
                        setTimeout(function () {
                            window.location.replace(data.redirect);
                        }, 1500);
                    }
                    return;
                }
                showMessage(data.message || 'Could not update password.', 'error');
                submitBtn.disabled = false;
                submitBtn.textContent = 'Change Password';
            })
            .catch(function () {
                showMessage('Could not update password. Please try again.', 'error');
                submitBtn.disabled = false;
                submitBtn.textContent = 'Change Password';
            });
    });

    function showMessage(message, type, items) {
        messageDiv.textContent = '';
        const title = document.createElement('div');
        title.className = 'message-title';
        title.textContent = message;
        messageDiv.appendChild(title);
        if (items && items.length) {
            const list = document.createElement('ul');
            list.className = 'message-list';
            items.forEach(function (text) {
                const li = document.createElement('li');
                li.textContent = text;
                list.appendChild(li);
            });
            messageDiv.appendChild(list);
        }
        messageDiv.className = 'message ' + type;
        messageDiv.style.display = 'block';
    }
});

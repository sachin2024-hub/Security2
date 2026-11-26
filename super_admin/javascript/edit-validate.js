const EDIT_ID_MAP = {
    fname: 'e-fn', fnameError: 'e-fn-err',
    middleName: 'e-mn', middleNameError: 'e-mn-err',
    LastName: 'e-ln', lastNameError: 'e-ln-err',
    suffix: 'e-sx', suffixError: 'e-sx-err',
    birthday: 'e-bd', birthdayError: 'e-bd-err',
    Age: 'e-age', ageError: 'e-age-err',
    gender: 'e-gd', genderError: 'e-gd-err',
    email: 'e-em', 'email-error': 'e-em-err', emailError: 'e-em-err',
    Username: 'e-un', usernameError: 'e-un-err', UsernameHint: 'e-un-err',
    Street: 'e-st', streetError: 'e-st-err',
    Barangay: 'e-br', barangayError: 'e-br-err',
    City: 'e-ct', cityError: 'e-ct-err',
    Province: 'e-pv', provinceError: 'e-pv-err',
    Country: 'e-co', countryError: 'e-co-err',
    ZipCode: 'e-zp', zipCodeError: 'e-zp-err'
};

function withEditIds(fn) {
    const orig = document.getElementById.bind(document);
    document.getElementById = function (id) {
        return orig(EDIT_ID_MAP[id] || id);
    };
    try {
        return fn();
    } finally {
        document.getElementById = orig;
    }
}

function editOk(input, error) {
    if (!input || !error) return true;
    error.textContent = '';
    input.classList.remove('input-error');
    input.classList.add('input-success');
    return true;
}

function editFail(input, error, msg) {
    if (!input || !error) return false;
    error.textContent = msg;
    input.classList.add('input-error');
    input.classList.remove('input-success');
    return false;
}

function validateEditUsername() {
    const input = document.getElementById('e-un');
    const error = document.getElementById('e-un-err');
    if (!input || !error) return true;
    const raw = input.value;
    const value = raw.trim();
    const min = parseInt(input.getAttribute('minlength'), 10) || 6;
    const max = parseInt(input.getAttribute('maxlength'), 10) || 25;
    if (value === '') return editFail(input, error, 'Username is required.');
    if (raw[0] === ' ') return editFail(input, error, 'Spaces are not allowed at the beginning.');
    if (/\s{2,}/.test(raw)) return editFail(input, error, 'Double spaces are not allowed.');
    if (raw.endsWith(' ') && value.length > 0) return editFail(input, error, 'Spaces are not allowed.');
    if (/\s/.test(raw)) return editFail(input, error, 'Remove the space.');
    if (/\d/.test(value[0])) return editFail(input, error, 'A number cannot be placed at the beginning.');
    for (let i = 0; i < value.length; i++) {
        if (/\d/.test(value[i])) {
            const lettersBefore = (value.substring(0, i).match(/[a-zA-Z]/g) || []).length;
            if (lettersBefore < 6) return editFail(input, error, 'You must enter at least six letters before adding any numbers.');
            break;
        }
    }
    if (/[^a-zA-Z0-9]/.test(value)) return editFail(input, error, 'Special characters are not allowed.');
    if (/^[a-z]/.test(value)) return editFail(input, error, 'Must start with a capital letter.');
    const lettersArr = value.match(/[a-zA-Z]/g) || [];
    if (lettersArr.length >= 2 && lettersArr.join('') === lettersArr.join('').toUpperCase()) {
        return editFail(input, error, 'All capital letters are not allowed.');
    }
    if (value.length > 1) {
        for (let i = 1; i < value.length; i++) {
            if (/[A-Z]/.test(value[i])) return editFail(input, error, `'${value[i]}' should be lowercase.`);
        }
    }
    if (value.length < min) return editFail(input, error, `Minimum ${min} characters required.`);
    if (value.length > max) {
        input.value = value.substring(0, max);
        return editFail(input, error, `Maximum ${max} characters reached.`);
    }
    return editOk(input, error);
}

function validateEditPhone() {
    const input = document.getElementById('e-ph');
    const error = document.getElementById('e-ph-err');
    if (!input || !error) return true;
    const raw = input.value;
    const value = raw.trim();
    if (value === '') {
        error.textContent = '';
        input.classList.remove('input-error', 'input-success');
        return true;
    }
    if (raw[0] === ' ') return editFail(input, error, 'Spaces are not allowed at the beginning.');
    if (!/^[0-9+\-\s]+$/.test(value)) return editFail(input, error, 'Phone can only contain numbers.');
    return editOk(input, error);
}

function validateEditRole() {
    const input = document.getElementById('e-role');
    const error = document.getElementById('e-role-err');
    if (!input || !error) return true;
    if (!input.value) return editFail(input, error, 'Role is required.');
    return editOk(input, error);
}

function runEditField(name) {
    withEditIds(() => {
        if (name === 'fname' && typeof validateFname === 'function') validateFname();
        if (name === 'middle' && typeof validateMiddleName === 'function') validateMiddleName();
        if (name === 'last' && typeof validateLastName === 'function') validateLastName();
        if (name === 'suffix' && typeof validateSuffix === 'function') validateSuffix();
        if (name === 'birthday') {
            if (typeof calculateAge === 'function') calculateAge();
            if (typeof validateBirthday === 'function') validateBirthday();
            if (typeof validateAge === 'function') validateAge();
        }
        if (name === 'gender' && typeof validateGender === 'function') validateGender();
        if (name === 'email' && typeof validateEmail === 'function') {
            const field = document.getElementById('email');
            if (field) validateEmail(field.value, field, 'input');
        }
        if (name === 'street' && typeof validateStreet === 'function') validateStreet();
        if (name === 'barangay' && typeof validateBarangay === 'function') validateBarangay();
        if (name === 'city' && typeof validateCity === 'function') validateCity();
        if (name === 'province' && typeof validateProvince === 'function') validateProvince();
        if (name === 'country' && typeof validateCountry === 'function') validateCountry();
        if (name === 'zip' && typeof validateZipCode === 'function') validateZipCode();
    });
    if (name === 'username') validateEditUsername();
    if (name === 'phone') validateEditPhone();
    if (name === 'role') validateEditRole();
}

function validateEditForm() {
    ['fname', 'middle', 'last', 'suffix', 'birthday', 'gender', 'email', 'street', 'barangay', 'city', 'province', 'country', 'zip'].forEach(runEditField);
    validateEditUsername();
    validateEditPhone();
    validateEditRole();
    return document.querySelectorAll('#editForm .input-error').length === 0;
}

function clearEditErrors() {
    document.querySelectorAll('#editForm .error-message').forEach(el => { el.textContent = ''; });
    document.querySelectorAll('#editForm .input-error, #editForm .input-success').forEach(el => {
        el.classList.remove('input-error', 'input-success');
    });
}

function bindEditValidation() {
    const pairs = [
        ['e-fn', 'fname'], ['e-mn', 'middle'], ['e-ln', 'last'], ['e-sx', 'suffix'],
        ['e-bd', 'birthday'], ['e-gd', 'gender'], ['e-em', 'email'], ['e-un', 'username'],
        ['e-role', 'role'], ['e-st', 'street'], ['e-br', 'barangay'],
        ['e-ct', 'city'], ['e-pv', 'province'], ['e-co', 'country'], ['e-zp', 'zip']
    ];
    pairs.forEach(([id, name]) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.editBound === '1') return;
        el.dataset.editBound = '1';
        el.addEventListener('input', () => runEditField(name));
        el.addEventListener('change', () => runEditField(name));
        el.addEventListener('blur', () => {
            if (name === 'email') {
                withEditIds(() => {
                    const field = document.getElementById('email');
                    if (field && typeof validateEmail === 'function') validateEmail(field.value, field, 'blur');
                });
            } else {
                runEditField(name);
            }
        });
    });
}

document.addEventListener('DOMContentLoaded', bindEditValidation);

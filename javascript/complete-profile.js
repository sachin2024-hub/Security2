document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('profileForm');
    const message = document.getElementById('formMessage');
    const welcome = document.getElementById('welcomeLine');

    fetch('../php/profile_session.php')
        .then(function (r) { return r.json(); })
        .then(function (d) {
            if (d.redirect && d.status !== 'success') {
                window.location.replace(d.redirect);
                return;
            }
            if (d.status === 'complete' && d.redirect) {
                window.location.replace(d.redirect);
                return;
            }
            const user = d.user || {};
            const idEl = document.getElementById('idNumber');
            if (idEl) idEl.value = user.id_number || user.employee_id || '';
            if (welcome && user.username) {
                welcome.textContent = 'Welcome, ' + user.username + '. Fill in your personal details to finish your account.';
            }
        })
        .catch(function () {
            window.location.replace('login.html');
        });

    if (!form) return;

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        e.stopPropagation();

        if (typeof validateFname === 'function') validateFname();
        if (typeof validateLastName === 'function') validateLastName();
        if (typeof calculateAge === 'function') calculateAge();
        if (typeof validateBirthday === 'function') validateBirthday();
        if (typeof validateStreet === 'function') validateStreet();
        if (typeof validateBarangay === 'function') validateBarangay();
        if (typeof validateCity === 'function') validateCity();
        if (typeof validateProvince === 'function') validateProvince();
        if (typeof validateCountry === 'function') validateCountry();
        if (typeof validateZipCode === 'function') validateZipCode();

        const gender = document.getElementById('gender');
        const genderErr = document.getElementById('genderError');
        if (gender && !gender.value) {
            if (genderErr) genderErr.textContent = 'Sex is required.';
            gender.classList.add('input-error');
        }

        if (document.querySelectorAll('.input-error').length > 0) {
            if (message) message.textContent = 'Please fix the highlighted fields.';
            return;
        }

        const submitBtn = form.querySelector('button[type="submit"]');
        const original = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Saving...';
        }

        fetch('../php/complete_profile.php', { method: 'POST', body: new FormData(form) })
            .then(function (r) { return r.json(); })
            .then(function (data) {
                if (data.status === 'success') {
                    if (data.logout) {
                        try { localStorage.removeItem('userLoggedIn'); } catch (e) {}
                    } else {
                        try { localStorage.setItem('userLoggedIn', '1'); } catch (e) {}
                    }
                    window.location.replace(data.redirect || 'login.html');
                    return;
                }
                if (data.redirect) {
                    window.location.replace(data.redirect);
                    return;
                }
                if (message) message.textContent = data.message || 'Could not save your information.';
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = original;
                }
            })
            .catch(function () {
                if (message) message.textContent = 'Could not save your information. Please try again.';
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = original;
                }
            });
    });
});

document.addEventListener('DOMContentLoaded', function() {
    const form = document.querySelector('form[name="forgotForm"]');
    const idInput = document.getElementById('forgotId');
    const idError = document.getElementById('idError');
    const formMessage = document.getElementById('formMessage');
    const prevBtn = document.getElementById('prevBtn');
    const toggleId = document.getElementById('toggleForgotId');

    if (toggleId && idInput) {
        toggleId.addEventListener('click', function (e) {
            e.preventDefault();
            const hide = idInput.type === 'text';
            idInput.type = hide ? 'password' : 'text';
            idInput.placeholder = hide ? '••••••••' : '2026-0001';
            const icon = toggleId.querySelector('.reveal-icon');
            if (icon) icon.textContent = hide ? '👁' : '🙈';
            toggleId.setAttribute('aria-label', hide ? 'Show ID Number' : 'Hide ID Number');
        });
    }

    idInput.addEventListener('input', function() {
        idError.textContent = '';
        this.value = this.value.replace(/[^A-Za-z0-9-]/g, '');
    });

    form.addEventListener('submit', function(e) {
        e.preventDefault();
        const idNumber = idInput.value.trim();

        if (!idNumber) {
            idError.textContent = 'ID Number is required.';
            return;
        }
        if (!/^[A-Za-z0-9-]+$/.test(idNumber)) {
            idError.textContent = 'Enter a valid ID Number.';
            return;
        }
        idError.textContent = '';

        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn.textContent;
        submitBtn.textContent = 'Sending OTP...';
        submitBtn.disabled = true;
        formMessage.className = 'message';
        formMessage.textContent = '';

        const formData = new FormData();
        formData.append('action', 'request');
        formData.append('id_number', idNumber);

        fetch('../php/forgot_password.php', { method: 'POST', body: formData })
            .then(res => res.json())
            .then(data => {
                if (data.status === 'success') {
                    if (data.id_number) localStorage.setItem('forgotPasswordID', data.id_number);
                    localStorage.setItem('forgotPasswordEmail', data.masked_email || '');
                    formMessage.className = 'message success';
                    formMessage.textContent = data.message;
                    const now = Date.now();
                    if (typeof data.expires_at === 'number' && data.expires_at > 0) {
                        const ms = data.expires_at < 1e12 ? data.expires_at * 1000 : data.expires_at;
                        sessionStorage.setItem('otpExpiresUntil', String(ms));
                    } else {
                        sessionStorage.setItem('otpExpiresUntil', String(now + ((data.expires_in || 300) * 1000)));
                    }
                    sessionStorage.removeItem('otpResendUntil');
                    window.location.href = 'verify-otp.html';
                } else {
                    formMessage.className = 'message error';
                    formMessage.textContent = data.message || 'Unable to send OTP.';
                    submitBtn.textContent = originalText;
                    submitBtn.disabled = false;
                }
            })
            .catch(() => {
                formMessage.className = 'message error';
                formMessage.textContent = 'An error occurred. Please try again later.';
                submitBtn.textContent = originalText;
                submitBtn.disabled = false;
            });
    });

    if (prevBtn) {
        prevBtn.addEventListener('click', function() {
            window.location.href = 'login.html';
        });
    }
});

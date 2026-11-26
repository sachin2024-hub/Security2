document.addEventListener('DOMContentLoaded', function() {
    const form = document.querySelector('form[name="otpForm"]');
    const otpHidden = document.getElementById('otp');
    const otpDigits = Array.from(document.querySelectorAll('.otp-digit'));
    const otpError = document.getElementById('otpError');
    const formMessage = document.getElementById('formMessage');
    const prevBtn = document.getElementById('prevBtn');
    const resendBtn = document.getElementById('resendBtn');
    const emailHint = document.getElementById('emailHint');
    const expireTimer = document.getElementById('expireTimer');
    const resendWrap = document.getElementById('resendWrap');
    const submitBtn = form.querySelector('button[type="submit"]');
    const masked = localStorage.getItem('forgotPasswordEmail');
    let timerId = null;
    let otpVerified = false;
    let verifying = false;

    if (emailHint && masked) {
        emailHint.textContent = 'OTP sent to ' + masked;
    }

    function pad(num) {
        return String(num).padStart(2, '0');
    }

    function formatTime(totalSeconds) {
        const seconds = Math.max(0, totalSeconds);
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return pad(mins) + ':' + pad(secs);
    }

    /** Absolute expiry instant (ms) from sessionStorage — set only from server expires_at / expires_in. */
    function expiresUntilMs() {
        return parseInt(sessionStorage.getItem('otpExpiresUntil') || '0', 10) || 0;
    }

    function remainingSeconds() {
        const until = expiresUntilMs();
        if (!until) return 0;
        return Math.max(0, Math.ceil((until - Date.now()) / 1000));
    }

    function setExpiresFromServer(data) {
        if (!data) return;
        // Prefer absolute Unix expires_at so countdown matches DB exactly.
        if (typeof data.expires_at === 'number' && data.expires_at > 0) {
            const ms = data.expires_at < 1e12 ? data.expires_at * 1000 : data.expires_at;
            sessionStorage.setItem('otpExpiresUntil', String(ms));
            return;
        }
        if (typeof data.expires_in === 'number') {
            sessionStorage.setItem('otpExpiresUntil', String(Date.now() + (Math.max(0, data.expires_in) * 1000)));
        }
    }

    function isExpired() {
        if (otpVerified) return false;
        const until = expiresUntilMs();
        if (!until) return false; // unknown yet — do not treat as expired
        return remainingSeconds() <= 0;
    }

    function clearExpiredMessages() {
        if (otpError && /expired/i.test(otpError.textContent || '')) {
            otpError.textContent = '';
        }
        if (formMessage && /expired/i.test(formMessage.textContent || '') && !/verified/i.test(formMessage.textContent || '')) {
            formMessage.textContent = '';
            formMessage.className = 'message';
        }
    }

    function setOtpInputsEnabled(on) {
        otpDigits.forEach(function(input) {
            input.disabled = !on;
        });
    }

    function stopTimers() {
        if (timerId) {
            clearInterval(timerId);
            timerId = null;
        }
    }

    function updateTimers() {
        if (otpVerified) {
            return;
        }

        const until = expiresUntilMs();
        if (!until) {
            // Waiting for server status — do not show expired yet.
            if (expireTimer) {
                expireTimer.classList.remove('expired');
                expireTimer.innerHTML = 'OTP expires in <span id="expireCountdown">--:--</span>';
            }
            if (resendWrap) resendWrap.hidden = false;
            if (resendBtn && resendBtn.textContent !== 'Sending...') {
                resendBtn.disabled = true;
                resendBtn.textContent = 'Resend OTP';
            }
            if (submitBtn && !verifying && submitBtn.textContent !== 'Verifying...') {
                submitBtn.disabled = false;
            }
            setOtpInputsEnabled(true);
            return;
        }

        const expireLeft = remainingSeconds();
        const expired = expireLeft <= 0;

        if (expireTimer) {
            expireTimer.classList.toggle('expired', expired);
            if (!expired) {
                expireTimer.innerHTML = 'OTP expires in <span id="expireCountdown">' + formatTime(expireLeft) + '</span>';
                clearExpiredMessages();
            } else if (!verifying) {
                expireTimer.textContent = 'OTP expired. Please resend a new code.';
            }
        }

        if (resendWrap) resendWrap.hidden = false;
        if (resendBtn && resendBtn.textContent !== 'Sending...') {
            resendBtn.disabled = !expired;
            resendBtn.textContent = 'Resend OTP';
        }

        if (submitBtn && !verifying && submitBtn.textContent !== 'Verifying...') {
            submitBtn.disabled = expired;
        }
        setOtpInputsEnabled(!expired);
    }

    function startTimers() {
        stopTimers();
        updateTimers();
        timerId = setInterval(updateTimers, 1000);
    }

    function getOtp() {
        return otpDigits.map(function(input) {
            return input.value.replace(/\D/g, '');
        }).join('');
    }

    function syncHidden() {
        const otp = getOtp();
        if (otpHidden) otpHidden.value = otp;
        otpDigits.forEach(function(input) {
            input.classList.toggle('filled', input.value !== '');
        });
        return otp;
    }

    function fillOtp(value) {
        const digits = String(value).replace(/\D/g, '').slice(0, 6).split('');
        otpDigits.forEach(function(input, i) {
            input.value = digits[i] || '';
        });
        syncHidden();
        const nextEmpty = otpDigits.find(function(input) {
            return !input.value;
        });
        (nextEmpty || otpDigits[otpDigits.length - 1]).focus();
    }

    function clearOtp() {
        otpDigits.forEach(function(input) {
            input.value = '';
        });
        syncHidden();
        otpDigits[0].focus();
    }

    otpDigits.forEach(function(input, index) {
        input.addEventListener('input', function(e) {
            otpError.textContent = '';
            const data = (e.data || input.value).replace(/\D/g, '');
            if (data.length > 1) {
                fillOtp(getOtp().slice(0, index) + data);
                return;
            }
            input.value = data.slice(-1);
            syncHidden();
            if (input.value && index < otpDigits.length - 1) {
                otpDigits[index + 1].focus();
            }
        });

        input.addEventListener('keydown', function(e) {
            if (e.key === 'Backspace') {
                otpError.textContent = '';
                if (!input.value && index > 0) {
                    e.preventDefault();
                    otpDigits[index - 1].value = '';
                    otpDigits[index - 1].focus();
                    syncHidden();
                }
            } else if (e.key === 'ArrowLeft' && index > 0) {
                e.preventDefault();
                otpDigits[index - 1].focus();
            } else if (e.key === 'ArrowRight' && index < otpDigits.length - 1) {
                e.preventDefault();
                otpDigits[index + 1].focus();
            }
        });

        input.addEventListener('focus', function() {
            input.select();
        });

        input.addEventListener('paste', function(e) {
            e.preventDefault();
            const pasted = (e.clipboardData || window.clipboardData).getData('text');
            fillOtp(pasted);
            otpError.textContent = '';
        });
    });

    if (otpDigits.length) {
        otpDigits[0].focus();
    }

    const toggleOtpBtn = document.getElementById('toggleOtp');
    let otpVisible = false;
    if (toggleOtpBtn) {
        toggleOtpBtn.addEventListener('click', function () {
            otpVisible = !otpVisible;
            otpDigits.forEach(function (inp) {
                inp.type = otpVisible ? 'text' : 'password';
            });
            const icon = toggleOtpBtn.querySelector('i');
            if (icon) {
                icon.classList.toggle('fa-eye', !otpVisible);
                icon.classList.toggle('fa-eye-slash', otpVisible);
            }
            toggleOtpBtn.title = otpVisible ? 'Hide OTP' : 'Show OTP';
            toggleOtpBtn.setAttribute('aria-label', otpVisible ? 'Hide OTP' : 'Show OTP');
        });
    }

    // Sync countdown from server expires_at — never invent a fresh local TTL.
    startTimers();
    fetch('../php/forgot_password.php?action=status')
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (!data || data.status !== 'success') return;
            if (data.otp_verified) {
                otpVerified = true;
                stopTimers();
                return;
            }
            setExpiresFromServer(data);
            startTimers();
        })
        .catch(function() {});

    form.addEventListener('submit', function(e) {
        e.preventDefault();
        if (otpVerified || verifying) return;

        const otp = syncHidden();
        if (isExpired()) {
            otpError.textContent = 'OTP expired. Please resend a new code.';
            formMessage.className = 'message';
            formMessage.textContent = '';
            return;
        }
        if (otp.length !== 6) {
            otpError.textContent = 'Enter the 6-digit OTP from your email.';
            const firstEmpty = otpDigits.find(function(input) {
                return !input.value;
            });
            (firstEmpty || otpDigits[0]).focus();
            return;
        }

        verifying = true;
        otpError.textContent = '';
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying...';

        const fd = new FormData();
        fd.append('action', 'verify');
        fd.append('otp', otp);
        fetch('../php/forgot_password.php', { method: 'POST', body: fd })
            .then(r => r.json())
            .then(data => {
                verifying = false;
                if (data.status === 'success') {
                    otpVerified = true;
                    stopTimers();
                    if (expireTimer) {
                        expireTimer.classList.remove('expired');
                        expireTimer.textContent = '';
                    }
                    formMessage.className = 'message success';
                    formMessage.textContent = data.message || 'OTP verified. Loading security questions...';
                    otpError.textContent = '';
                    if (data.id_number) localStorage.setItem('forgotPasswordID', data.id_number);
                    const id = localStorage.getItem('forgotPasswordID') || data.id_number || '';
                    sessionStorage.removeItem('otpExpiresUntil');
                    submitBtn.disabled = true;
                    submitBtn.textContent = 'Verified';
                    setTimeout(() => {
                        window.location.href = data.redirect || ('auth-questions.html?id=' + encodeURIComponent(id));
                    }, 800);
                    return;
                }

                // Keep countdown in sync if server still reports remaining time.
                if (typeof data.expires_in === 'number' && data.expires_in > 0) {
                    setExpiresFromServer(data);
                }

                const reason = data.reason || '';
                const serverExpired = reason === 'expired' || (typeof data.expires_in === 'number' && data.expires_in <= 0 && /expired/i.test(data.message || ''));
                let msg = data.message || 'Invalid OTP.';
                if (!serverExpired && !isExpired() && /expired/i.test(msg)) {
                    msg = 'Invalid OTP. Please try again.';
                }

                formMessage.className = 'message error';
                formMessage.textContent = msg;
                if (serverExpired || isExpired()) {
                    if (expireTimer) {
                        expireTimer.classList.add('expired');
                        expireTimer.textContent = 'OTP expired. Please resend a new code.';
                    }
                    sessionStorage.setItem('otpExpiresUntil', String(Date.now() - 1000));
                }
                submitBtn.textContent = 'Verify OTP';
                updateTimers();
                clearOtp();
            })
            .catch(() => {
                verifying = false;
                formMessage.className = 'message error';
                formMessage.textContent = 'An error occurred. Please try again.';
                submitBtn.disabled = isExpired();
                submitBtn.textContent = 'Verify OTP';
            });
    });

    resendBtn.addEventListener('click', function() {
        if (otpVerified || !isExpired()) return;
        resendBtn.disabled = true;
        resendBtn.textContent = 'Sending...';
        const fd = new FormData();
        fd.append('action', 'resend');
        fetch('../php/forgot_password.php', { method: 'POST', body: fd })
            .then(r => r.json())
            .then(data => {
                formMessage.className = data.status === 'success' ? 'message success' : 'message error';
                formMessage.textContent = data.message || 'Unable to resend OTP.';
                if (data.status === 'success') {
                    clearOtp();
                    otpError.textContent = '';
                    setExpiresFromServer(data);
                    startTimers();
                } else {
                    updateTimers();
                }
                if (data.masked_email) {
                    localStorage.setItem('forgotPasswordEmail', data.masked_email);
                    if (emailHint) emailHint.textContent = 'OTP sent to ' + data.masked_email;
                }
            })
            .catch(() => {
                formMessage.className = 'message error';
                formMessage.textContent = 'An error occurred. Please try again.';
                updateTimers();
            });
    });

    prevBtn.addEventListener('click', function() {
        window.location.href = 'forgot-password.html';
    });
});

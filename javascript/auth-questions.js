document.addEventListener('DOMContentLoaded', function() {
    const form = document.querySelector('form[name="authForm"]');
    const idDisplay = document.getElementById('idDisplay');
    const usernameDisplay = document.getElementById('usernameDisplay');
    const toggleId = document.getElementById('toggleId');
    const toggleUsername = document.getElementById('toggleUsername');
    const questionSelect = document.getElementById('securityQuestion');
    const questionSelect2 = document.getElementById('securityQuestion2');
    const questionSelect3 = document.getElementById('securityQuestion3');
    const answerInput = document.getElementById('securityAnswer');
    const answerInput2 = document.getElementById('securityAnswer2');
    const answerInput3 = document.getElementById('securityAnswer3');
    const questionError = document.getElementById('questionError');
    const questionError2 = document.getElementById('questionError2');
    const questionError3 = document.getElementById('questionError3');
    const answerError = document.getElementById('answerError');
    const answerError2 = document.getElementById('answerError2');
    const answerError3 = document.getElementById('answerError3');
    const messageDiv = document.getElementById('message');
    const prevBtn = document.getElementById('prevBtn');

    const questionMap = {
        petName: 'What is the name of your pet?',
        hobby: "What's your favorite hobby?",
        travel: "What's your favorite place you've visited?",
        music: "Who's your favorite artist or band?",
        movies: 'Do you enjoy movies or TV shows?',
        previousPassword: 'What was your previous password?'
    };

    let realId = '';
    let realUsername = '';
    let idVisible = false;
    let usernameVisible = false;

    function maskText(value) {
        const text = String(value || '');
        if (!text) return '********';
        if (text.length <= 4) {
            return text.charAt(0) + '**' + (text.length > 1 ? text.slice(-1) : '');
        }
        return text.slice(0, 2) + '****' + text.slice(-2);
    }

    function renderMasked(span, value, visible) {
        span.textContent = visible ? value : maskText(value);
        span.style.letterSpacing = visible ? '0' : '0.04em';
    }

    function setEyeIcon(button, visible) {
        const icon = button.querySelector('i');
        if (!icon) return;
        icon.classList.toggle('fa-eye', !visible);
        icon.classList.toggle('fa-eye-slash', visible);
        button.setAttribute('aria-label', visible ? button.getAttribute('aria-label').replace('Show', 'Hide') : button.getAttribute('aria-label').replace('Hide', 'Show'));
    }

    function syncQuestionOptions() {
        const selected = [questionSelect.value, questionSelect2.value, questionSelect3.value];
        [questionSelect, questionSelect2, questionSelect3].forEach(function(select) {
            Array.from(select.options).forEach(function(opt) {
                if (!opt.value) return;
                opt.disabled = selected.indexOf(opt.value) !== -1 && select.value !== opt.value;
            });
        });
    }

    async function verifyAnswer(id, question, answer) {
        try {
            const response = await fetch('../php/verify_security_question.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: 'id=' + encodeURIComponent(id) + '&question=' + encodeURIComponent(question) + '&answer=' + encodeURIComponent(answer)
            });
            const data = await response.json();
            return data.status === 'success';
        } catch (error) {
            return false;
        }
    }

    async function fetchUserData(id) {
        try {
            const response = await fetch('../php/get-user-data.php?id=' + encodeURIComponent(id));
            const data = await response.json();
            if (data.status === 'success' && data.user) {
                return data.user;
            }
        } catch (error) {}
        return null;
    }

    const urlParams = new URLSearchParams(window.location.search);
    let id = urlParams.get('id') || localStorage.getItem('forgotPasswordID');

    fetch('../php/forgot_password.php?action=status')
        .then(function(r) { return r.json(); })
        .then(function(s) {
            if (!s.otp_verified) {
                window.location.href = 'forgot-password.html';
                return;
            }
            if (s.id_number) {
                id = s.id_number;
                localStorage.setItem('forgotPasswordID', id);
            }
            startQuestionsPage(id, s.username || '');
        })
        .catch(function() {
            window.location.href = 'forgot-password.html';
        });

    function startQuestionsPage(pageId, sessionUsername) {
        if (!pageId) {
            window.location.href = 'forgot-password.html';
            return;
        }

        realId = pageId;
        renderMasked(idDisplay, realId, false);

        fetchUserData(pageId).then(function(userData) {
            realUsername = (userData && userData.username) || sessionUsername || '';
            renderMasked(usernameDisplay, realUsername || '********', false);
        });

        [questionSelect, questionSelect2, questionSelect3].forEach(function(select) {
            select.addEventListener('change', function() {
                syncQuestionOptions();
                const err = document.getElementById(select.id === 'securityQuestion' ? 'questionError' : (select.id === 'securityQuestion2' ? 'questionError2' : 'questionError3'));
                if (err) err.textContent = '';
            });
        });

        function validateAnswerField(input, errorEl, questionValue) {
            const value = input.value.trim();
            if (value.length === 0) {
                errorEl.textContent = 'Answer is required.';
            } else if (questionMap[questionValue] === 'What was your previous password?' && value.length < 8) {
                errorEl.textContent = 'Password must be at least 8 characters.';
            } else if (value.length < 2) {
                errorEl.textContent = 'Please enter at least 2 characters.';
            } else {
                errorEl.textContent = '';
            }
        }

        answerInput.addEventListener('input', function() {
            validateAnswerField(answerInput, answerError, questionSelect.value);
        });
        answerInput2.addEventListener('input', function() {
            validateAnswerField(answerInput2, answerError2, questionSelect2.value);
        });
        answerInput3.addEventListener('input', function() {
            validateAnswerField(answerInput3, answerError3, questionSelect3.value);
        });

        toggleId.addEventListener('click', function() {
            idVisible = !idVisible;
            renderMasked(idDisplay, realId, idVisible);
            setEyeIcon(toggleId, idVisible);
        });

        toggleUsername.addEventListener('click', function() {
            usernameVisible = !usernameVisible;
            renderMasked(usernameDisplay, realUsername || '********', usernameVisible);
            setEyeIcon(toggleUsername, usernameVisible);
        });

        form.addEventListener('submit', async function(e) {
            e.preventDefault();

            const question = questionSelect.value;
            const question2 = questionSelect2.value;
            const question3 = questionSelect3.value;
            const answer = answerInput.value.trim();
            const answer2 = answerInput2.value.trim();
            const answer3 = answerInput3.value.trim();
            let hasErrors = false;

            if (!question) {
                questionError.textContent = 'Please select a security question.';
                hasErrors = true;
            } else {
                questionError.textContent = '';
            }
            if (!question2) {
                questionError2.textContent = 'Please select a security question.';
                hasErrors = true;
            } else {
                questionError2.textContent = '';
            }
            if (!question3) {
                questionError3.textContent = 'Please select a security question.';
                hasErrors = true;
            } else {
                questionError3.textContent = '';
            }

            if (question && question2 && question === question2) {
                questionError2.textContent = 'Please choose a different question.';
                hasErrors = true;
            }
            if (question && question3 && question === question3) {
                questionError3.textContent = 'Please choose a different question.';
                hasErrors = true;
            }
            if (question2 && question3 && question2 === question3) {
                questionError3.textContent = 'Please choose a different question.';
                hasErrors = true;
            }

            validateAnswerField(answerInput, answerError, question);
            validateAnswerField(answerInput2, answerError2, question2);
            validateAnswerField(answerInput3, answerError3, question3);
            if (answerError.textContent || answerError2.textContent || answerError3.textContent) {
                hasErrors = true;
            }

            if (hasErrors) return;

            const submitBtn = form.querySelector('button[type="submit"]');
            const originalText = submitBtn.textContent;
            submitBtn.textContent = 'Verifying...';
            submitBtn.disabled = true;

            const isValid1 = await verifyAnswer(realId, question, answer);
            const isValid2 = await verifyAnswer(realId, question2, answer2);
            const isValid3 = await verifyAnswer(realId, question3, answer3);
            const correctCount = [isValid1, isValid2, isValid3].filter(Boolean).length;

            if (correctCount < 2) {
                messageDiv.className = 'message error';
                messageDiv.textContent = correctCount === 1
                    ? 'Only 1 answer is correct. You need at least 2 correct answers to proceed.'
                    : 'Answers do not match your registered security questions. Please try again.';
                submitBtn.textContent = originalText;
                submitBtn.disabled = false;
                return;
            }

            messageDiv.className = 'message success';
            messageDiv.textContent = 'Security questions verified! Redirecting to change password...';

            setTimeout(function() {
                fetch('../php/forgot_password.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: 'action=confirm_questions'
                })
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    window.location.href = data.redirect || ('change-password.html?id=' + encodeURIComponent(realId));
                })
                .catch(function() {
                    window.location.href = 'change-password.html?id=' + encodeURIComponent(realId);
                });
            }, 1200);
        });

        if (prevBtn) {
            prevBtn.addEventListener('click', function() {
                window.location.href = 'verify-otp.html';
            });
        }
    }
});

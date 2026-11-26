document.addEventListener("DOMContentLoaded", function () {
    const form = document.getElementById("registerForm");
    const roleSelect = document.getElementById("role");
    const roleError = document.getElementById("roleError");

    if (!form) return;

    let attempted = false;

    function showFieldError(input, errorEl, message) {
        if (errorEl) errorEl.textContent = message || "";
        if (input) {
            input.classList.add("input-error");
            input.classList.remove("input-success");
        }
    }

    function clearFieldError(input, errorEl) {
        if (errorEl) errorEl.textContent = "";
        if (input) input.classList.remove("input-error");
    }

    function canCreateSuperAdmin() {
        return window.CSU_USER && window.CSU_USER.can_create_super_admin !== false;
    }

    function validateRole(showEmpty) {
        if (!roleSelect) return true;
        if (!roleSelect.value) {
            if (showEmpty) showFieldError(roleSelect, roleError, "Role is required.");
            return false;
        }
        if (roleSelect.value === "super_admin" && !canCreateSuperAdmin()) {
            showFieldError(roleSelect, roleError, "You cannot create another Super Admin while one is still unblocked. Block that Super Admin first, or wait until handover is finished.");
            return false;
        }
        clearFieldError(roleSelect, roleError);
        return true;
    }

    function validateUsername(showEmpty) {
        const input = document.getElementById("Username");
        const userErr = document.getElementById("usernameError");
        const hint = document.getElementById("UsernameHint");
        const username = ((input && input.value) || "").trim();
        if (username === "") {
            if (showEmpty) {
                if (hint) hint.textContent = "Username is required.";
                if (userErr) userErr.textContent = "";
                if (input) {
                    input.classList.add("input-error");
                    input.classList.remove("input-success");
                }
            }
            return false;
        }
        const hintText = ((hint && hint.textContent) || "").trim();
        const errText = ((userErr && userErr.textContent) || "").trim();
        const available = /available/i.test(errText);
        if (hintText) return false;
        if (errText && !available) return false;
        if (input && input.classList.contains("input-error") && !available) return false;
        return true;
    }

    function validateEmailField(showEmpty) {
        const input = document.getElementById("email");
        const errEl = document.getElementById("emailError") || document.getElementById("email-error");
        if (!input) return true;
        const value = (input.value || "").trim();
        if (value === "") {
            if (showEmpty) showFieldError(input, errEl, "Email is required.");
            return false;
        }
        if (typeof validateEmail === "function") {
            return validateEmail(input.value, input, "blur");
        }
        if (input.classList.contains("input-error")) return false;
        return true;
    }

    function validatePasswords(showEmpty) {
        const passwordInput = document.getElementById("Password");
        const confirmInput = document.getElementById("RePassword");
        const passErr = document.getElementById("passwordError");
        const confirmErr = document.getElementById("confirmPasswordError");
        const password = (passwordInput && passwordInput.value) || "";
        const confirm = (confirmInput && confirmInput.value) || "";
        let ok = true;
        if (password.trim() === "") {
            if (showEmpty) showFieldError(passwordInput, passErr, "Temporary password is required.");
            ok = false;
        } else if (password.length > 0 && password[0] === " ") {
            showFieldError(passwordInput, passErr, "Spaces are not allowed in the password.");
            ok = false;
        } else if (/\s/.test(password)) {
            showFieldError(passwordInput, passErr, "Spaces are not allowed in the password.");
            ok = false;
        } else if (password.length < 8) {
            showFieldError(passwordInput, passErr, "Minimum 8 characters required.");
            ok = false;
        } else if (password.length > 20) {
            showFieldError(passwordInput, passErr, "Maximum 20 characters reached.");
            ok = false;
        } else {
            const existingPw = false;
            if (!existingPw) clearFieldError(passwordInput, passErr);
            if (existingPw) ok = false;
        }
        if (confirm.trim() === "") {
            if (showEmpty) showFieldError(confirmInput, confirmErr, "Confirm temporary password is required.");
            ok = false;
        } else if (password !== confirm) {
            showFieldError(confirmInput, confirmErr, "Temporary passwords do not match.");
            ok = false;
        } else {
            clearFieldError(confirmInput, confirmErr);
        }
        return ok;
    }

    if (roleSelect) {
        roleSelect.addEventListener("change", function () { validateRole(attempted); });
        roleSelect.addEventListener("input", function () { validateRole(attempted); });
    }

    const usernameInput = document.getElementById("Username");
    if (usernameInput) {
        usernameInput.addEventListener("blur", function () {
            if (attempted && this.value.trim() === "") validateUsername(true);
        });
    }
    const emailInputEl = document.getElementById("email");
    if (emailInputEl) {
        emailInputEl.addEventListener("blur", function () {
            if (attempted || this.value.trim() !== "") validateEmailField(true);
        });
    }

    const passwordInputEl = document.getElementById("Password");
    if (passwordInputEl) {
        passwordInputEl.addEventListener("blur", function () {
            if (this.value.trim() === "") validatePasswords(true);
        });
    }
    const confirmInputEl = document.getElementById("RePassword");
    if (confirmInputEl) {
        confirmInputEl.addEventListener("input", function () {
            if (!attempted && this.value.trim() === "") {
                clearFieldError(this, document.getElementById("confirmPasswordError"));
                return;
            }
            validatePasswords(attempted || this.value.trim() !== "");
        });
        confirmInputEl.addEventListener("blur", function () { validatePasswords(true); });
    }

    function bindPasswordToggle(toggleId, inputId) {
        const toggle = document.getElementById(toggleId);
        const input = document.getElementById(inputId);
        if (!toggle || !input || toggle.dataset.bound === "1") return;
        toggle.dataset.bound = "1";
        toggle.setAttribute("title", "Show or hide password");
        toggle.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            const hide = input.type === "text";
            input.type = hide ? "password" : "text";
            toggle.classList.toggle("fa-eye", hide);
            toggle.classList.toggle("fa-eye-slash", !hide);
        });
    }
    function resetPasswordFields() {
        ["Password", "RePassword"].forEach(function (id) {
            const input = document.getElementById(id);
            if (!input) return;
            input.value = "";
            input.type = "password";
        });
        ["toggleRegPassword", "toggleRegRePassword"].forEach(function (id) {
            const toggle = document.getElementById(id);
            if (!toggle) return;
            toggle.classList.add("fa-eye");
            toggle.classList.remove("fa-eye-slash");
        });
        attempted = false;
        clearFieldError(roleSelect, roleError);
        clearFieldError(document.getElementById("Username"), document.getElementById("usernameError"));
        clearFieldError(document.getElementById("email"), document.getElementById("emailError") || document.getElementById("email-error"));
        const hint = document.getElementById("UsernameHint");
        if (hint) hint.textContent = "";
        const passErr = document.getElementById("passwordError");
        const confirmErr = document.getElementById("confirmPasswordError");
        if (passErr) passErr.textContent = "";
        if (confirmErr) confirmErr.textContent = "";
        const passwordInput = document.getElementById("Password");
        const confirmInput = document.getElementById("RePassword");
        if (passwordInput) passwordInput.classList.remove("input-error");
        if (confirmInput) confirmInput.classList.remove("input-error");
    }

    bindPasswordToggle("toggleRegPassword", "Password");
    bindPasswordToggle("toggleRegRePassword", "RePassword");

    form.addEventListener("submit", async function (e) {
        e.preventDefault();
        e.stopPropagation();
        attempted = true;

        const roleOk = validateRole(true);
        const usernameOk = validateUsername(true);
        const emailOk = validateEmailField(true);
        const passwordOk = validatePasswords(true);
        if (!roleOk || !usernameOk || !emailOk || !passwordOk) {
            const firstInvalid = form.querySelector(".input-error");
            if (firstInvalid && typeof firstInvalid.focus === "function") firstInvalid.focus();
            return;
        }

        if (typeof askLoginPassword !== "function") {
            alertBox("alert-box", "Could not open password confirmation. Please refresh and try again.", "error");
            return;
        }
        const roleValue = (roleSelect && roleSelect.value) || "";
        const roleLabel = roleValue === "super_admin"
            ? "Super Administrator"
            : (roleValue === "admin" ? "Administrator" : "User");
        const loginPw = await askLoginPassword(
            "Confirm Create Account",
            "Enter your login password to create this " + roleLabel + " account."
        );
        if (!loginPw) return;

        const submitBtn = form.querySelector('button[type="submit"]');
        const originalText = submitBtn ? submitBtn.textContent : "";
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = "Creating account...";
        }

        const fd = new FormData(form);
        fd.append("confirm_password", loginPw);
        if (roleValue === "admin" && typeof getRolePrivilegeSelection === "function") {
            fd.append("privileges", getRolePrivilegeSelection("create-role-priv-preview").join(","));
        }
        const reopenModal = function () {
            if (typeof openModal === "function") openModal("createAdminModal");
        };
        if (typeof closeModal === "function") closeModal("createAdminModal");
        alertBox("alert-box", "Creating account and sending credentials email...", "success");
        fetch("../php/create_account.php", { method: "POST", body: fd, credentials: "same-origin" })
            .then(res => res.text())
            .then(text => {
                let data = null;
                try {
                    data = JSON.parse(text);
                } catch (err) {
                    const start = text.indexOf("{");
                    const end = text.lastIndexOf("}");
                    if (start >= 0 && end > start) {
                        try { data = JSON.parse(text.slice(start, end + 1)); } catch (e2) { data = null; }
                    }
                }
                if (!data) {
                    reopenModal();
                    alertBox("alert-box", "Could not create account. Please try again.", "error");
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.textContent = originalText;
                    }
                    return;
                }
                if (data.status === "success" || data.account_created) {
                    if (roleSelect && roleSelect.value === "super_admin" && window.CSU_USER) {
                        window.CSU_USER.can_create_super_admin = false;
                    }
                    const shown = data.message || (data.email_sent === false
                        ? "Account was created, but the credentials email could not be sent."
                        : "Account created. Login details were emailed to the new account.");
                    const alertType = data.email_sent === false ? "error" : "success";
                    const box = document.getElementById("alert-box");
                    if (box) {
                        const wrap = document.createElement("div");
                        wrap.className = "alert alert-" + alertType;
                        wrap.textContent = shown;
                        box.innerHTML = "";
                        box.appendChild(wrap);
                    } else if (typeof alertBox === "function") {
                        alertBox("alert-box", shown, alertType);
                    }
                    if (data.force_logout) {
                        let logoutModal = document.getElementById("accountCreatedLogoutModal");
                        if (!logoutModal) {
                            if (!document.getElementById("acl-style")) {
                                document.head.insertAdjacentHTML("beforeend", '<style id="acl-style">' +
                                    '#accountCreatedLogoutModal .acl-card{max-width:440px;width:92%;padding:2rem 1.75rem 1.5rem;text-align:center;border-radius:20px;background:#fff;box-shadow:0 25px 60px rgba(8,15,35,.35);position:relative;overflow:hidden;animation:aclPop .35s cubic-bezier(.2,.9,.3,1.2)}' +
                                    '#accountCreatedLogoutModal .acl-card::before{content:"";position:absolute;left:0;right:0;top:0;height:6px;background:linear-gradient(90deg,#f97316,#fb923c,#fdba74)}' +
                                    '#accountCreatedLogoutModal .acl-icon{width:72px;height:72px;margin:.25rem auto 1rem;border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#22c55e,#16a34a);box-shadow:0 0 0 8px rgba(34,197,94,.15)}' +
                                    '#accountCreatedLogoutModal .acl-icon svg{width:36px;height:36px;stroke:#fff;stroke-width:3;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:40;stroke-dashoffset:40;animation:aclCheck .5s .25s ease forwards}' +
                                    '#accountCreatedLogoutModal h3{margin:0 0 .5rem;font-size:1.4rem;color:#0f172a}' +
                                    '#accountCreatedLogoutModal .acl-msg{margin:0 0 1.25rem;color:#475569;font-size:.95rem;line-height:1.55}' +
                                    '#accountCreatedLogoutModal .acl-note{display:flex;align-items:center;gap:.5rem;justify-content:center;background:#fff7ed;border:1px solid #fed7aa;color:#c2410c;border-radius:10px;padding:.6rem .8rem;font-size:.85rem;margin-bottom:1.25rem}' +
                                    '#accountCreatedLogoutModal .acl-ok{width:100%;border:0;cursor:pointer;padding:.8rem 1rem;border-radius:12px;font-weight:700;font-size:1rem;color:#fff;background:linear-gradient(135deg,#f97316,#ea580c);box-shadow:0 8px 18px rgba(234,88,12,.35);transition:transform .15s,box-shadow .15s}' +
                                    '#accountCreatedLogoutModal .acl-ok:hover{transform:translateY(-1px);box-shadow:0 12px 22px rgba(234,88,12,.45)}' +
                                    '@keyframes aclPop{from{opacity:0;transform:scale(.88) translateY(12px)}to{opacity:1;transform:none}}' +
                                    '@keyframes aclCheck{to{stroke-dashoffset:0}}' +
                                    '</style>');
                            }
                            document.body.insertAdjacentHTML("beforeend",
                                '<div class="modal-overlay" id="accountCreatedLogoutModal" style="z-index:2100">' +
                                '<div class="acl-card">' +
                                '<div class="acl-icon"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>' +
                                '<h3>Account Created</h3>' +
                                '<p class="acl-msg" id="accountCreatedLogoutMsg"></p>' +
                                '<div class="acl-note">&#9888; You will be logged out after clicking OK.</div>' +
                                '<button type="button" class="acl-ok" id="accountCreatedLogoutOk">OK, Log Out</button>' +
                                '</div></div>');
                            logoutModal = document.getElementById("accountCreatedLogoutModal");
                            document.getElementById("accountCreatedLogoutOk").addEventListener("click", function () {
                                location.replace("../../php/logout.php");
                            });
                        }
                        document.getElementById("accountCreatedLogoutMsg").textContent = shown.replace(/\s*You will be logged out now\.\s*/i, " ").trim();
                        logoutModal.classList.add("show");
                        return;
                    }
                    const modal = document.getElementById("createAdminModal");
                    if (modal && typeof closeModal === "function") {
                        closeModal("createAdminModal");
                        form.reset();
                        resetPasswordFields();
                        if (typeof updateRolePrivilegePreview === "function") {
                            updateRolePrivilegePreview("", "create-role-priv-preview");
                        }
                        if (typeof loadNextIdNumber === "function") loadNextIdNumber();
                        if (typeof load === "function") load();
                        if (typeof loadUsers === "function") loadUsers(1);
                    }
                } else {
                    const msg = data.message || "Could not create account.";
                    reopenModal();
                    if (/username/i.test(msg) && !/email could not be sent/i.test(msg)) {
                        const hint = document.getElementById("UsernameHint");
                        const userErr = document.getElementById("usernameError");
                        if (userErr) userErr.textContent = "";
                        if (hint) hint.textContent = msg;
                        const input = document.getElementById("Username");
                        if (input) {
                            input.classList.add("input-error");
                            input.classList.remove("input-success");
                        }
                    } else if (/email/i.test(msg) && !/could not be sent/i.test(msg) && !/SMTP/i.test(msg)) {
                        const emailInput = document.getElementById("email");
                        const emailErr = document.getElementById("emailError") || document.getElementById("email-error");
                        showFieldError(emailInput, emailErr, msg);
                    } else if (/super admin/i.test(msg)) {
                        if (window.CSU_USER) window.CSU_USER.can_create_super_admin = false;
                        showFieldError(roleSelect, roleError, msg);
                    } else {
                        alertBox("alert-box", msg, "error");
                    }
                }
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = originalText;
                }
            })
            .catch(() => {
                reopenModal();
                alertBox("alert-box", "Error creating account. Please try again.", "error");
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = originalText;
                }
            });
    }, true);
});

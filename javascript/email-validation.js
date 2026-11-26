// Helper function to show error messages
function showError(field, message) {
    const errorElement = document.getElementById('email-error') || document.getElementById('emailError') || document.getElementById('e-em-err') || document.getElementById('u-em-err');
    if (errorElement) {
        errorElement.textContent = message;
    }
    if (field) {
        field.classList.add('input-error');
        field.classList.remove('input-success');
    }
}

function showSuccess(field) {
    const errorElement = document.getElementById('email-error') || document.getElementById('emailError') || document.getElementById('e-em-err') || document.getElementById('u-em-err');
    if (errorElement) {
        errorElement.textContent = '';
    }
    if (field) {
        field.classList.remove('input-error');
        field.classList.add('input-success');
    }
}

/** Only these exact domains are accepted (blocks typos like hmail.com, gnail.com). */
const ALLOWED_EMAIL_DOMAINS = [
    'gmail.com',
    'googlemail.com',
    'yahoo.com',
    'ymail.com',
    'yahoo.com.ph',
    'outlook.com',
    'hotmail.com',
    'live.com',
    'msn.com',
    'icloud.com',
    'me.com',
    'proton.me',
    'protonmail.com',
    'csu.edu.ph'
];

const GMAIL_TYPO_DOMAINS = [
    'hmail.com', 'gmai.com', 'gmial.com', 'gnail.com', 'gamil.com', 'gmal.com',
    'gmail.co', 'gmail.cm', 'gmail.con', 'gmail.comm', 'gmail.org', 'gmail.net',
    'g-mail.com', 'googlemail.co', 'gmail.com.ph'
];

function isAllowedEmailDomain(domain) {
    const d = String(domain || '').toLowerCase().trim();
    if (ALLOWED_EMAIL_DOMAINS.indexOf(d) !== -1) return true;
    return /\.edu$/.test(d) || /\.edu\.[a-z]{2}$/.test(d);
}

function allowedEmailDomainMessage() {
    return 'Use a verified email domain only (example: @gmail.com).';
}

// Helper function for trailing space validation
function shouldRunTrailingSpaceValidation(eventType) {
    return eventType === 'blur';
}

function validateEmail(rawValue, field, eventType = 'input') {
    if (!rawValue) {
        showError(field, 'Email is required');
        return false;
    }

    const value = rawValue.trim();
    const allowTrailingCheck = shouldRunTrailingSpaceValidation(eventType);

    // Earliest-index prioritization: find the first error position in the string
    let earliestIdx = Infinity;
    let earliestMsg = '';

    // Helper function to consider an error at a specific index
    const consider = (idx, msg) => {
        if (idx !== -1 && idx < earliestIdx) {
            earliestIdx = idx;
            earliestMsg = msg;
        }
    };

    // Check for two or more capital letters in the input
    const capitalCount = (rawValue.match(/[A-Z]/g) || []).length;
    if (capitalCount >= 2) {
        consider(0, 'All capital letters are not allowed');
    }

    // Leading character checks (all at index 0)
    if (/^\s/.test(rawValue)) {
        consider(0, 'Spaces are not allowed at the beginning.');
    }
    if (/^[0-9]/.test(rawValue)) {
        consider(0, 'Email must not start with a number');
    }
    if (/^[^a-zA-Z0-9]/.test(rawValue) && !rawValue.startsWith('@')) {
        consider(0, 'Email must not start with a special character');
    }
    if (rawValue.startsWith('@')) {
        consider(0, 'Email cannot start with "@"');
    }

    // Scan through the string for other errors
    // Check for any spaces in the email
    const spaceMatch = rawValue.match(/\s/);
    if (spaceMatch) {
        consider(spaceMatch.index, 'Email cannot contain spaces');
    }

    // Second @ symbol
    const atIndex = rawValue.indexOf('@');
    const secondAtPos = atIndex !== -1 ? rawValue.indexOf('@', atIndex + 1) : -1;
    consider(secondAtPos, 'Email cannot contain more than one "@" symbol');

    // Check for consecutive periods (..)
    const consecutivePeriodsMatch = rawValue.match(/\.{2,}/);
    if (consecutivePeriodsMatch) {
        consider(consecutivePeriodsMatch.index, 'Email cannot contain consecutive periods (..)');
    }

    // Check for other consecutive special characters (except periods and spaces)
    const consecSpecialMatch = rawValue.match(/[^A-Za-z0-9\s.]{2,}/);
    if (consecSpecialMatch) {
        consider(consecSpecialMatch.index, 'Email cannot contain consecutive special characters');
    }

    // If @ exists, check local and domain parts
    if (atIndex !== -1 && earliestIdx === Infinity) {
        const emailLocalPart = rawValue.substring(0, atIndex);
        const domainPart = rawValue.substring(atIndex + 1);

        // Invalid characters in local part (only dot allowed)
        for (let i = 0; i < emailLocalPart.length; i++) {
            const ch = emailLocalPart[i];
            if (!/[A-Za-z0-9.]/.test(ch)) {
                consider(i, 'Dot "." is the only allowed special character in the local part');
                break;
            }
        }

        // Invalid characters in domain part (only letters, numbers, dots)
        const domainStart = atIndex + 1;
        for (let i = 0; i < domainPart.length; i++) {
            const ch = domainPart[i];
            if (!/[A-Za-z0-9.]/.test(ch)) {
                consider(domainStart + i, 'Only letters, numbers, and "." are allowed in the domain');
                break;
            }
        }

        // Local part validation
        if (!emailLocalPart) {
            consider(atIndex, 'Email must have text before "@"');
        } else {
            if (emailLocalPart.length < 6) {
                consider(0, 'At least 6 characters before the @');
            }
            if (/^[0-9]/.test(emailLocalPart)) {
                consider(0, 'Email must not start with a number');
            }
            if (/^[^a-zA-Z0-9]/.test(emailLocalPart)) {
                consider(0, 'Email must not start with a special character');
            }
            // Local part must not end with special character
            if (emailLocalPart.length > 0 && !/[A-Za-z0-9]$/.test(emailLocalPart)) {
                consider(emailLocalPart.length - 1, 'Local part must not end with a special character');
            }
        }

        // Domain part validation
        if (!domainPart) {
            consider(atIndex + 1, 'Email must have text after "@"');
        } else {
            if (domainPart.startsWith('.')) {
                consider(atIndex + 1, 'Domain part cannot start with a period (.)');
            }
            if (!domainPart.includes('.')) {
                consider(atIndex + 1, 'Email must contain a period (.)');
            }
            const lowerDomain = domainPart.toLowerCase();
            const comDotIndex = lowerDomain.indexOf('.com.');
            if (comDotIndex !== -1) {
                const nextChar = domainPart[comDotIndex + 5];
                if (nextChar && /[A-Za-z]/.test(nextChar)) {
                    const msgIdx = atIndex + 1 + comDotIndex + 5;
                    consider(msgIdx, "Please don’t add letters after the dot in '.com'.");
                } else {
                    consider(rawValue.length - 1, 'A dot (.) is not allowed after .com');
                }
            } else if (domainPart.toLowerCase().endsWith('.com.') || domainPart.toLowerCase().endsWith('.com..')) {
                consider(rawValue.length - 1, 'A dot (.) is not allowed after .com');
            } else if (domainPart.endsWith('.')) {
                consider(rawValue.length - 1, 'Email cannot end with a period (.)');
            }

            // Domain labels must be non-empty and letters/numbers only
            const labels = domainPart.split('.');
            let labelOffset = atIndex + 1;
            for (let i = 0; i < labels.length; i++) {
                if (!labels[i]) {
                    consider(labelOffset, 'Email domain should not be empty');
                    break;
                }
                if (!/^[A-Za-z0-9]+$/.test(labels[i])) {
                    consider(labelOffset, 'Domain parts may only contain letters and numbers');
                    break;
                }
                labelOffset += labels[i].length + 1;
            }

            // Verified domain whitelist (blocks hmail.com, gnail.com, etc.)
            if (earliestIdx === Infinity && domainPart.includes('.') && !domainPart.endsWith('.')) {
                if (GMAIL_TYPO_DOMAINS.indexOf(lowerDomain) !== -1) {
                    consider(atIndex + 1, 'Did you mean @gmail.com? Only verified email domains are allowed.');
                } else if (!isAllowedEmailDomain(lowerDomain)) {
                    consider(atIndex + 1, allowedEmailDomainMessage());
                }
            }
        }
    } else if (atIndex === -1 && earliestIdx === Infinity) {
        // No @ symbol found
        if (value.length > 0 && /^[A-Za-z0-9.]+$/.test(value) && value.length < 6) {
            consider(0, 'At least 6 characters before the @');
        } else {
            consider(0, 'Invalid email format. Use a verified domain like @gmail.com');
        }
    }

    // Ending character checks (at end of string)
    if (earliestIdx === Infinity && value.length > 0) {
        const lastChar = value[value.length - 1];
        if (/\d/.test(lastChar)) {
            consider(rawValue.length - 1, 'Email must not end with a number');
        } else if (!/[A-Za-z]/.test(lastChar)) {
            consider(rawValue.length - 1, 'Email must not end with a special character');
        }
    }

    // Trailing space check (second-to-last - only if no earlier errors found)
    if (allowTrailingCheck && earliestIdx === Infinity && rawValue.endsWith(' ') && !rawValue.endsWith('  ')) {
        const trailingIdx = rawValue.length - 1;
        consider(trailingIdx, 'Spaces are not allowed at the end.');
    }

    // Double spaces at the end (very last check - only if no earlier errors found)
    if (earliestIdx === Infinity && rawValue.endsWith('  ')) {
        const doubleSpaceEndIdx = rawValue.lastIndexOf('  ');
        consider(doubleSpaceEndIdx, 'Email cannot contain spaces');
    }

    // Show the earliest error if found
    if (earliestIdx !== Infinity) {
        showError(field, earliestMsg);
        return false;
    }

    // Final validation checks (only if no earlier errors found)
    const atIdx = value.indexOf('@');
    if (atIdx !== -1) {
        const domainPart = value.substring(atIdx + 1);

        // Basic pattern validation
        const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!pattern.test(value)) {
            showError(field, 'Please enter a valid email address');
            return false;
        }

        // Domain capitalization check
        if (domainPart !== domainPart.toLowerCase()) {
            showError(field, 'Domain should not be capitalized');
            return false;
        }

        if (!isAllowedEmailDomain(domainPart)) {
            showError(field, allowedEmailDomainMessage());
            return false;
        }

        // All format validations passed - check database in real-time
        checkEmailExists(value, field);
        return true;
    }

    // All validations passed
    showSuccess(field);
    return true;
}

// Function to check if email already exists in database using check_user.php (real-time)
function emailCheckUrl() {
    const path = window.location.pathname || '';
    if (path.includes('/super_admin/') || path.includes('/admin/')) {
        return '../../php/check_user.php';
    }
    return '../php/check_user.php';
}

function checkEmailExcludeUserId() {
    const editId = document.getElementById('e-id');
    if (editId && String(editId.value || '').trim() !== '') {
        return String(editId.value).trim();
    }
    const userId = document.getElementById('u-id');
    if (userId && String(userId.value || '').trim() !== '') {
        return String(userId.value).trim();
    }
    return '';
}

function checkEmailExists(email, field) {
    const excludeId = checkEmailExcludeUserId();
    // Same account's current email — not a conflict while editing.
    if (field && field.dataset && field.dataset.originalEmail) {
        if (String(field.dataset.originalEmail).trim().toLowerCase() === String(email).trim().toLowerCase()) {
            showSuccess(field);
            return;
        }
    }
    let body = `email=${encodeURIComponent(email)}`;
    if (excludeId) {
        body += `&exclude_user_id=${encodeURIComponent(excludeId)}`;
    }
    fetch(emailCheckUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body,
        credentials: 'same-origin'
    })
    .then(response => response.json())
    .then(data => {
        if (data.status === 'email_exists') {
            showError(field, 'Email already exists!');
        } else if (data.status === 'available') {
            showSuccess(field);
        }
    })
    .catch(error => {
        console.error('Error checking email:', error);
        showSuccess(field); // Allow if there's an error
    });
}

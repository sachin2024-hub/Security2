<?php
use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

function mailAutoloadPath() {
    return dirname(__DIR__) . '/vendor/autoload.php';
}

function ensurePasswordOtpTable($conn) {
    @$conn->query("CREATE TABLE IF NOT EXISTS password_otps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        email VARCHAR(150) NOT NULL,
        otp_hash VARCHAR(255) NOT NULL,
        expires_at DATETIME NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        used TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_otp_user (user_id)
    )");
}

function maskEmail($email) {
    $email = trim((string)$email);
    $at = strpos($email, '@');
    if ($at === false) {
        return $email;
    }
    $name = substr($email, 0, $at);
    $domain = substr($email, $at);
    $keep = min(2, max(1, strlen($name)));
    return substr($name, 0, $keep) . str_repeat('*', max(1, strlen($name) - $keep)) . $domain;
}

function publicLoginUrl() {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    $scheme = $https ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $script = str_replace('\\', '/', (string)($_SERVER['SCRIPT_NAME'] ?? ''));
    $base = preg_replace('#/(super_admin|admin)/php/[^/]+$#', '', $script);
    $base = preg_replace('#/php/[^/]+$#', '', $base);
    $base = rtrim((string)$base, '/');
    return $scheme . '://' . $host . $base . '/html/login.html';
}

function sendHtmlEmail($toEmail, $toName, $subject, $htmlBody, $altBody) {
    $toEmail = strtolower(trim((string)$toEmail));
    if ($toEmail === '' || !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return 'Recipient email is invalid.';
    }
    $autoload = mailAutoloadPath();
    if (!is_file($autoload)) {
        return 'PHPMailer is not installed. Run composer require phpmailer/phpmailer.';
    }
    require_once $autoload;
    $config = require __DIR__ . '/mail_config.php';
    $from = trim((string)($config['username'] ?? ''));
    $pass = preg_replace('/\s+/', '', (string)($config['password'] ?? ''));
    if ($from === '' || strpos($from, '@') === false || $pass === '' || strpos($from, 'yourgmail') !== false) {
        return 'Update php/mail_config.php with the Gmail address that owns your App Password.';
    }

    $mail = new PHPMailer(true);
    try {
        $mail->isSMTP();
        $mail->Host = $config['host'] ?? 'smtp.gmail.com';
        $mail->SMTPAuth = true;
        $mail->Username = $from;
        $mail->Password = $pass;
        $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Port = (int)($config['port'] ?? 587);
        $mail->CharSet = 'UTF-8';
        $mail->SMTPOptions = array(
            'ssl' => array(
                'verify_peer' => false,
                'verify_peer_name' => false,
                'allow_self_signed' => true,
            ),
        );

        $mail->setFrom($from, $config['from_name'] ?? 'CSU Volleyball System');
        $mail->clearAddresses();
        $mail->addAddress($toEmail, $toName ?: $toEmail);
        $mail->isHTML(true);
        $mail->Subject = $subject;
        $mail->Body = $htmlBody;
        $mail->AltBody = $altBody;
        $mail->send();
        return true;
    } catch (Exception $e) {
        error_log('Mail error: ' . $mail->ErrorInfo);
        $detail = strtolower(strip_tags($mail->ErrorInfo ?: $e->getMessage()));
        if (strpos($detail, 'authenticate') !== false || strpos($detail, 'badcredentials') !== false) {
            return 'Gmail rejected the login. Open php/mail_config.php: username must be the Gmail that created the App Password, and password must be a new 16-character App Password (not your normal Gmail password).';
        }
        return 'Email could not be sent. Please check the Gmail SMTP settings.';
    } catch (\Throwable $e) {
        error_log('Mail error: ' . $e->getMessage());
        return 'Email could not be sent: ' . $e->getMessage();
    }
}

function sendOtpEmail($toEmail, $toName, $otp) {
    $safeName = htmlspecialchars($toName ?: 'User', ENT_QUOTES, 'UTF-8');
    $html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">'
        . '<h2 style="color:#0F172A;margin:0 0 12px">CSU Volleyball System</h2>'
        . '<p>Hi ' . $safeName . ',</p>'
        . '<p>Use this one-time password (OTP) to confirm your account and reset your password:</p>'
        . '<p style="font-size:28px;letter-spacing:8px;font-weight:800;color:#F97316;margin:18px 0">' . htmlspecialchars($otp, ENT_QUOTES, 'UTF-8') . '</p>'
        . '<p>This OTP expires in <b>10 minutes</b>. If you did not request a password reset, you can ignore this email.</p>'
        . '<p style="color:#64748b;font-size:13px">Caraga State University</p>'
        . '</div>';
    $alt = "Your OTP code is: $otp\nThis code expires in 10 minutes.";
    return sendHtmlEmail($toEmail, $toName, 'Your password reset OTP', $html, $alt);
}

function sendAccountCreatedEmail($toEmail, $details) {
    $toEmail = strtolower(trim((string)$toEmail));
    if ($toEmail === '' || !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return 'The account email is invalid, so credentials were not sent.';
    }
    $expected = strtolower(trim((string)($details['email'] ?? $toEmail)));
    if ($expected !== $toEmail) {
        return 'Recipient email does not match the created account email.';
    }

    $idNumber = (string)($details['id_number'] ?? '');
    $username = (string)($details['username'] ?? '');
    $password = (string)($details['password'] ?? '');
    $roleLabel = (string)($details['role_label'] ?? 'User');
    $loginUrl = (string)($details['login_url'] ?? publicLoginUrl());
    if ($idNumber === '' || $username === '' || $password === '') {
        return 'Account credentials are incomplete, so the email was not sent.';
    }

    $safeId = htmlspecialchars($idNumber, ENT_QUOTES, 'UTF-8');
    $safeUser = htmlspecialchars($username, ENT_QUOTES, 'UTF-8');
    $safePass = htmlspecialchars($password, ENT_QUOTES, 'UTF-8');
    $safeRole = htmlspecialchars($roleLabel, ENT_QUOTES, 'UTF-8');
    $safeUrl = htmlspecialchars($loginUrl, ENT_QUOTES, 'UTF-8');
    $safeEmail = htmlspecialchars($toEmail, ENT_QUOTES, 'UTF-8');

    $html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">'
        . '<h2 style="color:#0F172A;margin:0 0 8px">CSU Volleyball System</h2>'
        . '<p style="margin:0 0 16px;color:#F97316;font-weight:700">Your account has been created</p>'
        . '<p>An account was created for you. Use the credentials below to log in for the first time:</p>'
        . '<table style="width:100%;border-collapse:collapse;margin:16px 0">'
        . '<tr><td style="padding:8px 0;color:#64748b;width:42%">Email</td><td style="padding:8px 0;font-weight:700">' . $safeEmail . '</td></tr>'
        . '<tr><td style="padding:8px 0;color:#64748b">Role</td><td style="padding:8px 0;font-weight:700">' . $safeRole . '</td></tr>'
        . '<tr><td style="padding:8px 0;color:#64748b">ID Number</td><td style="padding:8px 0;font-weight:700">' . $safeId . '</td></tr>'
        . '<tr><td style="padding:8px 0;color:#64748b">Username</td><td style="padding:8px 0;font-weight:700">' . $safeUser . '</td></tr>'
        . '<tr><td style="padding:8px 0;color:#64748b">Temporary Password</td><td style="padding:8px 0;font-weight:700">' . $safePass . '</td></tr>'
        . '</table>'
        . '<p>Open the login page and sign in with this <b>Username</b> and <b>Temporary Password</b>. You will be asked to change the password and complete your information.</p>'
        . '<p><a href="' . $safeUrl . '" style="display:inline-block;background:#F97316;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:8px">Log in now</a></p>'
        . '<p style="color:#64748b;font-size:13px;margin-top:18px">Caraga State University</p>'
        . '</div>';
    $alt = "Your CSU Volleyball System account has been created.\n"
        . "Role: $roleLabel\n"
        . "ID Number: $idNumber\n"
        . "Username: $username\n"
        . "Temporary Password: $password\n"
        . "Log in: $loginUrl\n"
        . "Use the username and temporary password for your first login.";

    return sendHtmlEmail($toEmail, $username, 'Your CSU Volleyball System account', $html, $alt);
}

function notifyCreatedAccount($conn, $actorId, $role, $username, $idNumber, $email, $password, $successMessage) {
    $email = strtolower(trim((string)$email));
    $details = array(
        'email' => $email,
        'id_number' => $idNumber,
        'username' => $username,
        'password' => $password,
        'role' => $role,
        'role_label' => function_exists('roleDisplayName') ? roleDisplayName($role) : $role,
        'login_url' => publicLoginUrl(),
    );
    $ready = filter_var($email, FILTER_VALIDATE_EMAIL) && (string)$idNumber !== '' && (string)$username !== '' && (string)$password !== '';
    if ($ready) {
        // Account is already saved: answer right away and send the credentials email in the background.
        queueDeferredMail(function () use ($conn, $actorId, $email, $details) {
            $r = sendAccountCreatedEmail($email, $details);
            if (function_exists('logAction')) {
                if ($r === true) {
                    logAction($conn, $actorId, 'email_sent', $email, array('target' => $email));
                } else {
                    logAction($conn, $actorId, 'email_failed', $email, array('target' => $email, 'status' => 'Failed'));
                }
            }
        });
        return array(
            'status' => 'success',
            'account_created' => true,
            'email_sent' => true,
            'email_pending' => true,
            'email' => $email,
            'message' => rtrim((string)$successMessage, '.') . '. Login details are being sent to ' . $email . '.',
            'password' => $password,
        );
    }
    $sent = sendAccountCreatedEmail($email, $details);
    if ($sent !== true) {
        if (function_exists('logAction')) {
            logAction($conn, $actorId, 'email_failed', $email, array('target' => $email, 'status' => 'Failed'));
        }
        return array(
            'status' => 'error',
            'account_created' => true,
            'email_sent' => false,
            'message' => 'Account was created, but the credentials email could not be sent to ' . $email . '. ' . $sent,
            'password' => $password,
        );
    }
    if (function_exists('logAction')) {
        logAction($conn, $actorId, 'email_sent', $email, array('target' => $email));
    }
    return array(
        'status' => 'success',
        'account_created' => true,
        'email_sent' => true,
        'email' => $email,
        'message' => rtrim((string)$successMessage, '.') . '. Login details were sent to ' . $email . '.',
        'password' => $password,
    );
}

function accountMailSnapshot($conn, $id) {
    $st = $conn->prepare("SELECT * FROM users WHERE id_number=? LIMIT 1");
    if (!$st) return array();
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return $row ?: array();
}

function accountMailChangedFields($before, $after) {
    $labels = array(
        'first_name' => 'First name', 'middle_name' => 'Middle name', 'last_name' => 'Last name',
        'suffix' => 'Suffix', 'email' => 'Email', 'username' => 'Username', 'role' => 'Role',
        'phone' => 'Phone', 'gender' => 'Sex', 'birthday' => 'Birthday', 'street' => 'Street',
        'barangay' => 'Barangay', 'city' => 'City', 'province' => 'Province', 'country' => 'Country',
        'zip_code' => 'ZIP code', 'privileges' => 'Privileges',
    );
    $changed = array();
    foreach ($labels as $k => $label) {
        if (!array_key_exists($k, $before) && !array_key_exists($k, $after)) continue;
        if ((string)($before[$k] ?? '') !== (string)($after[$k] ?? '')) $changed[] = $label;
    }
    return $changed;
}

// Emails the account owner about a change made to their account. Never throws; returns true or an error string.
// $kind: updated | blocked | unblocked | deleted | privileges
function sendAccountChangeEmailNow($snapshot, $kind, $reason = '', $changed = array(), $extraEmails = array(), $beforeSnapshot = null) {
    $name = trim(implode(' ', array_filter(array($snapshot['first_name'] ?? '', $snapshot['last_name'] ?? ''))));
    if ($name === '') $name = (string)($snapshot['username'] ?? 'User');
    $titles = array(
        'updated' => array('Your account information was updated', 'An administrator updated your account information.'),
        'blocked' => array('Your account has been blocked', 'Your account has been blocked. You cannot log in until it is unblocked.'),
        'unblocked' => array('Your account has been unblocked', 'Your account has been unblocked. You can log in again.'),
        'deleted' => array('Your account has been deleted', 'Your account has been deleted from the CSU Volleyball System.'),
        'privileges' => array('Your account privileges changed', 'An administrator changed the privileges on your account.'),
    );
    if (!isset($titles[$kind])) return 'Unknown notification type.';
    list($subject, $lead) = $titles[$kind];
    $roleLine = '';
    if (is_array($beforeSnapshot)) {
        $oldRole = (string)($beforeSnapshot['role'] ?: 'user');
        $newRole = (string)(($snapshot['role'] ?? '') ?: 'user');
        if ($oldRole !== $newRole) {
            $label = function ($r) { return function_exists('roleDisplayName') ? roleDisplayName($r) : $r; };
            $roleLine = $label($oldRole) . ' → ' . $label($newRole);
            $subject = 'Your account role was changed';
            $lead = 'Your role in the CSU Volleyball System was changed from ' . $label($oldRole) . ' to ' . $label($newRole) . '.';
        }
    }
    $e = function ($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); };
    $html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">'
        . '<h2 style="color:#0F172A;margin:0 0 8px">CSU Volleyball System</h2>'
        . '<p style="margin:0 0 16px;color:#F97316;font-weight:700">' . $e($subject) . '</p>'
        . '<p>Hi ' . $e($name) . ',</p><p>' . $e($lead) . '</p>';
    $alt = "$subject\n$lead\n";
    if ($roleLine !== '') {
        $changed = array_values(array_diff($changed, array('Role')));
    }
    if ($changed) {
        $html .= '<p><b>What changed:</b> ' . $e(implode(', ', $changed)) . '</p>';
        $alt .= 'What changed: ' . implode(', ', $changed) . "\n";
    }
    if (trim((string)$reason) !== '') {
        $html .= '<p><b>Reason:</b> ' . $e($reason) . '</p>';
        $alt .= 'Reason: ' . $reason . "\n";
    }
    $html .= '<p style="color:#64748b;font-size:13px">If you did not expect this, please contact your administrator.<br>Caraga State University</p></div>';

    $to = array_values(array_unique(array_filter(array_map(function ($m) { return strtolower(trim((string)$m)); },
        array_merge(array($snapshot['email'] ?? ''), $extraEmails)))));
    if (!$to) return 'Account has no email address.';
    $result = true;
    foreach ($to as $addr) {
        $r = sendHtmlEmail($addr, $name, $subject, $html, $alt);
        if ($r !== true) $result = $r;
    }
    return $result;
}

// Runs $job after the JSON response has been delivered (see jsonResponse), so slow SMTP calls
// do not keep the admin waiting.
function queueDeferredMail($job) {
    static $registered = false;
    $GLOBALS['deferred_mail_queue'][] = $job;
    if ($registered) return;
    $registered = true;
    register_shutdown_function(function () {
        @set_time_limit(0);
        if (session_status() === PHP_SESSION_ACTIVE) @session_write_close();
        foreach ($GLOBALS['deferred_mail_queue'] ?? array() as $queued) {
            try { $queued(); } catch (\Throwable $e) { error_log('Deferred mail error: ' . $e->getMessage()); }
        }
        $GLOBALS['deferred_mail_queue'] = array();
    });
}

function sendAccountChangeEmail($snapshot, $kind, $reason = '', $changed = array(), $extraEmails = array(), $beforeSnapshot = null) {
    queueDeferredMail(function () use ($snapshot, $kind, $reason, $changed, $extraEmails, $beforeSnapshot) {
        sendAccountChangeEmailNow($snapshot, $kind, $reason, $changed, $extraEmails, $beforeSnapshot);
    });
    return true;
}

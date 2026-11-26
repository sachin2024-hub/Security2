<?php
session_start();
header('Content-Type: application/json');
date_default_timezone_set('Asia/Manila');

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/mailer.php';

ensurePasswordOtpTable($conn);

/** OTP lifetime in seconds — must match frontend countdown source (expires_in from server). */
define('OTP_TTL_SECONDS', 600);

$action = trim($_POST['action'] ?? $_GET['action'] ?? 'request');

function jsonOut($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

/**
 * Parse expires_at to a Unix timestamp using the same timezone used when creating OTPs.
 */
function otpExpiresUnix($expiresAt) {
    if ($expiresAt === null || $expiresAt === '') {
        return 0;
    }
    if (is_numeric($expiresAt)) {
        $n = (int)$expiresAt;
        // Support accidental millisecond values.
        return $n > 1e12 ? (int)floor($n / 1000) : $n;
    }
    try {
        $dt = new DateTimeImmutable((string)$expiresAt, new DateTimeZone(date_default_timezone_get()));
        return $dt->getTimestamp();
    } catch (Exception $e) {
        $ts = strtotime((string)$expiresAt);
        return $ts === false ? 0 : $ts;
    }
}

/**
 * Remaining seconds until expires_at (server clock).
 */
function otpSecondsRemaining($expiresAt) {
    $ts = otpExpiresUnix($expiresAt);
    if ($ts <= 0) {
        return 0;
    }
    return max(0, $ts - time());
}

function otpIsExpired($expiresAt) {
    return otpSecondsRemaining($expiresAt) <= 0;
}

function findResetUser($conn, $idNumber) {
    $sql = "SELECT first_name, last_name, username, email, id_number, employee_id, role, account_status
            FROM users
            WHERE LOWER(id_number) = LOWER(?) OR LOWER(IFNULL(employee_id, '')) = LOWER(?)
            LIMIT 1";
    $stmt = $conn->prepare($sql);
    if (!$stmt) {
        return null;
    }
    $stmt->bind_param('ss', $idNumber, $idNumber);
    $stmt->execute();
    $user = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    return $user ?: null;
}

function blockedResetMessage($user) {
    $role = $user['role'] ?? 'user';
    if ($role === 'super_admin') {
        return 'This Super Administrator account is blocked and cannot reset the password. Contact the current Super Administrator.';
    }
    if ($role === 'admin') {
        return 'This Administrator account is blocked and cannot reset the password. Contact a Super Administrator.';
    }
    return 'This account is blocked and cannot reset the password. Contact an Administrator or Super Administrator.';
}

function assertResetAllowed($user) {
    if (($user['account_status'] ?? 'active') === 'blocked') {
        jsonOut(array('status' => 'error', 'reason' => 'blocked', 'message' => blockedResetMessage($user)), 403);
    }
}

function resetUserKey($user) {
    return trim((string)($user['id_number'] ?? $user['employee_id'] ?? $user['id'] ?? ''));
}

function createAndSendOtp($conn, $user, $requireExpired = false) {
    $recent = $conn->prepare("SELECT created_at, expires_at, used FROM password_otps WHERE user_id=? ORDER BY id DESC LIMIT 1");
    if ($recent) {
        $uid = resetUserKey($user);
        $recent->bind_param('s', $uid);
        $recent->execute();
        $last = $recent->get_result()->fetch_assoc();
        $recent->close();
        if ($requireExpired) {
            if ($last && (int)($last['used'] ?? 0) === 0 && otpSecondsRemaining($last['expires_at']) > 0) {
                $wait = max(1, otpSecondsRemaining($last['expires_at']));
                return array(
                    'wait' => $wait,
                    'message' => 'Your OTP is still valid. Wait until it expires before requesting a new one.'
                );
            }
        } elseif ($last && strtotime($last['created_at']) > time() - 60) {
            $wait = 60 - (time() - strtotime($last['created_at']));
            return array(
                'wait' => max(1, $wait),
                'message' => 'Please wait before requesting another OTP.'
            );
        }
    }

    $uid = resetUserKey($user);
    $conn->query("UPDATE password_otps SET used=1 WHERE user_id='" . $conn->real_escape_string($uid) . "' AND used=0");

    $otp = (string)random_int(100000, 999999);
    $hash = password_hash($otp, PASSWORD_DEFAULT);
    $expiresTs = time() + OTP_TTL_SECONDS;
    $expires = date('Y-m-d H:i:s', $expiresTs);
    $email = $user['email'];
    $ins = $conn->prepare('INSERT INTO password_otps (user_id, email, otp_hash, expires_at) VALUES (?,?,?,?)');
    $ins->bind_param('ssss', $uid, $email, $hash, $expires);
    if (!$ins->execute()) {
        return 'Could not create OTP. Please try again.';
    }
    $otpId = (int)$conn->insert_id;
    $ins->close();

    $name = trim(($user['first_name'] ?? '') . ' ' . ($user['last_name'] ?? ''));
    $sent = sendOtpEmail($email, $name, $otp);
    if ($sent !== true) {
        // Invalidate the unused OTP so a failed send cannot leave a valid code with a short remaining life.
        $conn->query('UPDATE password_otps SET used=1 WHERE id=' . (int)$otpId);
        return $sent;
    }

    $_SESSION['reset_user_id'] = $uid;
    $_SESSION['reset_username'] = $user['username'];
    $_SESSION['reset_id_number'] = $user['id_number'] ?: $user['employee_id'];
    $_SESSION['reset_email'] = $email;
    $_SESSION['otp_id'] = $otpId;
    $_SESSION['otp_verified'] = false;

    // Remaining time from the stored expires_at (after email send), not a fresh TTL.
    return array(
        'ok' => true,
        'expires_in' => otpSecondsRemaining($expires),
        'expires_at' => $expiresTs,
        'otp_id' => $otpId
    );
}

if ($action === 'request' || $action === 'resend') {
    if ($action === 'resend') {
        $uid = trim((string)($_SESSION['reset_user_id'] ?? ''));
        if ($uid === '' || $uid === '0') {
            jsonOut(array('status' => 'error', 'message' => 'Start forgot password again.'), 400);
        }
        $stmt = $conn->prepare('SELECT id_number, first_name, last_name, username, email, employee_id, role, account_status FROM users WHERE id_number=? LIMIT 1');
        $stmt->bind_param('s', $uid);
        $stmt->execute();
        $user = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$user) {
            jsonOut(array('status' => 'error', 'message' => 'Account not found.'), 404);
        }
        assertResetAllowed($user);
    } else {
        $idNumber = trim($_POST['id_number'] ?? $_POST['id'] ?? '');
        if ($idNumber === '') {
            jsonOut(array('status' => 'error', 'message' => 'ID Number is required.'), 400);
        }
        if (!preg_match('/^[A-Za-z0-9-]+$/', $idNumber)) {
            jsonOut(array('status' => 'error', 'message' => 'Enter a valid ID Number.'), 400);
        }
        $user = findResetUser($conn, $idNumber);
        if (!$user) {
            jsonOut(array('status' => 'error', 'message' => 'This ID Number is not registered to an approved account.'), 404);
        }
        assertResetAllowed($user);
        $email = trim((string)($user['email'] ?? ''));
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            jsonOut(array('status' => 'error', 'message' => 'This ID has no registered Gmail. Contact the administrator.'), 400);
        }
    }

    $result = createAndSendOtp($conn, $user, $action === 'resend');
    if (is_array($result) && isset($result['wait'])) {
        jsonOut(array(
            'status' => 'error',
            'message' => $result['message'],
            'resend_in' => (int)$result['wait'],
            'expires_in' => (int)$result['wait']
        ), 400);
    }
    if (!is_array($result) || empty($result['ok'])) {
        jsonOut(array('status' => 'error', 'message' => is_string($result) ? $result : 'Could not send OTP.'), 400);
    }

    jsonOut(array(
        'status' => 'success',
        'message' => 'OTP sent to ' . maskEmail($user['email']) . '. Check your Gmail.',
        'masked_email' => maskEmail($user['email']),
        'id_number' => $user['id_number'] ?: ($user['employee_id'] ?? ''),
        'redirect' => '../html/verify-otp.html',
        'resend_wait' => 0,
        'expires_in' => (int)$result['expires_in'],
        'expires_at' => (int)$result['expires_at']
    ));
}

if ($action === 'verify') {
    $uid = trim((string)($_SESSION['reset_user_id'] ?? ''));
    $otp = preg_replace('/\D/', '', (string)($_POST['otp'] ?? ''));
    if ($uid === '' || $uid === '0') {
        jsonOut(array('status' => 'error', 'message' => 'Start forgot password again.'), 400);
    }
    if (strlen($otp) !== 6) {
        jsonOut(array('status' => 'error', 'message' => 'Enter the 6-digit OTP sent to your email.'), 400);
    }

    // Latest active (unused) OTP for this account — source of truth for expiry.
    $stmt = $conn->prepare('SELECT * FROM password_otps WHERE user_id=? AND used=0 ORDER BY id DESC LIMIT 1');
    if (!$stmt) {
        jsonOut(array('status' => 'error', 'message' => 'Could not verify OTP. Please try again.'), 500);
    }
    $stmt->bind_param('s', $uid);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        jsonOut(array('status' => 'error', 'message' => 'OTP not found. Request a new code.'), 404);
    }

    // Expire check BEFORE comparing the code (same expires_at the countdown uses).
    if (otpIsExpired($row['expires_at'])) {
        jsonOut(array(
            'status' => 'error',
            'reason' => 'expired',
            'message' => 'OTP expired. Please resend a new code.',
            'expires_in' => 0
        ), 400);
    }

    if ((int)($row['attempts'] ?? 0) >= 5) {
        jsonOut(array('status' => 'error', 'message' => 'Too many incorrect attempts. Request a new code.'), 400);
    }

    if (!password_verify($otp, $row['otp_hash'])) {
        $conn->query('UPDATE password_otps SET attempts=attempts+1 WHERE id=' . (int)$row['id']);
        jsonOut(array(
            'status' => 'error',
            'reason' => 'invalid',
            'message' => 'Invalid OTP. Please try again.',
            'expires_in' => otpSecondsRemaining($row['expires_at'])
        ), 400);
    }

    $conn->query('UPDATE password_otps SET used=1 WHERE id=' . (int)$row['id']);
    $_SESSION['otp_id'] = (int)$row['id'];
    $_SESSION['otp_verified'] = true;
    $_SESSION['questions_verified'] = false;
    jsonOut(array(
        'status' => 'success',
        'message' => 'OTP verified. Answer your security questions next.',
        'id_number' => (string)($_SESSION['reset_id_number'] ?? ''),
        'redirect' => '../html/auth-questions.html?id=' . urlencode((string)($_SESSION['reset_id_number'] ?? ''))
    ));
}

if ($action === 'status') {
    $expiresIn = 0;
    $expiresAt = 0;
    $resendIn = 0;
    $uid = trim((string)($_SESSION['reset_user_id'] ?? ''));
    $otpId = (int)($_SESSION['otp_id'] ?? 0);
    $otpRow = null;
    if ($uid !== '' && $uid !== '0') {
        $st = $conn->prepare('SELECT id, created_at, expires_at, used FROM password_otps WHERE user_id=? AND used=0 ORDER BY id DESC LIMIT 1');
        if ($st) {
            $st->bind_param('s', $uid);
            $st->execute();
            $otpRow = $st->get_result()->fetch_assoc();
            $st->close();
        }
    } elseif ($otpId > 0) {
        $st = $conn->prepare('SELECT id, created_at, expires_at, used FROM password_otps WHERE id=? LIMIT 1');
        if ($st) {
            $st->bind_param('i', $otpId);
            $st->execute();
            $otpRow = $st->get_result()->fetch_assoc();
            $st->close();
            if ($otpRow && (int)$otpRow['used'] === 1) {
                $otpRow = null;
            }
        }
    }
    if ($otpRow) {
        $expiresIn = otpSecondsRemaining($otpRow['expires_at']);
        $expiresAt = otpExpiresUnix($otpRow['expires_at']);
        if ($_SESSION['otp_id'] ?? 0) {
            // keep session otp_id aligned with latest active row
            $_SESSION['otp_id'] = (int)$otpRow['id'];
        }
    }
    jsonOut(array(
        'status' => 'success',
        'otp_verified' => !empty($_SESSION['otp_verified']),
        'questions_verified' => !empty($_SESSION['questions_verified']),
        'id_number' => (string)($_SESSION['reset_id_number'] ?? ''),
        'username' => (string)($_SESSION['reset_username'] ?? ''),
        'expires_in' => $expiresIn,
        'expires_at' => $expiresAt,
        'resend_in' => $resendIn
    ));
}

if ($action === 'confirm_questions') {
    if (empty($_SESSION['otp_verified']) || empty($_SESSION['reset_user_id'])) {
        jsonOut(array('status' => 'error', 'message' => 'Verify the OTP first.'), 400);
    }
    $_SESSION['questions_verified'] = true;
    jsonOut(array(
        'status' => 'success',
        'message' => 'Security questions verified.',
        'redirect' => '../html/change-password.html?id=' . urlencode((string)($_SESSION['reset_id_number'] ?? ''))
    ));
}

jsonOut(array('status' => 'error', 'message' => 'Invalid action.'), 400);

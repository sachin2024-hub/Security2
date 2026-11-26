<?php
session_start();
require_once __DIR__ . '/auth.php';
ensurePendingRegistrationsTable($conn);

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request method.']);
}

$pid = currentPendingRegistrationId();
if ($pid < 1 && empty($_SESSION['user_id'])) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Please log in first.'], 401);
}

$fn = trim($_POST['fname'] ?? '');
$mn = trim($_POST['MiddleName'] ?? '');
$ln = trim($_POST['LastName'] ?? '');
$sx = trim($_POST['suffix'] ?? '');
$bd = trim($_POST['birthday'] ?? '');
$age = (int)($_POST['Age'] ?? 0);
$gd = trim($_POST['gender'] ?? '');
$street = trim($_POST['Street'] ?? '');
$br = trim($_POST['barangay'] ?? '');
$ct = trim($_POST['City'] ?? '');
$pv = trim($_POST['Province'] ?? '');
$co = trim($_POST['Country'] ?? '');
$zp = trim($_POST['ZipCode'] ?? '');

if ($fn === '' || $ln === '' || $bd === '' || $gd === '' || $street === '' || $br === '' || $ct === '' || $pv === '' || $co === '' || $zp === '') {
    jsonResponse(['status' => 'error', 'message' => 'Please complete all required fields.']);
}

if ($pid > 0) {
    $row = fetchPendingRegistration($conn, $pid);
    if (!$row) {
        jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Account not found.']);
    }
    if ((int)($row['must_change_password'] ?? 0) === 1) {
        jsonResponse([
            'status' => 'error',
            'message' => 'You must change the default password first.',
            'redirect' => '../html/force-change-password.html'
        ]);
    }
    if (!isPresetAccountEmail($row['email'] ?? '')) {
        jsonResponse(['status' => 'error', 'message' => 'This account has no email on file. Ask the Super Administrator to recreate the account with an email.']);
    }

    // Keep the email set during account creation — do not update email.
    $up = $conn->prepare("UPDATE pending_registrations SET first_name=?, middle_name=?, last_name=?, suffix=?, birthday=?, age=?, gender=?, street=?, barangay=?, city=?, province=?, country=?, zip_code=? WHERE id=?");
    if (!$up) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save your information. Please try again.']);
    }
    $up->bind_param('sssssisssssssi', $fn, $mn, $ln, $sx, $bd, $age, $gd, $street, $br, $ct, $pv, $co, $zp, $pid);
    if (!$up->execute()) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save your information. Please try again.']);
    }
    $up->close();

    $_SESSION['full_name'] = trim($fn . ' ' . $ln);
    $_SESSION['setup_questions_pending_id'] = $pid;

    jsonResponse([
        'status' => 'success',
        'message' => 'Information saved. Please set your security questions next.',
        'redirect' => '../html/question.html?setup=1'
    ]);
}

$uid = currentUserId();
ensureSaHandoverSupport($conn);
$st = $conn->prepare("SELECT id_number, username, role, email, registration_status, IFNULL(designated_super_admin,0) AS designated_super_admin FROM users WHERE id_number=? LIMIT 1");
if (!$st) {
    jsonResponse(['status' => 'error', 'message' => 'Could not load your account. Please try again.']);
}
$st->bind_param('s', $uid);
$st->execute();
$me = $st->get_result()->fetch_assoc();
$st->close();
if (!$me) {
    jsonResponse(['status' => 'error', 'message' => 'Account not found.']);
}
if (currentMustChangePassword($conn, $uid)) {
    jsonResponse([
        'status' => 'error',
        'message' => 'You must change the default password first.',
        'redirect' => '../html/force-change-password.html'
    ]);
}
if (($me['registration_status'] ?? '') !== 'needs_profile') {
    jsonResponse(['status' => 'error', 'message' => 'This account does not need profile setup.']);
}
if (!isPresetAccountEmail($me['email'] ?? '')) {
    jsonResponse(['status' => 'error', 'message' => 'This account has no email on file. Ask the Super Administrator to recreate the account with an email.']);
}

// Keep the email set during account creation — do not update email.
$up = $conn->prepare("UPDATE users SET first_name=?, middle_name=?, last_name=?, suffix=?, birthday=?, age=?, gender=?, street=?, barangay=?, city=?, province=?, country=?, zip_code=?, registration_status='incomplete' WHERE id_number=? AND registration_status='needs_profile'");
$up->bind_param('sssssissssssss', $fn, $mn, $ln, $sx, $bd, $age, $gd, $street, $br, $ct, $pv, $co, $zp, $uid);
if (!$up || !$up->execute()) {
    jsonResponse(['status' => 'error', 'message' => 'Could not save your information. Please try again.']);
}
$up->close();

$_SESSION['user_id'] = $uid;
$_SESSION['username'] = $me['username'] ?? '';
$_SESSION['full_name'] = trim($fn . ' ' . $ln);
$_SESSION['role'] = $me['role'] ?? 'user';
$_SESSION['setup_questions_user_id'] = $uid;

logAction($conn, $uid, 'update_information', '', array(
    'module' => 'profile',
    'target' => accountLogTarget($conn, $uid),
    'target_id' => (string)$uid,
    'target_type' => 'account'
));

jsonResponse([
    'status' => 'success',
    'message' => 'Information saved. Please set your security questions next.',
    'redirect' => '../html/question.html?setup=1'
]);

<?php
session_start();
require_once __DIR__ . '/auth.php';
ensurePendingRegistrationsTable($conn);

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request method.']);
}

$pid = currentPendingRegistrationId();
$uid = currentUserId();
if ($pid < 1 && empty($_SESSION['user_id'])) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Please log in first.'], 401);
}

$newPassword = (string)($_POST['new_password'] ?? '');
$confirmPassword = (string)($_POST['confirm_password'] ?? '');

if ($newPassword === '' || $confirmPassword === '') {
    jsonResponse(['status' => 'error', 'message' => 'All fields are required.']);
}

if ($newPassword !== $confirmPassword) {
    jsonResponse(['status' => 'error', 'message' => 'New password and confirmation do not match.']);
}

if (!passwordMeetsPolicy($newPassword)) {
    jsonResponse(['status' => 'error', 'message' => 'Password must be 8 to 20 characters and include uppercase, lowercase, number, and special character.']);
}

if ($pid > 0) {
    $row = fetchPendingRegistration($conn, $pid);
    if (!$row) {
        jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Account not found.']);
    }
    if ((int)($row['must_change_password'] ?? 0) !== 1) {
        echo json_encode(pendingOnboardingPayload($row));
        exit();
    }
    $hashed = password_hash($newPassword, PASSWORD_DEFAULT);
    $up = $conn->prepare("UPDATE pending_registrations SET password=?, must_change_password=0 WHERE id=?");
    if (!$up) {
        jsonResponse(['status' => 'error', 'message' => 'Could not update password. Please try again.']);
    }
    $up->bind_param('si', $hashed, $pid);
    if (!$up->execute()) {
        jsonResponse(['status' => 'error', 'message' => 'Could not update password. Please try again.']);
    }
    $up->close();
    $row['must_change_password'] = 0;
    $row['password'] = $hashed;
    echo json_encode(pendingOnboardingPayload($row));
    exit();
}

ensureMustChangePasswordColumn($conn);

if (!currentMustChangePassword($conn, $uid)) {
    $st = $conn->prepare("SELECT id_number, username, first_name, middle_name, last_name, suffix, registration_status, role FROM users WHERE id_number=? LIMIT 1");
    $st->bind_param('s', $uid);
    $st->execute();
    $user = $st->get_result()->fetch_assoc();
    $st->close();
    jsonResponse([
        'status' => 'success',
        'redirect' => afterLoginRedirect($conn, $user ?: ['id' => $uid], $user['role'] ?? ($_SESSION['role'] ?? 'user'))
    ]);
}

$st = $conn->prepare("SELECT id_number, username, first_name, middle_name, last_name, suffix, password, registration_status, role FROM users WHERE id_number=? LIMIT 1");
if (!$st) {
    jsonResponse(['status' => 'error', 'message' => 'Could not update password. Please try again.']);
}
$st->bind_param('s', $uid);
$st->execute();
$user = $st->get_result()->fetch_assoc();
$st->close();
if (!$user) {
    jsonResponse(['status' => 'error', 'message' => 'Account not found.']);
}

if (passwordWasUsed($conn, $uid, $newPassword)) {
    jsonResponse(['status' => 'error', 'message' => 'You cannot reuse a current or previous password. Please choose a new one.']);
}
rememberOldPassword($conn, $uid);
$hashed = password_hash($newPassword, PASSWORD_DEFAULT);
$up = $conn->prepare("UPDATE users SET password=?, must_change_password=0 WHERE id_number=?");
if (!$up) {
    jsonResponse(['status' => 'error', 'message' => 'Could not update password. Please try again.']);
}
$up->bind_param('ss', $hashed, $uid);
if (!$up->execute()) {
    jsonResponse(['status' => 'error', 'message' => 'Could not update password. Please try again.']);
}
$up->close();

logAction($conn, $uid, 'change_password', '', array('module' => 'auth'));

$st = $conn->prepare("SELECT id_number, username, first_name, middle_name, last_name, suffix, registration_status, role FROM users WHERE id_number=? LIMIT 1");
if ($st) {
    $st->bind_param('s', $uid);
    $st->execute();
    $fresh = $st->get_result()->fetch_assoc();
    $st->close();
    if ($fresh) {
        $user = $fresh;
    }
}
unset($user['password']);
jsonResponse(onboardingPayload($conn, $user, $user['role'] ?? ($_SESSION['role'] ?? 'user')));

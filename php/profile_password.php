<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

requireLogin();

$current = (string)($_POST['current_password'] ?? '');
$new = (string)($_POST['new_password'] ?? '');
$confirm = (string)($_POST['confirm_password'] ?? '');

if ($current === '' || $new === '' || $confirm === '') {
    jsonResponse(['status' => 'error', 'message' => 'All fields are required.']);
}
if (!verifyCurrentUserPassword($conn, $current)) {
    jsonResponse(['status' => 'error', 'message' => 'Current password is incorrect.']);
}
if ($new !== $confirm) {
    jsonResponse(['status' => 'error', 'message' => 'New password and confirmation do not match.']);
}
if ($new === $current) {
    jsonResponse(['status' => 'error', 'message' => 'New password must be different from the current password.']);
}
if (strlen($new) < 8
    || !preg_match('/[A-Z]/', $new) || !preg_match('/[a-z]/', $new)
    || !preg_match('/\d/', $new) || !preg_match('/[^A-Za-z0-9]/', $new)) {
    jsonResponse(['status' => 'error', 'message' => 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a special character.']);
}
if (preg_match('/\s/', $new)) {
    jsonResponse(['status' => 'error', 'message' => 'Password must not contain spaces.']);
}

$uid = currentUserId();
if (passwordWasUsed($conn, $uid, $new)) {
    jsonResponse(['status' => 'error', 'message' => 'You cannot reuse a current or previous password. Please choose a new one.']);
}
rememberOldPassword($conn, $uid);
$hash = password_hash($new, PASSWORD_DEFAULT);
$st = $conn->prepare('UPDATE users SET password=? WHERE id_number=?');
$st->bind_param('ss', $hash, $uid);
if (!$st->execute()) {
    jsonResponse(['status' => 'error', 'message' => 'Could not change password. Please try again.']);
}
$st->close();
if (function_exists('logAction')) {
    logAction($conn, $uid, 'change_password', '', array('module' => 'profile'));
}
jsonResponse(['status' => 'success', 'message' => 'Password changed successfully.']);

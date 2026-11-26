<?php
require_once __DIR__ . '/auth.php';

if (!empty($_SESSION['user_id'])) {
    // Expired or replaced sessions are reported as logged out; a live poll counts as activity.
    if (enforceLoginSessionActive($conn, false)) {
        jsonResponse(['status' => 'success', 'logged_in' => false]);
    }
    touchLoginSession($conn);
}
if (empty($_SESSION['user_id'])) {
    jsonResponse(['status' => 'success', 'logged_in' => false]);
}

$role = $_SESSION['role'] ?? 'user';
$redirect = roleRedirect($role);
if (currentMustChangePassword($conn)) {
    $redirect = '../html/force-change-password.html';
} elseif (currentNeedsProfile($conn)) {
    $redirect = '../html/complete-profile.html';
}
jsonResponse([
    'status' => 'success',
    'logged_in' => true,
    'role' => $role,
    'redirect' => $redirect
]);

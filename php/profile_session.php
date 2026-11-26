<?php
session_start();
require_once __DIR__ . '/auth.php';
ensurePendingRegistrationsTable($conn);

header('Content-Type: application/json');

$pid = currentPendingRegistrationId();
if ($pid > 0) {
    $row = fetchPendingRegistration($conn, $pid);
    if (!$row) {
        jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Please log in first.'], 401);
    }
    if ((int)($row['must_change_password'] ?? 0) === 1) {
        jsonResponse([
            'status' => 'need_password',
            'redirect' => '../html/force-change-password.html',
            'message' => 'You must change the default password first.'
        ]);
    }
    if (!pendingNeedsProfile($row)) {
        $next = pendingOnboardingRedirect($row);
        jsonResponse([
            'status' => 'complete',
            'redirect' => $next !== '' ? $next : '../html/login.html'
        ]);
    }
    jsonResponse([
        'status' => 'success',
        'user' => [
            'id' => (int)$row['id'],
            'first_name' => $row['first_name'] ?? '',
            'last_name' => $row['last_name'] ?? '',
            'username' => $row['username'] ?? '',
            'id_number' => $row['id_number'] ?? '',
            'employee_id' => $row['id_number'] ?? '',
            'email' => $row['email'] ?? '',
            'role' => $row['role'] ?? 'user'
        ]
    ]);
}

if (empty($_SESSION['user_id'])) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Please log in first.'], 401);
}

$uid = currentUserId();
$st = $conn->prepare("SELECT id_number, first_name, last_name, username, employee_id, email, role, registration_status FROM users WHERE id_number=? LIMIT 1");
$st->bind_param('s', $uid);
$st->execute();
$user = $st->get_result()->fetch_assoc();
$st->close();
if (!$user) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Account not found.'], 404);
}

if (currentMustChangePassword($conn, $uid)) {
    jsonResponse([
        'status' => 'need_password',
        'redirect' => '../html/force-change-password.html',
        'message' => 'You must change the default password first.'
    ]);
}

markCreatedAccountNeedsProfile($conn, $user);
if (($user['registration_status'] ?? '') !== 'needs_profile') {
    jsonResponse([
        'status' => 'complete',
        'redirect' => roleRedirect(effectiveLoginRole($conn, accountIdFromRow($user), $user['role'] ?? 'user')),
        'user' => $user
    ]);
}

jsonResponse(['status' => 'success', 'user' => $user]);

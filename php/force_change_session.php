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
    if ((int)($row['must_change_password'] ?? 0) !== 1) {
        $next = pendingOnboardingRedirect($row);
        if ($next === '') {
            jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Your registration is pending approval by a Super Administrator or an Administrator. Please wait.']);
        }
        jsonResponse(['status' => 'success', 'redirect' => $next]);
    }
    jsonResponse([
        'status' => 'success',
        'user' => [
            'username' => $row['username'] ?? '',
            'id_number' => $row['id_number'] ?? '',
            'role' => $row['role'] ?? 'user'
        ]
    ]);
}

if (empty($_SESSION['user_id'])) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Please log in first.'], 401);
}

$uid = currentUserId();
$st = $conn->prepare("SELECT id_number, username, employee_id, role, registration_status, first_name, middle_name, last_name, suffix FROM users WHERE id_number=? LIMIT 1");
if (!$st) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Account not found.'], 404);
}
$st->bind_param('s', $uid);
$st->execute();
$user = $st->get_result()->fetch_assoc();
$st->close();
if (!$user) {
    jsonResponse(['status' => 'error', 'redirect' => '../html/login.html', 'message' => 'Account not found.'], 404);
}

if (!currentMustChangePassword($conn, $uid)) {
    jsonResponse([
        'status' => 'success',
        'redirect' => afterLoginRedirect($conn, $user, $user['role'] ?? ($_SESSION['role'] ?? 'user'))
    ]);
}

jsonResponse([
    'status' => 'success',
    'user' => [
        'username' => $user['username'] ?? '',
        'id_number' => $user['id_number'] ?: ($user['employee_id'] ?? ''),
        'role' => $user['role'] ?? 'user'
    ]
]);

<?php
require_once __DIR__ . '/auth.php';

requireLogin(); // also closes expired/replaced sessions and rejects blocked or deleted accounts

$role = $_SESSION['role'] ?? 'user';
if ($role !== 'user') {
    jsonResponse([
        'status' => 'error',
        'message' => 'Player pages are for user accounts only.',
        'redirect' => roleRedirect($role)
    ], 403);
}

require __DIR__ . '/logs_handler.php';

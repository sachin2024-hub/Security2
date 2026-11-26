<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

/** @var mysqli $conn Database connection created in db.php */
global $conn;

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request method.'], 400);
}

if (!hasUserKey(currentUserId())) {
    jsonResponse(['status' => 'error', 'message' => 'Please log in first.'], 401);
}

$role = $_SESSION['role'] ?? '';
if (!in_array($role, array('super_admin', 'admin'), true)) {
    jsonResponse(['status' => 'error', 'message' => 'Not allowed.'], 403);
}

requireCurrentUserPassword($conn);
jsonResponse(['status' => 'success', 'message' => 'Password confirmed.']);

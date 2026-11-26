<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

/** @var mysqli $conn Database connection created in db.php */
global $conn;

if (!empty($_SESSION['user_id'])) {
    recordLogout($conn, userKey($_SESSION['user_id'] ?? ''));
}

$_SESSION = array();

if (ini_get("session.use_cookies")) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', time() - 42000,
        $params["path"],
        $params["domain"],
        $params["secure"],
        $params["httponly"]
    );
}

session_destroy();

header("Location: ../html/login.html");
exit();

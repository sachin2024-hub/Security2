<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireLogin();
if (($_SESSION['role'] ?? '') === 'super_admin') {
    jsonResponse(['status' => 'need_profile', 'redirect' => '../../super_admin/html/dashboard.html']);
}
requireRole('admin');
if (currentMustChangePassword($conn)) {
    jsonResponse(['status' => 'need_password', 'redirect' => '../../html/force-change-password.html']);
}
if (currentNeedsProfile($conn)) {
    jsonResponse(['status' => 'need_profile', 'redirect' => '../../html/complete-profile.html']);
}
if (currentNeedsQuestions($conn)) {
    jsonResponse(['status' => 'need_questions', 'redirect' => '../../html/question.html?setup=1']);
}
jsonResponse(['status' => 'success', 'user' => [
    'id' => $_SESSION['user_id'],
    'username' => $_SESSION['username'],
    'full_name' => $_SESSION['full_name'] ?? $_SESSION['username'],
    'role' => $_SESSION['role'],
    'privileges' => currentPrivileges()
]]);

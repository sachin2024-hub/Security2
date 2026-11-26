<?php
session_start();
header('Content-Type: application/json');

require_once 'db.php';
require_once __DIR__ . '/auth.php';

// Get user ID from session (either from login or from forgot password flow)
$userId = $_SESSION['user_id'] ?? null;
$fromForgot = !empty($_SESSION['otp_verified']) && !empty($_SESSION['reset_user_id']) && !empty($_SESSION['questions_verified']);
if (!$userId && $fromForgot) {
    $userId = $_SESSION['reset_user_id'];
}
$userId = is_string($userId) || is_numeric($userId) ? trim((string)$userId) : '';

if ($userId === '' || $userId === '0') {
    echo json_encode([
        'success' => false,
        'message' => 'Please verify the OTP and security questions first.'
    ]);
    exit;
}

// Get form data
$newPassword = $_POST['new_password'] ?? '';
$confirmPassword = $_POST['confirm_password'] ?? '';

// Validate input
if (empty($newPassword) || empty($confirmPassword)) {
    echo json_encode([
        'success' => false,
        'message' => 'All fields are required.'
    ]);
    exit;
}

// Check if new password matches confirmation
if ($newPassword !== $confirmPassword) {
    echo json_encode([
        'success' => false,
        'message' => 'New password and confirmation do not match.'
    ]);
    exit;
}

// Validate password strength
if (strlen($newPassword) < 8) {
    echo json_encode([
        'success' => false,
        'message' => 'Password must be at least 8 characters long.'
    ]);
    exit;
}

// Check for password requirements
if (!preg_match('/[A-Z]/', $newPassword) || 
    !preg_match('/[a-z]/', $newPassword) || 
    !preg_match('/\d/', $newPassword) || 
    !preg_match('/[^A-Za-z0-9]/', $newPassword)) {
    echo json_encode([
        'success' => false,
        'message' => 'Password must include at least one uppercase letter, one lowercase letter, one number, and one special character.'
    ]);
    exit;
}

try {
    // Verify user exists
    $stmt = $conn->prepare("SELECT id_number FROM users WHERE id_number = ?");
    $stmt->bind_param("s", $userId);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows === 0) {
        echo json_encode([
            'success' => false,
            'message' => 'User not found.'
        ]);
        exit;
    }
    
    $stmt->close();
    
    if (passwordWasUsed($conn, $userId, $newPassword)) {
        echo json_encode(['success' => false, 'message' => 'You cannot reuse a current or previous password. Please choose a new one.']);
        exit;
    }
    rememberOldPassword($conn, $userId);

    // Hash the new password
    $hashedPassword = password_hash($newPassword, PASSWORD_DEFAULT);
    
    // Update password in database
    $updateStmt = $conn->prepare("UPDATE users SET password = ? WHERE id_number = ?");
    $updateStmt->bind_param("ss", $hashedPassword, $userId);
    
    if ($updateStmt->execute()) {
        $isReset = !empty($fromForgot);
        logAction($conn, $userId, $isReset ? 'reset_password' : 'change_password', '', array(
            'module' => 'auth',
            'allow_external_actor' => true
        ));
        // Clear reset session if it exists
        if (isset($_SESSION['reset_user_id'])) {
            unset($_SESSION['reset_user_id']);
            unset($_SESSION['reset_username']);
            unset($_SESSION['reset_id_number']);
            unset($_SESSION['reset_email']);
            unset($_SESSION['otp_id']);
            unset($_SESSION['otp_verified']);
            unset($_SESSION['questions_verified']);
        }
        
        // Log out the user after password change (if logged in)
        if (isset($_SESSION['user_id'])) {
            session_unset();
            session_destroy();
        }
        
        echo json_encode([
            'success' => true,
            'message' => 'Password changed successfully. Redirecting to login...',
            'redirect' => '../html/login.html'
        ]);
    } else {
        throw new Exception("Failed to update password.");
    }
    
    $updateStmt->close();
    $conn->close();
    
} catch (Exception $e) {
    error_log("Password change error: " . $e->getMessage());
    
    echo json_encode([
        'success' => false,
        'message' => 'An error occurred while changing your password. Please try again.'
    ]);
}
<?php
session_start();
include 'db.php';
require_once __DIR__ . '/auth.php';
ensurePendingRegistrationsTable($conn);
ensureSaHandoverSupport($conn);

header('Content-Type: application/json');

if ($_SERVER["REQUEST_METHOD"] != "POST") {
    echo json_encode(["status" => "error", "message" => "Invalid request method."]);
    exit();
}

$username = $_POST['username'] ?? '';
$password = $_POST['password'] ?? '';

if (empty($username) || empty($password)) {
    echo json_encode(["status" => "error", "message" => "Username and password are required."]);
    exit();
}

$sql = "SELECT id_number, username, password, registration_status, first_name, middle_name, last_name, suffix, employee_id, role, account_status, approval_status FROM users WHERE username = ?";
$stmt = $conn->prepare($sql);

if (!$stmt) {
    $sql = "SELECT id_number, username, password, registration_status, first_name, last_name, role FROM users WHERE username = ?";
    $stmt = $conn->prepare($sql);
}

if (!$stmt) {
    echo json_encode(["status" => "error", "message" => "Login error. Please try again."]);
    exit();
}

$stmt->bind_param("s", $username);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    ensurePendingRegistrationsTable($conn);
    $pendingStmt = $conn->prepare("SELECT * FROM pending_registrations WHERE username = ? LIMIT 1");
    if ($pendingStmt) {
        $pendingStmt->bind_param('s', $username);
        $pendingStmt->execute();
        $pending = $pendingStmt->get_result()->fetch_assoc();
        $pendingStmt->close();
        if ($pending && password_verify($password, $pending['password'])) {
            if (($pending['status'] ?? 'pending') === 'rejected') {
                echo json_encode([
                    "status" => "error",
                    "reason" => "rejected",
                    "message" => "Your registration was rejected. Contact Super Admin or Administrator."
                ]);
                exit();
            }
            echo json_encode(pendingOnboardingPayload($pending));
            exit();
        }
    }
    echo json_encode(["status" => "error", "message" => "Invalid password or username."]);
    exit();
}

$user = normalizeUserRow($result->fetch_assoc());
$stmt->close();

if (!password_verify($password, $user['password'])) {
    echo json_encode(["status" => "error", "message" => "Invalid password or username."]);
    exit();
}

$role = $user['role'] ?: 'user';
if (($user['account_status'] ?? 'active') === 'blocked') {
    if ($role === 'super_admin') {
        $blockedMsg = 'Your Super Administrator account has been blocked. Contact the current Super Administrator.';
    } elseif ($role === 'admin') {
        $blockedMsg = 'Your Administrator account has been blocked. Contact a Super Administrator.';
    } else {
        $blockedMsg = 'Your account has been blocked. Contact an Administrator or Super Administrator.';
    }
    echo json_encode([
        "status" => "error",
        "reason" => "blocked",
        "message" => $blockedMsg
    ]);
    exit();
}

$approval = $user['approval_status'] ?? 'approved';
if ($approval === 'rejected') {
    echo json_encode([
        "status" => "error",
        "reason" => "rejected",
        "message" => "Your registration was rejected. Contact Super Admin or Administrator."
    ]);
    exit();
}

if (incomingSuperAdminMustWait($conn, $user)) {
    echo json_encode([
        "status" => "error",
        "reason" => "super_admin_active",
        "message" => "You cannot log in yet. The current Super Administrator is still logged in. Please wait until they log out."
    ]);
    exit();
}

ensureMustChangePasswordColumn($conn);
$regStatus = $user['registration_status'] ?? '';
$onboarding = currentMustChangePassword($conn, accountIdFromRow($user))
    || $regStatus === 'needs_profile'
    || $regStatus === 'incomplete';

if ($approval === 'pending' && !$onboarding) {
    echo json_encode([
        "status" => "error",
        "reason" => "pending_approval",
        "message" => "Your registration is pending approval by a Super Administrator or an Administrator. Please wait."
    ]);
    exit();
}

echo json_encode(onboardingPayload($conn, $user, $role));

$conn->close();
?>

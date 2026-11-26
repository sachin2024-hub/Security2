<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
require_once __DIR__ . '/../../php/mailer.php';
requireRole('super_admin');
ensurePendingRegistrationsTable($conn);

header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request method.']);
}

requireCurrentUserPassword($conn);

$role = trim($_POST['role'] ?? '');
if (!in_array($role, ['super_admin', 'admin', 'user'], true)) {
    jsonResponse(['status' => 'error', 'message' => 'Please select Super Administrator, Administrator, or User.']);
}
if ($role === 'super_admin' && superAdminSuccessorExists($conn)) {
    jsonResponse(['status' => 'error', 'message' => superAdminCreateBlockedMessage()]);
}

$idNumber = trim($_POST['ID'] ?? '');
$username = trim($_POST['Username'] ?? '');
$email = strtolower(trim((string)($_POST['email'] ?? '')));
$postedPassword = (string)($_POST['password'] ?? '');
$confirmPassword = (string)($_POST['repassword'] ?? '');
if ($postedPassword === '' || $confirmPassword === '') {
    jsonResponse(['status' => 'error', 'message' => 'Temporary password and confirm password are required.']);
}
if ($postedPassword !== $confirmPassword) {
    jsonResponse(['status' => 'error', 'message' => 'Temporary passwords do not match.']);
}
if (preg_match('/\s/', $postedPassword)) {
    jsonResponse(['status' => 'error', 'message' => 'Spaces are not allowed in the password.']);
}
$pwLen = strlen($postedPassword);
if ($pwLen < 8 || $pwLen > 20) {
    jsonResponse(['status' => 'error', 'message' => 'Temporary password must be 8 to 20 characters.']);
}
$password = $postedPassword;

if ($username === '') {
    jsonResponse(['status' => 'error', 'message' => 'Username is required.']);
}

if (strlen($username) < 6 || strlen($username) > 25) {
    jsonResponse(['status' => 'error', 'message' => 'Username must be 6 to 25 characters.']);
}

if ($email === '') {
    jsonResponse(['status' => 'error', 'message' => 'Email is required.']);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || !isAllowedEmailAddress($email)) {
    jsonResponse(['status' => 'error', 'message' => emailDomainValidationMessage()]);
}

if ($idNumber === '' || idNumberTaken($conn, $idNumber)) {
    $idNumber = nextSchoolId($conn);
}

if (usernameOrEmailTaken($conn, $username, $email)) {
    jsonResponse(['status' => 'error', 'message' => 'Username or email is already used by another account.']);
}

$hashedPassword = password_hash($password, PASSWORD_DEFAULT);
$cid = currentUserId();
$empty = '';
$zero = 0;
$birthday = '2000-01-01';
$pending = 'pending';
$mustChange = 1;

if ($role === 'super_admin') {
    ensureMustChangePasswordColumn($conn);
    ensureSaHandoverSupport($conn);
    $needsProfile = 'needs_profile';
    $inactive = 'active';
    $approved = 'approved';
    $designated = 1;
    @$conn->query("UPDATE users SET designated_super_admin=0");
    $stmt = $conn->prepare("INSERT INTO users (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status, employee_id, role, account_status, approval_status, designated_super_admin, must_change_password) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    if (!$stmt) {
        jsonResponse(['status' => 'error', 'message' => 'Could not create account.']);
    }
    if (!$stmt->bind_param(
        'sssssissssssssssssssssii',
        $empty,
        $empty,
        $empty,
        $empty,
        $birthday,
        $zero,
        $empty,
        $idNumber,
        $email,
        $username,
        $hashedPassword,
        $empty,
        $empty,
        $empty,
        $empty,
        $empty,
        $empty,
        $needsProfile,
        $idNumber,
        $role,
        $inactive,
        $approved,
        $designated,
        $mustChange
    )) {
        jsonResponse(['status' => 'error', 'message' => 'Could not create Super Administrator account.']);
    }
    if (!$stmt->execute()) {
        jsonResponse(['status' => 'error', 'message' => 'Could not create account. Username or ID may already exist.']);
    }
    $stmt->close();
    $createdTarget = roleDisplayName($role) . ' ' . $username . ' (ID No. ' . $idNumber . ')';
    logAction($conn, $cid, 'create_account', "$role:$username", array('target' => $createdTarget));
    jsonResponse(notifyCreatedAccount(
        $conn,
        $cid,
        $role,
        $username,
        $idNumber,
        $email,
        $password,
        'Super Administrator account was created. You will be logged out now.'
    ) + array('force_logout' => true));
}

if ($role === 'admin') {
    $saved = insertCreatedAdministratorAccount($conn, $username, $idNumber, $hashedPassword, $cid, getInput('privileges'), $email);
    if ($saved !== true) {
        jsonResponse(['status' => 'error', 'message' => $saved]);
    }
    $createdTarget = roleDisplayName($role) . ' ' . $username . ' (ID No. ' . $idNumber . ')';
    logAction($conn, $cid, 'create_account', "$role:$username", array('target' => $createdTarget));
    jsonResponse(notifyCreatedAccount(
        $conn,
        $cid,
        $role,
        $username,
        $idNumber,
        $email,
        $password,
        'Administrator account was created. They can log in and complete their profile.'
    ));
}

$stmt = $conn->prepare("INSERT INTO pending_registrations (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, status, role, must_change_password, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
if (!$stmt) {
    jsonResponse(['status' => 'error', 'message' => 'Could not create account.']);
}

$stmt->bind_param(
    'sssssisssssssssssssis',
    $empty,
    $empty,
    $empty,
    $empty,
    $birthday,
    $zero,
    $empty,
    $idNumber,
    $email,
    $username,
    $hashedPassword,
    $empty,
    $empty,
    $empty,
    $empty,
    $empty,
    $empty,
    $pending,
    $role,
    $mustChange,
    $cid
);

if (!$stmt->execute()) {
    jsonResponse(['status' => 'error', 'message' => 'Could not create account. Username or ID may already exist.']);
}
$pendingId = (int)$conn->insert_id;
$stmt->close();

$createdTarget = roleDisplayName($role) . ' ' . $username . ' (ID No. ' . $idNumber . ')';
logAction($conn, $cid, 'create_account', "$role:$username", array('target' => $createdTarget));

jsonResponse(notifyCreatedAccount(
    $conn,
    $cid,
    $role,
    $username,
    $idNumber,
    $email,
    $password,
    'User account was saved as a pending request only. Approve it in User Registration before it appears in Account Management.'
));

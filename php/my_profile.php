<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

requireLogin();

$role = $_SESSION['role'] ?? 'user';
if ($role !== 'admin' && $role !== 'super_admin') {
    jsonResponse(['status' => 'error', 'message' => 'Not available for this account.'], 403);
}

$userId = currentUserId();
$action = getInput('action', 'get');

$c = $conn->query("SHOW COLUMNS FROM users LIKE 'photo'");
if (!$c || $c->num_rows === 0) {
    @$conn->query("ALTER TABLE users ADD COLUMN photo VARCHAR(255) DEFAULT NULL");
}

switch ($action) {
case 'get':
    $user = fetchMyProfile($conn, $userId);
    if (!$user) jsonResponse(['status' => 'error', 'message' => 'Account not found.'], 404);
    jsonResponse(['status' => 'success', 'user' => $user]);

case 'update':
    $email = strtolower(trim(getInput('email')));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        jsonResponse(['status' => 'error', 'message' => 'Please enter a valid email address.']);
    }
    $st = $conn->prepare('SELECT id_number FROM users WHERE LOWER(email)=? AND id_number<>? LIMIT 1');
    $st->bind_param('ss', $email, $userId);
    $st->execute();
    $taken = $st->get_result()->fetch_assoc();
    $st->close();
    if ($taken) jsonResponse(['status' => 'error', 'message' => 'That email is already used by another account.']);

    $map = [
        'email' => $email,
        'street' => getInput('street'), 'barangay' => getInput('barangay'),
        'city' => getInput('city'), 'province' => getInput('province'),
        'country' => getInput('country'), 'zip_code' => getInput('zip_code'),
    ];
    $sets = [];
    $params = [];
    foreach ($map as $col => $val) {
        $c = $conn->query("SHOW COLUMNS FROM users LIKE '$col'");
        if ($c && $c->num_rows > 0) {
            $sets[] = "$col=?";
            $params[] = $val;
        }
    }
    $params[] = $userId;
    $st = $conn->prepare('UPDATE users SET ' . implode(',', $sets) . ' WHERE id_number=?');
    $st->bind_param(str_repeat('s', count($params)), ...$params);
    $st->execute();
    $st->close();
    jsonResponse(['status' => 'success', 'message' => 'Profile updated.', 'user' => fetchMyProfile($conn, $userId)]);

case 'upload_photo':
    if (empty($_FILES['photo']['tmp_name'])) {
        jsonResponse(['status' => 'error', 'message' => 'Please choose a photo.']);
    }
    $tmp = $_FILES['photo']['tmp_name'];
    if (!@getimagesize($tmp)) jsonResponse(['status' => 'error', 'message' => 'File must be an image.']);
    $dir = __DIR__ . '/../uploads/profiles';
    if (!is_dir($dir)) mkdir($dir, 0777, true);
    $ext = strtolower(pathinfo($_FILES['photo']['name'], PATHINFO_EXTENSION));
    if (!in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true)) $ext = 'jpg';
    $name = 'user_' . preg_replace('/[^A-Za-z0-9_-]/', '', $userId) . '_' . time() . '.' . $ext;
    if (!move_uploaded_file($tmp, $dir . '/' . $name)) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save photo.']);
    }
    $path = 'uploads/profiles/' . $name;
    $st = $conn->prepare('UPDATE users SET photo=? WHERE id_number=?');
    $st->bind_param('ss', $path, $userId);
    $st->execute();
    $st->close();
    jsonResponse(['status' => 'success', 'message' => 'Profile picture updated.', 'photo_url' => '../../' . $path]);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

function fetchMyProfile($conn, $id) {
    $id = userKey($id);
    if (!hasUserKey($id)) return null;
    $st = $conn->prepare('SELECT * FROM users WHERE id_number=? LIMIT 1');
    if (!$st) return null;
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) return null;
    unset($row['password']);
    $row = normalizeUserRow($row);
    $row['photo_url'] = !empty($row['photo']) ? '../../' . ltrim($row['photo'], '/') : '';
    return $row;
}

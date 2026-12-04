<?php
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
if (!isset($conn)) {
    require_once __DIR__ . '/db.php';
}
require_once __DIR__ . '/player_link.php';

/** Minutes without any request before a session is closed as timed out. */
if (!defined('LOGIN_IDLE_MINUTES')) {
    define('LOGIN_IDLE_MINUTES', 30);
}

function requireLogin() {
    if (empty($_SESSION['user_id'])) {
        jsonResponse([
            'status' => 'error',
            'reason' => 'logged_out',
            'message' => 'Please log in first.',
            'redirect' => '../../html/login.html'
        ], 401);
    }
    global $conn;
    if ($conn) {
        ensureSaHandoverSupport($conn);
        $uid = userKey($_SESSION['user_id'] ?? '');
        if (hasUserKey($uid)) {
            $_SESSION['role'] = effectiveLoginRole($conn, $uid, $_SESSION['role'] ?? 'user');
            if (($_SESSION['role'] ?? '') === 'super_admin') {
                takeOverSuperAdminOnLogin($conn, $uid);
            }
        }
        if (hasUserKey($uid)) {
            $chk = $conn->prepare("SELECT account_status FROM users WHERE id_number=? LIMIT 1");
            if ($chk) {
                $chk->bind_param('s', $uid);
                $chk->execute();
                $stRow = $chk->get_result()->fetch_assoc();
                $chk->close();
                $status = $stRow['account_status'] ?? 'active';
                if ($status === 'blocked') {
                    $_SESSION = array();
                    if (session_status() === PHP_SESSION_ACTIVE) {
                        session_destroy();
                    }
                    jsonResponse([
                        'status' => 'error',
                        'reason' => 'logged_out',
                        'message' => 'Your account was signed out.',
                        'redirect' => '../../html/login.html'
                    ], 401);
                }
            }
        }
        enforceLoginSessionActive($conn);
        touchLoginSession($conn);
    }
}

/**
 * A session whose login record was closed (logout elsewhere, expiry) or that has been silent for
 * longer than the inactivity window is no longer valid. The closing time is the last time the browser
 * was actually seen, and the reason is stored (timeout) so logs never claim a logout that did not happen.
 */
function enforceLoginSessionActive($conn, $respond = true) {
    $logId = (int)($_SESSION['login_log_id'] ?? 0);
    if ($logId < 1) {
        return false;
    }
    ensureLoginLogsTable($conn);
    $st = $conn->prepare("SELECT time_out, TIMESTAMPDIFF(MINUTE, COALESCE(last_seen, time_in), NOW()) AS idle_min FROM login_logs WHERE id = ? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('i', $logId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return false;
    }
    $expired = !empty($row['time_out']);
    if (!$expired && (int)$row['idle_min'] >= LOGIN_IDLE_MINUTES) {
        $up = $conn->prepare("UPDATE login_logs SET time_out = COALESCE(last_seen, time_in), time_out_reason = 'timeout' WHERE id = ? AND time_out IS NULL");
        if ($up) {
            $up->bind_param('i', $logId);
            $up->execute();
            $up->close();
        }
        $expired = true;
    }
    if ($expired) {
        $_SESSION = array();
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
        if (!$respond) {
            return true;
        }
        jsonResponse([
            'status' => 'error',
            'reason' => 'logged_out',
            'message' => 'Your session has ended. Please log in again.',
            'redirect' => '../../html/login.html'
        ], 401);
    }
    return false;
}

function requireRole($roles) {
    requireLogin();
    if (!in_array($_SESSION['role'] ?? '', (array)$roles, true)) {
        http_response_code(403);
        header('Content-Type: application/json');
        echo json_encode(['status' => 'error', 'message' => 'Access denied.']);
        exit();
    }
}

function jsonResponse($data, $code = 200) {
    http_response_code($code);
    header('Content-Type: application/json');
    $body = json_encode($data);
    if (!empty($GLOBALS['deferred_mail_queue'])) {
        // Deliver the response now; queued emails are sent afterwards without making the client wait.
        ignore_user_abort(true);
        header('Content-Length: ' . strlen($body));
        header('Connection: close');
        echo $body;
        while (ob_get_level() > 0) @ob_end_flush();
        flush();
        if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
        exit();
    }
    echo $body;
    exit();
}

function getInput($key, $default = '') {
    return trim($_POST[$key] ?? $_GET[$key] ?? $default);
}

function userKey($value) {
    return trim((string)$value);
}

function hasUserKey($value) {
    $key = userKey($value);
    return $key !== '' && $key !== '0';
}

function requestAccountId($key = 'id') {
    $id = userKey(getInput($key));
    return hasUserKey($id) ? $id : '';
}

function accountIdFromRow($row) {
    if (!is_array($row)) {
        return '';
    }
    $number = userKey($row['id_number'] ?? '');
    if ($number !== '') {
        return $number;
    }
    return userKey($row['id'] ?? '');
}

function normalizeUserRow($row) {
    if (!is_array($row)) {
        return $row;
    }
    $key = accountIdFromRow($row);
    $row['id'] = $key;
    if ($key !== '') {
        $row['id_number'] = $key;
    }
    return $row;
}

function escapeUserKey($conn, $value) {
    return $conn ? $conn->real_escape_string(userKey($value)) : userKey($value);
}

function verifyCurrentUserPassword($conn, $plain) {
    $plain = (string)$plain;
    if ($plain === '' || preg_match('/\s/', $plain)) {
        return false;
    }
    $uid = currentUserId();
    if (!hasUserKey($uid)) {
        return false;
    }
    $st = $conn->prepare("SELECT password FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $uid);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return $row && password_verify($plain, $row['password'] ?? '');
}

function requireCurrentUserPassword($conn) {
    $pw = (string)($_POST['confirm_password'] ?? '');
    if ($pw === '') {
        jsonResponse(['status' => 'error', 'message' => 'Password is required.'], 403);
    }
    if (!verifyCurrentUserPassword($conn, $pw)) {
        jsonResponse(['status' => 'error', 'message' => 'Password is incorrect. Enter your login password.'], 403);
    }
}

/** Require a non-empty action reason (block/delete). Returns trimmed reason. */
function requireActionReason($minLen = 5, $maxLen = 500) {
    $reason = trim((string)getInput('reason'));
    if ($reason === '') {
        jsonResponse(['status' => 'error', 'message' => 'Reason is required.'], 400);
    }
    $len = function_exists('mb_strlen') ? mb_strlen($reason) : strlen($reason);
    if ($len < (int)$minLen) {
        jsonResponse(['status' => 'error', 'message' => 'Please enter a clearer reason (at least ' . (int)$minLen . ' characters).'], 400);
    }
    if ($len > (int)$maxLen) {
        jsonResponse(['status' => 'error', 'message' => 'Reason is too long (max ' . (int)$maxLen . ' characters).'], 400);
    }
    return $reason;
}

function actionEvidenceUploadDir() {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'action-evidence';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function requireActionAttachment($field = 'attachment') {
    if (empty($_FILES[$field]) || !is_uploaded_file($_FILES[$field]['tmp_name'] ?? '')) {
        jsonResponse(['status' => 'error', 'message' => 'Please attach a file.'], 400);
    }
    $file = $_FILES[$field];
    if ((int)($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        jsonResponse(['status' => 'error', 'message' => 'Could not upload the attached file.'], 400);
    }
    if ((int)($file['size'] ?? 0) < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Please attach a file.'], 400);
    }
    if ((int)$file['size'] > 5 * 1024 * 1024) {
        jsonResponse(['status' => 'error', 'message' => 'Attached file must be 5 MB or smaller.'], 400);
    }
    $original = basename((string)($file['name'] ?? 'evidence'));
    $ext = strtolower(pathinfo($original, PATHINFO_EXTENSION));
    $allowed = array('pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'txt');
    if (!in_array($ext, $allowed, true)) {
        jsonResponse(['status' => 'error', 'message' => 'Attach a PDF, image, Word, or TXT file.'], 400);
    }
    $dir = actionEvidenceUploadDir();
    if (!is_dir($dir) || !is_writable($dir)) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save the attached file.'], 500);
    }
    $stored = date('Ymd_His') . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
    $dest = $dir . DIRECTORY_SEPARATOR . $stored;
    if (!move_uploaded_file($file['tmp_name'], $dest)) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save the attached file.'], 500);
    }
    return array(
        'path' => 'uploads/action-evidence/' . $stored,
        'name' => $original,
        'stored' => $stored
    );
}

function currentUserId() {
    return userKey($_SESSION['user_id'] ?? '');
}

function allPrivilegeKeys() {
    return array(
        'approve_registration', 'reject_registration', 'edit_user_player',
        'block_user', 'unblock_user', 'delete_user_player',
        'view_other_admins',
        'manage_other_admins',
        'create_account',
        'assign_admin_privileges',
        'create_team', 'edit_team', 'delete_team', 'assign_player', 'assign_jersey',
        'schedule_game', 'update_score', 'cancel_game',
        'view_statistics', 'edit_statistics',
        'create_announcement', 'edit_announcement', 'delete_announcement'
    );
}

/**
 * True for view-only accounts: any Inactive account (not yet logged in), or an
 * Administrator who has not yet completed their profile.
 */
function accountProfileIncomplete($conn, $id) {
    $id = userKey($id);
    if (!hasUserKey($id)) {
        return false;
    }
    $st = $conn->prepare("SELECT role, registration_status, account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return false;
    }
    if (($row['account_status'] ?? '') === 'inactive') {
        return true;
    }
    return ($row['role'] ?? '') === 'admin' && ($row['registration_status'] ?? 'complete') !== 'complete';
}

const PROFILE_INCOMPLETE_MESSAGE = 'This account is view-only until it logs in and becomes Active.';

/** Privileges every new Administrator starts with (Super Admin can change them). */
function defaultAdminPrivileges() {
    return array(
        'approve_registration', 'reject_registration', 'view_statistics',
        'create_team', 'edit_team', 'assign_player', 'assign_jersey',
        'schedule_game', 'update_score', 'edit_statistics',
        'create_announcement', 'edit_announcement',
        'edit_user_player', 'block_user', 'unblock_user', 'delete_user_player'
    );
}

/** Privileges that only one Administrator may hold at a time (none at the moment). */
function singleHolderPrivileges() {
    return array();
}

/**
 * Returns an error message when $keys contains a single-holder privilege that
 * another Administrator already has; empty string when there is no conflict.
 */
function singleHolderPrivilegeConflict($conn, $keys, $excludeId = '') {
    $keys = is_array($keys) ? $keys : parsePrivilegeList($keys);
    $excludeId = userKey($excludeId);
    foreach (singleHolderPrivileges() as $key => $label) {
        if (!in_array($key, $keys, true)) {
            continue;
        }
        $st = $conn->prepare("SELECT first_name, last_name, username FROM users WHERE role='admin' AND id_number<>? AND FIND_IN_SET(?, REPLACE(IFNULL(privileges,''),' ','')) > 0 LIMIT 1");
        if (!$st) {
            continue;
        }
        $st->bind_param('ss', $excludeId, $key);
        $st->execute();
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row) {
            $name = trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? ''));
            if ($name === '') {
                $name = (string)($row['username'] ?? 'another Administrator');
            }
            return 'Only one Administrator can have "' . $label . '". It is already assigned to ' . $name . '. Remove it from them first.';
        }
    }
    return '';
}

/** Most privileges an Administrator can hold on top of the default set. */
const MAX_EXTRA_ADMIN_PRIVILEGES = 1;

/** Friendly error when $keys holds more extra privileges than an Administrator may have. */
function extraPrivilegeLimitMessage($keys) {
    $keys = is_array($keys) ? $keys : parsePrivilegeList($keys);
    // "View other Administrators" is part of "Manage other Administrators", so it is not counted twice
    if (in_array('manage_other_admins', $keys, true)) {
        $keys = array_values(array_diff($keys, array('view_other_admins')));
    }
    $extras = array_diff(array_intersect($keys, allPrivilegeKeys()), defaultAdminPrivileges());
    if (count($extras) <= MAX_EXTRA_ADMIN_PRIVILEGES) {
        return '';
    }
    return 'An Administrator can only have ' . MAX_EXTRA_ADMIN_PRIVILEGES . ' extra privilege on top of the default ones, and ' . count($extras) . ' were selected. '
        . 'If this person needs more access, promote them to Super Administrator instead so they get full privileges.';
}

function ensureCreatedByColumn($conn) {
    $col = @$conn->query("SHOW COLUMNS FROM users LIKE 'created_by'");
    if (!$col || $col->num_rows === 0) {
        @$conn->query("ALTER TABLE users ADD COLUMN created_by VARCHAR(20) DEFAULT NULL");
        return;
    }
    $row = $col->fetch_assoc();
    $type = strtolower((string)($row['Type'] ?? ''));
    if (strpos($type, 'int') !== false) {
        @$conn->query("ALTER TABLE users MODIFY created_by VARCHAR(20) DEFAULT NULL");
    }
}

function insertCreatedAdministratorAccount($conn, $username, $idNumber, $hashedPassword, $createdBy, $privilegesRaw = '', $email = '') {
    ensureMustChangePasswordColumn($conn);
    ensureCreatedByColumn($conn);
    $empty = '';
    $zero = 0;
    $birthday = '2000-01-01';
    $needsProfile = 'needs_profile';
    $active = 'inactive'; // becomes Active on the account's first login
    $approved = 'approved';
    $role = 'admin';
    $mustChange = 1;
    $createdBy = userKey($createdBy);
    $email = strtolower(trim((string)$email));
    if ($email === '' || !isAllowedEmailAddress($email)) {
        return 'Enter a valid email address.';
    }
    $keys = normalizeAssignedPrivileges($privilegesRaw);
    $limit = extraPrivilegeLimitMessage($keys);
    if ($limit !== '') {
        return $limit;
    }
    $conflict = singleHolderPrivilegeConflict($conn, $keys, '');
    if ($conflict !== '') {
        return $conflict;
    }
    $stmt = $conn->prepare("INSERT INTO users (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status, employee_id, role, account_status, approval_status, must_change_password, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    if (!$stmt) {
        return 'Could not create Administrator account.';
    }
    if (!$stmt->bind_param(
        'sssssissssssssssssssssis',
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
        $active,
        $approved,
        $mustChange,
        $createdBy
    )) {
        $stmt->close();
        return 'Could not create Administrator account.';
    }
    if (!$stmt->execute()) {
        $stmt->close();
        return 'Could not create account. Username or ID may already exist.';
    }
    $userId = $idNumber;
    $stmt->close();
    saveUserPrivilegesColumn($conn, $userId, $keys);
    return true;
}

function activateNonSuperAdminInactiveAccounts($conn) {
    if (!$conn) {
        return;
    }
    // Intentionally a no-op: unblocked accounts stay Inactive until they log in
    // (takeOverSuperAdminOnLogin activates them on login).
}

function autoAcceptPendingAdministratorRequests($conn) {
    activateNonSuperAdminInactiveAccounts($conn);
    ensurePendingRegistrationsTable($conn);
    $r = @$conn->query("SELECT id FROM pending_registrations WHERE status='pending' AND IFNULL(role,'')='admin'");
    if (!$r) {
        return;
    }
    while ($row = $r->fetch_assoc()) {
        approvePendingRegistration($conn, (int)$row['id'], true);
    }
}

function applyPendingAccountExtras($conn, $userId, $row) {
    $userId = userKey($userId);
    if (!hasUserKey($userId) || !is_array($row)) {
        return;
    }
    ensureMustChangePasswordColumn($conn);
    ensureCreatedByColumn($conn);
    $must = (int)($row['must_change_password'] ?? 0);
    $createdBy = userKey($row['created_by'] ?? '');
    $st = $conn->prepare("UPDATE users SET must_change_password=?, created_by=? WHERE id_number=?");
    if ($st) {
        $st->bind_param('iss', $must, $createdBy, $userId);
        $st->execute();
        $st->close();
    }
    $role = $row['role'] ?? 'user';
    if ($role === 'admin') {
        $keys = array_values(array_intersect(parsePrivilegeList($row['privileges'] ?? ''), allPrivilegeKeys()));
        if (!in_array('view_statistics', $keys, true)) {
            $keys[] = 'view_statistics';
        }
        saveUserPrivilegesColumn($conn, $userId, $keys);
    } elseif ($role === 'user') {
        saveUserPrivilegesColumn($conn, $userId, '');
    }
    if (pendingNeedsProfile($row)) {
        $up = $conn->prepare("UPDATE users SET registration_status='needs_profile' WHERE id_number=?");
        if ($up) {
            $up->bind_param('s', $userId);
            $up->execute();
            $up->close();
        }
    }
}

function adminOwnsCreatedAdmin($conn, $targetId) {
    ensureCreatedByColumn($conn);
    $targetId = userKey($targetId);
    $me = currentUserId();
    if (!hasUserKey($targetId) || !hasUserKey($me)) {
        return false;
    }
    $st = $conn->prepare("SELECT role, created_by FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $targetId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || ($row['role'] ?? '') !== 'admin') {
        return false;
    }
    return userKey($row['created_by'] ?? '') === $me && $targetId !== $me;
}

function parsePrivilegeList($raw) {
    $items = array();
    foreach (explode(',', (string)$raw) as $item) {
        $key = trim($item);
        if ($key !== '') {
            $items[] = $key;
        }
    }
    return array_values(array_unique($items));
}

/**
 * Sanitize privilege keys chosen for an Administrator account.
 * Keeps only real keys, always includes view_statistics, and (when the
 * current actor is an Administrator) limits to privileges they hold.
 */
function normalizeAssignedPrivileges($raw) {
    $keys = array_values(array_intersect(parsePrivilegeList($raw), allPrivilegeKeys()));
    if (($_SESSION['role'] ?? '') === 'admin') {
        $keys = array_values(array_intersect($keys, currentPrivileges()));
    }
    // The default Administrator privileges can never be removed
    foreach (defaultAdminPrivileges() as $always) {
        if (!in_array($always, $keys, true)) {
            $keys[] = $always;
        }
    }
    return $keys;
}

/** Write the privileges column for a user (creates column if missing). */
function saveUserPrivilegesColumn($conn, $userId, $keys) {
    $userId = userKey($userId);
    if (!hasUserKey($userId)) {
        return;
    }
    @$conn->query("ALTER TABLE users ADD COLUMN privileges TEXT DEFAULT NULL");
    $priv = is_array($keys) ? implode(',', $keys) : (string)$keys;
    $st = $conn->prepare("UPDATE users SET privileges=? WHERE id_number=?");
    if ($st) {
        $st->bind_param('ss', $priv, $userId);
        $st->execute();
        $st->close();
    }
}

function loadUserPrivileges($conn, $userId) {
    $userId = userKey($userId);
    if (!hasUserKey($userId)) {
        return array('view_statistics');
    }
    @$conn->query("ALTER TABLE users ADD COLUMN privileges TEXT DEFAULT NULL");
    $st = $conn->prepare("SELECT privileges, role FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return array('view_statistics');
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return array('view_statistics');
    }
    if (($row['role'] ?? '') === 'super_admin') {
        return allPrivilegeKeys();
    }
    if (($row['role'] ?? '') !== 'admin') {
        return array();
    }
    // Every Administrator always has the default privileges (also for accounts saved before they existed)
    $keys = array_merge(parsePrivilegeList($row['privileges'] ?? ''), defaultAdminPrivileges());
    if (in_array('manage_other_admins', $keys, true)) {
        $keys[] = 'view_other_admins';
    }
    return array_values(array_unique(array_intersect($keys, allPrivilegeKeys())));
}

function currentPrivileges() {
    global $conn;
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    if (($_SESSION['role'] ?? '') === 'super_admin') {
        $cached = allPrivilegeKeys();
        return $cached;
    }
    $cached = loadUserPrivileges($conn, currentUserId());
    return $cached;
}

function hasPrivilege($key) {
    if (($_SESSION['role'] ?? '') === 'super_admin') {
        return true;
    }
    return in_array($key, currentPrivileges(), true);
}

function requirePrivilege($key) {
    if (!hasPrivilege($key)) {
        jsonResponse(['status' => 'error', 'message' => 'You do not have permission for this action. Ask Super Admin to enable it.'], 403);
    }
}

function adminMayViewOtherAdmins() {
    return hasPrivilege('view_other_admins') || hasPrivilege('manage_other_admins');
}

function adminMayManageAccount($targetRole, $targetId = 0) {
    $targetRole = $targetRole ?: 'user';
    if ($targetRole === 'super_admin') {
        return false;
    }
    if ($targetRole !== 'admin') {
        return true;
    }
    if (hasUserKey($targetId) && userKey($targetId) === currentUserId()) {
        return true;
    }
    return hasPrivilege('manage_other_admins');
}

function requireAdminAccountAccess($targetRole, $targetId = 0) {
    if (adminMayManageAccount($targetRole, $targetId)) {
        return;
    }
    if (($targetRole ?: 'user') === 'super_admin') {
        jsonResponse(['status' => 'error', 'message' => 'You cannot do this to Super Admin accounts.'], 403);
    }
    jsonResponse(['status' => 'error', 'message' => 'You cannot edit, block, or delete another Administrator unless Super Admin grants that privilege.'], 403);
}

function ensureAnnouncementsTable($conn) {
    $conn->query("CREATE TABLE IF NOT EXISTS announcements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        body TEXT NOT NULL,
        type ENUM('team','training','match') DEFAULT 'team',
        team_id INT DEFAULT NULL,
        event_date DATETIME DEFAULT NULL,
        audience VARCHAR(20) NOT NULL DEFAULT 'everyone',
        posted_by INT DEFAULT NULL,
        posted_role VARCHAR(30) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
    $cols = array();
    $r = @$conn->query("SHOW COLUMNS FROM announcements");
    if ($r) {
        while ($row = $r->fetch_assoc()) {
            $cols[$row['Field']] = true;
        }
    }
    if (empty($cols['audience'])) {
        @$conn->query("ALTER TABLE announcements ADD COLUMN audience VARCHAR(20) NOT NULL DEFAULT 'everyone'");
    }
    if (empty($cols['posted_by'])) {
        @$conn->query("ALTER TABLE announcements ADD COLUMN posted_by INT DEFAULT NULL");
    }
    if (empty($cols['posted_role'])) {
        @$conn->query("ALTER TABLE announcements ADD COLUMN posted_role VARCHAR(30) DEFAULT NULL");
    }
}

function announcementAudienceLabel($audience) {
    $map = array(
        'everyone' => 'Everyone',
        'admin' => 'Admins only',
        'user' => 'Users only'
    );
    $key = $audience ?: 'everyone';
    return $map[$key] ?? 'Everyone';
}

function fetchVisibleAnnouncements($conn, $role, $limit = 0, $superAdminOnly = false) {
    ensureAnnouncementsTable($conn);
    $aud = ($role === 'admin') ? "'everyone','admin'" : "'everyone','user'";
    $extra = $superAdminOnly ? " AND IFNULL(a.posted_role,'')='super_admin'" : '';
    $lim = $limit > 0 ? ' LIMIT ' . (int)$limit : '';
    $sql = "SELECT a.*, TRIM(CONCAT(IFNULL(u.first_name,''),' ',IFNULL(u.last_name,''))) poster_name
            FROM announcements a
            LEFT JOIN users u ON a.posted_by = u.id_number
            WHERE IFNULL(a.audience,'everyone') IN ($aud) $extra
            ORDER BY a.created_at DESC$lim";
    $rows = $conn->query($sql);
    $list = $rows ? $rows->fetch_all(MYSQLI_ASSOC) : array();
    foreach ($list as &$row) {
        $row['audience'] = $row['audience'] ?: 'everyone';
        $row['audience_label'] = announcementAudienceLabel($row['audience']);
        $name = trim((string)($row['poster_name'] ?? ''));
        $row['poster_name'] = $name !== '' ? $name : 'Super Admin';
    }
    unset($row);
    return $list;
}

function ensureActivityLogsTable($conn) {
    static $ready = false;
    if ($ready || !$conn) {
        return;
    }
    $ready = true;
    @$conn->query("CREATE TABLE IF NOT EXISTS activity_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(50) DEFAULT NULL,
        action VARCHAR(100),
        details TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
    $cols = array(
        'id_number' => "ALTER TABLE activity_logs ADD COLUMN id_number VARCHAR(50) DEFAULT NULL",
        'full_name' => "ALTER TABLE activity_logs ADD COLUMN full_name VARCHAR(255) DEFAULT NULL",
        'role' => "ALTER TABLE activity_logs ADD COLUMN role VARCHAR(30) DEFAULT NULL",
        'target' => "ALTER TABLE activity_logs ADD COLUMN target VARCHAR(255) DEFAULT NULL",
        'status' => "ALTER TABLE activity_logs ADD COLUMN status VARCHAR(30) NOT NULL DEFAULT 'Success'",
        'module' => "ALTER TABLE activity_logs ADD COLUMN module VARCHAR(80) DEFAULT NULL",
        'target_id' => "ALTER TABLE activity_logs ADD COLUMN target_id VARCHAR(80) DEFAULT NULL",
        'target_name' => "ALTER TABLE activity_logs ADD COLUMN target_name VARCHAR(255) DEFAULT NULL",
        'target_type' => "ALTER TABLE activity_logs ADD COLUMN target_type VARCHAR(50) DEFAULT NULL",
        'ip_address' => "ALTER TABLE activity_logs ADD COLUMN ip_address VARCHAR(64) DEFAULT NULL",
        'device' => "ALTER TABLE activity_logs ADD COLUMN device VARCHAR(120) DEFAULT NULL",
        'browser' => "ALTER TABLE activity_logs ADD COLUMN browser VARCHAR(120) DEFAULT NULL"
    );
    foreach ($cols as $name => $sql) {
        $chk = @$conn->query("SHOW COLUMNS FROM activity_logs LIKE '$name'");
        if (!$chk || $chk->num_rows === 0) {
            @$conn->query($sql);
        }
    }
}

/** Show IPv6 loopback / IPv4-mapped addresses in plain IPv4 form (::1 -> 127.0.0.1). */
function normalizeIpAddress($ip) {
    $ip = trim((string)$ip);
    if ($ip === '::1' || $ip === '0:0:0:0:0:0:0:1') {
        return '127.0.0.1';
    }
    if (stripos($ip, '::ffff:') === 0 && filter_var(substr($ip, 7), FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        return substr($ip, 7);
    }
    return $ip;
}

function clientIpAddress() {
    $candidates = array('HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'HTTP_CLIENT_IP', 'REMOTE_ADDR');
    foreach ($candidates as $key) {
        $raw = trim((string)($_SERVER[$key] ?? ''));
        if ($raw === '') {
            continue;
        }
        if (strpos($raw, ',') !== false) {
            $parts = explode(',', $raw);
            $raw = trim($parts[0]);
        }
        if (filter_var($raw, FILTER_VALIDATE_IP)) {
            return normalizeIpAddress($raw);
        }
    }
    return '';
}

function parseClientDeviceBrowser($ua = null) {
    $ua = $ua !== null ? (string)$ua : (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    $browser = 'Unknown Browser';
    if (preg_match('/Edg\/[\d.]+/i', $ua)) {
        $browser = 'Edge';
    } elseif (preg_match('/OPR\/[\d.]+|Opera/i', $ua)) {
        $browser = 'Opera';
    } elseif (preg_match('/Chrome\/[\d.]+/i', $ua) && !preg_match('/Edg\//i', $ua)) {
        $browser = 'Chrome';
    } elseif (preg_match('/Firefox\/[\d.]+/i', $ua)) {
        $browser = 'Firefox';
    } elseif (preg_match('/Safari\/[\d.]+/i', $ua) && !preg_match('/Chrome|CriOS/i', $ua)) {
        $browser = 'Safari';
    } elseif (preg_match('/MSIE|Trident/i', $ua)) {
        $browser = 'Internet Explorer';
    }
    $device = 'Unknown Device';
    if (preg_match('/Android/i', $ua)) {
        $device = 'Android';
    } elseif (preg_match('/iPhone|iPad|iPod/i', $ua)) {
        $device = 'iOS';
    } elseif (preg_match('/Windows NT/i', $ua)) {
        $device = 'Windows';
    } elseif (preg_match('/Mac OS X/i', $ua)) {
        $device = 'macOS';
    } elseif (preg_match('/Linux/i', $ua)) {
        $device = 'Linux';
    }
    return array(
        'device' => $device,
        'browser' => $browser,
        'device_label' => $browser . ' on ' . $device
    );
}

function moduleDisplayName($module) {
    $map = array(
        'dashboard' => 'Dashboard',
        'accounts' => 'Account Management',
        'account_management' => 'Account Management',
        'registrations' => 'User Registration',
        'user_registration' => 'User Registration',
        'delete-requests' => 'Request Management',
        'requests' => 'Request Management',
        'request_management' => 'Request Management',
        'players' => 'Player Management',
        'player_management' => 'Player Management',
        'teams' => 'Team Management',
        'team_management' => 'Team Management',
        'statistics' => 'Statistics',
        'announcements' => 'Announcements',
        'logs' => 'Logs',
        'settings' => 'System Settings',
        'system_settings' => 'System Settings',
        'games' => 'Games',
        'users-players' => 'Account Management',
        'privileges' => 'Privileges',
        'create-account' => 'Account Management',
        'auth' => 'Authentication',
        'profile' => 'Profile',
        'system' => 'System'
    );
    $key = strtolower(trim((string)$module));
    if ($key === '') {
        return '';
    }
    return isset($map[$key]) ? $map[$key] : ucwords(str_replace(array('-', '_'), ' ', $key));
}

function inferModuleFromAction($action) {
    $action = strtolower(trim((string)$action));
    if ($action === '' || $action === 'login' || $action === 'logout' || $action === 'failed_login') {
        return 'auth';
    }
    if (strpos($action, 'announcement') !== false) {
        return 'announcements';
    }
    if (strpos($action, 'player') !== false || $action === 'update_statistics') {
        return strpos($action, 'statistics') !== false || $action === 'update_statistics' ? 'statistics' : 'players';
    }
    if (strpos($action, 'team') !== false) {
        return 'teams';
    }
    if (strpos($action, 'game') !== false || strpos($action, 'score') !== false) {
        return 'games';
    }
    if (strpos($action, 'registration') !== false) {
        return 'registrations';
    }
    if (strpos($action, 'request') !== false || strpos($action, 'approve_delete') !== false || strpos($action, 'approve_block') !== false || strpos($action, 'approve_unblock') !== false) {
        return 'delete-requests';
    }
    if (strpos($action, 'privilege') !== false || strpos($action, 'role') !== false || strpos($action, 'setting') !== false) {
        return 'settings';
    }
    if (strpos($action, 'account') !== false || strpos($action, 'email_') !== false || $action === 'change_role') {
        return 'accounts';
    }
    if ($action === 'open_module' || $action === 'view_record' || $action === 'view_log_details') {
        return 'logs';
    }
    if (strpos($action, 'password') !== false || strpos($action, 'security_question') !== false) {
        return 'auth';
    }
    return 'system';
}

function normalizeAuditStatus($status) {
    $s = strtolower(trim((string)$status));
    if ($s === 'failed' || $s === 'fail' || $s === 'error') {
        return 'Failed';
    }
    if ($s === 'denied' || $s === 'forbidden' || $s === 'rejected' || $s === 'blocked') {
        return 'Denied';
    }
    if ($s === 'active') {
        return 'Active';
    }
    return 'Success';
}

function roleDisplayName($role) {
    if ($role === 'super_admin') {
        return 'Super Administrator';
    }
    if ($role === 'admin') {
        return 'Administrator';
    }
    return 'User';
}

function actionDisplayLabel($action) {
    $map = array(
        'login' => 'Login',
        'logout' => 'Logout',
        'failed_login' => 'Failed Login',
        'open_module' => 'Open Module',
        'view_record' => 'View Record',
        'view_log_details' => 'View Log Details',
        'export_logs' => 'Export Logs',
        'create_account' => 'Create Account',
        'email_sent' => 'Email Sent',
        'email_failed' => 'Email Failed',
        'update_account' => 'Update Account',
        'update_information' => 'Update Information',
        'delete_account' => 'Delete Account',
        'block_account' => 'Block Account',
        'unblock_account' => 'Unblock Account',
        'block_user' => 'Block User',
        'unblock_user' => 'Unblock User',
        'change_role' => 'Change Role',
        'update_privileges' => 'Update Privileges',
        'revoke_privileges' => 'Revoke Privileges',
        'approve_registration' => 'Approve Registration',
        'reject_registration' => 'Reject Registration',
        'add_player' => 'Add Player',
        'update_player' => 'Edit Player',
        'delete_player' => 'Delete Player',
        'assign_player' => 'Assign Player',
        'remove_player' => 'Remove Player',
        'create_team' => 'Add Team',
        'update_team' => 'Edit Team',
        'delete_team' => 'Delete Team',
        'create_announcement' => 'Create Announcement',
        'edit_announcement' => 'Edit Announcement',
        'delete_announcement' => 'Delete Announcement',
        'schedule_game' => 'Schedule Game',
        'update_score' => 'Update Score',
        'cancel_game' => 'Cancel Game',
        'update_statistics' => 'Update Statistics',
        'export_report' => 'Export Report',
        'update_setting' => 'Update Settings',
        'add_role' => 'Add Role',
        'update_role' => 'Update Role',
        'delete_role' => 'Delete Role',
        'approve_delete' => 'Delete Approved',
        'approve_block' => 'Approve Block Request',
        'approve_unblock' => 'Approve Unblock Request',
        'reject_request' => 'Reject Request',
        'reject_delete' => 'Delete Rejected',
        'request_delete' => 'Delete Requested',
        'request_block' => 'Block Request',
        'request_unblock' => 'Unblock Request',
        'block_request_cancelled' => 'Block Request Cancelled',
        'unblock_request_cancelled' => 'Unblock Request Cancelled',
        'delete_request_cancelled' => 'Delete Request Cancelled',
        'delete_account' => 'Delete Approved',
        'change_password' => 'Change Password',
        'reset_password' => 'Reset Password',
        'update_security_questions' => 'Update Security Questions'
    );
    return isset($map[$action]) ? $map[$action] : ucwords(str_replace('_', ' ', (string)$action));
}

function fetchLogActor($conn, $userId) {
    $userId = userKey($userId);
    $blank = array('id_number' => '', 'full_name' => '', 'role' => 'user');
    if (!hasUserKey($userId) || !$conn) {
        return $blank;
    }
    $st = $conn->prepare("SELECT id_number, employee_id, first_name, middle_name, last_name, suffix, username, role FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return $blank;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return $blank;
    }
    return array(
        'id_number' => userDisplayId($row),
        'full_name' => registrationFullName($row),
        'role' => $row['role'] ?? 'user'
    );
}

function accountLogTarget($conn, $id) {
    $id = userKey($id);
    if (!hasUserKey($id)) {
        return '';
    }
    $st = @$conn->prepare("SELECT id_number, employee_id, first_name, middle_name, last_name, suffix, username, role FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return 'Account ID ' . $id;
    }
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return 'Account ID ' . $id;
    }
    $name = registrationFullName($row);
    $idn = userDisplayId($row);
    $role = strtolower((string)($row['role'] ?? 'user'));
    $kind = $role === 'super_admin' ? 'Super Admin' : ($role === 'admin' ? 'Administrator' : 'user');
    return trim($kind . ' ' . $name) . ' (ID No. ' . $idn . ')';
}

function pendingLogTarget($conn, $id, $source = '') {
    $source = $source === 'users' ? 'users' : 'registrations';
    if ($source === 'users') {
        return accountLogTarget($conn, $id);
    }
    $id = (int)$id;
    if ($id < 1) {
        return '';
    }
    $st = @$conn->prepare("SELECT first_name, middle_name, last_name, suffix, username, id_number, role FROM pending_registrations WHERE id=? LIMIT 1");
    if ($st) {
        $st->bind_param('i', $id);
        $st->execute();
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row) {
            $name = registrationFullName($row);
            if ($name === '') {
                $name = $row['username'] ?? 'Pending account';
            }
            $idn = trim((string)($row['id_number'] ?? ''));
            return $name . ($idn !== '' ? ' (ID No. ' . $idn . ')' : '');
        }
    }
    return accountLogTarget($conn, $id) ?: ('Pending ID ' . $id);
}

function teamLogTarget($conn, $id) {
    $id = (int)$id;
    $st = @$conn->prepare("SELECT name FROM teams WHERE id=? LIMIT 1");
    if (!$st) {
        return $id > 0 ? 'Team ID ' . $id : '';
    }
    $st->bind_param('i', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return $row ? ('Team ' . $row['name']) : ('Team ID ' . $id);
}

function playerLogTarget($conn, $id) {
    $id = (int)$id;
    $st = @$conn->prepare("SELECT first_name, last_name, employee_id FROM players WHERE id=? LIMIT 1");
    if (!$st) {
        return $id > 0 ? 'Player ID ' . $id : '';
    }
    $st->bind_param('i', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return 'Player ID ' . $id;
    }
    $name = trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? ''));
    $eid = trim((string)($row['employee_id'] ?? ''));
    return $name . ($eid !== '' ? ' (ID No. ' . $eid . ')' : '');
}

function announcementLogTarget($conn, $id) {
    $id = (int)$id;
    $st = @$conn->prepare("SELECT title FROM announcements WHERE id=? LIMIT 1");
    if (!$st) {
        return $id > 0 ? 'Announcement ID ' . $id : '';
    }
    $st->bind_param('i', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    $title = trim((string)($row['title'] ?? ''));
    return $title !== '' ? '"' . $title . '"' : ('Announcement ID ' . $id);
}

function requestLogTarget($conn, $id) {
    $id = (int)$id;
    if ($id < 1) {
        return '';
    }
    $st = @$conn->prepare("SELECT target_type, target_id, target_snapshot FROM delete_requests WHERE id=? LIMIT 1");
    if ($st) {
        $st->bind_param('i', $id);
        $st->execute();
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row) {
            $label = '';
            if (!empty($row['target_snapshot'])) {
                $snap = json_decode($row['target_snapshot'], true);
                if (is_array($snap)) {
                    $name = trim(($snap['first_name'] ?? '') . ' ' . ($snap['last_name'] ?? ''));
                    $idn = trim((string)($snap['id_number'] ?? $snap['employee_id'] ?? ''));
                    if ($name !== '') {
                        $label = $name . ($idn !== '' ? ' (ID No. ' . $idn . ')' : '');
                    }
                }
            }
            if ($label === '') {
                $tid = userKey($row['target_id'] ?? '');
                if (!hasUserKey($tid) && !empty($row['target_snapshot'])) {
                    $snap = json_decode($row['target_snapshot'], true);
                    if (is_array($snap)) {
                        $tid = userKey($snap['id_number'] ?? $snap['employee_id'] ?? '');
                    }
                }
                $label = (($row['target_type'] ?? '') === 'player')
                    ? playerLogTarget($conn, (int)$tid)
                    : accountLogTarget($conn, $tid);
            }
            if ($label !== '') {
                return $label;
            }
        }
    }
    return 'Request #' . $id;
}

function assignPlayerLogTarget($conn, $playerId, $teamId, $mode = 'to') {
    $player = playerLogTarget($conn, (int)$playerId);
    $team = ((int)$teamId) > 0 ? teamLogTarget($conn, (int)$teamId) : '';
    if ($team === '') {
        return $player;
    }
    return $player . ($mode === 'from' ? ' from ' : ' to ') . $team;
}

function inferLogTarget($conn, $action, $details) {
    $details = trim((string)$details);
    if (preg_match('/^(account|player)\s+ID\s+([A-Za-z0-9\-]+)/i', $details, $m)) {
        return strtolower($m[1]) === 'player'
            ? playerLogTarget($conn, (int)$m[2])
            : accountLogTarget($conn, $m[2]);
    }
    if (preg_match('/^ID\s+([A-Za-z0-9\-]+)/i', $details, $m)) {
        $id = $m[1];
        if (strpos($action, 'registration') !== false) {
            return pendingLogTarget($conn, ctype_digit($id) ? (int)$id : 0);
        }
        if (strpos($action, 'player') !== false || strpos($action, 'statistics') !== false) {
            return playerLogTarget($conn, (int)$id);
        }
        if (strpos($action, 'team') !== false) {
            return teamLogTarget($conn, (int)$id);
        }
        if (strpos($action, 'announcement') !== false) {
            return announcementLogTarget($conn, (int)$id);
        }
        if (strpos($action, 'game') !== false || strpos($action, 'score') !== false) {
            return 'Game ID ' . $id;
        }
        return accountLogTarget($conn, $id);
    }
    if (preg_match('/^(?:Pending|Admin)?\s*ID\s+(\d+)/i', $details, $m)) {
        $id = (int)$m[1];
        if (strpos($action, 'registration') !== false) {
            return pendingLogTarget($conn, $id);
        }
        if (strpos($action, 'player') !== false || strpos($action, 'statistics') !== false) {
            return playerLogTarget($conn, $id);
        }
        if (strpos($action, 'team') !== false) {
            return teamLogTarget($conn, $id);
        }
        if (strpos($action, 'announcement') !== false) {
            return announcementLogTarget($conn, $id);
        }
        if (strpos($action, 'game') !== false || strpos($action, 'score') !== false) {
            return 'Game ID ' . $id;
        }
        return accountLogTarget($conn, $id);
    }
    if (preg_match('/^#(\d+)$/', $details, $m)) {
        return requestLogTarget($conn, (int)$m[1]);
    }
    if (preg_match('/^(user|admin|super_admin):(.+)$/i', $details, $m)) {
        return roleDisplayName(strtolower($m[1])) . ' account (' . trim($m[2]) . ')';
    }
    return $details;
}

function buildActivitySentence($role, $name, $action, $target, $details) {
    $who = trim(roleDisplayName($role) . ' ' . $name);
    if ($who === 'User' || $who === '') {
        $who = 'A user';
    }
    $target = trim((string)$target);
    $details = trim((string)$details);
    $phrases = array(
        'create_account' => 'created an account for',
        'email_sent' => 'sent account credentials to',
        'email_failed' => 'could not send account credentials to',
        'update_account' => 'updated the account information of',
        'update_information' => 'updated profile information for',
        'delete_account' => 'deleted',
        'block_account' => 'blocked',
        'unblock_account' => 'unblocked',
        'block_user' => 'blocked',
        'unblock_user' => 'unblocked',
        'change_role' => 'changed the role of',
        'update_privileges' => 'updated the privileges of',
        'revoke_privileges' => 'revoked the privileges of',
        'approve_registration' => 'approved the registration of',
        'reject_registration' => 'rejected the registration of',
        'add_player' => 'added player',
        'update_player' => 'updated player information of',
        'delete_player' => 'deleted player',
        'assign_player' => 'assigned',
        'remove_player' => 'removed',
        'create_team' => 'created',
        'update_team' => 'updated the team information of',
        'delete_team' => 'deleted',
        'create_announcement' => 'posted an announcement',
        'edit_announcement' => 'updated an announcement',
        'delete_announcement' => 'deleted an announcement',
        'schedule_game' => 'scheduled a game',
        'update_score' => 'updated a game score',
        'cancel_game' => 'cancelled a game',
        'update_statistics' => 'updated statistics of',
        'export_report' => 'exported a report from',
        'update_setting' => 'updated the system setting',
        'add_role' => 'added the system role',
        'update_role' => 'updated the system role',
        'delete_role' => 'deleted the system role',
        'approve_delete' => 'approved a delete request for',
        'approve_block' => 'approved a block request for',
        'approve_unblock' => 'approved an unblock request for',
        'reject_request' => 'rejected a request for',
        'request_delete' => 'requested to delete',
        'request_block' => 'requested to block',
        'request_unblock' => 'requested to unblock',
        'login' => 'logged in',
        'logout' => 'logged out',
        'failed_login' => 'failed to log in',
        'open_module' => 'opened the',
        'view_record' => 'viewed',
        'view_log_details' => 'viewed audit log details for',
        'change_password' => 'changed their password',
        'reset_password' => 'reset their password',
        'update_security_questions' => 'updated their security questions'
    );
    $verb = $phrases[$action] ?? strtolower(actionDisplayLabel($action));
    if ($action === 'open_module') {
        $mod = $target !== '' ? $target : ($details !== '' ? $details : 'a module');
        if (stripos($mod, 'module') === false) {
            $mod .= ' module';
        }
        return $who . ' opened the ' . $mod . '.';
    }
    if ($action === 'view_record') {
        return $who . ' viewed ' . ($target !== '' ? $target : ($details !== '' ? $details : 'a record')) . '.';
    }
    if ($action === 'failed_login') {
        $hint = $details !== '' ? ' (attempted username: ' . $details . ')' : '';
        return $who . ' failed to log in' . $hint . '.';
    }
    if (in_array($action, array('change_password', 'reset_password', 'update_security_questions'), true)) {
        return $who . ' ' . $verb . '.';
    }
    if ($action === 'create_announcement' && $details !== '') {
        return $who . ' posted an announcement "' . $details . '".';
    }
    if ($action === 'create_team' && $target === '' && $details !== '') {
        $target = 'Team ' . $details;
    }
    if ($action === 'add_player' && $target === '' && $details !== '') {
        $target = $details;
    }
    if ($action === 'schedule_game' && $details !== '') {
        return $who . ' scheduled a game (' . $details . ').';
    }
    if ($action === 'update_team' && $details !== '' && preg_match('/changed .+ from .+ to .+/i', $details)) {
        return $who . ' ' . $details . ($target !== '' ? ' on ' . $target : '') . '.';
    }
    if ($target !== '') {
        $sentence = $who . ' ' . $verb . ' ' . $target . '.';
        // Keep the reason entered in the request/approval dialogs visible in the audit trail.
        if (preg_match('/Reason:\s*(.+)$/is', $details, $m) && trim($m[1]) !== '') {
            $sentence .= ' Reason: ' . trim($m[1]);
        }
        return $sentence;
    }
    if ($details !== '') {
        return $who . ' ' . $verb . ' (' . $details . ').';
    }
    return $who . ' ' . $verb . '.';
}

function logAction($conn, $userId, $action, $details = '', $extra = array()) {
    if (!$conn) {
        return;
    }
    ensureActivityLogsTable($conn);
    if (!is_array($extra)) {
        $extra = array();
    }

    // Always prefer the authenticated session actor so identity cannot be spoofed.
    $sessionUid = currentUserId();
    if (hasUserKey($sessionUid) && empty($extra['allow_external_actor'])) {
        $userId = $sessionUid;
    } else {
        $userId = userKey($userId);
    }

    $actor = fetchLogActor($conn, $userId);
    if (($actor['full_name'] === '' || $actor['id_number'] === '') && !empty($extra['actor_name'])) {
        $actor['full_name'] = (string)$extra['actor_name'];
    }
    if ($actor['id_number'] === '' && !empty($extra['actor_id_number'])) {
        $actor['id_number'] = (string)$extra['actor_id_number'];
    }
    if (($actor['role'] === '' || $actor['role'] === 'user') && !empty($extra['actor_role'])) {
        $actor['role'] = (string)$extra['actor_role'];
    }

    $target = isset($extra['target']) ? trim((string)$extra['target']) : '';
    if ($target === '') {
        $target = inferLogTarget($conn, $action, $details);
    }
    $targetId = isset($extra['target_id']) ? trim((string)$extra['target_id']) : '';
    $targetName = isset($extra['target_name']) ? trim((string)$extra['target_name']) : '';
    $targetType = isset($extra['target_type']) ? trim((string)$extra['target_type']) : '';
    if ($targetName === '' && $target !== '') {
        $targetName = $target;
    }

    $moduleKey = isset($extra['module']) ? trim((string)$extra['module']) : '';
    if ($moduleKey === '') {
        $moduleKey = inferModuleFromAction($action);
    }
    $moduleLabel = moduleDisplayName($moduleKey);
    if ($moduleLabel === '') {
        $moduleLabel = moduleDisplayName(inferModuleFromAction($action));
    }

    $status = normalizeAuditStatus($extra['status'] ?? 'Success');
    $client = parseClientDeviceBrowser();
    $ip = isset($extra['ip_address']) ? trim((string)$extra['ip_address']) : clientIpAddress();
    $device = isset($extra['device']) ? trim((string)$extra['device']) : $client['device'];
    $browser = isset($extra['browser']) ? trim((string)$extra['browser']) : $client['browser'];

    $sentence = isset($extra['details_override']) && trim((string)$extra['details_override']) !== ''
        ? trim((string)$extra['details_override'])
        : buildActivitySentence($actor['role'], $actor['full_name'] ?: 'Unknown', $action, $target !== '' ? $target : $moduleLabel, $details);

    // Never persist sensitive secrets in activity details.
    $sentence = preg_replace('/\b(password|otp|token|hash|answer)\s*[:=]\s*\S+/i', '$1=[redacted]', $sentence);

    $s = $conn->prepare("INSERT INTO activity_logs
        (user_id, action, details, id_number, full_name, role, target, status, module, target_id, target_name, target_type, ip_address, device, browser)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    if ($s) {
        $s->bind_param(
            'sssssssssssssss',
            $userId,
            $action,
            $sentence,
            $actor['id_number'],
            $actor['full_name'],
            $actor['role'],
            $target,
            $status,
            $moduleLabel,
            $targetId,
            $targetName,
            $targetType,
            $ip,
            $device,
            $browser
        );
        $s->execute();
        $s->close();
        return (int)$conn->insert_id;
    }

    $s = $conn->prepare("INSERT INTO activity_logs (user_id, action, details, id_number, full_name, role, target, status) VALUES (?,?,?,?,?,?,?,?)");
    if ($s) {
        $s->bind_param(
            'ssssssss',
            $userId,
            $action,
            $sentence,
            $actor['id_number'],
            $actor['full_name'],
            $actor['role'],
            $target,
            $status
        );
        $s->execute();
        $s->close();
        return (int)$conn->insert_id;
    }
    return 0;
}

/**
 * Log a real page/module open. Dedupes identical module opens within 90 seconds
 * so AJAX polling / soft refresh do not spam the audit trail.
 */
function logModuleOpen($conn, $moduleKey) {
    // Page views are no longer audited (not a data/state change).
    return false;
    $uid = currentUserId();
    if (!hasUserKey($uid) || !$conn) {
        return false;
    }
    $moduleKey = strtolower(trim((string)$moduleKey));
    $allowed = array(
        'dashboard', 'accounts', 'registrations', 'delete-requests', 'players', 'teams',
        'statistics', 'announcements', 'logs', 'settings', 'games', 'users-players',
        'privileges', 'create-account'
    );
    if (!in_array($moduleKey, $allowed, true)) {
        return false;
    }
    $label = moduleDisplayName($moduleKey);
    $now = time();
    $lastKey = 'audit_open_' . $moduleKey;
    $lastAt = (int)($_SESSION[$lastKey] ?? 0);
    if ($lastAt > 0 && ($now - $lastAt) < 90) {
        return false;
    }
    $_SESSION[$lastKey] = $now;
    logAction($conn, $uid, 'open_module', $label, array(
        'module' => $moduleKey,
        'target' => $label,
        'target_name' => $label,
        'target_type' => 'module',
        'target_id' => $moduleKey
    ));
    return true;
}

function registrationFullName($row) {
    $parts = array();
    foreach (array('first_name', 'middle_name', 'last_name', 'suffix') as $key) {
        $value = trim((string)($row[$key] ?? ''));
        if ($value !== '') {
            $parts[] = $value;
        }
    }
    if ($parts) {
        return implode(' ', $parts);
    }
    return trim((string)($row['username'] ?? ''));
}

function ensureNeedsProfileStatus($conn) {
    static $done = false;
    if ($done || !$conn) {
        return;
    }
    $done = true;
    @$conn->query("ALTER TABLE users MODIFY registration_status VARCHAR(30) NOT NULL DEFAULT 'complete'");
}

function currentNeedsProfile($conn, $userId = 0) {
    $userId = hasUserKey($userId) ? userKey($userId) : currentUserId();
    if (!hasUserKey($userId)) {
        return false;
    }
    $st = $conn->prepare("SELECT registration_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return ($row['registration_status'] ?? '') === 'needs_profile';
}

function currentNeedsQuestions($conn, $userId = 0) {
    $userId = hasUserKey($userId) ? userKey($userId) : currentUserId();
    if (!hasUserKey($userId)) {
        return false;
    }
    $st = $conn->prepare("SELECT registration_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return ($row['registration_status'] ?? '') === 'incomplete';
}

function defaultCreatedPassword() {
    return 'CsuVolley1!';
}

function passwordMeetsPolicy($password) {
    $password = (string)$password;
    $len = strlen($password);
    return $len >= 8 && $len <= 20
        && preg_match('/[A-Z]/', $password)
        && preg_match('/[a-z]/', $password)
        && preg_match('/\d/', $password)
        && preg_match('/[^A-Za-z0-9]/', $password);
}

function allowedEmailDomains() {
    return array(
        'gmail.com',
        'googlemail.com',
        'yahoo.com',
        'ymail.com',
        'yahoo.com.ph',
        'outlook.com',
        'hotmail.com',
        'live.com',
        'msn.com',
        'icloud.com',
        'me.com',
        'proton.me',
        'protonmail.com',
        'csu.edu.ph'
    );
}

function isAllowedEmailDomainName($domain) {
    $domain = strtolower(trim((string)$domain));
    if ($domain === '') {
        return false;
    }
    if (in_array($domain, allowedEmailDomains(), true)) {
        return true;
    }
    return (bool)preg_match('/\.edu$/', $domain) || (bool)preg_match('/\.edu\.[a-z]{2}$/', $domain);
}

function isAllowedEmailAddress($email) {
    $email = strtolower(trim((string)$email));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $at = strrpos($email, '@');
    if ($at === false) {
        return false;
    }
    $domain = substr($email, $at + 1);
    return isAllowedEmailDomainName($domain);
}

function isPresetAccountEmail($email) {
    $email = strtolower(trim((string)$email));
    if ($email === '' || strpos($email, '@csu.invalid') !== false) {
        return false;
    }
    return (bool)filter_var($email, FILTER_VALIDATE_EMAIL);
}

function emailDomainValidationMessage() {
    return 'Use a verified email domain only (example: name@gmail.com). Typos like @hmail.com are not allowed.';
}

function userMissingPersonalInfo($user) {
    return trim((string)($user['first_name'] ?? '')) === '' && trim((string)($user['last_name'] ?? '')) === '';
}

function markCreatedAccountNeedsProfile($conn, &$user) {
    $uid = accountIdFromRow($user);
    $status = $user['registration_status'] ?? '';
    if (!hasUserKey($uid) || $status === 'needs_profile' || $status === 'incomplete') {
        return;
    }
    if (!userMissingPersonalInfo($user)) {
        return;
    }
    if ($conn) {
        $st = $conn->prepare("UPDATE users SET registration_status='needs_profile' WHERE id_number=?");
        if ($st) {
            $st->bind_param('s', $uid);
            $st->execute();
            $st->close();
        }
    }
    $user['registration_status'] = 'needs_profile';
}

function onboardingPayload($conn, $user, $role) {
    $uid = accountIdFromRow($user);
    $role = effectiveLoginRole($conn, $uid, $role);
    $name = registrationFullName($user);
    unset($_SESSION['pending_registration_id'], $_SESSION['setup_questions_pending_id']);
    if ($role !== 'super_admin') {
        // First successful login: Inactive -> Active (before any forced password change / profile steps)
        activateInactiveAccountOnLogin($conn, $uid);
    }
    if (currentMustChangePassword($conn, $uid)) {
        $_SESSION['user_id'] = $uid;
        $_SESSION['username'] = $user['username'] ?? '';
        $_SESSION['role'] = $role;
        $_SESSION['full_name'] = $name;
        return [
            'status' => 'success',
            'message' => 'You must change the default password before you can continue.',
            'redirect' => '../html/force-change-password.html',
            'role' => $role,
            'must_change_password' => true
        ];
    }
    markCreatedAccountNeedsProfile($conn, $user);
    if (($user['registration_status'] ?? '') === 'needs_profile') {
        $_SESSION['user_id'] = $uid;
        $_SESSION['username'] = $user['username'] ?? '';
        $_SESSION['role'] = $role;
        $_SESSION['full_name'] = $name;
        return [
            'status' => 'success',
            'message' => 'Please complete your information to finish your account.',
            'redirect' => '../html/complete-profile.html',
            'role' => $role
        ];
    }
    if (($user['registration_status'] ?? '') === 'incomplete') {
        $_SESSION['user_id'] = $uid;
        $_SESSION['username'] = $user['username'] ?? '';
        $_SESSION['role'] = $role;
        $_SESSION['full_name'] = $name;
        $_SESSION['setup_questions_user_id'] = $uid;
        return [
            'status' => 'success',
            'message' => 'Please set up your security questions to finish your account.',
            'redirect' => '../html/question.html?setup=1',
            'role' => $role
        ];
    }
    if ($role === 'super_admin') {
        takeOverSuperAdminOnLogin($conn, $uid);
        $role = effectiveLoginRole($conn, $uid, $role);
    }
    activateInactiveAccountOnLogin($conn, $uid);
    $_SESSION['user_id'] = $uid;
    $_SESSION['username'] = $user['username'] ?? '';
    $_SESSION['role'] = $role;
    $_SESSION['full_name'] = $name;
    recordLogin($conn, $user, $role);
    return [
        'status' => 'success',
        'message' => 'Login successful!',
        'redirect' => roleRedirect($role),
        'role' => $role
    ];
}

function ensureMustChangePasswordColumn($conn) {
    static $done = false;
    if ($done || !$conn) {
        return;
    }
    $done = true;
    $col = @$conn->query("SHOW COLUMNS FROM users LIKE 'must_change_password'");
    if (!$col || $col->num_rows === 0) {
        @$conn->query("ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0");
    }
}

function currentMustChangePassword($conn, $userId = 0) {
    ensureMustChangePasswordColumn($conn);
    $userId = hasUserKey($userId) ? userKey($userId) : currentUserId();
    if (!hasUserKey($userId)) {
        return false;
    }
    $st = $conn->prepare("SELECT must_change_password FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return (int)($row['must_change_password'] ?? 0) === 1;
}

function afterLoginRedirect($conn, $user, $role) {
    $uid = accountIdFromRow($user);
    $role = effectiveLoginRole($conn, $uid, $role);
    if (currentMustChangePassword($conn, $uid)) {
        return '../html/force-change-password.html';
    }
    markCreatedAccountNeedsProfile($conn, $user);
    if (($user['registration_status'] ?? '') === 'needs_profile') {
        return '../html/complete-profile.html';
    }
    if (($user['registration_status'] ?? '') === 'incomplete') {
        return '../html/question.html?setup=1';
    }
    return roleRedirect($role);
}

function ensureLoginLogsTable($conn) {
    static $ready = false;
    if ($ready || !$conn) {
        return;
    }
    $ready = true;
    @$conn->query("CREATE TABLE IF NOT EXISTS login_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(50) NOT NULL,
        id_number VARCHAR(50) DEFAULT NULL,
        full_name VARCHAR(255) NOT NULL,
        role VARCHAR(30) NOT NULL DEFAULT 'user',
        time_in DATETIME NOT NULL,
        time_out DATETIME DEFAULT NULL,
        last_seen DATETIME DEFAULT NULL,
        INDEX idx_login_user (user_id),
        INDEX idx_login_role (role),
        INDEX idx_login_in (time_in)
    )");
    $cols = array(
        'last_seen' => "ALTER TABLE login_logs ADD COLUMN last_seen DATETIME DEFAULT NULL",
        'ip_address' => "ALTER TABLE login_logs ADD COLUMN ip_address VARCHAR(64) DEFAULT NULL",
        'device' => "ALTER TABLE login_logs ADD COLUMN device VARCHAR(120) DEFAULT NULL",
        'browser' => "ALTER TABLE login_logs ADD COLUMN browser VARCHAR(120) DEFAULT NULL",
        'time_out_reason' => "ALTER TABLE login_logs ADD COLUMN time_out_reason VARCHAR(20) DEFAULT NULL"
    );
    foreach ($cols as $name => $sql) {
        $chk = @$conn->query("SHOW COLUMNS FROM login_logs LIKE '$name'");
        if (!$chk || $chk->num_rows === 0) {
            @$conn->query($sql);
        }
    }
}

function recordLogin($conn, $user, $role) {
    date_default_timezone_set('Asia/Manila');
    ensureLoginLogsTable($conn);
    closeStaleLoginSessions($conn);
    $uid = accountIdFromRow($user);
    if (!hasUserKey($uid)) {
        return;
    }
    $close = $conn->prepare("UPDATE login_logs SET time_out = NOW(), time_out_reason = 'new_login' WHERE user_id = ? AND time_out IS NULL");
    if ($close) {
        $close->bind_param('s', $uid);
        $close->execute();
        $close->close();
    }
    $idNo = userDisplayId($user);
    $name = registrationFullName($user);
    $client = parseClientDeviceBrowser();
    $ip = clientIpAddress();
    $device = $client['device'];
    $browser = $client['browser'];
    $ins = $conn->prepare("INSERT INTO login_logs (user_id, id_number, full_name, role, time_in, last_seen, ip_address, device, browser) VALUES (?,?,?,?,NOW(),NOW(),?,?,?)");
    if ($ins) {
        $ins->bind_param('sssssss', $uid, $idNo, $name, $role, $ip, $device, $browser);
        $ins->execute();
        $_SESSION['login_log_id'] = (int)$conn->insert_id;
        $ins->close();
    } else {
        $ins = $conn->prepare("INSERT INTO login_logs (user_id, id_number, full_name, role, time_in, last_seen) VALUES (?,?,?,?,NOW(),NOW())");
        if ($ins) {
            $ins->bind_param('ssss', $uid, $idNo, $name, $role);
            $ins->execute();
            $_SESSION['login_log_id'] = (int)$conn->insert_id;
            $ins->close();
        }
    }
    // Also append an activity_logs row so Login appears with IP/device in the audit trail.
    logAction($conn, $uid, 'login', '', array(
        'module' => 'auth',
        'allow_external_actor' => true,
        'actor_name' => $name,
        'actor_id_number' => $idNo,
        'actor_role' => $role,
        'ip_address' => $ip,
        'device' => $device,
        'browser' => $browser
    ));
}

function touchLoginSession($conn) {
    date_default_timezone_set('Asia/Manila');
    $logId = (int)($_SESSION['login_log_id'] ?? 0);
    if ($logId < 1) {
        return;
    }
    ensureLoginLogsTable($conn);
    $stmt = $conn->prepare("UPDATE login_logs SET last_seen = NOW() WHERE id = ? AND time_out IS NULL");
    if ($stmt) {
        $stmt->bind_param('i', $logId);
        $stmt->execute();
        $stmt->close();
    }
}

function closeStaleLoginSessions($conn) {
    date_default_timezone_set('Asia/Manila');
    ensureLoginLogsTable($conn);
    $keepId = (int)($_SESSION['login_log_id'] ?? 0);
    $sql = "UPDATE login_logs
            SET time_out = COALESCE(last_seen, time_in), time_out_reason = 'timeout'
            WHERE time_out IS NULL
              AND COALESCE(last_seen, time_in) < DATE_SUB(NOW(), INTERVAL " . (int)LOGIN_IDLE_MINUTES . " MINUTE)";
    if ($keepId > 0) {
        $sql .= " AND id <> " . $keepId;
    }
    @$conn->query($sql);
}

function recordLogout($conn, $userId = 0) {
    date_default_timezone_set('Asia/Manila');
    ensureLoginLogsTable($conn);
    $logId = (int)($_SESSION['login_log_id'] ?? 0);
    $uid = hasUserKey($userId) ? userKey($userId) : currentUserId();
    if ($logId > 0) {
        $stmt = $conn->prepare("UPDATE login_logs SET time_out = NOW(), time_out_reason = 'logout' WHERE id = ? AND time_out IS NULL");
        if ($stmt) {
            $stmt->bind_param('i', $logId);
            $stmt->execute();
            $stmt->close();
        }
    } elseif (hasUserKey($uid)) {
        $stmt = $conn->prepare("UPDATE login_logs SET time_out = NOW(), time_out_reason = 'logout' WHERE user_id = ? AND time_out IS NULL ORDER BY id DESC LIMIT 1");
        if ($stmt) {
            $stmt->bind_param('s', $uid);
            $stmt->execute();
            $stmt->close();
        }
    }
    if (hasUserKey($uid)) {
        logAction($conn, $uid, 'logout', '', array('module' => 'auth'));
        completeSuperAdminHandover($conn, $uid);
        reactivateUnblockedFormerSuperAdmins($conn, $uid);
    }
}

function roleRedirect($role) {
    if ($role === 'super_admin') return '../super_admin/html/dashboard.html';
    if ($role === 'admin') return '../admin/html/dashboard.html';
    return '../html/dashboard.html';
}

function canUpdateAccountInfo($actorRole, $targetRole) {
    $targetRole = $targetRole ?: 'user';
    if ($actorRole === 'super_admin') {
        return in_array($targetRole, ['super_admin', 'admin', 'user'], true);
    }
    if ($actorRole === 'admin') {
        return $targetRole === 'admin' || $targetRole === 'user';
    }
    return false;
}

function formatRoleLabel($role) {
    return ['super_admin'=>'Super Administrator','admin'=>'Administrator','user'=>'User'][$role] ?? $role;
}

function ensureSaHandoverSupport($conn) {
    static $done = false;
    if ($done || !$conn) {
        return;
    }
    $done = true;
    $col = @$conn->query("SHOW COLUMNS FROM users LIKE 'designated_super_admin'");
    if (!$col || $col->num_rows === 0) {
        @$conn->query("ALTER TABLE users ADD COLUMN designated_super_admin TINYINT(1) NOT NULL DEFAULT 0");
    }
    $former = @$conn->query("SHOW COLUMNS FROM users LIKE 'former_super_admin'");
    if (!$former || $former->num_rows === 0) {
        @$conn->query("ALTER TABLE users ADD COLUMN former_super_admin TINYINT(1) NOT NULL DEFAULT 0");
    }
    @$conn->query("ALTER TABLE users MODIFY account_status ENUM('active','blocked','inactive') NOT NULL DEFAULT 'active'");
}

/** Block the outgoing Super Admin but keep role as Super Admin until Unblock. */
function blockOutgoingSuperAdmin($conn, $userId) {
    ensureSaHandoverSupport($conn);
    $userId = userKey($userId);
    if (!hasUserKey($userId) || !$conn) {
        return;
    }
    $blocked = 'blocked';
    $sa = 'super_admin';
    $zero = 0;
    $one = 1;
    $up = $conn->prepare("UPDATE users SET account_status=?, role=?, designated_super_admin=?, former_super_admin=? WHERE id_number=?");
    if ($up) {
        $up->bind_param('ssiis', $blocked, $sa, $zero, $one, $userId);
        $up->execute();
        $up->close();
        $out = $conn->prepare("UPDATE login_logs SET time_out = NOW() WHERE user_id = ? AND time_out IS NULL");
        if ($out) {
            $out->bind_param('s', $userId);
            $out->execute();
            $out->close();
        }
        return;
    }
    $safe = escapeUserKey($conn, $userId);
    @$conn->query("UPDATE users SET account_status='blocked', role='super_admin', designated_super_admin=0, former_super_admin=1 WHERE id_number='" . $safe . "'");
}

/** @deprecated Keep alias so older calls still block without demoting early. */
function demoteOutgoingSuperAdminToAdmin($conn, $userId) {
    blockOutgoingSuperAdmin($conn, $userId);
}

function repairFormerSuperAdminAccounts($conn) {
    ensureSaHandoverSupport($conn);
    if (!$conn) {
        return;
    }
    // Keep blocked former Super Admins as Super Admin until they are unblocked.
    $q = @$conn->query("SELECT id_number FROM users WHERE IFNULL(account_status,'')='blocked' AND (role='super_admin' OR IFNULL(former_super_admin,0)=1 OR role='admin')");
    if ($q) {
        while ($row = $q->fetch_assoc()) {
            $uid = userKey($row['id_number'] ?? '');
            $st = $conn->prepare("SELECT role, IFNULL(former_super_admin,0) AS former_super_admin FROM users WHERE id_number=? LIMIT 1");
            if (!$st || !hasUserKey($uid)) {
                continue;
            }
            $st->bind_param('s', $uid);
            $st->execute();
            $u = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$u) {
                continue;
            }
            $isFormer = (int)($u['former_super_admin'] ?? 0) === 1 || ($u['role'] ?? '') === 'super_admin';
            if (!$isFormer) {
                continue;
            }
            blockOutgoingSuperAdmin($conn, $uid);
        }
    }
    $logs = @$conn->query("SELECT details, target FROM activity_logs WHERE action='block_account' AND (IFNULL(target,'') LIKE '%former Super%' OR IFNULL(details,'') LIKE '%former Super%')");
    if (!$logs) {
        return;
    }
    while ($log = $logs->fetch_assoc()) {
        $blob = trim(($log['details'] ?? '') . ' ' . ($log['target'] ?? ''));
        if (stripos($blob, 'former Super') === false) {
            continue;
        }
        if (!preg_match('/\bID\s+([A-Za-z0-9\-]+)\b/i', $blob, $m)) {
            continue;
        }
        $oid = userKey($m[1]);
        if (!hasUserKey($oid)) {
            continue;
        }
        $st = $conn->prepare("SELECT id_number, role, account_status FROM users WHERE id_number=? LIMIT 1");
        if (!$st) {
            continue;
        }
        $st->bind_param('s', $oid);
        $st->execute();
        $u = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$u || ($u['account_status'] ?? '') !== 'blocked') {
            continue;
        }
        blockOutgoingSuperAdmin($conn, $oid);
    }
}

function activateInactiveAccountOnLogin($conn, $userId) {
    ensureSaHandoverSupport($conn);
    $userId = userKey($userId);
    if (!hasUserKey($userId) || !$conn) {
        return;
    }
    $st = $conn->prepare("SELECT account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || ($row['account_status'] ?? '') !== 'inactive') {
        return;
    }
    $active = 'active';
    $zero = 0;
    $up = $conn->prepare("UPDATE users SET account_status=?, former_super_admin=? WHERE id_number=? AND account_status='inactive'");
    if ($up) {
        $up->bind_param('sis', $active, $zero, $userId);
        $up->execute();
        $up->close();
    }
}

function revertPrematureFormerAdminUnblock($conn) {
    ensureSaHandoverSupport($conn);
    ensureActivityLogsTable($conn);
    ensureLoginLogsTable($conn);
    if (!$conn) {
        return;
    }
    $logs = @$conn->query("SELECT details, target, created_at FROM activity_logs WHERE action='block_account' AND (IFNULL(target,'') LIKE '%former Super%' OR IFNULL(details,'') LIKE '%former Super%') ORDER BY id DESC");
    if (!$logs) {
        return;
    }
    $seen = array();
    while ($log = $logs->fetch_assoc()) {
        $blob = trim(($log['details'] ?? '') . ' ' . ($log['target'] ?? ''));
        if (!preg_match('/\bID\s+([A-Za-z0-9\-]+)\b/i', $blob, $m)) {
            continue;
        }
        $oid = userKey($m[1]);
        if (!hasUserKey($oid) || isset($seen[$oid])) {
            continue;
        }
        $seen[$oid] = true;
        $st = $conn->prepare("SELECT id_number, role, account_status FROM users WHERE id_number=? LIMIT 1");
        if (!$st) {
            continue;
        }
        $st->bind_param('s', $oid);
        $st->execute();
        $u = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$u) {
            continue;
        }
        $status = $u['account_status'] ?? '';
        $role = $u['role'] ?? '';
        if ($status !== 'active' || ($role !== 'admin' && $role !== 'user')) {
            continue;
        }
        $when = $log['created_at'] ?? '';
        $loggedIn = false;
        if ($when !== '') {
            $ls = $conn->prepare("SELECT id FROM login_logs WHERE user_id=? AND time_in > ? LIMIT 1");
            if ($ls) {
                $ls->bind_param('ss', $oid, $when);
                $ls->execute();
                $loggedIn = (bool)$ls->get_result()->fetch_assoc();
                $ls->close();
            }
        }
        if ($loggedIn) {
            continue;
        }
        // Inactive is for Super Admin handover only. Demoted Administrators stay Active.
    }
}

function countActiveSuperAdmins($conn) {
    ensureSaHandoverSupport($conn);
    $r = @$conn->query("SELECT COUNT(*) AS c FROM users WHERE role='super_admin' AND IFNULL(account_status,'active')='active'");
    if (!$r) {
        return 0;
    }
    $row = $r->fetch_assoc();
    return (int)($row['c'] ?? 0);
}

function superAdminCreateBlockedMessage() {
    return 'You cannot create another Super Admin while one is still unblocked. Block that Super Admin first, or wait until handover is finished.';
}

function superAdminSuccessorExists($conn, $excludeUserId = 0, $excludePendingId = 0) {
    ensurePendingRegistrationsTable($conn);
    ensureSaHandoverSupport($conn);
    $excludeUserId = userKey($excludeUserId);
    $excludePendingId = (int)$excludePendingId;
    $currentId = currentUserId();

    $pendingSql = "SELECT p.id FROM pending_registrations p
        LEFT JOIN users u ON u.username = p.username
        WHERE p.role='super_admin' AND p.status='pending' AND u.id_number IS NULL";
    if (hasUserKey($currentId)) {
        $pendingSql .= " AND (p.created_by='" . escapeUserKey($conn, $currentId) . "' OR p.created_by IS NULL)";
    }
    if ($excludePendingId > 0) {
        $pendingSql .= " AND p.id<>" . $excludePendingId;
    }
    $pendingSql .= " LIMIT 1";
    $pending = @$conn->query($pendingSql);
    if ($pending && $pending->num_rows > 0) {
        return true;
    }

    $sql = "SELECT id_number FROM users WHERE role='super_admin' AND IFNULL(account_status,'active') IN ('active','inactive')";
    $skip = array();
    if (hasUserKey($excludeUserId)) {
        $skip[] = $excludeUserId;
    }
    if (hasUserKey($currentId)) {
        $skip[] = $currentId;
    }
    $skip = array_values(array_unique($skip));
    if ($skip) {
        $quoted = array();
        foreach ($skip as $sid) {
            $quoted[] = "'" . escapeUserKey($conn, $sid) . "'";
        }
        $sql .= " AND id_number NOT IN (" . implode(',', $quoted) . ")";
    }
    $sql .= " LIMIT 1";
    $d = @$conn->query($sql);
    return $d && $d->num_rows > 0;
}

function effectiveLoginRole($conn, $userId, $fallbackRole = 'user') {
    $userId = userKey($userId);
    $role = $fallbackRole ?: 'user';
    if (!hasUserKey($userId) || !$conn) {
        return $role;
    }
    ensureSaHandoverSupport($conn);
    $st = $conn->prepare("SELECT role, designated_super_admin FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return $role;
    }
    $st->bind_param('s', $userId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return $role;
    }
    $role = $row['role'] ?: $role;
    if ((int)($row['designated_super_admin'] ?? 0) !== 1) {
        return $role;
    }
    if ($role !== 'super_admin') {
        $sa = 'super_admin';
        $active = 'active';
        $up = $conn->prepare("UPDATE users SET role=?, account_status=? WHERE id_number=?");
        if ($up) {
            $up->bind_param('sss', $sa, $active, $userId);
            $up->execute();
            $up->close();
        }
    }
    return 'super_admin';
}

function designateSuperAdminSuccessor($conn, $successorId, $currentSaId) {
    ensureSaHandoverSupport($conn);
    $successorId = userKey($successorId);
    $currentSaId = userKey($currentSaId);
    if (!hasUserKey($successorId)) {
        return 'Choose an account as the next Super Admin.';
    }
    if ($successorId === $currentSaId) {
        return 'You are already the Super Admin.';
    }
    $st = $conn->prepare("SELECT id_number, account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return 'Could not assign the next Super Admin.';
    }
    $st->bind_param('s', $successorId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return 'Account not found.';
    }
    $status = $row['account_status'] ?? 'active';
    if ($status === 'blocked' || $status === 'inactive') {
        return 'That account must be active before it can become Super Admin.';
    }
    @$conn->query("UPDATE users SET designated_super_admin=0");
    $up = $conn->prepare("UPDATE users SET designated_super_admin=1, role='super_admin', account_status='inactive' WHERE id_number=?");
    if (!$up) {
        return 'Could not assign the next Super Admin.';
    }
    $up->bind_param('s', $successorId);
    if (!$up->execute()) {
        $up->close();
        return 'Could not assign the next Super Admin.';
    }
    $up->close();
    return true;
}

function clearSuperAdminSuccessor($conn, $userId) {
    ensureSaHandoverSupport($conn);
    $userId = userKey($userId);
    if (!hasUserKey($userId)) {
        return;
    }
    $st = $conn->prepare("UPDATE users SET designated_super_admin=0 WHERE id_number=?");
    if ($st) {
        $st->bind_param('s', $userId);
        $st->execute();
        $st->close();
    }
}

function completeSuperAdminHandover($conn, $outgoingId) {
    ensureSaHandoverSupport($conn);
    $outgoingId = userKey($outgoingId);
    if (!hasUserKey($outgoingId)) {
        return;
    }
    $st = $conn->prepare("SELECT role, account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return;
    }
    $st->bind_param('s', $outgoingId);
    $st->execute();
    $me = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$me || ($me['role'] ?? '') !== 'super_admin') {
        return;
    }
    if (($me['account_status'] ?? 'active') !== 'active') {
        return;
    }
    $succ = $conn->prepare("SELECT id_number FROM users WHERE designated_super_admin=1 AND id_number<>? AND IFNULL(approval_status,'approved')='approved' LIMIT 1");
    if (!$succ) {
        return;
    }
    $succ->bind_param('s', $outgoingId);
    $succ->execute();
    $row = $succ->get_result()->fetch_assoc();
    $succ->close();
    if (!$row) {
        return;
    }
    $sid = userKey($row['id_number'] ?? '');
    $clear = $conn->prepare("UPDATE users SET designated_super_admin=0 WHERE id_number=?");
    if ($clear && hasUserKey($sid)) {
        $clear->bind_param('s', $sid);
        $clear->execute();
        $clear->close();
    }
    demoteOutgoingSuperAdminToAdmin($conn, $outgoingId);
}

function takeOverSuperAdminOnLogin($conn, $incomingId) {
    ensureSaHandoverSupport($conn);
    $incomingId = userKey($incomingId);
    if (!hasUserKey($incomingId) || !$conn) {
        return;
    }
    $st = $conn->prepare("SELECT role, designated_super_admin, account_status, registration_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        $st = $conn->prepare("SELECT role, designated_super_admin, account_status FROM users WHERE id_number=? LIMIT 1");
    }
    if (!$st) {
        return;
    }
    $st->bind_param('s', $incomingId);
    $st->execute();
    $me = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$me) {
        return;
    }
    $reg = $me['registration_status'] ?? 'complete';
    if ($reg === 'needs_profile' || $reg === 'incomplete') {
        return;
    }
    if (currentMustChangePassword($conn, $incomingId)) {
        return;
    }
    $isDesignated = (int)($me['designated_super_admin'] ?? 0) === 1;
    $wasInactive = ($me['account_status'] ?? '') === 'inactive';
    $isSuperAdmin = ($me['role'] ?? '') === 'super_admin' || $isDesignated;
    if (!$isSuperAdmin) {
        if ($wasInactive) {
            $act = $conn->prepare("UPDATE users SET account_status='active' WHERE id_number=? AND account_status='inactive'");
            if ($act) {
                $act->bind_param('s', $incomingId);
                $act->execute();
                $act->close();
            }
        }
        return;
    }
    if (!$wasInactive && !$isDesignated) {
        return;
    }
    $activate = $conn->prepare("UPDATE users SET role='super_admin', account_status='active', approval_status='approved', designated_super_admin=0 WHERE id_number=?");
    if ($activate) {
        $activate->bind_param('s', $incomingId);
        $activate->execute();
        $activate->close();
    }
    $find = $conn->prepare("SELECT id_number, username, first_name, last_name FROM users WHERE role='super_admin' AND id_number<>? AND IFNULL(account_status,'active') IN ('active','inactive')");
    if ($find) {
        $find->bind_param('s', $incomingId);
        $find->execute();
        $outgoing = $find->get_result()->fetch_all(MYSQLI_ASSOC);
        $find->close();
        foreach ($outgoing as $old) {
            $oldId = accountIdFromRow($old);
            demoteOutgoingSuperAdminToAdmin($conn, $oldId);
            $label = trim(($old['first_name'] ?? '') . ' ' . ($old['last_name'] ?? ''));
            if ($label === '') {
                $label = $old['username'] ?? ('ID ' . $oldId);
            }
            logAction($conn, $incomingId, 'block_account', 'ID ' . $oldId, array(
                'target' => 'former Super Administrator ' . $label
            ));
        }
    }
    repairFormerSuperAdminAccounts($conn);
}

function reactivateUnblockedFormerSuperAdmins($conn, $outgoingId) {
    ensureSaHandoverSupport($conn);
    $outgoingId = userKey($outgoingId);
    if (!hasUserKey($outgoingId) || !$conn) {
        return;
    }
    if (superAdminSuccessorExists($conn, $outgoingId)) {
        return;
    }
    $st = $conn->prepare("UPDATE users SET account_status='active' WHERE role='super_admin' AND account_status='inactive' AND IFNULL(designated_super_admin,0)=0 AND id_number<>?");
    if ($st) {
        $st->bind_param('s', $outgoingId);
        $st->execute();
        $st->close();
    }
}

function retireExtraSuperAdmins($conn, $keepId) {
    ensureSaHandoverSupport($conn);
    $keepId = userKey($keepId);
    if (!hasUserKey($keepId)) {
        return;
    }
    $q = $conn->prepare("SELECT id_number FROM users WHERE role='super_admin' AND IFNULL(account_status,'active') IN ('active','inactive') AND id_number<>?");
    if ($q) {
        $q->bind_param('s', $keepId);
        $q->execute();
        $rows = $q->get_result()->fetch_all(MYSQLI_ASSOC);
        $q->close();
        foreach ($rows as $row) {
            demoteOutgoingSuperAdminToAdmin($conn, accountIdFromRow($row));
        }
    }
}

function saveAccountProfile($conn, $id, $allowRoleChange = false) {
    $id = userKey($id);
    if (!hasUserKey($id)) {
        return 'Invalid account.';
    }
    $fn = getInput('first_name');
    $mn = getInput('middle_name');
    $ln = getInput('last_name');
    $sx = getInput('suffix');
    $bd = getInput('birthday');
    $age = (int)getInput('age');
    $gd = getInput('gender');
    $em = getInput('email');
    $un = getInput('username');
    if (array_key_exists('phone', $_POST)) {
        $ph = getInput('phone');
    } else {
        $curPh = $conn->prepare("SELECT phone FROM users WHERE id_number=? LIMIT 1");
        $ph = '';
        if ($curPh) {
            $curPh->bind_param('s', $id);
            $curPh->execute();
            $phRow = $curPh->get_result()->fetch_assoc();
            $curPh->close();
            $ph = (string)($phRow['phone'] ?? '');
        }
    }
    $st = getInput('street');
    $br = getInput('barangay');
    $ct = getInput('city');
    $pv = getInput('province');
    $co = getInput('country');
    $zp = getInput('zip_code');

    if ($fn === '' || $ln === '' || $em === '' || $un === '') {
        return 'First name, last name, email, and username are required.';
    }
    if (!isAllowedEmailAddress($em)) {
        return emailDomainValidationMessage();
    }

    $dup = $conn->prepare("SELECT id_number FROM users WHERE (username=? OR email=?) AND id_number<>? LIMIT 1");
    $dup->bind_param("sss", $un, $em, $id);
    $dup->execute();
    if ($dup->get_result()->fetch_assoc()) {
        return 'Username or email is already used by another account.';
    }

    if ($allowRoleChange) {
        $rl = getInput('role');
        if (!in_array($rl, ['super_admin', 'admin', 'user'], true)) return 'Invalid role.';
        if ($id === currentUserId() && $rl !== 'super_admin') {
            return 'You cannot change your own Super Admin role. Assign a successor instead, then log out.';
        }
        $q = $conn->prepare("UPDATE users SET first_name=?,middle_name=?,last_name=?,suffix=?,birthday=?,age=?,gender=?,email=?,username=?,phone=?,street=?,barangay=?,city=?,province=?,country=?,zip_code=?,role=? WHERE id_number=?");
        $q->bind_param("sssssissssssssssss", $fn, $mn, $ln, $sx, $bd, $age, $gd, $em, $un, $ph, $st, $br, $ct, $pv, $co, $zp, $rl, $id);
    } else {
        $q = $conn->prepare("UPDATE users SET first_name=?,middle_name=?,last_name=?,suffix=?,birthday=?,age=?,gender=?,email=?,username=?,phone=?,street=?,barangay=?,city=?,province=?,country=?,zip_code=? WHERE id_number=? AND role<>'super_admin'");
        $q->bind_param("sssssisssssssssss", $fn, $mn, $ln, $sx, $bd, $age, $gd, $em, $un, $ph, $st, $br, $ct, $pv, $co, $zp, $id);
    }
    if (!$q || !$q->execute()) return 'Could not update account.';
    return true;
}

function nextSchoolId($conn) {
    $year = date('Y');
    $max = 0;
    $like = $year . '-%';
    $safeLike = $conn->real_escape_string($like);
    $queries = array(
        "SELECT id_number, employee_id FROM users WHERE id_number LIKE '$safeLike' OR employee_id LIKE '$safeLike'"
    );
    ensurePendingRegistrationsTable($conn);
    $queries[] = "SELECT id_number, NULL AS employee_id FROM pending_registrations WHERE id_number LIKE '$safeLike'";
    foreach ($queries as $sql) {
        $r = @$conn->query($sql);
        if (!$r) {
            continue;
        }
        while ($row = $r->fetch_assoc()) {
            foreach (array('id_number', 'employee_id') as $col) {
                $val = trim((string)($row[$col] ?? ''));
                if (preg_match('/^' . preg_quote($year, '/') . '-(\d+)$/', $val, $m)) {
                    $n = (int)$m[1];
                    if ($n > $max) {
                        $max = $n;
                    }
                }
            }
        }
    }
    $n = $max + 1;
    do {
        $id = $year . '-' . str_pad((string)$n, 4, '0', STR_PAD_LEFT);
        if (!idNumberTaken($conn, $id)) {
            return $id;
        }
        $n++;
    } while ($n < 10000);
    return $year . '-' . str_pad((string)$n, 4, '0', STR_PAD_LEFT);
}

function idNumberTaken($conn, $id) {
    $id = trim((string)$id);
    if ($id === '') {
        return false;
    }
    $chk = $conn->prepare("SELECT id_number FROM users WHERE id_number = ? OR employee_id = ? LIMIT 1");
    if ($chk) {
        $chk->bind_param('ss', $id, $id);
        $chk->execute();
        $exists = $chk->get_result()->fetch_assoc();
        $chk->close();
        if ($exists) {
            return true;
        }
    }
    ensurePendingRegistrationsTable($conn);
    $chk = $conn->prepare("SELECT id FROM pending_registrations WHERE id_number = ? LIMIT 1");
    if ($chk) {
        $chk->bind_param('s', $id);
        $chk->execute();
        $exists = $chk->get_result()->fetch_assoc();
        $chk->close();
        return (bool)$exists;
    }
    return false;
}

function usernameOrEmailTaken($conn, $username, $email, $excludePendingId = 0) {
    $chk = $conn->prepare("SELECT id_number FROM users WHERE username = ? OR email = ? LIMIT 1");
    if ($chk) {
        $chk->bind_param('ss', $username, $email);
        $chk->execute();
        $exists = $chk->get_result()->fetch_assoc();
        $chk->close();
        if ($exists) {
            return true;
        }
    }
    ensurePendingRegistrationsTable($conn);
    $sql = "SELECT id FROM pending_registrations WHERE (username = ? OR email = ?)";
    if ($excludePendingId > 0) {
        $sql .= " AND id <> ?";
    }
    $sql .= " LIMIT 1";
    $chk = $conn->prepare($sql);
    if (!$chk) {
        return false;
    }
    if ($excludePendingId > 0) {
        $chk->bind_param('ssi', $username, $email, $excludePendingId);
    } else {
        $chk->bind_param('ss', $username, $email);
    }
    $chk->execute();
    $exists = $chk->get_result()->fetch_assoc();
    $chk->close();
    return (bool)$exists;
}

function userDisplayId($row) {
    $id = trim((string)($row['id_number'] ?? ''));
    if ($id !== '') return $id;
    $emp = trim((string)($row['employee_id'] ?? ''));
    return $emp !== '' ? $emp : '';
}

function bindMysqliParams($stmt, $types, &$params) {
    if ($types === '') {
        return;
    }
    $bind = array($types);
    foreach ($params as $key => $value) {
        $bind[] = &$params[$key];
    }
    call_user_func_array(array($stmt, 'bind_param'), $bind);
}

function approvedUserOnlySql() {
    return " AND IFNULL(approval_status,'approved')='approved' AND IFNULL(registration_status,'complete')='complete'";
}

function pendingCreatedAccountsWhere() {
    return "IFNULL(approval_status,'')='pending' AND IFNULL(registration_status,'complete')='complete' AND (role='user' OR role IS NULL OR role='')";
}

function ensurePendingRegistrationsTable($conn) {
    static $ready = false;
    if ($ready) {
        return;
    }
    $conn->query("CREATE TABLE IF NOT EXISTS pending_registrations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        first_name VARCHAR(50) NOT NULL,
        middle_name VARCHAR(50) DEFAULT NULL,
        last_name VARCHAR(50) NOT NULL,
        suffix VARCHAR(20) DEFAULT NULL,
        birthday DATE DEFAULT NULL,
        age INT DEFAULT NULL,
        gender VARCHAR(20) DEFAULT NULL,
        id_number VARCHAR(50) DEFAULT NULL,
        email VARCHAR(100) DEFAULT NULL,
        username VARCHAR(80) DEFAULT NULL,
        password VARCHAR(255) NOT NULL,
        street VARCHAR(150) DEFAULT NULL,
        barangay VARCHAR(100) DEFAULT NULL,
        city VARCHAR(100) DEFAULT NULL,
        province VARCHAR(100) DEFAULT NULL,
        country VARCHAR(100) DEFAULT NULL,
        zip_code VARCHAR(20) DEFAULT NULL,
        phone VARCHAR(20) DEFAULT NULL,
        authQuestion1 VARCHAR(255) DEFAULT NULL,
        authAnswer1 VARCHAR(255) DEFAULT NULL,
        authQuestion2 VARCHAR(255) DEFAULT NULL,
        authAnswer2 VARCHAR(255) DEFAULT NULL,
        authQuestion3 VARCHAR(255) DEFAULT NULL,
        authAnswer3 VARCHAR(255) DEFAULT NULL,
        status ENUM('pending','rejected') NOT NULL DEFAULT 'pending',
        role VARCHAR(30) NOT NULL DEFAULT 'user',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
    $roleCol = @$conn->query("SHOW COLUMNS FROM pending_registrations LIKE 'role'");
    if ($roleCol && $roleCol->num_rows === 0) {
        @$conn->query("ALTER TABLE pending_registrations ADD COLUMN role VARCHAR(30) NOT NULL DEFAULT 'user'");
    }
    $mustCol = @$conn->query("SHOW COLUMNS FROM pending_registrations LIKE 'must_change_password'");
    if (!$mustCol || $mustCol->num_rows === 0) {
        @$conn->query("ALTER TABLE pending_registrations ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0");
    }
    $byCol = @$conn->query("SHOW COLUMNS FROM pending_registrations LIKE 'created_by'");
    if (!$byCol || $byCol->num_rows === 0) {
        @$conn->query("ALTER TABLE pending_registrations ADD COLUMN created_by INT DEFAULT NULL");
    }
    $privCol = @$conn->query("SHOW COLUMNS FROM pending_registrations LIKE 'privileges'");
    if (!$privCol || $privCol->num_rows === 0) {
        @$conn->query("ALTER TABLE pending_registrations ADD COLUMN privileges TEXT DEFAULT NULL");
    }
    migratePendingUsersOutOfUsers($conn);
    $ready = true;
}

function currentPendingRegistrationId() {
    return (int)($_SESSION['pending_registration_id'] ?? 0);
}

function pendingNeedsProfile($row) {
    $name = trim((string)($row['first_name'] ?? ''));
    $email = strtolower(trim((string)($row['email'] ?? '')));
    return $name === '' || $email === '' || strpos($email, '@csu.invalid') !== false;
}

function pendingOnboardingRedirect($row) {
    if ((int)($row['must_change_password'] ?? 0) === 1) {
        return '../html/force-change-password.html';
    }
    if (pendingNeedsProfile($row)) {
        return '../html/complete-profile.html';
    }
    if (trim((string)($row['authQuestion1'] ?? '')) === '') {
        return '../html/question.html?setup=1';
    }
    return '';
}

function fetchPendingRegistration($conn, $id) {
    $id = (int)$id;
    if ($id < 1) {
        return null;
    }
    $st = $conn->prepare("SELECT * FROM pending_registrations WHERE id=? AND status='pending' LIMIT 1");
    if (!$st) {
        return null;
    }
    $st->bind_param('i', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return $row ?: null;
}

function pendingOnboardingPayload($row) {
    $pid = (int)($row['id'] ?? 0);
    $_SESSION['pending_registration_id'] = $pid;
    $_SESSION['username'] = $row['username'] ?? '';
    $_SESSION['full_name'] = trim((string)($row['first_name'] ?? '') . ' ' . (string)($row['last_name'] ?? ''));
    unset($_SESSION['user_id'], $_SESSION['role']);

    if ((int)($row['must_change_password'] ?? 0) === 1) {
        return [
            'status' => 'success',
            'message' => 'You must change the default password before you can continue.',
            'redirect' => '../html/force-change-password.html',
            'must_change_password' => true
        ];
    }
    if (pendingNeedsProfile($row)) {
        return [
            'status' => 'success',
            'message' => 'Please complete your information to finish your account.',
            'redirect' => '../html/complete-profile.html'
        ];
    }
    if (trim((string)($row['authQuestion1'] ?? '')) === '') {
        $_SESSION['setup_questions_pending_id'] = $pid;
        return [
            'status' => 'need_questions',
            'message' => 'Please set up your security questions to finish your account.',
            'redirect' => '../html/question.html?setup=1'
        ];
    }
    unset($_SESSION['pending_registration_id'], $_SESSION['username'], $_SESSION['full_name'], $_SESSION['setup_questions_pending_id']);
    return [
        'status' => 'error',
        'reason' => 'pending_approval',
        'message' => 'Your registration is pending approval by a Super Administrator or an Administrator. Please wait.'
    ];
}

function passwordAlreadyUsed($conn, $plain, $excludeUserId = 0, $excludePendingId = 0) {
    return false;
}

function migratePendingUsersOutOfUsers($conn) {
    $col = @$conn->query("SHOW COLUMNS FROM users LIKE 'approval_status'");
    if (!$col || $col->num_rows === 0) {
        return;
    }
    $rows = @$conn->query("SELECT * FROM users WHERE approval_status IN ('pending','rejected')");
    if (!$rows) {
        return;
    }
    while ($user = $rows->fetch_assoc()) {
        $username = $user['username'] ?? '';
        $dup = $conn->prepare("SELECT id FROM pending_registrations WHERE username = ? LIMIT 1");
        $already = false;
        if ($dup) {
            $dup->bind_param('s', $username);
            $dup->execute();
            $already = (bool)$dup->get_result()->fetch_assoc();
            $dup->close();
        }
        $q1 = $a1 = $q2 = $a2 = $q3 = $a3 = '';
        $uid = userKey($user['id_number'] ?? '');
        $safeUid = escapeUserKey($conn, $uid);
        $qs = $safeUid !== '' ? @$conn->query("SELECT * FROM security_questions WHERE user_id='$safeUid' LIMIT 1") : null;
        if ($qs && ($qrow = $qs->fetch_assoc())) {
            $q1 = $qrow['authQuestion1'] ?? '';
            $a1 = $qrow['authAnswer1'] ?? '';
            $q2 = $qrow['authQuestion2'] ?? '';
            $a2 = $qrow['authAnswer2'] ?? '';
            $q3 = $qrow['authQuestion3'] ?? '';
            $a3 = $qrow['authAnswer3'] ?? '';
        }
        $status = ($user['approval_status'] === 'rejected') ? 'rejected' : 'pending';
        if (!$already) {
            $ins = $conn->prepare("INSERT INTO pending_registrations
                (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, phone, authQuestion1, authAnswer1, authQuestion2, authAnswer2, authQuestion3, authAnswer3, status)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
            if ($ins) {
                $age = (int)($user['age'] ?? 0);
                $ins->bind_param(
                    'sssssisssssssssssssssssss',
                    $user['first_name'],
                    $user['middle_name'],
                    $user['last_name'],
                    $user['suffix'],
                    $user['birthday'],
                    $age,
                    $user['gender'],
                    $user['id_number'],
                    $user['email'],
                    $user['username'],
                    $user['password'],
                    $user['street'],
                    $user['barangay'],
                    $user['city'],
                    $user['province'],
                    $user['country'],
                    $user['zip_code'],
                    $user['phone'],
                    $q1, $a1, $q2, $a2, $q3, $a3,
                    $status
                );
                $ins->execute();
                $newPendingId = (int)$conn->insert_id;
                $ins->close();
                $migRole = $user['role'] ?? 'user';
                $migMust = (int)($user['must_change_password'] ?? 0);
                $migBy = userKey($user['created_by'] ?? '');
                $fix = $conn->prepare("UPDATE pending_registrations SET role=?, must_change_password=?, created_by=? WHERE id=?");
                if ($fix) {
                    $fix->bind_param('sisi', $migRole, $migMust, $migBy, $newPendingId);
                    $fix->execute();
                    $fix->close();
                }
            }
        }
        if ($safeUid !== '') {
            @$conn->query("DELETE FROM security_questions WHERE user_id='$safeUid'");
            removePlayersOfUser($conn, $safeUid);
            @$conn->query("DELETE FROM users WHERE id_number='$safeUid'");
        }
    }
}

function pendingReadyWhere() {
    return "status='pending' AND TRIM(IFNULL(authQuestion1,'')) <> '' AND IFNULL(role,'user')='user'";
}

function pendingRegistrationCount($conn) {
    ensurePendingRegistrationsTable($conn);
    $total = 0;
    $r = @$conn->query("SELECT COUNT(*) c FROM pending_registrations WHERE " . pendingReadyWhere());
    if ($r) {
        $total += (int)($r->fetch_assoc()['c'] ?? 0);
    }
    $u = @$conn->query("SELECT COUNT(*) c FROM users WHERE " . pendingCreatedAccountsWhere());
    if ($u) {
        $total += (int)($u->fetch_assoc()['c'] ?? 0);
    }
    return $total;
}

function pendingRegistrationItems($conn) {
    ensurePendingRegistrationsTable($conn);
    $items = array();
    $r = @$conn->query("SELECT id, first_name, last_name, username, id_number, created_at, role FROM pending_registrations WHERE " . pendingReadyWhere() . " ORDER BY created_at DESC LIMIT 30");
    if ($r) {
        while ($row = $r->fetch_assoc()) {
            $items[] = array(
                'id' => (int)$row['id'],
                'name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'username' => $row['username'] ?? '',
                'id_number' => $row['id_number'] ?? '',
                'role' => $row['role'] ?? 'user',
                'created_at' => $row['created_at'] ?? '',
                'pending_source' => 'registrations'
            );
        }
    }
    $u = @$conn->query("SELECT id_number, first_name, last_name, username, employee_id, created_at, role FROM users WHERE " . pendingCreatedAccountsWhere() . " ORDER BY created_at DESC LIMIT 30");
    if ($u) {
        while ($row = $u->fetch_assoc()) {
            $items[] = array(
                'id' => accountIdFromRow($row),
                'name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                'username' => $row['username'] ?? '',
                'id_number' => $row['id_number'] ?: ($row['employee_id'] ?? ''),
                'role' => $row['role'] ?? 'user',
                'created_at' => $row['created_at'] ?? '',
                'pending_source' => 'users'
            );
        }
    }
    usort($items, function ($a, $b) {
        return strcmp((string)($b['created_at'] ?? ''), (string)($a['created_at'] ?? ''));
    });
    return array_slice($items, 0, 30);
}

function approvePendingRegistration($conn, $id, $allowAdmin = false) {
    ensurePendingRegistrationsTable($conn);
    $id = (int)$id;
    $stmt = $conn->prepare("SELECT * FROM pending_registrations WHERE id=? AND status='pending'");
    if (!$stmt) {
        return 'Pending registration table is not available.';
    }
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();
    if (!$row) {
        return 'Pending registration not found.';
    }

    $chk = $conn->prepare("SELECT id_number FROM users WHERE username=? OR email=? LIMIT 1");
    $chk->bind_param('ss', $row['username'], $row['email']);
    $chk->execute();
    if ($chk->get_result()->fetch_assoc()) {
        $chk->close();
        return 'Username or email is already used by an approved account.';
    }
    $chk->close();

    $idNumber = trim((string)($row['id_number'] ?? ''));
    if ($idNumber === '' || idNumberTaken($conn, $idNumber)) {
        $idNumber = nextSchoolId($conn);
    }
    $age = (int)($row['age'] ?? 0);
    $complete = 'complete';
    $role = $row['role'] ?? 'user';
    if (!in_array($role, ['super_admin', 'admin', 'user'], true)) {
        $role = 'user';
    }
    if ($role === 'super_admin' && ($_SESSION['role'] ?? '') !== 'super_admin') {
        return 'Only Super Admin can approve Super Administrator accounts.';
    }
    if ($role === 'admin' && !$allowAdmin && ($_SESSION['role'] ?? '') !== 'super_admin') {
        return 'Administrator accounts do not go through User Registration.';
    }
    $intendedRole = $role;
    if ($intendedRole === 'super_admin' && superAdminSuccessorExists($conn, 0, $id)) {
        return superAdminCreateBlockedMessage();
    }
    $active = ($role === 'super_admin') ? 'inactive' : 'active';
    $approved = 'approved';

    $ins = $conn->prepare("INSERT INTO users (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status, employee_id, role, account_status, approval_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    if (!$ins) {
        $ins = $conn->prepare("INSERT INTO users (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
        if (!$ins) {
            return 'Could not save the approved user.';
        }
        $ins->bind_param(
            'sssssissssssssssss',
            $row['first_name'], $row['middle_name'], $row['last_name'], $row['suffix'],
            $row['birthday'], $age, $row['gender'], $idNumber, $row['email'], $row['username'],
            $row['password'], $row['street'], $row['barangay'], $row['city'], $row['province'],
            $row['country'], $row['zip_code'], $complete
        );
    } else {
        $ins->bind_param(
            'sssssissssssssssssssss',
            $row['first_name'], $row['middle_name'], $row['last_name'], $row['suffix'],
            $row['birthday'], $age, $row['gender'], $idNumber, $row['email'], $row['username'],
            $row['password'], $row['street'], $row['barangay'], $row['city'], $row['province'],
            $row['country'], $row['zip_code'], $complete, $idNumber, $role, $active, $approved
        );
    }
    if (!$ins->execute()) {
        $err = $ins->error;
        $ins->close();
        return $err !== '' ? $err : 'Could not save the approved user.';
    }
    $userId = $idNumber;
    $ins->close();
    applyPendingAccountExtras($conn, $userId, $row);

    if (!empty($row['authQuestion1']) && !empty($row['authAnswer1'])) {
        $qs = $conn->prepare("INSERT INTO security_questions (user_id, authQuestion1, authAnswer1, authQuestion2, authAnswer2, authQuestion3, authAnswer3) VALUES (?,?,?,?,?,?,?)");
        if ($qs) {
            $qs->bind_param(
                'sssssss',
                $userId,
                $row['authQuestion1'], $row['authAnswer1'],
                $row['authQuestion2'], $row['authAnswer2'],
                $row['authQuestion3'], $row['authAnswer3']
            );
            $qs->execute();
            $qs->close();
        }
    }

    $del = $conn->prepare("DELETE FROM pending_registrations WHERE id=?");
    if ($del) {
        $del->bind_param('i', $id);
        $del->execute();
        $del->close();
    }
    if ($intendedRole === 'super_admin') {
        designateSuperAdminSuccessor($conn, $userId, currentUserId());
    }
    return true;
}

function rejectPendingRegistration($conn, $id) {
    ensurePendingRegistrationsTable($conn);
    $id = (int)$id;
    $stmt = $conn->prepare("UPDATE pending_registrations SET status='rejected' WHERE id=? AND status='pending'");
    if (!$stmt) {
        return 'Pending registration table is not available.';
    }
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $ok = $stmt->affected_rows > 0;
    $stmt->close();
    return $ok ? true : 'Pending registration not found.';
}

function approvePendingUserAccount($conn, $id) {
    $id = userKey($id);
    $st = $conn->prepare("SELECT id_number, role, registration_status, approval_status, designated_super_admin FROM users WHERE id_number=? LIMIT 1");
    if (!$st || !hasUserKey($id)) {
        return 'Account not found.';
    }
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || ($row['approval_status'] ?? '') !== 'pending') {
        return 'Pending account not found.';
    }
    if (($row['registration_status'] ?? '') !== 'complete') {
        return 'They must finish their information and security questions first.';
    }
    $role = $row['role'] ?? 'user';
    if (in_array($role, ['admin', 'super_admin'], true) && ($_SESSION['role'] ?? '') !== 'super_admin') {
        return 'Only Super Admin can approve Administrator or Super Administrator accounts.';
    }
    $up = $conn->prepare("UPDATE users SET approval_status='approved' WHERE id_number=? AND approval_status='pending'");
    if (!$up) {
        return 'Could not approve this account.';
    }
    $up->bind_param('s', $id);
    if (!$up->execute() || $up->affected_rows < 1) {
        $up->close();
        return 'Could not approve this account.';
    }
    $up->close();
    if ((int)($row['designated_super_admin'] ?? 0) === 1 || ($row['role'] ?? '') === 'super_admin') {
        designateSuperAdminSuccessor($conn, $id, currentUserId());
    }
    return true;
}

function rejectPendingUserAccount($conn, $id) {
    $id = userKey($id);
    $st = $conn->prepare("SELECT id_number, role, approval_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st || !hasUserKey($id)) {
        return 'Account not found.';
    }
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || ($row['approval_status'] ?? '') !== 'pending') {
        return 'Pending account not found.';
    }
    $role = $row['role'] ?? 'user';
    if (in_array($role, ['admin', 'super_admin'], true) && ($_SESSION['role'] ?? '') !== 'super_admin') {
        return 'Only Super Admin can reject Administrator or Super Administrator accounts.';
    }
    $up = $conn->prepare("UPDATE users SET approval_status='rejected', designated_super_admin=0 WHERE id_number=? AND approval_status='pending'");
    if (!$up) {
        return 'Could not reject this account.';
    }
    $up->bind_param('s', $id);
    $ok = $up->execute() && $up->affected_rows > 0;
    $up->close();
    return $ok ? true : 'Pending account not found.';
}

function resolvePendingApproval($conn, $id, $source, $approve) {
    $source = $source === 'users' ? 'users' : 'registrations';
    if ($source === 'users') {
        return $approve ? approvePendingUserAccount($conn, $id) : rejectPendingUserAccount($conn, $id);
    }
    return $approve ? approvePendingRegistration($conn, $id) : rejectPendingRegistration($conn, $id);
}

function allowedPerPageValues() {
    return array(5, 10, 15, 25, 50, 100, 250, 500, 100000);
}

function requestPerPage($default = 25) {
    $n = (int)getInput('per_page', (string)$default);
    return in_array($n, allowedPerPageValues(), true) ? $n : $default;
}

function paginateArray($rows) {
    $rows = is_array($rows) ? array_values($rows) : array();
    $perPage = requestPerPage();
    $page = max(1, (int)getInput('page', '1'));
    $total = count($rows);
    $pages = max(1, (int)ceil($total / max(1, $perPage)));
    if ($page > $pages) {
        $page = $pages;
    }
    $slice = array_slice($rows, ($page - 1) * $perPage, $perPage);
    return array($slice, $total, $page, $pages, $perPage);
}

function paginationMeta($total, $page, $pages, $perPage) {
    return array(
        'total' => (int)$total,
        'page' => (int)$page,
        'pages' => (int)$pages,
        'per_page' => (int)$perPage
    );
}

function paginateRegistrationRows($conn, $table, $whereSql, $types, $params, $selectSql, $orderSql) {
    $page = max(1, (int)getInput('page', '1'));
    $perPage = requestPerPage();
    $total = 0;
    $countStmt = $conn->prepare("SELECT COUNT(*) AS c FROM $table WHERE $whereSql");
    if ($countStmt) {
        bindMysqliParams($countStmt, $types, $params);
        $countStmt->execute();
        $countRow = $countStmt->get_result()->fetch_assoc();
        $total = (int)($countRow['c'] ?? 0);
        $countStmt->close();
    }
    $pages = max(1, (int)ceil($total / $perPage));
    if ($page > $pages) {
        $page = $pages;
    }
    $offset = ($page - 1) * $perPage;
    $rows = array();
    $listTypes = $types . 'ii';
    $listParams = $params;
    $listParams[] = $perPage;
    $listParams[] = $offset;
    $listStmt = $conn->prepare("SELECT $selectSql FROM $table WHERE $whereSql $orderSql LIMIT ? OFFSET ?");
    if ($listStmt) {
        bindMysqliParams($listStmt, $listTypes, $listParams);
        $listStmt->execute();
        $result = $listStmt->get_result();
        while ($row = $result->fetch_assoc()) {
            $rows[] = $row;
        }
        $listStmt->close();
    }
    return array($rows, $total, $page, $pages, $perPage);
}

function listUserRegistrations($conn, $includePendingRequests = false) {
    ensurePendingRegistrationsTable($conn);
    autoAcceptPendingAdministratorRequests($conn);
    $filter = getInput('filter', 'pending');
    if ($filter === 'blocked') {
        $filter = 'approved';
    }
    $search = getInput('search');
    $month = getInput('month');
    $date = getInput('date');
    // Optional date range and sorting; callers that omit them keep newest-first.
    $from = (string)getInput('from');
    $to = (string)getInput('to');
    $from = preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) ? $from : '';
    $to = preg_match('/^\d{4}-\d{2}-\d{2}$/', $to) ? $to : '';
    $sortByName = getInput('sort') === 'name';
    $dir = strtolower((string)getInput('dir', $sortByName ? 'asc' : 'desc')) === 'asc' ? 'ASC' : 'DESC';

    if ($filter === 'pending' || $filter === 'rejected') {
        $where = array('status = ?');
        $types = 's';
        $params = array($filter);
        if ($filter === 'pending') {
            $where[] = "TRIM(IFNULL(authQuestion1,'')) <> ''";
        }
        $where[] = "IFNULL(role,'user')='user'";
        if ($search !== '') {
            $like = '%' . $search . '%';
            $where[] = '(id_number LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR username LIKE ?)';
            $types .= 'sssss';
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
            $params[] = $like;
        }
        if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            $where[] = 'DATE(created_at) = ?';
            $types .= 's';
            $params[] = $date;
        }
        if ($month !== '' && preg_match('/^\d{4}-\d{2}$/', $month)) {
            $where[] = "DATE_FORMAT(created_at, '%Y-%m') = ?";
            $types .= 's';
            $params[] = $month;
        }
        if ($from !== '') {
            $where[] = 'DATE(created_at) >= ?';
            $types .= 's';
            $params[] = $from;
        }
        if ($to !== '') {
            $where[] = 'DATE(created_at) <= ?';
            $types .= 's';
            $params[] = $to;
        }
        $whereSql = implode(' AND ', $where);
        $regs = array();
        $listStmt = $conn->prepare("SELECT id, id_number, first_name, last_name, email, username, status, created_at, role FROM pending_registrations WHERE $whereSql ORDER BY created_at DESC, id DESC");
        if ($listStmt) {
            bindMysqliParams($listStmt, $types, $params);
            $listStmt->execute();
            $result = $listStmt->get_result();
            while ($row = $result->fetch_assoc()) {
                $row['employee_id'] = userDisplayId($row);
                $row['approval_status'] = $row['status'];
                $row['account_status'] = '';
                $row['source'] = 'pending';
                $row['pending_source'] = 'registrations';
                $row['pending_requests'] = array();
                $regs[] = $row;
            }
            $listStmt->close();
        }

        $userWhere = array($filter === 'pending' ? pendingCreatedAccountsWhere() : "IFNULL(approval_status,'')='rejected'");
        $userTypes = '';
        $userParams = array();
        $userWhere[] = "(role='user' OR role IS NULL OR role='')";
        if ($search !== '') {
            $like = '%' . $search . '%';
            $userWhere[] = '(id_number LIKE ? OR employee_id LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR username LIKE ?)';
            $userTypes .= 'ssssss';
            $userParams = array($like, $like, $like, $like, $like, $like);
        }
        if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            $userWhere[] = 'DATE(created_at) = ?';
            $userTypes .= 's';
            $userParams[] = $date;
        }
        if ($month !== '' && preg_match('/^\d{4}-\d{2}$/', $month)) {
            $userWhere[] = "DATE_FORMAT(created_at, '%Y-%m') = ?";
            $userTypes .= 's';
            $userParams[] = $month;
        }
        if ($from !== '') {
            $userWhere[] = 'DATE(created_at) >= ?';
            $userTypes .= 's';
            $userParams[] = $from;
        }
        if ($to !== '') {
            $userWhere[] = 'DATE(created_at) <= ?';
            $userTypes .= 's';
            $userParams[] = $to;
        }
        $userWhereSql = implode(' AND ', $userWhere);
        $userStmt = $conn->prepare("SELECT id_number, employee_id, first_name, last_name, email, username, approval_status, created_at, role FROM users WHERE $userWhereSql ORDER BY created_at DESC, id_number DESC");
        if ($userStmt) {
            bindMysqliParams($userStmt, $userTypes, $userParams);
            $userStmt->execute();
            $userResult = $userStmt->get_result();
            while ($row = $userResult->fetch_assoc()) {
                $row = normalizeUserRow($row);
                $row['employee_id'] = userDisplayId($row);
                $row['account_status'] = '';
                $row['source'] = 'pending';
                $row['pending_source'] = 'users';
                $row['pending_requests'] = array();
                $regs[] = $row;
            }
            $userStmt->close();
        }

        usort($regs, function ($a, $b) use ($sortByName, $dir) {
            if ($sortByName) {
                $cmp = strcasecmp(
                    trim(($a['first_name'] ?? '') . ' ' . ($a['last_name'] ?? '')),
                    trim(($b['first_name'] ?? '') . ' ' . ($b['last_name'] ?? ''))
                );
            } else {
                $cmp = strcmp((string)($a['created_at'] ?? ''), (string)($b['created_at'] ?? ''));
            }
            return $dir === 'ASC' ? $cmp : -$cmp;
        });
        list($regs, $total, $page, $pages, $perPage) = paginateArray($regs);
        return array_merge([
            'status' => 'success',
            'registrations' => $regs
        ], paginationMeta($total, $page, $pages, $perPage));
    }

    $where = array("(role='user' OR role IS NULL OR role='')");
    $types = '';
    $params = array();
    $chk = @$conn->query("SHOW TABLES LIKE 'delete_requests'");
    if ($chk && $chk->num_rows > 0) {
        $where[] = "id_number NOT IN (SELECT target_id FROM delete_requests WHERE target_type='account' AND status='approved' AND (request_type='delete' OR request_type IS NULL OR request_type=''))";
    }
    if ($filter === 'approved') {
        $where[] = "IFNULL(approval_status,'approved')='approved' AND IFNULL(account_status,'active')!='blocked'";
    } elseif ($filter === 'blocked') {
        $where[] = "account_status='blocked'";
    }
    if ($search !== '') {
        $like = '%' . $search . '%';
        $where[] = '(id_number LIKE ? OR employee_id LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR username LIKE ?)';
        $types .= 'ssssss';
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
    }
    $hasCreated = false;
    $createdCol = @$conn->query("SHOW COLUMNS FROM users LIKE 'created_at'");
    if ($createdCol && $createdCol->num_rows > 0) {
        $hasCreated = true;
    }
    if ($hasCreated && $date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        $where[] = 'DATE(created_at) = ?';
        $types .= 's';
        $params[] = $date;
    }
    if ($hasCreated && $month !== '' && preg_match('/^\d{4}-\d{2}$/', $month)) {
        $where[] = "DATE_FORMAT(created_at, '%Y-%m') = ?";
        $types .= 's';
        $params[] = $month;
    }
    if ($hasCreated && $from !== '') {
        $where[] = 'DATE(created_at) >= ?';
        $types .= 's';
        $params[] = $from;
    }
    if ($hasCreated && $to !== '') {
        $where[] = 'DATE(created_at) <= ?';
        $types .= 's';
        $params[] = $to;
    }
    $whereSql = implode(' AND ', $where);
    if ($sortByName) {
        $orderSql = "ORDER BY first_name $dir, last_name $dir, id_number $dir";
    } else {
        $orderSql = $hasCreated ? "ORDER BY created_at $dir, id_number $dir" : "ORDER BY id_number $dir";
    }
    $select = 'id_number, employee_id, first_name, last_name, email, username, approval_status, account_status'
        . ($hasCreated ? ', created_at' : '');
    list($regs, $total, $page, $pages, $perPage) = paginateRegistrationRows(
        $conn,
        'users',
        $whereSql,
        $types,
        $params,
        $select,
        $orderSql
    );
    $pendingMap = $includePendingRequests ? pendingAccountRequests($conn) : array();
    foreach ($regs as &$row) {
        $row = normalizeUserRow($row);
        $row['employee_id'] = userDisplayId($row);
        if (!$hasCreated) {
            $row['created_at'] = null;
        }
        $row['source'] = 'user';
        if ($includePendingRequests) {
            $row['pending_requests'] = $pendingMap[accountIdFromRow($row)] ?? array();
        }
    }
    unset($row);
    return array(
        'status' => 'success',
        'registrations' => $regs,
        'total' => $total,
        'page' => $page,
        'per_page' => $perPage,
        'pages' => $pages
    );
}

/** Totals for the stat cards and tab badges. Mirrors the filters in listUserRegistrations(). */
function registrationStats($conn) {
    ensurePendingRegistrationsTable($conn);
    $week = 'created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
    $month = "DATE_FORMAT(created_at,'%Y-%m') = DATE_FORMAT(NOW(),'%Y-%m')";
    $count = function ($table, $where) use ($conn, $week, $month) {
        $r = $conn->query("SELECT COUNT(*) total, SUM($week) week, SUM($month) month FROM $table WHERE $where");
        $row = $r ? $r->fetch_assoc() : array();
        return array((int)($row['total'] ?? 0), (int)($row['week'] ?? 0), (int)($row['month'] ?? 0));
    };
    $userRole = "(role='user' OR role IS NULL OR role='')";
    $sum = function ($a, $b) { return array($a[0] + $b[0], $a[1] + $b[1], $a[2] + $b[2]); };

    $pending = $sum(
        $count('pending_registrations', pendingReadyWhere()),
        $count('users', pendingCreatedAccountsWhere())
    );
    $rejected = $sum(
        $count('pending_registrations', "status='rejected' AND IFNULL(role,'user')='user'"),
        $count('users', "IFNULL(approval_status,'')='rejected' AND $userRole")
    );
    $approvedWhere = "$userRole AND IFNULL(approval_status,'approved')='approved' AND IFNULL(account_status,'active')!='blocked'";
    $chk = $conn->query("SHOW TABLES LIKE 'delete_requests'");
    if ($chk && $chk->num_rows > 0) {
        $approvedWhere .= " AND id_number NOT IN (SELECT target_id FROM delete_requests WHERE target_type='account' AND status='approved' AND (request_type='delete' OR request_type IS NULL OR request_type=''))";
    }
    $approved = $count('users', $approvedWhere);

    return array(
        'pending' => $pending[0], 'pending_week' => $pending[1],
        'approved' => $approved[0], 'approved_week' => $approved[1], 'approved_month' => $approved[2],
        'rejected' => $rejected[0], 'rejected_week' => $rejected[1],
        'total' => $pending[0] + $approved[0] + $rejected[0],
        'total_week' => $pending[1] + $approved[1] + $rejected[1]
    );
}

/** One registration for the details drawer. Never returns the password or security answers. */
function registrationDetails($conn, $id, $source) {
    $fields = 'first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, street, barangay, city, province, country, zip_code, created_at';
    if ($source === 'registrations') {
        ensurePendingRegistrationsTable($conn);
        $st = $conn->prepare("SELECT $fields, phone FROM pending_registrations WHERE id=? LIMIT 1");
        $key = (string)(int)$id;
    } else {
        $st = $conn->prepare("SELECT $fields FROM users WHERE id_number=? AND (role='user' OR role IS NULL OR role='') LIMIT 1");
        $key = userKey($id);
    }
    if (!$st) return null;
    $st->bind_param('s', $key);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return $row ?: null;
}

function ensureActionRequestTable($conn) {
    static $ready = false;
    if ($ready || !$conn) {
        return;
    }
    $ready = true;
    $conn->query("CREATE TABLE IF NOT EXISTS delete_requests (
        id INT AUTO_INCREMENT PRIMARY KEY,
        target_type ENUM('account','player') NOT NULL,
        target_id VARCHAR(50) NOT NULL,
        reason TEXT NOT NULL,
        requested_by VARCHAR(50) NOT NULL,
        status ENUM('pending','approved','rejected','cancelled') DEFAULT 'pending',
        reviewed_by VARCHAR(50) DEFAULT NULL,
        reviewed_at DATETIME DEFAULT NULL,
        cancelled_by VARCHAR(50) DEFAULT NULL,
        cancelled_at DATETIME DEFAULT NULL,
        previous_status VARCHAR(30) DEFAULT NULL,
        rejection_reason TEXT NULL,
        target_snapshot LONGTEXT NULL,
        request_type VARCHAR(20) NOT NULL DEFAULT 'delete',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
    @$conn->query("ALTER TABLE delete_requests MODIFY COLUMN status ENUM('pending','approved','rejected','cancelled') DEFAULT 'pending'");
    $needed = [
        'target_snapshot' => 'LONGTEXT NULL',
        'request_type' => "VARCHAR(20) NOT NULL DEFAULT 'delete'",
        'evidence_file' => 'VARCHAR(255) NULL',
        'evidence_name' => 'VARCHAR(255) NULL',
        'cancelled_by' => 'VARCHAR(50) DEFAULT NULL',
        'cancelled_at' => 'DATETIME DEFAULT NULL',
        'previous_status' => 'VARCHAR(30) DEFAULT NULL',
        'rejection_reason' => 'TEXT NULL',
    ];
    foreach ($needed as $name => $def) {
        $col = $conn->query("SHOW COLUMNS FROM delete_requests LIKE '$name'");
        if (!$col || $col->num_rows === 0) {
            @$conn->query("ALTER TABLE delete_requests ADD COLUMN $name $def");
        }
    }
    // Soft-delete columns on users
    ensureUsersSoftDeleteColumns($conn);
    // id_number keys are strings (e.g. 2026-0012) — INT columns silently truncate them.
    foreach (array('target_id', 'requested_by', 'reviewed_by', 'cancelled_by') as $colName) {
        $col = @$conn->query("SHOW COLUMNS FROM delete_requests LIKE '$colName'");
        $info = $col ? $col->fetch_assoc() : null;
        $type = strtolower((string)($info['Type'] ?? ''));
        if ($info && strpos($type, 'varchar') === false && strpos($type, 'char') === false) {
            @$conn->query("ALTER TABLE delete_requests MODIFY COLUMN `$colName` VARCHAR(50) " . (in_array($colName, array('reviewed_by', 'cancelled_by'), true) ? 'DEFAULT NULL' : 'NOT NULL'));
        }
    }
    // Repair account rows whose target_id was lost (INT truncation) using snapshot id_number.
    $fix = @$conn->query("SELECT id, target_snapshot FROM delete_requests
        WHERE target_type='account'
          AND status='pending'
          AND (target_id IS NULL OR target_id='' OR target_id='0')
          AND target_snapshot IS NOT NULL AND target_snapshot<>''");
    if ($fix) {
        while ($row = $fix->fetch_assoc()) {
            $snap = json_decode((string)$row['target_snapshot'], true);
            $idn = userKey($snap['id_number'] ?? $snap['employee_id'] ?? '');
            if (hasUserKey($idn)) {
                $id = (int)$row['id'];
                $st = $conn->prepare("UPDATE delete_requests SET target_id=? WHERE id=?");
                if ($st) {
                    $st->bind_param('si', $idn, $id);
                    $st->execute();
                    $st->close();
                }
            }
        }
    }
    // Auto-close orphan pending requests that cannot be shown or acted on.
    @$conn->query("UPDATE delete_requests dr
        SET dr.status='rejected',
            dr.reviewed_at=COALESCE(dr.reviewed_at, NOW()),
            dr.reason=CONCAT(IFNULL(dr.reason,''), CASE WHEN IFNULL(dr.reason,'')='' THEN '' ELSE ' | ' END, '[Auto-closed: invalid or incomplete request]')
        WHERE dr.status='pending'
          AND (
            dr.requested_by IS NULL OR TRIM(CAST(dr.requested_by AS CHAR))='' OR TRIM(CAST(dr.requested_by AS CHAR))='0'
            OR NOT EXISTS (SELECT 1 FROM users u WHERE CAST(u.id_number AS CHAR)=CAST(dr.requested_by AS CHAR))
            OR dr.target_id IS NULL OR TRIM(CAST(dr.target_id AS CHAR))='' OR TRIM(CAST(dr.target_id AS CHAR))='0'
          )");
}

function ensureRequestNotificationsTable($conn) {
    static $ready = false;
    if ($ready || !$conn) {
        return;
    }
    $ready = true;
    @$conn->query("CREATE TABLE IF NOT EXISTS request_notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        recipient_id VARCHAR(50) NOT NULL,
        request_id INT NOT NULL,
        type VARCHAR(30) NOT NULL,
        title VARCHAR(150) NOT NULL,
        message TEXT NOT NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_request_notice (request_id, recipient_id, type),
        INDEX idx_notice_recipient (recipient_id, is_read),
        CONSTRAINT fk_notice_request FOREIGN KEY (request_id) REFERENCES delete_requests(id) ON DELETE CASCADE
    ) ENGINE=InnoDB");
    // If the FK could not be created (engine mismatch), fall back to a plain indexed table.
    $chk = @$conn->query("SHOW TABLES LIKE 'request_notifications'");
    if (!$chk || $chk->num_rows === 0) {
        @$conn->query("CREATE TABLE IF NOT EXISTS request_notifications (
            id INT AUTO_INCREMENT PRIMARY KEY,
            recipient_id VARCHAR(50) NOT NULL,
            request_id INT NOT NULL,
            type VARCHAR(30) NOT NULL,
            title VARCHAR(150) NOT NULL,
            message TEXT NOT NULL,
            is_read TINYINT(1) NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uq_request_notice (request_id, recipient_id, type),
            INDEX idx_notice_recipient (recipient_id, is_read)
        )");
    }
}

/**
 * Tell the administrator who submitted a request what the Super Administrator decided.
 * Safe to call more than once: the unique key (request, recipient, type) prevents duplicates,
 * and a failure here never breaks the decision itself.
 */
function notifyRequestDecision($conn, $req, $decision, $reviewerId, $rejectReason = '') {
    try {
        ensureRequestNotificationsTable($conn);
        $recipient = userKey($req['requested_by'] ?? '');
        $requestId = (int)($req['id'] ?? 0);
        if (!hasUserKey($recipient) || $requestId < 1) {
            return false;
        }
        $kind = $req['request_type'] ?: 'delete';
        $name = ($req['target_type'] ?? '') === 'player' ? 'Player record' : 'User account';
        if (!empty($req['target_snapshot'])) {
            $snap = json_decode($req['target_snapshot'], true);
            if (is_array($snap)) {
                $full = trim(($snap['first_name'] ?? '') . ' ' . ($snap['last_name'] ?? ''));
                if ($full !== '') {
                    $name = $full;
                }
            }
        }
        $rv = fetchLogActor($conn, $reviewerId);
        $reviewer = trim((string)($rv['full_name'] ?? '')) ?: 'the Super Administrator';
        $approved = ($decision === 'approved');
        $noun = $kind . ' account request';
        $message = 'Your ' . $noun . ' for ' . $name . ' has been ' . ($approved ? 'approved' : 'rejected') . ' by ' . $reviewer . '.';
        $rejectReason = trim((string)$rejectReason);
        if (!$approved && $rejectReason !== '') {
            $message .= ' Reason: ' . $rejectReason;
        }
        $title = ucfirst($kind) . ' request ' . ($approved ? 'approved' : 'rejected');
        $type = $approved ? 'request_approved' : 'request_rejected';
        $st = $conn->prepare("INSERT IGNORE INTO request_notifications (recipient_id, request_id, type, title, message) VALUES (?,?,?,?,?)");
        if (!$st) {
            return false;
        }
        $st->bind_param('sisss', $recipient, $requestId, $type, $title, $message);
        $ok = $st->execute();
        $st->close();
        return $ok;
    } catch (Throwable $e) {
        return false;
    }
}

function ensureUsersSoftDeleteColumns($conn) {
    if (!$conn) return;
    static $done = false;
    if ($done) return;
    $done = true;
    foreach (array(
        'deleted_at' => 'DATETIME DEFAULT NULL',
        'deleted_by' => 'VARCHAR(50) DEFAULT NULL'
    ) as $name => $def) {
        $col = @$conn->query("SHOW COLUMNS FROM users LIKE '$name'");
        if (!$col || $col->num_rows === 0) {
            @$conn->query("ALTER TABLE users ADD COLUMN $name $def");
        }
    }
}

/** Soft-delete an account (keep row for Logs / history). Returns true or error string. */
function softDeleteAccount($conn, $id, $deletedBy) {
    ensureUsersSoftDeleteColumns($conn);
    $id = userKey($id);
    $by = userKey($deletedBy);
    if (!hasUserKey($id)) return 'Invalid account.';
    // Permanently removes the account row. Audit trail (activity_logs / login_logs) is kept on purpose.
    $safe = escapeUserKey($conn, $id);
    $chk = $conn->query("SELECT id_number FROM users WHERE id_number='$safe' LIMIT 1");
    if (!$chk || !$chk->fetch_assoc()) return 'Account already deleted or not found.';

    // Close open login sessions
    @$conn->query("UPDATE login_logs SET time_out=NOW(), time_out_reason='account_removed' WHERE user_id='$safe' AND time_out IS NULL");

    // Remove data that only belongs to this account
    @$conn->query("DELETE FROM security_questions WHERE user_id='$safe'");
    @$conn->query("DELETE FROM user_questions WHERE user_id='$safe'");
    @$conn->query("DELETE FROM password_otps WHERE user_id='$safe'");
    removePlayersOfUser($conn, $safe);

    $ok = $conn->query("DELETE FROM users WHERE id_number='$safe'");
    if (!$ok) return $conn->error !== '' ? $conn->error : 'Could not delete the user account.';

    $still = $conn->query("SELECT id_number FROM users WHERE id_number='$safe' LIMIT 1");
    if ($still && $still->fetch_assoc()) return 'User account is still in the database.';
    return true;
}

/**
 * Read-only metadata shown in the Account Details modal: last login (from the login logs that
 * are already recorded) and the name of the account that created this one. Nothing is written.
 */
function accountViewMeta($conn, $row) {
    $meta = array('last_login' => null, 'created_by_label' => '');
    $uid = userKey($row['id_number'] ?? '');
    if (hasUserKey($uid)) {
        ensureLoginLogsTable($conn);
        $st = $conn->prepare('SELECT MAX(time_in) AS t FROM login_logs WHERE user_id = ?');
        if ($st) {
            $st->bind_param('s', $uid);
            $st->execute();
            $r = $st->get_result()->fetch_assoc();
            $st->close();
            $meta['last_login'] = $r['t'] ?? null;
        }
    }
    $by = userKey($row['created_by'] ?? '');
    if (hasUserKey($by)) {
        $st = $conn->prepare('SELECT first_name, last_name, username, id_number FROM users WHERE id_number = ? LIMIT 1');
        if ($st) {
            $st->bind_param('s', $by);
            $st->execute();
            $c = $st->get_result()->fetch_assoc();
            $st->close();
            if ($c) {
                $nm = trim(($c['first_name'] ?? '') . ' ' . ($c['last_name'] ?? ''));
                $meta['created_by_label'] = ($nm !== '' ? $nm : ($c['username'] ?? '')) . ' (' . ($c['id_number'] ?? $by) . ')';
            }
        }
    }
    return $meta;
}

function accountIsBlocked($conn, $id) {
    $id = userKey($id);
    if (!hasUserKey($id)) return false;
    $st = $conn->prepare("SELECT account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) return false;
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return ($row['account_status'] ?? '') === 'blocked';
}

function accountNotDeletedSql($alias = '') {
    $col = $alias !== '' ? $alias . '.deleted_at' : 'deleted_at';
    return "($col IS NULL)";
}

function hasPendingAccountRequest($conn, $targetId) {
    $tid = userKey($targetId);
    if (!hasUserKey($tid)) return false;
    $st = $conn->prepare("SELECT id FROM delete_requests WHERE target_type='account' AND target_id=? AND status='pending' LIMIT 1");
    if (!$st) return false;
    $st->bind_param('s', $tid);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    return !!$row;
}

/** Count pending admin requests that Super Admin can actually review. */
function pendingAdminRequestCount($conn) {
    ensureActionRequestTable($conn);
    $sql = "SELECT COUNT(*) AS c
            FROM delete_requests dr
            INNER JOIN users req ON CAST(dr.requested_by AS CHAR)=CAST(req.id_number AS CHAR)
            WHERE dr.status='pending'
              AND TRIM(CAST(dr.target_id AS CHAR))<>''
              AND TRIM(CAST(dr.target_id AS CHAR))<>'0'";
    $row = @$conn->query($sql);
    if (!$row) {
        return 0;
    }
    $data = $row->fetch_assoc();
    return (int)($data['c'] ?? 0);
}

function fetchCompleteTarget($conn, $type, $id) {
    if ($type === 'account') {
        $id = userKey($id);
        if (!hasUserKey($id)) {
            return null;
        }
        $s = $conn->prepare("SELECT * FROM users WHERE id_number=?");
        if (!$s) {
            return null;
        }
        $s->bind_param("s", $id);
        $s->execute();
        $row = $s->get_result()->fetch_assoc();
        $s->close();
        if ($row) unset($row['password']);
        return $row ? normalizeUserRow($row) : null;
    }
    $id = (int)$id;
    $s = $conn->prepare("SELECT p.*, t.name AS team_name FROM players p LEFT JOIN teams t ON p.team_id=t.id WHERE p.id=?");
    $s->bind_param("i", $id);
    $s->execute();
    return $s->get_result()->fetch_assoc() ?: null;
}

function requestTypeLabel($type) {
    return ['delete' => 'Delete', 'block' => 'Block', 'unblock' => 'Unblock'][$type] ?? ucfirst((string)$type);
}

function pendingAccountRequests($conn) {
    $map = [];
    $details = pendingAccountRequestDetails($conn);
    foreach ($details as $tid => $byKind) {
        $map[$tid] = array_keys($byKind);
    }
    return $map;
}

/**
 * Pending account action requests keyed by target id_number, then request_type.
 * Each entry: id, request_type, reason, requested_by, requested_by_name, created_at
 */
function pendingAccountRequestDetails($conn) {
    $map = [];
    $sql = "SELECT dr.id, dr.target_id, dr.request_type, dr.reason, dr.requested_by, dr.created_at, dr.previous_status,
                   u.first_name, u.last_name, u.username
            FROM delete_requests dr
            LEFT JOIN users u ON u.id_number = dr.requested_by
            WHERE dr.target_type='account' AND dr.status='pending'";
    $r = @$conn->query($sql);
    if (!$r) {
        return $map;
    }
    while ($row = $r->fetch_assoc()) {
        $tid = userKey($row['target_id']);
        if (!hasUserKey($tid)) {
            continue;
        }
        $kind = $row['request_type'] ?: 'delete';
        $name = trim(implode(' ', array_filter(array(
            $row['first_name'] ?? '',
            $row['last_name'] ?? ''
        ))));
        if ($name === '') {
            $name = (string)($row['username'] ?? $row['requested_by'] ?? '');
        }
        $map[$tid][$kind] = array(
            'id' => (int)($row['id'] ?? 0),
            'request_type' => $kind,
            'reason' => (string)($row['reason'] ?? ''),
            'requested_by' => userKey($row['requested_by'] ?? ''),
            'requested_by_name' => $name,
            'created_at' => (string)($row['created_at'] ?? ''),
            'previous_status' => (string)($row['previous_status'] ?? '')
        );
    }
    return $map;
}

function countPendingBlockRequests($conn) {
    $n = 0;
    $r = @$conn->query("SELECT COUNT(*) AS c FROM delete_requests WHERE target_type='account' AND status='pending' AND request_type='block'");
    if ($r && ($row = $r->fetch_assoc())) {
        $n = (int)($row['c'] ?? 0);
    }
    return $n;
}

function permanentlyDeleteTarget($conn, $type, $id) {
    if ($type === 'account') {
        $id = userKey($id);
        if (!hasUserKey($id)) return 'Invalid record.';
        $safe = escapeUserKey($conn, $id);

        @$conn->query("DELETE FROM security_questions WHERE user_id='$safe'");
        @$conn->query("DELETE FROM user_questions WHERE user_id='$safe'");
        removePlayersOfUser($conn, $safe);
        @$conn->query("DELETE FROM activity_logs WHERE user_id='$safe'");

        $ok = $conn->query("DELETE FROM users WHERE id_number='$safe'");
        if (!$ok) {
            $conn->query('SET FOREIGN_KEY_CHECKS=0');
            $ok = $conn->query("DELETE FROM users WHERE id_number='$safe'");
            $err = $conn->error;
            $conn->query('SET FOREIGN_KEY_CHECKS=1');
            if (!$ok) return $err !== '' ? $err : 'Could not delete the user account.';
        }

        $still = $conn->query("SELECT id_number FROM users WHERE id_number='$safe'");
        if ($still && $still->fetch_assoc()) {
            return 'User account is still in the database.';
        }
        return true;
    }

    $id = (int)$id;
    if ($id < 1) return 'Invalid record.';

    @$conn->query("DELETE FROM player_statistics WHERE player_id=$id");
    $ok = $conn->query("DELETE FROM players WHERE id=$id");
    if (!$ok) {
        $conn->query('SET FOREIGN_KEY_CHECKS=0');
        $ok = $conn->query("DELETE FROM players WHERE id=$id");
        $err = $conn->error;
        $conn->query('SET FOREIGN_KEY_CHECKS=1');
        if (!$ok) return $err !== '' ? $err : 'Could not delete the player.';
    }
    $still = $conn->query("SELECT id FROM players WHERE id=$id");
    if ($still && $still->fetch_assoc()) {
        return 'Player is still in the database.';
    }
    return true;
}

function ensurePasswordHistoryTable($conn) {
    $conn->query("CREATE TABLE IF NOT EXISTS password_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        id_number VARCHAR(50) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX (id_number)
    )");
}

// True when $plain matches the account's current password or one of its last 5 previous passwords.
function passwordWasUsed($conn, $uid, $plain) {
    ensurePasswordHistoryTable($conn);
    $hashes = array();
    $st = $conn->prepare("SELECT password FROM users WHERE id_number=? LIMIT 1");
    if ($st) {
        $st->bind_param('s', $uid);
        $st->execute();
        $row = $st->get_result()->fetch_assoc();
        $st->close();
        if ($row && !empty($row['password'])) $hashes[] = $row['password'];
    }
    $st = $conn->prepare("SELECT password_hash FROM password_history WHERE id_number=? ORDER BY id DESC LIMIT 5");
    if ($st) {
        $st->bind_param('s', $uid);
        $st->execute();
        $res = $st->get_result();
        while ($r = $res->fetch_assoc()) $hashes[] = $r['password_hash'];
        $st->close();
    }
    foreach ($hashes as $h) {
        if (password_verify($plain, $h)) return true;
    }
    return false;
}

// Call before overwriting the password: keeps the outgoing hash so it cannot be reused.
function rememberOldPassword($conn, $uid) {
    ensurePasswordHistoryTable($conn);
    $st = $conn->prepare("INSERT INTO password_history (id_number, password_hash) SELECT id_number, password FROM users WHERE id_number=?");
    if ($st) {
        $st->bind_param('s', $uid);
        $st->execute();
        $st->close();
    }
}

/** True when another active Super Administrator currently has an open (non-idle) login session. */
function otherSuperAdminIsLoggedIn($conn, $excludeId) {
    $excludeId = userKey($excludeId);
    ensureLoginLogsTable($conn);
    $st = $conn->prepare("SELECT l.id FROM login_logs l JOIN users u ON u.id_number = l.user_id
        WHERE u.role='super_admin' AND u.id_number<>? AND IFNULL(u.account_status,'active')='active'
          AND l.time_out IS NULL
          AND COALESCE(l.last_seen, l.time_in) >= DATE_SUB(NOW(), INTERVAL " . (int)LOGIN_IDLE_MINUTES . " MINUTE)
        LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $excludeId);
    $st->execute();
    $found = $st->get_result()->fetch_assoc();
    $st->close();
    return (bool)$found;
}

/** A newly created (designated/inactive) Super Admin may not log in while the current one is still logged in. */
function incomingSuperAdminMustWait($conn, $user) {
    $uid = accountIdFromRow($user);
    if (!hasUserKey($uid) || ($user['role'] ?? '') !== 'super_admin') {
        return false;
    }
    ensureSaHandoverSupport($conn);
    $st = $conn->prepare("SELECT designated_super_admin, account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) {
        return false;
    }
    $st->bind_param('s', $uid);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        return false;
    }
    $incoming = (int)($row['designated_super_admin'] ?? 0) === 1 || ($row['account_status'] ?? '') === 'inactive';
    return $incoming && otherSuperAdminIsLoggedIn($conn, $uid);
}

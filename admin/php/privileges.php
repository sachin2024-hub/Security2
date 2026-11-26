<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');
requirePrivilege('assign_admin_privileges');
ensureCreatedByColumn($conn);
@$conn->query("ALTER TABLE users ADD COLUMN privileges TEXT DEFAULT NULL");

$action = getInput('action', 'list');
$me = currentUserId();
$myKeys = currentPrivileges();

function loadOwnedAdmin($conn, $id, $me) {
    $id = userKey($id);
    $me = userKey($me);
    $st = $conn->prepare("SELECT id_number, first_name, last_name, username, email, employee_id, privileges, account_status, created_by, role FROM users WHERE id_number=? AND role='admin' LIMIT 1");
    if (!$st) {
        return null;
    }
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || userKey($row['created_by'] ?? '') !== $me || accountIdFromRow($row) === $me) {
        return null;
    }
    return normalizeUserRow($row);
}

switch ($action) {
case 'list':
    $st = $conn->prepare("SELECT id_number, first_name, last_name, username, email, employee_id, privileges, account_status, created_by FROM users WHERE role='admin' AND created_by=? AND id_number<>? ORDER BY first_name, last_name");
    if (!$st) {
        jsonResponse(['status' => 'error', 'message' => 'Could not load administrators.'], 500);
    }
    $st->bind_param('ss', $me, $me);
    $st->execute();
    $admins = $st->get_result()->fetch_all(MYSQLI_ASSOC);
    $st->close();
    foreach ($admins as &$admin) {
        $admin = normalizeUserRow($admin);
        $admin['employee_id'] = userDisplayId($admin);
        $admin['privileges'] = parsePrivilegeList($admin['privileges'] ?? '');
        if (!in_array('view_statistics', $admin['privileges'], true)) {
            $admin['privileges'][] = 'view_statistics';
        }
    }
    unset($admin);
    jsonResponse(['status' => 'success', 'admins' => $admins, 'grantable' => $myKeys]);

case 'get':
    $id = requestAccountId();
    $row = loadOwnedAdmin($conn, $id, $me);
    if (!$row) {
        jsonResponse(['status' => 'error', 'message' => 'You can only manage privileges for Administrators you created.'], 403);
    }
    $row['employee_id'] = userDisplayId($row);
    $row['privileges'] = parsePrivilegeList($row['privileges'] ?? '');
    if (!in_array('view_statistics', $row['privileges'], true)) {
        $row['privileges'][] = 'view_statistics';
    }
    jsonResponse(['status' => 'success', 'admin' => $row]);

case 'save':
    requireCurrentUserPassword($conn);
    $id = requestAccountId();
    if (!hasUserKey($id)) {
        jsonResponse(['status' => 'error', 'message' => 'Select an Administrator first.'], 400);
    }
    $row = loadOwnedAdmin($conn, $id, $me);
    if (!$row) {
        jsonResponse(['status' => 'error', 'message' => 'You can only assign privileges to Administrators you created.'], 403);
    }
    if (($row['account_status'] ?? '') === 'blocked') {
        jsonResponse(['status' => 'error', 'message' => 'This account is blocked. Unblock it before changing privileges.'], 403);
    }
    if (accountProfileIncomplete($conn, $id)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE], 403);
    }
    $existing = parsePrivilegeList($row['privileges'] ?? '');
    $untouchable = array_values(array_diff($existing, $myKeys));
    $incoming = array_values(array_intersect(parsePrivilegeList(getInput('privileges')), $myKeys, allPrivilegeKeys()));
    $keys = array_values(array_unique(array_merge($untouchable, $incoming)));
    foreach (defaultAdminPrivileges() as $always) {
        if (!in_array($always, $keys, true)) {
            $keys[] = $always;
        }
    }
    $limit = extraPrivilegeLimitMessage($keys);
    if ($limit !== '') {
        jsonResponse(['status' => 'error', 'message' => $limit], 400);
    }
    $conflict = singleHolderPrivilegeConflict($conn, $keys, $id);
    if ($conflict !== '') {
        jsonResponse(['status' => 'error', 'message' => $conflict], 400);
    }
    $saved = implode(',', $keys);
    $st = $conn->prepare("UPDATE users SET privileges=? WHERE id_number=? AND role='admin' AND created_by=?");
    $st->bind_param('sss', $saved, $id, $me);
    $st->execute();
    $st->close();
    logAction($conn, $me, 'update_privileges', "Admin ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Privileges saved. That Administrator will only see allowed buttons.', 'privileges' => $keys]);

case 'revoke':
    requireCurrentUserPassword($conn);
    $id = requestAccountId();
    if (!hasUserKey($id)) {
        jsonResponse(['status' => 'error', 'message' => 'Select an Administrator first.'], 400);
    }
    $row = loadOwnedAdmin($conn, $id, $me);
    if (!$row) {
        jsonResponse(['status' => 'error', 'message' => 'You can only assign privileges to Administrators you created.'], 403);
    }
    if (($row['account_status'] ?? '') === 'blocked') {
        jsonResponse(['status' => 'error', 'message' => 'This account is blocked. Unblock it before changing privileges.'], 403);
    }
    if (accountProfileIncomplete($conn, $id)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE], 403);
    }
    $existing = parsePrivilegeList($row['privileges'] ?? '');
    $keep = array_values(array_diff($existing, $myKeys));
    foreach (defaultAdminPrivileges() as $always) {
        if (!in_array($always, $keep, true)) {
            $keep[] = $always;
        }
    }
    $saved = implode(',', $keep);
    $st = $conn->prepare("UPDATE users SET privileges=? WHERE id_number=? AND role='admin' AND created_by=?");
    $st->bind_param('sss', $saved, $id, $me);
    $st->execute();
    $st->close();
    logAction($conn, $me, 'revoke_privileges', "Admin ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Extra privileges revoked. The default Administrator privileges remain on.', 'privileges' => $keep]);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

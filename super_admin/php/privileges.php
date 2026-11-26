<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('super_admin');
@$conn->query("ALTER TABLE users ADD COLUMN privileges TEXT DEFAULT NULL");

$action = getInput('action', 'list');

switch ($action) {
case 'list':
    $me = currentUserId();
    activateNonSuperAdminInactiveAccounts($conn);
    $st = $conn->prepare("SELECT id_number, first_name, last_name, username, email, employee_id, privileges, account_status, role FROM users WHERE role IN ('admin','super_admin') AND id_number<>? AND (role='super_admin' OR (role='admin'" . approvedUserOnlySql() . ")) ORDER BY FIELD(role,'super_admin','admin'), first_name, last_name");
    if (!$st) {
        jsonResponse(['status' => 'error', 'message' => 'Could not load accounts.'], 500);
    }
    $st->bind_param('s', $me);
    $st->execute();
    $admins = $st->get_result()->fetch_all(MYSQLI_ASSOC);
    $st->close();
    foreach ($admins as &$admin) {
        $admin = normalizeUserRow($admin);
        $admin['employee_id'] = userDisplayId($admin);
        $admin['role'] = $admin['role'] ?: 'admin';
        if ($admin['role'] === 'super_admin') {
            $admin['privileges'] = allPrivilegeKeys();
        } else {
            $admin['privileges'] = parsePrivilegeList($admin['privileges'] ?? '');
            if (!in_array('view_statistics', $admin['privileges'], true)) {
                $admin['privileges'][] = 'view_statistics';
            }
        }
    }
    unset($admin);
    jsonResponse(['status' => 'success', 'admins' => $admins]);

case 'get':
    $id = requestAccountId();
    $me = currentUserId();
    if (!hasUserKey($id)) jsonResponse(['status' => 'error', 'message' => 'Account not found.'], 404);
    ensureSaHandoverSupport($conn);
    $st = $conn->prepare("SELECT id_number, first_name, last_name, username, email, employee_id, privileges, account_status, role, IFNULL(former_super_admin,0) AS former_super_admin FROM users WHERE id_number=? AND id_number<>? LIMIT 1");
    if (!$st) jsonResponse(['status' => 'error', 'message' => 'Could not load account.'], 500);
    $st->bind_param('ss', $id, $me);
    $st->execute();
    $admin = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$admin) jsonResponse(['status' => 'error', 'message' => 'Account not found.'], 404);
    $admin = normalizeUserRow($admin);
    $role = $admin['role'] ?? 'user';
    $isFormer = (int)($admin['former_super_admin'] ?? 0) === 1;
    if ($role !== 'admin' && $role !== 'super_admin' && !$isFormer) {
        jsonResponse(['status' => 'error', 'message' => 'Account not found.'], 404);
    }
    if ($isFormer && ($admin['account_status'] ?? '') === 'blocked') {
        blockOutgoingSuperAdmin($conn, $id);
        $admin['role'] = 'super_admin';
        $admin['account_status'] = 'blocked';
    }
    $admin['employee_id'] = userDisplayId($admin);
    $admin['role'] = $admin['role'] ?: 'admin';
    if ($admin['role'] === 'super_admin') {
        $admin['privileges'] = allPrivilegeKeys();
    } else {
        $admin['privileges'] = parsePrivilegeList(is_array($admin['privileges']) ? implode(',', $admin['privileges']) : ($admin['privileges'] ?? ''));
        if (!$admin['privileges']) {
            $admin['privileges'] = allPrivilegeKeys();
            saveUserPrivilegesColumn($conn, $id, $admin['privileges']);
        } elseif (!in_array('view_statistics', $admin['privileges'], true)) {
            $admin['privileges'][] = 'view_statistics';
        }
    }
    jsonResponse(['status' => 'success', 'admin' => $admin]);

case 'save':
    requireCurrentUserPassword($conn);
    $id = requestAccountId();
    if (!hasUserKey($id)) {
        jsonResponse(['status' => 'error', 'message' => 'Select an Administrator first.'], 400);
    }
    $st = $conn->prepare("SELECT id_number, role, account_status FROM users WHERE id_number=? LIMIT 1");
    if (!$st) jsonResponse(['status' => 'error', 'message' => 'Could not load account.'], 500);
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row || ($row['role'] ?? '') !== 'admin') {
        jsonResponse(['status' => 'error', 'message' => 'Administrator not found.'], 404);
    }
    if (($row['account_status'] ?? '') === 'blocked') {
        jsonResponse(['status' => 'error', 'message' => 'This account is blocked. Unblock it before changing privileges.'], 403);
    }
    if (accountProfileIncomplete($conn, $id)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE], 403);
    }
    $raw = getInput('privileges');
    $keys = array_values(array_intersect(parsePrivilegeList($raw), allPrivilegeKeys()));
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
    $st = $conn->prepare('UPDATE users SET privileges=? WHERE id_number=? AND role=\'admin\'');
    $st->bind_param('ss', $saved, $id);
    $st->execute();
    $st->close();
    logAction($conn, currentUserId(), 'update_privileges', "Admin ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Privileges saved. The Administrator will only see allowed buttons.', 'privileges' => $keys]);

case 'revoke':
    requireCurrentUserPassword($conn);
    $id = requestAccountId();
    if (!hasUserKey($id)) {
        jsonResponse(['status' => 'error', 'message' => 'Select an Administrator first.'], 400);
    }
    if (accountProfileIncomplete($conn, $id)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE], 403);
    }
    $blk = $conn->prepare("SELECT account_status FROM users WHERE id_number=? LIMIT 1");
    if ($blk) {
        $blk->bind_param('s', $id);
        $blk->execute();
        $blkRow = $blk->get_result()->fetch_assoc();
        $blk->close();
        if (($blkRow['account_status'] ?? '') === 'blocked') {
            jsonResponse(['status' => 'error', 'message' => 'This account is blocked. Unblock it before changing privileges.'], 403);
        }
    }
    $st = $conn->prepare("UPDATE users SET privileges=? WHERE id_number=? AND role='admin'");
    $defaults = implode(',', defaultAdminPrivileges());
    if ($st) { $st->bind_param('ss', $defaults, $id); $st->execute(); $st->close(); }
    logAction($conn, currentUserId(), 'revoke_privileges', "Admin ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Extra privileges revoked. The default Administrator privileges remain on.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

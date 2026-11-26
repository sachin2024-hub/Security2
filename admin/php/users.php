<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
require_once __DIR__ . '/../../php/mailer.php';
requireRole('admin');
ensureCreatedByColumn($conn);
ensureActionRequestTable($conn);
activateNonSuperAdminInactiveAccounts($conn);
$action = getInput('action', 'list');

if ($action === 'view') {
    $id = requestAccountId();
    $row = fetchCompleteTarget($conn, 'account', $id);
    if (!$row) jsonResponse(['status' => 'error', 'message' => 'Account not found.']);
    $role = $row['role'] ?: 'user';
    if ($role === 'super_admin') {
        jsonResponse(['status' => 'error', 'message' => 'You cannot view Super Admin information.']);
    }
    if ($id === currentUserId()) {
        jsonResponse(['status' => 'error', 'message' => 'Your own account is not shown in User Management.']);
    }
    if ($role === 'admin' && !adminMayViewOtherAdmins()) {
        $createdBy = userKey($row['created_by'] ?? '');
        if ($createdBy !== currentUserId()) {
            jsonResponse(['status' => 'error', 'message' => 'You cannot view other Administrators unless Super Admin grants that privilege.'], 403);
        }
    }
    $name = trim(implode(' ', array_filter(array(
        $row['first_name'] ?? '',
        $row['middle_name'] ?? '',
        $row['last_name'] ?? '',
        $row['suffix'] ?? ''
    ))));
    $meta = accountViewMeta($conn, $row);
    $account = [
        'id' => accountIdFromRow($row),
        'name' => $name !== '' ? $name : ($row['username'] ?? ''),
        'first_name' => $row['first_name'] ?? '',
        'last_name' => $row['last_name'] ?? '',
        'id_number' => userDisplayId($row),
        'username' => $row['username'] ?? '',
        'email' => $row['email'] ?? '',
        'role' => $role,
        'account_status' => $row['account_status'] ?? 'active',
        // Administrative information (metadata that already exists)
        'created_at' => $row['created_at'] ?? null,
        'approval_status' => $row['approval_status'] ?? '',
        'last_login' => $meta['last_login'],
        'created_by_label' => $meta['created_by_label']
    ];
    // Personal and address details are shown only to admins who may already edit accounts
    // (the same data they can open in the Edit form); everyone else keeps the basic view.
    if (hasPrivilege('edit_user_player')) {
        foreach (['middle_name', 'suffix', 'birthday', 'age', 'gender', 'phone', 'street', 'barangay', 'city', 'province', 'country', 'zip_code'] as $k) {
            $account[$k] = $row[$k] ?? '';
        }
        $account['personal_visible'] = true;
    } else {
        $account['personal_visible'] = false;
    }
    jsonResponse(['status' => 'success', 'account' => $account]);
}

if ($action === 'get') {
    requirePrivilege('edit_user_player');
    $id = requestAccountId();
    $row = fetchCompleteTarget($conn, 'account', $id);
    if (!$row) jsonResponse(['status' => 'error', 'message' => 'Account not found.']);
    $role = $row['role'] ?: 'user';
    if ($role === 'super_admin' || !canUpdateAccountInfo('admin', $role)) {
        jsonResponse(['status' => 'error', 'message' => 'You cannot view Super Admin information.']);
    }
    if ($id === currentUserId()) {
        jsonResponse(['status' => 'error', 'message' => 'Your own account is not shown in User Management.']);
    }
    requireAdminAccountAccess($role, $id);
    $row['employee_id'] = userDisplayId($row);
    jsonResponse(['status' => 'success', 'account' => $row]);
}

if ($action === 'update') {
    requirePrivilege('edit_user_player');
    requireCurrentUserPassword($conn);
    $id = requestAccountId();
    if (!hasUserKey($id)) jsonResponse(['status' => 'error', 'message' => 'Invalid account.']);

    $st = $conn->prepare("SELECT id_number, role, account_status FROM users WHERE id_number=?");
    $st->bind_param("s", $id);
    $st->execute();
    $target = $st->get_result()->fetch_assoc();
    if (!$target) jsonResponse(['status' => 'error', 'message' => 'Account not found.']);

    $targetRole = $target['role'] ?: 'user';
    if (($target['account_status'] ?? '') === 'blocked') {
        jsonResponse(['status' => 'error', 'message' => 'This account is blocked. Unblock it before editing.']);
    }
    if ($targetRole === 'super_admin' || !canUpdateAccountInfo('admin', $targetRole)) {
        jsonResponse(['status' => 'error', 'message' => 'You cannot update Super Admin information.']);
    }
    if ($id === currentUserId()) {
        jsonResponse(['status' => 'error', 'message' => 'You cannot update your own account from User Management.']);
    }
    requireAdminAccountAccess($targetRole, $id);
    if (accountProfileIncomplete($conn, $id)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE]);
    }

    $mailBefore = accountMailSnapshot($conn, $id);
    $saved = saveAccountProfile($conn, $id, false);
    if ($saved !== true) jsonResponse(['status' => 'error', 'message' => $saved]);

    $newPassword = (string)($_POST['new_password'] ?? '');
    $confirmNew = (string)($_POST['confirm_new_password'] ?? '');
    if ($newPassword !== '' || $confirmNew !== '') {
        if ($newPassword === '' || $confirmNew === '') {
            jsonResponse(['status' => 'error', 'message' => 'Enter and confirm the new password, or leave both blank.']);
        }
        if ($newPassword !== $confirmNew) {
            jsonResponse(['status' => 'error', 'message' => 'New passwords do not match.']);
        }
        if (preg_match('/\s/', $newPassword)) {
            jsonResponse(['status' => 'error', 'message' => 'Spaces are not allowed in the password.']);
        }
        if (!passwordMeetsPolicy($newPassword)) {
            jsonResponse(['status' => 'error', 'message' => 'Password must be 8–20 characters with upper, lower, number, and special character.']);
        }
        $hash = password_hash($newPassword, PASSWORD_DEFAULT);
        $pwSt = $conn->prepare("UPDATE users SET password=? WHERE id_number=? AND role<>'super_admin'");
        $pwSt->bind_param('ss', $hash, $id);
        if (!$pwSt->execute()) {
            jsonResponse(['status' => 'error', 'message' => 'Account updated, but password could not be changed.'], 500);
        }
        $pwSt->close();
        logAction($conn, currentUserId(), 'update_account', "ID $id (password changed)");
        $mailAfter = accountMailSnapshot($conn, $id);
        sendAccountChangeEmail($mailAfter, 'updated', '', array_merge(accountMailChangedFields($mailBefore, $mailAfter), array('Password')), array($mailBefore['email'] ?? ''), $mailBefore);
        jsonResponse(['status' => 'success', 'message' => 'Account information and password updated.']);
    }

    logAction($conn, currentUserId(), 'update_account', "ID $id");
    $mailAfter = accountMailSnapshot($conn, $id);
    sendAccountChangeEmail($mailAfter, 'updated', '', accountMailChangedFields($mailBefore, $mailAfter), array($mailBefore['email'] ?? ''), $mailBefore);
    jsonResponse(['status' => 'success', 'message' => 'Account information updated.']);
}

$search = getInput('search');
$roleFilter = getInput('role');
$statusFilter = strtolower(trim((string)getInput('status')));
$me = currentUserId();
$meEsc = escapeUserKey($conn, $me);
$adminVisible = "(role='admin' AND created_by='" . $meEsc . "' AND IFNULL(approval_status,'approved')='approved')";
if (adminMayViewOtherAdmins()) {
    $adminVisible = "(role='admin' AND IFNULL(approval_status,'approved')='approved')";
}
$sql = "SELECT id_number, employee_id, first_name, last_name, email, username, role, account_status, registration_status, approval_status, created_by FROM users WHERE id_number<>'" . $meEsc . "' AND deleted_at IS NULL AND ("
    . "((role='user' OR role IS NULL OR role='') AND IFNULL(approval_status,'approved')='approved' AND IFNULL(registration_status,'complete')='complete')"
    . " OR " . $adminVisible
    . ")";
if ($roleFilter === 'admin') $sql .= " AND role='admin'";
elseif ($roleFilter === 'user') $sql .= " AND (role='user' OR role IS NULL OR role='')";
if ($search !== '') {
    $like = "%$search%";
    $stmt = $conn->prepare($sql . " AND (id_number LIKE ? OR employee_id LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR username LIKE ? OR email LIKE ?) ORDER BY created_at DESC");
    $stmt->bind_param("ssssss", $like, $like, $like, $like, $like, $like);
    $stmt->execute();
    $users = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
} else {
    $result = $conn->query($sql . " ORDER BY created_at DESC");
    $users = $result ? $result->fetch_all(MYSQLI_ASSOC) : [];
}
$pendingDetails = pendingAccountRequestDetails($conn);
foreach ($users as &$u) {
    $u = normalizeUserRow($u);
    $u['employee_id'] = userDisplayId($u);
    $u['role'] = $u['role'] ?: 'user';
    $aid = accountIdFromRow($u);
    $details = $pendingDetails[$aid] ?? [];
    $u['pending_requests'] = array_keys($details);
    $u['pending_details'] = $details;
    $u['pending_block'] = $details['block'] ?? null;
    $u['pending_unblock'] = $details['unblock'] ?? null;
    $u['pending_delete'] = $details['delete'] ?? null;
}
unset($u);

if (in_array($statusFilter, ['active', 'blocked', 'inactive', 'pending_block', 'pending_unblock', 'pending_delete'], true)) {
    $users = array_values(array_filter($users, function ($u) use ($statusFilter) {
        $st = strtolower((string)($u['account_status'] ?? 'active'));
        $pending = $u['pending_requests'] ?? [];
        if ($statusFilter === 'pending_block') {
            return in_array('block', $pending, true);
        }
        if ($statusFilter === 'pending_unblock') {
            return in_array('unblock', $pending, true);
        }
        if ($statusFilter === 'pending_delete') {
            return in_array('delete', $pending, true);
        }
        if ($statusFilter === 'active') {
            return $st === 'active' && !in_array('block', $pending, true) && !in_array('delete', $pending, true);
        }
        if ($statusFilter === 'blocked') {
            return $st === 'blocked' && !in_array('unblock', $pending, true) && !in_array('delete', $pending, true);
        }
        return $st === $statusFilter;
    }));
}

$pendingBlockCount = 0;
$pendingDeleteCount = 0;
foreach ($pendingDetails as $byKind) {
    if (isset($byKind['block'])) $pendingBlockCount++;
    if (isset($byKind['delete'])) $pendingDeleteCount++;
}

list($users, $total, $page, $pages, $perPage) = paginateArray($users);
jsonResponse(array_merge([
    'status' => 'success',
    'users' => $users,
    'pending_block_count' => $pendingBlockCount,
    'pending_delete_count' => $pendingDeleteCount
], paginationMeta($total, $page, $pages, $perPage)));

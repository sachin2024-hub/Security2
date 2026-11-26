<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');
ensureActionRequestTable($conn);
$action = getInput('action', 'list');

switch ($action) {
case 'list':
    jsonResponse(listUserRegistrations($conn, true));

case 'notifications':
    jsonResponse(['status' => 'success', 'items' => pendingRegistrationItems($conn)]);

case 'approve':
    requirePrivilege('approve_registration');
    requireCurrentUserPassword($conn);
    $source = getInput('pending_source', getInput('source'));
    $id = $source === 'users' ? requestAccountId() : (int)getInput('id');
    if ($source === 'users' ? !hasUserKey($id) : $id < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Invalid registration.'], 400);
    }
    $target = pendingLogTarget($conn, $id, $source);
    $saved = resolvePendingApproval($conn, $id, $source, true);
    if ($saved !== true) {
        jsonResponse(['status' => 'error', 'message' => $saved], 400);
    }
    logAction($conn, currentUserId(), 'approve_registration', "Pending ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Registration approved. The account is now in Account Management.']);

case 'reject':
    requirePrivilege('reject_registration');
    requireCurrentUserPassword($conn);
    $source = getInput('pending_source', getInput('source'));
    $id = $source === 'users' ? requestAccountId() : (int)getInput('id');
    if ($source === 'users' ? !hasUserKey($id) : $id < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Invalid registration.'], 400);
    }
    $target = pendingLogTarget($conn, $id, $source);
    $saved = resolvePendingApproval($conn, $id, $source, false);
    if ($saved !== true) {
        jsonResponse(['status' => 'error', 'message' => $saved], 400);
    }
    logAction($conn, currentUserId(), 'reject_registration', "Pending ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Registration rejected.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

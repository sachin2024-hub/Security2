<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');

ensureActionRequestTable($conn);

$action = getInput('action', $_SERVER['REQUEST_METHOD'] === 'POST' ? 'submit' : 'preview');

/* ---- Cancel own pending request (soft cancel) ---- */
if ($action === 'cancel') {
    $requestId = (int)getInput('request_id', getInput('id', '0'));
    $type = getInput('target_type');
    $requestType = getInput('request_type', '');
    $me = currentUserId();

    $row = null;
    if ($requestId > 0) {
        $st = $conn->prepare("SELECT * FROM delete_requests WHERE id=? LIMIT 1");
        if ($st) {
            $st->bind_param('i', $requestId);
            $st->execute();
            $row = $st->get_result()->fetch_assoc();
            $st->close();
        }
    } else {
        $targetId = $type === 'account' ? requestAccountId('target_id') : (int)getInput('target_id');
        if (in_array($type, ['account', 'player'], true) && ($type === 'account' ? hasUserKey($targetId) : $targetId > 0) && in_array($requestType, ['delete', 'block', 'unblock'], true)) {
            $st = $conn->prepare("SELECT * FROM delete_requests WHERE target_type=? AND target_id=? AND request_type=? ORDER BY id DESC LIMIT 1");
            if ($st) {
                $st->bind_param($type === 'account' ? 'sss' : 'sis', $type, $targetId, $requestType);
                $st->execute();
                $row = $st->get_result()->fetch_assoc();
                $st->close();
            }
        }
    }

    if (!$row) {
        jsonResponse(['status' => 'error', 'message' => 'Request not found.'], 404);
    }
    if (userKey($row['requested_by'] ?? '') !== $me) {
        jsonResponse(['status' => 'error', 'message' => 'You can only cancel requests you submitted.'], 403);
    }
    if (strtolower((string)($row['status'] ?? '')) !== 'pending') {
        jsonResponse(['status' => 'error', 'code' => 'already_processed', 'message' => 'This request was already processed.'], 409);
    }

    $rid = (int)$row['id'];
    $kind = $row['request_type'] ?: 'delete';
    $up = $conn->prepare("UPDATE delete_requests SET status='cancelled', cancelled_by=?, cancelled_at=NOW() WHERE id=? AND status='pending' AND requested_by=?");
    if (!$up) {
        jsonResponse(['status' => 'error', 'message' => 'Could not cancel request.'], 500);
    }
    $up->bind_param('sis', $me, $rid, $me);
    $up->execute();
    if ($up->affected_rows < 1) {
        jsonResponse(['status' => 'error', 'code' => 'already_processed', 'message' => 'This request was already processed.'], 409);
    }
    $up->close();

    // Restore previous account status (delete/block pending never hard-changed status; still restore recorded previous_status)
    if (($row['target_type'] ?? '') === 'account') {
        $tid = userKey($row['target_id'] ?? '');
        $prev = strtolower(trim((string)($row['previous_status'] ?? '')));
        if ($prev !== 'active' && $prev !== 'blocked' && $prev !== 'inactive') {
            $prev = ($kind === 'unblock') ? 'blocked' : 'active';
        }
        if (hasUserKey($tid)) {
            $act = $conn->prepare("UPDATE users SET account_status=? WHERE id_number=? AND deleted_at IS NULL");
            if ($act) {
                $act->bind_param('ss', $prev, $tid);
                $act->execute();
                $act->close();
            }
        }
    }

    $logKey = $kind === 'block' ? 'block_request_cancelled' : ($kind === 'unblock' ? 'unblock_request_cancelled' : 'delete_request_cancelled');
    $label = $kind === 'delete' ? 'Delete Request Cancelled' : (requestTypeLabel($kind) . ' Request Cancelled');
    $targetMeta = (($row['target_type'] ?? '') === 'account') ? accountLogTarget($conn, userKey($row['target_id'] ?? '')) : null;
    $details = $label . ' — affected: ' . ($targetMeta ?: (($row['target_type'] ?? '') . ' ' . ($row['target_id'] ?? '')))
        . '; requester: ' . $me . '; at ' . date('Y-m-d H:i:s') . ' (PHT).';
    logAction($conn, $me, $logKey, $details, array(
        'module' => 'accounts',
        'target' => $targetMeta ?: '',
        'target_id' => (string)($row['target_id'] ?? ''),
        'target_type' => (string)($row['target_type'] ?? 'account'),
        'details_override' => $details
    ));

    $msg = $kind === 'delete' ? 'Delete request cancelled.' : ($kind === 'block' ? 'Block request cancelled.' : (requestTypeLabel($kind) . ' request cancelled.'));
    jsonResponse(['status' => 'success', 'message' => $msg, 'request_status' => 'cancelled']);
}

$type = getInput('target_type');
$targetId = $type === 'account' ? requestAccountId('target_id') : (int)getInput('target_id');
$requestType = getInput('request_type', 'delete');
if ($requestType === '') $requestType = 'delete';

if (!in_array($type, ['account', 'player'], true) || ($type === 'account' ? !hasUserKey($targetId) : $targetId < 1)) {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request.']);
}
if (!in_array($requestType, ['delete', 'block', 'unblock'], true)) {
    jsonResponse(['status' => 'error', 'message' => 'Invalid request type.']);
}
if (in_array($requestType, ['block', 'unblock'], true) && $type !== 'account') {
    jsonResponse(['status' => 'error', 'message' => 'Block and unblock requests are for user accounts only.']);
}

$info = fetchCompleteTarget($conn, $type, $targetId);
if (!$info) {
    jsonResponse(['status' => 'error', 'message' => 'Record not found.']);
}
if ($type === 'account' && !empty($info['deleted_at'])) {
    jsonResponse(['status' => 'error', 'message' => 'This account has already been deleted.']);
}
$role = $info['role'] ?? 'user';
if ($type === 'account' && $role === 'super_admin') {
    jsonResponse(['status' => 'error', 'message' => 'You cannot send this request for Super Admin accounts.']);
}
if ($type === 'account' && $targetId === currentUserId()) {
    jsonResponse(['status' => 'error', 'message' => 'You cannot send this request for your own account.']);
}

$privMap = ['delete' => 'delete_user_player', 'block' => 'block_user', 'unblock' => 'unblock_user'];
requirePrivilege($privMap[$requestType]);
if ($type === 'account') {
    requireAdminAccountAccess($role, $targetId);
    if (accountProfileIncomplete($conn, $targetId)) {
        jsonResponse(['status' => 'error', 'message' => PROFILE_INCOMPLETE_MESSAGE], 403);
    }
}

if ($action === 'preview') {
    jsonResponse(['status' => 'success', 'target_type' => $type, 'request_type' => $requestType, 'target_info' => $info]);
}

if ($action !== 'submit') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

requireCurrentUserPassword($conn);

$reason = '';
$evidencePath = '';
$evidenceName = '';
if ($requestType === 'block' || $requestType === 'delete' || $requestType === 'unblock') {
    $reason = requireActionReason();
} else {
    $reason = trim((string)getInput('reason'));
}

// Delete: reason + password only (Employee ID re-type confirmation removed)
if ($requestType === 'block' && ($info['account_status'] ?? '') === 'blocked') {
    jsonResponse(['status' => 'error', 'message' => 'This account is already blocked.']);
}
if ($requestType === 'unblock' && ($info['account_status'] ?? 'active') !== 'blocked') {
    jsonResponse(['status' => 'error', 'message' => 'This account is not blocked.']);
}

// ONE pending request per account (any type)
if ($type === 'account' && hasPendingAccountRequest($conn, $targetId)) {
    jsonResponse(['status' => 'error', 'message' => 'This account already has a pending request.'], 409);
}
if ($type !== 'account') {
    $dup = $conn->prepare("SELECT id FROM delete_requests WHERE target_type=? AND target_id=? AND status='pending' LIMIT 1");
    if ($dup) {
        $dup->bind_param('si', $type, $targetId);
        $dup->execute();
        if ($dup->get_result()->fetch_assoc()) {
            jsonResponse(['status' => 'error', 'message' => 'This account already has a pending request.'], 409);
        }
    }
}

$previousStatus = strtolower((string)($info['account_status'] ?? 'active'));
if ($previousStatus !== 'active' && $previousStatus !== 'blocked' && $previousStatus !== 'inactive') {
    $previousStatus = 'active';
}

$snapshot = json_encode($info);
$reqBy = currentUserId();
ensureActionRequestTable($conn);
$stmt = $conn->prepare("INSERT INTO delete_requests (target_type, target_id, reason, requested_by, status, target_snapshot, request_type, evidence_file, evidence_name, previous_status) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)");
if ($stmt) {
    $stmt->bind_param($type === 'account' ? "sssssssss" : "sisssssss", $type, $targetId, $reason, $reqBy, $snapshot, $requestType, $evidencePath, $evidenceName, $previousStatus);
} else {
    $stmt = $conn->prepare("INSERT INTO delete_requests (target_type, target_id, reason, requested_by, status, target_snapshot, request_type, previous_status) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)");
    if ($stmt) {
        $stmt->bind_param($type === 'account' ? "sssssss" : "sisssss", $type, $targetId, $reason, $reqBy, $snapshot, $requestType, $previousStatus);
    } else {
        $stmt = $conn->prepare("INSERT INTO delete_requests (target_type, target_id, reason, requested_by, status, target_snapshot, request_type) VALUES (?, ?, ?, ?, 'pending', ?, ?)");
        $stmt->bind_param($type === 'account' ? "ssssss" : "sissss", $type, $targetId, $reason, $reqBy, $snapshot, $requestType);
    }
}
if ($stmt && $stmt->execute()) {
    $logKey = 'request_' . $requestType;
    $logDetail = "$type ID $targetId";
    if ($reason !== '') $logDetail .= " — Reason: $reason";
    logAction($conn, $reqBy, $logKey, $logDetail, array(
        'module' => 'accounts',
        'target' => $type === 'account' ? accountLogTarget($conn, $targetId) : '',
        'target_id' => (string)$targetId,
        'target_type' => $type
    ));
    $messages = [
        'block' => 'Block request sent. Waiting for Super Administrator approval.',
        'unblock' => 'Unblock request sent. Waiting for Super Administrator approval.',
        'delete' => 'Delete request sent. Waiting for Super Administrator approval.'
    ];
    jsonResponse(['status' => 'success', 'message' => $messages[$requestType] ?? (requestTypeLabel($requestType) . ' request sent.')]);
}
jsonResponse(['status' => 'error', 'message' => 'Could not submit request.']);

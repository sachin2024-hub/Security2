<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
require_once __DIR__ . '/../../php/mailer.php';
requireRole('super_admin');
$action = getInput('action', 'list');

ensureActionRequestTable($conn);

switch ($action) {
case 'notifications':
    ensureActionRequestTable($conn);
    $sql = "SELECT dr.id, dr.target_type, dr.request_type, dr.reason, dr.created_at, dr.target_snapshot,
            req.first_name rf, req.last_name rl, req.username run
            FROM delete_requests dr
            INNER JOIN users req ON CAST(dr.requested_by AS CHAR)=CAST(req.id_number AS CHAR)
            WHERE dr.status='pending'
              AND TRIM(CAST(dr.target_id AS CHAR))<>''
              AND TRIM(CAST(dr.target_id AS CHAR))<>'0'
            ORDER BY dr.created_at DESC";
    $rows = $conn->query($sql);
    $items = [];
    if ($rows) {
        while ($r = $rows->fetch_assoc()) {
            $kind = $r['request_type'] ?: 'delete';
            $name = $r['target_type'] === 'player' ? 'Player record' : 'User account';
            if (!empty($r['target_snapshot'])) {
                $snap = json_decode($r['target_snapshot'], true);
                if (is_array($snap)) {
                    $full = trim(($snap['first_name'] ?? '') . ' ' . ($snap['last_name'] ?? ''));
                    if ($full !== '') $name = $full;
                }
            }
            $items[] = [
                'id' => (int)$r['id'],
                'target_type' => $r['target_type'],
                'request_type' => $kind,
                'label' => requestTypeLabel($kind),
                'name' => $name,
                'reason' => $r['reason'],
                'admin' => trim($r['rf'] . ' ' . $r['rl']),
                'admin_username' => $r['run'],
                'created_at' => $r['created_at']
            ];
        }
    }
    jsonResponse(['status' => 'success', 'count' => count($items), 'items' => $items]);

case 'list':
    $f = getInput('filter', 'all');
    $kind = getInput('request_type');
    $sql = "SELECT dr.*,req.first_name rf,req.last_name rl,req.employee_id reid,req.username run,
          rev.first_name vf,rev.last_name vl FROM delete_requests dr
          INNER JOIN users req ON CAST(dr.requested_by AS CHAR)=CAST(req.id_number AS CHAR)
          LEFT JOIN users rev ON CAST(dr.reviewed_by AS CHAR)=CAST(rev.id_number AS CHAR)";
    $where = [];
    if ($f === 'pending') $where[] = "dr.status='pending'";
    elseif ($f === 'approved') $where[] = "dr.status='approved'";
    elseif ($f === 'rejected') $where[] = "dr.status='rejected'";
    elseif ($f === 'cancelled') $where[] = "dr.status='cancelled'";
    if (in_array($kind, ['delete', 'block', 'unblock'], true)) {
        $where[] = "dr.request_type='" . $conn->real_escape_string($kind) . "'";
    }
    // Hide incomplete/orphan rows from the review queue.
    if ($f === 'pending' || $f === 'all' || $f === '') {
        $where[] = "TRIM(CAST(dr.target_id AS CHAR))<>'' AND TRIM(CAST(dr.target_id AS CHAR))<>'0'";
    }
    if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
    $sql .= " ORDER BY dr.created_at DESC";
    $result = $conn->query($sql);
    $rows = $result ? $result->fetch_all(MYSQLI_ASSOC) : [];
    foreach ($rows as &$r) {
        $r['request_type'] = $r['request_type'] ?: 'delete';
        $r['request_label'] = requestTypeLabel($r['request_type']);
        $snap = [];
        if (!empty($r['target_snapshot'])) {
            $decoded = json_decode($r['target_snapshot'], true);
            if (is_array($decoded)) $snap = $decoded;
        }
        $live = fetchCompleteTarget($conn, $r['target_type'], $r['target_id']) ?: [];
        $r['target_info'] = $snap ?: $live;
        if ($snap && $live) {
            foreach ($live as $k => $v) {
                if ($v !== null && $v !== '') $snap[$k] = $v;
            }
            $r['target_info'] = $snap;
        }
        unset($r['target_snapshot']);
        $r['record_deleted'] = empty($live);
        $r['account_type'] = $r['target_type'] === 'account'
            ? formatRoleLabel($r['target_info']['role'] ?? 'user')
            : 'Player';
    }
    unset($r);
    list($rows, $total, $page, $pages, $perPage) = paginateArray($rows);
    // Totals for the status filter (same type filter, orphan rows hidden like the lists above).
    $counts = ['pending' => 0, 'approved' => 0, 'rejected' => 0, 'cancelled' => 0, 'all' => 0];
    $countSql = "SELECT dr.status, COUNT(*) total,
          SUM(TRIM(CAST(dr.target_id AS CHAR))<>'' AND TRIM(CAST(dr.target_id AS CHAR))<>'0') valid
          FROM delete_requests dr
          INNER JOIN users req ON CAST(dr.requested_by AS CHAR)=CAST(req.id_number AS CHAR)";
    if (in_array($kind, ['delete', 'block', 'unblock'], true)) {
        $countSql .= " WHERE dr.request_type='" . $conn->real_escape_string($kind) . "'";
    }
    $countResult = $conn->query($countSql . ' GROUP BY dr.status');
    while ($countResult && ($c = $countResult->fetch_assoc())) {
        if (isset($counts[$c['status']])) {
            $counts[$c['status']] = (int)($c['status'] === 'pending' ? $c['valid'] : $c['total']);
        }
        $counts['all'] += (int)$c['valid'];
    }
    // Totals for the type filter, scoped to the selected status.
    $typeCounts = ['block' => 0, 'delete' => 0, 'unblock' => 0, 'all' => 0];
    $typeSql = "SELECT dr.request_type, COUNT(*) total,
          SUM(TRIM(CAST(dr.target_id AS CHAR))<>'' AND TRIM(CAST(dr.target_id AS CHAR))<>'0') valid
          FROM delete_requests dr
          INNER JOIN users req ON CAST(dr.requested_by AS CHAR)=CAST(req.id_number AS CHAR)";
    $byStatus = in_array($f, ['pending', 'approved', 'rejected', 'cancelled'], true);
    if ($byStatus) $typeSql .= " WHERE dr.status='" . $conn->real_escape_string($f) . "'";
    $typeResult = $conn->query($typeSql . ' GROUP BY dr.request_type');
    while ($typeResult && ($c = $typeResult->fetch_assoc())) {
        $type = $c['request_type'] ?: 'delete';
        $n = (int)($byStatus && $f !== 'pending' ? $c['total'] : $c['valid']);
        if (isset($typeCounts[$type])) $typeCounts[$type] += $n;
        $typeCounts['all'] += $n;
    }
    jsonResponse(array_merge(['status' => 'success', 'requests' => $rows, 'counts' => $counts, 'type_counts' => $typeCounts], paginationMeta($total, $page, $pages, $perPage)));

case 'approve':
    requireCurrentUserPassword($conn);
    ensureActionRequestTable($conn);
    $id = (int)getInput('id');
    $req = $conn->query("SELECT * FROM delete_requests WHERE id=$id AND status='pending'")->fetch_assoc();
    if (!$req) jsonResponse(['status' => 'error', 'message' => 'Request not found.'], 404);
    $kind = $req['request_type'] ?: 'delete';
    $targetId = $req['target_type'] === 'account' ? userKey($req['target_id']) : (int)$req['target_id'];
    $rv = currentUserId();
    $rvEsc = escapeUserKey($conn, $rv);

    if ($kind === 'delete') {
        if ($req['target_type'] === 'account' && $targetId === currentUserId()) {
            jsonResponse(['status' => 'error', 'message' => 'Cannot delete yourself.'], 400);
        }
        $target = requestLogTarget($conn, $id);
        if ($req['target_type'] === 'account') {
            $mailSnap = accountMailSnapshot($conn, $targetId);
            $deleted = softDeleteAccount($conn, $targetId, $rv);
            if ($deleted !== true) {
                jsonResponse(['status' => 'error', 'message' => 'Approve failed. Account was not deleted: ' . $deleted], 500);
            }
        } else {
            $deleted = permanentlyDeleteTarget($conn, $req['target_type'], $targetId);
            if ($deleted !== true) {
                jsonResponse(['status' => 'error', 'message' => 'Approve failed. Record was not deleted: ' . $deleted], 500);
            }
        }
        $conn->query("UPDATE delete_requests SET status='approved',reviewed_by='" . $rvEsc . "',reviewed_at=NOW() WHERE id=$id AND status='pending'");
        if ($conn->affected_rows > 0) {
            notifyRequestDecision($conn, $req, 'approved', $rv);
        }
        $reqReason = trim((string)($req['reason'] ?? ''));
        if ($req['target_type'] === 'account' && !empty($mailSnap)) {
            sendAccountChangeEmail($mailSnap, 'deleted', $reqReason);
        }
        logAction($conn, $rv, 'approve_delete', "Delete Approved — #$id" . ($reqReason !== '' ? " — Reason: $reqReason" : ''), array(
            'target' => $target,
            'target_id' => (string)$targetId,
            'target_type' => (string)$req['target_type']
        ));
        jsonResponse(['status' => 'success', 'message' => 'Delete approved. The account was permanently deleted.']);
    }

    if ($kind === 'block' || $kind === 'unblock') {
        $live = fetchCompleteTarget($conn, $req['target_type'], $targetId);
        if (!$live) jsonResponse(['status' => 'error', 'message' => 'Account no longer exists.'], 404);
        $target = requestLogTarget($conn, $id);
        $status = $kind === 'block' ? 'blocked' : 'inactive';
        $st = $conn->prepare("UPDATE users SET account_status=? WHERE id_number=? AND deleted_at IS NULL");
        $st->bind_param("ss", $status, $targetId);
        $st->execute();
        $conn->query("UPDATE delete_requests SET status='approved',reviewed_by='" . $rvEsc . "',reviewed_at=NOW() WHERE id=$id AND status='pending'");
        if ($conn->affected_rows > 0) {
            notifyRequestDecision($conn, $req, 'approved', $rv);
        }
        $reqReason = trim((string)($req['reason'] ?? ''));
        if ($req['target_type'] === 'account') {
            sendAccountChangeEmail(accountMailSnapshot($conn, $targetId), $kind === 'block' ? 'blocked' : 'unblocked', $reqReason);
        }
        logAction($conn, $rv, 'approve_' . $kind, "#$id" . ($reqReason !== '' ? " — Reason: $reqReason" : ''), array(
            'target' => $target,
            'target_id' => (string)$targetId,
            'target_type' => (string)$req['target_type']
        ));
        $msg = $kind === 'block' ? 'User account blocked.' : 'User account unblocked.';
        jsonResponse(['status' => 'success', 'message' => $msg]);
    }

    jsonResponse(['status' => 'error', 'message' => 'Unknown request type.'], 400);

case 'reject':
    requireCurrentUserPassword($conn);
    ensureActionRequestTable($conn);
    $id = (int)getInput('id');
    $req = $conn->query("SELECT * FROM delete_requests WHERE id=$id AND status='pending'")->fetch_assoc();
    if (!$req) jsonResponse(['status' => 'error', 'message' => 'Request not found.'], 404);
    $rv = currentUserId();
    $rvEsc = escapeUserKey($conn, $rv);
    $kind = $req['request_type'] ?: 'delete';
    $rejectReason = trim((string)getInput('rejection_reason', getInput('reason', '')));
    if ($kind === 'delete' && strlen($rejectReason) < 3) {
        jsonResponse(['status' => 'error', 'message' => 'A short rejection reason is required.']);
    }
    $target = requestLogTarget($conn, $id);
    // Restore previous status for account requests
    if (($req['target_type'] ?? '') === 'account') {
        $tid = userKey($req['target_id'] ?? '');
        $prev = strtolower(trim((string)($req['previous_status'] ?? '')));
        if ($prev !== 'active' && $prev !== 'blocked' && $prev !== 'inactive') {
            $prev = ($kind === 'unblock') ? 'blocked' : 'active';
        }
        if (hasUserKey($tid)) {
            $st = $conn->prepare("UPDATE users SET account_status=? WHERE id_number=? AND deleted_at IS NULL");
            if ($st) {
                $st->bind_param('ss', $prev, $tid);
                $st->execute();
                $st->close();
            }
        }
    }
    $rejEsc = $conn->real_escape_string($rejectReason);
    $conn->query("UPDATE delete_requests SET status='rejected',reviewed_by='" . $rvEsc . "',reviewed_at=NOW(),rejection_reason='" . $rejEsc . "' WHERE id=$id AND status='pending'");
    if ($conn->affected_rows > 0) {
        notifyRequestDecision($conn, $req, 'rejected', $rv, $rejectReason);
    }
    $logKey = $kind === 'delete' ? 'reject_delete' : 'reject_request';
    logAction($conn, $rv, $logKey, ($kind === 'delete' ? 'Delete Rejected' : 'Request rejected') . " — #$id" . ($rejectReason !== '' ? " — Reason: $rejectReason" : ''), array(
        'target' => $target,
        'target_id' => (string)($req['target_id'] ?? ''),
        'target_type' => (string)($req['target_type'] ?? '')
    ));
    jsonResponse(['status' => 'success', 'message' => 'Request rejected. The account was restored.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');

ensureActionRequestTable($conn);
ensureRequestNotificationsTable($conn);

$action = getInput('action', 'list');
$me = currentUserId();

if ($action === 'read' || $action === 'read_all') {
    if ($action === 'read_all') {
        $st = $conn->prepare("UPDATE request_notifications SET is_read=1 WHERE recipient_id=? AND is_read=0");
        if ($st) {
            $st->bind_param('s', $me);
            $st->execute();
            $st->close();
        }
    } else {
        $nid = (int)getInput('id', '0');
        $st = $conn->prepare("UPDATE request_notifications SET is_read=1 WHERE id=? AND recipient_id=?");
        if ($st) {
            $st->bind_param('is', $nid, $me);
            $st->execute();
            $st->close();
        }
    }
    jsonResponse(['status' => 'success']);
}

if ($action !== 'list') {
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

// Only the admin who submitted the request ever sees its notification.
$sql = "SELECT n.id, n.request_id, n.type, n.title, n.message, n.is_read, n.created_at,
               dr.request_type, dr.target_type, dr.target_id, dr.status, dr.reason, dr.rejection_reason,
               dr.reviewed_at, dr.created_at AS requested_at, dr.target_snapshot,
               rev.first_name vf, rev.last_name vl
        FROM request_notifications n
        INNER JOIN delete_requests dr ON dr.id = n.request_id
        LEFT JOIN users rev ON CAST(dr.reviewed_by AS CHAR) = CAST(rev.id_number AS CHAR)
        WHERE n.recipient_id = ?
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT 30";
$items = [];
$st = $conn->prepare($sql);
if ($st) {
    $st->bind_param('s', $me);
    $st->execute();
    $res = $st->get_result();
    while ($r = $res->fetch_assoc()) {
        $name = $r['target_type'] === 'player' ? 'Player record' : 'User account';
        if (!empty($r['target_snapshot'])) {
            $snap = json_decode($r['target_snapshot'], true);
            if (is_array($snap)) {
                $full = trim(($snap['first_name'] ?? '') . ' ' . ($snap['last_name'] ?? ''));
                if ($full !== '') {
                    $name = $full;
                }
            }
        }
        $items[] = [
            'id' => (int)$r['id'],
            'request_id' => (int)$r['request_id'],
            'type' => $r['type'],
            'title' => $r['title'],
            'message' => $r['message'],
            'is_read' => (int)$r['is_read'],
            'created_at' => $r['created_at'],
            'request_type' => $r['request_type'] ?: 'delete',
            'target_name' => $name,
            'decision' => $r['status'],
            'request_reason' => $r['reason'],
            'rejection_reason' => $r['rejection_reason'],
            'reviewer' => trim(($r['vf'] ?? '') . ' ' . ($r['vl'] ?? '')),
            'reviewed_at' => $r['reviewed_at'],
            'requested_at' => $r['requested_at']
        ];
    }
    $st->close();
}
$unread = 0;
foreach ($items as $it) {
    if (!$it['is_read']) {
        $unread++;
    }
}
jsonResponse(['status' => 'success', 'unread' => $unread, 'items' => $items]);

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');
ensureAnnouncementsTable($conn);

$action = getInput('action', 'list');
$me = currentUserId();

function fetchAdminAnnouncements($conn, $me) {
    $sql = "SELECT a.*, CONCAT(IFNULL(u.first_name,''),' ',IFNULL(u.last_name,'')) poster_name
            FROM announcements a
            LEFT JOIN users u ON a.posted_by = u.id_number
            WHERE IFNULL(a.audience,'everyone') IN ('everyone','admin','user')
            ORDER BY a.created_at DESC";
    $rows = $conn->query($sql);
    $list = $rows ? $rows->fetch_all(MYSQLI_ASSOC) : [];
    foreach ($list as &$row) {
        $row['audience'] = $row['audience'] ?: 'everyone';
        $row['audience_label'] = announcementAudienceLabel($row['audience']);
        $row['poster_name'] = trim((string)($row['poster_name'] ?? '')) ?: 'System';
        $row['can_edit'] = userKey($row['posted_by'] ?? '') === userKey($me) && ($row['posted_role'] ?? '') === 'admin';
    }
    unset($row);
    return $list;
}

switch ($action) {
case 'list':
    jsonResponse(['status' => 'success', 'announcements' => fetchAdminAnnouncements($conn, $me)]);

case 'inbox':
    jsonResponse(['status' => 'success', 'announcements' => fetchVisibleAnnouncements($conn, 'admin', 0, true)]);

case 'create':
    requireCurrentUserPassword($conn);
    $title = getInput('title');
    $body = getInput('body');
    if ($title === '' || $body === '') {
        jsonResponse(['status' => 'error', 'message' => 'Title and message are required.'], 400);
    }
    $audience = 'user';
    $role = 'admin';
    $type = 'team';
    $s = $conn->prepare("INSERT INTO announcements (title, body, type, audience, posted_by, posted_role) VALUES (?,?,?,?,?,?)");
    $s->bind_param('ssssss', $title, $body, $type, $audience, $me, $role);
    $s->execute();
    $s->close();
    logAction($conn, $me, 'create_announcement', $title);
    jsonResponse(['status' => 'success', 'message' => 'Announcement posted for Users.']);

case 'update':
    requireCurrentUserPassword($conn);
    $id = (int)getInput('id');
    $title = getInput('title');
    $body = getInput('body');
    if ($id < 1 || $title === '' || $body === '') {
        jsonResponse(['status' => 'error', 'message' => 'Title and message are required.'], 400);
    }
    $ownSt = $conn->prepare("SELECT id FROM announcements WHERE id=? AND posted_by=? AND posted_role='admin'");
    if (!$ownSt) jsonResponse(['status' => 'error', 'message' => 'Could not update announcement.'], 500);
    $ownSt->bind_param('is', $id, $me);
    $ownSt->execute();
    $own = $ownSt->get_result()->fetch_assoc();
    $ownSt->close();
    if (!$own) {
        jsonResponse(['status' => 'error', 'message' => 'You can only edit your own announcements.'], 403);
    }
    $s = $conn->prepare("UPDATE announcements SET title=?, body=? WHERE id=? AND posted_by=? AND posted_role='admin'");
    $s->bind_param('ssis', $title, $body, $id, $me);
    $s->execute();
    $s->close();
    logAction($conn, $me, 'edit_announcement', "ID $id", array('target' => '"' . $title . '"'));
    jsonResponse(['status' => 'success', 'message' => 'Announcement updated.']);

case 'delete':
    requireCurrentUserPassword($conn);
    $id = (int)getInput('id');
    if ($id < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Invalid announcement.'], 400);
    }
    $ownSt = $conn->prepare("SELECT id FROM announcements WHERE id=? AND posted_by=? AND posted_role='admin'");
    if (!$ownSt) jsonResponse(['status' => 'error', 'message' => 'Could not delete announcement.'], 500);
    $ownSt->bind_param('is', $id, $me);
    $ownSt->execute();
    $own = $ownSt->get_result()->fetch_assoc();
    $ownSt->close();
    if (!$own) {
        jsonResponse(['status' => 'error', 'message' => 'You can only delete your own announcements.'], 403);
    }
    $target = announcementLogTarget($conn, $id);
    $del = $conn->prepare("DELETE FROM announcements WHERE id=? AND posted_by=? AND posted_role='admin'");
    if ($del) {
        $del->bind_param('is', $id, $me);
        $del->execute();
        $del->close();
    }
    logAction($conn, $me, 'delete_announcement', "ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Announcement deleted.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

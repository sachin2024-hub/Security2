<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('super_admin');
ensureAnnouncementsTable($conn);

$action = getInput('action', 'list');

function fetchAnnouncementRows($conn) {
    $sql = "SELECT a.*, CONCAT(IFNULL(u.first_name,''),' ',IFNULL(u.last_name,'')) poster_name, u.role poster_account_role
            FROM announcements a
            LEFT JOIN users u ON a.posted_by = u.id_number
            ORDER BY a.created_at DESC";
    $rows = $conn->query($sql);
    $list = $rows ? $rows->fetch_all(MYSQLI_ASSOC) : [];
    foreach ($list as &$row) {
        $row['audience'] = $row['audience'] ?: 'everyone';
        $row['audience_label'] = announcementAudienceLabel($row['audience']);
        $row['poster_name'] = trim((string)($row['poster_name'] ?? '')) ?: 'System';
    }
    unset($row);
    return $list;
}

switch ($action) {
case 'list':
    jsonResponse(['status' => 'success', 'announcements' => fetchAnnouncementRows($conn)]);

case 'create':
    $title = getInput('title');
    $body = getInput('body');
    $audience = getInput('audience', 'everyone');
    if ($title === '' || $body === '') {
        jsonResponse(['status' => 'error', 'message' => 'Title and message are required.'], 400);
    }
    if (!in_array($audience, ['everyone', 'admin', 'user'], true)) {
        $audience = 'everyone';
    }
    $uid = currentUserId();
    $role = 'super_admin';
    $type = 'team';
    $s = $conn->prepare("INSERT INTO announcements (title, body, type, audience, posted_by, posted_role) VALUES (?,?,?,?,?,?)");
    $s->bind_param('ssssss', $title, $body, $type, $audience, $uid, $role);
    $s->execute();
    $s->close();
    logAction($conn, $uid, 'create_announcement', $title);
    jsonResponse(['status' => 'success', 'message' => 'Announcement posted.']);

case 'update':
    $id = (int)getInput('id');
    $title = getInput('title');
    $body = getInput('body');
    $audience = getInput('audience', 'everyone');
    if ($id < 1 || $title === '' || $body === '') {
        jsonResponse(['status' => 'error', 'message' => 'Title and message are required.'], 400);
    }
    if (!in_array($audience, ['everyone', 'admin', 'user'], true)) {
        $audience = 'everyone';
    }
    $s = $conn->prepare("UPDATE announcements SET title=?, body=?, audience=? WHERE id=?");
    $s->bind_param('sssi', $title, $body, $audience, $id);
    $s->execute();
    $s->close();
    logAction($conn, currentUserId(), 'edit_announcement', "ID $id", array('target' => '"' . $title . '"'));
    jsonResponse(['status' => 'success', 'message' => 'Announcement updated.']);

case 'delete':
    $id = (int)getInput('id');
    if ($id < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Invalid announcement.'], 400);
    }
    $target = announcementLogTarget($conn, $id);
    $conn->query("DELETE FROM announcements WHERE id=$id");
    logAction($conn, currentUserId(), 'delete_announcement', "ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Announcement deleted.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

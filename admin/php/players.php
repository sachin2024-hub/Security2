<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');
$action = getInput('action', 'list');

switch ($action) {
case 'list':
    $search = getInput('search');
    $status = getInput('status');
    $sql = "SELECT p.*,t.name team_name," . playerAccountStatusSql('p') . " account_status FROM players p LEFT JOIN teams t ON p.team_id=t.id WHERE 1=1";
    $chk = $conn->query("SHOW TABLES LIKE 'delete_requests'");
    if ($chk && $chk->num_rows > 0) {
        $sql .= " AND p.id NOT IN (SELECT target_id FROM delete_requests WHERE target_type='player' AND status='approved')";
    }
    if ($search) {
        $s = $conn->real_escape_string($search);
        $sql .= " AND (p.employee_id LIKE '%$s%' OR p.first_name LIKE '%$s%' OR p.last_name LIKE '%$s%')";
    }
    if ($status) $sql .= " AND p.status='" . $conn->real_escape_string($status) . "'";
    $sql .= " ORDER BY p.created_at DESC";
    $players = $conn->query($sql)->fetch_all(MYSQLI_ASSOC) ?: [];
    list($players, $total, $page, $pages, $perPage) = paginateArray($players);
    jsonResponse(array_merge(['status' => 'success', 'players' => $players], paginationMeta($total, $page, $pages, $perPage)));

case 'get':
    $id = (int)getInput('id');
    $p = $conn->query("SELECT p.*,t.name team_name," . playerAccountStatusSql('p') . " account_status FROM players p LEFT JOIN teams t ON p.team_id=t.id WHERE p.id=$id")->fetch_assoc();
    jsonResponse(['status' => 'success', 'player' => $p]);

case 'add':
    requirePrivilege('edit_user_player');
    $eid = getInput('employee_id') ?: 'PLR-' . str_pad(rand(1, 9999), 4, '0', STR_PAD_LEFT);
    $fn = getInput('first_name');
    $ln = getInput('last_name');
    $em = getInput('email');
    $ph = getInput('phone');
    $pos = getInput('position');
    $jer = (int)getInput('jersey_number');
    $st = getInput('status', 'active');
    $tid = getInput('team_id') ?: null;
    $s = $conn->prepare("INSERT INTO players (employee_id,first_name,last_name,email,phone,position,jersey_number,status,team_id) VALUES (?,?,?,?,?,?,?,?,?)");
    $s->bind_param("ssssssisi", $eid, $fn, $ln, $em, $ph, $pos, $jer, $st, $tid);
    if ($s->execute()) {
        $pid = $conn->insert_id;
        @$conn->query("INSERT INTO player_statistics (player_id) VALUES ($pid)");
        $added = trim($fn . ' ' . $ln) . ' (ID No. ' . $eid . ')';
        logAction($conn, currentUserId(), 'add_player', $eid, array('target' => $added));
        jsonResponse(['status' => 'success', 'message' => 'Player added.']);
    }
    jsonResponse(['status' => 'error', 'message' => $s->error], 500);

case 'update':
    requirePrivilege('edit_user_player');
    $id = (int)getInput('id');
    $fn = getInput('first_name');
    $ln = getInput('last_name');
    $em = getInput('email');
    $ph = getInput('phone');
    $pos = getInput('position');
    $jer = (int)getInput('jersey_number');
    $st = getInput('status');
    $tid = getInput('team_id') ?: null;
    $s = $conn->prepare("UPDATE players SET first_name=?,last_name=?,email=?,phone=?,position=?,jersey_number=?,status=?,team_id=? WHERE id=?");
    $s->bind_param("sssssisii", $fn, $ln, $em, $ph, $pos, $jer, $st, $tid, $id);
    $s->execute();
    logAction($conn, currentUserId(), 'update_player', "ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Player updated.']);

case 'assign_team':
    requirePrivilege('assign_player');
    $id = (int)getInput('id');
    $tid = (int)getInput('team_id');
    $target = assignPlayerLogTarget($conn, $id, $tid, 'to');
    $conn->query("UPDATE players SET team_id=$tid WHERE id=$id");
    logAction($conn, currentUserId(), 'assign_player', "ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Player assigned to team.']);

case 'remove_team':
    requirePrivilege('assign_player');
    $id = (int)getInput('id');
    $cur = $conn->query("SELECT team_id FROM players WHERE id=$id")->fetch_assoc();
    $target = assignPlayerLogTarget($conn, $id, (int)($cur['team_id'] ?? 0), 'from');
    $conn->query("UPDATE players SET team_id=NULL WHERE id=$id");
    logAction($conn, currentUserId(), 'remove_player', "ID $id", array('target' => $target));
    jsonResponse(['status' => 'success', 'message' => 'Player removed from team.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

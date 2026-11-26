<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');

$action = getInput('action', 'list');

$chk = $conn->query("SHOW TABLES LIKE 'player_statistics'");
$ps = [];
if ($chk && $chk->num_rows > 0) {
    $ps = $conn->query("SELECT p.first_name,p.last_name,p.employee_id,p.status,ps.* FROM player_statistics ps JOIN players p ON ps.player_id=p.id")->fetch_all(MYSQLI_ASSOC) ?: [];
}

if ($action === 'update_player_stats') {
    requirePrivilege('edit_statistics');
    requireCurrentUserPassword($conn);
    $pid = (int)getInput('player_id');
    if ($pid < 1) {
        jsonResponse(['status' => 'error', 'message' => 'Invalid player.'], 400);
    }
    $fields = ['games_played', 'points', 'kills', 'aces', 'blocks', 'digs', 'assists', 'errors'];
    $vals = [];
    foreach ($fields as $f) {
        $vals[$f] = max(0, (int)getInput($f, '0'));
    }
    $exists = $conn->query("SELECT id FROM player_statistics WHERE player_id=$pid")->fetch_assoc();
    if ($exists) {
        $s = $conn->prepare("UPDATE player_statistics SET games_played=?,points=?,kills=?,aces=?,blocks=?,digs=?,assists=?,errors=? WHERE player_id=?");
        $s->bind_param('iiiiiiiii', $vals['games_played'], $vals['points'], $vals['kills'], $vals['aces'], $vals['blocks'], $vals['digs'], $vals['assists'], $vals['errors'], $pid);
    } else {
        $s = $conn->prepare("INSERT INTO player_statistics (player_id,games_played,points,kills,aces,blocks,digs,assists,errors) VALUES (?,?,?,?,?,?,?,?,?)");
        $s->bind_param('iiiiiiiii', $pid, $vals['games_played'], $vals['points'], $vals['kills'], $vals['aces'], $vals['blocks'], $vals['digs'], $vals['assists'], $vals['errors']);
    }
    $s->execute();
    $s->close();
    logAction($conn, currentUserId(), 'update_statistics', "Player ID $pid");
    jsonResponse(['status' => 'success', 'message' => 'Player statistics updated.']);
}

$ts = [];
$games = [];
$wl = ['w' => 0, 'l' => 0];
$chk = $conn->query("SHOW TABLES LIKE 'teams'");
if ($chk && $chk->num_rows > 0) {
    $ts = $conn->query("SELECT *,wins+losses total_games FROM teams ORDER BY ranking")->fetch_all(MYSQLI_ASSOC) ?: [];
    $wl = $conn->query("SELECT SUM(wins) w,SUM(losses) l FROM teams")->fetch_assoc();
}
$chk = $conn->query("SHOW TABLES LIKE 'games'");
if ($chk && $chk->num_rows > 0) {
    $games = $conn->query("SELECT g.*,t1.name t1n,t2.name t2n FROM games g JOIN teams t1 ON g.team1_id=t1.id JOIN teams t2 ON g.team2_id=t2.id ORDER BY schedule_date DESC")->fetch_all(MYSQLI_ASSOC) ?: [];
}

$tot = ($wl['w'] ?? 0) + ($wl['l'] ?? 0);
jsonResponse([
    'status' => 'success',
    'player_stats' => $ps,
    'team_stats' => $ts,
    'games' => $games,
    'can_edit' => hasPrivilege('edit_statistics'),
    'overall' => [
        'total_wins' => $wl['w'] ?? 0,
        'total_losses' => $wl['l'] ?? 0,
        'win_rate' => $tot > 0 ? round(($wl['w'] / $tot) * 100, 1) : 0
    ]
]);

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');

$conn->query("CREATE TABLE IF NOT EXISTS games (
    id INT AUTO_INCREMENT PRIMARY KEY, team1_id INT NOT NULL, team2_id INT NOT NULL,
    schedule_date DATETIME NOT NULL, venue VARCHAR(150),
    status ENUM('scheduled','completed','cancelled') DEFAULT 'scheduled',
    team1_score INT DEFAULT 0, team2_score INT DEFAULT 0,
    winner_team_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)");

$action = getInput('action', 'list');

function fetchTeams($conn) {
    $chk = $conn->query("SHOW TABLES LIKE 'teams'");
    if (!$chk || $chk->num_rows === 0) {
        return [];
    }
    return $conn->query("SELECT id, name FROM teams ORDER BY name")->fetch_all(MYSQLI_ASSOC) ?: [];
}

function fetchGames($conn) {
    $rows = $conn->query("SELECT g.*, t1.name t1n, t2.name t2n FROM games g
        JOIN teams t1 ON g.team1_id=t1.id JOIN teams t2 ON g.team2_id=t2.id
        ORDER BY g.schedule_date DESC");
    return $rows ? $rows->fetch_all(MYSQLI_ASSOC) : [];
}

switch ($action) {
case 'list':
    $games = fetchGames($conn);
    list($games, $total, $page, $pages, $perPage) = paginateArray($games);
    jsonResponse(array_merge([
        'status' => 'success',
        'games' => $games,
        'teams' => fetchTeams($conn),
        'privileges' => currentPrivileges()
    ], paginationMeta($total, $page, $pages, $perPage)));

case 'schedule':
    requirePrivilege('schedule_game');
    requireCurrentUserPassword($conn);
    $t1 = (int)getInput('team1_id');
    $t2 = (int)getInput('team2_id');
    $date = getInput('schedule_date');
    $venue = getInput('venue');
    if ($t1 < 1 || $t2 < 1 || $t1 === $t2) {
        jsonResponse(['status' => 'error', 'message' => 'Select two different teams.'], 400);
    }
    if ($date === '') {
        jsonResponse(['status' => 'error', 'message' => 'Schedule date is required.'], 400);
    }
    $s = $conn->prepare("INSERT INTO games (team1_id, team2_id, schedule_date, venue, status) VALUES (?,?,?,?,'scheduled')");
    $s->bind_param('iiss', $t1, $t2, $date, $venue);
    $s->execute();
    $s->close();
    $gameLabel = teamLogTarget($conn, $t1) . ' vs ' . teamLogTarget($conn, $t2);
    logAction($conn, currentUserId(), 'schedule_game', $gameLabel, array('target' => $gameLabel));
    jsonResponse(['status' => 'success', 'message' => 'Game scheduled.']);

case 'update_score':
    requirePrivilege('update_score');
    requireCurrentUserPassword($conn);
    $id = (int)getInput('id');
    $s1 = max(0, (int)getInput('team1_score', '0'));
    $s2 = max(0, (int)getInput('team2_score', '0'));
    $complete = getInput('mark_completed') === '1';
    $game = $conn->query("SELECT * FROM games WHERE id=$id")->fetch_assoc();
    if (!$game) {
        jsonResponse(['status' => 'error', 'message' => 'Game not found.'], 404);
    }
    if (($game['status'] ?? '') === 'cancelled') {
        jsonResponse(['status' => 'error', 'message' => 'This game was cancelled.'], 400);
    }
    $status = $complete ? 'completed' : ($game['status'] ?: 'scheduled');
    $winner = null;
    if ($complete) {
        if ($s1 === $s2) {
            jsonResponse(['status' => 'error', 'message' => 'A completed game needs a winner (scores cannot be tied).'], 400);
        }
        $winner = $s1 > $s2 ? (int)$game['team1_id'] : (int)$game['team2_id'];
    }
    $prev = $game['status'] ?? 'scheduled';
    $winnerId = $winner ? $winner : 0;
    $st = $conn->prepare("UPDATE games SET team1_score=?, team2_score=?, status=?, winner_team_id=? WHERE id=?");
    $st->bind_param('iisii', $s1, $s2, $status, $winnerId, $id);
    $st->execute();
    $st->close();
    if ($complete && $prev !== 'completed' && $winner) {
        $loser = $winner === (int)$game['team1_id'] ? (int)$game['team2_id'] : (int)$game['team1_id'];
        $conn->query("UPDATE teams SET wins = wins + 1 WHERE id=$winner");
        $conn->query("UPDATE teams SET losses = losses + 1 WHERE id=$loser");
    }
    logAction($conn, currentUserId(), 'update_score', "Game ID $id");
    jsonResponse(['status' => 'success', 'message' => $complete ? 'Score saved and game marked completed.' : 'Score saved.']);

case 'cancel':
    requirePrivilege('cancel_game');
    requireCurrentUserPassword($conn);
    $id = (int)getInput('id');
    $game = $conn->query("SELECT * FROM games WHERE id=$id")->fetch_assoc();
    if (!$game) {
        jsonResponse(['status' => 'error', 'message' => 'Game not found.'], 404);
    }
    if (($game['status'] ?? '') === 'completed') {
        jsonResponse(['status' => 'error', 'message' => 'Completed games cannot be cancelled.'], 400);
    }
    $conn->query("UPDATE games SET status='cancelled' WHERE id=$id");
    logAction($conn, currentUserId(), 'cancel_game', "Game ID $id");
    jsonResponse(['status' => 'success', 'message' => 'Game cancelled.']);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

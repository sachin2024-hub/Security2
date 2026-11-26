<?php
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/db.php';

requireLogin(); // also closes expired/replaced sessions and rejects blocked or deleted accounts

$role = $_SESSION['role'] ?? 'user';
if ($role !== 'user') {
    jsonResponse([
        'status' => 'error',
        'message' => 'Player pages are for user accounts only.',
        'redirect' => roleRedirect($role)
    ], 403);
}

ensurePlayerSchema($conn);

$action = getInput('action', 'dashboard');
$userId = currentUserId();
$user = fetchUserPublic($conn, $userId);
if (!$user) {
    jsonResponse(['status' => 'error', 'message' => 'Account not found.'], 404);
}
if (currentMustChangePassword($conn, $userId)) {
    jsonResponse([
        'status' => 'need_password',
        'message' => 'You must change the default password first.',
        'redirect' => '../html/force-change-password.html'
    ], 403);
}
if (($user['registration_status'] ?? '') === 'needs_profile') {
    jsonResponse([
        'status' => 'need_profile',
        'message' => 'Please complete your information first.',
        'redirect' => '../html/complete-profile.html'
    ], 403);
}
$player = findPlayerForUser($conn, $user);

switch ($action) {
case 'session':
    jsonResponse(['status' => 'success', 'user' => $user, 'player' => $player]);

case 'dashboard':
    jsonResponse([
        'status' => 'success',
        'user' => $user,
        'player' => $player,
        'stats' => playerStats($conn, $player),
        'announcements' => listAnnouncements($conn, $player)
    ]);

case 'profile':
    jsonResponse(['status' => 'success', 'user' => $user, 'player' => $player]);

case 'update_profile':
    $email = getInput('email');
    $street = getInput('street');
    $barangay = getInput('barangay');
    $city = getInput('city');
    $province = getInput('province');
    $country = getInput('country');
    $zip = getInput('zip_code');
    $sets = [];
    $params = [];
    $types = '';
    $map = [
        'email' => $email, 'street' => $street, 'barangay' => $barangay,
        'city' => $city, 'province' => $province, 'country' => $country, 'zip_code' => $zip
    ];
    foreach ($map as $col => $val) {
        $c = $conn->query("SHOW COLUMNS FROM users LIKE '$col'");
        if ($c && $c->num_rows > 0) {
            $sets[] = "$col=?";
            $params[] = $val;
            $types .= 's';
        }
    }
    if ($sets) {
        $params[] = $userId;
        $types .= 's';
        $st = $conn->prepare('UPDATE users SET ' . implode(',', $sets) . ' WHERE id_number=? AND role=\'user\'');
        $st->bind_param($types, ...$params);
        $st->execute();
    }
    if ($player && $email !== '') {
        @$conn->query("UPDATE players SET email='" . $conn->real_escape_string($email) . "' WHERE id=" . (int)$player['id']);
    }
    jsonResponse(['status' => 'success', 'message' => 'Profile updated.', 'user' => fetchUserPublic($conn, $userId)]);

case 'upload_photo':
    if (empty($_FILES['photo']['tmp_name'])) {
        jsonResponse(['status' => 'error', 'message' => 'Please choose a photo.']);
    }
    $tmp = $_FILES['photo']['tmp_name'];
    $info = @getimagesize($tmp);
    if (!$info) jsonResponse(['status' => 'error', 'message' => 'File must be an image.']);
    $dir = __DIR__ . '/../uploads/profiles';
    if (!is_dir($dir)) mkdir($dir, 0777, true);
    $ext = strtolower(pathinfo($_FILES['photo']['name'], PATHINFO_EXTENSION));
    if (!in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true)) $ext = 'jpg';
    $name = 'user_' . $userId . '_' . time() . '.' . $ext;
    $dest = $dir . '/' . $name;
    if (!move_uploaded_file($tmp, $dest)) {
        jsonResponse(['status' => 'error', 'message' => 'Could not save photo.']);
    }
    $path = 'uploads/profiles/' . $name;
    $c = $conn->query("SHOW COLUMNS FROM users LIKE 'photo'");
    if ($c && $c->num_rows > 0) {
        $st = $conn->prepare('UPDATE users SET photo=? WHERE id_number=?');
        $st->bind_param('ss', $path, $userId);
        $st->execute();
    }
    jsonResponse(['status' => 'success', 'message' => 'Profile picture updated.', 'photo' => '../' . $path]);

case 'team':
    jsonResponse(['status' => 'success', 'player' => $player, 'team' => teamDetails($conn, $player)]);

case 'statistics':
    jsonResponse(['status' => 'success', 'player' => $player, 'stats' => playerStats($conn, $player)]);

case 'games':
    jsonResponse(['status' => 'success', 'player' => $player, 'games' => teamGames($conn, $player)]);

case 'announcements':
    jsonResponse(['status' => 'success', 'announcements' => listAnnouncements($conn, $player)]);

case 'announcement_inbox':
    jsonResponse(['status' => 'success', 'announcements' => fetchVisibleAnnouncements($conn, 'user', 0, true)]);

default:
    jsonResponse(['status' => 'error', 'message' => 'Invalid action.'], 400);
}

function ensurePlayerSchema($conn) {
    $c = $conn->query("SHOW COLUMNS FROM users LIKE 'photo'");
    if (!$c || $c->num_rows === 0) {
        @$conn->query("ALTER TABLE users ADD COLUMN photo VARCHAR(255) DEFAULT NULL");
    }
    $conn->query("CREATE TABLE IF NOT EXISTS announcements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(150) NOT NULL,
        body TEXT NOT NULL,
        type ENUM('team','training','match') DEFAULT 'team',
        team_id INT DEFAULT NULL,
        event_date DATETIME DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )");
    $chk = $conn->query("SHOW TABLES LIKE 'announcements'");
    if ($chk && $chk->num_rows > 0) {
        $has = $conn->query("SELECT id FROM announcements LIMIT 1");
        if ($has && $has->num_rows === 0) {
            @$conn->query("INSERT INTO announcements (title,body,type,team_id,event_date) VALUES
            ('Welcome to CSU Volleyball','Trainings start this week. Bring your own water bottle and proper attire.','team',1,NULL),
            ('Training Schedule','Monday, Wednesday, Friday — 4:00 PM to 6:00 PM at CSU Gymnasium.','training',1,'2026-08-18 16:00:00'),
            ('Upcoming Match','CSU Volleyball Team vs CSU Spikers this Saturday at CSU Gymnasium.','match',1,'2026-08-22 14:00:00')");
        }
    }
}

function fetchUserPublic($conn, $id) {
    $id = userKey($id);
    if (!hasUserKey($id)) return null;
    $st = $conn->prepare("SELECT * FROM users WHERE id_number=? LIMIT 1");
    if (!$st) return null;
    $st->bind_param('s', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) return null;
    unset($row['password']);
    $row = normalizeUserRow($row);
    if (!empty($row['photo'])) $row['photo_url'] = '../' . ltrim($row['photo'], '/');
    else $row['photo_url'] = '';
    return $row;
}

function findPlayerForUser($conn, $user) {
    $chk = $conn->query("SHOW TABLES LIKE 'players'");
    if (!$chk || $chk->num_rows === 0) return null;
    $uid = accountIdFromRow($user);
    $safe = escapeUserKey($conn, $uid);
    $join = $conn->query("SHOW TABLES LIKE 'teams'");
    $sql = ($join && $join->num_rows > 0)
        ? "SELECT p.*, t.name team_name, t.coach, t.ranking, t.wins, t.losses FROM players p LEFT JOIN teams t ON p.team_id=t.id WHERE "
        : "SELECT p.*, NULL team_name, NULL coach, NULL ranking, 0 wins, 0 losses FROM players p WHERE ";
    $p = hasUserKey($uid) ? $conn->query($sql . "p.user_id='$safe'")->fetch_assoc() : null;
    if ($p) return $p;
    if (!empty($user['email'])) {
        $em = $conn->real_escape_string($user['email']);
        $p = $conn->query($sql . "p.email='$em' LIMIT 1")->fetch_assoc();
        if ($p) {
            @$conn->query("UPDATE players SET user_id='$safe' WHERE id=" . (int)$p['id']);
            $p['user_id'] = $uid;
            return $p;
        }
    }
    if (!empty($user['employee_id'])) {
        $eid = $conn->real_escape_string($user['employee_id']);
        $p = $conn->query($sql . "p.employee_id='$eid' LIMIT 1")->fetch_assoc();
        if ($p) {
            @$conn->query("UPDATE players SET user_id='$safe' WHERE id=" . (int)$p['id']);
            $p['user_id'] = $uid;
            return $p;
        }
    }
    return null;
}

function playerStats($conn, $player) {
    $empty = [
        'games_played' => 0, 'points' => 0, 'kills' => 0, 'aces' => 0, 'blocks' => 0,
        'digs' => 0, 'assists' => 0, 'errors' => 0, 'wins' => 0, 'losses' => 0, 'win_rate' => 0
    ];
    if (!$player) return $empty;
    $empty['wins'] = (int)($player['wins'] ?? 0);
    $empty['losses'] = (int)($player['losses'] ?? 0);
    $tot = $empty['wins'] + $empty['losses'];
    $empty['win_rate'] = $tot > 0 ? round(($empty['wins'] / $tot) * 100, 1) : 0;
    $chk = $conn->query("SHOW TABLES LIKE 'player_statistics'");
    if ($chk && $chk->num_rows > 0) {
        $s = $conn->query("SELECT * FROM player_statistics WHERE player_id=" . (int)$player['id'])->fetch_assoc();
        if ($s) {
            foreach (['games_played','points','kills','aces','blocks','digs','assists','errors'] as $k) {
                $empty[$k] = (int)($s[$k] ?? 0);
            }
        }
    }
    return $empty;
}

function teamDetails($conn, $player) {
    if (!$player || empty($player['team_id'])) {
        return ['team' => null, 'teammates' => [], 'performance' => null];
    }
    $tid = (int)$player['team_id'];
    $team = $conn->query("SELECT * FROM teams WHERE id=$tid")->fetch_assoc();
    $mates = $conn->query("SELECT employee_id, first_name, last_name, position, jersey_number, status FROM players WHERE team_id=$tid ORDER BY jersey_number")->fetch_all(MYSQLI_ASSOC);
    $wins = (int)($team['wins'] ?? 0);
    $losses = (int)($team['losses'] ?? 0);
    $tot = $wins + $losses;
    return [
        'team' => $team,
        'teammates' => $mates ?: [],
        'performance' => [
            'wins' => $wins,
            'losses' => $losses,
            'ranking' => $team['ranking'] ?? '-',
            'win_rate' => $tot > 0 ? round(($wins / $tot) * 100, 1) : 0
        ]
    ];
}

function teamGames($conn, $player) {
    $chk = $conn->query("SHOW TABLES LIKE 'games'");
    if (!$chk || $chk->num_rows === 0) return ['upcoming' => [], 'previous' => []];
    $tid = (int)($player['team_id'] ?? 0);
    $sql = "SELECT g.*, t1.name t1n, t2.name t2n FROM games g
            JOIN teams t1 ON g.team1_id=t1.id JOIN teams t2 ON g.team2_id=t2.id";
    if ($tid > 0) $sql .= " WHERE g.team1_id=$tid OR g.team2_id=$tid";
    $sql .= " ORDER BY g.schedule_date DESC";
    $rows = $conn->query($sql);
    $all = $rows ? $rows->fetch_all(MYSQLI_ASSOC) : [];
    $upcoming = [];
    $previous = [];
    foreach ($all as $g) {
        if (($g['status'] ?? '') === 'completed') $previous[] = $g;
        else $upcoming[] = $g;
    }
    return ['upcoming' => $upcoming, 'previous' => $previous];
}

function listAnnouncements($conn, $player) {
    ensureAnnouncementsTable($conn);
    $chk = $conn->query("SHOW TABLES LIKE 'announcements'");
    if (!$chk || $chk->num_rows === 0) return [];
    $tid = (int)($player['team_id'] ?? 0);
    $sql = "SELECT * FROM announcements WHERE IFNULL(audience,'everyone') IN ('everyone','user')";
    if ($tid > 0) {
        $sql .= " AND (team_id IS NULL OR team_id=$tid)";
    }
    $sql .= " ORDER BY created_at DESC";
    $rows = $conn->query($sql);
    return $rows ? $rows->fetch_all(MYSQLI_ASSOC) : [];
}

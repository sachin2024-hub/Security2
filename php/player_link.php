<?php
// Approved player accounts (role 'user') only get a players row once someone adds one.
// These helpers let admins see those accounts as unassigned players and give them a row on assign.

function unlinkedPlayerUsers($conn) {
    $sql = "SELECT u.id_number, u.employee_id, u.first_name, u.last_name, u.email
        FROM users u
        WHERE u.role='user' AND u.deleted_at IS NULL
          AND IFNULL(u.approval_status,'approved')='approved' AND IFNULL(u.account_status,'active')<>'blocked'
          AND IFNULL(u.registration_status,'complete')='complete'
          AND NOT EXISTS (
              SELECT 1 FROM players p
              WHERE p.user_id=u.id_number
                 OR (IFNULL(u.email,'')<>'' AND p.email=u.email)
                 OR (IFNULL(u.employee_id,'')<>'' AND p.employee_id=u.employee_id)
          )
        ORDER BY u.first_name, u.last_name";
    $res = $conn->query($sql);
    $rows = $res ? $res->fetch_all(MYSQLI_ASSOC) : [];
    foreach ($rows as &$r) {
        $r['id'] = 'u:' . $r['id_number'];
    }
    return $rows;
}

// Accepts a players.id, or "u:<id_number>" for an account without a players row. Returns the players.id or 0.
function resolvePlayerId($conn, $raw) {
    $raw = trim((string)$raw);
    if (strpos($raw, 'u:') !== 0) {
        return (int)$raw;
    }
    $key = substr($raw, 2);
    $st = $conn->prepare("SELECT id_number, employee_id, first_name, last_name, email, phone FROM users WHERE id_number=? AND role='user' AND deleted_at IS NULL LIMIT 1");
    $st->bind_param("s", $key);
    $st->execute();
    $u = $st->get_result()->fetch_assoc();
    if (!$u) {
        return 0;
    }
    $existing = $conn->prepare("SELECT id FROM players WHERE user_id=? LIMIT 1");
    $existing->bind_param("s", $u['id_number']);
    $existing->execute();
    if ($row = $existing->get_result()->fetch_assoc()) {
        return (int)$row['id'];
    }
    $eid = $u['employee_id'] ?: $u['id_number'];
    $ins = $conn->prepare("INSERT INTO players (user_id,employee_id,first_name,last_name,email,phone,status) VALUES (?,?,?,?,?,?, 'active')");
    $ins->bind_param("ssssss", $u['id_number'], $eid, $u['first_name'], $u['last_name'], $u['email'], $u['phone']);
    if (!$ins->execute()) {
        return 0;
    }
    $pid = (int)$conn->insert_id;
    @$conn->query("INSERT INTO player_statistics (player_id) VALUES ($pid)");
    return $pid;
}

// Deleting an account also removes the player record linked to it (by user_id, email or employee ID).
function removePlayersOfUser($conn, $uid) {
    $uid = trim((string)$uid);
    if ($uid === '') {
        return;
    }
    $safe = $conn->real_escape_string($uid);
    $where = array("user_id='$safe'");
    $u = @$conn->query("SELECT email, employee_id FROM users WHERE id_number='$safe' LIMIT 1");
    if ($u && ($row = $u->fetch_assoc())) {
        if (trim((string)$row['email']) !== '') {
            $where[] = "email='" . $conn->real_escape_string($row['email']) . "'";
        }
        if (trim((string)$row['employee_id']) !== '') {
            $where[] = "employee_id='" . $conn->real_escape_string($row['employee_id']) . "'";
        }
    }
    $cond = implode(' OR ', $where);
    @$conn->query("DELETE FROM player_statistics WHERE player_id IN (SELECT id FROM (SELECT id FROM players WHERE $cond) x)");
    @$conn->query("DELETE FROM players WHERE $cond");
}

// SQL expression: the linked account's status ('active' / 'blocked' / ...), NULL when the player has no account.
function playerAccountStatusSql($alias = 'p') {
    return "(SELECT u.account_status FROM users u WHERE u.id_number=$alias.user_id OR (IFNULL($alias.email,'')<>'' AND u.email=$alias.email) OR (IFNULL($alias.employee_id,'')<>'' AND u.employee_id=$alias.employee_id) LIMIT 1)";
}

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('admin');

function tableExists($conn, $name) {
    $safe = $conn->real_escape_string($name);
    $r = $conn->query("SHOW TABLES LIKE '$safe'");
    return $r && $r->num_rows > 0;
}

$stats = [
    'total_players' => 0, 'active_players' => 0, 'injured_players' => 0,
    'team_ranking' => '-', 'win_rate' => 0, 'total_wins' => 0, 'total_losses' => 0,
    'pending_registrations' => 0
];

if (tableExists($conn, 'players')) {
    $stats['total_players'] = (int)$conn->query("SELECT COUNT(*) c FROM players")->fetch_assoc()['c'];
    $stats['active_players'] = (int)$conn->query("SELECT COUNT(*) c FROM players WHERE status='active'")->fetch_assoc()['c'];
    $stats['injured_players'] = (int)$conn->query("SELECT COUNT(*) c FROM players WHERE status='injured'")->fetch_assoc()['c'];
}

if (tableExists($conn, 'teams')) {
    $rank = $conn->query("SELECT MIN(ranking) r FROM teams WHERE ranking>0")->fetch_assoc()['r'] ?? '-';
    $stats['team_ranking'] = $rank ?: '-';
    $wl = $conn->query("SELECT SUM(wins) w, SUM(losses) l FROM teams")->fetch_assoc();
    $games = ($wl['w'] ?? 0) + ($wl['l'] ?? 0);
    $stats['win_rate'] = $games > 0 ? round(($wl['w'] / $games) * 100, 1) : 0;
    $stats['total_wins'] = (int)($wl['w'] ?? 0);
    $stats['total_losses'] = (int)($wl['l'] ?? 0);
}

$stats['pending_registrations'] = pendingRegistrationCount($conn);

jsonResponse([
    'status' => 'success',
    'stats' => $stats,
    'announcements' => fetchVisibleAnnouncements($conn, 'admin', 8, true)
]);

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('super_admin');

ensureActionRequestTable($conn);

$total = (int)$conn->query("SELECT COUNT(*) c FROM players")->fetch_assoc()['c'];
$active = (int)$conn->query("SELECT COUNT(*) c FROM players WHERE status='active'")->fetch_assoc()['c'];
$injured = (int)$conn->query("SELECT COUNT(*) c FROM players WHERE status='injured'")->fetch_assoc()['c'];
$rank = $conn->query("SELECT MIN(ranking) r FROM teams WHERE ranking>0")->fetch_assoc()['r'] ?? '-';
$wl = $conn->query("SELECT SUM(wins) w, SUM(losses) l FROM teams")->fetch_assoc();
$games = ($wl['w']??0)+($wl['l']??0);
$winRate = $games>0 ? round(($wl['w']/$games)*100,1) : 0;
$pendingReg = pendingRegistrationCount($conn);
$pendingDel = pendingAdminRequestCount($conn);

jsonResponse(['status'=>'success','stats'=>[
    'total_players'=>$total,'active_players'=>$active,'injured_players'=>$injured,
    'team_ranking'=>$rank,'win_rate'=>$winRate,'total_wins'=>$wl['w']??0,'total_losses'=>$wl['l']??0,
    'pending_registrations'=>$pendingReg,'pending_deletions'=>$pendingDel
]]);

<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('super_admin');

$ps=$conn->query("SELECT p.first_name,p.last_name,p.employee_id,p.status,ps.* FROM player_statistics ps JOIN players p ON ps.player_id=p.id")->fetch_all(MYSQLI_ASSOC);
$ts=$conn->query("SELECT *,wins+losses total_games FROM teams ORDER BY ranking")->fetch_all(MYSQLI_ASSOC);
$games=$conn->query("SELECT g.*,t1.name t1n,t2.name t2n FROM games g JOIN teams t1 ON g.team1_id=t1.id JOIN teams t2 ON g.team2_id=t2.id ORDER BY schedule_date DESC")->fetch_all(MYSQLI_ASSOC);
$wl=$conn->query("SELECT SUM(wins) w,SUM(losses) l FROM teams")->fetch_assoc();
$tot=($wl['w']??0)+($wl['l']??0);

jsonResponse(['status'=>'success',
    'player_stats'=>$ps,'team_stats'=>$ts,'games'=>$games,
    'overall'=>['total_wins'=>$wl['w']??0,'total_losses'=>$wl['l']??0,'win_rate'=>$tot>0?round(($wl['w']/$tot)*100,1):0]
]);

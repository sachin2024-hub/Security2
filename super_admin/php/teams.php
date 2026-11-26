<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
require_once __DIR__ . '/../../php/player_link.php';
requireRole('super_admin');
$action = getInput('action','list');

switch ($action) {
case 'list':
    $teams=$conn->query("SELECT t.*,(SELECT COUNT(*) FROM players WHERE team_id=t.id) player_count FROM teams t ORDER BY ranking")->fetch_all(MYSQLI_ASSOC) ?: [];
    list($teams, $total, $page, $pages, $perPage) = paginateArray($teams);
    jsonResponse(array_merge(['status'=>'success','teams'=>$teams], paginationMeta($total, $page, $pages, $perPage)));

case 'create':
    $n=getInput('name'); $c=getInput('coach'); $r=(int)getInput('ranking',0);
    $s=$conn->prepare("INSERT INTO teams (name,coach,ranking) VALUES (?,?,?)");
    $s->bind_param("ssi",$n,$c,$r); $s->execute();
    logAction($conn,currentUserId(),'create_team',$n,array('target'=>'Team '.$n));
    jsonResponse(['status'=>'success','message'=>'Team created.']);

case 'update':
    $id=(int)getInput('id'); $n=getInput('name'); $c=getInput('coach'); $r=(int)getInput('ranking');
    $before=$conn->query("SELECT name,coach,ranking FROM teams WHERE id=$id")->fetch_assoc();
    $s=$conn->prepare("UPDATE teams SET name=?,coach=?,ranking=? WHERE id=?");
    $s->bind_param("ssii",$n,$c,$r,$id); $s->execute();
    $changes=array();
    if ($before) {
        if ((string)($before['name'] ?? '') !== (string)$n) {
            $changes[] = "Team Name from '".($before['name'] ?? '')."' to '".$n."'";
        }
        if ((string)($before['coach'] ?? '') !== (string)$c) {
            $changes[] = "Coach from '".($before['coach'] ?? '')."' to '".$c."'";
        }
        if ((int)($before['ranking'] ?? 0) !== (int)$r) {
            $changes[] = "Ranking from '".(int)($before['ranking'] ?? 0)."' to '".$r."'";
        }
    }
    $target = teamLogTarget($conn, $id);
    $who = trim(roleDisplayName($_SESSION['role'] ?? 'super_admin') . ' ' . ($_SESSION['full_name'] ?? ''));
    if ($who === '' || $who === 'Super Administrator') {
        $actor = fetchLogActor($conn, currentUserId());
        $who = trim(roleDisplayName($actor['role']) . ' ' . $actor['full_name']);
    }
    $override = $changes
        ? ($who . ' changed ' . implode(', and changed ', $changes) . ($target !== '' ? (' for ' . $target) : '') . '.')
        : '';
    logAction($conn, currentUserId(), 'update_team', $changes ? implode('; ', $changes) : ("ID $id"), array(
        'module' => 'teams',
        'target' => $target,
        'target_id' => (string)$id,
        'target_name' => $target,
        'target_type' => 'team',
        'details_override' => $override
    ));
    jsonResponse(['status'=>'success','message'=>'Team updated.']);

case 'players':
    $id=(int)getInput('id');
    jsonResponse(['status'=>'success','players'=>$conn->query("SELECT * FROM players WHERE team_id=$id")->fetch_all(MYSQLI_ASSOC)]);

case 'assign_player':
    $tid=(int)getInput('team_id'); $pid=resolvePlayerId($conn,getInput('player_id'));
    if($pid<=0) jsonResponse(['status'=>'error','message'=>'Player not found.'],404);
    $jer=null; $jRaw=trim((string)getInput('jersey_number'));
    if($jRaw!==''){
        $jer=(int)$jRaw;
        if(!ctype_digit($jRaw)||$jer<1||$jer>99) jsonResponse(['status'=>'error','message'=>'Jersey number must be 1 to 99.'],422);
        if($conn->query("SELECT id FROM players WHERE team_id=$tid AND jersey_number=$jer AND id<>$pid LIMIT 1")->fetch_assoc()) jsonResponse(['status'=>'error','message'=>"Jersey #$jer is already taken in this team."],422);
    }
    $target=assignPlayerLogTarget($conn,$pid,$tid,'to');
    $conn->query("UPDATE players SET team_id=$tid WHERE id=$pid");
    if($jer!==null) $conn->query("UPDATE players SET jersey_number=$jer WHERE id=$pid");
    logAction($conn,currentUserId(),'assign_player',"ID $pid",array('target'=>$target));
    jsonResponse(['status'=>'success','message'=>'Player assigned.']);

case 'assignable':
    $rows=$conn->query("SELECT p.id,p.employee_id,p.first_name,p.last_name,p.position,p.jersey_number,p.team_id,t.name team_name FROM players p LEFT JOIN teams t ON t.id=p.team_id WHERE IFNULL(" . playerAccountStatusSql('p') . ",'active')<>'blocked' ORDER BY p.first_name,p.last_name")->fetch_all(MYSQLI_ASSOC) ?: [];
    jsonResponse(['status'=>'success','players'=>array_merge($rows,unlinkedPlayerUsers($conn))]);

case 'assign_players':
    $tid=(int)getInput('team_id');
    $list=json_decode((string)getInput('players'),true);
    if(!$tid||!is_array($list)||!$list) jsonResponse(['status'=>'error','message'=>'Select a team and at least one player.'],422);
    $positions=array('Setter','Outside Hitter','Middle Blocker','Opposite Hitter','Libero');
    $plan=[]; $usedJerseys=[];
    foreach($list as $row){
        $pid=resolvePlayerId($conn,$row['player_id']??'');
        if($pid<=0) jsonResponse(['status'=>'error','message'=>'A selected player was not found.'],404);
        $cur=$conn->query("SELECT first_name,last_name,jersey_number FROM players WHERE id=$pid")->fetch_assoc();
        $who=trim(($cur['first_name']??'').' '.($cur['last_name']??''));
        $pos=trim((string)($row['position']??''));
        if($pos!==''&&!in_array($pos,$positions,true)) jsonResponse(['status'=>'error','message'=>'Invalid position.'],422);
        $jRaw=trim((string)($row['jersey_number']??''));
        if($jRaw!==''){
            if(!ctype_digit($jRaw)||(int)$jRaw<1||(int)$jRaw>99) jsonResponse(['status'=>'error','message'=>'Jersey number must be 1 to 99.'],422);
            $jer=(int)$jRaw;
        } else { $jer=(int)($cur['jersey_number']??0)?:null; }
        if($jer!==null){
            if(isset($usedJerseys[$jer])) jsonResponse(['status'=>'error','message'=>"Jersey #$jer is used twice in your selection."],422);
            if($conn->query("SELECT id FROM players WHERE team_id=$tid AND jersey_number=$jer AND id<>$pid LIMIT 1")->fetch_assoc()) jsonResponse(['status'=>'error','message'=>"Jersey #$jer is already taken in this team. Enter a different number for $who."],422);
            $usedJerseys[$jer]=true;
        }
        $plan[]=[$pid,$jer,$pos];
    }
    foreach($plan as $item){
        list($pid,$jer,$pos)=$item;
        $target=assignPlayerLogTarget($conn,$pid,$tid,'to');
        $conn->query("UPDATE players SET team_id=$tid WHERE id=$pid");
        if($jer!==null) $conn->query("UPDATE players SET jersey_number=$jer WHERE id=$pid");
        if($pos!=='') $conn->query("UPDATE players SET position='".$conn->real_escape_string($pos)."' WHERE id=$pid");
        logAction($conn,currentUserId(),'assign_player',"ID $pid",array('target'=>$target));
    }
    jsonResponse(['status'=>'success','message'=>count($plan).' player'.(count($plan)===1?'':'s').' saved to the team.']);

case 'set_jersey':
    $pid=(int)getInput('player_id'); $jRaw=trim((string)getInput('jersey_number')); $jer=(int)$jRaw;
    if(!ctype_digit($jRaw)||$jer<1||$jer>99) jsonResponse(['status'=>'error','message'=>'Jersey number must be 1 to 99.'],422);
    $cur=$conn->query("SELECT team_id FROM players WHERE id=$pid")->fetch_assoc();
    if(!$cur) jsonResponse(['status'=>'error','message'=>'Player not found.'],404);
    $tid=(int)($cur['team_id']??0);
    if($tid && $conn->query("SELECT id FROM players WHERE team_id=$tid AND jersey_number=$jer AND id<>$pid LIMIT 1")->fetch_assoc()) jsonResponse(['status'=>'error','message'=>"Jersey #$jer is already taken in this team."],422);
    $conn->query("UPDATE players SET jersey_number=$jer WHERE id=$pid");
    logAction($conn,currentUserId(),'update_player',"ID $pid");
    jsonResponse(['status'=>'success','message'=>"Jersey #$jer assigned."]);

case 'remove_player':
    $pid=(int)getInput('player_id');
    $cur=$conn->query("SELECT team_id FROM players WHERE id=$pid")->fetch_assoc();
    $target=assignPlayerLogTarget($conn,$pid,(int)($cur['team_id']??0),'from');
    $conn->query("UPDATE players SET team_id=NULL WHERE id=$pid");
    logAction($conn,currentUserId(),'remove_player',"ID $pid",array('target'=>$target));
    jsonResponse(['status'=>'success','message'=>'Player removed from team.']);

case 'performance':
    $id=(int)getInput('id');
    $t=$conn->query("SELECT * FROM teams WHERE id=$id")->fetch_assoc();
    $tot=($t['wins']??0)+($t['losses']??0);
    $t['win_rate']=$tot>0?round(($t['wins']/$tot)*100,1):0;
    $t['players']=$conn->query("SELECT first_name,last_name,position,jersey_number,status FROM players WHERE team_id=$id")->fetch_all(MYSQLI_ASSOC);
    jsonResponse(['status'=>'success','performance'=>$t]);

case 'unassigned':
    $rows=$conn->query("SELECT id,employee_id,first_name,last_name,position FROM players WHERE team_id IS NULL OR team_id=0")->fetch_all(MYSQLI_ASSOC) ?: [];
    jsonResponse(['status'=>'success','players'=>array_merge($rows,unlinkedPlayerUsers($conn))]);

default: jsonResponse(['status'=>'error','message'=>'Invalid action.'],400);
}

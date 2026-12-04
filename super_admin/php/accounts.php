<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
require_once __DIR__ . '/../../php/mailer.php';
requireRole('super_admin');
$action = getInput('action','list');

switch ($action) {
case 'list':
    ensureSaHandoverSupport($conn);
    repairFormerSuperAdminAccounts($conn);
    revertPrematureFormerAdminUnblock($conn);
    autoAcceptPendingAdministratorRequests($conn);
    ensureActionRequestTable($conn);
    $search=getInput('search'); $role=getInput('role'); $status=getInput('status');
    $me=currentUserId();
    $sql="SELECT id_number,employee_id,first_name,last_name,email,username,phone,role,account_status,registration_status,approval_status,privileges,designated_super_admin,former_super_admin,created_at FROM users WHERE 1=1 AND deleted_at IS NULL AND IFNULL(approval_status,'approved')='approved' AND (IFNULL(registration_status,'complete')='complete' OR role='super_admin' OR role='admin' OR IFNULL(designated_super_admin,0)=1 OR IFNULL(former_super_admin,0)=1)";
    $p=[]; $t='';
    if(hasUserKey($me)){ $sql.=" AND id_number<>?"; $p[]=$me; $t.='s'; }
    if($search){ $l="%$search%"; $sql.=" AND (id_number LIKE ? OR employee_id LIKE ? OR username LIKE ? OR first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)"; array_push($p,$l,$l,$l,$l,$l,$l); $t.='ssssss'; }
    if($role==='user'){ $sql.=" AND (role='user' OR role IS NULL OR role='')"; }
    elseif($role){ $sql.=" AND role=?"; $p[]=$role; $t.='s'; }
    // pending_block / pending_unblock filtered in PHP after enrichment
    if(in_array($status, ['active','blocked','inactive'], true)){ $sql.=" AND IFNULL(account_status,'active')=?"; $p[]=$status; $t.='s'; }
    $sql.=" ORDER BY created_at DESC";
    $st=$conn->prepare($sql);
    if(!$st) jsonResponse(['status'=>'error','message'=>'Could not load accounts.'],500);
    if($p) $st->bind_param($t,...$p);
    $st->execute();
    $accounts=$st->get_result()->fetch_all(MYSQLI_ASSOC);
    $pendingDetails = pendingAccountRequestDetails($conn);
    foreach($accounts as &$a){
        $a=normalizeUserRow($a);
        $a['employee_id']=userDisplayId($a);
        $a['designated_super_admin']=(int)($a['designated_super_admin']??0);
        $a['former_super_admin']=(int)($a['former_super_admin']??0);
        $aid = accountIdFromRow($a);
        $details = $pendingDetails[$aid] ?? [];
        $a['pending_requests'] = array_keys($details);
        $a['pending_details'] = $details;
        $a['pending_block'] = $details['block'] ?? null;
        $a['pending_unblock'] = $details['unblock'] ?? null;
        $a['pending_delete'] = $details['delete'] ?? null;
    }
    unset($a);
    // User accounts created by Super Admin wait in pending_registrations until approved:
    // show them here as Inactive (view only) until they are approved / log in.
    $wantsPendingUsers = ($role === '' || $role === 'user') && ($status === '' || $status === 'inactive');
    if ($wantsPendingUsers) {
        ensurePendingRegistrationsTable($conn);
        $pq = @$conn->query("SELECT id_number, first_name, last_name, email, username, created_at FROM pending_registrations WHERE status='pending' AND IFNULL(role,'user')='user' AND created_by IS NOT NULL ORDER BY created_at DESC");
        if ($pq) {
            while ($pr = $pq->fetch_assoc()) {
                if ($search) {
                    $hay = strtolower(implode(' ', [$pr['id_number'], $pr['username'], $pr['first_name'], $pr['last_name'], $pr['email']]));
                    if (strpos($hay, strtolower($search)) === false) continue;
                }
                $accounts[] = [
                    'id_number' => $pr['id_number'],
                    'employee_id' => $pr['id_number'],
                    'first_name' => $pr['first_name'],
                    'last_name' => $pr['last_name'],
                    'email' => $pr['email'],
                    'username' => $pr['username'],
                    'role' => 'user',
                    'account_status' => 'inactive',
                    'registration_status' => 'pending',
                    'approval_status' => 'pending',
                    'designated_super_admin' => 0,
                    'former_super_admin' => 0,
                    'created_at' => $pr['created_at'],
                    'pending_requests' => [],
                    'pending_details' => [],
                    'pending_registration' => 1,
                ];
            }
        }
    }
    $statusKey = strtolower(trim((string)$status));
    if (in_array($statusKey, ['pending_block', 'pending_unblock', 'pending_delete'], true)) {
        $accounts = array_values(array_filter($accounts, function ($a) use ($statusKey) {
            $pending = $a['pending_requests'] ?? [];
            if ($statusKey === 'pending_block') return in_array('block', $pending, true);
            if ($statusKey === 'pending_unblock') return in_array('unblock', $pending, true);
            return in_array('delete', $pending, true);
        }));
    } elseif ($statusKey === 'active') {
        $accounts = array_values(array_filter($accounts, function ($a) {
            $pending = $a['pending_requests'] ?? [];
            return !in_array('block', $pending, true) && !in_array('delete', $pending, true);
        }));
    } elseif ($statusKey === 'blocked') {
        $accounts = array_values(array_filter($accounts, function ($a) {
            $pending = $a['pending_requests'] ?? [];
            return !in_array('unblock', $pending, true) && !in_array('delete', $pending, true);
        }));
    }
    $pendingBlockCount = 0;
    foreach ($pendingDetails as $byKind) {
        if (isset($byKind['block'])) $pendingBlockCount++;
    }
    list($accounts, $total, $page, $pages, $perPage) = paginateArray($accounts);
    jsonResponse(array_merge([
        'status'=>'success',
        'accounts'=>$accounts,
        'pending_block_count'=>$pendingBlockCount
    ], paginationMeta($total, $page, $pages, $perPage)));

case 'get':
    $id=requestAccountId();
    $row=fetchCompleteTarget($conn,'account',$id);
    if(!$row) jsonResponse(['status'=>'error','message'=>'Account not found.'],404);
    $row['employee_id']=userDisplayId($row);
    $meta=accountViewMeta($conn,$row);
    $row['last_login']=$meta['last_login'];
    $row['created_by_label']=$meta['created_by_label'];
    jsonResponse(['status'=>'success','account'=>$row]);

case 'create':
    jsonResponse(['status'=>'error','message'=>'New accounts must be created from Create Account and approved in User Registration first.'],400);

case 'verify_password':
    requireCurrentUserPassword($conn);
    jsonResponse(['status'=>'success','message'=>'Password confirmed.']);

case 'update':
    requireCurrentUserPassword($conn);
    $id=requestAccountId();
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    $curSt=$conn->prepare("SELECT role, designated_super_admin, account_status, privileges FROM users WHERE id_number=? LIMIT 1");
    if(!$curSt) jsonResponse(['status'=>'error','message'=>'Could not load account.'],500);
    $curSt->bind_param('s', $id);
    $curSt->execute();
    $cur=$curSt->get_result()->fetch_assoc();
    $curSt->close();
    if(!$cur) jsonResponse(['status'=>'error','message'=>'Account not found.'],404);
    if(accountProfileIncomplete($conn,$id)) jsonResponse(['status'=>'error','message'=>PROFILE_INCOMPLETE_MESSAGE],403);
    if(!canUpdateAccountInfo('super_admin', $cur['role']?:'user')) jsonResponse(['status'=>'error','message'=>'You cannot update this account.'],403);
    if(($cur['account_status'] ?? '') === 'blocked') jsonResponse(['status'=>'error','message'=>'This account is blocked. Unblock it before editing.'],403);
    $requestedRole=getInput('role');
    $handover=false;
    if($requestedRole==='super_admin' && $id!==currentUserId() && ($cur['role']??'')!=='super_admin'){
        if(superAdminSuccessorExists($conn,$id)){
            jsonResponse(['status'=>'error','message'=>superAdminCreateBlockedMessage()]);
        }
        $_POST['role']='super_admin';
        $handover=true;
    }
    $mailBefore=accountMailSnapshot($conn,$id);
    $saved=saveAccountProfile($conn,$id,true);
    if($saved!==true) jsonResponse(['status'=>'error','message'=>$saved],400);
    if($handover){
        $des=designateSuperAdminSuccessor($conn,$id,currentUserId());
        if($des!==true) jsonResponse(['status'=>'error','message'=>$des],400);
        logAction($conn,currentUserId(),'update_account',"ID $id designated Super Admin");
        $mailAfter=accountMailSnapshot($conn,$id);
        sendAccountChangeEmail($mailAfter,'updated','',accountMailChangedFields($mailBefore,$mailAfter),array($mailBefore['email']??''),$mailBefore);
        jsonResponse(['status'=>'success','message'=>'This account is Super Administrator now. They stay Inactive until they log in. Your account is auto-blocked when you log out after they have logged in.']);
    }
    if($requestedRole!=='super_admin'){
        clearSuperAdminSuccessor($conn,$id);
    }
    if($requestedRole==='admin'){
        // Update Account only shows the default privileges; extras are managed in Manage Privileges.
        // Keep whatever extras the Administrator already has and make sure the defaults are present.
        $keep=(($cur['role']??'')==='admin') ? parsePrivilegeList($cur['privileges']??'') : [];
        $keys=array_values(array_unique(array_merge(defaultAdminPrivileges(), array_intersect($keep, allPrivilegeKeys()))));
        saveUserPrivilegesColumn($conn,$id,$keys);
    }elseif($requestedRole==='user'){
        $clr=$conn->prepare("UPDATE users SET privileges=NULL WHERE id_number=?");
        if($clr){ $clr->bind_param('s',$id); $clr->execute(); $clr->close(); }
    }
    logAction($conn,currentUserId(),'update_account',"ID $id");
    $mailAfter=accountMailSnapshot($conn,$id);
    sendAccountChangeEmail($mailAfter,'updated','',accountMailChangedFields($mailBefore,$mailAfter),array($mailBefore['email']??''),$mailBefore);
    jsonResponse(['status'=>'success','message'=>'Account information updated.']);

case 'privileges':
    $id=requestAccountId(); $priv=getInput('privileges');
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    if(accountIsBlocked($conn,$id)) jsonResponse(['status'=>'error','message'=>'This account is blocked. Unblock it before changing privileges.'],403);
    if(accountProfileIncomplete($conn,$id)) jsonResponse(['status'=>'error','message'=>PROFILE_INCOMPLETE_MESSAGE],403);
    $priv=implode(',',array_values(array_unique(array_merge(defaultAdminPrivileges(),array_intersect(parsePrivilegeList($priv),allPrivilegeKeys())))));
    $limit=extraPrivilegeLimitMessage($priv);
    if($limit!=='') jsonResponse(['status'=>'error','message'=>$limit],400);
    $conflict=singleHolderPrivilegeConflict($conn,$priv,$id);
    if($conflict!=='') jsonResponse(['status'=>'error','message'=>$conflict],400);
    $st=$conn->prepare("UPDATE users SET privileges=? WHERE id_number=?");
    if(!$st) jsonResponse(['status'=>'error','message'=>'Could not update privileges.'],500);
    $st->bind_param("ss",$priv,$id); $st->execute(); $st->close();
    logAction($conn,currentUserId(),'update_privileges',"ID $id");
    sendAccountChangeEmail(accountMailSnapshot($conn,$id),'privileges');
    jsonResponse(['status'=>'success','message'=>'Privileges updated.']);

case 'revoke_privileges':
    $id=requestAccountId();
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    if(accountIsBlocked($conn,$id)) jsonResponse(['status'=>'error','message'=>'This account is blocked. Unblock it before changing privileges.'],403);
    if(accountProfileIncomplete($conn,$id)) jsonResponse(['status'=>'error','message'=>PROFILE_INCOMPLETE_MESSAGE],403);
    $st=$conn->prepare("UPDATE users SET privileges=NULL WHERE id_number=?");
    if($st){ $st->bind_param('s',$id); $st->execute(); $st->close(); }
    logAction($conn,currentUserId(),'revoke_privileges',"ID $id");
    sendAccountChangeEmail(accountMailSnapshot($conn,$id),'privileges');
    jsonResponse(['status'=>'success','message'=>'Privileges revoked.']);

case 'block':
    requireCurrentUserPassword($conn);
    $id=requestAccountId();
    if($id===currentUserId()) jsonResponse(['status'=>'error','message'=>'Cannot block yourself.'],400);
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    if(accountProfileIncomplete($conn,$id)) jsonResponse(['status'=>'error','message'=>PROFILE_INCOMPLETE_MESSAGE],403);
    $reason=requireActionReason();
    $before=fetchLogActor($conn, $id);
    $target=accountLogTarget($conn, $id);
    $st=$conn->prepare("UPDATE users SET account_status='blocked' WHERE id_number=?");
    if(!$st) jsonResponse(['status'=>'error','message'=>'Could not block this account.'],500);
    $st->bind_param('s',$id); $st->execute(); $st->close();
    $prevRole=roleDisplayName($before['role'] ?? 'user');
    logAction($conn,currentUserId(),'block_account',"ID $id — Reason: $reason", array(
        'module' => 'accounts',
        'target' => $target,
        'target_id' => (string)$id,
        'target_name' => $before['full_name'] ?: $target,
        'target_type' => 'account',
        'details_override' => trim(roleDisplayName($_SESSION['role'] ?? 'super_admin').' '.($_SESSION['full_name'] ?? '').' blocked '.$target.' (role: '.$prevRole.'). Reason: '.$reason.'.')
    ));
    sendAccountChangeEmail(accountMailSnapshot($conn,$id),'blocked',$reason);
    jsonResponse(['status'=>'success','message'=>'Account blocked.']);

case 'unblock':
    requireCurrentUserPassword($conn);
    $id=requestAccountId();
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    $rowSt=$conn->prepare("SELECT account_status, role, IFNULL(former_super_admin,0) AS former_super_admin, first_name, middle_name, last_name, suffix, id_number, employee_id FROM users WHERE id_number=? LIMIT 1");
    if(!$rowSt) jsonResponse(['status'=>'error','message'=>'Could not load account.'],500);
    $rowSt->bind_param('s',$id);
    $rowSt->execute();
    $row=$rowSt->get_result()->fetch_assoc();
    $rowSt->close();
    if(!$row) jsonResponse(['status'=>'error','message'=>'Account not found.'],404);
    if(($row['account_status']??'')==='inactive'){
        jsonResponse(['status'=>'error','message'=>'This Super Admin is already unblocked. Status is Inactive until they log in.'],400);
    }
    $wasSa=(($row['role']??'')==='super_admin') || ((int)($row['former_super_admin']??0)===1);
    // Any blocked account can be restored as Super Admin / Admin / User.
    $isFormerSa=$wasSa || getInput('restore_role')!=='';
    $reason=requireActionReason();
    $mailBefore=accountMailSnapshot($conn,$id);
    $prevRoleKey=$row['role'] ?? 'user';
    $prevRoleLabel=roleDisplayName($prevRoleKey);
    $target=accountLogTarget($conn, $id);
    if($isFormerSa){
        $restoreRole=getInput('restore_role');
        if(!in_array($restoreRole, ['super_admin','admin','user'], true)){
            jsonResponse(['status'=>'error','message'=>'Select Super Administrator, Administrator, or User.'],400);
        }
        $active='inactive'; // stays Inactive until the account actually logs in
        $zero=0;
        $one=1;
        $formerKeep=$wasSa?1:0;
        $formerClear=0;
        $newRoleLabel=roleDisplayName($restoreRole);
        if($restoreRole==='super_admin'){
            if(superAdminSuccessorExists($conn, $id)){
                jsonResponse(['status'=>'error','message'=>superAdminCreateBlockedMessage()],400);
            }
            @$conn->query("UPDATE users SET designated_super_admin=0");
            $saRole='super_admin';
            $inactive='inactive';
            $priv=implode(',', allPrivilegeKeys());
            $up=$conn->prepare("UPDATE users SET account_status=?, role=?, designated_super_admin=?, former_super_admin=?, privileges=? WHERE id_number=?");
            if(!$up) jsonResponse(['status'=>'error','message'=>'Could not restore this Super Administrator account.'],500);
            $up->bind_param('ssiiss', $inactive, $saRole, $one, $formerClear, $priv, $id);
            if(!$up->execute()){
                $up->close();
                jsonResponse(['status'=>'error','message'=>'Could not restore this account as Super Administrator.'],500);
            }
            $up->close();
            logAction($conn,currentUserId(),'unblock_account',"ID $id restored as Super Administrator — Reason: $reason", array(
                'module' => 'accounts',
                'target' => $target,
                'target_id' => (string)$id,
                'target_type' => 'account',
                'details_override' => trim(roleDisplayName($_SESSION['role'] ?? 'super_admin').' '.($_SESSION['full_name'] ?? '').' unblocked '.$target.'. Previous role: '.$prevRoleLabel.'. New role: '.$newRoleLabel.'. Reason: '.$reason.'.')
            ));
            sendAccountChangeEmail(accountMailSnapshot($conn,$id),'unblocked',$reason,array(),array(),$mailBefore);
            jsonResponse([
                'status'=>'success',
                'message'=>'Account restored as Super Administrator with full privileges. They take over when they log in.',
                'role'=>'super_admin',
                'can_create_super_admin'=>false
            ]);
        }
        if($restoreRole==='admin'){
            $adminRole='admin';
            $privRaw=getInput('privileges');
            $privKeys=array_values(array_intersect(parsePrivilegeList($privRaw), allPrivilegeKeys()));
            foreach(defaultAdminPrivileges() as $always){
                if(!in_array($always, $privKeys, true)) $privKeys[]=$always;
            }
            $limit=extraPrivilegeLimitMessage($privKeys);
            if($limit!=='') jsonResponse(['status'=>'error','message'=>$limit],400);
            $priv=implode(',', $privKeys);
            $up=$conn->prepare("UPDATE users SET account_status=?, role=?, designated_super_admin=?, former_super_admin=?, privileges=? WHERE id_number=?");
            if(!$up) jsonResponse(['status'=>'error','message'=>'Could not unblock this account.'],500);
            $up->bind_param('ssiiss', $active, $adminRole, $zero, $formerKeep, $priv, $id);
            if(!$up->execute()){
                $up->close();
                jsonResponse(['status'=>'error','message'=>'Could not unblock this account as Administrator.'],500);
            }
            $up->close();
            logAction($conn,currentUserId(),'unblock_account',"ID $id restored as Administrator — Reason: $reason", array(
                'module' => 'accounts',
                'target' => $target,
                'target_id' => (string)$id,
                'target_type' => 'account',
                'details_override' => trim(roleDisplayName($_SESSION['role'] ?? 'super_admin').' '.($_SESSION['full_name'] ?? '').' unblocked '.$target.'. Previous role: '.$prevRoleLabel.'. New role: '.$newRoleLabel.'. Reason: '.$reason.'.')
            ));
            sendAccountChangeEmail(accountMailSnapshot($conn,$id),'unblocked',$reason,array(),array(),$mailBefore);
            jsonResponse([
                'status'=>'success',
                'message'=>'Account unblocked as Administrator with the selected privileges.',
                'open_privileges'=>$id,
                'role'=>'admin',
                'can_create_super_admin'=>!superAdminSuccessorExists($conn)
            ]);
        }
        $userRole='user';
        $emptyPriv='';
        $up=$conn->prepare("UPDATE users SET account_status=?, role=?, designated_super_admin=?, former_super_admin=?, privileges=? WHERE id_number=?");
        if(!$up) jsonResponse(['status'=>'error','message'=>'Could not unblock this account.'],500);
        $up->bind_param('ssiiss', $active, $userRole, $zero, $formerClear, $emptyPriv, $id);
        if(!$up->execute()){
            $up->close();
            jsonResponse(['status'=>'error','message'=>'Could not unblock this account as User.'],500);
        }
        $up->close();
        logAction($conn,currentUserId(),'unblock_account',"ID $id restored as User — Reason: $reason", array(
            'module' => 'accounts',
            'target' => $target,
            'target_id' => (string)$id,
            'target_type' => 'account',
            'details_override' => trim(roleDisplayName($_SESSION['role'] ?? 'super_admin').' '.($_SESSION['full_name'] ?? '').' unblocked '.$target.'. Previous role: '.$prevRoleLabel.'. New role: User. Reason: '.$reason.'.')
        ));
        sendAccountChangeEmail(accountMailSnapshot($conn,$id),'unblocked',$reason,array(),array(),$mailBefore);
        jsonResponse([
            'status'=>'success',
            'message'=>'Account unblocked as a User with normal user access only.',
            'role'=>'user',
            'can_create_super_admin'=>!superAdminSuccessorExists($conn)
        ]);
    }
    $st=$conn->prepare("UPDATE users SET account_status='inactive' WHERE id_number=?");
    if(!$st) jsonResponse(['status'=>'error','message'=>'Could not unblock this account.'],500);
    $st->bind_param('s',$id); $st->execute(); $st->close();
    logAction($conn,currentUserId(),'unblock_account',"ID $id — Reason: $reason", array(
        'module' => 'accounts',
        'target' => $target,
        'target_id' => (string)$id,
        'target_type' => 'account',
        'details_override' => trim(roleDisplayName($_SESSION['role'] ?? 'super_admin').' '.($_SESSION['full_name'] ?? '').' unblocked '.$target.' (role: '.$prevRoleLabel.'). Reason: '.$reason.'.')
    ));
    sendAccountChangeEmail(accountMailSnapshot($conn,$id),'unblocked',$reason);
    jsonResponse(['status'=>'success','message'=>'Account unblocked.']);

case 'delete':
    requireCurrentUserPassword($conn);
    ensureActionRequestTable($conn);
    $id=requestAccountId();
    if($id===currentUserId()) jsonResponse(['status'=>'error','message'=>'Cannot delete yourself.'],400);
    if(!hasUserKey($id)) jsonResponse(['status'=>'error','message'=>'Invalid account.'],400);
    if(accountProfileIncomplete($conn,$id)) jsonResponse(['status'=>'error','message'=>PROFILE_INCOMPLETE_MESSAGE],403);
    if (hasPendingAccountRequest($conn, $id)) {
        jsonResponse(['status'=>'error','message'=>'This account already has a pending request.'], 409);
    }
    $reason=requireActionReason();
    $target=accountLogTarget($conn,$id);
    $mailSnap=accountMailSnapshot($conn,$id);
    $deleted=softDeleteAccount($conn,$id,currentUserId());
    if($deleted!==true) jsonResponse(['status'=>'error','message'=>'Could not delete account: '.$deleted],500);
    logAction($conn,currentUserId(),'delete_account',"Delete Approved — ID $id — Reason: $reason",array(
        'module'=>'accounts',
        'target'=>$target,
        'target_id'=>(string)$id,
        'target_name'=>$target,
        'target_type'=>'account'
    ));
    sendAccountChangeEmail($mailSnap,'deleted',$reason);
    jsonResponse(['status'=>'success','message'=>'Account permanently deleted.']);

default: jsonResponse(['status'=>'error','message'=>'Invalid action.'],400);
}

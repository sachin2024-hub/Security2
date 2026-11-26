<?php
require_once __DIR__ . '/../../php/auth.php';
require_once __DIR__ . '/../../php/db.php';
requireRole('super_admin');
$action = getInput('action','get');

switch ($action) {
case 'get':
    jsonResponse(['status'=>'success',
        'roles'=>$conn->query("SELECT * FROM roles ORDER BY id")->fetch_all(MYSQLI_ASSOC),
        'privileges'=>$conn->query("SELECT p.*,r.name role_name FROM privileges p JOIN roles r ON p.role_id=r.id")->fetch_all(MYSQLI_ASSOC),
        'settings'=>$conn->query("SELECT * FROM system_settings")->fetch_all(MYSQLI_ASSOC)
    ]);
case 'add_role':
    $n=getInput('name'); $d=getInput('description');
    $s=$conn->prepare("INSERT INTO roles (name,description) VALUES (?,?)"); $s->bind_param("ss",$n,$d); $s->execute();
    logAction($conn,currentUserId(),'add_role',$n,array('target'=>$n));
    jsonResponse(['status'=>'success','message'=>'Role added.']);
case 'update_role':
    $id=(int)getInput('id'); $n=getInput('name'); $d=getInput('description');
    $s=$conn->prepare("UPDATE roles SET name=?,description=? WHERE id=?"); $s->bind_param("ssi",$n,$d,$id); $s->execute();
    logAction($conn,currentUserId(),'update_role',$n,array('target'=>$n));
    jsonResponse(['status'=>'success','message'=>'Role updated.']);
case 'delete_role':
    $id=(int)getInput('id');
    if($id<=3) jsonResponse(['status'=>'error','message'=>'Cannot delete default roles.'],400);
    $roleRow=$conn->query("SELECT name FROM roles WHERE id=$id")->fetch_assoc();
    $roleName=$roleRow['name']??('Role ID '.$id);
    $conn->query("DELETE FROM privileges WHERE role_id=$id"); $conn->query("DELETE FROM roles WHERE id=$id");
    logAction($conn,currentUserId(),'delete_role',$roleName,array('target'=>$roleName));
    jsonResponse(['status'=>'success','message'=>'Role deleted.']);
case 'add_privilege':
    $rid=(int)getInput('role_id'); $k=getInput('privilege_key');
    $s=$conn->prepare("INSERT INTO privileges (role_id,privilege_key) VALUES (?,?)"); $s->bind_param("is",$rid,$k); $s->execute();
    logAction($conn,currentUserId(),'update_privileges',$k,array('target'=>$k));
    jsonResponse(['status'=>'success','message'=>'Privilege added.']);
case 'remove_privilege':
    $pid=(int)getInput('id');
    $privRow=$conn->query("SELECT privilege_key FROM privileges WHERE id=$pid")->fetch_assoc();
    $privName=$privRow['privilege_key']??('Privilege ID '.$pid);
    $conn->query("DELETE FROM privileges WHERE id=$pid");
    logAction($conn,currentUserId(),'revoke_privileges',$privName,array('target'=>$privName));
    jsonResponse(['status'=>'success','message'=>'Privilege removed.']);
case 'update_setting':
    $k=getInput('setting_key'); $v=getInput('setting_value');
    $s=$conn->prepare("INSERT INTO system_settings (setting_key,setting_value) VALUES (?,?) ON DUPLICATE KEY UPDATE setting_value=?");
    $s->bind_param("sss",$k,$v,$v); $s->execute();
    logAction($conn,currentUserId(),'update_setting',$k,array('target'=>$k));
    jsonResponse(['status'=>'success','message'=>'Setting saved.']);
default: jsonResponse(['status'=>'error','message'=>'Invalid action.'],400);
}

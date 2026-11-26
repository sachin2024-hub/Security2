<?php
require_once __DIR__ . '/../../php/auth.php';
requireRole('super_admin');
if (currentMustChangePassword($conn)) {
    jsonResponse(['status' => 'need_password', 'redirect' => '../../html/force-change-password.html']);
}
if (currentNeedsProfile($conn)) {
    jsonResponse(['status' => 'need_profile', 'redirect' => '../../html/complete-profile.html']);
}
if (currentNeedsQuestions($conn)) {
    jsonResponse(['status' => 'need_questions', 'redirect' => '../../html/question.html?setup=1']);
}
jsonResponse(['status'=>'success','user'=>[
    'id'=>$_SESSION['user_id'],'username'=>$_SESSION['username'],
    'full_name'=>$_SESSION['full_name']??$_SESSION['username'],'role'=>$_SESSION['role'],
    'can_create_super_admin'=>!superAdminSuccessorExists($conn)
]]);

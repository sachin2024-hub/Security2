<?php
/**
 * Append-only audit helpers exposed to authenticated panels.
 * Used for module-open events (not trusted for actor identity — session is source of truth).
 */
require_once __DIR__ . '/auth.php';
requireLogin();

header('Content-Type: application/json');

$action = trim((string)($_POST['action'] ?? $_GET['action'] ?? ''));

if ($action === 'open_module') {
    $module = trim((string)($_POST['module'] ?? $_GET['module'] ?? ''));
    $ok = logModuleOpen($conn, $module);
    jsonResponse(array(
        'status' => 'success',
        'logged' => $ok ? 1 : 0
    ));
}

if ($action === 'view_record') {
    $type = strtolower(trim((string)($_POST['type'] ?? $_GET['type'] ?? '')));
    $id = trim((string)($_POST['id'] ?? $_GET['id'] ?? ''));
    $name = trim((string)($_POST['name'] ?? $_GET['name'] ?? ''));
    $allowedTypes = array('account', 'player', 'team', 'request', 'announcement', 'registration');
    if (!in_array($type, $allowedTypes, true) || $id === '') {
        jsonResponse(array('status' => 'error', 'message' => 'Invalid record.'), 400);
    }
    $moduleMap = array(
        'account' => 'accounts',
        'player' => 'players',
        'team' => 'teams',
        'request' => 'delete-requests',
        'announcement' => 'announcements',
        'registration' => 'registrations'
    );
    // Record views are no longer audited (not a data/state change).
    jsonResponse(array('status' => 'success', 'logged' => 0));
    $label = $name !== '' ? $name : (ucfirst($type) . ' ' . $id);
    $viewKey = 'audit_view_rec_' . $type . '_' . $id;
    $last = (int)($_SESSION[$viewKey] ?? 0);
    if (time() - $last < 90) {
        jsonResponse(array('status' => 'success', 'logged' => 0));
    }
    $_SESSION[$viewKey] = time();
    logAction($conn, currentUserId(), 'view_record', $label, array(
        'module' => $moduleMap[$type],
        'target' => $label,
        'target_id' => $id,
        'target_name' => $label,
        'target_type' => $type
    ));
    jsonResponse(array('status' => 'success', 'logged' => 1));
}

jsonResponse(array('status' => 'error', 'message' => 'Unknown action.'), 400);

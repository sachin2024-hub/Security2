<?php
date_default_timezone_set('Asia/Manila');
ensureLoginLogsTable($conn);
closeStaleLoginSessions($conn);
touchLoginSession($conn);
ensureActivityLogsTable($conn);

$action = trim((string)getInput('action', 'list'));
$viewer = $_SESSION['role'] ?? 'user';

if (!function_exists('logsBindParams')) {
    function logsBindParams($stmt, $types, &$params) {
        if ($types === '' || !$stmt) {
            return;
        }
        $bind = array($types);
        foreach ($params as $key => $value) {
            $bind[] = &$params[$key];
        }
        call_user_func_array(array($stmt, 'bind_param'), $bind);
    }
}

if (!function_exists('auditActionMatchesFilter')) {
    function auditActionMatchesFilter($actionKey, $filter) {
        $filter = strtolower(trim((string)$filter));
        if ($filter === '' || $filter === 'all') {
            return true;
        }
        $key = strtolower(trim((string)$actionKey));
        $groups = array(
            'login' => array('login'),
            'logout' => array('logout'),
            'failed_login' => array('failed_login'),
            'open_module' => array('open_module'),
            'view' => array('view_record', 'view_log_details'),
            'create' => array('create_account', 'create_team', 'create_announcement', 'add_player', 'add_role', 'schedule_game'),
            'update' => array('update_account', 'update_information', 'update_player', 'update_team', 'edit_announcement', 'update_privileges', 'update_statistics', 'update_setting', 'update_role', 'update_score', 'change_role', 'change_password', 'reset_password', 'update_security_questions'),
            'approve' => array('approve_registration', 'approve_delete', 'approve_block', 'approve_unblock'),
            'reject' => array('reject_registration', 'reject_request'),
            'block' => array('block_account', 'block_user', 'request_block', 'approve_block'),
            'unblock' => array('unblock_account', 'unblock_user', 'request_unblock', 'approve_unblock'),
            'delete' => array('delete_account', 'delete_player', 'delete_team', 'delete_announcement', 'delete_role', 'request_delete', 'approve_delete', 'cancel_game')
        );
        if (isset($groups[$filter])) {
            return in_array($key, $groups[$filter], true);
        }
        return $key === $filter || strpos($key, $filter) !== false;
    }
}

if (!function_exists('formatAuditLogRow')) {
    function formatAuditLogRow($conn, $row) {
        $actorRole = $row['role'] ?? '';
        $actorName = $row['full_name'] ?? '';
        $idn = $row['id_number'] ?? '';
        if ($actorName === '' || $idn === '' || $actorRole === '') {
            $actor = fetchLogActor($conn, $row['user_id'] ?? '');
            if ($actorName === '') {
                $actorName = $actor['full_name'];
            }
            if ($idn === '') {
                $idn = $actor['id_number'];
            }
            if ($actorRole === '') {
                $actorRole = $actor['role'];
            }
        }
        $target = trim((string)($row['target'] ?? ''));
        $details = trim((string)($row['details'] ?? ''));
        $looksComplete = (bool)preg_match('/^(Super Administrator|Administrator|User|A user|Unknown User)\b.+\.$/', $details);
        if ($details === '' || !$looksComplete) {
            if ($target === '') {
                $target = inferLogTarget($conn, $row['action'] ?? '', $details);
            }
            $details = buildActivitySentence($actorRole, $actorName, $row['action'] ?? '', $target, $details);
        }
        $module = trim((string)($row['module'] ?? ''));
        if ($module === '') {
            $module = moduleDisplayName(inferModuleFromAction($row['action'] ?? ''));
        }
        $device = trim((string)($row['device'] ?? ''));
        $browser = trim((string)($row['browser'] ?? ''));
        $deviceLabel = trim($browser . ($browser && $device ? ' on ' : '') . $device);
        if ($deviceLabel === '') {
            $deviceLabel = '—';
        }
        $happened = $row['created_at'] ?? '';
        $ts = $happened !== '' ? strtotime($happened) : false;
        return array(
            'id' => (int)($row['id'] ?? 0),
            'source' => 'activity',
            'id_number' => $idn,
            'full_name' => $actorName,
            'role' => $actorRole ?: 'user',
            'action' => actionDisplayLabel($row['action'] ?? ''),
            'action_key' => $row['action'] ?? '',
            'module' => $module,
            'target' => $target !== '' ? $target : '—',
            'target_id' => (string)($row['target_id'] ?? ''),
            'target_name' => (string)($row['target_name'] ?? $target),
            'target_type' => (string)($row['target_type'] ?? ''),
            'details' => $details,
            'happened_at' => $happened,
            'date_label' => $ts ? date('M j, Y', $ts) : '—',
            'time_label' => $ts ? date('g:i:s A', $ts) : '—',
            'ip_address' => normalizeIpAddress($row['ip_address'] ?? '') ?: '—',
            'device' => $device !== '' ? $device : '—',
            'browser' => $browser !== '' ? $browser : '—',
            'device_label' => $deviceLabel,
            'status' => normalizeAuditStatus($row['status'] ?? 'Success')
        );
    }
}

// --- Single log details (append-only read) ---
if ($action === 'get' || $action === 'detail') {
    if ($viewer !== 'super_admin' && $viewer !== 'admin') {
        jsonResponse(array('status' => 'error', 'message' => 'Access denied.'), 403);
    }
    $id = (int)getInput('id', '0');
    if ($id < 1) {
        jsonResponse(array('status' => 'error', 'message' => 'Log not found.'), 404);
    }
    $st = $conn->prepare("SELECT * FROM activity_logs WHERE id=? LIMIT 1");
    if (!$st) {
        jsonResponse(array('status' => 'error', 'message' => 'Could not load log.'), 500);
    }
    $st->bind_param('i', $id);
    $st->execute();
    $row = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$row) {
        jsonResponse(array('status' => 'error', 'message' => 'Log not found.'), 404);
    }
    if ($viewer === 'admin' && ($row['role'] ?? '') === 'super_admin') {
        jsonResponse(array('status' => 'error', 'message' => 'Access denied.'), 403);
    }
    if (in_array($row['action'] ?? '', array('login', 'logout', 'failed_login', 'open_module', 'view_record', 'view_log_details'), true)) {
        jsonResponse(array('status' => 'error', 'message' => 'Log not found.'), 404);
    }
    $formatted = formatAuditLogRow($conn, $row);
    jsonResponse(array('status' => 'success', 'log' => $formatted));
}

// --- List / filter ---
$page = max(1, (int)getInput('page', '1'));
$perPage = requestPerPage();
$search = trim((string)getInput('search'));
$month = getInput('month');
$date = getInput('date');
$dateFrom = getInput('date_from');
$dateTo = getInput('date_to');
$datePreset = strtolower(trim((string)getInput('date_preset')));
$roleFilter = getInput('role');
$actionFilter = getInput('action_filter');
if ($actionFilter === '') {
    $actionFilter = getInput('log_action');
}
$moduleFilter = getInput('module');
$sort = strtolower(trim((string)getInput('sort', 'date')));
$sortDir = strtolower(trim((string)getInput('dir', 'desc'))) === 'asc' ? 'asc' : 'desc';

$allowedRoles = array();
if ($viewer === 'super_admin') {
    $allowedRoles = array('super_admin', 'admin', 'user');
} elseif ($viewer === 'admin') {
    $allowedRoles = array('admin', 'user');
} else {
    // Player panel keeps classic login session list.
    $allowedRoles = array('user');
}

if ($viewer !== 'super_admin' && $viewer !== 'admin') {
    $where = array("role = 'user'");
    $types = '';
    $params = array();
    if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        $where[] = 'DATE(time_in) = ?';
        $types .= 's';
        $params[] = $date;
    }
    if ($month !== '' && preg_match('/^\d{4}-\d{2}$/', $month)) {
        $where[] = "DATE_FORMAT(time_in, '%Y-%m') = ?";
        $types .= 's';
        $params[] = $month;
    }
    $whereSql = implode(' AND ', $where);
    $total = 0;
    $countSql = "SELECT COUNT(*) AS c FROM login_logs WHERE $whereSql";
    $countStmt = $conn->prepare($countSql);
    if ($countStmt) {
        logsBindParams($countStmt, $types, $params);
        $countStmt->execute();
        $countRow = $countStmt->get_result()->fetch_assoc();
        $total = (int)($countRow['c'] ?? 0);
        $countStmt->close();
    }
    $pages = max(1, (int)ceil($total / $perPage));
    if ($page > $pages) {
        $page = $pages;
    }
    $offset = ($page - 1) * $perPage;
    $listSql = "SELECT id, user_id, id_number, full_name, role, time_in, time_out, time_out_reason
                FROM login_logs WHERE $whereSql
                ORDER BY time_in DESC, id DESC LIMIT ? OFFSET ?";
    $listTypes = $types . 'ii';
    $listParams = $params;
    $listParams[] = $perPage;
    $listParams[] = $offset;
    $logs = array();
    $listStmt = $conn->prepare($listSql);
    if ($listStmt) {
        logsBindParams($listStmt, $listTypes, $listParams);
        $listStmt->execute();
        $result = $listStmt->get_result();
        while ($row = $result->fetch_assoc()) {
            $logs[] = $row;
        }
        $listStmt->close();
    }
    jsonResponse(array(
        'status' => 'success',
        'viewer_role' => $viewer,
        'logs' => $logs,
        'total' => $total,
        'page' => $page,
        'per_page' => $perPage,
        'pages' => $pages
    ));
}

if (!function_exists('csvSafeCell')) {
    /** Neutralise spreadsheet formulas (CSV injection) in exported cells. */
    function csvSafeCell($v) {
        $v = (string)$v;
        if ($v !== '' && strpos("=+-@\t\r", $v[0]) !== false) {
            return "'" . $v;
        }
        return $v;
    }
    function sendCsvDownload($filename, $header, $rows) {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');
        header('X-Content-Type-Options: nosniff');
        $out = fopen('php://output', 'w');
        fwrite($out, "\xEF\xBB\xBF");
        fputcsv($out, $header);
        foreach ($rows as $r) {
            fputcsv($out, array_map('csvSafeCell', $r));
        }
        fclose($out);
        exit;
    }
    function formatDuration($seconds) {
        $seconds = max(0, (int)$seconds);
        $h = intdiv($seconds, 3600);
        $m = intdiv($seconds % 3600, 60);
        $s = $seconds % 60;
        if ($h > 0) {
            return $h . 'h ' . $m . 'm';
        }
        if ($m > 0) {
            return $m . 'm ' . $s . 's';
        }
        return $s . 's';
    }
}

// --- Login sessions: ID No., Full Name, Time In, Time Out (Super Admin: everyone; Admin: admins + users) ---
$sessionsExport = ($action === 'export' && getInput('type') === 'sessions');
if ($action === 'sessions' || $sessionsExport) {
    $sWhere = array('1=1');
    $sTypes = '';
    $sParams = array();
    if ($viewer === 'admin') {
        $sWhere[] = "role IN ('admin','user')";
    }
    if ($roleFilter !== '' && in_array($roleFilter, $allowedRoles, true)) {
        $sWhere[] = 'role = ?';
        $sTypes .= 's';
        $sParams[] = $roleFilter;
    }
    if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        $sWhere[] = 'DATE(time_in) = ?';
        $sTypes .= 's';
        $sParams[] = $date;
    }
    if ($month !== '' && preg_match('/^\d{4}-\d{2}$/', $month)) {
        $sWhere[] = "DATE_FORMAT(time_in, '%Y-%m') = ?";
        $sTypes .= 's';
        $sParams[] = $month;
    }
    if ($search !== '') {
        $like = '%' . $search . '%';
        $sWhere[] = '(id_number LIKE ? OR full_name LIKE ? OR user_id LIKE ?)';
        $sTypes .= 'sss';
        array_push($sParams, $like, $like, $like);
    }
    $sWhereSql = implode(' AND ', $sWhere);
    $sCols = "id, user_id, id_number, full_name, role, time_in, time_out, ip_address, device, browser,
              TIMESTAMPDIFF(SECOND, time_in, COALESCE(time_out, NOW())) AS duration_seconds";
    $sortMap = array('name' => 'full_name', 'role' => 'role', 'out' => 'time_out');
    $sortCol = $sortMap[$sort] ?? 'time_in';
    $sOrder = $sortCol . ' ' . strtoupper($sortDir) . ', id DESC';

    if ($sessionsExport) {
        $rows = array();
        $st = $conn->prepare("SELECT $sCols FROM login_logs WHERE $sWhereSql ORDER BY $sOrder LIMIT 10000");
        if ($st) {
            logsBindParams($st, $sTypes, $sParams);
            $st->execute();
            $res = $st->get_result();
            while ($r = $res->fetch_assoc()) {
                $rows[] = array($r['id_number'], $r['full_name'], roleDisplayName($r['role']), $r['time_in'], $r['time_out'] ?: '', formatDuration($r['duration_seconds']), normalizeIpAddress($r['ip_address'] ?? ''), trim(($r['browser'] ?? '') . ' ' . ($r['device'] ?? '')));
            }
            $st->close();
        }
        logAction($conn, currentUserId(), 'export_logs', 'Login sessions export (' . count($rows) . ' rows)', array('module' => 'logs'));
        sendCsvDownload('login_sessions_' . date('Ymd_His') . '.csv', array('ID No.', 'Full Name', 'Role', 'Time In', 'Time Out', 'Duration', 'IP Address', 'Browser / Device'), $rows);
    }

    $total = 0;
    $cnt = $conn->prepare("SELECT COUNT(*) AS c FROM login_logs WHERE $sWhereSql");
    if ($cnt) {
        logsBindParams($cnt, $sTypes, $sParams);
        $cnt->execute();
        $total = (int)($cnt->get_result()->fetch_assoc()['c'] ?? 0);
        $cnt->close();
    }
    $pages = max(1, (int)ceil($total / $perPage));
    if ($page > $pages) {
        $page = $pages;
    }
    $offset = ($page - 1) * $perPage;
    $sessions = array();
    $lt = $sTypes . 'ii';
    $lp = $sParams;
    $lp[] = $perPage;
    $lp[] = $offset;
    $st = $conn->prepare("SELECT $sCols FROM login_logs WHERE $sWhereSql ORDER BY $sOrder LIMIT ? OFFSET ?");
    if ($st) {
        logsBindParams($st, $lt, $lp);
        $st->execute();
        $res = $st->get_result();
        while ($r = $res->fetch_assoc()) {
            $r['duration_label'] = formatDuration($r['duration_seconds']);
            $r['role_label'] = roleDisplayName($r['role']);
            $sessions[] = $r;
        }
        $st->close();
    }
    jsonResponse(array_merge(array(
        'status' => 'success',
        'viewer_role' => $viewer,
        'logs' => $sessions
    ), paginationMeta($total, $page, $pages, $perPage)));
}

// Date presets
if ($datePreset === 'today') {
    $dateFrom = date('Y-m-d');
    $dateTo = date('Y-m-d');
} elseif ($datePreset === 'week') {
    $dateFrom = date('Y-m-d', strtotime('monday this week'));
    $dateTo = date('Y-m-d');
} elseif ($datePreset === 'month') {
    $dateFrom = date('Y-m-01');
    $dateTo = date('Y-m-d');
}

$actWhere = array('1=1');
$actTypes = '';
$actParams = array();

// Main audit trail lists data/state changes only. Login/logout live in Login Sessions;
// failed-login security records stay in activity_logs but are not shown here; page views are noise.
$actWhere[] = "IFNULL(action,'') NOT IN ('login','logout','failed_login','open_module','view_record','view_log_details')";

if ($viewer === 'admin') {
    $actWhere[] = "IFNULL(role,'user') IN ('admin','user')";
}

if ($roleFilter !== '' && in_array($roleFilter, $allowedRoles, true)) {
    $actWhere[] = "IFNULL(role,'user') = ?";
    $actTypes .= 's';
    $actParams[] = $roleFilter;
}

if ($moduleFilter !== '') {
    $modLabel = moduleDisplayName($moduleFilter);
    $actWhere[] = '(module = ? OR module = ? OR LOWER(IFNULL(module,"")) = ?)';
    $actTypes .= 'sss';
    $actParams[] = $modLabel;
    $actParams[] = $moduleFilter;
    $actParams[] = strtolower($modLabel);
}

if ($dateFrom !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFrom)) {
    $actWhere[] = 'DATE(created_at) >= ?';
    $actTypes .= 's';
    $actParams[] = $dateFrom;
}
if ($dateTo !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateTo)) {
    $actWhere[] = 'DATE(created_at) <= ?';
    $actTypes .= 's';
    $actParams[] = $dateTo;
}
if ($date !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) && $dateFrom === '' && $dateTo === '') {
    $actWhere[] = 'DATE(created_at) = ?';
    $actTypes .= 's';
    $actParams[] = $date;
}
if ($month !== '' && preg_match('/^\d{4}-\d{2}$/', $month) && $dateFrom === '' && $dateTo === '' && $date === '') {
    $actWhere[] = "DATE_FORMAT(created_at, '%Y-%m') = ?";
    $actTypes .= 's';
    $actParams[] = $month;
}

if ($search !== '' && preg_match('/^[\d-]+$/', $search)) {
    // An ID Number search lists only what that account did, not actions others did to it.
    $actWhere[] = 'id_number LIKE ?';
    $actTypes .= 's';
    $actParams[] = '%' . $search . '%';
} elseif ($search !== '') {
    $like = '%' . $search . '%';
    $actWhere[] = '(id_number LIKE ? OR full_name LIKE ? OR IFNULL(target,"") LIKE ? OR IFNULL(target_name,"") LIKE ? OR IFNULL(details,"") LIKE ?)';
    $actTypes .= 'sssss';
    array_push($actParams, $like, $like, $like, $like, $like);
}

$actWhereSql = implode(' AND ', $actWhere);
$actSql = "SELECT id, user_id, action, details, id_number, full_name, role, target, status, module,
                  target_id, target_name, target_type, ip_address, device, browser, created_at
           FROM activity_logs
           WHERE $actWhereSql
           ORDER BY created_at DESC, id DESC";
$combined = array();
$actStmt = @$conn->prepare($actSql);
if ($actStmt) {
    logsBindParams($actStmt, $actTypes, $actParams);
    $actStmt->execute();
    $actRes = $actStmt->get_result();
    while ($row = $actRes->fetch_assoc()) {
        if ($actionFilter !== '' && !auditActionMatchesFilter($row['action'] ?? '', $actionFilter)) {
            continue;
        }
        $combined[] = formatAuditLogRow($conn, $row);
    }
    $actStmt->close();
}

// Sorting (newest first by default)
usort($combined, function ($a, $b) use ($sort, $sortDir) {
    $dir = $sortDir === 'asc' ? 1 : -1;
    if ($sort === 'user') {
        $cmp = strcasecmp((string)($a['full_name'] ?? ''), (string)($b['full_name'] ?? ''));
    } elseif ($sort === 'role') {
        $cmp = strcasecmp((string)($a['role'] ?? ''), (string)($b['role'] ?? ''));
    } elseif ($sort === 'action') {
        $cmp = strcasecmp((string)($a['action'] ?? ''), (string)($b['action'] ?? ''));
    } elseif ($sort === 'status') {
        $cmp = strcasecmp((string)($a['status'] ?? ''), (string)($b['status'] ?? ''));
    } else {
        $cmp = strcmp((string)($a['happened_at'] ?? ''), (string)($b['happened_at'] ?? ''));
    }
    if ($cmp === 0) {
        $cmp = ((int)($a['id'] ?? 0)) <=> ((int)($b['id'] ?? 0));
    }
    return $cmp * $dir;
});

if ($action === 'export') {
    $rows = array();
    foreach (array_slice($combined, 0, 10000) as $r) {
        $rows[] = array($r['happened_at'], $r['id_number'], $r['full_name'], roleDisplayName($r['role']), $r['action'], $r['module'], $r['target'], $r['details'], normalizeIpAddress($r['ip_address'] ?? ''), $r['device_label']);
    }
    logAction($conn, currentUserId(), 'export_logs', 'Activity log export (' . count($rows) . ' rows)', array('module' => 'logs'));
    sendCsvDownload('activity_log_' . date('Ymd_His') . '.csv', array('Date & Time', 'ID No.', 'Full Name', 'Role', 'Action', 'Module', 'Affected Record', 'Details', 'IP Address', 'Browser / Device'), $rows);
}

list($logs, $total, $page, $pages, $perPage) = paginateArray($combined);

jsonResponse(array_merge(array(
    'status' => 'success',
    'viewer_role' => $viewer,
    'logs' => $logs
), paginationMeta($total, $page, $pages, $perPage)));

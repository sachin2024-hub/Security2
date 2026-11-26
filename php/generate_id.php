<?php
header('Content-Type: text/plain; charset=utf-8');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth.php';
echo nextSchoolId($conn);

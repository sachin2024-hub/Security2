<?php
/** Run once: http://localhost/IT107%20semi_final_part1/php/setup_database.php */
include 'db.php';

$tables = [
"CREATE TABLE IF NOT EXISTS teams (
    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, coach VARCHAR(100),
    ranking INT DEFAULT 0, wins INT DEFAULT 0, losses INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
"CREATE TABLE IF NOT EXISTS players (
    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, employee_id VARCHAR(20) NOT NULL,
    first_name VARCHAR(50) NOT NULL, last_name VARCHAR(50) NOT NULL,
    email VARCHAR(100), phone VARCHAR(20), position VARCHAR(50),
    jersey_number INT, status ENUM('active','injured','inactive') DEFAULT 'active',
    team_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
"CREATE TABLE IF NOT EXISTS player_statistics (
    id INT AUTO_INCREMENT PRIMARY KEY, player_id INT NOT NULL,
    games_played INT DEFAULT 0, points INT DEFAULT 0, kills INT DEFAULT 0,
    aces INT DEFAULT 0, blocks INT DEFAULT 0, digs INT DEFAULT 0,
    assists INT DEFAULT 0, errors INT DEFAULT 0)",
"CREATE TABLE IF NOT EXISTS games (
    id INT AUTO_INCREMENT PRIMARY KEY, team1_id INT NOT NULL, team2_id INT NOT NULL,
    schedule_date DATETIME NOT NULL, venue VARCHAR(150),
    status ENUM('scheduled','completed','cancelled') DEFAULT 'scheduled',
    team1_score INT DEFAULT 0, team2_score INT DEFAULT 0,
    winner_team_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
"CREATE TABLE IF NOT EXISTS delete_requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    target_type ENUM('account','player') NOT NULL, target_id VARCHAR(50) NOT NULL,
    reason TEXT NOT NULL, requested_by VARCHAR(50) NOT NULL,
    status ENUM('pending','approved','rejected') DEFAULT 'pending',
    reviewed_by VARCHAR(50) DEFAULT NULL, reviewed_at DATETIME, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
"CREATE TABLE IF NOT EXISTS roles (
    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) NOT NULL UNIQUE, description VARCHAR(255))",
"CREATE TABLE IF NOT EXISTS privileges (
    id INT AUTO_INCREMENT PRIMARY KEY, role_id INT NOT NULL, privilege_key VARCHAR(80) NOT NULL)",
"CREATE TABLE IF NOT EXISTS system_settings (
    id INT AUTO_INCREMENT PRIMARY KEY, setting_key VARCHAR(80) NOT NULL UNIQUE, setting_value TEXT NOT NULL)",
"CREATE TABLE IF NOT EXISTS pending_registrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(50) NOT NULL,
    middle_name VARCHAR(50) DEFAULT NULL,
    last_name VARCHAR(50) NOT NULL,
    suffix VARCHAR(20) DEFAULT NULL,
    birthday DATE DEFAULT NULL,
    age INT DEFAULT NULL,
    gender VARCHAR(20) DEFAULT NULL,
    id_number VARCHAR(50) DEFAULT NULL,
    email VARCHAR(100) DEFAULT NULL,
    username VARCHAR(80) DEFAULT NULL,
    password VARCHAR(255) NOT NULL,
    street VARCHAR(150) DEFAULT NULL,
    barangay VARCHAR(100) DEFAULT NULL,
    city VARCHAR(100) DEFAULT NULL,
    province VARCHAR(100) DEFAULT NULL,
    country VARCHAR(100) DEFAULT NULL,
    zip_code VARCHAR(20) DEFAULT NULL,
    phone VARCHAR(20) DEFAULT NULL,
    authQuestion1 VARCHAR(255) DEFAULT NULL,
    authAnswer1 VARCHAR(255) DEFAULT NULL,
    authQuestion2 VARCHAR(255) DEFAULT NULL,
    authAnswer2 VARCHAR(255) DEFAULT NULL,
    authQuestion3 VARCHAR(255) DEFAULT NULL,
    authAnswer3 VARCHAR(255) DEFAULT NULL,
    status ENUM('pending','rejected') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)",
"CREATE TABLE IF NOT EXISTS login_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    id_number VARCHAR(50) DEFAULT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'user',
    time_in DATETIME NOT NULL,
    time_out DATETIME DEFAULT NULL,
    INDEX idx_login_user (user_id),
    INDEX idx_login_role (role),
    INDEX idx_login_in (time_in))",
"CREATE TABLE IF NOT EXISTS password_otps (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    email VARCHAR(150) NOT NULL,
    otp_hash VARCHAR(255) NOT NULL,
    expires_at DATETIME NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    used TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_otp_user (user_id))"
];
foreach ($tables as $sql) { @mysqli_query($conn, $sql); }

$cols = [
    "employee_id VARCHAR(20) DEFAULT NULL",
    "role ENUM('super_admin','admin','user') NOT NULL DEFAULT 'user'",
    "account_status ENUM('active','blocked') NOT NULL DEFAULT 'active'",
    "approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending'",
    "phone VARCHAR(20) DEFAULT NULL", "privileges TEXT DEFAULT NULL",
    "created_by INT DEFAULT NULL", "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
];
foreach ($cols as $col) {
    $name = explode(' ', $col)[0];
    if (!mysqli_num_rows(mysqli_query($conn, "SHOW COLUMNS FROM users LIKE '$name'")))
        @mysqli_query($conn, "ALTER TABLE users ADD COLUMN $col");
}

mysqli_query($conn, "INSERT IGNORE INTO roles (id,name,description) VALUES
(1,'super_admin','Highest-level account with full system control'),
(2,'admin','Second-level account for operations'),
(3,'user','Normal player account')");
mysqli_query($conn, "INSERT IGNORE INTO system_settings (setting_key,setting_value) VALUES
('site_name','CSU Volleyball Management System'),('registration_auto_approve','0'),('max_teams','20')");

$sp = password_hash('SuperAdmin1', PASSWORD_DEFAULT);
$ap = password_hash('AdminPass1', PASSWORD_DEFAULT);
if (!mysqli_num_rows(mysqli_query($conn, "SELECT id_number FROM users WHERE username='Superadmin1'"))) {
    $s = $conn->prepare("INSERT INTO users (first_name,last_name,birthday,age,gender,id_number,email,username,password,street,barangay,city,province,country,zip_code,registration_status,employee_id,role,account_status,approval_status) VALUES ('Super','Admin','2000-01-01',26,'Male','SA-001','superadmin@csu.edu.ph','Superadmin1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','EMP-SA001','super_admin','active','approved')");
    $s->bind_param("s",$sp); $s->execute();
}
if (!mysqli_num_rows(mysqli_query($conn, "SELECT id_number FROM users WHERE username='Adminuser1'"))) {
    $s = $conn->prepare("INSERT INTO users (first_name,last_name,birthday,age,gender,id_number,email,username,password,street,barangay,city,province,country,zip_code,registration_status,employee_id,role,account_status,approval_status) VALUES ('System','Administrator','1995-05-15',31,'Male','AD-001','admin@csu.edu.ph','Adminuser1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','EMP-AD001','admin','active','approved')");
    $s->bind_param("s",$ap); $s->execute();
}

mysqli_query($conn, "INSERT IGNORE INTO teams (id,name,coach,ranking,wins,losses) VALUES
(1,'CSU Volleyball Team','Coach Maria Santos',1,8,2),(2,'CSU Spikers','Coach Juan Dela Cruz',2,6,4)");

if (!mysqli_num_rows(mysqli_query($conn, "SELECT id FROM players"))) {
    mysqli_query($conn, "INSERT INTO players (employee_id,first_name,last_name,email,position,jersey_number,status,team_id) VALUES
    ('PLR-001','Juan','Reyes','juan@csu.edu.ph','Setter',7,'active',1),
    ('PLR-002','Maria','Garcia','maria@csu.edu.ph','Outside Hitter',10,'active',1),
    ('PLR-003','Pedro','Lopez','pedro@csu.edu.ph','Middle Blocker',5,'injured',1),
    ('PLR-004','Ana','Cruz','ana@csu.edu.ph','Libero',3,'active',2)");
    mysqli_query($conn, "INSERT INTO player_statistics (player_id,games_played,points,kills,aces,blocks,digs,assists,errors) VALUES
    (1,12,45,18,3,5,22,85,8),(2,12,62,28,2,8,15,5,12),(3,8,30,12,1,10,8,2,6),(4,10,20,5,4,2,48,3,4)");
}
if (!mysqli_num_rows(mysqli_query($conn, "SELECT id FROM games"))) {
    mysqli_query($conn, "INSERT INTO games (team1_id,team2_id,schedule_date,venue,status,team1_score,team2_score,winner_team_id) VALUES
    (1,2,'2025-08-01 14:00:00','CSU Gymnasium','completed',3,1,1),
    (1,2,'2025-08-20 14:00:00','CSU Gymnasium','scheduled',0,0,NULL)");
}
if (!mysqli_num_rows(mysqli_query($conn, "SELECT id FROM delete_requests"))) {
    // Do not seed fake admin requests — badge/count must reflect real pending work only.
}

echo "<h2>Setup Complete!</h2><p><b>Super Admin:</b> Superadmin1 / SuperAdmin1</p>";
echo "<p><b>Admin:</b> Adminuser1 / AdminPass1</p>";
echo "<p><a href='../super_admin/html/dashboard.html'>Open Super Admin Dashboard</a></p>";
$conn->close();

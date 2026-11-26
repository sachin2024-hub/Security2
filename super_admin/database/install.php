<?php
/**
 * Super Admin Database Installer
 * Open: http://localhost/IT107%20semi_final_part1/super_admin/database/install.php
 */
$host = "localhost";
$user = "root";
$pass = "";
$dbname = "registration_db";

echo "<h2>Super Admin Database Installer</h2>";

$conn = @mysqli_connect($host, $user, $pass);
if (!$conn) {
    die("<p style='color:red'>Connection failed: " . mysqli_connect_error() . "</p>");
}

mysqli_query($conn, "CREATE DATABASE IF NOT EXISTS `$dbname` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci");
mysqli_select_db($conn, $dbname);

// Step 1: Ensure users table has super admin columns FIRST
$alterCols = [
    "ALTER TABLE users ADD COLUMN employee_id VARCHAR(20) DEFAULT NULL",
    "ALTER TABLE users ADD COLUMN role ENUM('super_admin','admin','user') NOT NULL DEFAULT 'user'",
    "ALTER TABLE users ADD COLUMN account_status ENUM('active','blocked') NOT NULL DEFAULT 'active'",
    "ALTER TABLE users ADD COLUMN approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending'",
    "ALTER TABLE users ADD COLUMN phone VARCHAR(20) DEFAULT NULL",
    "ALTER TABLE users ADD COLUMN privileges TEXT DEFAULT NULL",
    "ALTER TABLE users ADD COLUMN created_by INT DEFAULT NULL"
];
foreach ($alterCols as $q) {
    @mysqli_query($conn, $q);
}

// Step 2: Run SQL file
$sqlFile = __DIR__ . '/super_admin_database.sql';
if (!file_exists($sqlFile)) {
    die("<p style='color:red'>SQL file not found.</p>");
}

$sql = file_get_contents($sqlFile);
$sql = preg_replace('/^--.*$/m', '', $sql);
$queries = array_filter(array_map('trim', explode(';', $sql)));

$ok = 0;
$errors = [];

foreach ($queries as $query) {
    if (empty($query)) continue;
    if (preg_match('/^(SET |START TRANSACTION|COMMIT)/i', $query)) continue;
    if (!mysqli_query($conn, $query)) {
        $err = mysqli_error($conn);
        if (strpos($err, 'Duplicate') === false && strpos($err, 'already exists') === false) {
            $errors[] = substr($query, 0, 80) . '... => ' . $err;
        }
    } else {
        $ok++;
    }
}

// Step 3: Ensure default accounts exist (with hashed passwords)
$sp = password_hash('SuperAdmin1', PASSWORD_DEFAULT);
$ap = password_hash('AdminPass1', PASSWORD_DEFAULT);

if (!mysqli_num_rows(mysqli_query($conn, "SELECT id_number FROM users WHERE username='Superadmin1'"))) {
    $s = $conn->prepare("INSERT INTO users (first_name,last_name,birthday,age,gender,id_number,email,username,password,street,barangay,city,province,country,zip_code,registration_status,employee_id,role,account_status,approval_status) VALUES ('Super','Admin','2000-01-01',26,'Male','SA-001','superadmin@csu.edu.ph','Superadmin1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','EMP-SA001','super_admin','active','approved')");
    $s->bind_param("s", $sp);
    $s->execute();
}
if (!mysqli_num_rows(mysqli_query($conn, "SELECT id_number FROM users WHERE username='Adminuser1'"))) {
    $s = $conn->prepare("INSERT INTO users (first_name,last_name,birthday,age,gender,id_number,email,username,password,street,barangay,city,province,country,zip_code,registration_status,employee_id,role,account_status,approval_status) VALUES ('System','Administrator','1995-05-15',31,'Male','AD-001','admin@csu.edu.ph','Adminuser1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','EMP-AD001','admin','active','approved')");
    $s->bind_param("s", $ap);
    $s->execute();
}

echo "<p style='color:green'><b>Database installed successfully!</b></p>";
echo "<p>Queries executed: $ok</p>";

if ($errors) {
    echo "<p style='color:orange'>Some warnings (safe to ignore if re-running):</p><ul>";
    foreach (array_slice($errors, 0, 5) as $e) echo "<li>" . htmlspecialchars($e) . "</li>";
    echo "</ul>";
}

echo "<hr><h3>Database: <code>registration_db</code></h3>";
echo "<h3>Login Accounts</h3>";
echo "<table border='1' cellpadding='8' style='border-collapse:collapse'>";
echo "<tr><th>Role</th><th>Username</th><th>Password</th></tr>";
echo "<tr><td>Super Admin</td><td>Superadmin1</td><td>SuperAdmin1</td></tr>";
echo "<tr><td>Administrator</td><td>Adminuser1</td><td>AdminPass1</td></tr>";
echo "</table>";
echo "<p><a href='../../html/login.html'>Go to Login</a> | ";
echo "<a href='../html/dashboard.html'>Go to Super Admin Dashboard</a></p>";

mysqli_close($conn);

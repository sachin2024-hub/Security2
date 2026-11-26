<?php
include 'db.php';

$col = $conn->query("SHOW COLUMNS FROM users LIKE 'role'");
if ($col && $col->num_rows === 0) {
    if ($conn->query("ALTER TABLE users ADD COLUMN role ENUM('super_admin','admin','user') NOT NULL DEFAULT 'user'")) {
        echo "Role column added.<br>";
    } else {
        echo "ALTER failed: " . $conn->error;
        exit;
    }
} else {
    echo "Role column already exists.<br>";
}

$sp = password_hash('SuperAdmin1', PASSWORD_DEFAULT);
$ap = password_hash('AdminPass1', PASSWORD_DEFAULT);

$check = $conn->query("SELECT id FROM users WHERE username='Superadmin1'");
if ($check && $check->num_rows === 0) {
    $stmt = $conn->prepare("INSERT INTO users (first_name, last_name, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status, role) VALUES ('Super','Admin','2000-01-01',26,'Male','SA-001','superadmin@csu.edu.ph','Superadmin1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','super_admin')");
    $stmt->bind_param("s", $sp);
    $stmt->execute();
    echo "Super Admin account created.<br>";
} else {
    echo "Super Admin account already exists.<br>";
}

$check = $conn->query("SELECT id FROM users WHERE username='Adminuser1'");
if ($check && $check->num_rows === 0) {
    $stmt = $conn->prepare("INSERT INTO users (first_name, last_name, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, registration_status, role) VALUES ('System','Administrator','1995-05-15',31,'Male','AD-001','admin@csu.edu.ph','Adminuser1',?,'Campus','Poblacion','Butuan','Agusan del Norte','Philippines','8600','complete','admin')");
    $stmt->bind_param("s", $ap);
    $stmt->execute();
    echo "Admin account created.<br>";
} else {
    echo "Admin account already exists.<br>";
}

echo "<hr>Login is fixed. Use your existing account (e.g. Sachin123) as usual.<br>";
echo "Super Admin: Superadmin1 / SuperAdmin1<br>";
echo "Admin: Adminuser1 / AdminPass1<br>";
echo "<a href='../html/login.html'>Go to Login</a>";
$conn->close();

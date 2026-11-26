<?php
include __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $username = trim($_POST['username'] ?? '');
    $password = trim($_POST['password'] ?? '');
    $email    = trim($_POST['email'] ?? ''); //  new email
    $suffix   = trim($_POST['suffix'] ?? ''); //  new suffix

    //  If walay sulod tanan
    if ($username === '' && $password === '' && $email === '' && $suffix === '') {
        echo json_encode(["status" => "error", "message" => "No input provided."]);
        exit;
    }

    //  Check kung naa na ang Email
    if ($email !== '') {
        $excludeId = trim((string)($_POST['exclude_user_id'] ?? $_GET['exclude_user_id'] ?? ''));
        if ($excludeId !== '' && $excludeId !== '0') {
            $stmt = $conn->prepare("SELECT id_number FROM users WHERE email = ? AND id_number <> ?");
            $stmt->bind_param("ss", $email, $excludeId);
        } else {
            $stmt = $conn->prepare("SELECT id_number FROM users WHERE email = ?");
            $stmt->bind_param("s", $email);
        }
        $stmt->execute();
        $stmt->store_result();
        if ($stmt->num_rows > 0) {
            echo json_encode(["status" => "email_exists", "message" => "Email already exists!"]);
            exit;
        }
        $stmt->close();
        $pending = @$conn->query("SHOW TABLES LIKE 'pending_registrations'");
        if ($pending && $pending->num_rows > 0) {
            $stmt = $conn->prepare("SELECT id FROM pending_registrations WHERE email = ?");
            $stmt->bind_param("s", $email);
            $stmt->execute();
            $stmt->store_result();
            if ($stmt->num_rows > 0) {
                echo json_encode(["status" => "email_exists", "message" => "Email already exists!"]);
                exit;
            }
            $stmt->close();
        }
    }

    //  Check kung naa na ang Username
    if ($username !== '') {
        $excludeId = trim((string)($_POST['exclude_user_id'] ?? $_GET['exclude_user_id'] ?? ''));
        if ($excludeId !== '' && $excludeId !== '0') {
            $stmt = $conn->prepare("SELECT id_number FROM users WHERE username = ? AND id_number <> ?");
            $stmt->bind_param("ss", $username, $excludeId);
        } else {
            $stmt = $conn->prepare("SELECT id_number FROM users WHERE username = ?");
            $stmt->bind_param("s", $username);
        }
        $stmt->execute();
        $stmt->store_result();
        if ($stmt->num_rows > 0) {
            echo json_encode(["status" => "username_exists", "message" => "Username already exists!"]);
            exit;
        }
        $stmt->close();
        $pending = @$conn->query("SHOW TABLES LIKE 'pending_registrations'");
        if ($pending && $pending->num_rows > 0) {
            $stmt = $conn->prepare("SELECT id FROM pending_registrations WHERE username = ?");
            $stmt->bind_param("s", $username);
            $stmt->execute();
            $stmt->store_result();
            if ($stmt->num_rows > 0) {
                echo json_encode(["status" => "username_exists", "message" => "Username already exists!"]);
                exit;
            }
            $stmt->close();
        }
    }

    // Check kung naa na ang Suffix
    if ($suffix !== '') {
        $stmt = $conn->prepare("SELECT id_number FROM users WHERE suffix = ?");
        $stmt->bind_param("s", $suffix);
        $stmt->execute();
        $stmt->store_result();
        if ($stmt->num_rows > 0) {
            echo json_encode(["status" => "suffix_exists", "message" => "Suffix already exists!"]);
            exit;
        }
        $stmt->close();
    }

    //  If walay conflict
    echo json_encode(["status" => "available", "message" => "All available."]);
}
?>

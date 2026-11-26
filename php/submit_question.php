<?php
session_start();
include 'db.php';

// ✅ Enable error reporting for debugging
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);

// ✅ Ensure we're sending JSON response
header('Content-Type: application/json');

try {
    if ($_SERVER["REQUEST_METHOD"] == "POST") {
        
        // ✅ DEBUG: Log what we received
        error_log("POST Data: " . print_r($_POST, true));
        error_log("Session Data: " . print_r($_SESSION, true));
        
        // Get all 3 questions and answers
        $question1 = $_POST['question1'] ?? '';
        $answer1 = trim($_POST['answer1'] ?? '');
        $question2 = $_POST['question2'] ?? '';
        $answer2 = trim($_POST['answer2'] ?? '');
        $question3 = $_POST['question3'] ?? '';
        $answer3 = trim($_POST['answer3'] ?? '');

        if (empty($question1) || empty($answer1) || empty($question2) || empty($answer2) || empty($question3) || empty($answer3)) {
            echo json_encode([
                "status" => "error",
                "message" => "Please select all 3 questions and provide answers."
            ]);
            exit();
        }

        $questions = [$question1, $question2, $question3];
        if (count($questions) !== count(array_unique($questions))) {
            echo json_encode([
                "status" => "error",
                "message" => "Please select 3 different questions."
            ]);
            exit();
        }

        $pendingId = (int)($_SESSION['setup_questions_pending_id'] ?? 0);
        if ($pendingId > 0) {
            require_once __DIR__ . '/auth.php';
            ensurePendingRegistrationsTable($conn);

            $hashedAnswer1 = password_hash($answer1, PASSWORD_DEFAULT);
            $hashedAnswer2 = password_hash($answer2, PASSWORD_DEFAULT);
            $hashedAnswer3 = password_hash($answer3, PASSWORD_DEFAULT);

            $chk = $conn->prepare("SELECT id FROM pending_registrations WHERE id = ? AND status = 'pending' LIMIT 1");
            $chk->bind_param("i", $pendingId);
            $chk->execute();
            $found = $chk->get_result()->fetch_assoc();
            $chk->close();
            if (!$found) {
                echo json_encode([
                    "status" => "error",
                    "message" => "Pending account not found. Please log in again."
                ]);
                exit();
            }

            $up = $conn->prepare("UPDATE pending_registrations SET authQuestion1=?, authAnswer1=?, authQuestion2=?, authAnswer2=?, authQuestion3=?, authAnswer3=? WHERE id=?");
            if (!$up) {
                echo json_encode(["status" => "error", "message" => "Could not save security questions."]);
                exit();
            }
            $up->bind_param("ssssssi", $question1, $hashedAnswer1, $question2, $hashedAnswer2, $question3, $hashedAnswer3, $pendingId);
            if (!$up->execute()) {
                echo json_encode(["status" => "error", "message" => "Could not save security questions. Please try again."]);
                exit();
            }
            $up->close();
            unset($_SESSION['setup_questions_pending_id'], $_SESSION['pending_registration_id'], $_SESSION['username'], $_SESSION['full_name']);

            echo json_encode([
                "status" => "success",
                "message" => "Security questions saved. Wait for approval from a Super Administrator or an Administrator before you can log in.",
                "redirect" => "../html/login.html"
            ]);
            $conn->close();
            exit();
        }

        require_once __DIR__ . '/auth.php';
        $setupUserId = userKey($_SESSION['setup_questions_user_id'] ?? $_SESSION['user_id'] ?? '');
        if (hasUserKey($setupUserId)) {

            $hashedAnswer1 = password_hash($answer1, PASSWORD_DEFAULT);
            $hashedAnswer2 = password_hash($answer2, PASSWORD_DEFAULT);
            $hashedAnswer3 = password_hash($answer3, PASSWORD_DEFAULT);

            $saved = false;
            $sq = $conn->query("SHOW TABLES LIKE 'security_questions'");
            if ($sq && $sq->num_rows > 0) {
                $del = $conn->prepare("DELETE FROM security_questions WHERE user_id = ?");
                if ($del) {
                    $del->bind_param("s", $setupUserId);
                    $del->execute();
                    $del->close();
                }
                $qStmt = $conn->prepare("INSERT INTO security_questions (user_id, authQuestion1, authAnswer1, authQuestion2, authAnswer2, authQuestion3, authAnswer3) VALUES (?, ?, ?, ?, ?, ?, ?)");
                if ($qStmt) {
                    $qStmt->bind_param("sssssss", $setupUserId, $question1, $hashedAnswer1, $question2, $hashedAnswer2, $question3, $hashedAnswer3);
                    $saved = $qStmt->execute();
                    $qStmt->close();
                }
            }

            if (!$saved) {
                echo json_encode([
                    "status" => "error",
                    "message" => "Could not save security questions. Please try again."
                ]);
                exit();
            }

            $up = $conn->prepare("UPDATE users SET registration_status = 'complete' WHERE id_number = ?");
            if ($up) {
                $up->bind_param("s", $setupUserId);
                $up->execute();
                $up->close();
            }

            logAction($conn, $setupUserId, 'update_security_questions', '', array(
                'module' => 'auth',
                'allow_external_actor' => true
            ));

            $userStmt = $conn->prepare("SELECT * FROM users WHERE id_number = ? LIMIT 1");
            $userStmt->bind_param("s", $setupUserId);
            $userStmt->execute();
            $user = $userStmt->get_result()->fetch_assoc();
            $userStmt->close();
            if (!$user) {
                echo json_encode([
                    "status" => "error",
                    "message" => "Account not found. Please log in again."
                ]);
                exit();
            }

            $userId = accountIdFromRow($user);
            $role = effectiveLoginRole($conn, $userId, $user['role'] ?? 'user');
            if ($role === 'super_admin') {
                takeOverSuperAdminOnLogin($conn, $userId);
                $role = effectiveLoginRole($conn, $userId, $user['role'] ?? 'user');
            }
            $approval = $user['approval_status'] ?? 'approved';
            unset($_SESSION['setup_questions_user_id']);

            if ($approval === 'pending') {
                unset($_SESSION['user_id'], $_SESSION['role'], $_SESSION['username'], $_SESSION['full_name']);
                echo json_encode([
                    "status" => "success",
                    "message" => "Security questions saved. Wait for approval from a Super Administrator or an Administrator before you can log in.",
                    "redirect" => "../html/login.html"
                ]);
                $conn->close();
                exit();
            }

            $_SESSION['user_id'] = accountIdFromRow($user);
            $_SESSION['username'] = $user['username'];
            $_SESSION['role'] = $role;
            $_SESSION['full_name'] = registrationFullName($user);
            recordLogin($conn, $user, $role);

            echo json_encode([
                "status" => "success",
                "message" => "Security questions saved. Opening your dashboard...",
                "redirect" => roleRedirect($role)
            ]);
            $conn->close();
            exit();
        }

        // Check if user data is in session (came from registration)
        if (!isset($_SESSION['temp_user_data'])) {
            echo json_encode([
                "status" => "error", 
                "message" => "No registration data found. Please register first.",
                "debug" => "Session temp_user_data is missing. Please complete registration form first."
            ]);
            exit();
        }

        // Get all 3 questions and answers
        $question1 = $_POST['question1'] ?? '';
        $answer1 = trim($_POST['answer1'] ?? '');
        $question2 = $_POST['question2'] ?? '';
        $answer2 = trim($_POST['answer2'] ?? '');
        $question3 = $_POST['question3'] ?? '';
        $answer3 = trim($_POST['answer3'] ?? '');

        // ✅ DEBUG: Log received values
        error_log("Q1: $question1, A1: $answer1");
        error_log("Q2: $question2, A2: $answer2");
        error_log("Q3: $question3, A3: $answer3");

        // Validate all 3 questions
        if (empty($question1) || empty($answer1) || empty($question2) || empty($answer2) || empty($question3) || empty($answer3)) {
            echo json_encode([
                "status" => "error", 
                "message" => "Please select all 3 questions and provide answers.",
                "debug" => [
                    "q1" => !empty($question1),
                    "a1" => !empty($answer1),
                    "q2" => !empty($question2),
                    "a2" => !empty($answer2),
                    "q3" => !empty($question3),
                    "a3" => !empty($answer3)
                ]
            ]);
            exit();
        }

        // Check for duplicate questions
        $questions = [$question1, $question2, $question3];
        if (count($questions) !== count(array_unique($questions))) {
            echo json_encode([
                "status" => "error", 
                "message" => "Please select 3 different questions."
            ]);
            exit();
        }

        // Get user data from session
        $userData = $_SESSION['temp_user_data'];

        // ✅ Validate userData structure
        $requiredFields = ['fname', 'lastName', 'birthday', 'age', 'gender', 'idNumber', 'email', 'username', 'password', 'street', 'barangay', 'city', 'province', 'country', 'zipCode'];
        foreach ($requiredFields as $field) {
            if (!isset($userData[$field])) {
                echo json_encode([
                    "status" => "error",
                    "message" => "Registration data incomplete. Missing field: $field",
                    "debug" => "Please complete registration form again"
                ]);
                exit();
            }
        }

        // ✅ Hash the answers (same as password hashing)
        $hashedAnswer1 = password_hash($answer1, PASSWORD_DEFAULT);
        $hashedAnswer2 = password_hash($answer2, PASSWORD_DEFAULT);
        $hashedAnswer3 = password_hash($answer3, PASSWORD_DEFAULT);

        // ✅ Handle optional fields (middleName and suffix can be empty)
        $middleName = $userData['middleName'] ?? '';
        $suffix = $userData['suffix'] ?? '';

        require_once __DIR__ . '/auth.php';
        ensurePendingRegistrationsTable($conn);
        $idNumber = trim((string)($userData['idNumber'] ?? ''));
        if ($idNumber === '' || idNumberTaken($conn, $idNumber)) {
            $idNumber = nextSchoolId($conn);
        }
        $userData['idNumber'] = $idNumber;

        if (usernameOrEmailTaken($conn, $userData['username'], $userData['email'])) {
            echo json_encode([
                "status" => "error",
                "message" => "Username or email is already used. Please register with a different account."
            ]);
            exit();
        }
        if (!isAllowedEmailAddress($userData['email'] ?? '')) {
            echo json_encode([
                "status" => "error",
                "message" => emailDomainValidationMessage()
            ]);
            exit();
        }

        $sql = "INSERT INTO pending_registrations
            (first_name, middle_name, last_name, suffix, birthday, age, gender, id_number, email, username, password, street, barangay, city, province, country, zip_code, authQuestion1, authAnswer1, authQuestion2, authAnswer2, authQuestion3, authAnswer3, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')";

        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            error_log("Prepare failed: " . $conn->error);
            echo json_encode([
                "status" => "error",
                "message" => "Database error: " . $conn->error
            ]);
            exit();
        }

        $age = (int)$userData['age'];
        $stmt->bind_param("sssssisssssssssssssssss",
            $userData['fname'],
            $middleName,
            $userData['lastName'],
            $suffix,
            $userData['birthday'],
            $age,
            $userData['gender'],
            $userData['idNumber'],
            $userData['email'],
            $userData['username'],
            $userData['password'],
            $userData['street'],
            $userData['barangay'],
            $userData['city'],
            $userData['province'],
            $userData['country'],
            $userData['zipCode'],
            $question1, $hashedAnswer1,
            $question2, $hashedAnswer2,
            $question3, $hashedAnswer3
        );

        if ($stmt->execute()) {
            unset($_SESSION['temp_user_data']);
            echo json_encode([
                "status" => "success",
                "message" => "Registration completed. Your request is pending Super Admin / Administrator approval.",
                "redirect" => "../html/login.html"
            ]);
        } else {
            error_log("Pending registration insert failed: " . $stmt->error);
            echo json_encode([
                "status" => "error",
                "message" => "Failed to submit registration: " . $stmt->error
            ]);
        }

        $stmt->close();
        $conn->close();
    } else {
        echo json_encode([
            "status" => "error", 
            "message" => "Invalid request method. Expected POST."
        ]);
    }
} catch (Exception $e) {
    error_log("Exception caught: " . $e->getMessage());
    echo json_encode([
        "status" => "error",
        "message" => "An error occurred: " . $e->getMessage(),
        "debug" => $e->getTraceAsString()
    ]);
}
?>
<?php
// ============================================================================
// University Management System (UMS) - PHP REST & RBAC API (XAMPP / MySQL)
// Mirrors server.js endpoints so the frontend runs identically on PHP/MySQL.
// ============================================================================

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-UMS-Token');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/config.php';

function jsonResponse(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function hashPassword(string $plain, ?string $salt = null): string
{
    $s = $salt ?: bin2hex(random_bytes(8));
    $hex = hash('sha256', $s . ':' . $plain);
    return "sha256\${$s}\${$hex}";
}

function verifyPassword(string $plain, string $storedHash): bool
{
    $parts = explode('$', $storedHash);
    if (count($parts) !== 3 || $parts[0] !== 'sha256') {
        return false;
    }
    $expected = hashPassword($plain, $parts[1]);
    return hash_equals($storedHash, $expected);
}

function computeGrade(float $marks, float $total): array
{
    $pct = $total > 0 ? ($marks / $total) * 100.0 : 0.0;
    if ($pct >= 90) return ['A+', 4.00];
    if ($pct >= 85) return ['A', 4.00];
    if ($pct >= 80) return ['A-', 3.70];
    if ($pct >= 75) return ['B+', 3.30];
    if ($pct >= 70) return ['B', 3.00];
    if ($pct >= 65) return ['B-', 2.70];
    if ($pct >= 60) return ['C+', 2.50];
    if ($pct >= 55) return ['C', 2.00];
    if ($pct >= 50) return ['D', 1.50];
    return ['F', 0.00];
}

function getDeptPhotoUrl(int $deptId): ?string
{
    $dir = dirname(__DIR__) . '/assets/uploads/departments';
    if (!is_dir($dir)) return null;
    foreach (glob($dir . "/dept_{$deptId}.*") ?: [] as $file) {
        $base = basename($file);
        if (preg_match('/\.(png|jpe?g|webp|gif)$/i', $base)) {
            return "assets/uploads/departments/{$base}?v=" . filemtime($file);
        }
    }
    return null;
}

function removeDeptPhotoFiles(int $deptId): void
{
    $dir = dirname(__DIR__) . '/assets/uploads/departments';
    if (!is_dir($dir)) return;
    foreach (glob($dir . "/dept_{$deptId}.*") ?: [] as $file) {
        @unlink($file);
    }
}

function extractToken(): string
{
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    foreach ($headers as $k => $v) {
        $lk = strtolower((string)$k);
        if ($lk === 'x-ums-token' && is_string($v)) {
            return trim($v);
        }
        if ($lk === 'authorization' && is_string($v) && stripos($v, 'Bearer ') === 0) {
            return trim(substr($v, 7));
        }
    }
    if (!empty($_SERVER['HTTP_X_UMS_TOKEN'])) {
        return trim((string)$_SERVER['HTTP_X_UMS_TOKEN']);
    }
    if (!empty($_SERVER['HTTP_AUTHORIZATION']) && stripos((string)$_SERVER['HTTP_AUTHORIZATION'], 'Bearer ') === 0) {
        return trim(substr((string)$_SERVER['HTTP_AUTHORIZATION'], 7));
    }
    return '';
}

function getPermissionsForUser(array $u): array
{
    $isSuper = $u['role'] === 'Admin' && in_array($u['authority_level'], ['SuperAdmin', 'Registrar'], true);
    $isController = $u['role'] === 'Admin' && $u['authority_level'] === 'Controller';
    $isAccounts = $u['role'] === 'Admin' && $u['authority_level'] === 'Accounts';
    $isFaculty = $u['role'] === 'Faculty';
    $isStudent = $u['role'] === 'Student';

    return [
        'canManageStudents'       => $isSuper,
        'canViewAllStudents'      => $isSuper || $isController || $isAccounts,
        'canViewAssignedStudents' => $isFaculty,
        'canManageTeachers'       => $isSuper,
        'canViewSalaries'         => $isSuper,
        'canManageDepartments'    => $isSuper,
        'canManageCourses'        => $isSuper,
        'canSelfEnroll'           => $isStudent,
        'canMarkAttendance'       => $isSuper || $isFaculty,
        'canManageExams'          => $isSuper || $isController || $isFaculty,
        'canViewTranscript'       => $isSuper || $isController || $isStudent,
        'canViewFees'             => $isSuper || $isAccounts || $isStudent,
        'canManageFees'           => $isSuper || $isAccounts,
        'canManageAnnouncements'  => $u['role'] === 'Admin',
        'canManageUsers'          => $isSuper,
        'canUseSqlConsole'        => $isSuper,
    ];
}

function buildUserProfile(PDO $pdo, array $u): array
{
    $profile = [
        'user_id'           => (int)$u['user_id'],
        'username'          => $u['username'],
        'email'             => $u['email'],
        'role'              => $u['role'],
        'authority_level'   => $u['authority_level'],
        'full_name'         => $u['full_name'],
        'designation_label' => $u['designation_label'],
        'student_id'        => $u['student_id'] ? (int)$u['student_id'] : null,
        'teacher_id'        => $u['teacher_id'] ? (int)$u['teacher_id'] : null,
        'last_login'        => $u['last_login'] ?? null,
        'permissions'       => getPermissionsForUser($u),
    ];

    if (!empty($u['student_id'])) {
        $st = $pdo->prepare("
            SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
            FROM students s
            JOIN departments d ON d.department_id = s.department_id
            JOIN programs p ON p.program_id = s.program_id
            WHERE s.student_id = ?
        ");
        $st->execute([(int)$u['student_id']]);
        $profile['student'] = $st->fetch() ?: null;
    }

    if (!empty($u['teacher_id'])) {
        $st = $pdo->prepare("
            SELECT t.*, d.dept_code, d.dept_name
            FROM teachers t
            JOIN departments d ON d.department_id = t.department_id
            WHERE t.teacher_id = ?
        ");
        $st->execute([(int)$u['teacher_id']]);
        $profile['teacher'] = $st->fetch() ?: null;
    }

    return $profile;
}

function isSuperAdmin(array $u): bool
{
    return $u['role'] === 'Admin' && in_array($u['authority_level'], ['SuperAdmin', 'Registrar'], true);
}

function deny(string $msg = 'You do not have authority to perform this action.'): void
{
    jsonResponse(['ok' => false, 'error' => $msg], 403);
}

try {
    $pdo = getDbConnection();
} catch (Throwable $e) {
    jsonResponse([
        'ok' => false,
        'error' => 'Database connection failed: ' . $e->getMessage(),
    ], 500);
}

$endpoint = $_GET['endpoint'] ?? 'dashboard';
$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($endpoint === 'login' && $method === 'POST') {
        $b = getJsonBody();
        $identifier = trim((string)($b['identifier'] ?? ''));
        $password = (string)($b['password'] ?? '');
        $portalRole = trim((string)($b['portal_role'] ?? ''));

        if ($identifier === '' || $password === '') {
            jsonResponse(['ok' => false, 'error' => 'Please enter your Roll No / Employee ID / Email and password.'], 400);
        }

        $st = $pdo->prepare("SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1");
        $st->execute([$identifier, $identifier]);
        $user = $st->fetch();

        if (!$user || !verifyPassword($password, (string)$user['password_hash'])) {
            jsonResponse(['ok' => false, 'error' => 'Invalid credentials. Check your ID/Email and password.'], 401);
        }
        if (!(int)$user['is_active']) {
            jsonResponse(['ok' => false, 'error' => 'This account is currently deactivated. Contact the Registrar Office.'], 403);
        }
        if ($portalRole !== '' && $user['role'] !== $portalRole) {
            jsonResponse([
                'ok' => false,
                'error' => "Account \"{$user['username']}\" belongs to the {$user['role']} Portal. Please select the {$user['role']} tab to sign in.",
            ], 403);
        }

        $token = bin2hex(random_bytes(24));
        $ins = $pdo->prepare("INSERT INTO user_sessions (user_id, token, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))");
        $ins->execute([(int)$user['user_id'], $token]);
        $pdo->prepare("UPDATE users SET last_login = NOW() WHERE user_id = ?")->execute([(int)$user['user_id']]);

        $st->execute([$identifier, $identifier]);
        $updated = $st->fetch();
        jsonResponse(['ok' => true, 'token' => $token, 'user' => buildUserProfile($pdo, $updated)]);
    }

    if ($endpoint === 'logout' && $method === 'POST') {
        $token = extractToken();
        if ($token !== '') {
            $pdo->prepare("DELETE FROM user_sessions WHERE token = ?")->execute([$token]);
        }
        jsonResponse(['ok' => true]);
    }

    $token = extractToken();
    $authUser = null;
    if ($token !== '') {
        $stAuth = $pdo->prepare("
            SELECT u.*, us.expires_at
            FROM user_sessions us
            JOIN users u ON u.user_id = us.user_id
            WHERE us.token = ? AND u.is_active = 1 AND us.expires_at > NOW()
            LIMIT 1
        ");
        $stAuth->execute([$token]);
        $authUser = $stAuth->fetch() ?: null;
    }

    if (!$authUser) {
        jsonResponse(['ok' => false, 'error' => 'Session expired or not signed in. Please login to PUCIT UMS.'], 401);
    }
    $perms = getPermissionsForUser($authUser);

    switch ($endpoint) {
        case 'me':
            jsonResponse([
                'ok' => true,
                'engine' => 'PHP + MySQL (XAMPP)',
                'user' => buildUserProfile($pdo, $authUser),
            ]);
            break;

        case 'change_password':
            $b = getJsonBody();
            $curr = (string)($b['current_password'] ?? '');
            $next = (string)($b['new_password'] ?? '');
            if (!verifyPassword($curr, (string)$authUser['password_hash'])) {
                jsonResponse(['ok' => false, 'error' => 'Current password is incorrect.'], 400);
            }
            if (strlen($next) < 6) {
                jsonResponse(['ok' => false, 'error' => 'New password must be at least 6 characters.'], 400);
            }
            $pdo->prepare("UPDATE users SET password_hash = ? WHERE user_id = ?")->execute([hashPassword($next), (int)$authUser['user_id']]);
            jsonResponse(['ok' => true, 'message' => 'Password updated successfully.']);
            break;

        case 'dashboard':
            if ($authUser['role'] === 'Student') {
                $sid = (int)$authUser['student_id'];
                $stStu = $pdo->prepare("
                    SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
                    FROM students s
                    JOIN departments d ON d.department_id = s.department_id
                    JOIN programs p ON p.program_id = s.program_id
                    WHERE s.student_id = ?
                ");
                $stStu->execute([$sid]);
                $student = $stStu->fetch();

                $stTt = $pdo->prepare("
                    SELECT e.enrollment_id, e.enrollment_status, e.enrolled_date,
                           co.offering_id, co.section, co.schedule_slot,
                           c.course_code, c.course_title, c.credit_hours, c.course_type,
                           sem.semester_name,
                           CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
                           CONCAT(b.building_code, ' ', cr.room_number) AS room_label
                    FROM enrollments e
                    JOIN course_offerings co ON co.offering_id = e.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN semesters sem ON sem.semester_id = co.semester_id
                    JOIN teachers t ON t.teacher_id = co.teacher_id
                    JOIN classrooms cr ON cr.classroom_id = co.classroom_id
                    JOIN buildings b ON b.building_id = cr.building_id
                    WHERE e.student_id = ? AND e.enrollment_status = 'Enrolled'
                    ORDER BY c.course_code
                ");
                $stTt->execute([$sid]);
                $timetable = $stTt->fetchAll();

                $stAtt = $pdo->prepare("
                    SELECT COUNT(*) AS total_records,
                           SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count
                    FROM attendance a
                    JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                    WHERE e.student_id = ?
                ");
                $stAtt->execute([$sid]);
                $attStats = $stAtt->fetch();

                $stFee = $pdo->prepare("
                    SELECT COALESCE(SUM(fv.total_amount), 0) AS total_billed,
                           COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp JOIN fee_vouchers fv2 ON fv2.voucher_id = fp.voucher_id WHERE fv2.student_id = ?), 0) AS total_paid,
                           SUM(CASE WHEN fv.voucher_status != 'Paid' THEN 1 ELSE 0 END) AS pending_vouchers
                    FROM fee_vouchers fv WHERE fv.student_id = ?
                ");
                $stFee->execute([$sid, $sid]);
                $feeStats = $stFee->fetch();

                $stRes = $pdo->prepare("
                    SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks, ex.exam_date, c.course_code, c.course_title
                    FROM results r
                    JOIN exams ex ON ex.exam_id = r.exam_id
                    JOIN course_offerings co ON co.offering_id = ex.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    WHERE r.student_id = ?
                    ORDER BY ex.exam_date DESC, r.result_id DESC
                    LIMIT 6
                ");
                $stRes->execute([$sid]);
                $recentResults = $stRes->fetchAll();

                $stAnn = $pdo->prepare("
                    SELECT a.*, d.dept_code
                    FROM announcements a
                    LEFT JOIN departments d ON d.department_id = a.department_id
                    WHERE a.target_role IN ('All', 'Student')
                      AND (a.department_id IS NULL OR a.department_id = ?)
                    ORDER BY a.is_pinned DESC, a.published_at DESC
                    LIMIT 6
                ");
                $stAnn->execute([$student ? (int)$student['department_id'] : 0]);
                $announcements = $stAnn->fetchAll();

                $totalCredits = array_sum(array_map(fn($r) => (int)$r['credit_hours'], $timetable));
                $attTotal = (int)($attStats['total_records'] ?? 0);
                $attPres = (int)($attStats['present_count'] ?? 0);

                jsonResponse([
                    'ok' => true,
                    'engine' => 'PHP + MySQL (XAMPP)',
                    'role' => 'Student',
                    'student' => $student,
                    'kpis' => [
                        'enrolledCourses' => count($timetable),
                        'enrolledCredits' => $totalCredits,
                        'cgpa'            => $student ? (float)$student['cgpa'] : 0,
                        'attendancePct'   => $attTotal > 0 ? round(($attPres / $attTotal) * 100) : 100,
                        'attTotal'        => $attTotal,
                        'attPresent'      => $attPres,
                        'pendingFee'      => max(0, (float)($feeStats['total_billed'] ?? 0) - (float)($feeStats['total_paid'] ?? 0)),
                        'pendingVouchers' => (int)($feeStats['pending_vouchers'] ?? 0),
                        'resultsCount'    => count($recentResults),
                    ],
                    'timetable'     => $timetable,
                    'recentResults' => $recentResults,
                    'announcements' => $announcements,
                ]);
            }

            if ($authUser['role'] === 'Faculty') {
                $tid = (int)$authUser['teacher_id'];
                $stTch = $pdo->prepare("SELECT t.*, d.dept_code, d.dept_name FROM teachers t JOIN departments d ON d.department_id = t.department_id WHERE t.teacher_id = ?");
                $stTch->execute([$tid]);
                $teacher = $stTch->fetch();

                $stOff = $pdo->prepare("
                    SELECT co.*, c.course_code, c.course_title, c.credit_hours, sem.semester_name,
                           CONCAT(b.building_code, ' ', cr.room_number) AS room_label,
                           (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id AND e.enrollment_status = 'Enrolled') AS enrolled_count
                    FROM course_offerings co
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN semesters sem ON sem.semester_id = co.semester_id
                    JOIN classrooms cr ON cr.classroom_id = co.classroom_id
                    JOIN buildings b ON b.building_id = cr.building_id
                    WHERE co.teacher_id = ?
                    ORDER BY c.course_code, co.section
                ");
                $stOff->execute([$tid]);
                $myOfferings = $stOff->fetchAll();

                $stStuCnt = $pdo->prepare("SELECT COUNT(DISTINCT e.student_id) FROM enrollments e JOIN course_offerings co ON co.offering_id = e.offering_id WHERE co.teacher_id = ? AND e.enrollment_status = 'Enrolled'");
                $stStuCnt->execute([$tid]);
                $stuCnt = (int)$stStuCnt->fetchColumn();

                $stAtt = $pdo->prepare("SELECT COUNT(*) AS total_records, SUM(CASE WHEN a.status='Present' THEN 1 ELSE 0 END) AS present_count FROM attendance a JOIN enrollments e ON e.enrollment_id = a.enrollment_id JOIN course_offerings co ON co.offering_id = e.offering_id WHERE co.teacher_id = ?");
                $stAtt->execute([$tid]);
                $attStats = $stAtt->fetch();
                $attTotal = (int)($attStats['total_records'] ?? 0);
                $attPres = (int)($attStats['present_count'] ?? 0);

                $stEx = $pdo->prepare("
                    SELECT ex.*, c.course_code, c.course_title, co.section,
                           (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
                    FROM exams ex
                    JOIN course_offerings co ON co.offering_id = ex.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    WHERE co.teacher_id = ?
                    ORDER BY ex.exam_date DESC
                ");
                $stEx->execute([$tid]);
                $upcomingExams = $stEx->fetchAll();

                $stAnn = $pdo->prepare("
                    SELECT a.*, d.dept_code
                    FROM announcements a
                    LEFT JOIN departments d ON d.department_id = a.department_id
                    WHERE a.target_role IN ('All', 'Faculty')
                      AND (a.department_id IS NULL OR a.department_id = ?)
                    ORDER BY a.is_pinned DESC, a.published_at DESC
                    LIMIT 6
                ");
                $stAnn->execute([$teacher ? (int)$teacher['department_id'] : 0]);
                $announcements = $stAnn->fetchAll();

                jsonResponse([
                    'ok' => true,
                    'engine' => 'PHP + MySQL (XAMPP)',
                    'role' => 'Faculty',
                    'teacher' => $teacher,
                    'kpis' => [
                        'assignedSections' => count($myOfferings),
                        'totalStudents'    => $stuCnt,
                        'scheduledExams'   => count($upcomingExams),
                        'attendancePct'    => $attTotal > 0 ? round(($attPres / $attTotal) * 100) : 0,
                        'attTotal'         => $attTotal,
                    ],
                    'myOfferings'   => $myOfferings,
                    'upcomingExams' => $upcomingExams,
                    'announcements' => $announcements,
                ]);
            }

            $counts = [
                'students'    => (int)$pdo->query("SELECT COUNT(*) FROM students")->fetchColumn(),
                'teachers'    => (int)$pdo->query("SELECT COUNT(*) FROM teachers")->fetchColumn(),
                'departments' => (int)$pdo->query("SELECT COUNT(*) FROM departments")->fetchColumn(),
                'courses'     => (int)$pdo->query("SELECT COUNT(*) FROM courses")->fetchColumn(),
                'enrollments' => (int)$pdo->query("SELECT COUNT(*) FROM enrollments")->fetchColumn(),
                'exams'       => (int)$pdo->query("SELECT COUNT(*) FROM exams")->fetchColumn(),
                'users'       => (int)$pdo->query("SELECT COUNT(*) FROM users")->fetchColumn(),
                'tables'      => (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()")->fetchColumn(),
            ];

            $feeStats = $pdo->query("
                SELECT
                    COALESCE(SUM(total_amount), 0) AS total_billed,
                    COALESCE((SELECT SUM(amount_paid) FROM fee_payments), 0) AS total_collected,
                    SUM(CASE WHEN voucher_status IN ('Unpaid','Partial','Overdue') THEN 1 ELSE 0 END) AS pending_vouchers
                FROM fee_vouchers
            ")->fetch();

            $attendanceStats = $pdo->query("
                SELECT
                    COUNT(*) AS total_records,
                    SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_count
                FROM attendance
            ")->fetch();

            $deptBreakdown = $pdo->query("
                SELECT d.dept_code, d.dept_name,
                       COUNT(DISTINCT s.student_id) AS student_count,
                       COUNT(DISTINCT t.teacher_id) AS teacher_count,
                       COUNT(DISTINCT c.course_id) AS course_count
                FROM departments d
                LEFT JOIN students s ON s.department_id = d.department_id
                LEFT JOIN teachers t ON t.department_id = d.department_id
                LEFT JOIN courses c ON c.department_id = d.department_id
                GROUP BY d.department_id, d.dept_code, d.dept_name
                ORDER BY student_count DESC, d.dept_code ASC
            ")->fetchAll();

            $recentEnrollments = $pdo->query("
                SELECT e.enrollment_id, s.roll_number,
                       CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                       c.course_code, c.course_title, co.section, e.enrolled_date, e.enrollment_status
                FROM enrollments e
                JOIN students s ON s.student_id = e.student_id
                JOIN course_offerings co ON co.offering_id = e.offering_id
                JOIN courses c ON c.course_id = co.course_id
                ORDER BY e.enrollment_id DESC
                LIMIT 8
            ")->fetchAll();

            $announcements = $pdo->query("
                SELECT a.*, d.dept_code
                FROM announcements a
                LEFT JOIN departments d ON d.department_id = a.department_id
                ORDER BY a.is_pinned DESC, a.published_at DESC
                LIMIT 6
            ")->fetchAll();

            jsonResponse([
                'ok' => true,
                'engine' => 'PHP + MySQL (XAMPP)',
                'role' => 'Admin',
                'authority_level' => $authUser['authority_level'],
                'counts' => $counts,
                'feeStats' => $feeStats,
                'attendanceStats' => $attendanceStats,
                'deptBreakdown' => $deptBreakdown,
                'recentEnrollments' => $recentEnrollments,
                'announcements' => $announcements,
            ]);
            break;

        case 'meta':
            $meta = [
                'faculties'   => $pdo->query("SELECT faculty_id, faculty_code, faculty_name FROM faculties ORDER BY faculty_name")->fetchAll(),
                'departments' => $pdo->query("SELECT department_id, faculty_id, dept_code, dept_name FROM departments ORDER BY dept_name")->fetchAll(),
                'programs'    => $pdo->query("SELECT program_id, department_id, program_code, program_name FROM programs ORDER BY program_name")->fetchAll(),
                'semesters'   => $pdo->query("SELECT semester_id, semester_code, semester_name, is_current FROM semesters ORDER BY semester_id DESC")->fetchAll(),
                'classrooms'  => $pdo->query("SELECT cr.classroom_id, cr.room_number, cr.room_type, cr.capacity, b.building_code FROM classrooms cr JOIN buildings b ON b.building_id = cr.building_id ORDER BY b.building_code, cr.room_number")->fetchAll(),
                'courses'     => $pdo->query("SELECT course_id, course_code, course_title, credit_hours FROM courses ORDER BY course_code")->fetchAll(),
            ];

            if ($authUser['role'] === 'Admin') {
                $meta['teachers'] = $pdo->query("SELECT teacher_id, employee_no, CONCAT(first_name, ' ', last_name) AS full_name, department_id FROM teachers ORDER BY first_name")->fetchAll();
                $meta['students'] = $pdo->query("SELECT student_id, roll_number, CONCAT(first_name, ' ', last_name) AS full_name, program_id, department_id FROM students ORDER BY roll_number")->fetchAll();
                $meta['offerings'] = $pdo->query("SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code, co.teacher_id FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY co.offering_id DESC")->fetchAll();
                $meta['enrollments'] = $pdo->query("SELECT e.enrollment_id, s.roll_number, CONCAT(s.first_name,' ',s.last_name) AS student_name, c.course_code, co.section, co.offering_id FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY e.enrollment_id DESC")->fetchAll();
                $meta['exams'] = $pdo->query("SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code, co.offering_id FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY ex.exam_date DESC")->fetchAll();
                $meta['fee_structures'] = $pdo->query("SELECT fs.structure_id, p.program_id, p.program_code, sem.semester_id, sem.semester_code, (fs.tuition_fee + fs.lab_fee + fs.library_fee + fs.exam_fee) AS total_fee FROM fee_structures fs JOIN programs p ON p.program_id = fs.program_id JOIN semesters sem ON sem.semester_id = fs.semester_id")->fetchAll();
            } elseif ($authUser['role'] === 'Faculty') {
                $tid = (int)$authUser['teacher_id'];
                $st = $pdo->prepare("SELECT teacher_id, employee_no, CONCAT(first_name, ' ', last_name) AS full_name, department_id FROM teachers WHERE teacher_id = ?");
                $st->execute([$tid]);
                $meta['teachers'] = $st->fetchAll();

                $st = $pdo->prepare("SELECT DISTINCT s.student_id, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS full_name, s.program_id, s.department_id FROM students s JOIN enrollments e ON e.student_id = s.student_id JOIN course_offerings co ON co.offering_id = e.offering_id WHERE co.teacher_id = ? ORDER BY s.roll_number");
                $st->execute([$tid]);
                $meta['students'] = $st->fetchAll();

                $st = $pdo->prepare("SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code, co.teacher_id FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id WHERE co.teacher_id = ? ORDER BY c.course_code");
                $st->execute([$tid]);
                $meta['offerings'] = $st->fetchAll();

                $st = $pdo->prepare("SELECT e.enrollment_id, s.roll_number, CONCAT(s.first_name,' ',s.last_name) AS student_name, c.course_code, co.section, co.offering_id FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id WHERE co.teacher_id = ? ORDER BY s.roll_number");
                $st->execute([$tid]);
                $meta['enrollments'] = $st->fetchAll();

                $st = $pdo->prepare("SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code, co.offering_id FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id WHERE co.teacher_id = ? ORDER BY ex.exam_date DESC");
                $st->execute([$tid]);
                $meta['exams'] = $st->fetchAll();
                $meta['fee_structures'] = [];
            } else {
                $sid = (int)$authUser['student_id'];
                $st = $pdo->prepare("SELECT student_id, roll_number, CONCAT(first_name, ' ', last_name) AS full_name, program_id, department_id FROM students WHERE student_id = ?");
                $st->execute([$sid]);
                $meta['students'] = $st->fetchAll();
                $meta['teachers'] = [];
                $meta['offerings'] = $pdo->query("SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY c.course_code")->fetchAll();
                $st = $pdo->prepare("SELECT e.enrollment_id, s.roll_number, CONCAT(s.first_name,' ',s.last_name) AS student_name, c.course_code, co.section FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id WHERE e.student_id = ?");
                $st->execute([$sid]);
                $meta['enrollments'] = $st->fetchAll();
                $meta['exams'] = [];
                $meta['fee_structures'] = [];
            }

            jsonResponse(['ok' => true, 'meta' => $meta]);
            break;

        case 'students':
            if ($method === 'GET') {
                if ($authUser['role'] === 'Student') {
                    deny('Students can only view their own profile.');
                }
                if ($authUser['role'] === 'Faculty') {
                    $st = $pdo->prepare("
                        SELECT s.student_id, s.roll_number, s.first_name, s.last_name, s.email, s.current_semester, s.cgpa, s.status,
                               s.admission_category, s.scholarship_pct,
                               d.dept_code, d.dept_name, p.program_code, p.program_name,
                               GROUP_CONCAT(DISTINCT CONCAT(c.course_code, ' (', co.section, ')') SEPARATOR ', ') AS enrolled_courses
                        FROM students s
                        JOIN departments d ON d.department_id = s.department_id
                        JOIN programs p ON p.program_id = s.program_id
                        JOIN enrollments e ON e.student_id = s.student_id
                        JOIN course_offerings co ON co.offering_id = e.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        WHERE co.teacher_id = ? AND e.enrollment_status = 'Enrolled'
                        GROUP BY s.student_id
                        ORDER BY s.roll_number
                    ");
                    $st->execute([(int)$authUser['teacher_id']]);
                    jsonResponse(['ok' => true, 'rows' => $st->fetchAll(), 'scopedToFaculty' => true]);
                }
                $rows = $pdo->query("
                    SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name
                    FROM students s
                    JOIN departments d ON d.department_id = s.department_id
                    JOIN programs p ON p.program_id = s.program_id
                    ORDER BY s.student_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'rows' => $rows, 'scopedToFaculty' => false]);
            }

            if (!$perms['canManageStudents']) deny('Only Registrar / SuperAdmin can enroll new students.');
            $b = getJsonBody();
            $roll = trim((string)$b['roll_number']);
            $first = trim((string)$b['first_name']);
            $last = trim((string)$b['last_name']);
            $email = trim((string)$b['email']);
            $stmt = $pdo->prepare("
                INSERT INTO students (department_id, program_id, roll_number, first_name, last_name, email, phone, gender, date_of_birth, admission_date, current_semester, cgpa, address, status, admission_category, scholarship_pct)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                (int)$b['department_id'],
                (int)$b['program_id'],
                $roll,
                $first,
                $last,
                $email,
                $b['phone'] ?? null,
                $b['gender'] ?? 'Male',
                !empty($b['date_of_birth']) ? $b['date_of_birth'] : null,
                !empty($b['admission_date']) ? $b['admission_date'] : date('Y-m-d'),
                (int)($b['current_semester'] ?? 1),
                (float)($b['cgpa'] ?? 0.00),
                $b['address'] ?? null,
                $b['status'] ?? 'Active',
                $b['admission_category'] ?? 'Merit',
                (int)($b['scholarship_pct'] ?? 0),
            ]);
            $newStudentId = (int)$pdo->lastInsertId();
            $defaultPw = (string)($b['initial_password'] ?? 'pucit123');
            $uStmt = $pdo->prepare("
                INSERT INTO users (username, email, password_hash, role, authority_level, full_name, designation_label, student_id, teacher_id, is_active)
                VALUES (?, ?, ?, 'Student', 'Student', ?, 'Enrolled Student', ?, NULL, 1)
            ");
            $uStmt->execute([$roll, $email, hashPassword($defaultPw), "{$first} {$last}", $newStudentId]);
            jsonResponse(['ok' => true, 'id' => $newStudentId, 'login_username' => $roll, 'default_password' => $defaultPw]);
            break;

        case 'students_delete':
            if (!$perms['canManageStudents']) deny('Only Registrar / SuperAdmin can remove student records.');
            $b = getJsonBody();
            $pdo->prepare("DELETE FROM students WHERE student_id = ?")->execute([(int)$b['student_id']]);
            jsonResponse(['ok' => true]);
            break;

        case 'teachers':
            if ($method === 'GET') {
                $st = $pdo->prepare("
                    SELECT t.teacher_id, t.department_id, t.employee_no, t.first_name, t.last_name,
                           t.email, t.phone, t.designation, t.specialization, t.hire_date, t.status,
                           CASE WHEN ? = 1 OR (t.teacher_id = ?) THEN t.salary ELSE NULL END AS salary,
                           d.dept_code, d.dept_name
                    FROM teachers t
                    JOIN departments d ON d.department_id = t.department_id
                    ORDER BY t.teacher_id DESC
                ");
                $st->execute([$perms['canViewSalaries'] ? 1 : 0, (int)($authUser['teacher_id'] ?? 0)]);
                jsonResponse(['ok' => true, 'rows' => $st->fetchAll()]);
            }

            if (!$perms['canManageTeachers']) deny('Only Registrar / SuperAdmin can add faculty members.');
            $b = getJsonBody();
            $empNo = trim((string)$b['employee_no']);
            $first = trim((string)$b['first_name']);
            $last = trim((string)$b['last_name']);
            $email = trim((string)$b['email']);
            $designation = $b['designation'] ?? 'Lecturer';
            $stmt = $pdo->prepare("
                INSERT INTO teachers (department_id, employee_no, first_name, last_name, email, phone, designation, specialization, hire_date, salary, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                (int)$b['department_id'],
                $empNo,
                $first,
                $last,
                $email,
                $b['phone'] ?? null,
                $designation,
                $b['specialization'] ?? null,
                !empty($b['hire_date']) ? $b['hire_date'] : date('Y-m-d'),
                (float)($b['salary'] ?? 95000),
                $b['status'] ?? 'Active',
            ]);
            $newTeacherId = (int)$pdo->lastInsertId();
            $defaultPw = (string)($b['initial_password'] ?? 'pucit123');
            $uStmt = $pdo->prepare("
                INSERT INTO users (username, email, password_hash, role, authority_level, full_name, designation_label, student_id, teacher_id, is_active)
                VALUES (?, ?, ?, 'Faculty', 'Faculty', ?, ?, NULL, ?, 1)
            ");
            $uStmt->execute([$empNo, $email, hashPassword($defaultPw), "{$first} {$last}", $designation, $newTeacherId]);
            jsonResponse(['ok' => true, 'id' => $newTeacherId, 'login_username' => $empNo, 'default_password' => $defaultPw]);
            break;

        case 'teachers_delete':
            if (!$perms['canManageTeachers']) deny('Only Registrar / SuperAdmin can remove faculty records.');
            $b = getJsonBody();
            $pdo->prepare("DELETE FROM teachers WHERE teacher_id = ?")->execute([(int)$b['teacher_id']]);
            jsonResponse(['ok' => true]);
            break;

        case 'departments':
            if ($method === 'GET') {
                $departments = $pdo->query("
                    SELECT d.*, f.faculty_name,
                           (SELECT COUNT(*) FROM students s WHERE s.department_id = d.department_id) AS student_count,
                           (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.department_id) AS teacher_count,
                           (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.department_id) AS course_count
                    FROM departments d
                    JOIN faculties f ON f.faculty_id = d.faculty_id
                    ORDER BY d.dept_code
                ")->fetchAll();
                foreach ($departments as &$dept) {
                    $dept['photo_url'] = getDeptPhotoUrl((int)$dept['department_id']);
                }
                unset($dept);
                $programs = $pdo->query("
                    SELECT p.*, d.dept_code, d.dept_name
                    FROM programs p
                    JOIN departments d ON d.department_id = p.department_id
                    ORDER BY p.program_code
                ")->fetchAll();
                jsonResponse(['ok' => true, 'departments' => $departments, 'programs' => $programs]);
            }
            if (!$perms['canManageDepartments']) deny('Only Registrar / SuperAdmin can add departments.');
            $b = getJsonBody();
            $stmt = $pdo->prepare("INSERT INTO departments (faculty_id, dept_code, dept_name, hod_name, office_email, established_year) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                (int)$b['faculty_id'],
                trim((string)$b['dept_code']),
                trim((string)$b['dept_name']),
                trim((string)$b['hod_name']),
                $b['office_email'] ?? null,
                (int)($b['established_year'] ?? date('Y')),
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'dept_photo':
            if (!$perms['canManageDepartments']) deny('Only Administration can update department photos.');
            $b = getJsonBody();
            $deptId = (int)($b['department_id'] ?? 0);
            $dataUrl = (string)($b['data_url'] ?? '');
            if (!$deptId || !preg_match('/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i', $dataUrl, $m)) {
                jsonResponse(['ok' => false, 'error' => 'Invalid department ID or image format.'], 400);
            }
            $ext = strtolower($m[1]) === 'jpeg' ? 'jpg' : strtolower($m[1]);
            $bin = base64_decode($m[2], true);
            if ($bin === false || strlen($bin) > 10 * 1024 * 1024) {
                jsonResponse(['ok' => false, 'error' => 'Invalid or oversized image (max 10 MB).'], 400);
            }
            $dir = dirname(__DIR__) . '/assets/uploads/departments';
            if (!is_dir($dir)) mkdir($dir, 0775, true);
            removeDeptPhotoFiles($deptId);
            file_put_contents($dir . "/dept_{$deptId}.{$ext}", $bin);
            jsonResponse(['ok' => true, 'photo_url' => getDeptPhotoUrl($deptId)]);
            break;

        case 'dept_photo_delete':
            if (!$perms['canManageDepartments']) deny('Only Administration can remove department photos.');
            $b = getJsonBody();
            $deptId = (int)($b['department_id'] ?? 0);
            if (!$deptId) jsonResponse(['ok' => false, 'error' => 'Invalid department ID.'], 400);
            removeDeptPhotoFiles($deptId);
            jsonResponse(['ok' => true]);
            break;

        case 'courses':
            if ($method === 'GET') {
                $courses = $pdo->query("
                    SELECT c.*, d.dept_code, d.dept_name
                    FROM courses c
                    JOIN departments d ON d.department_id = c.department_id
                    ORDER BY c.course_code
                ")->fetchAll();
                $offerings = $pdo->query("
                    SELECT co.*, c.course_code, c.course_title, c.credit_hours,
                           sem.semester_name, CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
                           CONCAT(b.building_code, ' ', cr.room_number) AS room_label,
                           (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id AND e.enrollment_status = 'Enrolled') AS enrolled_count
                    FROM course_offerings co
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN semesters sem ON sem.semester_id = co.semester_id
                    JOIN teachers t ON t.teacher_id = co.teacher_id
                    JOIN classrooms cr ON cr.classroom_id = co.classroom_id
                    JOIN buildings b ON b.building_id = cr.building_id
                    ORDER BY c.course_code, co.section
                ")->fetchAll();

                if ($authUser['role'] === 'Student') {
                    $stE = $pdo->prepare("SELECT enrollment_id, offering_id, enrollment_status FROM enrollments WHERE student_id = ?");
                    $stE->execute([(int)$authUser['student_id']]);
                    $enrMap = [];
                    foreach ($stE->fetchAll() as $er) {
                        $enrMap[(int)$er['offering_id']] = $er;
                    }
                    foreach ($offerings as &$o) {
                        $mine = $enrMap[(int)$o['offering_id']] ?? null;
                        $o['is_enrolled'] = ($mine && $mine['enrollment_status'] === 'Enrolled') ? 1 : 0;
                        $o['my_enrollment_id'] = $mine ? (int)$mine['enrollment_id'] : null;
                        $o['my_enrollment_status'] = $mine ? $mine['enrollment_status'] : null;
                    }
                    unset($o);
                } elseif ($authUser['role'] === 'Faculty') {
                    $tid = (int)$authUser['teacher_id'];
                    foreach ($offerings as &$o) {
                        $o['is_mine'] = ((int)$o['teacher_id'] === $tid) ? 1 : 0;
                    }
                    unset($o);
                }

                jsonResponse(['ok' => true, 'courses' => $courses, 'offerings' => $offerings]);
            }
            if (!$perms['canManageCourses']) deny('Only Registrar / SuperAdmin can add courses.');
            $b = getJsonBody();
            $stmt = $pdo->prepare("INSERT INTO courses (department_id, course_code, course_title, credit_hours, course_type, description) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                (int)$b['department_id'],
                trim((string)$b['course_code']),
                trim((string)$b['course_title']),
                (int)($b['credit_hours'] ?? 3),
                $b['course_type'] ?? 'Core',
                $b['description'] ?? null,
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'offerings_create':
            if (!$perms['canManageCourses']) deny('Only Registrar / SuperAdmin can schedule class offerings.');
            $b = getJsonBody();
            $stmt = $pdo->prepare("
                INSERT INTO course_offerings (course_id, semester_id, teacher_id, classroom_id, section, schedule_slot, max_capacity)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                (int)$b['course_id'],
                (int)$b['semester_id'],
                (int)$b['teacher_id'],
                (int)$b['classroom_id'],
                strtoupper(trim((string)($b['section'] ?? 'A'))),
                trim((string)($b['schedule_slot'] ?? '')),
                (int)($b['max_capacity'] ?? 50),
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'enroll_self':
            if ($authUser['role'] !== 'Student') deny('Self course registration is for students.');
            $b = getJsonBody();
            $sid = (int)$authUser['student_id'];
            $offeringId = (int)($b['offering_id'] ?? 0);
            $action = ($b['action'] ?? 'enroll') === 'drop' ? 'drop' : 'enroll';

            $stOff = $pdo->prepare("SELECT * FROM course_offerings WHERE offering_id = ?");
            $stOff->execute([$offeringId]);
            $offering = $stOff->fetch();
            if (!$offering) jsonResponse(['ok' => false, 'error' => 'Course offering not found.'], 404);

            $stEx = $pdo->prepare("SELECT * FROM enrollments WHERE student_id = ? AND offering_id = ?");
            $stEx->execute([$sid, $offeringId]);
            $existing = $stEx->fetch();

            if ($action === 'drop') {
                if (!$existing || $existing['enrollment_status'] !== 'Enrolled') {
                    jsonResponse(['ok' => false, 'error' => 'You are not currently enrolled in this section.'], 400);
                }
                $pdo->prepare("UPDATE enrollments SET enrollment_status = 'Dropped' WHERE enrollment_id = ?")->execute([(int)$existing['enrollment_id']]);
                jsonResponse(['ok' => true, 'message' => 'Course dropped from your semester registration.']);
            }

            $stCnt = $pdo->prepare("SELECT COUNT(*) FROM enrollments WHERE offering_id = ? AND enrollment_status = 'Enrolled'");
            $stCnt->execute([$offeringId]);
            if ((int)$stCnt->fetchColumn() >= (int)$offering['max_capacity']) {
                jsonResponse(['ok' => false, 'error' => 'This section has reached maximum seat capacity.'], 400);
            }
            if ($existing) {
                if ($existing['enrollment_status'] === 'Enrolled') {
                    jsonResponse(['ok' => false, 'error' => 'You are already enrolled in this section.'], 400);
                }
                $pdo->prepare("UPDATE enrollments SET enrollment_status = 'Enrolled', enrolled_date = CURDATE() WHERE enrollment_id = ?")->execute([(int)$existing['enrollment_id']]);
                jsonResponse(['ok' => true, 'message' => 'Re-enrolled in course section successfully.']);
            }
            $pdo->prepare("INSERT INTO enrollments (student_id, offering_id, enrolled_date, enrollment_status) VALUES (?, ?, CURDATE(), 'Enrolled')")->execute([$sid, $offeringId]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Course registered successfully.']);
            break;

        case 'admin_enroll':
            if (!$perms['canManageStudents']) deny('Only Registrar / SuperAdmin can enroll students into sections.');
            $b = getJsonBody();
            $sid = (int)$b['student_id'];
            $offeringId = (int)$b['offering_id'];
            $stEx = $pdo->prepare("SELECT * FROM enrollments WHERE student_id = ? AND offering_id = ?");
            $stEx->execute([$sid, $offeringId]);
            $existing = $stEx->fetch();
            if ($existing) {
                $pdo->prepare("UPDATE enrollments SET enrollment_status = 'Enrolled' WHERE enrollment_id = ?")->execute([(int)$existing['enrollment_id']]);
                jsonResponse(['ok' => true, 'id' => (int)$existing['enrollment_id']]);
            }
            $pdo->prepare("INSERT INTO enrollments (student_id, offering_id, enrolled_date, enrollment_status) VALUES (?, ?, CURDATE(), 'Enrolled')")->execute([$sid, $offeringId]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'course_roster':
            if ($authUser['role'] === 'Student') deny('Students cannot view class rosters.');
            $offeringId = (int)($_GET['offering_id'] ?? 0);
            $stOff = $pdo->prepare("
                SELECT co.*, c.course_code, c.course_title, sem.semester_name,
                       CONCAT(t.first_name, ' ', t.last_name) AS teacher_name
                FROM course_offerings co
                JOIN courses c ON c.course_id = co.course_id
                JOIN semesters sem ON sem.semester_id = co.semester_id
                JOIN teachers t ON t.teacher_id = co.teacher_id
                WHERE co.offering_id = ?
            ");
            $stOff->execute([$offeringId]);
            $offering = $stOff->fetch();
            if (!$offering) jsonResponse(['ok' => false, 'error' => 'Class offering not found.'], 404);
            if ($authUser['role'] === 'Faculty' && (int)$offering['teacher_id'] !== (int)$authUser['teacher_id']) {
                deny('You can only view student rosters for your own assigned sections.');
            }
            $stRos = $pdo->prepare("
                SELECT e.enrollment_id, e.enrollment_status, s.student_id, s.roll_number,
                       CONCAT(s.first_name, ' ', s.last_name) AS student_name, s.email, s.current_semester,
                       p.program_code,
                       (SELECT COUNT(*) FROM attendance a WHERE a.enrollment_id = e.enrollment_id) AS att_total,
                       (SELECT SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) FROM attendance a WHERE a.enrollment_id = e.enrollment_id) AS att_present
                FROM enrollments e
                JOIN students s ON s.student_id = e.student_id
                JOIN programs p ON p.program_id = s.program_id
                WHERE e.offering_id = ? AND e.enrollment_status = 'Enrolled'
                ORDER BY s.roll_number
            ");
            $stRos->execute([$offeringId]);
            jsonResponse(['ok' => true, 'offering' => $offering, 'roster' => $stRos->fetchAll()]);
            break;

        case 'attendance':
            if ($method === 'GET') {
                if ($authUser['role'] === 'Student') {
                    $sid = (int)$authUser['student_id'];
                    $st = $pdo->prepare("
                        SELECT a.*, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                               c.course_code, c.course_title, co.section
                        FROM attendance a
                        JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                        JOIN students s ON s.student_id = e.student_id
                        JOIN course_offerings co ON co.offering_id = e.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        WHERE e.student_id = ?
                        ORDER BY a.class_date DESC, a.attendance_id DESC
                    ");
                    $st->execute([$sid]);
                    $rows = $st->fetchAll();

                    $stSum = $pdo->prepare("
                        SELECT c.course_code, c.course_title, co.section,
                               COUNT(a.attendance_id) AS total_classes,
                               SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count,
                               SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_count,
                               SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END) AS late_count
                        FROM enrollments e
                        JOIN course_offerings co ON co.offering_id = e.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        LEFT JOIN attendance a ON a.enrollment_id = e.enrollment_id
                        WHERE e.student_id = ? AND e.enrollment_status = 'Enrolled'
                        GROUP BY e.enrollment_id, c.course_code, c.course_title, co.section
                        ORDER BY c.course_code
                    ");
                    $stSum->execute([$sid]);
                    jsonResponse(['ok' => true, 'rows' => $rows, 'summary' => $stSum->fetchAll()]);
                }
                if ($authUser['role'] === 'Faculty') {
                    $st = $pdo->prepare("
                        SELECT a.*, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                               c.course_code, c.course_title, co.section
                        FROM attendance a
                        JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                        JOIN students s ON s.student_id = e.student_id
                        JOIN course_offerings co ON co.offering_id = e.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        WHERE co.teacher_id = ?
                        ORDER BY a.class_date DESC, a.attendance_id DESC
                    ");
                    $st->execute([(int)$authUser['teacher_id']]);
                    jsonResponse(['ok' => true, 'rows' => $st->fetchAll()]);
                }
                $rows = $pdo->query("
                    SELECT a.*, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                           c.course_code, c.course_title, co.section
                    FROM attendance a
                    JOIN enrollments e ON e.enrollment_id = a.enrollment_id
                    JOIN students s ON s.student_id = e.student_id
                    JOIN course_offerings co ON co.offering_id = e.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    ORDER BY a.class_date DESC, a.attendance_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'rows' => $rows]);
            }

            if (!$perms['canMarkAttendance']) deny('You do not have permission to mark attendance.');
            $b = getJsonBody();
            $enrId = (int)$b['enrollment_id'];
            if ($authUser['role'] === 'Faculty') {
                $stOwn = $pdo->prepare("SELECT co.teacher_id FROM enrollments e JOIN course_offerings co ON co.offering_id = e.offering_id WHERE e.enrollment_id = ?");
                $stOwn->execute([$enrId]);
                $ownerTid = $stOwn->fetchColumn();
                if (!$ownerTid || (int)$ownerTid !== (int)$authUser['teacher_id']) {
                    deny('You can only mark attendance for students enrolled in your own courses.');
                }
            }
            $stmt = $pdo->prepare("
                INSERT INTO attendance (enrollment_id, class_date, status, remarks)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE status = VALUES(status), remarks = VALUES(remarks)
            ");
            $stmt->execute([
                $enrId,
                !empty($b['class_date']) ? $b['class_date'] : date('Y-m-d'),
                $b['status'] ?? 'Present',
                !empty($b['remarks']) ? $b['remarks'] : null,
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'attendance_bulk':
            if (!$perms['canMarkAttendance']) deny('You do not have permission to mark class attendance.');
            $b = getJsonBody();
            $offeringId = (int)($b['offering_id'] ?? 0);
            $classDate = (string)($b['class_date'] ?? date('Y-m-d'));
            $records = is_array($b['records'] ?? null) ? $b['records'] : [];
            if (!$offeringId || count($records) === 0) {
                jsonResponse(['ok' => false, 'error' => 'Missing offering or attendance records.'], 400);
            }
            $stOff = $pdo->prepare("SELECT teacher_id FROM course_offerings WHERE offering_id = ?");
            $stOff->execute([$offeringId]);
            $offTid = $stOff->fetchColumn();
            if ($offTid === false) jsonResponse(['ok' => false, 'error' => 'Offering not found.'], 404);
            if ($authUser['role'] === 'Faculty' && (int)$offTid !== (int)$authUser['teacher_id']) {
                deny('You can only mark attendance for your own assigned sections.');
            }

            $chk = $pdo->prepare("SELECT enrollment_id FROM enrollments WHERE enrollment_id = ? AND offering_id = ?");
            $upsert = $pdo->prepare("
                INSERT INTO attendance (enrollment_id, class_date, status, remarks)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE status = VALUES(status), remarks = VALUES(remarks)
            ");
            $saved = 0;
            foreach ($records as $rec) {
                $eid = (int)($rec['enrollment_id'] ?? 0);
                $chk->execute([$eid, $offeringId]);
                if (!$chk->fetchColumn()) continue;
                $upsert->execute([$eid, $classDate, $rec['status'] ?? 'Present', !empty($rec['remarks']) ? $rec['remarks'] : null]);
                $saved++;
            }
            jsonResponse(['ok' => true, 'saved' => $saved, 'message' => "Saved attendance for {$saved} students on {$classDate}."]);
            break;

        case 'exams':
            if ($method === 'GET') {
                if ($authUser['role'] === 'Student') {
                    $sid = (int)$authUser['student_id'];
                    $stEx = $pdo->prepare("
                        SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                               CONCAT(t.first_name, ' ', t.last_name) AS teacher_name
                        FROM exams ex
                        JOIN course_offerings co ON co.offering_id = ex.offering_id
                        JOIN enrollments e ON e.offering_id = co.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        JOIN semesters sem ON sem.semester_id = co.semester_id
                        JOIN teachers t ON t.teacher_id = co.teacher_id
                        WHERE e.student_id = ? AND e.enrollment_status = 'Enrolled'
                        ORDER BY ex.exam_date DESC
                    ");
                    $stEx->execute([$sid]);
                    $stRes = $pdo->prepare("
                        SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks, ex.weightage_pct,
                               c.course_code, c.course_title, c.credit_hours,
                               s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name
                        FROM results r
                        JOIN exams ex ON ex.exam_id = r.exam_id
                        JOIN course_offerings co ON co.offering_id = ex.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        JOIN students s ON s.student_id = r.student_id
                        WHERE r.student_id = ?
                        ORDER BY ex.exam_date DESC, r.result_id DESC
                    ");
                    $stRes->execute([$sid]);
                    jsonResponse(['ok' => true, 'exams' => $stEx->fetchAll(), 'results' => $stRes->fetchAll()]);
                }
                if ($authUser['role'] === 'Faculty') {
                    $tid = (int)$authUser['teacher_id'];
                    $stEx = $pdo->prepare("
                        SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                               (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
                        FROM exams ex
                        JOIN course_offerings co ON co.offering_id = ex.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        JOIN semesters sem ON sem.semester_id = co.semester_id
                        WHERE co.teacher_id = ?
                        ORDER BY ex.exam_date DESC
                    ");
                    $stEx->execute([$tid]);
                    $stRes = $pdo->prepare("
                        SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks,
                               c.course_code, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name
                        FROM results r
                        JOIN exams ex ON ex.exam_id = r.exam_id
                        JOIN course_offerings co ON co.offering_id = ex.offering_id
                        JOIN courses c ON c.course_id = co.course_id
                        JOIN students s ON s.student_id = r.student_id
                        WHERE co.teacher_id = ?
                        ORDER BY r.result_id DESC
                    ");
                    $stRes->execute([$tid]);
                    jsonResponse(['ok' => true, 'exams' => $stEx->fetchAll(), 'results' => $stRes->fetchAll()]);
                }
                $exams = $pdo->query("
                    SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                           (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
                    FROM exams ex
                    JOIN course_offerings co ON co.offering_id = ex.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN semesters sem ON sem.semester_id = co.semester_id
                    ORDER BY ex.exam_date DESC
                ")->fetchAll();
                $results = $pdo->query("
                    SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks,
                           c.course_code, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name
                    FROM results r
                    JOIN exams ex ON ex.exam_id = r.exam_id
                    JOIN course_offerings co ON co.offering_id = ex.offering_id
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN students s ON s.student_id = r.student_id
                    ORDER BY r.result_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'exams' => $exams, 'results' => $results]);
            }

            if (!$perms['canManageExams']) deny('You do not have authority to manage exams or grades.');
            $b = getJsonBody();
            if (($b['kind'] ?? 'exam') === 'result') {
                $examId = (int)$b['exam_id'];
                $exStmt = $pdo->prepare("SELECT ex.total_marks, co.teacher_id FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id WHERE ex.exam_id = ?");
                $exStmt->execute([$examId]);
                $exRow = $exStmt->fetch();
                if (!$exRow) jsonResponse(['ok' => false, 'error' => 'Exam not found.'], 404);
                if ($authUser['role'] === 'Faculty' && (int)$exRow['teacher_id'] !== (int)$authUser['teacher_id']) {
                    deny('You can only enter marks for examinations in your own courses.');
                }
                $totalMarks = (float)($exRow['total_marks'] ?: 100);
                $marks = (float)$b['marks_obtained'];
                if ($marks < 0 || $marks > $totalMarks) {
                    jsonResponse(['ok' => false, 'error' => "Marks must be between 0 and {$totalMarks}."], 400);
                }
                [$letter, $points] = computeGrade($marks, $totalMarks);
                $stmt = $pdo->prepare("
                    INSERT INTO results (exam_id, student_id, marks_obtained, grade_letter, grade_points, remarks)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                      marks_obtained = VALUES(marks_obtained),
                      grade_letter = VALUES(grade_letter),
                      grade_points = VALUES(grade_points),
                      remarks = VALUES(remarks)
                ");
                $stmt->execute([$examId, (int)$b['student_id'], $marks, $letter, $points, !empty($b['remarks']) ? $b['remarks'] : null]);
                jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            } else {
                $offeringId = (int)$b['offering_id'];
                if ($authUser['role'] === 'Faculty') {
                    $stOff = $pdo->prepare("SELECT teacher_id FROM course_offerings WHERE offering_id = ?");
                    $stOff->execute([$offeringId]);
                    if ((int)$stOff->fetchColumn() !== (int)$authUser['teacher_id']) {
                        deny('You can only schedule exams for your own assigned courses.');
                    }
                }
                $stmt = $pdo->prepare("INSERT INTO exams (offering_id, exam_title, exam_type, exam_date, total_marks, weightage_pct) VALUES (?, ?, ?, ?, ?, ?)");
                $stmt->execute([
                    $offeringId,
                    trim((string)$b['exam_title']),
                    $b['exam_type'] ?? 'Midterm',
                    !empty($b['exam_date']) ? $b['exam_date'] : date('Y-m-d'),
                    (float)($b['total_marks'] ?? 50),
                    (float)($b['weightage_pct'] ?? 30),
                ]);
                jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            }
            break;

        case 'transcript':
            if (!$perms['canViewTranscript']) deny('You do not have authority to view student transcripts.');
            $reqSid = (int)($_GET['student_id'] ?? 0);
            $targetSid = $authUser['role'] === 'Student' ? (int)$authUser['student_id'] : ($reqSid ?: 1);

            $stStu = $pdo->prepare("
                SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
                FROM students s
                JOIN departments d ON d.department_id = s.department_id
                JOIN programs p ON p.program_id = s.program_id
                WHERE s.student_id = ?
            ");
            $stStu->execute([$targetSid]);
            $student = $stStu->fetch();
            if (!$student) jsonResponse(['ok' => false, 'error' => 'Student not found.'], 404);

            $stCg = $pdo->prepare("
                SELECT c.course_code, c.course_title, c.credit_hours, c.course_type,
                       sem.semester_code, sem.semester_name, co.section,
                       COALESCE(ROUND(AVG(r.marks_obtained / ex.total_marks * 100.0), 1), 0) AS avg_pct,
                       COUNT(r.result_id) AS graded_items
                FROM enrollments e
                JOIN course_offerings co ON co.offering_id = e.offering_id
                JOIN courses c ON c.course_id = co.course_id
                JOIN semesters sem ON sem.semester_id = co.semester_id
                LEFT JOIN exams ex ON ex.offering_id = co.offering_id
                LEFT JOIN results r ON r.exam_id = ex.exam_id AND r.student_id = e.student_id
                WHERE e.student_id = ? AND e.enrollment_status IN ('Enrolled', 'Completed')
                GROUP BY e.enrollment_id, c.course_code, c.course_title, c.credit_hours, c.course_type, sem.semester_code, sem.semester_name, co.section
                ORDER BY sem.semester_id, c.course_code
            ");
            $stCg->execute([$targetSid]);
            $courseGrades = $stCg->fetchAll();
            $weightedPts = 0.0;
            $gradedCredits = 0;
            foreach ($courseGrades as &$cg) {
                if ((int)$cg['graded_items'] === 0) {
                    $cg['grade_letter'] = 'IP';
                    $cg['grade_points'] = null;
                } else {
                    [$letter, $gp] = computeGrade((float)$cg['avg_pct'], 100.0);
                    $cg['grade_letter'] = $letter;
                    $cg['grade_points'] = $gp;
                    $weightedPts += $gp * (int)$cg['credit_hours'];
                    $gradedCredits += (int)$cg['credit_hours'];
                }
            }
            unset($cg);
            $termGpa = $gradedCredits > 0 ? round($weightedPts / $gradedCredits, 2) : (float)$student['cgpa'];
            jsonResponse(['ok' => true, 'student' => $student, 'courseGrades' => $courseGrades, 'termGpa' => $termGpa, 'gradedCredits' => $gradedCredits]);
            break;

        case 'fees':
            if (!$perms['canViewFees']) deny('Fee records are restricted to Students and Accounts/Administration.');
            if ($method === 'GET') {
                $isStu = $authUser['role'] === 'Student';
                $sid = (int)($authUser['student_id'] ?? 0);
                $vSql = "
                    SELECT fv.*, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                           s.current_semester, s.admission_category, s.scholarship_pct,
                           p.program_code, p.program_name, sem.semester_name,
                           fs.tuition_fee, fs.lab_fee, fs.library_fee, fs.exam_fee,
                           COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount
                    FROM fee_vouchers fv
                    JOIN students s ON s.student_id = fv.student_id
                    JOIN programs p ON p.program_id = s.program_id
                    JOIN semesters sem ON sem.semester_id = fv.semester_id
                    JOIN fee_structures fs ON fs.structure_id = fv.structure_id
                    " . ($isStu ? "WHERE fv.student_id = ?" : "") . "
                    ORDER BY fv.voucher_id DESC
                ";
                $stV = $pdo->prepare($vSql);
                $stV->execute($isStu ? [$sid] : []);

                $pSql = "
                    SELECT fp.*, fv.voucher_no, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name
                    FROM fee_payments fp
                    JOIN fee_vouchers fv ON fv.voucher_id = fp.voucher_id
                    JOIN students s ON s.student_id = fv.student_id
                    " . ($isStu ? "WHERE fv.student_id = ?" : "") . "
                    ORDER BY fp.payment_date DESC, fp.payment_id DESC
                ";
                $stP = $pdo->prepare($pSql);
                $stP->execute($isStu ? [$sid] : []);
                jsonResponse(['ok' => true, 'vouchers' => $stV->fetchAll(), 'payments' => $stP->fetchAll()]);
            }

            if (!$perms['canManageFees']) deny('Only Accounts Office / Administration can post fee payments.');
            $b = getJsonBody();
            $voucherId = (int)$b['voucher_id'];
            $amountPaid = (float)$b['amount_paid'];
            $stmt = $pdo->prepare("INSERT INTO fee_payments (voucher_id, amount_paid, payment_date, payment_method, reference_no, received_by) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                $voucherId,
                $amountPaid,
                !empty($b['payment_date']) ? $b['payment_date'] : date('Y-m-d'),
                $b['payment_method'] ?? 'Bank Challan',
                trim((string)$b['reference_no']),
                !empty($b['received_by']) ? $b['received_by'] : ($authUser['full_name'] ?? 'Accounts Office'),
            ]);
            $vRow = $pdo->prepare("SELECT fv.total_amount, COALESCE((SELECT SUM(amount_paid) FROM fee_payments WHERE voucher_id = fv.voucher_id), 0) AS paid FROM fee_vouchers fv WHERE fv.voucher_id = ?");
            $vRow->execute([$voucherId]);
            $vData = $vRow->fetch();
            if ($vData) {
                $newStatus = ((float)$vData['paid'] >= (float)$vData['total_amount']) ? 'Paid' : (((float)$vData['paid'] > 0) ? 'Partial' : 'Unpaid');
                $pdo->prepare("UPDATE fee_vouchers SET voucher_status = ? WHERE voucher_id = ?")->execute([$newStatus, $voucherId]);
            }
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'fee_voucher_issue':
            if (!$perms['canManageFees']) deny('Only Accounts Office / Administration can issue fee challans.');
            $b = getJsonBody();
            $sid = (int)$b['student_id'];
            $semId = (int)$b['semester_id'];
            $stS = $pdo->prepare("SELECT student_id, program_id FROM students WHERE student_id = ?");
            $stS->execute([$sid]);
            $stu = $stS->fetch();
            if (!$stu) jsonResponse(['ok' => false, 'error' => 'Student not found.'], 404);

            $stFs = $pdo->prepare("SELECT * FROM fee_structures WHERE program_id = ? AND semester_id = ? LIMIT 1");
            $stFs->execute([(int)$stu['program_id'], $semId]);
            $fsRow = $stFs->fetch();
            if (!$fsRow) {
                $stFs2 = $pdo->prepare("SELECT * FROM fee_structures WHERE program_id = ? ORDER BY semester_id DESC LIMIT 1");
                $stFs2->execute([(int)$stu['program_id']]);
                $fsRow = $stFs2->fetch();
            }
            if (!$fsRow) jsonResponse(['ok' => false, 'error' => 'No fee structure defined for this program.'], 400);

            $total = (float)$fsRow['tuition_fee'] + (float)$fsRow['lab_fee'] + (float)$fsRow['library_fee'] + (float)$fsRow['exam_fee'];
            $voucherNo = (string)($b['voucher_no'] ?? ('PUCIT-' . date('Y') . '-' . substr((string)time(), -4)));
            $issueDate = !empty($b['issue_date']) ? $b['issue_date'] : date('Y-m-d');
            $dueDate = !empty($b['due_date']) ? $b['due_date'] : date('Y-m-d', strtotime('+' . ((int)$fsRow['due_days'] ?: 21) . ' days'));
            $pdo->prepare("INSERT INTO fee_vouchers (student_id, semester_id, structure_id, voucher_no, total_amount, issue_date, due_date, voucher_status) VALUES (?, ?, ?, ?, ?, ?, ?, 'Unpaid')")
                ->execute([$sid, $semId, (int)$fsRow['structure_id'], $voucherNo, $total, $issueDate, $dueDate]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId(), 'voucher_no' => $voucherNo, 'total_amount' => $total]);
            break;

        case 'announcements':
            if ($method === 'GET') {
                if ($authUser['role'] === 'Admin') {
                    $rows = $pdo->query("
                        SELECT a.*, d.dept_code, u.full_name AS posted_by_name
                        FROM announcements a
                        LEFT JOIN departments d ON d.department_id = a.department_id
                        LEFT JOIN users u ON u.user_id = a.posted_by_user_id
                        ORDER BY a.is_pinned DESC, a.published_at DESC
                    ")->fetchAll();
                } else {
                    $deptId = 0;
                    if ($authUser['role'] === 'Student') {
                        $stD = $pdo->prepare("SELECT department_id FROM students WHERE student_id = ?");
                        $stD->execute([(int)$authUser['student_id']]);
                        $deptId = (int)$stD->fetchColumn();
                    } else {
                        $stD = $pdo->prepare("SELECT department_id FROM teachers WHERE teacher_id = ?");
                        $stD->execute([(int)$authUser['teacher_id']]);
                        $deptId = (int)$stD->fetchColumn();
                    }
                    $stA = $pdo->prepare("
                        SELECT a.*, d.dept_code, u.full_name AS posted_by_name
                        FROM announcements a
                        LEFT JOIN departments d ON d.department_id = a.department_id
                        LEFT JOIN users u ON u.user_id = a.posted_by_user_id
                        WHERE a.target_role IN ('All', ?)
                          AND (a.department_id IS NULL OR a.department_id = ?)
                        ORDER BY a.is_pinned DESC, a.published_at DESC
                    ");
                    $stA->execute([$authUser['role'], $deptId]);
                    $rows = $stA->fetchAll();
                }
                jsonResponse(['ok' => true, 'rows' => $rows]);
            }

            if (!$perms['canManageAnnouncements']) deny('Only Administration can publish campus announcements.');
            $b = getJsonBody();
            $pdo->prepare("
                INSERT INTO announcements (title, body, category, target_role, department_id, posted_by_user_id, is_pinned, published_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
            ")->execute([
                trim((string)$b['title']),
                trim((string)$b['body']),
                $b['category'] ?? 'Academic',
                $b['target_role'] ?? 'All',
                !empty($b['department_id']) ? (int)$b['department_id'] : null,
                (int)$authUser['user_id'],
                !empty($b['is_pinned']) ? 1 : 0,
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'announcements_delete':
            if (!$perms['canManageAnnouncements']) deny('Only Administration can remove announcements.');
            $b = getJsonBody();
            $pdo->prepare("DELETE FROM announcements WHERE announcement_id = ?")->execute([(int)$b['announcement_id']]);
            jsonResponse(['ok' => true]);
            break;

        case 'users':
            if (!$perms['canManageUsers']) deny('Only SuperAdmin / Registrar can manage portal accounts & authorities.');
            if ($method === 'GET') {
                $rows = $pdo->query("
                    SELECT user_id, username, email, role, authority_level, full_name, designation_label,
                           student_id, teacher_id, is_active, last_login, created_at
                    FROM users
                    ORDER BY FIELD(role, 'Admin', 'Faculty', 'Student'), user_id ASC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'rows' => $rows]);
            }
            $b = getJsonBody();
            $targetId = (int)($b['user_id'] ?? 0);
            $action = (string)($b['action'] ?? '');
            if (!$targetId) jsonResponse(['ok' => false, 'error' => 'Missing user_id.'], 400);

            if ($action === 'toggle_active') {
                if ($targetId === (int)$authUser['user_id']) {
                    jsonResponse(['ok' => false, 'error' => 'You cannot deactivate your own active Admin account.'], 400);
                }
                $pdo->prepare("UPDATE users SET is_active = IF(is_active = 1, 0, 1) WHERE user_id = ?")->execute([$targetId]);
                $pdo->prepare("DELETE FROM user_sessions WHERE user_id = ?")->execute([$targetId]);
                jsonResponse(['ok' => true, 'message' => 'Account status updated.']);
            }
            if ($action === 'reset_password') {
                $pw = (string)($b['new_password'] ?? 'pucit123');
                if (strlen($pw) < 6) jsonResponse(['ok' => false, 'error' => 'Password must be at least 6 characters.'], 400);
                $pdo->prepare("UPDATE users SET password_hash = ? WHERE user_id = ?")->execute([hashPassword($pw), $targetId]);
                jsonResponse(['ok' => true, 'message' => "Password reset to \"{$pw}\"."]);
            }
            if ($action === 'update_authority') {
                $authLevel = (string)($b['authority_level'] ?? '');
                $allowed = ['SuperAdmin', 'Registrar', 'Controller', 'Accounts', 'Faculty', 'Student'];
                if (!in_array($authLevel, $allowed, true)) jsonResponse(['ok' => false, 'error' => 'Invalid authority level.'], 400);
                $pdo->prepare("UPDATE users SET authority_level = ? WHERE user_id = ?")->execute([$authLevel, $targetId]);
                jsonResponse(['ok' => true, 'message' => 'Authority level updated.']);
            }
            jsonResponse(['ok' => false, 'error' => 'Unknown user action.'], 400);
            break;

        case 'schema':
            if (!$perms['canUseSqlConsole']) deny('Database schema inspector is restricted to Campus Administration.');
            $tablesStmt = $pdo->query("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name");
            $tableNames = $tablesStmt->fetchAll(PDO::FETCH_COLUMN);
            $tables = [];
            foreach ($tableNames as $tbl) {
                $colsStmt = $pdo->prepare("
                    SELECT column_name AS name, column_type AS type, is_nullable AS nullable, column_key AS col_key, column_default AS def
                    FROM information_schema.columns
                    WHERE table_schema = DATABASE() AND table_name = ?
                    ORDER BY ordinal_position
                ");
                $colsStmt->execute([$tbl]);
                $fkStmt = $pdo->prepare("
                    SELECT column_name AS from_col, referenced_table_name AS to_table, referenced_column_name AS to_col
                    FROM information_schema.key_column_usage
                    WHERE table_schema = DATABASE() AND table_name = ? AND referenced_table_name IS NOT NULL
                ");
                $fkStmt->execute([$tbl]);
                $count = (int)$pdo->query("SELECT COUNT(*) FROM `" . str_replace('`', '', $tbl) . "`")->fetchColumn();
                $tables[] = [
                    'name'        => $tbl,
                    'rowCount'    => $count,
                    'columns'     => $colsStmt->fetchAll(),
                    'foreignKeys' => $fkStmt->fetchAll(),
                ];
            }
            jsonResponse(['ok' => true, 'engine' => 'MySQL', 'tables' => $tables]);
            break;

        case 'sql':
            if (!$perms['canUseSqlConsole']) deny('SQL Query Console is restricted to Campus Administration / DBA.');
            $b = getJsonBody();
            $sql = trim((string)($b['query'] ?? ''));
            if ($sql === '') {
                jsonResponse(['ok' => false, 'error' => 'Please enter an SQL statement to run.'], 400);
            }
            $start = microtime(true);
            $stmt = $pdo->query($sql);
            $elapsedMs = round((microtime(true) - $start) * 1000, 2);
            $hasRows = $stmt->columnCount() > 0;
            if ($hasRows) {
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
                $columns = [];
                for ($i = 0; $i < $stmt->columnCount(); $i++) {
                    $metaCol = $stmt->getColumnMeta($i);
                    $columns[] = $metaCol['name'] ?? ("col_$i");
                }
                jsonResponse([
                    'ok'           => true,
                    'type'         => 'resultset',
                    'columns'      => $columns,
                    'rows'         => $rows,
                    'rowCount'     => count($rows),
                    'affectedRows' => count($rows),
                    'elapsedMs'    => $elapsedMs,
                ]);
            } else {
                $affected = $stmt->rowCount();
                jsonResponse([
                    'ok'           => true,
                    'type'         => 'mutation',
                    'columns'      => [],
                    'rows'         => [],
                    'rowCount'     => 0,
                    'affectedRows' => $affected,
                    'elapsedMs'    => $elapsedMs,
                    'message'      => "Query executed successfully. Affected rows: {$affected}.",
                ]);
            }
            break;

        default:
            jsonResponse(['ok' => false, 'error' => "Unknown endpoint: $endpoint"], 404);
    }
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'error' => $e->getMessage()], 400);
}

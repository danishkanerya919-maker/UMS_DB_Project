<?php
// ============================================================================
// University Management System (UMS) - PHP REST & SQL Console API (XAMPP/MySQL)
// ============================================================================

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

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

try {
    switch ($endpoint) {
        case 'dashboard':
            $counts = [
                'students'    => (int)$pdo->query("SELECT COUNT(*) FROM students")->fetchColumn(),
                'teachers'    => (int)$pdo->query("SELECT COUNT(*) FROM teachers")->fetchColumn(),
                'departments' => (int)$pdo->query("SELECT COUNT(*) FROM departments")->fetchColumn(),
                'courses'     => (int)$pdo->query("SELECT COUNT(*) FROM courses")->fetchColumn(),
                'enrollments' => (int)$pdo->query("SELECT COUNT(*) FROM enrollments")->fetchColumn(),
                'exams'       => (int)$pdo->query("SELECT COUNT(*) FROM exams")->fetchColumn(),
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

            jsonResponse([
                'ok' => true,
                'engine' => 'PHP + MySQL (XAMPP)',
                'counts' => $counts,
                'feeStats' => $feeStats,
                'attendanceStats' => $attendanceStats,
                'deptBreakdown' => $deptBreakdown,
                'recentEnrollments' => $recentEnrollments,
            ]);
            break;

        case 'meta':
            $meta = [
                'faculties'   => $pdo->query("SELECT faculty_id, faculty_code, faculty_name FROM faculties ORDER BY faculty_name")->fetchAll(),
                'departments' => $pdo->query("SELECT department_id, faculty_id, dept_code, dept_name FROM departments ORDER BY dept_name")->fetchAll(),
                'programs'    => $pdo->query("SELECT program_id, department_id, program_code, program_name FROM programs ORDER BY program_name")->fetchAll(),
                'semesters'   => $pdo->query("SELECT semester_id, semester_code, semester_name, is_current FROM semesters ORDER BY semester_id DESC")->fetchAll(),
                'classrooms'  => $pdo->query("SELECT cr.classroom_id, cr.room_number, cr.room_type, b.building_code FROM classrooms cr JOIN buildings b ON b.building_id = cr.building_id ORDER BY b.building_code, cr.room_number")->fetchAll(),
                'teachers'    => $pdo->query("SELECT teacher_id, employee_no, CONCAT(first_name, ' ', last_name) AS full_name, department_id FROM teachers ORDER BY first_name")->fetchAll(),
                'students'    => $pdo->query("SELECT student_id, roll_number, CONCAT(first_name, ' ', last_name) AS full_name, program_id, department_id FROM students ORDER BY roll_number")->fetchAll(),
                'courses'     => $pdo->query("SELECT course_id, course_code, course_title, credit_hours FROM courses ORDER BY course_code")->fetchAll(),
                'offerings'   => $pdo->query("SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY co.offering_id DESC")->fetchAll(),
                'enrollments' => $pdo->query("SELECT e.enrollment_id, s.roll_number, CONCAT(s.first_name,' ',s.last_name) AS student_name, c.course_code, co.section FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY e.enrollment_id DESC")->fetchAll(),
                'exams'       => $pdo->query("SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY ex.exam_date DESC")->fetchAll(),
                'fee_structures' => $pdo->query("SELECT fs.structure_id, p.program_code, sem.semester_code, (fs.tuition_fee + fs.lab_fee + fs.library_fee + fs.exam_fee) AS total_fee FROM fee_structures fs JOIN programs p ON p.program_id = fs.program_id JOIN semesters sem ON sem.semester_id = fs.semester_id")->fetchAll(),
            ];
            jsonResponse(['ok' => true, 'meta' => $meta]);
            break;

        case 'students':
            if ($method === 'GET') {
                $rows = $pdo->query("
                    SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name
                    FROM students s
                    JOIN departments d ON d.department_id = s.department_id
                    JOIN programs p ON p.program_id = s.program_id
                    ORDER BY s.student_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'rows' => $rows]);
            }
            $b = getJsonBody();
            $stmt = $pdo->prepare("
                INSERT INTO students (department_id, program_id, roll_number, first_name, last_name, email, phone, gender, date_of_birth, admission_date, current_semester, cgpa, address, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                (int)$b['department_id'],
                (int)$b['program_id'],
                trim($b['roll_number']),
                trim($b['first_name']),
                trim($b['last_name']),
                trim($b['email']),
                $b['phone'] ?? null,
                $b['gender'] ?? 'Male',
                $b['date_of_birth'] ?: null,
                $b['admission_date'] ?: date('Y-m-d'),
                (int)($b['current_semester'] ?? 1),
                (float)($b['cgpa'] ?? 0.00),
                $b['address'] ?? null,
                $b['status'] ?? 'Active',
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'students_delete':
            $b = getJsonBody();
            $stmt = $pdo->prepare("DELETE FROM students WHERE student_id = ?");
            $stmt->execute([(int)$b['student_id']]);
            jsonResponse(['ok' => true]);
            break;

        case 'teachers':
            if ($method === 'GET') {
                $rows = $pdo->query("
                    SELECT t.*, d.dept_code, d.dept_name
                    FROM teachers t
                    JOIN departments d ON d.department_id = t.department_id
                    ORDER BY t.teacher_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'rows' => $rows]);
            }
            $b = getJsonBody();
            $stmt = $pdo->prepare("
                INSERT INTO teachers (department_id, employee_no, first_name, last_name, email, phone, designation, specialization, hire_date, salary, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            $stmt->execute([
                (int)$b['department_id'],
                trim($b['employee_no']),
                trim($b['first_name']),
                trim($b['last_name']),
                trim($b['email']),
                $b['phone'] ?? null,
                $b['designation'] ?? 'Lecturer',
                $b['specialization'] ?? null,
                $b['hire_date'] ?: date('Y-m-d'),
                (float)($b['salary'] ?? 95000),
                $b['status'] ?? 'Active',
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'teachers_delete':
            $b = getJsonBody();
            $stmt = $pdo->prepare("DELETE FROM teachers WHERE teacher_id = ?");
            $stmt->execute([(int)$b['teacher_id']]);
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
            $b = getJsonBody();
            $stmt = $pdo->prepare("INSERT INTO departments (faculty_id, dept_code, dept_name, hod_name, office_email, established_year) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                (int)$b['faculty_id'],
                trim($b['dept_code']),
                trim($b['dept_name']),
                trim($b['hod_name']),
                $b['office_email'] ?? null,
                (int)($b['established_year'] ?? date('Y')),
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'dept_photo':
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
            if (!is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
            removeDeptPhotoFiles($deptId);
            file_put_contents($dir . "/dept_{$deptId}.{$ext}", $bin);
            jsonResponse(['ok' => true, 'photo_url' => getDeptPhotoUrl($deptId)]);
            break;

        case 'dept_photo_delete':
            $b = getJsonBody();
            $deptId = (int)($b['department_id'] ?? 0);
            if (!$deptId) {
                jsonResponse(['ok' => false, 'error' => 'Invalid department ID.'], 400);
            }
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
                           (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id) AS enrolled_count
                    FROM course_offerings co
                    JOIN courses c ON c.course_id = co.course_id
                    JOIN semesters sem ON sem.semester_id = co.semester_id
                    JOIN teachers t ON t.teacher_id = co.teacher_id
                    JOIN classrooms cr ON cr.classroom_id = co.classroom_id
                    JOIN buildings b ON b.building_id = cr.building_id
                    ORDER BY co.offering_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'courses' => $courses, 'offerings' => $offerings]);
            }
            $b = getJsonBody();
            $stmt = $pdo->prepare("INSERT INTO courses (department_id, course_code, course_title, credit_hours, course_type, description) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                (int)$b['department_id'],
                trim($b['course_code']),
                trim($b['course_title']),
                (int)($b['credit_hours'] ?? 3),
                $b['course_type'] ?? 'Core',
                $b['description'] ?? null,
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'attendance':
            if ($method === 'GET') {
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
            $b = getJsonBody();
            $stmt = $pdo->prepare("INSERT INTO attendance (enrollment_id, class_date, status, remarks) VALUES (?, ?, ?, ?)");
            $stmt->execute([
                (int)$b['enrollment_id'],
                $b['class_date'] ?: date('Y-m-d'),
                $b['status'] ?? 'Present',
                $b['remarks'] ?: null,
            ]);
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'exams':
            if ($method === 'GET') {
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
            $b = getJsonBody();
            if (($b['kind'] ?? 'exam') === 'result') {
                $exStmt = $pdo->prepare("SELECT total_marks FROM exams WHERE exam_id = ?");
                $exStmt->execute([(int)$b['exam_id']]);
                $totalMarks = (float)($exStmt->fetchColumn() ?: 100);
                $marks = (float)$b['marks_obtained'];
                [$letter, $points] = computeGrade($marks, $totalMarks);
                $stmt = $pdo->prepare("INSERT INTO results (exam_id, student_id, marks_obtained, grade_letter, grade_points, remarks) VALUES (?, ?, ?, ?, ?, ?)");
                $stmt->execute([(int)$b['exam_id'], (int)$b['student_id'], $marks, $letter, $points, $b['remarks'] ?: null]);
                jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            } else {
                $stmt = $pdo->prepare("INSERT INTO exams (offering_id, exam_title, exam_type, exam_date, total_marks, weightage_pct) VALUES (?, ?, ?, ?, ?, ?)");
                $stmt->execute([
                    (int)$b['offering_id'],
                    trim($b['exam_title']),
                    $b['exam_type'] ?? 'Midterm',
                    $b['exam_date'] ?: date('Y-m-d'),
                    (float)($b['total_marks'] ?? 50),
                    (float)($b['weightage_pct'] ?? 30),
                ]);
                jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            }
            break;

        case 'fees':
            if ($method === 'GET') {
                $vouchers = $pdo->query("
                    SELECT fv.*, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
                           p.program_code, sem.semester_name,
                           COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount
                    FROM fee_vouchers fv
                    JOIN students s ON s.student_id = fv.student_id
                    JOIN programs p ON p.program_id = s.program_id
                    JOIN semesters sem ON sem.semester_id = fv.semester_id
                    ORDER BY fv.voucher_id DESC
                ")->fetchAll();
                $payments = $pdo->query("
                    SELECT fp.*, fv.voucher_no, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name
                    FROM fee_payments fp
                    JOIN fee_vouchers fv ON fv.voucher_id = fp.voucher_id
                    JOIN students s ON s.student_id = fv.student_id
                    ORDER BY fp.payment_date DESC, fp.payment_id DESC
                ")->fetchAll();
                jsonResponse(['ok' => true, 'vouchers' => $vouchers, 'payments' => $payments]);
            }
            $b = getJsonBody();
            $voucherId = (int)$b['voucher_id'];
            $amountPaid = (float)$b['amount_paid'];
            $stmt = $pdo->prepare("INSERT INTO fee_payments (voucher_id, amount_paid, payment_date, payment_method, reference_no, received_by) VALUES (?, ?, ?, ?, ?, ?)");
            $stmt->execute([
                $voucherId,
                $amountPaid,
                $b['payment_date'] ?: date('Y-m-d'),
                $b['payment_method'] ?? 'Bank Challan',
                trim($b['reference_no']),
                $b['received_by'] ?: 'Accounts Office',
            ]);
            // Update voucher status
            $vRow = $pdo->prepare("
                SELECT fv.total_amount, COALESCE((SELECT SUM(amount_paid) FROM fee_payments WHERE voucher_id = fv.voucher_id), 0) AS paid
                FROM fee_vouchers fv WHERE fv.voucher_id = ?
            ");
            $vRow->execute([$voucherId]);
            $vData = $vRow->fetch();
            if ($vData) {
                $newStatus = ((float)$vData['paid'] >= (float)$vData['total_amount']) ? 'Paid' : (((float)$vData['paid'] > 0) ? 'Partial' : 'Unpaid');
                $upd = $pdo->prepare("UPDATE fee_vouchers SET voucher_status = ? WHERE voucher_id = ?");
                $upd->execute([$newStatus, $voucherId]);
            }
            jsonResponse(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
            break;

        case 'schema':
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

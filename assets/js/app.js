// ============================================================================
// PUCIT University Management System (UMS / CMS) — Frontend Controller
// Role-Based Portal (Student, Faculty, Administration) + Live 20-Table DB
// ============================================================================

const API_BASE = 'api/api.php';
const TOKEN_KEY = 'pucit_ums_token';

const state = {
  token: localStorage.getItem(TOKEN_KEY) || '',
  user: null,
  loginRole: 'Student',
  currentView: 'dashboard',
  meta: null,
  students: [],
  teachers: [],
  usersList: [],
  vouchersList: [],
  schemaTables: [],
  lastSqlResult: null,
  sqlHistory: [],
  activePresetCategory: 'All',
};

const VIEW_TITLES = {
  dashboard: ['Campus Overview', 'Punjab University College of Information Technology — Digital CMS'],
  students: ['Student Directory', 'View academic records according to your portal authority'],
  teachers: ['Faculty Directory', 'PUCIT professors, associate professors, assistant professors, and lecturers'],
  departments: ['Departments & Programs', 'PUCIT faculties, academic departments, and degree tracks'],
  courses: ['Courses, Offerings & Timetable', 'Course catalog, class schedules, and semester registration'],
  attendance: ['Attendance Register', 'Track lecture/lab attendance and 75% HEC exam eligibility'],
  exams: ['Examinations, Results & Transcript', 'Exam schedules, gradebook, and official GPA transcripts'],
  fees: ['Fees & Bank Challans', 'Semester fee vouchers, 3-copy bank challans, and payment ledger'],
  notices: ['Campus Notice Board', 'Official university circulars, exam schedules, and fee announcements'],
  users: ['User Accounts & Authorities', 'Manage portal logins, account status, and RBAC authority levels'],
  profile: ['My Profile & Security', 'Personal university profile and account password settings'],
  sql: ['SQL Query Console', 'Execute any of the 20 common queries or write custom SQL across all 20 tables'],
  schema: ['20-Table Schema & ER Map', 'Inspect tables, keys, relationships, and download MySQL GUI scripts'],
};

const SAMPLE_QUERIES = [
  {
    category: 'Schema & Joins',
    label: '1. Show All 20 Tables',
    desc: 'List every table in the UMS database',
    sql: 'SHOW TABLES;',
  },
  {
    category: 'Schema & Joins',
    label: '2. Describe Users & Authority Table',
    desc: 'Inspect RBAC columns in users table',
    sql: 'DESCRIBE users;',
  },
  {
    category: 'CGPA & Merit',
    label: '3. Top 10 CGPA Students',
    desc: 'Highest-achieving PUCIT students across all programs',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       s.email, d.dept_code, p.program_code, s.current_semester, s.cgpa
FROM students s
JOIN departments d ON d.department_id = s.department_id
JOIN programs p ON p.program_id = s.program_id
ORDER BY s.cgpa DESC
LIMIT 10;`,
  },
  {
    category: 'Students & Quota',
    label: '4. Find Featured Students',
    desc: 'Lookup Zeeshan, Danish, Zyan, Arham, Shaheer, Rafay, Mohib...',
    sql: `SELECT roll_number, CONCAT(first_name, ' ', last_name) AS full_name,
       email, current_semester, cgpa, status
FROM students
WHERE first_name IN ('Zeeshan', 'Danish', 'Zyan', 'Arham', 'Shaheer', 'Rafay', 'Tariq', 'Mohib', 'Haseeb')
ORDER BY student_id;`,
  },
  {
    category: 'Students & Quota',
    label: '5. Students Count Per Department',
    desc: 'GROUP BY department with average CGPA',
    sql: `SELECT d.dept_code, d.dept_name,
       COUNT(s.student_id) AS total_students,
       ROUND(AVG(s.cgpa), 2) AS avg_cgpa,
       MAX(s.cgpa) AS top_cgpa
FROM departments d
LEFT JOIN students s ON s.department_id = d.department_id
GROUP BY d.department_id, d.dept_code, d.dept_name
ORDER BY total_students DESC;`,
  },
  {
    category: 'Students & Quota',
    label: '6. Students Per Degree Program',
    desc: 'Distribution across BSCS, BSSE, BSIT, BSDS, BSAI, MS',
    sql: `SELECT p.program_code, p.program_name, p.degree_level,
       COUNT(s.student_id) AS enrolled_students
FROM programs p
LEFT JOIN students s ON s.program_id = p.program_id
GROUP BY p.program_id, p.program_code, p.program_name, p.degree_level
ORDER BY enrolled_students DESC;`,
  },
  {
    category: 'Schema & Joins',
    label: '7. Portal Users by Role & Authority',
    desc: 'Summary of Admin, Faculty, and Student login accounts',
    sql: `SELECT role, authority_level, COUNT(*) AS account_count,
       SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_accounts
FROM users
GROUP BY role, authority_level
ORDER BY account_count DESC;`,
  },
  {
    category: 'CGPA & Merit',
    label: '8. Students Above Average CGPA',
    desc: 'Subquery comparing each student against campus mean CGPA',
    sql: `SELECT roll_number, CONCAT(first_name, ' ', last_name) AS student_name,
       cgpa, current_semester, email
FROM students
WHERE cgpa > (SELECT AVG(cgpa) FROM students)
ORDER BY cgpa DESC
LIMIT 25;`,
  },
  {
    category: 'Students & Quota',
    label: '9. Search Students by Lahore Area',
    desc: 'Pattern match student addresses in Model Town / Johar Town',
    sql: `SELECT roll_number, CONCAT(first_name, ' ', last_name) AS student_name,
       phone, address, email
FROM students
WHERE address LIKE '%Model Town%' OR address LIKE '%Johar Town%'
ORDER BY roll_number;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '10. PUCIT Faculty & Departments',
    desc: 'List Abdul Mateen, Asim Rasul, Sir Idrees, Mam Esha, etc.',
    sql: `SELECT t.employee_no, CONCAT(t.first_name, ' ', t.last_name) AS faculty_name,
       t.designation, d.dept_code, t.specialization, t.email, t.salary
FROM teachers t
JOIN departments d ON d.department_id = t.department_id
ORDER BY t.salary DESC;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '11. Course Offerings, Rooms & Instructors',
    desc: '5-table JOIN across offerings, courses, teachers, rooms & buildings',
    sql: `SELECT c.course_code, c.course_title, co.section,
       CONCAT(t.first_name, ' ', t.last_name) AS instructor,
       CONCAT(b.building_code, ' ', cr.room_number) AS room,
       co.schedule_slot, co.max_capacity
FROM course_offerings co
JOIN courses c ON c.course_id = co.course_id
JOIN teachers t ON t.teacher_id = co.teacher_id
JOIN classrooms cr ON cr.classroom_id = co.classroom_id
JOIN buildings b ON b.building_id = cr.building_id
ORDER BY c.course_code;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '12. Most Enrolled Courses',
    desc: 'Count registered students per course offering',
    sql: `SELECT c.course_code, c.course_title, co.section,
       CONCAT(t.first_name, ' ', t.last_name) AS instructor,
       COUNT(e.enrollment_id) AS enrolled_students
FROM course_offerings co
JOIN courses c ON c.course_id = co.course_id
JOIN teachers t ON t.teacher_id = co.teacher_id
LEFT JOIN enrollments e ON e.offering_id = co.offering_id
GROUP BY co.offering_id, c.course_code, c.course_title, co.section, instructor
ORDER BY enrolled_students DESC;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '13. Teacher Workload & Salary Summary',
    desc: 'Number of sections taught by each PUCIT faculty member',
    sql: `SELECT t.employee_no, CONCAT(t.first_name, ' ', t.last_name) AS teacher_name,
       t.designation, COUNT(co.offering_id) AS sections_assigned, t.salary
FROM teachers t
LEFT JOIN course_offerings co ON co.teacher_id = t.teacher_id
GROUP BY t.teacher_id, t.employee_no, teacher_name, t.designation, t.salary
ORDER BY sections_assigned DESC, t.salary DESC;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '14. Campus Buildings & Classroom Capacity',
    desc: 'Total seats and labs available across Old & New Campus',
    sql: `SELECT b.building_name, b.campus_zone,
       COUNT(cr.classroom_id) AS total_rooms,
       SUM(cr.capacity) AS total_seating_capacity
FROM buildings b
JOIN classrooms cr ON cr.building_id = b.building_id
GROUP BY b.building_id, b.building_name, b.campus_zone;`,
  },
  {
    category: 'Attendance & Exams',
    label: '15. Exam Results & Grade Sheet',
    desc: 'Student scores, percentages, and letter grades',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       c.course_code, ex.exam_title, r.marks_obtained, ex.total_marks,
       r.grade_letter, r.grade_points
FROM results r
JOIN exams ex ON ex.exam_id = r.exam_id
JOIN course_offerings co ON co.offering_id = ex.offering_id
JOIN courses c ON c.course_id = co.course_id
JOIN students s ON s.student_id = r.student_id
ORDER BY r.marks_obtained DESC
LIMIT 30;`,
  },
  {
    category: 'Attendance & Exams',
    label: '16. Average Marks Per Examination',
    desc: 'Class average, highest score for every exam',
    sql: `SELECT ex.exam_title, c.course_code, ex.exam_type, ex.total_marks,
       COUNT(r.result_id) AS graded_students,
       ROUND(AVG(r.marks_obtained), 2) AS avg_marks,
       MAX(r.marks_obtained) AS highest_marks
FROM exams ex
JOIN course_offerings co ON co.offering_id = ex.offering_id
JOIN courses c ON c.course_id = co.course_id
LEFT JOIN results r ON r.exam_id = ex.exam_id
GROUP BY ex.exam_id, ex.exam_title, c.course_code, ex.exam_type, ex.total_marks
ORDER BY avg_marks DESC;`,
  },
  {
    category: 'Attendance & Exams',
    label: '17. Student Attendance Percentage',
    desc: 'Attendance summary with Present percentage per student',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       COUNT(a.attendance_id) AS classes_marked,
       SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count,
       ROUND(100.0 * SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) / COUNT(a.attendance_id), 1) AS present_pct
FROM attendance a
JOIN enrollments e ON e.enrollment_id = a.enrollment_id
JOIN students s ON s.student_id = e.student_id
GROUP BY s.student_id, s.roll_number, student_name
ORDER BY present_pct ASC
LIMIT 25;`,
  },
  {
    category: 'Fees & Challans',
    label: '18. Unpaid, Partial & Overdue Vouchers',
    desc: 'Students with pending fee balances',
    sql: `SELECT fv.voucher_no, s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       fv.total_amount,
       COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount,
       fv.voucher_status, fv.due_date
FROM fee_vouchers fv
JOIN students s ON s.student_id = fv.student_id
WHERE fv.voucher_status != 'Paid'
ORDER BY fv.voucher_status, fv.voucher_no;`,
  },
  {
    category: 'Fees & Challans',
    label: '19. Fee Collection by Payment Method',
    desc: 'Total PKR collected via Bank Challan, Online, Card & Cash',
    sql: `SELECT payment_method,
       COUNT(*) AS transactions,
       SUM(amount_paid) AS total_collected_pkr
FROM fee_payments
GROUP BY payment_method
ORDER BY total_collected_pkr DESC;`,
  },
  {
    category: 'Fees & Challans',
    label: '20. Program-Wise Fee Collection Summary',
    desc: 'Billed vs collected revenue across all PUCIT degree programs',
    sql: `SELECT p.program_code, p.program_name,
       COUNT(fv.voucher_id) AS total_vouchers,
       SUM(fv.total_amount) AS total_billed_pkr,
       COALESCE(SUM(fp.amount_paid), 0) AS total_collected_pkr
FROM programs p
JOIN students s ON s.program_id = p.program_id
JOIN fee_vouchers fv ON fv.student_id = s.student_id
LEFT JOIN fee_payments fp ON fp.voucher_id = fv.voucher_id
GROUP BY p.program_id, p.program_code, p.program_name
ORDER BY total_billed_pkr DESC;`,
  },
  {
    category: 'CGPA & Merit',
    label: '21. Highest CGPA Student (Campus Topper)',
    desc: 'Find the student(s) with the absolute maximum CGPA across PUCIT',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       d.dept_code, p.program_code, s.current_semester, s.admission_category, s.cgpa
FROM students s
JOIN departments d ON d.department_id = s.department_id
JOIN programs p ON p.program_id = s.program_id
WHERE s.cgpa = (SELECT MAX(cgpa) FROM students);`,
  },
  {
    category: 'CGPA & Merit',
    label: '22. Department-Wise Highest CGPA Topper',
    desc: 'Top-scoring student in each academic department',
    sql: `SELECT d.dept_code, d.dept_name, s.roll_number,
       CONCAT(s.first_name, ' ', s.last_name) AS topper_name,
       s.current_semester, s.cgpa
FROM students s
JOIN departments d ON d.department_id = s.department_id
WHERE s.cgpa = (
  SELECT MAX(s2.cgpa) FROM students s2 WHERE s2.department_id = s.department_id
)
ORDER BY s.cgpa DESC;`,
  },
  {
    category: 'Students & Quota',
    label: '23. Admission Quota Summary (Merit / Self / Foreign / Scholarship)',
    desc: 'Student count and average CGPA per admission category',
    sql: `SELECT admission_category,
       COUNT(*) AS total_students,
       ROUND(AVG(cgpa), 2) AS avg_cgpa,
       MAX(cgpa) AS max_cgpa
FROM students
GROUP BY admission_category
ORDER BY total_students DESC;`,
  },
  {
    category: 'Students & Quota',
    label: '24. Foreign Quota & Reserved Quota Students',
    desc: 'List all students admitted on Foreign Quota or Reserved Quota',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       d.dept_code, p.program_code, s.current_semester, s.admission_category, s.cgpa, s.email
FROM students s
JOIN departments d ON d.department_id = s.department_id
JOIN programs p ON p.program_id = s.program_id
WHERE s.admission_category IN ('Foreign Quota', 'Reserved Quota')
ORDER BY s.admission_category, s.roll_number;`,
  },
  {
    category: 'Students & Quota',
    label: '25. Self-Supporting vs Merit Students',
    desc: 'List Self-Supporting (Afternoon) students with semester & CGPA',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, s.admission_category, s.cgpa, s.status
FROM students s
JOIN programs p ON p.program_id = s.program_id
WHERE s.admission_category = 'Self-Supporting'
ORDER BY s.cgpa DESC;`,
  },
  {
    category: 'CGPA & Merit',
    label: '26. Scholarship Recipients & Fee Waiver %',
    desc: 'Merit scholarship holders and tuition fee discount percentages',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, s.cgpa, s.admission_category,
       CONCAT(s.scholarship_pct, '%') AS waiver
FROM students s
JOIN programs p ON p.program_id = s.program_id
WHERE s.scholarship_pct > 0 OR s.admission_category = 'Scholarship'
ORDER BY s.scholarship_pct DESC, s.cgpa DESC;`,
  },
  {
    category: 'CGPA & Merit',
    label: '27. Academic Probation / Low CGPA Warning (< 2.50)',
    desc: 'Students requiring academic advising due to CGPA below 2.50',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       d.dept_code, p.program_code, s.current_semester, s.cgpa, s.status
FROM students s
JOIN departments d ON d.department_id = s.department_id
JOIN programs p ON p.program_id = s.program_id
WHERE s.cgpa < 2.50
ORDER BY s.cgpa ASC;`,
  },
  {
    category: 'Students & Quota',
    label: '28. Semester-Wise Student Distribution',
    desc: 'Count students and average CGPA from Semester 1 to Semester 8',
    sql: `SELECT current_semester,
       COUNT(*) AS student_count,
       ROUND(AVG(cgpa), 2) AS avg_cgpa,
       SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS active_students
FROM students
GROUP BY current_semester
ORDER BY current_semester ASC;`,
  },
  {
    category: 'Fees & Challans',
    label: '29. Students with Pending / Unpaid Fee (Full Detail)',
    desc: 'Exact remaining PKR balance with semester, quota & due date',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, s.admission_category,
       fv.voucher_no, fv.total_amount,
       COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount,
       (fv.total_amount - COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0)) AS pending_pkr,
       fv.voucher_status, fv.due_date
FROM fee_vouchers fv
JOIN students s ON s.student_id = fv.student_id
JOIN programs p ON p.program_id = s.program_id
WHERE fv.voucher_status IN ('Unpaid', 'Partial', 'Overdue')
ORDER BY pending_pkr DESC, fv.due_date ASC;`,
  },
  {
    category: 'Fees & Challans',
    label: '30. Top 15 Highest Pending Fee Balances',
    desc: 'Students owing the largest unpaid fee amount',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       s.current_semester, fv.voucher_no, fv.voucher_status,
       (fv.total_amount - COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0)) AS balance_due_pkr
FROM fee_vouchers fv
JOIN students s ON s.student_id = fv.student_id
WHERE fv.voucher_status != 'Paid'
ORDER BY balance_due_pkr DESC
LIMIT 15;`,
  },
  {
    category: 'Fees & Challans',
    label: '31. Students with 100% Cleared / Paid Fees',
    desc: 'List all students whose semester fee vouchers are fully Paid',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, fv.voucher_no, fv.total_amount, fv.voucher_status
FROM fee_vouchers fv
JOIN students s ON s.student_id = fv.student_id
JOIN programs p ON p.program_id = s.program_id
WHERE fv.voucher_status = 'Paid'
ORDER BY s.roll_number;`,
  },
  {
    category: 'Attendance & Exams',
    label: '32. Short Attendance Alert (< 75% HEC Exam Debarred)',
    desc: 'HAVING filter for students below mandatory 75% attendance',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       c.course_code, COUNT(a.attendance_id) AS total_classes,
       SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_classes,
       ROUND(100.0 * SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) / COUNT(a.attendance_id), 1) AS attendance_pct
FROM attendance a
JOIN enrollments e ON e.enrollment_id = a.enrollment_id
JOIN students s ON s.student_id = e.student_id
JOIN course_offerings co ON co.offering_id = e.offering_id
JOIN courses c ON c.course_id = co.course_id
GROUP BY e.enrollment_id, s.roll_number, student_name, c.course_code
HAVING ROUND(100.0 * SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) / COUNT(a.attendance_id), 1) < 75
ORDER BY attendance_pct ASC;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '33. Course Offerings & Available Seat Capacity',
    desc: 'Check open vs filled seats across all Fall 2026 sections',
    sql: `SELECT c.course_code, c.course_title, co.section,
       CONCAT(t.first_name, ' ', t.last_name) AS instructor,
       co.max_capacity,
       COUNT(e.enrollment_id) AS enrolled,
       (co.max_capacity - COUNT(e.enrollment_id)) AS seats_remaining
FROM course_offerings co
JOIN courses c ON c.course_id = co.course_id
JOIN teachers t ON t.teacher_id = co.teacher_id
LEFT JOIN enrollments e ON e.offering_id = co.offering_id AND e.enrollment_status = 'Enrolled'
GROUP BY co.offering_id, c.course_code, c.course_title, co.section, instructor, co.max_capacity
ORDER BY seats_remaining ASC;`,
  },
  {
    category: 'Students & Quota',
    label: '34. Students Not Enrolled in Any Course (LEFT JOIN)',
    desc: 'Identify students with 0 active Fall 2026 course enrollments',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, s.status
FROM students s
JOIN programs p ON p.program_id = s.program_id
LEFT JOIN enrollments e ON e.student_id = s.student_id AND e.enrollment_status = 'Enrolled'
WHERE e.enrollment_id IS NULL
ORDER BY s.roll_number;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '35. Faculty Salary Stats Per Department',
    desc: 'MIN, MAX, AVG and Total monthly payroll per department',
    sql: `SELECT d.dept_code, d.dept_name,
       COUNT(t.teacher_id) AS faculty_count,
       MIN(t.salary) AS min_salary_pkr,
       MAX(t.salary) AS max_salary_pkr,
       ROUND(AVG(t.salary), 0) AS avg_salary_pkr,
       SUM(t.salary) AS monthly_payroll_pkr
FROM departments d
LEFT JOIN teachers t ON t.department_id = d.department_id
GROUP BY d.department_id, d.dept_code, d.dept_name
ORDER BY monthly_payroll_pkr DESC;`,
  },
  {
    category: 'Attendance & Exams',
    label: '36. Grade Distribution (A+, A, B, C, F Count)',
    desc: 'Count how many A/B/C/D/F grades were awarded in exams',
    sql: `SELECT grade_letter,
       COUNT(*) AS total_awards,
       ROUND(AVG(grade_points), 2) AS avg_gp
FROM results
GROUP BY grade_letter
ORDER BY avg_gp DESC, grade_letter ASC;`,
  },
  {
    category: 'Schema & Joins',
    label: '37. Student Master Academic & Fee Report (5-Table JOIN)',
    desc: 'Roll No, Semester, Quota, CGPA, Courses Count & Fee Status together',
    sql: `SELECT s.roll_number, CONCAT(s.first_name, ' ', s.last_name) AS student_name,
       p.program_code, s.current_semester, s.admission_category, s.cgpa,
       COUNT(DISTINCT e.enrollment_id) AS registered_courses,
       COALESCE(fv.voucher_status, 'No Voucher') AS fee_status
FROM students s
JOIN programs p ON p.program_id = s.program_id
LEFT JOIN enrollments e ON e.student_id = s.student_id AND e.enrollment_status = 'Enrolled'
LEFT JOIN fee_vouchers fv ON fv.student_id = s.student_id
GROUP BY s.student_id, s.roll_number, student_name, p.program_code, s.current_semester, s.admission_category, s.cgpa, fv.voucher_status
ORDER BY s.student_id
LIMIT 30;`,
  },
  {
    category: 'Faculty & Rooms',
    label: '38. Classrooms & Labs Usage Schedule',
    desc: 'Which rooms and labs are booked for which courses & timeslots',
    sql: `SELECT b.building_code, cr.room_number, cr.room_type, cr.capacity,
       c.course_code, co.section, co.schedule_slot
FROM classrooms cr
JOIN buildings b ON b.building_id = cr.building_id
LEFT JOIN course_offerings co ON co.classroom_id = cr.classroom_id
LEFT JOIN courses c ON c.course_id = co.course_id
ORDER BY b.building_code, cr.room_number;`,
  },
  {
    category: 'Schema & Joins',
    label: '39. Active Campus Notices & Circulars',
    desc: 'List all announcements with target role and department scope',
    sql: `SELECT a.announcement_id, a.title, a.category, a.target_role,
       COALESCE(d.dept_code, 'ALL') AS dept_scope,
       a.is_pinned, a.published_at
FROM announcements a
LEFT JOIN departments d ON d.department_id = a.department_id
ORDER BY a.is_pinned DESC, a.published_at DESC;`,
  },
  {
    category: 'Schema & Joins',
    label: '40. Database Record Count Audit (All Core Tables)',
    desc: 'Quick UNION ALL row count check for viva demonstration',
    sql: `SELECT 'faculties' AS table_name, COUNT(*) AS total_rows FROM faculties
UNION ALL SELECT 'departments', COUNT(*) FROM departments
UNION ALL SELECT 'programs', COUNT(*) FROM programs
UNION ALL SELECT 'teachers', COUNT(*) FROM teachers
UNION ALL SELECT 'students', COUNT(*) FROM students
UNION ALL SELECT 'courses', COUNT(*) FROM courses
UNION ALL SELECT 'course_offerings', COUNT(*) FROM course_offerings
UNION ALL SELECT 'enrollments', COUNT(*) FROM enrollments
UNION ALL SELECT 'attendance', COUNT(*) FROM attendance
UNION ALL SELECT 'exams', COUNT(*) FROM exams
UNION ALL SELECT 'results', COUNT(*) FROM results
UNION ALL SELECT 'fee_vouchers', COUNT(*) FROM fee_vouchers
UNION ALL SELECT 'fee_payments', COUNT(*) FROM fee_payments
UNION ALL SELECT 'users', COUNT(*) FROM users
UNION ALL SELECT 'announcements', COUNT(*) FROM announcements;`,
  },
];

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(first, last) {
  return `${(first || '?')[0]}${(last || '')[0] || ''}`.toUpperCase();
}

function getInitialsFromFull(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

function avatarToneClass(seed) {
  const idx = Number(seed || 0) % 3;
  return idx === 1 ? 'warm' : idx === 2 ? 'mint' : '';
}

function formatMoney(num) {
  return Number(num || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function showToast(msg, isError = false) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function setToken(token) {
  state.token = token || '';
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

function handleUnauthorized() {
  setToken('');
  state.user = null;
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authGate').classList.remove('hidden');
}

async function apiRequest(endpoint, options = {}, params = null) {
  const headers = { ...(options.headers || {}) };
  if (state.token) {
    headers['X-UMS-Token'] = state.token;
  }
  const qs = new URLSearchParams({ endpoint });
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
  }
  const res = await fetch(`${API_BASE}?${qs.toString()}`, {
    ...options,
    headers,
  });
  const data = await res.json();
  if (res.status === 401 && endpoint !== 'login') {
    handleUnauthorized();
    throw new Error(data.error || 'Session expired');
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function apiGet(endpoint, params = null) {
  return apiRequest(endpoint, { method: 'GET' }, params);
}

function apiPost(endpoint, payload = {}) {
  return apiRequest(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

function openModal(title, html, printable = false) {
  document.getElementById('umsModalTitle').textContent = title;
  document.getElementById('umsModalBody').innerHTML = html;
  document.getElementById('btnModalPrint').classList.toggle('hidden', !printable);
  document.getElementById('umsModal').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('umsModal').classList.add('hidden');
}

// ============================================================================
// Role-Aware Navigation & Portal Shell Setup
// ============================================================================

function getNavConfigForUser(u) {
  const p = u.permissions || {};
  if (u.role === 'Student') {
    return [
      { group: 'My Student Portal', items: [
        { view: 'dashboard', icon: '&#9635;', label: 'My Overview & Timetable' },
        { view: 'courses', icon: '&#128218;', label: 'Courses & Registration' },
        { view: 'attendance', icon: '&#9745;', label: 'My Attendance (75%)' },
        { view: 'exams', icon: '&#128221;', label: 'Results & Transcript' },
        { view: 'fees', icon: '&#128179;', label: 'Fee Challans' },
      ]},
      { group: 'Campus Directory', items: [
        { view: 'notices', icon: '&#128227;', label: 'Notice Board' },
        { view: 'teachers', icon: '&#128100;', label: 'Faculty Directory' },
        { view: 'departments', icon: '&#127970;', label: 'Departments & Programs' },
        { view: 'profile', icon: '&#128274;', label: 'My Profile & Security' },
      ]},
    ];
  }

  if (u.role === 'Faculty') {
    return [
      { group: 'Faculty Teaching Portal', items: [
        { view: 'dashboard', icon: '&#9635;', label: 'Faculty Overview' },
        { view: 'courses', icon: '&#128218;', label: 'My Classes & Rosters' },
        { view: 'students', icon: '&#127891;', label: 'My Section Students' },
        { view: 'attendance', icon: '&#9745;', label: 'Class Attendance' },
        { view: 'exams', icon: '&#128221;', label: 'Exams & Gradebook' },
      ]},
      { group: 'Campus & Account', items: [
        { view: 'notices', icon: '&#128227;', label: 'Notice Board' },
        { view: 'teachers', icon: '&#128100;', label: 'Faculty Directory' },
        { view: 'departments', icon: '&#127970;', label: 'Departments' },
        { view: 'profile', icon: '&#128274;', label: 'My Profile & Payroll' },
      ]},
    ];
  }

  // Administration (SuperAdmin / Registrar / Controller / Accounts)
  const academicItems = [
    { view: 'dashboard', icon: '&#9635;', label: 'Campus Overview' },
    { view: 'students', icon: '&#127891;', label: 'Students' },
    { view: 'teachers', icon: '&#128100;', label: 'Faculty' },
    { view: 'departments', icon: '&#127970;', label: 'Departments' },
    { view: 'courses', icon: '&#128218;', label: 'Courses & Offerings' },
  ];
  if (p.canMarkAttendance || p.canManageStudents || u.authority_level === 'Controller') {
    academicItems.push({ view: 'attendance', icon: '&#9745;', label: 'Attendance Register' });
  }
  if (p.canManageExams || p.canViewTranscript) {
    academicItems.push({ view: 'exams', icon: '&#128221;', label: 'Exams & Transcripts' });
  }
  if (p.canViewFees) {
    academicItems.push({ view: 'fees', icon: '&#128179;', label: 'Fees & Challans' });
  }
  academicItems.push({ view: 'notices', icon: '&#128227;', label: 'Notice Board' });

  const adminItems = [];
  if (p.canManageUsers) {
    adminItems.push({ view: 'users', icon: '&#128101;', label: 'Users & Authorities' });
  }
  adminItems.push({ view: 'profile', icon: '&#128274;', label: 'My Profile & Security' });

  const groups = [
    { group: 'Campus & Academics', items: academicItems },
    { group: 'Administration', items: adminItems },
  ];

  if (p.canUseSqlConsole) {
    groups.push({
      group: 'SQL & Database Studio',
      items: [
        { view: 'sql', icon: '&#9002;', label: 'SQL Query Console', highlight: true },
        { view: 'schema', icon: '&#128451;', label: '20-Table Schema & ER' },
      ],
    });
  }
  return groups;
}

function setupPortalForUser(user) {
  state.user = user;
  document.getElementById('authGate').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');

  document.getElementById('sidebarAvatar').textContent = getInitialsFromFull(user.full_name);
  document.getElementById('sidebarUserName').textContent = user.full_name;
  document.getElementById('sidebarUserId').textContent = user.username;
  document.getElementById('sidebarAuthBadge').textContent = user.authority_level;
  document.getElementById('sidebarRoleLabel').textContent =
    user.role === 'Student' ? 'Student Self-Service' : user.role === 'Faculty' ? 'Faculty Portal' : `${user.authority_level} Console`;

  const isSqlAllowed = !!user.permissions?.canUseSqlConsole;
  document.querySelectorAll('.admin-only-el').forEach((el) => el.classList.toggle('hidden', !isSqlAllowed));

  const groups = getNavConfigForUser(user);
  document.getElementById('navList').innerHTML = groups
    .map(
      (g) => `
      <div class="nav-group-label">${escapeHtml(g.group)}</div>
      ${g.items
        .map(
          (it) => `
        <button class="nav-item${it.highlight ? ' nav-highlight' : ''}${it.view === 'dashboard' ? ' active' : ''}" data-view="${escapeHtml(it.view)}">
          <span class="nav-icon">${it.icon}</span> ${escapeHtml(it.label)}
        </button>`
        )
        .join('')}
    `
    )
    .join('');
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  const [title, subtitle] = VIEW_TITLES[viewName] || ['PUCIT CMS', ''];
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;
  loadViewData(viewName);
}

// ============================================================================
// Meta & Role-Adaptive Dashboard
// ============================================================================

async function loadMeta() {
  const { meta } = await apiGet('meta');
  state.meta = meta;

  const fillSelect = (id, rows, valueKey, labelFn, prefixOption = null) => {
    const el = document.getElementById(id);
    if (!el || !Array.isArray(rows)) return;
    const opts = rows.map((r) => `<option value="${escapeHtml(r[valueKey])}">${escapeHtml(labelFn(r))}</option>`).join('');
    el.innerHTML = (prefixOption || '') + opts;
  };

  fillSelect('stuDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('studentDeptFilter', meta.departments, 'dept_code', (d) => `${d.dept_code} - ${d.dept_name}`, '<option value="">All Departments</option>');
  fillSelect('tchDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('courseDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('noticeDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`, '<option value="">All Departments</option>');
  fillSelect('stuProgSelect', meta.programs, 'program_id', (p) => `${p.program_code} - ${p.program_name}`);
  fillSelect('deptFacultySelect', meta.faculties, 'faculty_id', (f) => `${f.faculty_code} - ${f.faculty_name}`);

  fillSelect('offCourseSelect', meta.courses, 'course_id', (c) => `${c.course_code} - ${c.course_title}`);
  fillSelect('offSemesterSelect', meta.semesters, 'semester_id', (s) => `${s.semester_code} (${s.semester_name})`);
  fillSelect('offTeacherSelect', meta.teachers, 'teacher_id', (t) => `${t.employee_no} — ${t.full_name}`);
  fillSelect('offRoomSelect', meta.classrooms, 'classroom_id', (r) => `${r.building_code} ${r.room_number} (${r.room_type}, Cap ${r.capacity})`);
  fillSelect('enrStudentSelect', meta.students, 'student_id', (s) => `${s.roll_number} — ${s.full_name}`);
  fillSelect('enrOfferingSelect', meta.offerings, 'offering_id', (o) => `${o.course_code} (Sec ${o.section}) — ${o.course_title}`);

  fillSelect('attEnrollmentSelect', meta.enrollments, 'enrollment_id', (e) => `${e.roll_number} (${e.student_name}) — ${e.course_code} [${e.section}]`);
  fillSelect('bulkAttOfferingSelect', meta.offerings, 'offering_id', (o) => `${o.course_code} (${o.semester_code} Sec ${o.section}) - ${o.course_title}`);
  fillSelect('examOfferingSelect', meta.offerings, 'offering_id', (o) => `${o.course_code} (${o.semester_code} Sec ${o.section}) - ${o.course_title}`);
  fillSelect('resExamSelect', meta.exams, 'exam_id', (ex) => `${ex.course_code}: ${ex.exam_title} (/${ex.total_marks})`);
  fillSelect('resStudentSelect', meta.students, 'student_id', (s) => `${s.roll_number} — ${s.full_name}`);

  fillSelect('issueStuSelect', meta.students, 'student_id', (s) => `${s.roll_number} — ${s.full_name}`);
  fillSelect('issueSemSelect', meta.semesters, 'semester_id', (s) => `${s.semester_code} (${s.semester_name})`);
  fillSelect('transcriptStudentSelect', meta.students, 'student_id', (s) => `${s.roll_number} — ${s.full_name}`);
}

function renderAnnouncementsCards(list) {
  if (!list || list.length === 0) {
    return '<div class="muted-text">No active announcements for your portal.</div>';
  }
  return `
    <div class="notices-list">
      ${list
        .map(
          (a) => `
        <div class="notice-card${a.is_pinned ? ' pinned' : ''}">
          <div class="notice-top">
            <h3 class="notice-title">${a.is_pinned ? '&#128204; ' : ''}${escapeHtml(a.title)}</h3>
            <span class="badge ${a.category === 'Urgent' ? 'badge-red' : a.category === 'Examination' ? 'badge-amber' : 'badge-teal'}">${escapeHtml(a.category)}</span>
          </div>
          <p class="notice-body">${escapeHtml(a.body)}</p>
          <div class="notice-meta">
            <span>Audience: ${escapeHtml(a.target_role)}${a.dept_code ? ` (${escapeHtml(a.dept_code)})` : ''}</span>
            <span>${escapeHtml(a.published_at || '')}</span>
          </div>
        </div>`
        )
        .join('')}
    </div>`;
}

async function loadDashboard() {
  const data = await apiGet('dashboard');
  document.getElementById('engineBadge').textContent = data.engine;
  const wrap = document.getElementById('dashboardContent');

  if (data.role === 'Student') {
    const s = data.student || {};
    const k = data.kpis;
    const attCls = k.attendancePct >= 75 ? 'green' : 'amber';

    wrap.innerHTML = `
      <div class="welcome-banner">
        <div class="welcome-brand">
          <img class="welcome-logo" src="assets/img/pucit-logo.png" alt="PUCIT Crest" />
          <div>
            <div class="welcome-eyebrow">Student Self-Service Portal &middot; ${escapeHtml(s.program_name || '')} &middot; ${escapeHtml(s.admission_category || 'Merit')}${s.scholarship_pct > 0 ? ` (${s.scholarship_pct}% Scholarship)` : ''}</div>
            <h2 class="welcome-heading">Welcome, ${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)} (${escapeHtml(s.roll_number)})</h2>
            <p class="welcome-copy">
              ${escapeHtml(s.dept_name || '')} &middot; <strong>Semester ${escapeHtml(s.current_semester)}</strong> &middot; Status: <strong>${escapeHtml(s.status)}</strong>
            </p>
          </div>
        </div>
        <div class="welcome-actions">
          <button class="btn btn-primary" data-jump-view="courses">Register / Drop Courses</button>
          <button class="btn btn-outline" data-jump-view="exams">View Official Transcript</button>
          <button class="btn btn-outline" data-jump-view="fees">Fee Challans</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Current Semester</div><div class="kpi-value">Sem ${escapeHtml(s.current_semester || 1)}</div><div class="kpi-note">${escapeHtml(s.program_code || '')} &middot; ${escapeHtml(s.admission_category || 'Merit')}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cumulative GPA</div><div class="kpi-value">${Number(k.cgpa).toFixed(2)}</div><div class="kpi-note">Out of 4.00 scale</div></div>
        <div class="kpi-card"><div class="kpi-label">Enrolled Courses</div><div class="kpi-value">${k.enrolledCourses}</div><div class="kpi-note">${k.enrolledCredits} Credit Hours (FA26)</div></div>
        <div class="kpi-card ${attCls}"><div class="kpi-label">Overall Attendance</div><div class="kpi-value">${k.attendancePct}%</div><div class="kpi-note">${k.attPresent}/${k.attTotal} present (${k.attendancePct >= 75 ? 'HEC Eligible' : 'Below 75%!'})</div></div>
        <div class="kpi-card ${k.pendingFee > 0 ? 'amber' : 'green'}"><div class="kpi-label">Pending Fee Balance</div><div class="kpi-value">PKR ${formatMoney(k.pendingFee)}</div><div class="kpi-note">${k.pendingVouchers} unpaid/partial challan(s)</div></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2>My Fall 2026 Class Timetable</h2>
          <span class="badge badge-teal">${data.timetable.length} Active Courses</span>
        </div>
        <div class="timetable-grid">
          ${data.timetable.length ? data.timetable.map((t) => `
            <div class="timetable-slot-card">
              <div class="timetable-slot-code"><span>${escapeHtml(t.course_code)} (Sec ${escapeHtml(t.section)})</span><span class="badge badge-slate">${t.credit_hours} Cr</span></div>
              <div class="timetable-slot-title">${escapeHtml(t.course_title)}</div>
              <div class="timetable-slot-meta">&#128337; ${escapeHtml(t.schedule_slot)}</div>
              <div class="timetable-slot-meta">&#127979; ${escapeHtml(t.room_label)} &middot; ${escapeHtml(t.teacher_name)}</div>
            </div>`).join('') : '<div class="muted-text">No active enrollments yet. Visit Courses & Registration to enroll.</div>'}
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2>Recent Exam Results</h2><button class="btn btn-outline btn-sm" data-jump-view="exams">Full Gradebook</button></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Course</th><th>Exam</th><th>Marks</th><th>Grade</th></tr></thead>
              <tbody>
                ${data.recentResults.length ? data.recentResults.map((r) => `
                  <tr>
                    <td><strong>${escapeHtml(r.course_code)}</strong></td>
                    <td>${escapeHtml(r.exam_title)}</td>
                    <td>${escapeHtml(r.marks_obtained)} / ${escapeHtml(r.total_marks)}</td>
                    <td><span class="badge ${r.grade_letter.startsWith('A') ? 'badge-green' : r.grade_letter === 'F' ? 'badge-red' : 'badge-teal'}">${escapeHtml(r.grade_letter)}</span></td>
                  </tr>`).join('') : '<tr><td colspan="4" class="muted-text">No graded results posted yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2>Campus Notices &amp; Circulars</h2><button class="btn btn-outline btn-sm" data-jump-view="notices">All Notices</button></div>
          ${renderAnnouncementsCards(data.announcements)}
        </div>
      </div>
    `;
    return;
  }

  if (data.role === 'Faculty') {
    const t = data.teacher || {};
    const k = data.kpis;
    wrap.innerHTML = `
      <div class="welcome-banner">
        <div class="welcome-brand">
          <img class="welcome-logo" src="assets/img/pucit-logo.png" alt="PUCIT Crest" />
          <div>
            <div class="welcome-eyebrow">Faculty &amp; Instructor Portal &middot; ${escapeHtml(t.dept_name || '')}</div>
            <h2 class="welcome-heading">${escapeHtml(t.first_name)} ${escapeHtml(t.last_name)} (${escapeHtml(t.employee_no)})</h2>
            <p class="welcome-copy">
              ${escapeHtml(t.designation)} &middot; Specialization: ${escapeHtml(t.specialization || 'Computing')}
            </p>
          </div>
        </div>
        <div class="welcome-actions">
          <button class="btn btn-primary" data-jump-view="attendance">Mark Class Attendance</button>
          <button class="btn btn-outline" data-jump-view="exams">Exams &amp; Gradebook</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card navy"><div class="kpi-label">Assigned Sections</div><div class="kpi-value">${k.assignedSections}</div><div class="kpi-note">Fall 2026 courses</div></div>
        <div class="kpi-card"><div class="kpi-label">Enrolled Students</div><div class="kpi-value">${k.totalStudents}</div><div class="kpi-note">Across your sections</div></div>
        <div class="kpi-card green"><div class="kpi-label">Class Attendance</div><div class="kpi-value">${k.attendancePct}%</div><div class="kpi-note">${k.attTotal} records marked</div></div>
        <div class="kpi-card amber"><div class="kpi-label">Scheduled Exams</div><div class="kpi-value">${k.scheduledExams}</div><div class="kpi-note">Quizzes, Midterms &amp; Finals</div></div>
      </div>

      <div class="card">
        <div class="card-header"><h2>My Assigned Class Sections (Fall 2026)</h2><span class="badge badge-teal">Teacher-Scoped</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Course</th><th>Sec</th><th>Schedule</th><th>Room</th><th>Enrolled</th><th>Quick Actions</th></tr></thead>
            <tbody>
              ${data.myOfferings.map((o) => `
                <tr>
                  <td><strong>${escapeHtml(o.course_code)}</strong> — ${escapeHtml(o.course_title)}</td>
                  <td><span class="badge badge-teal">${escapeHtml(o.section)}</span></td>
                  <td>${escapeHtml(o.schedule_slot)}</td>
                  <td><code>${escapeHtml(o.room_label)}</code></td>
                  <td><strong>${o.enrolled_count}</strong> / ${o.max_capacity}</td>
                  <td>
                    <button type="button" class="btn btn-outline btn-sm" data-view-roster="${o.offering_id}">View Roster</button>
                    <button type="button" class="btn btn-soft-primary btn-sm" data-mark-section="${o.offering_id}">Mark Attendance</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2>My Scheduled Exams</h2><button class="btn btn-outline btn-sm" data-jump-view="exams">Manage Exams</button></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Exam</th><th>Course</th><th>Date</th><th>Total</th><th>Graded</th></tr></thead>
              <tbody>
                ${data.upcomingExams.map((ex) => `
                  <tr>
                    <td><strong>${escapeHtml(ex.exam_title)}</strong></td>
                    <td>${escapeHtml(ex.course_code)} (${escapeHtml(ex.section)})</td>
                    <td>${escapeHtml(ex.exam_date)}</td>
                    <td>${escapeHtml(ex.total_marks)}</td>
                    <td><span class="badge badge-teal">${escapeHtml(ex.graded_count)}</span></td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h2>Faculty Circulars &amp; Notices</h2></div>
          ${renderAnnouncementsCards(data.announcements)}
        </div>
      </div>
    `;
    return;
  }

  // Admin Dashboard
  const c = data.counts;
  const fee = data.feeStats;
  const att = data.attendanceStats;
  const attRate = att.total_records > 0 ? Math.round((att.present_count / att.total_records) * 100) : 0;
  const collPct = fee.total_billed > 0 ? Math.round((fee.total_collected / fee.total_billed) * 100) : 0;
  const canSql = !!state.user?.permissions?.canUseSqlConsole;

  wrap.innerHTML = `
    <div class="welcome-banner">
      <div class="welcome-brand">
        <img class="welcome-logo" src="assets/img/pucit-logo.png" alt="PUCIT Crest" />
        <div>
          <div class="welcome-eyebrow">Punjab University College of Information Technology &middot; ${escapeHtml(data.authority_level)} Authority</div>
          <h2 class="welcome-heading">Academic &amp; Administrative Control Center</h2>
          <p class="welcome-copy">
            Signed in as <strong>${escapeHtml(state.user.full_name)}</strong> (${escapeHtml(state.user.username)}). Manage PUCIT students, faculty, exams, bank challans, circulars, and the 20-table relational database.
          </p>
        </div>
      </div>
      <div class="welcome-actions">
        ${canSql ? '<button class="btn btn-primary" data-jump-view="sql">Launch SQL Console</button>' : ''}
        <button class="btn btn-outline" data-jump-view="notices">Publish Circular</button>
        ${canSql ? '<a class="btn btn-outline" href="database/schema_mysql.sql" download="pucit_ums_mysql_full.sql">Download MySQL .sql</a>' : ''}
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card navy"><div class="kpi-label">Database Tables</div><div class="kpi-value">${c.tables}</div><div class="kpi-note">Normalized 3NF + RBAC</div></div>
      <div class="kpi-card"><div class="kpi-label">PUCIT Students</div><div class="kpi-value">${c.students}</div><div class="kpi-note">@pucit.edu.pk directory</div></div>
      <div class="kpi-card green"><div class="kpi-label">Faculty Members</div><div class="kpi-value">${c.teachers}</div><div class="kpi-note">${c.users} total portal logins</div></div>
      <div class="kpi-card"><div class="kpi-label">Departments</div><div class="kpi-value">${c.departments}</div><div class="kpi-note">CS, SE, IT, DS, AI, Math</div></div>
      <div class="kpi-card amber"><div class="kpi-label">Courses</div><div class="kpi-value">${c.courses}</div><div class="kpi-note">${c.enrollments} enrollments</div></div>
      <div class="kpi-card"><div class="kpi-label">Examinations</div><div class="kpi-value">${c.exams}</div><div class="kpi-note">Scheduled &amp; graded</div></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2>PUCIT Departments Overview</h2><span class="badge badge-teal">Live Aggregates</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Department</th><th>Students</th><th>Faculty</th><th>Courses</th></tr></thead>
            <tbody>
              ${data.deptBreakdown.map((d) => `
                <tr>
                  <td><span class="badge badge-teal">${escapeHtml(d.dept_code)}</span></td>
                  <td>${escapeHtml(d.dept_name)}</td>
                  <td><strong>${escapeHtml(d.student_count)}</strong></td>
                  <td>${escapeHtml(d.teacher_count)}</td>
                  <td>${escapeHtml(d.course_count)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2>Campus Fee &amp; Attendance Pulse</h2><span class="badge badge-green">Fall 2026</span></div>
        <div class="health-grid">
          <div class="health-item"><div class="label">Total Fee Billed</div><div class="value">PKR ${formatMoney(fee.total_billed)}</div></div>
          <div class="health-item"><div class="label">Fee Collected (${collPct}%)</div><div class="value">PKR ${formatMoney(fee.total_collected)}</div></div>
          <div class="health-item"><div class="label">Pending / Overdue Challans</div><div class="value">${escapeHtml(fee.pending_vouchers || 0)}</div></div>
          <div class="health-item"><div class="label">Present Attendance Rate</div><div class="value">${attRate}% (${escapeHtml(att.present_count || 0)}/${escapeHtml(att.total_records || 0)})</div></div>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2>Recent Course Registrations</h2><span class="badge badge-slate">Latest Enrollments</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Roll No</th><th>Student</th><th>Course</th><th>Sec</th><th>Status</th></tr></thead>
            <tbody>
              ${data.recentEnrollments.map((r) => `
                <tr>
                  <td><code>${escapeHtml(r.roll_number)}</code></td>
                  <td><strong>${escapeHtml(r.student_name)}</strong></td>
                  <td><strong>${escapeHtml(r.course_code)}</strong></td>
                  <td>${escapeHtml(r.section)}</td>
                  <td><span class="badge badge-green">${escapeHtml(r.enrollment_status)}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2>Campus Notice Board</h2><button class="btn btn-outline btn-sm" data-jump-view="notices">Manage Notices</button></div>
        ${renderAnnouncementsCards(data.announcements)}
      </div>
    </div>
  `;
}

// ============================================================================
// Students, Teachers, Departments
// ============================================================================

function renderStudentsTable() {
  const q = (document.getElementById('studentSearch').value || '').toLowerCase();
  const deptFilter = document.getElementById('studentDeptFilter').value || '';
  const quotaFilter = document.getElementById('studentQuotaFilter')?.value || '';
  const perms = state.user?.permissions || {};
  const isFaculty = state.user?.role === 'Faculty';

  document.getElementById('stuColQuotaOrCourse').textContent = isFaculty ? 'Enrolled Sections & Quota' : 'Quota / Scholarship';
  document.getElementById('studentsCardTitle').textContent = isFaculty ? 'Students Enrolled in My Sections' : 'PUCIT Student Directory';

  const filtered = state.students.filter((s) => {
    if (deptFilter && s.dept_code !== deptFilter) return false;
    if (quotaFilter && (s.admission_category || 'Merit') !== quotaFilter) return false;
    return `${s.roll_number} ${s.first_name} ${s.last_name} ${s.program_code} ${s.dept_code} ${s.email} ${s.address || ''} ${s.enrolled_courses || ''} ${s.admission_category || ''} sem ${s.current_semester}`
      .toLowerCase()
      .includes(q);
  });

  document.getElementById('studentsCountBadge').textContent = `${filtered.length} of ${state.students.length} students`;

  document.getElementById('studentsBody').innerHTML = filtered
    .map(
      (s) => {
        const quotaLabel = s.admission_category || 'Merit';
        const quotaBadge = quotaLabel === 'Scholarship' ? 'badge-green' : quotaLabel === 'Foreign Quota' ? 'badge-blue' : quotaLabel === 'Self-Supporting' ? 'badge-amber' : quotaLabel === 'Reserved Quota' ? 'badge-navy' : 'badge-slate';
        return `
    <tr>
      <td>
        <div class="person-cell">
          <div class="avatar-circle ${avatarToneClass(s.student_id)}">${escapeHtml(getInitials(s.first_name, s.last_name))}</div>
          <div>
            <strong>${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</strong>
            <div class="person-sub">${escapeHtml(s.address || s.dept_code)}</div>
          </div>
        </div>
      </td>
      <td><code>${escapeHtml(s.roll_number)}</code></td>
      <td><strong>${escapeHtml(s.program_code)}</strong> <span class="person-sub">(${escapeHtml(s.dept_code)})</span></td>
      <td><span class="badge badge-teal">Semester ${escapeHtml(s.current_semester)}</span></td>
      <td>
        ${isFaculty ? `<div><span class="badge badge-teal">${escapeHtml(s.enrolled_courses || 'Enrolled')}</span></div>` : ''}
        <span class="badge ${quotaBadge}">${escapeHtml(quotaLabel)}${s.scholarship_pct > 0 ? ` (${s.scholarship_pct}%)` : ''}</span>
      </td>
      <td><strong>${Number(s.cgpa).toFixed(2)}</strong></td>
      <td><code>${escapeHtml(s.email)}</code></td>
      <td><span class="badge ${s.status === 'Active' ? 'badge-green' : s.status === 'Graduated' ? 'badge-teal' : 'badge-amber'}">${escapeHtml(s.status)}</span></td>
      <td>
        <div class="left-btns">
          ${perms.canViewTranscript ? `<button type="button" class="btn btn-outline btn-sm" data-open-transcript="${s.student_id}">Transcript</button>` : ''}
          ${perms.canManageStudents ? `<button type="button" class="btn-danger-sm" data-delete-student="${s.student_id}">Delete</button>` : ''}
        </div>
      </td>
    </tr>`;
      }
    )
    .join('');
}

async function loadStudents() {
  const perms = state.user?.permissions || {};
  document.getElementById('btnShowStudentForm').classList.toggle('hidden', !perms.canManageStudents);
  const { rows } = await apiGet('students');
  state.students = rows;
  renderStudentsTable();
}

function renderTeachersTable() {
  const q = (document.getElementById('teacherSearch').value || '').toLowerCase();
  const perms = state.user?.permissions || {};
  const showSalCol = perms.canViewSalaries || state.user?.role === 'Faculty';

  document.getElementById('thTeacherSalary').classList.toggle('hidden', !showSalCol);
  document.getElementById('thTeacherAction').classList.toggle('hidden', !perms.canManageTeachers);

  const filtered = state.teachers.filter((t) =>
    `${t.employee_no} ${t.first_name} ${t.last_name} ${t.designation} ${t.specialization || ''} ${t.dept_code} ${t.email}`
      .toLowerCase()
      .includes(q)
  );
  document.getElementById('teachersCountBadge').textContent = `${filtered.length} faculty members`;
  document.getElementById('teachersBody').innerHTML = filtered
    .map(
      (t) => `
    <tr>
      <td>
        <div class="person-cell">
          <div class="avatar-circle ${avatarToneClass(t.teacher_id + 1)}">${escapeHtml(getInitials(t.first_name, t.last_name))}</div>
          <div>
            <strong>${escapeHtml(t.first_name)} ${escapeHtml(t.last_name)}</strong>
            <div class="person-sub">${escapeHtml(t.phone || '')}</div>
          </div>
        </div>
      </td>
      <td><code>${escapeHtml(t.employee_no)}</code></td>
      <td><span class="badge badge-teal">${escapeHtml(t.dept_code)}</span></td>
      <td>${escapeHtml(t.designation)}</td>
      <td>${escapeHtml(t.specialization || '—')}</td>
      <td><code>${escapeHtml(t.email)}</code></td>
      ${showSalCol ? `<td>${t.salary !== null ? `PKR ${formatMoney(t.salary)}` : '<span class="muted-text">Private</span>'}</td>` : ''}
      <td><span class="badge badge-green">${escapeHtml(t.status)}</span></td>
      ${perms.canManageTeachers ? `<td><button class="btn-danger-sm" data-delete-teacher="${t.teacher_id}">Delete</button></td>` : ''}
    </tr>`
    )
    .join('');
}

async function loadTeachers() {
  const perms = state.user?.permissions || {};
  document.getElementById('btnShowTeacherForm').classList.toggle('hidden', !perms.canManageTeachers);
  const { rows } = await apiGet('teachers');
  state.teachers = rows;
  renderTeachersTable();
}

async function loadDepartments() {
  const perms = state.user?.permissions || {};
  document.getElementById('btnShowDeptForm').classList.toggle('hidden', !perms.canManageDepartments);
  const { departments, programs } = await apiGet('departments');

  document.getElementById('deptPhotoGrid').innerHTML = departments
    .map(
      (d) => `
    <div class="dept-photo-card">
      <div class="dept-photo-frame">
        ${
          d.photo_url
            ? `<img src="${escapeHtml(d.photo_url)}" alt="${escapeHtml(d.dept_name)} group photo" data-lightbox-src="${escapeHtml(d.photo_url)}" data-lightbox-title="${escapeHtml(d.dept_code)} — ${escapeHtml(d.dept_name)}" />`
            : `<div class="dept-photo-empty"><strong>${escapeHtml(d.dept_code)}</strong>No group photo uploaded yet</div>`
        }
      </div>
      <div class="dept-photo-meta">
        <div class="dept-photo-title">
          <strong>${escapeHtml(d.dept_name)}</strong>
          <span class="badge badge-teal">${escapeHtml(d.dept_code)}</span>
        </div>
        <div class="person-sub">HOD: ${escapeHtml(d.hod_name)}</div>
        ${
          perms.canManageDepartments
            ? `<div class="dept-photo-actions">
                <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                  ${d.photo_url ? 'Change Photo' : 'Upload from PC'}
                  <input type="file" accept="image/*" class="hidden" data-dept-upload="${d.department_id}" />
                </label>
                ${d.photo_url ? `<button type="button" class="btn-danger-sm" data-dept-remove-photo="${d.department_id}">Remove</button>` : ''}
              </div>`
            : ''
        }
      </div>
    </div>`
    )
    .join('');

  document.getElementById('deptsBody').innerHTML = departments
    .map(
      (d) => `
    <tr>
      <td><span class="badge badge-teal">${escapeHtml(d.dept_code)}</span></td>
      <td><strong>${escapeHtml(d.dept_name)}</strong></td>
      <td>${escapeHtml(d.faculty_name)}</td>
      <td>${escapeHtml(d.hod_name)}</td>
      <td>${escapeHtml(d.student_count)}</td>
      <td>${escapeHtml(d.teacher_count)}</td>
      <td>${escapeHtml(d.course_count)}</td>
    </tr>`
    )
    .join('');

  document.getElementById('programsBody').innerHTML = programs
    .map(
      (p) => `
    <tr>
      <td><code>${escapeHtml(p.program_code)}</code></td>
      <td><strong>${escapeHtml(p.program_name)}</strong></td>
      <td>${escapeHtml(p.dept_code)} — ${escapeHtml(p.dept_name)}</td>
      <td><span class="badge badge-slate">${escapeHtml(p.degree_level)}</span></td>
      <td>${escapeHtml(p.duration_years)} Years</td>
      <td>${escapeHtml(p.total_credits)} Cr</td>
    </tr>`
    )
    .join('');
}

// ============================================================================
// Courses, Offerings, Self-Registration & Class Rosters
// ============================================================================

async function loadCourses() {
  const perms = state.user?.permissions || {};
  const role = state.user?.role;
  document.getElementById('coursesAdminToolbar').classList.toggle('hidden', !perms.canManageCourses);
  document.getElementById('studentTimetableCard').classList.toggle('hidden', role !== 'Student');

  const { courses, offerings } = await apiGet('courses');

  if (role === 'Student') {
    const enrolled = offerings.filter((o) => o.is_enrolled === 1);
    document.getElementById('studentEnrolledBadge').textContent = `${enrolled.length} Enrolled`;
    document.getElementById('studentTimetableGrid').innerHTML = enrolled.length
      ? enrolled
          .map(
            (o) => `
        <div class="timetable-slot-card">
          <div class="timetable-slot-code"><span>${escapeHtml(o.course_code)} (Sec ${escapeHtml(o.section)})</span><span class="badge badge-green">Enrolled</span></div>
          <div class="timetable-slot-title">${escapeHtml(o.course_title)}</div>
          <div class="timetable-slot-meta">&#128337; ${escapeHtml(o.schedule_slot)}</div>
          <div class="timetable-slot-meta">&#127979; ${escapeHtml(o.room_label)} &middot; ${escapeHtml(o.teacher_name)}</div>
        </div>`
          )
          .join('')
      : '<div class="muted-text">No courses enrolled yet. Register from the Fall 2026 sections below.</div>';
  }

  document.getElementById('coursesBody').innerHTML = courses
    .map(
      (c) => `
    <tr>
      <td><code>${escapeHtml(c.course_code)}</code></td>
      <td><strong>${escapeHtml(c.course_title)}</strong></td>
      <td>${escapeHtml(c.dept_code)}</td>
      <td>${escapeHtml(c.credit_hours)}</td>
      <td><span class="badge badge-teal">${escapeHtml(c.course_type)}</span></td>
      <td>${escapeHtml(c.description || '—')}</td>
    </tr>`
    )
    .join('');

  document.getElementById('offeringsCardTitle').textContent =
    role === 'Student' ? 'Fall 2026 Course Registration (Add / Drop)' : role === 'Faculty' ? 'Semester Class Offerings (Your Sections Highlighted)' : 'Current Semester Class Offerings';

  document.getElementById('offeringsBody').innerHTML = offerings
    .map((o) => {
      let actionHtml = '<span class="muted-text">View Only</span>';
      if (role === 'Student') {
        if (o.is_enrolled) {
          actionHtml = `<button type="button" class="btn-danger-sm" data-self-enroll="${o.offering_id}" data-enroll-action="drop">Drop</button>`;
        } else if (o.enrolled_count >= o.max_capacity) {
          actionHtml = '<span class="badge badge-red">Full</span>';
        } else {
          actionHtml = `<button type="button" class="btn btn-primary btn-sm" data-self-enroll="${o.offering_id}" data-enroll-action="enroll">Enroll</button>`;
        }
      } else if (role === 'Admin' || o.is_mine) {
        actionHtml = `<button type="button" class="btn btn-outline btn-sm" data-view-roster="${o.offering_id}">View Roster</button>`;
      }
      return `
      <tr style="${o.is_mine ? 'background:#eef8f9;' : ''}">
        <td><strong>${escapeHtml(o.course_code)}</strong> — ${escapeHtml(o.course_title)} ${o.is_mine ? '<span class="badge badge-teal">Mine</span>' : ''}</td>
        <td>${escapeHtml(o.semester_name)}</td>
        <td>${escapeHtml(o.section)}</td>
        <td>${escapeHtml(o.teacher_name)}</td>
        <td><code>${escapeHtml(o.room_label)}</code></td>
        <td>${escapeHtml(o.schedule_slot)}</td>
        <td>${escapeHtml(o.enrolled_count)} / ${escapeHtml(o.max_capacity)}</td>
        <td>${actionHtml}</td>
      </tr>`;
    })
    .join('');
}

async function openCourseRosterModal(offeringId) {
  const data = await apiGet('course_roster', { offering_id: offeringId });
  const off = data.offering;
  const html = `
    <p class="muted-text">
      <strong>${escapeHtml(off.course_code)} — ${escapeHtml(off.course_title)}</strong> (Section ${escapeHtml(off.section)}) &middot;
      Instructor: ${escapeHtml(off.teacher_name)} &middot; ${escapeHtml(off.schedule_slot)}
    </p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Roll No</th><th>Student Name</th><th>Program</th><th>Sem</th><th>Attendance</th><th>Email</th></tr></thead>
        <tbody>
          ${data.roster.length ? data.roster.map((r) => {
            const pct = r.att_total > 0 ? Math.round((r.att_present / r.att_total) * 100) : 100;
            return `
            <tr>
              <td><code>${escapeHtml(r.roll_number)}</code></td>
              <td><strong>${escapeHtml(r.student_name)}</strong></td>
              <td>${escapeHtml(r.program_code)}</td>
              <td>Sem ${escapeHtml(r.current_semester)}</td>
              <td><span class="badge ${pct >= 75 ? 'badge-green' : 'badge-red'}">${pct}% (${r.att_present || 0}/${r.att_total || 0})</span></td>
              <td><code>${escapeHtml(r.email)}</code></td>
            </tr>`;
          }).join('') : '<tr><td colspan="6" class="muted-text">No students enrolled in this section yet.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
  openModal(`Class Roster — ${off.course_code} (Sec ${off.section})`, html, true);
}

// ============================================================================
// Attendance (Student 75% Tracker + Faculty/Admin Bulk Register)
// ============================================================================

async function loadAttendance() {
  const perms = state.user?.permissions || {};
  const role = state.user?.role;
  document.getElementById('studentAttendanceSummaryCard').classList.toggle('hidden', role !== 'Student');
  document.getElementById('bulkAttendanceCard').classList.toggle('hidden', !perms.canMarkAttendance);
  document.getElementById('singleAttendanceCard').classList.toggle('hidden', !perms.canMarkAttendance);

  const data = await apiGet('attendance');
  const rows = data.rows || [];
  document.getElementById('attendanceCountBadge').textContent = `${rows.length} records`;
  document.getElementById('attendanceRegisterTitle').textContent =
    role === 'Student' ? 'My Lecture & Lab Attendance Log' : role === 'Faculty' ? 'My Sections Attendance Register' : 'Campus Attendance Register';

  if (role === 'Student' && Array.isArray(data.summary)) {
    document.getElementById('studentAttendanceSummaryGrid').innerHTML = data.summary.length
      ? data.summary
          .map((s) => {
            const total = Number(s.total_classes || 0);
            const pres = Number(s.present_count || 0);
            const pct = total > 0 ? Math.round((pres / total) * 100) : 100;
            const ok = pct >= 75;
            return `
            <div class="att-card">
              <div class="timetable-slot-code">
                <span>${escapeHtml(s.course_code)} (Sec ${escapeHtml(s.section)})</span>
                <span class="badge ${ok ? 'badge-green' : 'badge-red'}">${pct}% ${ok ? 'Eligible' : 'Short!'}</span>
              </div>
              <div style="font-size:13px; font-weight:600;">${escapeHtml(s.course_title)}</div>
              <div class="att-bar-track"><div class="att-bar-fill${ok ? '' : ' warn'}" style="width:${pct}%"></div></div>
              <div class="person-sub">Present: ${pres} &middot; Absent: ${s.absent_count || 0} &middot; Late: ${s.late_count || 0} (Total: ${total})</div>
            </div>`;
          })
          .join('')
      : '<div class="muted-text">No attendance records found yet.</div>';
  }

  const badgeClass = (st) =>
    st === 'Present' ? 'badge-green' : st === 'Absent' ? 'badge-red' : st === 'Late' ? 'badge-amber' : 'badge-teal';
  document.getElementById('attendanceBody').innerHTML = rows
    .slice(0, 150)
    .map(
      (a) => `
    <tr>
      <td>${escapeHtml(a.class_date)}</td>
      <td><code>${escapeHtml(a.roll_number)}</code></td>
      <td>${escapeHtml(a.student_name)}</td>
      <td><strong>${escapeHtml(a.course_code)}</strong> — ${escapeHtml(a.course_title)}</td>
      <td>${escapeHtml(a.section)}</td>
      <td><span class="badge ${badgeClass(a.status)}">${escapeHtml(a.status)}</span></td>
      <td>${escapeHtml(a.remarks || '—')}</td>
    </tr>`
    )
    .join('');
}

async function loadBulkAttendanceRoster() {
  const offeringId = Number(document.getElementById('bulkAttOfferingSelect').value);
  if (!offeringId) return;
  const data = await apiGet('course_roster', { offering_id: offeringId });
  const roster = data.roster || [];
  document.getElementById('bulkRosterWrap').classList.remove('hidden');
  document.getElementById('btnMarkAllPresent').classList.remove('hidden');

  document.getElementById('bulkRosterBody').innerHTML = roster.length
    ? roster
        .map(
          (r) => `
      <tr data-bulk-enr="${r.enrollment_id}">
        <td><code>${escapeHtml(r.roll_number)}</code></td>
        <td><strong>${escapeHtml(r.student_name)}</strong></td>
        <td>${escapeHtml(r.program_code)}</td>
        <td>
          <select class="input bulk-status-select" style="max-width:140px;">
            <option value="Present" selected>Present</option>
            <option value="Absent">Absent</option>
            <option value="Late">Late</option>
            <option value="Excused">Excused</option>
          </select>
        </td>
        <td><input class="input bulk-remark-input" placeholder="Optional note" /></td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="muted-text">No enrolled students in this section.</td></tr>';
}

// ============================================================================
// Exams, Gradebook & Official Printable Transcript
// ============================================================================

async function loadTranscript(studentId = 0) {
  const data = await apiGet('transcript', studentId ? { student_id: studentId } : null);
  const s = data.student;
  const grades = data.courseGrades || [];

  document.getElementById('transcriptContent').innerHTML = `
    <div class="transcript-box">
      <div class="transcript-header">
        <div>
          <strong style="font-size:15px; color:var(--navy);">PUNJAB UNIVERSITY COLLEGE OF INFORMATION TECHNOLOGY (PUCIT)</strong>
          <div class="person-sub">Official Academic Transcript &middot; ${escapeHtml(s.program_name)} (${escapeHtml(s.degree_level)})</div>
        </div>
        <div style="text-align:right;">
          <div><strong>Roll No:</strong> <code>${escapeHtml(s.roll_number)}</code> &middot; <strong>Semester ${escapeHtml(s.current_semester)}</strong></div>
          <div><strong>Name:</strong> ${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)} (${escapeHtml(s.admission_category || 'Merit')})</div>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Semester</th><th>Code</th><th>Course Title</th><th>Cr</th><th>Avg %</th><th>Grade</th><th>GP</th></tr></thead>
          <tbody>
            ${grades.length ? grades.map((g) => `
              <tr>
                <td>${escapeHtml(g.semester_name)}</td>
                <td><code>${escapeHtml(g.course_code)}</code></td>
                <td><strong>${escapeHtml(g.course_title)}</strong></td>
                <td>${escapeHtml(g.credit_hours)}</td>
                <td>${g.graded_items > 0 ? `${escapeHtml(g.avg_pct)}%` : '—'}</td>
                <td><span class="badge ${g.grade_letter === 'IP' ? 'badge-slate' : g.grade_letter.startsWith('A') ? 'badge-green' : g.grade_letter === 'F' ? 'badge-red' : 'badge-teal'}">${escapeHtml(g.grade_letter)}</span></td>
                <td>${g.grade_points !== null ? Number(g.grade_points).toFixed(2) : '—'}</td>
              </tr>`).join('') : '<tr><td colspan="7" class="muted-text">No course enrollments recorded.</td></tr>'}
          </tbody>
        </table>
      </div>

      <div style="display:flex; justify-content:space-between; margin-top:12px; padding-top:10px; border-top:1px solid var(--border); font-weight:700; color:var(--navy); flex-wrap:wrap; gap:10px;">
        <span>Current Semester: ${escapeHtml(s.current_semester)} &middot; Graded Credits: ${escapeHtml(data.gradedCredits)}</span>
        <span>Term GPA: ${Number(data.termGpa).toFixed(2)} &middot; Cumulative CGPA: ${Number(s.cgpa).toFixed(2)} / 4.00</span>
      </div>
    </div>
  `;
}

async function loadExams() {
  const perms = state.user?.permissions || {};
  const role = state.user?.role;
  document.getElementById('examsManageGrid').classList.toggle('hidden', !perms.canManageExams);
  document.getElementById('transcriptCard').classList.toggle('hidden', !perms.canViewTranscript);
  document.getElementById('transcriptStudentSelect').classList.toggle('hidden', role === 'Student');

  const { exams, results } = await apiGet('exams');
  document.getElementById('examsBody').innerHTML = exams
    .map(
      (ex) => `
    <tr>
      <td><strong>${escapeHtml(ex.exam_title)}</strong></td>
      <td>${escapeHtml(ex.course_code)} (Sec ${escapeHtml(ex.section)})</td>
      <td>${escapeHtml(ex.semester_name)}</td>
      <td><span class="badge badge-teal">${escapeHtml(ex.exam_type)}</span></td>
      <td>${escapeHtml(ex.exam_date)}</td>
      <td>${escapeHtml(ex.total_marks)}</td>
      <td>${escapeHtml(ex.weightage_pct)}%</td>
      <td>${ex.teacher_name ? escapeHtml(ex.teacher_name) : escapeHtml(ex.graded_count)}</td>
    </tr>`
    )
    .join('');

  document.getElementById('resultsBody').innerHTML = results
    .slice(0, 150)
    .map(
      (r) => `
    <tr>
      <td><code>${escapeHtml(r.roll_number)}</code></td>
      <td>${escapeHtml(r.student_name)}</td>
      <td>${escapeHtml(r.course_code)}</td>
      <td>${escapeHtml(r.exam_title)}</td>
      <td><strong>${escapeHtml(r.marks_obtained)}</strong> / ${escapeHtml(r.total_marks)}</td>
      <td><span class="badge ${r.grade_letter.startsWith('A') ? 'badge-green' : r.grade_letter === 'F' ? 'badge-red' : 'badge-teal'}">${escapeHtml(r.grade_letter)}</span></td>
      <td>${Number(r.grade_points).toFixed(2)}</td>
    </tr>`
    )
    .join('');

  if (perms.canViewTranscript) {
    const selVal = role === 'Student' ? 0 : Number(document.getElementById('transcriptStudentSelect').value || 1);
    await loadTranscript(selVal);
  }
}

// ============================================================================
// Fees & Printable 3-Copy Bank Challan
// ============================================================================

function openChallanModal(voucherId) {
  const v = state.vouchersList.find((x) => Number(x.voucher_id) === Number(voucherId));
  if (!v) return;
  const copyLabels = ['BANK COPY (HBL / NBP)', 'UNIVERSITY ACCOUNTS COPY', 'STUDENT COPY'];
  const copiesHtml = copyLabels
    .map(
      (lbl) => `
      <div class="challan-copy">
        <div class="challan-copy-head">
          <strong>PUCIT — University of the Punjab</strong>
          <div style="font-size:11px; color:var(--text-muted);">HBL / NBP University Branch</div>
          <span class="challan-copy-tag">${lbl}</span>
        </div>
        <div class="challan-row"><span>Challan No:</span><strong>${escapeHtml(v.voucher_no)}</strong></div>
        <div class="challan-row"><span>Roll No:</span><strong>${escapeHtml(v.roll_number)}</strong></div>
        <div class="challan-row"><span>Student:</span><strong>${escapeHtml(v.student_name)}</strong></div>
        <div class="challan-row"><span>Program:</span><span>${escapeHtml(v.program_code)} &middot; Sem ${escapeHtml(v.current_semester || '')} (${escapeHtml(v.semester_name)})</span></div>
        <div class="challan-row"><span>Quota:</span><span>${escapeHtml(v.admission_category || 'Merit')}${v.scholarship_pct > 0 ? ` (${v.scholarship_pct}% Waiver)` : ''}</span></div>
        <div class="challan-row"><span>Issue / Due:</span><span>${escapeHtml(v.issue_date)} / <strong>${escapeHtml(v.due_date)}</strong></span></div>
        <hr style="border:0; border-top:1px solid var(--border); margin:6px 0;" />
        <div class="challan-row"><span>Tuition Fee</span><span>PKR ${formatMoney(v.tuition_fee)}</span></div>
        <div class="challan-row"><span>Computer Lab Fee</span><span>PKR ${formatMoney(v.lab_fee)}</span></div>
        <div class="challan-row"><span>Library Fund</span><span>PKR ${formatMoney(v.library_fee)}</span></div>
        <div class="challan-row"><span>Examination Fee</span><span>PKR ${formatMoney(v.exam_fee)}</span></div>
        <div class="challan-total"><span>Total Payable</span><span>PKR ${formatMoney(v.total_amount)}</span></div>
        <div class="challan-row"><span>Paid to Date</span><span>PKR ${formatMoney(v.paid_amount)}</span></div>
        <div class="challan-row"><span>Balance Due</span><strong>PKR ${formatMoney(Math.max(0, v.total_amount - v.paid_amount))}</strong></div>
        <div style="margin-top:14px; display:flex; justify-content:space-between; font-size:10.5px; color:var(--text-muted);">
          <span>Status: <strong>${escapeHtml(v.voucher_status)}</strong></span>
          <span>Bank Stamp &amp; Sign</span>
        </div>
      </div>`
    )
    .join('');

  openModal(`Fee Challan — ${v.voucher_no}`, `<div class="challan-sheet">${copiesHtml}</div>`, true);
}

async function loadFees() {
  const perms = state.user?.permissions || {};
  document.getElementById('feesAdminForms').classList.toggle('hidden', !perms.canManageFees);
  document.getElementById('vouchersCardTitle').textContent =
    state.user?.role === 'Student' ? 'My Semester Fee Challans / Vouchers' : 'All Student Fee Challans / Vouchers';

  const { vouchers, payments } = await apiGet('fees');
  state.vouchersList = vouchers;
  const statusClass = (st) =>
    st === 'Paid' ? 'badge-green' : st === 'Partial' ? 'badge-amber' : st === 'Overdue' ? 'badge-red' : 'badge-slate';

  const voucherSelect = document.getElementById('payVoucherSelect');
  if (voucherSelect) {
    voucherSelect.innerHTML = vouchers
      .map(
        (v) =>
          `<option value="${v.voucher_id}">${escapeHtml(v.voucher_no)} — ${escapeHtml(v.student_name)} (${escapeHtml(v.voucher_status)}, Due: PKR ${formatMoney(v.total_amount - v.paid_amount)})</option>`
      )
      .join('');
  }

  document.getElementById('vouchersBody').innerHTML = vouchers
    .map(
      (v) => `
    <tr>
      <td><code>${escapeHtml(v.voucher_no)}</code></td>
      <td><code>${escapeHtml(v.roll_number)}</code></td>
      <td><strong>${escapeHtml(v.student_name)}</strong></td>
      <td>${escapeHtml(v.program_code)}${v.current_semester ? ` <span class="person-sub">(Sem ${escapeHtml(v.current_semester)})</span>` : ''}</td>
      <td>${escapeHtml(v.semester_name)}</td>
      <td>${formatMoney(v.total_amount)}</td>
      <td>${formatMoney(v.paid_amount)}</td>
      <td>${escapeHtml(v.due_date)}</td>
      <td><span class="badge ${statusClass(v.voucher_status)}">${escapeHtml(v.voucher_status)}</span></td>
      <td><button type="button" class="btn btn-outline btn-sm" data-print-challan="${v.voucher_id}">Print Challan</button></td>
    </tr>`
    )
    .join('');

  document.getElementById('paymentsBody').innerHTML = payments
    .map(
      (p) => `
    <tr>
      <td>${escapeHtml(p.payment_date)}</td>
      <td><code>${escapeHtml(p.voucher_no)}</code></td>
      <td>${escapeHtml(p.student_name)} (${escapeHtml(p.roll_number)})</td>
      <td><span class="badge badge-teal">${escapeHtml(p.payment_method)}</span></td>
      <td><code>${escapeHtml(p.reference_no)}</code></td>
      <td><strong>${formatMoney(p.amount_paid)}</strong></td>
      <td>${escapeHtml(p.received_by)}</td>
    </tr>`
    )
    .join('');
}

// ============================================================================
// Notices, Users & Authorities, My Profile
// ============================================================================

async function loadNotices() {
  const perms = state.user?.permissions || {};
  document.getElementById('noticeCreateCard').classList.toggle('hidden', !perms.canManageAnnouncements);
  const { rows } = await apiGet('announcements');
  document.getElementById('noticesCountBadge').textContent = `${rows.length} notices`;
  document.getElementById('noticesBoardList').innerHTML = rows.length
    ? rows
        .map(
          (a) => `
        <div class="notice-card${a.is_pinned ? ' pinned' : ''}">
          <div class="notice-top">
            <h3 class="notice-title">${a.is_pinned ? '&#128204; ' : ''}${escapeHtml(a.title)}</h3>
            <div class="left-btns">
              <span class="badge ${a.category === 'Urgent' ? 'badge-red' : a.category === 'Examination' ? 'badge-amber' : 'badge-teal'}">${escapeHtml(a.category)}</span>
              ${perms.canManageAnnouncements ? `<button type="button" class="btn-danger-sm" data-delete-notice="${a.announcement_id}">Delete</button>` : ''}
            </div>
          </div>
          <p class="notice-body">${escapeHtml(a.body)}</p>
          <div class="notice-meta">
            <span>Target: <strong>${escapeHtml(a.target_role)}</strong>${a.dept_code ? ` &middot; Dept: ${escapeHtml(a.dept_code)}` : ''} &middot; By ${escapeHtml(a.posted_by_name || 'Administration')}</span>
            <span>${escapeHtml(a.published_at || '')}</span>
          </div>
        </div>`
        )
        .join('')
    : '<div class="empty-state">No announcements published yet.</div>';
}

function renderUsersTable() {
  const q = (document.getElementById('userSearch').value || '').toLowerCase();
  const roleFilter = document.getElementById('userRoleFilter').value || '';
  const filtered = state.usersList.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    return `${u.username} ${u.full_name} ${u.email} ${u.authority_level}`.toLowerCase().includes(q);
  });
  document.getElementById('usersCountBadge').textContent = `${filtered.length} of ${state.usersList.length} accounts`;

  document.getElementById('usersBody').innerHTML = filtered
    .map(
      (u) => `
    <tr>
      <td><code>${escapeHtml(u.username)}</code></td>
      <td><strong>${escapeHtml(u.full_name)}</strong><div class="person-sub">${escapeHtml(u.designation_label || '')}</div></td>
      <td><span class="badge ${u.role === 'Admin' ? 'badge-navy' : u.role === 'Faculty' ? 'badge-teal' : 'badge-slate'}">${escapeHtml(u.role)}</span></td>
      <td>
        ${
          u.role === 'Admin'
            ? `<select class="input" style="max-width:140px; padding:4px 8px; font-size:12px;" data-user-authority="${u.user_id}">
                ${['SuperAdmin', 'Registrar', 'Controller', 'Accounts'].map((lvl) => `<option value="${lvl}"${u.authority_level === lvl ? ' selected' : ''}>${lvl}</option>`).join('')}
              </select>`
            : `<span class="badge badge-teal">${escapeHtml(u.authority_level)}</span>`
        }
      </td>
      <td><code>${escapeHtml(u.email)}</code></td>
      <td>${escapeHtml(u.last_login || 'Never')}</td>
      <td><span class="badge ${u.is_active ? 'badge-green' : 'badge-red'}">${u.is_active ? 'Active' : 'Disabled'}</span></td>
      <td>
        <div class="left-btns">
          <button type="button" class="btn btn-outline btn-sm" data-reset-user-pw="${u.user_id}">Reset PW</button>
          <button type="button" class="btn-danger-sm" data-toggle-user="${u.user_id}">${u.is_active ? 'Disable' : 'Enable'}</button>
        </div>
      </td>
    </tr>`
    )
    .join('');
}

async function loadUsers() {
  const { rows } = await apiGet('users');
  state.usersList = rows;
  renderUsersTable();
}

async function loadProfile() {
  const { user } = await apiGet('me');
  state.user = user;
  document.getElementById('profileRoleBadge').textContent = `${user.role} • ${user.authority_level}`;

  const kvs = [
    ['Full Name', user.full_name],
    ['Portal ID / Username', user.username],
    ['University Email', user.email],
    ['Role & Authority', `${user.role} (${user.authority_level})`],
    ['Designation', user.designation_label || '—'],
    ['Last Login', user.last_login || 'Current Session'],
  ];

  if (user.student) {
    kvs.push(
      ['Roll Number', user.student.roll_number],
      ['Program', `${user.student.program_code} — ${user.student.program_name}`],
      ['Department', `${user.student.dept_code} — ${user.student.dept_name}`],
      ['Current Semester & CGPA', `Semester ${user.student.current_semester} • CGPA ${Number(user.student.cgpa).toFixed(2)}`],
      ['Admission Quota & Scholarship', `${user.student.admission_category || 'Merit'}${user.student.scholarship_pct > 0 ? ` (${user.student.scholarship_pct}% Tuition Waiver)` : ''}`],
      ['Phone', user.student.phone || '—'],
      ['Address', user.student.address || '—']
    );
  }
  if (user.teacher) {
    kvs.push(
      ['Employee No', user.teacher.employee_no],
      ['Department', `${user.teacher.dept_code} — ${user.teacher.dept_name}`],
      ['Specialization', user.teacher.specialization || '—'],
      ['Hire Date', user.teacher.hire_date],
      ['Monthly Salary (Confidential)', `PKR ${formatMoney(user.teacher.salary)}`],
      ['Phone', user.teacher.phone || '—']
    );
  }

  document.getElementById('profileDetailsWrap').innerHTML = `
    <div class="profile-kv-grid">
      ${kvs.map(([k, v]) => `<div class="profile-kv"><div class="k">${escapeHtml(k)}</div><div class="v">${escapeHtml(v)}</div></div>`).join('')}
    </div>
  `;
}

// ============================================================================
// SQL Console & 20-Table ER Diagram (SuperAdmin)
// ============================================================================

async function loadSchemaAndSqlExplorer() {
  const { tables } = await apiGet('schema');
  state.schemaTables = tables;
  document.getElementById('sqlTableCountBadge').textContent = tables.length;

  document.getElementById('sqlTableList').innerHTML = tables
    .map(
      (t, idx) => `
    <div class="schema-table-item">
      <button class="schema-table-btn" type="button" data-toggle-table="${idx}">
        <span>${escapeHtml(t.name)}</span>
        <span class="badge badge-slate">${t.rowCount}</span>
      </button>
      <div class="schema-cols hidden" id="schema-cols-${idx}">
        ${t.columns
          .map(
            (c) => `
          <div class="schema-col-row">
            <span>${c.col_key === 'PRI' ? 'PK ' : ''}${escapeHtml(c.name)}</span>
            <span>${escapeHtml(c.type)}</span>
          </div>`
          )
          .join('')}
        <div class="schema-col-actions">
          <button type="button" class="btn btn-outline btn-sm" data-quick-select="${escapeHtml(t.name)}">SELECT *</button>
          <button type="button" class="btn btn-outline btn-sm" data-quick-desc="${escapeHtml(t.name)}">DESCRIBE</button>
        </div>
      </div>
    </div>`
    )
    .join('');

  document.getElementById('erGrid').innerHTML = tables
    .map((t) => {
      const fkSet = new Set(t.foreignKeys.map((f) => f.from_col));
      return `
      <div class="er-card">
        <div class="er-card-head">
          ${escapeHtml(t.name)}
          <span>${t.rowCount} rows</span>
        </div>
        <div class="er-card-body">
          ${t.columns
            .map((c) => {
              const tag = c.col_key === 'PRI' ? '<span class="pk">PK</span> ' : fkSet.has(c.name) ? '<span class="fk">FK</span> ' : '';
              return `<div class="er-col"><span>${tag}${escapeHtml(c.name)}</span><span>${escapeHtml(c.type)}</span></div>`;
            })
            .join('')}
        </div>
      </div>`;
    })
    .join('');

  const fkRows = [];
  tables.forEach((t) => {
    t.foreignKeys.forEach((fk) => {
      fkRows.push({ child: t.name, ...fk });
    });
  });
  document.getElementById('fkMatrixBody').innerHTML = fkRows
    .map(
      (r) => `
    <tr>
      <td><strong>${escapeHtml(r.child)}</strong></td>
      <td><code>${escapeHtml(r.from_col)}</code></td>
      <td><strong>${escapeHtml(r.to_table)}</strong></td>
      <td><code>${escapeHtml(r.to_col)}</code></td>
    </tr>`
    )
    .join('');
}

function renderSampleQueries() {
  const categories = ['All', 'Students & Quota', 'CGPA & Merit', 'Fees & Challans', 'Attendance & Exams', 'Faculty & Rooms', 'Schema & Joins'];
  document.getElementById('presetCats').innerHTML = categories
    .map(
      (cat) =>
        `<button type="button" class="cat-tab${state.activePresetCategory === cat ? ' active' : ''}" data-preset-cat="${escapeHtml(cat)}">${escapeHtml(cat === 'All' ? `All (${SAMPLE_QUERIES.length})` : cat)}</button>`
    )
    .join('');

  const list =
    state.activePresetCategory === 'All'
      ? SAMPLE_QUERIES
      : SAMPLE_QUERIES.filter((q) => q.category === state.activePresetCategory);

  document.getElementById('sampleQueryChips').innerHTML = list
    .map((q) => {
      const idx = SAMPLE_QUERIES.indexOf(q);
      return `
      <button type="button" class="preset-card" data-sample-idx="${idx}">
        <span class="preset-title">${escapeHtml(q.label)}</span>
        <span class="preset-desc">${escapeHtml(q.desc)}</span>
      </button>`;
    })
    .join('');
}

function renderSqlHistory() {
  const wrap = document.getElementById('sqlHistoryList');
  if (state.sqlHistory.length === 0) {
    wrap.innerHTML = '<div class="muted-text">Executed queries will appear here for quick re-run.</div>';
    return;
  }
  wrap.innerHTML = state.sqlHistory
    .map(
      (h, idx) => `
    <div class="history-item" data-history-idx="${idx}">
      <div class="history-sql">${escapeHtml(h.query)}</div>
      <span class="badge ${h.ok ? 'badge-green' : 'badge-red'}">${escapeHtml(h.summary)}</span>
    </div>`
    )
    .join('');
}

async function runSqlQuery(overrideSql = null) {
  const editor = document.getElementById('sqlEditor');
  const query = (overrideSql !== null ? overrideSql : editor.value).trim();
  if (overrideSql !== null) {
    editor.value = overrideSql;
  }

  const feedback = document.getElementById('sqlFeedback');
  const wrap = document.getElementById('sqlResultsWrap');
  const badge = document.getElementById('sqlResultBadge');
  const meta = document.getElementById('sqlMetaInfo');
  const exportBtn = document.getElementById('btnExportCsv');

  if (!query) {
    feedback.innerHTML = '<div class="sql-alert error">Please enter an SQL query before clicking Run.</div>';
    return;
  }

  meta.textContent = 'Running...';
  try {
    const res = await apiPost('sql', { query });
    state.lastSqlResult = res;
    meta.textContent = `Completed in ${res.elapsedMs} ms`;

    if (res.type === 'resultset') {
      badge.className = 'badge badge-green';
      badge.textContent = `${res.rowCount} row(s) • ${res.elapsedMs} ms`;
      feedback.innerHTML = `<div class="sql-alert success">Query returned ${res.rowCount} row(s) in ${res.elapsedMs} ms.</div>`;

      if (res.rows.length === 0) {
        wrap.innerHTML = '<div class="empty-state">Query succeeded with 0 matching rows.</div>';
        exportBtn.disabled = true;
      } else {
        exportBtn.disabled = false;
        const thead = `<thead><tr>${res.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${res.rows
          .map(
            (row) =>
              `<tr>${res.columns
                .map((col) => {
                  const val = row[col];
                  return val === null ? '<td><span class="muted-text">NULL</span></td>' : `<td>${escapeHtml(val)}</td>`;
                })
                .join('')}</tr>`
          )
          .join('')}</tbody>`;
        wrap.innerHTML = `<table>${thead}${tbody}</table>`;
      }
      state.sqlHistory.unshift({ query, ok: true, summary: `${res.rowCount} rows` });
    } else {
      exportBtn.disabled = true;
      badge.className = 'badge badge-teal';
      badge.textContent = `${res.affectedRows} affected • ${res.elapsedMs} ms`;
      feedback.innerHTML = `<div class="sql-alert success">${escapeHtml(res.message)} (${res.elapsedMs} ms)</div>`;
      wrap.innerHTML = '<div class="empty-state">Statement executed. Run a SELECT query to inspect updated records.</div>';
      state.sqlHistory.unshift({ query, ok: true, summary: `${res.affectedRows} affected` });
      loadSchemaAndSqlExplorer().catch(() => {});
    }
  } catch (err) {
    state.lastSqlResult = null;
    exportBtn.disabled = true;
    meta.textContent = 'Error';
    badge.className = 'badge badge-red';
    badge.textContent = 'SQL Error';
    feedback.innerHTML = `<div class="sql-alert error">${escapeHtml(err.message)}</div>`;
    wrap.innerHTML = '';
    state.sqlHistory.unshift({ query, ok: false, summary: 'Error' });
  }

  state.sqlHistory = state.sqlHistory.slice(0, 12);
  renderSqlHistory();
}

function exportLastSqlCsv() {
  const res = state.lastSqlResult;
  if (!res || !res.rows || res.rows.length === 0) return;
  const csvEscape = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    res.columns.map(csvEscape).join(','),
    ...res.rows.map((r) => res.columns.map((c) => csvEscape(r[c])).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'pucit_ums_query_result.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// View Router & Event Bindings
// ============================================================================

async function loadViewData(viewName) {
  try {
    if (viewName === 'dashboard') await loadDashboard();
    else if (viewName === 'students') await loadStudents();
    else if (viewName === 'teachers') await loadTeachers();
    else if (viewName === 'departments') await loadDepartments();
    else if (viewName === 'courses') await loadCourses();
    else if (viewName === 'attendance') await loadAttendance();
    else if (viewName === 'exams') await loadExams();
    else if (viewName === 'fees') await loadFees();
    else if (viewName === 'notices') await loadNotices();
    else if (viewName === 'users') await loadUsers();
    else if (viewName === 'profile') await loadProfile();
    else if (viewName === 'sql' || viewName === 'schema') await loadSchemaAndSqlExplorer();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function performLogin(identifier, password, portalRole) {
  const errBox = document.getElementById('loginError');
  errBox.classList.add('hidden');
  try {
    const res = await apiPost('login', { identifier, password, portal_role: portalRole });
    setToken(res.token);
    setupPortalForUser(res.user);
    await loadMeta();
    switchView('dashboard');
    showToast(`Welcome, ${res.user.full_name}`);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

function setLoginRoleTab(role) {
  state.loginRole = role;
  document.querySelectorAll('.role-tab').forEach((b) => b.classList.toggle('active', b.dataset.loginRole === role));
  const idLabel = document.getElementById('loginIdLabel');
  const idInput = document.getElementById('loginIdentifier');
  const btn = document.getElementById('btnLoginSubmit');

  if (role === 'Student') {
    idLabel.textContent = 'Student Roll No or PUCIT Email';
    idInput.placeholder = 'e.g. BCSF24M001 or zeeshan.tariq@pucit.edu.pk';
    btn.textContent = 'Sign In to Student Portal';
  } else if (role === 'Faculty') {
    idLabel.textContent = 'Faculty Employee ID or PUCIT Email';
    idInput.placeholder = 'e.g. PUCIT-101 or abdul.mateen@pucit.edu.pk';
    btn.textContent = 'Sign In to Faculty Portal';
  } else {
    idLabel.textContent = 'Admin Authority ID or Email';
    idInput.placeholder = 'e.g. ADMIN-001, EXAM-001, FIN-001';
    btn.textContent = 'Sign In to Administration Console';
  }
}

function bindEvents() {
  // Login Gate Events
  document.getElementById('loginRoleTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-login-role]');
    if (tab) setLoginRoleTab(tab.dataset.loginRole);
  });

  document.getElementById('btnTogglePw').addEventListener('click', () => {
    const inp = document.getElementById('loginPassword');
    const btn = document.getElementById('btnTogglePw');
    inp.type = inp.type === 'password' ? 'text' : 'password';
    btn.textContent = inp.type === 'password' ? 'Show' : 'Hide';
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('loginIdentifier').value.trim();
    const pw = document.getElementById('loginPassword').value;
    await performLogin(id, pw, state.loginRole);
  });

  document.getElementById('demoQuickGrid').addEventListener('click', async (e) => {
    const pill = e.target.closest('[data-demo-id]');
    if (!pill) return;
    const role = pill.dataset.demoRole;
    const id = pill.dataset.demoId;
    const pw = pill.dataset.demoPw;
    setLoginRoleTab(role);
    document.getElementById('loginIdentifier').value = id;
    document.getElementById('loginPassword').value = pw;
    await performLogin(id, pw, role);
  });

  document.getElementById('btnLogout').addEventListener('click', async () => {
    try { await apiPost('logout', {}); } catch (_) {}
    handleUnauthorized();
    showToast('Signed out of PUCIT CMS');
  });

  // Navigation & Global Actions
  document.getElementById('navList').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn && btn.dataset.view) switchView(btn.dataset.view);
  });

  document.getElementById('mainContent').addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-jump-view]');
    if (jump) {
      switchView(jump.dataset.jumpView);
      return;
    }
    const rosterBtn = e.target.closest('[data-view-roster]');
    if (rosterBtn) {
      try {
        await openCourseRosterModal(Number(rosterBtn.dataset.viewRoster));
      } catch (err) { showToast(err.message, true); }
      return;
    }
    const markSecBtn = e.target.closest('[data-mark-section]');
    if (markSecBtn) {
      const offId = markSecBtn.dataset.markSection;
      switchView('attendance');
      setTimeout(async () => {
        document.getElementById('bulkAttOfferingSelect').value = offId;
        await loadBulkAttendanceRoster();
      }, 150);
      return;
    }
  });

  document.getElementById('btnOpenSqlQuick').addEventListener('click', () => switchView('sql'));
  document.getElementById('btnOpenProfileQuick').addEventListener('click', () => switchView('profile'));
  document.getElementById('btnRefreshAll').addEventListener('click', async () => {
    await loadMeta();
    await loadViewData(state.currentView);
    showToast('Data refreshed');
  });

  const togglePairs = [
    ['btnShowStudentForm', 'studentFormCard'],
    ['btnShowTeacherForm', 'teacherFormCard'],
    ['btnShowDeptForm', 'deptFormCard'],
    ['btnShowCourseForm', 'courseFormCard'],
    ['btnShowOfferingForm', 'offeringFormCard'],
    ['btnShowEnrollForm', 'adminEnrollFormCard'],
  ];
  togglePairs.forEach(([btnId, cardId]) => {
    const btn = document.getElementById(btnId);
    if (btn) btn.addEventListener('click', () => document.getElementById(cardId).classList.toggle('hidden'));
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.add('hidden'));
  });

  document.getElementById('studentSearch').addEventListener('input', renderStudentsTable);
  document.getElementById('studentDeptFilter').addEventListener('change', renderStudentsTable);
  document.getElementById('studentQuotaFilter').addEventListener('change', renderStudentsTable);
  document.getElementById('teacherSearch').addEventListener('input', renderTeachersTable);
  document.getElementById('userSearch').addEventListener('input', renderUsersTable);
  document.getElementById('userRoleFilter').addEventListener('change', renderUsersTable);

  // Forms
  document.getElementById('studentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await apiPost('students', payload);
      e.target.reset();
      document.getElementById('studentFormCard').classList.add('hidden');
      await loadStudents();
      await loadMeta();
      showToast(`Student enrolled! Portal login: ${res.login_username} / ${res.default_password}`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('studentsBody').addEventListener('click', async (e) => {
    const trBtn = e.target.closest('[data-open-transcript]');
    if (trBtn) {
      const sid = trBtn.dataset.openTranscript;
      switchView('exams');
      setTimeout(async () => {
        document.getElementById('transcriptStudentSelect').value = sid;
        await loadTranscript(Number(sid));
      }, 150);
      return;
    }
    const id = e.target.dataset.deleteStudent;
    if (!id) return;
    if (!confirm('Delete this student record? Related logins, enrollments, results, and vouchers will be removed.')) return;
    try {
      await apiPost('students_delete', { student_id: Number(id) });
      await loadStudents();
      await loadMeta();
      showToast('Student deleted');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('teacherForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await apiPost('teachers', payload);
      e.target.reset();
      document.getElementById('teacherFormCard').classList.add('hidden');
      await loadTeachers();
      await loadMeta();
      showToast(`Faculty added! Portal login: ${res.login_username} / ${res.default_password}`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('teachersBody').addEventListener('click', async (e) => {
    const id = e.target.dataset.deleteTeacher;
    if (!id) return;
    if (!confirm('Delete this faculty record?')) return;
    try {
      await apiPost('teachers_delete', { teacher_id: Number(id) });
      await loadTeachers();
      await loadMeta();
      showToast('Faculty member deleted');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('deptForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('departments', payload);
      e.target.reset();
      document.getElementById('deptFormCard').classList.add('hidden');
      await loadDepartments();
      await loadMeta();
      showToast('Department added');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('courseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('courses', payload);
      e.target.reset();
      document.getElementById('courseFormCard').classList.add('hidden');
      await loadCourses();
      await loadMeta();
      showToast('Course added');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('offeringForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('offerings_create', payload);
      e.target.reset();
      document.getElementById('offeringFormCard').classList.add('hidden');
      await loadCourses();
      await loadMeta();
      showToast('Class offering published');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('adminEnrollForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('admin_enroll', payload);
      document.getElementById('adminEnrollFormCard').classList.add('hidden');
      await loadCourses();
      await loadMeta();
      showToast('Student enrolled in section');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('offeringsBody').addEventListener('click', async (e) => {
    const selfBtn = e.target.closest('[data-self-enroll]');
    if (selfBtn) {
      const offeringId = Number(selfBtn.dataset.selfEnroll);
      const action = selfBtn.dataset.enrollAction;
      if (action === 'drop' && !confirm('Drop this course from your semester registration?')) return;
      try {
        const res = await apiPost('enroll_self', { offering_id: offeringId, action });
        await loadCourses();
        await loadMeta();
        showToast(res.message);
      } catch (err) { showToast(err.message, true); }
    }
  });

  // Bulk & Single Attendance
  document.getElementById('btnLoadBulkRoster').addEventListener('click', async () => {
    try { await loadBulkAttendanceRoster(); } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('btnMarkAllPresent').addEventListener('click', () => {
    document.querySelectorAll('#bulkRosterBody .bulk-status-select').forEach((sel) => { sel.value = 'Present'; });
  });

  document.getElementById('btnSaveBulkAttendance').addEventListener('click', async () => {
    const offering_id = Number(document.getElementById('bulkAttOfferingSelect').value);
    const class_date = document.getElementById('bulkAttDateInput').value;
    const records = [];
    document.querySelectorAll('#bulkRosterBody tr[data-bulk-enr]').forEach((tr) => {
      records.push({
        enrollment_id: Number(tr.dataset.bulkEnr),
        status: tr.querySelector('.bulk-status-select').value,
        remarks: tr.querySelector('.bulk-remark-input').value.trim() || null,
      });
    });
    try {
      const res = await apiPost('attendance_bulk', { offering_id, class_date, records });
      await loadAttendance();
      showToast(res.message);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('attendanceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('attendance', payload);
      await loadAttendance();
      showToast('Attendance recorded');
    } catch (err) { showToast(err.message, true); }
  });

  // Exams, Results & Transcript
  document.getElementById('examForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    payload.kind = 'exam';
    try {
      await apiPost('exams', payload);
      e.target.reset();
      await loadExams();
      await loadMeta();
      showToast('Examination scheduled');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('resultForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    payload.kind = 'result';
    try {
      await apiPost('exams', payload);
      e.target.reset();
      await loadExams();
      showToast('Result saved and graded');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('transcriptStudentSelect').addEventListener('change', (e) => {
    loadTranscript(Number(e.target.value)).catch((err) => showToast(err.message, true));
  });

  document.getElementById('btnPrintTranscript').addEventListener('click', () => window.print());

  // Fees & Challans
  document.getElementById('issueVoucherForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await apiPost('fee_voucher_issue', payload);
      e.target.reset();
      await loadFees();
      showToast(`Challan ${res.voucher_no} issued (PKR ${formatMoney(res.total_amount)})`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('paymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('fees', payload);
      e.target.reset();
      await loadFees();
      showToast('Payment posted and challan updated');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('vouchersBody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-print-challan]');
    if (btn) openChallanModal(Number(btn.dataset.printChallan));
  });

  // Notices
  document.getElementById('noticeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    payload.is_pinned = fd.has('is_pinned');
    try {
      await apiPost('announcements', payload);
      e.target.reset();
      await loadNotices();
      showToast('Campus circular published');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('noticesBoardList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-notice]');
    if (!btn) return;
    if (!confirm('Remove this announcement?')) return;
    try {
      await apiPost('announcements_delete', { announcement_id: Number(btn.dataset.deleteNotice) });
      await loadNotices();
      showToast('Circular removed');
    } catch (err) { showToast(err.message, true); }
  });

  // Users & Authority Management
  document.getElementById('usersBody').addEventListener('click', async (e) => {
    const toggleBtn = e.target.closest('[data-toggle-user]');
    if (toggleBtn) {
      try {
        const res = await apiPost('users', { user_id: Number(toggleBtn.dataset.toggleUser), action: 'toggle_active' });
        await loadUsers();
        showToast(res.message);
      } catch (err) { showToast(err.message, true); }
      return;
    }
    const resetBtn = e.target.closest('[data-reset-user-pw]');
    if (resetBtn) {
      const pw = prompt('Enter new password for this user (min 6 chars):', 'pucit123');
      if (!pw) return;
      try {
        const res = await apiPost('users', { user_id: Number(resetBtn.dataset.resetUserPw), action: 'reset_password', new_password: pw });
        showToast(res.message);
      } catch (err) { showToast(err.message, true); }
    }
  });

  document.getElementById('usersBody').addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-user-authority]');
    if (!sel) return;
    try {
      const res = await apiPost('users', { user_id: Number(sel.dataset.userAuthority), action: 'update_authority', authority_level: sel.value });
      showToast(res.message);
    } catch (err) {
      showToast(err.message, true);
      loadUsers();
    }
  });

  // Change Password
  document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    if (payload.new_password !== payload.confirm_password) {
      showToast('New password and confirmation do not match.', true);
      return;
    }
    try {
      const res = await apiPost('change_password', payload);
      e.target.reset();
      showToast(res.message);
    } catch (err) { showToast(err.message, true); }
  });

  // SQL Console Events
  document.getElementById('btnRunSql').addEventListener('click', () => runSqlQuery());
  document.getElementById('btnClearSql').addEventListener('click', () => {
    document.getElementById('sqlEditor').value = '';
    document.getElementById('sqlFeedback').innerHTML = '';
  });
  document.getElementById('btnExportCsv').addEventListener('click', exportLastSqlCsv);

  document.getElementById('btnResetDb').addEventListener('click', async () => {
    if (!confirm('Reset the local database back to the initial 20-table PUCIT dataset? You will need to sign in again.')) return;
    try {
      const res = await apiPost('reset_db', {});
      showToast(res.message);
      handleUnauthorized();
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('sqlEditor').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runSqlQuery();
    }
  });

  document.getElementById('presetCats').addEventListener('click', (e) => {
    const cat = e.target.dataset.presetCat;
    if (!cat) return;
    state.activePresetCategory = cat;
    renderSampleQueries();
  });

  document.getElementById('sampleQueryChips').addEventListener('click', (e) => {
    const card = e.target.closest('[data-sample-idx]');
    if (card) runSqlQuery(SAMPLE_QUERIES[Number(card.dataset.sampleIdx)].sql);
  });

  document.getElementById('sqlTableList').addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-toggle-table]');
    if (toggleBtn) {
      document.getElementById(`schema-cols-${toggleBtn.dataset.toggleTable}`).classList.toggle('hidden');
      return;
    }
    const selTbl = e.target.dataset.quickSelect;
    if (selTbl) { runSqlQuery(`SELECT * FROM ${selTbl} LIMIT 50;`); return; }
    const descTbl = e.target.dataset.quickDesc;
    if (descTbl) runSqlQuery(`DESCRIBE ${descTbl};`);
  });

  document.getElementById('sqlHistoryList').addEventListener('click', (e) => {
    const item = e.target.closest('[data-history-idx]');
    if (!item) return;
    const rec = state.sqlHistory[Number(item.dataset.historyIdx)];
    if (rec) runSqlQuery(rec.query);
  });

  // Department Group Photo Upload / Delete / Lightbox
  const deptPhotoGrid = document.getElementById('deptPhotoGrid');
  deptPhotoGrid.addEventListener('change', (e) => {
    const input = e.target;
    const deptId = input.dataset.deptUpload;
    if (!deptId || !input.files || !input.files[0]) return;
    const file = input.files[0];
    if (file.size > 10 * 1024 * 1024) {
      showToast('Please select an image smaller than 10 MB.', true);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await apiPost('dept_photo', { department_id: Number(deptId), data_url: reader.result });
        await loadDepartments();
        showToast('Department group photo uploaded');
      } catch (err) { showToast(err.message, true); }
    };
    reader.readAsDataURL(file);
  });

  deptPhotoGrid.addEventListener('click', async (e) => {
    const removeId = e.target.dataset.deptRemovePhoto;
    if (removeId) {
      try {
        await apiPost('dept_photo_delete', { department_id: Number(removeId) });
        await loadDepartments();
        showToast('Department photo removed');
      } catch (err) { showToast(err.message, true); }
      return;
    }
    const lbSrc = e.target.dataset.lightboxSrc;
    if (lbSrc) {
      document.getElementById('lightboxImg').src = lbSrc;
      document.getElementById('lightboxCaption').textContent = e.target.dataset.lightboxTitle || '';
      document.getElementById('photoLightbox').classList.remove('hidden');
    }
  });

  const closeLightbox = () => document.getElementById('photoLightbox').classList.add('hidden');
  document.getElementById('btnCloseLightbox').addEventListener('click', closeLightbox);
  document.getElementById('photoLightbox').addEventListener('click', (e) => {
    if (e.target.id === 'photoLightbox') closeLightbox();
  });

  // Universal Modal
  document.getElementById('btnCloseUmsModal').addEventListener('click', closeModal);
  document.getElementById('btnModalPrint').addEventListener('click', () => window.print());
  document.getElementById('umsModal').addEventListener('click', (e) => {
    if (e.target.id === 'umsModal') closeModal();
  });
}

async function init() {
  const today = new Date().toISOString().slice(0, 10);
  ['attDateInput', 'bulkAttDateInput', 'examDateInput', 'payDateInput'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = today;
  });

  renderSampleQueries();
  document.getElementById('sqlEditor').value = SAMPLE_QUERIES[2].sql;
  bindEvents();

  if (state.token) {
    try {
      const me = await apiGet('me');
      setupPortalForUser(me.user);
      await loadMeta();
      await loadDashboard();
      return;
    } catch (_) {
      handleUnauthorized();
    }
  }
}

init();

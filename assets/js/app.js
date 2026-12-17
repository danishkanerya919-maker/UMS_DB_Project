// ============================================================================
// PUCIT University Management System (UMS) — Frontend Controller
// Works identically with PHP/MySQL (XAMPP) and Node.js/SQLite localhost server
// ============================================================================

const API_BASE = 'api/api.php';

const state = {
  currentView: 'dashboard',
  meta: null,
  students: [],
  teachers: [],
  schemaTables: [],
  lastSqlResult: null,
  sqlHistory: [],
  activePresetCategory: 'All',
};

const VIEW_TITLES = {
  dashboard: ['Campus Overview', 'Punjab University College of Information Technology — Centralized 17-Table System'],
  students: ['PUCIT Student Directory', 'Browse, search, and enroll PUCIT students across degree programs'],
  teachers: ['PUCIT Faculty Directory', 'Maintain professors, lecturers, designations, and specializations'],
  departments: ['Departments & Programs', 'PUCIT faculties, academic departments, and degree tracks'],
  courses: ['Courses & Class Offerings', 'Course catalog, semester offerings, schedules, and campus rooms'],
  attendance: ['Attendance Register', 'Track and record daily lecture & lab attendance'],
  exams: ['Examinations & Results', 'Schedule exams, record marks, and auto-calculate GPA grades'],
  fees: ['Fees & Challan Vouchers', 'Monitor student fee vouchers, due dates, and payments'],
  sql: ['SQL Query Console', 'Execute any of the 20 common queries or write custom SQL across all 17 tables'],
  schema: ['17-Table Schema & ER Map', 'Inspect tables, keys, relationships, and download MySQL GUI scripts'],
};

const SAMPLE_QUERIES = [
  {
    category: 'Schema',
    label: '1. Show All 17 Tables',
    desc: 'List every table in the UMS database',
    sql: 'SHOW TABLES;',
  },
  {
    category: 'Schema',
    label: '2. Describe Students Table',
    desc: 'Inspect columns and data types of students',
    sql: 'DESCRIBE students;',
  },
  {
    category: 'Students',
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
    category: 'Students',
    label: '4. Find Specific Students (Zeeshan, Danish, Mohib...)',
    desc: 'Lookup featured PUCIT students by first name',
    sql: `SELECT roll_number, CONCAT(first_name, ' ', last_name) AS full_name,
       email, current_semester, cgpa, status
FROM students
WHERE first_name IN ('Zeeshan', 'Danish', 'Zyan', 'Arham', 'Shaheer', 'Rafay', 'Tariq', 'Mohib', 'Haseeb')
ORDER BY student_id;`,
  },
  {
    category: 'Students',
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
    category: 'Students',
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
    category: 'Students',
    label: '7. Gender & Status Breakdown',
    desc: 'Count students grouped by gender and academic status',
    sql: `SELECT gender, status, COUNT(*) AS student_count, ROUND(AVG(cgpa), 2) AS avg_cgpa
FROM students
GROUP BY gender, status
ORDER BY student_count DESC;`,
  },
  {
    category: 'Students',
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
    category: 'Students',
    label: '9. Search Students by Area (Model Town / Johar Town)',
    desc: 'Pattern match student addresses in Lahore',
    sql: `SELECT roll_number, CONCAT(first_name, ' ', last_name) AS student_name,
       phone, address, email
FROM students
WHERE address LIKE '%Model Town%' OR address LIKE '%Johar Town%'
ORDER BY roll_number;`,
  },
  {
    category: 'Faculty & Courses',
    label: '10. PUCIT Faculty & Departments',
    desc: 'List Abdul Mateen, Asim Rasul, Sir Idrees, Mam Esha, etc.',
    sql: `SELECT t.employee_no, CONCAT(t.first_name, ' ', t.last_name) AS faculty_name,
       t.designation, d.dept_code, t.specialization, t.email, t.salary
FROM teachers t
JOIN departments d ON d.department_id = t.department_id
ORDER BY t.salary DESC;`,
  },
  {
    category: 'Faculty & Courses',
    label: '11. Course Offerings, Rooms & Instructors',
    desc: '4-table JOIN across offerings, courses, teachers, classrooms & buildings',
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
    category: 'Faculty & Courses',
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
    category: 'Faculty & Courses',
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
    category: 'Faculty & Courses',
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
    category: 'Exams & Attendance',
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
    category: 'Exams & Attendance',
    label: '16. Average Marks Per Examination',
    desc: 'Class average, highest, and lowest score for every exam',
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
    category: 'Exams & Attendance',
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
    category: 'Fees & Schema',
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
    category: 'Fees & Schema',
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
    category: 'Fees & Schema',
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
  setTimeout(() => el.remove(), 3400);
}

async function apiGet(endpoint) {
  const res = await fetch(`${API_BASE}?endpoint=${encodeURIComponent(endpoint)}`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function apiPost(endpoint, payload = {}) {
  const res = await fetch(`${API_BASE}?endpoint=${encodeURIComponent(endpoint)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  const [title, subtitle] = VIEW_TITLES[viewName] || ['PUCIT UMS', ''];
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = subtitle;
  loadViewData(viewName);
}

async function loadMeta() {
  const { meta } = await apiGet('meta');
  state.meta = meta;

  const fillSelect = (id, rows, valueKey, labelFn, prefixOption = null) => {
    const el = document.getElementById(id);
    if (!el) return;
    const opts = rows.map((r) => `<option value="${escapeHtml(r[valueKey])}">${escapeHtml(labelFn(r))}</option>`).join('');
    el.innerHTML = (prefixOption || '') + opts;
  };

  fillSelect('stuDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('studentDeptFilter', meta.departments, 'dept_code', (d) => `${d.dept_code} - ${d.dept_name}`, '<option value="">All Departments</option>');
  fillSelect('tchDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('courseDeptSelect', meta.departments, 'department_id', (d) => `${d.dept_code} - ${d.dept_name}`);
  fillSelect('stuProgSelect', meta.programs, 'program_id', (p) => `${p.program_code} - ${p.program_name}`);
  fillSelect('deptFacultySelect', meta.faculties, 'faculty_id', (f) => `${f.faculty_code} - ${f.faculty_name}`);
  fillSelect('attEnrollmentSelect', meta.enrollments, 'enrollment_id', (e) => `${e.roll_number} (${e.student_name}) — ${e.course_code}`);
  fillSelect('examOfferingSelect', meta.offerings, 'offering_id', (o) => `${o.course_code} (${o.semester_code} Sec ${o.section}) - ${o.course_title}`);
  fillSelect('resExamSelect', meta.exams, 'exam_id', (ex) => `${ex.course_code}: ${ex.exam_title} (/${ex.total_marks})`);
  fillSelect('resStudentSelect', meta.students, 'student_id', (s) => `${s.roll_number} — ${s.full_name}`);
}

async function loadDashboard() {
  const data = await apiGet('dashboard');
  document.getElementById('engineBadge').textContent = data.engine;
  document.getElementById('navStudentCount').textContent = data.counts.students;

  const c = data.counts;
  const kpis = [
    { label: 'Database Tables', value: c.tables, note: 'Normalized 3NF MySQL/SQLite', cls: 'navy' },
    { label: 'PUCIT Students', value: c.students, note: '@pucit.edu.pk directory', cls: '' },
    { label: 'Faculty Members', value: c.teachers, note: 'Professors & Lecturers', cls: 'green' },
    { label: 'Departments', value: c.departments, note: 'CS, SE, IT, DS, AI, Math', cls: '' },
    { label: 'Courses', value: c.courses, note: `${c.enrollments} enrollments`, cls: 'amber' },
    { label: 'Examinations', value: c.exams, note: 'Scheduled & graded', cls: '' },
  ];
  document.getElementById('kpiGrid').innerHTML = kpis
    .map(
      (k) => `
    <div class="kpi-card ${k.cls}">
      <div class="kpi-label">${escapeHtml(k.label)}</div>
      <div class="kpi-value">${escapeHtml(k.value)}</div>
      <div class="kpi-note">${escapeHtml(k.note)}</div>
    </div>`
    )
    .join('');

  document.getElementById('dashDeptBody').innerHTML = data.deptBreakdown
    .map(
      (d) => `
    <tr>
      <td><span class="badge badge-teal">${escapeHtml(d.dept_code)}</span></td>
      <td>${escapeHtml(d.dept_name)}</td>
      <td><strong>${escapeHtml(d.student_count)}</strong></td>
      <td>${escapeHtml(d.teacher_count)}</td>
      <td>${escapeHtml(d.course_count)}</td>
    </tr>`
    )
    .join('');

  const fee = data.feeStats;
  const att = data.attendanceStats;
  const attRate = att.total_records > 0 ? Math.round((att.present_count / att.total_records) * 100) : 0;
  const collPct = fee.total_billed > 0 ? Math.round((fee.total_collected / fee.total_billed) * 100) : 0;

  document.getElementById('dashHealth').innerHTML = `
    <div class="health-item">
      <div class="label">Total Fee Billed</div>
      <div class="value">PKR ${formatMoney(fee.total_billed)}</div>
    </div>
    <div class="health-item">
      <div class="label">Fee Collected (${collPct}%)</div>
      <div class="value">PKR ${formatMoney(fee.total_collected)}</div>
    </div>
    <div class="health-item">
      <div class="label">Pending / Overdue Challans</div>
      <div class="value">${escapeHtml(fee.pending_vouchers || 0)}</div>
    </div>
    <div class="health-item">
      <div class="label">Present Attendance Rate</div>
      <div class="value">${attRate}% (${escapeHtml(att.present_count || 0)}/${escapeHtml(att.total_records || 0)})</div>
    </div>
  `;

  document.getElementById('dashEnrollBody').innerHTML = data.recentEnrollments
    .map(
      (r) => `
    <tr>
      <td>#${escapeHtml(r.enrollment_id)}</td>
      <td><code>${escapeHtml(r.roll_number)}</code></td>
      <td><strong>${escapeHtml(r.student_name)}</strong></td>
      <td><strong>${escapeHtml(r.course_code)}</strong> — ${escapeHtml(r.course_title)}</td>
      <td>${escapeHtml(r.section)}</td>
      <td>${escapeHtml(r.enrolled_date)}</td>
      <td><span class="badge badge-green">${escapeHtml(r.enrollment_status)}</span></td>
    </tr>`
    )
    .join('');
}

function renderStudentsTable() {
  const q = (document.getElementById('studentSearch').value || '').toLowerCase();
  const deptFilter = document.getElementById('studentDeptFilter').value || '';
  const filtered = state.students.filter((s) => {
    if (deptFilter && s.dept_code !== deptFilter) return false;
    return `${s.roll_number} ${s.first_name} ${s.last_name} ${s.program_code} ${s.dept_code} ${s.email} ${s.address || ''}`
      .toLowerCase()
      .includes(q);
  });

  document.getElementById('studentsCountBadge').textContent = `${filtered.length} of ${state.students.length} students`;

  document.getElementById('studentsBody').innerHTML = filtered
    .map(
      (s) => `
    <tr>
      <td>
        <div class="person-cell">
          <div class="avatar-circle ${avatarToneClass(s.student_id)}">${escapeHtml(getInitials(s.first_name, s.last_name))}</div>
          <div>
            <strong>${escapeHtml(s.first_name)} ${escapeHtml(s.last_name)}</strong>
            <div class="person-sub">${escapeHtml(s.address || 'Lahore')}</div>
          </div>
        </div>
      </td>
      <td><code>${escapeHtml(s.roll_number)}</code></td>
      <td><strong>${escapeHtml(s.program_code)}</strong> <span class="person-sub">(${escapeHtml(s.dept_code)})</span></td>
      <td>Sem ${escapeHtml(s.current_semester)}</td>
      <td><strong>${Number(s.cgpa).toFixed(2)}</strong></td>
      <td><code>${escapeHtml(s.email)}</code></td>
      <td><span class="badge ${s.status === 'Active' ? 'badge-green' : s.status === 'Graduated' ? 'badge-teal' : 'badge-amber'}">${escapeHtml(s.status)}</span></td>
      <td><button class="btn-danger-sm" data-delete-student="${s.student_id}">Delete</button></td>
    </tr>`
    )
    .join('');
}

async function loadStudents() {
  const { rows } = await apiGet('students');
  state.students = rows;
  document.getElementById('navStudentCount').textContent = rows.length;
  renderStudentsTable();
}

function renderTeachersTable() {
  const q = (document.getElementById('teacherSearch').value || '').toLowerCase();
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
      <td><span class="badge badge-green">${escapeHtml(t.status)}</span></td>
      <td><button class="btn-danger-sm" data-delete-teacher="${t.teacher_id}">Delete</button></td>
    </tr>`
    )
    .join('');
}

async function loadTeachers() {
  const { rows } = await apiGet('teachers');
  state.teachers = rows;
  renderTeachersTable();
}

async function loadDepartments() {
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
        <div class="dept-photo-actions">
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${d.photo_url ? 'Change Photo' : 'Upload from PC'}
            <input type="file" accept="image/*" class="hidden" data-dept-upload="${d.department_id}" />
          </label>
          ${
            d.photo_url
              ? `<button type="button" class="btn-danger-sm" data-dept-remove-photo="${d.department_id}">Remove</button>`
              : ''
          }
        </div>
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

async function loadCourses() {
  const { courses, offerings } = await apiGet('courses');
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

  document.getElementById('offeringsBody').innerHTML = offerings
    .map(
      (o) => `
    <tr>
      <td><strong>${escapeHtml(o.course_code)}</strong> — ${escapeHtml(o.course_title)}</td>
      <td>${escapeHtml(o.semester_name)}</td>
      <td>${escapeHtml(o.section)}</td>
      <td>${escapeHtml(o.teacher_name)}</td>
      <td><code>${escapeHtml(o.room_label)}</code></td>
      <td>${escapeHtml(o.schedule_slot)}</td>
      <td>${escapeHtml(o.enrolled_count)} / ${escapeHtml(o.max_capacity)}</td>
    </tr>`
    )
    .join('');
}

async function loadAttendance() {
  const { rows } = await apiGet('attendance');
  const badgeClass = (st) =>
    st === 'Present' ? 'badge-green' : st === 'Absent' ? 'badge-red' : st === 'Late' ? 'badge-amber' : 'badge-teal';
  document.getElementById('attendanceBody').innerHTML = rows
    .slice(0, 120)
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

async function loadExams() {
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
      <td>${escapeHtml(ex.graded_count)}</td>
    </tr>`
    )
    .join('');

  document.getElementById('resultsBody').innerHTML = results
    .slice(0, 120)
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
}

async function loadFees() {
  const { vouchers, payments } = await apiGet('fees');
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
      <td>${escapeHtml(v.program_code)}</td>
      <td>${escapeHtml(v.semester_name)}</td>
      <td>${formatMoney(v.total_amount)}</td>
      <td>${formatMoney(v.paid_amount)}</td>
      <td>${escapeHtml(v.due_date)}</td>
      <td><span class="badge ${statusClass(v.voucher_status)}">${escapeHtml(v.voucher_status)}</span></td>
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
  const categories = ['All', 'Students', 'Faculty & Courses', 'Exams & Attendance', 'Fees & Schema', 'Schema'];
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
    else if (viewName === 'sql' || viewName === 'schema') await loadSchemaAndSqlExplorer();
  } catch (err) {
    showToast(err.message, true);
  }
}

function bindEvents() {
  document.getElementById('navList').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn && btn.dataset.view) switchView(btn.dataset.view);
  });

  document.getElementById('btnOpenSqlQuick').addEventListener('click', () => switchView('sql'));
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
  ];
  togglePairs.forEach(([btnId, cardId]) => {
    document.getElementById(btnId).addEventListener('click', () => {
      document.getElementById(cardId).classList.toggle('hidden');
    });
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  document.getElementById('studentSearch').addEventListener('input', renderStudentsTable);
  document.getElementById('studentDeptFilter').addEventListener('change', renderStudentsTable);
  document.getElementById('teacherSearch').addEventListener('input', renderTeachersTable);

  document.getElementById('studentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('students', payload);
      e.target.reset();
      document.getElementById('studentFormCard').classList.add('hidden');
      await loadStudents();
      await loadMeta();
      showToast('PUCIT student enrolled successfully');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('studentsBody').addEventListener('click', async (e) => {
    const id = e.target.dataset.deleteStudent;
    if (!id) return;
    if (!confirm('Delete this student record? Related enrollments/results/vouchers will also be removed.')) return;
    try {
      await apiPost('students_delete', { student_id: Number(id) });
      await loadStudents();
      await loadMeta();
      showToast('Student deleted');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('teacherForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('teachers', payload);
      e.target.reset();
      document.getElementById('teacherFormCard').classList.add('hidden');
      await loadTeachers();
      await loadMeta();
      showToast('Faculty member added');
    } catch (err) {
      showToast(err.message, true);
    }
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
    } catch (err) {
      showToast(err.message, true);
    }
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
    } catch (err) {
      showToast(err.message, true);
    }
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
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('attendanceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('attendance', payload);
      await loadAttendance();
      showToast('Attendance recorded');
    } catch (err) {
      showToast(err.message, true);
    }
  });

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
    } catch (err) {
      showToast(err.message, true);
    }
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
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('paymentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiPost('fees', payload);
      e.target.reset();
      await loadFees();
      showToast('Payment posted and challan updated');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // SQL Console Events
  document.getElementById('btnRunSql').addEventListener('click', () => runSqlQuery());
  document.getElementById('btnClearSql').addEventListener('click', () => {
    document.getElementById('sqlEditor').value = '';
    document.getElementById('sqlFeedback').innerHTML = '';
  });
  document.getElementById('btnExportCsv').addEventListener('click', exportLastSqlCsv);

  document.getElementById('btnResetDb').addEventListener('click', async () => {
    if (!confirm('Reset the local database back to the initial 100-student PUCIT dataset?')) return;
    try {
      const res = await apiPost('reset_db', {});
      showToast(res.message);
      await loadMeta();
      await loadSchemaAndSqlExplorer();
      await loadDashboard();
    } catch (err) {
      showToast(err.message, true);
    }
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
    if (card) {
      runSqlQuery(SAMPLE_QUERIES[Number(card.dataset.sampleIdx)].sql);
    }
  });

  document.getElementById('sqlTableList').addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('[data-toggle-table]');
    if (toggleBtn) {
      const idx = toggleBtn.dataset.toggleTable;
      document.getElementById(`schema-cols-${idx}`).classList.toggle('hidden');
      return;
    }
    const selTbl = e.target.dataset.quickSelect;
    if (selTbl) {
      runSqlQuery(`SELECT * FROM ${selTbl} LIMIT 50;`);
      return;
    }
    const descTbl = e.target.dataset.quickDesc;
    if (descTbl) {
      runSqlQuery(`DESCRIBE ${descTbl};`);
    }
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
      } catch (err) {
        showToast(err.message, true);
      }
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
      } catch (err) {
        showToast(err.message, true);
      }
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
}

async function init() {
  const today = new Date().toISOString().slice(0, 10);
  ['attDateInput', 'examDateInput', 'payDateInput'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = today;
  });

  renderSampleQueries();
  document.getElementById('sqlEditor').value = SAMPLE_QUERIES[2].sql;
  bindEvents();

  try {
    await loadMeta();
    await loadDashboard();
  } catch (err) {
    document.getElementById('engineBadge').textContent = 'Connection Error';
    showToast(err.message, true);
  }
}

init();

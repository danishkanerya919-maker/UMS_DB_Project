// ============================================================================
// University Management System (UMS) - Zero-Install Localhost Server
// Uses Node.js built-in HTTP + node:sqlite (DatabaseSync)
// Mirrors api/api.php endpoints so the exact same frontend works on localhost
// immediately, and also runs identically under XAMPP (PHP + MySQL).
// ============================================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT_DIR = __dirname;
const DB_DIR = path.join(ROOT_DIR, 'database');
const DB_PATH = path.join(DB_DIR, 'ums.db');
const SCHEMA_SQLITE_PATH = path.join(DB_DIR, 'schema_sqlite.sql');
const DEPT_UPLOAD_DIR = path.join(ROOT_DIR, 'assets', 'uploads', 'departments');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

function getDeptPhotoUrl(deptId) {
  if (!fs.existsSync(DEPT_UPLOAD_DIR)) return null;
  const files = fs.readdirSync(DEPT_UPLOAD_DIR);
  const match = files.find((f) => new RegExp(`^dept_${deptId}\\.(png|jpe?g|webp|gif)$`, 'i').test(f));
  return match ? `assets/uploads/departments/${match}?v=${fs.statSync(path.join(DEPT_UPLOAD_DIR, match)).mtimeMs}` : null;
}

function removeDeptPhotoFiles(deptId) {
  if (!fs.existsSync(DEPT_UPLOAD_DIR)) return;
  for (const f of fs.readdirSync(DEPT_UPLOAD_DIR)) {
    if (new RegExp(`^dept_${deptId}\\.(png|jpe?g|webp|gif)$`, 'i').test(f)) {
      fs.unlinkSync(path.join(DEPT_UPLOAD_DIR, f));
    }
  }
}

let db;

function initDatabase(forceReset = false) {
  if (db) {
    try { db.close(); } catch (_) {}
  }
  if (forceReset && fs.existsSync(DB_PATH)) {
    fs.unlinkSync(DB_PATH);
  }
  const needsSeed = !fs.existsSync(DB_PATH);
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.function('CONCAT', { varargs: true }, (...args) => args.map((a) => (a === null || a === undefined ? '' : String(a))).join(''));

  if (needsSeed) {
    const schemaSql = fs.readFileSync(SCHEMA_SQLITE_PATH, 'utf8');
    db.exec(schemaSql);
    console.log('[UMS] Initialized 17-table database at:', DB_PATH);
  } else {
    const countRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .get();
    if (!countRow || countRow.cnt === 0) {
      const schemaSql = fs.readFileSync(SCHEMA_SQLITE_PATH, 'utf8');
      db.exec(schemaSql);
      console.log('[UMS] Seeded empty database with 17 tables.');
    }
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function computeGrade(marks, total) {
  const pct = total > 0 ? (marks / total) * 100 : 0;
  if (pct >= 90) return ['A+', 4.0];
  if (pct >= 85) return ['A', 4.0];
  if (pct >= 80) return ['A-', 3.7];
  if (pct >= 75) return ['B+', 3.3];
  if (pct >= 70) return ['B', 3.0];
  if (pct >= 65) return ['B-', 2.7];
  if (pct >= 60) return ['C+', 2.5];
  if (pct >= 55) return ['C', 2.0];
  if (pct >= 50) return ['D', 1.5];
  return ['F', 0.0];
}

function normalizeSqlForSqlite(rawSql) {
  const trimmed = rawSql.trim().replace(/;+\s*$/, '');
  if (/^SHOW\s+TABLES$/i.test(trimmed)) {
    return "SELECT name AS table_name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name";
  }
  if (/^SHOW\s+DATABASES$/i.test(trimmed)) {
    return "SELECT 'ums_db' AS database_name";
  }
  const descMatch = trimmed.match(/^(?:DESCRIBE|DESC|SHOW\s+COLUMNS\s+FROM)\s+[`"]?([A-Za-z0-9_]+)[`"]?$/i);
  if (descMatch) {
    return `PRAGMA table_info(${descMatch[1]})`;
  }
  return trimmed;
}

function isResultQuery(sql) {
  return /^(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(sql.trim()) || /\bRETURNING\b/i.test(sql);
}

function splitSqlStatements(sqlText) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    const next = sqlText[i + 1] || '';

    if (inLineComment) {
      current += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      current += ch;
      if (ch === '*' && next === '/') {
        current += next;
        i++;
        inBlockComment = false;
      }
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        current += ch;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        current += ch;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (ch === ';' && !inSingle && !inDouble) {
      if (current.trim()) statements.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

async function handleApi(req, res, urlObj) {
  const endpoint = urlObj.searchParams.get('endpoint') || 'dashboard';
  const method = req.method;

  try {
    switch (endpoint) {
      case 'dashboard': {
        const counts = {
          students: db.prepare('SELECT COUNT(*) AS c FROM students').get().c,
          teachers: db.prepare('SELECT COUNT(*) AS c FROM teachers').get().c,
          departments: db.prepare('SELECT COUNT(*) AS c FROM departments').get().c,
          courses: db.prepare('SELECT COUNT(*) AS c FROM courses').get().c,
          enrollments: db.prepare('SELECT COUNT(*) AS c FROM enrollments').get().c,
          exams: db.prepare('SELECT COUNT(*) AS c FROM exams').get().c,
          tables: db
            .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
            .get().c,
        };

        const feeStats = db.prepare(`
          SELECT
            COALESCE(SUM(total_amount), 0) AS total_billed,
            COALESCE((SELECT SUM(amount_paid) FROM fee_payments), 0) AS total_collected,
            SUM(CASE WHEN voucher_status IN ('Unpaid','Partial','Overdue') THEN 1 ELSE 0 END) AS pending_vouchers
          FROM fee_vouchers
        `).get();

        const attendanceStats = db.prepare(`
          SELECT
            COUNT(*) AS total_records,
            SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_count
          FROM attendance
        `).get();

        const deptBreakdown = db.prepare(`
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
        `).all();

        const recentEnrollments = db.prepare(`
          SELECT e.enrollment_id, s.roll_number,
                 (s.first_name || ' ' || s.last_name) AS student_name,
                 c.course_code, c.course_title, co.section, e.enrolled_date, e.enrollment_status
          FROM enrollments e
          JOIN students s ON s.student_id = e.student_id
          JOIN course_offerings co ON co.offering_id = e.offering_id
          JOIN courses c ON c.course_id = co.course_id
          ORDER BY e.enrollment_id DESC
          LIMIT 8
        `).all();

        return sendJson(res, 200, {
          ok: true,
          engine: 'Node.js + SQLite (Localhost)',
          counts,
          feeStats,
          attendanceStats,
          deptBreakdown,
          recentEnrollments,
        });
      }

      case 'meta': {
        const meta = {
          faculties: db.prepare('SELECT faculty_id, faculty_code, faculty_name FROM faculties ORDER BY faculty_name').all(),
          departments: db.prepare('SELECT department_id, faculty_id, dept_code, dept_name FROM departments ORDER BY dept_name').all(),
          programs: db.prepare('SELECT program_id, department_id, program_code, program_name FROM programs ORDER BY program_name').all(),
          semesters: db.prepare('SELECT semester_id, semester_code, semester_name, is_current FROM semesters ORDER BY semester_id DESC').all(),
          classrooms: db.prepare('SELECT cr.classroom_id, cr.room_number, cr.room_type, b.building_code FROM classrooms cr JOIN buildings b ON b.building_id = cr.building_id ORDER BY b.building_code, cr.room_number').all(),
          teachers: db.prepare("SELECT teacher_id, employee_no, (first_name || ' ' || last_name) AS full_name, department_id FROM teachers ORDER BY first_name").all(),
          students: db.prepare("SELECT student_id, roll_number, (first_name || ' ' || last_name) AS full_name, program_id, department_id FROM students ORDER BY roll_number").all(),
          courses: db.prepare('SELECT course_id, course_code, course_title, credit_hours FROM courses ORDER BY course_code').all(),
          offerings: db.prepare('SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY co.offering_id DESC').all(),
          enrollments: db.prepare("SELECT e.enrollment_id, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name, c.course_code, co.section FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY e.enrollment_id DESC").all(),
          exams: db.prepare('SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY ex.exam_date DESC').all(),
          fee_structures: db.prepare('SELECT fs.structure_id, p.program_code, sem.semester_code, (fs.tuition_fee + fs.lab_fee + fs.library_fee + fs.exam_fee) AS total_fee FROM fee_structures fs JOIN programs p ON p.program_id = fs.program_id JOIN semesters sem ON sem.semester_id = fs.semester_id').all(),
        };
        return sendJson(res, 200, { ok: true, meta });
      }

      case 'students': {
        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name
            FROM students s
            JOIN departments d ON d.department_id = s.department_id
            JOIN programs p ON p.program_id = s.program_id
            ORDER BY s.student_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, rows });
        }
        const b = await readJsonBody(req);
        const info = db.prepare(`
          INSERT INTO students (department_id, program_id, roll_number, first_name, last_name, email, phone, gender, date_of_birth, admission_date, current_semester, cgpa, address, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(b.department_id),
          Number(b.program_id),
          String(b.roll_number || '').trim(),
          String(b.first_name || '').trim(),
          String(b.last_name || '').trim(),
          String(b.email || '').trim(),
          b.phone || null,
          b.gender || 'Male',
          b.date_of_birth || null,
          b.admission_date || new Date().toISOString().slice(0, 10),
          Number(b.current_semester || 1),
          Number(b.cgpa || 0),
          b.address || null,
          b.status || 'Active'
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'students_delete': {
        const b = await readJsonBody(req);
        db.prepare('DELETE FROM students WHERE student_id = ?').run(Number(b.student_id));
        return sendJson(res, 200, { ok: true });
      }

      case 'teachers': {
        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT t.*, d.dept_code, d.dept_name
            FROM teachers t
            JOIN departments d ON d.department_id = t.department_id
            ORDER BY t.teacher_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, rows });
        }
        const b = await readJsonBody(req);
        const info = db.prepare(`
          INSERT INTO teachers (department_id, employee_no, first_name, last_name, email, phone, designation, specialization, hire_date, salary, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(b.department_id),
          String(b.employee_no || '').trim(),
          String(b.first_name || '').trim(),
          String(b.last_name || '').trim(),
          String(b.email || '').trim(),
          b.phone || null,
          b.designation || 'Lecturer',
          b.specialization || null,
          b.hire_date || new Date().toISOString().slice(0, 10),
          Number(b.salary || 95000),
          b.status || 'Active'
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'teachers_delete': {
        const b = await readJsonBody(req);
        db.prepare('DELETE FROM teachers WHERE teacher_id = ?').run(Number(b.teacher_id));
        return sendJson(res, 200, { ok: true });
      }

      case 'departments': {
        if (method === 'GET') {
          const departments = db.prepare(`
            SELECT d.*, f.faculty_name,
                   (SELECT COUNT(*) FROM students s WHERE s.department_id = d.department_id) AS student_count,
                   (SELECT COUNT(*) FROM teachers t WHERE t.department_id = d.department_id) AS teacher_count,
                   (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.department_id) AS course_count
            FROM departments d
            JOIN faculties f ON f.faculty_id = d.faculty_id
            ORDER BY d.dept_code
          `).all().map((d) => ({ ...d, photo_url: getDeptPhotoUrl(d.department_id) }));
          const programs = db.prepare(`
            SELECT p.*, d.dept_code, d.dept_name
            FROM programs p
            JOIN departments d ON d.department_id = p.department_id
            ORDER BY p.program_code
          `).all();
          return sendJson(res, 200, { ok: true, departments, programs });
        }
        const b = await readJsonBody(req);
        const info = db.prepare(
          'INSERT INTO departments (faculty_id, dept_code, dept_name, hod_name, office_email, established_year) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          Number(b.faculty_id),
          String(b.dept_code || '').trim(),
          String(b.dept_name || '').trim(),
          String(b.hod_name || '').trim(),
          b.office_email || null,
          Number(b.established_year || new Date().getFullYear())
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'dept_photo': {
        const b = await readJsonBody(req);
        const deptId = Number(b.department_id);
        const dataUrl = String(b.data_url || '');
        const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
        if (!deptId || !match) {
          return sendJson(res, 400, { ok: false, error: 'Invalid department ID or image format.' });
        }
        const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
        const buf = Buffer.from(match[2], 'base64');
        if (buf.length > 10 * 1024 * 1024) {
          return sendJson(res, 400, { ok: false, error: 'Image too large (max 10 MB).' });
        }
        fs.mkdirSync(DEPT_UPLOAD_DIR, { recursive: true });
        removeDeptPhotoFiles(deptId);
        fs.writeFileSync(path.join(DEPT_UPLOAD_DIR, `dept_${deptId}.${ext}`), buf);
        return sendJson(res, 200, { ok: true, photo_url: getDeptPhotoUrl(deptId) });
      }

      case 'dept_photo_delete': {
        const b = await readJsonBody(req);
        const deptId = Number(b.department_id);
        if (!deptId) return sendJson(res, 400, { ok: false, error: 'Invalid department ID.' });
        removeDeptPhotoFiles(deptId);
        return sendJson(res, 200, { ok: true });
      }

      case 'courses': {
        if (method === 'GET') {
          const courses = db.prepare(`
            SELECT c.*, d.dept_code, d.dept_name
            FROM courses c
            JOIN departments d ON d.department_id = c.department_id
            ORDER BY c.course_code
          `).all();
          const offerings = db.prepare(`
            SELECT co.*, c.course_code, c.course_title, c.credit_hours,
                   sem.semester_name, (t.first_name || ' ' || t.last_name) AS teacher_name,
                   (b.building_code || ' ' || cr.room_number) AS room_label,
                   (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id) AS enrolled_count
            FROM course_offerings co
            JOIN courses c ON c.course_id = co.course_id
            JOIN semesters sem ON sem.semester_id = co.semester_id
            JOIN teachers t ON t.teacher_id = co.teacher_id
            JOIN classrooms cr ON cr.classroom_id = co.classroom_id
            JOIN buildings b ON b.building_id = cr.building_id
            ORDER BY co.offering_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, courses, offerings });
        }
        const b = await readJsonBody(req);
        const info = db.prepare(
          'INSERT INTO courses (department_id, course_code, course_title, credit_hours, course_type, description) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          Number(b.department_id),
          String(b.course_code || '').trim(),
          String(b.course_title || '').trim(),
          Number(b.credit_hours || 3),
          b.course_type || 'Core',
          b.description || null
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'attendance': {
        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT a.*, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name,
                   c.course_code, c.course_title, co.section
            FROM attendance a
            JOIN enrollments e ON e.enrollment_id = a.enrollment_id
            JOIN students s ON s.student_id = e.student_id
            JOIN course_offerings co ON co.offering_id = e.offering_id
            JOIN courses c ON c.course_id = co.course_id
            ORDER BY a.class_date DESC, a.attendance_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, rows });
        }
        const b = await readJsonBody(req);
        const info = db.prepare(
          'INSERT INTO attendance (enrollment_id, class_date, status, remarks) VALUES (?, ?, ?, ?)'
        ).run(
          Number(b.enrollment_id),
          b.class_date || new Date().toISOString().slice(0, 10),
          b.status || 'Present',
          b.remarks || null
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'exams': {
        if (method === 'GET') {
          const exams = db.prepare(`
            SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                   (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
            FROM exams ex
            JOIN course_offerings co ON co.offering_id = ex.offering_id
            JOIN courses c ON c.course_id = co.course_id
            JOIN semesters sem ON sem.semester_id = co.semester_id
            ORDER BY ex.exam_date DESC
          `).all();
          const results = db.prepare(`
            SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks,
                   c.course_code, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name
            FROM results r
            JOIN exams ex ON ex.exam_id = r.exam_id
            JOIN course_offerings co ON co.offering_id = ex.offering_id
            JOIN courses c ON c.course_id = co.course_id
            JOIN students s ON s.student_id = r.student_id
            ORDER BY r.result_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, exams, results });
        }
        const b = await readJsonBody(req);
        if ((b.kind || 'exam') === 'result') {
          const ex = db.prepare('SELECT total_marks FROM exams WHERE exam_id = ?').get(Number(b.exam_id));
          const totalMarks = ex ? Number(ex.total_marks) : 100;
          const marks = Number(b.marks_obtained);
          const [letter, points] = computeGrade(marks, totalMarks);
          const info = db.prepare(
            'INSERT INTO results (exam_id, student_id, marks_obtained, grade_letter, grade_points, remarks) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(Number(b.exam_id), Number(b.student_id), marks, letter, points, b.remarks || null);
          return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
        }
        const info = db.prepare(
          'INSERT INTO exams (offering_id, exam_title, exam_type, exam_date, total_marks, weightage_pct) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          Number(b.offering_id),
          String(b.exam_title || '').trim(),
          b.exam_type || 'Midterm',
          b.exam_date || new Date().toISOString().slice(0, 10),
          Number(b.total_marks || 50),
          Number(b.weightage_pct || 30)
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'fees': {
        if (method === 'GET') {
          const vouchers = db.prepare(`
            SELECT fv.*, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name,
                   p.program_code, sem.semester_name,
                   COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount
            FROM fee_vouchers fv
            JOIN students s ON s.student_id = fv.student_id
            JOIN programs p ON p.program_id = s.program_id
            JOIN semesters sem ON sem.semester_id = fv.semester_id
            ORDER BY fv.voucher_id DESC
          `).all();
          const payments = db.prepare(`
            SELECT fp.*, fv.voucher_no, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name
            FROM fee_payments fp
            JOIN fee_vouchers fv ON fv.voucher_id = fp.voucher_id
            JOIN students s ON s.student_id = fv.student_id
            ORDER BY fp.payment_date DESC, fp.payment_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, vouchers, payments });
        }
        const b = await readJsonBody(req);
        const voucherId = Number(b.voucher_id);
        const amountPaid = Number(b.amount_paid);
        const info = db.prepare(
          'INSERT INTO fee_payments (voucher_id, amount_paid, payment_date, payment_method, reference_no, received_by) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          voucherId,
          amountPaid,
          b.payment_date || new Date().toISOString().slice(0, 10),
          b.payment_method || 'Bank Challan',
          String(b.reference_no || '').trim(),
          b.received_by || 'Accounts Office'
        );

        const vData = db.prepare(`
          SELECT fv.total_amount, COALESCE((SELECT SUM(amount_paid) FROM fee_payments WHERE voucher_id = fv.voucher_id), 0) AS paid
          FROM fee_vouchers fv WHERE fv.voucher_id = ?
        `).get(voucherId);
        if (vData) {
          const newStatus = vData.paid >= vData.total_amount ? 'Paid' : vData.paid > 0 ? 'Partial' : 'Unpaid';
          db.prepare('UPDATE fee_vouchers SET voucher_status = ? WHERE voucher_id = ?').run(newStatus, voucherId);
        }
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'schema': {
        const tableRows = db
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
          .all();
        const tables = tableRows.map(({ name }) => {
          const cols = db.prepare(`PRAGMA table_info("${name}")`).all().map((c) => ({
            name: c.name,
            type: c.type,
            nullable: c.notnull ? 'NO' : 'YES',
            col_key: c.pk ? 'PRI' : '',
            def: c.dflt_value,
          }));
          const fks = db.prepare(`PRAGMA foreign_key_list("${name}")`).all().map((fk) => ({
            from_col: fk.from,
            to_table: fk.table,
            to_col: fk.to,
          }));
          const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM "${name}"`).get();
          return {
            name,
            rowCount: countRow.cnt,
            columns: cols,
            foreignKeys: fks,
          };
        });
        return sendJson(res, 200, { ok: true, engine: 'SQLite (17-Table Mirror of MySQL)', tables });
      }

      case 'sql': {
        const b = await readJsonBody(req);
        const rawQuery = String(b.query || '').trim();
        if (!rawQuery) {
          return sendJson(res, 400, { ok: false, error: 'Please enter an SQL query to run.' });
        }

        const stmts = splitSqlStatements(rawQuery);
        if (stmts.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'No executable SQL statement found.' });
        }

        const startNs = process.hrtime.bigint();
        let lastResult = null;
        let totalChanges = 0;

        for (const rawStmt of stmts) {
          const normalized = normalizeSqlForSqlite(rawStmt);
          const prepared = db.prepare(normalized);
          if (isResultQuery(normalized)) {
            const rows = prepared.all();
            const columns = rows.length > 0 ? Object.keys(rows[0]) : prepared.columns().map((c) => c.name);
            lastResult = {
              type: 'resultset',
              columns,
              rows,
              rowCount: rows.length,
              affectedRows: rows.length,
            };
          } else {
            const info = prepared.run();
            totalChanges += Number(info.changes || 0);
            lastResult = {
              type: 'mutation',
              columns: [],
              rows: [],
              rowCount: 0,
              affectedRows: totalChanges,
              lastInsertRowid: Number(info.lastInsertRowid || 0),
              message: `Query executed successfully. Affected rows: ${totalChanges}.`,
            };
          }
        }

        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        return sendJson(res, 200, {
          ok: true,
          ...lastResult,
          elapsedMs: Math.round(elapsedMs * 100) / 100,
        });
      }

      case 'reset_db': {
        initDatabase(true);
        return sendJson(res, 200, { ok: true, message: 'Database reset to default 17-table seed data.' });
      }

      default:
        return sendJson(res, 404, { ok: false, error: `Unknown endpoint: ${endpoint}` });
    }
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err.message });
  }
}

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  relPath = decodeURIComponent(relPath);
  const safePath = path.normalize(path.join(ROOT_DIR, relPath));
  if (!safePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(safePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(safePath).pipe(res);
  });
}

initDatabase(false);

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname === '/api/api.php' || urlObj.pathname === '/api') {
    return handleApi(req, res, urlObj);
  }
  return serveStatic(req, res, urlObj.pathname);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('==============================================================');
  console.log('  University Management System (UMS) - Localhost Server Ready ');
  console.log('==============================================================');
  console.log(`  Open in Chrome : http://localhost:${PORT}`);
  console.log(`  Database file  : ${DB_PATH}`);
  console.log('  Tables loaded  : 17');
  console.log('  Press Ctrl+C to stop the server.');
  console.log('==============================================================');
  console.log('');
});

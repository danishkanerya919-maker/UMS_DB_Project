// ============================================================================
// University Management System (UMS) - Localhost Server with RBAC Auth
// Uses Node.js built-in HTTP + node:sqlite (DatabaseSync)
// Mirrors api/api.php endpoints so the exact same frontend works on localhost
// immediately, and also runs identically under XAMPP (PHP + MySQL).
// ============================================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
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

function hashPassword(plain, salt = null) {
  const s = salt || crypto.randomBytes(8).toString('hex');
  const hex = crypto.createHash('sha256').update(`${s}:${plain}`).digest('hex');
  return `sha256$${s}$${hex}`;
}

function verifyPassword(plain, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'sha256') return false;
  const expected = hashPassword(plain, parts[1]);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(storedHash));
}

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
  db.function('CONCAT', { varargs: true }, (...args) =>
    args.map((a) => (a === null || a === undefined ? '' : String(a))).join('')
  );

  if (needsSeed) {
    const schemaSql = fs.readFileSync(SCHEMA_SQLITE_PATH, 'utf8');
    db.exec(schemaSql);
    console.log('[UMS] Initialized 20-table database at:', DB_PATH);
  } else {
    const hasUsers = db
      .prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type='table' AND name='users'")
      .get();
    const stuCols = hasUsers && hasUsers.cnt > 0
      ? db.prepare('PRAGMA table_info(students)').all().map((c) => c.name)
      : [];
    if (!hasUsers || hasUsers.cnt === 0 || !stuCols.includes('admission_category')) {
      db.close();
      fs.unlinkSync(DB_PATH);
      db = new DatabaseSync(DB_PATH);
      db.exec('PRAGMA foreign_keys = ON;');
      db.function('CONCAT', { varargs: true }, (...args) =>
        args.map((a) => (a === null || a === undefined ? '' : String(a))).join('')
      );
      const schemaSql = fs.readFileSync(SCHEMA_SQLITE_PATH, 'utf8');
      db.exec(schemaSql);
      console.log('[UMS] Upgraded database to 20-table quota + auth schema.');
    }
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-UMS-Token',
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

function extractToken(req) {
  const custom = req.headers['x-ums-token'];
  if (custom && typeof custom === 'string') return custom.trim();
  const auth = req.headers['authorization'];
  if (auth && typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function getPermissionsForUser(u) {
  const isSuper = u.role === 'Admin' && (u.authority_level === 'SuperAdmin' || u.authority_level === 'Registrar');
  const isController = u.role === 'Admin' && u.authority_level === 'Controller';
  const isAccounts = u.role === 'Admin' && u.authority_level === 'Accounts';
  const isFaculty = u.role === 'Faculty';
  const isStudent = u.role === 'Student';

  return {
    canManageStudents: isSuper,
    canViewAllStudents: isSuper || isController || isAccounts,
    canViewAssignedStudents: isFaculty,
    canManageTeachers: isSuper,
    canViewSalaries: isSuper,
    canManageDepartments: isSuper,
    canManageCourses: isSuper,
    canSelfEnroll: isStudent,
    canMarkAttendance: isSuper || isFaculty,
    canManageExams: isSuper || isController || isFaculty,
    canViewTranscript: isSuper || isController || isStudent,
    canViewFees: isSuper || isAccounts || isStudent,
    canManageFees: isSuper || isAccounts,
    canManageAnnouncements: u.role === 'Admin',
    canManageUsers: isSuper,
    canUseSqlConsole: isSuper,
  };
}

function buildUserProfile(userRow) {
  const profile = {
    user_id: userRow.user_id,
    username: userRow.username,
    email: userRow.email,
    role: userRow.role,
    authority_level: userRow.authority_level,
    full_name: userRow.full_name,
    designation_label: userRow.designation_label,
    student_id: userRow.student_id || null,
    teacher_id: userRow.teacher_id || null,
    last_login: userRow.last_login || null,
    permissions: getPermissionsForUser(userRow),
  };

  if (userRow.student_id) {
    profile.student = db.prepare(`
      SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
      FROM students s
      JOIN departments d ON d.department_id = s.department_id
      JOIN programs p ON p.program_id = s.program_id
      WHERE s.student_id = ?
    `).get(userRow.student_id) || null;
  }

  if (userRow.teacher_id) {
    profile.teacher = db.prepare(`
      SELECT t.*, d.dept_code, d.dept_name
      FROM teachers t
      JOIN departments d ON d.department_id = t.department_id
      WHERE t.teacher_id = ?
    `).get(userRow.teacher_id) || null;
  }

  return profile;
}

function getAuthenticatedUser(req) {
  const token = extractToken(req);
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*, us.expires_at
    FROM user_sessions us
    JOIN users u ON u.user_id = us.user_id
    WHERE us.token = ? AND u.is_active = 1 AND us.expires_at > datetime('now')
  `).get(token);
  return row || null;
}

function isSuperAdmin(u) {
  return u.role === 'Admin' && (u.authority_level === 'SuperAdmin' || u.authority_level === 'Registrar');
}

function deny(res, msg = 'You do not have authority to perform this action.') {
  return sendJson(res, 403, { ok: false, error: msg });
}

async function handleApi(req, res, urlObj) {
  const endpoint = urlObj.searchParams.get('endpoint') || 'dashboard';
  const method = req.method;

  try {
    // Public auth endpoints
    if (endpoint === 'login' && method === 'POST') {
      const b = await readJsonBody(req);
      const identifier = String(b.identifier || '').trim();
      const password = String(b.password || '');
      const portalRole = String(b.portal_role || '').trim();

      if (!identifier || !password) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your Roll No / Employee ID / Email and password.' });
      }

      const user = db.prepare(`
        SELECT * FROM users
        WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
        LIMIT 1
      `).get(identifier, identifier);

      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { ok: false, error: 'Invalid credentials. Check your ID/Email and password.' });
      }
      if (!user.is_active) {
        return sendJson(res, 403, { ok: false, error: 'This account is currently deactivated. Contact the Registrar Office.' });
      }
      if (portalRole && user.role !== portalRole) {
        return sendJson(res, 403, {
          ok: false,
          error: `Account "${user.username}" belongs to the ${user.role} Portal. Please select the ${user.role} tab to sign in.`,
        });
      }

      const token = crypto.randomBytes(24).toString('hex');
      db.prepare(`
        INSERT INTO user_sessions (user_id, token, expires_at)
        VALUES (?, ?, datetime('now', '+7 days'))
      `).run(user.user_id, token);
      db.prepare("UPDATE users SET last_login = datetime('now') WHERE user_id = ?").run(user.user_id);

      const updatedUser = db.prepare('SELECT * FROM users WHERE user_id = ?').get(user.user_id);
      return sendJson(res, 200, {
        ok: true,
        token,
        user: buildUserProfile(updatedUser),
      });
    }

    if (endpoint === 'logout' && method === 'POST') {
      const token = extractToken(req);
      if (token) {
        db.prepare('DELETE FROM user_sessions WHERE token = ?').run(token);
      }
      return sendJson(res, 200, { ok: true });
    }

    // All other endpoints require a valid session
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return sendJson(res, 401, { ok: false, error: 'Session expired or not signed in. Please login to PUCIT UMS.' });
    }
    const perms = getPermissionsForUser(authUser);

    switch (endpoint) {
      case 'me': {
        return sendJson(res, 200, {
          ok: true,
          engine: 'Node.js + SQLite (Localhost)',
          user: buildUserProfile(authUser),
        });
      }

      case 'change_password': {
        const b = await readJsonBody(req);
        const currentPw = String(b.current_password || '');
        const newPw = String(b.new_password || '');
        if (!verifyPassword(currentPw, authUser.password_hash)) {
          return sendJson(res, 400, { ok: false, error: 'Current password is incorrect.' });
        }
        if (newPw.length < 6) {
          return sendJson(res, 400, { ok: false, error: 'New password must be at least 6 characters.' });
        }
        const newHash = hashPassword(newPw);
        db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(newHash, authUser.user_id);
        return sendJson(res, 200, { ok: true, message: 'Password updated successfully.' });
      }

      case 'dashboard': {
        if (authUser.role === 'Student') {
          const sid = Number(authUser.student_id);
          const student = db.prepare(`
            SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
            FROM students s
            JOIN departments d ON d.department_id = s.department_id
            JOIN programs p ON p.program_id = s.program_id
            WHERE s.student_id = ?
          `).get(sid);

          const timetable = db.prepare(`
            SELECT e.enrollment_id, e.enrollment_status, e.enrolled_date,
                   co.offering_id, co.section, co.schedule_slot,
                   c.course_code, c.course_title, c.credit_hours, c.course_type,
                   sem.semester_name,
                   (t.first_name || ' ' || t.last_name) AS teacher_name,
                   (b.building_code || ' ' || cr.room_number) AS room_label
            FROM enrollments e
            JOIN course_offerings co ON co.offering_id = e.offering_id
            JOIN courses c ON c.course_id = co.course_id
            JOIN semesters sem ON sem.semester_id = co.semester_id
            JOIN teachers t ON t.teacher_id = co.teacher_id
            JOIN classrooms cr ON cr.classroom_id = co.classroom_id
            JOIN buildings b ON b.building_id = cr.building_id
            WHERE e.student_id = ? AND e.enrollment_status = 'Enrolled'
            ORDER BY c.course_code
          `).all(sid);

          const attStats = db.prepare(`
            SELECT COUNT(*) AS total_records,
                   SUM(CASE WHEN a.status IN ('Present','Late') THEN 1 ELSE 0 END) AS attended_count,
                   SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count
            FROM attendance a
            JOIN enrollments e ON e.enrollment_id = a.enrollment_id
            WHERE e.student_id = ?
          `).get(sid);

          const feeStats = db.prepare(`
            SELECT COALESCE(SUM(fv.total_amount), 0) AS total_billed,
                   COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp JOIN fee_vouchers fv2 ON fv2.voucher_id = fp.voucher_id WHERE fv2.student_id = ?), 0) AS total_paid,
                   SUM(CASE WHEN fv.voucher_status != 'Paid' THEN 1 ELSE 0 END) AS pending_vouchers
            FROM fee_vouchers fv
            WHERE fv.student_id = ?
          `).get(sid, sid);

          const recentResults = db.prepare(`
            SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks, ex.exam_date, c.course_code, c.course_title
            FROM results r
            JOIN exams ex ON ex.exam_id = r.exam_id
            JOIN course_offerings co ON co.offering_id = ex.offering_id
            JOIN courses c ON c.course_id = co.course_id
            WHERE r.student_id = ?
            ORDER BY ex.exam_date DESC, r.result_id DESC
            LIMIT 6
          `).all(sid);

          const announcements = db.prepare(`
            SELECT a.*, d.dept_code
            FROM announcements a
            LEFT JOIN departments d ON d.department_id = a.department_id
            WHERE a.target_role IN ('All', 'Student')
              AND (a.department_id IS NULL OR a.department_id = ?)
            ORDER BY a.is_pinned DESC, a.published_at DESC
            LIMIT 6
          `).all(student ? student.department_id : 0);

          const totalCredits = timetable.reduce((acc, r) => acc + Number(r.credit_hours || 0), 0);
          return sendJson(res, 200, {
            ok: true,
            engine: 'Node.js + SQLite (Localhost)',
            role: 'Student',
            student,
            kpis: {
              enrolledCourses: timetable.length,
              enrolledCredits: totalCredits,
              cgpa: student ? Number(student.cgpa) : 0,
              attendancePct: attStats.total_records > 0 ? Math.round((attStats.present_count / attStats.total_records) * 100) : 100,
              attTotal: attStats.total_records,
              attPresent: attStats.present_count || 0,
              pendingFee: Math.max(0, Number(feeStats.total_billed || 0) - Number(feeStats.total_paid || 0)),
              pendingVouchers: feeStats.pending_vouchers || 0,
              resultsCount: recentResults.length,
            },
            timetable,
            recentResults,
            announcements,
          });
        }

        if (authUser.role === 'Faculty') {
          const tid = Number(authUser.teacher_id);
          const teacher = db.prepare(`
            SELECT t.*, d.dept_code, d.dept_name
            FROM teachers t
            JOIN departments d ON d.department_id = t.department_id
            WHERE t.teacher_id = ?
          `).get(tid);

          const myOfferings = db.prepare(`
            SELECT co.*, c.course_code, c.course_title, c.credit_hours, sem.semester_name,
                   (b.building_code || ' ' || cr.room_number) AS room_label,
                   (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id AND e.enrollment_status = 'Enrolled') AS enrolled_count
            FROM course_offerings co
            JOIN courses c ON c.course_id = co.course_id
            JOIN semesters sem ON sem.semester_id = co.semester_id
            JOIN classrooms cr ON cr.classroom_id = co.classroom_id
            JOIN buildings b ON b.building_id = cr.building_id
            WHERE co.teacher_id = ?
            ORDER BY c.course_code, co.section
          `).all(tid);

          const studentCountRow = db.prepare(`
            SELECT COUNT(DISTINCT e.student_id) AS cnt
            FROM enrollments e
            JOIN course_offerings co ON co.offering_id = e.offering_id
            WHERE co.teacher_id = ? AND e.enrollment_status = 'Enrolled'
          `).get(tid);

          const attStats = db.prepare(`
            SELECT COUNT(*) AS total_records,
                   SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count
            FROM attendance a
            JOIN enrollments e ON e.enrollment_id = a.enrollment_id
            JOIN course_offerings co ON co.offering_id = e.offering_id
            WHERE co.teacher_id = ?
          `).get(tid);

          const upcomingExams = db.prepare(`
            SELECT ex.*, c.course_code, c.course_title, co.section,
                   (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
            FROM exams ex
            JOIN course_offerings co ON co.offering_id = ex.offering_id
            JOIN courses c ON c.course_id = co.course_id
            WHERE co.teacher_id = ?
            ORDER BY ex.exam_date DESC
          `).all(tid);

          const announcements = db.prepare(`
            SELECT a.*, d.dept_code
            FROM announcements a
            LEFT JOIN departments d ON d.department_id = a.department_id
            WHERE a.target_role IN ('All', 'Faculty')
              AND (a.department_id IS NULL OR a.department_id = ?)
            ORDER BY a.is_pinned DESC, a.published_at DESC
            LIMIT 6
          `).all(teacher ? teacher.department_id : 0);

          return sendJson(res, 200, {
            ok: true,
            engine: 'Node.js + SQLite (Localhost)',
            role: 'Faculty',
            teacher,
            kpis: {
              assignedSections: myOfferings.length,
              totalStudents: studentCountRow ? studentCountRow.cnt : 0,
              scheduledExams: upcomingExams.length,
              attendancePct: attStats.total_records > 0 ? Math.round((attStats.present_count / attStats.total_records) * 100) : 0,
              attTotal: attStats.total_records || 0,
            },
            myOfferings,
            upcomingExams,
            announcements,
          });
        }

        // Admin Dashboard
        const counts = {
          students: db.prepare('SELECT COUNT(*) AS c FROM students').get().c,
          teachers: db.prepare('SELECT COUNT(*) AS c FROM teachers').get().c,
          departments: db.prepare('SELECT COUNT(*) AS c FROM departments').get().c,
          courses: db.prepare('SELECT COUNT(*) AS c FROM courses').get().c,
          enrollments: db.prepare('SELECT COUNT(*) AS c FROM enrollments').get().c,
          exams: db.prepare('SELECT COUNT(*) AS c FROM exams').get().c,
          users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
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

        const announcements = db.prepare(`
          SELECT a.*, d.dept_code
          FROM announcements a
          LEFT JOIN departments d ON d.department_id = a.department_id
          ORDER BY a.is_pinned DESC, a.published_at DESC
          LIMIT 6
        `).all();

        return sendJson(res, 200, {
          ok: true,
          engine: 'Node.js + SQLite (Localhost)',
          role: 'Admin',
          authority_level: authUser.authority_level,
          counts,
          feeStats,
          attendanceStats,
          deptBreakdown,
          recentEnrollments,
          announcements,
        });
      }

      case 'meta': {
        const meta = {
          faculties: db.prepare('SELECT faculty_id, faculty_code, faculty_name FROM faculties ORDER BY faculty_name').all(),
          departments: db.prepare('SELECT department_id, faculty_id, dept_code, dept_name FROM departments ORDER BY dept_name').all(),
          programs: db.prepare('SELECT program_id, department_id, program_code, program_name FROM programs ORDER BY program_name').all(),
          semesters: db.prepare('SELECT semester_id, semester_code, semester_name, is_current FROM semesters ORDER BY semester_id DESC').all(),
          classrooms: db.prepare('SELECT cr.classroom_id, cr.room_number, cr.room_type, cr.capacity, b.building_code FROM classrooms cr JOIN buildings b ON b.building_id = cr.building_id ORDER BY b.building_code, cr.room_number').all(),
          courses: db.prepare('SELECT course_id, course_code, course_title, credit_hours FROM courses ORDER BY course_code').all(),
        };

        if (authUser.role === 'Admin') {
          meta.teachers = db.prepare("SELECT teacher_id, employee_no, (first_name || ' ' || last_name) AS full_name, department_id FROM teachers ORDER BY first_name").all();
          meta.students = db.prepare("SELECT student_id, roll_number, (first_name || ' ' || last_name) AS full_name, program_id, department_id FROM students ORDER BY roll_number").all();
          meta.offerings = db.prepare('SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code, co.teacher_id FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY co.offering_id DESC').all();
          meta.enrollments = db.prepare("SELECT e.enrollment_id, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name, c.course_code, co.section, co.offering_id FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY e.enrollment_id DESC").all();
          meta.exams = db.prepare('SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code, co.offering_id FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id ORDER BY ex.exam_date DESC').all();
          meta.fee_structures = db.prepare('SELECT fs.structure_id, p.program_id, p.program_code, sem.semester_id, sem.semester_code, (fs.tuition_fee + fs.lab_fee + fs.library_fee + fs.exam_fee) AS total_fee FROM fee_structures fs JOIN programs p ON p.program_id = fs.program_id JOIN semesters sem ON sem.semester_id = fs.semester_id').all();
        } else if (authUser.role === 'Faculty') {
          const tid = Number(authUser.teacher_id);
          meta.teachers = db.prepare("SELECT teacher_id, employee_no, (first_name || ' ' || last_name) AS full_name, department_id FROM teachers WHERE teacher_id = ?").all(tid);
          meta.students = db.prepare("SELECT DISTINCT s.student_id, s.roll_number, (s.first_name || ' ' || s.last_name) AS full_name, s.program_id, s.department_id FROM students s JOIN enrollments e ON e.student_id = s.student_id JOIN course_offerings co ON co.offering_id = e.offering_id WHERE co.teacher_id = ? ORDER BY s.roll_number").all(tid);
          meta.offerings = db.prepare('SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code, co.teacher_id FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id WHERE co.teacher_id = ? ORDER BY c.course_code').all(tid);
          meta.enrollments = db.prepare("SELECT e.enrollment_id, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name, c.course_code, co.section, co.offering_id FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id WHERE co.teacher_id = ? ORDER BY s.roll_number").all(tid);
          meta.exams = db.prepare('SELECT ex.exam_id, ex.exam_title, ex.exam_type, ex.total_marks, c.course_code, co.offering_id FROM exams ex JOIN course_offerings co ON co.offering_id = ex.offering_id JOIN courses c ON c.course_id = co.course_id WHERE co.teacher_id = ? ORDER BY ex.exam_date DESC').all(tid);
          meta.fee_structures = [];
        } else {
          const sid = Number(authUser.student_id);
          meta.teachers = [];
          meta.students = db.prepare("SELECT student_id, roll_number, (first_name || ' ' || last_name) AS full_name, program_id, department_id FROM students WHERE student_id = ?").all(sid);
          meta.offerings = db.prepare('SELECT co.offering_id, c.course_code, c.course_title, co.section, sem.semester_code FROM course_offerings co JOIN courses c ON c.course_id = co.course_id JOIN semesters sem ON sem.semester_id = co.semester_id ORDER BY c.course_code').all();
          meta.enrollments = db.prepare("SELECT e.enrollment_id, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name, c.course_code, co.section FROM enrollments e JOIN students s ON s.student_id = e.student_id JOIN course_offerings co ON co.offering_id = e.offering_id JOIN courses c ON c.course_id = co.course_id WHERE e.student_id = ?").all(sid);
          meta.exams = [];
          meta.fee_structures = [];
        }
        return sendJson(res, 200, { ok: true, meta });
      }

      case 'students': {
        if (method === 'GET') {
          if (authUser.role === 'Student') {
            return deny(res, 'Students can only view their own profile.');
          }
          if (authUser.role === 'Faculty') {
            const rows = db.prepare(`
              SELECT s.student_id, s.roll_number, s.first_name, s.last_name, s.email, s.current_semester, s.cgpa, s.status,
                     s.admission_category, s.scholarship_pct,
                     d.dept_code, d.dept_name, p.program_code, p.program_name,
                     GROUP_CONCAT(DISTINCT c.course_code || ' (' || co.section || ')') AS enrolled_courses
              FROM students s
              JOIN departments d ON d.department_id = s.department_id
              JOIN programs p ON p.program_id = s.program_id
              JOIN enrollments e ON e.student_id = s.student_id
              JOIN course_offerings co ON co.offering_id = e.offering_id
              JOIN courses c ON c.course_id = co.course_id
              WHERE co.teacher_id = ? AND e.enrollment_status = 'Enrolled'
              GROUP BY s.student_id
              ORDER BY s.roll_number
            `).all(Number(authUser.teacher_id));
            return sendJson(res, 200, { ok: true, rows, scopedToFaculty: true });
          }
          const rows = db.prepare(`
            SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name
            FROM students s
            JOIN departments d ON d.department_id = s.department_id
            JOIN programs p ON p.program_id = s.program_id
            ORDER BY s.student_id DESC
          `).all();
          return sendJson(res, 200, { ok: true, rows, scopedToFaculty: false });
        }

        if (!perms.canManageStudents) return deny(res, 'Only Registrar / SuperAdmin can enroll new students.');
        const b = await readJsonBody(req);
        const roll = String(b.roll_number || '').trim();
        const first = String(b.first_name || '').trim();
        const last = String(b.last_name || '').trim();
        const email = String(b.email || '').trim();
        const info = db.prepare(`
          INSERT INTO students (department_id, program_id, roll_number, first_name, last_name, email, phone, gender, date_of_birth, admission_date, current_semester, cgpa, address, status, admission_category, scholarship_pct)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(b.department_id),
          Number(b.program_id),
          roll,
          first,
          last,
          email,
          b.phone || null,
          b.gender || 'Male',
          b.date_of_birth || null,
          b.admission_date || new Date().toISOString().slice(0, 10),
          Number(b.current_semester || 1),
          Number(b.cgpa || 0),
          b.address || null,
          b.status || 'Active',
          b.admission_category || 'Merit',
          Number(b.scholarship_pct || 0)
        );
        const newStudentId = Number(info.lastInsertRowid);
        const defaultPw = String(b.initial_password || 'pucit123');
        db.prepare(`
          INSERT INTO users (username, email, password_hash, role, authority_level, full_name, designation_label, student_id, teacher_id, is_active)
          VALUES (?, ?, ?, 'Student', 'Student', ?, 'Enrolled Student', ?, NULL, 1)
        `).run(roll, email, hashPassword(defaultPw), `${first} ${last}`, newStudentId);
        return sendJson(res, 200, { ok: true, id: newStudentId, login_username: roll, default_password: defaultPw });
      }

      case 'students_delete': {
        if (!perms.canManageStudents) return deny(res, 'Only Registrar / SuperAdmin can remove student records.');
        const b = await readJsonBody(req);
        db.prepare('DELETE FROM students WHERE student_id = ?').run(Number(b.student_id));
        return sendJson(res, 200, { ok: true });
      }

      case 'teachers': {
        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT t.teacher_id, t.department_id, t.employee_no, t.first_name, t.last_name,
                   t.email, t.phone, t.designation, t.specialization, t.hire_date, t.status,
                   CASE WHEN ? = 1 OR (t.teacher_id = ?) THEN t.salary ELSE NULL END AS salary,
                   d.dept_code, d.dept_name
            FROM teachers t
            JOIN departments d ON d.department_id = t.department_id
            ORDER BY t.teacher_id DESC
          `).all(perms.canViewSalaries ? 1 : 0, Number(authUser.teacher_id || 0));
          return sendJson(res, 200, { ok: true, rows });
        }

        if (!perms.canManageTeachers) return deny(res, 'Only Registrar / SuperAdmin can add faculty members.');
        const b = await readJsonBody(req);
        const empNo = String(b.employee_no || '').trim();
        const first = String(b.first_name || '').trim();
        const last = String(b.last_name || '').trim();
        const email = String(b.email || '').trim();
        const designation = b.designation || 'Lecturer';
        const info = db.prepare(`
          INSERT INTO teachers (department_id, employee_no, first_name, last_name, email, phone, designation, specialization, hire_date, salary, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(b.department_id),
          empNo,
          first,
          last,
          email,
          b.phone || null,
          designation,
          b.specialization || null,
          b.hire_date || new Date().toISOString().slice(0, 10),
          Number(b.salary || 95000),
          b.status || 'Active'
        );
        const newTeacherId = Number(info.lastInsertRowid);
        const defaultPw = String(b.initial_password || 'pucit123');
        db.prepare(`
          INSERT INTO users (username, email, password_hash, role, authority_level, full_name, designation_label, student_id, teacher_id, is_active)
          VALUES (?, ?, ?, 'Faculty', 'Faculty', ?, ?, NULL, ?, 1)
        `).run(empNo, email, hashPassword(defaultPw), `${first} ${last}`, designation, newTeacherId);
        return sendJson(res, 200, { ok: true, id: newTeacherId, login_username: empNo, default_password: defaultPw });
      }

      case 'teachers_delete': {
        if (!perms.canManageTeachers) return deny(res, 'Only Registrar / SuperAdmin can remove faculty records.');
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
        if (!perms.canManageDepartments) return deny(res, 'Only Registrar / SuperAdmin can add departments.');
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
        if (!perms.canManageDepartments) return deny(res, 'Only Administration can update department photos.');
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
        if (!perms.canManageDepartments) return deny(res, 'Only Administration can remove department photos.');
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

          let offerings = db.prepare(`
            SELECT co.*, c.course_code, c.course_title, c.credit_hours,
                   sem.semester_name, (t.first_name || ' ' || t.last_name) AS teacher_name,
                   (b.building_code || ' ' || cr.room_number) AS room_label,
                   (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = co.offering_id AND e.enrollment_status = 'Enrolled') AS enrolled_count
            FROM course_offerings co
            JOIN courses c ON c.course_id = co.course_id
            JOIN semesters sem ON sem.semester_id = co.semester_id
            JOIN teachers t ON t.teacher_id = co.teacher_id
            JOIN classrooms cr ON cr.classroom_id = co.classroom_id
            JOIN buildings b ON b.building_id = cr.building_id
            ORDER BY c.course_code, co.section
          `).all();

          if (authUser.role === 'Student') {
            const sid = Number(authUser.student_id);
            const myEnrs = db.prepare('SELECT enrollment_id, offering_id, enrollment_status FROM enrollments WHERE student_id = ?').all(sid);
            const enrMap = new Map(myEnrs.map((r) => [r.offering_id, r]));
            offerings = offerings.map((o) => {
              const mine = enrMap.get(o.offering_id);
              return {
                ...o,
                is_enrolled: mine && mine.enrollment_status === 'Enrolled' ? 1 : 0,
                my_enrollment_id: mine ? mine.enrollment_id : null,
                my_enrollment_status: mine ? mine.enrollment_status : null,
              };
            });
          } else if (authUser.role === 'Faculty') {
            const tid = Number(authUser.teacher_id);
            offerings = offerings.map((o) => ({
              ...o,
              is_mine: Number(o.teacher_id) === tid ? 1 : 0,
            }));
          }

          return sendJson(res, 200, { ok: true, courses, offerings });
        }

        if (!perms.canManageCourses) return deny(res, 'Only Registrar / SuperAdmin can add courses.');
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

      case 'offerings_create': {
        if (!perms.canManageCourses) return deny(res, 'Only Registrar / SuperAdmin can schedule class offerings.');
        const b = await readJsonBody(req);
        const info = db.prepare(`
          INSERT INTO course_offerings (course_id, semester_id, teacher_id, classroom_id, section, schedule_slot, max_capacity)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(b.course_id),
          Number(b.semester_id),
          Number(b.teacher_id),
          Number(b.classroom_id),
          String(b.section || 'A').trim().toUpperCase(),
          String(b.schedule_slot || '').trim(),
          Number(b.max_capacity || 50)
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'enroll_self': {
        if (authUser.role !== 'Student') return deny(res, 'Self course registration is for students.');
        const b = await readJsonBody(req);
        const sid = Number(authUser.student_id);
        const offeringId = Number(b.offering_id);
        const action = b.action === 'drop' ? 'drop' : 'enroll';

        const offering = db.prepare('SELECT * FROM course_offerings WHERE offering_id = ?').get(offeringId);
        if (!offering) return sendJson(res, 404, { ok: false, error: 'Course offering not found.' });

        const existing = db.prepare('SELECT * FROM enrollments WHERE student_id = ? AND offering_id = ?').get(sid, offeringId);
        if (action === 'drop') {
          if (!existing || existing.enrollment_status !== 'Enrolled') {
            return sendJson(res, 400, { ok: false, error: 'You are not currently enrolled in this section.' });
          }
          db.prepare("UPDATE enrollments SET enrollment_status = 'Dropped' WHERE enrollment_id = ?").run(existing.enrollment_id);
          return sendJson(res, 200, { ok: true, message: 'Course dropped from your semester registration.' });
        }

        const enrolledCnt = db.prepare("SELECT COUNT(*) AS c FROM enrollments WHERE offering_id = ? AND enrollment_status = 'Enrolled'").get(offeringId).c;
        if (enrolledCnt >= offering.max_capacity) {
          return sendJson(res, 400, { ok: false, error: 'This section has reached maximum seat capacity.' });
        }
        if (existing) {
          if (existing.enrollment_status === 'Enrolled') {
            return sendJson(res, 400, { ok: false, error: 'You are already enrolled in this section.' });
          }
          db.prepare("UPDATE enrollments SET enrollment_status = 'Enrolled', enrolled_date = date('now') WHERE enrollment_id = ?").run(existing.enrollment_id);
          return sendJson(res, 200, { ok: true, message: 'Re-enrolled in course section successfully.' });
        }

        const info = db.prepare(`
          INSERT INTO enrollments (student_id, offering_id, enrolled_date, enrollment_status)
          VALUES (?, ?, date('now'), 'Enrolled')
        `).run(sid, offeringId);
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid), message: 'Course registered successfully.' });
      }

      case 'admin_enroll': {
        if (!perms.canManageStudents) return deny(res, 'Only Registrar / SuperAdmin can enroll students into sections.');
        const b = await readJsonBody(req);
        const sid = Number(b.student_id);
        const offeringId = Number(b.offering_id);
        const existing = db.prepare('SELECT * FROM enrollments WHERE student_id = ? AND offering_id = ?').get(sid, offeringId);
        if (existing) {
          db.prepare("UPDATE enrollments SET enrollment_status = 'Enrolled' WHERE enrollment_id = ?").run(existing.enrollment_id);
          return sendJson(res, 200, { ok: true, id: existing.enrollment_id });
        }
        const info = db.prepare(`
          INSERT INTO enrollments (student_id, offering_id, enrolled_date, enrollment_status)
          VALUES (?, ?, ?, 'Enrolled')
        `).run(sid, offeringId, new Date().toISOString().slice(0, 10));
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'course_roster': {
        if (authUser.role === 'Student') return deny(res, 'Students cannot view class rosters.');
        const offeringId = Number(urlObj.searchParams.get('offering_id') || 0);
        const offering = db.prepare(`
          SELECT co.*, c.course_code, c.course_title, sem.semester_name,
                 (t.first_name || ' ' || t.last_name) AS teacher_name
          FROM course_offerings co
          JOIN courses c ON c.course_id = co.course_id
          JOIN semesters sem ON sem.semester_id = co.semester_id
          JOIN teachers t ON t.teacher_id = co.teacher_id
          WHERE co.offering_id = ?
        `).get(offeringId);
        if (!offering) return sendJson(res, 404, { ok: false, error: 'Class offering not found.' });
        if (authUser.role === 'Faculty' && Number(offering.teacher_id) !== Number(authUser.teacher_id)) {
          return deny(res, 'You can only view student rosters for your own assigned sections.');
        }

        const roster = db.prepare(`
          SELECT e.enrollment_id, e.enrollment_status, s.student_id, s.roll_number,
                 (s.first_name || ' ' || s.last_name) AS student_name, s.email, s.current_semester,
                 p.program_code,
                 (SELECT COUNT(*) FROM attendance a WHERE a.enrollment_id = e.enrollment_id) AS att_total,
                 (SELECT SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) FROM attendance a WHERE a.enrollment_id = e.enrollment_id) AS att_present
          FROM enrollments e
          JOIN students s ON s.student_id = e.student_id
          JOIN programs p ON p.program_id = s.program_id
          WHERE e.offering_id = ? AND e.enrollment_status = 'Enrolled'
          ORDER BY s.roll_number
        `).all(offeringId);

        return sendJson(res, 200, { ok: true, offering, roster });
      }

      case 'attendance': {
        if (method === 'GET') {
          if (authUser.role === 'Student') {
            const sid = Number(authUser.student_id);
            const rows = db.prepare(`
              SELECT a.*, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name,
                     c.course_code, c.course_title, co.section
              FROM attendance a
              JOIN enrollments e ON e.enrollment_id = a.enrollment_id
              JOIN students s ON s.student_id = e.student_id
              JOIN course_offerings co ON co.offering_id = e.offering_id
              JOIN courses c ON c.course_id = co.course_id
              WHERE e.student_id = ?
              ORDER BY a.class_date DESC, a.attendance_id DESC
            `).all(sid);

            const summary = db.prepare(`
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
            `).all(sid);

            return sendJson(res, 200, { ok: true, rows, summary });
          }

          if (authUser.role === 'Faculty') {
            const tid = Number(authUser.teacher_id);
            const rows = db.prepare(`
              SELECT a.*, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name,
                     c.course_code, c.course_title, co.section
              FROM attendance a
              JOIN enrollments e ON e.enrollment_id = a.enrollment_id
              JOIN students s ON s.student_id = e.student_id
              JOIN course_offerings co ON co.offering_id = e.offering_id
              JOIN courses c ON c.course_id = co.course_id
              WHERE co.teacher_id = ?
              ORDER BY a.class_date DESC, a.attendance_id DESC
            `).all(tid);
            return sendJson(res, 200, { ok: true, rows });
          }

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

        if (!perms.canMarkAttendance) return deny(res, 'You do not have permission to mark attendance.');
        const b = await readJsonBody(req);
        const enrId = Number(b.enrollment_id);
        if (authUser.role === 'Faculty') {
          const own = db.prepare(`
            SELECT co.teacher_id FROM enrollments e
            JOIN course_offerings co ON co.offering_id = e.offering_id
            WHERE e.enrollment_id = ?
          `).get(enrId);
          if (!own || Number(own.teacher_id) !== Number(authUser.teacher_id)) {
            return deny(res, 'You can only mark attendance for students enrolled in your own courses.');
          }
        }
        const classDate = b.class_date || new Date().toISOString().slice(0, 10);
        const info = db.prepare(`
          INSERT INTO attendance (enrollment_id, class_date, status, remarks)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(enrollment_id, class_date) DO UPDATE SET
            status = excluded.status,
            remarks = excluded.remarks
        `).run(enrId, classDate, b.status || 'Present', b.remarks || null);
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'attendance_bulk': {
        if (!perms.canMarkAttendance) return deny(res, 'You do not have permission to mark class attendance.');
        const b = await readJsonBody(req);
        const offeringId = Number(b.offering_id);
        const classDate = String(b.class_date || new Date().toISOString().slice(0, 10));
        const records = Array.isArray(b.records) ? b.records : [];
        if (!offeringId || records.length === 0) {
          return sendJson(res, 400, { ok: false, error: 'Missing offering or attendance records.' });
        }
        const off = db.prepare('SELECT teacher_id FROM course_offerings WHERE offering_id = ?').get(offeringId);
        if (!off) return sendJson(res, 404, { ok: false, error: 'Offering not found.' });
        if (authUser.role === 'Faculty' && Number(off.teacher_id) !== Number(authUser.teacher_id)) {
          return deny(res, 'You can only mark attendance for your own assigned sections.');
        }

        const upsert = db.prepare(`
          INSERT INTO attendance (enrollment_id, class_date, status, remarks)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(enrollment_id, class_date) DO UPDATE SET
            status = excluded.status,
            remarks = excluded.remarks
        `);
        const validEnr = db.prepare('SELECT enrollment_id FROM enrollments WHERE enrollment_id = ? AND offering_id = ?');
        let saved = 0;
        for (const rec of records) {
          const eid = Number(rec.enrollment_id);
          if (!validEnr.get(eid, offeringId)) continue;
          upsert.run(eid, classDate, rec.status || 'Present', rec.remarks || null);
          saved++;
        }
        return sendJson(res, 200, { ok: true, saved, message: `Saved attendance for ${saved} students on ${classDate}.` });
      }

      case 'exams': {
        if (method === 'GET') {
          if (authUser.role === 'Student') {
            const sid = Number(authUser.student_id);
            const exams = db.prepare(`
              SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                     (t.first_name || ' ' || t.last_name) AS teacher_name
              FROM exams ex
              JOIN course_offerings co ON co.offering_id = ex.offering_id
              JOIN enrollments e ON e.offering_id = co.offering_id
              JOIN courses c ON c.course_id = co.course_id
              JOIN semesters sem ON sem.semester_id = co.semester_id
              JOIN teachers t ON t.teacher_id = co.teacher_id
              WHERE e.student_id = ? AND e.enrollment_status = 'Enrolled'
              ORDER BY ex.exam_date DESC
            `).all(sid);

            const results = db.prepare(`
              SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks, ex.weightage_pct,
                     c.course_code, c.course_title, c.credit_hours,
                     s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name
              FROM results r
              JOIN exams ex ON ex.exam_id = r.exam_id
              JOIN course_offerings co ON co.offering_id = ex.offering_id
              JOIN courses c ON c.course_id = co.course_id
              JOIN students s ON s.student_id = r.student_id
              WHERE r.student_id = ?
              ORDER BY ex.exam_date DESC, r.result_id DESC
            `).all(sid);

            return sendJson(res, 200, { ok: true, exams, results });
          }

          if (authUser.role === 'Faculty') {
            const tid = Number(authUser.teacher_id);
            const exams = db.prepare(`
              SELECT ex.*, c.course_code, c.course_title, co.section, sem.semester_name,
                     (SELECT COUNT(*) FROM results r WHERE r.exam_id = ex.exam_id) AS graded_count
              FROM exams ex
              JOIN course_offerings co ON co.offering_id = ex.offering_id
              JOIN courses c ON c.course_id = co.course_id
              JOIN semesters sem ON sem.semester_id = co.semester_id
              WHERE co.teacher_id = ?
              ORDER BY ex.exam_date DESC
            `).all(tid);

            const results = db.prepare(`
              SELECT r.*, ex.exam_title, ex.exam_type, ex.total_marks,
                     c.course_code, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name
              FROM results r
              JOIN exams ex ON ex.exam_id = r.exam_id
              JOIN course_offerings co ON co.offering_id = ex.offering_id
              JOIN courses c ON c.course_id = co.course_id
              JOIN students s ON s.student_id = r.student_id
              WHERE co.teacher_id = ?
              ORDER BY r.result_id DESC
            `).all(tid);

            return sendJson(res, 200, { ok: true, exams, results });
          }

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

        if (!perms.canManageExams) return deny(res, 'You do not have authority to manage exams or grades.');
        const b = await readJsonBody(req);
        if ((b.kind || 'exam') === 'result') {
          const examId = Number(b.exam_id);
          const ex = db.prepare(`
            SELECT ex.total_marks, co.teacher_id
            FROM exams ex
            JOIN course_offerings co ON co.offering_id = ex.offering_id
            WHERE ex.exam_id = ?
          `).get(examId);
          if (!ex) return sendJson(res, 404, { ok: false, error: 'Exam not found.' });
          if (authUser.role === 'Faculty' && Number(ex.teacher_id) !== Number(authUser.teacher_id)) {
            return deny(res, 'You can only enter marks for examinations in your own courses.');
          }

          const totalMarks = Number(ex.total_marks || 100);
          const marks = Number(b.marks_obtained);
          if (marks < 0 || marks > totalMarks) {
            return sendJson(res, 400, { ok: false, error: `Marks must be between 0 and ${totalMarks}.` });
          }
          const [letter, points] = computeGrade(marks, totalMarks);
          const info = db.prepare(`
            INSERT INTO results (exam_id, student_id, marks_obtained, grade_letter, grade_points, remarks)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(exam_id, student_id) DO UPDATE SET
              marks_obtained = excluded.marks_obtained,
              grade_letter = excluded.grade_letter,
              grade_points = excluded.grade_points,
              remarks = excluded.remarks
          `).run(examId, Number(b.student_id), marks, letter, points, b.remarks || null);
          return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
        }

        const offeringId = Number(b.offering_id);
        if (authUser.role === 'Faculty') {
          const off = db.prepare('SELECT teacher_id FROM course_offerings WHERE offering_id = ?').get(offeringId);
          if (!off || Number(off.teacher_id) !== Number(authUser.teacher_id)) {
            return deny(res, 'You can only schedule exams for your own assigned courses.');
          }
        }
        const info = db.prepare(
          'INSERT INTO exams (offering_id, exam_title, exam_type, exam_date, total_marks, weightage_pct) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(
          offeringId,
          String(b.exam_title || '').trim(),
          b.exam_type || 'Midterm',
          b.exam_date || new Date().toISOString().slice(0, 10),
          Number(b.total_marks || 50),
          Number(b.weightage_pct || 30)
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'transcript': {
        if (!perms.canViewTranscript) return deny(res, 'You do not have authority to view student transcripts.');
        const requestedSid = Number(urlObj.searchParams.get('student_id') || 0);
        const targetSid = authUser.role === 'Student' ? Number(authUser.student_id) : (requestedSid || 1);

        const student = db.prepare(`
          SELECT s.*, d.dept_code, d.dept_name, p.program_code, p.program_name, p.degree_level, p.total_credits
          FROM students s
          JOIN departments d ON d.department_id = s.department_id
          JOIN programs p ON p.program_id = s.program_id
          WHERE s.student_id = ?
        `).get(targetSid);
        if (!student) return sendJson(res, 404, { ok: false, error: 'Student not found.' });

        const courseGrades = db.prepare(`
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
        `).all(targetSid).map((row) => {
          if (row.graded_items === 0) {
            return { ...row, grade_letter: 'IP', grade_points: null };
          }
          const [letter, gp] = computeGrade(row.avg_pct, 100);
          return { ...row, grade_letter: letter, grade_points: gp };
        });

        let weightedPts = 0;
        let gradedCredits = 0;
        for (const cg of courseGrades) {
          if (cg.grade_points !== null) {
            weightedPts += cg.grade_points * Number(cg.credit_hours);
            gradedCredits += Number(cg.credit_hours);
          }
        }
        const termGpa = gradedCredits > 0 ? Math.round((weightedPts / gradedCredits) * 100) / 100 : Number(student.cgpa);

        return sendJson(res, 200, { ok: true, student, courseGrades, termGpa, gradedCredits });
      }

      case 'fees': {
        if (!perms.canViewFees) return deny(res, 'Fee records are restricted to Students and Accounts/Administration.');
        if (method === 'GET') {
          const isStudent = authUser.role === 'Student';
          const sid = Number(authUser.student_id || 0);

          const vouchers = db.prepare(`
            SELECT fv.*, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name,
                   s.current_semester, s.admission_category, s.scholarship_pct,
                   p.program_code, p.program_name, sem.semester_name,
                   fs.tuition_fee, fs.lab_fee, fs.library_fee, fs.exam_fee,
                   COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.voucher_id = fv.voucher_id), 0) AS paid_amount
            FROM fee_vouchers fv
            JOIN students s ON s.student_id = fv.student_id
            JOIN programs p ON p.program_id = s.program_id
            JOIN semesters sem ON sem.semester_id = fv.semester_id
            JOIN fee_structures fs ON fs.structure_id = fv.structure_id
            ${isStudent ? 'WHERE fv.student_id = ?' : ''}
            ORDER BY fv.voucher_id DESC
          `).all(...(isStudent ? [sid] : []));

          const payments = db.prepare(`
            SELECT fp.*, fv.voucher_no, s.roll_number, (s.first_name || ' ' || s.last_name) AS student_name
            FROM fee_payments fp
            JOIN fee_vouchers fv ON fv.voucher_id = fp.voucher_id
            JOIN students s ON s.student_id = fv.student_id
            ${isStudent ? 'WHERE fv.student_id = ?' : ''}
            ORDER BY fp.payment_date DESC, fp.payment_id DESC
          `).all(...(isStudent ? [sid] : []));

          return sendJson(res, 200, { ok: true, vouchers, payments });
        }

        if (!perms.canManageFees) return deny(res, 'Only Accounts Office / Administration can post fee payments.');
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
          b.received_by || authUser.full_name || 'Accounts Office'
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

      case 'fee_voucher_issue': {
        if (!perms.canManageFees) return deny(res, 'Only Accounts Office / Administration can issue fee challans.');
        const b = await readJsonBody(req);
        const sid = Number(b.student_id);
        const semId = Number(b.semester_id);
        const stu = db.prepare('SELECT student_id, program_id FROM students WHERE student_id = ?').get(sid);
        if (!stu) return sendJson(res, 404, { ok: false, error: 'Student not found.' });

        const fsRow = db.prepare('SELECT * FROM fee_structures WHERE program_id = ? AND semester_id = ?').get(stu.program_id, semId)
          || db.prepare('SELECT * FROM fee_structures WHERE program_id = ? ORDER BY semester_id DESC LIMIT 1').get(stu.program_id);
        if (!fsRow) return sendJson(res, 400, { ok: false, error: 'No fee structure defined for this program.' });

        const total = Number(fsRow.tuition_fee) + Number(fsRow.lab_fee) + Number(fsRow.library_fee) + Number(fsRow.exam_fee);
        const voucherNo = String(b.voucher_no || `PUCIT-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`);
        const issueDate = b.issue_date || new Date().toISOString().slice(0, 10);
        const dueDate = b.due_date || new Date(Date.now() + Number(fsRow.due_days || 21) * 86400000).toISOString().slice(0, 10);

        const info = db.prepare(`
          INSERT INTO fee_vouchers (student_id, semester_id, structure_id, voucher_no, total_amount, issue_date, due_date, voucher_status)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Unpaid')
        `).run(sid, semId, fsRow.structure_id, voucherNo, total, issueDate, dueDate);

        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid), voucher_no: voucherNo, total_amount: total });
      }

      case 'announcements': {
        if (method === 'GET') {
          let rows;
          if (authUser.role === 'Admin') {
            rows = db.prepare(`
              SELECT a.*, d.dept_code, u.full_name AS posted_by_name
              FROM announcements a
              LEFT JOIN departments d ON d.department_id = a.department_id
              LEFT JOIN users u ON u.user_id = a.posted_by_user_id
              ORDER BY a.is_pinned DESC, a.published_at DESC
            `).all();
          } else {
            const deptId = authUser.role === 'Student'
              ? (db.prepare('SELECT department_id FROM students WHERE student_id = ?').get(authUser.student_id)?.department_id || 0)
              : (db.prepare('SELECT department_id FROM teachers WHERE teacher_id = ?').get(authUser.teacher_id)?.department_id || 0);
            rows = db.prepare(`
              SELECT a.*, d.dept_code, u.full_name AS posted_by_name
              FROM announcements a
              LEFT JOIN departments d ON d.department_id = a.department_id
              LEFT JOIN users u ON u.user_id = a.posted_by_user_id
              WHERE a.target_role IN ('All', ?)
                AND (a.department_id IS NULL OR a.department_id = ?)
              ORDER BY a.is_pinned DESC, a.published_at DESC
            `).all(authUser.role, deptId);
          }
          return sendJson(res, 200, { ok: true, rows });
        }

        if (!perms.canManageAnnouncements) return deny(res, 'Only Administration can publish campus announcements.');
        const b = await readJsonBody(req);
        const info = db.prepare(`
          INSERT INTO announcements (title, body, category, target_role, department_id, posted_by_user_id, is_pinned, published_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `).run(
          String(b.title || '').trim(),
          String(b.body || '').trim(),
          b.category || 'Academic',
          b.target_role || 'All',
          b.department_id ? Number(b.department_id) : null,
          authUser.user_id,
          b.is_pinned ? 1 : 0
        );
        return sendJson(res, 200, { ok: true, id: Number(info.lastInsertRowid) });
      }

      case 'announcements_delete': {
        if (!perms.canManageAnnouncements) return deny(res, 'Only Administration can remove announcements.');
        const b = await readJsonBody(req);
        db.prepare('DELETE FROM announcements WHERE announcement_id = ?').run(Number(b.announcement_id));
        return sendJson(res, 200, { ok: true });
      }

      case 'users': {
        if (!perms.canManageUsers) return deny(res, 'Only SuperAdmin / Registrar can manage portal accounts & authorities.');
        if (method === 'GET') {
          const rows = db.prepare(`
            SELECT user_id, username, email, role, authority_level, full_name, designation_label,
                   student_id, teacher_id, is_active, last_login, created_at
            FROM users
            ORDER BY CASE role WHEN 'Admin' THEN 1 WHEN 'Faculty' THEN 2 ELSE 3 END, user_id ASC
          `).all();
          return sendJson(res, 200, { ok: true, rows });
        }
        const b = await readJsonBody(req);
        const targetId = Number(b.user_id);
        const action = String(b.action || '');
        if (!targetId) return sendJson(res, 400, { ok: false, error: 'Missing user_id.' });

        if (action === 'toggle_active') {
          if (targetId === authUser.user_id) {
            return sendJson(res, 400, { ok: false, error: 'You cannot deactivate your own active Admin account.' });
          }
          db.prepare('UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE user_id = ?').run(targetId);
          db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(targetId);
          return sendJson(res, 200, { ok: true, message: 'Account status updated.' });
        }

        if (action === 'reset_password') {
          const pw = String(b.new_password || 'pucit123');
          if (pw.length < 6) return sendJson(res, 400, { ok: false, error: 'Password must be at least 6 characters.' });
          db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(hashPassword(pw), targetId);
          return sendJson(res, 200, { ok: true, message: `Password reset to "${pw}".` });
        }

        if (action === 'update_authority') {
          const authLevel = String(b.authority_level || '');
          const allowed = ['SuperAdmin', 'Registrar', 'Controller', 'Accounts', 'Faculty', 'Student'];
          if (!allowed.includes(authLevel)) return sendJson(res, 400, { ok: false, error: 'Invalid authority level.' });
          db.prepare('UPDATE users SET authority_level = ? WHERE user_id = ?').run(authLevel, targetId);
          return sendJson(res, 200, { ok: true, message: 'Authority level updated.' });
        }

        return sendJson(res, 400, { ok: false, error: 'Unknown user action.' });
      }

      case 'schema': {
        if (!perms.canUseSqlConsole) return deny(res, 'Database schema inspector is restricted to Campus Administration.');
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
        return sendJson(res, 200, { ok: true, engine: 'SQLite (20-Table Mirror of MySQL)', tables });
      }

      case 'sql': {
        if (!perms.canUseSqlConsole) return deny(res, 'SQL Query Console is restricted to Campus Administration / DBA.');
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
        if (!isSuperAdmin(authUser)) return deny(res, 'Only SuperAdmin can reset the demo database.');
        initDatabase(true);
        return sendJson(res, 200, { ok: true, message: 'Database reset to default 20-table seed data. Please sign in again.' });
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
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-UMS-Token',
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
  console.log('  PUCIT University Management System (UMS) - Portal Ready     ');
  console.log('==============================================================');
  console.log(`  Open in Chrome : http://localhost:${PORT}`);
  console.log(`  Database file  : ${DB_PATH}`);
  console.log('  Schema         : 20 Tables (RBAC Auth + Academic + Finance)');
  console.log('  Press Ctrl+C to stop the server.');
  console.log('==============================================================');
  console.log('');
});

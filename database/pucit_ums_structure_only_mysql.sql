-- ============================================================================
-- University Management System (UMS) - MySQL Database Schema & Seed Data
-- Compatible with MySQL 8.0 / MariaDB (XAMPP) & MySQL Workbench
-- Total Tables: 20
-- ============================================================================

CREATE DATABASE IF NOT EXISTS ums_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ums_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS announcements;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS fee_payments;
DROP TABLE IF EXISTS fee_vouchers;
DROP TABLE IF EXISTS fee_structures;
DROP TABLE IF EXISTS results;
DROP TABLE IF EXISTS exams;
DROP TABLE IF EXISTS attendance;
DROP TABLE IF EXISTS enrollments;
DROP TABLE IF EXISTS course_offerings;
DROP TABLE IF EXISTS courses;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS teachers;
DROP TABLE IF EXISTS classrooms;
DROP TABLE IF EXISTS buildings;
DROP TABLE IF EXISTS semesters;
DROP TABLE IF EXISTS programs;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS faculties;
SET FOREIGN_KEY_CHECKS = 1;

-- 1. Faculties
CREATE TABLE faculties (
    faculty_id INT AUTO_INCREMENT PRIMARY KEY,
    faculty_code VARCHAR(16) NOT NULL UNIQUE,
    faculty_name VARCHAR(120) NOT NULL,
    dean_name VARCHAR(100) NOT NULL,
    office_location VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Departments
CREATE TABLE departments (
    department_id INT AUTO_INCREMENT PRIMARY KEY,
    faculty_id INT NOT NULL,
    dept_code VARCHAR(16) NOT NULL UNIQUE,
    dept_name VARCHAR(120) NOT NULL,
    hod_name VARCHAR(100) NOT NULL,
    office_email VARCHAR(120),
    established_year INT,
    CONSTRAINT fk_dept_faculty FOREIGN KEY (faculty_id) REFERENCES faculties(faculty_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 3. Programs
CREATE TABLE programs (
    program_id INT AUTO_INCREMENT PRIMARY KEY,
    department_id INT NOT NULL,
    program_code VARCHAR(20) NOT NULL UNIQUE,
    program_name VARCHAR(140) NOT NULL,
    degree_level ENUM('Undergraduate', 'Graduate', 'Doctoral') NOT NULL DEFAULT 'Undergraduate',
    duration_years INT NOT NULL DEFAULT 4,
    total_credits INT NOT NULL DEFAULT 130,
    CONSTRAINT fk_prog_dept FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 4. Semesters
CREATE TABLE semesters (
    semester_id INT AUTO_INCREMENT PRIMARY KEY,
    semester_code VARCHAR(20) NOT NULL UNIQUE,
    semester_name VARCHAR(80) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_current TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB;

-- 5. Buildings
CREATE TABLE buildings (
    building_id INT AUTO_INCREMENT PRIMARY KEY,
    building_code VARCHAR(16) NOT NULL UNIQUE,
    building_name VARCHAR(100) NOT NULL,
    floors INT NOT NULL DEFAULT 3,
    campus_zone VARCHAR(60) NOT NULL
) ENGINE=InnoDB;

-- 6. Classrooms
CREATE TABLE classrooms (
    classroom_id INT AUTO_INCREMENT PRIMARY KEY,
    building_id INT NOT NULL,
    room_number VARCHAR(20) NOT NULL,
    room_type ENUM('Lecture Hall', 'Computer Lab', 'Seminar Room', 'Science Lab') NOT NULL DEFAULT 'Lecture Hall',
    capacity INT NOT NULL DEFAULT 45,
    has_projector TINYINT(1) NOT NULL DEFAULT 1,
    UNIQUE KEY uq_building_room (building_id, room_number),
    CONSTRAINT fk_room_building FOREIGN KEY (building_id) REFERENCES buildings(building_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Teachers
CREATE TABLE teachers (
    teacher_id INT AUTO_INCREMENT PRIMARY KEY,
    department_id INT NOT NULL,
    employee_no VARCHAR(24) NOT NULL UNIQUE,
    first_name VARCHAR(60) NOT NULL,
    last_name VARCHAR(60) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    phone VARCHAR(30),
    designation ENUM('Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer') NOT NULL DEFAULT 'Lecturer',
    specialization VARCHAR(120),
    hire_date DATE NOT NULL,
    salary DECIMAL(10, 2) NOT NULL DEFAULT 95000.00,
    status ENUM('Active', 'On Leave', 'Retired') NOT NULL DEFAULT 'Active',
    CONSTRAINT fk_teacher_dept FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 8. Students
CREATE TABLE students (
    student_id INT AUTO_INCREMENT PRIMARY KEY,
    department_id INT NOT NULL,
    program_id INT NOT NULL,
    roll_number VARCHAR(30) NOT NULL UNIQUE,
    first_name VARCHAR(60) NOT NULL,
    last_name VARCHAR(60) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    phone VARCHAR(30),
    gender ENUM('Male', 'Female', 'Other') NOT NULL,
    date_of_birth DATE,
    admission_date DATE NOT NULL,
    current_semester INT NOT NULL DEFAULT 1,
    cgpa DECIMAL(3, 2) NOT NULL DEFAULT 0.00,
    address VARCHAR(200),
    status ENUM('Active', 'Graduated', 'Suspended', 'On Leave') NOT NULL DEFAULT 'Active',
    admission_category ENUM('Merit', 'Self-Supporting', 'Foreign Quota', 'Scholarship', 'Reserved Quota') NOT NULL DEFAULT 'Merit',
    scholarship_pct INT NOT NULL DEFAULT 0,
    CONSTRAINT fk_student_dept FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT,
    CONSTRAINT fk_student_prog FOREIGN KEY (program_id) REFERENCES programs(program_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 9. Courses
CREATE TABLE courses (
    course_id INT AUTO_INCREMENT PRIMARY KEY,
    department_id INT NOT NULL,
    course_code VARCHAR(20) NOT NULL UNIQUE,
    course_title VARCHAR(140) NOT NULL,
    credit_hours INT NOT NULL DEFAULT 3,
    course_type ENUM('Core', 'Elective', 'Lab', 'General') NOT NULL DEFAULT 'Core',
    description TEXT,
    CONSTRAINT fk_course_dept FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 10. Course Offerings
CREATE TABLE course_offerings (
    offering_id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    semester_id INT NOT NULL,
    teacher_id INT NOT NULL,
    classroom_id INT NOT NULL,
    section VARCHAR(10) NOT NULL DEFAULT 'A',
    schedule_slot VARCHAR(60) NOT NULL,
    max_capacity INT NOT NULL DEFAULT 50,
    UNIQUE KEY uq_offering (course_id, semester_id, section),
    CONSTRAINT fk_off_course FOREIGN KEY (course_id) REFERENCES courses(course_id) ON DELETE CASCADE,
    CONSTRAINT fk_off_sem FOREIGN KEY (semester_id) REFERENCES semesters(semester_id) ON DELETE CASCADE,
    CONSTRAINT fk_off_teacher FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id) ON DELETE RESTRICT,
    CONSTRAINT fk_off_room FOREIGN KEY (classroom_id) REFERENCES classrooms(classroom_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 11. Enrollments
CREATE TABLE enrollments (
    enrollment_id INT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    offering_id INT NOT NULL,
    enrolled_date DATE NOT NULL,
    enrollment_status ENUM('Enrolled', 'Dropped', 'Completed') NOT NULL DEFAULT 'Enrolled',
    UNIQUE KEY uq_student_offering (student_id, offering_id),
    CONSTRAINT fk_enr_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    CONSTRAINT fk_enr_offering FOREIGN KEY (offering_id) REFERENCES course_offerings(offering_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12. Attendance
CREATE TABLE attendance (
    attendance_id INT AUTO_INCREMENT PRIMARY KEY,
    enrollment_id INT NOT NULL,
    class_date DATE NOT NULL,
    status ENUM('Present', 'Absent', 'Late', 'Excused') NOT NULL DEFAULT 'Present',
    remarks VARCHAR(160),
    UNIQUE KEY uq_att_date (enrollment_id, class_date),
    CONSTRAINT fk_att_enrollment FOREIGN KEY (enrollment_id) REFERENCES enrollments(enrollment_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 13. Exams
CREATE TABLE exams (
    exam_id INT AUTO_INCREMENT PRIMARY KEY,
    offering_id INT NOT NULL,
    exam_title VARCHAR(120) NOT NULL,
    exam_type ENUM('Quiz', 'Midterm', 'Final', 'Lab Exam', 'Assignment') NOT NULL DEFAULT 'Midterm',
    exam_date DATE NOT NULL,
    total_marks DECIMAL(6, 2) NOT NULL DEFAULT 100.00,
    weightage_pct DECIMAL(5, 2) NOT NULL DEFAULT 30.00,
    CONSTRAINT fk_exam_offering FOREIGN KEY (offering_id) REFERENCES course_offerings(offering_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 14. Results
CREATE TABLE results (
    result_id INT AUTO_INCREMENT PRIMARY KEY,
    exam_id INT NOT NULL,
    student_id INT NOT NULL,
    marks_obtained DECIMAL(6, 2) NOT NULL,
    grade_letter VARCHAR(4) NOT NULL,
    grade_points DECIMAL(3, 2) NOT NULL,
    remarks VARCHAR(120),
    UNIQUE KEY uq_exam_student (exam_id, student_id),
    CONSTRAINT fk_res_exam FOREIGN KEY (exam_id) REFERENCES exams(exam_id) ON DELETE CASCADE,
    CONSTRAINT fk_res_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 15. Fee Structures
CREATE TABLE fee_structures (
    structure_id INT AUTO_INCREMENT PRIMARY KEY,
    program_id INT NOT NULL,
    semester_id INT NOT NULL,
    tuition_fee DECIMAL(10, 2) NOT NULL,
    lab_fee DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    library_fee DECIMAL(10, 2) NOT NULL DEFAULT 2500.00,
    exam_fee DECIMAL(10, 2) NOT NULL DEFAULT 4000.00,
    due_days INT NOT NULL DEFAULT 21,
    UNIQUE KEY uq_prog_sem_fee (program_id, semester_id),
    CONSTRAINT fk_fs_program FOREIGN KEY (program_id) REFERENCES programs(program_id) ON DELETE CASCADE,
    CONSTRAINT fk_fs_semester FOREIGN KEY (semester_id) REFERENCES semesters(semester_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 16. Fee Vouchers
CREATE TABLE fee_vouchers (
    voucher_id INT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    semester_id INT NOT NULL,
    structure_id INT NOT NULL,
    voucher_no VARCHAR(30) NOT NULL UNIQUE,
    total_amount DECIMAL(10, 2) NOT NULL,
    issue_date DATE NOT NULL,
    due_date DATE NOT NULL,
    voucher_status ENUM('Unpaid', 'Partial', 'Paid', 'Overdue') NOT NULL DEFAULT 'Unpaid',
    CONSTRAINT fk_fv_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    CONSTRAINT fk_fv_semester FOREIGN KEY (semester_id) REFERENCES semesters(semester_id) ON DELETE CASCADE,
    CONSTRAINT fk_fv_structure FOREIGN KEY (structure_id) REFERENCES fee_structures(structure_id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 17. Fee Payments
CREATE TABLE fee_payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    voucher_id INT NOT NULL,
    amount_paid DECIMAL(10, 2) NOT NULL,
    payment_date DATE NOT NULL,
    payment_method ENUM('Bank Challan', 'Online Transfer', 'Card', 'Cash') NOT NULL DEFAULT 'Bank Challan',
    reference_no VARCHAR(50) NOT NULL UNIQUE,
    received_by VARCHAR(80) NOT NULL DEFAULT 'Accounts Office',
    CONSTRAINT fk_fp_voucher FOREIGN KEY (voucher_id) REFERENCES fee_vouchers(voucher_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 18. Users (Portal Authentication & Authority)
CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(40) NOT NULL UNIQUE,
    email VARCHAR(120) NOT NULL UNIQUE,
    password_hash VARCHAR(128) NOT NULL,
    role ENUM('Admin', 'Faculty', 'Student') NOT NULL,
    authority_level ENUM('SuperAdmin', 'Registrar', 'Controller', 'Accounts', 'Faculty', 'Student') NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    designation_label VARCHAR(100),
    student_id INT NULL UNIQUE,
    teacher_id INT NULL UNIQUE,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_login DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_user_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
    CONSTRAINT fk_user_teacher FOREIGN KEY (teacher_id) REFERENCES teachers(teacher_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 19. User Sessions
CREATE TABLE user_sessions (
    session_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    token VARCHAR(96) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 20. Announcements (Campus & Department Circulars)
CREATE TABLE announcements (
    announcement_id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(180) NOT NULL,
    body TEXT NOT NULL,
    category ENUM('Academic', 'Examination', 'Fee & Accounts', 'General', 'Urgent') NOT NULL DEFAULT 'Academic',
    target_role ENUM('All', 'Student', 'Faculty', 'Admin') NOT NULL DEFAULT 'All',
    department_id INT NULL,
    posted_by_user_id INT NULL,
    is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    published_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_ann_dept FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE SET NULL,
    CONSTRAINT fk_ann_user FOREIGN KEY (posted_by_user_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

# University Management System (UMS)

Centralized 17-table University Management System built with **HTML, CSS, JavaScript, PHP, and MySQL**, plus a zero-install **Node.js + SQLite** localhost runner so you can launch and use it immediately in Chrome.

## Run Immediately on Localhost (`cmd`)

Open **Command Prompt (`cmd`)** and run:

```bat
cd /d "C:\Users\Dell 5280\.gemini\antigravity\scratch\university-management-system" && node server.js
```

Then open **Google Chrome** and visit:

`http://localhost:3000`

## Run with XAMPP (PHP + MySQL) & MySQL Workbench

1. Copy this folder into `C:\xampp\htdocs\university-management-system`.
2. Start **Apache** and **MySQL** in the **XAMPP Control Panel**.
3. Open **MySQL Workbench** or **phpMyAdmin** (`http://localhost/phpmyadmin`) and import `database/schema_mysql.sql` (creates `ums_db` with all 17 tables and seed data).
4. Open Chrome at `http://localhost/university-management-system/`.

## 17 Database Tables

1. `faculties`
2. `departments`
3. `programs`
4. `semesters`
5. `buildings`
6. `classrooms`
7. `teachers`
8. `students`
9. `courses`
10. `course_offerings`
11. `enrollments`
12. `attendance`
13. `exams`
14. `results`
15. `fee_structures`
16. `fee_vouchers`
17. `fee_payments`

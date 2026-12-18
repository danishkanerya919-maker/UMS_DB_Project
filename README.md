# PUCIT University Management System (CMS / UMS)

Centralized **20-table** University Management System inspired by modern university portals (**PUCIT CMS**, **AIOU AAGHI**, and **Campus Solutions**), featuring **Role-Based Access Control (RBAC)** authentication across **Student**, **Faculty**, and **Administration** portals.

Built with **HTML, CSS, JavaScript, PHP, and MySQL**, plus a zero-install **Node.js + SQLite** localhost runner (`server.js`) so you can launch and use it immediately in Chrome.

---

## Portal Roles & Authority Levels

| Portal Role | Authority Level | Sample Login ID | Password | Capabilities & Data Scope |
| :--- | :--- | :--- | :--- | :--- |
| **Student** | `Student` | `BCSF24M001` *(or any of 100 roll nos)* | `pucit123` | Own profile, Fall 2026 weekly timetable, course Add/Drop registration, 75% HEC attendance eligibility tracker, official printable transcript, own 3-copy HBL/NBP fee challans, campus notices |
| **Faculty** | `Faculty` | `PUCIT-101` *(or `PUCIT-102`..`112`)* | `pucit123` | Assigned class sections only, section student rosters, one-click bulk class attendance register, exam scheduling & auto-GPA gradebook for own courses, confidential own salary view |
| **Administration** | `SuperAdmin` / `Registrar` | `ADMIN-001` | `admin123` | Full campus control: admit students/faculty (auto-creates portal login), manage departments & photos, issue challans, publish notices, manage portal user accounts & authorities, 20-table ER map & live SQL Query Console |
| **Administration** | `Controller` | `EXAM-001` | `admin123` | Manage campus examinations, gradebooks, official student transcripts, and notices |
| **Administration** | `Accounts` | `FIN-001` | `admin123` | Issue semester fee challans, post bank/online fee payments, reconcile vouchers |

---

## Run Immediately on Localhost (`Node.js`)

Open **Command Prompt / PowerShell** in the project folder and run:

```bat
node server.js
```

Then open **Google Chrome** and visit:

`http://localhost:3000`

---

## Run with XAMPP (PHP + MySQL) & MySQL Workbench

1. Copy this folder into `C:\xampp\htdocs\UMS_DB_Project`.
2. Start **Apache** and **MySQL** in the **XAMPP Control Panel**.
3. Open **MySQL Workbench** or **phpMyAdmin** (`http://localhost/phpmyadmin`) and import `database/schema_mysql.sql` (creates `ums_db` with all 20 tables, 115 user accounts, and seed data).
4. Open Chrome at `http://localhost/UMS_DB_Project/`.

---

## 20 Database Tables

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
18. `users` *(Portal credentials, role, and authority level)*
19. `user_sessions` *(Token-based authenticated sessions)*
20. `announcements` *(Campus & department circulars)*

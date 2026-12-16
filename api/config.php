<?php
// ============================================================================
// University Management System (UMS) - MySQL PDO Configuration (XAMPP)
// ============================================================================

define('DB_HOST', getenv('UMS_DB_HOST') ?: '127.0.0.1');
define('DB_PORT', getenv('UMS_DB_PORT') ?: '3306');
define('DB_NAME', getenv('UMS_DB_NAME') ?: 'ums_db');
define('DB_USER', getenv('UMS_DB_USER') ?: 'root');
define('DB_PASS', getenv('UMS_DB_PASS') ?: '');

function getDbConnection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        DB_HOST,
        DB_PORT,
        DB_NAME
    );

    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);

    return $pdo;
}

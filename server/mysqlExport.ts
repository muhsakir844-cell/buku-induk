import type { DatabaseSchema } from '../src/types';

function sqlEscape(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'object') {
    return sqlEscape(JSON.stringify(value));
  }
  const str = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\0/g, '');
  return `'${str}'`;
}

function buildInsertStatements(tableName: string, rows: Record<string, unknown>[]): string {
  if (!rows.length) return `-- Tabel \`${tableName}\`: tidak ada data.\n`;
  const cols = Object.keys(rows[0]);
  const lines = rows.map((row) => {
    const vals = cols.map((col) => sqlEscape(row[col])).join(', ');
    return `INSERT INTO \`${tableName}\` (${cols.map((c) => `\`${c}\``).join(', ')}) VALUES (${vals});`;
  });
  return lines.join('\n') + '\n';
}

const MYSQL_SCHEMA_DDL = `-- ============================================================
-- BUKU INDUK DIGITAL — SKEMA DATABASE MYSQL / MARIADB
-- Kompatibel dengan cPanel / DirectAdmin (MySQL 5.7+ / 8.0+)
-- ============================================================

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = 'NO_AUTO_VALUE_ON_ZERO';
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS \`roles\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`role_key\` VARCHAR(40) NOT NULL,
  \`role_name\` VARCHAR(80) NOT NULL,
  \`description\` TEXT,
  \`permissions\` JSON,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_roles_key\` (\`role_key\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`school_profile\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`name\` VARCHAR(160) NOT NULL,
  \`level\` VARCHAR(30) NOT NULL,
  \`npsn\` VARCHAR(30),
  \`nsm\` VARCHAR(30),
  \`status\` VARCHAR(20),
  \`address\` TEXT,
  \`village\` VARCHAR(100),
  \`district\` VARCHAR(100),
  \`city\` VARCHAR(100),
  \`province\` VARCHAR(100),
  \`postal_code\` VARCHAR(15),
  \`phone\` VARCHAR(40),
  \`email\` VARCHAR(120),
  \`website\` VARCHAR(160),
  \`principal_name\` VARCHAR(120),
  \`principal_nip\` VARCHAR(40),
  \`logo_url\` VARCHAR(255),
  \`principal_photo_url\` VARCHAR(255),
  \`letterhead_text\` TEXT,
  \`principal_signature_text\` VARCHAR(160),
  \`principal_signature_url\` VARCHAR(255),
  \`updated_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`academic_years\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`year_name\` VARCHAR(30) NOT NULL,
  \`start_date\` DATE,
  \`end_date\` DATE,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 0,
  \`is_archived\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_academic_year_name\` (\`year_name\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`semesters\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`academic_year_id\` INT UNSIGNED NOT NULL,
  \`name\` ENUM('Ganjil','Genap') NOT NULL,
  \`start_date\` DATE,
  \`end_date\` DATE,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`),
  KEY \`idx_semesters_ay\` (\`academic_year_id\`),
  CONSTRAINT \`fk_semesters_ay\` FOREIGN KEY (\`academic_year_id\`) REFERENCES \`academic_years\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`classes\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`level_name\` VARCHAR(30) NOT NULL,
  \`level_order\` INT NOT NULL DEFAULT 1,
  \`description\` VARCHAR(255),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_classes_level\` (\`level_name\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`users\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`username\` VARCHAR(60) NOT NULL,
  \`full_name\` VARCHAR(120) NOT NULL,
  \`email\` VARCHAR(120),
  \`phone\` VARCHAR(40),
  \`role_id\` INT UNSIGNED NOT NULL,
  \`role_key\` VARCHAR(40) NOT NULL,
  \`assigned_rombel_id\` INT UNSIGNED NULL,
  \`password_hash\` VARCHAR(255) NOT NULL,
  \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
  \`last_login_at\` VARCHAR(40) NULL,
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_users_username\` (\`username\`),
  KEY \`idx_users_role\` (\`role_id\`),
  CONSTRAINT \`fk_users_role\` FOREIGN KEY (\`role_id\`) REFERENCES \`roles\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`rombels\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`class_id\` INT UNSIGNED NOT NULL,
  \`academic_year_id\` INT UNSIGNED NOT NULL,
  \`rombel_name\` VARCHAR(40) NOT NULL,
  \`homeroom_teacher_id\` INT UNSIGNED NULL,
  \`homeroom_teacher_name\` VARCHAR(120),
  \`capacity\` INT NOT NULL DEFAULT 32,
  \`room_name\` VARCHAR(60),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  KEY \`idx_rombels_class\` (\`class_id\`),
  KEY \`idx_rombels_ay\` (\`academic_year_id\`),
  CONSTRAINT \`fk_rombels_class\` FOREIGN KEY (\`class_id\`) REFERENCES \`classes\` (\`id\`),
  CONSTRAINT \`fk_rombels_ay\` FOREIGN KEY (\`academic_year_id\`) REFERENCES \`academic_years\` (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`students\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`nis\` VARCHAR(30) NOT NULL,
  \`nisn\` VARCHAR(30) NOT NULL,
  \`full_name\` VARCHAR(140) NOT NULL,
  \`nickname\` VARCHAR(60),
  \`gender\` ENUM('L','P') NOT NULL,
  \`birth_place\` VARCHAR(80),
  \`birth_date\` DATE,
  \`religion\` VARCHAR(40),
  \`nationality\` VARCHAR(40),
  \`child_order\` INT DEFAULT 1,
  \`siblings_count\` INT DEFAULT 0,
  \`daily_language\` VARCHAR(60),
  \`phone\` VARCHAR(40),
  \`email\` VARCHAR(120),
  \`photo_url\` VARCHAR(255),
  \`previous_school\` VARCHAR(160),
  \`previous_certificate_no\` VARCHAR(80),
  \`previous_school_nis\` VARCHAR(40),
  \`entry_date\` DATE,
  \`entry_year\` INT,
  \`accepted_class\` VARCHAR(30),
  \`status\` VARCHAR(40) NOT NULL DEFAULT 'Aktif',
  \`current_rombel_id\` INT UNSIGNED NULL,
  \`current_academic_year_id\` INT UNSIGNED NULL,
  \`kk_number\` VARCHAR(30),
  \`nik\` VARCHAR(30),
  \`birth_certificate_no\` VARCHAR(80),
  \`kip_number\` VARCHAR(40),
  \`pkh_number\` VARCHAR(40),
  \`kks_number\` VARCHAR(40),
  \`bpjs_number\` VARCHAR(40),
  \`created_at\` VARCHAR(40),
  \`updated_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_students_nis\` (\`nis\`),
  UNIQUE KEY \`uk_students_nisn\` (\`nisn\`),
  KEY \`idx_students_rombel\` (\`current_rombel_id\`),
  KEY \`idx_students_status\` (\`status\`),
  KEY \`idx_students_name\` (\`full_name\`),
  CONSTRAINT \`fk_students_rombel\` FOREIGN KEY (\`current_rombel_id\`) REFERENCES \`rombels\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_students_ay\` FOREIGN KEY (\`current_academic_year_id\`) REFERENCES \`academic_years\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_families\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`father_name\` VARCHAR(120),
  \`father_nik\` VARCHAR(30),
  \`father_education\` VARCHAR(40),
  \`father_occupation\` VARCHAR(80),
  \`father_income\` VARCHAR(60),
  \`father_phone\` VARCHAR(40),
  \`mother_name\` VARCHAR(120),
  \`mother_nik\` VARCHAR(30),
  \`mother_education\` VARCHAR(40),
  \`mother_occupation\` VARCHAR(80),
  \`mother_income\` VARCHAR(60),
  \`mother_phone\` VARCHAR(40),
  \`guardian_name\` VARCHAR(120),
  \`guardian_relation\` VARCHAR(60),
  \`guardian_phone\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_family_student\` (\`student_id\`),
  CONSTRAINT \`fk_family_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_addresses\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`full_address\` TEXT,
  \`rt_rw\` VARCHAR(20),
  \`village\` VARCHAR(100),
  \`district\` VARCHAR(100),
  \`city\` VARCHAR(100),
  \`province\` VARCHAR(100),
  \`postal_code\` VARCHAR(15),
  \`distance_to_school\` VARCHAR(40),
  \`transportation\` VARCHAR(60),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_address_student\` (\`student_id\`),
  CONSTRAINT \`fk_address_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_documents\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`doc_type\` VARCHAR(60),
  \`doc_name\` VARCHAR(180),
  \`file_url\` VARCHAR(255),
  \`file_size\` INT UNSIGNED,
  \`uploaded_at\` VARCHAR(40),
  \`uploaded_by\` VARCHAR(100),
  PRIMARY KEY (\`id\`),
  KEY \`idx_docs_student\` (\`student_id\`),
  CONSTRAINT \`fk_docs_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_rombel_history\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`academic_year_id\` INT UNSIGNED NOT NULL,
  \`rombel_id\` INT UNSIGNED NOT NULL,
  \`class_name\` VARCHAR(30),
  \`rombel_name\` VARCHAR(40),
  \`academic_year_name\` VARCHAR(30),
  \`action_type\` VARCHAR(40),
  \`notes\` TEXT,
  \`recorded_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  KEY \`idx_history_student\` (\`student_id\`),
  CONSTRAINT \`fk_history_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`attendance_sessions\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`session_name\` VARCHAR(60) NOT NULL,
  \`start_time\` VARCHAR(10),
  \`end_time\` VARCHAR(10),
  \`is_default\` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`attendance\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`rombel_id\` INT UNSIGNED NOT NULL,
  \`academic_year_id\` INT UNSIGNED NOT NULL,
  \`semester_id\` INT UNSIGNED NOT NULL,
  \`session_id\` INT UNSIGNED NOT NULL,
  \`attendance_date\` DATE NOT NULL,
  \`status\` ENUM('Hadir','Sakit','Izin','Alpa') NOT NULL,
  \`notes\` VARCHAR(255),
  \`recorded_by\` VARCHAR(100),
  \`updated_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_attendance_unique\` (\`student_id\`, \`attendance_date\`, \`session_id\`),
  KEY \`idx_attendance_rombel_date\` (\`rombel_id\`, \`attendance_date\`),
  CONSTRAINT \`fk_attendance_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_transfers\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`transfer_type\` ENUM('Masuk','Keluar') NOT NULL,
  \`origin_school\` VARCHAR(160),
  \`destination_school\` VARCHAR(160),
  \`transfer_date\` DATE,
  \`reason\` TEXT,
  \`letter_number\` VARCHAR(80),
  \`target_class\` VARCHAR(40),
  \`document_url\` VARCHAR(255),
  \`notes\` TEXT,
  \`recorded_by\` VARCHAR(100),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  KEY \`idx_transfers_student\` (\`student_id\`),
  CONSTRAINT \`fk_transfers_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_graduation\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`academic_year_id\` INT UNSIGNED NOT NULL,
  \`graduation_year\` INT NOT NULL,
  \`last_rombel_id\` INT UNSIGNED NULL,
  \`last_rombel_name\` VARCHAR(40),
  \`certificate_no\` VARCHAR(80),
  \`skl_no\` VARCHAR(80),
  \`graduation_date\` DATE,
  \`notes\` TEXT,
  \`recorded_by\` VARCHAR(100),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_grad_student\` (\`student_id\`),
  CONSTRAINT \`fk_grad_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`alumni\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`nis\` VARCHAR(30),
  \`nisn\` VARCHAR(30),
  \`full_name\` VARCHAR(140),
  \`gender\` ENUM('L','P'),
  \`graduation_year\` INT,
  \`last_rombel_name\` VARCHAR(40),
  \`certificate_no\` VARCHAR(80),
  \`skl_no\` VARCHAR(80),
  \`phone\` VARCHAR(40),
  \`email\` VARCHAR(120),
  \`address\` TEXT,
  \`current_activity\` VARCHAR(160),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uk_alumni_student\` (\`student_id\`),
  KEY \`idx_alumni_year\` (\`graduation_year\`),
  CONSTRAINT \`fk_alumni_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`student_cards\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`student_id\` INT UNSIGNED NOT NULL,
  \`card_number\` VARCHAR(60),
  \`design_template\` VARCHAR(40),
  \`qr_payload\` VARCHAR(255),
  \`issued_date\` DATE,
  \`printed_by\` VARCHAR(100),
  PRIMARY KEY (\`id\`),
  KEY \`idx_cards_student\` (\`student_id\`),
  CONSTRAINT \`fk_cards_student\` FOREIGN KEY (\`student_id\`) REFERENCES \`students\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`activity_logs\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`user_id\` INT UNSIGNED NULL,
  \`user_name\` VARCHAR(120),
  \`user_role\` VARCHAR(40),
  \`action\` VARCHAR(60),
  \`module\` VARCHAR(60),
  \`description\` TEXT,
  \`ip_address\` VARCHAR(60),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`),
  KEY \`idx_logs_created\` (\`created_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`backup_history\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`file_name\` VARCHAR(180),
  \`backup_type\` ENUM('SQL','ZIP'),
  \`scope\` VARCHAR(60),
  \`file_size\` INT UNSIGNED,
  \`is_auto_pre_restore\` TINYINT(1) DEFAULT 0,
  \`created_by\` VARCHAR(100),
  \`created_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS \`application_settings\` (
  \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  \`session_timeout_minutes\` INT DEFAULT 60,
  \`max_upload_mb\` INT DEFAULT 5,
  \`card_orientation\` VARCHAR(20) DEFAULT 'landscape',
  \`card_per_page\` INT DEFAULT 4,
  \`card_default_template\` VARCHAR(40) DEFAULT 'navy-classic',
  \`auto_backup_enabled\` TINYINT(1) DEFAULT 0,
  \`auto_backup_schedule\` VARCHAR(40) DEFAULT 'Mingguan',
  \`maintenance_mode\` TINYINT(1) DEFAULT 0,
  \`updated_at\` VARCHAR(40),
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

export function generateMySQLDump(db: DatabaseSchema, scope: string = 'all'): string {
  const now = new Date().toISOString();
  const header = `-- Buku Induk Digital MySQL Export\n-- Dibuat pada: ${now}\n-- Cakupan: ${scope}\n\n`;
  let body = MYSQL_SCHEMA_DDL + '\n';

  const tablesMap: Record<string, (keyof DatabaseSchema)[]> = {
    all: [
      'roles',
      'school_profile',
      'academic_years',
      'semesters',
      'classes',
      'users',
      'rombels',
      'students',
      'student_families',
      'student_addresses',
      'student_documents',
      'student_rombel_history',
      'attendance_sessions',
      'attendance',
      'student_transfers',
      'student_graduation',
      'alumni',
      'student_cards',
      'activity_logs',
      'backup_history',
      'application_settings',
    ],
    siswa: ['students', 'student_families', 'student_addresses', 'student_documents', 'student_rombel_history'],
    absensi: ['attendance_sessions', 'attendance'],
    alumni: ['student_graduation', 'alumni'],
    pengguna: ['roles', 'users'],
  };

  const selectedTables = tablesMap[scope] || tablesMap.all;
  for (const table of selectedTables) {
    const rows = (db[table] || []) as unknown as Record<string, unknown>[];
    body += `-- Data untuk tabel \`${table}\`\n`;
    body += buildInsertStatements(table, rows);
    body += '\n';
  }

  body += 'SET FOREIGN_KEY_CHECKS = 1;\n';
  return header + body;
}

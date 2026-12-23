import express from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import type { Request, Response, NextFunction } from 'express';
import type {
  AttendanceStatus,
  DatabaseSchema,
  RoleKey,
  Student,
  StudentFull,
  StudentStatus,
} from './src/types';
import {
  BACKUP_DIR,
  UPLOAD_DOCS_DIR,
  UPLOAD_LOGO_DIR,
  UPLOAD_PHOTOS_DIR,
  UPLOADS_DIR,
  ensureDirectories,
  loadDatabase,
  logActivity,
  nextId,
  saveDatabase,
  toPublicUser,
} from './server/db';
import {
  ALLOWED_BACKUP_EXT,
  ALLOWED_DOC_EXT,
  ALLOWED_IMAGE_EXT,
  ALLOWED_IMAGE_MIME,
  type AuthedRequest,
  checkBruteForce,
  clearFailedLogin,
  createSession,
  destroySession,
  destroyUserSessions,
  getClientIp,
  getSession,
  hasPermission,
  hashPassword,
  recordFailedLogin,
  safeResolveInside,
  sanitizeText,
  verifyPassword,
  verifyRequestOrigin,
} from './server/security';
import { generateMySQLDump } from './server/mysqlExport';

ensureDirectories();
const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Security headers (avoid X-Frame-Options because AI Studio preview runs inside an iframe)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Origin / custom header check for state-changing API calls
app.use('/api', verifyRequestOrigin);

// Serve uploaded student photos/docs/logo safely (NOT /storage or /storage/backup!)
app.use('/uploads', express.static(UPLOADS_DIR, { dotfiles: 'deny', index: false }));

// Multer in-memory storage for safe MIME & size validation before writing to disk
const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

function getActiveYear(db: DatabaseSchema) {
  return db.academic_years.find((y) => y.is_active) || db.academic_years[db.academic_years.length - 1] || null;
}

function getActiveSemester(db: DatabaseSchema) {
  const yr = getActiveYear(db);
  return (
    db.semesters.find((s) => s.academic_year_id === yr?.id && s.is_active) ||
    db.semesters.find((s) => s.is_active) ||
    db.semesters[0] ||
    null
  );
}

function getSettings(db: DatabaseSchema) {
  return (
    db.application_settings[0] || {
      id: 1,
      session_timeout_minutes: 60,
      max_upload_mb: 5,
      card_orientation: 'landscape' as const,
      card_per_page: 4,
      card_default_template: 'navy-classic' as const,
      auto_backup_enabled: false,
      auto_backup_schedule: 'Mingguan',
      maintenance_mode: false,
      updated_at: new Date().toISOString(),
    }
  );
}

function enrichStudent(db: DatabaseSchema, st: Student): StudentFull {
  const rombel = db.rombels.find((r) => r.id === st.current_rombel_id);
  const cls = rombel ? db.classes.find((c) => c.id === rombel.class_id) : undefined;
  const ay = db.academic_years.find((y) => y.id === st.current_academic_year_id);
  return {
    ...st,
    family: db.student_families.find((f) => f.student_id === st.id) || null,
    address: db.student_addresses.find((a) => a.student_id === st.id) || null,
    documents: db.student_documents.filter((d) => d.student_id === st.id),
    rombel_history: db.student_rombel_history
      .filter((h) => h.student_id === st.id)
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)),
    rombel_name: rombel?.rombel_name || '-',
    class_name: cls?.level_name || st.accepted_class || '-',
    academic_year_name: ay?.year_name || '-',
  };
}

// Auth middleware
function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan login kembali.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const db = loadDatabase();
  const settings = getSettings(db);
  const session = getSession(token, settings.session_timeout_minutes);
  if (!session) {
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan login kembali.' });
    return;
  }
  const user = db.users.find((u) => u.id === session.userId && u.is_active);
  if (!user) {
    destroySession(token);
    res.status(401).json({ error: 'Akun pengguna tidak aktif atau tidak ditemukan.' });
    return;
  }
  req.user = toPublicUser(user);
  req.sessionToken = token;
  next();
}

function requireRole(allowed: RoleKey[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !hasPermission(req.user.role_key, allowed)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// ============================================================
// PUBLIC AUTH & FIRST-RUN SETUP
// ============================================================
app.get('/api/auth/status', (_req: Request, res: Response) => {
  const db = loadDatabase();
  const envAdminPass = Boolean(process.env.SUPER_ADMIN_PASSWORD?.trim());
  const superAdmin = db.users.find((u) => u.role_key === 'super_admin');
  const needsSetup = !envAdminPass && (!superAdmin || !superAdmin.password_hash);
  const school = db.school_profile[0];
  const activeYear = getActiveYear(db);
  const activeSemester = getActiveSemester(db);

  res.json({
    needsSetup,
    school: school
      ? {
          name: school.name,
          level: school.level,
          npsn: school.npsn,
          logo_url: school.logo_url,
          city: school.city,
          province: school.province,
        }
      : null,
    activeYear: activeYear ? { id: activeYear.id, year_name: activeYear.year_name } : null,
    activeSemester: activeSemester ? { id: activeSemester.id, name: activeSemester.name } : null,
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  const db = loadDatabase();
  const envAdminPass = Boolean(process.env.SUPER_ADMIN_PASSWORD?.trim());
  const superAdmin = db.users.find((u) => u.role_key === 'super_admin');

  if (envAdminPass || (superAdmin && superAdmin.password_hash)) {
    res.status(409).json({ error: 'Setup awal sudah dikunci. Silakan login dengan akun Super Admin.' });
    return;
  }

  const fullName = sanitizeText(req.body?.full_name, 120) || 'H. Ahmad Fauzi, S.Pd.I';
  const username = sanitizeText(req.body?.username, 60).toLowerCase() || 'superadmin';
  const password = String(req.body?.password || '');
  const schoolName = sanitizeText(req.body?.school_name, 160);
  const schoolLevel = sanitizeText(req.body?.school_level, 30);

  if (username.length < 4) {
    res.status(400).json({ error: 'Username minimal 4 karakter.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password minimal 8 karakter untuk keamanan akun.' });
    return;
  }

  const hashed = hashPassword(password);
  if (superAdmin) {
    superAdmin.username = username;
    superAdmin.full_name = fullName;
    superAdmin.password_hash = hashed;
    superAdmin.is_active = true;
    superAdmin.last_login_at = new Date().toISOString();
  }

  if (schoolName && db.school_profile[0]) {
    db.school_profile[0].name = schoolName;
    if (schoolLevel === 'MI/SD' || schoolLevel === 'MTs/SMP' || schoolLevel === 'MA/SMA/SMK') {
      db.school_profile[0].level = schoolLevel;
    }
    db.school_profile[0].updated_at = new Date().toISOString();
  }

  const ip = getClientIp(req);
  const userObj = superAdmin ? toPublicUser(superAdmin) : null;
  logActivity(db, userObj, 'Setup Awal', 'Sistem', 'Akun Super Admin berhasil diklaim dan instalasi awal dikunci.', ip);
  saveDatabase(db);

  const settings = getSettings(db);
  const token = superAdmin ? createSession(superAdmin.id, superAdmin.role_key, settings.session_timeout_minutes, ip) : '';

  res.status(201).json({
    token,
    user: userObj,
    message: 'Setup awal berhasil. Anda telah masuk sebagai Super Admin.',
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const db = loadDatabase();
  const username = sanitizeText(req.body?.username, 60).toLowerCase();
  const password = String(req.body?.password || '');
  const ip = getClientIp(req);
  const rateKey = `${ip}:${username}`;

  const bf = checkBruteForce(rateKey);
  if (!bf.allowed) {
    res.status(429).json({
      error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${Math.ceil(bf.retryAfterSec / 60)} menit.`,
    });
    return;
  }

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const user = db.users.find((u) => u.username.toLowerCase() === username);
  const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim() || '';

  let valid = false;
  if (user && user.is_active) {
    if (user.role_key === 'super_admin' && envAdminPass) {
      valid = password === envAdminPass;
    } else if (user.password_hash) {
      valid = verifyPassword(password, user.password_hash);
    }
  }

  if (!valid || !user) {
    const remaining = recordFailedLogin(rateKey);
    res.status(401).json({
      error:
        remaining > 0
          ? `Username atau password salah. Sisa percobaan: ${remaining}.`
          : 'Akun terkunci sementara selama 10 menit karena percobaan gagal berulang.',
    });
    return;
  }

  clearFailedLogin(rateKey);
  user.last_login_at = new Date().toISOString();
  const pubUser = toPublicUser(user);
  logActivity(db, pubUser, 'Login', 'Autentikasi', `${pubUser.full_name} berhasil masuk ke aplikasi.`, ip);
  saveDatabase(db);

  const settings = getSettings(db);
  const token = createSession(user.id, user.role_key, settings.session_timeout_minutes, ip);

  res.json({ token, user: pubUser });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  res.json({
    user: req.user,
    role: db.roles.find((r) => r.role_key === req.user?.role_key) || null,
    school: db.school_profile[0] || null,
    activeYear: getActiveYear(db),
    activeSemester: getActiveSemester(db),
    settings: getSettings(db),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  if (req.sessionToken) destroySession(req.sessionToken);
  logActivity(db, req.user || null, 'Logout', 'Autentikasi', `${req.user?.full_name} keluar dari aplikasi.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Logout berhasil.' });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const user = db.users.find((u) => u.id === req.user?.id);
  if (!user) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
    return;
  }
  if (!verifyPassword(currentPassword, user.password_hash)) {
    res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
    return;
  }
  user.password_hash = hashPassword(newPassword);
  logActivity(db, req.user || null, 'Ubah Password', 'Autentikasi', `${user.full_name} memperbarui password akun.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Password berhasil diperbarui.' });
});

// ============================================================
// DASHBOARD
// ============================================================
app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const assignedRombelId = req.user?.assigned_rombel_id || null;

  const scopedStudents = isWali && assignedRombelId
    ? db.students.filter((s) => s.current_rombel_id === assignedRombelId)
    : db.students;

  const activeStudents = scopedStudents.filter((s) => s.status === 'Aktif' || s.status === 'Pindahan Masuk');
  const stats = {
    total_students: scopedStudents.length,
    male: scopedStudents.filter((s) => s.gender === 'L').length,
    female: scopedStudents.filter((s) => s.gender === 'P').length,
    active: scopedStudents.filter((s) => s.status === 'Aktif').length,
    transfer_in: scopedStudents.filter((s) => s.status === 'Pindahan Masuk').length,
    transfer_out: scopedStudents.filter((s) => s.status === 'Pindahan Keluar').length,
    graduated: scopedStudents.filter((s) => s.status === 'Lulus' || s.status === 'Alumni').length,
    alumni: isWali ? 0 : db.alumni.length,
    rombels: isWali && assignedRombelId ? 1 : db.rombels.length,
  };

  // By class level chart
  const byClass = db.classes
    .sort((a, b) => a.level_order - b.level_order)
    .map((cls) => {
      const classRombelIds = db.rombels.filter((r) => r.class_id === cls.id).map((r) => r.id);
      const clsStudents = scopedStudents.filter(
        (s) => s.current_rombel_id !== null && classRombelIds.includes(s.current_rombel_id) && s.status !== 'Alumni'
      );
      return {
        name: `Kelas ${cls.level_name}`,
        Laki: clsStudents.filter((s) => s.gender === 'L').length,
        Perempuan: clsStudents.filter((s) => s.gender === 'P').length,
        Total: clsStudents.length,
      };
    });

  // Gender distribution chart
  const byGender = [
    { name: 'Laki-laki', value: stats.male },
    { name: 'Perempuan', value: stats.female },
  ];

  // Attendance trend chart (last 7 recorded dates)
  const scopedAtt = isWali && assignedRombelId
    ? db.attendance.filter((a) => a.rombel_id === assignedRombelId)
    : db.attendance;
  const dateSet = Array.from(new Set(scopedAtt.map((a) => a.attendance_date))).sort().slice(-7);
  const attendanceTrend = dateSet.map((d) => {
    const dayRows = scopedAtt.filter((a) => a.attendance_date === d);
    return {
      date: d.slice(5),
      fullDate: d,
      Hadir: dayRows.filter((a) => a.status === 'Hadir').length,
      Sakit: dayRows.filter((a) => a.status === 'Sakit').length,
      Izin: dayRows.filter((a) => a.status === 'Izin').length,
      Alpa: dayRows.filter((a) => a.status === 'Alpa').length,
    };
  });

  const attSummary = {
    hadir: scopedAtt.filter((a) => a.status === 'Hadir').length,
    sakit: scopedAtt.filter((a) => a.status === 'Sakit').length,
    izin: scopedAtt.filter((a) => a.status === 'Izin').length,
    alpa: scopedAtt.filter((a) => a.status === 'Alpa').length,
    total: scopedAtt.length,
    rate: scopedAtt.length > 0 ? Math.round((scopedAtt.filter((a) => a.status === 'Hadir').length / scopedAtt.length) * 1000) / 10 : 0,
  };

  res.json({
    stats,
    byClass,
    byGender,
    attendanceTrend,
    attSummary,
    activeStudentCount: activeStudents.length,
    activeYear: getActiveYear(db),
    activeSemester: getActiveSemester(db),
    recentLogs: db.activity_logs.slice(0, 8),
  });
});

// ============================================================
// STUDENTS CRUD, PHOTO, DOCUMENTS, IMPORT/EXPORT
// ============================================================
app.get('/api/students', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const assignedRombelId = req.user?.assigned_rombel_id || null;

  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const rombelId = req.query.rombel_id ? Number(req.query.rombel_id) : null;
  const classId = req.query.class_id ? Number(req.query.class_id) : null;
  const status = sanitizeText(req.query.status, 40);
  const entryYear = req.query.entry_year ? Number(req.query.entry_year) : null;
  const sortBy = sanitizeText(req.query.sort_by, 30) || 'full_name';
  const sortDir = req.query.sort_dir === 'desc' ? -1 : 1;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(5, Number(req.query.limit) || 15));

  let rows = db.students.map((st) => enrichStudent(db, st));

  if (isWali && assignedRombelId) {
    rows = rows.filter((r) => r.current_rombel_id === assignedRombelId);
  }
  if (q) {
    rows = rows.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.nis.toLowerCase().includes(q) ||
        r.nisn.toLowerCase().includes(q) ||
        (r.rombel_name || '').toLowerCase().includes(q) ||
        (r.family?.father_name || '').toLowerCase().includes(q)
    );
  }
  if (rombelId) rows = rows.filter((r) => r.current_rombel_id === rombelId);
  if (classId) {
    const rIds = db.rombels.filter((rm) => rm.class_id === classId).map((rm) => rm.id);
    rows = rows.filter((r) => r.current_rombel_id !== null && rIds.includes(r.current_rombel_id));
  }
  if (status && status !== 'Semua') rows = rows.filter((r) => r.status === status);
  if (entryYear) rows = rows.filter((r) => r.entry_year === entryYear);

  rows.sort((a, b) => {
    const va = String((a as unknown as Record<string, unknown>)[sortBy] || '').toLowerCase();
    const vb = String((b as unknown as Record<string, unknown>)[sortBy] || '').toLowerCase();
    return va.localeCompare(vb, 'id') * sortDir;
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const items = rows.slice((safePage - 1) * limit, safePage * limit);

  res.json({
    items,
    total,
    page: safePage,
    limit,
    totalPages,
  });
});

app.get('/api/students/export/excel', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const rombelId = req.query.rombel_id ? Number(req.query.rombel_id) : null;
  const status = sanitizeText(req.query.status, 40);
  const academicYearId = req.query.academic_year_id ? Number(req.query.academic_year_id) : null;

  let list = db.students.map((st) => enrichStudent(db, st));
  if (isWali && req.user?.assigned_rombel_id) {
    list = list.filter((s) => s.current_rombel_id === req.user?.assigned_rombel_id);
  }
  if (rombelId) list = list.filter((s) => s.current_rombel_id === rombelId);
  if (status && status !== 'Semua') list = list.filter((s) => s.status === status);
  if (academicYearId) list = list.filter((s) => s.current_academic_year_id === academicYearId);

  const exportRows = list.map((s, idx) => ({
    No: idx + 1,
    NIS: s.nis,
    NISN: s.nisn,
    'Nama Lengkap': s.full_name,
    'Nama Panggilan': s.nickname,
    'Jenis Kelamin': s.gender,
    'Tempat Lahir': s.birth_place,
    'Tanggal Lahir': s.birth_date,
    Agama: s.religion,
    Kewarganegaraan: s.nationality,
    'Anak Ke': s.child_order,
    'Jumlah Saudara': s.siblings_count,
    'Bahasa Sehari-hari': s.daily_language,
    'No HP Siswa': s.phone,
    'Email Siswa': s.email,
    Rombel: s.rombel_name || '-',
    'Tahun Ajaran': s.academic_year_name || '-',
    Status: s.status,
    'Asal Sekolah': s.previous_school,
    'Tahun Masuk': s.entry_year,
    'Tanggal Masuk': s.entry_date,
    'No KK': s.kk_number,
    NIK: s.nik,
    'No Akta Lahir': s.birth_certificate_no,
    'No KIP': s.kip_number,
    'No PKH': s.pkh_number,
    'No KKS': s.kks_number,
    'No BPJS/KIS': s.bpjs_number,
    'Nama Ayah': s.family?.father_name || '',
    'NIK Ayah': s.family?.father_nik || '',
    'Pekerjaan Ayah': s.family?.father_occupation || '',
    'No HP Ayah': s.family?.father_phone || '',
    'Nama Ibu': s.family?.mother_name || '',
    'NIK Ibu': s.family?.mother_nik || '',
    'Pekerjaan Ibu': s.family?.mother_occupation || '',
    'No HP Ibu': s.family?.mother_phone || '',
    'Nama Wali': s.family?.guardian_name || '',
    'Alamat Lengkap': s.address?.full_address || '',
    'RT/RW': s.address?.rt_rw || '',
    'Desa/Kelurahan': s.address?.village || '',
    Kecamatan: s.address?.district || '',
    'Kabupaten/Kota': s.address?.city || '',
    Provinsi: s.address?.province || '',
    'Kode Pos': s.address?.postal_code || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(exportRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  logActivity(db, req.user || null, 'Export Excel', 'Siswa', `Mengekspor ${exportRows.length} data siswa ke file Excel.`, getClientIp(req));
  saveDatabase(db);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="data-siswa-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  res.send(buf);
});

app.get('/api/students/import/template', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (_req: AuthedRequest, res: Response) => {
  const sample = [
    {
      NIS: '202501099',
      NISN: '0139990001',
      'Nama Lengkap': 'Contoh Siswa Baru',
      'Nama Panggilan': 'Contoh',
      'Jenis Kelamin (L/P)': 'L',
      'Tempat Lahir': 'Bogor',
      'Tanggal Lahir (YYYY-MM-DD)': '2013-05-15',
      Agama: 'Islam',
      'Rombel (Contoh: VII-A)': 'VII-A',
      'Asal Sekolah': 'MI Contoh Nusantara',
      'Tahun Masuk': 2025,
      'Tanggal Masuk (YYYY-MM-DD)': '2025-07-15',
      'NIK Siswa': '3201011505130001',
      'No KK': '3201011505130099',
      'No HP Siswa': '081234567899',
      'Nama Ayah': 'Ahmad Contoh',
      'Pekerjaan Ayah': 'Wiraswasta',
      'No HP Ayah': '081234567801',
      'Nama Ibu': 'Siti Contoh',
      'Pekerjaan Ibu': 'Ibu Rumah Tangga',
      'Alamat Lengkap': 'Jl. Pendidikan No. 12',
      'Desa/Kelurahan': 'Sukamaju',
      Kecamatan: 'Cibinong',
      'Kabupaten/Kota': 'Kabupaten Bogor',
      Provinsi: 'Jawa Barat',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sample);
  XLSX.utils.book_append_sheet(wb, ws, 'Template Import');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-siswa-buku-induk.xlsx"');
  res.send(buf);
});

app.post('/api/students/import/validate', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), uploadMemory.single('file'), (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Silakan unggah file Excel (.xlsx / .xls / .csv).' });
    return;
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
    res.status(400).json({ error: 'Format file tidak didukung. Gunakan .xlsx, .xls, atau .csv.' });
    return;
  }
  const db = loadDatabase();
  const existingNis = new Set(db.students.map((s) => s.nis.trim()));
  const existingNisn = new Set(db.students.map((s) => s.nisn.trim()));
  const seenNis = new Set<string>();
  const seenNisn = new Set<string>();

  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheet = wb.SheetNames[0];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });

    const preview = rawRows.map((row, idx) => {
      const rowNum = idx + 2;
      const nis = sanitizeText(row['NIS'], 30);
      const nisn = sanitizeText(row['NISN'], 30);
      const fullName = sanitizeText(row['Nama Lengkap'], 140);
      const genderRaw = sanitizeText(row['Jenis Kelamin (L/P)'] ?? row['Jenis Kelamin'], 5).toUpperCase();
      const rombelLabel = sanitizeText(row['Rombel (Contoh: VII-A)'] ?? row['Rombel'], 40);
      const matchedRombel = db.rombels.find((r) => r.rombel_name.toLowerCase() === rombelLabel.toLowerCase());

      const errors: string[] = [];
      if (!nis) errors.push('NIS kosong');
      if (!nisn) errors.push('NISN kosong');
      if (!fullName) errors.push('Nama Lengkap kosong');
      if (genderRaw !== 'L' && genderRaw !== 'P') errors.push('Jenis kelamin harus L atau P');
      if (nis && (existingNis.has(nis) || seenNis.has(nis))) errors.push(`NIS duplikat (${nis})`);
      if (nisn && (existingNisn.has(nisn) || seenNisn.has(nisn))) errors.push(`NISN duplikat (${nisn})`);

      if (nis) seenNis.add(nis);
      if (nisn) seenNisn.add(nisn);

      return {
        rowNum,
        valid: errors.length === 0,
        errors,
        data: {
          nis,
          nisn,
          full_name: fullName,
          nickname: sanitizeText(row['Nama Panggilan'], 60) || fullName.split(' ')[0] || '',
          gender: genderRaw === 'P' ? 'P' : 'L',
          birth_place: sanitizeText(row['Tempat Lahir'], 80),
          birth_date: sanitizeText(row['Tanggal Lahir (YYYY-MM-DD)'] ?? row['Tanggal Lahir'], 20),
          religion: sanitizeText(row['Agama'], 40) || 'Islam',
          rombel_name: rombelLabel,
          rombel_id: matchedRombel?.id || db.rombels[0]?.id || null,
          previous_school: sanitizeText(row['Asal Sekolah'], 160),
          entry_year: Number(row['Tahun Masuk']) || new Date().getFullYear(),
          entry_date: sanitizeText(row['Tanggal Masuk (YYYY-MM-DD)'] ?? row['Tanggal Masuk'], 20) || new Date().toISOString().slice(0, 10),
          nik: sanitizeText(row['NIK Siswa'] ?? row['NIK'], 30),
          kk_number: sanitizeText(row['No KK'], 30),
          phone: sanitizeText(row['No HP Siswa'] ?? row['No HP'], 40),
          father_name: sanitizeText(row['Nama Ayah'], 120),
          father_occupation: sanitizeText(row['Pekerjaan Ayah'], 80),
          father_phone: sanitizeText(row['No HP Ayah'], 40),
          mother_name: sanitizeText(row['Nama Ibu'], 120),
          mother_occupation: sanitizeText(row['Pekerjaan Ibu'], 80),
          full_address: sanitizeText(row['Alamat Lengkap'], 255),
          village: sanitizeText(row['Desa/Kelurahan'], 100),
          district: sanitizeText(row['Kecamatan'], 100),
          city: sanitizeText(row['Kabupaten/Kota'], 100),
          province: sanitizeText(row['Provinsi'], 100),
        },
      };
    });

    res.json({
      total: preview.length,
      validCount: preview.filter((p) => p.valid).length,
      invalidCount: preview.filter((p) => !p.valid).length,
      rows: preview,
    });
  } catch {
    res.status(400).json({ error: 'File Excel tidak dapat dibaca. Pastikan format file valid.' });
  }
});

app.post('/api/students/import/commit', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const activeYear = getActiveYear(db);
  const now = new Date().toISOString();

  let successCount = 0;
  let failedCount = 0;
  const existingNis = new Set(db.students.map((s) => s.nis));
  const existingNisn = new Set(db.students.map((s) => s.nisn));

  for (const item of rows) {
    const d = item?.data || item;
    const nis = sanitizeText(d?.nis, 30);
    const nisn = sanitizeText(d?.nisn, 30);
    const fullName = sanitizeText(d?.full_name, 140);
    if (!nis || !nisn || !fullName || existingNis.has(nis) || existingNisn.has(nisn)) {
      failedCount++;
      continue;
    }

    const id = nextId(db.students);
    const gender: 'L' | 'P' = d?.gender === 'P' ? 'P' : 'L';
    const rombelId = Number(d?.rombel_id) || db.rombels[0]?.id || null;
    const rombel = db.rombels.find((r) => r.id === rombelId);
    const cls = rombel ? db.classes.find((c) => c.id === rombel.class_id) : undefined;

    db.students.push({
      id,
      nis,
      nisn,
      full_name: fullName,
      nickname: sanitizeText(d?.nickname, 60) || fullName.split(' ')[0],
      gender,
      birth_place: sanitizeText(d?.birth_place, 80),
      birth_date: sanitizeText(d?.birth_date, 20),
      religion: sanitizeText(d?.religion, 40) || 'Islam',
      nationality: 'Indonesia',
      child_order: 1,
      siblings_count: 1,
      daily_language: 'Bahasa Indonesia',
      phone: sanitizeText(d?.phone, 40),
      email: '',
      photo_url: gender === 'L' ? '/src/assets/images/student_photo_male_1798000091156.jpg' : '/src/assets/images/student_photo_female_1798000092716.jpg',
      previous_school: sanitizeText(d?.previous_school, 160),
      previous_certificate_no: '',
      previous_school_nis: '',
      entry_date: sanitizeText(d?.entry_date, 20) || now.slice(0, 10),
      entry_year: Number(d?.entry_year) || new Date().getFullYear(),
      accepted_class: cls?.level_name || 'VII',
      status: 'Aktif',
      current_rombel_id: rombelId,
      current_academic_year_id: activeYear?.id || null,
      kk_number: sanitizeText(d?.kk_number, 30),
      nik: sanitizeText(d?.nik, 30),
      birth_certificate_no: '',
      kip_number: '',
      pkh_number: '',
      kks_number: '',
      bpjs_number: '',
      created_at: now,
      updated_at: now,
    });

    db.student_families.push({
      id: nextId(db.student_families),
      student_id: id,
      father_name: sanitizeText(d?.father_name, 120),
      father_nik: '',
      father_education: '',
      father_occupation: sanitizeText(d?.father_occupation, 80),
      father_income: '',
      father_phone: sanitizeText(d?.father_phone, 40),
      mother_name: sanitizeText(d?.mother_name, 120),
      mother_nik: '',
      mother_education: '',
      mother_occupation: sanitizeText(d?.mother_occupation, 80),
      mother_income: '',
      mother_phone: '',
      guardian_name: '',
      guardian_relation: '',
      guardian_phone: '',
    });

    db.student_addresses.push({
      id: nextId(db.student_addresses),
      student_id: id,
      full_address: sanitizeText(d?.full_address, 255),
      rt_rw: '',
      village: sanitizeText(d?.village, 100),
      district: sanitizeText(d?.district, 100),
      city: sanitizeText(d?.city, 100),
      province: sanitizeText(d?.province, 100),
      postal_code: '',
      distance_to_school: '',
      transportation: '',
    });

    if (rombel && activeYear) {
      db.student_rombel_history.push({
        id: nextId(db.student_rombel_history),
        student_id: id,
        academic_year_id: activeYear.id,
        rombel_id: rombel.id,
        class_name: cls?.level_name || 'VII',
        rombel_name: rombel.rombel_name,
        academic_year_name: activeYear.year_name,
        action_type: 'Masuk Awal',
        notes: 'Import massal Excel',
        recorded_at: now,
      });
    }

    existingNis.add(nis);
    existingNisn.add(nisn);
    successCount++;
  }

  logActivity(db, req.user || null, 'Import Excel', 'Siswa', `Berhasil mengimport ${successCount} siswa (${failedCount} gagal/dilewati).`, getClientIp(req));
  saveDatabase(db);

  res.json({ successCount, failedCount });
});

app.get('/api/students/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const st = db.students.find((s) => s.id === id);
  if (!st) {
    res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
    return;
  }
  if (req.user?.role_key === 'wali_kelas' && st.current_rombel_id !== req.user.assigned_rombel_id) {
    res.status(403).json({ error: 'Anda hanya dapat mengakses siswa pada rombel binaan.' });
    return;
  }
  res.json(enrichStudent(db, st));
});

app.post('/api/students', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const b = req.body || {};
  const nis = sanitizeText(b.nis, 30);
  const nisn = sanitizeText(b.nisn, 30);
  const full_name = sanitizeText(b.full_name, 140);

  if (!nis || !nisn || !full_name) {
    res.status(400).json({ error: 'NIS, NISN, dan Nama Lengkap wajib diisi.' });
    return;
  }
  if (db.students.some((s) => s.nis === nis)) {
    res.status(409).json({ error: `NIS ${nis} sudah terdaftar.` });
    return;
  }
  if (db.students.some((s) => s.nisn === nisn)) {
    res.status(409).json({ error: `NISN ${nisn} sudah terdaftar.` });
    return;
  }

  const now = new Date().toISOString();
  const id = nextId(db.students);
  const gender: 'L' | 'P' = b.gender === 'P' ? 'P' : 'L';
  const activeYear = getActiveYear(db);
  const rombelId = b.current_rombel_id ? Number(b.current_rombel_id) : null;
  const rombel = rombelId ? db.rombels.find((r) => r.id === rombelId) : undefined;
  const cls = rombel ? db.classes.find((c) => c.id === rombel.class_id) : undefined;

  const student: Student = {
    id,
    nis,
    nisn,
    full_name,
    nickname: sanitizeText(b.nickname, 60) || full_name.split(' ')[0],
    gender,
    birth_place: sanitizeText(b.birth_place, 80),
    birth_date: sanitizeText(b.birth_date, 20),
    religion: sanitizeText(b.religion, 40) || 'Islam',
    nationality: sanitizeText(b.nationality, 40) || 'Indonesia',
    child_order: Number(b.child_order) || 1,
    siblings_count: Number(b.siblings_count) || 0,
    daily_language: sanitizeText(b.daily_language, 60) || 'Bahasa Indonesia',
    phone: sanitizeText(b.phone, 40),
    email: sanitizeText(b.email, 120),
    photo_url:
      sanitizeText(b.photo_url, 255) ||
      (gender === 'L' ? '/src/assets/images/student_photo_male_1798000091156.jpg' : '/src/assets/images/student_photo_female_1798000092716.jpg'),
    previous_school: sanitizeText(b.previous_school, 160),
    previous_certificate_no: sanitizeText(b.previous_certificate_no, 80),
    previous_school_nis: sanitizeText(b.previous_school_nis, 40),
    entry_date: sanitizeText(b.entry_date, 20) || now.slice(0, 10),
    entry_year: Number(b.entry_year) || new Date().getFullYear(),
    accepted_class: sanitizeText(b.accepted_class, 30) || cls?.level_name || 'VII',
    status: (sanitizeText(b.status, 40) as StudentStatus) || 'Aktif',
    current_rombel_id: rombelId,
    current_academic_year_id: b.current_academic_year_id ? Number(b.current_academic_year_id) : activeYear?.id || null,
    kk_number: sanitizeText(b.kk_number, 30),
    nik: sanitizeText(b.nik, 30),
    birth_certificate_no: sanitizeText(b.birth_certificate_no, 80),
    kip_number: sanitizeText(b.kip_number, 40),
    pkh_number: sanitizeText(b.pkh_number, 40),
    kks_number: sanitizeText(b.kks_number, 40),
    bpjs_number: sanitizeText(b.bpjs_number, 40),
    created_at: now,
    updated_at: now,
  };
  db.students.push(student);

  const fam = b.family || {};
  db.student_families.push({
    id: nextId(db.student_families),
    student_id: id,
    father_name: sanitizeText(fam.father_name, 120),
    father_nik: sanitizeText(fam.father_nik, 30),
    father_education: sanitizeText(fam.father_education, 40),
    father_occupation: sanitizeText(fam.father_occupation, 80),
    father_income: sanitizeText(fam.father_income, 60),
    father_phone: sanitizeText(fam.father_phone, 40),
    mother_name: sanitizeText(fam.mother_name, 120),
    mother_nik: sanitizeText(fam.mother_nik, 30),
    mother_education: sanitizeText(fam.mother_education, 40),
    mother_occupation: sanitizeText(fam.mother_occupation, 80),
    mother_income: sanitizeText(fam.mother_income, 60),
    mother_phone: sanitizeText(fam.mother_phone, 40),
    guardian_name: sanitizeText(fam.guardian_name, 120),
    guardian_relation: sanitizeText(fam.guardian_relation, 60),
    guardian_phone: sanitizeText(fam.guardian_phone, 40),
  });

  const addr = b.address || {};
  db.student_addresses.push({
    id: nextId(db.student_addresses),
    student_id: id,
    full_address: sanitizeText(addr.full_address, 300),
    rt_rw: sanitizeText(addr.rt_rw, 20),
    village: sanitizeText(addr.village, 100),
    district: sanitizeText(addr.district, 100),
    city: sanitizeText(addr.city, 100),
    province: sanitizeText(addr.province, 100),
    postal_code: sanitizeText(addr.postal_code, 15),
    distance_to_school: sanitizeText(addr.distance_to_school, 40),
    transportation: sanitizeText(addr.transportation, 60),
  });

  if (rombel && activeYear) {
    db.student_rombel_history.push({
      id: nextId(db.student_rombel_history),
      student_id: id,
      academic_year_id: activeYear.id,
      rombel_id: rombel.id,
      class_name: cls?.level_name || 'VII',
      rombel_name: rombel.rombel_name,
      academic_year_name: activeYear.year_name,
      action_type: student.status === 'Pindahan Masuk' ? 'Pindahan Masuk' : 'Masuk Awal',
      notes: 'Pendaftaran peserta didik baru',
      recorded_at: now,
    });
  }

  logActivity(db, req.user || null, 'Tambah Siswa', 'Siswa', `Menambahkan data siswa ${full_name} (NIS: ${nis}).`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(enrichStudent(db, student));
});

app.put('/api/students/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const st = db.students.find((s) => s.id === id);
  if (!st) {
    res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
    return;
  }
  const b = req.body || {};
  const newNis = sanitizeText(b.nis ?? st.nis, 30);
  const newNisn = sanitizeText(b.nisn ?? st.nisn, 30);

  if (db.students.some((s) => s.id !== id && s.nis === newNis)) {
    res.status(409).json({ error: `NIS ${newNis} sudah digunakan siswa lain.` });
    return;
  }
  if (db.students.some((s) => s.id !== id && s.nisn === newNisn)) {
    res.status(409).json({ error: `NISN ${newNisn} sudah digunakan siswa lain.` });
    return;
  }

  const prevRombelId = st.current_rombel_id;
  const newRombelId = b.current_rombel_id !== undefined ? (b.current_rombel_id ? Number(b.current_rombel_id) : null) : st.current_rombel_id;

  Object.assign(st, {
    nis: newNis,
    nisn: newNisn,
    full_name: sanitizeText(b.full_name ?? st.full_name, 140),
    nickname: sanitizeText(b.nickname ?? st.nickname, 60),
    gender: b.gender === 'P' ? 'P' : b.gender === 'L' ? 'L' : st.gender,
    birth_place: sanitizeText(b.birth_place ?? st.birth_place, 80),
    birth_date: sanitizeText(b.birth_date ?? st.birth_date, 20),
    religion: sanitizeText(b.religion ?? st.religion, 40),
    nationality: sanitizeText(b.nationality ?? st.nationality, 40),
    child_order: Number(b.child_order ?? st.child_order) || 1,
    siblings_count: Number(b.siblings_count ?? st.siblings_count) || 0,
    daily_language: sanitizeText(b.daily_language ?? st.daily_language, 60),
    phone: sanitizeText(b.phone ?? st.phone, 40),
    email: sanitizeText(b.email ?? st.email, 120),
    previous_school: sanitizeText(b.previous_school ?? st.previous_school, 160),
    previous_certificate_no: sanitizeText(b.previous_certificate_no ?? st.previous_certificate_no, 80),
    previous_school_nis: sanitizeText(b.previous_school_nis ?? st.previous_school_nis, 40),
    entry_date: sanitizeText(b.entry_date ?? st.entry_date, 20),
    entry_year: Number(b.entry_year ?? st.entry_year),
    accepted_class: sanitizeText(b.accepted_class ?? st.accepted_class, 30),
    status: (sanitizeText(b.status ?? st.status, 40) as StudentStatus) || st.status,
    current_rombel_id: newRombelId,
    kk_number: sanitizeText(b.kk_number ?? st.kk_number, 30),
    nik: sanitizeText(b.nik ?? st.nik, 30),
    birth_certificate_no: sanitizeText(b.birth_certificate_no ?? st.birth_certificate_no, 80),
    kip_number: sanitizeText(b.kip_number ?? st.kip_number, 40),
    pkh_number: sanitizeText(b.pkh_number ?? st.pkh_number, 40),
    kks_number: sanitizeText(b.kks_number ?? st.kks_number, 40),
    bpjs_number: sanitizeText(b.bpjs_number ?? st.bpjs_number, 40),
    updated_at: new Date().toISOString(),
  });

  if (b.family) {
    let fam = db.student_families.find((f) => f.student_id === id);
    if (!fam) {
      fam = {
        id: nextId(db.student_families),
        student_id: id,
        father_name: '', father_nik: '', father_education: '', father_occupation: '', father_income: '', father_phone: '',
        mother_name: '', mother_nik: '', mother_education: '', mother_occupation: '', mother_income: '', mother_phone: '',
        guardian_name: '', guardian_relation: '', guardian_phone: '',
      };
      db.student_families.push(fam);
    }
    const fb = b.family;
    Object.assign(fam, {
      father_name: sanitizeText(fb.father_name ?? fam.father_name, 120),
      father_nik: sanitizeText(fb.father_nik ?? fam.father_nik, 30),
      father_education: sanitizeText(fb.father_education ?? fam.father_education, 40),
      father_occupation: sanitizeText(fb.father_occupation ?? fam.father_occupation, 80),
      father_income: sanitizeText(fb.father_income ?? fam.father_income, 60),
      father_phone: sanitizeText(fb.father_phone ?? fam.father_phone, 40),
      mother_name: sanitizeText(fb.mother_name ?? fam.mother_name, 120),
      mother_nik: sanitizeText(fb.mother_nik ?? fam.mother_nik, 30),
      mother_education: sanitizeText(fb.mother_education ?? fam.mother_education, 40),
      mother_occupation: sanitizeText(fb.mother_occupation ?? fam.mother_occupation, 80),
      mother_income: sanitizeText(fb.mother_income ?? fam.mother_income, 60),
      mother_phone: sanitizeText(fb.mother_phone ?? fam.mother_phone, 40),
      guardian_name: sanitizeText(fb.guardian_name ?? fam.guardian_name, 120),
      guardian_relation: sanitizeText(fb.guardian_relation ?? fam.guardian_relation, 60),
      guardian_phone: sanitizeText(fb.guardian_phone ?? fam.guardian_phone, 40),
    });
  }

  if (b.address) {
    let addr = db.student_addresses.find((a) => a.student_id === id);
    if (!addr) {
      addr = {
        id: nextId(db.student_addresses),
        student_id: id,
        full_address: '', rt_rw: '', village: '', district: '', city: '', province: '', postal_code: '', distance_to_school: '', transportation: '',
      };
      db.student_addresses.push(addr);
    }
    const ab = b.address;
    Object.assign(addr, {
      full_address: sanitizeText(ab.full_address ?? addr.full_address, 300),
      rt_rw: sanitizeText(ab.rt_rw ?? addr.rt_rw, 20),
      village: sanitizeText(ab.village ?? addr.village, 100),
      district: sanitizeText(ab.district ?? addr.district, 100),
      city: sanitizeText(ab.city ?? addr.city, 100),
      province: sanitizeText(ab.province ?? addr.province, 100),
      postal_code: sanitizeText(ab.postal_code ?? addr.postal_code, 15),
      distance_to_school: sanitizeText(ab.distance_to_school ?? addr.distance_to_school, 40),
      transportation: sanitizeText(ab.transportation ?? addr.transportation, 60),
    });
  }

  if (prevRombelId !== newRombelId && newRombelId) {
    const r = db.rombels.find((rm) => rm.id === newRombelId);
    const cls = r ? db.classes.find((c) => c.id === r.class_id) : undefined;
    const ay = getActiveYear(db);
    if (r && ay) {
      db.student_rombel_history.push({
        id: nextId(db.student_rombel_history),
        student_id: id,
        academic_year_id: ay.id,
        rombel_id: r.id,
        class_name: cls?.level_name || '-',
        rombel_name: r.rombel_name,
        academic_year_name: ay.year_name,
        action_type: 'Pindah Rombel',
        notes: 'Perubahan rombel melalui profil siswa',
        recorded_at: new Date().toISOString(),
      });
    }
  }

  logActivity(db, req.user || null, 'Edit Siswa', 'Siswa', `Memperbarui data siswa ${st.full_name} (NIS: ${st.nis}).`, getClientIp(req));
  saveDatabase(db);
  res.json(enrichStudent(db, st));
});

app.delete('/api/students/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
    return;
  }
  const [removed] = db.students.splice(idx, 1);
  db.student_families = db.student_families.filter((f) => f.student_id !== id);
  db.student_addresses = db.student_addresses.filter((a) => a.student_id !== id);
  db.student_documents = db.student_documents.filter((d) => d.student_id !== id);
  db.student_rombel_history = db.student_rombel_history.filter((h) => h.student_id !== id);
  db.attendance = db.attendance.filter((a) => a.student_id !== id);
  db.student_transfers = db.student_transfers.filter((t) => t.student_id !== id);
  db.student_cards = db.student_cards.filter((c) => c.student_id !== id);

  logActivity(db, req.user || null, 'Hapus Siswa', 'Siswa', `Menghapus data siswa ${removed.full_name} (NIS: ${removed.nis}).`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Data siswa berhasil dihapus.' });
});

app.post('/api/students/:id/photo', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), uploadMemory.single('photo'), (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'File foto tidak ditemukan.' });
    return;
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!ALLOWED_IMAGE_EXT.has(ext) || !ALLOWED_IMAGE_MIME.has(req.file.mimetype)) {
    res.status(400).json({ error: 'Foto harus berformat JPG, PNG, atau WEBP.' });
    return;
  }
  const db = loadDatabase();
  const maxBytes = getSettings(db).max_upload_mb * 1024 * 1024;
  if (req.file.size > maxBytes) {
    res.status(400).json({ error: `Ukuran foto maksimal ${getSettings(db).max_upload_mb} MB.` });
    return;
  }
  const id = Number(req.params.id);
  const st = db.students.find((s) => s.id === id);
  if (!st) {
    res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    return;
  }
  const safeName = `siswa-${id}-${Date.now()}${ext}`;
  const target = safeResolveInside(UPLOAD_PHOTOS_DIR, safeName);
  if (!target) {
    res.status(400).json({ error: 'Nama file tidak valid.' });
    return;
  }
  fs.writeFileSync(target, req.file.buffer);
  st.photo_url = `/uploads/foto-siswa/${safeName}`;
  st.updated_at = new Date().toISOString();
  logActivity(db, req.user || null, 'Upload Foto', 'Siswa', `Memperbarui pasfoto siswa ${st.full_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ photo_url: st.photo_url });
});

app.post('/api/students/:id/documents', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), uploadMemory.single('file'), (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'File dokumen tidak ditemukan.' });
    return;
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!ALLOWED_DOC_EXT.has(ext)) {
    res.status(400).json({ error: 'Format dokumen tidak didukung (PDF, JPG, PNG, WEBP, DOC, DOCX).' });
    return;
  }
  const db = loadDatabase();
  const id = Number(req.params.id);
  const st = db.students.find((s) => s.id === id);
  if (!st) {
    res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    return;
  }
  const safeName = `doc-${id}-${Date.now()}${ext}`;
  const target = safeResolveInside(UPLOAD_DOCS_DIR, safeName);
  if (!target) {
    res.status(400).json({ error: 'Nama file tidak valid.' });
    return;
  }
  fs.writeFileSync(target, req.file.buffer);
  const doc = {
    id: nextId(db.student_documents),
    student_id: id,
    doc_type: sanitizeText(req.body?.doc_type, 60) || 'Dokumen Pendukung',
    doc_name: sanitizeText(req.body?.doc_name, 160) || req.file.originalname,
    file_url: `/uploads/dokumen-siswa/${safeName}`,
    file_size: req.file.size,
    uploaded_at: new Date().toISOString(),
    uploaded_by: req.user?.full_name || 'Sistem',
  };
  db.student_documents.push(doc);
  logActivity(db, req.user || null, 'Upload Dokumen', 'Siswa', `Mengunggah dokumen "${doc.doc_name}" untuk ${st.full_name}.`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(doc);
});

app.delete('/api/students/:id/documents/:docId', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const docId = Number(req.params.docId);
  const idx = db.student_documents.findIndex((d) => d.id === docId && d.student_id === Number(req.params.id));
  if (idx === -1) {
    res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
    return;
  }
  const [doc] = db.student_documents.splice(idx, 1);
  const filePath = safeResolveInside(UPLOAD_DOCS_DIR, path.basename(doc.file_url));
  if (filePath && fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
  }
  logActivity(db, req.user || null, 'Hapus Dokumen', 'Siswa', `Menghapus dokumen "${doc.doc_name}".`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Dokumen dihapus.' });
});

// ============================================================
// ACADEMIC YEARS & SEMESTERS
// ============================================================
app.get('/api/academic-years', requireAuth, (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const years = db.academic_years
    .slice()
    .sort((a, b) => b.year_name.localeCompare(a.year_name))
    .map((y) => ({
      ...y,
      semesters: db.semesters.filter((s) => s.academic_year_id === y.id),
      rombel_count: db.rombels.filter((r) => r.academic_year_id === y.id).length,
      student_count: db.students.filter((s) => s.current_academic_year_id === y.id).length,
      history_count: db.student_rombel_history.filter((h) => h.academic_year_id === y.id).length,
    }));
  res.json(years);
});

app.post('/api/academic-years', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const year_name = sanitizeText(req.body?.year_name, 30);
  const start_date = sanitizeText(req.body?.start_date, 20);
  const end_date = sanitizeText(req.body?.end_date, 20);
  if (!year_name) {
    res.status(400).json({ error: 'Nama tahun ajaran wajib diisi (mis. 2026/2027).' });
    return;
  }
  if (db.academic_years.some((y) => y.year_name === year_name)) {
    res.status(409).json({ error: 'Tahun ajaran sudah terdaftar.' });
    return;
  }
  const id = nextId(db.academic_years);
  const newYear = {
    id,
    year_name,
    start_date,
    end_date,
    is_active: false,
    is_archived: false,
    created_at: new Date().toISOString(),
  };
  db.academic_years.push(newYear);
  // Create Ganjil & Genap semesters automatically
  db.semesters.push(
    { id: nextId(db.semesters), academic_year_id: id, name: 'Ganjil', start_date, end_date, is_active: false },
    { id: nextId(db.semesters) + 1, academic_year_id: id, name: 'Genap', start_date, end_date, is_active: false }
  );
  logActivity(db, req.user || null, 'Tambah Tahun Ajaran', 'Tahun Ajaran', `Menambahkan tahun ajaran ${year_name}.`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(newYear);
});

app.put('/api/academic-years/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const yr = db.academic_years.find((y) => y.id === id);
  if (!yr) {
    res.status(404).json({ error: 'Tahun ajaran tidak ditemukan.' });
    return;
  }
  yr.year_name = sanitizeText(req.body?.year_name ?? yr.year_name, 30);
  yr.start_date = sanitizeText(req.body?.start_date ?? yr.start_date, 20);
  yr.end_date = sanitizeText(req.body?.end_date ?? yr.end_date, 20);
  if (typeof req.body?.is_archived === 'boolean') yr.is_archived = req.body.is_archived;

  logActivity(db, req.user || null, 'Edit Tahun Ajaran', 'Tahun Ajaran', `Memperbarui tahun ajaran ${yr.year_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json(yr);
});

app.post('/api/academic-years/:id/activate', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const semName = req.body?.semester === 'Genap' ? 'Genap' : 'Ganjil';
  const yr = db.academic_years.find((y) => y.id === id);
  if (!yr) {
    res.status(404).json({ error: 'Tahun ajaran tidak ditemukan.' });
    return;
  }
  db.academic_years.forEach((y) => {
    y.is_active = y.id === id;
    if (y.id === id) y.is_archived = false;
  });
  db.semesters.forEach((s) => {
    s.is_active = s.academic_year_id === id && s.name === semName;
  });
  logActivity(db, req.user || null, 'Aktifkan Tahun Ajaran', 'Tahun Ajaran', `Mengaktifkan tahun ajaran ${yr.year_name} semester ${semName}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: `Tahun ajaran ${yr.year_name} (${semName}) diaktifkan.` });
});

app.delete('/api/academic-years/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const yr = db.academic_years.find((y) => y.id === id);
  if (!yr) {
    res.status(404).json({ error: 'Tahun ajaran tidak ditemukan.' });
    return;
  }
  if (yr.is_active) {
    res.status(400).json({ error: 'Tidak dapat menghapus tahun ajaran yang sedang aktif.' });
    return;
  }
  const used =
    db.rombels.some((r) => r.academic_year_id === id) ||
    db.student_rombel_history.some((h) => h.academic_year_id === id);
  if (used) {
    res.status(400).json({ error: 'Tahun ajaran sudah memiliki riwayat rombel/siswa dan tidak dapat dihapus. Gunakan opsi arsip.' });
    return;
  }
  db.academic_years = db.academic_years.filter((y) => y.id !== id);
  db.semesters = db.semesters.filter((s) => s.academic_year_id !== id);
  logActivity(db, req.user || null, 'Hapus Tahun Ajaran', 'Tahun Ajaran', `Menghapus tahun ajaran ${yr.year_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Tahun ajaran dihapus.' });
});

// ============================================================
// CLASSES & ROMBELS
// ============================================================
app.get('/api/meta/classes-rombels', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const assigned = req.user?.assigned_rombel_id || null;

  const rombels = db.rombels
    .filter((r) => (!isWali || !assigned ? true : r.id === assigned))
    .map((r) => {
      const cls = db.classes.find((c) => c.id === r.class_id);
      const ay = db.academic_years.find((y) => y.id === r.academic_year_id);
      const members = db.students.filter(
        (s) => s.current_rombel_id === r.id && (s.status === 'Aktif' || s.status === 'Pindahan Masuk' || s.status === 'Tinggal Kelas')
      );
      return {
        ...r,
        class_name: cls?.level_name || '-',
        academic_year_name: ay?.year_name || '-',
        student_count: members.length,
        male_count: members.filter((m) => m.gender === 'L').length,
        female_count: members.filter((m) => m.gender === 'P').length,
      };
    });

  res.json({
    classes: db.classes.slice().sort((a, b) => a.level_order - b.level_order),
    rombels,
    academic_years: db.academic_years.slice().sort((a, b) => b.year_name.localeCompare(a.year_name)),
    semesters: db.semesters,
    sessions: db.attendance_sessions,
  });
});

app.post('/api/classes', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const level_name = sanitizeText(req.body?.level_name, 30);
  if (!level_name) {
    res.status(400).json({ error: 'Nama tingkat kelas wajib diisi.' });
    return;
  }
  const cls = {
    id: nextId(db.classes),
    level_name,
    level_order: Number(req.body?.level_order) || db.classes.length + 1,
    description: sanitizeText(req.body?.description, 200),
  };
  db.classes.push(cls);
  logActivity(db, req.user || null, 'Tambah Kelas', 'Rombel', `Menambahkan tingkat kelas ${level_name}.`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(cls);
});

app.post('/api/rombels', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rombel_name = sanitizeText(req.body?.rombel_name, 40);
  const class_id = Number(req.body?.class_id);
  const academic_year_id = Number(req.body?.academic_year_id) || getActiveYear(db)?.id || 1;
  if (!rombel_name || !class_id) {
    res.status(400).json({ error: 'Nama rombel dan tingkat kelas wajib diisi.' });
    return;
  }
  const rombel = {
    id: nextId(db.rombels),
    class_id,
    academic_year_id,
    rombel_name,
    homeroom_teacher_id: req.body?.homeroom_teacher_id ? Number(req.body.homeroom_teacher_id) : null,
    homeroom_teacher_name: sanitizeText(req.body?.homeroom_teacher_name, 120),
    capacity: Math.max(1, Number(req.body?.capacity) || 32),
    room_name: sanitizeText(req.body?.room_name, 60),
    created_at: new Date().toISOString(),
  };
  db.rombels.push(rombel);
  logActivity(db, req.user || null, 'Tambah Rombel', 'Rombel', `Menambahkan rombel ${rombel_name}.`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(rombel);
});

app.put('/api/rombels/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const r = db.rombels.find((rm) => rm.id === Number(req.params.id));
  if (!r) {
    res.status(404).json({ error: 'Rombel tidak ditemukan.' });
    return;
  }
  r.rombel_name = sanitizeText(req.body?.rombel_name ?? r.rombel_name, 40);
  r.homeroom_teacher_name = sanitizeText(req.body?.homeroom_teacher_name ?? r.homeroom_teacher_name, 120);
  r.capacity = Math.max(1, Number(req.body?.capacity ?? r.capacity) || 32);
  r.room_name = sanitizeText(req.body?.room_name ?? r.room_name, 60);
  logActivity(db, req.user || null, 'Edit Rombel', 'Rombel', `Memperbarui rombel ${r.rombel_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json(r);
});

app.delete('/api/rombels/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  if (db.students.some((s) => s.current_rombel_id === id)) {
    res.status(400).json({ error: 'Rombel masih memiliki siswa aktif. Pindahkan siswa terlebih dahulu.' });
    return;
  }
  const idx = db.rombels.findIndex((r) => r.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Rombel tidak ditemukan.' });
    return;
  }
  const [removed] = db.rombels.splice(idx, 1);
  logActivity(db, req.user || null, 'Hapus Rombel', 'Rombel', `Menghapus rombel ${removed.rombel_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Rombel dihapus.' });
});

app.post('/api/rombels/move-student', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const student_id = Number(req.body?.student_id);
  const target_rombel_id = Number(req.body?.target_rombel_id);
  const notes = sanitizeText(req.body?.notes, 200) || 'Pemindahan rombel';

  const st = db.students.find((s) => s.id === student_id);
  const target = db.rombels.find((r) => r.id === target_rombel_id);
  if (!st || !target) {
    res.status(404).json({ error: 'Siswa atau rombel tujuan tidak ditemukan.' });
    return;
  }
  const cls = db.classes.find((c) => c.id === target.class_id);
  const ay = db.academic_years.find((y) => y.id === target.academic_year_id) || getActiveYear(db);
  st.current_rombel_id = target.id;
  st.current_academic_year_id = ay?.id || st.current_academic_year_id;
  st.updated_at = new Date().toISOString();

  if (ay) {
    db.student_rombel_history.push({
      id: nextId(db.student_rombel_history),
      student_id: st.id,
      academic_year_id: ay.id,
      rombel_id: target.id,
      class_name: cls?.level_name || '-',
      rombel_name: target.rombel_name,
      academic_year_name: ay.year_name,
      action_type: 'Pindah Rombel',
      notes,
      recorded_at: new Date().toISOString(),
    });
  }
  logActivity(db, req.user || null, 'Pindah Rombel', 'Rombel', `Memindahkan ${st.full_name} ke rombel ${target.rombel_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: `${st.full_name} berhasil dipindahkan ke ${target.rombel_name}.` });
});

// ============================================================
// ATTENDANCE
// ============================================================
app.get('/api/attendance', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const rombelId = isWali && req.user?.assigned_rombel_id ? req.user.assigned_rombel_id : Number(req.query.rombel_id) || db.rombels[0]?.id || 1;
  const dateStr = sanitizeText(req.query.date, 20) || new Date().toISOString().slice(0, 10);
  const sessionId = Number(req.query.session_id) || db.attendance_sessions[0]?.id || 1;

  const students = db.students
    .filter((s) => s.current_rombel_id === rombelId && (s.status === 'Aktif' || s.status === 'Pindahan Masuk' || s.status === 'Tinggal Kelas'))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'));

  const records = students.map((st) => {
    const existing = db.attendance.find(
      (a) => a.student_id === st.id && a.attendance_date === dateStr && a.session_id === sessionId
    );
    return {
      student_id: st.id,
      nis: st.nis,
      nisn: st.nisn,
      full_name: st.full_name,
      gender: st.gender,
      status: existing?.status || 'Hadir',
      notes: existing?.notes || '',
      saved: Boolean(existing),
      record_id: existing?.id || null,
    };
  });

  res.json({ rombel_id: rombelId, attendance_date: dateStr, session_id: sessionId, rows: records });
});

app.post('/api/attendance/bulk', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'wali_kelas']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rombelId = Number(req.body?.rombel_id);
  const dateStr = sanitizeText(req.body?.attendance_date, 20);
  const sessionId = Number(req.body?.session_id) || 1;
  const activeYear = getActiveYear(db);
  const activeSem = getActiveSemester(db);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (req.user?.role_key === 'wali_kelas' && req.user.assigned_rombel_id !== rombelId) {
    res.status(403).json({ error: 'Wali kelas hanya dapat mengisi absensi rombel binaan sendiri.' });
    return;
  }
  if (!rombelId || !dateStr || !entries.length) {
    res.status(400).json({ error: 'Rombel, tanggal, dan daftar presensi wajib lengkap.' });
    return;
  }

  const now = new Date().toISOString();
  let savedCount = 0;
  for (const e of entries) {
    const studentId = Number(e.student_id);
    const status = (['Hadir', 'Sakit', 'Izin', 'Alpa'].includes(e.status) ? e.status : 'Hadir') as AttendanceStatus;
    const notes = sanitizeText(e.notes, 200);
    // Prevent duplicate attendance for same student + date + session (upsert)
    const existing = db.attendance.find(
      (a) => a.student_id === studentId && a.attendance_date === dateStr && a.session_id === sessionId
    );
    if (existing) {
      existing.status = status;
      existing.notes = notes;
      existing.recorded_by = req.user?.full_name || 'Sistem';
      existing.updated_at = now;
    } else {
      db.attendance.push({
        id: nextId(db.attendance),
        student_id: studentId,
        rombel_id: rombelId,
        academic_year_id: Number(req.body?.academic_year_id) || activeYear?.id || 1,
        semester_id: Number(req.body?.semester_id) || activeSem?.id || 1,
        session_id: sessionId,
        attendance_date: dateStr,
        status,
        notes,
        recorded_by: req.user?.full_name || 'Sistem',
        updated_at: now,
      });
    }
    savedCount++;
  }

  const rombel = db.rombels.find((r) => r.id === rombelId);
  logActivity(db, req.user || null, 'Simpan Absensi', 'Absensi', `Menyimpan absensi massal rombel ${rombel?.rombel_name || rombelId} tanggal ${dateStr} (${savedCount} siswa).`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: `Absensi ${savedCount} siswa berhasil disimpan.`, savedCount });
});

app.post('/api/attendance/scan', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator', 'wali_kelas']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rawCode = sanitizeText(req.body?.code, 200).trim();
  const dateStr = sanitizeText(req.body?.attendance_date, 20) || new Date().toISOString().slice(0, 10);
  const sessionId = Number(req.body?.session_id) || db.attendance_sessions[0]?.id || 1;
  const status = (['Hadir', 'Sakit', 'Izin', 'Alpa'].includes(req.body?.status) ? req.body.status : 'Hadir') as AttendanceStatus;
  const notes = sanitizeText(req.body?.notes, 200) || 'Presensi via Scan Barcode/QR';

  if (!rawCode) {
    res.status(400).json({ error: 'Kode barcode atau QR kosong.' });
    return;
  }

  // Parse BID:{nis}:{nisn}:{npsn} OR plain NIS / NISN
  let candidateNis = rawCode;
  let candidateNisn = rawCode;
  if (rawCode.toUpperCase().startsWith('BID:')) {
    const parts = rawCode.split(':');
    candidateNis = (parts[1] || '').trim();
    candidateNisn = (parts[2] || '').trim();
  }

  const st = db.students.find(
    (s) =>
      (candidateNis && s.nis.toLowerCase() === candidateNis.toLowerCase()) ||
      (candidateNisn && s.nisn.toLowerCase() === candidateNisn.toLowerCase())
  );

  if (!st) {
    res.status(404).json({ error: `Siswa dengan kode "${rawCode}" tidak ditemukan di Buku Induk.` });
    return;
  }

  if (st.status === 'Alumni' || st.status === 'Pindahan Keluar' || st.status === 'Nonaktif') {
    res.status(400).json({ error: `Siswa ${st.full_name} berstatus "${st.status}" dan tidak dapat melakukan presensi aktif.` });
    return;
  }

  if (req.user?.role_key === 'wali_kelas' && req.user.assigned_rombel_id && st.current_rombel_id !== req.user.assigned_rombel_id) {
    res.status(403).json({ error: `${st.full_name} bukan anggota rombel binaan Anda.` });
    return;
  }

  const rombel = db.rombels.find((r) => r.id === st.current_rombel_id);
  const existing = db.attendance.find(
    (a) => a.student_id === st.id && a.attendance_date === dateStr && a.session_id === sessionId
  );

  const now = new Date().toISOString();
  const timeFormatted = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date());

  if (existing) {
    res.json({
      duplicate: true,
      message: `${st.full_name} sudah tercatat "${existing.status}" pada sesi ini.`,
      student: {
        id: st.id,
        nis: st.nis,
        nisn: st.nisn,
        full_name: st.full_name,
        gender: st.gender,
        photo_url: st.photo_url,
        rombel_name: rombel?.rombel_name || '-',
      },
      record: existing,
      scannedAt: timeFormatted,
    });
    return;
  }

  const activeYear = getActiveYear(db);
  const activeSem = getActiveSemester(db);
  const record = {
    id: nextId(db.attendance),
    student_id: st.id,
    rombel_id: st.current_rombel_id || 1,
    academic_year_id: activeYear?.id || 1,
    semester_id: activeSem?.id || 1,
    session_id: sessionId,
    attendance_date: dateStr,
    status,
    notes: `${notes} (${timeFormatted})`,
    recorded_by: req.user?.full_name || 'Sistem',
    updated_at: now,
  };
  db.attendance.push(record);

  logActivity(
    db,
    req.user || null,
    'Scan Absensi',
    'Absensi',
    `Scan ${status} atas nama ${st.full_name} (${st.nis}) rombel ${rombel?.rombel_name || '-'}.`,
    getClientIp(req)
  );
  saveDatabase(db);

  res.status(201).json({
    duplicate: false,
    message: `${st.full_name} berhasil dicatat ${status}.`,
    student: {
      id: st.id,
      nis: st.nis,
      nisn: st.nisn,
      full_name: st.full_name,
      gender: st.gender,
      photo_url: st.photo_url,
      rombel_name: rombel?.rombel_name || '-',
    },
    record,
    scannedAt: timeFormatted,
  });
});

app.get('/api/attendance/recap', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const isWali = req.user?.role_key === 'wali_kelas';
  const rombelId = isWali && req.user?.assigned_rombel_id ? req.user.assigned_rombel_id : req.query.rombel_id ? Number(req.query.rombel_id) : null;
  const month = sanitizeText(req.query.month, 10); // YYYY-MM

  let att = db.attendance.slice();
  if (rombelId) att = att.filter((a) => a.rombel_id === rombelId);
  if (month) att = att.filter((a) => a.attendance_date.startsWith(month));

  let students = db.students.filter((s) => s.status === 'Aktif' || s.status === 'Pindahan Masuk');
  if (rombelId) students = students.filter((s) => s.current_rombel_id === rombelId);

  const recap = students.map((st) => {
    const rows = att.filter((a) => a.student_id === st.id);
    const hadir = rows.filter((r) => r.status === 'Hadir').length;
    const sakit = rows.filter((r) => r.status === 'Sakit').length;
    const izin = rows.filter((r) => r.status === 'Izin').length;
    const alpa = rows.filter((r) => r.status === 'Alpa').length;
    const total = rows.length;
    const rombel = db.rombels.find((r) => r.id === st.current_rombel_id);
    return {
      student_id: st.id,
      nis: st.nis,
      full_name: st.full_name,
      rombel_name: rombel?.rombel_name || '-',
      hadir,
      sakit,
      izin,
      alpa,
      total,
      persentase: total > 0 ? Math.round((hadir / total) * 1000) / 10 : 0,
    };
  });

  res.json({ recap, totalRecords: att.length });
});

app.get('/api/attendance/export', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rombelId = req.query.rombel_id ? Number(req.query.rombel_id) : null;
  const month = sanitizeText(req.query.month, 10);
  let att = db.attendance.slice();
  if (rombelId) att = att.filter((a) => a.rombel_id === rombelId);
  if (month) att = att.filter((a) => a.attendance_date.startsWith(month));

  const rows = att.map((a, idx) => {
    const st = db.students.find((s) => s.id === a.student_id);
    const rm = db.rombels.find((r) => r.id === a.rombel_id);
    return {
      No: idx + 1,
      Tanggal: a.attendance_date,
      NIS: st?.nis || '-',
      'Nama Siswa': st?.full_name || '-',
      Rombel: rm?.rombel_name || '-',
      Status: a.status,
      Keterangan: a.notes,
      Petugas: a.recorded_by,
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Absensi');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  logActivity(db, req.user || null, 'Export Absensi', 'Absensi', `Mengekspor ${rows.length} baris rekap absensi ke Excel.`, getClientIp(req));
  saveDatabase(db);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="rekap-absensi.xlsx"');
  res.send(buf);
});

// ============================================================
// STUDENT CARDS & QR CODE
// ============================================================
app.post('/api/cards/generate-qr', requireAuth, async (req: AuthedRequest, res: Response) => {
  const payload = sanitizeText(req.body?.payload, 255);
  if (!payload) {
    res.status(400).json({ error: 'Payload QR kosong.' });
    return;
  }
  try {
    const dataUrl = await QRCode.toDataURL(payload, { width: 180, margin: 1, color: { dark: '#0F2540', light: '#FFFFFF' } });
    res.json({ dataUrl });
  } catch {
    res.status(500).json({ error: 'Gagal membuat QR Code.' });
  }
});

app.post('/api/cards/batch-qr', requireAuth, async (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const studentIds = Array.isArray(req.body?.student_ids) ? req.body.student_ids.map(Number) : [];
  const template = sanitizeText(req.body?.template, 40) || 'navy-classic';
  const result: Record<number, { qr: string; card_number: string }> = {};
  const today = new Date().toISOString().slice(0, 10);

  for (const id of studentIds.slice(0, 100)) {
    const st = db.students.find((s) => s.id === id);
    if (!st) continue;
    const payload = `BID:${st.nis}:${st.nisn}:${db.school_profile[0]?.npsn || '0000'}`;
    const qr = await QRCode.toDataURL(payload, { width: 160, margin: 1, color: { dark: '#0F2540', light: '#FFFFFF' } });
    const cardNumber = `KTS-${today.slice(0, 4)}-${st.nis}`;
    result[id] = { qr, card_number: cardNumber };

    if (!db.student_cards.some((c) => c.student_id === id && c.card_number === cardNumber)) {
      db.student_cards.push({
        id: nextId(db.student_cards),
        student_id: id,
        card_number: cardNumber,
        design_template: (template as 'navy-classic' | 'emerald-modern' | 'minimal-white'),
        qr_payload: payload,
        issued_date: today,
        printed_by: req.user?.full_name || 'Sistem',
      });
    }
  }
  if (studentIds.length) {
    logActivity(db, req.user || null, 'Generate Kartu', 'Kartu Siswa', `Menyiapkan ${Object.keys(result).length} kartu pelajar digital QR.`, getClientIp(req));
    saveDatabase(db);
  }
  res.json(result);
});

// ============================================================
// TRANSFERS (PINDAHAN MASUK / KELUAR)
// ============================================================
app.get('/api/transfers', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rows = db.student_transfers
    .slice()
    .sort((a, b) => b.transfer_date.localeCompare(a.transfer_date))
    .map((t) => {
      const st = db.students.find((s) => s.id === t.student_id);
      return {
        ...t,
        student_name: st?.full_name || '-',
        nis: st?.nis || '-',
        nisn: st?.nisn || '-',
      };
    });
  res.json(rows);
});

app.post('/api/transfers', requireAuth, requireRole(['super_admin', 'admin_sekolah', 'operator']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const student_id = Number(req.body?.student_id);
  const transfer_type = req.body?.transfer_type === 'Keluar' ? 'Keluar' : 'Masuk';
  const st = db.students.find((s) => s.id === student_id);
  if (!st) {
    res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    return;
  }

  const record = {
    id: nextId(db.student_transfers),
    student_id,
    transfer_type: transfer_type as 'Masuk' | 'Keluar',
    origin_school: sanitizeText(req.body?.origin_school, 160),
    destination_school: sanitizeText(req.body?.destination_school, 160),
    transfer_date: sanitizeText(req.body?.transfer_date, 20) || new Date().toISOString().slice(0, 10),
    reason: sanitizeText(req.body?.reason, 300),
    letter_number: sanitizeText(req.body?.letter_number, 80),
    target_class: sanitizeText(req.body?.target_class, 40),
    document_url: '',
    notes: sanitizeText(req.body?.notes, 300),
    recorded_by: req.user?.full_name || 'Sistem',
    created_at: new Date().toISOString(),
  };
  db.student_transfers.push(record);

  st.status = transfer_type === 'Masuk' ? 'Pindahan Masuk' : 'Pindahan Keluar';
  if (transfer_type === 'Masuk' && req.body?.target_rombel_id) {
    st.current_rombel_id = Number(req.body.target_rombel_id);
  }
  st.updated_at = new Date().toISOString();

  const ay = getActiveYear(db);
  if (ay && st.current_rombel_id) {
    const r = db.rombels.find((rm) => rm.id === st.current_rombel_id);
    const cls = r ? db.classes.find((c) => c.id === r.class_id) : undefined;
    db.student_rombel_history.push({
      id: nextId(db.student_rombel_history),
      student_id: st.id,
      academic_year_id: ay.id,
      rombel_id: st.current_rombel_id,
      class_name: cls?.level_name || '-',
      rombel_name: r?.rombel_name || '-',
      academic_year_name: ay.year_name,
      action_type: transfer_type === 'Masuk' ? 'Pindahan Masuk' : 'Pindah Rombel',
      notes: `Mutasi ${transfer_type} — Surat No. ${record.letter_number}`,
      recorded_at: new Date().toISOString(),
    });
  }

  logActivity(db, req.user || null, `Mutasi ${transfer_type}`, 'Pindahan', `Mencatat siswa pindahan ${transfer_type}: ${st.full_name}.`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(record);
});

// ============================================================
// PROMOTIONS & GRADUATION -> ALUMNI
// ============================================================
app.post('/api/promotions/execute', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const action = sanitizeText(req.body?.action, 30); // 'naik' | 'tinggal' | 'lulus'
  const studentIds: number[] = Array.isArray(req.body?.student_ids) ? req.body.student_ids.map(Number) : [];
  const targetRombelId = req.body?.target_rombel_id ? Number(req.body.target_rombel_id) : null;
  const targetYearId = req.body?.target_academic_year_id ? Number(req.body.target_academic_year_id) : getActiveYear(db)?.id || 1;
  const gradYear = Number(req.body?.graduation_year) || new Date().getFullYear();
  const certPrefix = sanitizeText(req.body?.certificate_prefix, 60) || `MTs-${String(gradYear).slice(-2)}/3201/`;
  const sklPrefix = sanitizeText(req.body?.skl_prefix, 60) || `SKL/421.3/${gradYear}/`;

  if (!studentIds.length) {
    res.status(400).json({ error: 'Pilih minimal satu siswa.' });
    return;
  }

  const now = new Date().toISOString();
  const targetAy = db.academic_years.find((y) => y.id === targetYearId) || getActiveYear(db);
  let processed = 0;

  studentIds.forEach((sid, idx) => {
    const st = db.students.find((s) => s.id === sid);
    if (!st) return;

    const oldRombel = db.rombels.find((r) => r.id === st.current_rombel_id);

    if (action === 'lulus') {
      st.status = 'Alumni';
      const lastRombelName = oldRombel?.rombel_name || '-';
      const certNo = `${certPrefix}${String(idx + 1).padStart(3, '0')}`;
      const sklNo = `${sklPrefix}${String(idx + 1).padStart(3, '0')}`;

      if (!db.student_graduation.some((g) => g.student_id === st.id)) {
        db.student_graduation.push({
          id: nextId(db.student_graduation),
          student_id: st.id,
          academic_year_id: targetAy?.id || 1,
          graduation_year: gradYear,
          last_rombel_id: oldRombel?.id || null,
          last_rombel_name: lastRombelName,
          certificate_no: certNo,
          skl_no: sklNo,
          graduation_date: now.slice(0, 10),
          notes: 'Kelulusan massal',
          recorded_by: req.user?.full_name || 'Sistem',
          created_at: now,
        });
      }

      if (!db.alumni.some((a) => a.student_id === st.id)) {
        const addr = db.student_addresses.find((a) => a.student_id === st.id);
        db.alumni.push({
          id: nextId(db.alumni),
          student_id: st.id,
          nis: st.nis,
          nisn: st.nisn,
          full_name: st.full_name,
          gender: st.gender,
          graduation_year: gradYear,
          last_rombel_name: lastRombelName,
          certificate_no: certNo,
          skl_no: sklNo,
          phone: st.phone,
          email: st.email,
          address: addr ? `${addr.full_address}, ${addr.village}, ${addr.district}` : '-',
          current_activity: 'Belum diisi',
          created_at: now,
        });
      }

      if (targetAy && oldRombel) {
        db.student_rombel_history.push({
          id: nextId(db.student_rombel_history),
          student_id: st.id,
          academic_year_id: targetAy.id,
          rombel_id: oldRombel.id,
          class_name: 'IX',
          rombel_name: lastRombelName,
          academic_year_name: targetAy.year_name,
          action_type: 'Lulus',
          notes: `Lulus tahun ${gradYear} — No. Ijazah: ${certNo}`,
          recorded_at: now,
        });
      }
      st.current_rombel_id = null;
      st.updated_at = now;
      processed++;
    } else if (action === 'tinggal') {
      st.status = 'Tinggal Kelas';
      if (targetRombelId) st.current_rombel_id = targetRombelId;
      if (targetAy) st.current_academic_year_id = targetAy.id;
      const r = db.rombels.find((rm) => rm.id === st.current_rombel_id);
      const cls = r ? db.classes.find((c) => c.id === r.class_id) : undefined;
      if (targetAy && r) {
        db.student_rombel_history.push({
          id: nextId(db.student_rombel_history),
          student_id: st.id,
          academic_year_id: targetAy.id,
          rombel_id: r.id,
          class_name: cls?.level_name || '-',
          rombel_name: r.rombel_name,
          academic_year_name: targetAy.year_name,
          action_type: 'Tinggal Kelas',
          notes: 'Proses tinggal kelas tahun ajaran baru',
          recorded_at: now,
        });
      }
      st.updated_at = now;
      processed++;
    } else {
      // Naik kelas
      if (!targetRombelId) return;
      const targetRombel = db.rombels.find((r) => r.id === targetRombelId);
      if (!targetRombel) return;
      const cls = db.classes.find((c) => c.id === targetRombel.class_id);
      st.status = 'Aktif';
      st.current_rombel_id = targetRombel.id;
      st.current_academic_year_id = targetAy?.id || st.current_academic_year_id;
      st.updated_at = now;

      if (targetAy) {
        db.student_rombel_history.push({
          id: nextId(db.student_rombel_history),
          student_id: st.id,
          academic_year_id: targetAy.id,
          rombel_id: targetRombel.id,
          class_name: cls?.level_name || '-',
          rombel_name: targetRombel.rombel_name,
          academic_year_name: targetAy.year_name,
          action_type: 'Kenaikan Kelas',
          notes: `Naik dari ${oldRombel?.rombel_name || '-'} ke ${targetRombel.rombel_name}`,
          recorded_at: now,
        });
      }
      processed++;
    }
  });

  logActivity(
    db,
    req.user || null,
    action === 'lulus' ? 'Kelulusan Massal' : action === 'tinggal' ? 'Tinggal Kelas' : 'Kenaikan Kelas',
    'Kenaikan Kelas',
    `Memproses ${processed} siswa (${action}).`,
    getClientIp(req)
  );
  saveDatabase(db);

  res.json({ message: `Berhasil memproses ${processed} siswa.`, processed });
});

// ============================================================
// ALUMNI
// ============================================================
app.get('/api/alumni', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const year = req.query.year ? Number(req.query.year) : null;
  let rows = db.alumni.slice();
  if (q) {
    rows = rows.filter(
      (a) =>
        a.full_name.toLowerCase().includes(q) ||
        a.nis.toLowerCase().includes(q) ||
        a.certificate_no.toLowerCase().includes(q)
    );
  }
  if (year) rows = rows.filter((a) => a.graduation_year === year);
  rows.sort((a, b) => b.graduation_year - a.graduation_year || a.full_name.localeCompare(b.full_name, 'id'));
  res.json(rows);
});

app.put('/api/alumni/:id', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const al = db.alumni.find((a) => a.id === Number(req.params.id));
  if (!al) {
    res.status(404).json({ error: 'Data alumni tidak ditemukan.' });
    return;
  }
  al.phone = sanitizeText(req.body?.phone ?? al.phone, 40);
  al.email = sanitizeText(req.body?.email ?? al.email, 120);
  al.address = sanitizeText(req.body?.address ?? al.address, 300);
  al.certificate_no = sanitizeText(req.body?.certificate_no ?? al.certificate_no, 80);
  al.skl_no = sanitizeText(req.body?.skl_no ?? al.skl_no, 80);
  al.current_activity = sanitizeText(req.body?.current_activity ?? al.current_activity, 160);
  logActivity(db, req.user || null, 'Edit Alumni', 'Alumni', `Memperbarui data alumni ${al.full_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json(al);
});

app.get('/api/alumni/export', requireAuth, (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const rows = db.alumni.map((a, idx) => ({
    No: idx + 1,
    NIS: a.nis,
    NISN: a.nisn,
    'Nama Lengkap': a.full_name,
    'L/P': a.gender,
    'Tahun Lulus': a.graduation_year,
    'Rombel Terakhir': a.last_rombel_name,
    'Nomor Ijazah': a.certificate_no,
    'Nomor SKL': a.skl_no,
    'No HP': a.phone,
    Email: a.email,
    Alamat: a.address,
    'Aktivitas Saat Ini': a.current_activity,
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data Alumni');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="data-alumni.xlsx"');
  res.send(buf);
});

// ============================================================
// REPORTS
// ============================================================
app.get('/api/reports/:type', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const type = sanitizeText(req.params.type, 50);
  const rombelId = req.query.rombel_id ? Number(req.query.rombel_id) : null;
  const allStudents = db.students.map((s) => enrichStudent(db, s));

  let title = 'Laporan Data Siswa';
  let rows: Record<string, unknown>[] = [];

  switch (type) {
    case 'buku-induk':
    case 'semua-siswa':
      title = type === 'buku-induk' ? 'Buku Induk Peserta Didik' : 'Daftar Seluruh Siswa';
      rows = allStudents.map((s, i) => ({ No: i + 1, NIS: s.nis, NISN: s.nisn, Nama: s.full_name, 'L/P': s.gender, TTL: `${s.birth_place}, ${s.birth_date}`, Rombel: s.rombel_name, Status: s.status }));
      break;
    case 'per-rombel':
      title = `Daftar Siswa Rombel ${db.rombels.find((r) => r.id === rombelId)?.rombel_name || 'Semua'}`;
      rows = allStudents
        .filter((s) => (rombelId ? s.current_rombel_id === rombelId : true))
        .map((s, i) => ({ No: i + 1, NIS: s.nis, NISN: s.nisn, Nama: s.full_name, 'L/P': s.gender, Rombel: s.rombel_name, Ayah: s.family?.father_name || '-', 'No HP': s.phone }));
      break;
    case 'jenis-kelamin':
      title = 'Rekap Siswa Berdasarkan Jenis Kelamin';
      rows = db.rombels.map((r, i) => {
        const ms = allStudents.filter((s) => s.current_rombel_id === r.id);
        return { No: i + 1, Rombel: r.rombel_name, 'Laki-laki': ms.filter((m) => m.gender === 'L').length, Perempuan: ms.filter((m) => m.gender === 'P').length, Total: ms.length };
      });
      break;
    case 'agama': {
      title = 'Rekap Siswa Berdasarkan Agama';
      const relMap = new Map<string, number>();
      allStudents.forEach((s) => relMap.set(s.religion || 'Islam', (relMap.get(s.religion || 'Islam') || 0) + 1));
      rows = Array.from(relMap.entries()).map(([agama, jumlah], i) => ({ No: i + 1, Agama: agama, Jumlah: jumlah }));
      break;
    }
    case 'tahun-masuk': {
      title = 'Rekap Siswa Berdasarkan Tahun Masuk';
      const yMap = new Map<number, number>();
      allStudents.forEach((s) => yMap.set(s.entry_year, (yMap.get(s.entry_year) || 0) + 1));
      rows = Array.from(yMap.entries()).sort((a, b) => b[0] - a[0]).map(([tahun, jumlah], i) => ({ No: i + 1, 'Tahun Masuk': tahun, Jumlah: jumlah }));
      break;
    }
    case 'aktif':
      title = 'Daftar Siswa Aktif';
      rows = allStudents.filter((s) => s.status === 'Aktif').map((s, i) => ({ No: i + 1, NIS: s.nis, NISN: s.nisn, Nama: s.full_name, 'L/P': s.gender, Rombel: s.rombel_name }));
      break;
    case 'pindahan-masuk':
      title = 'Laporan Siswa Pindahan Masuk';
      rows = db.student_transfers.filter((t) => t.transfer_type === 'Masuk').map((t, i) => {
        const st = db.students.find((s) => s.id === t.student_id);
        return { No: i + 1, Tanggal: t.transfer_date, NIS: st?.nis || '-', Nama: st?.full_name || '-', 'Asal Sekolah': t.origin_school, 'No Surat': t.letter_number };
      });
      break;
    case 'pindahan-keluar':
      title = 'Laporan Siswa Pindahan Keluar';
      rows = db.student_transfers.filter((t) => t.transfer_type === 'Keluar').map((t, i) => {
        const st = db.students.find((s) => s.id === t.student_id);
        return { No: i + 1, Tanggal: t.transfer_date, NIS: st?.nis || '-', Nama: st?.full_name || '-', 'Sekolah Tujuan': t.destination_school, 'No Surat': t.letter_number };
      });
      break;
    case 'lulus':
    case 'alumni':
      title = type === 'lulus' ? 'Daftar Siswa Lulus' : 'Laporan Data Alumni';
      rows = db.alumni.map((a, i) => ({ No: i + 1, NIS: a.nis, Nama: a.full_name, 'Tahun Lulus': a.graduation_year, 'Rombel Terakhir': a.last_rombel_name, 'No Ijazah': a.certificate_no, 'No SKL': a.skl_no }));
      break;
    case 'absensi':
      title = 'Rekap Kehadiran Siswa';
      rows = allStudents.filter((s) => s.status === 'Aktif').map((s, i) => {
        const att = db.attendance.filter((a) => a.student_id === s.id);
        return {
          No: i + 1, NIS: s.nis, Nama: s.full_name, Rombel: s.rombel_name,
          Hadir: att.filter((a) => a.status === 'Hadir').length,
          Sakit: att.filter((a) => a.status === 'Sakit').length,
          Izin: att.filter((a) => a.status === 'Izin').length,
          Alpa: att.filter((a) => a.status === 'Alpa').length,
        };
      });
      break;
    case 'orang-tua':
      title = 'Data Orang Tua / Wali Siswa';
      rows = allStudents.map((s, i) => ({
        No: i + 1, NIS: s.nis, Nama: s.full_name, Rombel: s.rombel_name,
        'Nama Ayah': s.family?.father_name || '-', 'Pekerjaan Ayah': s.family?.father_occupation || '-',
        'Nama Ibu': s.family?.mother_name || '-', 'No HP Orang Tua': s.family?.father_phone || s.family?.mother_phone || '-',
      }));
      break;
    case 'statistik':
      title = 'Statistik Umum Peserta Didik';
      rows = [
        { Indikator: 'Total Seluruh Siswa', Jumlah: allStudents.length },
        { Indikator: 'Siswa Laki-laki', Jumlah: allStudents.filter((s) => s.gender === 'L').length },
        { Indikator: 'Siswa Perempuan', Jumlah: allStudents.filter((s) => s.gender === 'P').length },
        { Indikator: 'Siswa Aktif', Jumlah: allStudents.filter((s) => s.status === 'Aktif').length },
        { Indikator: 'Siswa Pindahan Masuk', Jumlah: allStudents.filter((s) => s.status === 'Pindahan Masuk').length },
        { Indikator: 'Siswa Pindahan Keluar', Jumlah: allStudents.filter((s) => s.status === 'Pindahan Keluar').length },
        { Indikator: 'Total Alumni', Jumlah: db.alumni.length },
        { Indikator: 'Jumlah Rombel', Jumlah: db.rombels.length },
      ];
      break;
    default:
      rows = [];
  }

  res.json({ title, school: db.school_profile[0], activeYear: getActiveYear(db), rows, generatedAt: new Date().toISOString() });
});

// ============================================================
// BACKUP & RESTORE (SUPER ADMIN ONLY)
// ============================================================
function createBackupFile(db: DatabaseSchema, backupType: 'SQL' | 'ZIP', scope: string, createdBy: string, isAutoPreRestore = false) {
  ensureDirectories();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const ext = backupType === 'ZIP' ? 'zip' : 'sql';
  const fileName = `${isAutoPreRestore ? 'pre-restore-' : ''}backup-${scope}-${stamp}.${ext}`;
  const fullPath = safeResolveInside(BACKUP_DIR, fileName);
  if (!fullPath) throw new Error('Invalid backup filename');

  const sqlDump = generateMySQLDump(db, scope);

  if (backupType === 'SQL') {
    fs.writeFileSync(fullPath, sqlDump, 'utf8');
    const size = fs.statSync(fullPath).size;
    const entry = {
      id: nextId(db.backup_history),
      file_name: fileName,
      backup_type: 'SQL' as const,
      scope,
      file_size: size,
      is_auto_pre_restore: isAutoPreRestore,
      created_by: createdBy,
      created_at: new Date().toISOString(),
    };
    db.backup_history.unshift(entry);
    return entry;
  }

  return null;
}

app.get('/api/backup', requireAuth, requireRole(['super_admin']), (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  res.json({
    history: db.backup_history,
    storageSummary: {
      tablesCount: 21,
      studentsCount: db.students.length,
      attendanceCount: db.attendance.length,
      alumniCount: db.alumni.length,
      usersCount: db.users.length,
    },
  });
});

app.post('/api/backup/create', requireAuth, requireRole(['super_admin']), async (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const backupType = req.body?.backup_type === 'ZIP' ? 'ZIP' : 'SQL';
  const scope = ['all', 'siswa', 'absensi', 'alumni', 'pengguna'].includes(req.body?.scope) ? req.body.scope : 'all';

  try {
    ensureDirectories();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `backup-${scope}-${stamp}.${backupType === 'ZIP' ? 'zip' : 'sql'}`;
    const fullPath = safeResolveInside(BACKUP_DIR, fileName);
    if (!fullPath) {
      res.status(400).json({ error: 'Nama file backup tidak valid.' });
      return;
    }

    const sqlDump = generateMySQLDump(db, scope);

    if (backupType === 'SQL') {
      fs.writeFileSync(fullPath, sqlDump, 'utf8');
    } else {
      const zip = new JSZip();
      zip.file('database.sql', sqlDump);
      zip.file('database.json', JSON.stringify(db, null, 2));
      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            app: 'Buku Induk Digital',
            scope,
            created_at: new Date().toISOString(),
            created_by: req.user?.full_name,
            counts: {
              students: db.students.length,
              attendance: db.attendance.length,
              alumni: db.alumni.length,
              users: db.users.length,
            },
          },
          null,
          2
        )
      );
      // Include uploaded photos and documents inside zip
      const addFolder = (dir: string, zipFolder: string) => {
        if (!fs.existsSync(dir)) return;
        for (const f of fs.readdirSync(dir)) {
          const fp = path.join(dir, f);
          if (fs.statSync(fp).isFile()) {
            zip.file(`${zipFolder}/${f}`, fs.readFileSync(fp));
          }
        }
      };
      addFolder(UPLOAD_PHOTOS_DIR, 'uploads/foto-siswa');
      addFolder(UPLOAD_DOCS_DIR, 'uploads/dokumen-siswa');
      addFolder(UPLOAD_LOGO_DIR, 'uploads/logo');

      const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      fs.writeFileSync(fullPath, zipBuf);
    }

    const size = fs.statSync(fullPath).size;
    const entry = {
      id: nextId(db.backup_history),
      file_name: fileName,
      backup_type: backupType as 'SQL' | 'ZIP',
      scope,
      file_size: size,
      is_auto_pre_restore: false,
      created_by: req.user?.full_name || 'Super Admin',
      created_at: new Date().toISOString(),
    };
    db.backup_history.unshift(entry);
    logActivity(db, req.user || null, 'Buat Backup', 'Backup', `Membuat backup ${backupType} (${scope}): ${fileName}.`, getClientIp(req));
    saveDatabase(db);
    res.status(201).json(entry);
  } catch {
    res.status(500).json({ error: 'Gagal membuat file backup.' });
  }
});

app.get('/api/backup/download/:fileName', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const safePath = safeResolveInside(BACKUP_DIR, String(req.params.fileName || ''));
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'File backup tidak ditemukan.' });
    return;
  }
  res.download(safePath, path.basename(safePath));
});

app.delete('/api/backup/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const idx = db.backup_history.findIndex((b) => b.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Riwayat backup tidak ditemukan.' });
    return;
  }
  const [item] = db.backup_history.splice(idx, 1);
  const filePath = safeResolveInside(BACKUP_DIR, item.file_name);
  if (filePath && fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
  }
  logActivity(db, req.user || null, 'Hapus Backup', 'Backup', `Menghapus file backup ${item.file_name}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'File backup dihapus.' });
});

app.post('/api/backup/restore/preview', requireAuth, requireRole(['super_admin']), uploadMemory.single('file'), async (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'Pilih file backup (.zip, .json, atau .sql).' });
    return;
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!ALLOWED_BACKUP_EXT.has(ext)) {
    res.status(400).json({ error: 'Ekstensi file tidak valid. Gunakan .zip, .sql, atau .json.' });
    return;
  }
  try {
    if (ext === '.zip') {
      const zip = await JSZip.loadAsync(req.file.buffer);
      const manifestRaw = await zip.file('manifest.json')?.async('string');
      const dbRaw = await zip.file('database.json')?.async('string');
      if (!dbRaw) {
        res.status(400).json({ error: 'Arsip ZIP tidak berisi database.json yang valid.' });
        return;
      }
      const parsed = JSON.parse(dbRaw) as DatabaseSchema;
      const manifest = manifestRaw ? JSON.parse(manifestRaw) : null;
      res.json({
        valid: true,
        type: 'ZIP',
        fileName: req.file.originalname,
        fileSize: req.file.size,
        summary: {
          students: parsed.students?.length || 0,
          attendance: parsed.attendance?.length || 0,
          alumni: parsed.alumni?.length || 0,
          users: parsed.users?.length || 0,
          createdAt: manifest?.created_at || 'Tidak diketahui',
        },
        payload: dbRaw,
      });
      return;
    }
    if (ext === '.json') {
      const text = req.file.buffer.toString('utf8');
      const parsed = JSON.parse(text) as DatabaseSchema;
      if (!Array.isArray(parsed.students) || !Array.isArray(parsed.users)) {
        res.status(400).json({ error: 'Struktur file JSON backup tidak valid.' });
        return;
      }
      res.json({
        valid: true,
        type: 'JSON',
        fileName: req.file.originalname,
        fileSize: req.file.size,
        summary: {
          students: parsed.students.length,
          attendance: parsed.attendance?.length || 0,
          alumni: parsed.alumni?.length || 0,
          users: parsed.users.length,
          createdAt: 'Backup JSON',
        },
        payload: text,
      });
      return;
    }
    // SQL validation summary
    const sqlText = req.file.buffer.toString('utf8');
    const createCount = (sqlText.match(/CREATE TABLE/gi) || []).length;
    const insertCount = (sqlText.match(/INSERT INTO/gi) || []).length;
    if (createCount === 0 && insertCount === 0) {
      res.status(400).json({ error: 'File SQL tidak berisi skema atau data valid.' });
      return;
    }
    res.json({
      valid: true,
      type: 'SQL',
      fileName: req.file.originalname,
      fileSize: req.file.size,
      summary: {
        createTables: createCount,
        insertStatements: insertCount,
        note: 'File SQL MySQL tervalidasi. Gunakan phpMyAdmin untuk impor penuh ke MySQL server, atau gunakan arsip .ZIP untuk pemulihan instan di aplikasi ini.',
      },
      payload: null,
    });
  } catch {
    res.status(400).json({ error: 'File backup tidak dapat dibaca atau rusak.' });
  }
});

app.post('/api/backup/restore/execute', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const payload = String(req.body?.payload || '');
  if (!payload) {
    res.status(400).json({ error: 'Payload pemulihan tidak tersedia. Gunakan file .ZIP atau .JSON dari aplikasi ini.' });
    return;
  }
  try {
    const incoming = JSON.parse(payload) as DatabaseSchema;
    if (!Array.isArray(incoming.students) || !Array.isArray(incoming.users) || !Array.isArray(incoming.roles)) {
      res.status(400).json({ error: 'Struktur backup tidak valid.' });
      return;
    }
    // Automatic pre-restore safety backup!
    const preEntry = createBackupFile(db, 'SQL', 'all', req.user?.full_name || 'Super Admin', true);
    if (preEntry) {
      incoming.backup_history = [preEntry, ...(incoming.backup_history || [])];
    }
    // Preserve current super admin hash if restored backup has empty hash
    const curSuper = db.users.find((u) => u.role_key === 'super_admin');
    const incSuper = incoming.users.find((u) => u.role_key === 'super_admin');
    if (curSuper?.password_hash && incSuper && !incSuper.password_hash) {
      incSuper.password_hash = curSuper.password_hash;
    }

    logActivity(incoming, req.user || null, 'Restore Database', 'Backup', 'Berhasil memulihkan database setelah membuat backup otomatis pra-restore.', getClientIp(req));
    saveDatabase(incoming);
    res.json({ message: 'Database berhasil dipulihkan. Backup otomatis sebelum restore telah disimpan.' });
  } catch {
    res.status(400).json({ error: 'Proses pemulihan gagal karena format data tidak valid.' });
  }
});

// ============================================================
// SCHOOL PROFILE & SETTINGS
// ============================================================
app.get('/api/school-profile', requireAuth, (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  res.json(db.school_profile[0] || null);
});

app.put('/api/school-profile', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const sp = db.school_profile[0];
  if (!sp) {
    res.status(404).json({ error: 'Profil sekolah tidak ditemukan.' });
    return;
  }
  const b = req.body || {};
  Object.assign(sp, {
    name: sanitizeText(b.name ?? sp.name, 160),
    level: ['MI/SD', 'MTs/SMP', 'MA/SMA/SMK'].includes(b.level) ? b.level : sp.level,
    npsn: sanitizeText(b.npsn ?? sp.npsn, 30),
    nsm: sanitizeText(b.nsm ?? sp.nsm, 30),
    status: b.status === 'Swasta' ? 'Swasta' : 'Negeri',
    address: sanitizeText(b.address ?? sp.address, 255),
    village: sanitizeText(b.village ?? sp.village, 100),
    district: sanitizeText(b.district ?? sp.district, 100),
    city: sanitizeText(b.city ?? sp.city, 100),
    province: sanitizeText(b.province ?? sp.province, 100),
    postal_code: sanitizeText(b.postal_code ?? sp.postal_code, 15),
    phone: sanitizeText(b.phone ?? sp.phone, 40),
    email: sanitizeText(b.email ?? sp.email, 120),
    website: sanitizeText(b.website ?? sp.website, 160),
    principal_name: sanitizeText(b.principal_name ?? sp.principal_name, 120),
    principal_nip: sanitizeText(b.principal_nip ?? sp.principal_nip, 40),
    letterhead_text: sanitizeText(b.letterhead_text ?? sp.letterhead_text, 400),
    principal_signature_text: sanitizeText(b.principal_signature_text ?? sp.principal_signature_text, 160),
    updated_at: new Date().toISOString(),
  });
  logActivity(db, req.user || null, 'Edit Profil Sekolah', 'Pengaturan', `Memperbarui identitas lembaga ${sp.name}.`, getClientIp(req));
  saveDatabase(db);
  res.json(sp);
});

app.post('/api/school-profile/upload/:field', requireAuth, requireRole(['super_admin', 'admin_sekolah']), uploadMemory.single('file'), (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'File gambar tidak ditemukan.' });
    return;
  }
  const ext = path.extname(req.file.originalname).toLowerCase();
  if (!ALLOWED_IMAGE_EXT.has(ext) || !ALLOWED_IMAGE_MIME.has(req.file.mimetype)) {
    res.status(400).json({ error: 'File harus JPG, PNG, atau WEBP.' });
    return;
  }
  const field = sanitizeText(req.params.field, 30);
  if (!['logo', 'principal_photo', 'principal_signature'].includes(field)) {
    res.status(400).json({ error: 'Field unggahan tidak valid.' });
    return;
  }
  const db = loadDatabase();
  const safeName = `${field}-${Date.now()}${ext}`;
  const target = safeResolveInside(UPLOAD_LOGO_DIR, safeName);
  if (!target) {
    res.status(400).json({ error: 'Nama file tidak valid.' });
    return;
  }
  fs.writeFileSync(target, req.file.buffer);
  const url = `/uploads/logo/${safeName}`;
  if (field === 'logo') db.school_profile[0].logo_url = url;
  if (field === 'principal_photo') db.school_profile[0].principal_photo_url = url;
  if (field === 'principal_signature') db.school_profile[0].principal_signature_url = url;
  db.school_profile[0].updated_at = new Date().toISOString();
  logActivity(db, req.user || null, 'Upload Aset Sekolah', 'Pengaturan', `Memperbarui ${field} lembaga.`, getClientIp(req));
  saveDatabase(db);
  res.json({ url });
});

app.get('/api/settings', requireAuth, requireRole(['super_admin']), (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  res.json(getSettings(db));
});

app.put('/api/settings', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const s = getSettings(db);
  Object.assign(s, {
    session_timeout_minutes: Math.max(5, Math.min(480, Number(req.body?.session_timeout_minutes ?? s.session_timeout_minutes))),
    max_upload_mb: Math.max(1, Math.min(20, Number(req.body?.max_upload_mb ?? s.max_upload_mb))),
    card_orientation: req.body?.card_orientation === 'portrait' ? 'portrait' : 'landscape',
    card_per_page: Math.max(1, Math.min(10, Number(req.body?.card_per_page ?? s.card_per_page))),
    card_default_template: ['navy-classic', 'emerald-modern', 'minimal-white'].includes(req.body?.card_default_template)
      ? req.body.card_default_template
      : s.card_default_template,
    auto_backup_enabled: Boolean(req.body?.auto_backup_enabled ?? s.auto_backup_enabled),
    auto_backup_schedule: sanitizeText(req.body?.auto_backup_schedule ?? s.auto_backup_schedule, 40),
    updated_at: new Date().toISOString(),
  });
  db.application_settings = [s];
  logActivity(db, req.user || null, 'Edit Pengaturan', 'Pengaturan', 'Memperbarui konfigurasi keamanan dan pencetakan.', getClientIp(req));
  saveDatabase(db);
  res.json(s);
});

// ============================================================
// USER MANAGEMENT (SUPER ADMIN ONLY)
// ============================================================
app.get('/api/users', requireAuth, requireRole(['super_admin']), (_req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  res.json({
    users: db.users.map(toPublicUser),
    roles: db.roles,
  });
});

app.post('/api/users', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const username = sanitizeText(req.body?.username, 60).toLowerCase();
  const full_name = sanitizeText(req.body?.full_name, 120);
  const password = String(req.body?.password || '');
  const role_key = sanitizeText(req.body?.role_key, 40) as RoleKey;
  const role = db.roles.find((r) => r.role_key === role_key);

  if (!username || !full_name || !role) {
    res.status(400).json({ error: 'Username, nama lengkap, dan hak akses wajib diisi.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password minimal 8 karakter.' });
    return;
  }
  if (db.users.some((u) => u.username.toLowerCase() === username)) {
    res.status(409).json({ error: 'Username sudah digunakan.' });
    return;
  }

  const user = {
    id: nextId(db.users),
    username,
    full_name,
    email: sanitizeText(req.body?.email, 120),
    phone: sanitizeText(req.body?.phone, 40),
    role_id: role.id,
    role_key: role.role_key,
    assigned_rombel_id: req.body?.assigned_rombel_id ? Number(req.body.assigned_rombel_id) : null,
    password_hash: hashPassword(password),
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
  };
  db.users.push(user);
  logActivity(db, req.user || null, 'Tambah Pengguna', 'Pengguna', `Menambahkan akun ${username} (${role.role_name}).`, getClientIp(req));
  saveDatabase(db);
  res.status(201).json(toPublicUser(user));
});

app.put('/api/users/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  const u = db.users.find((us) => us.id === id);
  if (!u) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const roleKey = (sanitizeText(req.body?.role_key ?? u.role_key, 40) as RoleKey);
  const role = db.roles.find((r) => r.role_key === roleKey);
  if (role) {
    u.role_id = role.id;
    u.role_key = role.role_key;
  }
  u.full_name = sanitizeText(req.body?.full_name ?? u.full_name, 120);
  u.email = sanitizeText(req.body?.email ?? u.email, 120);
  u.phone = sanitizeText(req.body?.phone ?? u.phone, 40);
  u.assigned_rombel_id = req.body?.assigned_rombel_id !== undefined ? (req.body.assigned_rombel_id ? Number(req.body.assigned_rombel_id) : null) : u.assigned_rombel_id;
  if (typeof req.body?.is_active === 'boolean') {
    u.is_active = req.body.is_active;
    if (!u.is_active) destroyUserSessions(u.id);
  }
  if (req.body?.new_password && String(req.body.new_password).length >= 8) {
    u.password_hash = hashPassword(String(req.body.new_password));
    destroyUserSessions(u.id);
  }
  logActivity(db, req.user || null, 'Edit Pengguna', 'Pengguna', `Memperbarui akun ${u.username}.`, getClientIp(req));
  saveDatabase(db);
  res.json(toPublicUser(u));
});

app.delete('/api/users/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const id = Number(req.params.id);
  if (id === req.user?.id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  const idx = db.users.findIndex((u) => u.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const [removed] = db.users.splice(idx, 1);
  destroyUserSessions(removed.id);
  logActivity(db, req.user || null, 'Hapus Pengguna', 'Pengguna', `Menghapus akun ${removed.username}.`, getClientIp(req));
  saveDatabase(db);
  res.json({ message: 'Akun berhasil dihapus.' });
});

// ============================================================
// AUDIT ACTIVITY LOGS
// ============================================================
app.get('/api/logs', requireAuth, requireRole(['super_admin', 'admin_sekolah']), (req: AuthedRequest, res: Response) => {
  const db = loadDatabase();
  const q = sanitizeText(req.query.q, 100).toLowerCase();
  const moduleFilter = sanitizeText(req.query.module, 50);
  let rows = db.activity_logs.slice();
  if (moduleFilter && moduleFilter !== 'Semua') rows = rows.filter((l) => l.module === moduleFilter);
  if (q) {
    rows = rows.filter(
      (l) =>
        l.user_name.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q)
    );
  }
  res.json(rows.slice(0, 200));
});

// Global error handler — never leak internal stack traces or DB internals
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  void _next;
  console.error('[API Error]', err.message);
  res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba kembali.' });
});

// ============================================================
// VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
// ============================================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Buku Induk Digital berjalan pada http://localhost:${PORT}`);
  });
}

startServer();

export type RoleKey = 'super_admin' | 'admin_sekolah' | 'operator' | 'wali_kelas';

export interface Role {
  id: number;
  role_key: RoleKey;
  role_name: string;
  description: string;
  permissions: string[];
}

export interface UserRecord {
  id: number;
  username: string;
  full_name: string;
  email: string;
  phone: string;
  role_id: number;
  role_key: RoleKey;
  assigned_rombel_id: number | null;
  password_hash: string; // server-only; stripped from API responses
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export type PublicUser = Omit<UserRecord, 'password_hash'>;

export interface SchoolProfile {
  id: number;
  name: string;
  level: 'MI/SD' | 'MTs/SMP' | 'MA/SMA/SMK';
  npsn: string;
  nsm: string;
  status: 'Negeri' | 'Swasta';
  address: string;
  village: string;
  district: string;
  city: string;
  province: string;
  postal_code: string;
  phone: string;
  email: string;
  website: string;
  principal_name: string;
  principal_nip: string;
  logo_url: string;
  principal_photo_url: string;
  letterhead_text: string;
  principal_signature_text: string;
  principal_signature_url: string;
  school_stamp_url?: string;
  updated_at: string;
}

export interface AcademicYear {
  id: number;
  year_name: string; // e.g. "2025/2026"
  start_date: string;
  end_date: string;
  is_active: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface Semester {
  id: number;
  academic_year_id: number;
  name: 'Ganjil' | 'Genap';
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface SchoolClass {
  id: number;
  level_name: string; // e.g. "VII", "VIII", "IX"
  level_order: number;
  description: string;
}

export interface Rombel {
  id: number;
  class_id: number;
  academic_year_id: number;
  rombel_name: string; // e.g. "VII-A"
  homeroom_teacher_id: number | null;
  homeroom_teacher_name: string;
  capacity: number;
  room_name: string;
  created_at: string;
}

export type StudentStatus =
  | 'Aktif'
  | 'Lulus'
  | 'Pindah'
  | 'Keluar'
  | 'Pindahan Masuk'
  | 'Pindahan Keluar'
  | 'Tinggal Kelas'
  | 'Alumni'
  | 'Nonaktif';

export interface Student {
  id: number;
  nis: string;
  nisn: string;
  full_name: string;
  nickname: string;
  gender: 'L' | 'P';
  birth_place: string;
  birth_date: string;
  religion: string;
  nationality: string;
  child_order: number;
  siblings_count: number;
  daily_language: string;
  phone: string;
  email: string;
  photo_url: string;
  // Education fields
  previous_school: string;
  previous_certificate_no: string;
  previous_school_nis: string;
  entry_date: string;
  entry_year: number;
  accepted_class: string;
  status: StudentStatus;
  current_rombel_id: number | null;
  current_academic_year_id: number | null;
  // Administrative fields
  kk_number: string;
  nik: string;
  birth_certificate_no: string;
  kip_number: string;
  pkh_number: string;
  kks_number: string;
  bpjs_number: string;
  created_at: string;
  updated_at: string;
}

export interface StudentFamily {
  id: number;
  student_id: number;
  father_name: string;
  father_nik: string;
  father_education: string;
  father_occupation: string;
  father_income: string;
  father_phone: string;
  mother_name: string;
  mother_nik: string;
  mother_education: string;
  mother_occupation: string;
  mother_income: string;
  mother_phone: string;
  guardian_name: string;
  guardian_relation: string;
  guardian_phone: string;
}

export interface StudentAddress {
  id: number;
  student_id: number;
  full_address: string;
  rt_rw: string;
  village: string;
  district: string;
  city: string;
  province: string;
  postal_code: string;
  distance_to_school: string;
  transportation: string;
}

export interface StudentDocument {
  id: number;
  student_id: number;
  doc_type: string;
  doc_name: string;
  file_url: string;
  file_size: number;
  uploaded_at: string;
  uploaded_by: string;
}

export interface StudentRombelHistory {
  id: number;
  student_id: number;
  academic_year_id: number;
  rombel_id: number;
  class_name: string;
  rombel_name: string;
  academic_year_name: string;
  action_type: 'Masuk Awal' | 'Pindah Rombel' | 'Kenaikan Kelas' | 'Tinggal Kelas' | 'Pindahan Masuk' | 'Lulus';
  notes: string;
  recorded_at: string;
}

export interface AttendanceSession {
  id: number;
  session_name: string; // e.g. "Pagi (Utama)", "Siang"
  start_time: string;
  end_time: string;
  is_default: boolean;
}

export type AttendanceStatus = 'Hadir' | 'Sakit' | 'Izin' | 'Alpa';

export interface AttendanceRecord {
  id: number;
  student_id: number;
  rombel_id: number;
  academic_year_id: number;
  semester_id: number;
  session_id: number;
  attendance_date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  notes: string;
  recorded_by: string;
  updated_at: string;
}

export interface StudentTransfer {
  id: number;
  student_id: number;
  transfer_type: 'Masuk' | 'Keluar';
  origin_school: string;
  destination_school: string;
  transfer_date: string;
  reason: string;
  letter_number: string;
  target_class: string;
  document_url: string;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export interface StudentGraduation {
  id: number;
  student_id: number;
  academic_year_id: number;
  graduation_year: number;
  last_rombel_id: number | null;
  last_rombel_name: string;
  certificate_no: string; // Nomor Ijazah
  skl_no: string; // Nomor SKL
  graduation_date: string;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export interface AlumniRecord {
  id: number;
  student_id: number;
  nis: string;
  nisn: string;
  nik?: string;
  full_name: string;
  gender: 'L' | 'P';
  birth_place?: string;
  birth_date?: string;
  parent_name?: string;
  entry_year?: number | null;
  graduation_year: number;
  graduation_date?: string;
  graduation_notes?: string;
  academic_year_id?: number | null;
  academic_year?: string;
  last_rombel_name: string;
  certificate_no: string;
  skl_no: string;
  phone: string;
  email: string;
  address: string;
  current_activity: string;
  created_at: string;
}

export interface StudentStatusHistory {
  id: number;
  student_id: number;
  student_name: string;
  from_status: string;
  to_status: string;
  academic_year_id?: number | null;
  academic_year_name?: string;
  change_date: string;
  reason: string;
  notes: string;
  recorded_by: string;
  created_at?: string;
}

export type TracerStudyStatus =
  | 'Melanjutkan Studi'
  | 'Bekerja'
  | 'Wirausaha'
  | 'Kursus / Pelatihan'
  | 'Belum Bekerja'
  | 'Lainnya';

export type TracerStudyRelevance =
  | ''
  | 'Sangat Relevan'
  | 'Relevan'
  | 'Cukup'
  | 'Kurang Relevan';

export type TracerStudyIncome =
  | ''
  | 'Belum Berpenghasilan'
  | '< Rp 1.500.000'
  | 'Rp 1.500.000 - Rp 3.000.000'
  | 'Rp 3.000.000 - Rp 5.000.000'
  | '> Rp 5.000.000';

export interface TracerStudyRecord {
  id: number;
  alumni_id: number;
  alumni_name: string;
  graduation_year: number;
  status_category: TracerStudyStatus;
  institution_name: string;
  major_or_role: string;
  entry_year_or_start: string;
  city: string;
  phone: string;
  email: string;
  relevance: TracerStudyRelevance;
  satisfaction: number; // 0 (unset) or 1..5
  monthly_income: TracerStudyIncome;
  survey_date: string;
  feedback: string;
  created_at?: string;
  updated_at?: string;
}

export interface TracerFormConfig {
  school_name: string;
  school_logo_url?: string;
  is_open: boolean;
  welcome_message?: string;
}

export interface TracerSubmissionRecord {
  id: string;
  alumni_id?: number | null;
  nis_nisn?: string;
  full_name: string;
  graduation_year: number;
  last_rombel_name?: string;
  status_category: TracerStudyStatus;
  institution_name: string;
  major_or_role: string;
  entry_year_or_start: string;
  city: string;
  phone: string;
  email: string;
  relevance: TracerStudyRelevance;
  satisfaction: number;
  monthly_income: TracerStudyIncome;
  survey_date: string;
  feedback: string;
  status: 'pending';
  created_at?: string;
}

export interface StudentCardRecord {
  id: number;
  student_id: number;
  card_number: string;
  design_template: 'navy-classic' | 'emerald-modern' | 'minimal-white';
  qr_payload: string;
  issued_date: string;
  printed_by: string;
}

export interface ActivityLog {
  id: number;
  user_id: number | null;
  user_name: string;
  user_role: string;
  action: string;
  module: string;
  description: string;
  ip_address: string;
  created_at: string;
}

export interface BackupHistory {
  id: number;
  file_name: string;
  backup_type: 'SQL' | 'ZIP';
  scope: string;
  file_size: number;
  is_auto_pre_restore: boolean;
  created_by: string;
  created_at: string;
}

export interface ApplicationSettings {
  id: number;
  session_timeout_minutes: number;
  max_upload_mb: number;
  card_orientation: 'landscape' | 'portrait';
  card_per_page: number;
  card_default_template: 'navy-classic' | 'emerald-modern' | 'minimal-white';
  auto_backup_enabled: boolean;
  auto_backup_schedule: string;
  maintenance_mode: boolean;
  updated_at: string;
}

export interface StudentFull extends Student {
  family: StudentFamily | null;
  address: StudentAddress | null;
  documents: StudentDocument[];
  rombel_history: StudentRombelHistory[];
  rombel_name?: string;
  class_name?: string;
  academic_year_name?: string;
}

export interface DatabaseSchema {
  roles: Role[];
  users: UserRecord[];
  school_profile: SchoolProfile[];
  academic_years: AcademicYear[];
  semesters: Semester[];
  classes: SchoolClass[];
  rombels: Rombel[];
  students: Student[];
  student_families: StudentFamily[];
  student_addresses: StudentAddress[];
  student_documents: StudentDocument[];
  student_rombel_history: StudentRombelHistory[];
  attendance_sessions: AttendanceSession[];
  attendance: AttendanceRecord[];
  student_transfers: StudentTransfer[];
  student_graduation: StudentGraduation[];
  alumni: AlumniRecord[];
  student_cards: StudentCardRecord[];
  activity_logs: ActivityLog[];
  backup_history: BackupHistory[];
  application_settings: ApplicationSettings[];
}

export type NavModule =
  | 'dashboard'
  | 'siswa'
  | 'import-excel'
  | 'tahun-ajaran'
  | 'rombel'
  | 'absensi'
  | 'kartu-siswa'
  | 'pindahan'
  | 'siswa-keluar'
  | 'kenaikan-kelas'
  | 'alumni'
  | 'laporan'
  | 'backup'
  | 'pengaturan'
  | 'pengguna'
  | 'log-aktivitas';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import * as XLSX from 'xlsx';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { generateMySQLDumpClient } from './mysqlExportClient';
import { compressSchoolAsset, compressStudentPhoto, type SchoolAssetMode } from './imageUtils';
import {
  DEFAULT_FEMALE_PHOTO,
  DEFAULT_LOGO,
  DEFAULT_MALE_PHOTO,
  DEFAULT_PRINCIPAL_PHOTO,
  isStudentActive,
  isStudentGraduated,
  isStudentMoved,
  isStudentWithdrawn,
} from './format';
import type {
  AcademicYear,
  ActivityLog,
  AlumniRecord,
  ApplicationSettings,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  BackupHistory,
  DatabaseSchema,
  PublicUser,
  Role,
  RoleKey,
  Rombel,
  SchoolClass,
  SchoolProfile,
  Semester,
  Student,
  StudentAddress,
  StudentCardRecord,
  StudentDocument,
  StudentFamily,
  StudentFull,
  StudentGraduation,
  StudentRombelHistory,
  StudentStatus,
  StudentStatusHistory,
  StudentTransfer,
  TracerFormConfig,
  TracerStudyIncome,
  TracerStudyRecord,
  TracerStudyRelevance,
  TracerStudyStatus,
  TracerSubmissionRecord,
} from '../types';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'muhsakir844@gmail.com';

const STATIC_ROLES: Role[] = [
  {
    id: 1,
    role_key: 'super_admin',
    role_name: 'Super Admin',
    description: 'Akses penuh ke seluruh sistem, manajemen pengguna, konfigurasi, backup, dan restore.',
    permissions: ['*'],
  },
  {
    id: 2,
    role_key: 'admin_sekolah',
    role_name: 'Admin Sekolah/Madrasah',
    description: 'Mengelola data siswa, rombel, tahun ajaran, absensi, pindahan, alumni, kartu, dan laporan.',
    permissions: [
      'dashboard', 'siswa', 'import-excel', 'tahun-ajaran', 'rombel', 'absensi',
      'kartu-siswa', 'pindahan', 'kenaikan-kelas', 'alumni', 'laporan',
    ],
  },
  {
    id: 3,
    role_key: 'operator',
    role_name: 'Operator',
    description: 'Input dan perbarui data siswa, unggah dokumen administrasi, serta import data Excel.',
    permissions: ['dashboard', 'siswa', 'import-excel', 'laporan'],
  },
  {
    id: 4,
    role_key: 'wali_kelas',
    role_name: 'Wali Kelas',
    description: 'Melihat siswa pada rombel binaan, mengelola absensi harian, rekap kehadiran, dan cetak daftar rombel.',
    permissions: ['dashboard', 'siswa:rombel', 'absensi', 'laporan:rombel'],
  },
];

const ROLE_ID_MAP: Record<RoleKey | 'pending', number> = {
  super_admin: 1,
  admin_sekolah: 2,
  operator: 3,
  wali_kelas: 4,
  pending: 0,
};

let seqCounter = 0;
function nextNumId(): number {
  seqCounter = (seqCounter + 1) % 1000;
  return Date.now() * 100 + (seqCounter % 100);
}

function trunc(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

function currentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Anda harus masuk terlebih dahulu.');
  return uid;
}

function stripSystemFields<T extends Record<string, unknown>>(obj: T): T {
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'createdAt' || k === 'updatedAt' || k === 'createdBy') continue;
    if (v !== undefined) copy[k] = v;
  }
  return copy as T;
}

export interface ExtendedPublicUser extends PublicUser {
  uid?: string;
  is_pending?: boolean;
}

let cachedProfile: ExtendedPublicUser | null = null;
let cachedProfileUid: string | null = null;

export function clearFirebaseBackendCache(): void {
  cachedProfile = null;
  cachedProfileUid = null;
}

async function listCol<T>(path: string, maxItems = 400): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, path), limit(maxItems)));
    return snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>) }) as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function listStudentsScoped(
  user: ExtendedPublicUser
): Promise<Array<Student & { family?: StudentFamily | null; address?: StudentAddress | null }>> {
  const path = 'students';
  try {
    if (user.role_key === 'wali_kelas') {
      if (!user.assigned_rombel_id) return [];
      const snap = await getDocs(
        query(collection(db, path), where('current_rombel_id', '==', user.assigned_rombel_id), limit(300))
      );
      return snap.docs.map((d) => d.data() as Student & { family?: StudentFamily | null; address?: StudentAddress | null });
    }
    const snap = await getDocs(query(collection(db, path), limit(500)));
    return snap.docs.map((d) => d.data() as Student & { family?: StudentFamily | null; address?: StudentAddress | null });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function listAttendanceScoped(user: ExtendedPublicUser, rombelId?: number): Promise<AttendanceRecord[]> {
  const path = 'attendance';
  try {
    if (user.role_key === 'wali_kelas') {
      if (!user.assigned_rombel_id) return [];
      const snap = await getDocs(
        query(collection(db, path), where('rombel_id', '==', user.assigned_rombel_id), limit(500))
      );
      return snap.docs.map((d) => d.data() as AttendanceRecord);
    }
    if (rombelId) {
      const snap = await getDocs(
        query(collection(db, path), where('rombel_id', '==', rombelId), limit(500))
      );
      return snap.docs.map((d) => d.data() as AttendanceRecord);
    }
    const snap = await getDocs(query(collection(db, path), limit(500)));
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function getSchoolProfile(): Promise<SchoolProfile | null> {
  const path = 'school_config/profile';
  try {
    const snap = await getDoc(doc(db, 'school_config', 'profile'));
    if (!snap.exists()) return null;
    const d = snap.data() as SchoolProfile & { updatedAt?: { toDate?: () => Date } };
    return {
      ...d,
      updated_at: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function getAppSettings(): Promise<ApplicationSettings> {
  const path = 'school_config/settings';
  try {
    const snap = await getDoc(doc(db, 'school_config', 'settings'));
    if (!snap.exists()) {
      return {
        id: 1,
        session_timeout_minutes: 60,
        max_upload_mb: 5,
        card_orientation: 'landscape',
        card_per_page: 8,
        card_default_template: 'navy-classic',
        auto_backup_enabled: false,
        auto_backup_schedule: 'weekly',
        maintenance_mode: false,
        updated_at: new Date().toISOString(),
      };
    }
    const d = snap.data() as ApplicationSettings & { updatedAt?: { toDate?: () => Date } };
    return {
      ...d,
      updated_at: d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function logActivity(
  user: ExtendedPublicUser,
  action: string,
  module: string,
  description: string
): Promise<void> {
  if (!user.is_active || user.is_pending) return;
  const uid = currentUid();
  const id = nextNumId();
  const path = `activity_logs/${id}`;
  try {
    await setDoc(doc(db, 'activity_logs', String(id)), {
      id,
      user_id: user.id,
      user_name: trunc(user.full_name, 140),
      user_role: trunc(user.role_key, 40),
      action: trunc(action, 64),
      module: trunc(module, 64),
      description: trunc(description, 400),
      ip_address: 'firebase-client',
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal logging failure
  }
}

export async function ensureUserProfile(): Promise<ExtendedPublicUser> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.email) {
    throw new Error('Silakan masuk dengan akun Google terlebih dahulu.');
  }
  const uid = fbUser.uid;
  const isBootstrap = fbUser.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && fbUser.emailVerified;
  const path = `user_profiles/${uid}`;

  try {
    const snap = await getDoc(doc(db, 'user_profiles', uid));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const roleKeyRaw = String(data.role_key || 'pending');
      const isPending = roleKeyRaw === 'pending' || !data.is_active;
      const profile: ExtendedPublicUser = {
        id: Number(data.id || 1),
        uid,
        username: String(data.username || fbUser.email.split('@')[0]),
        full_name: String(data.full_name || fbUser.displayName || 'Pengguna'),
        email: String(data.email || fbUser.email),
        phone: String(data.phone || ''),
        role_id: Number(data.role_id ?? (isBootstrap ? 1 : 0)),
        role_key: (isBootstrap ? 'super_admin' : (roleKeyRaw === 'pending' ? 'operator' : roleKeyRaw)) as RoleKey,
        assigned_rombel_id: data.assigned_rombel_id ? Number(data.assigned_rombel_id) : null,
        is_active: isBootstrap ? true : Boolean(data.is_active),
        is_pending: isBootstrap ? false : isPending,
        last_login_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      };
      // Update last_login_at softly (once per session)
      if (cachedProfileUid !== uid) {
        updateDoc(doc(db, 'user_profiles', uid), {
          last_login_at: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      cachedProfile = profile;
      cachedProfileUid = uid;
      if (isBootstrap) {
        await ensureInitialSchoolConfig(uid);
      }
      return profile;
    }

    // Create new profile
    const newId = nextNumId();
    const username = trunc(fbUser.email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, ''), 80) || 'pengguna';
    const fullName = trunc(fbUser.displayName || username, 140);
    const nowIso = new Date().toISOString();
    const roleKey = isBootstrap ? 'super_admin' : 'pending';
    const roleId = ROLE_ID_MAP[roleKey];
    const isActive = isBootstrap;

    await setDoc(doc(db, 'user_profiles', uid), {
      id: newId,
      uid,
      username,
      full_name: fullName,
      email: trunc(fbUser.email, 160),
      phone: '',
      role_id: roleId,
      role_key: roleKey,
      assigned_rombel_id: null,
      is_active: isActive,
      last_login_at: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (isBootstrap) {
      await ensureInitialSchoolConfig(uid);
    }

    const profile: ExtendedPublicUser = {
      id: newId,
      uid,
      username,
      full_name: fullName,
      email: fbUser.email,
      phone: '',
      role_id: roleId,
      role_key: isBootstrap ? 'super_admin' : 'operator',
      assigned_rombel_id: null,
      is_active: isActive,
      is_pending: !isActive,
      last_login_at: nowIso,
      created_at: nowIso,
    };
    cachedProfile = profile;
    cachedProfileUid = uid;
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function getCurrentUserProfile(): Promise<ExtendedPublicUser> {
  const uid = currentUid();
  if (cachedProfile && cachedProfileUid === uid) return cachedProfile;
  return ensureUserProfile();
}

async function ensureInitialSchoolConfig(uid: string): Promise<void> {
  const metaSnap = await getDoc(doc(db, 'school_config', 'meta'));
  if (metaSnap.exists()) return;

  const batch = writeBatch(db);
  batch.set(doc(db, 'school_config', 'profile'), {
    id: 1,
    name: 'MTs Negeri 1 Nusantara',
    level: 'MTs/SMP',
    npsn: '20268901',
    nsm: '121132010001',
    status: 'Negeri',
    address: 'Jl. Pendidikan No. 45, Kompleks Madrasah Terpadu',
    village: 'Sukamaju',
    district: 'Cibinong',
    city: 'Kabupaten Bogor',
    province: 'Jawa Barat',
    postal_code: '16913',
    phone: '(021) 8754321',
    email: 'tatausaha@mtsn1nusantara.sch.id',
    website: 'https://mtsn1nusantara.sch.id',
    principal_name: 'Drs. H. Mulyadi Rahman, M.Pd',
    principal_nip: '197405121999031004',
    logo_url: DEFAULT_LOGO,
    principal_photo_url: DEFAULT_PRINCIPAL_PHOTO,
    letterhead_text: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA · KANTOR KABUPATEN BOGOR',
    principal_signature_text: 'Kepala Madrasah',
    principal_signature_url: '',
    school_stamp_url: '',
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'school_config', 'settings'), {
    id: 1,
    session_timeout_minutes: 60,
    max_upload_mb: 5,
    card_orientation: 'landscape',
    card_per_page: 8,
    card_default_template: 'navy-classic',
    auto_backup_enabled: false,
    auto_backup_schedule: 'weekly',
    maintenance_mode: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'academic_years', '1'), {
    id: 1,
    year_name: '2025/2026',
    start_date: '2025-07-14',
    end_date: '2026-06-20',
    is_active: true,
    is_archived: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'semesters', '1'), {
    id: 1,
    academic_year_id: 1,
    name: 'Ganjil',
    start_date: '2025-07-14',
    end_date: '2025-12-20',
    is_active: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'semesters', '2'), {
    id: 2,
    academic_year_id: 1,
    name: 'Genap',
    start_date: '2026-01-05',
    end_date: '2026-06-20',
    is_active: false,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const [id, name, order] of [
    [1, 'VII', 1],
    [2, 'VIII', 2],
    [3, 'IX', 3],
  ] as const) {
    batch.set(doc(db, 'classes', String(id)), {
      id,
      level_name: name,
      level_order: order,
      description: `Kelas ${name}`,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const [id, classId, rombelName, teacher] of [
    [1, 1, 'VII-A', 'Budi Santoso, S.Pd'],
    [2, 2, 'VIII-A', 'Siti Rahmawati, S.Pd'],
    [3, 3, 'IX-A', 'H. Ridwan Hakim, S.Ag'],
  ] as const) {
    batch.set(doc(db, 'rombels', String(id)), {
      id,
      class_id: classId,
      academic_year_id: 1,
      rombel_name: rombelName,
      homeroom_teacher_id: null,
      homeroom_teacher_name: teacher,
      capacity: 32,
      room_name: `Ruang ${rombelName}`,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'attendance_sessions', '1'), {
    id: 1,
    session_name: 'Pagi (Utama)',
    start_time: '07:00',
    end_time: '12:30',
    is_default: true,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'school_config', 'meta'), {
    seeded: true,
    seedVersion: 1,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function seedSampleStudentsOnce(): Promise<{ added: number }> {
  const user = await getCurrentUserProfile();
  if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
    throw new Error('Hanya Admin yang dapat memuat data contoh.');
  }
  const uid = currentUid();
  const existing = await listStudentsScoped(user);
  if (existing.length > 0) {
    return { added: 0 };
  }

  const samples: Array<{
    nis: string; nisn: string; name: string; gender: 'L' | 'P'; rombelId: number; birthPlace: string; birthDate: string; father: string; mother: string;
  }> = [
    { nis: '2025001', nisn: '0123456701', name: 'Muhammad Rizki Ramadhan', gender: 'L', rombelId: 1, birthPlace: 'Bogor', birthDate: '2013-07-18', father: 'H. Abdullah Malik', mother: 'Hj. Nurhayati' },
    { nis: '2025002', nisn: '0123456702', name: 'Aisyah Putri Azzahra', gender: 'P', rombelId: 1, birthPlace: 'Depok', birthDate: '2013-04-12', father: 'Dedi Supriyadi', mother: 'Siti Aminah' },
    { nis: '2025003', nisn: '0123456703', name: 'Fathan Al-Farizi', gender: 'L', rombelId: 1, birthPlace: 'Jakarta', birthDate: '2013-09-03', father: 'Ahmad Fauzan', mother: 'Rina Marlina' },
    { nis: '2025004', nisn: '0123456704', name: 'Nadia Safira Khairunnisa', gender: 'P', rombelId: 2, birthPlace: 'Bogor', birthDate: '2012-11-22', father: 'Taufik Hidayat', mother: 'Lilis Suryani' },
    { nis: '2025005', nisn: '0123456705', name: 'Bagas Pratama Wijaya', gender: 'L', rombelId: 2, birthPlace: 'Bandung', birthDate: '2012-02-15', father: 'Slamet Riyadi', mother: 'Dewi Sartika' },
    { nis: '2025006', nisn: '0123456706', name: 'Zahra Maulida Hasanah', gender: 'P', rombelId: 3, birthPlace: 'Bogor', birthDate: '2011-08-09', father: 'M. Yusuf', mother: 'Khadijah' },
  ];

  const batch = writeBatch(db);
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const id = nextNumId() + i;
    batch.set(doc(db, 'students', String(id)), {
      id,
      nis: s.nis,
      nisn: s.nisn,
      full_name: s.name,
      nickname: s.name.split(' ')[0],
      gender: s.gender,
      birth_place: s.birthPlace,
      birth_date: s.birthDate,
      religion: 'Islam',
      nationality: 'Indonesia',
      child_order: 1,
      siblings_count: 2,
      daily_language: 'Bahasa Indonesia',
      phone: '08120000000' + (i + 1),
      email: '',
      photo_url: s.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO,
      previous_school: 'MI Negeri 1 Bogor',
      previous_certificate_no: `DN-02/MI/2025/00${i + 1}`,
      previous_school_nis: `1900${i + 1}`,
      entry_date: '2025-07-14',
      entry_year: 2025,
      accepted_class: s.rombelId === 1 ? 'VII' : s.rombelId === 2 ? 'VIII' : 'IX',
      status: 'Aktif',
      current_rombel_id: s.rombelId,
      current_academic_year_id: 1,
      kk_number: '',
      nik: '',
      birth_certificate_no: '',
      kip_number: '',
      pkh_number: '',
      kks_number: '',
      bpjs_number: '',
      family: {
        father_name: s.father,
        mother_name: s.mother,
        father_occupation: 'Karyawan Swasta',
        mother_occupation: 'Ibu Rumah Tangga',
      },
      address: {
        full_address: 'Jl. Melati No. ' + (10 + i),
        village: 'Sukamaju',
        district: 'Cibinong',
        city: 'Kabupaten Bogor',
        province: 'Jawa Barat',
        postal_code: '16913',
      },
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await logActivity(user, 'SEED', 'SISWA', `Memuat ${samples.length} data contoh siswa awal.`);
  return { added: samples.length };
}

function enrichStudent(
  st: Student & { family?: Partial<StudentFamily> | null; address?: Partial<StudentAddress> | null },
  rombels: Rombel[],
  classes: SchoolClass[],
  years: AcademicYear[],
  documents: StudentDocument[] = [],
  rombel_history: StudentRombelHistory[] = []
): StudentFull {
  const rombel = rombels.find((r) => r.id === st.current_rombel_id);
  const cls = rombel ? classes.find((c) => c.id === rombel.class_id) : undefined;
  const yr = years.find((y) => y.id === st.current_academic_year_id);
  return {
    ...st,
    family: st.family ? ({ id: st.id, student_id: st.id, father_name: '', father_nik: '', father_education: '', father_occupation: '', father_income: '', father_phone: '', mother_name: '', mother_nik: '', mother_education: '', mother_occupation: '', mother_income: '', mother_phone: '', guardian_name: '', guardian_relation: '', guardian_phone: '', ...st.family } as StudentFamily) : null,
    address: st.address ? ({ id: st.id, student_id: st.id, full_address: '', rt_rw: '', village: '', district: '', city: '', province: '', postal_code: '', distance_to_school: '', transportation: '', ...st.address } as StudentAddress) : null,
    documents,
    rombel_history,
    rombel_name: rombel?.rombel_name || '-',
    class_name: cls?.level_name || st.accepted_class || '-',
    academic_year_name: yr?.year_name || '-',
  };
}

function buildCompactFamilyMap(raw?: Record<string, unknown> | null): Record<string, string> {
  if (!raw) return {};
  const keys = [
    'father_name', 'father_nik', 'father_education', 'father_occupation', 'father_income', 'father_phone',
    'mother_name', 'mother_nik', 'mother_education', 'mother_occupation', 'mother_income', 'mother_phone',
    'guardian_name', 'guardian_relation', 'guardian_phone',
  ];
  const out: Record<string, string> = {};
  for (const k of keys) {
    if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') {
      out[k] = trunc(raw[k], 140);
    }
  }
  return out;
}

function buildCompactAddressMap(raw?: Record<string, unknown> | null): Record<string, string> {
  if (!raw) return {};
  const keys = [
    'full_address', 'rt_rw', 'village', 'district', 'city', 'province',
    'postal_code', 'distance_to_school', 'transportation',
  ];
  const out: Record<string, string> = {};
  for (const k of keys) {
    if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') {
      out[k] = trunc(raw[k], 240);
    }
  }
  return out;
}

function parseBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

function sanitizeStudentDoc(body: Record<string, unknown>, id: number) {
  return {
    id,
    nis: trunc(body.nis, 40),
    nisn: trunc(body.nisn, 40),
    full_name: trunc(body.full_name, 160),
    nickname: trunc(body.nickname, 60),
    gender: (body.gender === 'P' ? 'P' : 'L') as 'L' | 'P',
    birth_place: trunc(body.birth_place, 100),
    birth_date: trunc(body.birth_date, 32),
    religion: trunc(body.religion || 'Islam', 40),
    nationality: trunc(body.nationality || 'Indonesia', 60),
    child_order: Number(body.child_order || 1),
    siblings_count: Number(body.siblings_count || 0),
    daily_language: trunc(body.daily_language || 'Bahasa Indonesia', 80),
    phone: trunc(body.phone, 40),
    email: trunc(body.email, 140),
    photo_url: trunc(
      body.photo_url || (body.gender === 'P' ? DEFAULT_FEMALE_PHOTO : DEFAULT_MALE_PHOTO),
      48000
    ),
    previous_school: trunc(body.previous_school, 160),
    previous_certificate_no: trunc(body.previous_certificate_no, 80),
    previous_school_nis: trunc(body.previous_school_nis, 40),
    entry_date: trunc(body.entry_date || new Date().toISOString().slice(0, 10), 32),
    entry_year: Number(body.entry_year || new Date().getFullYear()),
    accepted_class: trunc(body.accepted_class, 40),
    status: (['Aktif', 'Lulus', 'Pindah', 'Keluar', 'Pindahan Masuk', 'Pindahan Keluar', 'Tinggal Kelas', 'Alumni', 'Nonaktif'].includes(
      String(body.status)
    )
      ? String(body.status)
      : 'Aktif') as StudentStatus,
    current_rombel_id: body.current_rombel_id ? Number(body.current_rombel_id) : null,
    current_academic_year_id: body.current_academic_year_id ? Number(body.current_academic_year_id) : null,
    kk_number: trunc(body.kk_number, 40),
    nik: trunc(body.nik, 40),
    birth_certificate_no: trunc(body.birth_certificate_no, 80),
    kip_number: trunc(body.kip_number, 60),
    pkh_number: trunc(body.pkh_number, 60),
    kks_number: trunc(body.kks_number, 60),
    bpjs_number: trunc(body.bpjs_number, 60),
    family: buildCompactFamilyMap((body.family as Record<string, unknown>) || body),
    address: buildCompactAddressMap((body.address as Record<string, unknown>) || body),
  };
}

function buildWorkbookBlob(rows: Record<string, unknown>[], sheetName = 'Data'): Blob {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// Canonical 53-column mapping matching EMPTY_FORM in StudentsModule.tsx (100% synced)
interface StudentExcelCol {
  header: string;
  section: 'identitas' | 'keluarga' | 'alamat' | 'pendidikan' | 'admin';
  key: string;
  aliases?: string[];
  width: number;
  example: string | number;
}

const STUDENT_EXCEL_COLUMNS: StudentExcelCol[] = [
  // Identitas Siswa (15)
  { header: 'NIS', section: 'identitas', key: 'nis', aliases: ['nis'], width: 14, example: '2025999' },
  { header: 'NISN', section: 'identitas', key: 'nisn', aliases: ['nisn'], width: 15, example: '0123456999' },
  { header: 'NIK Siswa', section: 'identitas', key: 'nik', aliases: ['NIK', 'nik', 'NIK Siswa'], width: 20, example: '3201011005130001' },
  { header: 'Nama Lengkap', section: 'identitas', key: 'full_name', aliases: ['full_name', 'nama'], width: 28, example: 'Ahmad Rizky Pratama' },
  { header: 'Nama Panggilan', section: 'identitas', key: 'nickname', aliases: ['nickname'], width: 16, example: 'Rizky' },
  { header: 'Jenis Kelamin (L/P)', section: 'identitas', key: 'gender', aliases: ['Jenis Kelamin', 'JK', 'gender'], width: 18, example: 'L' },
  { header: 'Tempat Lahir', section: 'identitas', key: 'birth_place', aliases: ['birth_place'], width: 16, example: 'Bogor' },
  { header: 'Tanggal Lahir (YYYY-MM-DD)', section: 'identitas', key: 'birth_date', aliases: ['Tanggal Lahir', 'birth_date'], width: 24, example: '2013-05-10' },
  { header: 'Agama', section: 'identitas', key: 'religion', aliases: ['religion'], width: 14, example: 'Islam' },
  { header: 'Kewarganegaraan', section: 'identitas', key: 'nationality', aliases: ['nationality'], width: 16, example: 'Indonesia' },
  { header: 'Anak Ke', section: 'identitas', key: 'child_order', aliases: ['Anak Keberapa', 'child_order'], width: 10, example: 1 },
  { header: 'Jumlah Saudara', section: 'identitas', key: 'siblings_count', aliases: ['siblings_count'], width: 15, example: 2 },
  { header: 'Bahasa Sehari-hari', section: 'identitas', key: 'daily_language', aliases: ['daily_language'], width: 20, example: 'Bahasa Indonesia' },
  { header: 'No. HP Siswa', section: 'identitas', key: 'phone', aliases: ['Nomor HP Siswa', 'phone'], width: 16, example: '081234567890' },
  { header: 'Email Siswa', section: 'identitas', key: 'email', aliases: ['email'], width: 24, example: 'rizky@contoh.sch.id' },
  // Data Keluarga (15)
  { header: 'Nama Ayah', section: 'keluarga', key: 'father_name', aliases: ['father_name'], width: 24, example: 'H. Abdullah' },
  { header: 'NIK Ayah', section: 'keluarga', key: 'father_nik', aliases: ['father_nik'], width: 20, example: '3201010101800001' },
  { header: 'Pendidikan Ayah', section: 'keluarga', key: 'father_education', aliases: ['father_education'], width: 16, example: 'S1' },
  { header: 'Pekerjaan Ayah', section: 'keluarga', key: 'father_occupation', aliases: ['father_occupation'], width: 18, example: 'Karyawan Swasta' },
  { header: 'Penghasilan Ayah', section: 'keluarga', key: 'father_income', aliases: ['father_income'], width: 18, example: 'Rp 3.000.000 - Rp 5.000.000' },
  { header: 'No. HP Ayah', section: 'keluarga', key: 'father_phone', aliases: ['Nomor HP Ayah', 'father_phone'], width: 16, example: '081211112222' },
  { header: 'Nama Ibu', section: 'keluarga', key: 'mother_name', aliases: ['mother_name'], width: 24, example: 'Hj. Siti Aminah' },
  { header: 'NIK Ibu', section: 'keluarga', key: 'mother_nik', aliases: ['mother_nik'], width: 20, example: '3201015505830002' },
  { header: 'Pendidikan Ibu', section: 'keluarga', key: 'mother_education', aliases: ['mother_education'], width: 16, example: 'SMA/SMK' },
  { header: 'Pekerjaan Ibu', section: 'keluarga', key: 'mother_occupation', aliases: ['mother_occupation'], width: 18, example: 'Ibu Rumah Tangga' },
  { header: 'Penghasilan Ibu', section: 'keluarga', key: 'mother_income', aliases: ['mother_income'], width: 18, example: '-' },
  { header: 'No. HP Ibu', section: 'keluarga', key: 'mother_phone', aliases: ['Nomor HP Ibu', 'mother_phone'], width: 16, example: '081233334444' },
  { header: 'Nama Wali', section: 'keluarga', key: 'guardian_name', aliases: ['guardian_name'], width: 20, example: '' },
  { header: 'Hubungan Wali', section: 'keluarga', key: 'guardian_relation', aliases: ['Hubungan dengan Wali', 'guardian_relation'], width: 16, example: '' },
  { header: 'No. HP Wali', section: 'keluarga', key: 'guardian_phone', aliases: ['Nomor HP Wali', 'guardian_phone'], width: 16, example: '' },
  // Data Alamat (9)
  { header: 'Alamat Lengkap', section: 'alamat', key: 'full_address', aliases: ['full_address'], width: 30, example: 'Jl. Pendidikan No. 12' },
  { header: 'RT/RW', section: 'alamat', key: 'rt_rw', aliases: ['rt_rw'], width: 10, example: '002/005' },
  { header: 'Desa/Kelurahan', section: 'alamat', key: 'village', aliases: ['village'], width: 18, example: 'Sukamaju' },
  { header: 'Kecamatan', section: 'alamat', key: 'district', aliases: ['district'], width: 18, example: 'Cibinong' },
  { header: 'Kabupaten/Kota', section: 'alamat', key: 'city', aliases: ['city'], width: 20, example: 'Kabupaten Bogor' },
  { header: 'Provinsi', section: 'alamat', key: 'province', aliases: ['province'], width: 18, example: 'Jawa Barat' },
  { header: 'Kode Pos', section: 'alamat', key: 'postal_code', aliases: ['postal_code'], width: 12, example: '16913' },
  { header: 'Jarak ke Sekolah', section: 'alamat', key: 'distance_to_school', aliases: ['Jarak Rumah ke Sekolah', 'distance_to_school'], width: 18, example: '1.5 km' },
  { header: 'Transportasi', section: 'alamat', key: 'transportation', aliases: ['Transportasi ke Sekolah', 'transportation'], width: 18, example: 'Sepeda Motor' },
  // Data Pendidikan (8)
  { header: 'Asal Sekolah', section: 'pendidikan', key: 'previous_school', aliases: ['previous_school'], width: 24, example: 'MI Negeri 1 Bogor' },
  { header: 'No. Ijazah Sebelumnya', section: 'pendidikan', key: 'previous_certificate_no', aliases: ['previous_certificate_no'], width: 22, example: 'DN-02/MI/2025/009' },
  { header: 'NIS Sekolah Asal', section: 'pendidikan', key: 'previous_school_nis', aliases: ['previous_school_nis'], width: 18, example: '19009' },
  { header: 'Tanggal Masuk (YYYY-MM-DD)', section: 'pendidikan', key: 'entry_date', aliases: ['Tanggal Masuk', 'entry_date'], width: 24, example: '2025-07-14' },
  { header: 'Tahun Masuk', section: 'pendidikan', key: 'entry_year', aliases: ['entry_year'], width: 13, example: 2025 },
  { header: 'Diterima di Kelas', section: 'pendidikan', key: 'accepted_class', aliases: ['accepted_class'], width: 17, example: 'VII' },
  { header: 'Status Siswa', section: 'pendidikan', key: 'status', aliases: ['Status', 'status'], width: 16, example: 'Aktif' },
  { header: 'Rombel Saat Ini', section: 'pendidikan', key: 'rombel_name', aliases: ['Rombel', 'rombel_name'], width: 16, example: 'VII-A' },
  // Data Administrasi (6)
  { header: 'No. Kartu Keluarga (KK)', section: 'admin', key: 'kk_number', aliases: ['No. KK', 'kk_number'], width: 22, example: '3201011001100001' },
  { header: 'No. Akta Kelahiran', section: 'admin', key: 'birth_certificate_no', aliases: ['birth_certificate_no'], width: 22, example: '3201-LU-10052013-0001' },
  { header: 'No. KIP', section: 'admin', key: 'kip_number', aliases: ['kip_number'], width: 16, example: '' },
  { header: 'No. PKH', section: 'admin', key: 'pkh_number', aliases: ['pkh_number'], width: 16, example: '' },
  { header: 'No. KKS', section: 'admin', key: 'kks_number', aliases: ['kks_number'], width: 16, example: '' },
  { header: 'No. BPJS/KIS', section: 'admin', key: 'bpjs_number', aliases: ['bpjs_number'], width: 16, example: '0001234567890' },
];

function formatExcelCellValue(raw: unknown, isDate = false): string {
  if (raw === null || raw === undefined) return '';
  if (isDate && typeof raw === 'number' && raw > 20000 && raw < 80000) {
    // Convert Excel serial date to YYYY-MM-DD
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return String(raw).trim();
}

function readExcelField(row: Record<string, unknown>, col: StudentExcelCol): string {
  const isDate = col.key === 'birth_date' || col.key === 'entry_date';
  if (Object.prototype.hasOwnProperty.call(row, col.header) && row[col.header] !== '') {
    return formatExcelCellValue(row[col.header], isDate);
  }
  if (col.aliases) {
    for (const alias of col.aliases) {
      if (Object.prototype.hasOwnProperty.call(row, alias) && row[alias] !== '') {
        return formatExcelCellValue(row[alias], isDate);
      }
    }
  }
  // Case-insensitive trimmed header fallback
  const target = col.header.toLowerCase();
  const aliasSet = new Set((col.aliases || []).map((a) => a.toLowerCase()));
  for (const [k, v] of Object.entries(row)) {
    const kn = k.trim().toLowerCase();
    if (kn === target || aliasSet.has(kn)) {
      return formatExcelCellValue(v, isDate);
    }
  }
  return '';
}

function studentToExcelRow(
  st: Student & { family?: Partial<StudentFamily> | null; address?: Partial<StudentAddress> | null },
  rombelName: string
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const col of STUDENT_EXCEL_COLUMNS) {
    if (col.section === 'keluarga') {
      row[col.header] = st.family ? (st.family as Record<string, unknown>)[col.key] ?? '' : '';
    } else if (col.section === 'alamat') {
      row[col.header] = st.address ? (st.address as Record<string, unknown>)[col.key] ?? '' : '';
    } else if (col.key === 'rombel_name') {
      row[col.header] = rombelName;
    } else {
      row[col.header] = (st as unknown as Record<string, unknown>)[col.key] ?? '';
    }
  }
  return row;
}

function buildStudentTemplateBlob(rombels: Rombel[]): Blob {
  const wb = XLSX.utils.book_new();
  const exampleRow: Record<string, unknown> = {};
  for (const col of STUDENT_EXCEL_COLUMNS) {
    if (col.key === 'rombel_name') {
      exampleRow[col.header] = rombels[0]?.rombel_name || 'VII-A';
    } else {
      exampleRow[col.header] = col.example;
    }
  }
  const wsData = XLSX.utils.json_to_sheet([exampleRow]);
  wsData['!cols'] = STUDENT_EXCEL_COLUMNS.map((c) => ({ wch: c.width }));
  XLSX.utils.book_append_sheet(wb, wsData, 'Template Siswa');

  const rombelListText = rombels.map((r) => r.rombel_name).join(', ') || 'VII-A, VIII-A, IX-A';
  const guideRows = [
    { Bagian: 'Identitas', Kolom: 'NIS, Nama Lengkap, Jenis Kelamin (L/P)', Keterangan: 'WAJIB diisi. NIS tidak boleh duplikat.' },
    { Bagian: 'Identitas', Kolom: 'NISN', Keterangan: 'Opsional (10 digit). Tidak boleh duplikat jika diisi.' },
    { Bagian: 'Identitas', Kolom: 'Jenis Kelamin (L/P)', Keterangan: 'Isi L (Laki-laki) atau P (Perempuan).' },
    { Bagian: 'Identitas / Pendidikan', Kolom: 'Tanggal Lahir / Tanggal Masuk', Keterangan: 'Format YYYY-MM-DD (contoh: 2013-05-10).' },
    { Bagian: 'Pendidikan', Kolom: 'Status Siswa', Keterangan: 'Aktif, Pindahan Masuk, Pindahan Keluar, Lulus, Tinggal Kelas, Alumni, Nonaktif.' },
    { Bagian: 'Pendidikan', Kolom: 'Rombel Saat Ini', Keterangan: `Gunakan nama rombel terdaftar: ${rombelListText}` },
    { Bagian: 'NIK / KK / No. HP', Kolom: 'NIK, KK, NISN, No. HP', Keterangan: 'Tambahkan tanda petik tunggal (\') di depan di Excel jika angka panjang terpotong.' },
    { Bagian: 'Catatan', Kolom: 'Baris Contoh', Keterangan: 'Hapus atau timpa baris contoh nomor 2 sebelum mengunggah file.' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 24 }, { wch: 34 }, { wch: 68 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// Canonical 12-column mapping for Import Data Alumni
const ALUMNI_EXCEL_COLUMNS: Array<{
  header: string;
  key: string;
  aliases: string[];
  width: number;
}> = [
  { header: 'NIS/NISN', key: 'nis_nisn', aliases: ['NIS / NISN', 'NIS/ NISN', 'NIS /NISN', 'NISN/NIS', 'nis_nisn'], width: 24 },
  { header: 'NIK', key: 'nik', aliases: ['NIK Siswa', 'NIK Alumni', 'nik'], width: 20 },
  { header: 'Nama Lengkap', key: 'full_name', aliases: ['Nama', 'Nama Alumni', 'Nama Siswa', 'full_name'], width: 28 },
  { header: 'Jenis Kelamin', key: 'gender', aliases: ['Jenis Kelamin (L/P)', 'JK', 'L/P', 'gender'], width: 16 },
  { header: 'Tempat Lahir', key: 'birth_place', aliases: ['Tmp Lahir', 'birth_place'], width: 18 },
  { header: 'Tanggal Lahir', key: 'birth_date', aliases: ['Tanggal Lahir (YYYY-MM-DD)', 'Tgl Lahir', 'birth_date'], width: 18 },
  { header: 'Nama Orang Tua', key: 'parent_name', aliases: ['Orang Tua', 'Nama Ortu', 'Nama Ayah', 'Nama Wali', 'Nama Orang Tua/Wali', 'parent_name'], width: 24 },
  { header: 'Alamat', key: 'address', aliases: ['Alamat Lengkap', 'Alamat Domisili', 'address'], width: 32 },
  { header: 'Kelas Terakhir', key: 'last_rombel_name', aliases: ['Kelas', 'Rombel Terakhir', 'Rombel', 'last_rombel_name'], width: 16 },
  { header: 'Tahun Masuk', key: 'entry_year', aliases: ['Thn Masuk', 'entry_year'], width: 14 },
  { header: 'Tahun Lulus', key: 'graduation_year', aliases: ['Thn Lulus', 'graduation_year'], width: 14 },
  { header: 'Tahun Ajaran', key: 'academic_year', aliases: ['TA', 'Tahun Pelajaran', 'TP', 'academic_year'], width: 16 },
];

function readRowValueByAliases(row: Record<string, unknown>, primary: string, aliases: string[] = []): string {
  const clean = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/^'+/, '').trim());
  if (Object.prototype.hasOwnProperty.call(row, primary)) {
    const val = clean(row[primary]);
    if (val) return val;
  }
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(row, alias)) {
      const val = clean(row[alias]);
      if (val) return val;
    }
  }
  const targets = new Set([primary, ...aliases].map((s) => s.trim().toLowerCase()));
  for (const [k, v] of Object.entries(row)) {
    if (targets.has(k.trim().toLowerCase())) {
      const val = clean(v);
      if (val) return val;
    }
  }
  return '';
}

function parseNisNisnCell(combined: string, sepNis: string, sepNisn: string): { nis: string; nisn: string; display: string } {
  const cleanPart = (s: string) => s.replace(/^'+/, '').trim().replace(/^-$/, '').trim();
  const cNis = cleanPart(sepNis);
  const cNisn = cleanPart(sepNisn);
  if (cNis || cNisn) {
    return {
      nis: cNis,
      nisn: cNisn,
      display: [cNis, cNisn].filter(Boolean).join(' / '),
    };
  }
  const raw = cleanPart(combined);
  if (!raw) return { nis: '', nisn: '', display: '' };
  const parts = raw
    .split(/[/|;]+/)
    .map((p) => cleanPart(p))
    .filter(Boolean);
  if (parts.length >= 2) {
    return { nis: parts[0], nisn: parts[1], display: `${parts[0]} / ${parts[1]}` };
  }
  const single = parts[0] || '';
  if (/^\d{10}$/.test(single)) {
    return { nis: '', nisn: single, display: single };
  }
  return { nis: single, nisn: '', display: single };
}

function normalizeAlumniDate(raw: unknown): { value: string; valid: boolean } {
  if (raw === null || raw === undefined) return { value: '', valid: true };
  if (typeof raw === 'number' && raw > 10000 && raw < 80000) {
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (!Number.isNaN(d.getTime())) {
      return { value: d.toISOString().slice(0, 10), valid: true };
    }
  }
  const s = String(raw).replace(/^'+/, '').trim();
  if (!s || s === '-') return { value: '', valid: true };

  // Pure numeric Excel serial date passed as string
  if (/^\d{5}$/.test(s)) {
    const serial = Number(s);
    if (serial > 10000 && serial < 80000) {
      const d = new Date(Math.round((serial - 25569) * 86400 * 1000));
      if (!Number.isNaN(d.getTime())) return { value: d.toISOString().slice(0, 10), valid: true };
    }
  }

  let y = 0;
  let m = 0;
  let day = 0;
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (isoMatch) {
    y = Number(isoMatch[1]);
    m = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    m = Number(dmyMatch[2]);
    y = Number(dmyMatch[3]);
  } else {
    return { value: s, valid: false };
  }

  if (y < 1940 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) {
    return { value: s, valid: false };
  }
  const testDate = new Date(Date.UTC(y, m - 1, day));
  if (
    testDate.getUTCFullYear() !== y ||
    testDate.getUTCMonth() !== m - 1 ||
    testDate.getUTCDate() !== day
  ) {
    return { value: s, valid: false };
  }
  const mm = String(m).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return { value: `${y}-${mm}-${dd}`, valid: true };
}

function normalizeAlumniGender(raw: string): { value: 'L' | 'P' | ''; valid: boolean } {
  const g = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!g) return { value: '', valid: false };
  if (['l', 'lk', 'laki-laki', 'lakilaki', 'pria', 'male', 'm'].includes(g)) return { value: 'L', valid: true };
  if (['p', 'pr', 'perempuan', 'wanita', 'female', 'f'].includes(g)) return { value: 'P', valid: true };
  return { value: '', valid: false };
}

function parseYearInt(raw: string): { value: number | null; valid: boolean } {
  const s = raw.replace(/^'+/, '').trim();
  if (!s || s === '-') return { value: null, valid: true };
  if (!/^\d{4}$/.test(s)) return { value: null, valid: false };
  const n = Number(s);
  if (n < 1950 || n > 2100) return { value: null, valid: false };
  return { value: n, valid: true };
}

function buildAlumniTemplateBlob(): Blob {
  const wb = XLSX.utils.book_new();
  const sampleRows: Record<string, unknown>[] = [
    {
      'NIS/NISN': '2022001 / 0081234567',
      NIK: "'3529011205090001",
      'Nama Lengkap': 'Ahmad Fauzi',
      'Jenis Kelamin': 'L',
      'Tempat Lahir': 'Sumenep',
      'Tanggal Lahir': '2009-05-12',
      'Nama Orang Tua': 'H. Rahman',
      Alamat: 'Jl. Melati No. 10, Sumenep',
      'Kelas Terakhir': 'IX-A',
      'Tahun Masuk': 2022,
      'Tahun Lulus': 2025,
      'Tahun Ajaran': '2024/2025',
    },
    {
      'NIS/NISN': '2022002 / 0087654321',
      NIK: "'3529015508090002",
      'Nama Lengkap': 'Siti Nurhaliza',
      'Jenis Kelamin': 'P',
      'Tempat Lahir': 'Pamekasan',
      'Tanggal Lahir': '2009-08-15',
      'Nama Orang Tua': 'Ibu Aminah',
      Alamat: 'Desa Sukamaju RT 02/03',
      'Kelas Terakhir': 'IX-B',
      'Tahun Masuk': 2022,
      'Tahun Lulus': 2025,
      'Tahun Ajaran': '2024/2025',
    },
  ];
  const wsData = XLSX.utils.json_to_sheet(sampleRows, {
    header: ALUMNI_EXCEL_COLUMNS.map((c) => c.header),
  });
  wsData['!cols'] = ALUMNI_EXCEL_COLUMNS.map((c) => ({ wch: c.width }));
  XLSX.utils.book_append_sheet(wb, wsData, 'Data Alumni');

  const guideRows = [
    { Kolom: 'NIS/NISN', Wajib: 'Ya', Keterangan: 'Isi format "NIS / NISN" (contoh: 2022001 / 0081234567) atau salah satu saja. Tidak boleh duplikat.' },
    { Kolom: 'NIK', Wajib: 'Tidak', Keterangan: 'Jika diisi harus 16 digit angka. Awali tanda petik tunggal (\') agar angka tidak berubah di Excel.' },
    { Kolom: 'Nama Lengkap', Wajib: 'Ya', Keterangan: 'Nama lengkap alumni sesuai ijazah (minimal 2 karakter).' },
    { Kolom: 'Jenis Kelamin', Wajib: 'Ya', Keterangan: 'Isi L (Laki-laki) atau P (Perempuan).' },
    { Kolom: 'Tempat Lahir', Wajib: 'Tidak', Keterangan: 'Kota/kabupaten tempat lahir.' },
    { Kolom: 'Tanggal Lahir', Wajib: 'Tidak', Keterangan: 'Format YYYY-MM-DD (contoh: 2009-05-12) atau DD/MM/YYYY.' },
    { Kolom: 'Nama Orang Tua', Wajib: 'Tidak', Keterangan: 'Nama ayah/ibu atau wali murid.' },
    { Kolom: 'Alamat', Wajib: 'Tidak', Keterangan: 'Alamat lengkap domisili alumni.' },
    { Kolom: 'Kelas Terakhir', Wajib: 'Tidak', Keterangan: 'Contoh: IX-A, XII-IPA 1, VI-A.' },
    { Kolom: 'Tahun Masuk', Wajib: 'Tidak', Keterangan: 'Tahun masuk 4 digit (contoh: 2022).' },
    { Kolom: 'Tahun Lulus', Wajib: 'Ya', Keterangan: 'Tahun lulus 4 digit (contoh: 2025). Harus >= Tahun Masuk jika diisi.' },
    { Kolom: 'Tahun Ajaran', Wajib: 'Tidak', Keterangan: 'Contoh: 2024/2025.' },
    { Kolom: 'Catatan', Wajib: '-', Keterangan: 'Hapus atau timpa 2 baris contoh di sheet "Data Alumni" sebelum mengunggah file.' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 20 }, { wch: 10 }, { wch: 76 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Petunjuk Pengisian');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// =========================================================
// Main Virtual Router for apiFetch()
// =========================================================
export async function firebaseApiFetch<T = unknown>(rawUrl: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const parsed = new URL(rawUrl, window.location.origin);
  const pathname = parsed.pathname;
  const search = parsed.searchParams;

  // --- AUTH ---
  if (pathname === '/api/auth/me') {
    const user = await ensureUserProfile();
    if (user.is_pending || !user.is_active) {
      return { user, school: null, activeYear: null, activeSemester: null } as T;
    }
    const [school, years, semesters] = await Promise.all([
      getSchoolProfile(),
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
    ]);
    return {
      user,
      school,
      activeYear: years.find((y) => y.is_active) || years[0] || null,
      activeSemester: semesters.find((s) => s.is_active) || semesters[0] || null,
    } as T;
  }

  if (pathname === '/api/auth/logout') {
    clearFirebaseBackendCache();
    return { ok: true } as T;
  }

  if (pathname === '/api/auth/change-password') {
    throw new Error('Autentikasi dikelola oleh akun Google Anda. Ubah kata sandi langsung melalui Pengaturan Akun Google.');
  }

  const user = await getCurrentUserProfile();
  if (user.is_pending || !user.is_active) {
    throw new Error('Akun Anda masih menunggu aktivasi peran oleh Super Admin.');
  }
  const uid = currentUid();

  // --- DEMO SEED (Explicit button action only) ---
  if (pathname === '/api/demo/seed' && method === 'POST') {
    return (await seedSampleStudentsOnce()) as T;
  }

  // --- META ---
  if (pathname === '/api/meta/classes-rombels') {
    const [classes, rombels, academic_years, semesters, sessions] = await Promise.all([
      listCol<SchoolClass>('classes', 50),
      listCol<Rombel>('rombels', 100),
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
      listCol<AttendanceSession>('attendance_sessions', 20),
    ]);
    const filteredRombels =
      user.role_key === 'wali_kelas' && user.assigned_rombel_id
        ? rombels.filter((r) => r.id === user.assigned_rombel_id)
        : rombels;
    return {
      classes: classes.sort((a, b) => a.level_order - b.level_order),
      rombels: filteredRombels.sort((a, b) => a.rombel_name.localeCompare(b.rombel_name)),
      academic_years: academic_years.sort((a, b) => b.year_name.localeCompare(a.year_name)),
      semesters,
      sessions,
    } as T;
  }

  // --- DASHBOARD ---
  if (pathname === '/api/dashboard') {
    const isAdmin = user.role_key === 'super_admin' || user.role_key === 'admin_sekolah';
    const [students, classes, rombels, years, semesters, attendance, alumni, logs] = await Promise.all([
      listStudentsScoped(user),
      listCol<SchoolClass>('classes', 50),
      listCol<Rombel>('rombels', 100),
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
      user.role_key === 'operator' ? Promise.resolve([]) : listAttendanceScoped(user),
      isAdmin ? listCol<AlumniRecord>('alumni', 300) : Promise.resolve([]),
      isAdmin ? listCol<ActivityLog>('activity_logs', 15) : Promise.resolve([]),
    ]);

    const visibleRombels =
      user.role_key === 'wali_kelas' && user.assigned_rombel_id
        ? rombels.filter((r) => r.id === user.assigned_rombel_id)
        : rombels;

    const stats = {
      total_students: students.length,
      male: students.filter((s) => s.gender === 'L').length,
      female: students.filter((s) => s.gender === 'P').length,
      active: students.filter((s) => isStudentActive(s.status)).length,
      transfer_in: students.filter((s) => s.status === 'Pindahan Masuk').length,
      transfer_out: students.filter((s) => isStudentMoved(s.status)).length,
      withdrawn: students.filter((s) => isStudentWithdrawn(s.status)).length,
      graduated: students.filter((s) => isStudentGraduated(s.status)).length,
      alumni: alumni.length,
      rombels: visibleRombels.length,
    };

    const classMap = new Map<string, { name: string; Laki: number; Perempuan: number; Total: number }>();
    for (const c of [...classes].sort((a, b) => a.level_order - b.level_order)) {
      classMap.set(c.level_name, { name: `Kelas ${c.level_name}`, Laki: 0, Perempuan: 0, Total: 0 });
    }
    for (const s of students) {
      const r = rombels.find((rb) => rb.id === s.current_rombel_id);
      const c = r ? classes.find((cl) => cl.id === r.class_id) : undefined;
      const key = c?.level_name || s.accepted_class || 'Lainnya';
      const entry = classMap.get(key) || { name: `Kelas ${key}`, Laki: 0, Perempuan: 0, Total: 0 };
      if (s.gender === 'L') entry.Laki++;
      else entry.Perempuan++;
      entry.Total++;
      classMap.set(key, entry);
    }

    const attCount = { hadir: 0, sakit: 0, izin: 0, alpa: 0 };
    const trendMap = new Map<string, { date: string; fullDate: string; Hadir: number; Sakit: number; Izin: number; Alpa: number }>();
    for (const a of attendance) {
      if (a.status === 'Hadir') attCount.hadir++;
      else if (a.status === 'Sakit') attCount.sakit++;
      else if (a.status === 'Izin') attCount.izin++;
      else if (a.status === 'Alpa') attCount.alpa++;
      const t = trendMap.get(a.attendance_date) || {
        date: a.attendance_date.slice(5),
        fullDate: a.attendance_date,
        Hadir: 0,
        Sakit: 0,
        Izin: 0,
        Alpa: 0,
      };
      t[a.status]++;
      trendMap.set(a.attendance_date, t);
    }
    const attTotal = attCount.hadir + attCount.sakit + attCount.izin + attCount.alpa;

    return {
      stats,
      byClass: Array.from(classMap.values()),
      byGender: [
        { name: 'Laki-laki', value: stats.male },
        { name: 'Perempuan', value: stats.female },
      ],
      attendanceTrend: Array.from(trendMap.values())
        .sort((a, b) => a.fullDate.localeCompare(b.fullDate))
        .slice(-10),
      attSummary: {
        ...attCount,
        total: attTotal,
        rate: attTotal ? Math.round((attCount.hadir / attTotal) * 100) : 0,
      },
      activeYear: years.find((y) => y.is_active) || years[0] || null,
      activeSemester: semesters.find((s) => s.is_active) || semesters[0] || null,
      recentLogs: logs.sort((a, b) => b.id - a.id).slice(0, 8),
    } as T;
  }

  // --- STUDENTS ---
  if (pathname === '/api/students' && method === 'GET') {
    const [students, rombels, classes, years] = await Promise.all([
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<AcademicYear>('academic_years', 50),
    ]);

    const q = (search.get('q') || '').trim().toLowerCase();
    const classId = search.get('class_id');
    const rombelId = search.get('rombel_id');
    const status = search.get('status');
    const entryYear = search.get('entry_year');
    const sortBy = search.get('sort_by') || 'full_name';
    const sortDir = search.get('sort_dir') === 'desc' ? -1 : 1;
    const page = Math.max(1, Number(search.get('page') || 1));
    const pageSize = Math.max(1, Math.min(500, Number(search.get('limit') || 12)));

    let filtered = students.filter((s) => {
      if (q) {
        const hay = `${s.full_name} ${s.nis} ${s.nisn} ${s.nik || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (rombelId && String(s.current_rombel_id || '') !== rombelId) return false;
      if (classId) {
        const r = rombels.find((rb) => rb.id === s.current_rombel_id);
        if (!r || String(r.class_id) !== classId) return false;
      }
      if (status && status !== 'Semua') {
        if (status === 'Aktif') {
          if (!isStudentActive(s.status)) return false;
        } else if (status === 'Lulus') {
          if (!isStudentGraduated(s.status)) return false;
        } else if (status === 'Pindah') {
          if (!isStudentMoved(s.status)) return false;
        } else if (status === 'Keluar') {
          if (!isStudentWithdrawn(s.status)) return false;
        } else if (s.status !== status) {
          return false;
        }
      }
      if (entryYear && String(s.entry_year) !== entryYear) return false;
      return true;
    });

    filtered = filtered.sort((a, b) => {
      const av = String((a as unknown as Record<string, unknown>)[sortBy] ?? '');
      const bv = String((b as unknown as Record<string, unknown>)[sortBy] ?? '');
      return av.localeCompare(bv, 'id', { numeric: true }) * sortDir;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);
    const items = slice.map((s) => enrichStudent(s, rombels, classes, years));

    return { items, total, page, totalPages } as T;
  }

  if (pathname === '/api/students' && method === 'POST') {
    const body = parseBody(options.body);
    const nis = trunc(body.nis, 40);
    const fullName = trunc(body.full_name, 160);
    if (!nis || !fullName) throw new Error('NIS dan Nama Lengkap wajib diisi.');

    const existing = await listStudentsScoped(user);
    if (existing.some((s) => s.nis === nis)) {
      throw new Error(`NIS ${nis} sudah terdaftar.`);
    }
    const id = nextNumId();
    const docData = sanitizeStudentDoc(body, id);
    await setDoc(doc(db, 'students', String(id)), {
      ...docData,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `students/${id}`));

    await logActivity(user, 'CREATE', 'SISWA', `Menambahkan siswa baru: ${fullName} (NIS ${nis}).`);
    const [rombels, classes, years] = await Promise.all([
      listCol<Rombel>('rombels', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<AcademicYear>('academic_years', 50),
    ]);
    return enrichStudent({ ...(docData as unknown as Student), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, rombels, classes, years) as T;
  }

  // Upload photo / documents
  const studentPhotoMatch = pathname.match(/^\/api\/students\/(\d+)\/photo$/);
  if (studentPhotoMatch && method === 'POST') {
    const sid = Number(studentPhotoMatch[1]);
    const fd = options.body instanceof FormData ? options.body : null;
    const file = fd?.get('photo');
    if (!(file instanceof File)) {
      throw new Error('Pilih file foto (JPG, PNG, atau WebP) terlebih dahulu.');
    }
    const photoUrl = await compressStudentPhoto(file);
    await updateDoc(doc(db, 'students', String(sid)), {
      photo_url: photoUrl,
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `students/${sid}`));
    await logActivity(user, 'UPDATE', 'SISWA', `Memperbarui pasfoto siswa ID ${sid}.`);
    return { photo_url: photoUrl } as T;
  }

  const studentDocsMatch = pathname.match(/^\/api\/students\/(\d+)\/documents$/);
  if (studentDocsMatch && method === 'POST') {
    const sid = Number(studentDocsMatch[1]);
    const fd = options.body instanceof FormData ? options.body : null;
    const docType = trunc(fd?.get('doc_type') || 'Dokumen', 80);
    const file = fd?.get('file');
    const fileName = file instanceof File ? trunc(file.name, 160) : 'dokumen.pdf';
    const fileSize = file instanceof File ? file.size : 0;
    const docId = nextNumId();
    const payload = {
      id: docId,
      student_id: sid,
      doc_type: docType,
      doc_name: fileName,
      file_url: '#',
      file_size: fileSize,
      uploaded_at: new Date().toISOString(),
      uploaded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'students', String(sid), 'documents', String(docId)), payload)
      .catch((e) => handleFirestoreError(e, OperationType.CREATE, `students/${sid}/documents/${docId}`));
    return { ...payload, createdAt: undefined } as T;
  }

  const studentDocDelMatch = pathname.match(/^\/api\/students\/(\d+)\/documents\/(\d+)$/);
  if (studentDocDelMatch && method === 'DELETE') {
    const sid = studentDocDelMatch[1];
    const did = studentDocDelMatch[2];
    await deleteDoc(doc(db, 'students', sid, 'documents', did))
      .catch((e) => handleFirestoreError(e, OperationType.DELETE, `students/${sid}/documents/${did}`));
    return { ok: true } as T;
  }

  const studentIdMatch = pathname.match(/^\/api\/students\/(\d+)$/);
  if (studentIdMatch && method === 'PUT') {
    const sid = Number(studentIdMatch[1]);
    const body = parseBody(options.body);
    const docData = sanitizeStudentDoc(body, sid);
    const { id: _ignore, ...updateFields } = docData;
    void _ignore;
    await updateDoc(doc(db, 'students', String(sid)), {
      ...updateFields,
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `students/${sid}`));
    await logActivity(user, 'UPDATE', 'SISWA', `Memperbarui data siswa: ${docData.full_name} (NIS ${docData.nis}).`);
    const [rombels, classes, years] = await Promise.all([
      listCol<Rombel>('rombels', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<AcademicYear>('academic_years', 50),
    ]);
    return enrichStudent({ ...(docData as unknown as Student), created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, rombels, classes, years) as T;
  }

  if (studentIdMatch && method === 'DELETE') {
    const sid = studentIdMatch[1];
    await deleteDoc(doc(db, 'students', sid))
      .catch((e) => handleFirestoreError(e, OperationType.DELETE, `students/${sid}`));
    await logActivity(user, 'DELETE', 'SISWA', `Menghapus siswa ID ${sid}.`);
    return { ok: true } as T;
  }

  // --- EXCEL IMPORT ---
  if (pathname === '/api/students/import/validate' && method === 'POST') {
    const fd = options.body instanceof FormData ? options.body : null;
    const file = fd?.get('file');
    if (!(file instanceof File)) throw new Error('Pilih file Excel (.xlsx / .xls) terlebih dahulu.');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false });
    const [existing, rombels] = await Promise.all([
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
    ]);
    const nisSet = new Set(existing.map((s) => s.nis));
    const nisnSet = new Set(existing.map((s) => s.nisn).filter(Boolean));
    const seenNis = new Set<string>();
    const seenNisn = new Set<string>();
    const rombelNames = new Set(rombels.map((r) => r.rombel_name.trim().toLowerCase()));
    const validStatuses = ['Aktif', 'Lulus', 'Pindah', 'Keluar', 'Pindahan Masuk', 'Pindahan Keluar', 'Tinggal Kelas', 'Alumni', 'Nonaktif'];

    const rows = rawRows.map((r, idx) => {
      const rootData: Record<string, unknown> = {};
      const familyData: Record<string, string> = {};
      const addressData: Record<string, string> = {};

      for (const col of STUDENT_EXCEL_COLUMNS) {
        const val = readExcelField(r, col);
        if (col.section === 'keluarga') {
          familyData[col.key] = val;
        } else if (col.section === 'alamat') {
          addressData[col.key] = val;
        } else {
          rootData[col.key] = val;
        }
      }

      const nis = String(rootData.nis || '').trim();
      const nisn = String(rootData.nisn || '').trim();
      const full_name = String(rootData.full_name || '').trim();
      const rawGender = String(rootData.gender || '').trim().toUpperCase();
      const gender = rawGender.startsWith('P') ? 'P' : 'L';
      const rombel_name = String(rootData.rombel_name || '').trim();
      const statusRaw = String(rootData.status || '').trim();
      const status = statusRaw && validStatuses.includes(statusRaw) ? statusRaw : 'Aktif';
      const entry_year = Number(rootData.entry_year || new Date().getFullYear()) || new Date().getFullYear();

      const errors: string[] = [];
      if (!nis) errors.push('NIS kosong');
      if (!full_name) errors.push('Nama lengkap kosong');
      if (rawGender && !rawGender.startsWith('L') && !rawGender.startsWith('P')) {
        errors.push(`Jenis kelamin "${rawGender}" harus L atau P`);
      }
      if (nis && (nisSet.has(nis) || seenNis.has(nis))) errors.push(`NIS ${nis} duplikat`);
      if (nisn && (nisnSet.has(nisn) || seenNisn.has(nisn))) errors.push(`NISN ${nisn} sudah terdaftar`);
      if (rombel_name && rombelNames.size > 0 && !rombelNames.has(rombel_name.toLowerCase())) {
        errors.push(`Rombel "${rombel_name}" tidak ditemukan`);
      }
      if (statusRaw && !validStatuses.includes(statusRaw)) {
        errors.push(`Status "${statusRaw}" tidak valid`);
      }
      if (nis) seenNis.add(nis);
      if (nisn) seenNisn.add(nisn);

      return {
        rowNum: idx + 2,
        valid: errors.length === 0,
        errors,
        data: {
          ...rootData,
          nis,
          nisn,
          full_name,
          gender,
          rombel_name,
          status,
          entry_year,
          child_order: Number(rootData.child_order || 1) || 1,
          siblings_count: Number(rootData.siblings_count || 0) || 0,
          father_name: familyData.father_name || '',
          family: familyData,
          address: addressData,
        },
      };
    });

    return {
      total: rows.length,
      validCount: rows.filter((r) => r.valid).length,
      invalidCount: rows.filter((r) => !r.valid).length,
      rows,
    } as T;
  }

  if (pathname === '/api/students/import/commit' && method === 'POST') {
    const body = parseBody(options.body);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const rombels = await listCol<Rombel>('rombels', 100);
    let successCount = 0;
    let failedCount = 0;
    const batch = writeBatch(db);
    for (const r of rows) {
      const d = ((r as { data?: Record<string, unknown> }).data || r) as Record<string, unknown>;
      const id = nextNumId();
      const rb = rombels.find((x) => x.rombel_name.toLowerCase() === String(d.rombel_name || '').trim().toLowerCase());
      try {
        const clean = sanitizeStudentDoc(
          {
            ...d,
            current_rombel_id: rb?.id || null,
            current_academic_year_id: rb?.academic_year_id || 1,
            family: (d.family as Record<string, unknown>) || { father_name: d.father_name || '' },
            address: (d.address as Record<string, unknown>) || {},
          },
          id
        );
        batch.set(doc(db, 'students', String(id)), {
          ...clean,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        successCount++;
      } catch {
        failedCount++;
      }
    }
    if (successCount > 0) await batch.commit();
    await logActivity(user, 'IMPORT', 'EXCEL', `Mengimpor ${successCount} siswa lengkap (53 kolom) dari Excel (${failedCount} gagal).`);
    return { successCount, failedCount } as T;
  }

  // --- ACADEMIC YEARS ---
  if (pathname === '/api/academic-years' && method === 'GET') {
    const [years, semesters] = await Promise.all([
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
    ]);
    return years
      .sort((a, b) => b.year_name.localeCompare(a.year_name))
      .map((y) => ({ ...y, semesters: semesters.filter((s) => s.academic_year_id === y.id) })) as T;
  }

  if (pathname === '/api/academic-years' && method === 'POST') {
    const body = parseBody(options.body);
    const id = nextNumId();
    const sem1Id = nextNumId() + 1;
    const sem2Id = nextNumId() + 2;
    const batch = writeBatch(db);
    batch.set(doc(db, 'academic_years', String(id)), {
      id,
      year_name: trunc(body.year_name, 32),
      start_date: trunc(body.start_date, 32),
      end_date: trunc(body.end_date, 32),
      is_active: false,
      is_archived: false,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'semesters', String(sem1Id)), {
      id: sem1Id, academic_year_id: id, name: 'Ganjil', start_date: trunc(body.start_date, 32), end_date: '', is_active: false,
      createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'semesters', String(sem2Id)), {
      id: sem2Id, academic_year_id: id, name: 'Genap', start_date: '', end_date: trunc(body.end_date, 32), is_active: false,
      createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id } as T;
  }

  const yrActMatch = pathname.match(/^\/api\/academic-years\/(\d+)\/activate$/);
  if (yrActMatch && method === 'POST') {
    const targetId = Number(yrActMatch[1]);
    const body = parseBody(options.body);
    const [years, semesters] = await Promise.all([
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
    ]);
    const batch = writeBatch(db);
    for (const y of years) {
      batch.update(doc(db, 'academic_years', String(y.id)), { is_active: y.id === targetId, updatedAt: serverTimestamp() });
    }
    const semName = body.semester_name === 'Genap' ? 'Genap' : 'Ganjil';
    for (const s of semesters) {
      batch.update(doc(db, 'semesters', String(s.id)), {
        is_active: s.academic_year_id === targetId && s.name === semName,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ok: true } as T;
  }

  const yrIdMatch = pathname.match(/^\/api\/academic-years\/(\d+)$/);
  if (yrIdMatch && method === 'PUT') {
    const body = parseBody(options.body);
    await updateDoc(doc(db, 'academic_years', yrIdMatch[1]), {
      year_name: trunc(body.year_name, 32),
      start_date: trunc(body.start_date, 32),
      end_date: trunc(body.end_date, 32),
      is_archived: Boolean(body.is_archived),
      updatedAt: serverTimestamp(),
    });
    return { ok: true } as T;
  }
  if (yrIdMatch && method === 'DELETE') {
    await deleteDoc(doc(db, 'academic_years', yrIdMatch[1]));
    return { ok: true } as T;
  }

  // --- CLASSES & ROMBELS ---
  if (pathname === '/api/classes' && method === 'POST') {
    const body = parseBody(options.body);
    const id = nextNumId();
    await setDoc(doc(db, 'classes', String(id)), {
      id,
      level_name: trunc(body.level_name, 32),
      level_order: Number(body.level_order || 1),
      description: trunc(body.description, 200),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id } as T;
  }

  if (pathname === '/api/rombels' && method === 'POST') {
    const body = parseBody(options.body);
    const id = nextNumId();
    await setDoc(doc(db, 'rombels', String(id)), {
      id,
      class_id: Number(body.class_id),
      academic_year_id: Number(body.academic_year_id || 1),
      rombel_name: trunc(body.rombel_name, 40),
      homeroom_teacher_id: null,
      homeroom_teacher_name: trunc(body.homeroom_teacher_name, 140),
      capacity: Math.max(1, Math.min(200, Number(body.capacity || 32))),
      room_name: trunc(body.room_name, 80),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id } as T;
  }

  const rombelDelMatch = pathname.match(/^\/api\/rombels\/(\d+)$/);
  if (rombelDelMatch && method === 'DELETE') {
    await deleteDoc(doc(db, 'rombels', rombelDelMatch[1]));
    return { ok: true } as T;
  }

  if (pathname === '/api/rombels/move-student' && method === 'POST') {
    const body = parseBody(options.body);
    const studentId = Number(body.student_id);
    const targetRombelId = Number(body.target_rombel_id);
    await updateDoc(doc(db, 'students', String(studentId)), {
      current_rombel_id: targetRombelId,
      updatedAt: serverTimestamp(),
    });
    return { ok: true } as T;
  }

  // --- ATTENDANCE ---
  if (pathname === '/api/attendance' && method === 'GET') {
    const rombelId = Number(search.get('rombel_id'));
    const dateStr = search.get('date') || new Date().toISOString().slice(0, 10);
    const sessionId = Number(search.get('session_id') || 1);
    const [students, attList] = await Promise.all([
      listStudentsScoped(user),
      listAttendanceScoped(user, rombelId),
    ]);
    const rombelStudents = students
      .filter((s) => s.current_rombel_id === rombelId && isStudentActive(s.status))
      .sort((a, b) => a.full_name.localeCompare(b.full_name));

    const attByKey = new Map<number, AttendanceRecord>();
    for (const a of attList) {
      if (a.attendance_date === dateStr && a.session_id === sessionId) {
        attByKey.set(a.student_id, a);
      }
    }
    const rows = rombelStudents.map((s) => {
      const rec = attByKey.get(s.id);
      const fam = s.family;
      const parentPhone = fam?.father_phone || fam?.mother_phone || fam?.guardian_phone || s.phone || '';
      const parentName = fam?.father_name || fam?.mother_name || fam?.guardian_name || '';
      return {
        student_id: s.id,
        nis: s.nis,
        nisn: s.nisn,
        full_name: s.full_name,
        gender: s.gender,
        status: rec?.status || 'Hadir',
        notes: rec?.notes || '',
        recorded: Boolean(rec),
        saved: Boolean(rec),
        parent_phone: parentPhone,
        parent_name: parentName,
        father_phone: fam?.father_phone || '',
        mother_phone: fam?.mother_phone || '',
        guardian_phone: fam?.guardian_phone || '',
      };
    });
    return { rows } as T;
  }

  if (pathname === '/api/attendance/bulk' && method === 'POST') {
    const body = parseBody(options.body);
    const rombelId = Number(body.rombel_id);
    const dateStr = trunc(body.attendance_date, 16);
    const sessionId = Number(body.session_id || 1);
    const entries = Array.isArray(body.entries) ? body.entries : [];
    const batch = writeBatch(db);
    for (const item of entries) {
      const e = item as { student_id: number; status: AttendanceStatus; notes?: string };
      const docId = `${e.student_id}_${dateStr}_${sessionId}`;
      batch.set(doc(db, 'attendance', docId), {
        id: nextNumId(),
        student_id: Number(e.student_id),
        rombel_id: rombelId,
        academic_year_id: 1,
        semester_id: 1,
        session_id: sessionId,
        attendance_date: dateStr,
        status: e.status || 'Hadir',
        notes: trunc(e.notes, 240),
        recorded_by: trunc(user.full_name, 140),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logActivity(user, 'UPDATE', 'ABSENSI', `Menyimpan absensi rombel ${rombelId} tanggal ${dateStr} (${entries.length} siswa).`);
    return { ok: true } as T;
  }

  if (pathname === '/api/attendance/scan' && method === 'POST') {
    const body = parseBody(options.body);
    const rawCode = String(body.code || '').trim();
    const dateStr = trunc(body.attendance_date || new Date().toISOString().slice(0, 10), 16);
    const sessionId = Number(body.session_id || 1);
    const status = (['Hadir', 'Sakit', 'Izin', 'Alpa'].includes(String(body.status)) ? String(body.status) : 'Hadir') as AttendanceStatus;

    let nisFromQr = '';
    if (rawCode.startsWith('BID|')) {
      const parts = rawCode.split('|');
      nisFromQr = (parts[1] || '').trim();
    } else {
      const parts = rawCode.split(':');
      nisFromQr = (parts[parts.length - 1] || rawCode).trim();
    }

    const [students, rombels] = await Promise.all([
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
    ]);
    const st = students.find(
      (s) =>
        s.nis.toLowerCase() === rawCode.toLowerCase() ||
        s.nisn.toLowerCase() === rawCode.toLowerCase() ||
        (nisFromQr && (s.nis.toLowerCase() === nisFromQr.toLowerCase() || s.nisn.toLowerCase() === nisFromQr.toLowerCase()))
    );
    if (!st) throw new Error(`Siswa dengan kode "${rawCode}" tidak ditemukan.`);
    const docId = `${st.id}_${dateStr}_${sessionId}`;
    const existingSnap = await getDoc(doc(db, 'attendance', docId));
    const rombel = rombels.find((r) => r.id === st.current_rombel_id);
    const nowDate = new Date();
    const scannedAt = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).format(nowDate);

    const fam = st.family;
    const parentPhone = fam?.father_phone || fam?.mother_phone || fam?.guardian_phone || st.phone || '';
    const parentName = fam?.father_name || fam?.mother_name || fam?.guardian_name || '';

    const lateCutoff = String(body.late_cutoff || '').trim();
    let isLate = false;
    let lateMinutes = 0;
    if (status === 'Hadir' && /^\d{1,2}:\d{2}$/.test(lateCutoff)) {
      const [ch, cm] = lateCutoff.split(':').map(Number);
      if (ch >= 0 && ch <= 23 && cm >= 0 && cm <= 59) {
        const diff = nowDate.getHours() * 60 + nowDate.getMinutes() - (ch * 60 + cm);
        if (diff > 0) {
          isLate = true;
          lateMinutes = diff;
        }
      }
    }

    const scanStudentPayload = {
      id: st.id,
      nis: st.nis,
      nisn: st.nisn,
      full_name: st.full_name,
      gender: st.gender,
      photo_url: st.photo_url,
      rombel_name: rombel?.rombel_name || '-',
      parent_phone: parentPhone,
      parent_name: parentName,
      father_phone: fam?.father_phone || '',
      mother_phone: fam?.mother_phone || '',
      guardian_phone: fam?.guardian_phone || '',
    };

    if (existingSnap.exists()) {
      const prev = existingSnap.data() as AttendanceRecord;
      const prevLate = /terlambat|lambat/i.test(prev.notes || '');
      return {
        duplicate: true,
        message: `${st.full_name} sudah tercatat (${prev.status}${prevLate ? ' - Terlambat' : ''}) pada sesi ini.`,
        scannedAt,
        is_late: prevLate,
        late_minutes: 0,
        notes: prev.notes || '',
        student: scanStudentPayload,
        status: prev.status,
        record: { status: prev.status },
      } as T;
    }

    const scanNote =
      status === 'Hadir' && isLate
        ? `Scan Barcode/QR · Terlambat ${lateMinutes} menit`
        : status === 'Hadir' && lateCutoff
          ? 'Scan Barcode/QR · Tepat waktu'
          : 'Scan Barcode/QR';

    await setDoc(doc(db, 'attendance', docId), {
      id: nextNumId(),
      student_id: st.id,
      rombel_id: st.current_rombel_id || 1,
      academic_year_id: st.current_academic_year_id || 1,
      semester_id: 1,
      session_id: sessionId,
      attendance_date: dateStr,
      status,
      notes: trunc(scanNote, 240),
      recorded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      duplicate: false,
      message: `${st.full_name} berhasil dicatat ${status}${isLate ? ` (Terlambat ${lateMinutes} menit)` : ''}.`,
      scannedAt,
      is_late: isLate,
      late_minutes: lateMinutes,
      notes: scanNote,
      student: scanStudentPayload,
      status,
      record: { status },
    } as T;
  }

  if (pathname === '/api/attendance/recap' && method === 'GET') {
    const rombelId = Number(search.get('rombel_id'));
    const monthStr = search.get('month') || new Date().toISOString().slice(0, 7);
    const [students, attList, rombels] = await Promise.all([
      listStudentsScoped(user),
      listAttendanceScoped(user, rombelId),
      listCol<Rombel>('rombels', 100),
    ]);
    const rombelName = rombels.find((r) => r.id === rombelId)?.rombel_name || '-';
    const rombelStudents = students.filter((s) => s.current_rombel_id === rombelId);
    const monthAtt = attList.filter((a) => a.attendance_date.startsWith(monthStr));
    const recap = rombelStudents.map((s) => {
      const sa = monthAtt.filter((a) => a.student_id === s.id);
      const hadir = sa.filter((a) => a.status === 'Hadir').length;
      const sakit = sa.filter((a) => a.status === 'Sakit').length;
      const izin = sa.filter((a) => a.status === 'Izin').length;
      const alpa = sa.filter((a) => a.status === 'Alpa').length;
      const total = hadir + sakit + izin + alpa;
      const pct = total ? Math.round((hadir / total) * 100) : 0;
      const fam = s.family;
      return {
        student_id: s.id,
        nis: s.nis,
        full_name: s.full_name,
        rombel_name: rombelName,
        gender: s.gender,
        hadir,
        sakit,
        izin,
        alpa,
        total,
        percentage: pct,
        persentase: pct,
        parent_phone: fam?.father_phone || fam?.mother_phone || fam?.guardian_phone || s.phone || '',
        parent_name: fam?.father_name || fam?.mother_name || fam?.guardian_name || '',
      };
    });
    return { recap } as T;
  }

  // --- CARDS QR ---
  if (pathname === '/api/cards/batch-qr' && method === 'POST') {
    const body = parseBody(options.body);
    const ids = Array.isArray(body.student_ids) ? body.student_ids.map(Number) : [];
    const students = await listStudentsScoped(user);
    const out: Record<number, { qr: string; card_number: string }> = {};
    for (const id of ids) {
      const st = students.find((s) => s.id === id);
      if (!st) continue;
      const payload = `BID|${st.nis}|${st.nisn || '-'}|${st.id}`;
      const qr = await QRCode.toDataURL(payload, { margin: 1, width: 180 });
      out[id] = { qr, card_number: `KP-${st.nis}` };
    }
    return out as T;
  }

  // --- STUDENT STATUS CHANGE & HISTORY ---
  const studentStatusHistMatch = pathname.match(/^\/api\/students\/(\d+)\/status-history$/);
  if (studentStatusHistMatch && method === 'GET') {
    const sid = Number(studentStatusHistMatch[1]);
    const list = await listCol<StudentStatusHistory>('student_status_history', 500);
    return list.filter((h) => h.student_id === sid).sort((a, b) => b.id - a.id) as T;
  }

  const studentStatusChangeMatch = pathname.match(/^\/api\/students\/(\d+)\/status$/);
  if (studentStatusChangeMatch && method === 'POST') {
    const sid = Number(studentStatusChangeMatch[1]);
    const body = parseBody(options.body);
    const targetStatus = String(body.status || '').trim() as StudentStatus;
    const allowed: StudentStatus[] = ['Aktif', 'Lulus', 'Pindah', 'Keluar'];
    if (!allowed.includes(targetStatus)) {
      throw new Error('Status tujuan harus salah satu dari: Aktif, Lulus, Pindah, Keluar.');
    }
    const studentRef = doc(db, 'students', String(sid));
    const stSnap = await getDoc(studentRef);
    if (!stSnap.exists()) throw new Error('Data siswa tidak ditemukan.');
    const st = stSnap.data() as Student & { family?: StudentFamily | null; address?: StudentAddress | null };
    const fromStatus = st.status;
    const changeDate = trunc(body.change_date || new Date().toISOString().slice(0, 10), 32);
    const reason = trunc(body.reason, 300);
    const notes = trunc(body.notes, 400);
    const years = await listCol<AcademicYear>('academic_years', 50);
    const chosenYear = body.academic_year_id
      ? years.find((y) => y.id === Number(body.academic_year_id))
      : years.find((y) => y.id === st.current_academic_year_id) || years.find((y) => y.is_active) || null;

    const batch = writeBatch(db);
    batch.update(studentRef, { status: targetStatus, updatedAt: serverTimestamp() });

    const histId = Date.now() * 1000;
    batch.set(doc(db, 'student_status_history', String(histId)), {
      id: histId,
      student_id: sid,
      student_name: trunc(st.full_name, 160),
      from_status: trunc(fromStatus, 40),
      to_status: targetStatus,
      academic_year_id: chosenYear?.id ?? null,
      academic_year_name: trunc(chosenYear?.year_name || '', 40),
      change_date: changeDate,
      reason,
      notes,
      recorded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    // If restoring from Lulus/Alumni back to Aktif, clean up alumni link without deleting student data
    if (targetStatus === 'Aktif' && isStudentGraduated(fromStatus)) {
      const alumniList = await listCol<AlumniRecord>('alumni', 1000);
      const matching = alumniList.filter((a) => a.student_id === sid);
      for (const m of matching) {
        batch.delete(doc(db, 'alumni', String(m.id)));
      }
    }

    await batch.commit();
    await logActivity(user, 'STATUS_CHANGE', 'SISWA', `Mengubah status ${st.full_name} dari ${fromStatus} menjadi ${targetStatus}. ${reason}`);
    return { ok: true, from_status: fromStatus, to_status: targetStatus } as T;
  }

  // --- TRANSFERS ---
  if (pathname === '/api/transfers' && method === 'GET') {
    const [transfers, students] = await Promise.all([
      listCol<StudentTransfer>('student_transfers', 200),
      listStudentsScoped(user),
    ]);
    return transfers
      .sort((a, b) => b.id - a.id)
      .map((t) => {
        const s = students.find((st) => st.id === t.student_id);
        return { ...t, student_name: s?.full_name || '-', nis: s?.nis || '-', nisn: s?.nisn || '-' };
      }) as T;
  }

  if (pathname === '/api/transfers' && method === 'POST') {
    const body = parseBody(options.body);
    const baseId = Date.now() * 1000;
    const studentId = Number(body.student_id);
    const transferType = body.transfer_type === 'Masuk' ? 'Masuk' : 'Keluar';
    const transferDate = trunc(body.transfer_date || new Date().toISOString().slice(0, 10), 32);
    const reason = trunc(body.reason, 300);
    const notes = trunc(body.notes, 300);

    const stSnap = await getDoc(doc(db, 'students', String(studentId)));
    const st = stSnap.exists() ? (stSnap.data() as Student) : null;
    const fromStatus = st?.status || 'Aktif';
    const nextStatus: StudentStatus = transferType === 'Masuk' ? 'Aktif' : 'Pindah';

    const batch = writeBatch(db);
    batch.set(doc(db, 'student_transfers', String(baseId)), {
      id: baseId,
      student_id: studentId,
      transfer_type: transferType,
      origin_school: trunc(body.origin_school, 160),
      destination_school: trunc(body.destination_school, 160),
      transfer_date: transferDate,
      reason,
      letter_number: trunc(body.letter_number, 80),
      target_class: trunc(body.target_class, 40),
      document_url: '',
      notes,
      recorded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    const studentUpdate: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (transferType === 'Masuk' && body.target_rombel_id) {
      studentUpdate.current_rombel_id = Number(body.target_rombel_id);
    }
    batch.update(doc(db, 'students', String(studentId)), studentUpdate);

    batch.set(doc(db, 'student_status_history', String(baseId + 1)), {
      id: baseId + 1,
      student_id: studentId,
      student_name: trunc(st?.full_name || '-', 160),
      from_status: trunc(fromStatus, 40),
      to_status: nextStatus,
      academic_year_id: st?.current_academic_year_id ?? null,
      academic_year_name: '',
      change_date: transferDate,
      reason: reason || (transferType === 'Masuk' ? 'Pindahan Masuk' : `Pindah ke ${trunc(body.destination_school, 120)}`),
      notes,
      recorded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await logActivity(user, 'MUTASI', 'SISWA', `Mutasi ${transferType} siswa ${st?.full_name || studentId} (status → ${nextStatus}).`);
    return { id: baseId } as T;
  }

  // --- PROMOTIONS / GRADUATION ---
  if (pathname === '/api/promotions/execute' && method === 'POST') {
    const body = parseBody(options.body);
    const studentIds = Array.from(new Set(Array.isArray(body.student_ids) ? body.student_ids.map(Number).filter(Boolean) : []));
    const action = String(body.action || 'naik');
    const targetRombelId = body.target_rombel_id ? Number(body.target_rombel_id) : null;
    const targetYearId = body.target_academic_year_id ? Number(body.target_academic_year_id) : null;

    const [students, rombels, classes, years, existingAlumni] = await Promise.all([
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<AcademicYear>('academic_years', 50),
      action === 'lulus' ? listCol<AlumniRecord>('alumni', 1000) : Promise.resolve([] as AlumniRecord[]),
    ]);

    const chosenYear = years.find((y) => y.id === targetYearId) || years.find((y) => y.is_active) || years[0] || null;
    const gradYear = Number(body.graduation_year || new Date().getFullYear());
    const gradDate = trunc(body.graduation_date || new Date().toISOString().slice(0, 10), 32);
    const gradNotes = trunc(body.notes || 'Kelulusan massal', 300);
    const certPrefix = trunc(body.certificate_prefix || '', 60);
    const sklPrefix = trunc(body.skl_prefix || '', 60);

    const alumniByStudentId = new Map<number, AlumniRecord>();
    for (const a of existingAlumni) {
      if (a.student_id > 0) alumniByStudentId.set(a.student_id, a);
    }

    let processed = 0;
    const baseId = Date.now() * 1000;
    const CHUNK = 60; // safe under 500 Firestore batch ops (each graduation writes up to 5 docs)

    for (let start = 0; start < studentIds.length; start += CHUNK) {
      const slice = studentIds.slice(start, start + CHUNK);
      const batch = writeBatch(db);

      slice.forEach((sid, idx) => {
        const st = students.find((s) => s.id === sid) as
          | (Student & { family?: StudentFamily | null; address?: StudentAddress | null })
          | undefined;
        if (!st) return;

        const seq = start + idx;
        const rombel = rombels.find((r) => r.id === st.current_rombel_id);
        const rombelName = rombel?.rombel_name || '-';
        const classObj = rombel ? classes.find((c) => c.id === rombel.class_id) : undefined;
        const className = classObj?.level_name || st.accepted_class || '';

        if (action === 'lulus') {
          const gradId = baseId + seq * 4;
          const histId = gradId + 1;
          const statusHistId = gradId + 2;
          const numSuffix = String(seq + 1).padStart(3, '0');
          const certNo = certPrefix ? `${certPrefix}${numSuffix}`.slice(0, 80) : '';
          const sklNo = sklPrefix ? `${sklPrefix}${numSuffix}`.slice(0, 80) : '';

          const parentName = st.family?.father_name || st.family?.mother_name || st.family?.guardian_name || '';
          const fullAddrParts = [
            st.address?.full_address,
            st.address?.rt_rw ? `RT/RW ${st.address.rt_rw}` : '',
            st.address?.village,
            st.address?.district,
            st.address?.city,
          ].filter(Boolean);
          const addressStr = fullAddrParts.join(', ');

          batch.update(doc(db, 'students', String(sid)), {
            status: 'Lulus',
            updatedAt: serverTimestamp(),
          });

          batch.set(doc(db, 'student_graduation', String(gradId)), {
            id: gradId,
            student_id: sid,
            academic_year_id: chosenYear?.id || st.current_academic_year_id || 1,
            graduation_year: gradYear,
            last_rombel_id: st.current_rombel_id,
            last_rombel_name: rombelName,
            certificate_no: certNo,
            skl_no: sklNo,
            graduation_date: gradDate,
            notes: gradNotes,
            recorded_by: trunc(user.full_name, 140),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });

          const existingAl = alumniByStudentId.get(sid);
          const alumniPayload = {
            nis: trunc(st.nis, 40),
            nisn: trunc(st.nisn, 40),
            nik: trunc(st.nik, 40),
            full_name: trunc(st.full_name, 160),
            gender: st.gender,
            birth_place: trunc(st.birth_place, 100),
            birth_date: trunc(st.birth_date, 32),
            parent_name: trunc(parentName, 160),
            entry_year: st.entry_year || null,
            graduation_year: gradYear,
            graduation_date: gradDate,
            graduation_notes: gradNotes,
            academic_year_id: chosenYear?.id || st.current_academic_year_id || null,
            academic_year: trunc(chosenYear?.year_name || '', 32),
            last_rombel_name: trunc(rombelName, 60),
            certificate_no: certNo,
            skl_no: sklNo,
            phone: trunc(st.phone || st.family?.father_phone || st.family?.mother_phone || '', 40),
            email: trunc(st.email, 140),
            address: trunc(addressStr, 300),
            current_activity: '',
            updatedAt: serverTimestamp(),
          };

          if (existingAl) {
            // Avoid duplicates: update existing alumni link document
            batch.update(doc(db, 'alumni', String(existingAl.id)), {
              nik: alumniPayload.nik,
              birth_place: alumniPayload.birth_place,
              birth_date: alumniPayload.birth_date,
              parent_name: alumniPayload.parent_name,
              entry_year: alumniPayload.entry_year,
              graduation_year: alumniPayload.graduation_year,
              graduation_date: alumniPayload.graduation_date,
              graduation_notes: alumniPayload.graduation_notes,
              academic_year_id: alumniPayload.academic_year_id,
              academic_year: alumniPayload.academic_year,
              last_rombel_name: alumniPayload.last_rombel_name,
              certificate_no: alumniPayload.certificate_no,
              skl_no: alumniPayload.skl_no,
              phone: alumniPayload.phone,
              email: alumniPayload.email,
              address: alumniPayload.address,
              updatedAt: serverTimestamp(),
            });
          } else {
            const alumniId = gradId + 3;
            batch.set(doc(db, 'alumni', String(alumniId)), {
              id: alumniId,
              student_id: sid,
              ...alumniPayload,
              createdBy: uid,
              createdAt: serverTimestamp(),
            });
          }

          batch.set(doc(db, 'students', String(sid), 'rombel_history', String(histId)), {
            id: histId,
            student_id: sid,
            academic_year_id: chosenYear?.id || st.current_academic_year_id || null,
            rombel_id: st.current_rombel_id || 0,
            class_name: trunc(className, 40),
            rombel_name: trunc(rombelName, 40),
            academic_year_name: trunc(chosenYear?.year_name || '', 40),
            action_type: 'Lulus',
            notes: gradNotes,
            recorded_at: new Date().toISOString(),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });

          batch.set(doc(db, 'student_status_history', String(statusHistId)), {
            id: statusHistId,
            student_id: sid,
            student_name: trunc(st.full_name, 160),
            from_status: trunc(st.status, 40),
            to_status: 'Lulus',
            academic_year_id: chosenYear?.id || st.current_academic_year_id || null,
            academic_year_name: trunc(chosenYear?.year_name || '', 40),
            change_date: gradDate,
            reason: `Kelulusan ${gradYear} (${rombelName})`,
            notes: gradNotes,
            recorded_by: trunc(user.full_name, 140),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });

          processed++;
        } else if (targetRombelId) {
          const targetRombel = rombels.find((r) => r.id === targetRombelId);
          const targetClass = targetRombel ? classes.find((c) => c.id === targetRombel.class_id) : undefined;
          const histId = baseId + seq * 2;
          const nextStatus: StudentStatus = action === 'tinggal' ? 'Tinggal Kelas' : 'Aktif';
          batch.update(doc(db, 'students', String(sid)), {
            current_rombel_id: targetRombelId,
            current_academic_year_id: chosenYear?.id || st.current_academic_year_id || null,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'students', String(sid), 'rombel_history', String(histId)), {
            id: histId,
            student_id: sid,
            academic_year_id: chosenYear?.id || null,
            rombel_id: targetRombelId,
            class_name: trunc(targetClass?.level_name || '', 40),
            rombel_name: trunc(targetRombel?.rombel_name || '', 40),
            academic_year_name: trunc(chosenYear?.year_name || '', 40),
            action_type: action === 'tinggal' ? 'Tinggal Kelas' : 'Kenaikan Kelas',
            notes: action === 'tinggal' ? 'Tinggal kelas' : 'Kenaikan kelas massal',
            recorded_at: new Date().toISOString(),
            createdBy: uid,
            createdAt: serverTimestamp(),
          });
          processed++;
        }
      });

      await batch.commit();
    }

    await logActivity(
      user,
      action === 'lulus' ? 'GRADUATE' : 'PROMOTION',
      'AKADEMIK',
      action === 'lulus'
        ? `Meluluskan ${processed} siswa tahun ${gradYear} ke Data Alumni.`
        : `Memproses ${action === 'tinggal' ? 'tinggal kelas' : 'kenaikan kelas'} untuk ${processed} siswa.`
    );
    return {
      message:
        action === 'lulus'
          ? `${processed} siswa berhasil dinyatakan Lulus dan tercatat di Data Alumni tanpa duplikasi.`
          : `${processed} siswa berhasil diproses.`,
    } as T;
  }

  // --- ALUMNI ---
  if (pathname === '/api/alumni' && method === 'GET') {
    const list = await listCol<AlumniRecord>('alumni', 1000);
    const q = (search.get('q') || '').trim().toLowerCase();
    const year = search.get('year');
    return list
      .filter((a) => {
        if (
          q &&
          !`${a.full_name} ${a.nis} ${a.nisn} ${a.nik || ''} ${a.parent_name || ''} ${a.certificate_no || ''} ${a.last_rombel_name || ''} ${a.academic_year || ''}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        if (year && String(a.graduation_year) !== year) return false;
        return true;
      })
      .sort((a, b) => (b.graduation_year - a.graduation_year) || a.full_name.localeCompare(b.full_name)) as T;
  }

  if (pathname === '/api/alumni/import/validate' && method === 'POST') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengimpor data alumni.');
    }
    const fd = options.body instanceof FormData ? options.body : null;
    const file = fd?.get('file');
    if (!(file instanceof File)) throw new Error('Pilih file Excel (.xlsx / .xls) terlebih dahulu.');
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    if (!wb.SheetNames.length) throw new Error('File Excel kosong atau tidak dapat dibaca.');
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false });

    const existing = await listCol<AlumniRecord>('alumni', 1000);
    const existingNis = new Set(existing.map((a) => (a.nis || '').trim().toLowerCase()).filter(Boolean));
    const existingNisn = new Set(existing.map((a) => (a.nisn || '').trim().toLowerCase()).filter(Boolean));
    const seenNis = new Map<string, number>();
    const seenNisn = new Map<string, number>();

    const rows: Array<{
      rowNum: number;
      valid: boolean;
      errors: string[];
      data: {
        nis_nisn_display: string;
        nis: string;
        nisn: string;
        nik: string;
        full_name: string;
        gender: 'L' | 'P' | '';
        raw_gender: string;
        birth_place: string;
        birth_date: string;
        parent_name: string;
        address: string;
        last_rombel_name: string;
        entry_year: number | null;
        graduation_year: number | null;
        academic_year: string;
      };
    }> = [];

    rawRows.forEach((r, idx) => {
      const rowNum = idx + 2;
      const combinedNisNisn = readRowValueByAliases(r, 'NIS/NISN', ALUMNI_EXCEL_COLUMNS[0].aliases);
      const sepNis = readRowValueByAliases(r, 'NIS', ['nis']);
      const sepNisn = readRowValueByAliases(r, 'NISN', ['nisn']);
      const { nis, nisn, display } = parseNisNisnCell(combinedNisNisn, sepNis, sepNisn);

      const nik = readRowValueByAliases(r, 'NIK', ALUMNI_EXCEL_COLUMNS[1].aliases).replace(/\s+/g, '');
      const full_name = readRowValueByAliases(r, 'Nama Lengkap', ALUMNI_EXCEL_COLUMNS[2].aliases);
      const rawGender = readRowValueByAliases(r, 'Jenis Kelamin', ALUMNI_EXCEL_COLUMNS[3].aliases);
      const birth_place = readRowValueByAliases(r, 'Tempat Lahir', ALUMNI_EXCEL_COLUMNS[4].aliases);
      const rawBirthDate = readRowValueByAliases(r, 'Tanggal Lahir', ALUMNI_EXCEL_COLUMNS[5].aliases);
      const parent_name = readRowValueByAliases(r, 'Nama Orang Tua', ALUMNI_EXCEL_COLUMNS[6].aliases);
      const address = readRowValueByAliases(r, 'Alamat', ALUMNI_EXCEL_COLUMNS[7].aliases);
      const last_rombel_name = readRowValueByAliases(r, 'Kelas Terakhir', ALUMNI_EXCEL_COLUMNS[8].aliases);
      const rawEntryYear = readRowValueByAliases(r, 'Tahun Masuk', ALUMNI_EXCEL_COLUMNS[9].aliases);
      const rawGradYear = readRowValueByAliases(r, 'Tahun Lulus', ALUMNI_EXCEL_COLUMNS[10].aliases);
      const academic_year = readRowValueByAliases(r, 'Tahun Ajaran', ALUMNI_EXCEL_COLUMNS[11].aliases);

      // Skip completely empty rows
      if (
        !display &&
        !nik &&
        !full_name &&
        !rawGender &&
        !birth_place &&
        !rawBirthDate &&
        !parent_name &&
        !address &&
        !last_rombel_name &&
        !rawEntryYear &&
        !rawGradYear &&
        !academic_year
      ) {
        return;
      }

      const errors: string[] = [];

      // NIS/NISN validation + duplicate checks
      if (!nis && !nisn) {
        errors.push('NIS/NISN wajib diisi');
      }
      if (nis && nis.length > 40) errors.push('NIS maksimal 40 karakter');
      if (nisn && nisn.length > 40) errors.push('NISN maksimal 40 karakter');
      if (nis) {
        const key = nis.toLowerCase();
        if (existingNis.has(key)) errors.push(`Duplikat NIS (${nis}) di database`);
        else if (seenNis.has(key)) errors.push(`Duplikat NIS (${nis}) dalam file (baris #${seenNis.get(key)})`);
        else seenNis.set(key, rowNum);
      }
      if (nisn) {
        const key = nisn.toLowerCase();
        if (existingNisn.has(key)) errors.push(`Duplikat NISN (${nisn}) di database`);
        else if (seenNisn.has(key)) errors.push(`Duplikat NISN (${nisn}) dalam file (baris #${seenNisn.get(key)})`);
        else seenNisn.set(key, rowNum);
      }

      // NIK optional, 16 digits if present
      if (nik && nik !== '-') {
        if (!/^\d{16}$/.test(nik)) {
          errors.push(`NIK "${nik}" harus 16 digit angka`);
        }
      }

      // Nama Lengkap
      if (!full_name) errors.push('Nama Lengkap wajib diisi');
      else if (full_name.length < 2) errors.push('Nama Lengkap terlalu pendek');
      else if (full_name.length > 160) errors.push('Nama Lengkap maksimal 160 karakter');

      // Jenis Kelamin
      const genderRes = normalizeAlumniGender(rawGender);
      if (!genderRes.valid) {
        errors.push(rawGender ? `Jenis Kelamin "${rawGender}" harus L atau P` : 'Jenis Kelamin wajib diisi (L/P)');
      }

      // Tanggal Lahir
      const birthDateRes = normalizeAlumniDate(rawBirthDate);
      if (!birthDateRes.valid) {
        errors.push(`Format Tanggal Lahir "${rawBirthDate}" tidak valid (gunakan YYYY-MM-DD atau DD/MM/YYYY)`);
      }

      // Tahun Masuk & Tahun Lulus
      const entryYearRes = parseYearInt(rawEntryYear);
      if (!entryYearRes.valid) {
        errors.push(`Tahun Masuk "${rawEntryYear}" harus 4 digit (1950–2100)`);
      }
      const gradYearRes = parseYearInt(rawGradYear);
      if (!rawGradYear || rawGradYear === '-') {
        errors.push('Tahun Lulus wajib diisi');
      } else if (!gradYearRes.valid || gradYearRes.value === null) {
        errors.push(`Tahun Lulus "${rawGradYear}" harus 4 digit (1950–2100)`);
      } else if (entryYearRes.valid && entryYearRes.value !== null && gradYearRes.value < entryYearRes.value) {
        errors.push(`Tahun Lulus (${gradYearRes.value}) tidak boleh lebih kecil dari Tahun Masuk (${entryYearRes.value})`);
      }

      rows.push({
        rowNum,
        valid: errors.length === 0,
        errors,
        data: {
          nis_nisn_display: display,
          nis,
          nisn,
          nik: nik === '-' ? '' : nik,
          full_name,
          gender: genderRes.value,
          raw_gender: rawGender,
          birth_place: trunc(birth_place, 100),
          birth_date: birthDateRes.value,
          parent_name: trunc(parent_name, 160),
          address: trunc(address, 300),
          last_rombel_name: trunc(last_rombel_name, 60),
          entry_year: entryYearRes.value,
          graduation_year: gradYearRes.value,
          academic_year: trunc(academic_year, 32),
        },
      });
    });

    if (rows.length === 0) {
      throw new Error('Tidak ditemukan baris data alumni di file Excel. Pastikan header sesuai template.');
    }

    return {
      total: rows.length,
      validCount: rows.filter((r) => r.valid).length,
      invalidCount: rows.filter((r) => !r.valid).length,
      rows,
    } as T;
  }

  if (pathname === '/api/alumni/import/commit' && method === 'POST') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengimpor data alumni.');
    }
    const body = parseBody(options.body);
    const inputRows = Array.isArray(body.rows) ? body.rows : [];
    const existing = await listCol<AlumniRecord>('alumni', 1000);
    const existingNis = new Set(existing.map((a) => (a.nis || '').trim().toLowerCase()).filter(Boolean));
    const existingNisn = new Set(existing.map((a) => (a.nisn || '').trim().toLowerCase()).filter(Boolean));

    const toWrite: Array<{ docId: number; payload: Record<string, unknown>; meta: { rowNum: number; nis: string; nisn: string; full_name: string } }> = [];
    const failedErrors: Array<{ rowNum: number; nis: string; nisn: string; full_name: string; reason: string }> = [];
    const baseId = Date.now() * 1000;

    for (let i = 0; i < inputRows.length; i++) {
      const item = (inputRows[i] || {}) as { rowNum?: number; data?: Record<string, unknown> };
      const rowNum = Number(item.rowNum || i + 2);
      const d = (item.data || item) as Record<string, unknown>;
      const nis = trunc(d.nis, 40);
      const nisn = trunc(d.nisn, 40);
      const full_name = trunc(d.full_name, 160);
      const gender = d.gender === 'P' ? 'P' : d.gender === 'L' ? 'L' : '';
      const gradYear = Number(d.graduation_year);
      const entryYear = d.entry_year === null || d.entry_year === undefined || d.entry_year === '' ? null : Number(d.entry_year);

      const fail = (reason: string) => failedErrors.push({ rowNum, nis, nisn, full_name, reason });

      if (!nis && !nisn) { fail('NIS/NISN kosong'); continue; }
      if (!full_name) { fail('Nama Lengkap kosong'); continue; }
      if (gender !== 'L' && gender !== 'P') { fail('Jenis Kelamin harus L atau P'); continue; }
      if (!Number.isInteger(gradYear) || gradYear < 1950 || gradYear > 2100) { fail('Tahun Lulus tidak valid'); continue; }
      if (nis && existingNis.has(nis.toLowerCase())) { fail(`Duplikat NIS (${nis}) di database`); continue; }
      if (nisn && existingNisn.has(nisn.toLowerCase())) { fail(`Duplikat NISN (${nisn}) di database`); continue; }

      if (nis) existingNis.add(nis.toLowerCase());
      if (nisn) existingNisn.add(nisn.toLowerCase());

      const id = baseId + i;
      toWrite.push({
        docId: id,
        meta: { rowNum, nis, nisn, full_name },
        payload: {
          id,
          student_id: 0,
          nis,
          nisn,
          nik: trunc(d.nik, 40),
          full_name,
          gender,
          birth_place: trunc(d.birth_place, 100),
          birth_date: trunc(d.birth_date, 32),
          parent_name: trunc(d.parent_name, 160),
          entry_year: entryYear && Number.isInteger(entryYear) ? entryYear : null,
          graduation_year: gradYear,
          academic_year: trunc(d.academic_year, 32),
          last_rombel_name: trunc(d.last_rombel_name, 60),
          certificate_no: '',
          skl_no: '',
          phone: '',
          email: '',
          address: trunc(d.address, 300),
          current_activity: '',
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }

    let successCount = 0;
    const CHUNK = 400;
    for (let start = 0; start < toWrite.length; start += CHUNK) {
      const slice = toWrite.slice(start, start + CHUNK);
      try {
        const batch = writeBatch(db);
        for (const w of slice) {
          batch.set(doc(db, 'alumni', String(w.docId)), w.payload);
        }
        await batch.commit();
        successCount += slice.length;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan batch ke database.';
        for (const w of slice) {
          failedErrors.push({
            rowNum: w.meta.rowNum,
            nis: w.meta.nis,
            nisn: w.meta.nisn,
            full_name: w.meta.full_name,
            reason: msg,
          });
        }
      }
    }

    if (successCount > 0) {
      await logActivity(user, 'IMPORT', 'ALUMNI', `Mengimpor ${successCount} data alumni dari Excel (${failedErrors.length} gagal).`);
    }
    return {
      successCount,
      failedCount: failedErrors.length,
      errors: failedErrors,
    } as T;
  }

  const alumniIdMatch = pathname.match(/^\/api\/alumni\/(\d+)$/);
  if (alumniIdMatch && method === 'PUT') {
    const body = parseBody(options.body);
    const updatePayload: Record<string, unknown> = {
      phone: trunc(body.phone, 40),
      email: trunc(body.email, 140),
      address: trunc(body.address, 300),
      current_activity: trunc(body.current_activity, 200),
      certificate_no: trunc(body.certificate_no, 80),
      skl_no: trunc(body.skl_no, 80),
      updatedAt: serverTimestamp(),
    };
    if (Object.prototype.hasOwnProperty.call(body, 'nik')) updatePayload.nik = trunc(body.nik, 40);
    if (Object.prototype.hasOwnProperty.call(body, 'birth_place')) updatePayload.birth_place = trunc(body.birth_place, 100);
    if (Object.prototype.hasOwnProperty.call(body, 'birth_date')) updatePayload.birth_date = trunc(body.birth_date, 32);
    if (Object.prototype.hasOwnProperty.call(body, 'parent_name')) updatePayload.parent_name = trunc(body.parent_name, 160);
    if (Object.prototype.hasOwnProperty.call(body, 'academic_year')) updatePayload.academic_year = trunc(body.academic_year, 32);
    if (Object.prototype.hasOwnProperty.call(body, 'entry_year')) {
      const ey = body.entry_year === '' || body.entry_year === null ? null : Number(body.entry_year);
      updatePayload.entry_year = ey && Number.isInteger(ey) ? ey : null;
    }
    await updateDoc(doc(db, 'alumni', alumniIdMatch[1]), updatePayload);
    return { ok: true } as T;
  }

  const alumniDetailMatch = pathname.match(/^\/api\/alumni\/(\d+)\/detail$/);
  if (alumniDetailMatch && method === 'GET') {
    const alumniIdStr = alumniDetailMatch[1];
    const alumniSnap = await getDoc(doc(db, 'alumni', alumniIdStr));
    if (!alumniSnap.exists()) throw new Error('Data alumni tidak ditemukan.');
    const alumni = alumniSnap.data() as AlumniRecord;

    let student: StudentFull | null = null;
    let statusHistory: StudentStatusHistory[] = [];
    let attendanceSummary = { hadir: 0, sakit: 0, izin: 0, alpa: 0, total: 0 };
    let graduation: StudentGraduation | null = null;

    let effectiveStudentId = alumni.student_id || 0;
    if (effectiveStudentId <= 0 && (alumni.nisn || alumni.nis)) {
      const scopedStudents = await listStudentsScoped(user);
      const normNisn = (alumni.nisn || '').trim().toLowerCase();
      const normNis = (alumni.nis || '').trim().toLowerCase();
      const matched =
        (normNisn ? scopedStudents.find((s) => (s.nisn || '').trim().toLowerCase() === normNisn) : undefined) ||
        (normNis ? scopedStudents.find((s) => (s.nis || '').trim().toLowerCase() === normNis) : undefined);
      if (matched) effectiveStudentId = matched.id;
    }

    if (effectiveStudentId > 0) {
      const [stSnap, docsSnap, histSnap, rombels, classes, years, allAtt, allGrads, allStatusHist] = await Promise.all([
        getDoc(doc(db, 'students', String(effectiveStudentId))),
        getDocs(collection(db, 'students', String(effectiveStudentId), 'documents')),
        getDocs(collection(db, 'students', String(effectiveStudentId), 'rombel_history')),
        listCol<Rombel>('rombels', 100),
        listCol<SchoolClass>('classes', 50),
        listCol<AcademicYear>('academic_years', 50),
        listAttendanceScoped(user),
        listCol<StudentGraduation>('student_graduation', 500),
        listCol<StudentStatusHistory>('student_status_history', 500),
      ]);

      if (stSnap.exists()) {
        const raw = stSnap.data() as Student & { family?: StudentFamily | null; address?: StudentAddress | null };
        const enriched = enrichStudent(raw, rombels, classes, years);
        student = {
          ...enriched,
          family: raw.family || null,
          address: raw.address || null,
          documents: docsSnap.docs.map((d) => d.data() as StudentDocument),
          rombel_history: histSnap.docs.map((d) => d.data() as StudentRombelHistory).sort((a, b) => b.id - a.id),
        };
      }

      const myAtt = allAtt.filter((x) => x.student_id === effectiveStudentId);
      attendanceSummary = {
        hadir: myAtt.filter((x) => x.status === 'Hadir').length,
        sakit: myAtt.filter((x) => x.status === 'Sakit').length,
        izin: myAtt.filter((x) => x.status === 'Izin').length,
        alpa: myAtt.filter((x) => x.status === 'Alpa').length,
        total: myAtt.length,
      };
      graduation = allGrads.filter((g) => g.student_id === effectiveStudentId).sort((a, b) => b.id - a.id)[0] || null;
      statusHistory = allStatusHist.filter((h) => h.student_id === effectiveStudentId).sort((a, b) => b.id - a.id);
    }

    return { alumni, student, attendanceSummary, graduation, statusHistory } as T;
  }

  const alumniRestoreMatch = pathname.match(/^\/api\/alumni\/(\d+)\/restore$/);
  if (alumniRestoreMatch && method === 'POST') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengembalikan status alumni.');
    }
    const alumniIdStr = alumniRestoreMatch[1];
    const body = parseBody(options.body);
    const alumniRef = doc(db, 'alumni', alumniIdStr);
    const alSnap = await getDoc(alumniRef);
    if (!alSnap.exists()) throw new Error('Data alumni tidak ditemukan.');
    const al = alSnap.data() as AlumniRecord;

    if (!al.student_id || al.student_id <= 0) {
      throw new Error('Alumni ini berasal dari impor Excel lama dan tidak terhubung ke buku induk siswa aktif.');
    }
    const stRef = doc(db, 'students', String(al.student_id));
    const stSnap = await getDoc(stRef);
    if (!stSnap.exists()) {
      throw new Error('Data induk siswa asli tidak ditemukan di database.');
    }
    const st = stSnap.data() as Student;
    const histId = Date.now() * 1000;
    const batch = writeBatch(db);
    batch.update(stRef, { status: 'Aktif', updatedAt: serverTimestamp() });
    batch.delete(alumniRef);
    batch.set(doc(db, 'student_status_history', String(histId)), {
      id: histId,
      student_id: al.student_id,
      student_name: trunc(st.full_name, 160),
      from_status: trunc(st.status, 40),
      to_status: 'Aktif',
      academic_year_id: st.current_academic_year_id ?? null,
      academic_year_name: '',
      change_date: new Date().toISOString().slice(0, 10),
      reason: trunc(body.reason || 'Pengembalian status alumni menjadi Aktif', 300),
      notes: trunc(body.notes || 'Dikembalikan oleh admin melalui menu Data Alumni.', 400),
      recorded_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await logActivity(user, 'RESTORE', 'ALUMNI', `Mengembalikan status alumni ${st.full_name} menjadi Siswa Aktif.`);
    return { ok: true, message: `${st.full_name} berhasil dikembalikan menjadi Siswa Aktif.` } as T;
  }

  // --- TRACER STUDY ALUMNI ---
  if (pathname === '/api/tracer-study' && method === 'GET') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengakses Tracer Study Alumni.');
    }
    const [alumni, records] = await Promise.all([
      listCol<AlumniRecord>('alumni', 1000),
      listCol<TracerStudyRecord>('tracer_study', 1000),
    ]);
    return {
      alumni: alumni.sort((a, b) => (b.graduation_year - a.graduation_year) || a.full_name.localeCompare(b.full_name)),
      records,
    } as T;
  }

  const tracerIdMatch = pathname.match(/^\/api\/tracer-study\/(\d+)$/);
  if (tracerIdMatch && method === 'PUT') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat menyimpan Tracer Study Alumni.');
    }
    const alumniIdStr = tracerIdMatch[1];
    const alumniId = Number(alumniIdStr);
    const body = parseBody(options.body);

    const validStatuses: TracerStudyStatus[] = [
      'Melanjutkan Studi',
      'Bekerja',
      'Wirausaha',
      'Kursus / Pelatihan',
      'Belum Bekerja',
      'Lainnya',
    ];
    const validRelevances: TracerStudyRelevance[] = ['', 'Sangat Relevan', 'Relevan', 'Cukup', 'Kurang Relevan'];
    const validIncomes: TracerStudyIncome[] = [
      '',
      'Belum Berpenghasilan',
      '< Rp 1.500.000',
      'Rp 1.500.000 - Rp 3.000.000',
      'Rp 3.000.000 - Rp 5.000.000',
      '> Rp 5.000.000',
    ];

    const statusCategory = validStatuses.includes(body.status_category as TracerStudyStatus)
      ? (body.status_category as TracerStudyStatus)
      : 'Melanjutkan Studi';
    const relevance = validRelevances.includes(body.relevance as TracerStudyRelevance)
      ? (body.relevance as TracerStudyRelevance)
      : '';
    const monthlyIncome = validIncomes.includes(body.monthly_income as TracerStudyIncome)
      ? (body.monthly_income as TracerStudyIncome)
      : '';
    const satNum = Math.round(Number(body.satisfaction ?? 0));
    const satisfaction = Number.isFinite(satNum) ? Math.max(0, Math.min(5, satNum)) : 0;

    const alumniName = trunc(body.alumni_name, 160);
    if (!alumniName) throw new Error('Nama alumni wajib diisi.');
    const graduationYear = Number(body.graduation_year) || new Date().getFullYear();

    const institutionName = trunc(body.institution_name, 180);
    const majorOrRole = trunc(body.major_or_role, 160);
    const phone = trunc(body.phone, 40);
    const email = trunc(body.email, 140);

    const sharedFields = {
      alumni_name: alumniName,
      graduation_year: graduationYear,
      status_category: statusCategory,
      institution_name: institutionName,
      major_or_role: majorOrRole,
      entry_year_or_start: trunc(body.entry_year_or_start, 40),
      city: trunc(body.city, 100),
      phone,
      email,
      relevance,
      satisfaction,
      monthly_income: monthlyIncome,
      survey_date: trunc(body.survey_date || new Date().toISOString().slice(0, 10), 32),
      feedback: trunc(body.feedback, 500),
    };

    const ref = doc(db, 'tracer_study', alumniIdStr);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...sharedFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: alumniId,
        alumni_id: alumniId,
        ...sharedFields,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (body.sync_to_alumni !== false) {
      const summary = [
        statusCategory,
        institutionName,
        majorOrRole,
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 200);
      const alumniRef = doc(db, 'alumni', alumniIdStr);
      const alumniSnap = await getDoc(alumniRef);
      if (alumniSnap.exists()) {
        const alumniUpdate: Record<string, unknown> = {
          current_activity: summary,
          updatedAt: serverTimestamp(),
        };
        if (phone) alumniUpdate.phone = phone;
        if (email) alumniUpdate.email = email;
        await updateDoc(alumniRef, alumniUpdate);
      }
    }

    await logActivity(user, 'UPDATE', 'TRACER_STUDY', `Memperbarui tracer study ${alumniName} (${statusCategory}).`);
    return { ok: true } as T;
  }

  if (tracerIdMatch && method === 'DELETE') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat menghapus Tracer Study Alumni.');
    }
    await deleteDoc(doc(db, 'tracer_study', tracerIdMatch[1]));
    return { ok: true } as T;
  }

  if (pathname === '/api/tracer-study/config' && method === 'GET') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengelola formulir Tracer Study.');
    }
    const cfgSnap = await getDoc(doc(db, 'public_config', 'tracer_form'));
    if (cfgSnap.exists()) {
      return cfgSnap.data() as T;
    }
    const school = await getSchoolProfile();
    const rawLogo = typeof school?.logo_url === 'string' ? school.logo_url : '';
    const safeLogo = rawLogo.length <= 48000 && (rawLogo === '' || rawLogo.startsWith('/') || rawLogo.startsWith('http://') || rawLogo.startsWith('https://') || rawLogo.startsWith('data:image/'))
      ? rawLogo
      : '';
    const initial: TracerFormConfig = {
      school_name: trunc(school?.name || 'Sekolah/Madrasah', 160),
      school_logo_url: safeLogo,
      is_open: true,
      welcome_message: 'Mohon luangkan 1–2 menit untuk mengisi pendataan lulusan demi peningkatan mutu pendidikan kami.',
    };
    await setDoc(doc(db, 'public_config', 'tracer_form'), {
      ...initial,
      updatedAt: serverTimestamp(),
    });
    return initial as T;
  }

  if (pathname === '/api/tracer-study/config' && method === 'PUT') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat mengubah status formulir Tracer Study.');
    }
    const body = parseBody(options.body);
    const school = await getSchoolProfile();
    const rawLogo = typeof body.school_logo_url === 'string' ? body.school_logo_url : (school?.logo_url || '');
    const safeLogo = rawLogo.length <= 48000 && (rawLogo === '' || rawLogo.startsWith('/') || rawLogo.startsWith('http://') || rawLogo.startsWith('https://') || rawLogo.startsWith('data:image/'))
      ? rawLogo
      : '';
    const payload: TracerFormConfig = {
      school_name: trunc(body.school_name || school?.name || 'Sekolah/Madrasah', 160),
      school_logo_url: safeLogo,
      is_open: Boolean(body.is_open),
      welcome_message: trunc(body.welcome_message, 400),
    };
    await setDoc(doc(db, 'public_config', 'tracer_form'), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return payload as T;
  }

  if (pathname === '/api/tracer-study/submissions' && method === 'GET') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat melihat kiriman formulir Tracer Study.');
    }
    const list = await listCol<TracerSubmissionRecord>('tracer_submissions', 300);
    return list.sort((a, b) => String(b.survey_date || '').localeCompare(String(a.survey_date || ''))) as T;
  }

  const tracerSubApproveMatch = pathname.match(/^\/api\/tracer-study\/submissions\/([a-zA-Z0-9_\-]+)\/approve$/);
  if (tracerSubApproveMatch && method === 'POST') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat menyetujui kiriman Tracer Study.');
    }
    const subId = tracerSubApproveMatch[1];
    const body = parseBody(options.body);
    const alumniId = Number(body.alumni_id);
    if (!Number.isFinite(alumniId) || alumniId <= 0) {
      throw new Error('Pilih data alumni yang cocok sebelum menyetujui kiriman ini.');
    }
    const subRef = doc(db, 'tracer_submissions', subId);
    const subSnap = await getDoc(subRef);
    if (!subSnap.exists()) throw new Error('Kiriman formulir tidak ditemukan atau sudah diproses.');
    const sub = subSnap.data() as TracerSubmissionRecord;

    const alumniRef = doc(db, 'alumni', String(alumniId));
    const alumniSnap = await getDoc(alumniRef);
    if (!alumniSnap.exists()) throw new Error('Data alumni tujuan tidak ditemukan.');
    const alumniData = alumniSnap.data() as AlumniRecord;

    const tracerRef = doc(db, 'tracer_study', String(alumniId));
    const tracerSnap = await getDoc(tracerRef);
    const shared = {
      alumni_name: trunc(alumniData.full_name, 160),
      graduation_year: Number(alumniData.graduation_year) || Number(sub.graduation_year) || new Date().getFullYear(),
      status_category: sub.status_category,
      institution_name: trunc(sub.institution_name, 180),
      major_or_role: trunc(sub.major_or_role, 160),
      entry_year_or_start: trunc(sub.entry_year_or_start, 40),
      city: trunc(sub.city, 100),
      phone: trunc(sub.phone, 40),
      email: trunc(sub.email, 140),
      relevance: sub.relevance || '',
      satisfaction: Number(sub.satisfaction) || 0,
      monthly_income: sub.monthly_income || '',
      survey_date: trunc(sub.survey_date || new Date().toISOString().slice(0, 10), 32),
      feedback: trunc(sub.feedback, 500),
    };

    const batch = writeBatch(db);
    if (tracerSnap.exists()) {
      batch.update(tracerRef, { ...shared, updatedAt: serverTimestamp() });
    } else {
      batch.set(tracerRef, {
        id: alumniId,
        alumni_id: alumniId,
        ...shared,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const summary = [shared.status_category, shared.institution_name, shared.major_or_role]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 200);
    const alumniUpdate: Record<string, unknown> = {
      current_activity: summary,
      updatedAt: serverTimestamp(),
    };
    if (shared.phone) alumniUpdate.phone = shared.phone;
    if (shared.email) alumniUpdate.email = shared.email;
    batch.update(alumniRef, alumniUpdate);
    batch.delete(subRef);
    await batch.commit();

    await logActivity(user, 'APPROVE', 'TRACER_STUDY', `Menyetujui kiriman formulir tracer study untuk ${alumniData.full_name}.`);
    return { ok: true } as T;
  }

  const tracerSubDelMatch = pathname.match(/^\/api\/tracer-study\/submissions\/([a-zA-Z0-9_\-]+)$/);
  if (tracerSubDelMatch && method === 'DELETE') {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Admin Sekolah atau Super Admin yang dapat menghapus kiriman Tracer Study.');
    }
    await deleteDoc(doc(db, 'tracer_submissions', tracerSubDelMatch[1]));
    return { ok: true } as T;
  }

  // --- REPORTS ---
  const reportMatch = pathname.match(/^\/api\/reports\/([a-z\-]+)$/);
  if (reportMatch && method === 'GET') {
    const type = reportMatch[1];
    const [school, students, rombels, classes, years, alumni, attendance] = await Promise.all([
      getSchoolProfile(),
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<AcademicYear>('academic_years', 50),
      user.role_key === 'super_admin' || user.role_key === 'admin_sekolah' ? listCol<AlumniRecord>('alumni', 300) : Promise.resolve([]),
      user.role_key === 'operator' ? Promise.resolve([]) : listAttendanceScoped(user),
    ]);
    const rombelFilter = search.get('rombel_id');
    const enriched = students.map((s) => enrichStudent(s, rombels, classes, years));
    let title = 'Laporan Data Siswa';
    let rows: Record<string, unknown>[] = [];

    if (type === 'alumni') {
      title = 'Laporan Data Alumni';
      rows = alumni.map((a) => ({ NIS: a.nis, NISN: a.nisn, Nama: a.full_name, JK: a.gender, Lulus: a.graduation_year, Rombel: a.last_rombel_name, Aktivitas: a.current_activity || '-' }));
    } else if (type === 'absensi') {
      title = 'Rekap Absensi Siswa';
      rows = enriched.map((s) => {
        const sa = attendance.filter((a) => a.student_id === s.id);
        return { NIS: s.nis, Nama: s.full_name, Rombel: s.rombel_name, Hadir: sa.filter((x) => x.status === 'Hadir').length, Sakit: sa.filter((x) => x.status === 'Sakit').length, Izin: sa.filter((x) => x.status === 'Izin').length, Alpa: sa.filter((x) => x.status === 'Alpa').length };
      });
    } else if (type === 'orang-tua') {
      title = 'Data Orang Tua / Wali';
      rows = enriched.map((s) => ({ NIS: s.nis, Nama: s.full_name, Rombel: s.rombel_name, Ayah: s.family?.father_name || '-', Ibu: s.family?.mother_name || '-', HP: s.family?.father_phone || s.phone || '-' }));
    } else if (type === 'statistik') {
      title = 'Statistik Peserta Didik';
      rows = rombels.map((r) => {
        const rs = enriched.filter((s) => s.current_rombel_id === r.id);
        return { Rombel: r.rombel_name, Laki: rs.filter((x) => x.gender === 'L').length, Perempuan: rs.filter((x) => x.gender === 'P').length, Total: rs.length };
      });
    } else {
      let subset = enriched;
      if (type === 'per-rombel' && rombelFilter) subset = enriched.filter((s) => String(s.current_rombel_id) === rombelFilter);
      if (type === 'aktif') subset = enriched.filter((s) => isStudentActive(s.status));
      if (type === 'pindahan-masuk') subset = enriched.filter((s) => s.status === 'Pindahan Masuk');
      if (type === 'pindahan-keluar') subset = enriched.filter((s) => isStudentMoved(s.status));
      if (type === 'keluar') subset = enriched.filter((s) => isStudentWithdrawn(s.status));
      if (type === 'lulus') subset = enriched.filter((s) => isStudentGraduated(s.status));
      rows = subset.map((s) => ({ NIS: s.nis, NISN: s.nisn, 'Nama Lengkap': s.full_name, JK: s.gender, Rombel: s.rombel_name, Status: s.status, 'Tahun Masuk': s.entry_year }));
    }

    return {
      title,
      school,
      activeYear: years.find((y) => y.is_active) || years[0] || null,
      rows,
      generatedAt: new Date().toISOString(),
    } as T;
  }

  // --- BACKUP ---
  if (pathname === '/api/backup' && method === 'GET') {
    const [history, students, attendance, alumni, users] = await Promise.all([
      listCol<BackupHistory>('backup_history', 50),
      listStudentsScoped(user),
      listAttendanceScoped(user),
      listCol<AlumniRecord>('alumni', 300),
      listCol<Record<string, unknown>>('user_profiles', 100),
    ]);
    return {
      history: history.sort((a, b) => b.id - a.id),
      storageSummary: {
        tablesCount: 21,
        studentsCount: students.length,
        attendanceCount: attendance.length,
        alumniCount: alumni.length,
        usersCount: users.length,
      },
    } as T;
  }

  if (pathname === '/api/backup/create' && method === 'POST') {
    const body = parseBody(options.body);
    const backupType = body.backup_type === 'SQL' ? 'SQL' : 'ZIP';
    const scope = trunc(body.scope || 'all', 64);
    const [school, years, semesters, classes, rombels, students, attendance, sessions, transfers, grads, alumni, cards, logs] = await Promise.all([
      getSchoolProfile(),
      listCol<AcademicYear>('academic_years', 50),
      listCol<Semester>('semesters', 100),
      listCol<SchoolClass>('classes', 50),
      listCol<Rombel>('rombels', 100),
      listStudentsScoped(user),
      listAttendanceScoped(user),
      listCol<AttendanceSession>('attendance_sessions', 20),
      listCol<StudentTransfer>('student_transfers', 200),
      listCol<StudentGraduation>('student_graduation', 200),
      listCol<AlumniRecord>('alumni', 300),
      listCol<StudentCardRecord>('student_cards', 300),
      listCol<ActivityLog>('activity_logs', 100),
    ]);
    const snapshot: DatabaseSchema = {
      roles: STATIC_ROLES,
      users: [],
      school_profile: school ? [school] : [],
      academic_years: years,
      semesters,
      classes,
      rombels,
      students: students.map((s) => stripSystemFields(s as unknown as Record<string, unknown>) as unknown as Student),
      student_families: [],
      student_addresses: [],
      student_documents: [],
      student_rombel_history: [],
      attendance_sessions: sessions,
      attendance,
      student_transfers: transfers,
      student_graduation: grads,
      alumni,
      student_cards: cards,
      activity_logs: logs,
      backup_history: [],
      application_settings: [await getAppSettings()],
    };
    const sqlText = generateMySQLDumpClient(snapshot);
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    let fileName = `buku-induk-${ts}.sql`;
    let fileSize = sqlText.length;

    if (backupType === 'SQL') {
      triggerDownload(new Blob([sqlText], { type: 'application/sql;charset=utf-8' }), fileName);
    } else {
      fileName = `buku-induk-${ts}.zip`;
      const zip = new JSZip();
      zip.file('database.sql', sqlText);
      zip.file('database.json', JSON.stringify(snapshot, null, 2));
      const blob = await zip.generateAsync({ type: 'blob' });
      fileSize = blob.size;
      triggerDownload(blob, fileName);
    }

    const id = nextNumId();
    const entry = {
      id,
      file_name: fileName,
      backup_type: backupType,
      scope,
      file_size: fileSize,
      is_auto_pre_restore: false,
      created_by: trunc(user.full_name, 140),
      createdBy: uid,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'backup_history', String(id)), entry);
    return { ...entry, created_at: new Date().toISOString() } as T;
  }

  const backupDelMatch = pathname.match(/^\/api\/backup\/(\d+)$/);
  if (backupDelMatch && method === 'DELETE') {
    await deleteDoc(doc(db, 'backup_history', backupDelMatch[1]));
    return { ok: true } as T;
  }

  // --- SCHOOL PROFILE & SETTINGS ---
  if (pathname === '/api/school-profile' && method === 'GET') {
    return (await getSchoolProfile()) as T;
  }

  if (pathname === '/api/school-profile' && method === 'PUT') {
    const body = parseBody(options.body);
    await updateDoc(doc(db, 'school_config', 'profile'), {
      name: trunc(body.name, 160),
      level: (['MI/SD', 'MTs/SMP', 'MA/SMA/SMK'].includes(String(body.level)) ? String(body.level) : 'MTs/SMP'),
      npsn: trunc(body.npsn, 32),
      nsm: trunc(body.nsm, 32),
      status: body.status === 'Swasta' ? 'Swasta' : 'Negeri',
      address: trunc(body.address, 300),
      village: trunc(body.village, 100),
      district: trunc(body.district, 100),
      city: trunc(body.city, 100),
      province: trunc(body.province, 100),
      postal_code: trunc(body.postal_code, 16),
      phone: trunc(body.phone, 40),
      email: trunc(body.email, 120),
      website: trunc(body.website, 200),
      principal_name: trunc(body.principal_name, 140),
      principal_nip: trunc(body.principal_nip, 40),
      letterhead_text: trunc(body.letterhead_text, 400),
      principal_signature_text: trunc(body.principal_signature_text, 160),
      updatedAt: serverTimestamp(),
    });
    return { ok: true } as T;
  }

  const schoolUploadMatch = pathname.match(/^\/api\/school-profile\/upload\/(logo|principal_photo|principal_signature|school_stamp)$/);
  if (schoolUploadMatch && (method === 'POST' || method === 'DELETE')) {
    if (user.role_key !== 'super_admin' && user.role_key !== 'admin_sekolah') {
      throw new Error('Hanya Super Admin atau Admin Sekolah yang dapat mengganti aset lembaga.');
    }
    const field = schoolUploadMatch[1] as SchoolAssetMode;
    const fieldMap: Record<SchoolAssetMode, string> = {
      logo: 'logo_url',
      principal_photo: 'principal_photo_url',
      principal_signature: 'principal_signature_url',
      school_stamp: 'school_stamp_url',
    };
    const labelMap: Record<SchoolAssetMode, string> = {
      logo: 'logo lembaga',
      principal_photo: 'foto kepala sekolah/madrasah',
      principal_signature: 'tanda tangan kepala sekolah/madrasah',
      school_stamp: 'stempel sekolah/madrasah',
    };
    if (method === 'DELETE') {
      await updateDoc(doc(db, 'school_config', 'profile'), {
        [fieldMap[field]]: '',
        updatedAt: serverTimestamp(),
      }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, 'school_config/profile'));
      await logActivity(user, 'UPDATE', 'PENGATURAN', `Menghapus ${labelMap[field]}.`);
      return { url: '' } as T;
    }
    const fd = options.body instanceof FormData ? options.body : null;
    const rawFile = fd?.get('file') || fd?.get('photo');
    if (!(rawFile instanceof File)) {
      throw new Error('Pilih file gambar (JPG, PNG, atau WebP) terlebih dahulu.');
    }
    const url = await compressSchoolAsset(rawFile, field);
    await updateDoc(doc(db, 'school_config', 'profile'), {
      [fieldMap[field]]: url,
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, 'school_config/profile'));
    await logActivity(user, 'UPDATE', 'PENGATURAN', `Memperbarui ${labelMap[field]}.`);
    return { url } as T;
  }

  if (pathname === '/api/settings' && method === 'GET') {
    return (await getAppSettings()) as T;
  }

  if (pathname === '/api/settings' && method === 'PUT') {
    const body = parseBody(options.body);
    await updateDoc(doc(db, 'school_config', 'settings'), {
      session_timeout_minutes: Number(body.session_timeout_minutes || 60),
      max_upload_mb: Number(body.max_upload_mb || 5),
      card_orientation: body.card_orientation === 'portrait' ? 'portrait' : 'landscape',
      card_per_page: Number(body.card_per_page || 8),
      card_default_template: ['navy-classic', 'emerald-modern', 'minimal-white'].includes(String(body.card_default_template))
        ? String(body.card_default_template)
        : 'navy-classic',
      auto_backup_enabled: Boolean(body.auto_backup_enabled),
      auto_backup_schedule: trunc(body.auto_backup_schedule || 'weekly', 64),
      maintenance_mode: Boolean(body.maintenance_mode),
      updatedAt: serverTimestamp(),
    });
    return { ok: true } as T;
  }

  // --- USERS ---
  if (pathname === '/api/users' && method === 'GET') {
    const snap = await getDocs(query(collection(db, 'user_profiles'), limit(100)));
    const users = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: Number(data.id),
        uid: d.id,
        username: String(data.username || ''),
        full_name: String(data.full_name || ''),
        email: String(data.email || ''),
        phone: String(data.phone || ''),
        role_id: Number(data.role_id || 0),
        role_key: (data.role_key === 'pending' ? 'operator' : String(data.role_key || 'operator')) as RoleKey,
        assigned_rombel_id: data.assigned_rombel_id ? Number(data.assigned_rombel_id) : null,
        is_active: Boolean(data.is_active),
        last_login_at: data.last_login_at ? String(data.last_login_at) : null,
        created_at: '',
      };
    });
    return { users, roles: STATIC_ROLES } as T;
  }

  const userUpdateMatch = pathname.match(/^\/api\/users\/(\d+)$/);
  if (userUpdateMatch && method === 'PUT') {
    const targetNumId = Number(userUpdateMatch[1]);
    const body = parseBody(options.body);
    const snap = await getDocs(query(collection(db, 'user_profiles'), where('id', '==', targetNumId), limit(1)));
    if (snap.empty) throw new Error('Pengguna tidak ditemukan.');
    const targetRef = snap.docs[0].ref;
    const roleKey = (['super_admin', 'admin_sekolah', 'operator', 'wali_kelas', 'pending'].includes(String(body.role_key))
      ? String(body.role_key)
      : 'operator') as RoleKey | 'pending';
    await updateDoc(targetRef, {
      username: trunc(body.username, 80),
      full_name: trunc(body.full_name, 140),
      phone: trunc(body.phone, 40),
      role_key: roleKey,
      role_id: ROLE_ID_MAP[roleKey],
      assigned_rombel_id: body.assigned_rombel_id ? Number(body.assigned_rombel_id) : null,
      is_active: Boolean(body.is_active),
      updatedAt: serverTimestamp(),
    });
    return { ok: true } as T;
  }

  if (pathname === '/api/users' && method === 'POST') {
    throw new Error('Pada mode Firebase Google Auth, minta staf masuk menggunakan tombol "Masuk dengan Google", lalu aktifkan dan atur perannya di daftar pengguna ini.');
  }

  if (userUpdateMatch && method === 'DELETE') {
    const targetNumId = Number(userUpdateMatch[1]);
    const snap = await getDocs(query(collection(db, 'user_profiles'), where('id', '==', targetNumId), limit(1)));
    if (!snap.empty) await deleteDoc(snap.docs[0].ref);
    return { ok: true } as T;
  }

  // --- LOGS ---
  if (pathname === '/api/logs' && method === 'GET') {
    const list = await listCol<ActivityLog>('activity_logs', 100);
    const q = (search.get('q') || '').trim().toLowerCase();
    return list
      .filter((l) => !q || `${l.user_name} ${l.module} ${l.action} ${l.description}`.toLowerCase().includes(q))
      .sort((a, b) => b.id - a.id) as T;
  }

  throw new Error(`Endpoint belum tersedia di mode Firebase: ${method} ${pathname}`);
}

export async function firebaseApiDownload(rawUrl: string, fallbackFilename: string): Promise<void> {
  const user = await getCurrentUserProfile();
  const parsed = new URL(rawUrl, window.location.origin);
  const pathname = parsed.pathname;

  if (pathname === '/api/students/import/template') {
    const rombels = await listCol<Rombel>('rombels', 100);
    triggerDownload(buildStudentTemplateBlob(rombels), fallbackFilename);
    return;
  }

  if (pathname === '/api/students/export/excel') {
    const [students, rombels] = await Promise.all([
      listStudentsScoped(user),
      listCol<Rombel>('rombels', 100),
    ]);
    const q = (parsed.searchParams.get('q') || '').trim().toLowerCase();
    const classId = parsed.searchParams.get('class_id');
    const rombelId = parsed.searchParams.get('rombel_id');
    const status = parsed.searchParams.get('status');
    const entryYear = parsed.searchParams.get('entry_year');

    const filtered = students.filter((s) => {
      if (q && !`${s.full_name} ${s.nis} ${s.nisn} ${s.nik || ''}`.toLowerCase().includes(q)) return false;
      if (rombelId && String(s.current_rombel_id || '') !== rombelId) return false;
      if (classId) {
        const r = rombels.find((rb) => rb.id === s.current_rombel_id);
        if (!r || String(r.class_id) !== classId) return false;
      }
      if (status && status !== 'Semua' && s.status !== status) return false;
      if (entryYear && String(s.entry_year) !== entryYear) return false;
      return true;
    });

    const rows = filtered.map((s) => {
      const rombelName = rombels.find((r) => r.id === s.current_rombel_id)?.rombel_name || '';
      return studentToExcelRow(
        s as Student & { family?: Partial<StudentFamily> | null; address?: Partial<StudentAddress> | null },
        rombelName
      );
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [studentToExcelRow({} as Student, '')]);
    ws['!cols'] = STUDENT_EXCEL_COLUMNS.map((c) => ({ wch: c.width }));
    XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    triggerDownload(
      new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      fallbackFilename
    );
    return;
  }

  if (pathname === '/api/alumni/import/template') {
    triggerDownload(buildAlumniTemplateBlob(), fallbackFilename);
    return;
  }

  if (pathname === '/api/alumni/export') {
    const alumni = await listCol<AlumniRecord>('alumni', 1000);
    const rows = alumni.map((a) => ({
      'NIS/NISN': [a.nis, a.nisn].filter(Boolean).join(' / '),
      NIS: a.nis,
      NISN: a.nisn,
      NIK: a.nik || '',
      'Nama Lengkap': a.full_name,
      'Jenis Kelamin': a.gender,
      'Tempat Lahir': a.birth_place || '',
      'Tanggal Lahir': a.birth_date || '',
      'Nama Orang Tua': a.parent_name || '',
      Alamat: a.address || '',
      'Kelas Terakhir': a.last_rombel_name || '',
      'Tahun Masuk': a.entry_year ?? '',
      'Tahun Lulus': a.graduation_year,
      'Tahun Ajaran': a.academic_year || '',
      'No Ijazah': a.certificate_no || '',
      'No SKL': a.skl_no || '',
      'No HP': a.phone || '',
      Email: a.email || '',
      Aktivitas: a.current_activity || '',
    }));
    triggerDownload(buildWorkbookBlob(rows, 'Data Alumni'), fallbackFilename);
    return;
  }

  if (pathname === '/api/tracer-study/export') {
    const [alumni, records] = await Promise.all([
      listCol<AlumniRecord>('alumni', 1000),
      listCol<TracerStudyRecord>('tracer_study', 1000),
    ]);
    const recMap = new Map<number, TracerStudyRecord>();
    for (const r of records) recMap.set(r.alumni_id, r);
    const rows = alumni
      .sort((a, b) => (b.graduation_year - a.graduation_year) || a.full_name.localeCompare(b.full_name))
      .map((a) => {
        const t = recMap.get(a.id);
        return {
          'NIS/NISN': [a.nis, a.nisn].filter(Boolean).join(' / '),
          'Nama Alumni': a.full_name,
          'Tahun Lulus': a.graduation_year,
          'Kelas Terakhir': a.last_rombel_name || '',
          'Status Tracer': t ? 'Sudah Mengisi' : 'Belum Mengisi',
          'Status Saat Ini': t?.status_category || '',
          'Instansi / Kampus / Perusahaan': t?.institution_name || '',
          'Jurusan / Jabatan / Bidang': t?.major_or_role || '',
          'Tahun Mulai': t?.entry_year_or_start || '',
          'Kota Domisili': t?.city || '',
          'No. WA / HP': t?.phone || a.phone || '',
          Email: t?.email || a.email || '',
          'Relevansi Pendidikan': t?.relevance || '',
          'Kepuasan (1-5)': t && t.satisfaction > 0 ? t.satisfaction : '',
          'Kisaran Penghasilan': t?.monthly_income || '',
          'Tanggal Survei': t?.survey_date || '',
          'Saran / Masukan': t?.feedback || '',
        };
      });
    triggerDownload(buildWorkbookBlob(rows, 'Tracer Study Alumni'), fallbackFilename);
    return;
  }

  if (pathname === '/api/attendance/export') {
    const rombelId = Number(parsed.searchParams.get('rombel_id'));
    const monthStr = parsed.searchParams.get('month') || new Date().toISOString().slice(0, 7);
    const data = await firebaseApiFetch<{ recap: Array<Record<string, unknown>> }>(
      `/api/attendance/recap?rombel_id=${rombelId}&month=${monthStr}`
    );
    triggerDownload(buildWorkbookBlob(data.recap, 'Rekap Absensi'), fallbackFilename);
    return;
  }

  throw new Error('Unduhan tidak tersedia di mode Firebase.');
}

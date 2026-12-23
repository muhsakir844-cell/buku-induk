import fs from 'fs';
import path from 'path';
import type { DatabaseSchema, PublicUser, UserRecord } from '../src/types';
import { hashPassword } from './security';

export const STORAGE_DIR = path.resolve(process.cwd(), 'storage');
export const BACKUP_DIR = path.resolve(STORAGE_DIR, 'backup');
export const DB_FILE = path.resolve(STORAGE_DIR, 'database.json');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
export const UPLOAD_PHOTOS_DIR = path.resolve(UPLOADS_DIR, 'foto-siswa');
export const UPLOAD_DOCS_DIR = path.resolve(UPLOADS_DIR, 'dokumen-siswa');
export const UPLOAD_LOGO_DIR = path.resolve(UPLOADS_DIR, 'logo');

const LOGO_URL = '/src/assets/images/school_crest_logo_1798000088057.jpg';
const PRINCIPAL_PHOTO = '/src/assets/images/principal_photo_1798000091968.jpg';
const PHOTO_MALE = '/src/assets/images/student_photo_male_1798000091156.jpg';
const PHOTO_FEMALE = '/src/assets/images/student_photo_female_1798000092716.jpg';

export function ensureDirectories(): void {
  [
    STORAGE_DIR,
    BACKUP_DIR,
    UPLOADS_DIR,
    UPLOAD_PHOTOS_DIR,
    UPLOAD_DOCS_DIR,
    UPLOAD_LOGO_DIR,
  ].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

function buildSeedDatabase(): DatabaseSchema {
  const now = new Date().toISOString();
  const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim() || '';

  const roles: DatabaseSchema['roles'] = [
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
        'dashboard',
        'siswa',
        'import-excel',
        'tahun-ajaran',
        'rombel',
        'absensi',
        'kartu-siswa',
        'pindahan',
        'kenaikan-kelas',
        'alumni',
        'laporan',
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

  const users: UserRecord[] = [
    {
      id: 1,
      username: 'superadmin',
      full_name: 'H. Ahmad Fauzi, S.Pd.I',
      email: 'superadmin@mtsn1nusantara.sch.id',
      phone: '081234567890',
      role_id: 1,
      role_key: 'super_admin',
      assigned_rombel_id: null,
      password_hash: envAdminPass ? hashPassword(envAdminPass) : '',
      is_active: true,
      last_login_at: null,
      created_at: now,
    },
    {
      id: 2,
      username: 'adminsekolah',
      full_name: 'Dra. Hj. Siti Aminah',
      email: 'admin@mtsn1nusantara.sch.id',
      phone: '081234567891',
      role_id: 2,
      role_key: 'admin_sekolah',
      assigned_rombel_id: null,
      password_hash: '',
      is_active: true,
      last_login_at: null,
      created_at: now,
    },
    {
      id: 3,
      username: 'operator',
      full_name: 'Rizky Pratama, A.Md',
      email: 'operator@mtsn1nusantara.sch.id',
      phone: '081234567892',
      role_id: 3,
      role_key: 'operator',
      assigned_rombel_id: null,
      password_hash: '',
      is_active: true,
      last_login_at: null,
      created_at: now,
    },
    {
      id: 4,
      username: 'walikelas7a',
      full_name: 'Budi Santoso, S.Pd',
      email: 'budi.santoso@mtsn1nusantara.sch.id',
      phone: '081234567893',
      role_id: 4,
      role_key: 'wali_kelas',
      assigned_rombel_id: 1,
      password_hash: '',
      is_active: true,
      last_login_at: null,
      created_at: now,
    },
  ];

  const school_profile: DatabaseSchema['school_profile'] = [
    {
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
      logo_url: LOGO_URL,
      principal_photo_url: PRINCIPAL_PHOTO,
      letterhead_text: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA\nKANTOR KEMENTERIAN AGAMA KABUPATEN BOGOR',
      principal_signature_text: 'Drs. H. Mulyadi Rahman, M.Pd',
      principal_signature_url: '',
      updated_at: now,
    },
  ];

  const academic_years: DatabaseSchema['academic_years'] = [
    {
      id: 1,
      year_name: '2024/2025',
      start_date: '2024-07-15',
      end_date: '2025-06-21',
      is_active: false,
      is_archived: true,
      created_at: '2024-07-01T08:00:00.000Z',
    },
    {
      id: 2,
      year_name: '2025/2026',
      start_date: '2025-07-14',
      end_date: '2026-06-20',
      is_active: true,
      is_archived: false,
      created_at: '2025-07-01T08:00:00.000Z',
    },
  ];

  const semesters: DatabaseSchema['semesters'] = [
    { id: 1, academic_year_id: 1, name: 'Ganjil', start_date: '2024-07-15', end_date: '2024-12-20', is_active: false },
    { id: 2, academic_year_id: 1, name: 'Genap', start_date: '2025-01-06', end_date: '2025-06-21', is_active: false },
    { id: 3, academic_year_id: 2, name: 'Ganjil', start_date: '2025-07-14', end_date: '2025-12-19', is_active: true },
    { id: 4, academic_year_id: 2, name: 'Genap', start_date: '2026-01-05', end_date: '2026-06-20', is_active: false },
  ];

  const classes: DatabaseSchema['classes'] = [
    { id: 1, level_name: 'VII', level_order: 1, description: 'Tingkat Kelas VII (Satu)' },
    { id: 2, level_name: 'VIII', level_order: 2, description: 'Tingkat Kelas VIII (Dua)' },
    { id: 3, level_name: 'IX', level_order: 3, description: 'Tingkat Kelas IX (Tiga)' },
  ];

  const rombels: DatabaseSchema['rombels'] = [
    { id: 1, class_id: 1, academic_year_id: 2, rombel_name: 'VII-A', homeroom_teacher_id: 4, homeroom_teacher_name: 'Budi Santoso, S.Pd', capacity: 32, room_name: 'Ruang 101', created_at: now },
    { id: 2, class_id: 1, academic_year_id: 2, rombel_name: 'VII-B', homeroom_teacher_id: null, homeroom_teacher_name: 'Nurhayati, S.Pd.I', capacity: 32, room_name: 'Ruang 102', created_at: now },
    { id: 3, class_id: 2, academic_year_id: 2, rombel_name: 'VIII-A', homeroom_teacher_id: null, homeroom_teacher_name: 'Drs. Hendra Wijaya', capacity: 32, room_name: 'Ruang 201', created_at: now },
    { id: 4, class_id: 2, academic_year_id: 2, rombel_name: 'VIII-B', homeroom_teacher_id: null, homeroom_teacher_name: 'Dewi Kurniasih, M.Pd', capacity: 32, room_name: 'Ruang 202', created_at: now },
    { id: 5, class_id: 3, academic_year_id: 2, rombel_name: 'IX-A', homeroom_teacher_id: null, homeroom_teacher_name: 'H. Rahmat Hidayat, S.Ag', capacity: 30, room_name: 'Ruang 301', created_at: now },
    { id: 6, class_id: 3, academic_year_id: 2, rombel_name: 'IX-B', homeroom_teacher_id: null, homeroom_teacher_name: 'Fitriani, S.Pd', capacity: 30, room_name: 'Ruang 302', created_at: now },
  ];

  // Realistic Indonesian student roster
  const seedRoster: Array<{
    name: string;
    nick: string;
    gender: 'L' | 'P';
    birthPlace: string;
    birthDate: string;
    religion: string;
    rombelId: number;
    entryYear: number;
    acceptedClass: string;
    status: DatabaseSchema['students'][number]['status'];
    prevSchool: string;
    father: string;
    mother: string;
    fatherJob: string;
    motherJob: string;
    village: string;
    district: string;
    kip?: string;
  }> = [
    { name: 'Muhammad Yusuf Al-Farizi', nick: 'Yusuf', gender: 'L', birthPlace: 'Bogor', birthDate: '2013-02-14', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Al-Hidayah Cibinong', father: 'H. Abdul Karim', mother: 'Hj. Aminah', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Sukamaju', district: 'Cibinong', kip: 'KIP-2025-00112' },
    { name: 'Siti Aisyah Putri', nick: 'Aisyah', gender: 'P', birthPlace: 'Depok', birthDate: '2013-05-03', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Sukamaju 01', father: 'Sudirman', mother: 'Ratna Sari', fatherJob: 'PNS', motherJob: 'Guru', village: 'Pabuaran', district: 'Cibinong' },
    { name: 'Ahmad Fauzan Hakim', nick: 'Fauzan', gender: 'L', birthPlace: 'Jakarta', birthDate: '2013-01-22', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Nurul Iman', father: 'Agus Salim', mother: 'Siti Rahmah', fatherJob: 'Karyawan Swasta', motherJob: 'Pedagang', village: 'Karadenan', district: 'Cibinong' },
    { name: 'Nabila Zahra Khairunnisa', nick: 'Nabila', gender: 'P', birthPlace: 'Bogor', birthDate: '2013-08-19', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Tengah 02', father: 'Eko Prasetyo', mother: 'Sri Wahyuni', fatherJob: 'Teknisi', motherJob: 'Ibu Rumah Tangga', village: 'Tengah', district: 'Cibinong' },
    { name: 'Farhan Maulana', nick: 'Farhan', gender: 'L', birthPlace: 'Bekasi', birthDate: '2013-03-11', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Pindahan Masuk', prevSchool: 'MTs Al-Ikhlas Bekasi', father: 'Dedi Kurniawan', mother: 'Lilis Suryani', fatherJob: 'Pegawai BUMN', motherJob: 'Wirausaha', village: 'Pakansari', district: 'Cibinong' },
    { name: 'Dewi Lestari', nick: 'Dewi', gender: 'P', birthPlace: 'Bogor', birthDate: '2013-06-27', religion: 'Islam', rombelId: 1, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Cibinong 04', father: 'Bambang Hermawan', mother: 'Yuniati', fatherJob: 'Sopir', motherJob: 'Ibu Rumah Tangga', village: 'Pondok Rajeg', district: 'Cibinong', kip: 'KIP-2025-00145' },

    { name: 'Rizky Ramadhan', nick: 'Rizky', gender: 'L', birthPlace: 'Bogor', birthDate: '2013-04-08', religion: 'Islam', rombelId: 2, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Tarbiyatul Falah', father: 'Joko Susilo', mother: 'Endah Pratiwi', fatherJob: 'Buruh Pabrik', motherJob: 'Penjahit', village: 'Cirimekar', district: 'Cibinong' },
    { name: 'Salma Nur Azizah', nick: 'Salma', gender: 'P', birthPlace: 'Cianjur', birthDate: '2013-09-12', religion: 'Islam', rombelId: 2, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Cirimekar 01', father: 'Ujang Suryana', mother: 'Nengsih', fatherJob: 'Petani', motherJob: 'Pedagang', village: 'Nanggewer', district: 'Cibinong', kip: 'KIP-2025-00188' },
    { name: 'Bagus Saputra', nick: 'Bagus', gender: 'L', birthPlace: 'Bandung', birthDate: '2013-07-04', religion: 'Islam', rombelId: 2, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDIT Al-Fajar', father: 'Wahyu Hidayat', mother: 'Rina Marlina', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Ciriung', district: 'Cibinong' },
    { name: 'Hana Safira', nick: 'Hana', gender: 'P', birthPlace: 'Bogor', birthDate: '2013-10-30', religion: 'Islam', rombelId: 2, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Miftahul Huda', father: 'Zainal Abidin', mother: 'Murniati', fatherJob: 'Guru', motherJob: 'Bidan', village: 'Sukahati', district: 'Cibinong' },
    { name: 'Dimas Adi Nugroho', nick: 'Dimas', gender: 'L', birthPlace: 'Depok', birthDate: '2013-02-25', religion: 'Islam', rombelId: 2, entryYear: 2025, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Harapan Jaya', father: 'Slamet Riyadi', mother: 'Suminah', fatherJob: 'Mekanik', motherJob: 'Ibu Rumah Tangga', village: 'Harapan Jaya', district: 'Cibinong' },

    { name: 'Muhammad Rafli Akbar', nick: 'Rafli', gender: 'L', birthPlace: 'Bogor', birthDate: '2012-01-17', religion: 'Islam', rombelId: 3, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Al-Hidayah Cibinong', father: 'Ridwan Kamil', mother: 'Atikah', fatherJob: 'PNS', motherJob: 'PNS', village: 'Sukamaju', district: 'Cibinong' },
    { name: 'Aulia Rahmadhani', nick: 'Aulia', gender: 'P', birthPlace: 'Jakarta', birthDate: '2012-03-09', religion: 'Islam', rombelId: 3, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Cibinong 01', father: 'Irwan Setiawan', mother: 'Maya Puspita', fatherJob: 'Karyawan Swasta', motherJob: 'Karyawan Swasta', village: 'Pakansari', district: 'Cibinong' },
    { name: 'Ilham Kurniawan', nick: 'Ilham', gender: 'L', birthPlace: 'Bogor', birthDate: '2012-06-15', religion: 'Islam', rombelId: 3, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Nurul Falah', father: 'Suharto', mother: 'Wartini', fatherJob: 'Pedagang', motherJob: 'Pedagang', village: 'Tengah', district: 'Cibinong' },
    { name: 'Putri Amanda Lestari', nick: 'Amanda', gender: 'P', birthPlace: 'Sukabumi', birthDate: '2012-08-23', religion: 'Islam', rombelId: 3, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Pabuaran 03', father: 'Yusuf Mansur', mother: 'Khodijah', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Pabuaran', district: 'Cibinong' },
    { name: 'Fikri Haikal', nick: 'Fikri', gender: 'L', birthPlace: 'Bogor', birthDate: '2012-04-28', religion: 'Islam', rombelId: 3, entryYear: 2024, acceptedClass: 'VII', status: 'Pindahan Masuk', prevSchool: 'SMP Negeri 3 Depok', father: 'Hasan Basri', mother: 'Nurlaila', fatherJob: 'Arsitek', motherJob: 'Desainer', village: 'Karadenan', district: 'Cibinong' },

    { name: 'Syifa Nurul Hidayah', nick: 'Syifa', gender: 'P', birthPlace: 'Bogor', birthDate: '2012-05-14', religion: 'Islam', rombelId: 4, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Al-Munawaroh', father: 'Lukman Hakim', mother: 'Sumiati', fatherJob: 'Karyawan Swasta', motherJob: 'Ibu Rumah Tangga', village: 'Sukahati', district: 'Cibinong', kip: 'KIP-2024-00921' },
    { name: 'Bayu Pratama', nick: 'Bayu', gender: 'L', birthPlace: 'Tangerang', birthDate: '2012-09-02', religion: 'Islam', rombelId: 4, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Ciriung 02', father: 'Taufik Hidayat', mother: 'Dewi Sartika', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Ciriung', district: 'Cibinong' },
    { name: 'Zahra Amelia', nick: 'Zahra', gender: 'P', birthPlace: 'Bogor', birthDate: '2012-11-18', religion: 'Islam', rombelId: 4, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Riyadlul Jannah', father: 'Darmawan', mother: 'Halimah', fatherJob: 'Dosen', motherJob: 'Guru', village: 'Cirimekar', district: 'Cibinong' },
    { name: 'Aditya Ramadhan', nick: 'Adit', gender: 'L', birthPlace: 'Bogor', birthDate: '2012-02-07', religion: 'Islam', rombelId: 4, entryYear: 2024, acceptedClass: 'VII', status: 'Pindahan Keluar', prevSchool: 'SDN Nanggewer 01', father: 'Surya Dharma', mother: 'Kartika', fatherJob: 'TNI', motherJob: 'Perawat', village: 'Nanggewer', district: 'Cibinong' },
    { name: 'Intan Permata Sari', nick: 'Intan', gender: 'P', birthPlace: 'Bekasi', birthDate: '2012-07-21', religion: 'Islam', rombelId: 4, entryYear: 2024, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Pondok Rajeg', father: 'Heri Gunawan', mother: 'Eka Yuliana', fatherJob: 'Pegawai Bank', motherJob: 'Ibu Rumah Tangga', village: 'Pondok Rajeg', district: 'Cibinong' },

    { name: 'Fajar Sidik', nick: 'Fajar', gender: 'L', birthPlace: 'Bogor', birthDate: '2011-01-12', religion: 'Islam', rombelId: 5, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Al-Hidayah Cibinong', father: 'Abdul Malik', mother: 'Fatimah', fatherJob: 'Pedagang', motherJob: 'Pedagang', village: 'Sukamaju', district: 'Cibinong' },
    { name: 'Khadijah Humaira', nick: 'Khadijah', gender: 'P', birthPlace: 'Jakarta', birthDate: '2011-03-30', religion: 'Islam', rombelId: 5, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Istiqlal', father: 'Dr. Syamsuddin', mother: 'Hj. Rahmawati', fatherJob: 'Dokter', motherJob: 'Apoteker', village: 'Pakansari', district: 'Cibinong' },
    { name: 'Galih Prasetya', nick: 'Galih', gender: 'L', birthPlace: 'Bogor', birthDate: '2011-05-24', religion: 'Islam', rombelId: 5, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Cibinong 01', father: 'Supriyadi', mother: 'Siti Aminah', fatherJob: 'Polri', motherJob: 'Ibu Rumah Tangga', village: 'Tengah', district: 'Cibinong' },
    { name: 'Rania Febrianti', nick: 'Rania', gender: 'P', birthPlace: 'Depok', birthDate: '2011-02-11', religion: 'Islam', rombelId: 5, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Harapan Jaya', father: 'Syaiful Bahri', mother: 'Yanti', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Harapan Jaya', district: 'Cibinong', kip: 'KIP-2023-00412' },
    { name: 'Naufal Azka', nick: 'Naufal', gender: 'L', birthPlace: 'Bogor', birthDate: '2011-08-03', religion: 'Islam', rombelId: 5, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Darul Ulum', father: 'Herman', mother: 'Sulastri', fatherJob: 'Karyawan Swasta', motherJob: 'Penjahit', village: 'Karadenan', district: 'Cibinong' },

    { name: 'Siti Maimunah', nick: 'Maimunah', gender: 'P', birthPlace: 'Bogor', birthDate: '2011-06-09', religion: 'Islam', rombelId: 6, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Miftahul Falah', father: 'Misbahuddin', mother: 'Jamilah', fatherJob: 'Guru', motherJob: 'Ibu Rumah Tangga', village: 'Sukahati', district: 'Cibinong' },
    { name: 'Alif Hidayatullah', nick: 'Alif', gender: 'L', birthPlace: 'Garut', birthDate: '2011-10-16', religion: 'Islam', rombelId: 6, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Ciriung 01', father: 'Cecep Supriatna', mother: 'Iis Rosidah', fatherJob: 'Petani', motherJob: 'Pedagang', village: 'Ciriung', district: 'Cibinong' },
    { name: 'Lutfia Nurjanah', nick: 'Lutfia', gender: 'P', birthPlace: 'Bogor', birthDate: '2011-04-02', religion: 'Islam', rombelId: 6, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'MI Al-Falah', father: 'Komarudin', mother: 'Umiyati', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Cirimekar', district: 'Cibinong' },
    { name: 'Reza Pahlevi', nick: 'Reza', gender: 'L', birthPlace: 'Jakarta', birthDate: '2011-09-29', religion: 'Islam', rombelId: 6, entryYear: 2023, acceptedClass: 'VII', status: 'Aktif', prevSchool: 'SDN Pabuaran 01', father: 'M. Yusuf', mother: 'Siti Fatimah', fatherJob: 'Pengacara', motherJob: 'Notaris', village: 'Pabuaran', district: 'Cibinong' },

    // Graduated Alumni from 2024/2025
    { name: 'Hafiz Al-Qurthubi', nick: 'Hafiz', gender: 'L', birthPlace: 'Bogor', birthDate: '2010-03-14', religion: 'Islam', rombelId: 5, entryYear: 2022, acceptedClass: 'VII', status: 'Alumni', prevSchool: 'MI Al-Hidayah Cibinong', father: 'M. Ridho', mother: 'Siti Hajar', fatherJob: 'PNS', motherJob: 'Guru', village: 'Sukamaju', district: 'Cibinong' },
    { name: 'Maryam Az-Zahra', nick: 'Maryam', gender: 'P', birthPlace: 'Depok', birthDate: '2010-07-07', religion: 'Islam', rombelId: 5, entryYear: 2022, acceptedClass: 'VII', status: 'Alumni', prevSchool: 'SDN Tengah 01', father: 'Abdul Aziz', mother: 'Aisyah', fatherJob: 'Wiraswasta', motherJob: 'Ibu Rumah Tangga', village: 'Tengah', district: 'Cibinong' },
    { name: 'Zaky Mubarak', nick: 'Zaky', gender: 'L', birthPlace: 'Bogor', birthDate: '2010-05-21', religion: 'Islam', rombelId: 6, entryYear: 2022, acceptedClass: 'VII', status: 'Alumni', prevSchool: 'MI Nurul Iman', father: 'Syamsul', mother: 'Rohani', fatherJob: 'Karyawan Swasta', motherJob: 'Pedagang', village: 'Pakansari', district: 'Cibinong' },
    { name: 'Nadya Salsabila', nick: 'Nadya', gender: 'P', birthPlace: 'Jakarta', birthDate: '2010-11-05', religion: 'Islam', rombelId: 6, entryYear: 2022, acceptedClass: 'VII', status: 'Alumni', prevSchool: 'SDN Cibinong 03', father: 'Eko Wijaya', mother: 'Lina Marlina', fatherJob: 'Pegawai BUMN', motherJob: 'Dosen', village: 'Karadenan', district: 'Cibinong' },
  ];

  const students: DatabaseSchema['students'] = [];
  const student_families: DatabaseSchema['student_families'] = [];
  const student_addresses: DatabaseSchema['student_addresses'] = [];
  const student_rombel_history: DatabaseSchema['student_rombel_history'] = [];
  const student_graduation: DatabaseSchema['student_graduation'] = [];
  const alumni: DatabaseSchema['alumni'] = [];
  const student_transfers: DatabaseSchema['student_transfers'] = [];
  const student_cards: DatabaseSchema['student_cards'] = [];

  seedRoster.forEach((s, idx) => {
    const id = idx + 1;
    const pad = String(id).padStart(4, '0');
    const nis = `${s.entryYear}${String(s.rombelId).padStart(2, '0')}${String(id).padStart(3, '0')}`;
    const nisn = `0${s.entryYear - 1900}${String(104520 + id * 37).padStart(6, '0')}`;
    const rombel = rombels.find((r) => r.id === s.rombelId);
    const cls = classes.find((c) => c.id === rombel?.class_id);

    students.push({
      id,
      nis,
      nisn,
      full_name: s.name,
      nickname: s.nick,
      gender: s.gender,
      birth_place: s.birthPlace,
      birth_date: s.birthDate,
      religion: s.religion,
      nationality: 'Indonesia',
      child_order: (id % 3) + 1,
      siblings_count: (id % 3) + 2,
      daily_language: 'Bahasa Indonesia',
      phone: `0813${String(55000000 + id * 1731).slice(0, 8)}`,
      email: `${s.nick.toLowerCase().replace(/\s+/g, '')}.${id}@siswa.mtsn1nusantara.sch.id`,
      photo_url: s.gender === 'L' ? PHOTO_MALE : PHOTO_FEMALE,
      previous_school: s.prevSchool,
      previous_certificate_no: `DN-02/D-SD/${s.entryYear}/00${pad}`,
      previous_school_nis: `10${pad}`,
      entry_date: `${s.entryYear}-07-15`,
      entry_year: s.entryYear,
      accepted_class: s.acceptedClass,
      status: s.status,
      current_rombel_id: s.status === 'Alumni' ? null : s.rombelId,
      current_academic_year_id: s.status === 'Alumni' ? 1 : 2,
      kk_number: `320101${String(1505000000 + id * 887).slice(0, 10)}`,
      nik: `320101${s.birthDate.replace(/-/g, '').slice(2)}${pad}`,
      birth_certificate_no: `3201-LU-${s.birthDate.replace(/-/g, '')}-${pad}`,
      kip_number: s.kip || '',
      pkh_number: s.kip ? `PKH-3201-${pad}` : '',
      kks_number: '',
      bpjs_number: `000248${String(1900000 + id * 513).slice(0, 7)}`,
      created_at: `${s.entryYear}-07-15T08:00:00.000Z`,
      updated_at: now,
    });

    student_families.push({
      id,
      student_id: id,
      father_name: s.father,
      father_nik: `320101120478${pad}`,
      father_education: 'S1',
      father_occupation: s.fatherJob,
      father_income: s.fatherJob === 'Dokter' || s.fatherJob === 'Pegawai BUMN' ? 'Rp 5.000.000 - Rp 10.000.000' : 'Rp 2.500.000 - Rp 5.000.000',
      father_phone: `0812${String(11000000 + id * 2311).slice(0, 8)}`,
      mother_name: s.mother,
      mother_nik: `320101450882${pad}`,
      mother_education: 'SMA/SMK',
      mother_occupation: s.motherJob,
      mother_income: s.motherJob === 'Ibu Rumah Tangga' ? 'Tidak Berpenghasilan' : 'Rp 1.500.000 - Rp 3.000.000',
      mother_phone: `0857${String(22000000 + id * 1991).slice(0, 8)}`,
      guardian_name: '',
      guardian_relation: '',
      guardian_phone: '',
    });

    student_addresses.push({
      id,
      student_id: id,
      full_address: `Jl. Melati No. ${10 + id}, Perumahan ${s.village} Asri`,
      rt_rw: `00${(id % 6) + 1}/00${(id % 4) + 1}`,
      village: s.village,
      district: s.district,
      city: 'Kabupaten Bogor',
      province: 'Jawa Barat',
      postal_code: '16913',
      distance_to_school: `${((id % 5) + 1) * 0.8} km`.replace('.00', ''),
      transportation: id % 3 === 0 ? 'Antar Jemput' : id % 2 === 0 ? 'Sepeda Motor' : 'Angkutan Umum',
    });

    student_rombel_history.push({
      id,
      student_id: id,
      academic_year_id: s.status === 'Alumni' ? 1 : 2,
      rombel_id: s.rombelId,
      class_name: cls?.level_name || 'VII',
      rombel_name: rombel?.rombel_name || 'VII-A',
      academic_year_name: s.status === 'Alumni' ? '2024/2025' : '2025/2026',
      action_type: s.status === 'Pindahan Masuk' ? 'Pindahan Masuk' : s.status === 'Alumni' ? 'Lulus' : 'Masuk Awal',
      notes: s.status === 'Alumni' ? 'Dinyatakan lulus tahun ajaran 2024/2025' : 'Penempatan rombel otomatis',
      recorded_at: `${s.entryYear}-07-15T08:00:00.000Z`,
    });

    if (s.status === 'Alumni') {
      const gradId = student_graduation.length + 1;
      const certNo = `MTs-25/3201/00${gradId}`;
      const sklNo = `SKL/421.3/2025/0${gradId}`;
      student_graduation.push({
        id: gradId,
        student_id: id,
        academic_year_id: 1,
        graduation_year: 2025,
        last_rombel_id: s.rombelId,
        last_rombel_name: rombel?.rombel_name || 'IX-A',
        certificate_no: certNo,
        skl_no: sklNo,
        graduation_date: '2025-06-02',
        notes: 'Lulus dengan predikat Sangat Baik',
        recorded_by: 'Dra. Hj. Siti Aminah',
        created_at: '2025-06-02T09:00:00.000Z',
      });
      alumni.push({
        id: gradId,
        student_id: id,
        nis,
        nisn,
        full_name: s.name,
        gender: s.gender,
        graduation_year: 2025,
        last_rombel_name: rombel?.rombel_name || 'IX-A',
        certificate_no: certNo,
        skl_no: sklNo,
        phone: `0813${String(55000000 + id * 1731).slice(0, 8)}`,
        email: `${s.nick.toLowerCase()}@alumni.mtsn1nusantara.sch.id`,
        address: `Jl. Melati No. ${10 + id}, ${s.village}, ${s.district}, Kabupaten Bogor`,
        current_activity: gradId % 2 === 0 ? 'Melanjutkan ke MAN 1 Bogor' : 'Melanjutkan ke SMAN 2 Cibinong',
        created_at: '2025-06-02T09:00:00.000Z',
      });
    }

    if (s.status === 'Pindahan Masuk') {
      student_transfers.push({
        id: student_transfers.length + 1,
        student_id: id,
        transfer_type: 'Masuk',
        origin_school: s.prevSchool,
        destination_school: 'MTs Negeri 1 Nusantara',
        transfer_date: '2025-08-04',
        reason: 'Mengikuti kepindahan tugas orang tua',
        letter_number: `421.3/MUT-M/2025/00${student_transfers.length + 1}`,
        target_class: rombel?.rombel_name || 'VII-A',
        document_url: '',
        notes: 'Surat pindah dan rapor lengkap terverifikasi',
        recorded_by: 'Dra. Hj. Siti Aminah',
        created_at: '2025-08-04T09:30:00.000Z',
      });
    }

    if (s.status === 'Pindahan Keluar') {
      student_transfers.push({
        id: student_transfers.length + 1,
        student_id: id,
        transfer_type: 'Keluar',
        origin_school: 'MTs Negeri 1 Nusantara',
        destination_school: 'MTs Negeri 2 Bandung',
        transfer_date: '2025-09-10',
        reason: 'Kepindahan domisili keluarga ke Kota Bandung',
        letter_number: `421.3/MUT-K/2025/00${student_transfers.length + 1}`,
        target_class: 'VIII-B',
        document_url: '',
        notes: 'Administrasi perpustakaan dan berkas telah diselesaikan',
        recorded_by: 'Dra. Hj. Siti Aminah',
        created_at: '2025-09-10T10:15:00.000Z',
      });
    }

    if (id <= 6) {
      student_cards.push({
        id,
        student_id: id,
        card_number: `KTS-2025-${nis}`,
        design_template: 'navy-classic',
        qr_payload: `BID:${nis}:${nisn}`,
        issued_date: '2025-07-28',
        printed_by: 'Dra. Hj. Siti Aminah',
      });
    }
  });

  const attendance_sessions: DatabaseSchema['attendance_sessions'] = [
    { id: 1, session_name: 'Pagi (Utama)', start_time: '07:00', end_time: '12:30', is_default: true },
    { id: 2, session_name: 'Siang (Ekstrakurikuler)', start_time: '13:30', end_time: '15:30', is_default: false },
  ];

  // Generate 7 recent weekdays of attendance records for active students
  const attendance: DatabaseSchema['attendance'] = [];
  const today = new Date();
  let attId = 1;
  const activeStudents = students.filter((st) => st.status === 'Aktif' || st.status === 'Pindahan Masuk');
  const recentDates: string[] = [];
  for (let d = 0; recentDates.length < 7 && d < 14; d++) {
    const dt = new Date(today);
    dt.setDate(today.getDate() - d);
    const day = dt.getDay();
    if (day !== 0 && day !== 6) {
      recentDates.push(dt.toISOString().slice(0, 10));
    }
  }
  recentDates.reverse().forEach((dateStr, dIdx) => {
    activeStudents.forEach((st) => {
      const mod = (st.id + dIdx * 3) % 23;
      let status: DatabaseSchema['attendance'][number]['status'] = 'Hadir';
      let notes = '';
      if (mod === 5) {
        status = 'Sakit';
        notes = 'Surat keterangan orang tua';
      } else if (mod === 11) {
        status = 'Izin';
        notes = 'Keperluan keluarga';
      } else if (mod === 19) {
        status = 'Alpa';
        notes = 'Tanpa keterangan';
      }
      attendance.push({
        id: attId++,
        student_id: st.id,
        rombel_id: st.current_rombel_id || 1,
        academic_year_id: 2,
        semester_id: 3,
        session_id: 1,
        attendance_date: dateStr,
        status,
        notes,
        recorded_by: st.current_rombel_id === 1 ? 'Budi Santoso, S.Pd' : 'Dra. Hj. Siti Aminah',
        updated_at: `${dateStr}T08:00:00.000Z`,
      });
    });
  });

  const activity_logs: DatabaseSchema['activity_logs'] = [
    { id: 1, user_id: 1, user_name: 'H. Ahmad Fauzi, S.Pd.I', user_role: 'super_admin', action: 'Inisialisasi Sistem', module: 'Sistem', description: 'Database Buku Induk Digital dan data awal berhasil disiapkan.', ip_address: '127.0.0.1', created_at: now },
    { id: 2, user_id: 2, user_name: 'Dra. Hj. Siti Aminah', user_role: 'admin_sekolah', action: 'Verifikasi Mutasi', module: 'Pindahan', description: 'Mencatat surat pindah masuk Farhan Maulana ke rombel VII-A.', ip_address: '127.0.0.1', created_at: '2025-08-04T09:30:00.000Z' },
    { id: 3, user_id: 4, user_name: 'Budi Santoso, S.Pd', user_role: 'wali_kelas', action: 'Simpan Absensi', module: 'Absensi', description: 'Memperbarui presensi harian rombel VII-A semester ganjil.', ip_address: '127.0.0.1', created_at: `${recentDates[recentDates.length - 1] || now.slice(0, 10)}T08:05:00.000Z` },
    { id: 4, user_id: 2, user_name: 'Dra. Hj. Siti Aminah', user_role: 'admin_sekolah', action: 'Cetak Kartu', module: 'Kartu Siswa', description: 'Menerbitkan kartu pelajar digital QR untuk 6 siswa kelas VII-A.', ip_address: '127.0.0.1', created_at: '2025-07-28T11:20:00.000Z' },
  ];

  const application_settings: DatabaseSchema['application_settings'] = [
    {
      id: 1,
      session_timeout_minutes: 60,
      max_upload_mb: 5,
      card_orientation: 'landscape',
      card_per_page: 4,
      card_default_template: 'navy-classic',
      auto_backup_enabled: false,
      auto_backup_schedule: 'Mingguan',
      maintenance_mode: false,
      updated_at: now,
    },
  ];

  return {
    roles,
    users,
    school_profile,
    academic_years,
    semesters,
    classes,
    rombels,
    students,
    student_families,
    student_addresses,
    student_documents: [],
    student_rombel_history,
    attendance_sessions,
    attendance,
    student_transfers,
    student_graduation,
    alumni,
    student_cards,
    activity_logs,
    backup_history: [],
    application_settings,
  };
}

let cachedDb: DatabaseSchema | null = null;

export function loadDatabase(): DatabaseSchema {
  ensureDirectories();
  if (cachedDb) return cachedDb;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      cachedDb = parsed;
      return cachedDb;
    } catch {
      // If file is corrupt, regenerate safely after backing up corrupt copy
      const corruptPath = path.join(BACKUP_DIR, `corrupt-${Date.now()}.json`);
      try {
        fs.copyFileSync(DB_FILE, corruptPath);
      } catch {
        // ignore
      }
    }
  }
  const seed = buildSeedDatabase();
  saveDatabase(seed);
  cachedDb = seed;
  return cachedDb;
}

export function saveDatabase(db: DatabaseSchema): void {
  ensureDirectories();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function nextId(rows: Array<{ id: number }>): number {
  let max = 0;
  for (const r of rows) {
    if (typeof r.id === 'number' && r.id > max) max = r.id;
  }
  return max + 1;
}

export function toPublicUser(user: UserRecord): PublicUser {
  const { password_hash: _omit, ...rest } = user;
  void _omit;
  return rest;
}

export function logActivity(
  db: DatabaseSchema,
  user: PublicUser | null,
  action: string,
  module: string,
  description: string,
  ip = 'unknown'
): void {
  db.activity_logs.unshift({
    id: nextId(db.activity_logs),
    user_id: user?.id ?? null,
    user_name: user?.full_name || 'Sistem',
    user_role: user?.role_key || 'system',
    action,
    module,
    description,
    ip_address: ip,
    created_at: new Date().toISOString(),
  });
  // Keep latest 500 logs
  if (db.activity_logs.length > 500) {
    db.activity_logs = db.activity_logs.slice(0, 500);
  }
}

import type { RoleKey } from '../types';

export function formatDateID(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeID(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ROLE_LABELS: Record<RoleKey, string> = {
  super_admin: 'Super Admin',
  admin_sekolah: 'Admin Sekolah',
  operator: 'Operator',
  wali_kelas: 'Wali Kelas',
};

export function statusColorText(status: string): string {
  switch (status) {
    case 'Aktif':
    case 'Hadir':
      return 'text-emerald-700 font-semibold';
    case 'Pindahan Masuk':
    case 'Izin':
      return 'text-sky-700 font-semibold';
    case 'Pindah':
    case 'Pindahan Keluar':
    case 'Sakit':
    case 'Tinggal Kelas':
      return 'text-amber-700 font-semibold';
    case 'Keluar':
    case 'Alpa':
    case 'Nonaktif':
      return 'text-rose-700 font-semibold';
    case 'Alumni':
    case 'Lulus':
      return 'text-[#0F2540] font-semibold';
    default:
      return 'text-slate-700 font-medium';
  }
}

export function isStudentActive(status: string): boolean {
  return status === 'Aktif' || status === 'Pindahan Masuk' || status === 'Tinggal Kelas';
}

export function isStudentGraduated(status: string): boolean {
  return status === 'Lulus' || status === 'Alumni';
}

export function isStudentMoved(status: string): boolean {
  return status === 'Pindah' || status === 'Pindahan Keluar';
}

export function isStudentWithdrawn(status: string): boolean {
  return status === 'Keluar' || status === 'Nonaktif';
}

export const CAMPUS_IMAGE = '/src/assets/images/school_campus_hero_1798000093074.jpg';
export const DEFAULT_LOGO = '/src/assets/images/school_crest_logo_1798000088057.jpg';
export const DEFAULT_MALE_PHOTO = '/src/assets/images/student_photo_male_1798000091156.jpg';
export const DEFAULT_FEMALE_PHOTO = '/src/assets/images/student_photo_female_1798000092716.jpg';
export const DEFAULT_PRINCIPAL_PHOTO = '/src/assets/images/principal_photo_1798000091968.jpg';

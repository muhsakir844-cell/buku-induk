import type { AttendanceStatus } from '../types';

/**
 * Normalize Indonesian phone numbers (08xx, +628xx, 8xx) into WhatsApp wa.me format (628xx).
 * Returns empty string if the phone number is missing or invalid.
 */
export function normalizeIndonesianPhone(raw?: string | null): string {
  if (!raw) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('620')) {
    digits = '62' + digits.slice(3);
  } else if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  }
  if (digits.length < 9 || digits.length > 15) return '';
  return digits;
}

export function formatIndoDateFull(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export function isLateNote(notes?: string | null): boolean {
  if (!notes) return false;
  return /terlambat|lambat/i.test(notes);
}

export function calcLateMinutes(cutoffHHMM: string, timeDate: Date = new Date()): number {
  const match = String(cutoffHHMM || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 0;
  const cutH = Number(match[1]);
  const cutM = Number(match[2]);
  if (cutH < 0 || cutH > 23 || cutM < 0 || cutM > 59) return 0;
  const cutoffTotal = cutH * 60 + cutM;
  const nowTotal = timeDate.getHours() * 60 + timeDate.getMinutes();
  return Math.max(0, nowTotal - cutoffTotal);
}

export function buildAttendanceWaMessage(params: {
  schoolName?: string;
  studentName: string;
  nis?: string;
  rombelName?: string;
  dateStr: string;
  sessionName?: string;
  status: AttendanceStatus;
  scannedAt?: string;
  notes?: string;
  isLate?: boolean;
  lateMinutes?: number;
  parentName?: string;
}): string {
  const schoolLabel = params.schoolName?.trim() || 'Sekolah/Madrasah';
  const dateLabel = formatIndoDateFull(params.dateStr);
  const late = Boolean(params.isLate) || isLateNote(params.notes);

  let statusLine = '';
  if (params.status === 'Hadir') {
    if (late) {
      statusLine = params.lateMinutes && params.lateMinutes > 0
        ? `HADIR (TERLAMBAT ${params.lateMinutes} menit)`
        : 'HADIR (TERLAMBAT)';
    } else {
      statusLine = 'HADIR (Tepat Waktu)';
    }
  } else if (params.status === 'Sakit') {
    statusLine = 'SAKIT (Tidak Hadir)';
  } else if (params.status === 'Izin') {
    statusLine = 'IZIN (Tidak Hadir)';
  } else {
    statusLine = 'ALPA (Tanpa Keterangan)';
  }

  const lines = [
    `Assalamu'alaikum Wr. Wb.`,
    `Yth. Bapak/Ibu Orang Tua/Wali${params.parentName ? ` (${params.parentName})` : ''} dari ananda *${params.studentName}*.`,
    ``,
    `Kami dari *${schoolLabel}* menyampaikan laporan kehadiran ananda:`,
    `• Nama: ${params.studentName}`,
    ...(params.nis ? [`• NIS: ${params.nis}`] : []),
    ...(params.rombelName ? [`• Kelas/Rombel: ${params.rombelName}`] : []),
    `• Hari/Tanggal: ${dateLabel}`,
    ...(params.sessionName ? [`• Sesi: ${params.sessionName}`] : []),
    `• Status: *${statusLine}*`,
    ...(params.scannedAt ? [`• Waktu Tercatat: ${params.scannedAt} WIB`] : []),
    ...(params.notes?.trim() ? [`• Keterangan: ${params.notes.trim()}`] : []),
    ``,
    params.status === 'Hadir' && !late
      ? `Alhamdulillah, ananda tiba di ${schoolLabel} dengan baik dan tepat waktu. Terima kasih.`
      : params.status === 'Hadir' && late
        ? `Mohon perhatian dan kerja samanya agar ananda dapat hadir lebih awal pada hari berikutnya. Terima kasih.`
        : params.status === 'Alpa'
          ? `Mohon konfirmasi kepada wali kelas mengenai ketidakhadiran ananda hari ini. Terima kasih.`
          : `Semoga ananda segera pulih/beraktivitas kembali dengan baik. Terima kasih.`,
  ];

  return lines.join('\n');
}

export function buildWaLink(phone: string, message: string): string {
  const normalized = normalizeIndonesianPhone(phone);
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

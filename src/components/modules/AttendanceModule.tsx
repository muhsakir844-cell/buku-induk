import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Save,
  Download,
  Printer,
  CheckCheck,
  ScanLine,
  Camera,
  CameraOff,
  Keyboard,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  SwitchCamera,
  Volume2,
  VolumeX,
  MessageCircle,
  Clock,
  Copy,
  X,
} from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { apiDownload, apiFetch } from '../../lib/api';
import { DEFAULT_FEMALE_PHOTO, DEFAULT_MALE_PHOTO, statusColorText } from '../../lib/format';
import { buildAttendanceWaMessage, buildWaLink, formatIndoDateFull, isLateNote, normalizeIndonesianPhone } from '../../lib/whatsapp';
import type { AttendanceSession, AttendanceStatus, Rombel, SchoolProfile } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface DailyRow {
  student_id: number;
  nis: string;
  nisn: string;
  full_name: string;
  gender: 'L' | 'P';
  status: AttendanceStatus;
  notes: string;
  saved: boolean;
  parent_phone?: string;
  parent_name?: string;
  father_phone?: string;
  mother_phone?: string;
  guardian_phone?: string;
}

interface RecapRow {
  student_id: number;
  nis: string;
  full_name: string;
  rombel_name: string;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persentase?: number;
  percentage?: number;
  parent_phone?: string;
  parent_name?: string;
}

interface ScanResult {
  duplicate: boolean;
  message: string;
  error?: boolean;
  scannedAt: string;
  is_late?: boolean;
  late_minutes?: number;
  notes?: string;
  student?: {
    id: number;
    nis: string;
    nisn: string;
    full_name: string;
    gender: 'L' | 'P';
    photo_url: string;
    rombel_name: string;
    parent_phone?: string;
    parent_name?: string;
    father_phone?: string;
    mother_phone?: string;
    guardian_phone?: string;
  };
  record?: {
    status: AttendanceStatus;
  };
}

let sharedAudioCtx: AudioContext | null = null;

function getUnlockedAudioCtx(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function scheduleTone(ctx: AudioContext, freq: number, startOffset: number, duration: number, volume: number, type: OscillatorType = 'triangle') {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playBeep(kind: 'ok' | 'dup' | 'err', enabled = true) {
  if (!enabled) return;
  try {
    const ctx = getUnlockedAudioCtx();
    if (!ctx) return;
    if (kind === 'ok') {
      // Crisp barcode-scanner two-tone chime
      scheduleTone(ctx, 1046, 0, 0.09, 0.28, 'triangle');
      scheduleTone(ctx, 1397, 0.095, 0.14, 0.28, 'triangle');
      try {
        navigator.vibrate?.(80);
      } catch {
        // ignore unsupported vibrate
      }
    } else if (kind === 'dup') {
      scheduleTone(ctx, 560, 0, 0.1, 0.22, 'sine');
      scheduleTone(ctx, 560, 0.13, 0.1, 0.22, 'sine');
    } else {
      scheduleTone(ctx, 240, 0, 0.26, 0.26, 'sawtooth');
      try {
        navigator.vibrate?.([100, 60, 100]);
      } catch {
        // ignore unsupported vibrate
      }
    }
  } catch {
    // ignore audio block
  }
}

export function AttendanceModule({ school }: { school?: SchoolProfile | null }) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'input' | 'scan' | 'rekap'>('input');
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);

  const [rombelId, setRombelId] = useState<string>('');
  const [sessionId, setSessionId] = useState<string>('1');
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [monthStr, setMonthStr] = useState(new Date().toISOString().slice(0, 7));
  const [lateCutoff, setLateCutoff] = useState<string>(() => {
    try {
      return localStorage.getItem('bid_late_cutoff') || '07:15';
    } catch {
      return '07:15';
    }
  });

  const [rows, setRows] = useState<DailyRow[]>([]);
  const [recap, setRecap] = useState<RecapRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // WhatsApp modals
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waFilter, setWaFilter] = useState<'all' | 'alert' | 'hadir'>('alert');
  const [manualWaTarget, setManualWaTarget] = useState<{
    studentName: string;
    nis: string;
    rombelName: string;
    status: AttendanceStatus;
    notes?: string;
    scannedAt?: string;
    isLate?: boolean;
    lateMinutes?: number;
    phone: string;
    parentName?: string;
  } | null>(null);

  // Scan state
  const [scanMode, setScanMode] = useState<'camera' | 'usb'>('usb');
  const [scanStatus, setScanStatus] = useState<AttendanceStatus>('Hadir');
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [scanProcessing, setScanProcessing] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState('');
  const [lastScan, setLastScan] = useState<ScanResult | null>(null);
  const [scanFeed, setScanFeed] = useState<ScanResult[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastCodeCooldownRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('bid_late_cutoff', lateCutoff);
    } catch {
      // ignore storage errors
    }
  }, [lateCutoff]);

  const activeRombelName = rombels.find((r) => String(r.id) === rombelId)?.rombel_name || '-';
  const activeSessionName = sessions.find((s) => String(s.id) === sessionId)?.session_name || '';

  const getStudentWaLink = (params: {
    studentName: string;
    nis?: string;
    rombelName?: string;
    status: AttendanceStatus;
    notes?: string;
    scannedAt?: string;
    isLate?: boolean;
    lateMinutes?: number;
    phone?: string;
    parentName?: string;
  }) => {
    const msg = buildAttendanceWaMessage({
      schoolName: school?.name,
      studentName: params.studentName,
      nis: params.nis,
      rombelName: params.rombelName || activeRombelName,
      dateStr,
      sessionName: activeSessionName,
      status: params.status,
      scannedAt: params.scannedAt,
      notes: params.notes,
      isLate: params.isLate,
      lateMinutes: params.lateMinutes,
      parentName: params.parentName,
    });
    return {
      url: buildWaLink(params.phone || '', msg),
      msg,
      hasValidPhone: Boolean(normalizeIndonesianPhone(params.phone)),
    };
  };

  useEffect(() => {
    apiFetch<{ rombels: Rombel[]; sessions: AttendanceSession[] }>('/api/meta/classes-rombels').then((res) => {
      setRombels(res.rombels);
      setSessions(res.sessions);
      if (res.rombels[0]) setRombelId(String(res.rombels[0].id));
      if (res.sessions[0]) setSessionId(String(res.sessions[0].id));
    });
  }, []);

  const loadDaily = useCallback(async () => {
    if (!rombelId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ rows: DailyRow[] }>(
        `/api/attendance?rombel_id=${rombelId}&date=${dateStr}&session_id=${sessionId}`
      );
      setRows(res.rows);
    } catch (err) {
      notify('error', 'Gagal Memuat Absensi', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  }, [rombelId, dateStr, sessionId, notify]);

  const loadRecap = useCallback(async () => {
    if (!rombelId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ recap: RecapRow[] }>(
        `/api/attendance/recap?rombel_id=${rombelId}&month=${monthStr}`
      );
      setRecap(res.recap);
    } catch (err) {
      notify('error', 'Gagal Memuat Rekap', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  }, [rombelId, monthStr, notify]);

  useEffect(() => {
    if (tab === 'input') loadDaily();
    else if (tab === 'rekap') loadRecap();
  }, [tab, loadDaily, loadRecap]);

  // Stop camera helper
  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        inst.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  // Clean up camera when leaving Scan tab or switching mode
  useEffect(() => {
    if (tab !== 'scan' || scanMode !== 'camera') {
      stopCamera();
    }
    if (tab === 'scan' && scanMode === 'usb') {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
    return () => {
      stopCamera();
    };
  }, [tab, scanMode, stopCamera]);

  const submitScannedCode = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;

      const nowMs = Date.now();
      if (lastCodeCooldownRef.current.code === trimmed && nowMs - lastCodeCooldownRef.current.at < 2500) {
        return;
      }
      lastCodeCooldownRef.current = { code: trimmed, at: nowMs };

      setScanProcessing(true);
      try {
        const res = await apiFetch<ScanResult>('/api/attendance/scan', {
          method: 'POST',
          body: JSON.stringify({
            code: trimmed,
            attendance_date: dateStr,
            session_id: Number(sessionId),
            status: scanStatus,
            late_cutoff: lateCutoff,
          }),
        });
        setLastScan(res);
        setScanFeed((prev) => [res, ...prev.slice(0, 19)]);
        if (res.duplicate) {
          playBeep('dup', soundEnabled);
          notify('warning', 'Sudah Tercatat', res.message);
        } else {
          playBeep('ok', soundEnabled);
          notify('success', 'Absensi Berhasil', res.message);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Kode tidak dikenali.';
        playBeep('err', soundEnabled);
        const errItem: ScanResult = {
          duplicate: false,
          error: true,
          message: msg,
          scannedAt: new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()),
        };
        setLastScan(errItem);
        notify('error', 'Scan Gagal', msg);
      } finally {
        setScanProcessing(false);
        setScanCodeInput('');
        if (scanMode === 'usb') {
          setTimeout(() => inputRef.current?.focus(), 50);
        }
      }
    },
    [dateStr, sessionId, scanStatus, scanMode, soundEnabled, lateCutoff, notify]
  );

  const startCamera = async (overrideFacing?: 'environment' | 'user') => {
    getUnlockedAudioCtx();
    const targetFacing = overrideFacing || cameraFacing;
    setCameraFacing(targetFacing);
    setCameraError('');
    await stopCamera();

    const qr = new Html5Qrcode('qr-reader-region');
    scannerRef.current = qr;
    const scanConfig = { fps: 10, qrbox: { width: 220, height: 220 } };

    try {
      await qr.start(
        { facingMode: targetFacing },
        scanConfig,
        (decodedText) => {
          submitScannedCode(decodedText);
        },
        () => {
          // ignore frame read miss
        }
      );
      setCameraActive(true);
      return;
    } catch {
      // Fallback: pick matching or first available camera device (helpful on laptops/webcams)
      try {
        const devices = await Html5Qrcode.getCameras();
        if (!devices.length) throw new Error('no_camera');
        const preferred =
          targetFacing === 'user'
            ? devices.find((d) => /front|depan|user|facetime/i.test(d.label)) || devices[0]
            : devices.find((d) => /back|rear|belakang|environment/i.test(d.label)) || devices[devices.length - 1];

        await qr.start(
          preferred.id,
          scanConfig,
          (decodedText) => {
            submitScannedCode(decodedText);
          },
          () => {
            // ignore frame read miss
          }
        );
        setCameraActive(true);
        return;
      } catch {
        setCameraError(
          'Kamera tidak dapat diakses. Pastikan izin kamera diizinkan di browser, atau gunakan mode "Scanner USB / Input Kode".'
        );
        setCameraActive(false);
      }
    }
  };

  const toggleCameraFacing = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    if (cameraActive) {
      await startCamera(nextFacing);
    } else {
      setCameraFacing(nextFacing);
    }
  };

  const updateRow = (studentId: number, patch: Partial<DailyRow>) => {
    setRows((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, ...patch } : r)));
  };

  const toggleRowLate = (studentId: number) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.student_id !== studentId) return r;
        const currentlyLate = isLateNote(r.notes);
        if (currentlyLate) {
          return {
            ...r,
            notes: r.notes
              .replace(/\s*[·•-]?\s*terlambat[^·•]*/gi, '')
              .trim(),
          };
        }
        const cleanNote = r.notes.trim();
        return {
          ...r,
          status: 'Hadir',
          notes: cleanNote ? `${cleanNote} · Terlambat` : 'Terlambat',
        };
      })
    );
  };

  const markAllPresent = () => {
    setRows((prev) => prev.map((r) => ({ ...r, status: 'Hadir', notes: '' })));
  };

  const copyGroupWaSummary = async () => {
    const lateRows = rows.filter((r) => r.status === 'Hadir' && isLateNote(r.notes));
    const sakitRows = rows.filter((r) => r.status === 'Sakit');
    const izinRows = rows.filter((r) => r.status === 'Izin');
    const alpaRows = rows.filter((r) => r.status === 'Alpa');
    const hadirTepat = rows.filter((r) => r.status === 'Hadir' && !isLateNote(r.notes)).length;

    const lines = [
      `*Laporan Absensi ${school?.name || 'Sekolah/Madrasah'}*`,
      `Kelas/Rombel: ${activeRombelName}`,
      `Tanggal: ${formatIndoDateFull(dateStr)}${activeSessionName ? ` (${activeSessionName})` : ''}`,
      ``,
      `Ringkasan:`,
      `• Hadir Tepat Waktu: ${hadirTepat}`,
      `• Hadir Terlambat: ${lateRows.length}`,
      `• Sakit: ${sakitRows.length}`,
      `• Izin: ${izinRows.length}`,
      `• Alpa: ${alpaRows.length}`,
    ];
    if (lateRows.length) {
      lines.push('', '*Siswa Terlambat:*', ...lateRows.map((r) => `- ${r.full_name}${r.notes ? ` (${r.notes})` : ''}`));
    }
    if (sakitRows.length) {
      lines.push('', '*Sakit:*', ...sakitRows.map((r) => `- ${r.full_name}`));
    }
    if (izinRows.length) {
      lines.push('', '*Izin:*', ...izinRows.map((r) => `- ${r.full_name}`));
    }
    if (alpaRows.length) {
      lines.push('', '*Alpa (Tanpa Keterangan):*', ...alpaRows.map((r) => `- ${r.full_name}`));
    }
    lines.push('', 'Terima kasih atas perhatian Bapak/Ibu Orang Tua/Wali.');

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      notify('success', 'Rekap WA Disalin', 'Silakan tempel (paste) ke grup WhatsApp kelas.');
    } catch {
      notify('error', 'Gagal Menyalin', 'Browser tidak mengizinkan salin otomatis.');
    }
  };

  const handleSaveBulk = async () => {
    if (!rows.length) return;
    setSaving(true);
    try {
      await apiFetch('/api/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          rombel_id: Number(rombelId),
          attendance_date: dateStr,
          session_id: Number(sessionId),
          entries: rows.map((r) => ({
            student_id: r.student_id,
            status: r.status,
            notes: r.notes,
          })),
        }),
      });
      notify('success', 'Absensi Tersimpan', `Presensi ${rows.length} siswa tanggal ${dateStr} berhasil diperbarui.`);
      loadDaily();
    } catch (err) {
      notify('error', 'Gagal Menyimpan Absensi', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      await apiDownload(`/api/attendance/export?rombel_id=${rombelId}&month=${monthStr}`, `rekap-absensi-${monthStr}.xlsx`);
      notify('success', 'Export Berhasil', 'Laporan absensi Excel telah diunduh.');
    } catch (err) {
      notify('error', 'Export Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Absensi Peserta Didik</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pengisian absensi massal, scan barcode / QR Kartu Pelajar, dan rekap otomatis.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('input')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${tab === 'input' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            Input Harian
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${tab === 'scan' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            Scan Barcode / QR
          </button>
          <button
            type="button"
            onClick={() => setTab('rekap')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${tab === 'rekap' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            Rekap Bulanan
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          {tab !== 'scan' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel</label>
              <select value={rombelId} onChange={(e) => setRombelId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[140px]">
                {rombels.map((r) => <option key={r.id} value={r.id}>{r.rombel_name}</option>)}
              </select>
            </div>
          )}

          {tab === 'rekap' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bulan</label>
              <input type="month" value={monthStr} onChange={(e) => setMonthStr(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sesi</label>
                <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  {sessions.map((s) => <option key={s.id} value={s.id}>{s.session_name}</option>)}
                </select>
              </div>
            </>
          )}

          {tab === 'scan' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Otomatis</label>
                <select value={scanStatus} onChange={(e) => setScanStatus(e.target.value as AttendanceStatus)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="Hadir">Hadir</option>
                  <option value="Izin">Izin</option>
                  <option value="Sakit">Sakit</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-600" /> Batas Masuk (Terlambat)
                </label>
                <input
                  type="time"
                  value={lateCutoff}
                  onChange={(e) => setLateCutoff(e.target.value)}
                  className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'input' && (
            <>
              <button
                type="button"
                onClick={() => setWaModalOpen(true)}
                disabled={rows.length === 0}
                className="px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim WA Orang Tua</span>
              </button>
              <button
                type="button"
                onClick={markAllPresent}
                className="px-3 py-2 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Tandai Semua Hadir</span>
              </button>
              <button
                type="button"
                disabled={saving || rows.length === 0}
                onClick={handleSaveBulk}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Absensi Massal'}</span>
              </button>
            </>
          )}

          {tab === 'rekap' && (
            <>
              <button type="button" onClick={handleExport} className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Download className="w-4 h-4" /> Export Excel
              </button>
              <button type="button" onClick={() => window.print()} className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2540] rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Printer className="w-4 h-4" /> Cetak Rekap
              </button>
            </>
          )}
        </div>
      </div>

      {/* SCAN BARCODE / QR TAB */}
      {tab === 'scan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Scanner Panel */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0F2540]">Pemindai Kartu Pelajar</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    if (next) playBeep('ok', true);
                  }}
                  title={soundEnabled ? 'Suara beep aktif (klik untuk matikan)' : 'Suara beep mati (klik untuk aktifkan)'}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    soundEnabled
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{soundEnabled ? 'Beep On' : 'Mute'}</span>
                </button>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      getUnlockedAudioCtx();
                      setScanMode('usb');
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${scanMode === 'usb' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
                  >
                    <Keyboard className="w-3.5 h-3.5" /> Scanner USB / NIS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      getUnlockedAudioCtx();
                      setScanMode('camera');
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md inline-flex items-center gap-1.5 cursor-pointer ${scanMode === 'camera' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
                  >
                    <Camera className="w-3.5 h-3.5" /> Kamera
                  </button>
                </div>
              </div>
            </div>

            {scanMode === 'usb' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  getUnlockedAudioCtx();
                  submitScannedCode(scanCodeInput);
                }}
                className="space-y-4"
              >
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center space-y-3">
                  <ScanLine className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div>
                    <p className="text-sm font-bold text-[#0F2540]">Siap Menerima Scan Barcode / QR</p>
                    <p className="text-xs text-slate-600 mt-1">
                      Colokkan alat scanner USB/Bluetooth lalu arahkan ke QR Code pada Kartu Pelajar, atau ketik <strong>NIS / NISN</strong> lalu tekan Enter.
                    </p>
                  </div>
                  <input
                    ref={inputRef}
                    type="text"
                    autoFocus
                    value={scanCodeInput}
                    onChange={(e) => setScanCodeInput(e.target.value)}
                    placeholder="Contoh: 202501001 atau BID:202501001:..."
                    className="w-full px-4 py-3 text-sm font-mono text-center bg-white border-2 border-emerald-600/40 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={scanProcessing || !scanCodeInput.trim()}
                    className="w-full py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {scanProcessing ? 'Memproses...' : 'Catat Kehadiran'}
                  </button>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-[#0F2540]">Format kode yang dikenali otomatis:</p>
                  <p>· QR Code resmi Kartu Pelajar (<span className="font-mono">BID:NIS:NISN:NPSN</span>)</p>
                  <p>· Nomor Induk Siswa (<span className="font-mono">NIS</span>), misalnya <span className="font-mono">202501001</span></p>
                  <p>· Nomor Induk Siswa Nasional (<span className="font-mono">NISN</span>)</p>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => (cameraActive ? startCamera('user') : setCameraFacing('user'))}
                    className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      cameraFacing === 'user' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Kamera Depan
                  </button>
                  <button
                    type="button"
                    onClick={() => (cameraActive ? startCamera('environment') : setCameraFacing('environment'))}
                    className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      cameraFacing === 'environment' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Kamera Belakang
                  </button>
                </div>

                <div className="rounded-xl overflow-hidden border border-slate-200 bg-[#0A1A2F] min-h-[260px] flex flex-col items-center justify-center relative">
                  <div
                    id="qr-reader-region"
                    className={`w-full ${cameraFacing === 'user' ? '[&_video]:scale-x-[-1]' : ''}`}
                  />
                  {!cameraActive && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                      <Camera className="w-10 h-10 text-emerald-400 mb-3" />
                      <p className="text-sm font-semibold">
                        Aktifkan {cameraFacing === 'user' ? 'Kamera Depan' : 'Kamera Belakang'}
                      </p>
                      <p className="text-xs text-slate-300 mt-1 max-w-xs">
                        Arahkan kamera ke QR Code di Kartu Pelajar siswa. Anda bisa berganti kamera kapan saja.
                      </p>
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="mt-4 px-5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                      >
                        Nyalakan Kamera
                      </button>
                    </div>
                  )}
                </div>

                {cameraActive && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={toggleCameraFacing}
                      className="py-2 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <SwitchCamera className="w-4 h-4" />
                      <span>Ganti ke {cameraFacing === 'user' ? 'Belakang' : 'Depan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CameraOff className="w-4 h-4" /> Matikan Kamera
                    </button>
                  </div>
                )}

                {cameraError && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {cameraError}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Result & Feed Panel */}
          <div className="lg:col-span-6 space-y-5">
            {/* Last Scan Result */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-base font-bold text-[#0F2540] mb-3">Hasil Scan Terakhir</h2>
              {!lastScan ? (
                <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Belum ada kartu yang dipindai pada sesi ini.
                </div>
              ) : lastScan.error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 flex items-start gap-3">
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-rose-900">Scan Tidak Valid</p>
                    <p className="text-xs text-rose-700 mt-0.5">{lastScan.message}</p>
                    <p className="text-[11px] font-mono text-rose-500 mt-1">{lastScan.scannedAt}</p>
                  </div>
                </div>
              ) : (
                (() => {
                  const st = lastScan.student;
                  const statusVal = lastScan.record?.status || 'Hadir';
                  const isLate = Boolean(lastScan.is_late) || isLateNote(lastScan.notes);
                  const waInfo = getStudentWaLink({
                    studentName: st?.full_name || 'Siswa',
                    nis: st?.nis,
                    rombelName: st?.rombel_name,
                    status: statusVal,
                    notes: lastScan.notes,
                    scannedAt: lastScan.scannedAt,
                    isLate,
                    lateMinutes: lastScan.late_minutes,
                    phone: st?.parent_phone,
                    parentName: st?.parent_name,
                  });
                  return (
                    <div
                      className={`rounded-lg border p-4 space-y-3 ${
                        lastScan.duplicate
                          ? 'border-amber-200 bg-amber-50'
                          : isLate
                            ? 'border-amber-300 bg-amber-50'
                            : 'border-emerald-200 bg-emerald-50'
                      }`}
                    >
                      <div className="flex items-center gap-4">
                        {st && (
                          <img
                            src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                            alt={st.full_name}
                            referrerPolicy="no-referrer"
                            className="w-16 h-20 object-cover rounded-lg border border-white shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                            {lastScan.duplicate ? (
                              <span className="inline-flex items-center gap-1 text-amber-800">
                                <AlertTriangle className="w-4 h-4" /> Sudah Tercatat Sebelumnya
                              </span>
                            ) : isLate ? (
                              <span className="inline-flex items-center gap-1 text-amber-800">
                                <Clock className="w-4 h-4" /> Terlambat {lastScan.late_minutes ? `${lastScan.late_minutes} menit` : ''}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-800">
                                <CheckCircle2 className="w-4 h-4" /> {statusVal} Tepat Waktu
                              </span>
                            )}
                          </div>
                          <p className="text-base font-bold text-[#0F2540] truncate mt-1">{st?.full_name}</p>
                          <p className="text-xs font-mono text-slate-600">
                            NIS {st?.nis} · Rombel {st?.rombel_name}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Waktu scan: {lastScan.scannedAt} WIB
                            {st?.parent_phone ? ` · WA Ortu: ${st.parent_phone}` : ' · No. WA belum diisi'}
                          </p>
                        </div>
                      </div>

                      {st && (
                        <div className="pt-2 border-t border-black/5 flex flex-wrap items-center gap-2">
                          {waInfo.hasValidPhone ? (
                            <a
                              href={waInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex-1 min-w-[180px] py-2 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>Kirim WA ke Orang Tua</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setManualWaTarget({
                                  studentName: st.full_name,
                                  nis: st.nis,
                                  rombelName: st.rombel_name,
                                  status: statusVal,
                                  notes: lastScan.notes,
                                  scannedAt: lastScan.scannedAt,
                                  isLate,
                                  lateMinutes: lastScan.late_minutes,
                                  phone: '',
                                  parentName: st.parent_name,
                                })
                              }
                              className="flex-1 min-w-[180px] py-2 px-3 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>Input No. WA & Kirim</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Live Scan Log */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F2540]">Daftar Scan Sesi Ini</h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">{scanFeed.length} scan</span>
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {scanFeed.length === 0 ? (
                  <p className="px-5 py-6 text-xs text-slate-500 text-center">Riwayat scan akan muncul otomatis di sini.</p>
                ) : (
                  scanFeed.map((item, i) => {
                    const st = item.student;
                    const itemLate = Boolean(item.is_late) || isLateNote(item.notes);
                    const waInfo = st
                      ? getStudentWaLink({
                          studentName: st.full_name,
                          nis: st.nis,
                          rombelName: st.rombel_name,
                          status: item.record?.status || 'Hadir',
                          notes: item.notes,
                          scannedAt: item.scannedAt,
                          isLate: itemLate,
                          lateMinutes: item.late_minutes,
                          phone: st.parent_phone,
                          parentName: st.parent_name,
                        })
                      : null;
                    return (
                      <div key={`${st?.id}-${i}`} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#0F2540] truncate">{st?.full_name}</p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {st?.nis} · {st?.rombel_name} · {item.scannedAt}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-semibold text-[11px] ${
                              item.duplicate
                                ? 'text-amber-700'
                                : itemLate
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {item.duplicate ? 'Duplikat' : itemLate ? 'Terlambat' : item.record?.status}
                          </span>
                          {st && waInfo?.hasValidPhone ? (
                            <a
                              href={waInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`Kirim WA ke ${st.parent_phone}`}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3 h-3" /> WA
                            </a>
                          ) : st ? (
                            <button
                              type="button"
                              onClick={() =>
                                setManualWaTarget({
                                  studentName: st.full_name,
                                  nis: st.nis,
                                  rombelName: st.rombel_name,
                                  status: item.record?.status || 'Hadir',
                                  notes: item.notes,
                                  scannedAt: item.scannedAt,
                                  isLate: itemLate,
                                  lateMinutes: item.late_minutes,
                                  phone: '',
                                  parentName: st.parent_name,
                                })
                              }
                              className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" /> WA
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INPUT HARIAN & REKAP BULANAN TABLES */}
      {tab !== 'scan' && (
        <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
          {tab === 'input' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold w-12">No</th>
                    <th className="px-4 py-3 font-semibold">NIS</th>
                    <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                    <th className="px-4 py-3 font-semibold">Status Kehadiran</th>
                    <th className="px-4 py-3 font-semibold">Keterangan</th>
                    <th className="no-print px-4 py-3 font-semibold text-right w-24">WA Ortu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={6} className="p-6 text-center text-sm text-slate-500">Memuat daftar siswa...</td></tr>
                  ) : rows.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-sm text-slate-500">Belum ada siswa aktif di rombel ini.</td></tr>
                  ) : (
                    rows.map((r, idx) => {
                      const rowLate = r.status === 'Hadir' && isLateNote(r.notes);
                      const waInfo = getStudentWaLink({
                        studentName: r.full_name,
                        nis: r.nis,
                        rombelName: activeRombelName,
                        status: r.status,
                        notes: r.notes,
                        isLate: rowLate,
                        phone: r.parent_phone,
                        parentName: r.parent_name,
                      });
                      return (
                        <tr key={r.student_id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700">{r.nis}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#0F2540] text-sm">{r.full_name}</p>
                            <p className="text-[11px] text-slate-500">
                              {r.gender === 'L' ? 'Laki-laki' : 'Perempuan'} {r.saved ? '· Tersimpan' : ''}
                              {r.parent_phone ? ` · ${r.parent_phone}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {(['Hadir', 'Sakit', 'Izin', 'Alpa'] as AttendanceStatus[]).map((st) => {
                                const active = r.status === st;
                                const activeCls =
                                  st === 'Hadir'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : st === 'Sakit'
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : st === 'Izin'
                                        ? 'bg-sky-600 text-white border-sky-600'
                                        : 'bg-rose-600 text-white border-rose-600';
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => updateRow(r.student_id, { status: st })}
                                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                                      active ? activeCls : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                              {r.status === 'Hadir' && (
                                <button
                                  type="button"
                                  onClick={() => toggleRowLate(r.student_id)}
                                  className={`px-2 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                                    rowLate
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" />
                                  Terlambat
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <input
                              type="text"
                              value={r.notes}
                              onChange={(e) => updateRow(r.student_id, { notes: e.target.value })}
                              placeholder="Catatan opsional"
                              className="w-full min-w-[150px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                            />
                          </td>
                          <td className="no-print px-4 py-3 text-right">
                            {waInfo.hasValidPhone ? (
                              <a
                                href={waInfo.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Kirim WA ke ${r.parent_phone}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WA</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setManualWaTarget({
                                    studentName: r.full_name,
                                    nis: r.nis,
                                    rombelName: activeRombelName,
                                    status: r.status,
                                    notes: r.notes,
                                    isLate: rowLate,
                                    phone: '',
                                    parentName: r.parent_name,
                                  })
                                }
                                title="Nomor WA belum ada, klik untuk mengisi manual"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WA</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">No</th>
                    <th className="px-4 py-3 font-semibold">NIS</th>
                    <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                    <th className="px-4 py-3 font-semibold text-right">Hadir</th>
                    <th className="px-4 py-3 font-semibold text-right">Sakit</th>
                    <th className="px-4 py-3 font-semibold text-right">Izin</th>
                    <th className="px-4 py-3 font-semibold text-right">Alpa</th>
                    <th className="px-4 py-3 font-semibold text-right">Kehadiran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.map((r, idx) => (
                    <tr key={r.student_id}>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{r.nis}</td>
                      <td className="px-4 py-2.5 font-semibold text-[#0F2540]">{r.full_name}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${statusColorText('Hadir')}`}>{r.hadir}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${statusColorText('Sakit')}`}>{r.sakit}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${statusColorText('Izin')}`}>{r.izin}</td>
                      <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${statusColorText('Alpa')}`}>{r.alpa}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[#0F2540]">{r.persentase ?? r.percentage ?? 0}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Batch WhatsApp Modal */}
      {waModalOpen && (
        <div className="no-print fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0F2540]">Kirim Hasil Absensi via WhatsApp</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rombel {activeRombelName} · {formatIndoDateFull(dateStr)}
                </p>
              </div>
              <button type="button" onClick={() => setWaModalOpen(false)} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg cursor-pointer" aria-label="Tutup">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setWaFilter('alert')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${waFilter === 'alert' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
                >
                  Terlambat / Tidak Hadir ({rows.filter((r) => r.status !== 'Hadir' || isLateNote(r.notes)).length})
                </button>
                <button
                  type="button"
                  onClick={() => setWaFilter('all')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${waFilter === 'all' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
                >
                  Semua ({rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setWaFilter('hadir')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${waFilter === 'hadir' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
                >
                  Hadir ({rows.filter((r) => r.status === 'Hadir' && !isLateNote(r.notes)).length})
                </button>
              </div>
              <button
                type="button"
                onClick={copyGroupWaSummary}
                className="px-3 py-1.5 text-xs font-semibold text-[#0F2540] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Salin Rekap Grup
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {rows
                .filter((r) => {
                  const late = r.status === 'Hadir' && isLateNote(r.notes);
                  if (waFilter === 'alert') return r.status !== 'Hadir' || late;
                  if (waFilter === 'hadir') return r.status === 'Hadir' && !late;
                  return true;
                })
                .map((r) => {
                  const late = r.status === 'Hadir' && isLateNote(r.notes);
                  const waInfo = getStudentWaLink({
                    studentName: r.full_name,
                    nis: r.nis,
                    rombelName: activeRombelName,
                    status: r.status,
                    notes: r.notes,
                    isLate: late,
                    phone: r.parent_phone,
                    parentName: r.parent_name,
                  });
                  return (
                    <div key={r.student_id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F2540] truncate">{r.full_name}</p>
                        <p className="text-xs text-slate-500">
                          <span className={late ? 'text-amber-700 font-semibold' : r.status === 'Hadir' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                            {late ? 'Hadir (Terlambat)' : r.status}
                          </span>
                          {' · '}
                          <span className="font-mono">{r.parent_phone || 'No. WA belum diisi'}</span>
                        </p>
                      </div>
                      {waInfo.hasValidPhone ? (
                        <a
                          href={waInfo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Kirim WA
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setManualWaTarget({
                              studentName: r.full_name,
                              nis: r.nis,
                              rombelName: activeRombelName,
                              status: r.status,
                              notes: r.notes,
                              isLate: late,
                              phone: '',
                              parentName: r.parent_name,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Isi No. WA
                        </button>
                      )}
                    </div>
                  );
                })}
              {rows.filter((r) => {
                const late = r.status === 'Hadir' && isLateNote(r.notes);
                if (waFilter === 'alert') return r.status !== 'Hadir' || late;
                if (waFilter === 'hadir') return r.status === 'Hadir' && !late;
                return true;
              }).length === 0 && (
                <p className="px-5 py-8 text-center text-sm text-slate-500">
                  Tidak ada siswa pada filter ini.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual Phone Entry Modal */}
      {manualWaTarget && (
        <div className="no-print fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0F2540]">Kirim WA Orang Tua / Wali</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  No. HP orang tua untuk <strong>{manualWaTarget.studentName}</strong> belum tercatat di Data Siswa. Masukkan nomor WA sementara di bawah ini.
                </p>
              </div>
              <button type="button" onClick={() => setManualWaTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Orang Tua / Wali</label>
              <input
                type="tel"
                autoFocus
                value={manualWaTarget.phone}
                onChange={(e) => setManualWaTarget({ ...manualWaTarget, phone: e.target.value })}
                placeholder="Contoh: 081234567890"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            {(() => {
              const info = getStudentWaLink(manualWaTarget);
              return (
                <>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 max-h-36 overflow-y-auto">
                    <p className="text-[11px] text-slate-600 whitespace-pre-line">{info.msg}</p>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setManualWaTarget(null)}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                    {info.hasValidPhone ? (
                      <a
                        href={info.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setManualWaTarget(null)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" /> Buka WhatsApp
                      </a>
                    ) : (
                      <span className="px-4 py-2 text-xs font-semibold text-slate-400 bg-slate-100 rounded-lg inline-flex items-center gap-1.5">
                        <MessageCircle className="w-4 h-4" /> Masukkan nomor valid
                      </span>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

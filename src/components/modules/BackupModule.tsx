import React, { useEffect, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  Trash2,
  UploadCloud,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  FileArchive,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { formatBytes, formatDateTimeID } from '../../lib/format';
import type { BackupHistory } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface BackupResponse {
  history: BackupHistory[];
  storageSummary: {
    tablesCount: number;
    studentsCount: number;
    attendanceCount: number;
    alumniCount: number;
    usersCount: number;
  };
}

interface RestorePreview {
  valid: boolean;
  type: 'ZIP' | 'JSON' | 'SQL';
  fileName: string;
  fileSize: number;
  summary: Record<string, unknown>;
  payload: string | null;
}

export function BackupModule({ onRestored }: { onRestored: () => void }) {
  const { notify, confirm } = useToast();
  const [data, setData] = useState<BackupResponse | null>(null);
  const [backupType, setBackupType] = useState<'SQL' | 'ZIP'>('ZIP');
  const [scope, setScope] = useState('all');
  const [creating, setCreating] = useState(false);

  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [validating, setValidating] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<BackupResponse>('/api/backup');
      setData(res);
    } catch (err) {
      notify('error', 'Gagal Memuat Backup', err instanceof Error ? err.message : '');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const entry = await apiFetch<BackupHistory>('/api/backup/create', {
        method: 'POST',
        body: JSON.stringify({ backup_type: backupType, scope }),
      });
      notify('success', 'Backup Berhasil Dibuat', `File ${entry.file_name} (${formatBytes(entry.file_size)}) tersimpan aman di direktori privat.`);
      load();
    } catch (err) {
      notify('error', 'Backup Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (b: BackupHistory) => {
    const ok = await confirm({
      title: 'Hapus File Backup?',
      message: `Arsip ${b.file_name} akan dihapus permanen dari penyimpanan privat server.`,
      confirmLabel: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/backup/${b.id}`, { method: 'DELETE' });
      notify('success', 'Backup Dihapus', `${b.file_name} telah dihapus.`);
      load();
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : '');
    }
  };

  const handleUploadPreview = async (file: File) => {
    setValidating(true);
    setPreview(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<RestorePreview>('/api/backup/restore/preview', {
        method: 'POST',
        body: fd,
      });
      setPreview(res);
      notify('info', 'File Tervalidasi', 'Periksa ringkasan isi backup sebelum melanjutkan restore.');
    } catch (err) {
      notify('error', 'Validasi Backup Gagal', err instanceof Error ? err.message : 'File tidak valid.');
    } finally {
      setValidating(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!preview?.payload) return;
    const ok = await confirm({
      title: 'Konfirmasi Pemulihan Database',
      message:
        'Restore akan mengganti seluruh data yang sedang digunakan saat ini. Sistem akan otomatis membuat backup pengaman (SQL) sebelum memulihkan data.',
      confirmLabel: 'Ya, Pulihkan Sekarang',
      danger: true,
    });
    if (!ok) return;

    setRestoring(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/backup/restore/execute', {
        method: 'POST',
        body: JSON.stringify({ payload: preview.payload }),
      });
      notify('success', 'Restore Berhasil', res.message);
      setPreview(null);
      load();
      onRestored();
    } catch (err) {
      notify('error', 'Restore Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F2540]">Backup & Restore Database</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Khusus Super Admin · Unduh dump MySQL (.sql) untuk cPanel/DirectAdmin atau arsip lengkap (.zip) beserta dokumen.
        </p>
      </div>

      {/* Security Warning Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 leading-relaxed">
          <p className="font-bold">Perlindungan Data & Penyimpanan Privat</p>
          <p className="mt-0.5">
            Seluruh file backup disimpan di direktori privat server (tidak dapat diakses melalui URL publik).
            Sebelum setiap proses restore, sistem otomatis membuat salinan pengaman SQL dari database yang sedang aktif.
          </p>
        </div>
      </div>

      {/* Create Backup & Restore Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Create Backup */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-emerald-700" />
            <h2 className="text-base font-bold text-[#0F2540]">Buat Backup Baru</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-slate-500">Total Tabel Relasional</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#0F2540]">{data?.storageSummary.tablesCount ?? 21}</p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="text-slate-500">Data Siswa / Absensi</p>
              <p className="text-lg font-bold font-mono tabular-nums text-[#0F2540]">
                {data?.storageSummary.studentsCount ?? 0} / {data?.storageSummary.attendanceCount ?? 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format Backup</label>
              <select value={backupType} onChange={(e) => setBackupType(e.target.value as 'SQL' | 'ZIP')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="ZIP">ZIP Lengkap (SQL + Dokumen + JSON)</option>
                <option value="SQL">SQL MySQL / MariaDB (.sql)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cakupan Tabel</label>
              <select value={scope} onChange={(e) => setScope(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="all">Seluruh Database (21 Tabel)</option>
                <option value="siswa">Data Siswa & Keluarga</option>
                <option value="absensi">Data Absensi & Sesi</option>
                <option value="alumni">Data Kelulusan & Alumni</option>
                <option value="pengguna">Data Pengguna & Peran</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={handleCreate}
            className="w-full py-2.5 px-4 bg-[#0F2540] hover:bg-[#173358] disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileArchive className="w-4 h-4" />
            <span>{creating ? 'Membuat Arsip Backup...' : `Buat Backup ${backupType} Sekarang`}</span>
          </button>
        </div>

        {/* Restore Backup */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <UploadCloud className="w-5 h-5 text-[#0F2540]" />
            <h2 className="text-base font-bold text-[#0F2540]">Restore Database</h2>
          </div>

          <label className="border-2 border-dashed border-slate-300 hover:border-emerald-600 rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors">
            <UploadCloud className="w-7 h-7 text-slate-400 mb-2" />
            <p className="text-sm font-semibold text-[#0F2540]">
              {validating ? 'Memvalidasi file backup...' : 'Unggah file backup (.zip, .json, atau .sql)'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">File akan divalidasi terlebih dahulu sebelum data diganti.</p>
            <input
              type="file"
              accept=".zip,.json,.sql"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleUploadPreview(e.target.files[0])}
            />
          </label>

          {preview && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#0F2540]">{preview.fileName} ({formatBytes(preview.fileSize)})</p>
                  <p className="text-slate-600 mt-0.5">Tipe: {preview.type}</p>
                </div>
              </div>
              <pre className="bg-white border border-slate-200 rounded p-2.5 font-mono text-[11px] overflow-x-auto text-slate-700">
                {JSON.stringify(preview.summary, null, 2)}
              </pre>
              {preview.payload ? (
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleExecuteRestore}
                  className="w-full py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>{restoring ? 'Memulihkan Database...' : 'Konfirmasi & Jalankan Restore'}</span>
                </button>
              ) : (
                <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                  Dump SQL MySQL berhasil divalidasi. Untuk impor langsung ke server MySQL cPanel/DirectAdmin, unggah file ini di phpMyAdmin.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Backup History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-bold text-[#0F2540]">Riwayat Backup Tersimpan</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Nama File</th>
                <th className="px-4 py-3 font-semibold">Format / Cakupan</th>
                <th className="px-4 py-3 font-semibold">Ukuran</th>
                <th className="px-4 py-3 font-semibold">Waktu & Petugas</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data?.history.length ? (
                <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500 text-sm">Belum ada arsip backup yang dibuat.</td></tr>
              ) : (
                data.history.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono text-xs text-[#0F2540]">
                      {b.file_name}
                      {b.is_auto_pre_restore && <span className="ml-2 text-amber-700 font-sans font-semibold">(Auto Pra-Restore)</span>}
                    </td>
                    <td className="px-4 py-3 text-xs">{b.backup_type} · {b.scope}</td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">{formatBytes(b.file_size)}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDateTimeID(b.created_at)} · {b.created_by}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => apiDownload(`/api/backup/download/${encodeURIComponent(b.file_name)}`, b.file_name)}
                        className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                        title="Unduh Backup"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(b)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer ml-1"
                        title="Hapus Backup"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

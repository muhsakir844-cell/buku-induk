import React, { useState } from 'react';
import { Download, UploadCloud, CheckCircle2, AlertTriangle, X, FileSpreadsheet } from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { useToast } from '../ui/ToastProvider';

interface PreviewRow {
  rowNum: number;
  valid: boolean;
  errors: string[];
  data: {
    nis: string;
    nisn: string;
    nik?: string;
    full_name: string;
    gender: string;
    rombel_name: string;
    birth_place: string;
    birth_date: string;
    father_name: string;
    entry_year: number;
  };
}

interface ValidationResult {
  total: number;
  validCount: number;
  invalidCount: number;
  rows: PreviewRow[];
}

export function ImportExcelModule() {
  const { notify } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [preview, setPreview] = useState<ValidationResult | null>(null);
  const [result, setResult] = useState<{ successCount: number; failedCount: number } | null>(null);

  const handleDownloadTemplate = async () => {
    try {
      await apiDownload('/api/students/import/template', 'template-import-siswa-buku-induk.xlsx');
      notify('success', 'Template Diunduh', 'Silakan lengkapi data siswa sesuai kolom template resmi.');
    } catch (err) {
      notify('error', 'Gagal Mengunduh', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleValidate = async (selectedFile: File) => {
    setFile(selectedFile);
    setResult(null);
    setValidating(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      const res = await apiFetch<ValidationResult>('/api/students/import/validate', {
        method: 'POST',
        body: fd,
      });
      setPreview(res);
      notify(
        res.invalidCount > 0 ? 'warning' : 'success',
        'Validasi Selesai',
        `${res.validCount} baris valid, ${res.invalidCount} baris bermasalah.`
      );
    } catch (err) {
      notify('error', 'File Tidak Valid', err instanceof Error ? err.message : 'Pastikan format Excel sesuai.');
      setPreview(null);
    } finally {
      setValidating(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.valid);
    if (!validRows.length) {
      notify('warning', 'Tidak Ada Data Valid', 'Perbaiki baris yang bermasalah sebelum melanjutkan import.');
      return;
    }
    setCommitting(true);
    try {
      const res = await apiFetch<{ successCount: number; failedCount: number }>('/api/students/import/commit', {
        method: 'POST',
        body: JSON.stringify({ rows: validRows }),
      });
      setResult(res);
      setPreview(null);
      setFile(null);
      notify('success', 'Import Selesai', `${res.successCount} siswa berhasil ditambahkan ke Buku Induk.`);
    } catch (err) {
      notify('error', 'Import Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan data.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Import & Export Data Excel</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Validasi otomatis duplikasi NIS/NISN, pratinjau baris sebelum disimpan, serta unduh template resmi.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] hover:bg-[#173358] rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Unduh Template Excel (.xlsx)</span>
        </button>
      </div>

      {/* Upload Dropzone */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <label className="border-2 border-dashed border-slate-300 hover:border-emerald-600 rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors">
          <UploadCloud className="w-10 h-10 text-emerald-600 mb-3" />
          <p className="text-sm font-bold text-[#0F2540]">
            {validating ? 'Membaca dan memvalidasi file Excel...' : file ? file.name : 'Pilih file Excel (.xlsx, .xls, atau .csv)'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Sistem akan otomatis memeriksa format kolom serta mencegah duplikasi NIS dan NISN.
          </p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleValidate(e.target.files[0])}
          />
        </label>

        {result && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-sm text-emerald-900">
              <p className="font-bold">Proses Import Berhasil</p>
              <p className="text-xs mt-1">
                Berhasil disimpan: <span className="font-mono font-semibold">{result.successCount}</span> siswa ·
                Gagal/dilewati: <span className="font-mono font-semibold">{result.failedCount}</span> siswa.
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <p className="font-semibold text-[#0F2540]">Identitas (15)</p>
            <p className="text-slate-500 mt-0.5">NIS, NISN, NIK Siswa, Nama, JK, TTL, Agama, Anak ke, Saudara, Bahasa, HP, Email</p>
          </div>
          <div>
            <p className="font-semibold text-[#0F2540]">Keluarga (15)</p>
            <p className="text-slate-500 mt-0.5">Data lengkap Ayah, Ibu, dan Wali (NIK, Pendidikan, Pekerjaan, Penghasilan, HP)</p>
          </div>
          <div>
            <p className="font-semibold text-[#0F2540]">Alamat (9)</p>
            <p className="text-slate-500 mt-0.5">Alamat, RT/RW, Desa, Kec, Kota, Prov, Kode Pos, Jarak, Transportasi</p>
          </div>
          <div>
            <p className="font-semibold text-[#0F2540]">Pendidikan (8)</p>
            <p className="text-slate-500 mt-0.5">Asal Sekolah, No. Ijazah, NIS Asal, Tgl/Thn Masuk, Kelas, Status, Rombel</p>
          </div>
          <div>
            <p className="font-semibold text-[#0F2540]">Administrasi (6)</p>
            <p className="text-slate-500 mt-0.5">No. KK, Akta Lahir, KIP, PKH, KKS, BPJS/KIS</p>
          </div>
        </div>
      </div>

      {/* Preview Table */}
      {preview && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F2540]">Pratinjau Data Sebelum Disimpan</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Total <span className="font-mono font-semibold">{preview.total}</span> baris ·{' '}
                <span className="text-emerald-700 font-semibold">{preview.validCount} valid</span> ·{' '}
                <span className="text-rose-700 font-semibold">{preview.invalidCount} bermasalah</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setFile(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Batalkan</span>
              </button>
              <button
                type="button"
                disabled={committing || preview.validCount === 0}
                onClick={handleCommit}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {committing ? 'Menyimpan...' : `Lanjutkan Import (${preview.validCount} Siswa Valid)`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Baris</th>
                  <th className="px-4 py-2.5 font-semibold">Status Validasi</th>
                  <th className="px-4 py-2.5 font-semibold">NIS</th>
                  <th className="px-4 py-2.5 font-semibold">NISN</th>
                  <th className="px-4 py-2.5 font-semibold">NIK Siswa</th>
                  <th className="px-4 py-2.5 font-semibold">Nama Lengkap</th>
                  <th className="px-4 py-2.5 font-semibold">L/P</th>
                  <th className="px-4 py-2.5 font-semibold">Rombel</th>
                  <th className="px-4 py-2.5 font-semibold">Keterangan Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.rows.map((r) => (
                  <tr key={r.rowNum} className={r.valid ? '' : 'bg-rose-50/50'}>
                    <td className="px-4 py-2 font-mono tabular-nums text-slate-500">#{r.rowNum}</td>
                    <td className="px-4 py-2">
                      {r.valid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Error
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono tabular-nums">{r.data.nis || '-'}</td>
                    <td className="px-4 py-2 font-mono tabular-nums">{r.data.nisn || '-'}</td>
                    <td className="px-4 py-2 font-mono tabular-nums">{r.data.nik || '-'}</td>
                    <td className="px-4 py-2 font-semibold text-[#0F2540]">{r.data.full_name || '-'}</td>
                    <td className="px-4 py-2">{r.data.gender}</td>
                    <td className="px-4 py-2">{r.data.rombel_name || '-'}</td>
                    <td className="px-4 py-2 text-rose-700">{r.errors.join(', ') || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Export Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="w-5 h-5 text-[#0F2540] mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-[#0F2540]">Export Seluruh Data Siswa ke Excel</h3>
            <p className="text-xs text-slate-500 mt-0.5">Mengunduh seluruh kolom identitas, keluarga, alamat, pendidikan, dan administrasi.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => apiDownload('/api/students/export/excel', 'seluruh-data-siswa.xlsx').then(() => notify('success', 'Export Berhasil', 'File Excel seluruh siswa telah diunduh.'))}
          className="px-4 py-2 text-sm font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
        >
          Export Semua (.xlsx)
        </button>
      </div>
    </div>
  );
}

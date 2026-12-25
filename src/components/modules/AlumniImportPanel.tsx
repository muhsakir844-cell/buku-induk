import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { useToast } from '../ui/ToastProvider';

interface AlumniImportRowData {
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
}

interface AlumniValidationRow {
  rowNum: number;
  valid: boolean;
  errors: string[];
  data: AlumniImportRowData;
}

interface AlumniValidationResult {
  total: number;
  validCount: number;
  invalidCount: number;
  rows: AlumniValidationRow[];
}

interface AlumniCommitError {
  rowNum: number;
  nis: string;
  nisn: string;
  full_name: string;
  reason: string;
}

interface AlumniCommitResult {
  successCount: number;
  failedCount: number;
  errors: AlumniCommitError[];
}

interface AlumniImportPanelProps {
  onClose: () => void;
  onImported: () => void;
}

type PreviewFilter = 'all' | 'valid' | 'invalid';

export function AlumniImportPanel({ onClose, onImported }: AlumniImportPanelProps) {
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);
  const [preview, setPreview] = useState<AlumniValidationResult | null>(null);
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [commitResult, setCommitResult] = useState<{
    successCount: number;
    failedCount: number;
    skippedInvalidCount: number;
    errorReport: Array<{
      rowNum: number;
      nis_nisn: string;
      nik: string;
      full_name: string;
      reason: string;
      stage: string;
    }>;
  } | null>(null);

  const handleDownloadTemplate = async () => {
    setDownloadingTpl(true);
    try {
      await apiDownload('/api/alumni/import/template', 'template-import-alumni.xlsx');
      notify('success', 'Template Diunduh', 'Template Excel 12 kolom data alumni siap diisi.');
    } catch (err) {
      notify('error', 'Gagal Mengunduh', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setDownloadingTpl(false);
    }
  };

  const processFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
      notify('warning', 'Format Tidak Didukung', 'Gunakan file Excel (.xlsx, .xls) atau CSV (.csv).');
      return;
    }
    setValidating(true);
    setCommitResult(null);
    setFileName(file.name);
    setFilter('all');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<AlumniValidationResult>('/api/alumni/import/validate', {
        method: 'POST',
        body: fd,
      });
      setPreview(res);
      if (res.invalidCount > 0) {
        notify(
          'warning',
          'Validasi Selesai dengan Catatan',
          `${res.validCount} baris valid dan ${res.invalidCount} baris bermasalah/duplikat.`
        );
      } else {
        notify('success', 'Semua Baris Valid', `${res.validCount} data alumni siap diimpor.`);
      }
    } catch (err) {
      setPreview(null);
      notify('error', 'Gagal Membaca File', err instanceof Error ? err.message : 'Pastikan format sesuai template.');
    } finally {
      setValidating(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const exportErrorWorkbook = (
    items: Array<{
      rowNum: number;
      nis_nisn: string;
      nik?: string;
      full_name: string;
      reason: string;
      stage: string;
    }>,
    filename: string
  ) => {
    if (!items.length) return;
    const rows = items.map((item) => ({
      'Baris Excel': item.rowNum,
      Tahap: item.stage,
      'NIS/NISN': item.nis_nisn,
      NIK: item.nik || '',
      'Nama Lengkap': item.full_name,
      'Alasan Kesalahan': item.reason,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 20 }, { wch: 28 }, { wch: 52 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Laporan Error');
    XLSX.writeFile(wb, filename);
    notify('info', 'Laporan Error Diunduh', `${items.length} baris kesalahan disimpan ke ${filename}.`);
  };

  const handleExportPreviewErrors = () => {
    if (!preview) return;
    const invalids = preview.rows
      .filter((r) => !r.valid)
      .map((r) => ({
        rowNum: r.rowNum,
        nis_nisn: r.data.nis_nisn_display || [r.data.nis, r.data.nisn].filter(Boolean).join(' / '),
        nik: r.data.nik,
        full_name: r.data.full_name,
        reason: r.errors.join('; '),
        stage: 'Validasi',
      }));
    exportErrorWorkbook(invalids, 'laporan-error-validasi-alumni.xlsx');
  };

  const handleCommit = async () => {
    if (!preview) return;
    const validRows = preview.rows.filter((r) => r.valid);
    if (validRows.length === 0) {
      notify('warning', 'Tidak Ada Data Valid', 'Perbaiki file Excel terlebih dahulu sebelum mengimpor.');
      return;
    }

    setCommitting(true);
    try {
      const res = await apiFetch<AlumniCommitResult>('/api/alumni/import/commit', {
        method: 'POST',
        body: JSON.stringify({ rows: validRows }),
      });

      const validationInvalids = preview.rows
        .filter((r) => !r.valid)
        .map((r) => ({
          rowNum: r.rowNum,
          nis_nisn: r.data.nis_nisn_display || [r.data.nis, r.data.nisn].filter(Boolean).join(' / '),
          nik: r.data.nik,
          full_name: r.data.full_name,
          reason: r.errors.join('; '),
          stage: 'Validasi',
        }));

      const commitInvalids = (res.errors || []).map((e) => ({
        rowNum: e.rowNum,
        nis_nisn: [e.nis, e.nisn].filter(Boolean).join(' / '),
        nik: '',
        full_name: e.full_name,
        reason: e.reason,
        stage: 'Simpan DB',
      }));

      const allErrors = [...validationInvalids, ...commitInvalids].sort((a, b) => a.rowNum - b.rowNum);
      const totalFailed = res.failedCount + preview.invalidCount;

      setCommitResult({
        successCount: res.successCount,
        failedCount: totalFailed,
        skippedInvalidCount: preview.invalidCount,
        errorReport: allErrors,
      });

      if (res.successCount > 0) {
        onImported();
        if (totalFailed > 0) {
          notify(
            'warning',
            'Impor Selesai Sebagian',
            `${res.successCount} berhasil diimpor, ${totalFailed} gagal/dilewati.`
          );
        } else {
          notify('success', 'Impor Alumni Berhasil', `${res.successCount} data alumni berhasil ditambahkan.`);
        }
      } else {
        notify('error', 'Impor Gagal', `Tidak ada data yang tersimpan (${totalFailed} gagal).`);
      }
    } catch (err) {
      notify('error', 'Gagal Mengimpor', err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setCommitting(false);
    }
  };

  const resetAll = () => {
    setPreview(null);
    setCommitResult(null);
    setFileName('');
    setFilter('all');
  };

  const filteredRows = useMemo(() => {
    if (!preview) return [];
    if (filter === 'valid') return preview.rows.filter((r) => r.valid);
    if (filter === 'invalid') return preview.rows.filter((r) => !r.valid);
    return preview.rows;
  }, [preview, filter]);

  return (
    <div className="no-print bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 bg-[#0F2540] text-white flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
            Import Data Alumni dari Excel
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Unggah file .xlsx / .xls sesuai template 12 kolom: NIS/NISN, NIK, Nama Lengkap, Jenis Kelamin, Tempat Lahir, Tanggal Lahir, Nama Orang Tua, Alamat, Kelas Terakhir, Tahun Masuk, Tahun Lulus, dan Tahun Ajaran.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer shrink-0"
          aria-label="Tutup panel impor"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-5 space-y-5">
        {/* Step 1: Template & Upload */}
        {!commitResult && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 flex flex-col justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Langkah 1</p>
                <p className="text-sm font-semibold text-[#0F2540] mt-1">Unduh Template Excel</p>
                <p className="text-xs text-slate-600 mt-1">
                  Berisi 12 kolom standar beserta contoh pengisian dan sheet Petunjuk Pengisian.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                disabled={downloadingTpl}
                className="w-full px-3.5 py-2 text-sm font-semibold bg-white border border-slate-300 text-[#0F2540] hover:bg-slate-100 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {downloadingTpl ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download Template Excel
              </button>
            </div>

            <div className="lg:col-span-2">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => !validating && fileRef.current?.click()}
                className={`h-full min-h-[140px] border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center transition cursor-pointer ${
                  dragActive
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:border-[#0F2540]/50 hover:bg-slate-50'
                }`}
              >
                {validating ? (
                  <>
                    <Loader2 className="w-8 h-8 text-[#0F2540] animate-spin" />
                    <p className="text-sm font-semibold text-[#0F2540] mt-2">Memvalidasi file {fileName}...</p>
                    <p className="text-xs text-slate-500 mt-0.5">Memeriksa format kolom dan duplikasi NIS/NISN di database.</p>
                  </>
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-emerald-600" />
                    <p className="text-sm font-semibold text-[#0F2540] mt-2">
                      {fileName ? `File dipilih: ${fileName} (klik untuk ganti)` : 'Langkah 2: Klik atau seret file Excel ke sini'}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Mendukung format <span className="font-mono">.xlsx</span>, <span className="font-mono">.xls</span>, atau <span className="font-mono">.csv</span>
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Validation Preview */}
        {preview && !commitResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-500">Total Baris Dibaca</p>
                <p className="text-xl font-bold text-[#0F2540] font-mono tabular-nums mt-0.5">{preview.total}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-xs text-emerald-700">Valid (Siap Diimpor)</p>
                <p className="text-xl font-bold text-emerald-800 font-mono tabular-nums mt-0.5">{preview.validCount}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3">
                <p className="text-xs text-rose-700">Tidak Valid / Duplikat</p>
                <p className="text-xl font-bold text-rose-800 font-mono tabular-nums mt-0.5">{preview.invalidCount}</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer border ${
                    filter === 'all'
                      ? 'bg-[#0F2540] text-white border-[#0F2540]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Semua ({preview.total})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('valid')}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer border ${
                    filter === 'valid'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                  }`}
                >
                  Valid ({preview.validCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('invalid')}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer border ${
                    filter === 'invalid'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                  }`}
                >
                  Bermasalah ({preview.invalidCount})
                </button>
              </div>

              {preview.invalidCount > 0 && (
                <button
                  type="button"
                  onClick={handleExportPreviewErrors}
                  className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh Laporan Error ({preview.invalidCount})
                </button>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="max-h-[380px] overflow-auto">
                <table className="w-full text-xs text-left min-w-[1050px]">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Baris</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Status</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">NIS/NISN</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">NIK</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Nama Lengkap</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">L/P</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">TTL</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Nama Orang Tua</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Kelas Terakhir</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Masuk / Lulus</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Tahun Ajaran</th>
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Keterangan Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="px-4 py-8 text-center text-slate-500">
                          Tidak ada baris pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row) => (
                        <tr key={row.rowNum} className={row.valid ? 'bg-white' : 'bg-rose-50/70'}>
                          <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">#{row.rowNum}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.valid ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                                <XCircle className="w-3.5 h-3.5" /> Error
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">
                            {row.data.nis_nisn_display || '-'}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">
                            {row.data.nik || '-'}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#0F2540]">
                            <div>{row.data.full_name || '-'}</div>
                            {row.data.address && (
                              <div className="text-[11px] font-normal text-slate-500 truncate max-w-[180px]" title={row.data.address}>
                                {row.data.address}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-semibold">{row.data.gender || row.data.raw_gender || '-'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {[row.data.birth_place, row.data.birth_date].filter(Boolean).join(', ') || '-'}
                          </td>
                          <td className="px-3 py-2">{row.data.parent_name || '-'}</td>
                          <td className="px-3 py-2 whitespace-nowrap">{row.data.last_rombel_name || '-'}</td>
                          <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">
                            {row.data.entry_year ?? '-'} / {row.data.graduation_year ?? '-'}
                          </td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{row.data.academic_year || '-'}</td>
                          <td className="px-3 py-2 text-rose-700 max-w-[260px]">
                            {row.valid ? (
                              <span className="text-emerald-700">Siap diimpor</span>
                            ) : (
                              row.errors.join('; ')
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={resetAll}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Pilih File Lain
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing || preview.validCount === 0}
                className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {committing ? 'Menyimpan ke Database...' : `Impor ${preview.validCount} Data Valid`}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Commit Result & Error Report */}
        {commitResult && (
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                commitResult.failedCount === 0
                  ? 'border-emerald-200 bg-emerald-50'
                  : commitResult.successCount > 0
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-rose-200 bg-rose-50'
              }`}
            >
              <div className="flex items-start gap-3">
                {commitResult.failedCount === 0 ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <h3 className="text-sm font-bold text-[#0F2540]">Hasil Import Data Alumni</h3>
                  <p className="text-xs text-slate-700 mt-1">
                    <span className="font-bold text-emerald-700 font-mono tabular-nums">{commitResult.successCount}</span> data berhasil diimpor
                    {' · '}
                    <span className="font-bold text-rose-700 font-mono tabular-nums">{commitResult.failedCount}</span> data gagal / dilewati
                    {commitResult.skippedInvalidCount > 0 ? ` (${commitResult.skippedInvalidCount} tidak lolos validasi)` : ''}.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {commitResult.errorReport.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportErrorWorkbook(commitResult.errorReport, 'laporan-error-import-alumni.xlsx')}
                    className="px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-300 hover:bg-rose-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh Laporan Error
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Impor File Lain
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2540] hover:bg-[#19385f] rounded-lg cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </div>

            {commitResult.errorReport.length > 0 && (
              <div className="border border-rose-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-bold text-rose-800">
                  Laporan Kesalahan ({commitResult.errorReport.length} Baris)
                </div>
                <div className="max-h-[260px] overflow-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Baris</th>
                        <th className="px-3 py-2 font-semibold">Tahap</th>
                        <th className="px-3 py-2 font-semibold">NIS/NISN</th>
                        <th className="px-3 py-2 font-semibold">Nama Lengkap</th>
                        <th className="px-3 py-2 font-semibold">Penyebab</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100">
                      {commitResult.errorReport.map((er, i) => (
                        <tr key={`${er.rowNum}-${i}`} className="bg-white">
                          <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">#{er.rowNum}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">{er.stage}</td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{er.nis_nisn || '-'}</td>
                          <td className="px-3 py-2 font-medium text-[#0F2540]">{er.full_name || '-'}</td>
                          <td className="px-3 py-2 text-rose-700">{er.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

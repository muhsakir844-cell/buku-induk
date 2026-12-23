import React, { useEffect, useState } from 'react';
import { Printer, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiFetch } from '../../lib/api';
import { DEFAULT_LOGO, formatDateID } from '../../lib/format';
import type { AcademicYear, Rombel, SchoolProfile } from '../../types';
import { useToast } from '../ui/ToastProvider';

const REPORT_TYPES = [
  { id: 'buku-induk', label: 'Buku Induk Siswa' },
  { id: 'semua-siswa', label: 'Data Seluruh Siswa' },
  { id: 'per-rombel', label: 'Data Siswa per Rombel' },
  { id: 'jenis-kelamin', label: 'Berdasarkan Jenis Kelamin' },
  { id: 'agama', label: 'Berdasarkan Agama' },
  { id: 'tahun-masuk', label: 'Berdasarkan Tahun Masuk' },
  { id: 'aktif', label: 'Data Siswa Aktif' },
  { id: 'pindahan-masuk', label: 'Siswa Pindahan Masuk' },
  { id: 'pindahan-keluar', label: 'Siswa Pindahan Keluar' },
  { id: 'lulus', label: 'Data Siswa Lulus' },
  { id: 'alumni', label: 'Data Alumni' },
  { id: 'absensi', label: 'Rekap Absensi' },
  { id: 'orang-tua', label: 'Data Orang Tua / Wali' },
  { id: 'statistik', label: 'Statistik Siswa' },
];

interface ReportResponse {
  title: string;
  school: SchoolProfile;
  activeYear: AcademicYear | null;
  rows: Record<string, unknown>[];
  generatedAt: string;
}

export function ReportsModule() {
  const { notify } = useToast();
  const [selectedType, setSelectedType] = useState('buku-induk');
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [rombelId, setRombelId] = useState('');
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ rombels: Rombel[] }>('/api/meta/classes-rombels').then((res) => setRombels(res.rombels));
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = rombelId && selectedType === 'per-rombel' ? `?rombel_id=${rombelId}` : '';
    apiFetch<ReportResponse>(`/api/reports/${selectedType}${params}`)
      .then(setReport)
      .catch((err) => notify('error', 'Gagal Memuat Laporan', err instanceof Error ? err.message : ''))
      .finally(() => setLoading(false));
  }, [selectedType, rombelId]);

  const handleExportExcel = () => {
    if (!report || !report.rows.length) {
      notify('warning', 'Tidak Ada Data', 'Laporan kosong tidak dapat diekspor.');
      return;
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(report.rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
    XLSX.writeFile(wb, `laporan-${selectedType}-${new Date().toISOString().slice(0, 10)}.xlsx`);
    notify('success', 'Export Excel Berhasil', `${report.title} telah diunduh.`);
  };

  const columns = report?.rows?.[0] ? Object.keys(report.rows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Cetak Laporan Administrasi</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            14 format laporan resmi dengan kop surat lembaga, pratinjau cetak, PDF, dan export Excel.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Cetak / PDF
          </button>
        </div>
      </div>

      {/* Report Selector */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[240px]">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Laporan</label>
          <select value={selectedType} onChange={(e) => setSelectedType(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            {REPORT_TYPES.map((rt) => <option key={rt.id} value={rt.id}>{rt.label}</option>)}
          </select>
        </div>
        {selectedType === 'per-rombel' && (
          <div className="min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Filter Rombel</label>
            <select value={rombelId} onChange={(e) => setRombelId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">Semua Rombel</option>
              {rombels.map((r) => <option key={r.id} value={r.id}>{r.rombel_name}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Formal Printable Preview Document */}
      <div className="print-surface bg-white border border-slate-200 rounded-xl p-6 sm:p-10 space-y-6">
        {loading || !report ? (
          <div className="py-12 text-center text-sm text-slate-500">Menyiapkan laporan...</div>
        ) : (
          <>
            {/* Official Letterhead */}
            <div className="flex items-center gap-4 border-b-2 border-[#0F2540] pb-4">
              <img src={report.school?.logo_url || DEFAULT_LOGO} alt="Logo" className="w-16 h-16 object-contain shrink-0" />
              <div className="flex-1 text-center">
                {report.school?.letterhead_text?.split('\n').map((line, i) => (
                  <p key={i} className="text-[11px] font-medium tracking-wide text-slate-700">{line}</p>
                ))}
                <h2 className="text-xl font-bold text-[#0F2540] mt-0.5">{report.school?.name}</h2>
                <p className="text-[11px] text-slate-600">
                  {report.school?.address}, {report.school?.district}, {report.school?.city} · NPSN {report.school?.npsn} · Telp {report.school?.phone}
                </p>
              </div>
              <div className="w-16 hidden sm:block" />
            </div>

            {/* Report Title */}
            <div className="text-center">
              <h3 className="text-base font-bold text-[#0F2540] uppercase tracking-wide">{report.title}</h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Tahun Ajaran {report.activeYear?.year_name || '-'} · Dicetak pada {formatDateID(report.generatedAt)}
              </p>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead className="bg-slate-100">
                  <tr>
                    {columns.map((col) => (
                      <th key={col} className="border border-slate-300 px-3 py-2 text-left font-bold text-[#0F2540]">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.length === 0 ? (
                    <tr><td colSpan={Math.max(1, columns.length)} className="border border-slate-300 px-3 py-8 text-center text-slate-500">Tidak ada data untuk laporan ini.</td></tr>
                  ) : (
                    report.rows.map((row, idx) => (
                      <tr key={idx}>
                        {columns.map((col) => (
                          <td key={col} className="border border-slate-300 px-3 py-1.5 tabular-nums text-slate-800">
                            {String(row[col] ?? '-')}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Signature block */}
            <div className="flex justify-end pt-8">
              <div className="text-center text-xs w-64">
                <p>{report.school?.city}, {formatDateID(report.generatedAt)}</p>
                <p className="mt-1">Mengetahui, Kepala {report.school?.name}</p>
                <div className="h-16" />
                <p className="font-bold underline text-[#0F2540]">{report.school?.principal_name}</p>
                <p className="font-mono text-slate-600">NIP. {report.school?.principal_nip}</p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

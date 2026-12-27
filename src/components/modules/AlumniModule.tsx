import React, { useEffect, useState } from 'react';
import {
  Search,
  Download,
  Printer,
  Pencil,
  X,
  FileSpreadsheet,
  Upload,
  Users,
  ClipboardList,
  Eye,
  RotateCcw,
  History,
  FileText,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import {
  DEFAULT_FEMALE_PHOTO,
  DEFAULT_LOGO,
  DEFAULT_MALE_PHOTO,
  formatBytes,
  formatDateID,
  statusColorText,
} from '../../lib/format';
import type {
  AlumniRecord,
  SchoolProfile,
  StudentFull,
  StudentGraduation,
  StudentStatusHistory,
} from '../../types';
import { useToast } from '../ui/ToastProvider';
import { AlumniImportPanel } from './AlumniImportPanel';
import { AlumniTracerStudy } from './AlumniTracerStudy';

interface AlumniDetailPayload {
  alumni: AlumniRecord;
  student: StudentFull | null;
  attendanceSummary: { hadir: number; sakit: number; izin: number; alpa: number; total: number };
  graduation: StudentGraduation | null;
  statusHistory: StudentStatusHistory[];
}

interface AlumniModuleProps {
  school?: SchoolProfile | null;
}

export function AlumniModule({ school }: AlumniModuleProps) {
  const { notify, confirm } = useToast();
  const [activeTab, setActiveTab] = useState<'database' | 'tracer'>('database');
  const [rows, setRows] = useState<AlumniRecord[]>([]);
  const [allYears, setAllYears] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [editing, setEditing] = useState<AlumniRecord | null>(null);
  const [showImport, setShowImport] = useState(false);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<AlumniDetailPayload | null>(null);

  const load = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (year) params.set('year', year);
    const res = await apiFetch<AlumniRecord[]>(`/api/alumni?${params.toString()}`);
    setRows(res);
    if (!q.trim() && !year) {
      setAllYears(Array.from(new Set(res.map((r) => r.graduation_year))).sort((a, b) => b - a));
    } else {
      setAllYears((prev) => {
        const merged = new Set([...prev, ...res.map((r) => r.graduation_year)]);
        return Array.from(merged).sort((a, b) => b - a);
      });
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      load().catch(() => undefined);
    }, 150);
    return () => clearTimeout(t);
  }, [q, year]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/alumni/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify(editing),
      });
      notify('success', 'Data Alumni Diperbarui', `Informasi ${editing.full_name} berhasil disimpan.`);
      setEditing(null);
      load();
    } catch (err) {
      notify('error', 'Gagal Memperbarui', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const openDetail = async (a: AlumniRecord) => {
    setDetailLoading(true);
    setDetailData({
      alumni: a,
      student: null,
      attendanceSummary: { hadir: 0, sakit: 0, izin: 0, alpa: 0, total: 0 },
      graduation: null,
      statusHistory: [],
    });
    try {
      const data = await apiFetch<AlumniDetailPayload>(`/api/alumni/${a.id}/detail`);
      setDetailData(data);
    } catch (err) {
      notify('error', 'Gagal Memuat Detail', err instanceof Error ? err.message : 'Terjadi kesalahan.');
      setDetailData(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleRestore = async (a: AlumniRecord) => {
    if (!a.student_id || a.student_id <= 0) {
      notify('warning', 'Tidak Dapat Dikembalikan', 'Data alumni hasil impor Excel lama tidak terhubung ke buku induk siswa aktif.');
      return;
    }
    const ok = await confirm({
      title: 'Kembalikan Alumni ke Siswa Aktif?',
      message: `Status ${a.full_name} akan dikembalikan menjadi Aktif dan dikeluarkan dari daftar Data Alumni. Riwayat kelulusan dan perubahan status tetap tersimpan sebagai arsip.`,
      confirmLabel: 'Kembalikan ke Aktif',
    });
    if (!ok) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/alumni/${a.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Pengembalian status alumni menjadi Aktif',
          notes: 'Dikembalikan oleh admin melalui menu Data Alumni.',
        }),
      });
      notify('success', 'Status Dipulihkan', res.message || `${a.full_name} kembali berstatus Aktif.`);
      setDetailData(null);
      load();
    } catch (err) {
      notify('error', 'Gagal Mengembalikan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const uniqueYears = allYears.length > 0 ? allYears : Array.from(new Set(rows.map((r) => r.graduation_year))).sort((a, b) => b - a);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">
            {activeTab === 'database' ? 'Database Alumni' : 'Tracer Study Alumni'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {activeTab === 'database'
              ? 'Arsip peserta didik yang telah lulus beserta nomor ijazah, SKL, kontak, dan kelanjutan pendidikan.'
              : 'Penelusuran lulusan untuk memantau kelanjutan studi, pekerjaan, wirausaha, dan umpan balik alumni.'}
          </p>
        </div>
        {activeTab === 'database' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                apiDownload('/api/alumni/import/template', 'template-import-alumni.xlsx')
                  .then(() => notify('success', 'Template Diunduh', 'Template Excel 12 kolom data alumni siap diisi.'))
                  .catch((err) => notify('error', 'Gagal Mengunduh', err instanceof Error ? err.message : 'Terjadi kesalahan.'))
              }
              className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" /> Download Template
            </button>
            <button
              type="button"
              onClick={() => setShowImport((prev) => !prev)}
              className={`px-3.5 py-2 text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer ${
                showImport
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Upload className="w-4 h-4" /> Import Excel
            </button>
            <button
              type="button"
              onClick={() => apiDownload('/api/alumni/export', 'data-alumni.xlsx').then(() => notify('success', 'Export Berhasil', 'Data alumni telah diunduh.'))}
              className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Excel
            </button>
            <button type="button" onClick={() => window.print()} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
              <Printer className="w-4 h-4" /> Cetak Daftar
            </button>
          </div>
        )}
      </div>

      {/* Tab Navigation */}
      <div className="no-print border-b border-slate-200 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('database')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px inline-flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'database'
              ? 'border-[#0F2540] text-[#0F2540]'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Users className="w-4 h-4" /> Database Alumni
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tracer')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px inline-flex items-center gap-2 transition cursor-pointer ${
            activeTab === 'tracer'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <ClipboardList className="w-4 h-4" /> Tracer Study Alumni
        </button>
      </div>

      {activeTab === 'tracer' ? (
        <AlumniTracerStudy
          school={school}
          onAlumniUpdated={() => {
            load().catch(() => undefined);
          }}
        />
      ) : (
      <>
      {showImport && (
        <AlumniImportPanel
          onClose={() => setShowImport(false)}
          onImported={() => {
            load().catch(() => undefined);
          }}
        />
      )}

      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, NIS/NISN, NIK, orang tua, atau nomor ijazah..." className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <select value={year} onChange={(e) => setYear(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          <option value="">Semua Tahun Lulus</option>
          {uniqueYears.map((y) => <option key={y} value={y}>Lulusan {y}</option>)}
        </select>
      </div>

      <div className={`${detailData ? 'no-print' : 'print-surface'} bg-white border border-slate-200 rounded-xl overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">NIS / NISN</th>
                <th className="px-4 py-3 font-semibold">Nama Alumni</th>
                <th className="px-4 py-3 font-semibold">Tahun / Rombel</th>
                <th className="px-4 py-3 font-semibold">Ijazah / SKL</th>
                <th className="px-4 py-3 font-semibold">Kontak & Aktivitas</th>
                <th className="no-print px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500 text-sm">Belum ada data alumni tercatat.</td></tr>
              ) : (
                rows.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      <div>{[a.nis, a.nisn].filter(Boolean).join(' / ') || '-'}</div>
                      {a.nik && <div className="text-[11px] text-slate-500">NIK: {a.nik}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openDetail(a)}
                        className="font-semibold text-[#0F2540] hover:text-emerald-700 text-left cursor-pointer"
                      >
                        {a.full_name}
                      </button>
                      {(a.parent_name || a.address) && (
                        <p className="text-[11px] text-slate-500">
                          {a.parent_name ? `Ortu: ${a.parent_name}` : ''}
                          {a.parent_name && a.address ? ' · ' : ''}
                          {a.address || ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div>
                        <span className="font-mono font-semibold tabular-nums">{a.graduation_year}</span> · {a.last_rombel_name || '-'}
                      </div>
                      {(a.academic_year || a.entry_year) && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          {a.entry_year ? `Masuk ${a.entry_year}` : ''}
                          {a.entry_year && a.academic_year ? ' · ' : ''}
                          {a.academic_year ? `TA ${a.academic_year}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      <div>{a.certificate_no || '-'}</div>
                      <div className="text-[11px] text-slate-500">{a.skl_no || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-emerald-700">{a.current_activity || '-'}</div>
                      <div className="text-slate-500 font-mono">{a.phone || '-'}</div>
                    </td>
                    <td className="no-print px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(a)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer"
                          title="Lihat Detail Lengkap"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(a)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer"
                          title="Edit Data Alumni"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {a.student_id > 0 && (
                          <button
                            type="button"
                            onClick={() => handleRestore(a)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                            title="Kembalikan ke Siswa Aktif"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0F2540]">Perbarui Data Alumni</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                {editing.full_name} ({[editing.nis, editing.nisn].filter(Boolean).join(' / ') || '-'})
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIK</label>
                  <input value={editing.nik || ''} onChange={(e) => setEditing({ ...editing, nik: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Orang Tua</label>
                  <input value={editing.parent_name || ''} onChange={(e) => setEditing({ ...editing, parent_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                  <input value={editing.birth_place || ''} onChange={(e) => setEditing({ ...editing, birth_place: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                  <input type="date" value={editing.birth_date || ''} onChange={(e) => setEditing({ ...editing, birth_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Masuk</label>
                  <input type="number" value={editing.entry_year ?? ''} onChange={(e) => setEditing({ ...editing, entry_year: e.target.value ? Number(e.target.value) : null })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
                  <input value={editing.academic_year || ''} onChange={(e) => setEditing({ ...editing, academic_year: e.target.value })} placeholder="2024/2025" className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Ijazah</label>
                  <input value={editing.certificate_no} onChange={(e) => setEditing({ ...editing, certificate_no: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor SKL</label>
                  <input value={editing.skl_no} onChange={(e) => setEditing({ ...editing, skl_no: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP Alumni</label>
                  <input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Aktivitas / Sekolah Lanjutan</label>
                <input value={editing.current_activity} onChange={(e) => setEditing({ ...editing, current_activity: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Domisili</label>
                <textarea rows={2} value={editing.address} onChange={(e) => setEditing({ ...editing, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg cursor-pointer">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {detailData && (
        <div className="fixed inset-0 z-[100] bg-slate-950/55 flex items-center justify-center p-2 sm:p-4 print:static print:bg-transparent print:p-0 print:block">
          <div className="print-surface bg-white border border-slate-200 rounded-xl shadow-2xl max-w-5xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-8 space-y-7 print:max-w-none print:max-h-none print:shadow-none print:border-0 print:overflow-visible">
            {/* Printable Letterhead */}
            <div className="hidden print:flex items-center gap-4 border-b-2 border-[#0F2540] pb-4">
              <img src={school?.logo_url || DEFAULT_LOGO} alt="Logo" className="w-16 h-16 object-contain" />
              <div className="text-center flex-1">
                <p className="text-xs uppercase tracking-wider">{school?.letterhead_text?.split('\n')[0] || ''}</p>
                <p className="text-lg font-bold text-[#0F2540]">{school?.name}</p>
                <p className="text-xs text-slate-600">
                  {school?.address}, {school?.district}, {school?.city} · NPSN: {school?.npsn}
                </p>
                <p className="text-xs font-bold text-[#0F2540] mt-1 tracking-wide">BIODATA LENGKAP ALUMNI (BUKU INDUK)</p>
              </div>
            </div>

            {/* Header Profile */}
            <div className="flex flex-col sm:flex-row items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="flex flex-col sm:flex-row items-start gap-5 min-w-0 flex-1">
                <img
                  src={
                    detailData.student?.photo_url ||
                    ((detailData.student?.gender || detailData.alumni.gender) === 'P'
                      ? DEFAULT_FEMALE_PHOTO
                      : DEFAULT_MALE_PHOTO)
                  }
                  alt={detailData.alumni.full_name}
                  referrerPolicy="no-referrer"
                  className="w-24 h-32 object-cover rounded-lg border border-slate-200 bg-slate-100 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className={statusColorText(detailData.student?.status || 'Lulus')}>
                      {detailData.student?.status || 'Lulus'}
                    </span>
                    <span>·</span>
                    <span>Lulusan {detailData.alumni.graduation_year}</span>
                    <span>·</span>
                    <span>Rombel Terakhir {detailData.alumni.last_rombel_name || detailData.student?.rombel_name || '-'}</span>
                    {(detailData.alumni.academic_year || detailData.student?.academic_year_name) && (
                      <>
                        <span>·</span>
                        <span>TA {detailData.alumni.academic_year || detailData.student?.academic_year_name}</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-2xl font-bold text-[#0F2540] mt-1">{detailData.alumni.full_name}</h2>
                  <p className="text-sm font-mono tabular-nums text-slate-600 mt-0.5">
                    NIS {detailData.student?.nis || detailData.alumni.nis || '-'} · NISN{' '}
                    {detailData.student?.nisn || detailData.alumni.nisn || '-'} · NIK{' '}
                    {detailData.student?.nik || detailData.alumni.nik || '-'}
                  </p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">Jenis Kelamin</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {(detailData.student?.gender || detailData.alumni.gender) === 'L' ? 'Laki-laki' : 'Perempuan'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Tempat, Tgl Lahir</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {detailData.student?.birth_place || detailData.alumni.birth_place || '-'},{' '}
                        {formatDateID(detailData.student?.birth_date || detailData.alumni.birth_date || '')}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Agama</p>
                      <p className="font-semibold text-slate-900 mt-0.5">{detailData.student?.religion || '-'}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Tahun Masuk / Lulus</p>
                      <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                        {detailData.student?.entry_year || detailData.alumni.entry_year || '-'} / {detailData.alumni.graduation_year}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="no-print text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <p className="text-sm text-slate-500 py-8 text-center">Memuat detail lengkap alumni...</p>
            ) : (
              <div className="space-y-7 text-xs">
                {!detailData.student && (
                  <div className="no-print rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                    Data alumni ini berasal dari impor Excel dan tidak terhubung ke arsip Buku Induk siswa aktif, sehingga hanya menampilkan kolom yang tersedia dari hasil impor.
                  </div>
                )}

                {/* A. Identitas & Administrasi + B. Riwayat Pendidikan & Alamat */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                      A. Identitas &amp; Administrasi Lengkap
                    </h3>
                    <dl className="grid grid-cols-5 gap-y-2 gap-x-2">
                      <dt className="col-span-2 text-slate-500">Nama Panggilan</dt>
                      <dd className="col-span-3 font-medium">{detailData.student?.nickname || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">Kewarganegaraan</dt>
                      <dd className="col-span-3 font-medium">{detailData.student?.nationality || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">Anak ke / Bersaudara</dt>
                      <dd className="col-span-3 font-medium tabular-nums">
                        {detailData.student
                          ? `${detailData.student.child_order} dari ${detailData.student.siblings_count}`
                          : '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">Bahasa Sehari-hari</dt>
                      <dd className="col-span-3 font-medium">{detailData.student?.daily_language || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">Nomor HP / Email</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.phone || detailData.alumni.phone || '-'} /{' '}
                        {detailData.student?.email || detailData.alumni.email || '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">NIK Siswa</dt>
                      <dd className="col-span-3 font-mono tabular-nums">
                        {detailData.student?.nik || detailData.alumni.nik || '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">No. Kartu Keluarga</dt>
                      <dd className="col-span-3 font-mono tabular-nums">{detailData.student?.kk_number || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">No. Akta Lahir</dt>
                      <dd className="col-span-3 font-mono tabular-nums">
                        {detailData.student?.birth_certificate_no || '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">KIP / PKH / KKS</dt>
                      <dd className="col-span-3 font-mono">
                        {detailData.student
                          ? [
                              detailData.student.kip_number,
                              detailData.student.pkh_number,
                              detailData.student.kks_number,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '-'
                          : '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">No. BPJS / KIS</dt>
                      <dd className="col-span-3 font-mono tabular-nums">{detailData.student?.bpjs_number || '-'}</dd>
                    </dl>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                      B. Riwayat Pendidikan &amp; Alamat Lengkap
                    </h3>
                    <dl className="grid grid-cols-5 gap-y-2 gap-x-2">
                      <dt className="col-span-2 text-slate-500">Asal Sekolah</dt>
                      <dd className="col-span-3 font-medium">{detailData.student?.previous_school || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">No. Ijazah Asal</dt>
                      <dd className="col-span-3 font-mono">{detailData.student?.previous_certificate_no || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">NIS Sekolah Asal</dt>
                      <dd className="col-span-3 font-mono">{detailData.student?.previous_school_nis || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">Tanggal Masuk</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.entry_date ? formatDateID(detailData.student.entry_date) : '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">Diterima di Kelas</dt>
                      <dd className="col-span-3 font-medium">{detailData.student?.accepted_class || '-'}</dd>
                      <dt className="col-span-2 text-slate-500">Alamat Lengkap</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.address?.full_address || detailData.alumni.address || '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">RT/RW, Desa</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.address
                          ? `${detailData.student.address.rt_rw || '-'}, ${detailData.student.address.village || '-'}`
                          : '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">Kec / Kab / Prov</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.address
                          ? [
                              detailData.student.address.district,
                              detailData.student.address.city,
                              detailData.student.address.province,
                              detailData.student.address.postal_code,
                            ]
                              .filter(Boolean)
                              .join(', ') || '-'
                          : '-'}
                      </dd>
                      <dt className="col-span-2 text-slate-500">Jarak / Transportasi</dt>
                      <dd className="col-span-3 font-medium">
                        {detailData.student?.address
                          ? `${detailData.student.address.distance_to_school || '-'} · ${detailData.student.address.transportation || '-'}`
                          : '-'}
                      </dd>
                    </dl>
                  </div>
                </div>

                {/* C. Data Keluarga Lengkap */}
                <div>
                  <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                    C. Data Keluarga (Orang Tua / Wali)
                  </h3>
                  {detailData.student?.family ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                      <div>
                        <p className="font-semibold text-slate-900 mb-1.5">Ayah Kandung</p>
                        <p className="text-slate-700 font-medium">{detailData.student.family.father_name || '-'}</p>
                        <p className="font-mono text-slate-500 mt-0.5">
                          NIK: {detailData.student.family.father_nik || '-'}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {detailData.student.family.father_education || '-'} ·{' '}
                          {detailData.student.family.father_occupation || '-'}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {detailData.student.family.father_income || '-'}
                        </p>
                        <p className="font-mono text-slate-600 mt-0.5">
                          HP: {detailData.student.family.father_phone || '-'}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 mb-1.5">Ibu Kandung</p>
                        <p className="text-slate-700 font-medium">{detailData.student.family.mother_name || '-'}</p>
                        <p className="font-mono text-slate-500 mt-0.5">
                          NIK: {detailData.student.family.mother_nik || '-'}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {detailData.student.family.mother_education || '-'} ·{' '}
                          {detailData.student.family.mother_occupation || '-'}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {detailData.student.family.mother_income || '-'}
                        </p>
                        <p className="font-mono text-slate-600 mt-0.5">
                          HP: {detailData.student.family.mother_phone || '-'}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 mb-1.5">Wali Murid</p>
                        <p className="text-slate-700 font-medium">
                          {detailData.student.family.guardian_name || 'Tidak ada'}
                        </p>
                        {detailData.student.family.guardian_name && (
                          <>
                            <p className="text-slate-600 mt-0.5">
                              Hubungan: {detailData.student.family.guardian_relation || '-'}
                            </p>
                            <p className="font-mono text-slate-600 mt-0.5">
                              HP: {detailData.student.family.guardian_phone || '-'}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-700">
                      Orang Tua / Wali: <span className="font-semibold">{detailData.alumni.parent_name || '-'}</span>
                    </p>
                  )}
                </div>

                {/* D. Informasi Kelulusan & Alumni */}
                <div>
                  <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                    D. Informasi Kelulusan &amp; Status Alumni
                  </h3>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <dt className="text-slate-500">Tahun Masuk / Lulus</dt>
                      <dd className="font-mono font-semibold text-[#0F2540] mt-0.5">
                        {detailData.alumni.entry_year || detailData.student?.entry_year || '-'} /{' '}
                        {detailData.alumni.graduation_year}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Tanggal Lulus</dt>
                      <dd className="font-mono font-medium mt-0.5">
                        {formatDateID(detailData.alumni.graduation_date || detailData.graduation?.graduation_date || '')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Tahun Pelajaran</dt>
                      <dd className="font-mono font-medium mt-0.5">{detailData.alumni.academic_year || '-'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Rombel Terakhir</dt>
                      <dd className="font-semibold text-[#0F2540] mt-0.5">
                        {detailData.alumni.last_rombel_name || detailData.student?.rombel_name || '-'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Nomor Ijazah</dt>
                      <dd className="font-mono mt-0.5">
                        {detailData.alumni.certificate_no || detailData.graduation?.certificate_no || '-'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Nomor SKL</dt>
                      <dd className="font-mono mt-0.5">
                        {detailData.alumni.skl_no || detailData.graduation?.skl_no || '-'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Keterangan Kelulusan</dt>
                      <dd className="font-medium mt-0.5">
                        {detailData.alumni.graduation_notes || detailData.graduation?.notes || '-'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Aktivitas / Studi Lanjutan</dt>
                      <dd className="font-medium text-emerald-700 mt-0.5">
                        {detailData.alumni.current_activity || '-'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* E. Ringkasan Riwayat Kehadiran */}
                {detailData.student && (
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                      E. Ringkasan Riwayat Kehadiran
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                      {[
                        { label: 'Hadir', value: detailData.attendanceSummary.hadir, cls: 'bg-emerald-50 text-emerald-800' },
                        { label: 'Sakit', value: detailData.attendanceSummary.sakit, cls: 'bg-sky-50 text-sky-800' },
                        { label: 'Izin', value: detailData.attendanceSummary.izin, cls: 'bg-amber-50 text-amber-800' },
                        { label: 'Alpa', value: detailData.attendanceSummary.alpa, cls: 'bg-rose-50 text-rose-800' },
                        { label: 'Total Catatan', value: detailData.attendanceSummary.total, cls: 'bg-slate-100 text-slate-800' },
                      ].map((box) => (
                        <div key={box.label} className={`rounded-lg p-2.5 ${box.cls}`}>
                          <p className="text-lg font-bold font-mono tabular-nums">{box.value}</p>
                          <p className="text-[11px] font-medium">{box.label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* F. Riwayat Kelas & Rombongan Belajar */}
                {detailData.student && detailData.student.rombel_history.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                      F. Riwayat Kelas &amp; Rombongan Belajar
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="py-2 pr-4 font-semibold">Tahun Ajaran</th>
                            <th className="py-2 pr-4 font-semibold">Rombel</th>
                            <th className="py-2 pr-4 font-semibold">Peristiwa</th>
                            <th className="py-2 pr-4 font-semibold">Catatan</th>
                            <th className="py-2 font-semibold">Tanggal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {detailData.student.rombel_history.map((h) => (
                            <tr key={h.id}>
                              <td className="py-2 pr-4 font-mono tabular-nums">{h.academic_year_name || '-'}</td>
                              <td className="py-2 pr-4 font-semibold text-[#0F2540]">{h.rombel_name}</td>
                              <td className="py-2 pr-4">{h.action_type}</td>
                              <td className="py-2 pr-4 text-slate-600">{h.notes || '-'}</td>
                              <td className="py-2 font-mono tabular-nums text-slate-500">
                                {formatDateID(h.recorded_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* G. Dokumen Pendukung */}
                {detailData.student && (
                  <div className="no-print">
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">
                      G. Dokumen Pendukung
                    </h3>
                    {detailData.student.documents.length === 0 ? (
                      <p className="text-slate-500 py-2">Belum ada dokumen pendukung yang tersimpan.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {detailData.student.documents.map((doc) => (
                          <div key={doc.id} className="py-2 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <a
                                  href={doc.file_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-semibold text-[#0F2540] hover:underline truncate block"
                                >
                                  {doc.doc_name}
                                </a>
                                <p className="text-[11px] text-slate-500">
                                  {doc.doc_type} · {formatBytes(doc.file_size)} · {formatDateID(doc.uploaded_at)}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* H. Riwayat Perubahan Status */}
                {detailData.statusHistory.length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-slate-500" />
                      <span>H. Riwayat Perubahan Status</span>
                    </h3>
                    <div className="space-y-2">
                      {detailData.statusHistory.map((h) => (
                        <div key={h.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F2540]">
                              {h.from_status} → {h.to_status}
                            </span>
                            <span className="font-mono text-slate-500">{formatDateID(h.change_date)}</span>
                          </div>
                          {h.reason && <p className="text-slate-700 mt-0.5">{h.reason}</p>}
                          {h.notes && <p className="text-slate-500">{h.notes}</p>}
                          <p className="text-[11px] text-slate-400 mt-0.5">Dicatat oleh {h.recorded_by || '-'}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Print Signature Block */}
                <div className="hidden print:flex justify-end pt-10">
                  <div className="text-center text-xs w-64">
                    <p>
                      {school?.city}, {formatDateID(new Date().toISOString())}
                    </p>
                    <p className="mt-1">Kepala {school?.name},</p>
                    <div className="h-16" />
                    <p className="font-bold underline">{school?.principal_name}</p>
                    <p className="font-mono">NIP. {school?.principal_nip}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="no-print flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] hover:bg-[#173358] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Cetak Biodata
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailData.alumni;
                  setDetailData(null);
                  setEditing(target);
                }}
                className="px-4 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-4 h-4" /> Edit Alumni
              </button>
              {detailData.alumni.student_id > 0 && (
                <button
                  type="button"
                  onClick={() => handleRestore(detailData.alumni)}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Kembalikan ke Aktif
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="px-4 py-2 text-sm bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
}

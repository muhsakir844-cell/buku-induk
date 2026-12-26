import React, { useEffect, useState } from 'react';
import { Search, Download, Printer, Pencil, X, FileSpreadsheet, Upload, Users, ClipboardList } from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import type { AlumniRecord, SchoolProfile } from '../../types';
import { useToast } from '../ui/ToastProvider';
import { AlumniImportPanel } from './AlumniImportPanel';
import { AlumniTracerStudy } from './AlumniTracerStudy';

interface AlumniModuleProps {
  school?: SchoolProfile | null;
}

export function AlumniModule({ school }: AlumniModuleProps) {
  const { notify } = useToast();
  const [activeTab, setActiveTab] = useState<'database' | 'tracer'>('database');
  const [rows, setRows] = useState<AlumniRecord[]>([]);
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [editing, setEditing] = useState<AlumniRecord | null>(null);
  const [showImport, setShowImport] = useState(false);

  const load = async () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (year) params.set('year', year);
    const res = await apiFetch<AlumniRecord[]>(`/api/alumni?${params.toString()}`);
    setRows(res);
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

  const uniqueYears = Array.from(new Set(rows.map((r) => r.graduation_year))).sort((a, b) => b - a);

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

      <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">NIS / NISN</th>
                <th className="px-4 py-3 font-semibold">Nama Alumni</th>
                <th className="px-4 py-3 font-semibold">Tahun / Rombel</th>
                <th className="px-4 py-3 font-semibold">Ijazah / SKL</th>
                <th className="px-4 py-3 font-semibold">Kontak & Aktivitas</th>
                <th className="no-print px-4 py-3 font-semibold text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500 text-sm">Belum ada data alumni tercatat.</td></tr>
              ) : (
                rows.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      <div>{[a.nis, a.nisn].filter(Boolean).join(' / ') || '-'}</div>
                      {a.nik && <div className="text-[11px] text-slate-500">NIK: {a.nik}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F2540]">{a.full_name}</p>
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
                    <td className="no-print px-4 py-3 text-right">
                      <button type="button" onClick={() => setEditing(a)} className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer">
                        <Pencil className="w-4 h-4" />
                      </button>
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
      </>
      )}
    </div>
  );
}

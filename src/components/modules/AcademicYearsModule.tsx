import React, { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Archive, Trash2, CalendarRange } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateID } from '../../lib/format';
import type { AcademicYear, Semester } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface YearRow extends AcademicYear {
  semesters: Semester[];
  rombel_count: number;
  student_count: number;
  history_count: number;
}

export function AcademicYearsModule({ onYearChanged }: { onYearChanged: () => void }) {
  const { notify, confirm } = useToast();
  const [years, setYears] = useState<YearRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [yearName, setYearName] = useState('2026/2027');
  const [startDate, setStartDate] = useState('2026-07-13');
  const [endDate, setEndDate] = useState('2027-06-19');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<YearRow[]>('/api/academic-years');
      setYears(res);
    } catch (err) {
      notify('error', 'Gagal Memuat Data', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/academic-years', {
        method: 'POST',
        body: JSON.stringify({ year_name: yearName, start_date: startDate, end_date: endDate }),
      });
      notify('success', 'Tahun Ajaran Ditambahkan', `Tahun ajaran ${yearName} beserta semester Ganjil & Genap telah dibuat.`);
      setShowAdd(false);
      load();
    } catch (err) {
      notify('error', 'Gagal Menambahkan', err instanceof Error ? err.message : 'Periksa input Anda.');
    }
  };

  const handleActivate = async (y: YearRow, semester: 'Ganjil' | 'Genap') => {
    const ok = await confirm({
      title: 'Aktifkan Tahun Ajaran?',
      message: `Jadikan ${y.year_name} semester ${semester} sebagai periode aktif? Riwayat data tahun ajaran sebelumnya tetap tersimpan aman.`,
      confirmLabel: 'Aktifkan',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic-years/${y.id}/activate`, {
        method: 'POST',
        body: JSON.stringify({ semester }),
      });
      notify('success', 'Periode Diaktifkan', `TA ${y.year_name} (${semester}) kini aktif.`);
      load();
      onYearChanged();
    } catch (err) {
      notify('error', 'Gagal Mengaktifkan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleArchiveToggle = async (y: YearRow) => {
    try {
      await apiFetch(`/api/academic-years/${y.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_archived: !y.is_archived }),
      });
      notify('success', y.is_archived ? 'Arsip Dibuka' : 'Tahun Ajaran Diarsipkan', `Status ${y.year_name} diperbarui.`);
      load();
    } catch (err) {
      notify('error', 'Gagal Memperbarui', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleDelete = async (y: YearRow) => {
    const ok = await confirm({
      title: 'Hapus Tahun Ajaran?',
      message: `Tahun ajaran ${y.year_name} akan dihapus. Operasi hanya diizinkan jika belum digunakan rombel atau riwayat siswa.`,
      confirmLabel: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/academic-years/${y.id}`, { method: 'DELETE' });
      notify('success', 'Tahun Ajaran Dihapus', `${y.year_name} telah dihapus.`);
      load();
    } catch (err) {
      notify('error', 'Tidak Dapat Dihapus', err instanceof Error ? err.message : 'Tahun ajaran sudah digunakan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Manajemen Tahun Ajaran</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Atur tahun ajaran aktif, semester Ganjil/Genap, dan arsip riwayat rombel antar periode.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Tahun Ajaran</span>
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
            <input
              type="text"
              required
              value={yearName}
              onChange={(e) => setYearName(e.target.value)}
              placeholder="2026/2027"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Berakhir</label>
            <input
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] hover:bg-[#173358] rounded-lg cursor-pointer">
              Simpan
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
              Batal
            </button>
          </div>
        </form>
      )}

      <div className="space-y-4">
        {loading ? (
          <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
        ) : (
          years.map((y) => {
            const activeSem = y.semesters.find((s) => s.is_active);
            return (
              <div key={y.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-4">
                  <div className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${y.is_active ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                    <CalendarRange className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold font-mono tabular-nums text-[#0F2540]">{y.year_name}</h3>
                      {y.is_active && <span className="text-xs font-semibold text-emerald-700">· Aktif ({activeSem?.name || 'Ganjil'})</span>}
                      {y.is_archived && !y.is_active && <span className="text-xs font-medium text-slate-500">· Diarsipkan</span>}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Periode: {formatDateID(y.start_date)} s/d {formatDateID(y.end_date)} ·{' '}
                      <span className="font-mono tabular-nums">{y.rombel_count}</span> rombel ·{' '}
                      <span className="font-mono tabular-nums">{y.student_count}</span> siswa aktif ·{' '}
                      <span className="font-mono tabular-nums">{y.history_count}</span> riwayat penempatan
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleActivate(y, 'Ganjil')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      y.is_active && activeSem?.name === 'Ganjil'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {y.is_active && activeSem?.name === 'Ganjil' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      Semester Ganjil
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleActivate(y, 'Genap')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      y.is_active && activeSem?.name === 'Genap'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {y.is_active && activeSem?.name === 'Genap' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      Semester Genap
                    </span>
                  </button>
                  {!y.is_active && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleArchiveToggle(y)}
                        className="p-2 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer"
                        title={y.is_archived ? 'Buka Arsip' : 'Arsipkan'}
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(y)}
                        className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Hapus Tahun Ajaran"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

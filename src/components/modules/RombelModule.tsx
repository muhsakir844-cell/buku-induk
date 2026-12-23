import React, { useEffect, useState } from 'react';
import { Plus, Users, Printer, ArrowRightLeft, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { AcademicYear, Rombel, SchoolClass, StudentFull } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface RombelRow extends Rombel {
  class_name: string;
  academic_year_name: string;
  student_count: number;
  male_count: number;
  female_count: number;
}

export function RombelModule() {
  const { notify, confirm } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [rombels, setRombels] = useState<RombelRow[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);

  const [newClassLevel, setNewClassLevel] = useState('');
  const [showAddRombel, setShowAddRombel] = useState(false);
  const [rForm, setRForm] = useState({ rombel_name: '', class_id: '', academic_year_id: '', homeroom_teacher_name: '', capacity: 32, room_name: '' });

  // Inspect rombel members
  const [selectedRombel, setSelectedRombel] = useState<RombelRow | null>(null);
  const [members, setMembers] = useState<StudentFull[]>([]);
  const [moveTargetId, setMoveTargetId] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ classes: SchoolClass[]; rombels: RombelRow[]; academic_years: AcademicYear[] }>('/api/meta/classes-rombels');
      setClasses(res.classes);
      setRombels(res.rombels);
      setYears(res.academic_years);
      if (!rForm.class_id && res.classes[0]) {
        const activeYr = res.academic_years.find((y) => y.is_active) || res.academic_years[0];
        setRForm((p) => ({ ...p, class_id: String(res.classes[0].id), academic_year_id: activeYr ? String(activeYr.id) : '' }));
      }
    } catch (err) {
      notify('error', 'Gagal Memuat Rombel', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openMembers = async (r: RombelRow) => {
    setSelectedRombel(r);
    try {
      const res = await apiFetch<{ items: StudentFull[] }>(`/api/students?rombel_id=${r.id}&limit=100`);
      setMembers(res.items);
    } catch {
      setMembers([]);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassLevel.trim()) return;
    try {
      await apiFetch('/api/classes', {
        method: 'POST',
        body: JSON.stringify({ level_name: newClassLevel.trim() }),
      });
      notify('success', 'Tingkat Kelas Ditambahkan', `Kelas ${newClassLevel.trim()} berhasil dibuat.`);
      setNewClassLevel('');
      load();
    } catch (err) {
      notify('error', 'Gagal Menambah Kelas', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleAddRombel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/rombels', {
        method: 'POST',
        body: JSON.stringify({
          ...rForm,
          class_id: Number(rForm.class_id),
          academic_year_id: Number(rForm.academic_year_id),
          capacity: Number(rForm.capacity) || 32,
        }),
      });
      notify('success', 'Rombel Ditambahkan', `Rombel ${rForm.rombel_name} berhasil dibuat.`);
      setShowAddRombel(false);
      setRForm((p) => ({ ...p, rombel_name: '', homeroom_teacher_name: '', room_name: '' }));
      load();
    } catch (err) {
      notify('error', 'Gagal Menambah Rombel', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleDeleteRombel = async (r: RombelRow) => {
    const ok = await confirm({
      title: 'Hapus Rombel?',
      message: `Rombel ${r.rombel_name} akan dihapus permanen. Pastikan tidak ada siswa aktif di dalamnya.`,
      confirmLabel: 'Hapus',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/rombels/${r.id}`, { method: 'DELETE' });
      notify('success', 'Rombel Dihapus', `${r.rombel_name} telah dihapus.`);
      load();
    } catch (err) {
      notify('error', 'Tidak Dapat Dihapus', err instanceof Error ? err.message : 'Masih ada siswa aktif.');
    }
  };

  const handleMoveStudent = async (st: StudentFull) => {
    if (!moveTargetId) {
      notify('warning', 'Pilih Rombel Tujuan', 'Pilih rombel tujuan terlebih dahulu.');
      return;
    }
    try {
      await apiFetch('/api/rombels/move-student', {
        method: 'POST',
        body: JSON.stringify({ student_id: st.id, target_rombel_id: Number(moveTargetId), notes: 'Mutasi antarrombel' }),
      });
      notify('success', 'Siswa Dipindahkan', `${st.full_name} berhasil dipindahkan.`);
      if (selectedRombel) openMembers(selectedRombel);
      load();
    } catch (err) {
      notify('error', 'Gagal Memindahkan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Manajemen Kelas & Rombel</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Atur tingkat kelas, rombongan belajar, wali kelas, kapasitas, serta pemindahan siswa antarrombel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleAddClass} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newClassLevel}
              onChange={(e) => setNewClassLevel(e.target.value)}
              placeholder="Tingkat baru (mis. X)"
              className="w-40 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
            <button type="submit" className="px-3 py-2 text-sm font-semibold text-[#0F2540] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
              + Kelas
            </button>
          </form>
          <button
            type="button"
            onClick={() => setShowAddRombel(true)}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Rombel</span>
          </button>
        </div>
      </div>

      {/* Add Rombel Form */}
      {showAddRombel && (
        <form onSubmit={handleAddRombel} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat Kelas</label>
            <select value={rForm.class_id} onChange={(e) => setRForm({ ...rForm, class_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.level_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Ajaran</label>
            <select value={rForm.academic_year_id} onChange={(e) => setRForm({ ...rForm, academic_year_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {years.map((y) => <option key={y.id} value={y.id}>{y.year_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Rombel</label>
            <input required value={rForm.rombel_name} onChange={(e) => setRForm({ ...rForm, rombel_name: e.target.value })} placeholder="VII-C" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Wali Kelas</label>
            <input value={rForm.homeroom_teacher_name} onChange={(e) => setRForm({ ...rForm, homeroom_teacher_name: e.target.value })} placeholder="Nama Guru" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kapasitas / Ruang</label>
            <input type="number" value={rForm.capacity} onChange={(e) => setRForm({ ...rForm, capacity: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 px-3 py-2 text-sm font-semibold text-white bg-[#0F2540] rounded-lg cursor-pointer">Simpan</button>
            <button type="button" onClick={() => setShowAddRombel(false)} className="px-3 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
          </div>
        </form>
      )}

      {/* Rombel Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-40 bg-white border border-slate-200 rounded-xl animate-pulse" />)
        ) : (
          rombels.map((r) => {
            const pct = Math.min(100, Math.round((r.student_count / Math.max(1, r.capacity)) * 100));
            return (
              <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">Kelas {r.class_name} · TA {r.academic_year_name}</p>
                      <h3 className="text-xl font-bold text-[#0F2540] mt-0.5">{r.rombel_name}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRombel(r)}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                      title="Hapus Rombel"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 mt-2">Wali Kelas: <span className="font-semibold text-slate-900">{r.homeroom_teacher_name || '-'}</span></p>
                  <p className="text-xs text-slate-500 mt-0.5">{r.room_name || 'Ruang kelas'} · L: {r.male_count} / P: {r.female_count}</p>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-500">Kapasitas</span>
                      <span className="font-mono font-semibold tabular-nums text-[#0F2540]">{r.student_count} / {r.capacity}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openMembers(r)}
                    className="flex-1 px-3 py-2 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Anggota ({r.student_count})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openMembers(r).then(() => setTimeout(() => window.print(), 250));
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Members Modal */}
      {selectedRombel && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="print-surface bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#0F2540]">Daftar Anggota Rombel {selectedRombel.rombel_name}</h2>
                <p className="text-xs text-slate-600">Wali Kelas: {selectedRombel.homeroom_teacher_name || '-'} · TA {selectedRombel.academic_year_name}</p>
              </div>
              <button type="button" onClick={() => setSelectedRombel(null)} className="no-print text-slate-400 hover:text-slate-700 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="no-print px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-600">Pindahkan siswa ke:</span>
                <select value={moveTargetId} onChange={(e) => setMoveTargetId(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                  <option value="">-- Pilih rombel --</option>
                  {rombels.filter((rm) => rm.id !== selectedRombel.id).map((rm) => (
                    <option key={rm.id} value={rm.id}>{rm.rombel_name}</option>
                  ))}
                </select>
              </div>
              <button type="button" onClick={() => window.print()} className="px-3 py-1.5 font-semibold bg-[#0F2540] text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <Printer className="w-3.5 h-3.5" /> Cetak Daftar
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">No</th>
                    <th className="py-2 pr-3">NIS / NISN</th>
                    <th className="py-2 pr-3">Nama Lengkap</th>
                    <th className="py-2 pr-3">L/P</th>
                    <th className="no-print py-2 text-right">Mutasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m, idx) => (
                    <tr key={m.id}>
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="py-2 pr-3 font-mono tabular-nums">{m.nis} / {m.nisn}</td>
                      <td className="py-2 pr-3 font-semibold text-[#0F2540]">{m.full_name}</td>
                      <td className="py-2 pr-3">{m.gender}</td>
                      <td className="no-print py-2 text-right">
                        <button
                          type="button"
                          onClick={() => handleMoveStudent(m)}
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" /> Pindah
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Plus, ArrowDownLeft, ArrowUpRight, Printer, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateID } from '../../lib/format';
import type { Rombel, StudentFull, StudentTransfer } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface TransferRow extends StudentTransfer {
  student_name: string;
  nis: string;
  nisn: string;
}

export function TransfersModule() {
  const { notify } = useToast();
  const [rows, setRows] = useState<TransferRow[]>([]);
  const [students, setStudents] = useState<StudentFull[]>([]);
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [tab, setTab] = useState<'Semua' | 'Masuk' | 'Keluar'>('Semua');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    student_id: '',
    transfer_type: 'Masuk' as 'Masuk' | 'Keluar',
    origin_school: '',
    destination_school: '',
    transfer_date: new Date().toISOString().slice(0, 10),
    reason: '',
    letter_number: '',
    target_rombel_id: '',
    target_class: '',
    notes: '',
  });

  const load = async () => {
    const [tr, st, meta] = await Promise.all([
      apiFetch<TransferRow[]>('/api/transfers'),
      apiFetch<{ items: StudentFull[] }>('/api/students?limit=200'),
      apiFetch<{ rombels: Rombel[] }>('/api/meta/classes-rombels'),
    ]);
    setRows(tr);
    setStudents(st.items);
    setRombels(meta.rombels);
  };

  useEffect(() => {
    load().catch((err) => notify('error', 'Gagal Memuat Mutasi', err instanceof Error ? err.message : ''));
  }, []);

  const filtered = tab === 'Semua' ? rows : rows.filter((r) => r.transfer_type === tab);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.student_id) {
      notify('warning', 'Pilih Siswa', 'Silakan pilih siswa terlebih dahulu.');
      return;
    }
    try {
      await apiFetch('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          student_id: Number(form.student_id),
          target_rombel_id: form.target_rombel_id ? Number(form.target_rombel_id) : undefined,
        }),
      });
      notify('success', 'Mutasi Tercatat', `Catatan siswa pindahan ${form.transfer_type.toLowerCase()} telah disimpan.`);
      setShowForm(false);
      load();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Manajemen Siswa Pindahan</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pencatatan mutasi masuk dan mutasi keluar beserta nomor surat pindah dan riwayat siswa.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => window.print()} className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-4 h-4" /> Cetak
          </button>
          <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" /> Catat Mutasi
          </button>
        </div>
      </div>

      <div className="no-print flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(['Semua', 'Masuk', 'Keluar'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${tab === t ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
          >
            {t === 'Semua' ? `Semua (${rows.length})` : `Pindahan ${t}`}
          </button>
        ))}
      </div>

      <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Jenis</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Peserta Didik</th>
                <th className="px-4 py-3 font-semibold">Asal / Tujuan</th>
                <th className="px-4 py-3 font-semibold">No. Surat Pindah</th>
                <th className="px-4 py-3 font-semibold">Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500 text-sm">Belum ada catatan mutasi siswa.</td></tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.transfer_type === 'Masuk' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                          <ArrowDownLeft className="w-3.5 h-3.5" /> Masuk
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                          <ArrowUpRight className="w-3.5 h-3.5" /> Keluar
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">{formatDateID(r.transfer_date)}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F2540]">{r.student_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">NIS {r.nis}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {r.transfer_type === 'Masuk' ? r.origin_school || '-' : r.destination_school || '-'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{r.letter_number || '-'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.reason || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-xl w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0F2540]">Catat Mutasi Siswa</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Mutasi</label>
                  <select value={form.transfer_type} onChange={(e) => setForm({ ...form, transfer_type: e.target.value as 'Masuk' | 'Keluar' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="Masuk">Pindahan Masuk</option>
                    <option value="Keluar">Pindahan Keluar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input type="date" required value={form.transfer_date} onChange={(e) => setForm({ ...form, transfer_date: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Siswa</label>
                <select required value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="">-- Pilih peserta didik --</option>
                  {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.nis})</option>)}
                </select>
              </div>
              {form.transfer_type === 'Masuk' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Asal Sekolah</label>
                    <input required value={form.origin_school} onChange={(e) => setForm({ ...form, origin_school: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Tujuan</label>
                    <select value={form.target_rombel_id} onChange={(e) => setForm({ ...form, target_rombel_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                      <option value="">-- Pilih rombel --</option>
                      {rombels.map((r) => <option key={r.id} value={r.id}>{r.rombel_name}</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sekolah Tujuan</label>
                  <input required value={form.destination_school} onChange={(e) => setForm({ ...form, destination_school: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Surat Pindah</label>
                <input required value={form.letter_number} onChange={(e) => setForm({ ...form, letter_number: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Pindah</label>
                <textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer">Simpan Mutasi</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

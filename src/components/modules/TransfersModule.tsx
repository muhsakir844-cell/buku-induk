import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Printer,
  X,
  Search,
  Eye,
  RotateCcw,
  Download,
  History,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  DEFAULT_FEMALE_PHOTO,
  DEFAULT_MALE_PHOTO,
  formatDateID,
  isStudentActive,
  statusColorText,
} from '../../lib/format';
import type { Rombel, StudentFull, StudentStatusHistory, StudentTransfer } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface TransferRow extends StudentTransfer {
  student_name: string;
  nis: string;
  nisn: string;
}

export function TransfersModule() {
  const { notify, confirm } = useToast();
  const [rows, setRows] = useState<TransferRow[]>([]);
  const [movedStudents, setMovedStudents] = useState<StudentFull[]>([]);
  const [students, setStudents] = useState<StudentFull[]>([]);
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [view, setView] = useState<'daftar' | 'riwayat'>('daftar');
  const [tab, setTab] = useState<'Semua' | 'Masuk' | 'Keluar'>('Semua');
  const [q, setQ] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [detailStudent, setDetailStudent] = useState<StudentFull | null>(null);
  const [historyRows, setHistoryRows] = useState<StudentStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [form, setForm] = useState({
    student_id: '',
    transfer_type: 'Keluar' as 'Masuk' | 'Keluar',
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
    const [tr, movedRes, st, meta] = await Promise.all([
      apiFetch<TransferRow[]>('/api/transfers'),
      apiFetch<{ items: StudentFull[] }>('/api/students?status=Pindah&limit=200'),
      apiFetch<{ items: StudentFull[] }>('/api/students?limit=500'),
      apiFetch<{ rombels: Rombel[] }>('/api/meta/classes-rombels'),
    ]);
    setRows(tr);
    setMovedStudents(movedRes.items);
    setStudents(st.items);
    setRombels(meta.rombels);
  };

  useEffect(() => {
    load().catch((err) => notify('error', 'Gagal Memuat Mutasi', err instanceof Error ? err.message : ''));
  }, []);

  const filteredTransfers = (tab === 'Semua' ? rows : rows.filter((r) => r.transfer_type === tab)).filter((r) => {
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return `${r.student_name} ${r.nis} ${r.nisn} ${r.origin_school} ${r.destination_school} ${r.letter_number}`
      .toLowerCase()
      .includes(needle);
  });

  const filteredMoved = movedStudents.filter((st) => {
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return `${st.full_name} ${st.nis} ${st.nisn} ${st.nik || ''} ${st.rombel_name || ''}`
      .toLowerCase()
      .includes(needle);
  });

  const pickerStudents =
    form.transfer_type === 'Keluar' ? students.filter((s) => isStudentActive(s.status)) : students;

  const openDetail = async (st: StudentFull) => {
    setDetailStudent(st);
    setLoadingHistory(true);
    try {
      const hist = await apiFetch<StudentStatusHistory[]>(`/api/students/${st.id}/status-history`);
      setHistoryRows(hist);
    } catch {
      setHistoryRows([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleRestore = async (st: StudentFull) => {
    const ok = await confirm({
      title: 'Kembalikan ke Siswa Aktif?',
      message: `Status ${st.full_name} (NIS: ${st.nis}) akan dikembalikan menjadi Aktif dan tampil kembali di menu Siswa Aktif.`,
      confirmLabel: 'Kembalikan Aktif',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/students/${st.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'Aktif',
          change_date: new Date().toISOString().slice(0, 10),
          reason: 'Pengembalian status siswa pindah menjadi Aktif',
          notes: 'Dipulihkan melalui menu Siswa Pindah.',
        }),
      });
      notify('success', 'Status Dipulihkan', `${st.full_name} kembali berstatus Aktif.`);
      if (detailStudent?.id === st.id) setDetailStudent(null);
      load();
    } catch (err) {
      notify('error', 'Gagal Memulihkan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleExportMoved = () => {
    const exportRows = filteredMoved.map((st, idx) => ({
      No: idx + 1,
      NIS: st.nis,
      NISN: st.nisn,
      NIK: st.nik || '',
      'Nama Lengkap': st.full_name,
      'Jenis Kelamin': st.gender,
      'Rombel Terakhir': st.rombel_name || '',
      'Tahun Masuk': st.entry_year || '',
      'Nama Orang Tua': st.family?.father_name || st.family?.mother_name || '',
      Status: st.status,
    }));
    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Siswa Pindah');
    XLSX.writeFile(wb, 'data-siswa-pindah.xlsx');
    notify('success', 'Export Berhasil', 'Data siswa pindah telah diunduh ke Excel.');
  };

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
      notify(
        'success',
        'Mutasi Tercatat',
        form.transfer_type === 'Keluar'
          ? 'Siswa dicatat pindah dan status otomatis berubah menjadi Pindah.'
          : 'Mutasi masuk dicatat dan status siswa otomatis menjadi Aktif.'
      );
      setShowForm(false);
      setForm((prev) => ({
        ...prev,
        student_id: '',
        origin_school: '',
        destination_school: '',
        reason: '',
        letter_number: '',
        notes: '',
      }));
      load();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Manajemen Siswa Pindah</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Daftar siswa berstatus Pindah serta riwayat mutasi masuk/keluar beserta nomor surat pindah.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === 'daftar' && (
            <button
              type="button"
              onClick={handleExportMoved}
              className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Cetak
          </button>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Catat Mutasi
          </button>
        </div>
      </div>

      {/* Primary View Switch + Search */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setView('daftar')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              view === 'daftar' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'
            }`}
          >
            Daftar Siswa Pindah ({movedStudents.length})
          </button>
          <button
            type="button"
            onClick={() => setView('riwayat')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              view === 'riwayat' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'
            }`}
          >
            Riwayat Mutasi ({rows.length})
          </button>
        </div>

        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama, NIS, NISN, atau surat pindah..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
      </div>

      {view === 'daftar' ? (
        <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden print:block p-5 border-b border-slate-300 text-center">
            <h2 className="text-lg font-bold text-[#0F2540]">DAFTAR SISWA PINDAH</h2>
            <p className="text-xs text-slate-600 mt-0.5">Dicetak tanggal {formatDateID(new Date().toISOString())}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold w-12">Foto</th>
                  <th className="px-4 py-3 font-semibold">NIS / NISN</th>
                  <th className="px-4 py-3 font-semibold">Nama Peserta Didik</th>
                  <th className="px-4 py-3 font-semibold">L/P</th>
                  <th className="px-4 py-3 font-semibold">Rombel Terakhir</th>
                  <th className="px-4 py-3 font-semibold">Tahun Masuk</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="no-print px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMoved.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-slate-500 text-sm">
                      Tidak ada siswa berstatus Pindah saat ini.
                    </td>
                  </tr>
                ) : (
                  filteredMoved.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <img
                          src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                          alt={st.full_name}
                          referrerPolicy="no-referrer"
                          className="w-9 h-11 object-cover rounded border border-slate-200 bg-slate-100"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                        <div className="font-semibold text-[#0F2540]">{st.nis}</div>
                        <div className="text-slate-500">{st.nisn || '-'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-[#0F2540]">{st.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {st.family?.father_name ? `Ayah: ${st.family.father_name}` : st.birth_place || '-'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium">{st.gender}</td>
                      <td className="px-4 py-2.5 text-xs font-semibold text-[#0F2540]">{st.rombel_name || '-'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{st.entry_year || '-'}</td>
                      <td className="px-4 py-2.5 text-xs">
                        <span className={statusColorText(st.status)}>{st.status}</span>
                      </td>
                      <td className="no-print px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(st)}
                            className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer"
                            title="Detail & Riwayat Status"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRestore(st)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                            title="Kembalikan ke Aktif"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="no-print flex items-center gap-2">
            {(['Semua', 'Masuk', 'Keluar'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                  tab === t
                    ? 'bg-[#0F2540] text-white border-[#0F2540]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t === 'Semua' ? `Semua (${rows.length})` : `Mutasi ${t}`}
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
                  {filteredTransfers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500 text-sm">
                        Belum ada catatan mutasi siswa.
                      </td>
                    </tr>
                  ) : (
                    filteredTransfers.map((r) => (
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
                        <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                          {formatDateID(r.transfer_date)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#0F2540]">{r.student_name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            NIS {r.nis} {r.nisn && r.nisn !== '-' ? `· NISN ${r.nisn}` : ''}
                          </p>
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
        </div>
      )}

      {/* Modal Detail & Riwayat Status */}
      {detailStudent && (
        <div className="no-print fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                <img
                  src={detailStudent.photo_url || (detailStudent.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                  alt={detailStudent.full_name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-20 object-cover rounded-lg border border-slate-200 bg-slate-100"
                />
                <div>
                  <span className={`text-xs ${statusColorText(detailStudent.status)}`}>{detailStudent.status}</span>
                  <h2 className="text-lg font-bold text-[#0F2540]">{detailStudent.full_name}</h2>
                  <p className="text-xs font-mono text-slate-600">
                    NIS {detailStudent.nis} · NISN {detailStudent.nisn || '-'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rombel Terakhir: {detailStudent.rombel_name || '-'} · Masuk {detailStudent.entry_year || '-'}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setDetailStudent(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#0F2540] flex items-center gap-1.5 mb-2.5">
                <History className="w-4 h-4 text-slate-500" />
                Riwayat Perubahan Status
              </h3>
              {loadingHistory ? (
                <p className="text-xs text-slate-500 py-3">Memuat riwayat...</p>
              ) : historyRows.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">Belum ada catatan perubahan status.</p>
              ) : (
                <div className="space-y-2">
                  {historyRows.map((h) => (
                    <div key={h.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F2540]">
                          {h.from_status} → {h.to_status}
                        </span>
                        <span className="font-mono text-slate-500">{formatDateID(h.change_date)}</span>
                      </div>
                      {h.reason && <p className="text-slate-700 mt-1">{h.reason}</p>}
                      {h.notes && <p className="text-slate-500 mt-0.5">{h.notes}</p>}
                      <p className="text-[11px] text-slate-400 mt-1">Dicatat oleh {h.recorded_by || '-'}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => handleRestore(detailStudent)}
                className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> Kembalikan ke Aktif
              </button>
              <button
                type="button"
                onClick={() => setDetailStudent(null)}
                className="px-4 py-2 text-sm bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Catat Mutasi */}
      {showForm && (
        <div className="no-print fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-xl w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0F2540]">Catat Mutasi Siswa</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Mutasi</label>
                  <select
                    value={form.transfer_type}
                    onChange={(e) => setForm({ ...form, transfer_type: e.target.value as 'Masuk' | 'Keluar', student_id: '' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Keluar">Pindah Keluar (Status → Pindah)</option>
                    <option value="Masuk">Pindahan Masuk (Status → Aktif)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={form.transfer_date}
                    onChange={(e) => setForm({ ...form, transfer_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {form.transfer_type === 'Keluar' ? 'Pilih Siswa Aktif' : 'Pilih Siswa'}
                </label>
                <select
                  required
                  value={form.student_id}
                  onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih peserta didik --</option>
                  {pickerStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.nis}) — {s.rombel_name || '-'}
                    </option>
                  ))}
                </select>
              </div>
              {form.transfer_type === 'Masuk' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Asal Sekolah</label>
                    <input
                      required
                      value={form.origin_school}
                      onChange={(e) => setForm({ ...form, origin_school: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Tujuan</label>
                    <select
                      value={form.target_rombel_id}
                      onChange={(e) => setForm({ ...form, target_rombel_id: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Pilih rombel --</option>
                      {rombels.map((r) => (
                        <option key={r.id} value={r.id}>{r.rombel_name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sekolah / Madrasah Tujuan</label>
                  <input
                    required
                    value={form.destination_school}
                    onChange={(e) => setForm({ ...form, destination_school: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Surat Pindah</label>
                <input
                  required
                  value={form.letter_number}
                  onChange={(e) => setForm({ ...form, letter_number: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Pindah</label>
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                >
                  Simpan Mutasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

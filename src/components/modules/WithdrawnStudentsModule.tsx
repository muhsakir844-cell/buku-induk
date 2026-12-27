import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  Plus,
  Download,
  Printer,
  Eye,
  RotateCcw,
  X,
  History,
  UserMinus,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  DEFAULT_FEMALE_PHOTO,
  DEFAULT_MALE_PHOTO,
  formatDateID,
  statusColorText,
} from '../../lib/format';
import type { AcademicYear, PublicUser, StudentFull, StudentStatusHistory } from '../../types';
import { useToast } from '../ui/ToastProvider';

export function WithdrawnStudentsModule({ user }: { user: PublicUser }) {
  const { notify, confirm } = useToast();
  const canManage = ['super_admin', 'admin_sekolah', 'operator'].includes(user.role_key);

  const [items, setItems] = useState<StudentFull[]>([]);
  const [activeStudents, setActiveStudents] = useState<StudentFull[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  // Add withdrawn modal
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    student_id: '',
    change_date: new Date().toISOString().slice(0, 10),
    academic_year_id: '',
    reason: '',
    notes: '',
  });

  // Detail & history modal
  const [detailStudent, setDetailStudent] = useState<StudentFull | null>(null);
  const [historyRows, setHistoryRows] = useState<StudentStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [keluarRes, activeRes, metaRes] = await Promise.all([
        apiFetch<{ items: StudentFull[] }>('/api/students?status=Keluar&limit=200'),
        apiFetch<{ items: StudentFull[] }>('/api/students?status=Aktif&limit=500'),
        apiFetch<{ academic_years: AcademicYear[] }>('/api/meta/classes-rombels'),
      ]);
      setItems(keluarRes.items);
      setActiveStudents(activeRes.items);
      setYears(metaRes.academic_years);
      const activeYr = metaRes.academic_years.find((y) => y.is_active) || metaRes.academic_years[0];
      if (activeYr) {
        setForm((prev) => ({ ...prev, academic_year_id: prev.academic_year_id || String(activeYr.id) }));
      }
    } catch (err) {
      notify('error', 'Gagal Memuat Data', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = items.filter((st) => {
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return `${st.full_name} ${st.nis} ${st.nisn} ${st.nik || ''} ${st.rombel_name || ''} ${st.family?.father_name || ''}`
      .toLowerCase()
      .includes(needle);
  });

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

  const handleSubmitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.student_id) {
      notify('warning', 'Pilih Siswa', 'Silakan pilih siswa aktif terlebih dahulu.');
      return;
    }
    const target = activeStudents.find((s) => String(s.id) === form.student_id);
    const ok = await confirm({
      title: 'Konfirmasi Siswa Keluar',
      message: `Ubah status ${target?.full_name || 'siswa ini'} menjadi Keluar? Seluruh data induk, nilai, absensi, dan riwayat tetap tersimpan aman dan tidak dihapus.`,
      confirmLabel: 'Tetapkan Keluar',
    });
    if (!ok) return;

    setSaving(true);
    try {
      await apiFetch(`/api/students/${form.student_id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: 'Keluar',
          change_date: form.change_date,
          academic_year_id: form.academic_year_id ? Number(form.academic_year_id) : null,
          reason: form.reason,
          notes: form.notes,
        }),
      });
      notify('success', 'Status Diperbarui', `${target?.full_name || 'Siswa'} berhasil dicatat berstatus Keluar.`);
      setShowForm(false);
      setForm((prev) => ({
        ...prev,
        student_id: '',
        reason: '',
        notes: '',
      }));
      loadData();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSaving(false);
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
          reason: 'Pengembalian status siswa keluar menjadi Aktif',
          notes: 'Dipulihkan melalui menu Siswa Keluar.',
        }),
      });
      notify('success', 'Status Dipulihkan', `${st.full_name} kembali berstatus Aktif.`);
      if (detailStudent?.id === st.id) setDetailStudent(null);
      loadData();
    } catch (err) {
      notify('error', 'Gagal Memulihkan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((st, idx) => ({
      No: idx + 1,
      NIS: st.nis,
      NISN: st.nisn,
      NIK: st.nik || '',
      'Nama Lengkap': st.full_name,
      'Jenis Kelamin': st.gender,
      'Tempat Lahir': st.birth_place || '',
      'Tanggal Lahir': st.birth_date || '',
      'Rombel Terakhir': st.rombel_name || '',
      'Tahun Masuk': st.entry_year || '',
      'Nama Ayah': st.family?.father_name || '',
      'Nama Ibu': st.family?.mother_name || '',
      'No. HP': st.phone || st.family?.father_phone || st.family?.mother_phone || '',
      Status: st.status,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Siswa Keluar');
    XLSX.writeFile(wb, 'data-siswa-keluar.xlsx');
    notify('success', 'Export Berhasil', 'Data siswa keluar telah diunduh ke Excel.');
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Data Siswa Keluar</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Daftar peserta didik yang berhenti sebelum menyelesaikan pendidikan. Seluruh riwayat data tetap tersimpan di database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Cetak
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Catat Siswa Keluar
            </button>
          )}
        </div>
      </div>

      {/* Summary & Search */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama, NIS, NISN, NIK, atau rombel..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-2 bg-rose-50 text-rose-800 rounded-lg text-xs font-semibold">
          <UserMinus className="w-4 h-4" />
          <span className="font-mono tabular-nums">{filtered.length}</span>
          <span>Siswa Keluar</span>
        </div>
      </div>

      {/* Table */}
      <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="hidden print:block p-5 border-b border-slate-300 text-center">
          <h2 className="text-lg font-bold text-[#0F2540]">DAFTAR SISWA KELUAR</h2>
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
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-4">
                      <div className="h-5 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500 text-sm">
                    Tidak ada siswa berstatus Keluar saat ini.
                  </td>
                </tr>
              ) : (
                filtered.map((st) => (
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
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => handleRestore(st)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                            title="Kembalikan ke Aktif"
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

      {/* Modal Catat Siswa Keluar */}
      {showForm && (
        <div className="no-print fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0F2540]">Catat Siswa Keluar</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitWithdraw} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Siswa Aktif</label>
                <select
                  required
                  value={form.student_id}
                  onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih siswa aktif --</option>
                  {activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.nis}) — {s.rombel_name || '-'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Keluar</label>
                  <input
                    type="date"
                    required
                    value={form.change_date}
                    onChange={(e) => setForm({ ...form, change_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran</label>
                  <select
                    value={form.academic_year_id}
                    onChange={(e) => setForm({ ...form, academic_year_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>{y.year_name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Keluar</label>
                <input
                  required
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Contoh: Mengundurkan diri, kendala ekonomi, dll."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Tambahan</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Status Keluar'}
                </button>
              </div>
            </form>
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
                    NIS {detailStudent.nis} · NISN {detailStudent.nisn || '-'} · NIK {detailStudent.nik || '-'}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Tempat, Tanggal Lahir</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailStudent.birth_place || '-'}, {formatDateID(detailStudent.birth_date)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Nama Ayah / Ibu</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {detailStudent.family?.father_name || '-'} / {detailStudent.family?.mother_name || '-'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500">Alamat</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {[
                    detailStudent.address?.full_address,
                    detailStudent.address?.village,
                    detailStudent.address?.district,
                    detailStudent.address?.city,
                  ].filter(Boolean).join(', ') || '-'}
                </p>
              </div>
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
              {canManage && (
                <button
                  type="button"
                  onClick={() => handleRestore(detailStudent)}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Kembalikan ke Aktif
                </button>
              )}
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
    </div>
  );
}

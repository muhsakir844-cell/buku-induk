import React, { useEffect, useMemo, useState } from 'react';
import { TrendingUp, GraduationCap, Printer, CheckSquare } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateID, isStudentActive } from '../../lib/format';
import type { AcademicYear, Rombel, SchoolClass, SchoolProfile, StudentFull } from '../../types';
import { useToast } from '../ui/ToastProvider';

export function PromotionModule({ school }: { school: SchoolProfile | null }) {
  const { notify, confirm } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [sourceRombelId, setSourceRombelId] = useState('');
  const [targetRombelId, setTargetRombelId] = useState('');
  const [targetYearId, setTargetYearId] = useState('');
  const [action, setAction] = useState<'naik' | 'tinggal' | 'lulus'>('naik');
  const [gradYear, setGradYear] = useState(new Date().getFullYear());
  const [gradDate, setGradDate] = useState(new Date().toISOString().slice(0, 10));
  const [gradNotes, setGradNotes] = useState('Lulus sesuai keputusan rapat dewan guru');
  const [certPrefix, setCertPrefix] = useState(`MTs-${String(new Date().getFullYear()).slice(-2)}/3201/`);
  const [sklPrefix, setSklPrefix] = useState(`SKL/421.3/${new Date().getFullYear()}/`);

  const [students, setStudents] = useState<StudentFull[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    apiFetch<{ classes: SchoolClass[]; rombels: Rombel[]; academic_years: AcademicYear[] }>(
      '/api/meta/classes-rombels'
    ).then((res) => {
      const sortedClasses = [...res.classes].sort((a, b) => a.level_order - b.level_order);
      setClasses(sortedClasses);
      setRombels(res.rombels);
      setYears(res.academic_years);
      const highestClass = sortedClasses[sortedClasses.length - 1];
      if (highestClass) setSelectedClassId(String(highestClass.id));
      if (res.rombels[0]) setSourceRombelId(String(res.rombels[0].id));
      if (res.rombels[2]) setTargetRombelId(String(res.rombels[2].id));
      const activeYr = res.academic_years.find((y) => y.is_active) || res.academic_years[0];
      if (activeYr) setTargetYearId(String(activeYr.id));
    });
  }, []);

  const graduationRombels = useMemo(() => {
    if (!selectedClassId) return rombels;
    return rombels.filter((r) => String(r.class_id) === selectedClassId);
  }, [rombels, selectedClassId]);

  // Keep sourceRombelId sensible when switching to/from graduation mode
  useEffect(() => {
    if (action === 'lulus') {
      setSourceRombelId('ALL');
    } else if (sourceRombelId === 'ALL' && rombels[0]) {
      setSourceRombelId(String(rombels[0].id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  const loadSourceStudents = () => {
    if (action === 'lulus') {
      if (!selectedClassId && !sourceRombelId) return;
      const params = new URLSearchParams({ status: 'Aktif', limit: '500' });
      if (sourceRombelId && sourceRombelId !== 'ALL') {
        params.set('rombel_id', sourceRombelId);
      } else if (selectedClassId) {
        params.set('class_id', selectedClassId);
      }
      apiFetch<{ items: StudentFull[] }>(`/api/students?${params.toString()}`).then((res) => {
        const eligible = res.items.filter((s) => isStudentActive(s.status));
        setStudents(eligible);
        setSelectedIds(eligible.map((s) => s.id));
      });
      return;
    }

    if (!sourceRombelId || sourceRombelId === 'ALL') return;
    apiFetch<{ items: StudentFull[] }>(`/api/students?rombel_id=${sourceRombelId}&status=Aktif&limit=200`).then(
      (res) => {
        const eligible = res.items.filter((s) => isStudentActive(s.status));
        setStudents(eligible);
        setSelectedIds(eligible.map((s) => s.id));
      }
    );
  };

  useEffect(() => {
    loadSourceStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceRombelId, selectedClassId, action]);

  const toggleAll = () => {
    if (selectedIds.length === students.length) setSelectedIds([]);
    else setSelectedIds(students.map((s) => s.id));
  };

  const toggleOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const chosenYearName = years.find((y) => String(y.id) === targetYearId)?.year_name || '-';
  const selectedClassName = classes.find((c) => String(c.id) === selectedClassId)?.level_name || '-';
  const sourceRombelName =
    sourceRombelId === 'ALL'
      ? `Semua Rombel Kelas ${selectedClassName}`
      : rombels.find((r) => String(r.id) === sourceRombelId)?.rombel_name || '-';
  const targetRombelName = rombels.find((r) => String(r.id) === targetRombelId)?.rombel_name || '-';

  const handleExecute = async () => {
    if (!selectedIds.length) {
      notify('warning', 'Belum Ada Siswa Dipilih', 'Centang minimal satu siswa untuk diproses.');
      return;
    }
    if (action === 'naik' && !targetRombelId) {
      notify('warning', 'Pilih Rombel Tujuan', 'Tentukan rombel tujuan kenaikan kelas.');
      return;
    }
    const ok = await confirm({
      title: action === 'lulus' ? 'Konfirmasi Proses Kelulusan' : 'Konfirmasi Proses Massal',
      message:
        action === 'lulus'
          ? `Sebanyak ${selectedIds.length} siswa (${sourceRombelName}) akan dinyatakan LULUS pada TP ${chosenYearName}, tanggal ${formatDateID(gradDate)}, dan otomatis masuk ke menu Data Alumni tanpa duplikasi. Seluruh riwayat data induk tetap tersimpan aman.`
          : action === 'tinggal'
            ? `Menetapkan ${selectedIds.length} siswa tinggal kelas ke ${targetRombelName}. Data induk asli dan riwayat rombel tetap tersimpan aman.`
            : `Menaikkan ${selectedIds.length} siswa ke rombel ${targetRombelName} pada TP ${chosenYearName}. Data induk asli dan riwayat rombel tetap tersimpan aman.`,
      confirmLabel: action === 'lulus' ? 'Proses Kelulusan' : 'Proses Sekarang',
    });
    if (!ok) return;

    setProcessing(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/promotions/execute', {
        method: 'POST',
        body: JSON.stringify({
          action,
          student_ids: selectedIds,
          target_rombel_id: targetRombelId ? Number(targetRombelId) : null,
          target_academic_year_id: Number(targetYearId),
          graduation_year: gradYear,
          graduation_date: gradDate,
          notes: gradNotes,
          certificate_prefix: certPrefix,
          skl_prefix: sklPrefix,
        }),
      });
      notify('success', 'Proses Berhasil', res.message);
      loadSourceStudents();
    } catch (err) {
      notify('error', 'Proses Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Kenaikan Kelas & Kelulusan</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Proses kenaikan kelas, tinggal kelas, dan kelulusan ke Data Alumni dengan riwayat status dan tanpa menghapus data siswa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Printer className="w-4 h-4" /> Cetak Berita Acara
        </button>
      </div>

      {/* Config Panel */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Proses</label>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as 'naik' | 'tinggal' | 'lulus')}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="naik">Kenaikan Kelas</option>
            <option value="tinggal">Tinggal Kelas</option>
            <option value="lulus">Proses Kelulusan (Masuk Alumni)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {action === 'lulus' ? 'Tahun Pelajaran Kelulusan' : 'Tahun Ajaran Tujuan'}
          </label>
          <select
            value={targetYearId}
            onChange={(e) => setTargetYearId(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {years.map((y) => (
              <option key={y.id} value={y.id}>{y.year_name}</option>
            ))}
          </select>
        </div>

        {action === 'lulus' ? (
          <>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Akhir</label>
              <select
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setSourceRombelId('ALL');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>Kelas {c.level_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Kelas Akhir</label>
              <select
                value={sourceRombelId}
                onChange={(e) => setSourceRombelId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Rombel Kelas {selectedClassName}</option>
                {graduationRombels.map((r) => (
                  <option key={r.id} value={r.id}>{r.rombel_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Kelulusan</label>
              <input
                type="date"
                value={gradDate}
                onChange={(e) => {
                  setGradDate(e.target.value);
                  const yr = Number(e.target.value.slice(0, 4));
                  if (yr >= 2000 && yr <= 2100) setGradYear(yr);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Kelulusan</label>
              <input
                type="number"
                value={gradYear}
                onChange={(e) => setGradYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan Kelulusan</label>
              <input
                value={gradNotes}
                onChange={(e) => setGradNotes(e.target.value)}
                placeholder="Contoh: Lulus sesuai SK Kepala Madrasah..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format Prefix Nomor Ijazah (Opsional)</label>
              <input
                value={certPrefix}
                onChange={(e) => setCertPrefix(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Format Prefix Nomor SKL (Opsional)</label>
              <input
                value={sklPrefix}
                onChange={(e) => setSklPrefix(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Asal</label>
              <select
                value={sourceRombelId}
                onChange={(e) => setSourceRombelId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {rombels.map((r) => (
                  <option key={r.id} value={r.id}>{r.rombel_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Tujuan</label>
              <select
                value={targetRombelId}
                onChange={(e) => setTargetRombelId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {rombels.map((r) => (
                  <option key={r.id} value={r.id}>{r.rombel_name}</option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      {/* Preview Table / Printable Berita Acara */}
      <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="hidden print:block p-6 border-b border-slate-300 text-center">
          <h2 className="text-lg font-bold">
            BERITA ACARA {action === 'lulus' ? 'KELULUSAN' : action === 'tinggal' ? 'TINGGAL KELAS' : 'KENAIKAN KELAS'}
          </h2>
          <p className="text-xs mt-1">
            {school?.name} · TP {chosenYearName} · Tanggal {formatDateID(action === 'lulus' ? gradDate : new Date().toISOString())}
          </p>
        </div>

        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <button
            type="button"
            onClick={toggleAll}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F2540] cursor-pointer"
          >
            <CheckSquare className="w-4 h-4" />
            <span>Pilih Semua ({selectedIds.length} / {students.length} siswa aktif)</span>
          </button>
          <button
            type="button"
            disabled={processing || selectedIds.length === 0}
            onClick={handleExecute}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            {action === 'lulus' ? <GraduationCap className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            <span>
              {processing
                ? 'Memproses...'
                : action === 'lulus'
                  ? `Proses Kelulusan (${selectedIds.length} Siswa)`
                  : action === 'tinggal'
                    ? `Proses Tinggal Kelas (${selectedIds.length})`
                    : `Naikkan ${selectedIds.length} Siswa ke ${targetRombelName}`}
            </span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-white border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="no-print px-4 py-3 w-10">Pilih</th>
                <th className="px-4 py-3 font-semibold">NIS / NISN</th>
                <th className="px-4 py-3 font-semibold">Nama Lengkap</th>
                <th className="px-4 py-3 font-semibold">Rombel Asal</th>
                <th className="px-4 py-3 font-semibold">Rencana Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500 text-sm">
                    Tidak ada siswa berstatus Aktif yang memenuhi syarat di {sourceRombelName}.
                  </td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id} className={selectedIds.includes(st.id) ? 'bg-emerald-50/30' : ''}>
                    <td className="no-print px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(st.id)}
                        onChange={() => toggleOne(st.id)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">
                      {st.nis} / {st.nisn}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0F2540]">{st.full_name}</td>
                    <td className="px-4 py-2.5 text-xs">{st.rombel_name || '-'}</td>
                    <td className="px-4 py-2.5 text-xs font-medium text-emerald-700">
                      {action === 'lulus'
                        ? `Lulus ${gradYear} (TP ${chosenYearName}) → Data Alumni`
                        : action === 'tinggal'
                          ? `Tinggal Kelas → ${targetRombelName}`
                          : `Naik Kelas → ${targetRombelName}`}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

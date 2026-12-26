import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  Pencil,
  Printer,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { buildWaLink, normalizeIndonesianPhone } from '../../lib/whatsapp';
import type {
  AlumniRecord,
  SchoolProfile,
  TracerStudyIncome,
  TracerStudyRecord,
  TracerStudyRelevance,
  TracerStudyStatus,
} from '../../types';
import { useToast } from '../ui/ToastProvider';

const STATUS_OPTIONS: TracerStudyStatus[] = [
  'Melanjutkan Studi',
  'Bekerja',
  'Wirausaha',
  'Kursus / Pelatihan',
  'Belum Bekerja',
  'Lainnya',
];

const RELEVANCE_OPTIONS: TracerStudyRelevance[] = [
  'Sangat Relevan',
  'Relevan',
  'Cukup',
  'Kurang Relevan',
];

const INCOME_OPTIONS: TracerStudyIncome[] = [
  'Belum Berpenghasilan',
  '< Rp 1.500.000',
  'Rp 1.500.000 - Rp 3.000.000',
  'Rp 3.000.000 - Rp 5.000.000',
  '> Rp 5.000.000',
];

const STATUS_COLORS: Record<TracerStudyStatus, string> = {
  'Melanjutkan Studi': '#059669',
  Bekerja: '#0F2540',
  Wirausaha: '#d97706',
  'Kursus / Pelatihan': '#2563eb',
  'Belum Bekerja': '#e11d48',
  Lainnya: '#64748b',
};

const STATUS_BADGE: Record<TracerStudyStatus, string> = {
  'Melanjutkan Studi': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Bekerja: 'bg-slate-100 text-[#0F2540] border-slate-300',
  Wirausaha: 'bg-amber-50 text-amber-800 border-amber-200',
  'Kursus / Pelatihan': 'bg-blue-50 text-blue-700 border-blue-200',
  'Belum Bekerja': 'bg-rose-50 text-rose-700 border-rose-200',
  Lainnya: 'bg-slate-50 text-slate-600 border-slate-200',
};

interface TracerResponse {
  alumni: AlumniRecord[];
  records: TracerStudyRecord[];
}

interface TracerFormState {
  alumni: AlumniRecord;
  status_category: TracerStudyStatus;
  institution_name: string;
  major_or_role: string;
  entry_year_or_start: string;
  city: string;
  phone: string;
  email: string;
  relevance: TracerStudyRelevance;
  satisfaction: number;
  monthly_income: TracerStudyIncome;
  survey_date: string;
  feedback: string;
  sync_to_alumni: boolean;
}

interface AlumniTracerStudyProps {
  school?: SchoolProfile | null;
  onAlumniUpdated?: () => void;
}

function getInstitutionLabel(status: TracerStudyStatus): { inst: string; role: string; instPlaceholder: string; rolePlaceholder: string } {
  if (status === 'Melanjutkan Studi') {
    return {
      inst: 'Nama Kampus / Sekolah / Pesantren',
      role: 'Jurusan / Program Studi',
      instPlaceholder: 'Contoh: Universitas Airlangga / MAN 1 / Pondok Pesantren',
      rolePlaceholder: 'Contoh: Pendidikan Agama Islam / IPA / TKJ',
    };
  }
  if (status === 'Bekerja') {
    return {
      inst: 'Nama Instansi / Perusahaan / Sekolah',
      role: 'Jabatan / Pekerjaan',
      instPlaceholder: 'Contoh: PT Telkom Indonesia / MI Al-Falah',
      rolePlaceholder: 'Contoh: Staf Administrasi / Guru / Teknisi',
    };
  }
  if (status === 'Wirausaha') {
    return {
      inst: 'Nama Usaha / Toko / UMKM',
      role: 'Bidang Usaha',
      instPlaceholder: 'Contoh: Barokah Store / Kuliner Nusantara',
      rolePlaceholder: 'Contoh: Perdagangan / Kuliner / Jasa Digital',
    };
  }
  if (status === 'Kursus / Pelatihan') {
    return {
      inst: 'Nama Lembaga Pelatihan / Kursus',
      role: 'Program / Keahlian',
      instPlaceholder: 'Contoh: BLK Kabupaten / LPK Bahasa',
      rolePlaceholder: 'Contoh: Desain Grafis / Bahasa Inggris / Otomotif',
    };
  }
  return {
    inst: 'Instansi / Keterangan (Opsional)',
    role: 'Aktivitas / Rencana Saat Ini',
    instPlaceholder: 'Opsional',
    rolePlaceholder: 'Contoh: Persiapan masuk kuliah / mencari kerja',
  };
}

export function AlumniTracerStudy({ school, onAlumniUpdated }: AlumniTracerStudyProps) {
  const { notify } = useToast();
  const [alumni, setAlumni] = useState<AlumniRecord[]>([]);
  const [records, setRecords] = useState<TracerStudyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<AlumniRecord | null>(null);
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [form, setForm] = useState<TracerFormState | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<TracerResponse>('/api/tracer-study');
      setAlumni(res.alumni || []);
      setRecords(res.records || []);
    } catch (err) {
      notify('error', 'Gagal Memuat Tracer Study', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const recordMap = useMemo(() => {
    const map = new Map<number, TracerStudyRecord>();
    for (const r of records) map.set(r.alumni_id, r);
    return map;
  }, [records]);

  const uniqueYears = useMemo(
    () => Array.from(new Set(alumni.map((a) => a.graduation_year))).sort((a, b) => b - a),
    [alumni]
  );

  // Scope by selected graduation year for KPI & charts so admins can inspect either all cohorts or one cohort
  const scopedAlumni = useMemo(
    () => (year ? alumni.filter((a) => String(a.graduation_year) === year) : alumni),
    [alumni, year]
  );

  const stats = useMemo(() => {
    const total = scopedAlumni.length;
    let filled = 0;
    let satSum = 0;
    let satCount = 0;
    const statusCounts: Record<TracerStudyStatus, number> = {
      'Melanjutkan Studi': 0,
      Bekerja: 0,
      Wirausaha: 0,
      'Kursus / Pelatihan': 0,
      'Belum Bekerja': 0,
      Lainnya: 0,
    };

    for (const a of scopedAlumni) {
      const rec = recordMap.get(a.id);
      if (rec) {
        filled++;
        if (statusCounts[rec.status_category] !== undefined) {
          statusCounts[rec.status_category]++;
        }
        if (rec.satisfaction > 0) {
          satSum += rec.satisfaction;
          satCount++;
        }
      }
    }

    const responseRate = total > 0 ? Math.round((filled / total) * 100) : 0;
    const avgSatisfaction = satCount > 0 ? satSum / satCount : 0;
    const chartStatus = STATUS_OPTIONS.map((name) => ({
      name,
      jumlah: statusCounts[name],
      color: STATUS_COLORS[name],
    }));

    const cohortMap = new Map<number, { tahun: string; sudah: number; belum: number }>();
    for (const a of alumni) {
      const entry = cohortMap.get(a.graduation_year) || {
        tahun: String(a.graduation_year),
        sudah: 0,
        belum: 0,
      };
      if (recordMap.has(a.id)) entry.sudah++;
      else entry.belum++;
      cohortMap.set(a.graduation_year, entry);
    }
    const chartCohorts = Array.from(cohortMap.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(-6)
      .map(([, val]) => val);

    return {
      total,
      filled,
      unfilled: total - filled,
      responseRate,
      avgSatisfaction,
      satCount,
      chartStatus,
      chartCohorts,
    };
  }, [scopedAlumni, alumni, recordMap]);

  const filteredRows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return scopedAlumni.filter((a) => {
      const rec = recordMap.get(a.id);
      if (statusFilter === 'filled' && !rec) return false;
      if (statusFilter === 'unfilled' && rec) return false;
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'filled' &&
        statusFilter !== 'unfilled' &&
        rec?.status_category !== statusFilter
      ) {
        return false;
      }
      if (query) {
        const hay = `${a.full_name} ${a.nis} ${a.nisn} ${a.last_rombel_name} ${rec?.status_category || ''} ${rec?.institution_name || ''} ${rec?.major_or_role || ''} ${rec?.city || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [scopedAlumni, recordMap, statusFilter, q]);

  const openForm = (a: AlumniRecord) => {
    const existing = recordMap.get(a.id);
    setForm({
      alumni: a,
      status_category: existing?.status_category || 'Melanjutkan Studi',
      institution_name: existing?.institution_name || '',
      major_or_role: existing?.major_or_role || '',
      entry_year_or_start: existing?.entry_year_or_start || String(a.graduation_year),
      city: existing?.city || '',
      phone: existing?.phone || a.phone || '',
      email: existing?.email || a.email || '',
      relevance: existing?.relevance || '',
      satisfaction: existing?.satisfaction || 0,
      monthly_income: existing?.monthly_income || '',
      survey_date: existing?.survey_date || new Date().toISOString().slice(0, 10),
      feedback: existing?.feedback || '',
      sync_to_alumni: true,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await apiFetch(`/api/tracer-study/${form.alumni.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          alumni_name: form.alumni.full_name,
          graduation_year: form.alumni.graduation_year,
          status_category: form.status_category,
          institution_name: form.institution_name,
          major_or_role: form.major_or_role,
          entry_year_or_start: form.entry_year_or_start,
          city: form.city,
          phone: form.phone,
          email: form.email,
          relevance: form.relevance,
          satisfaction: form.satisfaction,
          monthly_income: form.monthly_income,
          survey_date: form.survey_date,
          feedback: form.feedback,
          sync_to_alumni: form.sync_to_alumni,
        }),
      });
      notify('success', 'Tracer Study Tersimpan', `Data penelusuran alumni ${form.alumni.full_name} berhasil diperbarui.`);
      setForm(null);
      await load();
      if (form.sync_to_alumni && onAlumniUpdated) onAlumniUpdated();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await apiFetch(`/api/tracer-study/${deleting.id}`, { method: 'DELETE' });
      notify('success', 'Data Dihapus', `Tracer study ${deleting.full_name} berhasil dihapus.`);
      setDeleting(null);
      await load();
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const schoolName = school?.name?.trim() || 'Sekolah/Madrasah';

  const buildSurveyWaMessage = (alumniName?: string, gradYear?: number) => {
    const greeting = alumniName
      ? `Halo *${alumniName}*${gradYear ? ` (Lulusan ${gradYear})` : ''},`
      : `Halo Sahabat Alumni,`;
    return [
      `Assalamu'alaikum Wr. Wb.`,
      greeting,
      ``,
      `Kami dari *${schoolName}* sedang melakukan *Tracer Study Alumni* untuk pendataan dan peningkatan mutu pendidikan. Mohon kesediaannya membalas pesan ini dengan format:`,
      ``,
      `1. Nama Lengkap:`,
      `2. Tahun Lulus:`,
      `3. Status Saat Ini (Melanjutkan Studi / Bekerja / Wirausaha / Kursus / Belum Bekerja):`,
      `4. Nama Kampus / Sekolah / Perusahaan / Usaha:`,
      `5. Jurusan / Jabatan / Bidang:`,
      `6. Kota Domisili Saat Ini:`,
      `7. Tingkat Kepuasan terhadap ${schoolName} (1-5):`,
      `8. Saran / Masukan:`,
      ``,
      `Terima kasih atas partisipasinya. Sukses selalu!`,
    ].join('\n');
  };

  const handleCopyQuestionnaire = async () => {
    try {
      await navigator.clipboard.writeText(buildSurveyWaMessage());
      notify('success', 'Format Disalin', 'Teks kuesioner Tracer Study WA siap ditempel ke grup alumni.');
    } catch {
      notify('warning', 'Tidak Dapat Menyalin', 'Silakan salin manual dari pesan WhatsApp alumni.');
    }
  };

  const labels = form ? getInstitutionLabel(form.status_category) : null;

  return (
    <div className="space-y-6">
      {/* Header actions for Tracer Study */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Pemetaan kelanjutan studi, pekerjaan, wirausaha, serta umpan balik alumni terhadap mutu {schoolName}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyQuestionnaire}
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-4 h-4 text-slate-600" /> Salin Kuesioner WA
          </button>
          <button
            type="button"
            onClick={() =>
              apiDownload('/api/tracer-study/export', 'tracer-study-alumni.xlsx')
                .then(() => notify('success', 'Export Berhasil', 'Laporan Tracer Study Alumni telah diunduh.'))
                .catch((err) => notify('error', 'Gagal Export', err instanceof Error ? err.message : 'Terjadi kesalahan.'))
            }
            className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Cetak Rekap
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total Alumni{year ? ` (${year})` : ''}</p>
          <p className="text-2xl font-bold text-[#0F2540] font-mono tabular-nums mt-1">{stats.total}</p>
          <p className="text-[11px] text-slate-500 mt-1">Tercatat pada database alumni</p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <p className="text-xs font-medium text-emerald-700">Sudah Mengisi Tracer</p>
          <div className="flex items-baseline gap-2 mt-1">
            <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums">{stats.filled}</p>
            <span className="text-xs font-semibold text-emerald-600 font-mono tabular-nums">({stats.responseRate}%)</span>
          </div>
          <div className="w-full h-1.5 bg-emerald-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${stats.responseRate}%` }} />
          </div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <p className="text-xs font-medium text-amber-800">Belum Mengisi</p>
          <p className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">{stats.unfilled}</p>
          <p className="text-[11px] text-slate-500 mt-1">Perlu tindak lanjut via WA/survei</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Rata-rata Kepuasan</p>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-2xl font-bold text-[#0F2540] font-mono tabular-nums">
              {stats.satCount > 0 ? stats.avgSatisfaction.toFixed(1) : '-'}
            </p>
            <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
            <span className="text-xs text-slate-500">/ 5</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Dari {stats.satCount} responden menilai</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-sm font-bold text-[#0F2540] mb-3">Sebaran Status Alumni{year ? ` (${year})` : ''}</h3>
          {stats.filled === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Belum ada responden Tracer Study untuk ditampilkan.
            </div>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.chartStatus} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip
                    formatter={(value: unknown) => [`${String(value)} alumni`, 'Jumlah']}
                    contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                  />
                  <Bar dataKey="jumlah" radius={[0, 4, 4, 0]} barSize={18}>
                    {stats.chartStatus.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-sm font-bold text-[#0F2540] mb-3">Partisipasi per Tahun Lulus</h3>
          {stats.chartCohorts.length === 0 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Belum ada data alumni tercatat.
            </div>
          ) : (
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.chartCohorts} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="tahun" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="sudah" name="Sudah Mengisi" stackId="a" fill="#059669" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="belum" name="Belum Mengisi" stackId="a" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama, NIS/NISN, instansi, jurusan/jabatan, atau kota..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">Semua Tahun Lulus</option>
          {uniqueYears.map((y) => (
            <option key={y} value={y}>Lulusan {y}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">Semua Status Tracer</option>
          <option value="filled">Sudah Mengisi ({stats.filled})</option>
          <option value="unfilled">Belum Mengisi ({stats.unfilled})</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="print-surface bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Alumni</th>
                <th className="px-4 py-3 font-semibold">Tahun / Rombel</th>
                <th className="px-4 py-3 font-semibold">Status Tracer</th>
                <th className="px-4 py-3 font-semibold">Instansi &amp; Jurusan / Jabatan</th>
                <th className="px-4 py-3 font-semibold">Kontak &amp; Domisili</th>
                <th className="px-4 py-3 font-semibold">Kepuasan / Relevansi</th>
                <th className="no-print px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500 text-sm">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Memuat data tracer study...
                    </span>
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500 text-sm">
                    Tidak ada data alumni sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((a) => {
                  const rec = recordMap.get(a.id);
                  const rawPhone = rec?.phone || a.phone || '';
                  const normalizedPhone = normalizeIndonesianPhone(rawPhone);
                  const waUrl = normalizedPhone
                    ? buildWaLink(rawPhone, buildSurveyWaMessage(a.full_name, a.graduation_year))
                    : '';

                  return (
                    <tr key={a.id} className={rec ? 'bg-white' : 'bg-slate-50/40'}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F2540]">{a.full_name}</p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {[a.nis, a.nisn].filter(Boolean).join(' / ') || '-'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className="font-mono font-semibold tabular-nums">{a.graduation_year}</span> · {a.last_rombel_name || '-'}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {rec ? (
                          <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded-md ${STATUS_BADGE[rec.status_category]}`}>
                            {rec.status_category}
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 text-[11px] font-medium border border-dashed border-amber-300 bg-amber-50/60 text-amber-800 rounded-md">
                            Belum Mengisi
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {rec ? (
                          <>
                            <p className="font-medium text-slate-800">{rec.institution_name || '-'}</p>
                            <p className="text-[11px] text-slate-500">
                              {[rec.major_or_role, rec.entry_year_or_start ? `Mulai ${rec.entry_year_or_start}` : '']
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-mono text-slate-700">{rawPhone || '-'}</p>
                        <p className="text-[11px] text-slate-500">{rec?.city || '-'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {rec ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-0.5">
                              {rec.satisfaction > 0 ? (
                                Array.from({ length: 5 }).map((_, idx) => (
                                  <Star
                                    key={idx}
                                    className={`w-3.5 h-3.5 ${
                                      idx < rec.satisfaction ? 'text-amber-400 fill-amber-400' : 'text-slate-200'
                                    }`}
                                  />
                                ))
                              ) : (
                                <span className="text-slate-400">Belum dinilai</span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">{rec.relevance || '-'}</p>
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="no-print px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openForm(a)}
                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                              rec
                                ? 'text-[#0F2540] bg-slate-100 hover:bg-slate-200'
                                : 'text-white bg-emerald-600 hover:bg-emerald-700'
                            }`}
                          >
                            {rec ? <Pencil className="w-3.5 h-3.5" /> : <ClipboardCheck className="w-3.5 h-3.5" />}
                            {rec ? 'Edit' : 'Isi'}
                          </button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Kirim survei Tracer Study via WhatsApp"
                              className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {rec && (
                            <button
                              type="button"
                              onClick={() => setDeleting(a)}
                              title="Hapus catatan tracer study"
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Isi / Edit Tracer Study Modal */}
      {form && labels && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F2540]">Form Tracer Study Alumni</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {form.alumni.full_name} · Lulusan {form.alumni.graduation_year} ({form.alumni.last_rombel_name || '-'})
                </p>
              </div>
              <button type="button" onClick={() => setForm(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status Alumni Saat Ini</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setForm({ ...form, status_category: opt })}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition cursor-pointer ${
                        form.status_category === opt
                          ? 'bg-[#0F2540] text-white border-[#0F2540]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{labels.inst}</label>
                  <input
                    value={form.institution_name}
                    onChange={(e) => setForm({ ...form, institution_name: e.target.value })}
                    placeholder={labels.instPlaceholder}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{labels.role}</label>
                  <input
                    value={form.major_or_role}
                    onChange={(e) => setForm({ ...form, major_or_role: e.target.value })}
                    placeholder={labels.rolePlaceholder}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Mulai</label>
                  <input
                    value={form.entry_year_or_start}
                    onChange={(e) => setForm({ ...form, entry_year_or_start: e.target.value })}
                    placeholder="2025"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kota Domisili Saat Ini</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Sumenep / Surabaya"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Survei</label>
                  <input
                    type="date"
                    value={form.survey_date}
                    onChange={(e) => setForm({ ...form, survey_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. WA / HP Terbaru</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Terbaru</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="alumni@email.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Relevansi Pendidikan</label>
                  <select
                    value={form.relevance}
                    onChange={(e) => setForm({ ...form, relevance: e.target.value as TracerStudyRelevance })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">- Pilih -</option>
                    {RELEVANCE_OPTIONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kisaran Penghasilan (Opsional)</label>
                  <select
                    value={form.monthly_income}
                    onChange={(e) => setForm({ ...form, monthly_income: e.target.value as TracerStudyIncome })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">- Pilih -</option>
                    {INCOME_OPTIONS.map((inc) => (
                      <option key={inc} value={inc}>{inc}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kepuasan terhadap Sekolah</label>
                  <div className="flex items-center gap-1 pt-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setForm({ ...form, satisfaction: form.satisfaction === star ? 0 : star })}
                        className="p-1 cursor-pointer"
                        aria-label={`Beri nilai ${star} bintang`}
                      >
                        <Star
                          className={`w-6 h-6 transition ${
                            star <= form.satisfaction ? 'text-amber-400 fill-amber-400' : 'text-slate-300 hover:text-amber-300'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="text-xs font-mono text-slate-500 ml-1">
                      {form.satisfaction > 0 ? `${form.satisfaction}/5` : '-'}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Saran / Masukan untuk {schoolName}</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={form.feedback}
                  onChange={(e) => setForm({ ...form, feedback: e.target.value })}
                  placeholder="Kesan, pesan, atau saran pengembangan kurikulum/layanan sekolah..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.sync_to_alumni}
                  onChange={(e) => setForm({ ...form, sync_to_alumni: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Sinkronkan ringkasan aktivitas &amp; kontak terbaru ke Database Alumni
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="px-4 py-2 text-sm bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {saving ? 'Menyimpan...' : 'Simpan Tracer Study'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleting && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F2540]">Hapus Data Tracer Study?</h3>
            <p className="text-xs text-slate-600">
              Catatan tracer study untuk <span className="font-semibold text-slate-800">{deleting.full_name}</span> akan dihapus. Data induk alumni tetap tersimpan aman.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleting(null)} className="px-3.5 py-2 text-xs font-medium bg-slate-100 rounded-lg cursor-pointer">
                Batal
              </button>
              <button type="button" onClick={handleDelete} className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer">
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

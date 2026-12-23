import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import { Users, UserPlus, ArrowRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateTimeID } from '../../lib/format';
import type { ActivityLog, AcademicYear, NavModule, Semester } from '../../types';

interface DashboardData {
  stats: {
    total_students: number;
    male: number;
    female: number;
    active: number;
    transfer_in: number;
    transfer_out: number;
    graduated: number;
    alumni: number;
    rombels: number;
  };
  byClass: Array<{ name: string; Laki: number; Perempuan: number; Total: number }>;
  byGender: Array<{ name: string; value: number }>;
  attendanceTrend: Array<{ date: string; fullDate: string; Hadir: number; Sakit: number; Izin: number; Alpa: number }>;
  attSummary: { hadir: number; sakit: number; izin: number; alpa: number; total: number; rate: number };
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  recentLogs: ActivityLog[];
}

export function DashboardModule({ onNavigate }: { onNavigate: (m: NavModule) => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-72 bg-white border border-slate-200 rounded-xl" />
          <div className="lg:col-span-4 h-72 bg-white border border-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-center">
        <p className="text-sm text-rose-700 font-medium">{error || 'Data dashboard tidak tersedia.'}</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] rounded-lg hover:bg-[#173358] cursor-pointer"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  const statItems = [
    { label: 'Total Seluruh Siswa', value: data.stats.total_students, sub: 'Tercatat di Buku Induk', accent: 'text-[#0F2540]' },
    { label: 'Siswa Aktif', value: data.stats.active, sub: `Dari ${data.stats.rombels} rombel aktif`, accent: 'text-emerald-700' },
    { label: 'Laki-laki', value: data.stats.male, sub: `${data.stats.total_students ? Math.round((data.stats.male / data.stats.total_students) * 100) : 0}% dari total`, accent: 'text-[#0F2540]' },
    { label: 'Perempuan', value: data.stats.female, sub: `${data.stats.total_students ? Math.round((data.stats.female / data.stats.total_students) * 100) : 0}% dari total`, accent: 'text-[#0F2540]' },
    { label: 'Pindahan Masuk', value: data.stats.transfer_in, sub: 'Mutasi masuk tercatat', accent: 'text-sky-700' },
    { label: 'Pindahan Keluar', value: data.stats.transfer_out, sub: 'Mutasi keluar tercatat', accent: 'text-amber-700' },
    { label: 'Siswa Lulus / Alumni', value: data.stats.graduated, sub: `${data.stats.alumni} data di arsip alumni`, accent: 'text-[#0F2540]' },
    { label: 'Tingkat Kehadiran', value: `${data.attSummary.rate}%`, sub: `${data.attSummary.hadir} hadir dari ${data.attSummary.total} sesi`, accent: 'text-emerald-700' },
  ];

  const PIE_COLORS = ['#0F2540', '#059669'];

  return (
    <div className="space-y-6">
      {/* Page Title Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-700">
            Tahun Ajaran Aktif {data.activeYear?.year_name || '-'} · Semester {data.activeSemester?.name || '-'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2540] tracking-tight mt-0.5">
            Ringkasan Administrasi Peserta Didik
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {data.stats.total_students === 0 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiFetch('/api/demo/seed', { method: 'POST' });
                  await load();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Gagal memuat data contoh.');
                }
              }}
              className="px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
            >
              Muat Data Contoh (6 Siswa)
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('siswa')}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Kelola Siswa</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid (Single-elevation flat borders, tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statItems.map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-2 ${item.accent}`}>
              {item.value}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bar Chart: Students by Class Level */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F2540]">Jumlah Siswa Berdasarkan Tingkat Kelas</h2>
              <p className="text-xs text-slate-500 mt-0.5">Perbandingan peserta didik laki-laki dan perempuan aktif</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">{data.stats.rombels} rombel</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byClass} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Laki" name="Laki-laki" fill="#0F2540" radius={[6, 6, 0, 0]} maxBarSize={42} />
                <Bar dataKey="Perempuan" name="Perempuan" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Donut Chart: Gender Ratio */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div>
            <h2 className="text-base font-bold text-[#0F2540]">Proporsi Jenis Kelamin</h2>
            <p className="text-xs text-slate-500 mt-0.5">Seluruh peserta didik terdaftar</p>
          </div>
          <div className="h-56 w-full flex-1 mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.byGender}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  {data.byGender.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Rasio L : P</span>
            <span className="font-mono font-semibold tabular-nums text-[#0F2540]">
              {data.stats.male} : {data.stats.female}
            </span>
          </div>
        </div>
      </div>

      {/* Attendance Trend & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F2540]">Statistik Kehadiran 7 Hari Terakhir</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hadir {data.attSummary.hadir} · Sakit {data.attSummary.sakit} · Izin {data.attSummary.izin} · Alpa {data.attSummary.alpa}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('absensi')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Isi Absensi</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.attendanceTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="Hadir" stroke="#059669" fill="#059669" fillOpacity={0.14} strokeWidth={2} />
                <Area type="monotone" dataKey="Sakit" stroke="#D97706" fill="#D97706" fillOpacity={0.1} strokeWidth={2} />
                <Area type="monotone" dataKey="Izin" stroke="#0284C7" fill="#0284C7" fillOpacity={0.08} strokeWidth={2} />
                <Area type="monotone" dataKey="Alpa" stroke="#DC2626" fill="#DC2626" fillOpacity={0.08} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-bold text-[#0F2540]">Aktivitas Terbaru</h2>
              <p className="text-xs text-slate-500 mt-0.5">Jejak perubahan data & akses pengguna</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('log-aktivitas')}
              className="text-xs font-semibold text-[#0F2540] hover:text-emerald-700 cursor-pointer whitespace-nowrap"
            >
              Lihat Semua
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-64">
            {data.recentLogs.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                <Users className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                Belum ada aktivitas tercatat.
              </div>
            ) : (
              data.recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F2540] truncate">{log.action} · {log.module}</span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatDateTimeID(log.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{log.description}</p>
                  <p className="text-[11px] text-slate-400">{log.user_name}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

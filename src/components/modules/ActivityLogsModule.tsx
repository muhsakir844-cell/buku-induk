import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateTimeID } from '../../lib/format';
import type { ActivityLog } from '../../types';

const MODULES = ['Semua', 'Autentikasi', 'Siswa', 'Tahun Ajaran', 'Rombel', 'Absensi', 'Kartu Siswa', 'Pindahan', 'Kenaikan Kelas', 'Alumni', 'Backup', 'Pengaturan', 'Pengguna', 'Sistem'];

export function ActivityLogsModule() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [q, setQ] = useState('');
  const [mod, setMod] = useState('Semua');

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (mod !== 'Semua') params.set('module', mod);
      apiFetch<ActivityLog[]>(`/api/logs?${params.toString()}`).then(setLogs).catch(() => undefined);
    }, 150);
    return () => clearTimeout(t);
  }, [q, mod]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F2540]">Log Aktivitas & Audit Sistem</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Rekam jejak login, perubahan data siswa, import Excel, absensi, mutasi, kelulusan, backup, dan restore.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama pengguna, aksi, atau deskripsi..." className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <select value={mod} onChange={(e) => setMod(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
          {MODULES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Pengguna</th>
                <th className="px-4 py-3 font-semibold">Modul & Aksi</th>
                <th className="px-4 py-3 font-semibold">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr><td colSpan={4} className="px-4 py-10 text-center text-slate-500 text-sm">Tidak ada catatan aktivitas.</td></tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">{formatDateTimeID(l.created_at)}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-[#0F2540] text-xs">{l.user_name}</p>
                      <p className="text-[11px] font-mono text-slate-400">{l.user_role}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                      <span className="font-semibold text-emerald-700">{l.module}</span> · {l.action}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">{l.description}</td>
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

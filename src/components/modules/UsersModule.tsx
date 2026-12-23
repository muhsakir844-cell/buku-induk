import React, { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { ROLE_LABELS, formatDateTimeID } from '../../lib/format';
import type { PublicUser, Role, RoleKey, Rombel } from '../../types';
import { useToast } from '../ui/ToastProvider';

export function UsersModule({ currentUser }: { currentUser: PublicUser }) {
  const { notify, confirm } = useToast();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PublicUser | null>(null);

  const [form, setForm] = useState({
    username: '',
    full_name: '',
    email: '',
    phone: '',
    role_key: 'operator' as RoleKey,
    assigned_rombel_id: '',
    password: '',
    is_active: true,
  });

  const load = async () => {
    const [uRes, meta] = await Promise.all([
      apiFetch<{ users: PublicUser[]; roles: Role[] }>('/api/users'),
      apiFetch<{ rombels: Rombel[] }>('/api/meta/classes-rombels'),
    ]);
    setUsers(uRes.users);
    setRoles(uRes.roles);
    setRombels(meta.rombels);
  };

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ username: '', full_name: '', email: '', phone: '', role_key: 'operator', assigned_rombel_id: '', password: '', is_active: true });
    setShowModal(true);
  };

  const openEdit = (u: PublicUser) => {
    setEditing(u);
    setForm({
      username: u.username,
      full_name: u.full_name,
      email: u.email,
      phone: u.phone,
      role_key: u.role_key,
      assigned_rombel_id: u.assigned_rombel_id ? String(u.assigned_rombel_id) : '',
      password: '',
      is_active: u.is_active,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/users/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...form,
            assigned_rombel_id: form.assigned_rombel_id ? Number(form.assigned_rombel_id) : null,
            new_password: form.password || undefined,
          }),
        });
        notify('success', 'Akun Diperbarui', `Data ${form.full_name} berhasil disimpan.`);
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            assigned_rombel_id: form.assigned_rombel_id ? Number(form.assigned_rombel_id) : null,
          }),
        });
        notify('success', 'Akun Dibuat', `Pengguna ${form.username} siap digunakan.`);
      }
      setShowModal(false);
      load();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : '');
    }
  };

  const handleDelete = async (u: PublicUser) => {
    const ok = await confirm({
      title: 'Hapus Akun Pengguna?',
      message: `Akun ${u.username} (${u.full_name}) akan dihapus permanen dan sesi loginnya diakhiri.`,
      confirmLabel: 'Hapus Akun',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      notify('success', 'Akun Dihapus', `${u.username} telah dihapus.`);
      load();
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : '');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Manajemen Pengguna & Hak Akses</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola akun Super Admin, Admin Sekolah/Madrasah, Operator, dan Wali Kelas beserta pembatasan rombel.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-2 cursor-pointer">
          <Plus className="w-4 h-4" /> Tambah Pengguna
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Nama & Username</th>
                <th className="px-4 py-3 font-semibold">Hak Akses</th>
                <th className="px-4 py-3 font-semibold">Rombel Binaan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Login Terakhir</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const rm = rombels.find((r) => r.id === u.assigned_rombel_id);
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F2540]">{u.full_name}</p>
                      <p className="text-xs font-mono text-slate-500">@{u.username} · {u.email || '-'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#0F2540]">{ROLE_LABELS[u.role_key]}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{rm?.rombel_name || '-'}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className={u.is_active ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                        {u.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{formatDateTimeID(u.last_login_at)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(u)} className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer">
                        <Pencil className="w-4 h-4" />
                      </button>
                      {u.id !== currentUser.id && (
                        <button type="button" onClick={() => handleDelete(u)} className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer ml-1">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-[100] bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0F2540]">{editing ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}</h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input required disabled={Boolean(editing)} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hak Akses</label>
                  <select value={form.role_key} onChange={(e) => setForm({ ...form, role_key: e.target.value as RoleKey })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {roles.map((r) => <option key={r.role_key} value={r.role_key}>{r.role_name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP</label>
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>
              {form.role_key === 'wali_kelas' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Binaan</label>
                  <select value={form.assigned_rombel_id} onChange={(e) => setForm({ ...form, assigned_rombel_id: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    <option value="">-- Pilih Rombel --</option>
                    {rombels.map((r) => <option key={r.id} value={r.id}>{r.rombel_name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editing ? 'Reset Password Baru (kosongkan jika tidak diubah)' : 'Password (min. 8 karakter)'}
                </label>
                <input
                  type="password"
                  required={!editing}
                  minLength={editing ? 0 : 8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {editing && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-4 h-4 accent-emerald-600" />
                  Akun Aktif
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg cursor-pointer">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

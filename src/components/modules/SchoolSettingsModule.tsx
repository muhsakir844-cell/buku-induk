import React, { useEffect, useState } from 'react';
import { Save, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { DEFAULT_LOGO, DEFAULT_PRINCIPAL_PHOTO } from '../../lib/format';
import type { ApplicationSettings, PublicUser, SchoolProfile } from '../../types';
import { useToast } from '../ui/ToastProvider';

export function SchoolSettingsModule({
  user,
  onUpdated,
}: {
  user: PublicUser;
  onUpdated: () => void;
}) {
  const { notify } = useToast();
  const isSuper = user.role_key === 'super_admin';
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [settings, setSettings] = useState<ApplicationSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'logo' | 'principal_photo' | 'principal_signature' | 'school_stamp' | null>(null);

  const load = async () => {
    const sp = await apiFetch<SchoolProfile>('/api/school-profile');
    setProfile(sp);
    if (isSuper) {
      const st = await apiFetch<ApplicationSettings>('/api/settings');
      setSettings(st);
    }
  };

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await apiFetch('/api/school-profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      if (isSuper && settings) {
        await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(settings),
        });
      }
      notify('success', 'Pengaturan Disimpan', 'Identitas lembaga dan konfigurasi aplikasi telah diperbarui.');
      onUpdated();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAsset = async (field: 'logo' | 'principal_photo' | 'principal_signature' | 'school_stamp', file: File) => {
    setUploadingField(field);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ url: string }>(`/api/school-profile/upload/${field}`, {
        method: 'POST',
        body: fd,
      });
      setProfile((p) => {
        if (!p) return p;
        if (field === 'logo') return { ...p, logo_url: res.url };
        if (field === 'principal_photo') return { ...p, principal_photo_url: res.url };
        if (field === 'principal_signature') return { ...p, principal_signature_url: res.url };
        return { ...p, school_stamp_url: res.url };
      });
      notify('success', 'Aset Diperbarui', 'Gambar resmi lembaga berhasil diunggah.');
      onUpdated();
    } catch (err) {
      notify('error', 'Gagal Upload', err instanceof Error ? err.message : '');
    } finally {
      setUploadingField(null);
    }
  };

  const handleRemoveAsset = async (field: 'principal_signature' | 'school_stamp') => {
    setUploadingField(field);
    try {
      await apiFetch(`/api/school-profile/upload/${field}`, { method: 'DELETE' });
      setProfile((p) => {
        if (!p) return p;
        if (field === 'principal_signature') return { ...p, principal_signature_url: '' };
        return { ...p, school_stamp_url: '' };
      });
      notify('success', 'Aset Dihapus', field === 'principal_signature' ? 'Tanda tangan kepala sekolah dihapus.' : 'Stempel madrasah dihapus.');
      onUpdated();
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : '');
    } finally {
      setUploadingField(null);
    }
  };

  if (!profile) {
    return <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  return (
    <form onSubmit={handleSaveProfile} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Identitas Sekolah / Madrasah</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Digunakan secara otomatis pada kop surat laporan formal, biodata siswa, dan kartu pelajar QR.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </button>
      </div>

      {/* Visual Assets Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="flex items-center gap-4">
          <img
            src={profile.logo_url || DEFAULT_LOGO}
            alt="Logo Lembaga"
            className="w-20 h-20 object-contain rounded-lg border border-slate-200 p-1.5 bg-white shrink-0"
          />
          <div>
            <p className="text-sm font-bold text-[#0F2540]">Logo Sekolah / Madrasah</p>
            <p className="text-xs text-slate-500 mt-0.5">Format PNG/JPG/WEBP, tampil pada sidebar, laporan & kartu.</p>
            <label className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer ${uploadingField === 'logo' ? 'opacity-60 pointer-events-none' : ''}`}>
              <Upload className="w-3.5 h-3.5" /> {uploadingField === 'logo' ? 'Mengunggah...' : 'Ganti Logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleUploadAsset('logo', file);
                }}
              />
            </label>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <img
            src={profile.principal_photo_url || DEFAULT_PRINCIPAL_PHOTO}
            alt="Foto Kepala Sekolah"
            className="w-16 h-20 object-cover rounded-lg border border-slate-200 bg-slate-100 shrink-0"
          />
          <div>
            <p className="text-sm font-bold text-[#0F2540]">Foto Kepala Sekolah/Madrasah</p>
            <p className="text-xs text-slate-500 mt-0.5">{profile.principal_name}</p>
            <label className={`mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer ${uploadingField === 'principal_photo' ? 'opacity-60 pointer-events-none' : ''}`}>
              <Upload className="w-3.5 h-3.5" /> {uploadingField === 'principal_photo' ? 'Mengunggah...' : 'Ganti Foto'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleUploadAsset('principal_photo', file);
                }}
              />
            </label>
          </div>
        </div>

        {/* Tanda Tangan Kepala Sekolah */}
        <div className="flex items-center gap-4">
          <div className="w-24 h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
            {profile.principal_signature_url ? (
              <img
                src={profile.principal_signature_url}
                alt="Tanda Tangan Kepala Sekolah"
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <span className="text-[10px] text-slate-400 text-center leading-tight">Belum ada TTD</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F2540]">Tanda Tangan Kepala</p>
            <p className="text-xs text-slate-500 mt-0.5">Disarankan PNG transparan. Tampil di Kartu Siswa & laporan.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer ${uploadingField === 'principal_signature' ? 'opacity-60 pointer-events-none' : ''}`}>
                <Upload className="w-3.5 h-3.5" /> {uploadingField === 'principal_signature' ? 'Mengunggah...' : 'Upload TTD'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleUploadAsset('principal_signature', file);
                  }}
                />
              </label>
              {profile.principal_signature_url && (
                <button
                  type="button"
                  disabled={uploadingField === 'principal_signature'}
                  onClick={() => handleRemoveAsset('principal_signature')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Stempel Madrasah / Sekolah */}
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
            {profile.school_stamp_url ? (
              <img
                src={profile.school_stamp_url}
                alt="Stempel Madrasah"
                className="max-w-full max-h-full object-contain"
              />
            ) : (
              <span className="text-[10px] text-slate-400 text-center leading-tight">Belum ada Stempel</span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F2540]">Stempel Sekolah / Madrasah</p>
            <p className="text-xs text-slate-500 mt-0.5">Disarankan PNG transparan. Otomatis bertumpuk rapi dengan TTD di Kartu Siswa.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer ${uploadingField === 'school_stamp' ? 'opacity-60 pointer-events-none' : ''}`}>
                <Upload className="w-3.5 h-3.5" /> {uploadingField === 'school_stamp' ? 'Mengunggah...' : 'Upload Stempel'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleUploadAsset('school_stamp', file);
                  }}
                />
              </label>
              {profile.school_stamp_url && (
                <button
                  type="button"
                  disabled={uploadingField === 'school_stamp'}
                  onClick={() => handleRemoveAsset('school_stamp')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Live Preview of Combined Signature + Stamp */}
        {(profile.principal_signature_url || profile.school_stamp_url) && (
          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#0F2540]">Pratinjau Pengesahan (Stempel & Tanda Tangan)</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Tampilan ini akan otomatis dipakai pada Kartu Pelajar QR.</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-2.5 text-center self-start sm:self-auto">
              <p className="text-[10px] text-slate-600">{profile.principal_signature_text || 'Kepala Sekolah/Madrasah'},</p>
              <div className="relative h-14 w-36 mx-auto flex items-center justify-center">
                {profile.school_stamp_url && (
                  <img
                    src={profile.school_stamp_url}
                    alt="Stempel"
                    className="h-14 w-14 object-contain opacity-85 mix-blend-multiply absolute left-2 top-0 pointer-events-none"
                  />
                )}
                {profile.principal_signature_url && (
                  <img
                    src={profile.principal_signature_url}
                    alt="TTD"
                    className="max-h-12 max-w-[116px] object-contain mix-blend-multiply relative z-10"
                  />
                )}
              </div>
              <p className="text-[11px] font-bold text-[#0F2540] underline leading-tight">{profile.principal_name}</p>
              {profile.principal_nip && <p className="text-[9px] font-mono text-slate-500">NIP. {profile.principal_nip}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Institutional Details */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Input label="Nama Sekolah / Madrasah" value={profile.name} onChange={(v) => setProfile({ ...profile, name: v })} />
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Jenjang</label>
          <select value={profile.level} onChange={(e) => setProfile({ ...profile, level: e.target.value as SchoolProfile['level'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="MI/SD">MI / SD</option>
            <option value="MTs/SMP">MTs / SMP</option>
            <option value="MA/SMA/SMK">MA / SMA / SMK</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Status Sekolah</label>
          <select value={profile.status} onChange={(e) => setProfile({ ...profile, status: e.target.value as SchoolProfile['status'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="Negeri">Negeri</option>
            <option value="Swasta">Swasta</option>
          </select>
        </div>
        <Input label="NPSN" value={profile.npsn} onChange={(v) => setProfile({ ...profile, npsn: v })} mono />
        <Input label="NSM" value={profile.nsm} onChange={(v) => setProfile({ ...profile, nsm: v })} mono />
        <Input label="Nomor Telepon" value={profile.phone} onChange={(v) => setProfile({ ...profile, phone: v })} mono />
        <Input label="Email Lembaga" value={profile.email} onChange={(v) => setProfile({ ...profile, email: v })} />
        <Input label="Website" value={profile.website} onChange={(v) => setProfile({ ...profile, website: v })} />
        <Input label="Kode Pos" value={profile.postal_code} onChange={(v) => setProfile({ ...profile, postal_code: v })} mono />
        <div className="sm:col-span-2 lg:col-span-3">
          <Input label="Alamat Lengkap" value={profile.address} onChange={(v) => setProfile({ ...profile, address: v })} />
        </div>
        <Input label="Desa / Kelurahan" value={profile.village} onChange={(v) => setProfile({ ...profile, village: v })} />
        <Input label="Kecamatan" value={profile.district} onChange={(v) => setProfile({ ...profile, district: v })} />
        <Input label="Kabupaten / Kota" value={profile.city} onChange={(v) => setProfile({ ...profile, city: v })} />
        <Input label="Provinsi" value={profile.province} onChange={(v) => setProfile({ ...profile, province: v })} />
        <Input label="Nama Kepala Sekolah/Madrasah" value={profile.principal_name} onChange={(v) => setProfile({ ...profile, principal_name: v })} />
        <Input label="NIP Kepala Sekolah" value={profile.principal_nip} onChange={(v) => setProfile({ ...profile, principal_nip: v })} mono />
        <div className="sm:col-span-2 lg:col-span-3">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Teks Kop Surat Atas</label>
          <textarea
            rows={2}
            value={profile.letterhead_text}
            onChange={(e) => setProfile({ ...profile, letterhead_text: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Super Admin Security & Application Settings */}
      {isSuper && settings && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0F2540]">Konfigurasi Keamanan & Sistem</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Session Timeout (Menit)"
              type="number"
              value={String(settings.session_timeout_minutes)}
              onChange={(v) => setSettings({ ...settings, session_timeout_minutes: Number(v) || 60 })}
              mono
            />
            <Input
              label="Batas Maks. Upload (MB)"
              type="number"
              value={String(settings.max_upload_mb)}
              onChange={(v) => setSettings({ ...settings, max_upload_mb: Number(v) || 5 })}
              mono
            />
            <Input
              label="Jumlah Kartu per Halaman"
              type="number"
              value={String(settings.card_per_page)}
              onChange={(v) => setSettings({ ...settings, card_per_page: Number(v) || 4 })}
              mono
            />
          </div>
        </div>
      )}
    </form>
  );
}

function Input({ label, value, onChange, type = 'text', mono = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; mono?: boolean }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 ${mono ? 'font-mono tabular-nums' : ''}`}
      />
    </div>
  );
}

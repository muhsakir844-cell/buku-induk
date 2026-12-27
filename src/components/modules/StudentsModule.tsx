import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Eye,
  Pencil,
  Trash2,
  Printer,
  Upload,
  X,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  FileText,
  History,
  RefreshCw,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { compressStudentPhoto } from '../../lib/imageUtils';
import {
  DEFAULT_FEMALE_PHOTO,
  DEFAULT_LOGO,
  DEFAULT_MALE_PHOTO,
  formatBytes,
  formatDateID,
  statusColorText,
} from '../../lib/format';
import type { PublicUser, Rombel, SchoolClass, SchoolProfile, StudentFull, StudentStatus, StudentStatusHistory } from '../../types';
import { useToast } from '../ui/ToastProvider';

interface MetaData {
  classes: SchoolClass[];
  rombels: Rombel[];
}

const STATUS_OPTIONS: StudentStatus[] = [
  'Aktif',
  'Lulus',
  'Pindah',
  'Keluar',
  'Pindahan Masuk',
  'Pindahan Keluar',
  'Tinggal Kelas',
  'Alumni',
  'Nonaktif',
];

const EMPTY_FORM = {
  nis: '',
  nisn: '',
  full_name: '',
  nickname: '',
  gender: 'L' as 'L' | 'P',
  birth_place: '',
  birth_date: '',
  religion: 'Islam',
  nationality: 'Indonesia',
  child_order: 1,
  siblings_count: 1,
  daily_language: 'Bahasa Indonesia',
  phone: '',
  email: '',
  photo_url: '',
  previous_school: '',
  previous_certificate_no: '',
  previous_school_nis: '',
  entry_date: new Date().toISOString().slice(0, 10),
  entry_year: new Date().getFullYear(),
  accepted_class: 'VII',
  status: 'Aktif' as StudentStatus,
  current_rombel_id: '',
  kk_number: '',
  nik: '',
  birth_certificate_no: '',
  kip_number: '',
  pkh_number: '',
  kks_number: '',
  bpjs_number: '',
  family: {
    father_name: '', father_nik: '', father_education: 'SMA/SMK', father_occupation: '', father_income: '', father_phone: '',
    mother_name: '', mother_nik: '', mother_education: 'SMA/SMK', mother_occupation: '', mother_income: '', mother_phone: '',
    guardian_name: '', guardian_relation: '', guardian_phone: '',
  },
  address: {
    full_address: '', rt_rw: '', village: '', district: '', city: '', province: '', postal_code: '', distance_to_school: '', transportation: '',
  },
};

export function StudentsModule({ user, school }: { user: PublicUser; school: SchoolProfile | null }) {
  const { notify, confirm } = useToast();
  const canEdit = ['super_admin', 'admin_sekolah', 'operator'].includes(user.role_key);
  const canDelete = ['super_admin', 'admin_sekolah'].includes(user.role_key);

  const [meta, setMeta] = useState<MetaData>({ classes: [], rombels: [] });
  const [items, setItems] = useState<StudentFull[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [filterClass, setFilterClass] = useState('');
  const [filterRombel, setFilterRombel] = useState('');
  const [filterStatus, setFilterStatus] = useState('Aktif');
  const [filterYear, setFilterYear] = useState('');
  const [sortBy, setSortBy] = useState('full_name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Detail & Form views
  const [selectedStudent, setSelectedStudent] = useState<StudentFull | null>(null);
  const [statusHistory, setStatusHistory] = useState<StudentStatusHistory[]>([]);
  const [loadingStatusHist, setLoadingStatusHist] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusForm, setStatusForm] = useState({
    status: 'Pindah' as 'Aktif' | 'Pindah' | 'Keluar',
    change_date: new Date().toISOString().slice(0, 10),
    reason: '',
    notes: '',
  });
  const [savingStatus, setSavingStatus] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formTab, setFormTab] = useState<'identitas' | 'keluarga' | 'alamat' | 'pendidikan' | 'admin'>('identitas');
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [docType, setDocType] = useState('Akta Kelahiran');

  useEffect(() => {
    apiFetch<MetaData>('/api/meta/classes-rombels').then(setMeta).catch(() => undefined);
  }, []);

  const loadStatusHistory = useCallback(async (studentId: number) => {
    setLoadingStatusHist(true);
    try {
      const list = await apiFetch<StudentStatusHistory[]>(`/api/students/${studentId}/status-history`);
      setStatusHistory(list);
    } catch {
      setStatusHistory([]);
    } finally {
      setLoadingStatusHist(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudent?.id) {
      loadStatusHistory(selectedStudent.id);
    } else {
      setStatusHistory([]);
    }
  }, [selectedStudent?.id, loadStatusHistory]);

  const handleStatusChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) return;
    const ok = await confirm({
      title: 'Konfirmasi Perubahan Status',
      message: `Ubah status ${selectedStudent.full_name} dari ${selectedStudent.status} menjadi ${statusForm.status}? Seluruh data induk dan riwayat akademik tetap tersimpan.`,
      confirmLabel: 'Simpan Status',
    });
    if (!ok) return;
    setSavingStatus(true);
    try {
      await apiFetch(`/api/students/${selectedStudent.id}/status`, {
        method: 'POST',
        body: JSON.stringify(statusForm),
      });
      notify('success', 'Status Diperbarui', `Status ${selectedStudent.full_name} kini menjadi ${statusForm.status}.`);
      setSelectedStudent((prev) => (prev ? { ...prev, status: statusForm.status } : null));
      setShowStatusModal(false);
      setStatusForm((prev) => ({ ...prev, reason: '', notes: '' }));
      loadStatusHistory(selectedStudent.id);
      fetchStudents();
    } catch (err) {
      notify('error', 'Gagal Mengubah Status', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSavingStatus(false);
    }
  };

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '12',
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      if (q.trim()) params.set('q', q.trim());
      if (filterClass) params.set('class_id', filterClass);
      if (filterRombel) params.set('rombel_id', filterRombel);
      if (filterStatus !== 'Semua') params.set('status', filterStatus);
      if (filterYear) params.set('entry_year', filterYear);

      const res = await apiFetch<{ items: StudentFull[]; total: number; totalPages: number }>(
        `/api/students?${params.toString()}`
      );
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      notify('error', 'Gagal Memuat Siswa', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  }, [page, q, filterClass, filterRombel, filterStatus, filterYear, sortBy, sortDir, notify]);

  useEffect(() => {
    const timer = setTimeout(fetchStudents, 180);
    return () => clearTimeout(timer);
  }, [fetchStudents]);

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      current_rombel_id: meta.rombels[0] ? String(meta.rombels[0].id) : '',
    });
    setFormTab('identitas');
    setShowForm(true);
  };

  const openEdit = (st: StudentFull) => {
    setEditingId(st.id);
    setForm({
      nis: st.nis,
      nisn: st.nisn,
      full_name: st.full_name,
      nickname: st.nickname,
      gender: st.gender,
      birth_place: st.birth_place,
      birth_date: st.birth_date,
      religion: st.religion,
      nationality: st.nationality,
      child_order: st.child_order,
      siblings_count: st.siblings_count,
      daily_language: st.daily_language,
      phone: st.phone,
      email: st.email,
      photo_url: st.photo_url || '',
      previous_school: st.previous_school,
      previous_certificate_no: st.previous_certificate_no,
      previous_school_nis: st.previous_school_nis,
      entry_date: st.entry_date,
      entry_year: st.entry_year,
      accepted_class: st.accepted_class,
      status: st.status,
      current_rombel_id: st.current_rombel_id ? String(st.current_rombel_id) : '',
      kk_number: st.kk_number,
      nik: st.nik,
      birth_certificate_no: st.birth_certificate_no,
      kip_number: st.kip_number,
      pkh_number: st.pkh_number,
      kks_number: st.kks_number,
      bpjs_number: st.bpjs_number,
      family: st.family ? { ...EMPTY_FORM.family, ...st.family } : EMPTY_FORM.family,
      address: st.address ? { ...EMPTY_FORM.address, ...st.address } : EMPTY_FORM.address,
    });
    setFormTab('identitas');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        current_rombel_id: form.current_rombel_id ? Number(form.current_rombel_id) : null,
      };
      if (editingId) {
        const updated = await apiFetch<StudentFull>(`/api/students/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify('success', 'Data Diperbarui', `Data ${updated.full_name} berhasil disimpan.`);
        if (selectedStudent?.id === editingId) setSelectedStudent(updated);
      } else {
        const created = await apiFetch<StudentFull>('/api/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', 'Siswa Ditambahkan', `${created.full_name} berhasil terdaftar di Buku Induk.`);
      }
      setShowForm(false);
      fetchStudents();
    } catch (err) {
      notify('error', 'Gagal Menyimpan', err instanceof Error ? err.message : 'Periksa kembali data yang diinput.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (st: StudentFull) => {
    const ok = await confirm({
      title: 'Hapus Data Siswa?',
      message: `Data induk atas nama ${st.full_name} (NIS: ${st.nis}) beserta riwayat absensi dan dokumennya akan dihapus permanen.`,
      confirmLabel: 'Hapus Permanen',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/students/${st.id}`, { method: 'DELETE' });
      notify('success', 'Data Dihapus', `${st.full_name} telah dihapus.`);
      if (selectedStudent?.id === st.id) setSelectedStudent(null);
      fetchStudents();
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handlePhotoUpload = async (studentId: number, file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    try {
      const res = await apiFetch<{ photo_url: string }>(`/api/students/${studentId}/photo`, {
        method: 'POST',
        body: fd,
      });
      notify('success', 'Pasfoto Diperbarui', 'Foto profil siswa berhasil diunggah.');
      setSelectedStudent((prev) => (prev ? { ...prev, photo_url: res.photo_url } : null));
      fetchStudents();
    } catch (err) {
      notify('error', 'Gagal Upload Foto', err instanceof Error ? err.message : 'Periksa format file.');
    }
  };

  const handleFormPhotoPick = async (file: File) => {
    try {
      const compressed = await compressStudentPhoto(file);
      setForm((prev) => ({ ...prev, photo_url: compressed }));
      notify('success', 'Pasfoto Siap Disimpan', 'Klik Simpan Data Siswa untuk menyimpan perubahan foto.');
    } catch (err) {
      notify('error', 'Foto Tidak Valid', err instanceof Error ? err.message : 'Gunakan file JPG, PNG, atau WebP.');
    }
  };

  const handleDocUpload = async (studentId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('doc_type', docType);
    fd.append('doc_name', file.name);
    try {
      const doc = await apiFetch<StudentFull['documents'][number]>(`/api/students/${studentId}/documents`, {
        method: 'POST',
        body: fd,
      });
      notify('success', 'Dokumen Diunggah', `${doc.doc_name} berhasil disimpan.`);
      setSelectedStudent((prev) => (prev ? { ...prev, documents: [...prev.documents, doc] } : null));
    } catch (err) {
      notify('error', 'Gagal Upload Dokumen', err instanceof Error ? err.message : 'Periksa format dan ukuran file.');
    }
  };

  const handleDeleteDoc = async (studentId: number, docId: number) => {
    try {
      await apiFetch(`/api/students/${studentId}/documents/${docId}`, { method: 'DELETE' });
      notify('success', 'Dokumen Dihapus', 'Berkas pendukung telah dihapus.');
      setSelectedStudent((prev) =>
        prev ? { ...prev, documents: prev.documents.filter((d) => d.id !== docId) } : null
      );
    } catch (err) {
      notify('error', 'Gagal Menghapus', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  const handleExport = async () => {
    const params = new URLSearchParams();
    if (filterRombel) params.set('rombel_id', filterRombel);
    if (filterStatus !== 'Semua') params.set('status', filterStatus);
    try {
      await apiDownload(`/api/students/export/excel?${params.toString()}`, 'data-siswa.xlsx');
      notify('success', 'Export Excel Berhasil', 'File data siswa telah diunduh.');
    } catch (err) {
      notify('error', 'Export Gagal', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    }
  };

  // Detail Profile View (also serves as formal printable Biodata!)
  if (selectedStudent) {
    const st = selectedStudent;
    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedStudent(null)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F2540] hover:text-emerald-700 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Daftar Siswa</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStatusForm({
                      status: st.status === 'Aktif' ? 'Pindah' : 'Aktif',
                      change_date: new Date().toISOString().slice(0, 10),
                      reason: '',
                      notes: '',
                    });
                    setShowStatusModal(true);
                  }}
                  className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-emerald-700" />
                  <span>Ubah Status</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(st)}
                  className="px-3.5 py-2 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  <span>Edit Data</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2540] hover:bg-[#173358] rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Biodata</span>
            </button>
          </div>
        </div>

        {/* Printable Institutional Sheet */}
        <div className="print-surface bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-8">
          {/* Formal Letterhead (Visible on print) */}
          <div className="hidden print:flex items-center gap-4 border-b-2 border-[#0F2540] pb-4 mb-4">
            <img src={school?.logo_url || DEFAULT_LOGO} alt="Logo" className="w-16 h-16 object-contain" />
            <div className="text-center flex-1">
              <p className="text-xs uppercase tracking-wider">{school?.letterhead_text?.split('\n')[0] || ''}</p>
              <p className="text-lg font-bold text-[#0F2540]">{school?.name}</p>
              <p className="text-xs text-slate-600">{school?.address}, {school?.district}, {school?.city} · NPSN: {school?.npsn}</p>
            </div>
          </div>

          {/* Profile Header */}
          <div className="flex flex-col sm:flex-row items-start gap-6 border-b border-slate-200 pb-6">
            <div className="relative group shrink-0">
              <img
                src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                alt={st.full_name}
                referrerPolicy="no-referrer"
                className="w-28 h-36 object-cover rounded-lg border border-slate-200 bg-slate-100"
              />
              {canEdit && (
                <label className="no-print mt-2 inline-flex items-center justify-center gap-1.5 w-full px-2 py-1 text-[11px] font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>Ganti Foto</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handlePhotoUpload(st.id, e.target.files[0])}
                  />
                </label>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className={statusColorText(st.status)}>{st.status}</span>
                <span>·</span>
                <span>Rombel {st.rombel_name || '-'}</span>
                <span>·</span>
                <span>TA {st.academic_year_name || '-'}</span>
              </div>
              <h2 className="text-2xl font-bold text-[#0F2540] mt-1">{st.full_name}</h2>
              <p className="text-sm font-mono tabular-nums text-slate-600 mt-1">
                NIS {st.nis} · NISN {st.nisn} · NIK {st.nik || '-'}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-slate-100 text-xs">
                <div>
                  <p className="text-slate-500">Jenis Kelamin</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{st.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Tempat, Tgl Lahir</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{st.birth_place || '-'}, {formatDateID(st.birth_date)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Agama</p>
                  <p className="font-semibold text-slate-900 mt-0.5">{st.religion || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Tahun Masuk</p>
                  <p className="font-semibold font-mono tabular-nums text-slate-900 mt-0.5">{st.entry_year}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Structured Biodata Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 text-sm">
            <div>
              <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">A. Identitas & Administrasi</h3>
              <dl className="grid grid-cols-5 gap-y-2 gap-x-2 text-xs">
                <dt className="col-span-2 text-slate-500">Nama Panggilan</dt><dd className="col-span-3 font-medium">{st.nickname || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Kewarganegaraan</dt><dd className="col-span-3 font-medium">{st.nationality}</dd>
                <dt className="col-span-2 text-slate-500">Anak ke / Bersaudara</dt><dd className="col-span-3 font-medium tabular-nums">{st.child_order} dari {st.siblings_count}</dd>
                <dt className="col-span-2 text-slate-500">Bahasa Sehari-hari</dt><dd className="col-span-3 font-medium">{st.daily_language || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Nomor HP / Email</dt><dd className="col-span-3 font-medium">{st.phone || '-'} / {st.email || '-'}</dd>
                <dt className="col-span-2 text-slate-500">NIK Siswa</dt><dd className="col-span-3 font-mono tabular-nums">{st.nik || '-'}</dd>
                <dt className="col-span-2 text-slate-500">No. Kartu Keluarga</dt><dd className="col-span-3 font-mono tabular-nums">{st.kk_number || '-'}</dd>
                <dt className="col-span-2 text-slate-500">No. Akta Lahir</dt><dd className="col-span-3 font-mono tabular-nums">{st.birth_certificate_no || '-'}</dd>
                <dt className="col-span-2 text-slate-500">KIP / PKH / KKS</dt><dd className="col-span-3 font-mono">{[st.kip_number, st.pkh_number, st.kks_number].filter(Boolean).join(' · ') || '-'}</dd>
                <dt className="col-span-2 text-slate-500">No. BPJS / KIS</dt><dd className="col-span-3 font-mono tabular-nums">{st.bpjs_number || '-'}</dd>
              </dl>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">B. Riwayat Pendidikan & Alamat</h3>
              <dl className="grid grid-cols-5 gap-y-2 gap-x-2 text-xs">
                <dt className="col-span-2 text-slate-500">Asal Sekolah</dt><dd className="col-span-3 font-medium">{st.previous_school || '-'}</dd>
                <dt className="col-span-2 text-slate-500">No. Ijazah Asal</dt><dd className="col-span-3 font-mono">{st.previous_certificate_no || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Tanggal Masuk</dt><dd className="col-span-3 font-medium">{formatDateID(st.entry_date)}</dd>
                <dt className="col-span-2 text-slate-500">Diterima di Kelas</dt><dd className="col-span-3 font-medium">{st.accepted_class || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Alamat Lengkap</dt><dd className="col-span-3 font-medium">{st.address?.full_address || '-'}</dd>
                <dt className="col-span-2 text-slate-500">RT/RW, Desa</dt><dd className="col-span-3 font-medium">{st.address?.rt_rw || '-'}, {st.address?.village || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Kec / Kab / Prov</dt><dd className="col-span-3 font-medium">{[st.address?.district, st.address?.city, st.address?.province].filter(Boolean).join(', ') || '-'}</dd>
                <dt className="col-span-2 text-slate-500">Jarak / Transportasi</dt><dd className="col-span-3 font-medium">{st.address?.distance_to_school || '-'} · {st.address?.transportation || '-'}</dd>
              </dl>
            </div>

            <div className="lg:col-span-2">
              <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">C. Data Keluarga (Orang Tua / Wali)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 mb-1.5">Ayah Kandung</p>
                  <p className="text-slate-700">{st.family?.father_name || '-'}</p>
                  <p className="font-mono text-slate-500 mt-0.5">NIK: {st.family?.father_nik || '-'}</p>
                  <p className="text-slate-600 mt-0.5">{st.family?.father_education || '-'} · {st.family?.father_occupation || '-'}</p>
                  <p className="text-slate-600 mt-0.5">{st.family?.father_income || '-'}</p>
                  <p className="font-mono text-slate-600 mt-0.5">HP: {st.family?.father_phone || '-'}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 mb-1.5">Ibu Kandung</p>
                  <p className="text-slate-700">{st.family?.mother_name || '-'}</p>
                  <p className="font-mono text-slate-500 mt-0.5">NIK: {st.family?.mother_nik || '-'}</p>
                  <p className="text-slate-600 mt-0.5">{st.family?.mother_education || '-'} · {st.family?.mother_occupation || '-'}</p>
                  <p className="text-slate-600 mt-0.5">{st.family?.mother_income || '-'}</p>
                  <p className="font-mono text-slate-600 mt-0.5">HP: {st.family?.mother_phone || '-'}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900 mb-1.5">Wali Murid</p>
                  <p className="text-slate-700">{st.family?.guardian_name || 'Tidak ada'}</p>
                  {st.family?.guardian_name && (
                    <>
                      <p className="text-slate-600 mt-0.5">Hubungan: {st.family?.guardian_relation || '-'}</p>
                      <p className="font-mono text-slate-600 mt-0.5">HP: {st.family?.guardian_phone || '-'}</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Rombel History */}
          <div>
            <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3">D. Riwayat Rombongan Belajar</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Tahun Ajaran</th>
                    <th className="py-2 pr-4 font-semibold">Rombel</th>
                    <th className="py-2 pr-4 font-semibold">Peristiwa</th>
                    <th className="py-2 pr-4 font-semibold">Catatan</th>
                    <th className="py-2 font-semibold">Tanggal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {st.rombel_history.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 pr-4 font-mono tabular-nums">{h.academic_year_name}</td>
                      <td className="py-2 pr-4 font-semibold text-[#0F2540]">{h.rombel_name}</td>
                      <td className="py-2 pr-4">{h.action_type}</td>
                      <td className="py-2 pr-4 text-slate-600">{h.notes}</td>
                      <td className="py-2 font-mono tabular-nums text-slate-500">{formatDateID(h.recorded_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Documents section (hidden in print) */}
          <div className="no-print">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2 mb-3">
              <h3 className="text-sm font-bold text-[#0F2540]">E. Dokumen Pendukung</h3>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option>Akta Kelahiran</option>
                    <option>Kartu Keluarga</option>
                    <option>Ijazah Sebelumnya</option>
                    <option>Surat Pindah</option>
                    <option>KIP / PKH / KKS</option>
                    <option>Lainnya</option>
                  </select>
                  <label className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Berkas</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleDocUpload(st.id, e.target.files[0])}
                    />
                  </label>
                </div>
              )}
            </div>
            {st.documents.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">Belum ada dokumen pendukung yang diunggah.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {st.documents.map((doc) => (
                  <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-[#0F2540] hover:underline truncate block"
                        >
                          {doc.doc_name}
                        </a>
                        <p className="text-[11px] text-slate-500">{doc.doc_type} · {formatBytes(doc.file_size)} · {formatDateID(doc.uploaded_at)}</p>
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(st.id, doc.id)}
                        className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                        aria-label="Hapus dokumen"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Status Change History */}
          <div>
            <h3 className="text-sm font-bold text-[#0F2540] border-b border-slate-200 pb-2 mb-3 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <span>F. Riwayat Perubahan Status</span>
            </h3>
            {loadingStatusHist ? (
              <p className="text-xs text-slate-500 py-2">Memuat riwayat status...</p>
            ) : statusHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">Belum ada riwayat perubahan status tercatat.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">Tanggal</th>
                      <th className="py-2 pr-4 font-semibold">Perubahan</th>
                      <th className="py-2 pr-4 font-semibold">Alasan / Catatan</th>
                      <th className="py-2 font-semibold">Petugas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statusHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 pr-4 font-mono tabular-nums text-slate-600">{formatDateID(h.change_date)}</td>
                        <td className="py-2 pr-4 font-semibold text-[#0F2540]">
                          {h.from_status} → {h.to_status}
                        </td>
                        <td className="py-2 pr-4 text-slate-600">
                          {[h.reason, h.notes].filter(Boolean).join(' · ') || '-'}
                        </td>
                        <td className="py-2 text-slate-500">{h.recorded_by || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Print Signature Block */}
          <div className="hidden print:flex justify-end pt-10">
            <div className="text-center text-xs w-64">
              <p>{school?.city}, {formatDateID(new Date().toISOString())}</p>
              <p className="mt-1">Kepala {school?.name},</p>
              <div className="h-16" />
              <p className="font-bold underline">{school?.principal_name}</p>
              <p className="font-mono">NIP. {school?.principal_nip}</p>
            </div>
          </div>
        </div>

        {/* Status Change Modal */}
        {showStatusModal && (
          <div className="no-print fixed inset-0 z-[105] bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-[#0F2540]">Ubah Status Siswa</h3>
                <button type="button" onClick={() => setShowStatusModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleStatusChangeSubmit} className="space-y-4">
                <div className="p-3 rounded-lg bg-slate-50 text-xs text-slate-700">
                  <p className="font-semibold text-[#0F2540]">{st.full_name}</p>
                  <p>Status saat ini: <span className={statusColorText(st.status)}>{st.status}</span></p>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status Baru</label>
                  <select
                    value={statusForm.status}
                    onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value as 'Aktif' | 'Pindah' | 'Keluar' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Pindah">Pindah (ke sekolah/madrasah lain)</option>
                    <option value="Keluar">Keluar (berhenti sebelum lulus)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Perubahan</label>
                  <input
                    type="date"
                    required
                    value={statusForm.change_date}
                    onChange={(e) => setStatusForm({ ...statusForm, change_date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan</label>
                  <input
                    required
                    value={statusForm.reason}
                    onChange={(e) => setStatusForm({ ...statusForm, reason: e.target.value })}
                    placeholder="Contoh: Pindah domisili, mengundurkan diri, dll."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Tambahan</label>
                  <textarea
                    rows={2}
                    value={statusForm.notes}
                    onChange={(e) => setStatusForm({ ...statusForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Data siswa tidak akan dihapus. Perubahan dicatat otomatis dalam riwayat status.
                  Untuk kelulusan, gunakan menu Kenaikan &amp; Kelulusan.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowStatusModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">
                    Batal
                  </button>
                  <button type="submit" disabled={savingStatus} className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer">
                    {savingStatus ? 'Menyimpan...' : 'Simpan Status'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Siswa Aktif & Buku Induk</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Total <span className="font-mono font-semibold tabular-nums">{total}</span> peserta didik sesuai filter {filterStatus === 'Semua' ? 'semua status' : `status ${filterStatus}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Siswa</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama, NIS, NISN, atau nama ayah..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
          />
        </div>
        <div className="lg:col-span-2">
          <select
            value={filterClass}
            onChange={(e) => {
              setFilterClass(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Kelas</option>
            {meta.classes.map((c) => (
              <option key={c.id} value={c.id}>Kelas {c.level_name}</option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2">
          <select
            value={filterRombel}
            onChange={(e) => {
              setFilterRombel(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Semua Rombel</option>
            {meta.rombels.map((r) => (
              <option key={r.id} value={r.id}>{r.rombel_name}</option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2">
          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="Semua">Semua Status</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2">
          <input
            type="number"
            value={filterYear}
            onChange={(e) => {
              setFilterYear(e.target.value);
              setPage(1);
            }}
            placeholder="Tahun masuk"
            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold w-12">Foto</th>
                <th className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('nis')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F2540]">
                    NIS / NISN / NIK <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => toggleSort('full_name')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F2540]">
                    Nama Peserta Didik <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-3 font-semibold">L/P</th>
                <th className="px-4 py-3 font-semibold">Rombel</th>
                <th className="px-4 py-3 font-semibold">Masuk</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-4 py-4">
                      <div className="h-5 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500 text-sm">
                    Tidak ditemukan data siswa yang sesuai dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                items.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-2.5">
                      <img
                        src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                        alt={st.full_name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-11 object-cover rounded border border-slate-200 bg-slate-100"
                      />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      <div className="font-semibold text-[#0F2540]">{st.nis}</div>
                      <div className="text-slate-500">{st.nisn || '-'}</div>
                      <div className="text-[11px] text-slate-400">NIK: {st.nik || '-'}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedStudent(st)}
                        className="font-semibold text-[#0F2540] hover:text-emerald-700 text-left cursor-pointer"
                      >
                        {st.full_name}
                      </button>
                      <p className="text-xs text-slate-500">{st.birth_place || '-'}, {formatDateID(st.birth_date)}</p>
                    </td>
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-700">{st.gender}</td>
                    <td className="px-4 py-2.5 text-xs font-semibold text-[#0F2540] whitespace-nowrap">{st.rombel_name || '-'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">{st.entry_year}</td>
                    <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                      <span className={statusColorText(st.status)}>{st.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedStudent(st)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2540] hover:bg-slate-100 rounded-lg cursor-pointer"
                          title="Detail Profil"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(st)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                            title="Edit Siswa"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(st)}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Hapus Siswa"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Halaman <span className="font-mono font-semibold tabular-nums">{page}</span> dari{' '}
            <span className="font-mono font-semibold tabular-nums">{totalPages}</span> · Total{' '}
            <span className="font-mono font-semibold tabular-nums">{total}</span> siswa
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Multi-Tab Modal */}
      {showForm && (
        <div className="no-print fixed inset-0 z-[100] bg-slate-950/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F2540]">
                {editingId ? 'Edit Data Induk Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-3 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
              {[
                { id: 'identitas', label: 'Identitas Siswa' },
                { id: 'keluarga', label: 'Data Keluarga' },
                { id: 'alamat', label: 'Alamat & Jarak' },
                { id: 'pendidikan', label: 'Pendidikan & Rombel' },
                { id: 'admin', label: 'Administrasi' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFormTab(t.id as typeof formTab)}
                  className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    formTab === t.id
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-[#0F2540]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6">
              {formTab === 'identitas' && (
                <div className="space-y-5">
                  {/* Pasfoto Upload Section */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                    <img
                      src={form.photo_url || (form.gender === 'P' ? DEFAULT_FEMALE_PHOTO : DEFAULT_MALE_PHOTO)}
                      alt="Pratinjau Pasfoto"
                      referrerPolicy="no-referrer"
                      className="w-20 h-26 object-cover rounded-lg border border-slate-300 bg-white shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <p className="text-xs font-bold text-[#0F2540]">Pasfoto Siswa (3×4)</p>
                        <p className="text-[11px] text-slate-500">
                          Unggah file JPG, PNG, atau WebP dari HP/komputer (otomatis dikompresi agar cepat dimuat).
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2540] hover:bg-[#173358] rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Foto</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleFormPhotoPick(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {form.photo_url && (
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, photo_url: '' }))}
                            className="px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                          >
                            Hapus Foto
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Field label="NIS *" value={form.nis} onChange={(v) => setForm({ ...form, nis: v })} required mono />
                  <Field label="NISN *" value={form.nisn} onChange={(v) => setForm({ ...form, nisn: v })} required mono />
                  <Field label="NIK Siswa" value={form.nik} onChange={(v) => setForm({ ...form, nik: v })} mono />
                  <Field label="Nama Lengkap *" value={form.full_name} onChange={(v) => setForm({ ...form, full_name: v })} required />
                  <Field label="Nama Panggilan" value={form.nickname} onChange={(v) => setForm({ ...form, nickname: v })} />
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                    <select
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="L">Laki-laki (L)</option>
                      <option value="P">Perempuan (P)</option>
                    </select>
                  </div>
                  <Field label="Tempat Lahir" value={form.birth_place} onChange={(v) => setForm({ ...form, birth_place: v })} />
                  <Field label="Tanggal Lahir" type="date" value={form.birth_date} onChange={(v) => setForm({ ...form, birth_date: v })} />
                  <Field label="Agama" value={form.religion} onChange={(v) => setForm({ ...form, religion: v })} />
                  <Field label="Kewarganegaraan" value={form.nationality} onChange={(v) => setForm({ ...form, nationality: v })} />
                  <Field label="Anak Keberapa" type="number" value={String(form.child_order)} onChange={(v) => setForm({ ...form, child_order: Number(v) || 1 })} />
                  <Field label="Jumlah Saudara" type="number" value={String(form.siblings_count)} onChange={(v) => setForm({ ...form, siblings_count: Number(v) || 0 })} />
                  <Field label="Bahasa Sehari-hari" value={form.daily_language} onChange={(v) => setForm({ ...form, daily_language: v })} />
                  <Field label="No. HP Siswa" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} mono />
                  <Field label="Email Siswa" type="email" value={form.email} onChange={(v) => setForm({ ...form, email: v })} />
                  </div>
                </div>
              )}

              {formTab === 'keluarga' && (
                <div className="space-y-6">
                  <div>
                    <h4 className="text-xs font-bold text-[#0F2540] mb-3">Data Ayah</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <Field label="Nama Ayah" value={form.family.father_name} onChange={(v) => setForm({ ...form, family: { ...form.family, father_name: v } })} />
                      <Field label="NIK Ayah" value={form.family.father_nik} onChange={(v) => setForm({ ...form, family: { ...form.family, father_nik: v } })} mono />
                      <Field label="Pendidikan Ayah" value={form.family.father_education} onChange={(v) => setForm({ ...form, family: { ...form.family, father_education: v } })} />
                      <Field label="Pekerjaan Ayah" value={form.family.father_occupation} onChange={(v) => setForm({ ...form, family: { ...form.family, father_occupation: v } })} />
                      <Field label="Penghasilan Ayah" value={form.family.father_income} onChange={(v) => setForm({ ...form, family: { ...form.family, father_income: v } })} />
                      <Field label="No. HP Ayah" value={form.family.father_phone} onChange={(v) => setForm({ ...form, family: { ...form.family, father_phone: v } })} mono />
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100">
                    <h4 className="text-xs font-bold text-[#0F2540] mb-3">Data Ibu</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <Field label="Nama Ibu" value={form.family.mother_name} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_name: v } })} />
                      <Field label="NIK Ibu" value={form.family.mother_nik} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_nik: v } })} mono />
                      <Field label="Pendidikan Ibu" value={form.family.mother_education} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_education: v } })} />
                      <Field label="Pekerjaan Ibu" value={form.family.mother_occupation} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_occupation: v } })} />
                      <Field label="Penghasilan Ibu" value={form.family.mother_income} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_income: v } })} />
                      <Field label="No. HP Ibu" value={form.family.mother_phone} onChange={(v) => setForm({ ...form, family: { ...form.family, mother_phone: v } })} mono />
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100">
                    <h4 className="text-xs font-bold text-[#0F2540] mb-3">Data Wali (Opsional)</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <Field label="Nama Wali" value={form.family.guardian_name} onChange={(v) => setForm({ ...form, family: { ...form.family, guardian_name: v } })} />
                      <Field label="Hubungan dengan Wali" value={form.family.guardian_relation} onChange={(v) => setForm({ ...form, family: { ...form.family, guardian_relation: v } })} />
                      <Field label="No. HP Wali" value={form.family.guardian_phone} onChange={(v) => setForm({ ...form, family: { ...form.family, guardian_phone: v } })} mono />
                    </div>
                  </div>
                </div>
              )}

              {formTab === 'alamat' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 lg:col-span-3">
                    <Field label="Alamat Lengkap" value={form.address.full_address} onChange={(v) => setForm({ ...form, address: { ...form.address, full_address: v } })} />
                  </div>
                  <Field label="RT / RW" value={form.address.rt_rw} onChange={(v) => setForm({ ...form, address: { ...form.address, rt_rw: v } })} />
                  <Field label="Desa / Kelurahan" value={form.address.village} onChange={(v) => setForm({ ...form, address: { ...form.address, village: v } })} />
                  <Field label="Kecamatan" value={form.address.district} onChange={(v) => setForm({ ...form, address: { ...form.address, district: v } })} />
                  <Field label="Kabupaten / Kota" value={form.address.city} onChange={(v) => setForm({ ...form, address: { ...form.address, city: v } })} />
                  <Field label="Provinsi" value={form.address.province} onChange={(v) => setForm({ ...form, address: { ...form.address, province: v } })} />
                  <Field label="Kode Pos" value={form.address.postal_code} onChange={(v) => setForm({ ...form, address: { ...form.address, postal_code: v } })} mono />
                  <Field label="Jarak Rumah ke Sekolah" value={form.address.distance_to_school} onChange={(v) => setForm({ ...form, address: { ...form.address, distance_to_school: v } })} />
                  <Field label="Transportasi" value={form.address.transportation} onChange={(v) => setForm({ ...form, address: { ...form.address, transportation: v } })} />
                </div>
              )}

              {formTab === 'pendidikan' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Field label="Asal Sekolah" value={form.previous_school} onChange={(v) => setForm({ ...form, previous_school: v })} />
                  <Field label="No. Ijazah Sebelumnya" value={form.previous_certificate_no} onChange={(v) => setForm({ ...form, previous_certificate_no: v })} mono />
                  <Field label="No. Induk Sekolah Asal" value={form.previous_school_nis} onChange={(v) => setForm({ ...form, previous_school_nis: v })} mono />
                  <Field label="Tanggal Masuk" type="date" value={form.entry_date} onChange={(v) => setForm({ ...form, entry_date: v })} />
                  <Field label="Tahun Masuk" type="number" value={String(form.entry_year)} onChange={(v) => setForm({ ...form, entry_year: Number(v) || 2025 })} mono />
                  <Field label="Diterima di Kelas" value={form.accepted_class} onChange={(v) => setForm({ ...form, accepted_class: v })} />
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel Saat Ini</label>
                    <select
                      value={form.current_rombel_id}
                      onChange={(e) => setForm({ ...form, current_rombel_id: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Belum ditentukan --</option>
                      {meta.rombels.map((r) => (
                        <option key={r.id} value={r.id}>{r.rombel_name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Status Siswa</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {formTab === 'admin' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <Field label="Nomor Kartu Keluarga (KK)" value={form.kk_number} onChange={(v) => setForm({ ...form, kk_number: v })} mono />
                  <Field label="NIK Siswa" value={form.nik} onChange={(v) => setForm({ ...form, nik: v })} mono />
                  <Field label="Nomor Akta Kelahiran" value={form.birth_certificate_no} onChange={(v) => setForm({ ...form, birth_certificate_no: v })} mono />
                  <Field label="Nomor KIP" value={form.kip_number} onChange={(v) => setForm({ ...form, kip_number: v })} mono />
                  <Field label="Nomor PKH" value={form.pkh_number} onChange={(v) => setForm({ ...form, pkh_number: v })} mono />
                  <Field label="Nomor KKS" value={form.kks_number} onChange={(v) => setForm({ ...form, kks_number: v })} mono />
                  <Field label="Nomor BPJS / KIS" value={form.bpjs_number} onChange={(v) => setForm({ ...form, bpjs_number: v })} mono />
                </div>
              )}

              <div className="mt-6 pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Data Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 ${mono ? 'font-mono tabular-nums' : ''}`}
      />
    </div>
  );
}

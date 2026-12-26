import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, GraduationCap, Loader2, Lock, Send, Star } from 'lucide-react';
import { db } from '../lib/firebase';
import type {
  TracerFormConfig,
  TracerStudyIncome,
  TracerStudyRelevance,
  TracerStudyStatus,
} from '../types';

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

function getLabels(status: TracerStudyStatus) {
  if (status === 'Melanjutkan Studi') {
    return {
      inst: 'Nama Kampus / Sekolah / Pesantren',
      role: 'Jurusan / Program Studi',
      instPh: 'Contoh: Universitas Airlangga / MAN 1 / Pondok Pesantren',
      rolePh: 'Contoh: Pendidikan Agama Islam / IPA / TKJ',
    };
  }
  if (status === 'Bekerja') {
    return {
      inst: 'Nama Perusahaan / Instansi / Sekolah',
      role: 'Jabatan / Posisi',
      instPh: 'Contoh: PT Telkom / MI Al-Falah',
      rolePh: 'Contoh: Staf Admin / Guru / Teknisi',
    };
  }
  if (status === 'Wirausaha') {
    return {
      inst: 'Nama Usaha / Toko / UMKM',
      role: 'Bidang Usaha',
      instPh: 'Contoh: Barokah Store / Kuliner',
      rolePh: 'Contoh: Perdagangan / Jasa / Kuliner',
    };
  }
  if (status === 'Kursus / Pelatihan') {
    return {
      inst: 'Nama Lembaga Pelatihan / Kursus',
      role: 'Program / Keahlian',
      instPh: 'Contoh: BLK / LPK Bahasa',
      rolePh: 'Contoh: Desain Grafis / Otomotif',
    };
  }
  return {
    inst: 'Instansi / Keterangan (Opsional)',
    role: 'Aktivitas / Rencana Saat Ini',
    instPh: 'Opsional',
    rolePh: 'Contoh: Persiapan kuliah / mencari kerja',
  };
}

function generateSubId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `tr_${Date.now()}_${rand}`;
}

export function PublicTracerFormPage() {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const preAlumniId = params.get('alumni');
  const preName = params.get('nama') || '';
  const preYear = params.get('tahun') || '';
  const preRombel = params.get('rombel') || '';
  const preNis = params.get('nis') || '';

  const [config, setConfig] = useState<TracerFormConfig | null>(null);
  const [loadingCfg, setLoadingCfg] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [fullName, setFullName] = useState(preName);
  const [gradYear, setGradYear] = useState(preYear || String(new Date().getFullYear()));
  const [lastRombel, setLastRombel] = useState(preRombel);
  const [nisNisn, setNisNisn] = useState(preNis);
  const [statusCategory, setStatusCategory] = useState<TracerStudyStatus>('Melanjutkan Studi');
  const [institutionName, setInstitutionName] = useState('');
  const [majorOrRole, setMajorOrRole] = useState('');
  const [entryYearOrStart, setEntryYearOrStart] = useState(preYear || String(new Date().getFullYear()));
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [relevance, setRelevance] = useState<TracerStudyRelevance>('');
  const [satisfaction, setSatisfaction] = useState<number>(0);
  const [monthlyIncome, setMonthlyIncome] = useState<TracerStudyIncome>('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    const loadConfig = async () => {
      try {
        const snap = await getDoc(doc(db, 'public_config', 'tracer_form'));
        if (!active) return;
        if (snap.exists()) {
          setConfig(snap.data() as TracerFormConfig);
        } else {
          setConfig({
            school_name: 'Sekolah / Madrasah',
            is_open: true,
            welcome_message: 'Mohon luangkan 1–2 menit untuk mengisi pendataan lulusan demi peningkatan mutu pendidikan kami.',
          });
        }
      } catch {
        if (!active) return;
        setConfig({
          school_name: 'Sekolah / Madrasah',
          is_open: true,
          welcome_message: 'Mohon luangkan 1–2 menit untuk mengisi pendataan lulusan demi peningkatan mutu pendidikan kami.',
        });
      } finally {
        if (active) setLoadingCfg(false);
      }
    };
    void loadConfig();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const nameClean = fullName.trim();
    const yearNum = Number(gradYear);
    if (nameClean.length < 2) {
      setErrorMsg('Mohon isi Nama Lengkap Anda.');
      return;
    }
    if (!Number.isInteger(yearNum) || yearNum < 1950 || yearNum > 2100) {
      setErrorMsg('Tahun Lulus harus berupa angka 4 digit yang valid (contoh: 2025).');
      return;
    }

    setSubmitting(true);
    try {
      const subId = generateSubId();
      const parsedAlumniId = preAlumniId && /^\d+$/.test(preAlumniId) ? Number(preAlumniId) : null;
      await setDoc(doc(db, 'tracer_submissions', subId), {
        id: subId,
        alumni_id: parsedAlumniId,
        nis_nisn: nisNisn.trim().slice(0, 60),
        full_name: nameClean.slice(0, 160),
        graduation_year: yearNum,
        last_rombel_name: lastRombel.trim().slice(0, 60),
        status_category: statusCategory,
        institution_name: institutionName.trim().slice(0, 180),
        major_or_role: majorOrRole.trim().slice(0, 160),
        entry_year_or_start: entryYearOrStart.trim().slice(0, 40),
        city: city.trim().slice(0, 100),
        phone: phone.trim().slice(0, 40),
        email: email.trim().slice(0, 140),
        relevance,
        satisfaction,
        monthly_income: monthlyIncome,
        survey_date: new Date().toISOString().slice(0, 10),
        feedback: feedback.trim().slice(0, 500),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission')) {
        setErrorMsg('Formulir saat ini sedang ditutup atau tidak dapat menerima kiriman. Silakan hubungi pihak sekolah.');
      } else {
        setErrorMsg('Gagal mengirim formulir. Periksa koneksi internet Anda lalu coba kembali.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetForAnother = () => {
    setFullName('');
    setLastRombel('');
    setNisNisn('');
    setInstitutionName('');
    setMajorOrRole('');
    setCity('');
    setPhone('');
    setEmail('');
    setRelevance('');
    setSatisfaction(0);
    setMonthlyIncome('');
    setFeedback('');
    setErrorMsg('');
    setSubmitted(false);
  };

  const labels = getLabels(statusCategory);
  const schoolName = config?.school_name || 'Sekolah / Madrasah';

  if (loadingCfg) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F2540]" /> Memuat formulir Tracer Study...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-4 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Header Card */}
        <div className="bg-[#0F2540] text-white rounded-2xl shadow-lg overflow-hidden">
          <div className="h-1.5 bg-emerald-500" />
          <div className="p-6 flex items-center gap-4">
            {config?.school_logo_url ? (
              <img
                src={config.school_logo_url}
                alt={`Logo ${schoolName}`}
                className="w-14 h-14 rounded-xl bg-white p-1.5 object-contain shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <GraduationCap className="w-8 h-8 text-emerald-300" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Kuesioner Tracer Study Alumni
              </p>
              <h1 className="text-xl sm:text-2xl font-bold leading-tight truncate">{schoolName}</h1>
              {config?.welcome_message && (
                <p className="text-xs text-slate-200 mt-1 leading-relaxed">{config.welcome_message}</p>
              )}
            </div>
          </div>
        </div>

        {/* Closed State */}
        {config && config.is_open === false ? (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-amber-700" />
            </div>
            <h2 className="text-lg font-bold text-[#0F2540]">Formulir Sedang Ditutup</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Pendataan Tracer Study Alumni {schoolName} saat ini sedang tidak menerima tanggapan baru. Terima kasih atas perhatian Anda.
            </p>
          </div>
        ) : submitted ? (
          /* Success State */
          <div className="bg-white border border-emerald-200 rounded-2xl shadow-sm p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#0F2540]">Terima Kasih, {fullName}!</h2>
              <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
                Jawaban Tracer Study Anda telah berhasil terkirim ke {schoolName} dan menunggu verifikasi admin. Semoga sukses selalu!
              </p>
            </div>
            <button
              type="button"
              onClick={resetForAnother}
              className="px-4 py-2 text-xs font-semibold text-[#0F2540] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Isi Formulir untuk Alumni Lain
            </button>
          </div>
        ) : (
          /* Form */
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-6">
            {errorMsg && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Section 1: Identity */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F2540] border-b border-slate-100 pb-2">1. Identitas Alumni</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sesuai ijazah"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Lulus <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    type="number"
                    min={1950}
                    max={2100}
                    value={gradYear}
                    onChange={(e) => setGradYear(e.target.value)}
                    placeholder="2025"
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Terakhir (Opsional)</label>
                  <input
                    value={lastRombel}
                    onChange={(e) => setLastRombel(e.target.value)}
                    placeholder="Contoh: IX-A / XII-IPA 1"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">NIS / NISN (Opsional)</label>
                  <input
                    value={nisNisn}
                    onChange={(e) => setNisNisn(e.target.value)}
                    placeholder="Membantu admin mencocokkan data Anda"
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Status & Activity */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F2540] border-b border-slate-100 pb-2">2. Status &amp; Aktivitas Saat Ini</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setStatusCategory(opt)}
                    className={`px-3 py-2.5 text-xs font-semibold rounded-lg border text-left transition cursor-pointer ${
                      statusCategory === opt
                        ? 'bg-[#0F2540] text-white border-[#0F2540] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{labels.inst}</label>
                  <input
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder={labels.instPh}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{labels.role}</label>
                  <input
                    value={majorOrRole}
                    onChange={(e) => setMajorOrRole(e.target.value)}
                    placeholder={labels.rolePh}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Mulai</label>
                  <input
                    value={entryYearOrStart}
                    onChange={(e) => setEntryYearOrStart(e.target.value)}
                    placeholder="2025"
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kota / Kabupaten Domisili</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Contoh: Sumenep / Surabaya"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Contact & Feedback */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[#0F2540] border-b border-slate-100 pb-2">3. Kontak &amp; Umpan Balik</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp / HP Aktif</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Aktif (Opsional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Relevansi Pendidikan</label>
                  <select
                    value={relevance}
                    onChange={(e) => setRelevance(e.target.value as TracerStudyRelevance)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                    value={monthlyIncome}
                    onChange={(e) => setMonthlyIncome(e.target.value as TracerStudyIncome)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">- Pilih -</option>
                    {INCOME_OPTIONS.map((inc) => (
                      <option key={inc} value={inc}>{inc}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tingkat Kepuasan terhadap {schoolName}
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setSatisfaction(satisfaction === star ? 0 : star)}
                      className="p-1 cursor-pointer"
                      aria-label={`Nilai ${star} bintang`}
                    >
                      <Star
                        className={`w-7 h-7 transition ${
                          star <= satisfaction ? 'text-amber-400 fill-amber-400' : 'text-slate-300 hover:text-amber-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs font-mono text-slate-500 ml-1">
                    {satisfaction > 0 ? `${satisfaction} / 5` : 'Ketuk bintang'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Saran / Masukan untuk {schoolName}
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Kesan, pesan, atau saran untuk kemajuan sekolah/madrasah..."
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {submitting ? 'Mengirim Jawaban...' : 'Kirim Jawaban Tracer Study'}
            </button>
            <p className="text-[11px] text-center text-slate-500">
              Data Anda dikirim secara aman dan hanya dapat dilihat oleh administrator {schoolName}.
            </p>
          </form>
        )}

        <p className="text-[11px] text-center text-slate-400 pb-4">
          {schoolName} · Sistem Tracer Study Alumni
        </p>
      </div>
    </div>
  );
}

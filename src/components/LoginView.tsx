import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ShieldCheck, ArrowRight, Cloud } from 'lucide-react';
import { auth, googleProvider, formatFriendlyFirebaseError } from '../lib/firebase';
import { CAMPUS_IMAGE, DEFAULT_LOGO } from '../lib/format';
import { useToast } from './ui/ToastProvider';

interface AuthStatusInfo {
  school: {
    name: string;
    level: string;
    npsn: string;
    logo_url: string;
    city: string;
    province: string;
  } | null;
  activeYear: { id: number; year_name: string } | null;
  activeSemester: { id: number; name: string } | null;
}

interface LoginViewProps {
  status: AuthStatusInfo;
  pendingEmail?: string | null;
  onLogout?: () => void;
}

export function LoginView({ status, pendingEmail, onLogout }: LoginViewProps) {
  const { notify } = useToast();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Berhasil Masuk', 'Memuat ruang kerja Buku Induk Digital...');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Jendela login Google ditutup sebelum selesai.');
      } else {
        setErrorMsg(formatFriendlyFirebaseError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const logoSrc = status.school?.logo_url || DEFAULT_LOGO;

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Institutional Brand Showcase */}
      <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-[#0F2540] flex-col justify-between p-12 text-white">
        <img
          src={CAMPUS_IMAGE}
          alt="Gedung sekolah dan madrasah modern"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A1A2F] via-[#0F2540]/80 to-[#0F2540]/60" />

        <div className="relative z-10 flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-white p-1.5 shadow-lg shrink-0">
            <img src={logoSrc} alt="Logo Lembaga" className="w-full h-full object-contain rounded-lg" />
          </div>
          <div>
            <p className="text-xl font-bold tracking-tight text-white">Buku Induk Digital</p>
            <p className="text-sm text-slate-200/90">Sistem Informasi Administrasi Data Peserta Didik</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-semibold text-emerald-300 tracking-wider mb-3">
            {status.school?.level || 'MI/SD · MTs/SMP · MA/SMA/SMK'}
          </p>
          <h1 className="text-4xl font-bold leading-tight text-white">
            Pengelolaan arsip induk peserta didik yang tertib, aman, dan terpadu.
          </h1>
          <p className="mt-4 text-base text-slate-200/90 leading-relaxed">
            Satu pusat administrasi untuk data induk siswa, rombongan belajar, absensi QR/Barcode, cetak kartu pelajar,
            mutasi, kelulusan, alumni, laporan formal, hingga backup database SQL/ZIP.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/15 pt-6">
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">Cloud</p>
              <p className="text-xs text-slate-300 mt-1">Firebase Firestore</p>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">4</p>
              <p className="text-xs text-slate-300 mt-1">Level Hak Akses</p>
            </div>
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-white">SQL / ZIP</p>
              <p className="text-xs text-slate-300 mt-1">Export & Arsip</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-300/90">
          <span>
            {status.school?.name || 'Buku Induk Digital'}
            {status.school?.npsn ? ` · NPSN ${status.school.npsn}` : ''}
          </span>
          <span>
            Tahun Ajaran {status.activeYear?.year_name || '2025/2026'} · {status.activeSemester?.name || 'Ganjil'}
          </span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-[#F4F7FA] lg:bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="flex lg:hidden items-center gap-3 mb-8">
            <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 p-1 shrink-0">
              <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="text-lg font-bold text-[#0F2540]">Buku Induk Digital</p>
              <p className="text-xs text-slate-600">{status.school?.name || 'Portal Sekolah / Madrasah'}</p>
            </div>
          </div>

          {pendingEmail ? (
            <div className="bg-white border border-amber-200 rounded-2xl p-6 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700">
                <ShieldCheck className="w-4 h-4" />
                <span>Menunggu Aktivasi Akun</span>
              </div>
              <h2 className="text-xl font-bold text-[#0F2540]">Akses Belum Diaktifkan</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Akun Google <span className="font-semibold text-slate-900">{pendingEmail}</span> berhasil masuk, namun
                belum diaktifkan oleh Super Admin sekolah. Silakan hubungi Super Admin untuk menetapkan peran
                (Admin Sekolah, Operator, atau Wali Kelas).
              </p>
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2.5 px-4 bg-[#0F2540] hover:bg-[#173358] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Keluar & Ganti Akun
              </button>
            </div>
          ) : (
            <>
              <div className="mb-7">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 mb-2">
                  <Cloud className="w-4 h-4" />
                  <span>Terhubung ke Firebase Cloud</span>
                </div>
                <h2 className="text-2xl font-bold text-[#0F2540]">Masuk ke Portal Sekolah</h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Gunakan akun Google resmi yang telah terdaftar sebagai Super Admin, Admin Sekolah, Operator, atau Wali Kelas.
                </p>
              </div>

              {errorMsg && (
                <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-3 px-4 bg-[#0F2540] hover:bg-[#173358] disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-3 cursor-pointer shadow-sm"
              >
                <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                  />
                </svg>
                <span>{loading ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
                <ArrowRight className="w-4 h-4 ml-auto" />
              </button>

              <p className="mt-6 text-xs text-slate-500 leading-relaxed">
                Akun administrator utama langsung aktif secara otomatis saat pertama kali masuk. Data disimpan aman di
                Firebase Firestore dengan aturan keamanan berbasis peran (RBAC).
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

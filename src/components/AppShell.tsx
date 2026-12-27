import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  FileSpreadsheet,
  CalendarRange,
  Layers,
  ClipboardCheck,
  IdCard,
  ArrowLeftRight,
  TrendingUp,
  GraduationCap,
  FileText,
  DatabaseBackup,
  Settings,
  UserCog,
  History,
  LogOut,
  Menu,
  X,
  KeyRound,
  ChevronDown,
  ChevronUp,
  UserMinus,
} from 'lucide-react';
import type { AcademicYear, NavModule, PublicUser, RoleKey, SchoolProfile, Semester } from '../types';
import { DEFAULT_LOGO, ROLE_LABELS } from '../lib/format';
import { apiFetch } from '../lib/api';
import { useToast } from './ui/ToastProvider';

interface NavGroup {
  label: string;
  items: Array<{
    id: NavModule;
    label: string;
    icon: React.FC<{ className?: string }>;
    roles: RoleKey[];
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Utama',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'admin_sekolah', 'operator', 'wali_kelas'] },
    ],
  },
  {
    label: 'Data Induk',
    items: [
      { id: 'siswa', label: 'Siswa Aktif', icon: Users, roles: ['super_admin', 'admin_sekolah', 'operator', 'wali_kelas'] },
      { id: 'import-excel', label: 'Import Excel', icon: FileSpreadsheet, roles: ['super_admin', 'admin_sekolah', 'operator'] },
      { id: 'tahun-ajaran', label: 'Tahun Ajaran', icon: CalendarRange, roles: ['super_admin', 'admin_sekolah'] },
      { id: 'rombel', label: 'Kelas & Rombel', icon: Layers, roles: ['super_admin', 'admin_sekolah'] },
    ],
  },
  {
    label: 'Akademik & Layanan',
    items: [
      { id: 'absensi', label: 'Absensi Siswa', icon: ClipboardCheck, roles: ['super_admin', 'admin_sekolah', 'wali_kelas'] },
      { id: 'kartu-siswa', label: 'Kartu Siswa QR', icon: IdCard, roles: ['super_admin', 'admin_sekolah', 'operator'] },
      { id: 'pindahan', label: 'Siswa Pindah', icon: ArrowLeftRight, roles: ['super_admin', 'admin_sekolah', 'operator'] },
      { id: 'siswa-keluar', label: 'Siswa Keluar', icon: UserMinus, roles: ['super_admin', 'admin_sekolah', 'operator'] },
      { id: 'kenaikan-kelas', label: 'Kenaikan & Kelulusan', icon: TrendingUp, roles: ['super_admin', 'admin_sekolah'] },
      { id: 'alumni', label: 'Data Alumni', icon: GraduationCap, roles: ['super_admin', 'admin_sekolah'] },
    ],
  },
  {
    label: 'Laporan & Sistem',
    items: [
      { id: 'laporan', label: 'Cetak Laporan', icon: FileText, roles: ['super_admin', 'admin_sekolah', 'operator', 'wali_kelas'] },
      { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup, roles: ['super_admin'] },
      { id: 'pengaturan', label: 'Identitas Lembaga', icon: Settings, roles: ['super_admin', 'admin_sekolah'] },
      { id: 'pengguna', label: 'Manajemen Pengguna', icon: UserCog, roles: ['super_admin'] },
      { id: 'log-aktivitas', label: 'Log Aktivitas', icon: History, roles: ['super_admin', 'admin_sekolah'] },
    ],
  },
];

interface AppShellProps {
  user: PublicUser;
  school: SchoolProfile | null;
  activeYear: AcademicYear | null;
  activeSemester: Semester | null;
  activeModule: NavModule;
  onSelectModule: (m: NavModule) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

function SidebarContentView({
  school,
  visibleGroups,
  activeModule,
  onSelect,
  onLogout,
  showClose,
  onClose,
}: {
  school: SchoolProfile | null;
  visibleGroups: NavGroup[];
  activeModule: NavModule;
  onSelect: (m: NavModule) => void;
  onLogout: () => void;
  showClose?: boolean;
  onClose?: () => void;
}) {
  const navRef = useRef<HTMLElement | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateScrollCue = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    setCanScrollUp(el.scrollTop > 8);
    setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 8);
  }, []);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    updateScrollCue();
    const raf = window.requestAnimationFrame(updateScrollCue);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollCue) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateScrollCue);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [updateScrollCue, visibleGroups.length]);

  const scrollByStep = (delta: number) => {
    navRef.current?.scrollBy({ top: delta, behavior: 'smooth' });
  };

  return (
    <div className="flex flex-col h-full bg-[#0F2540] text-slate-200 select-none">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-white p-1 shrink-0">
            <img
              src={school?.logo_url || DEFAULT_LOGO}
              alt="Logo Sekolah"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate leading-tight">Buku Induk Digital</p>
            <p className="text-[11px] text-emerald-300 truncate mt-0.5">{school?.level || 'MTs/SMP'}</p>
          </div>
        </div>
        {showClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white hover:bg-white/10 p-1.5 rounded-lg shrink-0 cursor-pointer"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Scrollable Navigation with Visible Scrollbar & Tap-to-Scroll Cues */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {canScrollUp && (
          <button
            type="button"
            onClick={() => scrollByStep(-180)}
            className="absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium text-emerald-200 bg-gradient-to-b from-[#0F2540] via-[#0F2540]/95 to-transparent hover:text-white cursor-pointer"
            aria-label="Gulir menu ke atas"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Menu di atas</span>
          </button>
        )}

        <nav
          ref={navRef}
          onScroll={updateScrollCue}
          className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4 space-y-5 overscroll-contain"
        >
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">{group.label}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelect(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white font-semibold'
                          : 'text-slate-200/85 hover:bg-[#173358] hover:text-white font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-300/80'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {canScrollDown && (
          <button
            type="button"
            onClick={() => scrollByStep(180)}
            className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-1 pt-5 pb-1.5 text-[11px] font-medium text-emerald-200 bg-gradient-to-t from-[#0F2540] via-[#0F2540]/95 to-transparent hover:text-white cursor-pointer"
            aria-label="Gulir menu ke bawah"
          >
            <span>Menu lainnya</span>
            <ChevronDown className="w-3.5 h-3.5 animate-bounce" />
          </button>
        )}
      </div>

      {/* Bottom logout */}
      <div className="p-3 border-t border-white/10 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-slate-200/85 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );
}

export function AppShell({
  user,
  school,
  activeYear,
  activeSemester,
  activeModule,
  onSelectModule,
  onLogout,
  children,
}: AppShellProps) {
  const { notify } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [showChangePass, setShowChangePass] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.roles.includes(user.role_key)),
  })).filter((g) => g.items.length > 0);

  const activeItemLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeModule)?.label || 'Dashboard';

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      notify('success', 'Password Diperbarui', 'Password akun Anda telah berhasil diubah.');
      setShowChangePass(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      notify('error', 'Gagal Mengubah Password', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleSelectNav = (id: NavModule) => {
    onSelectModule(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FA]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 z-30">
        <SidebarContentView
          school={school}
          visibleGroups={visibleGroups}
          activeModule={activeModule}
          onSelect={handleSelectNav}
          onLogout={onLogout}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[82vw] h-full shadow-2xl z-10">
            <SidebarContentView
              school={school}
              visibleGroups={visibleGroups}
              activeModule={activeModule}
              onSelect={handleSelectNav}
              onLogout={onLogout}
              showClose
              onClose={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 bg-white border-b border-slate-200 h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0F2540] rounded-lg hover:bg-slate-100"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
                <span className="font-semibold text-[#0F2540] truncate">{school?.name || 'MTs Negeri 1 Nusantara'}</span>
                <span aria-hidden="true" className="hidden sm:inline">/</span>
                <span className="hidden sm:inline text-slate-600 truncate">{activeItemLabel}</span>
              </div>
              <p className="text-xs text-slate-500 truncate hidden sm:block">
                TA {activeYear?.year_name || '2025/2026'} · Semester {activeSemester?.name || 'Ganjil'}
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              className="flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#0F2540] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {user.full_name.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-semibold text-slate-900 max-w-[160px] truncate">{user.full_name}</p>
                <p className="text-[11px] text-slate-500">{ROLE_LABELS[user.role_key]}</p>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400" />
            </button>

            {profileMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setProfileMenuOpen(false)} />
                <div className="absolute right-0 top-12 z-20 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 truncate">{user.full_name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{ROLE_LABELS[user.role_key]} · @{user.username}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setShowChangePass(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-slate-500" />
                    <span>Ubah Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3.5 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Keluar</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Active Module Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Change Password Modal */}
      {showChangePass && (
        <div className="no-print fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-[#0F2540]">Ubah Password Akun</h3>
            <p className="text-xs text-slate-600 mt-1">Gunakan kombinasi minimal 8 karakter untuk menjaga keamanan akun.</p>
            <form onSubmit={handlePasswordChange} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password Saat Ini</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password Baru (min. 8 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePass(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPass}
                  className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingPass ? 'Menyimpan...' : 'Simpan Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './lib/firebase';
import { apiFetch, setUnauthorizedHandler } from './lib/api';
import { clearFirebaseBackendCache, type ExtendedPublicUser } from './lib/firebaseBackend';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastProvider, useToast } from './components/ui/ToastProvider';
import { LoginView } from './components/LoginView';
import { AppShell } from './components/AppShell';
import { DashboardModule } from './components/modules/DashboardModule';
import { StudentsModule } from './components/modules/StudentsModule';
import { ImportExcelModule } from './components/modules/ImportExcelModule';
import { AcademicYearsModule } from './components/modules/AcademicYearsModule';
import { RombelModule } from './components/modules/RombelModule';
import { AttendanceModule } from './components/modules/AttendanceModule';
import { StudentCardsModule } from './components/modules/StudentCardsModule';
import { TransfersModule } from './components/modules/TransfersModule';
import { WithdrawnStudentsModule } from './components/modules/WithdrawnStudentsModule';
import { PromotionModule } from './components/modules/PromotionModule';
import { AlumniModule } from './components/modules/AlumniModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { BackupModule } from './components/modules/BackupModule';
import { SchoolSettingsModule } from './components/modules/SchoolSettingsModule';
import { UsersModule } from './components/modules/UsersModule';
import { ActivityLogsModule } from './components/modules/ActivityLogsModule';
import { PublicTracerFormPage } from './components/PublicTracerFormPage';
import type { AcademicYear, NavModule, SchoolProfile, Semester } from './types';

function BukuIndukApp() {
  const { notify } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<ExtendedPublicUser | null>(null);
  const [school, setSchool] = useState<SchoolProfile | null>(null);
  const [activeYear, setActiveYear] = useState<AcademicYear | null>(null);
  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [authError, setAuthError] = useState('');

  const loadSessionContext = useCallback(async () => {
    setAuthError('');
    try {
      const me = await apiFetch<{
        user: ExtendedPublicUser;
        school: SchoolProfile | null;
        activeYear: AcademicYear | null;
        activeSemester: Semester | null;
      }>('/api/auth/me');
      setUser(me.user);
      setSchool(me.school);
      setActiveYear(me.activeYear);
      setActiveSemester(me.activeSemester);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal memuat profil pengguna.');
      setUser(null);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearFirebaseBackendCache();
      setUser(null);
    });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        await loadSessionContext();
      } else {
        clearFirebaseBackendCache();
        setUser(null);
        setSchool(null);
        setActiveYear(null);
        setActiveSemester(null);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [loadSessionContext]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      clearFirebaseBackendCache();
      setUser(null);
      setActiveModule('dashboard');
      notify('info', 'Telah Keluar', 'Sesi Anda telah diakhiri dengan aman.');
    } catch {
      // ignore
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0F2540] text-white">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold tracking-tight">Buku Induk Digital</p>
          <p className="text-xs text-slate-300">Menghubungkan ke Firebase Firestore...</p>
        </div>
      </div>
    );
  }

  const loginStatus = {
    school: school
      ? {
          name: school.name,
          level: school.level,
          npsn: school.npsn,
          logo_url: school.logo_url,
          city: school.city,
          province: school.province,
        }
      : null,
    activeYear: activeYear ? { id: activeYear.id, year_name: activeYear.year_name } : null,
    activeSemester: activeSemester ? { id: activeSemester.id, name: activeSemester.name } : null,
  };

  if (!user) {
    return (
      <>
        {authError && (
          <div className="fixed top-4 right-4 z-50 max-w-sm bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg p-3 shadow-md">
            {authError}
          </div>
        )}
        <LoginView status={loginStatus} />
      </>
    );
  }

  if (user.is_pending || !user.is_active) {
    return <LoginView status={loginStatus} pendingEmail={user.email} onLogout={handleLogout} />;
  }

  return (
    <AppShell
      user={user}
      school={school}
      activeYear={activeYear}
      activeSemester={activeSemester}
      activeModule={activeModule}
      onSelectModule={setActiveModule}
      onLogout={handleLogout}
    >
      {activeModule === 'dashboard' && <DashboardModule onNavigate={setActiveModule} />}
      {activeModule === 'siswa' && <StudentsModule user={user} school={school} />}
      {activeModule === 'import-excel' && <ImportExcelModule />}
      {activeModule === 'tahun-ajaran' && <AcademicYearsModule onYearChanged={loadSessionContext} />}
      {activeModule === 'rombel' && <RombelModule />}
      {activeModule === 'absensi' && <AttendanceModule school={school} />}
      {activeModule === 'kartu-siswa' && <StudentCardsModule school={school} activeYear={activeYear} />}
      {activeModule === 'pindahan' && <TransfersModule />}
      {activeModule === 'siswa-keluar' && <WithdrawnStudentsModule user={user} />}
      {activeModule === 'kenaikan-kelas' && <PromotionModule school={school} />}
      {activeModule === 'alumni' && <AlumniModule school={school} />}
      {activeModule === 'laporan' && <ReportsModule />}
      {activeModule === 'backup' && <BackupModule onRestored={loadSessionContext} />}
      {activeModule === 'pengaturan' && <SchoolSettingsModule user={user} onUpdated={loadSessionContext} />}
      {activeModule === 'pengguna' && <UsersModule currentUser={user} />}
      {activeModule === 'log-aktivitas' && <ActivityLogsModule />}
    </AppShell>
  );
}

export default function App() {
  const isPublicTracer =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('tracer') === '1';

  return (
    <ErrorBoundary>
      {isPublicTracer ? (
        <PublicTracerFormPage />
      ) : (
        <ToastProvider>
          <BukuIndukApp />
        </ToastProvider>
      )}
    </ErrorBoundary>
  );
}

import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';
import { formatFriendlyFirebaseError, isQuotaExceededError, firebaseConfig } from '../../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const msg = formatFriendlyFirebaseError(this.state.error);
    const quotaHit = isQuotaExceededError(this.state.error);

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FA] p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#0F2540]">Terjadi Gangguan Sistem</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{msg}</p>
          {quotaHit && (
            <p className="text-xs text-slate-500">
              Kelola database Anda di{' '}
              <a
                href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-700 underline"
              >
                Firebase Console
              </a>
              .
            </p>
          )}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F2540] hover:bg-[#173358] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Muat Ulang Aplikasi</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

import { Lock, LogOut, Moon, RefreshCw, ShieldAlert, Sun } from 'lucide-react';
import { BOOTSTRAP_ADMIN_EMAIL } from '../utils/attendance';

interface AccessDeniedScreenProps {
  email: string;
  reason: 'unregistered' | 'inactive' | 'unverified';
  checking: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onRetry: () => void;
  onSignOut: () => void;
}

export function AccessDeniedScreen({
  email,
  reason,
  checking,
  darkMode,
  onToggleDarkMode,
  onRetry,
  onSignOut,
}: AccessDeniedScreenProps) {
  const title =
    reason === 'inactive'
      ? 'Akses Akun Dinonaktifkan'
      : reason === 'unverified'
        ? 'Email Belum Terverifikasi'
        : 'Akses Dibatasi';

  const message =
    reason === 'inactive'
      ? 'Alamat email Anda terdaftar, tetapi saat ini dinonaktifkan oleh admin. Hubungi admin untuk mengaktifkan kembali akses.'
      : reason === 'unverified'
        ? 'Akun Google Anda belum memverifikasi alamat email ini. Verifikasi email terlebih dahulu lalu coba masuk kembali.'
        : 'Hanya alamat email yang telah didaftarkan oleh admin yang dapat mengakses aplikasi LokaKerja.';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 px-5 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          LokaKerja
        </span>
        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center justify-center">
            {reason === 'inactive' ? (
              <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400" />
            ) : (
              <Lock className="w-7 h-7 text-rose-600 dark:text-rose-400" />
            )}
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">{title}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{message}</p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 text-left">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              Email yang digunakan
            </p>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5 break-all">
              {email || '(tidak diketahui)'}
            </p>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Minta admin ({BOOTSTRAP_ADMIN_EMAIL}) untuk mendaftarkan email ini di tab{' '}
            <strong className="text-slate-700 dark:text-slate-300">Email Terdaftar</strong>.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              disabled={checking}
              onClick={onRetry}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              Periksa Ulang
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Ganti Akun
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

import React, { useState } from 'react';
import { Bell, LogOut, Moon, RefreshCw, Sun, Wifi, WifiOff } from 'lucide-react';
import { DEPARTMENTS, type Department, type UserProfilePrivate } from '../types/workspace';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  profile: UserProfilePrivate;
  darkMode: boolean;
  isOnline: boolean;
  pendingQueueCount: number;
  onSaveProfile: (updates: { displayName: string; department: Department }) => Promise<void>;
  onToggleDarkMode: () => void;
  onFlushOfflineQueue: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  darkMode,
  isOnline,
  pendingQueueCount,
  onSaveProfile,
  onToggleDarkMode,
  onFlushOfflineQueue,
  onSignOut,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [department, setDepartment] = useState<Department>(profile.department);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [browserNotifStatus, setBrowserNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await onSaveProfile({ displayName: displayName.trim() || profile.displayName, department });
      setNotice('Profil berhasil diperbarui.');
    } finally {
      setSaving(false);
    }
  };

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setBrowserNotifStatus(perm);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Pengaturan Ruang Kerja
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Kelola profil departemen, tampilan tema gelap, notifikasi, dan sinkronisasi offline.
        </p>
      </div>

      {/* Profile */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Profil & Departemen
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Departemen Utama
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value as Department)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Email akun Google (privat): {profile.email}
        </p>
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</span>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>

      {/* Appearance & Notifications */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-slate-900 dark:text-white">Mode Tampilan</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih mode gelap untuk kenyamanan kerja di pencahayaan rendah.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {darkMode ? 'Mode Terang' : 'Mode Gelap'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-slate-900 dark:text-white">Notifikasi Peramban</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Status saat ini:{' '}
              {browserNotifStatus === 'granted'
                ? 'Aktif'
                : browserNotifStatus === 'denied'
                  ? 'Diblokir di pengaturan peramban'
                  : browserNotifStatus === 'unsupported'
                    ? 'Tidak didukung perangkat ini'
                    : 'Belum diaktifkan'}
            </p>
          </div>
          {browserNotifStatus === 'default' && (
            <button
              type="button"
              onClick={requestNotifPermission}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              Aktifkan
            </button>
          )}
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {isOnline ? (
              <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5" />
            ) : (
              <WifiOff className="w-4 h-4 text-amber-500 mt-0.5" />
            )}
            <div>
              <h3 className="text-sm font-medium text-slate-900 dark:text-white">
                Sinkronisasi Offline
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {isOnline ? 'Terhubung ke cloud' : 'Mode offline aktif'} · {pendingQueueCount} perubahan menunggu sinkronisasi
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!isOnline || pendingQueueCount === 0}
            onClick={onFlushOfflineQueue}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sinkronkan Sekarang
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-slate-900 dark:text-white">
              Aplikasi Desktop & Seluler
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pasang LokaKerja di layar utama untuk akses cepat dan dukungan offline penuh.
            </p>
          </div>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Sign out */}
      <div className="pt-2 flex justify-end">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Keluar dari Akun
        </button>
      </div>
    </div>
  );
};

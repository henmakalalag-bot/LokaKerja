import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  HardHat,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
} from 'lucide-react';
import type { AllowedEmailRecord, UserProfilePrivate, WorkGroup } from '../types/workspace';
import { BOOTSTRAP_ADMIN_EMAIL, WORK_GROUP_META } from '../utils/attendance';
import { isValidEmailAddress, LIMITS, normalizeEmail } from '../utils/validation';
import {
  deleteAllowedEmail,
  registerAllowedEmail,
  subscribeAllowedEmails,
  updateAllowedEmail,
} from '../services/firestoreRepo';
import { ConfirmDialog } from './ConfirmDialog';

interface AllowedEmailsPanelProps {
  profile: UserProfilePrivate;
  isAdmin: boolean;
  canDeleteFiles?: boolean;
  onNotify: (msg: string) => void;
}

export function AllowedEmailsPanel({
  profile,
  isAdmin,
  canDeleteFiles = false,
  onNotify,
}: AllowedEmailsPanelProps) {
  const [items, setItems] = useState<AllowedEmailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Form state
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [workGroupInput, setWorkGroupInput] = useState<WorkGroup>('office');
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AllowedEmailRecord | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    setLoading(true);
    const unsub = subscribeAllowedEmails((list) => {
      setItems(list);
      setLoading(false);
    });
    return () => unsub();
  }, [isAdmin]);

  const activeCount = useMemo(() => items.filter((i) => i.active).length, [items]);
  const inactiveCount = useMemo(() => items.filter((i) => !i.active).length, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => {
      const hay = `${i.email} ${i.displayName || ''} ${i.note || ''} ${WORK_GROUP_META[i.workGroup].label}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, search]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const norm = normalizeEmail(emailInput);
    if (!isValidEmailAddress(norm)) {
      onNotify('Format alamat email tidak valid. Contoh: nama@perusahaan.com');
      return;
    }
    if (norm === BOOTSTRAP_ADMIN_EMAIL) {
      onNotify('Email Admin Utama sudah selalu diizinkan secara permanen.');
      return;
    }
    setSubmitting(true);
    try {
      await registerAllowedEmail({
        email: norm,
        displayName: nameInput.trim() || undefined,
        workGroup: workGroupInput,
        note: noteInput.trim() || undefined,
        addedByUid: profile.uid,
        addedByName: profile.displayName || 'Admin',
      });
      setEmailInput('');
      setNameInput('');
      setNoteInput('');
      onNotify(`Email ${norm} berhasil didaftarkan dan diizinkan mengakses aplikasi.`);
    } catch {
      onNotify('Gagal mendaftarkan email. Periksa koneksi lalu coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: AllowedEmailRecord) => {
    if (!isAdmin) return;
    setBusyEmail(item.email);
    try {
      await updateAllowedEmail(item.email, { active: !item.active });
      onNotify(
        !item.active
          ? `Akses ${item.email} diaktifkan kembali.`
          : `Akses ${item.email} dinonaktifkan sementara.`
      );
    } catch {
      onNotify(`Gagal memperbarui status ${item.email}.`);
    } finally {
      setBusyEmail(null);
    }
  };

  const handleChangeGroup = async (item: AllowedEmailRecord, group: WorkGroup) => {
    if (!isAdmin || item.workGroup === group) return;
    setBusyEmail(item.email);
    try {
      await updateAllowedEmail(item.email, { workGroup: group });
      onNotify(`Kelompok ${item.email} diubah ke ${WORK_GROUP_META[group].label}.`);
    } catch {
      onNotify(`Gagal mengubah kelompok ${item.email}.`);
    } finally {
      setBusyEmail(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canDeleteFiles || !deleteTarget) return;
    try {
      await deleteAllowedEmail(deleteTarget.email);
      onNotify(`Email ${deleteTarget.email} dihapus permanen dari daftar akses.`);
    } catch {
      onNotify(`Gagal menghapus ${deleteTarget.email}.`);
    } finally {
      setDeleteTarget(null);
    }
  };

  if (!isAdmin) return null;

  return (
    <div className="space-y-5">
      {/* Registration Form Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Daftarkan Email yang Diizinkan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hanya alamat email Google di daftar ini (aktif) yang dapat masuk dan membaca data LokaKerja.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium shrink-0">
            <span className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300 tabular-nums">
              {activeCount} aktif
            </span>
            {inactiveCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 tabular-nums">
                {inactiveCount} nonaktif
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Alamat Email Google *
            </label>
            <input
              type="email"
              required
              maxLength={LIMITS.email}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="nama@gmail.com"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Nama Karyawan (opsional)
            </label>
            <input
              type="text"
              maxLength={LIMITS.displayName}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
              Kelompok Awal
            </label>
            <select
              value={workGroupInput}
              onChange={(e) => setWorkGroupInput(e.target.value as WorkGroup)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="office">Kantor</option>
              <option value="field">Lapangan</option>
            </select>
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={submitting || !emailInput.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Menyimpan...' : 'Daftarkan Email'}
            </button>
          </div>

          <div className="md:col-span-12">
            <input
              type="text"
              maxLength={LIMITS.allowlistNote}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Catatan opsional (misal: Teknisi Site A, Staf Keuangan, dll.)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </form>
      </div>

      {/* Registered Email List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Daftar Email Terdaftar
          </p>
          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari email atau nama..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {/* Pinned Permanent Admin Row */}
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-50/40 dark:bg-blue-950/20">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-900 dark:text-white break-all">
                  {BOOTSTRAP_ADMIN_EMAIL}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  <ShieldCheck className="w-3 h-3" />
                  Admin Utama
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Selalu diizinkan masuk secara permanen dan tidak dapat dinonaktifkan.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0 w-fit">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Aktif Permanen
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Memuat daftar email terdaftar...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {search.trim()
                ? 'Tidak ada email yang cocok dengan pencarian.'
                : 'Belum ada email tambahan yang didaftarkan. Gunakan formulir di atas untuk menambahkan anggota.'}
            </div>
          ) : (
            filteredItems.map((item) => {
              const isBusy = busyEmail === item.email;
              return (
                <div
                  key={item.email}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white break-all">
                        {item.email}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                          item.active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        {item.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border ${WORK_GROUP_META[item.workGroup].badgeClass}`}
                      >
                        {WORK_GROUP_META[item.workGroup].shortLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.displayName ? `${item.displayName} · ` : ''}
                      {item.note ? `${item.note} · ` : ''}
                      Didaftarkan oleh {item.addedByName}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleChangeGroup(item, 'office')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        item.workGroup === 'office'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-indigo-50'
                      }`}
                    >
                      <Briefcase className="w-3 h-3" />
                      Kantor
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleChangeGroup(item, 'field')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        item.workGroup === 'field'
                          ? 'bg-orange-600 text-white border-orange-600'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-orange-50'
                      }`}
                    >
                      <HardHat className="w-3 h-3" />
                      Lapangan
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(item)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                        item.active
                          ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {item.active ? (
                        <>
                          <UserX className="w-3.5 h-3.5" />
                          Nonaktifkan
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Aktifkan
                        </>
                      )}
                    </button>
                    {canDeleteFiles && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(item)}
                        title="Hapus permanen email ini"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <ConfirmDialog
        open={canDeleteFiles && Boolean(deleteTarget)}
        title="Hapus Email dari Daftar Akses?"
        description={`Email "${deleteTarget?.email || ''}" akan dihapus permanen dan tidak lagi dapat masuk ke aplikasi LokaKerja.`}
        confirmLabel="Hapus Permanen"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

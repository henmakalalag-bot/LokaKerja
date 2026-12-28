import React from 'react';
import { Moon, Sun, FileText, Table2, Presentation, ShieldCheck, Clock, WifiOff } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  isSigningIn,
  notice,
  darkMode,
  onToggleDarkMode,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-[#0B1120]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            LokaKerja
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a href="#editor" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Editor Office
            </a>
            <a href="#kolaborasi" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Kolaborasi
            </a>
            <a href="#produktivitas" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Produktivitas
            </a>
            <a href="#keamanan" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Keamanan
            </a>
          </nav>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{darkMode ? 'Terang' : 'Gelap'}</span>
          </button>
        </div>
      </header>

      <main id="beranda" className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Word · Excel · PowerPoint · Google Drive
              </p>
              <h1
                className="mt-3 font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
                style={{ fontSize: 'clamp(2.2rem, 4vw, 3.35rem)', textWrap: 'balance' }}
              >
                Satu ruang kerja real-time untuk seluruh departemen.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                Sunting dokumen Microsoft Word, lembar Excel berformula, dan presentasi PowerPoint bersama tim secara serentak. Terhubung langsung ke Google Drive, lengkap dengan manajemen tugas, pelacakan waktu, notifikasi otomatis, dan sinkronisasi offline.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>{isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
                </button>
                <PWAInstallButton />
              </div>

              {notice && (
                <p
                  role="alert"
                  className="mt-4 text-sm text-red-600 dark:text-red-400"
                >
                  {notice}
                </p>
              )}

              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-lg">
                Masuk dengan akun Google membuka penyimpanan cloud aman dan akses Google Drive (membaca, membuka, serta menyimpan dokumen Office Anda) hanya dengan izin pengguna.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900 relative">
                <img
                  src="/src/assets/images/hero_workspace_collab_1798429613703.jpg"
                  alt="Tim lintas departemen bekerja kolaboratif di ruang kerja modern"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent flex items-end p-6">
                  <p className="text-sm font-medium text-white">
                    Produk · Rekayasa · Pemasaran · Keuangan · Operasional · SDM
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column capability strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-slate-200 dark:border-slate-800 pt-7">
            <div>
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white tabular-nums">3 Format</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Word, Excel & PowerPoint asli</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">Google Drive</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Impor & simpan file dua arah</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">Real-Time</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Presensi aktif & obrolan tim</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">Siap Offline</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">Antrean sinkronisasi otomatis</p>
            </div>
          </div>
        </section>

        {/* Office Suite Preview Section */}
        <section id="editor" className="max-w-7xl mx-auto px-6 py-12 lg:py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 aspect-[4/3]">
                <img
                  src="/src/assets/images/office_suite_layers_1798429614415.jpg"
                  alt="Tiga lapisan dokumen kolaboratif untuk Word, Excel, dan PowerPoint"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover dark:brightness-85 dark:contrast-105 transition-[filter] duration-200"
                />
              </div>
            </div>
            <div className="lg:col-span-7 space-y-8">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Penyunting dokumen Office langsung di peramban
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Tanpa berpindah aplikasi. Buka file .docx, .xlsx, dan .pptx dari komputer atau Google Drive, sunting bersama tim, lalu ekspor kembali dalam format asli.
                </p>
              </div>

              <div className="grid sm:grid-cols-3 gap-6">
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Dokumen Word
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pemformatan teks kaya, tabel, daftar, komentar kontekstual, riwayat versi, dan ekspor .docx.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Table2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Lembar Excel
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Multi-sheet, bilah formula (SUM, AVERAGE, IF, MIN, MAX), format Rupiah, dan ekspor .xlsx/.csv.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Presentation className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                  <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Slide PowerPoint
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Kanvas 16:9, pilihan tema, catatan pembicara, mode presentasi layar penuh, dan ekspor .pptx.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Secondary Features */}
        <section id="kolaborasi" className="max-w-7xl mx-auto px-6 py-12 lg:py-16 border-t border-slate-200 dark:border-slate-800">
          <div id="produktivitas" className="grid md:grid-cols-3 gap-8">
            <div className="space-y-2.5">
              <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Manajemen tugas & pelacakan waktu
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Kelola papan Kanban lintas departemen, jalankan timer langsung pada setiap tugas, dan pantau beban jam kerja melalui laporan analitik interaktif.
              </p>
            </div>
            <div className="space-y-2.5">
              <WifiOff className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Sinkronisasi offline & multi-platform
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Pasang sebagai aplikasi desktop atau seluler. Perubahan tetap tersimpan di penyimpanan lokal saat koneksi terputus dan disinkronkan otomatis begitu kembali online.
              </p>
            </div>
            <div id="keamanan" className="space-y-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Penyimpanan cloud & kontrol izin
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Data pribadi terisolasi, akses Google Drive disimpan di memori sementara selama sesi aktif, serta setiap perubahan atau penghapusan file meminta konfirmasi eksplisit.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>LokaKerja · Ruang Kerja Kolaborasi Tim</span>
          <span>Desktop & Seluler · Mode Gelap & Terang</span>
        </div>
      </footer>
    </div>
  );
};

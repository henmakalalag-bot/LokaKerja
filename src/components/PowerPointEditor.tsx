import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Copy,
  Download,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SlideLayout, SlideModel, SlidesData, SlideTheme } from '../types/workspace';
import {
  exportSlidesToPptxBlob,
  importPptxArrayBuffer,
  triggerBlobDownload,
} from '../utils/officeIO';

interface PowerPointEditorProps {
  title: string;
  initialSlides: SlidesData;
  remoteSlidesUpdate: { slides: SlidesData; version: number; senderName: string } | null;
  onChangeSlides: (data: SlidesData) => void;
  onSaveToDrive: (blob: Blob) => void;
  onActiveSlideChange: (idx: number) => void;
  hasDriveLink: boolean;
}

const THEME_STYLES: Record<SlideTheme, { bg: string; fg: string; muted: string; accent: string; card: string }> = {
  slate: {
    bg: 'bg-slate-900',
    fg: 'text-slate-50',
    muted: 'text-slate-400',
    accent: 'bg-blue-500',
    card: 'bg-slate-800/90 border-slate-700',
  },
  cobalt: {
    bg: 'bg-blue-950',
    fg: 'text-white',
    muted: 'text-blue-200',
    accent: 'bg-sky-400',
    card: 'bg-blue-900/70 border-blue-700',
  },
  light: {
    bg: 'bg-white',
    fg: 'text-slate-900',
    muted: 'text-slate-500',
    accent: 'bg-blue-600',
    card: 'bg-slate-50 border-slate-200',
  },
  emerald: {
    bg: 'bg-emerald-950',
    fg: 'text-emerald-50',
    muted: 'text-emerald-300',
    accent: 'bg-emerald-400',
    card: 'bg-emerald-900/60 border-emerald-700',
  },
};

export const PowerPointEditor: React.FC<PowerPointEditorProps> = ({
  title,
  initialSlides,
  remoteSlidesUpdate,
  onChangeSlides,
  onSaveToDrive,
  onActiveSlideChange,
  hasDriveLink,
}) => {
  const [data, setData] = useState<SlidesData>(initialSlides);
  const [activeIdx, setActiveIdx] = useState(0);
  const [presenting, setPresenting] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const lastRemoteVersion = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setData(initialSlides);
  }, [initialSlides]);

  useEffect(() => {
    if (!remoteSlidesUpdate || remoteSlidesUpdate.version <= lastRemoteVersion.current) return;
    lastRemoteVersion.current = remoteSlidesUpdate.version;
    setData(remoteSlidesUpdate.slides);
    setStatusNote(`Diperbarui real-time oleh ${remoteSlidesUpdate.senderName}`);
    setTimeout(() => setStatusNote(null), 2500);
  }, [remoteSlidesUpdate]);

  useEffect(() => {
    if (!presenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false);
      else if (e.key === 'ArrowRight' || e.key === ' ') {
        setActiveIdx((i) => Math.min(data.slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setActiveIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presenting, data.slides.length]);

  const currentSlide = data.slides[activeIdx] || data.slides[0];
  const theme = THEME_STYLES[data.theme] || THEME_STYLES.slate;

  const commit = (next: SlidesData) => {
    setData(next);
    onChangeSlides(next);
  };

  const updateCurrentSlide = (patch: Partial<SlideModel>) => {
    const nextSlides = data.slides.map((s, idx) => (idx === activeIdx ? { ...s, ...patch } : s));
    commit({ ...data, slides: nextSlides });
  };

  const addSlide = (layout: SlideLayout = 'bullets') => {
    const id = `slide_${Date.now().toString(36)}`;
    const newSlide: SlideModel =
      layout === 'metric'
        ? {
            id,
            title: 'Metrik Utama',
            subtitle: 'Pencapaian terukur departemen',
            layout: 'metric',
            notes: '',
            elements: [
              { id: `${id}_m1`, kind: 'metric', x: 8, y: 34, w: 26, h: 40, text: '85%', subText: 'Penyelesaian sprint' },
              { id: `${id}_m2`, kind: 'metric', x: 37, y: 34, w: 26, h: 40, text: '42 jam', subText: 'Waktu kolaborasi' },
              { id: `${id}_m3`, kind: 'metric', x: 66, y: 34, w: 26, h: 40, text: '12', subText: 'Dokumen aktif' },
            ],
          }
        : {
            id,
            title: 'Judul Slide Baru',
            subtitle: 'Ringkasan konteks pembahasan',
            layout,
            notes: '',
            elements:
              layout === 'bullets'
                ? [
                    {
                      id: `${id}_t1`,
                      kind: 'text',
                      x: 8,
                      y: 30,
                      w: 84,
                      h: 55,
                      text: 'Poin pembahasan pertama\nPoin pembahasan kedua\nLangkah tindak lanjut bersama',
                      fontSize: 18,
                    },
                  ]
                : [],
          };
    const nextSlides = [...data.slides, newSlide];
    commit({ ...data, slides: nextSlides });
    setActiveIdx(nextSlides.length - 1);
    onActiveSlideChange(nextSlides.length - 1);
  };

  const duplicateSlide = () => {
    if (!currentSlide) return;
    const copy: SlideModel = {
      ...JSON.parse(JSON.stringify(currentSlide)),
      id: `slide_${Date.now().toString(36)}`,
    };
    const nextSlides = [...data.slides];
    nextSlides.splice(activeIdx + 1, 0, copy);
    commit({ ...data, slides: nextSlides });
    setActiveIdx(activeIdx + 1);
  };

  const removeSlide = () => {
    if (data.slides.length <= 1) return;
    const nextSlides = data.slides.filter((_, idx) => idx !== activeIdx);
    commit({ ...data, slides: nextSlides });
    setActiveIdx(Math.max(0, activeIdx - 1));
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const imported = await importPptxArrayBuffer(buf);
      commit(imported);
      setActiveIdx(0);
      setStatusNote(`Berhasil mengimpor "${file.name}"`);
      setTimeout(() => setStatusNote(null), 3000);
    } catch {
      setStatusNote('Gagal membaca file .pptx.');
    }
    e.target.value = '';
  };

  const handleExport = async () => {
    const blob = await exportSlidesToPptxBlob(title, data);
    triggerBlobDownload(blob, `${title.replace(/[^\w\- ]+/g, '_') || 'presentasi'}.pptx`);
  };

  const handleDriveSave = async () => {
    const blob = await exportSlidesToPptxBlob(title, data);
    onSaveToDrive(blob);
  };

  if (!currentSlide) return null;

  return (
    <div className="flex flex-col h-full bg-slate-100 dark:bg-[#090F1D]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addSlide('bullets')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Slide Poin
          </button>
          <button
            type="button"
            onClick={() => addSlide('metric')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Slide Metrik
          </button>
          <select
            aria-label="Tema presentasi"
            value={data.theme}
            onChange={(e) => commit({ ...data, theme: e.target.value as SlideTheme })}
            className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="slate">Tema Slate Gelap</option>
            <option value="cobalt">Tema Cobalt</option>
            <option value="emerald">Tema Zamrud</option>
            <option value="light">Tema Terang</option>
          </select>
          <button
            type="button"
            onClick={duplicateSlide}
            aria-label="Duplikasi slide"
            title="Duplikasi slide"
            className="p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-4 h-4" />
          </button>
          {data.slides.length > 1 && (
            <button
              type="button"
              onClick={removeSlide}
              aria-label="Hapus slide"
              title="Hapus slide"
              className="p-2 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pptx"
            onChange={handleImport}
            className="hidden"
            aria-label="Impor file PowerPoint"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor .pptx
          </button>
          <button
            type="button"
            onClick={() => setPresenting(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Presentasi
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh .pptx
          </button>
          <button
            type="button"
            onClick={handleDriveSave}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white whitespace-nowrap"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {hasDriveLink ? 'Perbarui Drive' : 'Simpan ke Drive'}
          </button>
        </div>
      </div>

      {/* Main layout: Thumbnails + Stage */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <aside className="lg:w-48 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto shrink-0">
          {data.slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActiveIdx(idx);
                onActiveSlideChange(idx);
              }}
              className={`group shrink-0 w-36 lg:w-full text-left rounded-lg border transition-colors p-1 ${
                idx === activeIdx
                  ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className={`aspect-video rounded-md ${theme.bg} p-2 overflow-hidden flex flex-col justify-center`}>
                <p className={`text-[9px] font-semibold truncate ${theme.fg}`}>{s.title}</p>
                <p className={`text-[7px] truncate mt-0.5 ${theme.muted}`}>{s.subtitle}</p>
              </div>
              <p className="mt-1 px-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Slide {idx + 1}
              </p>
            </button>
          ))}
        </aside>

        {/* Editable 16:9 Stage */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 flex flex-col items-center">
          {statusNote && (
            <p className="mb-3 text-xs text-amber-600 dark:text-amber-400">{statusNote}</p>
          )}
          <div
            className={`w-full max-w-4xl aspect-video rounded-xl border border-slate-300 dark:border-slate-700 ${theme.bg} ${theme.fg} p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden`}
          >
            {currentSlide.layout === 'title' ? (
              <div className="flex-1 flex flex-col justify-center">
                <div className={`w-16 h-1.5 rounded-full ${theme.accent} mb-6`} />
                <input
                  type="text"
                  value={currentSlide.title}
                  onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                  aria-label="Judul utama slide"
                  className="bg-transparent font-display text-2xl sm:text-4xl font-bold focus:outline-none focus:ring-1 focus:ring-blue-400/50 rounded px-1 -mx-1"
                />
                <input
                  type="text"
                  value={currentSlide.subtitle}
                  onChange={(e) => updateCurrentSlide({ subtitle: e.target.value })}
                  aria-label="Subjudul slide"
                  className={`mt-3 bg-transparent text-sm sm:text-lg ${theme.muted} focus:outline-none focus:ring-1 focus:ring-blue-400/50 rounded px-1 -mx-1`}
                />
              </div>
            ) : (
              <div className="flex-1 flex flex-col">
                <input
                  type="text"
                  value={currentSlide.title}
                  onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                  aria-label="Judul slide"
                  className="bg-transparent font-display text-xl sm:text-3xl font-bold focus:outline-none focus:ring-1 focus:ring-blue-400/50 rounded px-1 -mx-1"
                />
                <input
                  type="text"
                  value={currentSlide.subtitle}
                  onChange={(e) => updateCurrentSlide({ subtitle: e.target.value })}
                  aria-label="Subjudul slide"
                  className={`mt-1 bg-transparent text-xs sm:text-sm ${theme.muted} focus:outline-none rounded px-1 -mx-1`}
                />

                {currentSlide.layout === 'metric' ? (
                  <div className="mt-8 grid grid-cols-3 gap-4 flex-1 items-center">
                    {currentSlide.elements.map((el, i) => (
                      <div key={el.id} className={`rounded-xl border ${theme.card} p-4 sm:p-6 text-center`}>
                        <input
                          type="text"
                          value={el.text}
                          aria-label={`Nilai metrik ${i + 1}`}
                          onChange={(e) => {
                            const nextEls = currentSlide.elements.map((item) =>
                              item.id === el.id ? { ...item, text: e.target.value } : item
                            );
                            updateCurrentSlide({ elements: nextEls });
                          }}
                          className="w-full bg-transparent text-center font-display text-2xl sm:text-4xl font-bold focus:outline-none tabular-nums"
                        />
                        <input
                          type="text"
                          value={el.subText || ''}
                          aria-label={`Label metrik ${i + 1}`}
                          onChange={(e) => {
                            const nextEls = currentSlide.elements.map((item) =>
                              item.id === el.id ? { ...item, subText: e.target.value } : item
                            );
                            updateCurrentSlide({ elements: nextEls });
                          }}
                          className={`mt-2 w-full bg-transparent text-center text-xs ${theme.muted} focus:outline-none`}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <textarea
                    value={currentSlide.elements[0]?.text || ''}
                    onChange={(e) => {
                      const nextEls =
                        currentSlide.elements.length > 0
                          ? [{ ...currentSlide.elements[0], text: e.target.value }, ...currentSlide.elements.slice(1)]
                          : [{ id: `el_${Date.now()}`, kind: 'text' as const, x: 8, y: 30, w: 84, h: 55, text: e.target.value, fontSize: 18 }];
                      updateCurrentSlide({ elements: nextEls });
                    }}
                    aria-label="Isi poin slide"
                    placeholder="Tulis poin presentasi (satu poin per baris)..."
                    className="mt-6 flex-1 bg-transparent resize-none text-sm sm:text-lg leading-relaxed focus:outline-none focus:ring-1 focus:ring-blue-400/40 rounded p-2 -mx-2"
                  />
                )}
              </div>
            )}
          </div>

          {/* Speaker notes */}
          <div className="w-full max-w-4xl mt-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Catatan Pembicara
            </label>
            <textarea
              value={currentSlide.notes}
              onChange={(e) => updateCurrentSlide({ notes: e.target.value })}
              rows={2}
              placeholder="Tambahkan catatan panduan saat mempresentasikan slide ini..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Fullscreen presentation overlay */}
      {presenting && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col">
          <div className="flex items-center justify-between px-6 py-3 text-slate-300 text-xs">
            <span>{title} · Slide {activeIdx + 1} / {data.slides.length}</span>
            <button
              type="button"
              onClick={() => setPresenting(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-1.5 text-white"
            >
              <X className="w-4 h-4" />
              Keluar
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center p-6">
            <div className={`w-full max-w-6xl aspect-video rounded-xl ${theme.bg} ${theme.fg} p-12 sm:p-16 flex flex-col justify-center`}>
              {currentSlide.layout === 'title' ? (
                <>
                  <div className={`w-20 h-1.5 rounded-full ${theme.accent} mb-8`} />
                  <h1 className="font-display text-4xl sm:text-5xl font-bold">{currentSlide.title}</h1>
                  <p className={`mt-4 text-xl ${theme.muted}`}>{currentSlide.subtitle}</p>
                </>
              ) : (
                <>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold">{currentSlide.title}</h2>
                  <p className={`mt-2 text-base ${theme.muted}`}>{currentSlide.subtitle}</p>
                  {currentSlide.layout === 'metric' ? (
                    <div className="mt-12 grid grid-cols-3 gap-6">
                      {currentSlide.elements.map((el) => (
                        <div key={el.id} className={`rounded-xl border ${theme.card} p-8 text-center`}>
                          <div className="font-display text-4xl sm:text-5xl font-bold tabular-nums">{el.text}</div>
                          <div className={`mt-3 text-sm ${theme.muted}`}>{el.subText}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <ul className="mt-8 space-y-4 text-xl sm:text-2xl leading-relaxed list-disc list-inside">
                      {(currentSlide.elements[0]?.text || '')
                        .split('\n')
                        .filter(Boolean)
                        .map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex items-center justify-center gap-4 pb-6">
            <button
              type="button"
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              disabled={activeIdx === 0}
              aria-label="Slide sebelumnya"
              className="p-2.5 rounded-lg bg-slate-800 text-white disabled:opacity-40 hover:bg-slate-700"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIdx((i) => Math.min(data.slides.length - 1, i + 1))}
              disabled={activeIdx >= data.slides.length - 1}
              aria-label="Slide berikutnya"
              className="p-2.5 rounded-lg bg-slate-800 text-white disabled:opacity-40 hover:bg-slate-700"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

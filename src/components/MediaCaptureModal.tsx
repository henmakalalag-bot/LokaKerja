import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Link2,
  Monitor,
  Square,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { EvidenceKind, EvidenceWorkflowStage } from '../types/workspace';
import {
  compressImageToDataUrl,
  extractVideoPosterAndDuration,
  saveEvidenceBlobLocal,
} from '../services/mediaStore';
import { createDocEvidence } from '../services/firestoreRepo';
import { formatBytesCompact, formatVideoDuration, normalizeHttpUrl } from '../utils/evidenceReport';
import { generateId } from '../utils/validation';

export type CaptureTab = 'camera_photo' | 'record_video' | 'upload' | 'note_link';

interface MediaCaptureModalProps {
  open: boolean;
  initialTab?: CaptureTab;
  docId: string;
  docTitle: string;
  uid: string;
  userName: string;
  defaultSectionRef?: string;
  onClose: () => void;
  onSaved: (evidenceId: string, kind: EvidenceKind, title: string) => void;
}

export const MediaCaptureModal: React.FC<MediaCaptureModalProps> = ({
  open,
  initialTab = 'record_video',
  docId,
  docTitle,
  uid,
  userName,
  defaultSectionRef = '',
  onClose,
  onSaved,
}) => {
  const [tab, setTab] = useState<CaptureTab>(initialTab);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [sectionRef, setSectionRef] = useState(defaultSectionRef);
  const [workflowStage, setWorkflowStage] = useState<EvidenceWorkflowStage>('draft');
  const [noteSubKind, setNoteSubKind] = useState<'note' | 'video_link'>('note');
  const [externalUrl, setExternalUrl] = useState('');

  // Captured / selected media state
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedMime, setCapturedMime] = useState('');
  const [capturedFileName, setCapturedFileName] = useState('');
  const [capturedKind, setCapturedKind] = useState<'photo' | 'video' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posterDataUrl, setPosterDataUrl] = useState('');
  const [durationSec, setDurationSec] = useState(0);

  // Live stream / recording state
  const [isStreamActive, setIsStreamActive] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordMode, setRecordMode] = useState<'camera' | 'screen'>('camera');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoLiveRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopTracks = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoLiveRef.current) {
      videoLiveRef.current.srcObject = null;
    }
    setIsStreamActive(false);
    setIsRecording(false);
  };

  const resetCaptured = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setCapturedBlob(null);
    setCapturedMime('');
    setCapturedFileName('');
    setCapturedKind(null);
    setPosterDataUrl('');
    setDurationSec(0);
    setRecordSeconds(0);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setSectionRef(defaultSectionRef);
      setTitle('');
      setNotes('');
      setExternalUrl('');
      setWorkflowStage('draft');
      setErrorMsg(null);
    } else {
      stopTracks();
      resetCaptured();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab, defaultSectionRef]);

  useEffect(() => {
    return () => {
      stopTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!open) return null;

  const switchTab = (next: CaptureTab) => {
    stopTracks();
    resetCaptured();
    setTab(next);
  };

  const startCameraPreview = async (withAudio: boolean) => {
    setErrorMsg(null);
    stopTracks();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Unggah File.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: withAudio,
      });
      streamRef.current = stream;
      setIsStreamActive(true);
      setRecordMode('camera');
      window.setTimeout(() => {
        if (videoLiveRef.current) {
          videoLiveRef.current.srcObject = stream;
          void videoLiveRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setErrorMsg('Izin kamera ditolak atau kamera tidak ditemukan. Anda tetap bisa mengunggah foto/video dari perangkat.');
    }
  };

  const startScreenCapture = async () => {
    setErrorMsg(null);
    stopTracks();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setErrorMsg('Browser ini tidak mendukung rekam layar langsung.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      streamRef.current = stream;
      setIsStreamActive(true);
      setRecordMode('screen');
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        } else {
          stopTracks();
        }
      });
      window.setTimeout(() => {
        if (videoLiveRef.current) {
          videoLiveRef.current.srcObject = stream;
          void videoLiveRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setErrorMsg('Perekaman layar dibatalkan oleh pengguna.');
    }
  };

  const takePhotoSnapshot = async () => {
    const video = videoLiveRef.current;
    if (!video || !isStreamActive) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        stopTracks();
        const url = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedMime('image/jpeg');
        setCapturedFileName(`foto_${Date.now()}.jpg`);
        setCapturedKind('photo');
        setPreviewUrl(url);
        try {
          const compressed = await compressImageToDataUrl(blob, { maxWidth: 960, quality: 0.78 });
          setPosterDataUrl(compressed);
        } catch {
          setPosterDataUrl('');
        }
        if (!title.trim()) {
          setTitle(`Foto Dokumentasi ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  const startVideoRecording = () => {
    if (!streamRef.current) return;
    setErrorMsg(null);
    chunksRef.current = [];
    const mimeCandidate = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

    try {
      const recorder = mimeCandidate
        ? new MediaRecorder(streamRef.current, { mimeType: mimeCandidate })
        : new MediaRecorder(streamRef.current);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const mime = recorder.mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        const recordedDur = recordSecondsRef.current;
        stopTracks();
        if (blob.size === 0) {
          setErrorMsg('Rekaman kosong. Silakan coba rekam ulang.');
          return;
        }
        const url = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedMime(mime);
        setCapturedFileName(`video_${Date.now()}.webm`);
        setCapturedKind('video');
        setPreviewUrl(url);
        setDurationSec(recordedDur);
        const meta = await extractVideoPosterAndDuration(blob);
        setPosterDataUrl(meta.posterDataUrl);
        if (meta.durationSec > 0) setDurationSec(meta.durationSec);
        if (!title.trim()) {
          setTitle(
            recordMode === 'screen'
              ? `Rekaman Layar ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
              : `Video Dokumentasi ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
          );
        }
      };

      recorder.start(500);
      setIsRecording(true);
      setRecordSeconds(0);
      recordSecondsRef.current = 0;
      timerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch {
      setErrorMsg('Browser tidak dapat memulai perekaman video. Gunakan unggah video sebagai alternatif.');
    }
  };

  const recordSecondsRef = useRef(0);

  const stopVideoRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    resetCaptured();

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setErrorMsg('Format tidak didukung. Pilih file gambar (.jpg, .png, .webp) atau video (.mp4, .webm, .mov).');
      e.target.value = '';
      return;
    }

    const url = URL.createObjectURL(file);
    setCapturedBlob(file);
    setCapturedMime(file.type);
    setCapturedFileName(file.name);
    setCapturedKind(isVideo ? 'video' : 'photo');
    setPreviewUrl(url);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''));
    }

    if (isImage) {
      try {
        const compressed = await compressImageToDataUrl(file, { maxWidth: 960, quality: 0.78 });
        setPosterDataUrl(compressed);
      } catch {
        setPosterDataUrl('');
      }
    } else {
      const meta = await extractVideoPosterAndDuration(file);
      setPosterDataUrl(meta.posterDataUrl);
      setDurationSec(meta.durationSec);
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Judul dokumentasi wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const evId = generateId('ev');

      if (tab === 'note_link') {
        if (noteSubKind === 'video_link') {
          const validUrl = normalizeHttpUrl(externalUrl);
          if (!validUrl) {
            setErrorMsg('Masukkan tautan video valid yang diawali https:// atau http://');
            setSaving(false);
            return;
          }
          await createDocEvidence({
            id: evId,
            docId,
            authorId: uid,
            authorName: userName,
            kind: 'video_link',
            title: cleanTitle,
            notes: notes.trim() || undefined,
            sectionRef: sectionRef.trim() || undefined,
            workflowStage,
            externalUrl: validUrl,
            hasLocalBlob: false,
          });
          onSaved(evId, 'video_link', cleanTitle);
        } else {
          await createDocEvidence({
            id: evId,
            docId,
            authorId: uid,
            authorName: userName,
            kind: 'note',
            title: cleanTitle,
            notes: notes.trim() || undefined,
            sectionRef: sectionRef.trim() || undefined,
            workflowStage,
            hasLocalBlob: false,
          });
          onSaved(evId, 'note', cleanTitle);
        }
        onClose();
        return;
      }

      if (!capturedBlob || !capturedKind) {
        setErrorMsg('Ambil, rekam, atau pilih file foto/video terlebih dahulu.');
        setSaving(false);
        return;
      }

      // Save full media blob instantaneously into local IndexedDB linked to docId
      await saveEvidenceBlobLocal(evId, docId, capturedBlob);

      let thumb = '';
      let inlinePhoto = '';
      if (capturedKind === 'photo') {
        if (posterDataUrl) {
          inlinePhoto = posterDataUrl;
          // Create a lighter thumbnail for poster field
          try {
            thumb = await compressImageToDataUrl(capturedBlob, {
              maxWidth: 420,
              quality: 0.65,
              maxChars: 70000,
            });
          } catch {
            thumb = posterDataUrl.length <= 75000 ? posterDataUrl : '';
          }
        }
      } else {
        thumb = posterDataUrl.length <= 75000 ? posterDataUrl : '';
      }

      await createDocEvidence({
        id: evId,
        docId,
        authorId: uid,
        authorName: userName,
        kind: capturedKind,
        title: cleanTitle,
        notes: notes.trim() || undefined,
        sectionRef: sectionRef.trim() || undefined,
        workflowStage,
        mimeType: capturedMime,
        fileName: capturedFileName,
        durationSec: capturedKind === 'video' ? durationSec : undefined,
        fileSizeBytes: capturedBlob.size,
        posterDataUrl: thumb || undefined,
        mediaDataUrl: inlinePhoto && inlinePhoto.length <= 340000 ? inlinePhoto : undefined,
        hasLocalBlob: true,
      });

      onSaved(evId, capturedKind, cleanTitle);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan dokumentasi ke file.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Tambah Dokumentasi & Video"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden my-auto">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Dokumentasi &amp; Video Baru
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Disimpan instan ke file: <span className="font-medium text-slate-700 dark:text-slate-200">{docTitle}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopTracks();
              onClose();
            }}
            aria-label="Tutup perekam dokumentasi"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70">
            <button
              type="button"
              onClick={() => switchTab('record_video')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === 'record_video'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              Rekam Video
            </button>
            <button
              type="button"
              onClick={() => switchTab('camera_photo')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === 'camera_photo'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Ambil Foto
            </button>
            <button
              type="button"
              onClick={() => switchTab('upload')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === 'upload'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              Unggah File
            </button>
            <button
              type="button"
              onClick={() => switchTab('note_link')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === 'note_link'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Catatan / Link
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Capture Area */}
          {tab === 'record_video' && (
            <div className="space-y-3">
              {previewUrl && capturedKind === 'video' ? (
                <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-700">
                  <video src={previewUrl} controls className="w-full max-h-64 object-contain" />
                  <div className="px-3 py-2 bg-slate-900 text-slate-200 text-xs flex items-center justify-between">
                    <span className="tabular-nums">
                      Durasi {formatVideoDuration(durationSec)} · {formatBytesCompact(capturedBlob?.size)}
                    </span>
                    <button
                      type="button"
                      onClick={resetCaptured}
                      className="text-blue-400 hover:underline font-medium"
                    >
                      Rekam ulang
                    </button>
                  </div>
                </div>
              ) : isStreamActive ? (
                <div className="rounded-xl overflow-hidden bg-slate-950 relative border border-slate-700">
                  <video ref={videoLiveRef} muted playsInline className="w-full max-h-64 object-contain" />
                  {isRecording && (
                    <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600 text-white text-xs font-mono tabular-nums">
                      <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                      REC {formatVideoDuration(recordSeconds)}
                    </div>
                  )}
                  <div className="p-3 bg-slate-900 flex items-center justify-center gap-3">
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={startVideoRecording}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                      >
                        <Video className="w-4 h-4" />
                        Mulai Rekam
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopVideoRecording}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Hentikan &amp; Gunakan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopTracks}
                      className="px-3 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => startCameraPreview(true)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-left hover:border-blue-500 transition-colors"
                  >
                    <Video className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <p className="mt-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Rekam dari Kamera
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Cocok untuk inspeksi lapangan, demo produk, atau briefing tim.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={startScreenCapture}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-left hover:border-blue-500 transition-colors"
                  >
                    <Monitor className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                      Rekam Layar
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Rekam panduan alur kerja, presentasi, atau temuan aplikasi langsung.
                    </p>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'camera_photo' && (
            <div className="space-y-3">
              {previewUrl && capturedKind === 'photo' ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950">
                  <img src={previewUrl} alt="Pratinjau foto" className="w-full max-h-64 object-contain" />
                  <div className="px-3 py-2 bg-white dark:bg-slate-900 text-xs flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Ukuran {formatBytesCompact(capturedBlob?.size)}
                    </span>
                    <button
                      type="button"
                      onClick={resetCaptured}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      Ambil ulang
                    </button>
                  </div>
                </div>
              ) : isStreamActive ? (
                <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-700">
                  <video ref={videoLiveRef} muted playsInline className="w-full max-h-64 object-contain" />
                  <div className="p-3 bg-slate-900 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={takePhotoSnapshot}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      <Camera className="w-4 h-4" />
                      Ambil Foto
                    </button>
                    <button
                      type="button"
                      onClick={stopTracks}
                      className="px-3 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => startCameraPreview(false)}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-left hover:border-blue-500 transition-colors"
                  >
                    <Camera className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    <p className="mt-2 font-display text-sm font-semibold">Buka Kamera Langsung</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Ambil foto dokumentasi langsung dan simpan ke file ini.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 p-5 text-left hover:border-blue-500 transition-colors"
                  >
                    <Upload className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                    <p className="mt-2 font-display text-sm font-semibold">Pilih dari Galeri</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Mendukung JPG, PNG, WebP untuk tangkapan layar &amp; foto lapangan.
                    </p>
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              {previewUrl && capturedKind ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950">
                  {capturedKind === 'video' ? (
                    <video src={previewUrl} controls className="w-full max-h-60 object-contain" />
                  ) : (
                    <img src={previewUrl} alt="Pratinjau lampiran" className="w-full max-h-60 object-contain" />
                  )}
                  <div className="px-3 py-2 bg-white dark:bg-slate-900 text-xs flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
                    <span className="truncate text-slate-600 dark:text-slate-300">
                      {capturedFileName} · {formatBytesCompact(capturedBlob?.size)}
                      {capturedKind === 'video' && durationSec > 0 ? ` · ${formatVideoDuration(durationSec)}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0 ml-2"
                    >
                      Ganti file
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 py-10 px-4 text-center transition-colors"
                >
                  <Upload className="w-6 h-6 text-blue-600 dark:text-blue-400 mx-auto" />
                  <p className="mt-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Pilih file Foto atau Video
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    MP4, WebM, MOV, JPG, PNG, WebP — disimpan instan sesuai file yang dipilih.
                  </p>
                </button>
              )}
            </div>
          )}

          {tab === 'note_link' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNoteSubKind('note')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border ${
                    noteSubKind === 'note'
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Catatan Dokumentasi
                </button>
                <button
                  type="button"
                  onClick={() => setNoteSubKind('video_link')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border ${
                    noteSubKind === 'video_link'
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Tautan Video Eksternal
                </button>
              </div>
              {noteSubKind === 'video_link' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    URL Video (Google Drive / YouTube / Loom / Vimeo)
                  </label>
                  <input
                    type="url"
                    required
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept={tab === 'camera_photo' ? 'image/*' : 'image/*,video/*'}
            className="hidden"
            onChange={handleFilePicked}
          />

          {/* Metadata Fields */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Judul Dokumentasi
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mis. Demo Alur Checkout / Foto Inspeksi"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Bagian / Referensi File
              </label>
              <input
                type="text"
                value={sectionRef}
                onChange={(e) => setSectionRef(e.target.value)}
                placeholder="Mis. Bab 2, Slide 4, atau Sheet Utama"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Catatan / Keterangan Temuan
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Jelaskan konteks atau tindak lanjut untuk dimasukkan ke laporan..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tahap Alur Kerja
              </label>
              <select
                value={workflowStage}
                onChange={(e) => setWorkflowStage(e.target.value as EvidenceWorkflowStage)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="draft">Pengumpulan</option>
                <option value="verified">Terverifikasi</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                stopTracks();
                onClose();
              }}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || isRecording}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
            >
              {saving ? 'Menyimpan...' : 'Simpan Instan ke File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * RealTimeTracker.tsx — Pelacak Bacaan Real-Time (tab Tahsin)
 *
 * Mode "Pelacak Bacaan Real-Time": pengguna membacakan ayat target dan
 * setiap kata disorot langsung sesuai statusnya (benar / ragu / salah /
 * terlewat) beserta skor akurasi dan daftar kata yang perlu diulang.
 *
 * Algoritma alignment diadaptasi dari:
 *   yayaiu6/Real-Time-Quran-recitation-tracker-System (MIT License)
 *   Copyright (c) 2025 yahya mahrouf
 *   https://github.com/yayaiu6/Real-Time-Quran-recitation-tracker-System
 * (terinspirasi riset Tarteel AI; lihat src/services/trackerAlignment.ts)
 *
 * Jalur suara: Web Speech API browser (SpeechRecognition, lang ar-SA).
 * Tidak butuh kunci API, tidak butuh server, tidak butuh unduh model —
 * karena itulah satu-satunya jalur real-time yang jalan di Vercel.
 * Batas: hanya Chrome/Edge/Safari terbaru; kualitas pengenalan Arab
 * bergantung pada mesin STT browser. Bila tidak didukung, komponen
 * menampilkan fallback ke Mode Evaluasi (rekam → /api/evaluate).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, RotateCcw, Volume2, AlertTriangle, X, Activity } from 'lucide-react';
import {
  alignTranscript,
  analyzeSequence,
  buildVerseWords,
  computeStats,
  normalizeArabic,
  TRACKER_CONFIG,
  type SequenceAlert,
  type TrackerMode,
  type VerseWord,
  type WordStatus,
} from '../services/trackerAlignment';

interface RealTimeTrackerProps {
  /** Teks ayat tampil (dengan harakat), mis. mcpData.verifiedText */
  verseText: string;
  /** Label ayat, mis. "Surah Al-Fatihah · Ayat 1" */
  verseLabel: string;
  onLog?: (msg: string) => void;
}

const STATUS_STYLE: Record<WordStatus, string> = {
  pending: 'bg-slate-800/60 text-slate-300 border-slate-700',
  correct: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  unsure: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  wrong: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  missed: 'bg-rose-500/5 text-rose-400/70 border-rose-500/30 border-dashed',
};

const STATUS_LABEL: Record<WordStatus, string> = {
  pending: 'Belum dibaca',
  correct: 'Benar',
  unsure: 'Ragu — periksa lagi',
  wrong: 'Salah — ulangi',
  missed: 'Terlewat',
};

function statusFromSimilarity(sim: number): WordStatus {
  if (sim >= TRACKER_CONFIG.WORD_THRESHOLD) return 'correct';
  if (sim >= 0.5) return 'unsure';
  return 'wrong';
}

export default function RealTimeTracker({ verseText, verseLabel, onLog }: RealTimeTrackerProps) {
  const [verseWords, setVerseWords] = useState<VerseWord[]>([]);
  const [statuses, setStatuses] = useState<WordStatus[]>([]);
  const [isTracking, setIsTracking] = useState(false);
  const [supported, setSupported] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [extraWords, setExtraWords] = useState<string[]>([]);
  const [alert, setAlert] = useState<SequenceAlert | null>(null);
  const [alertKey, setAlertKey] = useState(0);
  const [mode, setMode] = useState<TrackerMode>('tracking');
  const [micError, setMicError] = useState<string | null>(null);
  const [anchor, setAnchor] = useState(0);

  const recognitionRef = useRef<any>(null);
  const trackingRef = useRef(false);
  const anchorRef = useRef(0);
  const statusesRef = useRef<WordStatus[]>([]);
  const verseWordsRef = useRef<VerseWord[]>([]);
  const lowStreakRef = useRef(0);
  const modeRef = useRef<TrackerMode>('tracking');

  const stats = computeStats(statuses, verseWords);

  // Reset setiap kali ayat target berubah
  useEffect(() => {
    const words = buildVerseWords(verseText);
    verseWordsRef.current = words;
    setVerseWords(words);
    setStatuses(words.map(() => 'pending'));
    statusesRef.current = words.map(() => 'pending');
    anchorRef.current = 0;
    setAnchor(0);
    lowStreakRef.current = 0;
    modeRef.current = 'tracking';
    setMode('tracking');
    setExtraWords([]);
    setAlert(null);
    setTranscript('');
  }, [verseText]);

  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSupported(!!SR);
    return () => {
      trackingRef.current = false;
      try { recognitionRef.current?.stop(); } catch { /* abaikan */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const speakWord = (word: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = 'ar-SA';
    utter.rate = 0.8;
    window.speechSynthesis.speak(utter);
  };

  const processTranscript = (spokenText: string) => {
    const words = verseWordsRef.current;
    if (words.length === 0) return;
    const spokenWords = normalizeArabic(spokenText).split(/\s+/).filter(Boolean);
    if (spokenWords.length === 0) return;

    const prevPos = anchorRef.current;
    const result = alignTranscript(spokenWords, words, prevPos, modeRef.current);

    // Mode: pindah ke search setelah 3 chunk berurutan berkeyakinan rendah
    if (result.confidence < TRACKER_CONFIG.CONFIDENCE_THRESHOLD && result.matches.length > 0) {
      lowStreakRef.current += 1;
      if (lowStreakRef.current >= TRACKER_CONFIG.MAX_LOW_CONFIDENCE_CHUNKS && modeRef.current === 'tracking') {
        modeRef.current = 'search';
        setMode('search');
        onLog?.('[Pelacak] Keyakinan rendah beruntun — beralih ke mode pencarian ulang seluruh ayat.');
      }
    } else if (result.confidence >= TRACKER_CONFIG.CONFIDENCE_THRESHOLD) {
      lowStreakRef.current = 0;
      if (modeRef.current === 'search') {
        modeRef.current = 'tracking';
        setMode('tracking');
      }
    }

    // Gabung status kata (hanya naik tingkat: pending → apa pun; ragu/salah → benar bila diulang benar)
    const next = [...statusesRef.current];
    for (const m of result.matches) {
      if (m.quranIndex === null) continue;
      if (m.type === 'delete') continue; // kata Quran tak terucap di chunk ini — bukan vonis terlewat
      const s = statusFromSimilarity(m.similarity);
      const cur = next[m.quranIndex];
      if (cur === 'pending' || (cur === 'unsure' && s === 'correct') || (cur === 'wrong' && s === 'correct')) {
        next[m.quranIndex] = s;
      } else if (cur === 'unsure' && s === 'wrong') {
        next[m.quranIndex] = 'wrong';
      }
    }
    // Kata yang sudah dilewati anchor tanpa pernah cocok = terlewat
    for (let i = 0; i < result.furthestIndex && i < next.length; i++) {
      if (next[i] === 'pending') next[i] = 'missed';
    }
    statusesRef.current = next;
    setStatuses(next);

    // Kata tambahan yang terucap tapi tidak ada di ayat
    const extras = result.matches
      .filter((m) => m.type === 'insert' && m.spokenWord)
      .map((m) => m.spokenWord as string);
    if (extras.length > 0) {
      setExtraWords((prev) => Array.from(new Set([...prev, ...extras])).slice(0, 10));
    }

    // Analisis urutan (loncat / mundur / tidak cocok)
    const seqAlert = analyzeSequence(prevPos, result, words, lowStreakRef.current);
    if (seqAlert) {
      setAlert(seqAlert);
      setAlertKey((k) => k + 1);
      onLog?.(`[Pelacak] ${seqAlert.message}`);
    }

    anchorRef.current = result.furthestIndex;
    setAnchor(result.furthestIndex);
  };

  const startTracking = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      return;
    }
    if (verseWordsRef.current.length === 0) {
      setMicError('Muat teks ayat dulu dengan tombol RAG di atas.');
      return;
    }
    setMicError(null);
    try {
      const recognition = new SR();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'ar-SA';

      recognition.onresult = (event: any) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i++) {
          const t = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalText += t + ' ';
          else interimText += t;
        }
        const full = (finalText + interimText).trim();
        setTranscript(full);
        if (full) processTranscript(full);
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicError('Browser memblokir izin mikrofon. Izinkan secara manual melalui pengaturan browser (ikon gembok di sebelah alamat web).');
          trackingRef.current = false;
          setIsTracking(false);
        } else if (event.error === 'no-speech' || event.error === 'aborted') {
          // Abaikan — pelacakan tetap jalan
        } else {
          console.error('Speech recognition error', event.error);
        }
      };

      recognition.onend = () => {
        // Chrome menghentikan recognition setelah jeda/sunyi — nyalakan lagi selama masih melacak
        if (trackingRef.current) {
          try { recognition.start(); } catch { /* abaikan */ }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      trackingRef.current = true;
      setIsTracking(true);
      onLog?.('[Pelacak] Pelacak real-time aktif — bacakan ayat, kata akan disorot langsung.');
    } catch (err: any) {
      setMicError(err?.message || 'Gagal memulai pengenalan suara.');
      trackingRef.current = false;
      setIsTracking(false);
    }
  };

  const stopTracking = () => {
    trackingRef.current = false;
    try { recognitionRef.current?.stop(); } catch { /* abaikan */ }
    setIsTracking(false);
    onLog?.(`[Pelacak] Berhenti. Akurasi ${stats.accuracy}% — ${stats.wordsToRepeat.length} kata perlu diulang.`);
  };

  const resetTracking = () => {
    stopTracking();
    const words = verseWordsRef.current;
    statusesRef.current = words.map(() => 'pending');
    setStatuses(statusesRef.current);
    anchorRef.current = 0;
    setAnchor(0);
    lowStreakRef.current = 0;
    modeRef.current = 'tracking';
    setMode('tracking');
    setExtraWords([]);
    setAlert(null);
    setTranscript('');
  };

  if (!supported) {
    return (
      <div className="bg-slate-900/80 border border-slate-700 p-5 rounded-xl text-center space-y-3">
        <p className="text-slate-200 font-bold text-sm">Pelacak Real-Time tidak didukung browser ini</p>
        <p className="text-slate-400 text-xs leading-relaxed">
          Mode ini memakai Web Speech API (SpeechRecognition) yang hanya ada di Google Chrome, Microsoft Edge,
          atau Safari terbaru. Silakan buka Quranica di Chrome/Edge, atau kembali ke Mode Evaluasi
          (rekam → evaluasi Gemini) yang bekerja di semua browser.
        </p>
        <p className="text-[10px] text-slate-500">
          Algoritma: yayaiu6/Real-Time-Quran-recitation-tracker-System (MIT) — terinspirasi riset Tarteel AI.
        </p>
      </div>
    );
  }

  const nextIndex = Math.min(anchor + 1, verseWords.length - 1);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
            <Activity size={16} /> Pelacak Bacaan Real-Time
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {verseLabel || 'Ayat target'} · Mode: {mode === 'tracking' ? 'Pelacakan' : 'Pencarian ulang'} · Kata dibaca kata demi kata saat Anda melafalkan
          </p>
        </div>
        <span className="text-[9px] font-mono bg-emerald-500/10 text-emerald-400 px-2 py-1 rounded-full border border-emerald-500/20 whitespace-nowrap">
          LIVE TRACKER
        </span>
      </div>

      {/* Kata-kata ayat */}
      {verseWords.length === 0 ? (
        <div className="bg-slate-950/60 border border-dashed border-slate-700 rounded-xl p-5 text-center">
          <p className="text-slate-400 text-xs">Pilih Surah &amp; Ayat lalu tekan <b className="text-emerald-400">RAG</b> untuk memuat teks ayat target.</p>
        </div>
      ) : (
        <div className="bg-slate-950/60 border border-slate-800/60 rounded-2xl p-4 md:p-5">
          <div className="flex flex-wrap justify-center gap-2" dir="rtl">
            {verseWords.map((w, i) => (
              <button
                key={i}
                onClick={() => speakWord(w.display)}
                title={`${STATUS_LABEL[statuses[i] || 'pending']} — klik untuk dengar pelafalan`}
                className={`px-2.5 py-1.5 rounded-lg border text-2xl md:text-3xl font-serif leading-relaxed transition-all ${
                  STATUS_STYLE[statuses[i] || 'pending']
                } ${isTracking && i === nextIndex ? 'ring-2 ring-emerald-400/70' : ''}`}
                style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
              >
                {w.display}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap justify-center gap-3 mt-4 text-[10px] text-slate-400">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/40 border border-emerald-500/60 inline-block" /> Benar</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500/40 border border-amber-500/60 inline-block" /> Ragu</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500/40 border border-rose-500/60 inline-block" /> Salah</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500/10 border border-dashed border-rose-500/50 inline-block" /> Terlewat</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-slate-700 border border-slate-600 inline-block" /> Belum dibaca</span>
          </div>
        </div>
      )}

      {/* Transkrip langsung */}
      {transcript && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">Yang terdengar (transkrip langsung)</span>
          <p className="text-emerald-100/90 text-lg font-serif text-right leading-relaxed" dir="rtl" style={{ fontFamily: "'Amiri', serif" }}>
            {transcript}
          </p>
        </div>
      )}

      {/* Peringatan urutan */}
      {alert && (
        <div key={alertKey} className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
          alert.severity === 'error'
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}>
          <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
          <p className="flex-1 leading-relaxed">{alert.message}</p>
          <button onClick={() => setAlert(null)} className="text-slate-400 hover:text-white" aria-label="Tutup peringatan">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Skor + statistik */}
      {stats.attempted > 0 && (
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Akurasi bacaan</span>
              <span className="text-2xl font-bold text-white">{stats.accuracy}%</span>
              <span className={`ml-2 text-xs font-bold px-2 py-0.5 rounded-full ${
                stats.level === 'Mumtaz' ? 'bg-emerald-500/20 text-emerald-300'
                : stats.level === 'Perlu Latihan' ? 'bg-rose-500/20 text-rose-300'
                : 'bg-amber-500/20 text-amber-300'
              }`}>{stats.level}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 block">Progres ayat</span>
              <span className="text-2xl font-bold text-white">{stats.progress}%</span>
            </div>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all" style={{ width: `${stats.progress}%` }} />
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="bg-emerald-500/10 text-emerald-300 px-2 py-1 rounded-lg border border-emerald-500/20">✅ Benar: {stats.correct}</span>
            <span className="bg-amber-500/10 text-amber-300 px-2 py-1 rounded-lg border border-amber-500/20">⚠️ Ragu: {stats.unsure}</span>
            <span className="bg-rose-500/10 text-rose-300 px-2 py-1 rounded-lg border border-rose-500/20">❌ Salah: {stats.wrong}</span>
            <span className="bg-rose-500/5 text-rose-300/80 px-2 py-1 rounded-lg border border-dashed border-rose-500/30">⏭️ Terlewat: {stats.missed}</span>
          </div>

          {/* Kata yang perlu diulang — umpan balik adaptif */}
          {stats.wordsToRepeat.length > 0 && (
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-3">
              <span className="text-[11px] font-bold text-amber-300 block mb-2">🔁 Kata yang perlu diulang ({stats.wordsToRepeat.length}):</span>
              <div className="flex flex-wrap gap-2" dir="rtl">
                {stats.wordsToRepeat.map((w, i) => (
                  <button
                    key={i}
                    onClick={() => speakWord(w)}
                    title="Klik untuk dengar pelafalan kata ini"
                    className="flex items-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-lg font-serif transition-all"
                    style={{ fontFamily: "'Amiri', serif" }}
                  >
                    <Volume2 size={12} /> {w}
                  </button>
                ))}
              </div>
            </div>
          )}

          {extraWords.length > 0 && (
            <p className="text-[11px] text-slate-400">
              Kata tambahan yang terucap tapi tidak ada di ayat: <span className="text-slate-200" dir="rtl">{extraWords.join(' · ')}</span>
            </p>
          )}
        </div>
      )}

      {/* Kontrol */}
      <div className="flex justify-center gap-3">
        {!isTracking ? (
          <button
            onClick={startTracking}
            disabled={verseWords.length === 0}
            className="w-20 h-20 bg-gradient-to-br from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 rounded-full flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.25)] transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            aria-label="Mulai pelacakan real-time"
          >
            <Mic size={30} className="text-white" />
          </button>
        ) : (
          <button
            onClick={stopTracking}
            className="w-20 h-20 bg-gradient-to-br from-rose-500 to-red-600 rounded-full flex items-center justify-center shadow-[0_0_40px_rgba(225,29,72,0.35)] animate-pulse transition-all active:scale-95"
            aria-label="Berhenti melacak"
          >
            <Square size={26} className="text-white" />
          </button>
        )}
        <button
          onClick={resetTracking}
          disabled={verseWords.length === 0}
          className="self-center flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2.5 rounded-xl font-bold text-xs transition-all disabled:opacity-50"
        >
          <RotateCcw size={14} /> Ulangi dari awal
        </button>
      </div>
      <p className="text-center text-slate-500 text-xs italic">
        {isTracking ? 'Melacak... bacakan ayat dengan tartil' : 'Sentuh mikrofon untuk mulai melacak bacaan'}
      </p>
      {micError && (
        <p className="text-center text-rose-400 text-xs bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{micError}</p>
      )}

      {/* Atribusi */}
      <p className="text-center text-[10px] text-slate-600 leading-relaxed">
        Algoritma pelacakan kata diadaptasi dari{' '}
        <a href="https://github.com/yayaiu6/Real-Time-Quran-recitation-tracker-System" target="_blank" rel="noreferrer" className="text-emerald-500/80 hover:text-emerald-400 underline">
          yayaiu6/Real-Time-Quran-recitation-tracker-System
        </a>{' '}
        (MIT) — terinspirasi riset Tarteel AI. ASR: Web Speech API browser (tanpa kunci).
      </p>
    </div>
  );
}

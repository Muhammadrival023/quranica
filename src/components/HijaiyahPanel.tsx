// Belajar Ngaji — extended Hijaiyah panel.
//
// Diadaptasi dari awahids/belajar-ngaji (MIT License, 51 stars,
// commit 210ec6241543f5ffe0b288c1df0c5aa9a2a96e33):
// kartu huruf + audio MP3 per huruf dan latihan menulis alif/ba/ta.
// Audio TIDAK dibundel ke repo ini — dialirkan dari raw.githubusercontent
// repo upstream, dengan fallback TTS speechSynthesis (ar-SA) bila gagal.
// GIF animasi stroke-order upstream (~11,5 MB) tidak dipakai; diganti
// panduan langkah CSS + canvas latih-menulis di bawah ini.
// Halaman surah/al-quran, landing, dan tombol doa/jadwal upstream tidak
// di-port (Mushaf sudah ada di Quranica; tautan upstream mati).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2, Sparkles, BookOpen, CheckCircle2, Play, Pencil, Trophy,
  BarChart3, GraduationCap, RotateCcw, Eraser, Check, X, ChevronRight,
  ChevronLeft, Ear, Eye,
} from 'lucide-react';
import { HIJAIYAH_MAP } from '../data/hijaiyahMap';

// ---------------------------------------------------------------- audio
const UPSTREAM_RAW = 'https://raw.githubusercontent.com/awahids/belajar-ngaji/master/audio/hijaiyah/';

// Nama file MP3 upstream per huruf. Perhatian: "Ha (besar).mp3" = ح (Ha besar),
// sedangkan ha.mp3 = ه (Ha kecil). Hamzah upstream (hamzah.mp3) tidak dipakai
// karena katalog Quranica berisi 28 huruf.
const MP3_FILE: Record<string, string> = {
  'ا': 'alif.mp3', 'ب': 'ba.mp3', 'ت': 'ta.mp3', 'ث': 'tsa.mp3',
  'ج': 'jim.mp3', 'ح': 'Ha (besar).mp3', 'خ': 'kho.mp3', 'د': 'dal.mp3',
  'ذ': 'dza.mp3', 'ر': 'ro.mp3', 'ز': 'zay.mp3', 'س': 'sin.mp3',
  'ش': 'syin.mp3', 'ص': 'shod.mp3', 'ض': 'dhod.mp3', 'ط': 'tho.mp3',
  'ظ': 'dhzo.mp3', 'ع': 'ain.mp3', 'غ': 'ghoin.mp3', 'ف': 'fa.mp3',
  'ق': 'qof.mp3', 'ك': 'kaf.mp3', 'ل': 'lam.mp3', 'م': 'mim.mp3',
  'ن': 'nun.mp3', 'و': 'waw.mp3', 'ه': 'ha.mp3', 'ي': 'ya.mp3',
};

function speakTts(text: string) {
  if (!('speechSynthesis' in window)) return false;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'ar-SA';
  utter.rate = 0.8;
  window.speechSynthesis.speak(utter);
  return true;
}

// ---------------------------------------------------------------- harakat
const HARAKAT: { key: string; nama: string; tanda: string; latin: string }[] = [
  { key: 'fathah', nama: 'Fathah', tanda: 'َ', latin: 'a' },
  { key: 'dhammah', nama: 'Dhammah', tanda: 'ُ', latin: 'u' },
  { key: 'kasrah', nama: 'Kasrah', tanda: 'ِ', latin: 'i' },
  { key: 'sukun', nama: 'Sukun', tanda: 'ْ', latin: '-' },
];

// ------------------------------------------------------- panduan menulis
// Urutan goresan alif/ba/ta (pengganti GIF animasi upstream).
const STROKE_GUIDES: Record<string, { langkah: string[] }> = {
  'ا': { langkah: ['Tarik garis lurus dari atas ke bawah.', 'Selesai — satu goresan tegak.'] },
  'ب': { langkah: ['Tarik garis melengkung dari kanan ke kiri membentuk mangkuk.', 'Tambahkan satu titik di bawah huruf.'] },
  'ت': { langkah: ['Tarik garis melengkung dari kanan ke kiri membentuk mangkuk.', 'Tambahkan dua titik di atas huruf.'] },
};

// ------------------------------------------------------------------ kuis
interface QuizQuestion { char: string; mode: 'dengar' | 'lihat'; options: string[]; answer: string; }

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildQuiz(): QuizQuestion[] {
  const chars = shuffle(Object.keys(HIJAIYAH_MAP)).slice(0, 10);
  return chars.map((char, i) => {
    const others = shuffle(Object.keys(HIJAIYAH_MAP).filter((c) => c !== char)).slice(0, 3);
    return {
      char,
      mode: i % 2 === 0 ? 'dengar' : 'lihat',
      options: shuffle([HIJAIYAH_MAP[char].nama, ...others.map((c) => HIJAIYAH_MAP[c].nama)]),
      answer: HIJAIYAH_MAP[char].nama,
    };
  });
}

// --------------------------------------------------------------- progres
const PROGRESS_KEY = 'quranica_hijaiyah_progress';

function loadProgress(): string[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

type SubMode = 'belajar' | 'kuis' | 'menulis' | 'progres';

const SUB_TABS: { key: SubMode; label: string; icon: React.ReactNode }[] = [
  { key: 'belajar', label: 'Belajar', icon: <BookOpen size={14} /> },
  { key: 'kuis', label: 'Kuis', icon: <GraduationCap size={14} /> },
  { key: 'menulis', label: 'Menulis', icon: <Pencil size={14} /> },
  { key: 'progres', label: 'Progres', icon: <BarChart3 size={14} /> },
];

export default function HijaiyahPanel() {
  const [subMode, setSubMode] = useState<SubMode>('belajar');
  const [selectedLetter, setSelectedLetter] = useState<string>("ا");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [learned, setLearned] = useState<string[]>(loadProgress);

  const letters = Object.keys(HIJAIYAH_MAP);
  const currentDetail = HIJAIYAH_MAP[selectedLetter];

  useEffect(() => {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(learned)); } catch { /* abaikan */ }
  }, [learned]);

  const toggleLearned = (char: string) =>
    setLearned((prev) => (prev.includes(char) ? prev.filter((c) => c !== char) : [...prev, char]));

  // ---------------------------------------------------------- audio huruf
  const playUpstreamAudio = useCallback((char: string, onFail?: () => void) => {
    const file = MP3_FILE[char];
    if (!file) { onFail?.(); return; }
    setAudioError(null);
    setIsPlaying(true);
    const audio = new Audio(UPSTREAM_RAW + encodeURIComponent(file));
    audio.play().catch(() => {
      // Fallback: TTS browser bila MP3 upstream gagal dimuat.
      if (!speakTts(char)) {
        setAudioError('Audio tidak tersedia — periksa koneksi internet.');
      }
      setIsPlaying(false);
      onFail?.();
    });
    audio.onended = () => setIsPlaying(false);
    audio.onerror = () => {
      if (!speakTts(char)) setAudioError('Audio tidak tersedia — periksa koneksi internet.');
      setIsPlaying(false);
    };
  }, []);

  const playVoiceNote = (vnNumber: string) => {
    setAudioError(null);
    setIsPlaying(true);
    const audio = new Audio(`/api/vn/${vnNumber}`);
    audio.play().catch((err) => {
      console.warn("Audio playback note:", err.message);
      setAudioError(`Audio koreksi VN-${vnNumber} belum tersedia di server.`);
    });
    audio.onended = () => setIsPlaying(false);
  };

  // ----------------------------------------------------------------- kuis
  const [questions, setQuestions] = useState<QuizQuestion[]>(() => buildQuiz());
  const [qIndex, setQIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const question = questions[qIndex];

  const startQuiz = () => {
    setQuestions(buildQuiz());
    setQIndex(0);
    setScore(0);
    setPicked(null);
    setFinished(false);
  };

  // Putar audio otomatis untuk soal "dengar".
  useEffect(() => {
    if (subMode !== 'kuis' || finished || !question || question.mode !== 'dengar') return;
    playUpstreamAudio(question.char);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qIndex, finished, subMode]);

  const answerQuiz = (name: string) => {
    if (picked) return;
    setPicked(name);
    if (name === question.answer) setScore((s) => s + 1);
  };

  const nextQuestion = () => {
    if (qIndex + 1 >= questions.length) setFinished(true);
    else { setQIndex((i) => i + 1); setPicked(null); }
  };

  // -------------------------------------------------------------- menulis
  const guideChars = Object.keys(STROKE_GUIDES);
  const [guideChar, setGuideChar] = useState<string>('ا');
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const guide = STROKE_GUIDES[guideChar];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!autoPlay) return;
    if (stepIdx >= guide.langkah.length - 1) { setAutoPlay(false); return; }
    const t = setTimeout(() => setStepIdx((s) => s + 1), 1400);
    return () => clearTimeout(t);
  }, [autoPlay, stepIdx, guide.langkah.length]);

  const drawGuideLetter = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '140px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.fillText(guideChar, canvas.width / 2, canvas.height / 2 + 10);
  }, [guideChar]);

  useEffect(() => { drawGuideLetter(); }, [drawGuideLetter]);

  const canvasPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true;
    lastPosRef.current = canvasPos(e);
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPosRef.current) return;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = canvasPos(e);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPosRef.current = pos;
  };

  const endDraw = () => { drawingRef.current = false; lastPosRef.current = null; };

  const progressPct = Math.round((learned.length / letters.length) * 100);
  const quizScorePct = useMemo(
    () => (questions.length ? Math.round((score / questions.length) * 100) : 0),
    [score, questions.length],
  );

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Sparkles className="text-emerald-400" size={20} />
            Belajar Ngaji — Katalog 28 Huruf Hijaiyah & Panduan Fonetik
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Klik huruf untuk meninjau posisi makhraj, sifat bunyi, dan memutar rekaman talaqqi guru.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-slate-950/60 border border-slate-800 px-3 py-1.5 rounded-lg text-xs text-slate-300">
          <BookOpen size={14} className="text-emerald-400" />
          <span>Metode Standar Matan Al-Jazariyah</span>
        </div>
      </div>

      {/* Sub-mode tabs */}
      <div className="flex flex-wrap gap-2">
        {SUB_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setSubMode(tab.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              subMode === tab.key
                ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                : 'bg-slate-950/40 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            {tab.icon}
            {tab.label}
            {tab.key === 'progres' && learned.length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${subMode === 'progres' ? 'bg-slate-950/20 text-slate-950' : 'bg-emerald-500/20 text-emerald-300'}`}>
                {learned.length}/28
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ============================ BELAJAR ============================ */}
      {subMode === 'belajar' && (
        <>
          {/* Grid of 28 Letters */}
          <div className="grid grid-cols-4 sm:grid-cols-7 md:grid-cols-7 lg:grid-cols-14 gap-2">
            {letters.map((char) => {
              const isSelected = selectedLetter === char;
              const isLearned = learned.includes(char);
              return (
                <button
                  key={char}
                  onClick={() => {
                    setSelectedLetter(char);
                    setAudioError(null);
                  }}
                  className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-500/10 scale-105'
                      : 'bg-slate-950/40 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:bg-slate-800/40'
                  }`}
                >
                  {isLearned && (
                    <CheckCircle2 size={12} className="absolute top-1 right-1 text-emerald-400" />
                  )}
                  <span className="text-2xl font-arabic font-bold">{char}</span>
                  <span className="text-[10px] text-slate-400 mt-1">{HIJAIYAH_MAP[char].nama}</span>
                </button>
              );
            })}
          </div>

          {/* Detail Card */}
          {currentDetail && (
            <div className="bg-slate-950/70 border border-emerald-500/20 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="flex flex-col items-center justify-center bg-slate-900/60 rounded-xl p-4 border border-slate-800/80">
                <span className="text-6xl font-arabic text-emerald-400 mb-2 leading-none">{selectedLetter}</span>
                <span className="text-base font-bold text-white tracking-wide">{currentDetail.nama}</span>
                <span className="text-xs text-slate-500">Kode Talaqqi: VN-{currentDetail.vn}</span>

                <button
                  onClick={() => playVoiceNote(currentDetail.vn)}
                  disabled={isPlaying}
                  className="mt-4 flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition-all active:scale-95 disabled:opacity-50"
                >
                  <Volume2 size={16} />
                  {isPlaying ? "Memutar Audio..." : "Dengarkan Contoh VN"}
                </button>
                <button
                  onClick={() => playUpstreamAudio(selectedLetter)}
                  disabled={isPlaying}
                  className="mt-2 flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-4 py-2 rounded-xl text-xs transition-all active:scale-95 disabled:opacity-50 border border-slate-700"
                >
                  <Ear size={16} className="text-emerald-400" />
                  {isPlaying ? "Memutar Audio..." : "Dengarkan"}
                </button>
                <button
                  onClick={() => toggleLearned(selectedLetter)}
                  className={`mt-2 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 border ${
                    learned.includes(selectedLetter)
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-950/40 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <Check size={14} />
                  {learned.includes(selectedLetter) ? 'Sudah Dipelajari' : 'Tandai Sudah Dipelajari'}
                </button>
                {audioError && (
                  <p className="text-[10px] text-amber-400/90 mt-2 text-center">{audioError}</p>
                )}
              </div>

              <div className="md:col-span-2 space-y-4 flex flex-col justify-center">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400">Tempat Keluarnya Bunyi (Makhraj)</span>
                  <p className="text-sm font-semibold text-slate-200 mt-0.5">{currentDetail.makhraj}</p>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400">Karakteristik & Sifat Huruf</span>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{currentDetail.sifat}</p>
                </div>

                <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-slate-400">Contoh Lafal dalam Ayat:</span>
                    <span className="text-lg font-arabic font-bold text-emerald-300 block mt-0.5">{currentDetail.contoh}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-emerald-400/80 font-medium">
                    <CheckCircle2 size={14} />
                    <span>Terverifikasi RAG</span>
                  </div>
                </div>

                {/* Harakat forms */}
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400">Bentuk Berharakat — klik untuk mendengar</span>
                  <div className="grid grid-cols-4 gap-2 mt-2">
                    {HARAKAT.map((h) => (
                      <button
                        key={h.key}
                        onClick={() => speakTts(selectedLetter + h.tanda)}
                        className="flex flex-col items-center bg-slate-900/60 border border-slate-800 rounded-xl py-3 px-2 hover:border-emerald-500/50 transition-all active:scale-95"
                      >
                        <span className="text-3xl font-arabic font-bold text-white leading-none">
                          {selectedLetter}{h.tanda}
                        </span>
                        <span className="text-[10px] text-slate-400 mt-2">{h.nama}</span>
                        <span className="text-[10px] text-emerald-400 font-bold">
                          {currentDetail.transliterasi ?? ''}{h.latin === '-' ? '' : h.latin}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-2">
                    Audio harakat memakai suara TTS browser (ar-SA); bila suara Arab belum terpasang, browser memakai suara default.
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ============================== KUIS ============================== */}
      {subMode === 'kuis' && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <GraduationCap size={16} className="text-emerald-400" />
              Kuis Huruf Hijaiyah
            </h3>
            <span className="text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
              Skor: <span className="text-emerald-400 font-bold">{score}</span> / {questions.length}
            </span>
          </div>

          {finished ? (
            <div className="text-center py-6 space-y-3">
              <Trophy size={40} className="text-emerald-400 mx-auto" />
              <p className="text-lg font-bold text-white">Ronde selesai!</p>
              <p className="text-sm text-slate-300">
                Skor kamu {score} dari {questions.length} ({quizScorePct}%)
              </p>
              <p className="text-xs text-slate-400">
                {quizScorePct >= 80 ? 'Mumtaz! Pertahankan.' : quizScorePct >= 50 ? 'Jayyid — terus berlatih.' : 'Perlu latihan lagi, jangan menyerah.'}
              </p>
              <button
                onClick={startQuiz}
                className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition-all active:scale-95"
              >
                <RotateCcw size={14} />
                Main Lagi
              </button>
            </div>
          ) : question ? (
            <>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Soal {qIndex + 1} dari {questions.length}</span>
                <span>{question.mode === 'dengar' ? 'Dengarkan lalu pilih namanya' : 'Lihat hurufnya lalu pilih namanya'}</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-emerald-500 h-2 rounded-full transition-all"
                  style={{ width: `${((qIndex + (picked ? 1 : 0)) / questions.length) * 100}%` }}
                />
              </div>

              <div className="flex flex-col items-center py-4">
                {question.mode === 'dengar' ? (
                  <>
                    <Ear size={28} className="text-emerald-400 mb-3" />
                    <button
                      onClick={() => playUpstreamAudio(question.char)}
                      className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm transition-all active:scale-95"
                    >
                      <Volume2 size={18} />
                      Putar Suara Huruf
                    </button>
                    <p className="text-[10px] text-slate-500 mt-2">Huruf apa yang kamu dengar?</p>
                  </>
                ) : (
                  <>
                    <Eye size={28} className="text-emerald-400 mb-3" />
                    <span className="text-7xl font-arabic font-bold text-emerald-400 leading-none">{question.char}</span>
                    <p className="text-[10px] text-slate-500 mt-3">Apa nama huruf ini?</p>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {question.options.map((name) => {
                  const isAnswer = name === question.answer;
                  const isPicked = picked === name;
                  return (
                    <button
                      key={name}
                      onClick={() => answerQuiz(name)}
                      disabled={!!picked}
                      className={`px-4 py-3 rounded-xl text-sm font-bold border transition-all ${
                        picked
                          ? isAnswer
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : isPicked
                              ? 'bg-red-500/20 border-red-400 text-red-300'
                              : 'bg-slate-950/40 border-slate-800 text-slate-500'
                          : 'bg-slate-950/40 border-slate-800 text-slate-200 hover:border-emerald-500/50'
                      }`}
                    >
                      <span className="flex items-center justify-center gap-2">
                        {picked && isAnswer && <Check size={16} />}
                        {picked && isPicked && !isAnswer && <X size={16} />}
                        {name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {picked && (
                <div className="flex items-center justify-between">
                  <p className={`text-xs font-bold ${picked === question.answer ? 'text-emerald-400' : 'text-red-400'}`}>
                    {picked === question.answer
                      ? 'Benar! Masya Allah.'
                      : `Kurang tepat — jawabannya ${question.answer} (${question.char}).`}
                  </p>
                  <button
                    onClick={nextQuestion}
                    className="flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs transition-all active:scale-95"
                  >
                    {qIndex + 1 >= questions.length ? 'Lihat Hasil' : 'Soal Berikutnya'}
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* =========================== MENULIS =========================== */}
      {subMode === 'menulis' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Panduan urutan goresan */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Pencil size={16} className="text-emerald-400" />
              Panduan Urutan Goresan
            </h3>
            <div className="flex gap-2">
              {guideChars.map((c) => (
                <button
                  key={c}
                  onClick={() => { setGuideChar(c); setStepIdx(0); setAutoPlay(false); }}
                  className={`flex flex-col items-center px-4 py-2 rounded-xl border transition-all ${
                    guideChar === c
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-950/40 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="text-2xl font-arabic font-bold leading-none">{c}</span>
                  <span className="text-[10px] text-slate-400 mt-1">{HIJAIYAH_MAP[c].nama}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-center bg-slate-900/60 border border-slate-800 rounded-xl py-6 relative">
              <span className="text-8xl font-arabic font-bold text-emerald-400 leading-none">{guideChar}</span>
              <span className="absolute top-2 right-3 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-2 py-0.5">
                Langkah {stepIdx + 1}/{guide.langkah.length}
              </span>
            </div>

            <ol className="space-y-2">
              {guide.langkah.map((step, i) => (
                <li
                  key={i}
                  className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 border transition-all ${
                    i === stepIdx
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-900/40 border-slate-800 text-slate-400'
                  }`}
                >
                  <span className={`flex shrink-0 items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold ${i === stepIdx ? 'bg-emerald-500 text-slate-950 animate-pulse' : 'bg-slate-800 text-slate-400'}`}>
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>

            <div className="flex gap-2">
              <button
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                disabled={stepIdx === 0}
                className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl text-xs transition-all disabled:opacity-50 border border-slate-700"
              >
                <ChevronLeft size={14} />
                Sebelumnya
              </button>
              <button
                onClick={() => { setStepIdx(0); setAutoPlay(true); }}
                className="flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-2 rounded-xl text-xs transition-all active:scale-95"
              >
                <Play size={14} />
                Putar Otomatis
              </button>
              <button
                onClick={() => setStepIdx((s) => Math.min(guide.langkah.length - 1, s + 1))}
                disabled={stepIdx >= guide.langkah.length - 1}
                className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl text-xs transition-all disabled:opacity-50 border border-slate-700"
              >
                Berikutnya
                <ChevronRight size={14} />
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Panduan goresan alif, ba, dan ta mengikuti animasi upstream (tanpa GIF agar ringan).
            </p>
          </div>

          {/* Canvas latih menulis */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Pencil size={16} className="text-emerald-400" />
              Latih Menulis — telusuri hurufnya
            </h3>
            <p className="text-xs text-slate-400">
              Gambar dengan jari atau mouse mengikuti bayangan huruf <span className="font-arabic text-emerald-300 text-base">{guideChar}</span> ({HIJAIYAH_MAP[guideChar].nama}).
            </p>
            <canvas
              ref={canvasRef}
              width={360}
              height={240}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDraw}
              onPointerLeave={endDraw}
              className="w-full bg-slate-900/60 border border-slate-800 rounded-xl touch-none cursor-crosshair"
              aria-label={`Kanva latih menulis huruf ${HIJAIYAH_MAP[guideChar].nama}`}
            />
            <div className="flex gap-2">
              <button
                onClick={drawGuideLetter}
                className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl text-xs transition-all border border-slate-700"
              >
                <Eraser size={14} />
                Hapus Coretan
              </button>
              <button
                onClick={() => speakTts(guideChar)}
                className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl text-xs transition-all border border-slate-700"
              >
                <Volume2 size={14} />
                Dengarkan Huruf
              </button>
            </div>
            <p className="text-[10px] text-slate-500">
              Coretan hanya untuk latihan — tidak dinilai otomatis. Untuk penilaian tajwid dan makhraj, gunakan Mode Evaluasi Tahsin.
            </p>
          </div>
        </div>
      )}

      {/* =========================== PROGRES =========================== */}
      {subMode === 'progres' && (
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 size={16} className="text-emerald-400" />
            Progres Belajar Saya
          </h3>
          <div className="flex items-center gap-3">
            <div className="flex-1 bg-slate-800 rounded-full h-3 overflow-hidden">
              <div className="bg-emerald-500 h-3 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
            </div>
            <span className="text-xs font-bold text-emerald-400 whitespace-nowrap">
              {learned.length} / {letters.length} huruf ({progressPct}%)
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Centang huruf yang sudah kamu kuasai — progres tersimpan otomatis di perangkat ini (localStorage).
          </p>
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
            {letters.map((char) => {
              const isLearned = learned.includes(char);
              return (
                <button
                  key={char}
                  onClick={() => toggleLearned(char)}
                  className={`flex flex-col items-center justify-center p-3 rounded-xl border transition-all ${
                    isLearned
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-950/40 border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="text-2xl font-arabic font-bold">{char}</span>
                  <span className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
                    {isLearned ? <Check size={10} className="text-emerald-400" /> : null}
                    {HIJAIYAH_MAP[char].nama}
                  </span>
                </button>
              );
            })}
          </div>
          {learned.length > 0 && (
            <button
              onClick={() => setLearned([])}
              className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-3 py-2 rounded-xl text-xs transition-all border border-slate-700"
            >
              <RotateCcw size={14} />
              Atur Ulang Progres
            </button>
          )}
        </div>
      )}

      {/* Footer credit */}
      <p className="text-[10px] text-slate-500 text-center border-t border-slate-800 pt-4">
        Didukung oleh <span className="text-slate-300">awahids/belajar-ngaji (MIT)</span> — audio dialirkan dari repo upstream.
      </p>
    </div>
  );
}

// InteractiveShowcase — "sangat interaktif" layer for the landing page.
// Zero new dependencies: React + CSS only. Pointer effects write straight
// to element styles (no re-render per mousemove) and honor reduced motion.
import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronRight, Mic, MessageSquare, RotateCcw, Search, Sparkles, Trophy } from 'lucide-react';
import { QURAN_SURAHS } from '../surahs';

type NavTab = 'tahsin' | 'qa' | 'research' | 'mcp' | 'admin' | 'register' | 'hijaiyah' | 'profile' | 'quran' | 'carousel' | 'fiqh';

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Animated counter: counts up once when scrolled into view ---
function Counter({ value, label, suffix = '' }: { value: number; label: string; suffix?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion()) { setN(value); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / 900);
        setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [value]);
  return (
    <div ref={ref} className="text-center">
      <div className="text-3xl sm:text-4xl font-black text-white tabular-nums">{n.toLocaleString('id-ID')}{suffix}</div>
      <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mt-1">{label}</div>
    </div>
  );
}

// --- Tajwid mini-quiz: tap the right rule, instant feedback, score ---
const QUIZ = [
  { word: 'بِسْمِ', latin: 'Bismi', options: ['Kasrah Khofadliyah', 'Idgham Syamsiyah', 'Mad Aridh Lissukun'], answer: 0 },
  { word: 'ٱللَّهِ', latin: 'Allāh', options: ['Idzhar Qamariyah', 'Tafkhim Ra', 'Tarqiq (Lafzhul Jalalah)'], answer: 2 },
  { word: 'ٱلرَّحْمَـٰنِ', latin: 'Ar-Raḥmāni', options: ['Mad Thabii saja', 'Idgham Syamsiyah & Mad Thabii', 'Ikhfa Syafawi'], answer: 1 },
  { word: 'ٱلْحَمْدُ', latin: 'Al-Ḥamdu', options: ['Idzhar Qamariyah', 'Idgham Bilaghunnah', 'Qalqalah Kubra'], answer: 0 },
];

function TajwidQuiz() {
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const q = QUIZ[qi];
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === q.answer) setScore((s) => s + 1);
  };
  const next = () => {
    if (qi + 1 >= QUIZ.length) { setDone(true); return; }
    setQi((v) => v + 1);
    setPicked(null);
  };
  const retry = () => { setQi(0); setPicked(null); setScore(0); setDone(false); };
  if (done) {
    return (
      <div className="text-center py-6">
        <Trophy size={40} className="mx-auto text-amber-400" />
        <p className="text-2xl font-black text-white mt-3">Skor: {score}/{QUIZ.length}</p>
        <p className="text-sm text-slate-400 mt-1">{score === QUIZ.length ? 'Sempurna! Tajwidmu sudah kuat.' : score >= 2 ? 'Bagus! Sedikit lagi sempurna.' : 'Terus latihan, coba lagi!'}</p>
        <button onClick={retry} className="mt-4 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-all active:scale-95 inline-flex items-center gap-2 cursor-pointer">
          <RotateCcw size={16} /> Main Lagi
        </button>
      </div>
    );
  }
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Soal {qi + 1}/{QUIZ.length} · Skor {score}</p>
      <p className="text-4xl text-center my-4 font-bold text-white" dir="rtl" lang="ar">{q.word}</p>
      <p className="text-center text-sm text-slate-400 -mt-2 mb-4">{q.latin} — hukum tajwid apa yang berlaku?</p>
      <div className="space-y-2">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer;
          const isPicked = i === picked;
          return (
            <button
              key={opt}
              onClick={() => pick(i)}
              disabled={picked !== null}
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-semibold transition-all active:scale-[0.98] cursor-pointer ${
                picked === null
                  ? 'border-slate-800 bg-slate-900 hover:border-emerald-500/60 hover:bg-slate-800'
                  : isAnswer
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : isPicked
                      ? 'border-rose-500 bg-rose-500/15 text-rose-300'
                      : 'border-slate-800 bg-slate-900 opacity-50'
              }`}
            >
              {opt}{picked !== null && isAnswer ? ' ✓' : picked !== null && isPicked ? ' ✕' : ''}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <button onClick={next} className="mt-4 w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold transition-all active:scale-95 cursor-pointer">
          {qi + 1 >= QUIZ.length ? 'Lihat Skor' : 'Soal Berikutnya'}
        </button>
      )}
    </div>
  );
}

export default function InteractiveShowcase({ onNavigate }: { onNavigate: (tab: NavTab) => void }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'Semua' | 'Makkiyah' | 'Madaniyah'>('Semua');
  const spotRef = useRef<HTMLDivElement>(null);

  const results = QURAN_SURAHS.filter((s) => {
    const q = query.trim().toLowerCase();
    const matchQ = !q || s.number.toString() === q || s.englishName.toLowerCase().includes(q) || s.name.translation.id.toLowerCase().includes(q);
    const matchF = filter === 'Semua' || s.revelation === filter;
    return matchQ && matchF;
  }).slice(0, 12);

  // Spotlight follows the pointer; tilt on hover. Direct style writes only.
  const onSpotMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = spotRef.current;
    if (!el || reducedMotion()) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  return (
    <section className="py-16 sm:py-24 border-b border-slate-900 bg-slate-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-3">
            <Sparkles size={14} /><span>Coba Langsung — Interaktif</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white">Sentuh, Cari, Mainkan</h2>
          <p className="mt-4 text-base sm:text-lg text-slate-400 leading-relaxed">
            Bukan sekadar dibaca. Gerakkan kursor, cari surah, dan uji tajwidmu — semua langsung di halaman ini.
          </p>
        </div>

        {/* Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
          <Counter value={114} label="Surah" />
          <Counter value={6236} label="Ayat" />
          <Counter value={30} label="Juz" />
          <Counter value={10} label="Qiraat" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Spotlight + surah search */}
          <div
            ref={spotRef}
            onPointerMove={onSpotMove}
            className="spotlight-card relative overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/80 p-6"
          >
            <h3 className="text-xl font-bold text-white flex items-center gap-2"><BookOpen size={20} className="text-emerald-400" /> Cari Surah</h3>
            <p className="text-sm text-slate-400 mt-1 mb-4">Ketik nama, nomor, atau arti. Klik surah untuk buka Mushaf.</p>
            <div className="relative mb-3">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Contoh: Al-Baqarah, 2, Sapi Betina…"
                aria-label="Cari surah"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-3 text-sm text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
            </div>
            <div className="flex gap-2 mb-4">
              {(['Semua', 'Makkiyah', 'Madaniyah'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 cursor-pointer ${filter === f ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
              {results.length === 0 && <p className="text-sm text-slate-400 col-span-2 py-4 text-center">Tidak ada surah yang cocok.</p>}
              {results.map((s) => (
                <button
                  key={s.number}
                  onClick={() => onNavigate('quran')}
                  className="tilt-card flex items-center gap-3 text-left px-3 py-2.5 rounded-xl border border-slate-800 bg-slate-950 hover:border-emerald-500/60 hover:bg-slate-900 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <span className="w-8 h-8 shrink-0 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-black flex items-center justify-center">{s.number}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-slate-100 truncate">{s.englishName}</span>
                    <span className="block text-xs text-slate-400 truncate">{s.name.translation.id} · {s.numberOfVerses} ayat · {s.revelation}</span>
                  </span>
                  <ChevronRight size={16} className="text-slate-500 shrink-0" />
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-3">Menampilkan {results.length} dari 114 surah.</p>
          </div>

          {/* Tajwid quiz */}
          <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6">
            <h3 className="text-xl font-bold text-white flex items-center gap-2"><Mic size={20} className="text-amber-400" /> Kuis Tajwid Kilat</h3>
            <p className="text-sm text-slate-400 mt-1 mb-5">4 soal, jawaban langsung dinilai. Tanpa login, tanpa loading.</p>
            <TajwidQuiz />
            <button
              onClick={() => onNavigate('tahsin')}
              className="mt-6 w-full py-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-sm font-bold transition-all active:scale-[0.98] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquare size={16} /> Lanjut Uji Suara Tahsin
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

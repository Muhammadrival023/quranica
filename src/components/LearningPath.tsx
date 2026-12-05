// Jalur Belajar Terstruktur — kurikulum bertahap di atas fitur Quranica yang
// sudah ada (tidak ada konten baru dari upstream di sini).
//   1 Hijaiyah (Belajar Ngaji) → 2 Tajwid (Makharijul Huruf) → 3 Tahsin
//   → 4 Mushaf → 5 Hafizh → 6 Ulumul Qur'an.
// Progres dibaca LANGSUNG dari kunci localStorage fitur sumber bila ada
// (quranica_hijaiyah_progress, quranica_hafizh_progress) — tidak diduplikasi.
// Tahap tanpa sinyal progres memakai penilaian mandiri yang tersimpan di
// kunci jalur ini (quranica_learning_path). Prasyarat bersifat lunak:
// tahap yang "terkunci" tetap bisa dibuka, hanya diberi catatan.
import React, { useState } from 'react';
import {
  Activity, BookMarked, BookOpen, Brain, CheckCircle2, ChevronRight,
  GraduationCap, Lock, Mic, RotateCcw, Route,
} from 'lucide-react';
import { HIJAIYAH_MAP } from '../data/hijaiyahMap';
import UlumulQuran from './UlumulQuran';
import ProgressBackupCard from './ProgressBackupCard';
import DataVersionBadge from './DataVersionBadge';

const PATH_KEY = 'quranica_learning_path';
const HIJAIYAH_KEY = 'quranica_hijaiyah_progress';
const HAFIZH_KEY = 'quranica_hafizh_progress';
const HAFIZH_TARGET = 7; // Al-Fatihah 1–7
const TOTAL_LETTERS = Object.keys(HIJAIYAH_MAP).length;

type StageId = 'hijaiyah' | 'tajwid' | 'tahsin' | 'mushaf' | 'hafizh' | 'ulum';

interface Stage {
  id: StageId;
  title: string;
  desc: string;
  targetLabel: string;
  tab: string;
  icon: React.ReactNode;
  accent: string;
  completion: 'derived' | 'manual';
  rule: string;
}

const STAGES: Stage[] = [
  {
    id: 'hijaiyah',
    title: 'Hijaiyah — Mengenal Huruf',
    desc: 'Belajar 28 huruf hijaiyah: dengarkan bunyinya, kenali bentuk dan harakatnya, lalu uji dengan kuis.',
    targetLabel: 'Tab Belajar Ngaji',
    tab: 'hijaiyah',
    icon: <Activity size={20} />,
    accent: 'text-cyan-700',
    completion: 'derived',
    rule: 'Selesai bila ke-28 huruf sudah ditandai "dikuasai" di tab Belajar Ngaji.',
  },
  {
    id: 'tajwid',
    title: 'Tajwid — Makhraj & Sifat Huruf',
    desc: 'Pelajari 5 makhraj utama dan sifat huruf — dari mana setiap huruf keluar dan bagaimana ia dibunyikan.',
    targetLabel: 'Tab Tahsin · Panduan Makharijul Huruf',
    tab: 'tahsin',
    icon: <BookOpen size={20} />,
    accent: 'text-amber-800',
    completion: 'manual',
    rule: 'Tandai selesai bila sudah membaca panduan 5 makhraj utama dan memahami letak artikulasi huruf.',
  },
  {
    id: 'tahsin',
    title: 'Tahsin — Evaluasi & Pelacak Bacaan',
    desc: 'Latih bacaan ayat: rekam dan terima koreksi di Mode Evaluasi, lalu uji kelancaran dengan Pelacak Real-Time.',
    targetLabel: 'Tab Tahsin',
    tab: 'tahsin',
    icon: <Mic size={20} />,
    accent: 'text-green-700',
    completion: 'manual',
    rule: 'Tandai selesai bila sudah merekam 1 ayat di Mode Evaluasi dan melatihnya sampai memuaskan, lalu mencoba Pelacak Real-Time.',
  },
  {
    id: 'mushaf',
    title: 'Mushaf — Tilawah Tartil',
    desc: 'Baca Mushaf 30 juz dengan tartil — teks rasm Utsmani, terjemahan, dan audio qari.',
    targetLabel: 'Tab Mushaf',
    tab: 'quran',
    icon: <BookMarked size={20} />,
    accent: 'text-teal-700',
    completion: 'manual',
    rule: 'Tandai selesai bila sudah membaca 1 halaman Mushaf sampai selesai dengan tartil.',
  },
  {
    id: 'hafizh',
    title: 'Hafizh — Menghafal Ayat',
    desc: 'Hafalkan ayat demi ayat dengan mode sembunyi-ingat dan loop audio, lalu uji hafalan dari ingatan.',
    targetLabel: 'Tab Hafizh',
    tab: 'hafizh',
    icon: <Brain size={20} />,
    accent: 'text-lime-700',
    completion: 'derived',
    rule: 'Selesai bila 7 ayat sudah berstatus Lancar atau Mutqin di tab Hafizh (mulai dari Al-Fatihah 1–7).',
  },
  {
    id: 'ulum',
    title: "Ulumul Qur'an — Memahami Ilmu Al-Qur'an",
    desc: 'Dalami ilmu Al-Qur\'an: ayat mutasyabihat, matan Durrah, kitab rujukan, banding tafsir, serta i\'rab dan asbabun nuzul.',
    targetLabel: 'Bagian Ulumul Qur\u2019an (di dalam jalur ini)',
    tab: 'ulum',
    icon: <GraduationCap size={20} />,
    accent: 'text-violet-700',
    completion: 'manual',
    rule: 'Tandai selesai bila sudah menjelajahi satu sub-bagian sampai tuntas (mis. 1 juz Mutasyabihat atau 1 seksi Durrah).',
  },
];

function readHijaiyahCount(): number {
  try {
    const raw = localStorage.getItem(HIJAIYAH_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr) ? arr.length : 0;
  } catch {
    return 0;
  }
}

function readHafizhStrong(): number {
  try {
    const raw = localStorage.getItem(HAFIZH_KEY);
    const obj = raw ? (JSON.parse(raw) as Record<string, { status?: string }>) : {};
    return Object.values(obj).filter((e) => e?.status === 'lancar' || e?.status === 'mutqin').length;
  } catch {
    return 0;
  }
}

function readManual(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PATH_KEY);
    const obj = raw ? (JSON.parse(raw) as unknown) : {};
    return obj && typeof obj === 'object' ? (obj as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export default function LearningPath({ onNavigateToTab }: { onNavigateToTab: (tab: string) => void }) {
  // Tab di-remount setiap ganti tab (key={activeTab} di App), jadi baca
  // localStorage di initializer sudah cukup untuk data yang segar.
  const [hijaiyahCount] = useState<number>(readHijaiyahCount);
  const [hafizhStrong] = useState<number>(readHafizhStrong);
  const [manual, setManual] = useState<Record<string, string>>(readManual);

  // Tahap 6 (Ulumul Qur'an) tidak lagi berupa tab sendiri — kontennya
  // ditampilkan di dalam jalur ini.
  const [showUlum, setShowUlum] = useState(false);

  const goToStage = (stage: Stage) => {
    if (stage.id === 'ulum') setShowUlum(true);
    else onNavigateToTab(stage.tab);
  };

  const saveManual = (next: Record<string, string>) => {
    setManual(next);
    try {
      localStorage.setItem(PATH_KEY, JSON.stringify(next));
    } catch {
      /* abaikan */
    }
  };

  const toggleManual = (id: StageId) => {
    const next = { ...manual };
    if (next[id]) delete next[id];
    else next[id] = new Date().toISOString().slice(0, 10);
    saveManual(next);
  };

  const isDone = (stage: Stage): boolean => {
    if (stage.id === 'hijaiyah') return hijaiyahCount >= TOTAL_LETTERS;
    if (stage.id === 'hafizh') return hafizhStrong >= HAFIZH_TARGET;
    return Boolean(manual[stage.id]);
  };

  const progressText = (stage: Stage): string => {
    if (stage.id === 'hijaiyah') return `${Math.min(hijaiyahCount, TOTAL_LETTERS)}/${TOTAL_LETTERS} huruf ditandai dikuasai`;
    if (stage.id === 'hafizh') return `${Math.min(hafizhStrong, HAFIZH_TARGET)}/${HAFIZH_TARGET} ayat berstatus Lancar / Mutqin`;
    return manual[stage.id] ? `Ditandai selesai ${manual[stage.id]}` : 'Belum ditandai selesai';
  };

  const doneCount = STAGES.filter(isDone).length;
  const pct = Math.round((doneCount / STAGES.length) * 100);
  const nextStage = STAGES.find((s) => !isDone(s));

  const resetPath = () => {
    if (!window.confirm('Hapus semua tanda selesai manual di jalur ini? Progres Belajar Ngaji dan Hafizh tidak ikut terhapus.')) return;
    saveManual({});
  };

  if (showUlum) {
    return (
      <div className="space-y-4 bg-[#f8faf9] rounded-3xl p-4 sm:p-6">
        <button
          onClick={() => setShowUlum(false)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-stone-200 text-stone-700 hover:text-stone-900 text-sm font-bold transition-all"
        >
          ← Kembali ke Jalur Belajar
        </button>
        <UlumulQuran onNavigateToTab={onNavigateToTab} />
      </div>
    );
  }

  return (
    <div className="space-y-6 bg-[#f8faf9] rounded-3xl p-4 sm:p-6">
      {/* ── Header + progres keseluruhan ── */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2.5 rounded-xl bg-green-50 border border-green-200">
            <Route size={22} className="text-green-700" />
          </div>
          <div>
            <p className="text-2xl font-bold text-green-800 leading-tight" dir="rtl" style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>التَّعَلُّم المُنَظَّم</p>
            <h2 className="font-bold text-lg text-stone-900">Belajar Terstruktur</h2>
            <p className="text-sm text-stone-600">
              Ikuti tahap demi tahap — dari mengenal huruf sampai memahami ilmu Al-Qur&apos;an.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <div className="flex-1 h-3 rounded-full bg-stone-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-sm font-bold text-stone-800 whitespace-nowrap">
            {doneCount}/{STAGES.length} tahap · {pct}%
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          {nextStage && (
            <button
              onClick={() => goToStage(nextStage)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-bold transition-all"
            >
              Lanjutkan: Tahap {STAGES.indexOf(nextStage) + 1} — {nextStage.title.split(' — ')[0]}
              <ChevronRight size={16} />
            </button>
          )}
          {doneCount === STAGES.length && (
            <span className="text-sm font-bold text-green-800">🎉 Jalur selesai — barakallahu fiik!</span>
          )}
          <button
            onClick={resetPath}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-stone-200 text-stone-600 hover:text-stone-800 text-xs font-bold transition-all"
          >
            <RotateCcw size={14} /> Atur ulang tanda selesai
          </button>
        </div>
        <p className="text-xs text-stone-500 mt-3">
          Progres tersimpan lokal di perangkat ini (localStorage). Tahap Hijaiyah &amp; Hafizh dibaca langsung dari
          progres fiturnya — menghapus tanda jalur tidak menghapus progres kedua fitur itu.
        </p>
      </div>

      {/* ── Tahap-tahap ── */}
      <div className="space-y-4">
        {STAGES.map((stage, idx) => {
          const done = isDone(stage);
          const locked = idx > 0 && !isDone(STAGES[idx - 1]);
          const isNext = !done && !locked;
          return (
            <div key={stage.id} className="relative">
              {idx < STAGES.length - 1 && (
                <div className="absolute left-[27px] top-[68px] bottom-[-16px] w-px bg-stone-200" aria-hidden />
              )}
              <div
                className={`relative bg-white border rounded-2xl p-5 shadow-sm ${
                  done ? 'border-green-300' : locked ? 'border-stone-200 opacity-90' : 'border-stone-200'
                }`}
              >
                <div className="flex gap-4">
                  <div
                    className={`shrink-0 w-11 h-11 rounded-full flex items-center justify-center font-bold border ${
                      done
                        ? 'bg-green-100 border-green-300 text-green-800'
                        : 'bg-white border-stone-300 text-stone-700'
                    }`}
                  >
                    {done ? <CheckCircle2 size={22} /> : <span className="text-base">{idx + 1}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={stage.accent}>{stage.icon}</span>
                      <h3 className="font-bold text-stone-900">{stage.title}</h3>
                      {done && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-800 border border-green-200 font-bold">
                          Selesai
                        </span>
                      )}
                      {!done && locked && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-stone-200 text-stone-600 border border-stone-300 font-bold flex items-center gap-1">
                          <Lock size={10} /> Terkunci — selesaikan tahap {idx} dulu
                        </span>
                      )}
                      {!done && isNext && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-800 border border-green-200 font-bold">
                          Tahap berikutnya
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-stone-600 mt-1">{stage.desc}</p>
                    <p className="text-xs text-stone-500 mt-2">
                      <span className="font-bold text-stone-700">{stage.targetLabel}</span>
                      {' · '}
                      {progressText(stage)}
                    </p>
                    <p className="text-xs text-stone-500 mt-1">
                      <span className="font-bold text-stone-600">Aturan selesai: </span>
                      {stage.rule}
                      {stage.completion === 'derived' && (
                        <span className="text-green-700"> (Otomatis dari progres fitur.)</span>
                      )}
                      {stage.completion === 'manual' && (
                        <span className="text-amber-800"> (Penilaian mandiri.)</span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      <button
                        onClick={() => goToStage(stage)}
                        className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                          done
                            ? 'bg-white border border-stone-300 text-stone-700 hover:text-stone-900'
                            : locked
                              ? 'bg-white border border-stone-300 text-stone-600 hover:text-stone-800'
                              : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md'
                        }`}
                      >
                        {done ? 'Buka lagi' : locked ? 'Buka (prasyarat belum selesai)' : 'Mulai'}
                        <ChevronRight size={15} />
                      </button>
                      {stage.completion === 'manual' && (
                        <button
                          onClick={() => toggleManual(stage.id)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border ${
                            manual[stage.id]
                              ? 'bg-white border-stone-300 text-stone-600 hover:text-stone-800'
                              : 'bg-green-50 border-green-300 text-green-800 hover:bg-green-100'
                          }`}
                        >
                          {manual[stage.id] ? 'Batalkan tanda selesai' : 'Tandai selesai'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Cadangan progres (QUL: Export/Import Data) ── */}
      <ProgressBackupCard />
      <DataVersionBadge versionKey="learningPath" />
    </div>
  );
}

// MIT License — Copyright (c) 2024-present Tarteel, Inc.
// Fitur Hafizh ini memakai model Mushaf Layout dari
// https://github.com/TarteelAI/quranic-universal-library (MIT):
// halaman Mushaf Madani 1–604 (page_number, first_word_id / last_word_id)
// diwakili di sini oleh indeks halaman di src/data/hafizhPageIndex.ts
// (batas awal/akhir ayat per halaman + juz). Repo QUL adalah CMS Rails
// (~700 MB, data di Postgres/dataset) — TIDAK di-clone; yang dipakai
// hanya model layout halamannya. Teks Qur'an via AlQuran Cloud
// (quran-uthmani + id.indonesian); audio per ayat via EveryAyah
// (pola stabil Alafasy_128kbps). Audio CDN Tarteel TIDAK di-hotlink,
// mengikuti panduan QUL ("download and self-host; do not hotlink").
// Progres hafalan tersimpan lokal (localStorage), tanpa server.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked, Brain, ChevronDown, Eye, EyeOff, Headphones,
  Loader2, Play, RotateCcw, Square, Volume2, Mic, AlertTriangle,
  TrendingUp, CheckCircle2,
} from 'lucide-react';
import { QURAN_SURAHS } from '../surahs';
import { HAFIZH_PAGES, getPage, getJuzRange, type HafizhPage } from '../data/hafizhPageIndex';
import RealTimeTracker from './RealTimeTracker';
import ArabicScriptPicker from './ArabicScriptPicker';
import SurahInfoPanel from './SurahInfoPanel';
import DataVersionBadge from './DataVersionBadge';
import { ARABIC_SCRIPTS, SCRIPT_STORAGE_KEY, type ArabicScriptId } from '../data/arabicScripts';

type PickerMode = 'surah' | 'page' | 'juz';
type SubView = 'hafal' | 'uji' | 'progres';
type HafizhStatus = 'baru' | 'latihan' | 'lancar' | 'mutqin';
type RepeatMode = '1' | '3' | '5' | 'loop';

interface AyahText { arabic: string; translation: string; }
interface ProgressEntry { status: HafizhStatus; reps: number; lastPracticed: string; }

const PROGRESS_KEY = 'quranica_hafizh_progress';
const STATUS_ORDER: HafizhStatus[] = ['baru', 'latihan', 'lancar', 'mutqin'];
const STATUS_LABEL: Record<HafizhStatus, string> = {
  baru: 'Baru', latihan: 'Latihan', lancar: 'Lancar', mutqin: 'Mutqin',
};
const STATUS_STYLE: Record<HafizhStatus, string> = {
  baru: 'bg-stone-200 text-stone-700 border-stone-300',
  latihan: 'bg-amber-100 text-amber-800 border-amber-300',
  lancar: 'bg-sky-100 text-sky-800 border-sky-300',
  mutqin: 'bg-green-100 text-green-800 border-green-300',
};

function parseKey(key: string): [number, number] {
  const [s, a] = key.split(':').map(Number);
  return [s, a];
}

function globalAyah(surah: number, ayah: number): number {
  let n = ayah;
  for (let i = 0; i < surah - 1; i++) n += QURAN_SURAHS[i].numberOfVerses;
  return n;
}

/** Kembangkan rentang "s:a" → "s:a" menjadi daftar kunci ayat. */
function expandRange(start: string, end: string): string[] {
  const [s1, a1] = parseKey(start);
  const [s2, a2] = parseKey(end);
  const out: string[] = [];
  for (let s = s1; s <= s2; s++) {
    const from = s === s1 ? a1 : 1;
    const to = s === s2 ? a2 : QURAN_SURAHS[s - 1].numberOfVerses;
    for (let a = from; a <= to; a++) out.push(`${s}:${a}`);
  }
  return out;
}

function everyAyahUrl(surah: number, ayah: number): string {
  return `https://everyayah.com/data/Alafasy_128kbps/${String(surah).padStart(3, '0')}${String(ayah).padStart(3, '0')}.mp3`;
}

/** Audio surah penuh tanpa jeda (QUL: Audio Management — gapless). */
function gaplessSurahUrl(surah: number): string {
  return `https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/${surah}.mp3`;
}

interface WordGloss {
  arabic: string;
  gloss: string;
}

/** Format edisi quran-wordbyword: `arab|gloss|x|y|i$...` per ayat. */
function parseWordByWord(text: string): WordGloss[] {
  return text
    .split('$')
    .map((chunk) => {
      const parts = chunk.split('|');
      return { arabic: (parts[0] || '').trim(), gloss: (parts[1] || '').trim() };
    })
    .filter((w) => w.arabic);
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function surahName(surah: number): string {
  const m = QURAN_SURAHS[surah - 1];
  return m ? `${m.englishName} (${m.arab})` : `Surah ${surah}`;
}

function loadProgress(): Record<string, ProgressEntry> {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}'); } catch { return {}; }
}

const SUB_TABS: { id: SubView; label: string; icon: React.ReactNode }[] = [
  { id: 'hafal', label: 'Hafal', icon: <BookMarked size={15} /> },
  { id: 'uji', label: 'Uji Hafalan', icon: <Mic size={15} /> },
  { id: 'progres', label: 'Progres', icon: <TrendingUp size={15} /> },
];

export default function HafizhPanel() {
  const [view, setView] = useState<SubView>('hafal');

  /* ── Picker ── */
  const [picker, setPicker] = useState<PickerMode>('page');
  const [surah, setSurah] = useState(1);
  const [ayahFrom, setAyahFrom] = useState(1);
  const [ayahTo, setAyahTo] = useState(7);
  const [page, setPage] = useState(1);
  const [juz, setJuz] = useState(1);
  const [activeKeys, setActiveKeys] = useState<string[]>(['1:1', '1:2', '1:3', '1:4', '1:5', '1:6', '1:7']);
  const [activeLabel, setActiveLabel] = useState('Halaman 1 · Al-Fatihah 1–7');

  /* ── Teks ayat ── */
  const [texts, setTexts] = useState<Record<string, AyahText>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(10);
  const [showTranslation, setShowTranslation] = useState(true);

  /* ── Skrip Arab (QUL: Arabic Scripts) ── */
  const [script, setScript] = useState<ArabicScriptId>(() => {
    try {
      const saved = localStorage.getItem(SCRIPT_STORAGE_KEY);
      return ARABIC_SCRIPTS.some((s) => s.id === saved) ? (saved as ArabicScriptId) : 'uthmani';
    } catch {
      return 'uthmani';
    }
  });
  const [showWordByWord, setShowWordByWord] = useState(false);
  const [wordTexts, setWordTexts] = useState<Record<string, WordGloss[]>>({});

  /* ── Sembunyi-ingat ── */
  // kunci ayat → set indeks kata yang masih tersembunyi
  const [hidden, setHidden] = useState<Record<string, Set<number>>>({});

  /* ── Putar dengar ── */
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('3');
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [repeatLeft, setRepeatLeft] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  /* ── Audio gapless (QUL: Audio Management — gapless) ── */
  const [gaplessSurah, setGaplessSurah] = useState<number | null>(null);
  const gaplessRef = useRef<HTMLAudioElement | null>(null);

  /* ── Uji hafalan ── */
  const [testIdx, setTestIdx] = useState(0);

  /* ── Progres ── */
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>(loadProgress);

  const surahMeta = QURAN_SURAHS[surah - 1];
  const pageMeta: HafizhPage | undefined = getPage(page);
  const juzRange = useMemo(() => getJuzRange(juz), [juz]);
  const loadedKeys = useMemo(() => activeKeys.slice(0, visibleCount), [activeKeys, visibleCount]);

  const applySelection = useCallback((keys: string[], label: string) => {
    setActiveKeys(keys);
    setVisibleCount(10);
    setActiveLabel(label);
    setHidden({});
    setTestIdx(0);
    stopAudio();
    setLoadError(null);
  }, []);

  const applyPicker = () => {
    if (picker === 'surah') {
      const from = Math.max(1, Math.min(ayahFrom, surahMeta.numberOfVerses));
      const to = Math.max(from, Math.min(ayahTo, surahMeta.numberOfVerses));
      applySelection(expandRange(`${surah}:${from}`, `${surah}:${to}`), `${surahName(surah)} ${from}–${to}`);
    } else if (picker === 'page') {
      const p = getPage(page);
      if (!p) return;
      applySelection(
        expandRange(p.start, p.end),
        `Halaman ${p.page} · Juz ${p.juz} · ${surahName(parseKey(p.start)[0])} ${parseKey(p.start)[1]} – ${surahName(parseKey(p.end)[0])} ${parseKey(p.end)[1]}`,
      );
    } else {
      const r = getJuzRange(juz);
      if (!r) return;
      applySelection(expandRange(r.start, r.end), `Juz ${juz} · ${r.start} – ${r.end}`);
    }
  };

  const changeScript = (id: ArabicScriptId) => {
    setScript(id);
    try {
      localStorage.setItem(SCRIPT_STORAGE_KEY, id);
    } catch {
      /* abaikan */
    }
    setTexts({});
    setWordTexts({});
  };

  /* ── Ekspor halaman aktif (QUL: Mushaf Layouts / Export Data) ── */
  const exportSelection = (format: 'json' | 'txt') => {
    const slug = activeLabel.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase();
    const rows = loadedKeys.map((k) => {
      const [s, a] = parseKey(k);
      return { surah: s, ayah: a, key: k, arabic: texts[k]?.arabic || '', translation: texts[k]?.translation || '' };
    });
    if (format === 'json') {
      downloadTextFile(
        `quranica-hafizh-${slug}.json`,
        JSON.stringify(
          {
            app: 'quranica',
            feature: 'hafizh',
            layout: 'Mushaf Madani (604 halaman)',
            script,
            exportedAt: new Date().toISOString(),
            label: activeLabel,
            ayahs: rows,
          },
          null,
          2,
        ),
        'application/json',
      );
    } else {
      const lines = [`Quranica — Hafizh · ${activeLabel}`, `Layout: Mushaf Madani · Skrip: ${script}`, ''];
      for (const r of rows) lines.push(`QS ${r.surah}:${r.ayah}`, r.arabic, r.translation, '');
      downloadTextFile(`quranica-hafizh-${slug}.txt`, lines.join('\n'));
    }
  };

  /* ── Ambil teks ayat (AlQuran Cloud, per ayat, cache per sesi) ── */
  useEffect(() => {
    const missing = loadedKeys.filter((k) => !texts[k]);
    if (missing.length === 0) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all(missing.map(async (k) => {
      try {
        const edition = ARABIC_SCRIPTS.find((s) => s.id === script)?.edition || 'quran-uthmani';
        const res = await fetch(`https://api.alquran.cloud/v1/ayah/${k}/editions/${edition},id.indonesian`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        return [k, { arabic: json?.data?.[0]?.text || '', translation: json?.data?.[1]?.text || '' }] as const;
      } catch {
        return [k, null] as const;
      }
    })).then((rows) => {
      if (cancelled) return;
      const next: Record<string, AyahText> = {};
      const failed: string[] = [];
      for (const [k, v] of rows) {
        if (v && v.arabic) next[k] = v;
        else failed.push(k);
      }
      setTexts((p) => ({ ...p, ...next }));
      if (failed.length > 0) setLoadError(`Gagal memuat ${failed.length} ayat (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}) — periksa koneksi lalu tekan "Muat ulang".`);
      setLoading(false);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKeys.join(','), script]);

  /* ── Kata per kata (QUL: Arabic Scripts — word by word) ── */
  useEffect(() => {
    if (!showWordByWord) return;
    const missing = loadedKeys.filter((k) => !wordTexts[k] && texts[k]);
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(missing.map(async (k) => {
      try {
        const res = await fetch(`https://api.alquran.cloud/v1/ayah/${k}/editions/quran-wordbyword`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        return [k, parseWordByWord(json?.data?.[0]?.text || '')] as const;
      } catch {
        return [k, [] as WordGloss[]] as const;
      }
    })).then((rows) => {
      if (cancelled) return;
      const next: Record<string, WordGloss[]> = {};
      for (const [k, v] of rows) if (v.length > 0) next[k] = v;
      if (Object.keys(next).length > 0) setWordTexts((p) => ({ ...p, ...next }));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedKeys.join(','), showWordByWord, texts]);

  /* ── Putar dengar ── */
  function stopAudio() {
    try { audioRef.current?.pause(); } catch { /* abaikan */ }
    audioRef.current = null;
    setPlayingIdx(null);
    setRepeatLeft(0);
    stopGapless();
  }

  function stopGapless() {
    try { gaplessRef.current?.pause(); } catch { /* abaikan */ }
    gaplessRef.current = null;
    setGaplessSurah(null);
  }

  const playGapless = () => {
    const firstKey = activeKeys[0];
    if (!firstKey) return;
    const [s] = parseKey(firstKey);
    stopAudio();
    setAudioError(null);
    const audio = new Audio(gaplessSurahUrl(s));
    gaplessRef.current = audio;
    setGaplessSurah(s);
    audio.onerror = () => {
      setAudioError(`Audio gapless surah ${s} gagal dimuat (cdn.islamic.network). Coba lagi atau periksa koneksi.`);
      setGaplessSurah(null);
    };
    audio.onended = () => setGaplessSurah(null);
    void audio.play().catch(() => setAudioError('Pemutaran audio diblokir browser — tekan tombol putar sekali lagi.'));
  };

  const repeatLeftRef = useRef(0);
  const playAyah = useCallback((idx: number, repeats?: number) => {
    const key = loadedKeys[idx];
    if (!key) return;
    const [s, a] = parseKey(key);
    stopAudio();
    setAudioError(null);
    const audio = new Audio(everyAyahUrl(s, a));
    audioRef.current = audio;
    const total = repeats ?? (repeatMode === 'loop' ? Infinity : Number(repeatMode));
    setPlayingIdx(idx);
    setRepeatLeft(total);
    repeatLeftRef.current = total;
    audio.onerror = () => {
      setAudioError(`Audio ayat ${key} gagal dimuat (EveryAyah). Coba lagi atau periksa koneksi.`);
      setPlayingIdx(null);
    };
    audio.onended = () => {
      if (repeatMode === 'loop') { audio.currentTime = 0; void audio.play().catch(() => undefined); return; }
      const left = (repeatLeftRef.current - 1);
      repeatLeftRef.current = left;
      setRepeatLeft(left);
      if (left > 0) { audio.currentTime = 0; void audio.play().catch(() => undefined); return; }
      // Lanjut ke ayat berikutnya dalam rentang
      if (idx + 1 < loadedKeys.length) playAyah(idx + 1);
      else { setPlayingIdx(null); markPracticed(loadedKeys[idx]); }
    };
    void audio.play().catch(() => setAudioError('Pemutaran audio diblokir browser — tekan tombol putar sekali lagi.'));
  }, [loadedKeys, repeatMode]);

  useEffect(() => () => { try { audioRef.current?.pause(); } catch { /* abaikan */ } try { gaplessRef.current?.pause(); } catch { /* abaikan */ } }, []);

  /* ── Progres ── */
  const saveProgress = (next: Record<string, ProgressEntry>) => {
    setProgress(next);
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(next)); } catch { /* abaikan */ }
  };

  const setStatus = (key: string, status: HafizhStatus) => {
    const prev = progress[key];
    saveProgress({
      ...progress,
      [key]: {
        status,
        reps: (prev?.reps || 0) + (status !== 'baru' ? 1 : 0),
        lastPracticed: new Date().toISOString().slice(0, 10),
      },
    });
  };

  const markPracticed = (key: string) => {
    const prev = progress[key];
    if (!prev) return;
    saveProgress({ ...progress, [key]: { ...prev, reps: prev.reps + 1, lastPracticed: new Date().toISOString().slice(0, 10) } });
  };

  const resetProgress = () => {
    if (!window.confirm('Hapus seluruh progres hafalan di perangkat ini?')) return;
    saveProgress({});
  };

  /* ── Sembunyi-ingat helpers ── */
  const hideAll = (key: string) => {
    const words = (texts[key]?.arabic || '').split(/\s+/).filter(Boolean);
    setHidden((p) => ({ ...p, [key]: new Set(words.map((_, i) => i)) }));
  };
  const revealAll = (key: string) => setHidden((p) => ({ ...p, [key]: new Set() }));
  const revealWord = (key: string, i: number) => {
    setHidden((p) => {
      const next = new Set(p[key] || []);
      next.delete(i);
      return { ...p, [key]: next };
    });
  };

  /* ── Dashboard progres ── */
  const stats = useMemo(() => {
    const entries = Object.entries(progress);
    const mutqin = entries.filter(([, e]) => e.status === 'mutqin').length;
    const lancar = entries.filter(([, e]) => e.status === 'lancar').length;
    const perJuz: Record<number, { total: number; mutqin: number }> = {};
    for (const [key, e] of entries) {
      const [s, a] = parseKey(key);
      const g = globalAyah(s, a);
      const jz = HAFIZH_PAGES.find((pg) => {
        const [gs] = parseKey(pg.start);
        const [ge] = parseKey(pg.end);
        return g >= globalAyah(gs, parseKey(pg.start)[1]) && g <= globalAyah(ge, parseKey(pg.end)[1]);
      })?.juz;
      if (!jz) continue;
      perJuz[jz] = perJuz[jz] || { total: 0, mutqin: 0 };
      perJuz[jz].total += 1;
      if (e.status === 'mutqin') perJuz[jz].mutqin += 1;
    }
    const recent = entries
      .filter(([, e]) => e.lastPracticed)
      .sort((a, b) => b[1].lastPracticed.localeCompare(a[1].lastPracticed))
      .slice(0, 5);
    return { total: entries.length, mutqin, lancar, perJuz, recent };
  }, [progress]);

  const testKey = loadedKeys[Math.min(testIdx, Math.max(0, loadedKeys.length - 1))];
  const testText = testKey ? texts[testKey]?.arabic || '' : '';

  return (
    <div className="space-y-4 bg-[#f8faf9] rounded-3xl p-4 sm:p-6">
      {/* Header */}
      <div className="bg-white p-4 md:p-6 rounded-2xl border border-stone-200 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-600 to-teal-500 opacity-50" />
        <p className="text-2xl font-bold text-green-800 leading-tight" dir="rtl" style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>الحِفْظ</p>
        <h3 className="text-lg font-bold text-green-700 flex items-center gap-2">
          <Brain size={20} /> Hafizh — Hafalan Qur'an
        </h3>
        <p className="text-xs text-stone-600 mt-1 leading-relaxed">
          Hafal per ayat, per halaman Mushaf Madani, atau per juz. Sembunyikan kata, dengarkan berulang,
          lalu uji hafalan dengan pelacak suara — progres tersimpan di perangkat ini.
        </p>
        <p className="text-[10px] text-stone-500 mt-2 leading-relaxed">
          Didukung oleh{' '}
          <a href="https://github.com/TarteelAI/quranic-universal-library" target="_blank" rel="noreferrer" className="text-green-700 hover:text-green-700 underline">
            TarteelAI/quranic-universal-library
          </a>{' '}
          (MIT) — data halaman Mushaf Madani mengikuti model Mushaf Layout QUL; teks via AlQuran Cloud.
        </p>

        {/* Sub-tab */}
        <div className="flex gap-2 mt-4">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                view === t.id
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md'
                  : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-800'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {view === 'progres' ? (
        /* ── Dashboard progres ── */
        <div className="bg-white p-4 md:p-6 rounded-2xl border border-stone-200 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-green-700 flex items-center gap-2"><TrendingUp size={16} /> Progres Hafalan</h4>
            {stats.total > 0 && (
              <button onClick={resetProgress} className="text-[11px] text-rose-700 hover:text-rose-800 font-bold">Hapus semua progres</button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-white border border-stone-200 rounded-xl p-3">
              <div className="text-2xl font-bold text-stone-900">{stats.total}</div>
              <div className="text-[10px] text-stone-500">Ayat dilatih</div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-3">
              <div className="text-2xl font-bold text-sky-700">{stats.lancar}</div>
              <div className="text-[10px] text-stone-500">Lancar</div>
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-3">
              <div className="text-2xl font-bold text-green-700">{stats.mutqin}</div>
              <div className="text-[10px] text-stone-500">Mutqin</div>
            </div>
          </div>
          {stats.total === 0 ? (
            <p className="text-xs text-stone-600 text-center py-4">
              Belum ada progres. Pilih ayat di tab Hafal, lalu tandai statusnya (Latihan / Lancar / Mutqin).
            </p>
          ) : (
            <>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-stone-500 block mb-2">Per juz (ayat mutqin / dilatih)</span>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
                    const row = stats.perJuz[j];
                    return (
                      <div key={j} className={`rounded-lg border p-2 text-center ${row ? 'bg-white border-stone-200' : 'bg-stone-100 border-stone-200 opacity-50'}`}>
                        <div className="text-[10px] text-stone-500">Juz {j}</div>
                        <div className="text-xs font-bold text-stone-900">{row ? `${row.mutqin}/${row.total}` : '–'}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-stone-500 block mb-2">Terakhir dilatih</span>
                <div className="space-y-1.5">
                  {stats.recent.map(([k, e]) => (
                    <div key={k} className="flex items-center justify-between bg-white border border-stone-200 rounded-lg px-3 py-2 text-xs">
                      <span className="text-stone-800 font-bold">QS {k.replace(':', ':')} · {surahName(parseKey(k)[0])}</span>
                      <span className="text-stone-600">{STATUS_LABEL[e.status]} · {e.reps}× · {e.lastPracticed}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          <p className="text-[10px] text-stone-500 leading-relaxed">
            Progres tersimpan lokal di kunci <span className="font-mono">quranica_hafizh_progress</span> — tidak tersinkron ke akun dan hilang bila data browser dihapus.
          </p>
        </div>
      ) : (
        <>
          {/* ── Picker ── */}
          <div className="bg-white p-4 md:p-6 rounded-2xl border border-stone-200 space-y-3">
            <div className="flex gap-2">
              {(['surah', 'page', 'juz'] as PickerMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setPicker(m)}
                  className={`flex-1 py-2 rounded-xl font-bold text-xs transition-all ${
                    picker === m ? 'bg-green-700 text-white' : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-800'
                  }`}
                >
                  {m === 'surah' ? 'Surah + Ayat' : m === 'page' ? 'Halaman Mushaf' : 'Juz'}
                </button>
              ))}
            </div>

            {picker === 'surah' && (
              <div className="flex gap-2 flex-wrap">
                <select
                  value={surah}
                  onChange={(e) => { const s = Number(e.target.value); setSurah(s); setAyahFrom(1); setAyahTo(Math.min(7, QURAN_SURAHS[s - 1].numberOfVerses)); }}
                  className="bg-stone-100 border border-stone-200 rounded-xl p-2.5 flex-1 min-w-0 outline-none text-stone-800 text-sm"
                >
                  {QURAN_SURAHS.map((s) => <option key={s.number} value={s.number}>{s.number}. {s.englishName} ({s.arab})</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs text-stone-600">
                  Ayat
                  <input type="number" min={1} max={surahMeta.numberOfVerses} value={ayahFrom}
                    onChange={(e) => setAyahFrom(Number(e.target.value) || 1)}
                    className="bg-stone-100 border border-stone-200 rounded-xl p-2.5 w-16 text-center outline-none text-stone-800 text-sm" />
                  –
                  <input type="number" min={1} max={surahMeta.numberOfVerses} value={ayahTo}
                    onChange={(e) => setAyahTo(Number(e.target.value) || 1)}
                    className="bg-stone-100 border border-stone-200 rounded-xl p-2.5 w-16 text-center outline-none text-stone-800 text-sm" />
                </label>
              </div>
            )}

            {picker === 'page' && (
              <div className="flex gap-2 items-center flex-wrap">
                <label className="flex items-center gap-2 text-xs text-stone-600 flex-1">
                  Halaman Mushaf Madani
                  <input type="number" min={1} max={604} value={page}
                    onChange={(e) => setPage(Math.max(1, Math.min(604, Number(e.target.value) || 1)))}
                    className="bg-stone-100 border border-stone-200 rounded-xl p-2.5 w-20 text-center outline-none text-stone-800 text-sm" />
                  <span className="text-stone-500">/ 604</span>
                </label>
                <input type="range" min={1} max={604} value={page} onChange={(e) => setPage(Number(e.target.value))}
                  className="flex-1 min-w-[140px] accent-emerald-600" aria-label="Geser halaman" />
                {pageMeta && (
                  <span className="text-[11px] text-stone-600">
                    Juz {pageMeta.juz} · {pageMeta.start} – {pageMeta.end}
                  </span>
                )}
              </div>
            )}

            {picker === 'juz' && (
              <div className="flex gap-2 items-center flex-wrap">
                <label className="flex items-center gap-2 text-xs text-stone-600">
                  Juz
                  <select value={juz} onChange={(e) => setJuz(Number(e.target.value))}
                    className="bg-stone-100 border border-stone-200 rounded-xl p-2.5 outline-none text-stone-800 text-sm">
                    {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => <option key={j} value={j}>{j}</option>)}
                  </select>
                </label>
                {juzRange && <span className="text-[11px] text-stone-600">Ayat {juzRange.start} – {juzRange.end} · {expandRange(juzRange.start, juzRange.end).length} ayat (dimuat 10 per halaman)</span>}
              </div>
            )}

            <button onClick={applyPicker}
              className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-2.5 rounded-xl font-bold text-xs transition-all shadow-md hover:shadow-md active:scale-[0.99]">
              Muat ayat untuk dihafal
            </button>
            <p className="text-[11px] text-stone-500">
              Sedang aktif: <span className="text-stone-700 font-bold">{activeLabel}</span> · {activeKeys.length} ayat
              {activeKeys.length > visibleCount ? ` · menampilkan ${visibleCount} pertama` : ''}
            </p>
            <ArabicScriptPicker value={script} onChange={changeScript} tone="light" />
            <SurahInfoPanel surahNumber={parseKey(activeKeys[0] || '1:1')[0]} tone="light" />
            {/* ── Layout Mushaf + ekspor (QUL: Mushaf Layouts / Export Data) ── */}
            <div className="bg-[#f8faf9] border border-stone-200/70 rounded-xl p-3 space-y-2">
              <p className="text-[11px] text-stone-600 leading-relaxed">
                <span className="font-bold text-stone-800">Layout Mushaf:</span> Madani · 604 halaman ·
                15 baris/halaman · Indeks halaman v1.0.0 (AlQuran Cloud, 2026-12-06).
              </p>
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => exportSelection('json')}
                  className="px-3 py-2 rounded-lg bg-white border border-stone-200 text-stone-700 hover:text-stone-900 font-bold text-[11px] transition-all min-h-[44px]"
                >
                  Ekspor halaman ini (JSON)
                </button>
                <button
                  onClick={() => exportSelection('txt')}
                  className="px-3 py-2 rounded-lg bg-white border border-stone-200 text-stone-700 hover:text-stone-900 font-bold text-[11px] transition-all min-h-[44px]"
                >
                  Ekspor (Teks)
                </button>
              </div>
            </div>
          </div>

          {/* ── Putar dengar ── */}
          <div className="bg-white p-4 md:p-6 rounded-2xl border border-stone-200 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-green-700 flex items-center gap-2"><Headphones size={16} /> Putar Dengar (Loop)</h4>
              <div className="flex gap-1.5 items-center">
                <span className="text-[11px] text-stone-500">Ulangi tiap ayat:</span>
                {(['1', '3', '5', 'loop'] as RepeatMode[]).map((r) => (
                  <button key={r} onClick={() => setRepeatMode(r)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold text-xs transition-all ${repeatMode === r ? 'bg-green-700 text-white' : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-800'}`}>
                    {r === 'loop' ? 'Loop ∞' : `${r}×`}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => playAyah(playingIdx ?? 0)}
                className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5">
                <Play size={14} /> Putar dari ayat {playingIdx !== null ? loadedKeys[playingIdx] : loadedKeys[0] || '–'}
              </button>
              <button onClick={stopAudio} disabled={playingIdx === null}
                className="bg-white border border-stone-200 text-stone-700 px-4 rounded-xl font-bold text-xs transition-all disabled:opacity-50 flex items-center gap-1.5">
                <Square size={13} /> Berhenti
              </button>
            </div>
            {/* ── Audio gapless: satu file surah penuh ── */}
            <div className="flex gap-2">
              <button
                onClick={playGapless}
                className="flex-1 bg-white border border-stone-200 text-stone-700 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 hover:border-green-500 min-h-[44px]"
              >
                <Play size={14} /> Putar Gapless — surah penuh {surahName(parseKey(activeKeys[0] || '1:1')[0])}
              </button>
              {gaplessSurah !== null && (
                <button
                  onClick={stopGapless}
                  className="bg-white border border-stone-200 text-stone-700 px-4 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 min-h-[44px]"
                >
                  <Square size={13} /> Berhenti
                </button>
              )}
            </div>
            {gaplessSurah !== null && (
              <p className="text-xs text-green-700 text-center">
                Memutar gapless QS {gaplessSurah} (audio surah penuh, tanpa jeda antar ayat).
              </p>
            )}
            <p className="text-[10px] text-stone-500 leading-relaxed">
              Mode gapless memutar satu file audio surah penuh (cdn.islamic.network, Mishary
              Alafasy) — sorotan per ayat tidak tersedia dalam mode ini; gunakan mode loop
              per ayat untuk mengikuti ayat demi ayat.
            </p>
            {playingIdx !== null && (
              <p className="text-xs text-green-700 text-center">
                Memutar {loadedKeys[playingIdx]} · {repeatMode === 'loop' ? 'loop tanpa henti' : `sisa pengulangan: ${repeatLeft}×`}
              </p>
            )}
            {audioError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 flex items-start gap-2">
                <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" /> {audioError}
              </p>
            )}
            <p className="text-[10px] text-stone-500 leading-relaxed">
              Audio per ayat: Mishary Alafasy via EveryAyah (streaming saat runtime, bukan bundel repo).
              Ikuti panduan QUL: audio CDN Tarteel tidak dipakai langsung.
            </p>
          </div>

          {view === 'uji' ? (
            /* ── Uji hafalan ── */
            <div className="bg-white p-4 md:p-6 rounded-2xl border border-stone-200 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-green-700 flex items-center gap-2"><Mic size={16} /> Uji Hafalan — Baca dari Ingatan</h4>
                <select value={testIdx} onChange={(e) => setTestIdx(Number(e.target.value))}
                  className="bg-stone-100 border border-stone-200 rounded-xl p-2 outline-none text-stone-800 text-xs max-w-full">
                  {loadedKeys.map((k, i) => <option key={k} value={i}>Ayat {k} · {surahName(parseKey(k)[0])}</option>)}
                </select>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Tutup teks di bawah, bacakan ayat <b className="text-stone-800">{testKey}</b> dari hafalan,
                dan pelacak akan menilai kata demi kata. Ayat target tetap ditampilkan di panel pelacak
                sebagai kunci jawaban — sembunyikan dengan tombol di bawah bila ingin uji murni.
              </p>
              {testText ? (
                <RealTimeTracker
                  key={testKey}
                  verseText={testText}
                  verseLabel={`Surah ${surahName(parseKey(testKey!)[0])} · Ayat ${parseKey(testKey!)[1]}`}
                />
              ) : (
                <p className="text-xs text-stone-600 text-center py-4 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Memuat teks ayat…
                </p>
              )}
              <div className="flex items-center justify-between bg-white border border-stone-200 rounded-xl px-3 py-2.5">
                <span className="text-xs text-stone-600">Selesai menguji ayat ini?</span>
                <div className="flex gap-1.5">
                  {STATUS_ORDER.slice(1).map((st) => (
                    <button key={st} onClick={() => testKey && setStatus(testKey, st)}
                      className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] transition-all ${STATUS_STYLE[st]}`}>
                      {STATUS_LABEL[st]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* ── Daftar ayat: sembunyi-ingat ── */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-green-700 flex items-center gap-2"><EyeOff size={16} /> Sembunyi &amp; Ingat</h4>
                <button onClick={() => setShowTranslation((v) => !v)}
                  className="flex items-center gap-1.5 bg-white border border-stone-200 text-stone-700 px-3 py-1.5 rounded-lg font-bold text-[11px]">
                  {showTranslation ? <Eye size={13} /> : <EyeOff size={13} />} Terjemahan {showTranslation ? 'tampil' : 'tersembunyi'}
                </button>
                <button onClick={() => setShowWordByWord((v) => !v)}
                  className="flex items-center gap-1.5 bg-white border border-stone-200 text-stone-700 px-3 py-1.5 rounded-lg font-bold text-[11px] min-h-[44px]"
                  aria-pressed={showWordByWord}
                >
                  <BookMarked size={13} /> Kata per kata {showWordByWord ? 'aktif' : 'nonaktif'}
                </button>
              </div>
              {loading && loadedKeys.some((k) => !texts[k]) && (
                <p className="text-xs text-stone-600 text-center py-2 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" /> Memuat teks ayat dari AlQuran Cloud…
                </p>
              )}
              {loadError && (
                <p className="text-xs text-amber-300 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{loadError}</p>
              )}
              {loadedKeys.map((key, idx) => {
                const t = texts[key];
                const words = (t?.arabic || '').split(/\s+/).filter(Boolean);
                const hid = hidden[key] || new Set<number>();
                const prog = progress[key];
                return (
                  <div key={key} className="bg-white p-4 md:p-5 rounded-2xl border border-stone-200 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-stone-800">
                        {surahName(parseKey(key)[0])} · Ayat {parseKey(key)[1]}
                        {prog && <span className={`ml-2 px-2 py-0.5 rounded-full border text-[10px] font-bold ${STATUS_STYLE[prog.status]}`}>{STATUS_LABEL[prog.status]} · {prog.reps}×</span>}
                      </span>
                      <div className="flex gap-1.5">
                        <button onClick={() => playAyah(idx)} title="Dengarkan ayat ini"
                          className="flex items-center gap-1 bg-white border border-stone-200 text-stone-700 px-2.5 py-1.5 rounded-lg font-bold text-[11px] hover:text-stone-900">
                          <Volume2 size={13} /> {playingIdx === idx ? 'Memutar…' : 'Dengar'}
                        </button>
                        <button onClick={() => hideAll(key)}
                          className="flex items-center gap-1 bg-white border border-stone-200 text-stone-700 px-2.5 py-1.5 rounded-lg font-bold text-[11px] hover:text-stone-900">
                          <EyeOff size={13} /> Sembunyikan semua
                        </button>
                        <button onClick={() => revealAll(key)}
                          className="flex items-center gap-1 bg-white border border-stone-200 text-stone-700 px-2.5 py-1.5 rounded-lg font-bold text-[11px] hover:text-stone-900">
                          <Eye size={13} /> Tampilkan
                        </button>
                      </div>
                    </div>
                    {t ? (
                      <div className="bg-[#f8faf9] border border-stone-200/70 rounded-xl p-4">
                        <div className="flex flex-wrap justify-center gap-2" dir="rtl">
                          {words.map((w, i) => (
                            hid.has(i) ? (
                              <button key={i} onClick={() => revealWord(key, i)} title="Ketuk untuk menampilkan kata ini"
                                className="px-3 py-1.5 rounded-lg border border-dashed border-green-300 bg-green-50 text-green-600 text-3xl md:text-4xl font-serif leading-loose hover:bg-green-100 transition-all"
                                style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>
                                •••
                              </button>
                            ) : (
                              <button key={i} onClick={() => setHidden((p) => {
                                const next = new Set(p[key] || []);
                                next.add(i);
                                return { ...p, [key]: next };
                              })} title="Ketuk untuk menyembunyikan kata ini"
                                className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-900 text-3xl md:text-4xl font-serif leading-loose hover:border-green-500 transition-all"
                                style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>
                                {w}
                              </button>
                            )
                          ))}
                        </div>
                        {showWordByWord && wordTexts[key] && wordTexts[key].length > 0 && (
                          <div className="mt-3 pt-3 border-t border-stone-200">
                            <p className="text-[10px] font-bold text-stone-500 mb-2">
                              Kata per kata (edisi word-by-word, AlQuran Cloud):
                            </p>
                            <div className="flex flex-wrap justify-center gap-1.5" dir="rtl">
                              {wordTexts[key].map((w, i) => (
                                <span key={i} className="inline-flex flex-col items-center bg-white border border-stone-200 rounded-lg px-2 py-1">
                                  <span className="text-lg text-stone-900 leading-snug" style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>{w.arabic}</span>
                                  <span className="text-[9px] text-stone-500 leading-tight text-center max-w-[76px]">{w.gloss || '—'}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {showWordByWord && !wordTexts[key] && (
                          <p className="text-center text-[11px] text-stone-500 mt-3">Memuat kata per kata…</p>
                        )}
                        {hid.size > 0 && (
                          <p className="text-center text-[11px] text-green-700 mt-3">
                            {hid.size} dari {words.length} kata tersembunyi — ketuk kata yang tersembunyi untuk menampilkan, atau baca dari ingatan.
                          </p>
                        )}
                        {showTranslation && t.translation && (
                          <p className="text-center text-xs text-stone-600 mt-3 leading-relaxed">{t.translation}</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-stone-500 text-center py-3">Teks ayat belum termuat.</p>
                    )}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-stone-500">Tandai hafalan ayat ini:</span>
                      <div className="flex gap-1.5">
                        {STATUS_ORDER.map((st) => (
                          <button key={st} onClick={() => setStatus(key, st)}
                            className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] transition-all ${
                              prog?.status === st ? STATUS_STYLE[st] + ' ring-1 ring-offset-0 ring-green-500/40' : 'bg-white border-stone-200 text-stone-600 hover:text-stone-800'
                            }`}>
                            {st === 'mutqin' && <CheckCircle2 size={11} className="inline mr-1" />}{STATUS_LABEL[st]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
              {activeKeys.length > visibleCount && (
                <button onClick={() => setVisibleCount((c) => c + 10)}
                  className="w-full bg-white hover:bg-stone-200 border border-stone-200 text-stone-800 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1">
                  Muat 10 ayat berikutnya ({activeKeys.length - visibleCount} tersisa) <ChevronDown size={14} />
                </button>
              )}
              {activeKeys.length > 10 && visibleCount > 10 && (
                <button onClick={() => setVisibleCount(10)}
                  className="w-full text-stone-500 hover:text-stone-700 py-1.5 rounded-xl font-bold text-[11px] transition-all flex items-center justify-center gap-1">
                  <RotateCcw size={12} /> Ciutkan ke 10 ayat pertama
                </button>
              )}
            </div>
          )}
        </>
      )}
      <DataVersionBadge versionKey="hafizhPages" />
    </div>
  );
}

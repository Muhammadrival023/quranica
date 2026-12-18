// MIT License — Copyright (c) 2024 Hesham Haroun (h9-tec/uloom-quran).
// Data Mutasyabihat & Durrah di fitur ini di-port dari
// https://github.com/h9-tec/uloom-quran (MIT); teks Qur'an adalah domain publik.
// I'rab & Asbabun Nuzul di sini BUKAN dari database upstream (tidak portabel
// ke Vercel serverless) — melainkan dari Tafsir AI Quranica, dan diberi label
// demikian di UI. Tidak ada teks tafsir/i'rab/asbab yang dikarang di file ini.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, Library, Scale, Languages, Loader2, ExternalLink,
  ChevronRight, Sparkles, AlertTriangle, ScrollText, BookMarked,
  ArrowRight, Search, Layers,
} from 'lucide-react';
import { MUTASHABIHAT_BY_JUZ } from '../data/mutashabihatData';
import { DURRAH_META, DURRAH_SECTIONS, DURRAH_VERSES } from '../data/durrahData';
import {
  SHAMELA_QIRAAT_BOOKS, MATN_REFERENCES, MUFASSIR_CARDS,
  BOOK_TYPE_LABEL, globalToSurahAyah, surahAyahLabel,
} from '../data/ulumQiraatBooks';
import { QURAN_SURAHS } from '../surahs';
import { apiClient, type QuranicaEmployee } from '../services/apiClient';
import {
  pickNextEmployee, waitNoticeText, holdingMessageText, isGateError,
  WAIT_NOTICE_DELAY_MS,
} from '../services/employees';
import DataVersionBadge from './DataVersionBadge';

type SubView = 'mutasyabihat' | 'durrah' | 'kitab' | 'banding' | 'irab';

interface AyahText {
  arabic: string;
  translation: string;
}

const SUB_TABS: { id: SubView; label: string; icon: React.ReactNode }[] = [
  { id: 'mutasyabihat', label: 'Mutasyabihat', icon: <Layers size={15} /> },
  { id: 'durrah', label: 'Durrah', icon: <ScrollText size={15} /> },
  { id: 'kitab', label: 'Kitab Rujukan', icon: <Library size={15} /> },
  { id: 'banding', label: 'Banding Tafsir', icon: <Scale size={15} /> },
  { id: 'irab', label: "I'rab & Asbab", icon: <Languages size={15} /> },
];

export default function UlumulQuran({ onNavigateToTab }: { onNavigateToTab: (tab: string) => void }) {
  const [view, setView] = useState<SubView>('mutasyabihat');

  /* ── Mutasyabihat state ── */
  const [juz, setJuz] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<number | null>(null);
  const [ayahCache, setAyahCache] = useState<Record<number, AyahText>>({});
  const [ayahFailed, setAyahFailed] = useState<Record<number, boolean>>({});
  const [fetching, setFetching] = useState<Record<number, boolean>>({});
  const fetchingRef = useRef<Set<number>>(new Set());

  /* ── Durrah state ── */
  const [durrahSection, setDurrahSection] = useState(0);

  /* ── Ayah picker bersama (Banding Tafsir + I'rab & Asbab) ── */
  const [pickedSurah, setPickedSurah] = useState(2);
  const [pickedAyah, setPickedAyah] = useState(183);
  const pickedSurahMeta = QURAN_SURAHS[pickedSurah - 1];

  /* ── Panel hasil AI bersama ── */
  const [aiTitle, setAiTitle] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiEmployee, setAiEmployee] = useState<QuranicaEmployee | null>(null);
  const [showWaitNotice, setShowWaitNotice] = useState(false);

  // Indikator sabar: tampil setelah 10 detik selama jawaban belum selesai,
  // termasuk bila teks parsial sudah tampil; timer tidak di-reset chunk.
  useEffect(() => {
    if (!aiLoading) {
      setShowWaitNotice(false);
      return;
    }
    setShowWaitNotice(false);
    const timer = setTimeout(() => setShowWaitNotice(true), WAIT_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [aiLoading]);

  const fetchAyah = useCallback(async (globalAyah: number) => {
    if (ayahCache[globalAyah] || fetchingRef.current.has(globalAyah)) return;
    fetchingRef.current.add(globalAyah);
    setFetching((p) => ({ ...p, [globalAyah]: true }));
    try {
      const res = await fetch(
        `https://api.alquran.cloud/v1/ayah/${globalAyah}/editions/quran-uthmani,id.indonesian`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const arabic = json?.data?.[0]?.text as string | undefined;
      const translation = json?.data?.[1]?.text as string | undefined;
      if (!arabic) throw new Error('Teks ayat kosong.');
      setAyahCache((p) => ({ ...p, [globalAyah]: { arabic, translation: translation || '' } }));
      setAyahFailed((p) => ({ ...p, [globalAyah]: false }));
    } catch {
      setAyahFailed((p) => ({ ...p, [globalAyah]: true }));
    } finally {
      fetchingRef.current.delete(globalAyah);
      setFetching((p) => ({ ...p, [globalAyah]: false }));
    }
  }, [ayahCache]);

  const openMutashabihatEntry = useCallback((idx: number) => {
    setSelectedEntry(idx);
    const entry = MUTASHABIHAT_BY_JUZ[String(juz)]?.[idx];
    if (!entry) return;
    void fetchAyah(entry.src.ayah);
    entry.muts.forEach((m) => { void fetchAyah(m.ayah); });
  }, [juz, fetchAyah]);

  const runAi = useCallback(async (prompt: string, title: string) => {
    if (aiLoading) return;
    // Pertanyaan baru: karyawan bergiliran dari pool ulumul
    let currentEmployee = pickNextEmployee('ulumul');
    setAiEmployee(currentEmployee);
    setAiTitle(title);
    setAiResult('');
    setAiError(null);
    setShowWaitNotice(false);
    setAiLoading(true);
    let accumulated = '';
    let receivedText = false;
    let holdingReceived = false;
    let errorHandled = false;

    // Pesan penahan hanya bila belum ada jawaban substantif.
    const applyHolding = (holdingText?: string, employee?: QuranicaEmployee) => {
      if (accumulated.trim()) {
        setAiLoading(false);
        return;
      }
      const emp = employee || currentEmployee;
      currentEmployee = emp;
      setAiEmployee(emp);
      holdingReceived = true;
      accumulated = holdingText || holdingMessageText(emp);
      setAiResult(accumulated);
    };

    const handleStreamError = (errorMsg: string) => {
      if (errorHandled) return;
      errorHandled = true;
      setAiLoading(false);
      if (holdingReceived) return; // pesan penahan sudah tampil
      if (isGateError(errorMsg)) {
        // Gerbang kuota/Premium/Platinum/Patungan: banner error seperti semula
        setAiError(errorMsg);
      } else {
        applyHolding();
      }
    };

    try {
      await apiClient.streamChatMessage(
        [{ role: 'user', content: prompt }],
        'tafsir',
        'Berbayar',
        'gemini-3.1-flash-lite',
        (chunk) => {
          if (holdingReceived) {
            // Teks jawaban asli tiba setelah penahan: ganti pesan penahan
            holdingReceived = false;
            accumulated = '';
          }
          receivedText = true;
          accumulated += chunk;
          setAiResult(accumulated);
        },
        (_detectedModel, employee) => {
          setAiLoading(false);
          if (employee) {
            currentEmployee = employee;
            setAiEmployee(employee);
          }
        },
        (msg) => handleStreamError(msg || 'Tafsir AI gagal menjawab.'),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        currentEmployee.id,
        (employee) => {
          currentEmployee = employee;
          setAiEmployee(employee);
        },
        (holdingText, employee) => applyHolding(holdingText, employee),
        () => {
          if (accumulated.trim()) return; // teks substantif tidak dibuang
          receivedText = false;
          setAiResult('');
        },
        'ulumul',
        (finalText) => {
          // Teks final ternormalisasi mengganti gabungan chunk.
          receivedText = true;
          holdingReceived = false;
          accumulated = finalText;
          setAiResult(finalText);
        },
      );
      // Stream selesai tanpa teks jawaban: pesan penahan karyawan
      if (!receivedText && !holdingReceived && !errorHandled) {
        applyHolding();
        setAiLoading(false);
      }
    } catch (err) {
      handleStreamError(err instanceof Error ? err.message : 'Tafsir AI gagal menjawab.');
    }
  }, [aiLoading]);

  const ayahRef = `QS ${pickedSurahMeta.englishName} ${pickedSurah}:${pickedAyah}`;
  const entries = useMemo(() => MUTASHABIHAT_BY_JUZ[String(juz)] || [], [juz]);
  const selected = selectedEntry !== null ? entries[selectedEntry] : null;
  const durrahVerses = useMemo(() => {
    const s = DURRAH_SECTIONS[durrahSection];
    if (!s) return [];
    return DURRAH_VERSES.filter((v) => v.number >= s.start && v.number <= s.end);
  }, [durrahSection]);

  const renderAyahCard = (globalAyah: number, badge: string, highlight: boolean) => {
    const loc = globalToSurahAyah(globalAyah);
    const cached = ayahCache[globalAyah];
    const failed = ayahFailed[globalAyah];
    const loading = fetching[globalAyah];
    return (
      <div
        key={globalAyah}
        className={`bg-white border rounded-xl p-4 ${highlight ? 'border-green-300' : 'border-stone-200'}`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className={`text-xs font-bold ${highlight ? 'text-green-800' : 'text-stone-700'}`}>
            {badge} · {surahAyahLabel(globalAyah)}
          </span>
          {loc && (
            <span className="text-[11px] text-stone-500">
              {QURAN_SURAHS[loc.surah - 1].englishName} · {loc.surah}:{loc.ayah}
            </span>
          )}
        </div>
        {loading && !cached && (
          <p className="text-xs text-stone-600 flex items-center gap-2">
            <Loader2 size={14} className="animate-spin text-green-700" /> Memuat teks ayat dari AlQuran Cloud…
          </p>
        )}
        {failed && !cached && (
          <div className="text-xs text-stone-600">
            <p className="flex items-center gap-1.5 text-amber-800">
              <AlertTriangle size={13} /> Teks ayat gagal dimuat (periksa koneksi).
            </p>
            <button
              onClick={() => { setAyahFailed((p) => ({ ...p, [globalAyah]: false })); void fetchAyah(globalAyah); }}
              className="mt-2 text-green-700 hover:text-green-800 font-bold"
            >
              Coba lagi
            </button>
          </div>
        )}
        {cached && (
          <>
            <p className="text-right text-xl font-arabic text-stone-900 leading-loose" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>
              {cached.arabic}
            </p>
            {cached.translation && <p className="text-xs text-stone-600 mt-2 leading-relaxed">{cached.translation}</p>}
          </>
        )}
      </div>
    );
  };

  const ayahPicker = (
    <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3">
      <div className="flex-1">
        <label className="text-[11px] font-bold text-stone-600 block mb-1.5">Surah</label>
        <select
          value={pickedSurah}
          onChange={(e) => {
            const n = Number(e.target.value);
            setPickedSurah(n);
            if (pickedAyah > QURAN_SURAHS[n - 1].numberOfVerses) setPickedAyah(1);
          }}
          className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900 focus:border-green-600 outline-none"
        >
          {QURAN_SURAHS.map((s) => (
            <option key={s.number} value={s.number}>
              {s.number}. {s.englishName} ({s.numberOfVerses} ayat)
            </option>
          ))}
        </select>
      </div>
      <div className="w-full sm:w-32">
        <label className="text-[11px] font-bold text-stone-600 block mb-1.5">
          Ayat (1–{pickedSurahMeta.numberOfVerses})
        </label>
        <input
          type="number"
          min={1}
          max={pickedSurahMeta.numberOfVerses}
          value={pickedAyah}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isNaN(n)) return;
            setPickedAyah(Math.max(1, Math.min(pickedSurahMeta.numberOfVerses, n)));
          }}
          className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2.5 text-sm text-stone-900 focus:border-green-600 outline-none"
        />
      </div>
      <div className="text-sm font-bold text-green-800 whitespace-nowrap pb-2.5">{ayahRef}</div>
    </div>
  );

  const aiPanel = aiTitle && (
    <div className="bg-white border border-green-200 rounded-xl p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h4 className="text-sm font-bold text-stone-900 flex items-center gap-2">
          <Sparkles size={15} className="text-green-700" /> {aiTitle}
        </h4>
        <span className="text-[11px] text-stone-500">
          {aiEmployee
            ? `${aiEmployee.name} — ${aiEmployee.role} (karyawan AI Quranica)`
            : 'Jawaban dari Tafsir AI Quranica'}
        </span>
      </div>
      {aiLoading && !aiResult && (
        <p className="text-xs text-stone-600 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin text-green-700" />
          {aiEmployee
            ? `${aiEmployee.name} (${aiEmployee.role}) sedang mencarikan jawaban…`
            : 'Tafsir AI sedang menulis…'}
        </p>
      )}
      {aiLoading && showWaitNotice && aiEmployee && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 mb-3">
          {waitNoticeText(aiEmployee)}
        </p>
      )}
      {aiError && (
        <p className="text-xs text-amber-800 flex items-center gap-1.5">
          <AlertTriangle size={13} /> {aiError}
        </p>
      )}
      {aiResult && (
        <div className="max-h-96 overflow-y-auto custom-scrollbar">
          <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-wrap">{aiResult}</p>
        </div>
      )}
      <div className="mt-4 pt-3 border-t border-stone-200">
        <button
          onClick={() => onNavigateToTab('qa')}
          className="flex items-center gap-2 text-xs font-bold text-green-700 hover:text-green-800"
        >
          Buka di Tab Tafsir untuk kajian lanjutan <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="bg-[#f8faf9] rounded-3xl p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <p className="text-2xl font-bold text-green-800 leading-tight" dir="rtl" style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}>علوم القرآن</p>
          <h2 className="text-xl font-bold text-stone-900 flex items-center gap-2">
            <BookOpen className="text-green-700" size={20} />
            Ulumul Qur’an
          </h2>
          <p className="text-xs text-stone-600 mt-1">
            Mutasyabihat, matn Durrah, kitab rujukan Qira’at, banding tafsir, serta i’rab &amp; asbabun nuzul.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-green-50 border border-stone-200 px-3 py-1.5 rounded-lg text-xs text-stone-700">
          <BookMarked size={14} className="text-green-700" />
          <span>Data statis dari uloom-quran · AI dari Quranica</span>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setView(t.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
              view === t.id
                ? 'bg-green-100 border-green-600 text-green-800'
                : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300 hover:bg-stone-200/40'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* ── 1. Mutasyabihat ── */}
      {view === 'mutasyabihat' && (
        <div className="space-y-4">
          <p className="text-xs text-stone-600 leading-relaxed">
            Mutasyabihat: ayat-ayat yang lafaznya serupa atau paralel di tempat lain dalam mushaf.
            Pilih juz, lalu klik satu ayat sumber untuk melihat teksnya beserta ayat-ayat paralelnya.
            Teks ayat dimuat langsung dari AlQuran Cloud (quran-uthmani + terjemahan Indonesia).
          </p>
          <DataVersionBadge versionKey="mutashabihat" />
          <div className="flex items-center gap-2">
            <Search size={14} className="text-stone-500 shrink-0" />
            <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
              {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  onClick={() => { setJuz(n); setSelectedEntry(null); }}
                  className={`h-11 w-full rounded-lg border text-xs font-bold transition-all ${
                    juz === n
                      ? 'bg-green-700 text-white border-green-700'
                      : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-stone-500">Juz {juz} · {entries.length} ayat sumber dengan paralel</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-80 overflow-y-auto custom-scrollbar pr-1">
            {entries.map((e, idx) => (
              <button
                key={`${e.src.ayah}-${idx}`}
                onClick={() => openMutashabihatEntry(idx)}
                className={`flex items-center justify-between gap-2 text-left px-3 py-2.5 rounded-xl border text-xs transition-all ${
                  selectedEntry === idx
                    ? 'bg-green-100 border-green-600 text-green-800'
                    : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                }`}
              >
                <span className="font-bold">{surahAyahLabel(e.src.ayah)}</span>
                <span className="flex items-center gap-1 text-stone-600">
                  {e.muts.length} paralel <ChevronRight size={13} />
                </span>
              </button>
            ))}
          </div>
          {selected && (
            <div className="space-y-3">
              {renderAyahCard(selected.src.ayah, 'Ayat sumber', true)}
              <p className="text-xs font-bold text-stone-700">Ayat-ayat paralel ({selected.muts.length})</p>
              <div className="space-y-3">
                {selected.muts.map((m, i) => renderAyahCard(m.ayah, `Paralel ${i + 1}`, false))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 2. Durrah ── */}
      {view === 'durrah' && (
        <div className="space-y-4">
          <div className="bg-white border border-stone-200 rounded-xl p-5 text-center">
            <p className="text-2xl font-arabic text-green-700 leading-loose" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>
              {DURRAH_META.title_arabic}
            </p>
            <p className="text-sm font-bold text-stone-900 mt-2">{DURRAH_META.title_english}</p>
            <p className="text-xs text-stone-600 mt-1">
              {DURRAH_META.author} · {DURRAH_META.author_english} (w. {DURRAH_META.death_year}) · {DURRAH_VERSES.length} bait tersedia dari {DURRAH_META.total_verses} bait
            </p>
            <div className="flex flex-wrap justify-center gap-2 mt-3">
              {DURRAH_META.qiraat_covered.map((q) => (
                <span key={q.id} className="bg-green-50 border border-green-200 text-green-800 text-[11px] font-bold px-2.5 py-1 rounded-full">
                  {q.name_en} · {q.name}
                </span>
              ))}
            </div>
          </div>
          <DataVersionBadge versionKey="durrah" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {DURRAH_SECTIONS.map((s, i) => (
              <button
                key={s.name}
                onClick={() => setDurrahSection(i)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-all ${
                  durrahSection === i
                    ? 'bg-green-100 border-green-600'
                    : 'bg-white border-stone-200 hover:border-stone-300'
                }`}
              >
                <span className="block text-sm font-arabic text-stone-900" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>{s.name}</span>
                <span className="block text-[11px] text-stone-600 mt-0.5">{s.name_en} · bait {s.start}–{Math.min(s.end, DURRAH_VERSES.length)}</span>
              </button>
            ))}
          </div>
          <div className="space-y-3">
            {durrahVerses.map((v) => (
              <div key={v.number} className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-green-800">Bait {v.number}</span>
                  <span className="text-[11px] text-stone-500">{v.section_en}</span>
                </div>
                <p className="text-right text-xl font-arabic text-stone-900 leading-loose" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>
                  {v.full_verse}
                </p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-stone-500 leading-relaxed">
            Catatan data: ekspor upstream memuat 211 dari 241 bait — bait 212–241 belum tersedia di data ekspor,
            sehingga bab terakhir berhenti di bait 211. Untuk perbandingan bacaan per ayat, lihat tab Rasm–Qira’at Verify.
          </p>
          <button
            onClick={() => onNavigateToTab('rasm')}
            className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-all active:scale-95"
          >
            Lihat varian qira’at di Tab Rasm <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* ── 3. Kitab Rujukan ── */}
      {view === 'kitab' && (
        <div className="space-y-5">
          <div>
            <h3 className="text-sm font-bold text-stone-900 mb-1">Lima Matn Klasik Rujukan Qira’at</h3>
            <p className="text-[11px] text-stone-500 mb-3">Matn induk ilmu qira’at beserta syarah utamanya.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {MATN_REFERENCES.map((m) => (
                <div key={m.key} className="bg-white border border-stone-200 rounded-xl p-4">
                  <p className="text-base font-arabic text-green-800" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>{m.full_title}</p>
                  <p className="text-xs text-stone-700 mt-2">{m.author} · w. {m.death_year} H</p>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">{m.description}</p>
                  <p className="text-[11px] text-stone-500 mt-2">
                    {m.verses_count ? `${m.verses_count} bait · ` : ''}{m.volumes ? `${m.volumes} jilid · ` : ''}
                    {m.qurra_covered ? `Qurra’: ${m.qurra_covered.join(', ')}` : ''}
                  </p>
                  <a
                    href={`https://shamela.ws/book/${m.shamela_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-green-700 hover:text-green-800 mt-2"
                  >
                    Baca di Shamela <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900 mb-1">10 Kitab Tajwid &amp; Qira’at dari Shamela</h3>
            <p className="text-[11px] text-stone-500 mb-3">Dikumpulkan dari shamela.ws, kategori التجويد والقراءات (12 Jan 2026).</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {SHAMELA_QIRAAT_BOOKS.map((b) => (
                <div key={b.shamela_id} className="bg-white border border-stone-200 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-arabic text-stone-900 leading-relaxed" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>{b.title_arabic}</p>
                    <span className="shrink-0 bg-stone-200 text-stone-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {BOOK_TYPE_LABEL[b.book_type] || b.book_type}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 mt-2">{b.author_arabic}</p>
                  <p className="text-[11px] text-stone-500 mt-1">
                    {b.author_death_hijri ? `w. ${b.author_death_hijri} H · ` : ''}{b.subcategory || ''}
                  </p>
                  <a
                    href={`https://shamela.ws/book/${b.shamela_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-green-700 hover:text-green-800 mt-2"
                  >
                    shamela.ws/book/{b.shamela_id} <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── 4. Banding Tafsir ── */}
      {view === 'banding' && (
        <div className="space-y-4">
          <p className="text-xs text-stone-600 leading-relaxed">
            Pilih satu ayat, lalu minta Tafsir AI Quranica membandingkan pandangan tujuh mufassir klasik atas ayat itu.
            Yang ditampilkan di bawah ini hanya pengenalan tiap tafsir — isi perbandingannya selalu dihasilkan
            langsung oleh AI saat Anda meminta, bukan teks tafsir yang tersimpan di aplikasi.
          </p>
          {ayahPicker}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {MUFASSIR_CARDS.map((m) => (
              <div key={m.name} className="bg-white border border-stone-200 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-stone-900">{m.name}</span>
                  <span className="text-sm font-arabic text-green-800" dir="rtl" style={{ fontFamily: 'Traditional Arabic, serif' }}>{m.name_arabic}</span>
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5">{m.work} · w. {m.death_hijri} H</p>
                <p className="text-xs text-stone-600 mt-2 leading-relaxed">{m.knownFor}</p>
              </div>
            ))}
          </div>
          <button
            onClick={() => void runAi(
              `Bandingkan pandangan tujuh mufassir klasik — Ibn Kathir (Tafsir al-Qur'an al-'Azim), Al-Tabari (Jami' al-Bayan), Al-Qurtubi (Al-Jami' li Ahkam al-Qur'an), Jalalayn (Tafsir al-Jalalayn), Al-Baghawi (Ma'alim al-Tanzil), Fakhr al-Din al-Razi (Mafatih al-Ghayb), dan Al-Shawkani (Fath al-Qadir) — atas ${ayahRef}. Sajikan perbandingan berdampingan (side-by-side) per mufassir: apa penekanan dan kesimpulan masing-masing atas ayat ini, di mana mereka sepakat dan di mana berbeda. Kutip nama kitabnya. Jangan mengarang rujukan atau nomor halaman; bila tidak yakin atas suatu kutipan, tulis "tanpa kutipan terverifikasi". Akhiri dengan Wallahu A'lam.`,
              `Banding Tafsir — ${ayahRef}`,
            )}
            disabled={aiLoading}
            className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-all active:scale-95 disabled:opacity-50"
          >
            {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <Scale size={14} />}
            {aiLoading ? 'Tafsir AI sedang menulis…' : 'Minta perbandingan via Tafsir AI'}
          </button>
          {aiPanel}
          {!aiTitle && (
            <button
              onClick={() => onNavigateToTab('qa')}
              className="flex items-center gap-2 text-xs font-bold text-green-700 hover:text-green-800"
            >
              Buka di Tab Tafsir <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      {/* ── 5. I'rab & Asbab ── */}
      {view === 'irab' && (
        <div className="space-y-4">
          <p className="text-xs text-stone-600 leading-relaxed">
            Penjelasan i’rab dan asbabun nuzul di sini dihasilkan oleh Tafsir AI Quranica pada saat Anda meminta —
            bukan dari database uloom-quran (database SQLite upstream tidak dapat dipindahkan ke Vercel serverless).
            Pilih ayat, lalu pilih salah satu analisis.
          </p>
          {ayahPicker}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void runAi(
                `Jelaskan i'rab (analisis gramatikal bahasa Arab) ${ayahRef} secara rinci kata per kata: kedudukan tiap kata (mubtada', khabar, fa'il, maf'ul, mudhaf ilaih, dsb.), bentuk fi'il dan i'rab-nya, serta huruf-huruf yang berpengaruh (harf jarr, 'athf, nashb, jazm). Sertakan teks Arab ayatnya, lalu terjemahan Indonesia. Jangan mengarang kaidah; bila ada khilaf ulama nahwu atas suatu kata, sebutkan kedua pendapatnya. Akhiri dengan Wallahu A'lam.`,
                `I'rab — ${ayahRef}`,
              )}
              disabled={aiLoading}
              className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-all active:scale-95 disabled:opacity-50"
            >
              {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <Languages size={14} />}
              Jelaskan I’rab
            </button>
            <button
              onClick={() => void runAi(
                `Jelaskan asbabun nuzul ${ayahRef}: riwayat sebab turunnya ayat ini menurut kitab-kitab asbabun nuzul yang mu'tabar (mis. Al-Wahidi, As-Suyuti), konteks peristiwa dan tokoh yang terkait, serta hikmah pensyariatan atau pelajaran yang diambil darinya. Sertakan teks Arab ayatnya dan terjemahan Indonesia. Jangan mengarang riwayat atau sanad; bila tidak ada riwayat asbab yang sahih/terverifikasi untuk ayat ini, katakan dengan jujur bahwa tidak ditemukan riwayat asbabun nuzul yang kuat. Akhiri dengan Wallahu A'lam.`,
                `Asbabun Nuzul — ${ayahRef}`,
              )}
              disabled={aiLoading}
              className="flex items-center gap-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-800 font-bold px-4 py-2.5 rounded-xl text-xs transition-all active:scale-95 disabled:opacity-50"
            >
              {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <BookOpen size={14} />}
              Jelaskan Asbabun Nuzul
            </button>
          </div>
          {aiPanel}
        </div>
      )}

      {/* Footer credit */}
      <p className="text-[11px] text-stone-500 border-t border-stone-200 pt-4 leading-relaxed">
        Didukung oleh h9-tec/uloom-quran (MIT) — data Mutasyabihat &amp; Durrah dari repo upstream;
        I’rab/Asbab via Tafsir AI Quranica. Teks Qur’an domain publik.
      </p>
    </div>
  );
}

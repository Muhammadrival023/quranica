// Panel info surah multi-bahasa (QUL: Surah info).
// Nama Arab + transliterasi (ID/EN) + arti (ID/EN), jenis wahyu,
// jumlah ayat, juz, dan halaman Mushaf Madani. Data dari QURAN_SURAHS
// (sudah ada di repo) + indeks halaman Madani (hafizhPageIndex).
import React, { useMemo } from 'react';
import { QURAN_SURAHS } from '../surahs';
import { HAFIZH_PAGES } from '../data/hafizhPageIndex';

function globalAyahNum(surah: number, ayah: number): number {
  let n = ayah;
  for (let i = 0; i < surah - 1; i++) n += QURAN_SURAHS[i].numberOfVerses;
  return n;
}

function parseKey(key: string): [number, number] {
  const [s, a] = key.split(':').map(Number);
  return [s, a];
}

export default function SurahInfoPanel({
  surahNumber,
  tone = 'light',
}: {
  surahNumber: number;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  const meta = QURAN_SURAHS[surahNumber - 1];
  const span = useMemo(() => {
    if (!meta) return null;
    const startG = globalAyahNum(surahNumber, 1);
    const endG = globalAyahNum(surahNumber, meta.numberOfVerses);
    let pageFrom = 0;
    let pageTo = 0;
    let juzFrom = 0;
    let juzTo = 0;
    for (const p of HAFIZH_PAGES) {
      const [ps, pa] = parseKey(p.start);
      const [pe, pb] = parseKey(p.end);
      const pStart = globalAyahNum(ps, pa);
      const pEnd = globalAyahNum(pe, pb);
      if (!pageFrom && startG >= pStart && startG <= pEnd) {
        pageFrom = p.page;
        juzFrom = p.juz;
      }
      if (endG >= pStart && endG <= pEnd) {
        pageTo = p.page;
        juzTo = p.juz;
      }
    }
    return { pageFrom, pageTo, juzFrom, juzTo };
  }, [meta, surahNumber]);

  if (!meta) return null;
  const box = dark
    ? 'bg-slate-800 border-slate-700'
    : 'bg-white border-stone-200';
  const title = dark ? 'text-slate-100' : 'text-stone-900';
  const sub = dark ? 'text-slate-400' : 'text-stone-600';
  const chip = dark
    ? 'bg-slate-900 border-slate-700 text-slate-300'
    : 'bg-[#f8faf9] border-stone-200 text-stone-700';
  const juzLabel =
    span && span.juzFrom
      ? span.juzFrom === span.juzTo
        ? `Juz ${span.juzFrom}`
        : `Juz ${span.juzFrom}–${span.juzTo}`
      : 'Juz —';
  const pageLabel =
    span && span.pageFrom
      ? span.pageFrom === span.pageTo
        ? `Hal. ${span.pageFrom}`
        : `Hal. ${span.pageFrom}–${span.pageTo}`
      : 'Hal. —';

  return (
    <div className={`rounded-xl border p-4 space-y-2 ${box}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p
            className={`text-2xl font-bold leading-tight ${dark ? 'text-emerald-300' : 'text-green-800'}`}
            dir="rtl"
            style={{ fontFamily: "'Amiri', 'Traditional Arabic', serif" }}
          >
            {meta.arab}
          </p>
          <p className={`text-sm font-bold ${title}`}>
            {meta.number}. {meta.name.transliteration.id}
            <span className={`font-normal ${sub}`}> — {meta.name.translation.id}</span>
          </p>
          <p className={`text-xs ${sub}`}>
            {meta.name.transliteration.en} · {meta.name.translation.en}
          </p>
        </div>
        <span
          className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full border ${
            meta.revelation === 'Makkiyah'
              ? dark
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-amber-50 border-amber-200 text-amber-800'
              : dark
                ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                : 'bg-sky-50 border-sky-200 text-sky-800'
          }`}
        >
          {meta.revelation}
        </span>
      </div>
      <div className="flex gap-1.5 flex-wrap">
        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${chip}`}>
          {meta.numberOfVerses} ayat
        </span>
        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${chip}`}>{juzLabel}</span>
        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${chip}`}>
          {pageLabel} (Mushaf Madani)
        </span>
      </div>
    </div>
  );
}

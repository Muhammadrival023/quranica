// quran-api (fawazahmed0/quran-api, The Unlicense) — teks Arab, terjemahan
// Indonesia, dan transliterasi Latin per surah, via CDN jsDelivr.
// Dipakai tab Mushaf sebagai: (1) transliterasi Latin per ayat,
// (2) terjemahan Indonesia alternatif (Kemenag / Quraish Shihab),
// (3) cadangan teks Arab bila AlQuran Cloud gagal.
// TIDAK ada data yang di-bundel: semua diambil runtime per surah
// (file .min.json, puluhan KB per surah). Bila CDN gagal, fallback ke
// raw.githubusercontent. Atribusi: fawazahmed0/quran-api (The Unlicense).

export const QURAN_API_CDN = 'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1';
export const QURAN_API_RAW = 'https://raw.githubusercontent.com/fawazahmed0/quran-api/1';
export const QURAN_API_REPO_URL = 'https://github.com/fawazahmed0/quran-api';

/** Edisi quran-api yang dipakai tab Mushaf. */
export const QURAN_API_EDITIONS = {
  /** Teks Arab Uthmani Hafs — cadangan bila AlQuran Cloud gagal. */
  arabicUthmaniHafs: 'ara-quranuthmanihaf',
  /** Transliterasi Latin per ayat. */
  transliterationLatin: 'ara-quran-la',
} as const;

export type QuranApiTranslationId = 'kemenag';

export const QURAN_API_TRANSLATIONS: Record<
  QuranApiTranslationId,
  { edition: string; label: string; author: string }
> = {
  kemenag: {
    edition: 'ind-indonesianislam',
    label: 'Kemenag',
    author: 'Kementerian Agama RI',
  },
};
// CATATAN: edisi 'ind-muhammadquraish' (Quraish Shihab) SENGAJA tidak
// dipakai — isinya Tafsir Al-Mishbah (komentar panjang per ayat, bukan
// terjemahan per ayat; file surah 2-nya >50 MB sampai jsDelivr menolak).
// Jangan ditambahkan sebagai pilihan terjemahan.

export interface QuranApiVerse {
  chapter: number;
  verse: number;
  text: string;
}

/**
 * Ambil satu edisi quran-api untuk satu surah.
 * Mengembalikan teks per ayat, terurut nomor ayat (indeks 0 = ayat 1).
 * CDN dulu, raw.githubusercontent sebagai cadangan.
 */
export async function fetchQuranApiEdition(
  edition: string,
  surahNo: number,
): Promise<string[]> {
  const path = `editions/${edition}/${surahNo}.min.json`;
  const urls = [`${QURAN_API_CDN}/${path}`, `${QURAN_API_RAW}/${path}`];
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const verses: QuranApiVerse[] = Array.isArray(data?.chapter)
        ? data.chapter
        : [];
      return verses
        .slice()
        .sort((a, b) => a.verse - b.verse)
        .map((v) => v.text || '');
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('quran-api gagal dimuat');
}

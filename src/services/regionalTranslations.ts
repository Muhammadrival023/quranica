// Terjemahan daerah DRAF (proyek terjemahan kontekstual Quranica) —
// Sunda, Minangkabau, Jawa, Madura, Bali, Bugis.
// Data diambil runtime dari /data/terjemahan-daerah/ (file JSON statis di
// public/, di-push ke repo), TIDAK di-bundel ke JS. File chunk yang belum
// ada (404) diabaikan diam-diam. Semua 114 surah sudah di-push
// (2026-12-06) — daftar di bawah mencakup semuanya.
// Semua terjemahan berstatus DRAF — wajib divalidasi penutur asli/ulama
// tiap bahasa sebelum dipakai publik (Sunda: Prof. Jajang A. Rohmana).

/** Kunci bahasa di file JSON terjemahan-daerah. */
export type RegionalLangKey =
  | 'sunda'
  | 'minangkabau'
  | 'jawa'
  | 'madura'
  | 'bali'
  | 'bugis';

export interface RegionalTranslationLang {
  key: RegionalLangKey;
  /** Label tombol/pemilih. */
  label: string;
  nativeName: string;
}

/** 6 bahasa daerah proyek ini, sesuai label di file JSON. */
export const REGIONAL_TRANSLATION_LANGS: RegionalTranslationLang[] = [
  { key: 'sunda', label: 'Sunda', nativeName: 'Basa Sunda' },
  { key: 'minangkabau', label: 'Minangkabau', nativeName: 'Baso Minang' },
  { key: 'jawa', label: 'Jawa', nativeName: 'Basa Jawa' },
  { key: 'madura', label: 'Madura', nativeName: 'Basa Madhurâ' },
  { key: 'bali', label: 'Bali', nativeName: 'Basa Bali' },
  { key: 'bugis', label: 'Bugis', nativeName: 'Basa Ugi' },
];

export const REGIONAL_LANG_STORAGE_KEY = 'quranica_regional_lang';

/** surahNo → ayahNo → {langKey → teks}. Pemetaan per NOMOR ayat. */
export type RegionalTranslationsMap = Map<
  number,
  Map<number, Partial<Record<RegionalLangKey, string>>>
>;

const REGIONAL_DATA_BASE = '/data/terjemahan-daerah/';

/** File chunk terjemahan daerah (urut apa saja — digabung per nomor surah). */
const REGIONAL_DATA_FILES = [
  'al-fatihah.json',
  'surah-2.json',
  'surah-3.json',
  'surah-4.json',
  'surah-5.json',
  'surah-6.json',
  'surah-7.json',
  'surah-8.json',
  'surah-9.json',
  'surah-10.json',
  'surah-11.json',
  'surah-12.json',
  'surah-13.json',
  'surah-14.json',
  'surah-15.json',
  'surah-16.json',
  'surah-17.json',
  'surah-18.json',
  'surah-19.json',
  'surah-20.json',
  'surah-21.json',
  'surah-22.json',
  'surah-23.json',
  'surah-24.json',
  'surah-25.json',
  'surah-26.json',
  'surah-27.json',
  'surah-28.json',
  'surah-29-30.json',
  'surah-31-32.json',
  'surah-33.json',
  'surah-34-35.json',
  'surah-36.json',
  'surah-37.json',
  'surah-38.json',
  'surah-39.json',
  'surah-40.json',
  'surah-41-42.json',
  'surah-43.json',
  'surah-44-45.json',
  'surah-46-48.json',
  'surah-49-50.json',
  'surah-51-52.json',
  'surah-53-54.json',
  'surah-55.json',
  'surah-56.json',
  'surah-57.json',
  'surah-58-62.json',
  'surah-63-66.json',
  'surah-67-69.json',
  'surah-70-73.json',
  'surah-74-75.json',
  'surah-76-77.json',
  'surah-78-83.json',
  'surah-84-93.json',
  'surah-94-108.json',
  'surah-109-114.json',
] as const;

let cachedMap: RegionalTranslationsMap | null = null;
let cachedBase: string | null = null;
let loadingPromise: Promise<RegionalTranslationsMap> | null = null;

function isRegionalLangKey(v: unknown): v is RegionalLangKey {
  return (
    typeof v === 'string' &&
    REGIONAL_TRANSLATION_LANGS.some((l) => l.key === v)
  );
}

/**
 * Normalisasi satu file JSON ke daftar {surah, ayahs}. Dua bentuk didukung:
 * al-fatihah.json: {surah, ayahs} — surah-*.json: {surahs: [{surah, ayahs}]}.
 */
function normalizeFileData(
  data: unknown,
): { surah: number; ayahs: unknown[] }[] {
  if (!data || typeof data !== 'object') return [];
  const d = data as Record<string, unknown>;
  const rawSurahs: unknown[] = Array.isArray(d.surahs)
    ? d.surahs
    : typeof d.surah === 'number' && Array.isArray(d.ayahs)
      ? [{ surah: d.surah, ayahs: d.ayahs }]
      : [];
  const out: { surah: number; ayahs: unknown[] }[] = [];
  for (const s of rawSurahs) {
    if (!s || typeof s !== 'object') continue;
    const sd = s as Record<string, unknown>;
    if (typeof sd.surah !== 'number' || !Array.isArray(sd.ayahs)) continue;
    out.push({ surah: sd.surah, ayahs: sd.ayahs });
  }
  return out;
}

/**
 * Muat semua file chunk terjemahan daerah (sekali saja, hasil di-cache).
 * File yang 404/gagal diabaikan diam-diam — chunk yang belum di-push
 * tidak memblokir chunk yang sudah ada. `base` hanya untuk pengujian
 * (mis. 'http://127.0.0.1:PORT'); di browser biarkan kosong.
 */
export function loadRegionalTranslations(
  base = '',
): Promise<RegionalTranslationsMap> {
  if (cachedMap && cachedBase === base) return Promise.resolve(cachedMap);
  if (loadingPromise && cachedBase === base) return loadingPromise;
  cachedBase = base;
  loadingPromise = (async () => {
    const map: RegionalTranslationsMap = new Map();
    const results = await Promise.all(
      REGIONAL_DATA_FILES.map(async (file) => {
        try {
          const res = await fetch(`${base}${REGIONAL_DATA_BASE}${file}`);
          if (!res.ok) return null; // 404 = chunk belum ada — abaikan
          return (await res.json()) as unknown;
        } catch {
          return null;
        }
      }),
    );
    for (const data of results) {
      for (const { surah, ayahs } of normalizeFileData(data)) {
        let ayahMap = map.get(surah);
        if (!ayahMap) {
          ayahMap = new Map();
          map.set(surah, ayahMap);
        }
        for (const a of ayahs) {
          if (!a || typeof a !== 'object') continue;
          const ad = a as Record<string, unknown>;
          if (
            typeof ad.ayah !== 'number' ||
            !ad.translations ||
            typeof ad.translations !== 'object'
          ) {
            continue;
          }
          const tr = ad.translations as Record<string, unknown>;
          const clean: Partial<Record<RegionalLangKey, string>> = {};
          for (const [k, v] of Object.entries(tr)) {
            if (isRegionalLangKey(k) && typeof v === 'string' && v.trim()) {
              clean[k] = v;
            }
          }
          ayahMap.set(ad.ayah, clean);
        }
      }
    }
    cachedMap = map;
    return map;
  })();
  return loadingPromise;
}

/** Ambil terjemahan satu ayat per NOMOR ayat (bukan indeks urutan). */
export function getRegionalTranslation(
  map: RegionalTranslationsMap,
  surahNo: number,
  ayahNo: number,
  lang: RegionalLangKey,
): string | undefined {
  return map.get(surahNo)?.get(ayahNo)?.[lang];
}

/** Nomor-nomor surah yang punya data, terurut naik. */
export function getAvailableSurahs(map: RegionalTranslationsMap): number[] {
  return [...map.keys()].sort((a, b) => a - b);
}

/**
 * Label ringkas daftar surah tersedia, mis. "Al-Fatihah + surah 109–114".
 * Rentang berurutan digabung; surah 1 disebut "Al-Fatihah".
 */
export function formatAvailableSurahsLabel(surahs: number[]): string {
  if (!surahs.length) return 'belum ada surah';
  const sorted = [...surahs].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const n of sorted) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs
    .map(([a, b]) => {
      if (a === 1 && b === 1) return 'Al-Fatihah';
      if (a === b) return `surah ${a}`;
      return `surah ${a}–${b}`;
    })
    .join(' + ');
}

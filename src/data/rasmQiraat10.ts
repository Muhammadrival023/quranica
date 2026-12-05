// Rasm–Qira'at Verify — struktur 10 wajh × 30 juz × 114 surah.
// ATURAN DATA (hasil audit Tahbeer 2026-12-05, tidak boleh dilanggar):
// - JANGAN PERNAH MENGARANG varian qira'at, halaman kitab, atau teks syawahid.
// - Rentang juz di bawah ini DITURUNKAN dari indeks 604 halaman Mushaf Madani
//   (src/data/hafizhPageIndex.ts, digenerate dari AlQuran Cloud, 604 halaman,
//   juz 1–30 monoton) — bukan ditulis tangan.
// - Data varian HANYA dari dua sumber repo yang sudah ada:
//   (1) FATIHAH_RASM (rasmQiraatFatihah.ts) — Al-Fatihah 1:1–7, dengan syawahid
//       + sitasi; pengelompokan 1:4 sudah dikoreksi audit (Hamzah مَالِكِ,
//       Ya'qub مَلِكِ).
//   (2) VERSE_VARIANTS (qiraatVariants.ts) — 6 entri: 1:4, 1:6, 2:9, 2:85,
//       2:125, 2:184. Entri 2:x TIDAK punya syawahid/sitasi kitab di repo,
//       jadi ditandai 'repo' (belum terverifikasi silang kitab).
// - ALL_VARIANTS (allQiraatVariants.ts) hanya 2 entri (1:4, 1:6) dan
//   VARIANTS_STATS yang mengklaim 1450 varian / 114 surah adalah SALAH
//   (tidak ditampilkan di mana pun; lihat laporan).
// - Ayat yang TERISI data varian: 7 ayat — 1:4, 1:6, 1:7, 2:9, 2:85, 2:125,
//   2:184. Ayat Fatihah 1:1, 1:2, 1:3, 1:5 terverifikasi TIDAK punya varian
//   rasm. 6.225 ayat sisanya: data varian BELUM TERSEDIA (bukan "tidak ada
//   varian") — butuh ekspor dari kitab primer (Al-Nasyr, Kitab al-Sab'ah,
//   Al-Durrah) atau basis data QUL.
// - Teks rasm per ayat diambil RUNTIME dari AlQuran Cloud
//   (/v1/ayah/{global}/editions/quran-uthmani,id.indonesian); Al-Fatihah
//   memakai data bundel offline yang sudah terverifikasi.

import { FATIHAH_RASM } from './rasmQiraatFatihah';
import { QIRAAT_READERS, VERSE_VARIANTS } from './qiraatVariants';
import { QURAN_SURAHS } from '../surahs';

export const TOTAL_AYAH = 6236; // Jumlah ayat standar (riwayat Hafs, 'adad Kufi).

export interface JuzInfo {
  juz: number;
  start: string; // 'surah:ayat' awal juz
  end: string; // 'surah:ayat' akhir juz
  surahs: number[]; // nomor surah yang disentuh juz ini
}

// Diturunkan dari HAFIZH_PAGES (604 halaman Madani, AlQuran Cloud).
export const JUZ_INFO: JuzInfo[] = [
  { juz: 1, start: '1:1', end: '2:141', surahs: [1, 2] },
  { juz: 2, start: '2:142', end: '2:252', surahs: [2] },
  { juz: 3, start: '2:253', end: '3:100', surahs: [2, 3] },
  { juz: 4, start: '3:101', end: '4:23', surahs: [3, 4] },
  { juz: 5, start: '4:24', end: '4:147', surahs: [4] },
  { juz: 6, start: '4:148', end: '5:82', surahs: [4, 5] },
  { juz: 7, start: '5:83', end: '6:110', surahs: [5, 6] },
  { juz: 8, start: '6:111', end: '7:87', surahs: [6, 7] },
  { juz: 9, start: '7:88', end: '8:40', surahs: [7, 8] },
  { juz: 10, start: '8:41', end: '9:93', surahs: [8, 9] },
  { juz: 11, start: '9:94', end: '11:5', surahs: [9, 10, 11] },
  { juz: 12, start: '11:6', end: '12:52', surahs: [11, 12] },
  { juz: 13, start: '12:53', end: '14:52', surahs: [12, 13, 14] },
  { juz: 14, start: '15:1', end: '16:128', surahs: [15, 16] },
  { juz: 15, start: '17:1', end: '18:74', surahs: [17, 18] },
  { juz: 16, start: '18:75', end: '20:135', surahs: [18, 19, 20] },
  { juz: 17, start: '21:1', end: '22:78', surahs: [21, 22] },
  { juz: 18, start: '23:1', end: '25:20', surahs: [23, 24, 25] },
  { juz: 19, start: '25:21', end: '27:55', surahs: [25, 26, 27] },
  { juz: 20, start: '27:56', end: '29:45', surahs: [27, 28, 29] },
  { juz: 21, start: '29:46', end: '33:30', surahs: [29, 30, 31, 32, 33] },
  { juz: 22, start: '33:31', end: '36:27', surahs: [33, 34, 35, 36] },
  { juz: 23, start: '36:28', end: '39:31', surahs: [36, 37, 38, 39] },
  { juz: 24, start: '39:32', end: '41:46', surahs: [39, 40, 41] },
  { juz: 25, start: '41:47', end: '46:5', surahs: [41, 42, 43, 44, 45, 46] },
  { juz: 26, start: '46:6', end: '51:30', surahs: [46, 47, 48, 49, 50, 51] },
  { juz: 27, start: '51:31', end: '57:29', surahs: [51, 52, 53, 54, 55, 56, 57] },
  { juz: 28, start: '58:1', end: '66:12', surahs: [58, 59, 60, 61, 62, 63, 64, 65, 66] },
  { juz: 29, start: '67:1', end: '77:50', surahs: [67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77] },
  { juz: 30, start: '78:1', end: '114:6', surahs: [78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114] },
];

export function getJuzSurahs(juz: number) {
  const info = JUZ_INFO.find(j => j.juz === juz);
  if (!info) return [];
  return QURAN_SURAHS.filter(s => info.surahs.includes(s.number));
}

/** Nomor ayat global 1–6236 untuk endpoint AlQuran Cloud /v1/ayah/{n}. */
export function globalAyahNumber(surah: number, ayah: number): number {
  let offset = 0;
  for (const s of QURAN_SURAHS) {
    if (s.number === surah) return offset + ayah;
    offset += s.numberOfVerses;
  }
  return ayah;
}

export type VariantSource = 'fatihah' | 'repo';

export interface RasmVariantGroup {
  bacaan: string;
  qari: string[];
  rasmDiff?: string;
  makna?: string;
  catatan?: string;
  sumber: VariantSource;
}

export interface AyahVariantData {
  key: string; // 'surah:ayat'
  groups: RasmVariantGroup[];
  catatanVarian?: string;
  // Hanya untuk Al-Fatihah (data bundel lengkap):
  syawahid?: { sumber: string; teks: string; menunjuk: string; terverifikasi: boolean }[];
  sitasi?: { kitab: string; bagian: string; tautan: string; tautanTerverifikasi: boolean }[];
  terjemahId?: string;
  terjemahSu?: string;
}

function readerName(id: string): string {
  return QIRAAT_READERS.find(r => r.id === id)?.nameEn || id;
}

function buildRepoGroups(surah: number, ayah: number): RasmVariantGroup[] {
  const entry = VERSE_VARIANTS.find(v => v.surah === surah && v.verse === ayah);
  if (!entry) return [];
  const byText = new Map<string, { qari: string[]; notes: string[] }>();
  for (const v of entry.variants) {
    const slot = byText.get(v.text) || { qari: [], notes: [] };
    slot.qari.push(readerName(v.readerId));
    if (v.note && !slot.notes.includes(v.note)) slot.notes.push(v.note);
    byText.set(v.text, slot);
  }
  return [...byText.entries()].map(([bacaan, g]) => ({
    bacaan,
    qari: g.qari,
    catatan: g.notes.join(' — '),
    sumber: 'repo' as VariantSource,
  }));
}

/**
 * Data varian untuk satu ayat. Mengembalikan null bila ayat ini BELUM punya
 * data varian terverifikasi di modul (bukan berarti tidak ada varian).
 * Al-Fatihah menang atas VERSE_VARIANTS (data bundel lengkap + sitasi).
 */
export function getAyahVariantData(surah: number, ayah: number): AyahVariantData | null {
  const key = `${surah}:${ayah}`;
  if (surah === 1) {
    const f = FATIHAH_RASM.find(a => a.nomor === ayah);
    if (!f) return null;
    return {
      key,
      groups: f.varian.map(v => ({ ...v, sumber: 'fatihah' as VariantSource })),
      catatanVarian: f.catatanVarian,
      syawahid: f.syawahid,
      sitasi: f.sitasi,
      terjemahId: f.terjemahId,
      terjemahSu: f.terjemahSu,
    };
  }
  const groups = buildRepoGroups(surah, ayah);
  if (groups.length === 0) return null;
  return { key, groups };
}

/** Ayat yang punya data varian (7 ayat). */
export const VARIANT_AYAH_KEYS = ['1:4', '1:6', '1:7', '2:9', '2:85', '2:125', '2:184'];

/** Ayat Al-Fatihah yang terverifikasi TIDAK punya varian rasm (4 ayat). */
export const NO_VARIANT_FATIHAH = ['1:1', '1:2', '1:3', '1:5'];

export function surahHasVariants(surah: number): boolean {
  return VARIANT_AYAH_KEYS.some(k => Number(k.split(':')[0]) === surah);
}

export function ayahVariantKeysForSurah(surah: number): number[] {
  return VARIANT_AYAH_KEYS.filter(k => Number(k.split(':')[0]) === surah).map(k => Number(k.split(':')[1]));
}

/**
 * Kunci pencocokan nama qari (string di FATIHAH_RASM) ke imam.
 * 'Khalaf' tanpa embel-embel = riwayah Khalaf dari Hamzah (konteks Fatihah);
 * Khalaf al-'Asyir hanya cocok dengan 'Khalaf al-'Asyir' / "al-'Asyir".
 */
export const IMAM_MATCH_KEYS: Record<string, string[]> = {
  nafi: ["Nafi'"],
  ibn_kathir: ['Ibn Kathir', 'Qunbul', 'Al-Bazzi'],
  abu_amr: ["Abu 'Amr"],
  ibn_amir: ["Ibn 'Amir"],
  asim: ["'Asim", 'Hafs', "Syu'bah"],
  hamzah: ['Hamzah', 'Khalaf', 'Khallad'],
  al_kisai: ["Al-Kisa'i", "Kisa'i"],
  abu_jafar: ["Abu Ja'far"],
  yaqub: ["Ya'qub"],
  khalaf_ashir: ["Khalaf al-'Asyir", "al-'Asyir"],
};

export function groupMatchesImam(group: RasmVariantGroup, imamId: string): boolean {
  const keys = IMAM_MATCH_KEYS[imamId] || [];
  return group.qari.some(q => q !== 'Mayoritas' && keys.some(k => q.includes(k)));
}

// MIT License — Copyright (c) 2024 Hesham Haroun (h9-tec/uloom-quran).
// Data below is ported from https://github.com/h9-tec/uloom-quran (MIT);
// Quranic text itself is public domain. See the component footer for credit.

import { QURAN_SURAHS } from '../surahs';

/** Konversi nomor ayat GLOBAL (1..6236) ke { surah, ayah } memakai tabel
 *  jumlah ayat per surah yang sudah ada di Quranica (src/surahs.ts) —
 *  tanpa fetch, tanpa duplikasi tabel. */
export function globalToSurahAyah(globalAyah: number): { surah: number; ayah: number } | null {
  if (!Number.isInteger(globalAyah) || globalAyah < 1 || globalAyah > 6236) return null;
  let remaining = globalAyah;
  for (const s of QURAN_SURAHS) {
    if (remaining <= s.numberOfVerses) return { surah: s.number, ayah: remaining };
    remaining -= s.numberOfVerses;
  }
  return null;
}

export function surahAyahLabel(globalAyah: number): string {
  const loc = globalToSurahAyah(globalAyah);
  if (!loc) return `#${globalAyah}`;
  const surah = QURAN_SURAHS[loc.surah - 1];
  return `QS ${surah.englishName} ${loc.surah}:${loc.ayah}`;
}

/* ── Kitab Rujukan: 10 buku kategori Tajwid/Qira'at dari shamela.ws ──
 *  Diekspor upstream 2026-01-12 (data/exports/shamela_qiraat/
 *  shamela_qiraat_books_20260112.json). Hanya field yang terisi yang dibawa. */

export interface ShamelaQiraatBook {
  shamela_id: number;
  title_arabic: string;
  author_arabic: string;
  author_death_hijri: number | null;
  book_type: string;
  subcategory: string | null;
}

export const SHAMELA_QIRAAT_BOOKS: ShamelaQiraatBook[] = [
  { shamela_id: 7754, title_arabic: 'متن الشاطبية = حرز الأماني ووجه التهاني في القراءات السبع', author_arabic: 'القاسم بن فيره بن خلف بن أحمد الرعيني، أبو محمد الشاطبي', author_death_hijri: 590, book_type: 'matn', subcategory: 'القراءات السبع' },
  { shamela_id: 5486, title_arabic: 'إبراز المعاني من حرز الأماني (شرح الشاطبية)', author_arabic: 'عبد الرحمن بن إسماعيل بن إبراهيم المقدسي، أبو شامة', author_death_hijri: 665, book_type: 'sharh', subcategory: 'شروح الشاطبية' },
  { shamela_id: 95577, title_arabic: 'سراج القارئ المبتدي وتذكار المقرئ المنتهي (شرح الشاطبية)', author_arabic: 'علي بن عثمان بن محمد، ابن القاصح العذري', author_death_hijri: 801, book_type: 'sharh', subcategory: 'شروح الشاطبية' },
  { shamela_id: 7749, title_arabic: 'الدرة المضية في القراءات الثلاث المتتمة للعشر', author_arabic: 'شمس الدين أبو الخير ابن الجزري، محمد بن محمد بن يوسف', author_death_hijri: 833, book_type: 'matn', subcategory: 'القراءات الثلاث' },
  { shamela_id: 22642, title_arabic: 'النشر في القراءات العشر', author_arabic: 'شمس الدين أبو الخير ابن الجزري، محمد بن محمد بن يوسف', author_death_hijri: 833, book_type: 'reference', subcategory: 'القراءات العشر' },
  { shamela_id: 7795, title_arabic: 'متن طيبة النشر في القراءات العشر', author_arabic: 'شمس الدين أبو الخير ابن الجزري، محمد بن محمد بن يوسف', author_death_hijri: 833, book_type: 'matn', subcategory: 'القراءات العشر' },
  { shamela_id: 8650, title_arabic: 'الهادي شرح طيبة النشر في القراءات العشر', author_arabic: 'محمد محمد محمد سالم محيسن', author_death_hijri: 1422, book_type: 'sharh', subcategory: 'شروح طيبة النشر' },
  { shamela_id: 29596, title_arabic: 'شرح طيبة النشر في القراءات', author_arabic: 'شمس الدين أبو الخير ابن الجزري، محمد بن محمد بن يوسف', author_death_hijri: 833, book_type: 'sharh', subcategory: 'شروح طيبة النشر' },
  { shamela_id: 10010, title_arabic: 'إتحاف فضلاء البشر في القراءات الأربعة عشر', author_arabic: 'شهاب الدين أحمد بن محمد بن عبد الغني الدمياطي، البناء', author_death_hijri: 1117, book_type: 'reference', subcategory: 'القراءات الأربعة عشر' },
  { shamela_id: 29915, title_arabic: 'مجموعة مهمة في التجويد والقراءات (15 متناً)', author_arabic: 'جمع وترتيب: محمد عبد الواحد الدسوقى', author_death_hijri: null, book_type: 'collection', subcategory: 'متون التجويد' },
];

export const BOOK_TYPE_LABEL: Record<string, string> = {
  matn: 'Matn',
  sharh: 'Syarah',
  reference: 'Referensi',
  collection: 'Kumpulan',
};

/* ── 5 matn klasik rujukan Qira'at (qiraat_books_reference.json) ── */

export interface MatnReference {
  key: string;
  full_title: string;
  author: string;
  death_year: number;
  description: string;
  shamela_id: number;
  verses_count?: number;
  volumes?: number;
  qurra_covered?: string[];
}

export const MATN_REFERENCES: MatnReference[] = [
  { key: 'متن الشاطبية', full_title: 'حرز الأماني ووجه التهاني في القراءات السبع', author: 'الإمام الشاطبي (أبو القاسم بن فيره)', death_year: 590, verses_count: 1173, description: 'منظومة في القراءات السبع من طريق التيسير', shamela_id: 7754, qurra_covered: ['نافع', 'ابن كثير', 'أبو عمرو', 'ابن عامر', 'عاصم', 'حمزة', 'الكسائي'] },
  { key: 'الدرة المضية', full_title: 'الدرة المضية في القراءات الثلاث المتتمة للعشر', author: 'ابن الجزري', death_year: 833, verses_count: 241, description: 'منظومة تكمل الشاطبية بالقراءات الثلاث المتممة للعشر', shamela_id: 7749, qurra_covered: ['أبو جعفر', 'يعقوب', 'خلف العاشر'] },
  { key: 'النشر في القراءات العشر', full_title: 'النشر في القراءات العشر', author: 'ابن الجزري', death_year: 833, volumes: 2, description: 'المرجع الأساسي في القراءات العشر، يجمع طرقاً متعددة', shamela_id: 22642 },
  { key: 'طيبة النشر', full_title: 'طيبة النشر في القراءات العشر', author: 'ابن الجزري', death_year: 833, verses_count: 1014, description: 'منظومة تختصر النشر وتضم 980 طريقاً', shamela_id: 7795 },
  { key: 'إتحاف فضلاء البشر', full_title: 'إتحاف فضلاء البشر في القراءات الأربعة عشر', author: 'البنا الدمياطي', death_year: 1117, description: 'شرح موسع يجمع القراءات العشر المتواترة مع الأربع الشاذة', shamela_id: 10010, qurra_covered: ['ابن محيصن', 'الحسن البصري', 'الأعمش', 'اليزيدي'] },
];

/* ── 7 mufassir klasik untuk Banding Tafsir ──
 *  HANYA deskripsi umum tentang karakter tiap tafsir (fakta standar yang
 *  dikenal luas). TIDAK ADA isi tafsir per ayat di sini — isi perbandingan
 *  selalu diminta langsung ke Tafsir AI Quranica saat runtime. */

export interface MufassirCard {
  name: string;
  name_arabic: string;
  work: string;
  death_hijri: number;
  knownFor: string;
}

export const MUFASSIR_CARDS: MufassirCard[] = [
  { name: 'Ibn Kathir', name_arabic: 'ابن كثير', work: 'Tafsir al-Qur’an al-’Azim', death_hijri: 774, knownFor: 'Tafsir bil-ma’thur: menafsirkan Qur’an dengan Qur’an, lalu hadis sahih, lalu atsar sahabat dan tabi’in; ringkas dan kuat sanadnya.' },
  { name: 'Al-Tabari', name_arabic: 'الطبري', work: 'Jami’ al-Bayan ’an Ta’wil Ay al-Qur’an', death_hijri: 310, knownFor: 'Tafsir tertua yang terlengkap: meriwayatkan berbagai pendapat dengan sanad lalu mentarjih mana yang paling kuat.' },
  { name: 'Al-Qurtubi', name_arabic: 'القرطبي', work: 'Al-Jami’ li Ahkam al-Qur’an', death_hijri: 671, knownFor: 'Fokus pada hukum: menggali istinbath fiqh, khilaf mazhab, dan kaidah ushul dari tiap ayat ahkam.' },
  { name: 'Jalalayn', name_arabic: 'الجلالان', work: 'Tafsir al-Jalalayn', death_hijri: 911, knownFor: 'Paling ringkas dan padat: karya Al-Mahalli (w. 864 H) diselesaikan Al-Suyuti (w. 911 H); standar belajar pemula.' },
  { name: 'Al-Baghawi', name_arabic: 'البغوي', work: 'Ma’alim al-Tanzil', death_hijri: 516, knownFor: 'Tafsir ringkas berbasis hadis dan atsar, dengan asbabun nuzul dan qira’at; populer di kalangan penuntut ilmu.' },
  { name: 'Fakhr al-Din al-Razi', name_arabic: 'فخر الدين الرازي', work: 'Mafatih al-Ghayb', death_hijri: 606, knownFor: 'Tafsir bil-ra’y: kaya bahasan kalam, filsafat, dan ilmu — menggali hikmah dan keterkaitan ayat secara mendalam.' },
  { name: 'Al-Shawkani', name_arabic: 'الشوكاني', work: 'Fath al-Qadir', death_hijri: 1250, knownFor: 'Memadukan riwayat dan dirayah: merangkum pendapat mufassir terdahulu lalu mentarjih dengan dalil bahasa dan hadis.' },
];

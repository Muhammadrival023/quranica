// Skrip Arab (QUL: Arabic Scripts) — edisi teks AlQuran Cloud.
// QUL membedakan skrip per ayat dan per kata; di sini skrip dipakai
// untuk teks ayat (Hafizh + Mushaf). Catatan jujur: skrip IndoPak
// TIDAK tersedia sebagai edisi teks di AlQuran Cloud (hanya tersedia
// sebagai font), jadi tidak ada di daftar ini — jangan dikarang.
export type ArabicScriptId = 'uthmani' | 'uthmani-min' | 'simple' | 'simple-clean' | 'unicode';

export interface ArabicScript {
  id: ArabicScriptId;
  label: string;
  /** Edisi AlQuran Cloud. */
  edition: string;
  desc: string;
}

export const ARABIC_SCRIPTS: ArabicScript[] = [
  {
    id: 'uthmani',
    label: 'Uthmani',
    edition: 'quran-uthmani',
    desc: 'Rasm Uthmani — default Mushaf Madani',
  },
  {
    id: 'uthmani-min',
    label: 'Uthmani Ringkas',
    edition: 'quran-uthmani-min',
    desc: 'Uthmani, tashkeel sederhana',
  },
  {
    id: 'simple',
    label: 'Sederhana',
    edition: 'quran-simple',
    desc: 'Huruf sederhana, tashkeel sederhana',
  },
  {
    id: 'simple-clean',
    label: 'Tanpa Harakat',
    edition: 'quran-simple-clean',
    desc: 'Sederhana tanpa harakat — latihan baca',
  },
  {
    id: 'unicode',
    label: 'Unicode',
    edition: 'quran-unicode',
    desc: 'Teks Unicode (Khaled Hosny)',
  },
];

export const SCRIPT_STORAGE_KEY = 'quranica_arabic_script';

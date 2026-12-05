// Rasm–Qira'at Verify — data precomputed (bundel offline) untuk Q.S. Al-Fatihah (1:1–7).
// Modul ekosistem Quranica AI untuk Tahbeer AI Competition 2027, Cabang 1.
// ATURAN DATA (hasil audit 2026-12-05):
// - Pengelompokan varian mengikuti data repo yang sudah ada (qiraatVariants.ts /
//   allQiraatVariants.ts), DIKOREKSI 2026-12-06 berdasarkan dataset qiraat-data
//   (Youssef-osama33/qiraat-data) + 4 kitab klasik (al-Bahr al-Muhit, al-Baghawi,
//   Syarh Tayyibah, Majma' al-Bayan): 1:4 Hamzah membaca مَلِكِ (TANPA alif),
//   Ya'qub membaca مَالِكِ (dengan alif). Koreksi audit 2026-12-05 yang lalu
//   justru terbalik karena mencampur Khalaf 'an Hamzah (مَلِكِ) dengan
//   Khalaf al-'Asyir (مَالِكِ, ikhtiyarnya).
// - Entri bertanda terverifikasi:false BELUM boleh dikutip di dokumen lomba sebelum
//   diperiksa kata-per-kata (teks syawahid, halaman kitab, path deep-link per kitab).
// - Terjemah Sunda berstatus draf sampai divalidasi Prof. Jajang A. Rohmana.
// - Modul ini memverifikasi KESESUAIAN rasm–qira'at; tidak "memfalsifikasi" bacaan
//   (semua Qira'at Sab'ah kanonik/mutawatir).

export interface RasmVariant {
  bacaan: string;
  qari: string[];
  rasmDiff: string;
  makna: string;
}

export interface Syahid {
  sumber: string;
  teks: string;
  menunjuk: string;
  terverifikasi: boolean;
}

export interface Sitasi {
  kitab: string;
  bagian: string;
  tautan: string;
  tautanTerverifikasi: boolean;
}

export interface AyatRasm {
  nomor: number;
  rasmUthmani: string;
  varian: RasmVariant[];
  catatanVarian?: string;
  syawahid: Syahid[];
  terjemahId: string;
  terjemahSu: string;
  terjemahSuStatus: 'draf' | 'tervalidasi';
  sitasi: Sitasi[];
  tanzil: string;
}

export const ADAD_AL_AY = {
  kufi: {
    total: 7,
    catatan: 'Basmalah dihitung ayat 1; "siratalladhina…dallin" satu ayat (ayat 7).',
  },
  lainnya: {
    total: 7,
    catatan: 'Madani / Makki / Syami / Basri: basmalah tidak dihitung; "siratalladhina an\'amta \'alayhim" ayat 6 dan "ghayril-maghdubi…" ayat 7.',
  },
};

export const DEEP_LINK_DASAR = [
  { nama: 'Tanzil (teks mushaf)', tautan: 'https://tanzil.net/', terverifikasi: true },
  { nama: 'Corpus Coranicum (manuskrip)', tautan: 'https://corpuscoranicum.de/', terverifikasi: true },
  { nama: 'Al-Maktabah al-Syamilah (kitab turats)', tautan: 'https://shamela.ws/', terverifikasi: true },
  { nama: 'NQuran', tautan: 'https://www.nquran.com/', terverifikasi: true },
];

// Pedoman rujukan modul — langsung ke kitab Qira'at 'Asyarah + Corpus Coranicum.
// Tautan Syamilah di bawah ini mengarah ke beranda (tautan per kitab [PERLU BUKTI] ID kitab);
// tautan Corpus Coranicum terverifikasi hidup (HTTP 200, 2026-12-05).
export interface PedomanRujukan {
  kitab: string;
  pengarang: string;
  peran: string;
  tautan: string;
}

export const PEDOMAN_RUJUKAN: PedomanRujukan[] = [
  {
    kitab: "Al-Nasyr fi al-Qira'at al-'Asyr",
    pengarang: 'Ibn al-Jazari (w. 833 H)',
    peran: 'Rujukan utama Qira\'at \'Asyarah: sanad tiap qari, ushul, dan farsy huruf per ayat.',
    tautan: 'https://shamela.ws/',
  },
  {
    kitab: "Kitab al-Sab'ah fi al-Qira'at",
    pengarang: 'Ibn Mujahid (w. 324 H)',
    peran: 'Penetap tujuh qira\'at (Sab\'ah); dasar klasifikasi qari dan riwayat.',
    tautan: 'https://shamela.ws/',
  },
  {
    kitab: "Al-Durrah al-Mudiyyah fi al-Qira'at al-Tsalats al-Mardiyyah",
    pengarang: 'Ibn al-Jazari (w. 833 H)',
    peran: 'Tiga qira\'at pelengkap sepuluh: Abu Ja\'far, Ya\'qub, Khalaf al-\'Asyir.',
    tautan: 'https://shamela.ws/',
  },
  {
    kitab: "Al-Muqni' fi Rasm Masahif al-Amsar",
    pengarang: 'Al-Dani (w. 444 H)',
    peran: 'Rujukan rasm mushaf: penulisan huruf, alif, dan tanda baca mushaf Uthmani.',
    tautan: 'https://shamela.ws/',
  },
  {
    kitab: "Al-Budur al-Zahirah fi al-Qira'at al-'Asyr al-Mutawatirah",
    pengarang: 'Al-Qadi',
    peran: 'Ringkasan sepuluh qira\'at mutawatir; dipakai sebagai pembanding cepat.',
    tautan: 'https://shamela.ws/',
  },
];

export const CORPUS_CORANICUM_LINKS = [
  { nama: 'Corpus Coranicum — Verse Navigator', tautan: 'https://corpuscoranicum.de/en/verse-navigator', terverifikasi: true },
  { nama: 'Corpus Coranicum — Manuskrip', tautan: 'https://corpuscoranicum.de/en/manuscripts', terverifikasi: true },
];

export const FATIHAH_RASM: AyatRasm[] = [
  {
    nomor: 1,
    rasmUthmani: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    varian: [],
    catatanVarian: 'Tidak ada varian rasm antar Qira\'at Sab\'ah pada ayat ini; perbedaan hanya pada status basmalah sebagai ayat (lihat \'adad al-ay).',
    syawahid: [],
    terjemahId: 'Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.',
    terjemahSu: 'Kalawan jenengan Allah anu Maha Welas tur Maha Asih.',
    terjemahSuStatus: 'draf',
    sitasi: [
      { kitab: 'Al-Nasyr fi al-Qira\'at al-\'Asyr (Ibn al-Jazari)', bagian: 'jilid/halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
    ],
    tanzil: 'https://tanzil.net/#1:1',
  },
  {
    nomor: 2,
    rasmUthmani: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
    varian: [],
    catatanVarian: 'Tidak ada varian rasm antar Qira\'at Sab\'ah pada ayat ini.',
    syawahid: [],
    terjemahId: 'Segala puji bagi Allah, Tuhan semesta alam.',
    terjemahSu: 'Sagala puji kagungan Allah, Pangeran sakumna alam.',
    terjemahSuStatus: 'draf',
    sitasi: [],
    tanzil: 'https://tanzil.net/#1:2',
  },
  {
    nomor: 3,
    rasmUthmani: 'ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    varian: [],
    catatanVarian: 'Tidak ada varian rasm antar Qira\'at Sab\'ah pada ayat ini.',
    syawahid: [],
    terjemahId: 'Yang Maha Pengasih lagi Maha Penyayang.',
    terjemahSu: 'Anu Maha Welas tur Maha Asih.',
    terjemahSuStatus: 'draf',
    sitasi: [],
    tanzil: 'https://tanzil.net/#1:3',
  },
  {
    nomor: 4,
    rasmUthmani: 'مَـٰلِكِ يَوْمِ ٱلدِّينِ',
    varian: [
      { bacaan: 'مَالِكِ', qari: ["'Asim", "Al-Kisa'i", "Khalaf al-'Asyir", "Ya'qub"], rasmDiff: 'alif setelah mim', makna: 'Pemilik / Yang Menguasai hari pembalasan' },
      { bacaan: 'مَلِكِ', qari: ["Nafi'", 'Ibn Kathir', "Abu 'Amr", "Ibn 'Amir", 'Hamzah', "Abu Ja'far"], rasmDiff: 'tanpa alif', makna: 'Raja hari pembalasan' },
    ],
    syawahid: [
      { sumber: "Al-Syatibiyyah", teks: 'ومالكِ يومِ الدينِ راويه ناصرٌ', menunjuk: "Bacaan مَالِكِ untuk 'Asim dan Al-Kisa'i", terverifikasi: false },
    ],
    terjemahId: 'Pemilik hari pembalasan.',
    terjemahSu: 'Anu kagungan poé pamales.',
    terjemahSuStatus: 'draf',
    sitasi: [
      { kitab: "Kitab al-Sab'ah fi al-Qira'at (Ibn Mujahid)", bagian: 'halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
      { kitab: "Al-Nasyr fi al-Qira'at al-'Asyr (Ibn al-Jazari)", bagian: 'jilid/halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
    ],
    tanzil: 'https://tanzil.net/#1:4',
  },
  {
    nomor: 5,
    rasmUthmani: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
    varian: [],
    catatanVarian: 'Tidak ada varian rasm antar Qira\'at Sab\'ah pada ayat ini.',
    syawahid: [],
    terjemahId: 'Hanya kepada Engkaulah kami menyembah dan hanya kepada Engkaulah kami memohon pertolongan.',
    terjemahSu: 'Ngan ka Anjeun abdi sadaya ibadah, sareng ngan ka Anjeun abdi sadaya ménta pitulung.',
    terjemahSuStatus: 'draf',
    sitasi: [],
    tanzil: 'https://tanzil.net/#1:5',
  },
  {
    nomor: 6,
    rasmUthmani: 'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ',
    varian: [
      { bacaan: 'الصِّرَاطَ', qari: ['Mayoritas'], rasmDiff: 'sad', makna: 'jalan lurus' },
      { bacaan: 'السِّرَاطَ', qari: ["Qunbul (dari Ibn Kathir)"], rasmDiff: 'sin menggantikan sad', makna: 'jalan lurus' },
      { bacaan: 'الزِّرَاطَ', qari: ['Hamzah'], rasmDiff: 'zay menggantikan sad', makna: 'jalan lurus' },
    ],
    syawahid: [
      { sumber: "Al-Syatibiyyah", teks: 'وعند سراط والسراط لقنبلا', menunjuk: 'Sin untuk Qunbul', terverifikasi: false },
      { sumber: "Al-Syatibiyyah", teks: 'teks syahid bacaan zay Hamzah perlu verifikasi', menunjuk: 'Zay untuk Hamzah', terverifikasi: false },
    ],
    terjemahId: 'Tunjukilah kami jalan yang lurus.',
    terjemahSu: 'Tunjukkeun abdi sadaya kana jalan anu lempeng.',
    terjemahSuStatus: 'draf',
    sitasi: [
      { kitab: "Al-Nasyr fi al-Qira'at al-'Asyr (Ibn al-Jazari)", bagian: 'jilid/halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
      { kitab: "Al-Muqni' fi Rasm Masahif al-Amsar (Al-Dani)", bagian: 'halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
    ],
    tanzil: 'https://tanzil.net/#1:6',
  },
  {
    nomor: 7,
    rasmUthmani: 'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ',
    varian: [
      { bacaan: 'عَلَيْهِمْ', qari: ['Mayoritas'], rasmDiff: "ha' berbaris kasrah", makna: 'atas mereka' },
      { bacaan: 'عَلَيْهُمْ', qari: ['Hamzah'], rasmDiff: "ha' berbaris dammah", makna: 'atas mereka' },
    ],
    syawahid: [
      { sumber: "Al-Syatibiyyah", teks: 'teks syahid dammah ha\' Hamzah perlu verifikasi', menunjuk: "Dammah pada ha' 'alayhim untuk Hamzah", terverifikasi: false },
    ],
    terjemahId: '(Yaitu) jalan orang-orang yang telah Engkau beri nikmat kepada mereka; bukan (jalan) mereka yang dimurkai dan bukan (pula jalan) mereka yang sesat.',
    terjemahSu: 'Jalan jalma-jalma anu parantos dipaparin nikmat ku Anjeun; sanés jalan jalma-jalma anu dibenduan, sareng sanés jalan jalma-jalma anu sasat.',
    terjemahSuStatus: 'draf',
    sitasi: [
      { kitab: "Al-Budur al-Zahirah fi al-Qira'at al-'Asyr al-Mutawatirah", bagian: 'halaman perlu verifikasi', tautan: 'https://shamela.ws/', tautanTerverifikasi: false },
    ],
    tanzil: 'https://tanzil.net/#1:7',
  },
];

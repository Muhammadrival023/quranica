// Content Versioning (QUL) — versi + stempel tanggal data statis yang
// di-port ke Quranica. Ini BUKAN versioning server (QUL melacak setiap
// perubahan konten di Postgres); di sini setiap dataset yang di-port
// membawa nomor versi dan tanggal port, ditampilkan di UI lewat
// DataVersionBadge — supaya pengguna tahu seberapa segar datanya.
export interface DataVersion {
  /** Label dataset di UI. */
  label: string;
  version: string;
  /** Tanggal port/terakhir diperbarui (ISO). */
  updated: string;
  /** Ringkasan isi, mis. "1.395 entri". */
  entries: string;
  source: string;
}

export const DATA_VERSIONS: Record<string, DataVersion> = {
  mutashabihat: {
    label: 'Data Mutasyabihat',
    version: '1.0.0',
    updated: '2026-12-06',
    entries: '1.395 entri',
    source: 'h9-tec/uloom-quran (MIT)',
  },
  durrah: {
    label: 'Matn Al-Durrah al-Mudiyyah',
    version: '1.0.0',
    updated: '2026-12-06',
    entries: '211 bait (dari 241 yang dideklarasikan upstream)',
    source: 'h9-tec/uloom-quran (MIT)',
  },
  hafizhPages: {
    label: 'Indeks Halaman Mushaf Madani',
    version: '1.0.0',
    updated: '2026-12-06',
    entries: '604 halaman · juz 1–30',
    source: 'AlQuran Cloud (quran-uthmani)',
  },
  learningPath: {
    label: 'Kurikulum Belajar Terstruktur',
    version: '1.0.0',
    updated: '2026-12-06',
    entries: '6 tahap',
    source: 'Quranica',
  },
  hijaiyah: {
    label: 'Huruf Hijaiyah',
    version: '1.0.0',
    updated: '2026-12-06',
    entries: '28 huruf',
    source: 'Quranica + awahids/belajar-ngaji (MIT)',
  },
  quranText: {
    label: 'Teks Qur’an',
    version: 'live',
    updated: 'langsung dari API',
    entries: '6.236 ayat',
    source: 'AlQuran Cloud / quran-api-id',
  },
};

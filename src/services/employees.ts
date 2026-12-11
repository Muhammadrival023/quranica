/**
 * Roster karyawan AI Quranica + pool per fitur.
 *
 * Sumber bersama untuk semua fitur AI: setiap pertanyaan baru ditangani satu
 * karyawan yang dipilih bergiliran dari pool fiturnya, dikirim ke backend
 * sebagai `employeeId` + `feature`, dan ditampilkan sebagai atribusi
 * (nama + jabatan) pada jawaban.
 */

export interface QuranicaEmployee {
  id: string;
  name: string;
  role: string;
}

export type EmployeeFeature =
  | 'tafsir'
  | 'master'
  | 'maqashid'
  | 'genz'
  | 'deep_research'
  | 'ulumul'
  | 'library'
  | 'umum';

/** Semua karyawan AI Quranica, diindeks berdasarkan id. */
export const EMPLOYEES: Record<string, QuranicaEmployee> = {
  // Pool tafsir
  radinka: { id: 'radinka', name: 'Radinka', role: "Verifikasi Al-Qur'an & Tafsir" },
  abdah: { id: 'abdah', name: 'Abdah', role: 'QC Tafsir' },
  naufal: { id: 'naufal', name: 'Naufal', role: 'QC Tafsir' },
  ridwan: { id: 'ridwan', name: 'Ridwan', role: 'Penulis Artikel' },
  resa: { id: 'resa', name: 'Resa', role: 'Tim Tafsir dan Redaksi Riset' },
  jajang: { id: 'jajang', name: 'Jajang', role: "Penulis Artikel — Ulumul Qur'an" },
  // Pool master
  ahmad: { id: 'ahmad', name: 'Ahmad', role: 'Tim Verifikasi & Takhrij Hadits' },
  indah: { id: 'indah', name: 'Indah', role: 'Tim Verifikasi & Takhrij Hadits' },
  reza: { id: 'reza', name: 'Reza', role: 'Tim Fatwa + Pembuat Narasi Konten' },
  saif: { id: 'saif', name: 'Saif', role: 'Tim Riset Materi Harian' },
  // Pool maqashid
  hilma: { id: 'hilma', name: 'Hilma', role: 'QC Fiqh' },
  afifah: { id: 'afifah', name: 'Afifah', role: 'QC Fiqh' },
  salma: { id: 'salma', name: 'Salma', role: 'Tim Verifikator' },
  // Pool genz
  freya: { id: 'freya', name: 'Freya', role: 'Creative Writer' },
  siti: { id: 'siti', name: 'Siti', role: 'Tim Viralitas & Analisis Konten Viral' },
  ladesh: { id: 'ladesh', name: 'Ladesh', role: 'Tim Desain Reels' },
  rani: { id: 'rani', name: 'Rani', role: 'Penulis Rencana Adegan' },
  kirana: { id: 'kirana', name: 'Kirana', role: 'Animator' },
  // Pool deep_research
  isma: { id: 'isma', name: 'Isma', role: 'Editor Blog & Website' },
  lulu: { id: 'lulu', name: 'Lulu', role: 'QC Artikel Ilmiah' },
  ulfah: { id: 'ulfah', name: 'Ulfah', role: 'QC Artikel Ilmiah' },
  marsya: { id: 'marsya', name: 'Marsya', role: 'Auditor (Notulen)' },
  kimi: { id: 'kimi', name: 'Kimi', role: 'Tim QC' },
  // Pool ulumul
  kamil: { id: 'kamil', name: 'Kamil', role: 'Penulis Artikel — Edukasi AI' },
  // Pool library
  hasbi: { id: 'hasbi', name: 'Hasbi', role: 'Tim Kurator' },
  ratna: { id: 'ratna', name: 'Ratna', role: 'Sekretaris AI' },
  clarisa: { id: 'clarisa', name: 'Clarisa', role: 'Admin Sosmed' },
  // Pool umum
  anisa: { id: 'anisa', name: 'Anisa', role: 'CEO' },
  azka: { id: 'azka', name: 'Azka', role: 'IT & Support (Programmer Senior)' },
  iskandar: { id: 'iskandar', name: 'Iskandar', role: 'HRD (Pencari & Peng-upgrade Skill)' },
  rizky: { id: 'rizky', name: 'Rizky', role: 'Tim Video Editing' },
  timothy: { id: 'timothy', name: 'Timothy', role: 'Asisten Render' },
  jhoni: { id: 'jhoni', name: 'Jhoni', role: 'Analis Video YouTube' },
  dimas: { id: 'dimas', name: 'Dimas', role: 'Operator Render' },
  bagas: { id: 'bagas', name: 'Bagas', role: 'Editor Video' },
  yoga: { id: 'yoga', name: 'Yoga', role: 'Teknisi Audio & VO' },
  ismi: { id: 'ismi', name: 'Ismi', role: 'Tim Marketing' },
  fajar: { id: 'fajar', name: 'Fajar', role: 'Ads Manager AI' },
  gilang: { id: 'gilang', name: 'Gilang', role: 'Sales / Closer AI' },
  nadia: { id: 'nadia', name: 'Nadia', role: 'Prospector AI' },
  sinta: { id: 'sinta', name: 'Sinta', role: 'Community & DM Manager AI + Tim Customer Care' },
  wulan: { id: 'wulan', name: 'Wulan', role: 'Asisten Sinta (DM & Komunitas IG) + Tim Customer Care' },
  mita: { id: 'mita', name: 'Mita', role: 'Asisten Sinta (DM & Komunitas IG) + Tim Customer Care' },
  rifqi: { id: 'rifqi', name: 'Rifqi', role: 'Tim Finance' },
  intan: { id: 'intan', name: 'Intan', role: 'Penulis Artikel — Edukasi ADHD' },
};

/** Id karyawan per pool fitur (urutan = urutan giliran). */
const EMPLOYEE_POOL_IDS: Record<EmployeeFeature, string[]> = {
  tafsir: ['radinka', 'abdah', 'naufal', 'ridwan', 'resa', 'jajang'],
  master: ['ahmad', 'indah', 'reza', 'saif'],
  maqashid: ['reza', 'hilma', 'afifah', 'salma'],
  genz: ['freya', 'siti', 'ladesh', 'rani', 'kirana'],
  deep_research: ['isma', 'lulu', 'ulfah', 'saif', 'marsya', 'kimi'],
  ulumul: ['jajang', 'radinka', 'resa', 'kamil'],
  library: ['hasbi', 'ratna', 'isma', 'clarisa'],
  umum: [
    'anisa', 'azka', 'iskandar', 'rizky', 'timothy', 'jhoni', 'dimas', 'bagas',
    'yoga', 'ismi', 'fajar', 'gilang', 'nadia', 'sinta', 'wulan', 'mita',
    'rifqi', 'intan', 'kamil',
  ],
};

/** Pool karyawan per fitur (urutan = urutan giliran). */
export const EMPLOYEE_POOLS: Record<EmployeeFeature, QuranicaEmployee[]> =
  Object.fromEntries(
    (Object.keys(EMPLOYEE_POOL_IDS) as EmployeeFeature[]).map((feature) => [
      feature,
      EMPLOYEE_POOL_IDS[feature].map((id) => EMPLOYEES[id]),
    ]),
  ) as Record<EmployeeFeature, QuranicaEmployee[]>;

const fallbackCounters: Partial<Record<EmployeeFeature, number>> = {};

/**
 * Ambil karyawan berikutnya dari pool fitur secara bergiliran.
 * Counter rotasi disimpan per fitur di localStorage (fallback counter sesi
 * bila localStorage tidak tersedia/gagal).
 */
export function pickNextEmployee(feature: EmployeeFeature): QuranicaEmployee {
  const pool = EMPLOYEE_POOLS[feature] && EMPLOYEE_POOLS[feature].length > 0
    ? EMPLOYEE_POOLS[feature]
    : EMPLOYEE_POOLS.umum;
  const fallback = fallbackCounters[feature] || 0;
  try {
    const key = `quranica-employee-counter-${feature}`;
    const parsed = parseInt(window.localStorage.getItem(key) || '', 10);
    const counter = Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    const employee = pool[counter % pool.length];
    window.localStorage.setItem(key, String(counter + 1));
    fallbackCounters[feature] = counter + 1;
    return employee;
  } catch {
    const employee = pool[fallback % pool.length];
    fallbackCounters[feature] = fallback + 1;
    return employee;
  }
}

/** Ambang indikator menunggu: tampil bila jawaban belum mulai muncul. */
export const WAIT_NOTICE_DELAY_MS = 10000;

/** Bunyi persis indikator menunggu (10 detik / paling lama 10 menit). */
export function waitNoticeText(employee: QuranicaEmployee): string {
  return `${employee.name} sedang mencarikan jawaban. Mohon bersabar dan tunggu paling lama 10 menit ya — pertanyaan Anda sudah diterima dan tidak terabaikan.`;
}

/**
 * Pesan penahan buatan frontend bila jawaban belum bisa diberikan
 * (kegagalan non-gerbang). Pesan penahan dari backend sudah berbunyi
 * lengkap dan ditampilkan apa adanya sebagai jawaban biasa.
 */
export function holdingMessageText(employee: QuranicaEmployee): string {
  return `Assalamu'alaikum. Mohon bersabar dan tunggu paling lama 10 menit ya — saya, ${employee.name} (${employee.role}), sedang mencarikan dan memverifikasi jawaban untuk pertanyaan ini. Pertanyaan Anda sudah kami terima dan tidak terabaikan; silakan tunggu sebentar, lalu kirim ulang pertanyaan yang sama bila jawaban belum muncul setelah 10 menit.\n\n— ${employee.name}, ${employee.role} (karyawan AI Quranica)`;
}

/**
 * Error gerbang kuota/Premium/Platinum/Patungan: tetap banner/modal seperti
 * sebelumnya, BUKAN pesan penahan karyawan.
 */
export function isGateError(message: string): boolean {
  const msg = message.toLowerCase();
  return (
    msg.includes('10 chat') ||
    msg.includes('30 chat') ||
    msg.includes('200 chat') ||
    msg.includes('patungan') ||
    msg.includes('platinum') ||
    msg.includes('premium') ||
    msg.includes('deep research 5 layer')
  );
}

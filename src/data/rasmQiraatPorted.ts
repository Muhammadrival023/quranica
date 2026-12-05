// Data varian qira'at hasil PORT dari dataset qiraat-data (bukan data repo lama).
//
// SUMBER: ~/workspace/qiraat-data/ (commit 861338f, 2026-12-03) — 114 surah,
// 6.236 ayat, 20/20 riwayah, 80.282 entri diff. Lisensi data (meta/, diffs/)
// CC BY 4.0 — ATRIBUSI WAJIB (lihat seksi Pedoman Rujukan di tab Rasm).
// Teks Qur'an domain publik (atribusi KFGQPC).
// Generator: scripts/gen-qiraat-port.cjs (baca header-nya untuk aturan
// normalisasi: replace saja, feature_only dilewati, signature pengelompokan,
// varian telanjang digabung bila kompatibel, patch 2:125 untuk Hisham).
//
// HASIL PORT (generator run 2026-12-06, 80.282 entri -> 55.082 terpakai):
// - 113 file JSON per surah (002.json–114.json) + _keys.json, total 4,3 MB.
// - 5.408 ayat (surah 2–114) · 20.403 kata bervarian · 45.993 kelompok bacaan.
// - Surah 1 TIDAK di-port dari dataset — Al-Fatihah tetap memakai bundel
//   offline terverifikasi (FATIHAH_RASM) yang didahulukan.
// - 99,1% entri dataset masih berstatus draft — semua entri hasil port
//   berlencana 'repo' ("Data repo — belum terverifikasi silang kitab"),
//   JANGAN pernah dilabeli "terverifikasi".
// - File JSON di-fetch runtime per surah (seperti fetch AlQuran Cloud),
//   BUKAN dibundel ke JS — total 4,3 MB terlalu besar untuk bundle.

import type { AyahVariantData, RasmVariantGroup } from './rasmQiraat10';

/** Jumlah ayat hasil port (surah 2–114). Sama dengan jumlah kunci di _keys.json. */
export const PORTED_AYAH_COUNT = 5408;
/** Jumlah kata bervarian hasil port. */
export const PORTED_WORD_COUNT = 20403;
/** Jumlah kelompok bacaan hasil port. */
export const PORTED_GROUP_COUNT = 45993;
/** Jumlah surah yang punya file JSON hasil port (2–114). */
export const PORTED_SURAH_COUNT = 113;
/** Versi dataset upstream yang di-port. */
export const PORTED_DATA_VERSION = 'qiraat-data 861338f (2026-12-03)';

/** Satu kata bervarian: [nomorKata, kataHafs, kelompok, catatan?] */
export type PortedWordEntry = [number, string, [string, string[]][], string?];

/** Isi satu file JSON per surah. */
export interface PortedSurahData {
  surah: number;
  ayahs: Record<string, PortedWordEntry[]>;
}

const surahCache = new Map<number, Promise<PortedSurahData | null>>();
let keysCache: Promise<Record<string, number[]>> | null = null;

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

/** Muat file JSON hasil port untuk satu surah (cache per surah). */
export function loadPortedSurah(surah: number): Promise<PortedSurahData | null> {
  if (surah < 2 || surah > 114) return Promise.resolve(null);
  let p = surahCache.get(surah);
  if (!p) {
    p = fetch(`/data/qiraat-variants/${pad3(surah)}.json`)
      .then(r => (r.ok ? (r.json() as Promise<PortedSurahData>) : null))
      .catch(() => null);
    surahCache.set(surah, p);
  }
  return p;
}

/** Muat peta kunci ayat bervarian per surah: { "2": [9, 85, ...], ... }. */
export function loadPortedKeys(): Promise<Record<string, number[]>> {
  if (!keysCache) {
    keysCache = fetch('/data/qiraat-variants/_keys.json')
      .then(r => (r.ok ? (r.json() as Promise<Record<string, number[]>>) : {}))
      .catch(() => ({}));
  }
  return keysCache;
}

/** Jumlah ayat bervarian dari peta kunci (dipakai bar cakupan). */
export function countPortedAyahs(keys: Record<string, number[]>): number {
  return Object.values(keys).reduce((n, arr) => n + arr.length, 0);
}

/**
 * Data varian hasil port untuk satu ayat (surah 2–114). Kelompok dasar
 * (qari tanpa diff di kata itu = bacaan Hafs) sudah termasuk di data port.
 * `catatan` per kata (mis. koreksi 2:125) ditempel ke tiap kelompok kata itu.
 */
export async function getPortedAyahVariantData(surah: number, ayah: number): Promise<AyahVariantData | null> {
  const data = await loadPortedSurah(surah);
  if (!data) return null;
  const words = data.ayahs[String(ayah)];
  if (!words || words.length === 0) return null;
  const groups: RasmVariantGroup[] = [];
  for (const [w, hafs, gs, note] of words) {
    for (const [bacaan, qari] of gs) {
      groups.push({ bacaan, qari, kata: w, kataHafs: hafs, catatan: note || undefined, sumber: 'repo' });
    }
  }
  return { key: `${surah}:${ayah}`, groups };
}

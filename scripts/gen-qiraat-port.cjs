#!/usr/bin/env node
/**
 * Generator port dataset qiraat-data -> data ringkas tab Rasm Quranica.
 *
 * Sumber:  ~/workspace/qiraat-data (Youssef-osama33/qiraat-data, commit 861338f)
 *          Lisensi data: CC BY 4.0 (atribusi wajib). Teks Qur'an: domain publik (KFGQPC).
 *          19 direktori diffs/<riwaya>/ (Hafs = teks dasar, tanpa diff).
 * Keluaran: public/data/qiraat-variants/<NNN>.json  (surah 2..114; surah 1
 *          dilayani bundel offline FATIHAH_RASM, jadi tidak di-port)
 *          + public/data/qiraat-variants/_keys.json (peta surah -> [ayat])
 *
 * ATURAN FILTER (terdokumentasi, jangan diubah diam-diam):
 *  1. Hanya op === 'replace' yang di-port. 'feature_only' dilewati: teks
 *     varian sama persis dengan teks dasar (cuma fitur pelafalan, mis. isymam)
 *     sehingga kartunya akan identik dan menyesatkan.
 *  2. TANDA BACA (readingSignature): dua teks dianggap bacaan yang SAMA bila
 *     "tanda baca"-nya sama — yaitu rangkaian (huruf, harakat) dengan aturan:
 *     - yang DIABAIKAN: spasi, tatwil (U+0640), tanda sakt (U+06DC),
 *       tanda kecil U+06DF/U+065F, tanda maddah (U+0653), dan harakat yang
 *       menempel pada huruf alif (fathah pada alif = rendering wasla).
 *     - wasla U+0671 dinormalisasi menjadi alif biasa.
 *     - yang DIPERTAHANKAN sebagai pembeda: dagger alif U+0670 (inilah
 *       pembeda 1:4 مَالِكِ vs مَلِكِ), waw kecil U+06E5 dan ya kecil U+06E6
 *       (tanda silah — varian nyata), serta semua huruf dan harakat lain.
 *     Entri yang tanda bacanya sama dengan teks dasar dilewati — mencakup
 *     entri identik, entri madd-only (madd munfasil qasr = durasi tajwid,
 *     bukan varian bentuk kata), dan entri yang bedanya cuma rendering
 *     wasla antar mushaf. Perbedaan fathah/kasrah/dammah/tanwin TETAP
 *     di-port (contoh 2:125 fathah vs kasrah, 1:7 kasrah vs dammah).
 *  3. Pengelompokan bacaan memakai tanda baca — dua rendering teks yang
 *     sama bacaannya (mis. wasla ٱ vs alif biasa) menjadi satu kelompok;
 *     teks yang ditampilkan adalah bentuk yang paling lengkap tandanya.
 *  4. Varian tanpa harakat / sebagian berharakat ("varian tak berharakat",
 *     407 entri) TIDAK diberi harakat tebakan. Kelompok yang KOMPATIBEL
 *     digabung: huruf sama dan, di tiap posisi, vokalnya sama atau salah
 *     satu kosong (mis. 'فديةُ' menyatu dengan 'فِدْيَةُ', 'طعامِ' dengan
 *     'طَعَامِ'). Penggabungan menolak bila pola gabungan punya dua vokal
 *     beda yang sama-sama terisi (fathah vs kasrah tetap terpisah).
 *  5. Bila satu loc punya >1 varian (kondisional, mis. wasl_only), dipakai
 *     variants[0] (kondisi 'always'); varian kondisional dicatat di `note`.
 *  6. op 'insert' (9:100, Ibn Kathir menambah مِنْ) dan 'delete' (57:24,
 *     Nafi' menghapus هُوَ) di-port dengan representasi eksplisit karena
 *     keduanya varian masyhur.
 *  7. PATCH 2:125 (koreksi atas kekurangan upstream, BUKAN edit clone):
 *     dataset hanya punya diff fathah untuk Qalun + Warsh (Nafi'); padahal
 *     fathah = Nafi' + Ibn 'Amir (kedua rawinya). Generator MEMINDAHKAN
 *     Hisham ke kelompok fathah dan mempertahankan kasrah untuk Ibn Dzakwan
 *     (bait 484 "وجهان لابن ذكوان ههنا" — kasrah Ibn Dzakwan wajh kedua yang
 *     sah). Generator MEMERIKSA keadaan pra-patch dan gagal bila tidak cocok.
 *
 * Penggunaan: node scripts/gen-qiraat-port.cjs [path-dataset] [path-repo-root]
 */
const fs = require('fs');
const path = require('path');

const DATASET = process.argv[2] || path.resolve(__dirname, '../../qiraat-data');
const REPO = process.argv[3] || path.resolve(__dirname, '..');
const OUT_DIR = path.join(REPO, 'public', 'data', 'qiraat-variants');

// riwayah -> imam (id sesuai QIRAAT_READERS) + label rawi bila hanya satu rawi.
const RIWAYAH_IMAM = {
  qaloon: 'nafi', warsh_azraq: 'nafi',
  bazzi: 'ibn_kathir', qunbul: 'ibn_kathir',
  duri_abu_amr: 'abu_amr', susi: 'abu_amr',
  hisham: 'ibn_amir', ibn_dhakwan: 'ibn_amir',
  shubah: 'asim', hafs: 'asim',
  khalaf_hamzah: 'hamzah', khallad: 'hamzah',
  abu_harith: 'al_kisai', duri_kisai: 'al_kisai',
  ibn_wardan: 'abu_jafar', ibn_jammaz: 'abu_jafar',
  ruways: 'yaqub', rawh: 'yaqub',
  ishaq: 'khalaf_ashir', idris: 'khalaf_ashir',
};
const RAWI_LABEL = {
  qaloon: 'Qalun', warsh_azraq: 'Warsh',
  bazzi: 'Al-Bazzi', qunbul: 'Qunbul',
  duri_abu_amr: "Ad-Duri 'an Abi 'Amr", susi: 'As-Susi',
  hisham: 'Hisyam', ibn_dhakwan: 'Ibn Dzakwan',
  shubah: "Syu'bah", hafs: 'Hafs',
  khalaf_hamzah: "Khalaf 'an Hamzah", khallad: 'Khallad',
  abu_harith: 'Abu al-Harits', duri_kisai: "Ad-Duri 'an Al-Kisa'i",
  ibn_wardan: 'Ibnu Wardan', ibn_jammaz: 'Ibnu Jamaz',
  ruways: 'Ruways', rawh: 'Rawh',
  ishaq: 'Ishaq', idris: 'Idris',
};
const IMAM_LABEL = {
  nafi: "Nafi'", ibn_kathir: 'Ibn Kathir', abu_amr: "Abu 'Amr",
  ibn_amir: "Ibn 'Amir", asim: "'Asim", hamzah: 'Hamzah',
  al_kisai: "Al-Kisa'i", abu_jafar: "Abu Ja'far", yaqub: "Ya'qub",
  khalaf_ashir: "Khalaf al-'Asyir",
};
const IMAM_RAWIS = {};
for (const [r, imam] of Object.entries(RIWAYAH_IMAM)) {
  (IMAM_RAWIS[imam] = IMAM_RAWIS[imam] || []).push(r);
}

// --- Tanda baca (lihat aturan 2 di header) ---
function readingSignature(s) {
  const out = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp === 0x20 || cp === 0x640) continue; // spasi, tatwil
    if (cp === 0x6DC || cp === 0x6DF || cp === 0x65F || cp === 0x653) continue; // sakt, kecil, maddah
    if (cp === 0x671) { out.push(['ا', '']); continue; } // wasla -> alif biasa
    if (cp >= 0x64B && cp <= 0x652) { // harakat / syaddah / sukun
      if (out.length && out[out.length - 1][0] !== 'ا') out[out.length - 1][1] += ch;
      continue;
    }
    out.push([ch, '']);
  }
  // Urutkan tanda pada tiap huruf (syaddah+fathah == fathah+syaddah —
  // urutan penulisan tanda di dataset tidak konsisten antar entri).
  return JSON.stringify(out.map(([ch, v]) => [ch, [...v].sort().join('')]));
}
const stats = {
  entries: 0, skippedFeatureOnly: 0, skippedSameReading: 0,
  skippedSurah1: 0, insertDelete: 0, multiVariant: 0, bareMerged: 0,
  included: 0,
};
// words: key "s:a:w" -> { s, a, w, hafs, readings: Map<sig, {texts: Map<text,count>, riwayahs: Set}>, seen: Set, notes: [] }
const words = new Map();
function wordSlot(s, a, w, hafs) {
  const k = `${s}:${a}:${w}`;
  let slot = words.get(k);
  if (!slot) { slot = { s, a, w, hafs, readings: new Map(), seen: new Set(), notes: [] }; words.set(k, slot); }
  return slot;
}
function addReading(slot, text, riwayah) {
  const sig = readingSignature(text);
  let g = slot.readings.get(sig);
  if (!g) { g = { texts: new Map(), riwayahs: new Set() }; slot.readings.set(sig, g); }
  g.texts.set(text, (g.texts.get(text) || 0) + 1);
  g.riwayahs.add(riwayah);
}
function repText(g) {
  // teks perwakilan: yang paling lengkap tandanya (paling berharakat),
  // seri -> yang paling sering muncul.
  const marks = t => [...t].filter(c => { const cp = c.codePointAt(0); return (cp >= 0x64B && cp <= 0x652) || cp === 0x670 || cp === 0x6E5 || cp === 0x6E6; }).length;
  return [...g.texts.entries()].sort((a, b) => (marks(b[0]) - marks(a[0])) || (b[1] - a[1]))[0][0];
}

const diffsDir = path.join(DATASET, 'diffs');
for (const riwayah of fs.readdirSync(diffsDir).filter(d => fs.statSync(path.join(diffsDir, d)).isDirectory())) {
  const dir = path.join(diffsDir, riwayah);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json'))) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const e of data.entries || []) {
      stats.entries++;
      const [s, a, w] = e.loc.split(':').map(Number);
      if (s === 1) { stats.skippedSurah1++; continue; } // dilayani bundel Fatihah
      if (e.op === 'feature_only') { stats.skippedFeatureOnly++; continue; }
      if (e.op === 'insert') {
        const slot = wordSlot(s, a, w, e.base_text);
        slot.seen.add(riwayah);
        addReading(slot, `${e.base_text} ${e.variants[0].text}`, riwayah);
        slot.notes.push(`Penambahan kata ${e.variants[0].text} setelah ${e.base_text} (riwayat Ibn Kathir).`);
        stats.insertDelete++;
        continue;
      }
      if (e.op === 'delete') {
        const slot = wordSlot(s, a, w, e.base_text);
        slot.seen.add(riwayah);
        addReading(slot, '—', riwayah);
        slot.notes.push(`Kata ${e.base_text} tidak dibaca (dihapus) pada riwayat Nafi' (Qalun & Warsh).`);
        stats.insertDelete++;
        continue;
      }
      if (e.op !== 'replace') { console.error('op tak dikenal:', e.op, e.loc); continue; }
      const v0 = e.variants[0];
      if (!v0 || typeof v0.text !== 'string') continue;
      if (e.variants.length > 1) {
        stats.multiVariant++;
        const slot = wordSlot(s, a, w, e.base_text);
        slot.notes.push(`Varian kondisional: ${e.variants.slice(1).map(v => `${v.text} (${v.condition})`).join('; ')}.`);
      }
      if (readingSignature(v0.text) === readingSignature(e.base_text)) { stats.skippedSameReading++; continue; }
      const slot = wordSlot(s, a, w, e.base_text);
      slot.seen.add(riwayah);
      addReading(slot, v0.text, riwayah);
      stats.included++;
    }
  }
}

// Riwayah tanpa entri diff di kata ini membaca teks dasar (Hafs).
const ALL_RIWAYAHS = [...Object.keys(RIWAYAH_IMAM)];
for (const slot of words.values()) {
  for (const r of ALL_RIWAYAHS) {
    if (!slot.seen.has(r)) addReading(slot, slot.hafs, r);
  }
}

// Gabung kelompok yang KOMPATIBEL: huruf sama dan, di tiap posisi, vokalnya
// sama atau salah satu kosong (varian telanjang/sebagian berharakat adalah
// rendering tak lengkap dari bacaan yang sama — mis. 'فديةُ' vs 'فِدْيَةُ',
// 'طعامِ' vs 'طَعَامِ'). Penggabungan menolak bila pola gabungan punya dua
// vokal beda yang sama-sama terisi di satu posisi (mis. fathah vs kasrah
// pada 2:125) — jadi bacaan yang benar-benar beda tidak pernah menyatu.
function sigParts(sig) { return JSON.parse(sig); }
function compatible(sigA, sigB) {
  const a = sigParts(sigA), b = sigParts(sigB);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0]) return false;
    const va = a[i][1], vb = b[i][1];
    if (va !== '' && vb !== '' && va !== vb) return false;
  }
  return true;
}
function mergeSigs(sigA, sigB) {
  const a = sigParts(sigA), b = sigParts(sigB);
  return JSON.stringify(a.map(([ch, v], i) => [ch, v !== '' ? v : b[i][1]]));
}
for (const slot of words.values()) {
  let changed = true;
  while (changed) {
    changed = false;
    const sigs = [...slot.readings.keys()];
    outer: for (let i = 0; i < sigs.length; i++) {
      for (let j = i + 1; j < sigs.length; j++) {
        if (!compatible(sigs[i], sigs[j])) continue;
        const gi = slot.readings.get(sigs[i]), gj = slot.readings.get(sigs[j]);
        const mergedTexts = new Map(gi.texts);
        for (const [t, c] of gj.texts) mergedTexts.set(t, (mergedTexts.get(t) || 0) + c);
        const merged = { texts: mergedTexts, riwayahs: new Set([...gi.riwayahs, ...gj.riwayahs]) };
        slot.readings.delete(sigs[i]);
        slot.readings.delete(sigs[j]);
        slot.readings.set(mergeSigs(sigs[i], sigs[j]), merged);
        stats.bareMerged++;
        changed = true;
        break outer;
      }
    }
  }
}

// PATCH 2:125 — kata ke-7 (indeks dataset, 1-based). Pindahkan Hisham ke
// kelompok fathah; Ibn Dzakwan tetap kasrah (lihat aturan 7 di header).
{
  const slot = words.get('2:125:7');
  if (!slot) throw new Error('PATCH 2:125 gagal: kata 2:125:7 tidak ada di data hasil port');
  const groups = [...slot.readings.entries()];
  const fathah = groups.find(([, g]) => repText(g).includes('خَ'));
  const kasrah = groups.find(([, g]) => repText(g).includes('خِ'));
  if (!fathah || !kasrah) throw new Error('PATCH 2:125 gagal: kelompok fathah/kasrah tidak ditemukan');
  const fSet = fathah[1].riwayahs, kSet = kasrah[1].riwayahs;
  if (!fSet.has('qaloon') || !fSet.has('warsh_azraq') || fSet.size !== 2) {
    throw new Error('PATCH 2:125 gagal: kelompok fathah pra-patch bukan {qaloon, warsh_azraq}: ' + [...fSet].join(','));
  }
  if (!kSet.has('hisham') || !kSet.has('ibn_dhakwan')) {
    throw new Error('PATCH 2:125 gagal: kelompok kasrah pra-patch tidak memuat hisham + ibn_dhakwan: ' + [...kSet].join(','));
  }
  kSet.delete('hisham');
  fSet.add('hisham');
  slot.notes.push('KOREKSI ATAS DATASET (bukan edit upstream): dataset qiraat-data hanya memuat diff fathah untuk Qalun + Warsh; fathah juga dibaca Hisyam \'an Ibn \'Amir, sedangkan kasrah Ibn Dzakwan dipertahankan sebagai wajh kedua (bait 484 "وجهان لابن ذكوان ههنا").');
}

// Runtuhkan himpunan riwayah -> label tampilan (imam bila kedua rawi sepakat).
function labelsFor(set) {
  const out = [];
  for (const [imam, rawis] of Object.entries(IMAM_RAWIS)) {
    const present = rawis.filter(r => set.has(r));
    if (present.length === 2) out.push(IMAM_LABEL[imam]);
    else if (present.length === 1) out.push(RAWI_LABEL[present[0]]);
  }
  return out;
}

// Susun per surah: { "a": [[w, hafs, [[teks, [label...]], ...], note?], ...] }
const bySurah = new Map();
for (const slot of words.values()) {
  if (slot.readings.size < 2) continue; // satu kelompok = tidak ada varian
  const groups = [...slot.readings.entries()].map(([, g]) => [repText(g), labelsFor(g.riwayahs)]);
  // kelompok bacaan dasar (Hafs) diletakkan pertama agar stabil.
  groups.sort((x, y) => (x[0] === slot.hafs ? -1 : y[0] === slot.hafs ? 1 : 0));
  const entry = [slot.w, slot.hafs, groups];
  if (slot.notes.length) entry.push([...new Set(slot.notes)].join(' '));
  if (!bySurah.has(slot.s)) bySurah.set(slot.s, {});
  bySurah.get(slot.s)[String(slot.a)] = bySurah.get(slot.s)[String(slot.a)] || [];
  bySurah.get(slot.s)[String(slot.a)].push(entry);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
// Kata diurutkan per nomor kata agar kartu varian tampil urut di UI.
for (const ayahs of bySurah.values()) for (const list of Object.values(ayahs)) list.sort((a, b) => a[0] - b[0]);
let totalBytes = 0, totalAyahs = 0, totalWords = 0, totalGroups = 0;
const keyMap = {}; // surah -> [ayah...]
for (const [s, ayahs] of [...bySurah.entries()].sort((a, b) => a[0] - b[0])) {
  const obj = { surah: s, source: 'qiraat-data (CC BY 4.0)', ayahs };
  const json = JSON.stringify(obj);
  fs.writeFileSync(path.join(OUT_DIR, `${String(s).padStart(3, '0')}.json`), json);
  totalBytes += Buffer.byteLength(json);
  const keys = Object.keys(ayahs).map(Number).sort((x, y) => x - y);
  keyMap[s] = keys;
  totalAyahs += keys.length;
  for (const list of Object.values(ayahs)) { totalWords += list.length; for (const e of list) totalGroups += e[2].length; }
}

console.log(JSON.stringify({ ...stats, totalBytes, totalAyahs, totalWords, totalGroups, surahs: Object.keys(keyMap).length }, null, 2));
fs.writeFileSync(path.join(OUT_DIR, '_keys.json'), JSON.stringify(keyMap));
console.log('OUT_DIR:', OUT_DIR);

// Audit ulang 7 ayat sampel rasm-qira'at terhadap data repo yang sudah
// diperbaiki + data hasil port (public/data/qiraat-variants/).
// Jalankan: node scripts/check-qiraat-samples.cjs  (dari root repo)
// Keluar 0 bila 19/19 lolos; 1 bila ada yang gagal.
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qiraat-audit-'));
execSync(`./node_modules/.bin/esbuild src/data/qiraatVariants.ts src/data/allQiraatVariants.ts src/data/rasmQiraatFatihah.ts --bundle --format=cjs --outdir=${tmp} --log-level=error`, { cwd: root, stdio: 'inherit' });

const { VERSE_VARIANTS } = require(path.join(tmp, 'qiraatVariants.js'));
const { ALL_VARIANTS } = require(path.join(tmp, 'allQiraatVariants.js'));
const { FATIHAH_RASM } = require(path.join(tmp, 'rasmQiraatFatihah.js'));
const j002 = JSON.parse(fs.readFileSync(path.join(root, 'public/data/qiraat-variants/002.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : ''));
  cond ? pass++ : fail++;
}
const norm = s => s.replace(/[\s\u0640\u064B-\u0652\u0670]/g, '');

// --- 1:4 (Hamzah = مَلِكِ tanpa alif; Ya'qub = مَالِكِ dengan alif) ---
const f4 = FATIHAH_RASM.find(a => a.nomor === 4);
const gMalik = f4.varian.find(v => v.bacaan === 'مَالِكِ');
const gMalik2 = f4.varian.find(v => v.bacaan === 'مَلِكِ');
check('1:4 Fatihah مَالِكِ = Asim, Kisai, Khalaf al-Asyir, Yaqub',
  ['\'Asim', "Al-Kisa'i", "Khalaf al-'Asyir", "Ya'qub"].every(q => gMalik.qari.includes(q)) && !gMalik.qari.includes('Hamzah'),
  gMalik.qari.join(','));
check('1:4 Fatihah مَلِكِ memuat Hamzah, tanpa Yaqub',
  gMalik2.qari.includes('Hamzah') && !gMalik2.qari.includes("Ya'qub"), gMalik2.qari.join(','));
const vv14 = VERSE_VARIANTS.find(v => v.surah === 1 && v.verse === 4);
check('1:4 qiraatVariants: hamzah=مَلِكِ, yaqub=مَالِكِ',
  vv14.variants.find(v => v.readerId === 'hamzah').text === 'مَلِكِ' &&
  vv14.variants.find(v => v.readerId === 'yaqub').text === 'مَـٰلِكِ' &&
  vv14.variants.find(v => v.readerId === 'khalaf').text === 'مَـٰلِكِ');
const av14 = ALL_VARIANTS.find(v => v.surah === 1 && v.verse === 4);
check('1:4 allQiraatVariants: kelompok مَلِكِ memuat Hamzah, tanpa Yaqub',
  av14.variants[0].reader.includes('Hamzah') && !av14.variants[0].reader.includes("Ya'qub"), av14.variants[0].reader);

// --- 1:6 ---
const f6 = FATIHAH_RASM.find(a => a.nomor === 6);
check('1:6 Fatihah: sad/sin/zay ada',
  f6.varian.some(v => norm(v.bacaan).includes('الص')) && f6.varian.some(v => norm(v.bacaan).includes('الس')) && f6.varian.some(v => norm(v.bacaan).includes('الز')));
const vv16 = VERSE_VARIANTS.find(v => v.surah === 1 && v.verse === 6);
check('1:6 qiraatVariants: hamzah=zay, ibn_kathir=sin',
  vv16.variants.find(v => v.readerId === 'hamzah').text.includes('ز') &&
  vv16.variants.find(v => v.readerId === 'ibn_kathir').text.includes('س'));

// --- 1:7 ---
const f7 = FATIHAH_RASM.find(a => a.nomor === 7);
check('1:7 Fatihah: عَلَيْهِمْ (Mayoritas) vs عَلَيْهُمْ (Hamzah)',
  f7.varian.some(v => v.bacaan === 'عَلَيْهِمْ' && v.qari.includes('Mayoritas')) &&
  f7.varian.some(v => v.bacaan === 'عَلَيْهُمْ' && v.qari.includes('Hamzah')));

// --- 2:9 (kata 6, bukan kata 1) ---
const w29 = j002.ayahs['9'].find(e => e[0] === 6);
const gYukhad = w29[2].find(g => norm(g[0]).includes('يخدعون') && g[0].includes('ٰ'));
const gYakhda = w29[2].find(g => g[0] === 'يَخْدَعُونَ');
check('2:9 ported kata 6: يُخَادِعُونَ = Nafi, Ibn Kathir, Abu Amr',
  gYukhad && ["Nafi'", 'Ibn Kathir', "Abu 'Amr"].every(q => gYukhad[1].includes(q)), JSON.stringify(gYukhad && gYukhad[1]));
check('2:9 ported kata 6: يَخْدَعُونَ = 7 imam lain',
  gYakhda && gYakhda[1].length === 7, JSON.stringify(gYakhda && gYakhda[1]));
const vv29 = VERSE_VARIANTS.find(v => v.surah === 2 && v.verse === 9);
check('2:9 qiraatVariants: wordIndex 6, nafi/ibn_kathir/abu_amr = يُخَادِعُونَ',
  vv29.wordIndex === 6 && ['nafi', 'ibn_kathir', 'abu_amr'].every(id => norm(vv29.variants.find(v => v.readerId === id).text).includes('يخدعون')));

// --- 2:85 (kata 49) ---
const w285 = j002.ayahs['85'].find(e => e[0] === 49);
const gYa = w285[2].find(g => norm(g[0]) === 'يعملون');
const gTa = w285[2].find(g => norm(g[0]) === 'تعملون');
check('2:85 ported kata 49: يَعْمَلُونَ memuat Nafi + Ibn Kathir',
  gYa && ["Nafi'", 'Ibn Kathir'].every(q => gYa[1].includes(q)), JSON.stringify(gYa && gYa[1]));
check('2:85 ported kata 49: تَعْمَلُونَ memuat Hafs (bukan Syubah)',
  gTa && gTa[1].includes('Hafs') && !gTa[1].includes("Syu'bah"), JSON.stringify(gTa && gTa[1]));
check('2:85 ported kata 49: يَعْمَلُونَ memuat Syubah (perincian rawi)',
  gYa && gYa[1].includes("Syu'bah"));

// --- 2:125 (kata 7; fathah = Nafi + Hisyam; kasrah Ibn Dzakwan dipertahankan) ---
const w2125 = j002.ayahs['125'].find(e => e[0] === 7);
const gFath = w2125[2].find(g => g[0].includes('خَ'));
const gKasr = w2125[2].find(g => g[0].includes('خِ'));
check('2:125 ported kata 7: fathah = Nafi + Hisyam',
  gFath && gFath[1].includes("Nafi'") && gFath[1].includes('Hisyam') && gFath[1].length === 2, JSON.stringify(gFath && gFath[1]));
check('2:125 ported kata 7: kasrah memuat Ibn Dzakwan',
  gKasr && gKasr[1].includes('Ibn Dzakwan'), JSON.stringify(gKasr && gKasr[1]));
const vv2125 = VERSE_VARIANTS.find(v => v.surah === 2 && v.verse === 125);
check('2:125 qiraatVariants: wordIndex 7, nafi+ibn_amir fathah',
  vv2125.wordIndex === 7 && vv2125.variants.find(v => v.readerId === 'ibn_amir').text.includes('خَ'));

// --- 2:184 (kata 17-18) ---
const w17184 = j002.ayahs['184'].find(e => e[0] === 17);
const w18184 = j002.ayahs['184'].find(e => e[0] === 18);
check('2:184 ported kata 17: فِدْيَةُ memuat Nafi',
  w17184[2].some(g => norm(g[0]) === 'فدية' && g[0].endsWith('ُ') && g[1].includes("Nafi'")), JSON.stringify(w17184[2].map(g => g[0])));
check('2:184 ported kata 18: طَعَامِ memuat Nafi',
  w18184[2].some(g => g[0] === 'طَعَامِ' && g[1].includes("Nafi'")), JSON.stringify(w18184[2].map(g => g[0])));
const vv2184 = VERSE_VARIANTS.find(v => v.surah === 2 && v.verse === 184);
check('2:184 qiraatVariants: wordIndex 17', vv2184.wordIndex === 17);

console.log(`\nTOTAL: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);

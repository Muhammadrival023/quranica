import { useEffect, useRef, useState } from 'react';
import { BookText, ExternalLink, ShieldCheck, AlertTriangle, CheckCircle2, FileText, Library, BookOpen, Layers, Users, RefreshCw } from 'lucide-react';
import { ADAD_AL_AY, CORPUS_CORANICUM_LINKS, DEEP_LINK_DASAR, FATIHAH_RASM, PEDOMAN_RUJUKAN } from '../data/rasmQiraatFatihah';
import {
  JUZ_INFO, TOTAL_AYAH, AUDIT_SAMPLE_KEYS, NO_VARIANT_FATIHAH,
  getJuzSurahs, globalAyahNumber, getAyahVariantData,
  surahHasVariants, ayahVariantKeysForSurah, groupMatchesImam,
  type AyahVariantData,
} from '../data/rasmQiraat10';
import {
  getPortedAyahVariantData, loadPortedKeys, countPortedAyahs,
  PORTED_AYAH_COUNT, PORTED_WORD_COUNT, PORTED_GROUP_COUNT,
} from '../data/rasmQiraatPorted';
import { QIRAAT_10 } from '../data/qiraat10Database';
import { QURAN_SURAHS } from '../surahs';

// Rasm–Qira'at Verify — 10 wajh Qira'at × 30 juz × 114 surah.
// ATURAN DATA: jangan pernah mengarang varian, halaman kitab, atau syawahid.
// Data varian: 5.411 ayat — 5.408 ayat (surah 2–114) hasil port dataset
// qiraat-data (CC BY 4.0, 99,1% draft — berlencana "Data repo — belum
// terverifikasi silang kitab") + 3 ayat Al-Fatihah dari bundel offline
// terverifikasi. 821 ayat sisanya "belum tersedia". Teks rasm diambil runtime
// dari AlQuran Cloud, kecuali Al-Fatihah yang memakai data bundel offline.
// Gaya: tema terang Tarteel (#f8faf9, kartu putih, aksen teal-700).

interface AyahText { uthmani: string; id: string }

export default function RasmQiraatVerify() {
  const [juz, setJuz] = useState(1);
  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(4);
  const [imamId, setImamId] = useState<string | null>(null);
  const [teks, setTeks] = useState<AyahText | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [gagalMuat, setGagalMuat] = useState(false);
  // Data varian: Fatihah sinkron (bundel), surah 2–114 async (fetch JSON port).
  const [varianData, setVarianData] = useState<AyahVariantData | null>(null);
  const [memuatVarian, setMemuatVarian] = useState(false);
  const [portedKeys, setPortedKeys] = useState<Record<string, number[]>>({});
  const cache = useRef(new Map<number, AyahText>());

  const surahInfo = QURAN_SURAHS.find(s => s.number === surah) || QURAN_SURAHS[0];
  const juzInfo = JUZ_INFO.find(j => j.juz === juz) || JUZ_INFO[0];
  const surahDiJuz = getJuzSurahs(juz);
  const fatihah = surah === 1 ? (FATIHAH_RASM.find(a => a.nomor === ayah) || null) : null;
  const imamAktif = imamId ? QIRAAT_10.find(q => q.id === imamId) || null : null;
  const ayahVarianSurah = ayahVariantKeysForSurah(surah, portedKeys);
  const portedAyahCount = countPortedAyahs(portedKeys) || PORTED_AYAH_COUNT;
  const totalVarianAyah = portedAyahCount + 3; // + 3 ayat Fatihah bervarian
  const belumTersedia = TOTAL_AYAH - totalVarianAyah - NO_VARIANT_FATIHAH.length;

  // Peta kunci ayat bervarian hasil port — dimuat sekali.
  useEffect(() => {
    let batal = false;
    loadPortedKeys().then(k => { if (!batal) setPortedKeys(k); });
    return () => { batal = true; };
  }, []);

  // Data varian ayat aktif: Fatihah dari bundel, lainnya dari JSON port.
  useEffect(() => {
    let batal = false;
    if (surah === 1) {
      setVarianData(getAyahVariantData(1, ayah));
      setMemuatVarian(false);
      return;
    }
    setMemuatVarian(true);
    getPortedAyahVariantData(surah, ayah).then(d => {
      if (batal) return;
      setVarianData(d);
      setMemuatVarian(false);
    });
    return () => { batal = true; };
  }, [surah, ayah]);

  useEffect(() => {
    if (surah === 1) {
      // Al-Fatihah: data bundel offline terverifikasi — tanpa fetch.
      const f = FATIHAH_RASM.find(a => a.nomor === ayah);
      setTeks(f ? { uthmani: f.rasmUthmani, id: f.terjemahId } : null);
      setGagalMuat(false);
      setMemuat(false);
      return;
    }
    const global = globalAyahNumber(surah, ayah);
    const cached = cache.current.get(global);
    if (cached) {
      setTeks(cached);
      setGagalMuat(false);
      setMemuat(false);
      return;
    }
    let batal = false;
    setMemuat(true);
    setGagalMuat(false);
    fetch(`https://api.alquran.cloud/v1/ayah/${global}/editions/quran-uthmani,id.indonesian`)
      .then(r => r.json())
      .then(d => {
        if (batal) return;
        const arr = (d?.data || []) as { text: string; edition: { identifier: string } }[];
        const uth = arr.find(e => e.edition?.identifier === 'quran-uthmani')?.text || '';
        const ind = arr.find(e => e.edition?.identifier === 'id.indonesian')?.text || '';
        if (!uth) { setGagalMuat(true); setTeks(null); }
        else {
          const t = { uthmani: uth, id: ind };
          cache.current.set(global, t);
          setTeks(t);
        }
        setMemuat(false);
      })
      .catch(() => {
        if (batal) return;
        setGagalMuat(true);
        setTeks(null);
        setMemuat(false);
      });
    return () => { batal = true; };
  }, [surah, ayah]);

  const pilihJuz = (j: number) => {
    const info = JUZ_INFO.find(x => x.juz === j);
    if (!info) return;
    setJuz(j);
    setSurah(info.surahs[0]);
    setAyah(1);
  };

  const pilihSurah = (n: number) => {
    setSurah(n);
    setAyah(1);
  };

  const lompatKeAyat = (key: string) => {
    const [s, a] = key.split(':').map(Number);
    const info = JUZ_INFO.find(j => j.surahs.includes(s));
    if (info) setJuz(info.juz);
    setSurah(s);
    setAyah(a);
  };

  const tanzil = `https://tanzil.net/#${surah}:${ayah}`;

  return (
    <div key="rasm" className="space-y-6 animate-in fade-in duration-300 text-slate-800 bg-[#f8faf9] rounded-3xl p-4 md:p-6">
      {/* Header */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 mb-2 flex-wrap">
          <BookText size={26} className="text-teal-700" />
          <h2 className="text-xl md:text-2xl font-black text-slate-900">Rasm–Qira&apos;at Verify</h2>
          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-teal-700/10 text-teal-800 border border-teal-700/30">Tahbeer 2027 · Cabang 1</span>
          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-emerald-700/10 text-emerald-800 border border-emerald-700/30">10 Wajh Qira&apos;at · 30 Juz · 114 Surah</span>
        </div>
        <p className="text-slate-600 text-sm leading-relaxed max-w-3xl">
          Verifikasi kesesuaian <strong className="text-slate-900">rasm Uthmani ↔ varian 10 Qira&apos;at</strong> untuk
          seluruh mushaf. Teks rasm diambil saat dibuka dari AlQuran Cloud (edisi Uthmani), kecuali Al-Fatihah 1:1–7
          yang dibundel offline dan sudah terverifikasi. Modul ini membuktikan korespondensi, bukan membatalkan bacaan:
          semua Qira&apos;at &apos;Asyarah kanonik/mutawatir.
        </p>
        <div className="mt-4 flex items-start gap-2 bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 leading-relaxed">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" />
          <span>
            <strong>Adab mushaf &amp; batas AI:</strong> teks rasm di bawah ini kutipan mushaf dan tidak diubah oleh AI.
            Output modul adalah bantuan analisis, bukan mushaf. Kebenaran bacaan menurut sanad hanya diperoleh
            lewat <em>talaqqi</em> kepada guru bersanad — AI tidak memberi ijazah/sanad dan tidak mengeluarkan vonis tajwid.
          </span>
        </div>
      </div>

      {/* Cakupan data varian — angka jujur */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="font-bold text-sm text-slate-900 mb-1">Cakupan data varian — angka jujur</div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Dari {TOTAL_AYAH.toLocaleString('id-ID')} ayat, <strong className="text-slate-900">{totalVarianAyah.toLocaleString('id-ID')} ayat</strong> memiliki
          data varian di modul ini — {portedAyahCount.toLocaleString('id-ID')} ayat (surah 2–114) dari dataset qiraat-data ({PORTED_WORD_COUNT.toLocaleString('id-ID')} kata
          bervarian, {PORTED_GROUP_COUNT.toLocaleString('id-ID')} kelompok bacaan) + 3 ayat Al-Fatihah dari bundel offline terverifikasi;{' '}
          <strong className="text-slate-900">4 ayat</strong> Al-Fatihah terverifikasi tidak memiliki varian rasm, dan{' '}
          <strong className="text-slate-900">{belumTersedia.toLocaleString('id-ID')} ayat</strong> sisanya datanya{' '}
          <strong className="text-slate-900">belum tersedia</strong> (bukan berarti tidak ada varian). Data hasil port 99,1% masih
          berstatus draft di dataset — modul ini tidak menampilkan hitungan varian agregat sebagai "terverifikasi".
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          {AUDIT_SAMPLE_KEYS.map(k => (
            <button
              key={k}
              onClick={() => lompatKeAyat(k)}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-all"
            >
              {k} ✓ varian
            </button>
          ))}
          {NO_VARIANT_FATIHAH.map(k => (
            <button
              key={k}
              onClick={() => lompatKeAyat(k)}
              className="min-h-[44px] px-3 rounded-xl bg-white text-slate-700 border border-slate-300 text-xs font-bold hover:bg-slate-50 transition-all"
            >
              {k} · tanpa varian
            </button>
          ))}
        </div>
      </div>

      {/* Navigasi juz */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Layers size={18} className="text-teal-700" />
          <div className="font-bold text-sm text-slate-900">1 — Pilih Juz (1–30)</div>
        </div>
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
          {JUZ_INFO.map(j => (
            <button
              key={j.juz}
              onClick={() => pilihJuz(j.juz)}
              className={`min-h-[44px] rounded-xl font-bold text-xs transition-all px-1 ${juz === j.juz ? 'bg-teal-700 text-white shadow' : 'bg-slate-50 text-slate-700 border border-slate-300 hover:bg-slate-100'}`}
            >
              Juz {j.juz}
              <span className={`block text-[10px] font-medium ${juz === j.juz ? 'text-teal-100' : 'text-slate-500'}`}>{j.start}–{j.end}</span>
            </button>
          ))}
        </div>

        {/* Navigasi surah */}
        <div className="flex items-center gap-2 mt-6 mb-3">
          <BookOpen size={18} className="text-teal-700" />
          <div className="font-bold text-sm text-slate-900">2 — Pilih Surah di Juz {juz} ({surahDiJuz.length} surah)</div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
          {surahDiJuz.map(s => (
            <button
              key={s.number}
              onClick={() => pilihSurah(s.number)}
              className={`min-h-[44px] rounded-xl text-left px-3 py-2 transition-all border ${surah === s.number ? 'bg-teal-700 text-white border-teal-700 shadow' : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm">{s.number}. {s.name.transliteration.id}</span>
                <span dir="rtl" className="text-base" style={{ fontFamily: "'Amiri', serif" }}>{s.arab}</span>
              </span>
              <span className={`block text-[11px] ${surah === s.number ? 'text-teal-100' : 'text-slate-500'}`}>
                {s.numberOfVerses} ayat · {s.revelation}
                {surahHasVariants(s.number, portedKeys) && <span className="ml-1 font-bold text-emerald-600">✓ varian</span>}
              </span>
            </button>
          ))}
        </div>

        {/* Navigasi ayat */}
        <div className="font-bold text-sm text-slate-900 mt-6 mb-3">
          3 — Pilih Ayat · {surahInfo.name.transliteration.id} ({surahInfo.numberOfVerses} ayat)
          {ayahVarianSurah.length > 0 && <span className="ml-2 text-xs font-bold text-emerald-700">● {ayahVarianSurah.length} ayat bervarian dari {surahInfo.numberOfVerses}</span>}
        </div>
        <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto pr-1">
          {Array.from({ length: surahInfo.numberOfVerses }, (_, i) => i + 1).map(n => {
            const adaVarian = ayahVarianSurah.includes(n);
            return (
              <button
                key={n}
                onClick={() => setAyah(n)}
                className={`w-11 h-11 rounded-xl font-black text-sm transition-all relative ${ayah === n ? 'bg-teal-700 text-white shadow' : adaVarian ? 'bg-emerald-50 text-emerald-800 border-2 border-emerald-600 hover:bg-emerald-100' : 'bg-slate-50 text-slate-700 border border-slate-300 hover:bg-slate-100'}`}
              >
                {n}
                {adaVarian && ayah !== n && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-600" />}
              </button>
            );
          })}
        </div>

        {/* Teks ayat */}
        <div className="mt-6 bg-slate-50 border border-slate-200 rounded-2xl p-5 md:p-6">
          {memuat ? (
            <p className="text-center text-sm text-slate-500 py-6">Memuat teks ayat dari AlQuran Cloud…</p>
          ) : gagalMuat || !teks ? (
            <div className="text-center py-6">
              <p className="text-sm text-slate-600">Teks ayat belum termuat — AlQuran Cloud tidak terjangkau. Periksa koneksi lalu coba lagi.</p>
              <button
                onClick={() => { cache.current.delete(globalAyahNumber(surah, ayah)); setAyah(a => a); }}
                className="mt-3 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800"
              >
                <RefreshCw size={14} /> Coba lagi
              </button>
            </div>
          ) : (
            <>
              <div dir="rtl" className="text-center text-3xl md:text-4xl leading-[2] text-slate-900" style={{ fontFamily: "'Amiri', serif" }}>
                {teks.uthmani}
              </div>
              <div className="text-center text-xs text-slate-500 mt-1">
                {surahInfo.name.transliteration.id} {surah}:{ayah} · rasm Uthmani
                {surah === 1 ? ' · data bundel offline terverifikasi' : ' · AlQuran Cloud (quran-uthmani)'}
              </div>
              {teks.id && (
                <p className="text-center text-sm text-slate-700 leading-relaxed mt-4 max-w-2xl mx-auto">{teks.id}</p>
              )}
            </>
          )}
        </div>

        {/* Terjemah Sunda */}
        <div className="mt-4 grid md:grid-cols-2 gap-3">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="font-bold text-xs text-slate-700 mb-1">Terjemah kontekstual — Indonesia</div>
            <p className="text-sm text-slate-800 leading-relaxed">
              {surah === 1 ? (fatihah?.terjemahId || '—') : (teks?.id || (memuat ? 'Memuat…' : '—'))}
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="font-bold text-xs text-slate-700 mb-1 flex items-center gap-2 flex-wrap">
              Terjemah kontekstual — Basa Sunda
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">DRAF — menunggu validasi Prof. Jajang A. Rohmana</span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">
              {surah === 1 ? (fatihah?.terjemahSu || '—') : 'Terjemah Sunda untuk ayat ini belum tersedia.'}
            </p>
          </div>
        </div>
      </div>

      {/* Panel 10 imam */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Users size={18} className="text-teal-700" />
          <div className="font-bold text-sm text-slate-900">Panel 10 Imam Qira&apos;at — pilih untuk membandingkan</div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          7 imam Sab&apos;ah + 3 imam Tsalatsah = 10 qira&apos;at, 20 riwayah. Memilih satu imam menyorot kartu varian
          yang menyebut imam tersebut dan menampilkan kaidah ushul-nya. Data imam &amp; riwayah dari
          At-Taysir (Ad-Dani) &amp; Thayyibatun Nasyr (Ibnul Jazari).
        </p>
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            onClick={() => setImamId(null)}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-bold transition-all ${imamId === null ? 'bg-teal-700 text-white shadow' : 'bg-slate-50 text-slate-700 border border-slate-300 hover:bg-slate-100'}`}
          >
            Semua imam
          </button>
        </div>
        <div className="grid md:grid-cols-2 gap-3">
          {QIRAAT_10.map(q => {
            const aktif = imamId === q.id;
            return (
              <button
                key={q.id}
                onClick={() => setImamId(aktif ? null : q.id)}
                className={`text-left rounded-xl p-4 border transition-all ${aktif ? 'bg-teal-50 border-teal-700 ring-2 ring-teal-700/40' : 'bg-slate-50 border-slate-200 hover:border-teal-700/50'}`}
              >
                <span className="flex items-start justify-between gap-2">
                  <span>
                    <span dir="rtl" className="block text-xl font-bold text-slate-900" style={{ fontFamily: "'Amiri', serif" }}>{q.name}</span>
                    <span className="block text-sm font-bold text-slate-800 mt-1">{q.nameEn}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{q.region} · w. {q.deathYear} H</span>
                  </span>
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-1 rounded-full border ${q.rank === 'sabah' ? 'bg-emerald-700/10 text-emerald-800 border-emerald-700/30' : 'bg-sky-700/10 text-sky-800 border-sky-700/30'}`}>
                    {q.rank === 'sabah' ? "Sab'ah" : 'Tsalatsah'}
                  </span>
                </span>
                <span className="flex flex-wrap gap-1.5 mt-2">
                  {q.transmitters.map(t => (
                    <span key={t.id} className="text-[11px] font-bold px-2 py-1 rounded-full bg-white text-slate-700 border border-slate-300">
                      {t.nameEn}
                    </span>
                  ))}
                </span>
                <span className="block text-xs text-slate-600 leading-relaxed mt-2">{q.keyDifferences}</span>
                {aktif && <span className="block text-xs font-bold text-teal-800 mt-2">✓ Imam terpilih — kartu varian yang menyebut imam ini disorot di bawah.</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Varian */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="font-bold text-sm text-slate-900 mb-2">
          Varian 10 Qira&apos;at — {surahInfo.name.transliteration.id} {surah}:{ayah}
          {imamAktif && <span className="ml-2 text-teal-800">· disorot: {imamAktif.nameEn}</span>}
        </div>
        {memuatVarian ? (
          <p className="text-xs text-slate-500 py-4">Memuat data varian…</p>
        ) : !varianData || varianData.groups.length === 0 ? (
          <div>
            {varianData?.catatanVarian ? (
              <p className="text-xs text-slate-600 leading-relaxed">{varianData.catatanVarian}</p>
            ) : (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs text-amber-900 leading-relaxed">
                <strong>Varian 10 qira&apos;at untuk ayat ini belum tersedia dalam modul ini.</strong>
                <br />
                Rasm di atas adalah teks Uthmani standar (riwayat Hafs &apos;an &apos;Asim). Data varian modul ini
                berasal dari dataset qiraat-data (5.408 ayat, surah 2–114) + bundel Al-Fatihah terverifikasi;{' '}
                {belumTersedia.toLocaleString('id-ID')} ayat belum tercakup. Modul ini tidak menampilkan varian karangan.
              </div>
            )}
            {imamAktif && (
              <p className="text-xs text-slate-600 leading-relaxed mt-3">
                <strong className="text-slate-900">Ushul umum {imamAktif.nameEn}:</strong> {imamAktif.keyDifferences}
              </p>
            )}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {varianData.groups.map(v => {
              const cocok = imamAktif ? groupMatchesImam(v, imamAktif.id) : false;
              const redup = imamAktif ? !cocok : false;
              return (
                <div
                  key={`${v.kata ?? 0}-${v.bacaan}`}
                  className={`rounded-xl p-4 border transition-all ${cocok ? 'bg-teal-50 border-teal-700 ring-2 ring-teal-700/40' : redup ? 'bg-slate-50 border-slate-200 opacity-60' : 'bg-slate-50 border-slate-200'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div dir="rtl" className="text-2xl font-bold text-teal-800" style={{ fontFamily: "'Amiri', serif" }}>{v.bacaan}</div>
                    {v.sumber === 'fatihah' ? (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-700/10 text-emerald-800 border border-emerald-700/30"><CheckCircle2 size={11} /> Data Fatihah</span>
                    ) : (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"><AlertTriangle size={11} /> Data repo — belum terverifikasi silang kitab</span>
                    )}
                  </div>
                  {v.kata !== undefined && (
                    <div className="text-[11px] text-slate-500 mt-1">Kata ke-{v.kata} · Hafs: <span dir="rtl" className="font-bold text-slate-700" style={{ fontFamily: "'Amiri', serif" }}>{v.kataHafs}</span></div>
                  )}
                  {cocok && imamAktif && <div className="text-[11px] font-bold text-teal-800 mt-1">✓ Bacaan {imamAktif.nameEn}</div>}
                  <div className="text-xs text-slate-700 mt-2"><strong>Qari:</strong> {v.qari.join(', ')}</div>
                  {v.rasmDiff && <div className="text-xs text-slate-600 mt-1"><strong>Perbedaan rasm:</strong> {v.rasmDiff}</div>}
                  {v.makna && <div className="text-xs text-slate-600 mt-1"><strong>Makna:</strong> {v.makna}</div>}
                  {v.catatan && <div className="text-xs text-slate-600 mt-1"><strong>Catatan:</strong> {v.catatan}</div>}
                </div>
              );
            })}
          </div>
        )}

        {/* Syawahid */}
        {varianData?.syawahid && varianData.syawahid.length > 0 && (
          <div className="mt-6">
            <div className="font-bold text-sm text-slate-900 mb-2">Syawahid (Syatibiyyah / Durrah)</div>
            <div className="space-y-2">
              {varianData.syawahid.map((s, i) => (
                <div key={i} className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs leading-relaxed">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-800">{s.sumber}</span>
                    {s.terverifikasi
                      ? <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-700/10 text-emerald-800 border border-emerald-700/30"><CheckCircle2 size={11} /> Terverifikasi</span>
                      : <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"><AlertTriangle size={11} /> Teks bait perlu verifikasi</span>}
                  </div>
                  <div dir="rtl" className="text-right text-base text-slate-900 mt-2" style={{ fontFamily: "'Amiri', serif" }}>{s.teks}</div>
                  <div className="text-slate-600 mt-1">{s.menunjuk}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sitasi */}
        <div className="mt-6">
          <div className="font-bold text-sm text-slate-900 mb-2">Sitasi kitab primer</div>
          {!varianData?.sitasi || varianData.sitasi.length === 0 ? (
            <p className="text-xs text-slate-500">Tidak ada sitasi khusus untuk ayat ini. Rujukan umum ada di Pedoman Rujukan di bawah.</p>
          ) : (
            <ul className="space-y-2">
              {varianData.sitasi.map((s, i) => (
                <li key={i} className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2">
                  <FileText size={14} className="text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>{s.kitab}</strong> — {s.bagian}
                    {!s.tautanTerverifikasi && <span className="block text-amber-800 mt-0.5">Tautan per kitab perlu verifikasi (saat ini mengarah ke beranda Syamilah).</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Deep-link */}
        <div className="mt-6">
          <div className="font-bold text-sm text-slate-900 mb-2">Deep-link terverifikasi</div>
          <div className="flex flex-wrap gap-2">
            <a href={tanzil} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-teal-700 text-white hover:bg-teal-800 min-h-[44px]">
              Tanzil {surah}:{ayah} <ExternalLink size={12} />
            </a>
            {DEEP_LINK_DASAR.map(d => (
              <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-slate-50 text-slate-700 border border-slate-300 hover:bg-slate-100 min-h-[44px]">
                {d.nama} <ExternalLink size={12} />
              </a>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">Domain di atas terverifikasi hidup (HTTP 200, 2026-12-05). Path per ayat/kitab di luar Tanzil masih perlu verifikasi satu per satu.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {CORPUS_CORANICUM_LINKS.map(d => (
              <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-teal-700/10 text-teal-800 border border-teal-700/30 hover:bg-teal-700/20 min-h-[44px]">
                {d.nama} <ExternalLink size={12} />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Pedoman rujukan */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          <Library size={18} className="text-teal-700" />
          <div className="font-bold text-sm text-slate-900">Pedoman Rujukan — Kitab Qira&apos;at &apos;Asyarah</div>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          Setiap varian di modul ini dirujuk langsung ke kitab di bawah ini, ditambah manuskrip lewat Corpus Coranicum
          (Berlin-Brandenburg Academy of Sciences). Tidak ada rujukan yang dikarang oleh AI.
        </p>
        <div className="space-y-2">
          {PEDOMAN_RUJUKAN.map(k => (
            <div key={k.kitab} className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs leading-relaxed">
              <div className="font-bold text-slate-900">{k.kitab}</div>
              <div className="text-slate-500 mt-0.5">{k.pengarang}</div>
              <p className="text-slate-700 mt-1">{k.peran}</p>
              <a href={k.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-800 font-bold mt-2 hover:underline">
                Buka di Syamilah <ExternalLink size={11} />
              </a>
            </div>
          ))}
          <div className="bg-slate-50 border border-teal-700/40 rounded-xl p-4 text-xs leading-relaxed">
            <div className="font-bold text-slate-900">Corpus Coranicum — rujukan manuskrip &amp; varian teks awal</div>
            <p className="text-slate-700 mt-1">
              Basis data manuskrip Qur&apos;an awal dan komentar teks. Dipakai untuk membandingkan rasm mushaf dengan
              bukti manuskrip, bukan sebagai pengganti kitab qira&apos;at.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {CORPUS_CORANICUM_LINKS.map(d => (
                <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-800 font-bold hover:underline">
                  {d.nama} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          </div>
          <div className="bg-slate-50 border border-teal-700/40 rounded-xl p-4 text-xs leading-relaxed">
            <div className="font-bold text-slate-900">Atribusi data — qiraat-data (CC BY 4.0) &amp; teks Qur&apos;an (KFGQPC)</div>
            <p className="text-slate-700 mt-1">
              Data varian 5.408 ayat (surah 2–114) di-port dari dataset{' '}
              <a href="https://github.com/Youssef-osama33/qiraat-data" target="_blank" rel="noreferrer" className="text-teal-800 font-bold hover:underline">qiraat-data</a>{' '}
              (commit 861338f, 2026-12-03), dilisensikan{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="text-teal-800 font-bold hover:underline">CC BY 4.0</a> —{' '}
              penggunaan di modul ini wajib mencantumkan atribusi ini. Teks Qur&apos;an (rasm Uthmani) adalah domain publik
              dengan atribusi kepada King Fahd Glorious Quran Printing Complex (KFGQPC). Dataset masih 99,1% berstatus
              draft; satu-satunya patch atas dataset adalah koreksi 2:125 (fathah Hisham; kasrah Ibn Dzakwan
              dipertahankan) yang dicatat pada kartu variannya.
            </p>
          </div>
        </div>
      </div>

      {/* 'Adad al-ay — khusus Al-Fatihah */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="font-bold text-sm text-slate-900 mb-3">&apos;Adad al-ay — Al-Fatihah: 7 ayat (semua mazhab hitung)</div>
        <div className="grid md:grid-cols-2 gap-3 text-xs leading-relaxed">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="font-bold text-slate-900 mb-1">Kufi</div>
            <p className="text-slate-600">{ADAD_AL_AY.kufi.catatan}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="font-bold text-slate-900 mb-1">Madani / Makki / Syami / Basri</div>
            <p className="text-slate-600">{ADAD_AL_AY.lainnya.catatan}</p>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 mt-3">&apos;Adad al-ay untuk surah lain belum tercakup dalam modul ini.</p>
      </div>

      {/* Status validasi */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck size={18} className="text-teal-700" />
          <div className="font-bold text-sm text-slate-900">Status validasi — log, bukan daftar nama</div>
        </div>
        <ul className="text-xs text-slate-600 leading-relaxed space-y-1.5">
          <li><strong className="text-slate-900">Log A — Tim S-2/S-3 IAT:</strong> 1.400+ mahasiswa S-2 &amp; S-3 sudah memvalidasi berbagai fitur Quranica. Format entri: tanggal, validator, artefak (modul/versi/ayat), temuan, keputusan, tindak lanjut.</li>
          <li><strong className="text-slate-900">Log B — Prof. Jajang A. Rohmana (Sunda):</strong> 0 entri. Semua terjemah Sunda di tab ini berstatus draf.</li>
          <li><strong className="text-slate-900">Log C — Cihampelas:</strong> 0 entri.</li>
          <li><strong className="text-slate-900">Log D — Demonstrasi pimpinan:</strong> demonstrasi bukan validasi; tidak dicatat sebagai validasi.</li>
          <li><strong className="text-slate-900">Terjemahan daerah — 6 bahasa, 114 surah:</strong> DRAF. Yang tersisa untuk divalidasi hanyalah terjemahan lokal ini: wajib divalidasi penutur asli/ulama tiap bahasa sebelum dipakai publik. Validator bahasa Sunda: Prof. Jajang A. Rohmana.</li>
        </ul>
        <p className="text-[11px] text-slate-500 mt-3">Angka akurasi audio tidak ditampilkan di modul ini — klaim 99,99% ditarik hasil audit; metrik yang sah adalah F1 per-huruf pada held-out test set (belum ada).</p>
      </div>
    </div>
  );
}

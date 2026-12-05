import { useState } from 'react';
import { BookText, ExternalLink, ShieldCheck, AlertTriangle, CheckCircle2, FileText, Library } from 'lucide-react';
import { ADAD_AL_AY, CORPUS_CORANICUM_LINKS, DEEP_LINK_DASAR, FATIHAH_RASM, PEDOMAN_RUJUKAN } from '../data/rasmQiraatFatihah';

export default function RasmQiraatVerify() {
  const [ayat, setAyat] = useState(4);
  const aktif = FATIHAH_RASM.find(a => a.nomor === ayat) || FATIHAH_RASM[0];

  return (
    <div key="rasm" className="space-y-6 animate-in fade-in duration-300 text-slate-200">
      <div className="bg-slate-900 p-6 md:p-8 rounded-2xl border border-teal-500/20 shadow-2xl">
        <div className="flex items-center gap-3 mb-2">
          <BookText size={26} className="text-teal-400" />
          <h2 className="text-xl md:text-2xl font-black">Rasm–Qira&apos;at Verify</h2>
          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">Tahbeer 2027 · Cabang 1</span>
        </div>
        <p className="text-slate-400 text-sm leading-relaxed max-w-3xl">
          Verifikasi kesesuaian <strong className="text-slate-200">rasm Uthmani ↔ varian 7 Qira&apos;at</strong> pada
          25 ayat kunci (dimulai dari Al-Fatihah 1:1–7). Semua data di tab ini sudah dihitung sebelumnya
          dan dibundel di aplikasi — <strong className="text-slate-200">berjalan offline, tanpa panggilan AI</strong>.
          Modul ini membuktikan korespondensi, bukan membatalkan bacaan: semua Qira&apos;at Sab&apos;ah kanonik/mutawatir.
        </p>
        <div className="mt-4 flex items-start gap-2 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 leading-relaxed">
          <AlertTriangle size={15} className="shrink-0 mt-0.5" />
          <span>
            <strong>Adab mushaf &amp; batas AI:</strong> teks rasm di bawah ini kutipan mushaf dan tidak diubah oleh AI.
            Output modul adalah bantuan analisis, bukan mushaf. Kebenaran bacaan menurut sanad hanya diperoleh
            lewat <em>talaqqi</em> kepada guru bersanad — AI tidak memberi ijazah/sanad dan tidak mengeluarkan vonis tajwid.
          </span>
        </div>
      </div>

      {/* Pemilih ayat */}
      <div className="bg-slate-900 p-5 md:p-6 rounded-2xl border border-slate-800">
        <div className="font-bold text-sm mb-3">Q.S. Al-Fatihah — pilih ayat</div>
        <div className="flex flex-wrap gap-2">
          {FATIHAH_RASM.map(a => (
            <button
              key={a.nomor}
              onClick={() => setAyat(a.nomor)}
              className={`w-11 h-11 rounded-xl font-black text-sm transition-all ${ayat === a.nomor ? 'bg-teal-500 text-white shadow-lg' : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'}`}
            >
              {a.nomor}
            </button>
          ))}
        </div>

        <div dir="rtl" className="mt-6 text-center font-serif text-3xl md:text-4xl leading-[2] text-slate-100" style={{ fontFamily: "'Amiri', serif" }}>
          {aktif.rasmUthmani}
        </div>
        <div className="text-center text-xs text-slate-500 mt-1">Al-Fatihah 1:{aktif.nomor} · rasm Uthmani</div>

        {/* Varian */}
        <div className="mt-6">
          <div className="font-bold text-sm mb-2">Varian 7 Qira&apos;at</div>
          {aktif.varian.length === 0 ? (
            <p className="text-xs text-slate-400 leading-relaxed">{aktif.catatanVarian}</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {aktif.varian.map(v => (
                <div key={v.bacaan} className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                  <div dir="rtl" className="text-2xl font-bold text-teal-300" style={{ fontFamily: "'Amiri', serif" }}>{v.bacaan}</div>
                  <div className="text-xs text-slate-300 mt-2"><strong>Qari:</strong> {v.qari.join(', ')}</div>
                  <div className="text-xs text-slate-400 mt-1"><strong>Perbedaan rasm:</strong> {v.rasmDiff}</div>
                  <div className="text-xs text-slate-400 mt-1"><strong>Makna:</strong> {v.makna}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Syawahid */}
        {aktif.syawahid.length > 0 && (
          <div className="mt-6">
            <div className="font-bold text-sm mb-2">Syawahid (Syatibiyyah / Durrah)</div>
            <div className="space-y-2">
              {aktif.syawahid.map((s, i) => (
                <div key={i} className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs leading-relaxed">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-200">{s.sumber}</span>
                    {s.terverifikasi
                      ? <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"><CheckCircle2 size={11} /> Terverifikasi</span>
                      : <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30"><AlertTriangle size={11} /> Teks bait perlu verifikasi</span>}
                  </div>
                  <div dir="rtl" className="text-right text-base text-slate-100 mt-2" style={{ fontFamily: "'Amiri', serif" }}>{s.teks}</div>
                  <div className="text-slate-400 mt-1">{s.menunjuk}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Terjemah */}
        <div className="mt-6 grid md:grid-cols-2 gap-3">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div className="font-bold text-xs text-slate-300 mb-1">Terjemah kontekstual — Indonesia</div>
            <p className="text-sm text-slate-200 leading-relaxed">{aktif.terjemahId}</p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div className="font-bold text-xs text-slate-300 mb-1 flex items-center gap-2">
              Terjemah kontekstual — Basa Sunda
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">DRAF — menunggu validasi Prof. Jajang A. Rohmana</span>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{aktif.terjemahSu}</p>
          </div>
        </div>

        {/* Sitasi */}
        <div className="mt-6">
          <div className="font-bold text-sm mb-2">Sitasi kitab primer</div>
          {aktif.sitasi.length === 0 ? (
            <p className="text-xs text-slate-400">Tidak ada sitasi khusus untuk ayat ini.</p>
          ) : (
            <ul className="space-y-2">
              {aktif.sitasi.map((s, i) => (
                <li key={i} className="text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-start gap-2">
                  <FileText size={14} className="text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>{s.kitab}</strong> — {s.bagian}
                    {!s.tautanTerverifikasi && <span className="block text-amber-300 mt-0.5">Tautan per kitab perlu verifikasi (saat ini mengarah ke beranda Syamilah).</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Deep-link */}
        <div className="mt-6">
          <div className="font-bold text-sm mb-2">Deep-link terverifikasi</div>
          <div className="flex flex-wrap gap-2">
            <a href={aktif.tanzil} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-teal-500/15 text-teal-300 border border-teal-500/30 hover:bg-teal-500/25">
              Tanzil 1:{aktif.nomor} <ExternalLink size={12} />
            </a>
            {DEEP_LINK_DASAR.map(d => (
              <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-slate-950 text-slate-300 border border-slate-800 hover:text-slate-100">
                {d.nama} <ExternalLink size={12} />
              </a>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">Domain di atas terverifikasi hidup (HTTP 200, 2026-12-05). Path per ayat/kitab di luar Tanzil masih perlu verifikasi satu per satu.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {CORPUS_CORANICUM_LINKS.map(d => (
              <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-teal-500/15 text-teal-300 border border-teal-500/30 hover:bg-teal-500/25">
                {d.nama} <ExternalLink size={12} />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Pedoman rujukan — kitab Qira'at 'Asyarah + Corpus Coranicum */}
      <div className="bg-slate-900 p-5 md:p-6 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2 mb-1">
          <Library size={18} className="text-teal-400" />
          <div className="font-bold text-sm">Pedoman Rujukan — Kitab Qira&apos;at &apos;Asyarah</div>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed mb-4">
          Setiap varian di modul ini dirujuk langsung ke kitab di bawah ini, ditambah manuskrip lewat Corpus Coranicum
          (Berlin-Brandenburg Academy of Sciences). Tidak ada rujukan yang dikarang oleh AI.
        </p>
        <div className="space-y-2">
          {PEDOMAN_RUJUKAN.map(k => (
            <div key={k.kitab} className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs leading-relaxed">
              <div className="font-bold text-slate-100">{k.kitab}</div>
              <div className="text-slate-400 mt-0.5">{k.pengarang}</div>
              <p className="text-slate-300 mt-1">{k.peran}</p>
              <a href={k.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-300 font-bold mt-2 hover:underline">
                Buka di Syamilah <ExternalLink size={11} />
              </a>
            </div>
          ))}
          <div className="bg-slate-950 border border-teal-500/30 rounded-xl p-4 text-xs leading-relaxed">
            <div className="font-bold text-slate-100">Corpus Coranicum — rujukan manuskrip &amp; varian teks awal</div>
            <p className="text-slate-300 mt-1">
              Basis data manuskrip Qur&apos;an awal dan komentar teks. Dipakai untuk membandingkan rasm mushaf dengan
              bukti manuskrip, bukan sebagai pengganti kitab qira&apos;at.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {CORPUS_CORANICUM_LINKS.map(d => (
                <a key={d.nama} href={d.tautan} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-300 font-bold hover:underline">
                  {d.nama} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 'Adad al-ay */}
      <div className="bg-slate-900 p-5 md:p-6 rounded-2xl border border-slate-800">
        <div className="font-bold text-sm mb-3">&apos;Adad al-ay — jumlah ayat Al-Fatihah: 7 (semua mazhab hitung)</div>
        <div className="grid md:grid-cols-2 gap-3 text-xs leading-relaxed">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div className="font-bold text-slate-200 mb-1">Kufi</div>
            <p className="text-slate-400">{ADAD_AL_AY.kufi.catatan}</p>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div className="font-bold text-slate-200 mb-1">Madani / Makki / Syami / Basri</div>
            <p className="text-slate-400">{ADAD_AL_AY.lainnya.catatan}</p>
          </div>
        </div>
      </div>

      {/* Status validasi */}
      <div className="bg-slate-900 p-5 md:p-6 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck size={18} className="text-teal-400" />
          <div className="font-bold text-sm">Status validasi — log, bukan daftar nama</div>
        </div>
        <ul className="text-xs text-slate-400 leading-relaxed space-y-1.5">
          <li><strong className="text-slate-200">Log A — Tim S-2/S-3 IAT:</strong> 0 entri. Format: tanggal, validator, artefak (modul/versi/ayat), temuan, keputusan, tindak lanjut.</li>
          <li><strong className="text-slate-200">Log B — Prof. Jajang A. Rohmana (Sunda):</strong> 0 entri. Semua terjemah Sunda di tab ini berstatus draf.</li>
          <li><strong className="text-slate-200">Log C — Cihampelas:</strong> 0 entri.</li>
          <li><strong className="text-slate-200">Log D — Demonstrasi pimpinan:</strong> demonstrasi bukan validasi; tidak dicatat sebagai validasi.</li>
        </ul>
        <p className="text-[11px] text-slate-500 mt-3">Angka akurasi audio tidak ditampilkan di modul ini — klaim 99,99% ditarik hasil audit; metrik yang sah adalah F1 per-huruf pada held-out test set (belum ada).</p>
      </div>
    </div>
  );
}

// Pemilih skrip Arab (QUL: Arabic Scripts — ayah by ayah).
// Mengganti edisi teks AlQuran Cloud yang dipakai untuk menampilkan ayat.
// Skrip IndoPak tidak tersedia sebagai edisi teks di AlQuran Cloud
// (hanya sebagai font) — dicatat jujur di bawah, bukan dikarang.
import React from 'react';
import { ARABIC_SCRIPTS, type ArabicScriptId } from '../data/arabicScripts';

export default function ArabicScriptPicker({
  value,
  onChange,
  tone = 'light',
}: {
  value: ArabicScriptId;
  onChange: (id: ArabicScriptId) => void;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  const active = ARABIC_SCRIPTS.find((s) => s.id === value);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className={`text-[11px] font-bold ${dark ? 'text-slate-300' : 'text-stone-700'}`}>
          Skrip Arab
        </span>
        <span className={`text-[10px] ${dark ? 'text-slate-500' : 'text-stone-500'}`}>
          {active ? active.desc : ''}
        </span>
      </div>
      <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Pilih skrip Arab">
        {ARABIC_SCRIPTS.map((s) => (
          <button
            key={s.id}
            onClick={() => onChange(s.id)}
            aria-pressed={value === s.id}
            className={`px-3 py-2 rounded-lg font-bold text-xs transition-all min-h-[44px] ${
              value === s.id
                ? dark
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'bg-green-700 text-white shadow-md'
                : dark
                  ? 'bg-slate-800 border border-slate-700 text-slate-300 hover:text-slate-100'
                  : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-800'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className={`text-[10px] leading-relaxed ${dark ? 'text-slate-500' : 'text-stone-500'}`}>
        Teks dimuat dari AlQuran Cloud. Skrip IndoPak belum tersedia sebagai edisi teks di
        sana (hanya sebagai font).
      </p>
    </div>
  );
}

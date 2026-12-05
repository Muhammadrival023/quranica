// Kartu cadangan progres (QUL: Export Data / Import Data).
// Unduh progres Hijaiyah + Hafizh + Jalur Belajar sebagai JSON,
// atau pulihkan dari file cadangan. Progres tersimpan lokal —
// impor menimpa progres di perangkat ini; muat ulang halaman
// sesudah impor agar semua tampilan ikut berubah.
import React, { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadProgressBackup, importProgressBackup } from '../services/progressBackup';

export default function ProgressBackupCard() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onExport = () => {
    setError(null);
    try {
      const name = downloadProgressBackup();
      setStatus(`Cadangan diunduh: ${name}`);
    } catch {
      setError('Gagal mengunduh cadangan.');
    }
  };

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setStatus(null);
    try {
      const { restored, skipped } = await importProgressBackup(file);
      if (restored.length === 0) {
        setError('Tidak ada progres yang dipulihkan — isi file tidak dikenali.');
        return;
      }
      setStatus(
        `Dipulihkan: ${restored.join(', ')}${skipped.length > 0 ? ` · dilewati: ${skipped.join(', ')}` : ''}. Muat ulang halaman untuk melihat progresnya.`,
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'File cadangan tidak bisa dibaca.');
    }
  };

  return (
    <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-sm space-y-3">
      <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
        <Download size={16} className="text-green-700" /> Cadangan Progres (Ekspor / Impor)
      </h3>
      <p className="text-xs text-stone-600 leading-relaxed">
        Progres Belajar Ngaji, Hafizh, dan Jalur Belajar tersimpan di perangkat ini saja.
        Unduh cadangannya sebagai JSON, atau pulihkan dari file cadangan — berguna saat
        ganti perangkat atau membersihkan data browser.
      </p>
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={onExport}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-bold transition-all min-h-[44px]"
        >
          <Download size={15} /> Ekspor progres (JSON)
        </button>
        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-stone-200 text-stone-700 hover:text-stone-900 text-sm font-bold transition-all min-h-[44px]"
        >
          <Upload size={15} /> Impor dari file
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void onImportFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {status && (
        <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
          {status}
        </p>
      )}
      {error && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  );
}

// Lencana versi data (QUL: Content Versioning, versi statis).
// Menampilkan nomor versi + tanggal + isi + sumber dataset yang di-port,
// supaya pengguna tahu seberapa segar data yang ia lihat.
import React from 'react';
import { DATA_VERSIONS } from '../data/dataVersions';

export default function DataVersionBadge({
  versionKey,
  tone = 'light',
}: {
  versionKey: string;
  tone?: 'light' | 'dark';
}) {
  const v = DATA_VERSIONS[versionKey];
  if (!v) return null;
  return (
    <p
      className={`text-[10px] leading-relaxed ${
        tone === 'dark' ? 'text-slate-500' : 'text-stone-500'
      }`}
    >
      📦 {v.label} · v{v.version} · diperbarui {v.updated} · {v.entries} · Sumber:{' '}
      {v.source}
    </p>
  );
}

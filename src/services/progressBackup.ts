// Ekspor / impor progres (QUL: Export Data / Import Data).
// Progres belajar Quranica tersimpan lokal (localStorage, per perangkat).
// Modul ini mengunduh ketiganya sebagai satu file JSON, dan memulihkannya
// kembali dari file — tanpa server, tanpa akun.
export const PROGRESS_BACKUP_KEYS = {
  hijaiyah: 'quranica_hijaiyah_progress',
  hafizh: 'quranica_hafizh_progress',
  learningPath: 'quranica_learning_path',
} as const;

export type BackupKeyId = keyof typeof PROGRESS_BACKUP_KEYS;

export const BACKUP_KEY_LABELS: Record<BackupKeyId, string> = {
  hijaiyah: 'Belajar Ngaji (Hijaiyah)',
  hafizh: 'Hafizh',
  learningPath: 'Jalur Belajar',
};

export interface ProgressBackup {
  app: 'quranica';
  version: 1;
  exportedAt: string;
  data: Partial<Record<BackupKeyId, unknown>>;
}

export function buildProgressBackup(): ProgressBackup {
  const data: Partial<Record<BackupKeyId, unknown>> = {};
  (Object.keys(PROGRESS_BACKUP_KEYS) as BackupKeyId[]).forEach((id) => {
    try {
      const raw = localStorage.getItem(PROGRESS_BACKUP_KEYS[id]);
      if (raw) data[id] = JSON.parse(raw);
    } catch {
      /* abaikan kunci yang rusak */
    }
  });
  return {
    app: 'quranica',
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function downloadProgressBackup(): string {
  const backup = buildProgressBackup();
  const date = new Date().toISOString().slice(0, 10);
  const filename = `quranica-progres-${date}.json`;
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export async function importProgressBackup(
  file: File,
): Promise<{ restored: string[]; skipped: string[] }> {
  const text = await file.text();
  const parsed: unknown = JSON.parse(text);
  if (!isPlainObject(parsed) || parsed.app !== 'quranica' || !isPlainObject(parsed.data)) {
    throw new Error('File bukan cadangan progres Quranica (app harus "quranica").');
  }
  const restored: string[] = [];
  const skipped: string[] = [];
  (Object.keys(PROGRESS_BACKUP_KEYS) as BackupKeyId[]).forEach((id) => {
    const value = (parsed.data as Record<string, unknown>)[id];
    if (value === undefined) {
      skipped.push(BACKUP_KEY_LABELS[id]);
      return;
    }
    if (!isPlainObject(value)) {
      skipped.push(BACKUP_KEY_LABELS[id]);
      return;
    }
    try {
      localStorage.setItem(PROGRESS_BACKUP_KEYS[id], JSON.stringify(value));
      restored.push(BACKUP_KEY_LABELS[id]);
    } catch {
      skipped.push(BACKUP_KEY_LABELS[id]);
    }
  });
  return { restored, skipped };
}

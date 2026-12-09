/**
 * Blog Quranica — pemuat artikel berbasis file Markdown.
 *
 * Artikel tinggal di `src/blog/posts/*.md` dengan frontmatter di bagian atas.
 * HANYA artikel berstatus `published` — dan yang lolos SEMUA gerbang
 * verifikasi yang wajib untuk isinya — yang tampil di daftar publik.
 * Artikel draft / dalam peninjauan / gagal verifikasi TIDAK PERNAH terbit.
 *
 * Gerbang verifikasi (lihat `src/blog/README.md` untuk alur lengkapnya):
 *  - Selalu wajib : Isma (Editor Blog & Website) — final check, verdict BENAR.
 *  - Bila ada muatan fatwa/hukum : Reza (Tim Fatwa), verdict BENAR.
 *  - Bila ada ayat & tafsir      : Radinka (Tim QC Qur'an), verdict BENAR.
 *  - Bila ada hadis              : Ahmad DAN Indah (Tim Verifikasi & Takhrij Hadits),
 *                                  keduanya verdict BENAR.
 * Verdict yang diakui: BENAR / PERLU PERBAIKAN / SALAH.
 * PERLU PERBAIKAN dan SALAH = artikel TIDAK BOLEH terbit.
 */

export type VerificationVerdict = 'BENAR' | 'PERLU PERBAIKAN' | 'SALAH';

export interface VerificationEntry {
  reviewer: string;
  team: string;
  verdict: VerificationVerdict;
  date: string;
  note?: string;
}

export type PostStatus = 'draft' | 'review' | 'verified' | 'published';

export interface BlogPost {
  slug: string;
  title: string;
  date: string; // YYYY-MM-DD
  author: string;
  authorRole: string;
  category: string;
  excerpt: string;
  status: PostStatus;
  /** Apakah artikel memuat pembahasan fatwa / hukum. */
  containsFatwa: boolean;
  /** Apakah artikel memuat ayat Al-Qur'an dan/atau tafsir. */
  containsQuran: boolean;
  /** Apakah artikel memuat hadis. */
  containsHadith: boolean;
  verification: VerificationEntry[];
  /** Isi Markdown tanpa frontmatter. */
  body: string;
  readingMinutes: number;
}

/** Nama pemeriksa yang diakui untuk tiap gerbang verifikasi. */
const REQUIRED_REVIEWERS: Record<string, string[]> = {
  editor: ['Isma'],
  fatwa: ['Reza'],
  quran: ['Radinka'],
  hadith: ['Ahmad', 'Indah'],
};

/**
 * Periksa apakah sebuah artikel lolos SEMUA gerbang verifikasi yang wajib.
 * Mengembalikan daftar alasan bila ada yang belum lolos (kosong = lolos).
 */
export function verificationBlockers(post: BlogPost): string[] {
  const blockers: string[] = [];
  const passed = new Map<string, VerificationVerdict>();
  for (const entry of post.verification) {
    // Bila satu pemeriksa memberi lebih dari satu verdict, yang terakhir berlaku.
    passed.set(entry.reviewer, entry.verdict);
  }
  const checkGate = (label: string, reviewers: string[]) => {
    for (const reviewer of reviewers) {
      const verdict = passed.get(reviewer);
      if (verdict !== 'BENAR') {
        blockers.push(
          `${label}: ${reviewer} belum memberi verdict BENAR (saat ini: ${verdict ?? 'belum ada verdict'}).`,
        );
      }
    }
  };

  checkGate('Editor (final check)', REQUIRED_REVIEWERS.editor);
  if (post.containsFatwa) checkGate('Tim Fatwa', REQUIRED_REVIEWERS.fatwa);
  if (post.containsQuran) checkGate('Tim QC Qur\u2019an', REQUIRED_REVIEWERS.quran);
  if (post.containsHadith) checkGate('Tim Verifikasi & Takhrij Hadits', REQUIRED_REVIEWERS.hadith);
  return blockers;
}

/** Parse blok frontmatter `--- ... ---` di awal file Markdown. */
function parseFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: raw };
  const [, fm, body] = match;
  const data: Record<string, unknown> = {};
  let currentListKey: string | null = null;
  let currentItem: Record<string, string> | null = null;

  const flushItem = () => {
    if (currentListKey && currentItem) {
      const list = data[currentListKey] as Record<string, string>[];
      list.push(currentItem);
    }
    currentItem = null;
  };

  for (const line of fm.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const listItem = line.match(/^\s*-\s+(.*)$/);
    if (listItem && currentListKey) {
      flushItem();
      currentItem = {};
      const rest = listItem[1];
      const kv = rest.match(/^([\w-]+):\s*(.*)$/);
      if (kv) currentItem[kv[1]] = kv[2].trim().replace(/^['"]|['"]$/g, '');
      continue;
    }
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) {
      flushItem();
      const key = kv[1];
      const value = kv[2].trim();
      if (value === '') {
        // Awal sebuah list (mis. `verification:`).
        currentListKey = key;
        data[key] = [];
      } else {
        currentListKey = null;
        data[key] = value.replace(/^['"]|['"]$/g, '');
      }
      continue;
    }
    const cont = line.match(/^\s+([\w-]+):\s*(.*)$/);
    if (cont && currentItem) {
      currentItem[cont[1]] = cont[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  flushItem();
  return { data, body: body.trim() };
}

function toBool(value: unknown): boolean {
  return value === true || value === 'true' || value === 'ya' || value === 'yes';
}

function parsePost(path: string, raw: string): BlogPost | null {
  const { data, body } = parseFrontmatter(raw);
  const filename = path.split('/').pop() ?? '';
  const fallbackSlug = filename.replace(/\.md$/i, '');
  const title = typeof data.title === 'string' ? data.title : '';
  if (!title) {
    console.warn(`[blog] Lewati ${path}: frontmatter 'title' wajib diisi.`);
    return null;
  }
  const wordCount = body.split(/\s+/).filter(Boolean).length;
  const verificationRaw = Array.isArray(data.verification)
    ? (data.verification as Record<string, string>[])
    : [];
  const verification: VerificationEntry[] = verificationRaw
    .filter((entry) => entry.reviewer && entry.verdict)
    .map((entry) => ({
      reviewer: entry.reviewer,
      team: entry.team ?? '',
      verdict: entry.verdict as VerificationVerdict,
      date: entry.date ?? '',
      note: entry.note,
    }));

  return {
    slug: typeof data.slug === 'string' && data.slug ? data.slug : fallbackSlug,
    title,
    date: typeof data.date === 'string' ? data.date : '',
    author: typeof data.author === 'string' ? data.author : 'Tim Redaksi Quranica',
    authorRole: typeof data.authorRole === 'string' ? data.authorRole : '',
    category: typeof data.category === 'string' ? data.category : 'Artikel',
    excerpt: typeof data.excerpt === 'string' ? data.excerpt : '',
    status: (data.status as PostStatus) || 'draft',
    containsFatwa: toBool(data.containsFatwa),
    containsQuran: toBool(data.containsQuran),
    containsHadith: toBool(data.containsHadith),
    verification,
    body,
    readingMinutes: Math.max(1, Math.round(wordCount / 200)),
  };
}

// Semua file Markdown di folder posts/ otomatis terdaftar —
// menambah artikel = menambah satu file .md, tanpa ubah kode.
const postModules = import.meta.glob('./posts/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const allPosts: BlogPost[] = Object.entries(postModules)
  .map(([path, raw]) => parsePost(path, raw))
  .filter((post): post is BlogPost => post !== null);

/**
 * Daftar artikel yang BOLEH tampil ke publik:
 * status `published` DAN lolos semua gerbang verifikasi.
 * Artikel yang statusnya published tapi verifikasinya belum lengkap
 * disembunyikan dan dilaporkan ke console sebagai peringatan —
 * ini pengaman terakhir bila frontmatter salah diisi.
 */
export function getPublishedPosts(): BlogPost[] {
  const published: BlogPost[] = [];
  for (const post of allPosts) {
    if (post.status !== 'published') continue;
    const blockers = verificationBlockers(post);
    if (blockers.length > 0) {
      console.warn(
        `[blog] Artikel "${post.slug}" berstatus published tapi DITAHAN (belum lolos verifikasi):`,
        blockers,
      );
      continue;
    }
    published.push(post);
  }
  return published.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function getPostBySlug(slug: string): BlogPost | undefined {
  return getPublishedPosts().find((post) => post.slug === slug);
}

export function getCategories(): string[] {
  const categories = new Set(getPublishedPosts().map((post) => post.category));
  return [...categories].sort((a, b) => a.localeCompare(b, 'id'));
}

export function formatPostDate(date: string): string {
  if (!date) return '';
  const parsed = new Date(`${date}T00:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

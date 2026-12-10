import React, { useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  Download,
  Newspaper,
  PenLine,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  formatPostDate,
  getCategories,
  getPostBySlug,
  getPublishedPosts,
  type BlogPost,
} from './posts';

interface BlogViewProps {
  selectedSlug: string | null;
  onSelectSlug: (slug: string | null) => void;
}

/** Tipografi artikel — mengikuti gaya Quranica (gelap, emerald, mudah dibaca). */
const markdownComponents = {
  h2: ({ children }: { children?: React.ReactNode }) => (
    <h2 className="text-2xl font-bold text-white mt-10 mb-4 leading-snug">{children}</h2>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <h3 className="text-xl font-bold text-emerald-300 mt-8 mb-3 leading-snug">{children}</h3>
  ),
  p: ({ children }: { children?: React.ReactNode }) => (
    <p className="text-slate-300 leading-[1.9] mb-5 text-[16px]">{children}</p>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <ul className="list-disc list-outside ml-6 mb-5 space-y-2 text-slate-300 leading-relaxed text-[16px] marker:text-emerald-400">
      {children}
    </ul>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <ol className="list-decimal list-outside ml-6 mb-5 space-y-2 text-slate-300 leading-relaxed text-[16px] marker:text-emerald-400 marker:font-bold">
      {children}
    </ol>
  ),
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <blockquote className="border-r-4 border-emerald-500 bg-emerald-950/40 rounded-l-xl px-5 py-4 my-6 text-slate-200 leading-relaxed">
      {children}
    </blockquote>
  ),
  a: ({ children, href }: { children?: React.ReactNode; href?: string }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-emerald-400 hover:text-emerald-300 underline underline-offset-4 decoration-emerald-500/40"
    >
      {children}
    </a>
  ),
  code: ({ children }: { children?: React.ReactNode }) => (
    <code className="bg-slate-800 text-emerald-300 px-1.5 py-0.5 rounded-md text-sm font-mono">
      {children}
    </code>
  ),
  hr: () => <hr className="border-slate-800 my-8" />,
};

function VerificationBadge({ post }: { post: BlogPost }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
      title="Artikel ini sudah lolos semua gerbang verifikasi yang wajib untuk isinya."
    >
      <ShieldCheck size={13} /> Terverifikasi
    </span>
  );
}

function PostMeta({ post }: { post: BlogPost }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
      <span className="inline-flex items-center gap-1.5">
        <PenLine size={13} className="text-emerald-400" />
        {post.author}
        {post.authorRole ? <span className="text-slate-500">· {post.authorRole}</span> : null}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <CalendarDays size={13} className="text-emerald-400" />
        {formatPostDate(post.date)}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Clock3 size={13} className="text-emerald-400" />
        {post.readingMinutes} menit baca
      </span>
    </div>
  );
}

function VerificationPanel({ post }: { post: BlogPost }) {
  return (
    <div className="bg-emerald-950/40 border border-emerald-500/25 rounded-2xl p-5 mb-8 print:hidden">
      <div className="flex items-center gap-2 mb-1">
        <ShieldCheck size={18} className="text-emerald-400" />
        <h2 className="font-bold text-emerald-300 text-sm">Sudah Diverifikasi Sebelum Terbit</h2>
      </div>
      <p className="text-xs text-slate-400 leading-relaxed mb-4">
        Artikel ini terbit setelah lolos pemeriksaan berlapis tim verifikasi Quranica.
        Yang belum terverifikasi tidak diterbitkan.
      </p>
      <ul className="space-y-2">
        {post.verification.map((entry) => (
          <li
            key={`${entry.reviewer}-${entry.team}`}
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold">
              {entry.verdict}
            </span>
            <span className="font-semibold text-slate-200">{entry.reviewer}</span>
            <span className="text-slate-500 text-xs">
              · {entry.team}
              {entry.date ? ` · ${formatPostDate(entry.date)}` : ''}
            </span>
            {entry.note ? <span className="text-slate-400 text-xs w-full">{entry.note}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function BlogList({
  posts,
  onSelectSlug,
}: {
  posts: BlogPost[];
  onSelectSlug: (slug: string) => void;
}) {
  const categories = useMemo(() => getCategories(), []);
  const [activeCategory, setActiveCategory] = useState<string>('Semua');
  const [query, setQuery] = useState('');

  const filtered = posts.filter((post) => {
    const matchCategory = activeCategory === 'Semua' || post.category === activeCategory;
    const needle = query.trim().toLowerCase();
    const matchQuery =
      !needle ||
      post.title.toLowerCase().includes(needle) ||
      post.excerpt.toLowerCase().includes(needle) ||
      post.author.toLowerCase().includes(needle);
    return matchCategory && matchQuery;
  });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-gradient-to-br from-emerald-950/80 via-slate-900 to-slate-900 border border-emerald-900/50 rounded-3xl p-6 md:p-10 overflow-hidden relative">
        <div className="absolute -top-10 -right-10 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl" />
        <div className="relative">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Newspaper size={22} className="text-emerald-400" />
            </div>
            <span className="text-xs font-bold tracking-widest uppercase text-emerald-400">
              Blog Quranica
            </span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-white leading-tight mb-3">
            Tulisan yang Tenang,
            <br />
            <span className="text-emerald-400">Insyaallah Terpercaya.</span>
          </h1>
          <p className="text-slate-400 leading-relaxed max-w-2xl text-[15px]">
            Artikel Tafsir Al-Qur&apos;an dan kajian ke-Al-Qur&apos;an-an dari tim redaksi
            Quranica. Setiap artikel disunting editor dan diverifikasi berlapis
            sebelum terbit — ayat dan tafsir, hadis, dan hukum diperiksa oleh timnya
            masing-masing.
          </p>
        </div>
      </div>

      {/* Pencarian & filter kategori */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari artikel, penulis, atau topik…"
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-200 placeholder:text-slate-500 outline-none focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {['Semua', ...categories].map((category) => (
            <button
              key={category}
              onClick={() => setActiveCategory(category)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeCategory === category
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </div>

      {/* Daftar artikel */}
      {filtered.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center">
          <BookOpen size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="font-bold text-slate-300">Belum ada artikel yang cocok.</p>
          <p className="text-sm text-slate-500 mt-1">
            Coba kata kunci atau kategori lain — atau kembali lagi nanti, insyaallah
            artikel baru sedang disiapkan tim redaksi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((post) => (
            <article
              key={post.slug}
              onClick={() => onSelectSlug(post.slug)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectSlug(post.slug);
                }
              }}
              className="group bg-slate-900 border border-slate-800 rounded-2xl p-6 cursor-pointer hover:border-emerald-500/50 transition-all flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-bold">
                  {post.category}
                </span>
                <VerificationBadge post={post} />
              </div>
              <h2 className="text-xl font-bold text-white leading-snug mb-2 group-hover:text-emerald-300 transition-colors">
                {post.title}
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-5 flex-1">
                {post.excerpt}
              </p>
              <div className="pt-4 border-t border-slate-800/80">
                <PostMeta post={post} />
                <span className="inline-flex items-center gap-1.5 mt-3 text-xs font-bold text-emerald-400 group-hover:translate-x-1 transition-transform">
                  Baca Artikel <ArrowRight size={13} />
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function BlogArticle({
  post,
  onBack,
  onSelectSlug,
}: {
  post: BlogPost;
  onBack: () => void;
  onSelectSlug: (slug: string) => void;
}) {
  /** Unduh PDF (Opsi A): cetak artikel lewat dialog browser.
      Judul dokumen diatur sementara ke judul artikel supaya nama file
      PDF yang tersimpan bermakna, lalu dikembalikan setelah cetak. */
  const handleDownloadPdf = () => {
    const previousTitle = document.title;
    document.title = `${post.title} — Blog Quranica`;
    const restoreTitle = () => {
      document.title = previousTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
  };

  const related = getPublishedPosts()
    .filter((item) => item.slug !== post.slug)
    .slice(0, 3);

  return (
    <div className="max-w-3xl mx-auto">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-emerald-300 transition-colors mb-6 cursor-pointer print:hidden"
      >
        <ArrowLeft size={16} /> Kembali ke Daftar Blog
      </button>

      <header className="mb-8">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-bold">
            {post.category}
          </span>
          <VerificationBadge post={post} />
        </div>
        <h1 className="text-3xl md:text-4xl font-extrabold text-white leading-tight mb-4">
          {post.title}
        </h1>
        <PostMeta post={post} />
        <div className="mt-5 print:hidden">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="q-btn q-btn-primary q-btn-sm"
          >
            <Download size={16} /> Unduh PDF
          </button>
          <p className="text-xs text-slate-500 mt-2">
            PDF disimpan lewat dialog cetak browser — pilih &quot;Save as PDF&quot;.
          </p>
        </div>
      </header>

      <VerificationPanel post={post} />

      <div className="bg-slate-900/60 border border-slate-800/70 rounded-3xl p-6 md:p-10">
        <Markdown components={markdownComponents}>{post.body}</Markdown>
      </div>

      <footer className="mt-8 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex items-start gap-4">
        <div className="w-11 h-11 shrink-0 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
          <PenLine size={20} className="text-emerald-400" />
        </div>
        <div>
          <p className="font-bold text-slate-200 text-sm">{post.author}</p>
          {post.authorRole ? (
            <p className="text-xs text-slate-500">{post.authorRole}</p>
          ) : null}
          <p className="text-xs text-slate-400 leading-relaxed mt-1.5">
            Artikel ini ditulis tim redaksi Quranica dan terbit setelah melewati
            penyuntingan serta verifikasi berlapis. Bila menemukan kekeliruan,
            silakan sampaikan agar bisa segera diperbaiki — kebenaran lebih utama
            daripada gengsi.
          </p>
        </div>
      </footer>

      {related.length > 0 && (
        <section className="mt-10 print:hidden">
          <h2 className="font-bold text-white text-lg mb-4">Baca Juga</h2>
          <div className="space-y-3">
            {related.map((item) => (
              <button
                key={item.slug}
                onClick={() => onSelectSlug(item.slug)}
                className="w-full text-left bg-slate-900 border border-slate-800 rounded-2xl p-4 hover:border-emerald-500/50 transition-all cursor-pointer"
              >
                <span className="text-[11px] font-bold text-emerald-400">{item.category}</span>
                <span className="block font-bold text-slate-100 leading-snug mt-0.5">
                  {item.title}
                </span>
                <span className="block text-xs text-slate-500 mt-1">
                  {formatPostDate(item.date)} · {item.readingMinutes} menit baca
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function BlogView({ selectedSlug, onSelectSlug }: BlogViewProps) {
  const posts = useMemo(() => getPublishedPosts(), []);
  const selected = selectedSlug ? getPostBySlug(selectedSlug) : undefined;

  if (selected) {
    return (
      <BlogArticle
        post={selected}
        onBack={() => onSelectSlug(null)}
        onSelectSlug={onSelectSlug}
      />
    );
  }

  return <BlogList posts={posts} onSelectSlug={onSelectSlug} />;
}

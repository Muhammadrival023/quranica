# Blog Quranica — Panduan Penulis & Editor

Blog Quranica adalah bagian dari website Quranica (React + Vite + TypeScript).
Artikel disimpan sebagai **file Markdown di repo** — bukan di database —
supaya setiap artikel punya jejak revisi (git) dan proses verifikasinya
terlihat jelas sebelum terbit.

Lokasi artikel: `src/blog/posts/*.md`
Kode pemuat & gerbang verifikasi: `src/blog/posts.ts`
Tampilan daftar & detail: `src/blog/BlogView.tsx`

## Peran

| Peran | Orang | Tugas |
|---|---|---|
| Jurnalis & Penulis Artikel | **Ridwan** | Menulis draft artikel (file `.md` baru, `status: draft`). |
| Editor Blog & Website | **Isma** | Menyunting draft, memeriksa akhir (final check), dan yang mengizinkan terbit. |
| Tim Fatwa | **Reza** | Memeriksa artikel yang memuat fatwa / pembahasan hukum. |
| Tim QC Qur'an | **Radinka** | Memeriksa artikel yang memuat ayat Al-Qur'an dan/atau tafsir. |
| Tim Verifikasi & Takhrij Hadits | **Ahmad + Indah** | Memeriksa SEMUA hadis yang dikutip (matan verbatim, sanad, takhrij, derajat). Keduanya harus memeriksa. |

## Alur publish (wajib diikuti)

```
1. DRAFT        Ridwan menulis file baru di src/blog/posts/<slug>.md
                dengan status: draft.
2. SUNTING      Isma menyunting bahasa, struktur, dan judul.
                status: review.
3. VERIFIKASI   Tim verifikasi memeriksa SESUAI ISI artikel:
                  - Ada muatan fatwa/hukum  → Reza
                  - Ada ayat & tafsir       → Radinka
                  - Ada hadis               → Ahmad DAN Indah
                Setiap pemeriksa menulis verdict di frontmatter:
                  BENAR / PERLU PERBAIKAN / SALAH
                - PERLU PERBAIKAN → kembali ke Ridwan untuk diperbaiki,
                  lalu diperiksa ulang.
                - SALAH → artikel TIDAK BOLEH terbit (perbaiki total
                  atau batalkan).
4. FINAL CHECK  Isma memeriksa akhir seluruh artikel dan memberi
                verdict BENAR di frontmatter.
5. TERBIT       Isma mengubah status menjadi published.
                (Hanya Isma yang mengubah status ke published.)
                Deploy ulang website → artikel tampil di Blog.
```

**Aturan yang tidak bisa ditawar:**

- Artikel **hanya terbit** setelah Isma + semua tim verifikasi yang relevan
  memberi verdict **BENAR**.
- Yang tidak terverifikasi **TIDAK BOLEH terbit** — artikel berstatus
  `published` tapi verifikasinya belum lengkap **disembunyikan otomatis**
  oleh kode (`getPublishedPosts()` di `posts.ts`) dan dilaporkan sebagai
  peringatan. Ini pengaman terakhir bila frontmatter salah diisi.
- Jangan mengarang isi artikel Tafsir, ayat, hadis, atau hukum. Setiap
  kutipan harus bisa dilacak sumbernya (kitab, nomor hadis, surah:ayat).

## Cara menulis artikel baru

1. Buat file baru: `src/blog/posts/<slug>.md`
   (slug = huruf kecil, tanpa spasi, pisahkan dengan `-`, contoh:
   `tafsir-al-fatihah-ayat-1.md`).
2. Salin template frontmatter di bawah ini dan isi semua kolomnya.
3. Tulis isi artikel dalam Markdown bahasa Indonesia. Kutipan ayat
   ditulis lengkap dengan nomor surah:ayat; kutipan hadis ditulis
   verbatim beserta perawi dan kitabnya.

```markdown
---
title: "Judul Artikel"
slug: judul-artikel
date: 2026-12-09
author: Ridwan
authorRole: Jurnalis & Penulis Artikel
category: Tafsir
excerpt: "Satu-dua kalimat ringkasan yang muncul di kartu daftar blog."
status: draft
containsFatwa: false
containsQuran: true
containsHadith: false
verification:
  - reviewer: Isma
    team: Editor Blog & Website
    verdict: BENAR
    date: 2026-12-09
    note: "Final check: ..."
  - reviewer: Radinka
    team: Tim QC Qur'an
    verdict: BENAR
    date: 2026-12-09
    note: "Ayat dan tafsir sudah sesuai ..."
---

Isi artikel di sini...
```

### Kolom frontmatter

| Kolom | Wajib | Keterangan |
|---|---|---|
| `title` | Ya | Judul artikel. |
| `slug` | Ya | Pengenal URL artikel (`#/blog/<slug>`). |
| `date` | Ya | Tanggal tulis, format `YYYY-MM-DD`. |
| `author` / `authorRole` | Ya | Penulis (biasanya Ridwan). |
| `category` | Ya | Kategori, mis. `Tafsir`, `Ulumul Qur'an`, `ADHD & Belajar`, `Pengantar`. |
| `excerpt` | Ya | Ringkasan 1–2 kalimat untuk kartu daftar. |
| `status` | Ya | `draft` → `review` → `verified` → `published`. Hanya `published` yang tampil. |
| `containsFatwa` | Ya | `true` bila ada pembahasan fatwa/hukum → wajib diperiksa Reza. |
| `containsQuran` | Ya | `true` bila ada ayat/tafsir → wajib diperiksa Radinka. |
| `containsHadith` | Ya | `true` bila ada hadis → wajib diperiksa Ahmad DAN Indah. |
| `verification` | Ya (saat terbit) | Daftar verdict tiap pemeriksa. Verdict: `BENAR`, `PERLU PERBAIKAN`, `SALAH`. |

### Status

- `draft` — baru ditulis Ridwan, belum disunting.
- `review` — sedang disunting Isma / diperiksa tim verifikasi.
- `verified` — semua verdict BENAR, menunggu Isma mengubah ke `published`.
- `published` — tampil di Blog. Jangan diubah ke `published` sebelum
  semua verdict BENAR.

## Cara kerja teknis (untuk tim IT)

- `import.meta.glob('./posts/*.md', { query: '?raw', ... })` di `posts.ts`
  otomatis mendaftarkan semua file `.md` di folder `posts/` — menambah
  artikel tidak perlu mengubah kode apa pun.
- `getPublishedPosts()` memfilter hanya `status: published` + lolos semua
  gerbang verifikasi, lalu mengurutkan dari yang terbaru.
- Artikel bisa dibuka langsung lewat hash URL: `#/blog` (daftar) dan
  `#/blog/<slug>` (detail artikel). Vercel rewrite sudah mengarahkan semua
  path ke `index.html`, jadi tautan ini tetap bekerja setelah deploy.
- Build: `npm run build` (wajib hijau sebelum deploy).
- Deploy: mengikuti konfigurasi Vercel yang sudah ada (`vercel.json`,
  `npm run build`).

## Artikel awal

Saat fitur ini dibangun (9 Des 2026), daftar blog berisi **satu artikel
pengantar** — `selamat-datang-di-blog-quranica.md` — yang hanya berisi fakta
kantor (bukan tafsir), supaya blog langsung bisa dibuka dan alurnya bisa
diuji Ridwan dan Isma. Artikel tafsir berikutnya ditulis Ridwan mengikuti
alur di atas.

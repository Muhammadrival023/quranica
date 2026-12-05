---
name: Quranica AI
mode: persuade            # persuade (landing) · consumer (app tabs) · operate (admin/research)
description: Asisten pembelajaran Qur'an & kajian Turats untuk santri, mahasiswa, pengajar, dan muslim umum segala usia — terasa hangat, ilmiah, dan hidup.
# figma-suite:generated tokens
colors:
  ink: "#020617"
  panel: "#0f172a"
  panel-2: "#1e293b"
  line: "#1e293b"
  line-accent: "#064e3b"
  text: "#f8fafc"
  text-2: "#e2e8f0"
  muted: "#94a3b8"
  accent: "#10b981"
  accent-bright: "#34d399"
  accent-deep: "#059669"
  gold: "#fbbf24"
  gold-deep: "#d97706"
  teal: "#2dd4bf"
  rose: "#fb7185"
typography:
  display: { fontFamily: "system-ui, sans-serif", fontSize: 60, fontWeight: 800, lineHeight: 1.15 }
  h1: { fontFamily: "system-ui, sans-serif", fontSize: 48, fontWeight: 800, lineHeight: 1.18 }
  h2: { fontFamily: "system-ui, sans-serif", fontSize: 36, fontWeight: 800, lineHeight: 1.2 }
  h3: { fontFamily: "system-ui, sans-serif", fontSize: 24, fontWeight: 700, lineHeight: 1.3 }
  body: { fontFamily: "system-ui, sans-serif", fontSize: 16, fontWeight: 400, lineHeight: 1.6 }
  small: { fontFamily: "system-ui, sans-serif", fontSize: 13, fontWeight: 400, lineHeight: 1.5 }
  micro: { fontFamily: "system-ui, sans-serif", fontSize: 11, fontWeight: 700, lineHeight: 1.4 }
  arabic: { fontFamily: "Amiri, 'Traditional Arabic', serif", fontSize: 32, fontWeight: 700, lineHeight: 2.2 }
rounded:
  sm: 8
  md: 12
  lg: 16
  xl: 24
  full: 9999
spacing:
  base: 4
  section: 96
  card: 32
  gap: 16
# /figma-suite:generated
components:
  button:
    use: Satu aksi utama per seksi; label kata kerja + objek.
    variants: [primary, gold, ghost, small]
    icon: leading
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
  card:
    use: Satu unit yang dibuka, dipindah, atau ditindaklanjuti pengguna.
    variants: [default, interactive]
    icon: none
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
  chip:
    use: Pintasan navigasi cepat dan filter; bukan status.
    variants: [default, active]
    icon: leading
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text-2}"
  section-badge:
    use: Satu pil konteks di atas judul seksi; menamai tema seksi, bukan kicker kosong.
    variants: [emerald, amber, rose, indigo]
    icon: leading
    backgroundColor: "{colors.panel}"
    textColor: "{colors.accent-bright}"
  nav-tab:
    use: Tab navigasi desktop; ikon + label terlihat; posisi aktif ditandai garis bawah.
    variants: [default, active]
    icon: leading
    backgroundColor: "{colors.ink}"
    textColor: "{colors.accent-bright}"
  bottom-bar:
    use: Navigasi utama di layar sentuh; ikon + label; item aktif ditandai dot dan permukaan.
    variants: [default, active]
    icon: leading
    backgroundColor: "{colors.ink}"
    textColor: "{colors.muted}"
---

## Overview
Quranica AI adalah aplikasi web pembelajaran Al-Qur'an dan riset Turats: tanya tafsir berbasis RAG, evaluasi tajwid suara, Mushaf 30 juz, hafalan, jalur belajar, dan ulumul Qur'an. Pengguna: santri, mahasiswa Ushuluddin, pengajar ngaji, dan muslim umum — dari remaja sampai orang tua. Mode landing `persuade`; tab aplikasi `consumer`; riset/admin `operate`. Kepribadian: **hangat, ilmiah, hidup** — zamrud dan emas di atas tinta gelap, dengan motif arabesque yang hemat.

## Colors
Aksen utama zamrud `#10b981` (hijau Islami, sudah menjadi identitas merek) untuk aksi primer, seleksi, dan tautan. Aksen kedua emas `#fbbf24` untuk momen artistik: kata kunci hero, tier premium, dan motif arabesque — dipakai hemat, tidak bersaing dengan zamrud. Netral: tinta `#020617`, panel `#0f172a`, garis `#1e293b`, teks `#f8fafc`, teks redup `#94a3b8` (lantai 4.5:1, dinaikkan dari slate-500). Aksen per fitur (teal, amber, lime, sky) hanya penanda identitas tab di navigasi, bukan aksen kedua di satu layar; violet dipakai di dalam tab Belajar (tahap Ulumul Qur'an), bukan di nav. Status tidak pernah hanya warna: selalu ada teks atau ikon.

## Typography
Satu keluarga UI (system sans) + serif Arab (Amiri, fallback serif sistem) untuk teks Qur'an. Skala: display 60, h1 48, h2 36, h3 24, body 16–18, small 13, micro 11 (lantai, tidak lebih kecil). Maksimal 4 ukuran teks per layar produk; landing boleh tambah satu display. Jarak baris body ≥1.6. Teks Arab selalu `dir="rtl"`, `lang="ar"`, leading 2.2. Judul sentence case; micro-label boleh huruf besar pendek.

## Layout
Satuan dasar 4px. Lebar konten maksimal 7xl (1280px), padding samping 16–32px. Jarak antar seksi landing 64–96px; antar kartu 24px; dalam kartu 24–32px. Grup dibentuk oleh jarak dan penjajaran dulu, garis/batas belakangan. Satu aksi primer per seksi. Maksimal 4 pilihan terlihat per titik keputusan.

## Elevation
Datar. Satu tingkat: garis batas, bukan bayangan — kecuali lapisan mengambang (modal, bottom bar) yang memakai satu bayangan lembut. Tanpa glow dekoratif, tanpa blur kaca, tanpa bayangan offset keras.

## Shapes
Radius menurut peran: tombol 16px, kartu 24px, chip 9999px, input 12px, ikon dalam kotak 12–16px. Radius bersarang = radius luar dikurangi padding.

## Components
Tombol: hierarki primer (zamrud, teks tinta), emas (tier premium, teks tinta), ghost (panel, garis netral). Label kata kerja + objek ("Buka Tanya Tafsir", "Uji Suara Anda"); ikon leading hanya bila menambah makna (tautan keluar, arah). Tinggi minimum 44px di layar sentuh, 40px varian kecil di nav. Kartu: satu unit yang ditindaklanjuti; tanpa kartu di dalam kartu — sel inspector memakai sel tanpa garis, dipisah jarak dan perubahan latar. Chip: pintasan dan filter, dengan keadaan aktif yang jelas. Badge seksi: satu pil konteks di atas judul. Bottom bar: ikon + label terlihat, item aktif ditandai dot dan permukaan, target sentuh ≥44px.

## Icons
Lucide, satu keluarga, satu bobot garis, ukuran 16/20/24. Tidak ada emoji atau glyph sebagai ikon, peluru, atau akhiran tautan. Ikon di tombol hanya bila menambah makna; di tab bar dan baris daftar, ikon + label.

## Motion
Bahasa gerak: transisi 150–250ms ease-out; hover naik 2px; tekan skala 0.98; spotlight mengikuti pointer; counter naik saat masuk viewport; pergantian tab 250ms. Satu momen gerak per layar, bukan hiasan di mana-mana. `prefers-reduced-motion` mematikan semua animasi dan smooth scroll.

## Accessibility
Target WCAG 2.2 AA: kontras teks ≥4.5:1, teks besar dan UI ≥3:1; target sentuh ≥44px; focus-visible cincin zamrud 2px dengan offset 2px; makna tidak pernah hanya warna; label terlihat (placeholder bukan label); urutan heading logis; kontrol ikon-saja punya nama aksesibel. Teks tubuh landing ≥15px; label mikro minimal 11px.

## Voice and content
Bahasa Indonesia, kalimat langsung, kata kerja + objek pada tombol. Tanpa hype ("seamless", "supercharge", "unlock"), tanpa sapaan "Selamat datang kembali!", tanpa tanda seru pada judul. Error: sebutkan apa yang gagal dan langkah berikutnya, tanpa permintaan maaf. State kosong: kenapa kosong, lalu satu aksi. Angka dan klaim memakai data produk yang nyata; tidak ada testimoni atau statistik karangan.

## Project decisions
- Warna merek zamrud + emas di atas tinta (inferred dari kode; dikonfirmasi arah pengguna 2026-12-06).
- K14 (waiver, tertulis): gradasi hanya untuk wordmark merek dan satu frasa aksen hero per layar. Semua teks lain solid; semua tombol solid. Alasan: gradasi di mana-mana adalah ciri tampilan generatif; satu gradasi bernama adalah identitas, bukan hiasan.
- C01 (override): pil badge di atas judul seksi diizinkan karena menamai tema seksi (bukan kicker kosong); tanpa badge, judul seksi tetap berdiri sendiri.
- C08 (diterapkan): semua emoji pada label tombol dan daftar dihapus; panah "→" di akhir tautan dihapus.
- L06 (diterapkan): sel inspector tajwid dibuat tanpa garis (jarak + perubahan latar).
- T01 (override): satu aksen global (zamrud) + emas sekunder; aksen per fitur hanya penanda tab.
- **Putaran kritik 2026-12-06 (skor kritik 10/24, 12 temuan, putaran perbaikan 1):** strip metrik hero dihapus (duplikat counter showcase; klaim "8.000+ Jilid" ikut hilang); pain points jadi list polos (L07 — bukan kartu karena tidak dibuka); kartu fitur dapat akses keyboard (role="button", tabIndex 0, Enter/Space, aria-label); kuis tajwid pakai kata 1:3–1:6 (inspector hero pakai 1:1–1:2); kontras diperbaiki (teks tinta di atas emerald/gold, chip filter aktif emerald-500 + tinta); logo tile jadi solid emerald; blur dihapus dari nav landing + bottom bar (blur tersisa hanya di scrim modal — lapisan melayang, diizinkan); semua `shadow-*` dihapus dari halaman landing kecuali bayangan bottom bar; aksen kartu fitur disatukan ke emerald (ubin ikon tetap warna fitur = penanda identitas tab); body copy halaman landing naik ke 15px; chip ≥44px; kalimat urgensi palsu dilunakkan ("Sebelum Kuota ... Ditutup!" → ajakan tanpa batas waktu); glyph ★ diganti ikon Star; state/import mati dihapus; urutan heading diperbaiki (tanpa loncatan h1→h3).
- **Pengecualian yang dicatat (bukan kelalaian):** L01 — hero boleh punya dua jalur konversi (Coba Gratis emerald + Paket gold) + satu sekunder (Tahsin ghost); kartu harga boleh punya CTA primer + alternatif aktivasi manual. K05/L02 — 15 fitur butuh strip tab scroll + bottom bar 10 item + grid "Semua Fitur"; batas 4–5 item tidak diterapkan ke suite ini. T01 — ubin ikon kartu fitur tetap berwarna per fitur (identitas = aksen tab); chip kata tajwid tetap berwarna berbeda karena warnanya mengkodekan hukum tajwid yang berbeda (fungsional, bukan dekorasi). F3 — angka "1.400+", "Hemat Lebih 90%", dan persentase akurasi per kata adalah klaim bisnis/demo pengguna; nilai akurasi berlabel "Simulasi" di UI; sumber atau pelabelan "contoh" masih keputusan pengguna (lihat Open decisions).
- **Yang sengaja TIDAK diubah setelah kritik:** struktur navigasi 15 tab (keputusan produk); light mode (token gelap primer; lihat Open decisions).
- **Tema belajar "Tarteel" (pengecualian, 2026-12-06, atas permintaan pengguna):** tampilan belajar — Belajar Terstruktur (`LearningPath.tsx`), Ulumul Qur'an (`UlumulQuran.tsx`), Hafizh (`HafizhPanel.tsx`), Rasm–Qira'at Verify (`RasmQiraatVerify.tsx`, aksen teal-700) — memakai bahasa visual Tarteel AI (tarteel.ai, diverifikasi dari situs live 2026-12-06: palet "subtle greens and whites", CTA gradasi hijau→teal, kartu putih lembut, banyak whitespace, teks Arab lega): panel nyaris-putih `#f8faf9`, kartu putih, tombol primer gradasi `from-emerald-600 to-teal-500` teks putih (4,6:1), aksen hijau `#15803d`/`#166534`, judul Arab besar (2xl, `dir="rtl"`) di atas judul Indonesia, grid juz 6/10 kolom + Banding Tafsir 3 kolom, teks Arab 3xl–4xl `leading-loose`. Pengecualian terhadap K14 (gradasi hanya wordmark/hero): gradasi hijau→teal diizinkan KHUSUS untuk tombol primer ketiga komponen belajar pertama, karena itu ciri merek Tarteel yang ditiru atas permintaan pengguna — tidak berlaku di luar ketiga file itu. Rasm memakai tombol primer solid teal-700 (putih di teal-700 = 5,0:1), tanpa gradasi — jadi Rasm patuh K14 penuh. Tema gelap global + landing (9a48f04) tidak berubah. Aksesibilitas: kontras teks ≥4,5:1, target sentuh ≥44px (tombol juz 44px, chip status ≥44px), `prefers-reduced-motion` dihormati.
- Motif arabesque (bintang 8, SVG garis emas, opasitas rendah) hanya di hero dan pembatas seksi — hemat, bukan pola latar di mana-mana.
- Tema gelap sebagai utama; mode terang mengikuti pola kondisional yang sudah ada, bukan sistem kedua.
- Semua keputusan di atas `inferred` sampai tim mengonfirmasi.

## Figma bindings
<!-- figma-suite:generated bindings -->
Belum ada file Figma. Token dan komponen disinkronkan dari kode (Tailwind 4, `src/index.css`).
<!-- /figma-suite:generated -->

## Reference screens
- Landing (hero + showcase interaktif) — layar emas: satu aksi primer, showcase tajwid terisi, motif arabesque hemat.
- Tab Tahsin (panel rekaman + Mode Evaluasi/Pelacak) — layar emas: keadaan direkam, dinilai, dan kosong dirancang.
- Belajar Terstruktur — layar emas: progres x/6, prasyarat lunak, tanpa hard-block; Ulumul Qur'an sebagai sub-view tahap 6 di dalamnya; gaya visual Tarteel (panel terang #f8faf9, CTA gradasi hijau→teal, judul Arab di atas judul Indonesia). Hafizh — layar emas: picker halaman Mushaf Madani, sembunyi-kata, loop audio, Uji Hafalan; gaya visual Tarteel yang sama.

## Open decisions
- Apakah klaim "1.400+ santri" di hero perlu sumber/angka yang diperbarui berkala? (Juga: "Hemat Lebih 90%", persentase akurasi per kata di demo tajwid — nilai simulasi, perlu label "contoh" atau sumber?)
- Apakah mode terang perlu sistem token penuh, atau tetap kondisional seperti sekarang? (Catatan kritik: override `.text-slate-500` → #94a3b8 hanya 2,56:1 di atas putih — teks muted mode terang gagal AA.)
- Pemetaan komponen ke Figma (component-mappings) menunggu file Figma target.

## Do's and Don'ts
- Satu aksi primer per seksi; label kata kerja + objek.
- Zamrud untuk aksi, emas hemat untuk momen artistik; tidak ada gradasi teks di luar wordmark dan satu frasa hero.
- Teks tubuh landing minimal 15px; target sentuh minimal 44px; kontras minimal 4.5:1.
- Tanpa emoji sebagai ikon; tanpa panah "→" di akhir tautan; tanpa kartu di dalam kartu.
- Tanpa glow, blur kaca, atau bayangan offset keras; elevasi hanya garis batas, kecuali lapisan mengambang.
- Setiap kontrol punya keadaan hover, focus, aktif, dan nonaktif; gerak 150–250ms dan hormati reduced-motion.
- Motif arabesque hanya di hero dan pembatas; tidak pernah sebagai latar seluruh halaman.
- Jangan tambah seksi, badge, atau statistik tanpa kebutuhan pengguna yang bernama.

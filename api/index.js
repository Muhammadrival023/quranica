const express = require("express");
const path = require("path");

const app = express();
const tafsirSpec = require("./tafsirOutputSpec.cjs"); // Sistem output Tab Tafsir (IMRAD + APA, Pedoman UIN SGD 2022)
app.use(express.json({ limit: "50mb" }));
// Satu ronde provider yang gagal tidak boleh membunuh function di tengah
// stream (koneksi tertutup tanpa event final = kartu tanpa penutup).
process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", (e && e.message) || e));

// Anggaran waktu AI: function Vercel dibatasi maxDuration 60 dtk. Seluruh
// rantai provider (jawaban awal + lanjutan >=1.000 kata) berbagi satu
// deadline 52 dtk sejak request masuk, menyisakan ruang untuk pencarian
// konteks, penulisan SSE, dan tanda tangan. Jawaban awal diberi soft-deadline
// yang menyisakan cadangan khusus lanjutan: tanpa cadangan itu jawaban awal
// yang lambat (terutama mode Maqashid dengan prompt/pencarian besar) bisa
// menghabiskan anggaran, lalu penegakan 1.000 kata dilewati diam-diam.
// Timeout stream BUKAN batas total durasi jawaban — jawaban 1.000+ kata yang
// aktif mengalir boleh berjalan sampai soft-deadline/deadline — melainkan
// batas token pertama dan jeda antar-chunk. Timeout total lama (OpenAI/GitHub
// 15 dtk, Gemini 30 dtk) memutus stream yang sedang sehat, lalu teks parsial
// dibuang oleh reset/fallback dan pengguna akhirnya hanya menerima pesan
// penahan.
const AI_REQUEST_BUDGET_MS = 14000; // batas efektif function terbukti ~15 dtk di live (18 Des 2026): stream mati tepat sesudah ensure-done sebelum final
const AI_FIRST_TOKEN_TIMEOUT_MS = 10000;
const AI_STREAM_IDLE_TIMEOUT_MS = 12000;
const AI_NONSTREAM_TIMEOUT_MS = 18000;
const AI_EXTENSION_MIN_REMAINING_MS = 3000;
const AI_EXTENSION_RESERVE_MS = 6500;
const AI_EXTENSION_MAX_ROUNDS = 5;
function aiDeadlineAt() { return Date.now() + AI_REQUEST_BUDGET_MS; }
function remainingMs(deadlineAt) {
  return Number.isFinite(deadlineAt) ? Math.max(0, deadlineAt - Date.now()) : AI_REQUEST_BUDGET_MS;
}
function partialProviderError(message, partialText, usedModel) {
  const err = new Error(message);
  err.partialText = partialText || "";
  err.usedModel = usedModel || null;
  return err;
}
function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ===== PERSISTENT DB (file-based — tahan update/deploy) =====
const fs = require("fs");
const DB_FILE = path.join(__dirname, "..", "data", "userDatabase.json");
const PREAPPROVED_FILE = path.join(__dirname, "..", "data", "preApprovedAdmins.json");
const PAYMENTS_FILE = path.join(__dirname, "..", "data", "pendingPayments.json");

// Folder data: di Vercel filesystem read-only kecuali /tmp — mkdirSync yang
// tidak dijaga di sini melempar EROFS saat cold start dan MEMBUNUH function
// (FUNCTION_INVOCATION_FAILED di semua route, termasuk /api/health).
// Di Vercel pakai /tmp (ephemeral; DB file memang tidak persisten di serverless).
const dataDir = process.env.VERCEL ? path.join("/tmp", "quranica-data") : path.join(__dirname, "..", "data");
try { if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true }); }
catch (e) { console.error("Tidak bisa menyiapkan folder data (lanjut tanpa DB file):", e.message); }

function loadJSON(file, fallback) {
  try { if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf-8")); }
  catch(e) { console.error("Gagal load " + file + ":", e.message); }
  return fallback;
}
function saveJSON(file, data) {
  try { fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8"); }
  catch(e) { console.error("Gagal save " + file + ":", e.message); }
}

let userDatabase = loadJSON(DB_FILE, [
  { uid: "bootstrapped_admin", email: "rivalgamingchannel@gmail.com", displayName: "Admin Utama", role: "Admin", tier: "Berbayar", billingCycle: "Tahunan", createdAt: new Date().toISOString(), password: process.env.ADMIN_PASSWORD || "" },
  { uid: "user_1", email: "ahmad.tafsir@gmail.com", displayName: "Ahmad Tafsir", role: "User", tier: "Reguler", createdAt: new Date().toISOString() },
  { uid: "user_2", email: "fatimah.zahra@yahoo.com", displayName: "Fatimah Az-Zahra", role: "User", tier: "Berbayar", billingCycle: "Bulanan", createdAt: new Date().toISOString() }
]);

let preApprovedSet = loadJSON(PREAPPROVED_FILE, ["rivalgamingchannel@gmail.com"]);
let preApprovedAdmins = new Set(preApprovedSet);

let pendingPayments = loadJSON(PAYMENTS_FILE, []);

// Auto-save after modifications
function saveAll() {
  saveJSON(DB_FILE, userDatabase);
  saveJSON(PREAPPROVED_FILE, [...preApprovedAdmins]);
  saveJSON(PAYMENTS_FILE, pendingPayments);
}

// ===== TELEGRAM BOT =====
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const ADMIN_IDS = (process.env.TELEGRAM_ADMIN_IDS || "").split(",").map(s => s.trim()).filter(Boolean);
function isTelegramAdmin(chatId) { return ADMIN_IDS.includes(String(chatId)); }
async function tgSend(chatId, text) {
  if (!BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" })
  });
}

// Load library data (salinan lokal = fallback bila repo PMC tidak terjangkau)
let quranicaLibrary = [];
let rujukanLibrary = [];
try {
  const data = require("../src/data/secondarySources");
  quranicaLibrary = [...data.secondarySources];
} catch(e2) {
  quranicaLibrary = [];
}
try {
  const rdata = require("../src/data/rujukanLinks");
  rujukanLibrary = [...(rdata.rujukanLinks || []), ...(rdata.portalJurnalLinks || [])];
} catch(e3) {
  rujukanLibrary = [];
}

// ===== PERPUSTAKAAN MAHASISWA CUNGKRING — PUSAT RAG =====
// Repo https://github.com/Muhammadrival023/Perpustakaan-Mahasiswa-cungkring
// adalah sumber kebenaran katalog. Server memuatnya saat cold start;
// salinan lokal di atas hanya dipakai bila repo tidak bisa dijangkau.
const PMC_RAW_BASE = process.env.PMC_LIBRARY_URL || "https://raw.githubusercontent.com/Muhammadrival023/Perpustakaan-Mahasiswa-cungkring/main/data";
let pmcSource = "local-fallback";
let pmcChunks = [];
async function loadPmcLibrary() {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const [booksRes, rujukanRes, chunksRes] = await Promise.all([
      fetch(`${PMC_RAW_BASE}/books.json`, { signal: ctrl.signal }),
      fetch(`${PMC_RAW_BASE}/rujukan.json`, { signal: ctrl.signal }),
      fetch(`${PMC_RAW_BASE}/chunks.json`, { signal: ctrl.signal }),
    ]);
    clearTimeout(t);
    if (!booksRes.ok || !rujukanRes.ok) throw new Error(`PMC HTTP ${booksRes.status}/${rujukanRes.status}`);
    const books = await booksRes.json();
    const rujukan = await rujukanRes.json();
    if (!Array.isArray(books) || !books.length) throw new Error("PMC books.json kosong");
    quranicaLibrary = books;
    rujukanLibrary = [...(rujukan.rujukanLinks || []), ...(rujukan.portalJurnalLinks || [])];
    pmcChunks = chunksRes.ok ? (await chunksRes.json()) : [];
    pmcSource = "perpustakaan-mahasiswa-cungkring";
    console.log(`[PMC] Katalog RAG dimuat dari repo: ${books.length} buku, ${rujukanLibrary.length} rujukan, ${pmcChunks.length} chunk.`);
  } catch (e) {
    console.warn("[PMC] Gagal memuat repo, pakai salinan lokal:", e.message);
  }
}
loadPmcLibrary();

// Load Meta-Ushul methodology (Rival Zamzam Elhasbi, Safwa University 2025)
let metaUshulMethodology = null;
try {
  metaUshulMethodology = require("../src/data/metaUshulMethodology.json");
} catch(e4) {
  metaUshulMethodology = null;
}

// Load Ulumul Qur'an Dauroh reference (Markaz Ad-Dirasat, Ma'had Imam Syathibi)
let ulumulQuranDauroh = null;
try {
  ulumulQuranDauroh = require("../src/data/ulumulQuranDauroh.json");
} catch(e5) {
  ulumulQuranDauroh = null;
}

// Load YouTube reference channels
let youtubeReferences = null;
try {
  youtubeReferences = require("../src/data/youtubeReferences.json");
} catch(e6) {
  youtubeReferences = null;
}

// ===== HEALTH =====
app.get("/api/health", (req, res) => res.json({ status: "ok", version: "final-text-20261218d", time: new Date().toISOString() }));
// ===== E-COURSE: BATAS 3 DEVICE PER KODE AKSES =====
// Halaman e-course (statis, domain lain) mengirim hash SHA-256 kode akses +
// sidik device acak dari localStorage peramban pembeli. Server mencatat
// device per kode di Redis (Upstash/Vercel KV REST): device ke-1..3 diterima,
// device ke-4 ditolak. Device yang sama membuka lagi tidak menambah hitungan.
//
// Penyimpanan persisten WAJIB dikonfigurasi lewat variabel lingkungan:
//   KV_REST_API_URL + KV_REST_API_TOKEN
//   (atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
// Tanpa itu endpoint menjawab 503 storage_belum_dikonfigurasi — batas device
// TIDAK ditegakkan dan tidak pura-pura ditegakkan. Firebase proyek ini hanya
// Auth; database Firestore-nya belum dibuat, jadi tidak dipakai di sini.
// Reset device oleh admin butuh ECOURSE_ADMIN_KEY (header x-admin-key).
const ECOURSE_MAX_DEVICES = 3;
function ecourseRedisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}
async function ecourseRedis(command) {
  const cfg = ecourseRedisConfig();
  const r = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) throw new Error("Redis: " + (data.error || r.status));
  return data.result;
}
function ecourseCors(req, res, next) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
}
function ecourseValidHash(v) { return typeof v === "string" && /^[a-f0-9]{64}$/.test(v); }
function ecourseValidDevice(v) { return typeof v === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(v); }
function ecourseStorageMissing(res) {
  return res.status(503).json({
    ok: false,
    error: "storage_belum_dikonfigurasi",
    message: "Pencatat perangkat belum aktif. Hubungi admin WhatsApp 083181642708.",
  });
}
// Atomik: terima bila device sudah tercatat atau slot masih ada.
const ECOURSE_DEVICE_LUA = [
  "if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then",
  "  return {1, redis.call('SCARD', KEYS[1])}",
  "end",
  "local n = redis.call('SCARD', KEYS[1])",
  "if n < tonumber(ARGV[2]) then",
  "  redis.call('SADD', KEYS[1], ARGV[1])",
  "  return {1, n + 1}",
  "end",
  "return {0, n}",
].join("\n");
app.options("/api/ecourse/device", ecourseCors);
app.post("/api/ecourse/device", ecourseCors, async (req, res) => {
  const { codeHash, deviceId } = req.body || {};
  if (!ecourseValidHash(codeHash) || !ecourseValidDevice(deviceId)) {
    return res.status(400).json({ ok: false, error: "permintaan_tidak_valid", message: "Kode akses atau perangkat tidak valid." });
  }
  if (!ecourseRedisConfig()) return ecourseStorageMissing(res);
  try {
    const result = await ecourseRedis(["EVAL", ECOURSE_DEVICE_LUA, "1", "ecourse:devices:" + codeHash, deviceId, String(ECOURSE_MAX_DEVICES)]);
    const accepted = Array.isArray(result) && Number(result[0]) === 1;
    const devices = Array.isArray(result) ? Number(result[1]) : ECOURSE_MAX_DEVICES;
    if (!accepted) {
      return res.status(403).json({
        ok: false,
        error: "batas_device",
        message: "Kode akses ini sudah dipakai di 3 perangkat. Hubungi admin WhatsApp 083181642708 bila ini perangkat Anda.",
        devices,
        maxDevices: ECOURSE_MAX_DEVICES,
      });
    }
    return res.json({ ok: true, devices, maxDevices: ECOURSE_MAX_DEVICES });
  } catch (e) {
    console.error("ecourse device:", e.message);
    return res.status(502).json({ ok: false, error: "pencatat_perangkat_gagal", message: "Pencatat perangkat sedang bermasalah. Coba lagi, atau hubungi admin WhatsApp 083181642708." });
  }
});
app.options("/api/ecourse/device/reset", ecourseCors);
app.post("/api/ecourse/device/reset", ecourseCors, async (req, res) => {
  const adminKey = process.env.ECOURSE_ADMIN_KEY || "";
  if (!adminKey) return ecourseStorageMissing(res);
  const given = String(req.get("x-admin-key") || "");
  const crypto = require("crypto");
  const a = Buffer.from(given), b = Buffer.from(adminKey);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ ok: false, error: "kunci_admin_salah", message: "Kunci admin tidak valid." });
  }
  const { codeHash } = req.body || {};
  if (!ecourseValidHash(codeHash)) {
    return res.status(400).json({ ok: false, error: "permintaan_tidak_valid", message: "Hash kode tidak valid." });
  }
  if (!ecourseRedisConfig()) return ecourseStorageMissing(res);
  try {
    await ecourseRedis(["DEL", "ecourse:devices:" + codeHash]);
    return res.json({ ok: true, message: "Daftar perangkat kode ini sudah direset." });
  } catch (e) {
    console.error("ecourse device reset:", e.message);
    return res.status(502).json({ ok: false, error: "pencatat_perangkat_gagal", message: "Reset perangkat gagal. Coba lagi." });
  }
});


app.post("/api/users/profile", (req, res) => {
  const { uid, email, displayName, tier, billingCycle, pekerjaan, phone, password } = req.body;
  if (!uid || !email) return res.status(400).json({ error: "UID dan email wajib" });
  let user = userDatabase.find(u => u.uid === uid || u.email.toLowerCase() === email.toLowerCase());
  const isAdmin = preApprovedAdmins.has(email.toLowerCase());
  if (user) {
    if (displayName) user.displayName = displayName;
    if (tier) user.tier = tier;
    if (billingCycle) user.billingCycle = billingCycle;
    if (isAdmin) user.role = "Admin";
    if (password) user.password = password;
  } else {
    user = { uid, email, displayName: displayName || email.split("@")[0], role: isAdmin ? "Admin" : "User", tier: tier || "Reguler", billingCycle: tier === "Berbayar" ? (billingCycle || "Bulanan") : null, createdAt: new Date().toISOString(), pekerjaan: pekerjaan || "", phone: phone || "", password: password || "" };
    userDatabase.push(user); saveAll();
  }
  res.json(user);
});

app.post("/api/users/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: "Email dan password wajib" });
  const user = userDatabase.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
  if (!user || (user.password && user.password !== password)) return res.status(401).json({ error: "Email atau password salah" });
  res.json(user);
});

app.get("/api/users", (req, res) => {
  const { adminUid } = req.query;
  const admin = userDatabase.find(u => u.uid === adminUid && u.role === "Admin");
  if (!admin) return res.status(403).json({ error: "Akses ditolak" });
  res.json({ users: userDatabase });
});

// ===== ADMIN: ADD ADMIN =====
app.post("/api/users/add-admin", (req, res) => {
  try {
    const { email, adminUid } = req.body;
    if (!email || !adminUid) return res.status(400).json({ error: "Email dan adminUid wajib diisi." });
    const admin = userDatabase.find(u => u.uid === adminUid && u.role === "Admin");
    if (!admin) return res.status(403).json({ error: "Akses ditolak. Anda bukan Admin." });
    const emailClean = email.trim().toLowerCase();
    preApprovedAdmins.add(emailClean); saveAll();
    const existingUser = userDatabase.find(u => u.email.toLowerCase() === emailClean);
    if (existingUser) existingUser.role = "Admin";
    res.json({ success: true, message: `Email ${emailClean} berhasil didaftarkan sebagai Admin.` });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ===== ADMIN: DELETE USER =====
app.delete("/api/users/:uid", (req, res) => {
  try {
    const { uid } = req.params;
    const { adminUid } = req.body;
    if (!adminUid) return res.status(401).json({ error: "Autentikasi admin diperlukan." });
    const admin = userDatabase.find(u => u.uid === adminUid && u.role === "Admin");
    if (!admin) return res.status(403).json({ error: "Akses ditolak." });
    if (uid === adminUid) return res.status(400).json({ error: "Tidak dapat menghapus akun sendiri." });
    const idx = userDatabase.findIndex(u => u.uid === uid);
    if (idx === -1) return res.status(404).json({ error: "User tidak ditemukan." });
    const deleted = userDatabase[idx];
    userDatabase.splice(idx, 1); saveAll();
    res.json({ success: true, message: `User ${deleted.displayName} berhasil dihapus.` });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ===== ADMIN: UPDATE TIER =====
app.post("/api/users/update-tier", (req, res) => {
  try {
    const { uid, tier, billingCycle, adminUid } = req.body;
    if (!uid || !tier) return res.status(400).json({ error: "UID dan tier wajib diisi." });
    if (tier !== "Reguler" && tier !== "Berbayar") return res.status(400).json({ error: "Tier tidak valid." });
    if (adminUid) {
      const admin = userDatabase.find(u => u.uid === adminUid && u.role === "Admin");
      if (!admin) return res.status(403).json({ error: "Akses ditolak." });
    }
    const user = userDatabase.find(u => u.uid === uid);
    if (!user) return res.status(404).json({ error: "User tidak ditemukan." });
    user.tier = tier; saveAll();
    user.billingCycle = tier === "Berbayar" ? (billingCycle || "Bulanan") : null;
    res.json({ success: true, user });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ===== ADMIN: UPDATE ROLE =====
app.post("/api/users/update-role", (req, res) => {
  try {
    const { uid, role, adminUid } = req.body;
    if (!uid || !role) return res.status(400).json({ error: "UID dan peran wajib diisi." });
    if (role !== "Admin" && role !== "User") return res.status(400).json({ error: "Peran tidak valid." });
    if (!adminUid) return res.status(401).json({ error: "Autentikasi admin diperlukan." });
    const admin = userDatabase.find(u => u.uid === adminUid && u.role === "Admin");
    if (!admin) return res.status(403).json({ error: "Akses ditolak." });
    const user = userDatabase.find(u => u.uid === uid);
    if (!user) return res.status(404).json({ error: "User tidak ditemukan." });
    if (uid === adminUid) return res.status(400).json({ error: "Tidak dapat mengubah peran sendiri." });
    user.role = role; saveAll();
    res.json({ success: true, user });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ===== PAYMENT: CREATE PENDING =====
app.post("/api/payment/create", (req, res) => {
  try {
    const { email, displayName, tier, billingCycle, amount, method } = req.body;
    if (!email || !amount) return res.status(400).json({ error: "Data tidak lengkap" });
    const payment = {
      id: `PAY-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      email: email.toLowerCase(),
      displayName: displayName || email.split("@")[0],
      tier: "Berbayar",
      billingCycle: billingCycle || "Bulanan",
      amount, method: method || "QRIS",
      confirmed: false,
      createdAt: new Date().toISOString()
    };
    pendingPayments.push(payment); saveAll();
    res.json({ ok: true, payment });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/api/payment/pending", (req, res) => {
  const unconfirmed = pendingPayments.filter(p => !p.confirmed);
  res.json({ payments: unconfirmed });
});

// ===== AI VERIFY PAYMENT PROOF =====
app.post("/api/payment/verify-proof", async (req, res) => {
  try {
    const { paymentId, imageBase64, userEmail } = req.body;
    if (!paymentId || !imageBase64) return res.status(400).json({ error: "paymentId dan imageBase64 wajib" });

    const payment = pendingPayments.find(p => p.id === paymentId);
    if (!payment) return res.status(404).json({ error: "Pembayaran tidak ditemukan" });
    if (payment.confirmed) return res.status(400).json({ error: "Pembayaran sudah dikonfirmasi" });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "Gemini API key tidak dikonfigurasi" });

    // Expected account details
    const expectedAccounts = {
      BCA: { bank: "BCA", number: "7753050282", name: "RINAL ZAMZAM ELHASBI" },
      DANA: { bank: "DANA", number: "085159552762", name: "RINAL ZAMZAM ELHASBI" },
      QRIS: { bank: "QRIS", number: "N/A", name: "Quranica AI / RINAL ZAMZAM ELHASBI" }
    };

    const expected = expectedAccounts[payment.method] || expectedAccounts.QRIS;

    const { GoogleGenAI } = require("@google/genai");
    const ai = new GoogleGenAI({ apiKey });

    const prompt = `ANALISIS BUKTI TRANSFER / PEMBAYARAN

Anda adalah AI verifikator pembayaran Quranica AI. Analisis gambar bukti transfer ini dan berikan hasil dalam JSON.

DETAIL PEMBAYARAN YANG DIHARAPKAN:
- Metode: ${payment.method}
- Jumlah: Rp ${payment.amount.toLocaleString("id-ID")}
- Tujuan: ${expected.bank} ${expected.number} a.n. ${expected.name}
- Email pengguna: ${userEmail || payment.email}

VERIFIKASI:
1. Apakah nominal transfer sesuai? (toleransi ±Rp 1.000)
2. Apakah nomor rekening/tujuan sesuai dengan ${expected.bank}: ${expected.number}?
3. Apakah bukti transfer terlihat asli (ada timestamp, nomor referensi, logo bank)?
4. Apakah ada indikasi manipulasi atau editan?

OUTPUT HANYA JSON (tanpa backtick):
{
  "valid": true/false,
  "confidence": 0-100,
  "amount_match": true/false,
  "detected_amount": "jumlah yang terdeteksi",
  "account_match": true/false,
  "detected_account": "nomor rekening yang terdeteksi",
  "timestamp_detected": "timestamp jika ada",
  "summary": "ringkasan analisis dalam Bahasa Indonesia",
  "red_flags": ["daftar masalah jika ada"]
}`;

    const imagePart = { inlineData: { mimeType: "image/jpeg", data: imageBase64 } };
    const result = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: { role: "user", parts: [{ text: prompt }, imagePart] }
    });

    let analysis;
    try {
      const raw = result.text.replace(/```json|```/g, "").trim();
      analysis = JSON.parse(raw);
    } catch (e) {
      analysis = { valid: false, confidence: 0, summary: "Gagal parsing hasil AI: " + result.text.slice(0, 200) };
    }

    // Auto-confirm if AI says valid with high confidence
    if (analysis.valid && analysis.confidence >= 70) {
      let user = userDatabase.find(u => u.email.toLowerCase() === (userEmail || payment.email).toLowerCase());
      if (!user) {
        user = {
          uid: `user_${Date.now()}`,
          email: (userEmail || payment.email).toLowerCase(),
          displayName: payment.displayName,
          role: "User",
          tier: "Berbayar",
          billingCycle: payment.billingCycle,
          createdAt: new Date().toISOString(),
          password: ""
        };
        userDatabase.push(user); saveAll();
      } else {
        user.tier = "Berbayar"; saveAll();
        user.billingCycle = payment.billingCycle;
      }
      payment.confirmed = true;
      payment.confirmedAt = new Date().toISOString();
      payment.aiVerification = analysis;
      payment.proofImage = imageBase64.slice(0, 200); // only store prefix for audit

      return res.json({
        ok: true,
        confirmed: true,
        analysis,
        user: { uid: user.uid, email: user.email, displayName: user.displayName, tier: user.tier, billingCycle: user.billingCycle }
      });
    }

    // Not confirmed
    return res.json({
      ok: true,
      confirmed: false,
      analysis,
      message: "Bukti pembayaran tidak dapat diverifikasi otomatis. Mohon periksa kembali."
    });

  } catch (err) {
    console.error("Verify proof error:", err);
    res.status(500).json({ error: err.message });
  }
});

// ===== TELEGRAM BOT WEBHOOK =====
app.post("/api/telegram-webhook", async (req, res) => {
  try {
    const body = req.body;
    const msg = body.message || (body.callback_query && body.callback_query.message);
    if (!msg) return res.status(200).json({ ok: true });
    const chatId = msg.chat?.id;
    const text = (msg.text || "").trim();
    const fromName = msg.from?.first_name || "";

    if (!chatId || !text) return res.status(200).json({ ok: true });

    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase();

    if (cmd === "/start") {
      const adminMsg = isTelegramAdmin(chatId);
      await tgSend(chatId, adminMsg
        ? `<b>Bot Konfirmasi Quranica AI</b>\n\nHalo ${fromName}!\n\n/confirm &lt;ID&gt; — Konfirmasi bayar\n/pending — Lihat pending\n/upgrade &lt;email&gt; &lt;bulanan|tahunan&gt; — Manual\n/help — Bantuan`
        : `Halo ${fromName}! Silakan lakukan pembayaran di aplikasi. Admin akan konfirmasi.`);
      return res.status(200).json({ ok: true });
    }

    if (!isTelegramAdmin(chatId)) {
      await tgSend(chatId, "⚠️ Akses ditolak.");
      return res.status(200).json({ ok: true });
    }

    if (cmd === "/pending") {
      const list = pendingPayments.filter(p => !p.confirmed);
      if (list.length === 0) {
        await tgSend(chatId, "✅ Tidak ada pembayaran pending.");
      } else {
        const txt = list.map((p, i) =>
          `${i+1}. <b>${p.displayName}</b>\n📧 ${p.email}\n💰 Rp ${p.amount.toLocaleString("id-ID")}\n🏦 ${p.method} (${p.billingCycle})\n🆔 <code>${p.id}</code>\n📅 ${new Date(p.createdAt).toLocaleString("id-ID")}`
        ).join("\n\n");
        await tgSend(chatId, `<b>📋 Pending (${list.length})</b>\n\n${txt}\n\n/confirm &lt;ID&gt; untuk konfirmasi.`);
      }
      return res.status(200).json({ ok: true });
    }

    if (cmd === "/confirm" && parts[1]) {
      const id = parts[1];
      const payment = pendingPayments.find(p => p.id === id);
      if (!payment) { await tgSend(chatId, `❌ ID <code>${id}</code> tidak ditemukan.`); }
      else if (payment.confirmed) { await tgSend(chatId, `⚠️ Sudah dikonfirmasi.`); }
      else {
        let user = userDatabase.find(u => u.email.toLowerCase() === payment.email.toLowerCase());
        if (!user) {
          user = { uid: `user_${Date.now()}`, email: payment.email, displayName: payment.displayName, role: "User", tier: "Berbayar", billingCycle: payment.billingCycle, createdAt: new Date().toISOString(), password: "" };
          userDatabase.push(user); saveAll();
        } else { user.tier = "Berbayar"; user.billingCycle = payment.billingCycle; }
        payment.confirmed = true; saveAll();
        payment.confirmedAt = new Date().toISOString();
        await tgSend(chatId, `<b>✅ Dikonfirmasi!</b>\n👤 ${payment.displayName}\n📧 ${payment.email}\n⭐ Premium (${payment.billingCycle})\n💰 Rp ${payment.amount.toLocaleString("id-ID")}`);
      }
      return res.status(200).json({ ok: true });
    }

    if (cmd === "/upgrade" && parts[1] && parts[2]) {
      const email = parts[1].toLowerCase();
      const cyc = parts[2].toLowerCase() === "tahunan" ? "Tahunan" : "Bulanan";
      let user = userDatabase.find(u => u.email.toLowerCase() === email);
      if (!user) {
        user = { uid: `user_${Date.now()}`, email, displayName: email.split("@")[0], role: "User", tier: "Berbayar", billingCycle: cyc, createdAt: new Date().toISOString(), password: "" };
        userDatabase.push(user); saveAll();
      } else { user.tier = "Berbayar"; user.billingCycle = cyc; saveAll(); }
      await tgSend(chatId, `<b>✅ Upgrade Manual</b>\n📧 ${email}\n⭐ Premium (${cyc})`);
      return res.status(200).json({ ok: true });
    }

    await tgSend(chatId, "❓ /help untuk bantuan");
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("TG webhook error:", err);
    res.status(200).json({ ok: true });
  }
});

// ===== LIBRARY =====
let pmcLoadPromise = null;
function ensurePmcLoaded() {
  // Bila cold start masih jalan / gagal sesaat, coba sekali lagi sebelum menjawab.
  if (pmcSource !== "local-fallback") return Promise.resolve();
  if (!pmcLoadPromise) pmcLoadPromise = loadPmcLibrary().finally(() => { pmcLoadPromise = null; });
  return pmcLoadPromise;
}
app.get("/api/library", async (req, res) => {
  await ensurePmcLoaded();
  const populated = quranicaLibrary.map(item => ({ ...item, externalLink: item.externalLink || "https://shamela.ws" }));
  const rujukanAsLibrary = rujukanLibrary.map(r => ({
    id: r.id,
    title: r.title,
    author: r.category,
    category: "DIR_" + r.category,
    content: r.description,
    uri: r.url,
    externalLink: r.url,
    locationDetail: `${r.category} — ${r.description}`
  }));
  res.json({ library: [...populated, ...rujukanAsLibrary], source: pmcSource });
});

app.post("/api/library/ai-search", async (req, res) => {
  const { query, employeeId, feature: requestedFeature, stream: wantStream } = req.body || {};
  // feature eksplisit menang; bila tidak ada, fitur ini adalah library.
  const employee = resolveEmployee(employeeId, resolveFeature(requestedFeature, "library"));
  const useStream = wantStream === true;
  let matchedCandidates = [];
  let matchedCandidatesSent = false;
  let send = null;
  if (useStream) {
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") res.flushHeaders();
    send = (obj) => { if (res.writableEnded) return; res.write(`data: ${JSON.stringify(obj)}\n\n`); if (typeof res.flush === "function") res.flush(); };
  }
  const sendHolding = () => {
    const holdingMessage = buildHoldingMessage(employee);
    if (useStream) {
      if (!matchedCandidatesSent) { send({ matchedCandidates, employee }); matchedCandidatesSent = true; }
      send({ holding: true, chunk: holdingMessage, employee });
      send({ done: true, employee });
      return res.end();
    }
    return res.json({ result: holdingMessage, employee, holding: true, matchedCandidates });
  };
  let streamedText = "";
  let receivedText = "";
  let tailGuard = null;
  try {
    if (!query) {
      if (useStream) { send({ error: "Query wajib" }); return res.end(); }
      return res.status(400).json({ error: "Query wajib" });
    }

    const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    let candidates = quranicaLibrary.map(item => {
      let score = 0;
      const t = item.title.toLowerCase(), c = (item.content || "").toLowerCase();
      if (t.includes(query.toLowerCase())) score += 60;
      words.forEach(w => { if (t.includes(w)) score += 20; if (c.includes(w)) score += 5; });
      return { ...item, externalLink: item.externalLink || "https://shamela.ws", score };
    }).filter(x => x.score > 0).sort((a,b) => b.score - a.score).slice(0, 20);

    // Chunk RAG dari repo PMC ikut dinilai (judul + tag + isi)
    const chunkHits = pmcChunks.map(ch => {
      let score = 0;
      const t = ch.title.toLowerCase(), c = (ch.text || "").toLowerCase();
      const tags = (ch.tags || []).join(" ").toLowerCase();
      if (t.includes(query.toLowerCase())) score += 60;
      words.forEach(w => { if (t.includes(w)) score += 20; if (tags.includes(w)) score += 15; if (c.includes(w)) score += 5; });
      return { id: ch.id, title: ch.title, author: ch.source, category: "RAG Chunk — " + ch.category, content: ch.text, uri: "https://github.com/Muhammadrival023/Perpustakaan-Mahasiswa-cungkring/blob/main/" + ch.doc, externalLink: "https://github.com/Muhammadrival023/Perpustakaan-Mahasiswa-cungkring/blob/main/" + ch.doc, score };
    }).filter(x => x.score > 0).sort((a,b) => b.score - a.score).slice(0, 5);
    candidates = [...chunkHits, ...candidates].slice(0, 20);

    if (!candidates.length) candidates = quranicaLibrary.slice(0, 15).map(c => ({ ...c, externalLink: c.externalLink || "https://shamela.ws" }));
    matchedCandidates = candidates;
    if (useStream) { send({ matchedCandidates, employee }); matchedCandidatesSent = true; }

    // Pencarian AI Perpustakaan memakai rantai provider yang sama dengan
    // fitur tanya jawab lain (OpenAI → Gemini → GitHub Models → Sumopod),
    // deadline request yang sama, dan aturan keras yang sama: teks yang
    // sudah ter-stream tidak pernah dibuang/diganti pesan penahan.
    const deadlineAt = aiDeadlineAt();
    const basePrompt = `Tugas Anda sebagai pustakawan: rekomendasikan 3-7 referensi paling relevan dari database Perpustakaan Quranica untuk query: "${query}". Jawab dalam Bahasa Indonesia. Gunakan HANYA referensi dari data berikut — jangan mengarang judul, penulis, atau link di luar data; cantumkan link eksternal langsung persis seperti di data untuk tiap rekomendasi. Untuk tiap referensi jelaskan relevansinya dengan query, isi pokoknya, siapa yang paling terbantu membacanya, dan cara memanfaatkannya; tutup dengan urutan baca yang disarankan serta catatan keterbatasan data bila ada. Data: ${JSON.stringify(candidates)}`;
    const systemInstruction = withEmployeePersona(
      "Anda adalah pustakawan Quranica yang merekomendasikan referensi hanya dari data yang diberikan pengguna; jangan mengarang judul, penulis, atau link di luar data itu.",
      employee
    );
    const messages = [{ role: "user", content: basePrompt }];
    // Tail-guard: fragmen ekor yang belum utuh ditahan; bila deadline
    // memutus stream di tengah kata/entri, fragmen itu tidak tampil.
    tailGuard = createStreamTailGuard((text) => {
      streamedText += text;
      if (useStream) send({ chunk: text });
    }, { requireClosing: true, employee });
    let attempt = 0;
    const makeGuardedChunk = (transform) => {
      const mine = ++attempt;
      return (t) => {
        if (mine !== attempt) return;
        const text = transform ? transform(t) : t;
        if (text) { receivedText += text; tailGuard.push(text); }
      };
    };
    let out;
    try {
      out = await runInitialAnswerChain({
        requestedModel: undefined,
        systemInstruction,
        slimInstruction: systemInstruction,
        messages,
        stream: useStream,
        makeOnChunk: useStream ? () => makeGuardedChunk() : null,
        deadlineAt,
      });
    } catch (e) {
      if (receivedText.trim()) {
        console.log("[Library] Provider gagal setelah teks terkirim; pertahankan teks parsial:", (e && e.message) || e);
        out = { reply: receivedText, usedModel: null, partial: true };
      } else {
        console.log("[Library] Semua provider gagal/tidak ada key, kirim pesan penahan. Terakhir:", (e && e.message) || e);
        return sendHolding();
      }
    }
    if (!out.reply || !out.reply.trim()) {
      console.log("[Library] Semua provider mengembalikan teks kosong, kirim pesan penahan.");
      return sendHolding();
    }

    // Penegakan >=1.000 kata dengan deadline yang sama; lanjutan yang gagal
    // tidak membuang jawaban awal.
    let extensionStarted = false;
    const makeExtensionOnChunk = useStream ? () => makeGuardedChunk((t) => {
      if (!extensionStarted) { extensionStarted = true; return "\n\n" + t; }
      return t;
    }) : null;
    const final = await ensureMinimumWords({
      reply: out.reply, usedModel: out.usedModel, partial: out.partial, employee, messages,
      requestedModel: undefined, systemInstruction, slimInstruction: systemInstruction,
      stream: useStream, makeExtensionOnChunk, onExtensionStart: () => tailGuard.startExtension(), deadlineAt,
      requireClosing: true,
    });

    if (useStream) {
      const finalText = final.extended ? final.reply : out.reply;
      if (!final.reply || !final.reply.trim()) return sendHolding();
      // Teks final ternormalisasi mengganti gabungan chunk di klien.
      send({ final: true, text: ensureSignedReply(final.reply, employee, !!(final.partial || endsWithDanglingFragment(finalText)), true), employee });
      send({ done: true, employee });
      return res.end();
    }
    return res.json({ result: ensureSignedReply(final.reply, employee, !!(final.partial || endsWithDanglingFragment(final.reply)), true), employee, matchedCandidates });
  } catch(e) {
    console.error("[Library] Gagal:", (e && e.message) || e);
    if (useStream && res.writableEnded) return;
    if (receivedText.trim() && tailGuard) {
      if (useStream) {
        send({ final: true, text: ensureSignedReply(receivedText, employee, true, true), employee });
        send({ done: true, employee });
        return res.end();
      }
      return res.json({ result: ensureSignedReply(receivedText, employee, true, true), employee, matchedCandidates });
    }
    return sendHolding();
  }
});
// ===== DAUROH ULUMUL QUR'AN =====
app.get("/api/dauroh", (req, res) => {
  if (!ulumulQuranDauroh) return res.status(404).json({ error: "Data dauroh belum dimuat" });
  res.json(ulumulQuranDauroh);
});

// ===== CHAT (4 mode: Tafsir | Master | Maqashid | Gen Z) =====
// Sistem output: api/tafsirOutputSpec.cjs (IMRAD + sitasi APA + Daftar Pustaka,
// kaidah Pedoman Penulisan Skripsi & Tugas Akhir Fak. Ushuluddin UIN SGD 2022).
// Model: pilihan UI (Gemini) diutamakan; bila Gemini gagal/tanpa key, fallback
// ke Sumopod deepseek dengan system prompt yang sama.
// ===== YOUTUBE LIVE SEARCH (kajian tafsir) =====
// Mencari video kajian relevan di YouTube lewat YouTube Data API v3.
// Butuh env YOUTUBE_API_KEY (API key Google Cloud dengan YouTube Data API v3
// aktif — key Gemini TIDAK bisa dipakai karena hanya untuk Generative Language API).
// Tanpa key / gagal / kuota habis -> kembalikan [] (fallback ke daftar channel statis).
const YT_SEARCH_CACHE = new Map();
// Fallback tanpa API key (cara yang sama dipakai MCP YouTube): scrape halaman
// hasil pencarian youtube.com, ambil videoRenderer dari ytInitialData.
async function searchYouTubeVideosScrape(query, maxResults = 6) {
  const q = String(query).trim().slice(0, 100);
  try {
    const res = await fetch("https://www.youtube.com/results?search_query=" + encodeURIComponent(q) + "&hl=id", {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Accept-Language": "id,en;q=0.9" },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (!m) return [];
    let data;
    try { data = JSON.parse(m[1]); } catch (e) { return []; }
    const out = [];
    const walk = (node) => {
      if (!node || out.length >= maxResults) return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (typeof node !== "object") return;
      if (node.videoRenderer) {
        const vr = node.videoRenderer;
        const id = vr.videoId;
        const title = (vr.title && vr.title.runs && vr.title.runs[0] && vr.title.runs[0].text) || (vr.title && vr.title.simpleText) || "";
        const channel = (vr.ownerText && vr.ownerText.runs && vr.ownerText.runs[0] && vr.ownerText.runs[0].text) || (vr.ownerText && vr.ownerText.simpleText) || "";
        const published = (vr.publishedTimeText && (vr.publishedTimeText.simpleText || (vr.publishedTimeText.runs && vr.publishedTimeText.runs[0] && vr.publishedTimeText.runs[0].text))) || "";
        if (id && title) out.push({ videoId: id, title, channel, channelId: "", publishedAt: published, description: "", url: "https://www.youtube.com/watch?v=" + id });
        return;
      }
      Object.values(node).forEach(walk);
    };
    walk(data);
    return out;
  } catch (e) {
    console.log("[YouTube] scrape gagal:", e && e.message ? e.message : e);
    return [];
  }
}
async function searchYouTubeVideos(query, maxResults = 6) {
  if (!query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  const cached = YT_SEARCH_CACHE.get("scrape:" + q);
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.videos;
    const videos = await searchYouTubeVideosScrape(q, maxResults);
    if (YT_SEARCH_CACHE.size > 50) YT_SEARCH_CACHE.clear();
    YT_SEARCH_CACHE.set("scrape:" + q, { at: Date.now(), videos });
    return videos;
  }
  const cachedApi = YT_SEARCH_CACHE.get(q);
  if (cachedApi && Date.now() - cachedApi.at < 10 * 60 * 1000) return cachedApi.videos;
  try {
    const url = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=relevance&maxResults=" + maxResults + "&q=" + encodeURIComponent(q) + "&key=" + encodeURIComponent(apiKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) { console.log("[YouTube] search gagal HTTP", res.status); return []; }
    const data = await res.json();
    const videos = (data.items || []).map((it) => {
      const id = it.id && it.id.videoId;
      const sn = it.snippet || {};
      if (!id) return null;
      return {
        videoId: id,
        title: sn.title || "",
        channel: sn.channelTitle || "",
        channelId: sn.channelId || "",
        publishedAt: sn.publishedAt || "",
        description: (sn.description || "").slice(0, 200),
        url: "https://www.youtube.com/watch?v=" + id,
      };
    }).filter(Boolean);
    if (YT_SEARCH_CACHE.size > 50) YT_SEARCH_CACHE.clear();
    YT_SEARCH_CACHE.set(q, { at: Date.now(), videos });
    return videos;
  } catch (e) {
    console.log("[YouTube] search gagal:", e && e.message ? e.message : e);
    return [];
  }
}

function buildYouTubeSearchCtx(videos, query) {
  if (!videos || !videos.length) return "";
  let s = "\n\n=== HASIL PENCARIAN YOUTUBE — VIDEO KAJIAN TERKAIT (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  videos.forEach((v, i) => {
    const year = (v.publishedAt || "").slice(0, 4) || "tanpa tahun";
    s += (i + 1) + ". \"" + v.title + "\" — " + v.channel + " (" + year + ") — " + v.url + (v.backupLink ? " — Arsip cadangan: " + v.backupLink : "") + "\n";
  });
  s += "RUJUKAN UTAMA: video di atas adalah rujukan bodynote UTAMA (search engine MCP YouTube). Bila relevan dengan pertanyaan, SITASI video itu di jawaban dengan format inline (Nama Channel, Tahun) dan cantumkan judul + link-nya di Daftar Pustaka dan bodynote. Video YouTube dihitung sebagai rujukan — total Daftar Pustaka tetap minimal 10.";
  return s;
}

// ===== WEB SEARCH (search engine ber-link, tanpa API key) =====
// Cara yang sama dipakai MCP web-search: scrape hasil DuckDuckGo (HTML endpoint).
// Tanpa key, tanpa browser headless — cukup fetch + parse. Gagal -> [] (aman).
const WEB_SEARCH_CACHE = new Map();
// Kata umum Bahasa Indonesia — dibuang dari query kata kunci supaya tidak
// meracuni pencarian (dipakai searchWeb + searchArchive).
const ID_STOPWORDS = new Set(["jelaskan", "dalam", "tentang", "adalah", "yang", "dengan", "untuk", "dari", "sebuah", "bagaimana", "mengapa", "apakah", "antara", "serta", "atau", "juga", "akan", "sudah", "telah", "dapat", "bisa", "seperti", "ketika", "kepada", "oleh", "pada", "kajian", "hikmah", "hukum", "menurut", "perspektif"]);
// Bila endpoint HTML diblokir (halaman tantangan bot / HTTP 202 tanpa hasil —
// sering terjadi dari IP datacenter Vercel/sandbox), fallback ke DuckDuckGo
// Lite (lite.duckduckgo.com/lite/) yang markup-nya lebih sederhana dan masih
// mengembalikan hasil dari IP yang sama. Gagal -> [] (aman).
function decodeEntities(s) {
  return s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&#x2F;/g, "/").trim();
}
function decodeDdgHref(href) {
  let h = href.replace(/&amp;/g, "&");
  const ud = h.match(/[?&]uddg=([^&]+)/);
  if (ud) { try { h = decodeURIComponent(ud[1]); } catch (e) { /* pakai href apa adanya */ } }
  if (h.startsWith("//")) h = "https:" + h;
  return h;
}
async function searchWebHtml(q, maxResults) {
  try {
    const res = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q), {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Accept-Language": "id,en;q=0.9" },
    });
    if (!res.ok) { console.log("[WebSearch] HTML gagal HTTP", res.status); return []; }
    const html = await res.text();
    return parseDdgHtml(html, maxResults);
  } catch (e) {
    console.log("[WebSearch] HTML gagal:", e && e.message ? e.message : e);
    return [];
  }
}
async function searchWebLite(q, maxResults) {
  try {
    const res = await fetch("https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q), {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Accept-Language": "id,en;q=0.9" },
    });
    if (!res.ok) { console.log("[WebSearch] Lite gagal HTTP", res.status); return []; }
    const html = await res.text();
    return parseDdgLite(html, maxResults);
  } catch (e) {
    console.log("[WebSearch] Lite gagal:", e && e.message ? e.message : e);
    return [];
  }
}
function parseDdgHtml(html, maxResults) {
  const results = [];
  const linkRe = /class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs;
  const snipRe = /class="result__snippet"[^>]*>(.*?)<\/a>/gs;
  const snippets = [];
  let sm;
  while ((sm = snipRe.exec(html)) && snippets.length < maxResults) {
    snippets.push(decodeEntities(sm[1]));
  }
  let lm, i = 0;
  while ((lm = linkRe.exec(html)) && results.length < maxResults) {
    const href = decodeDdgHref(lm[1]);
    if (!/^https?:\/\//.test(href)) continue;
    const title = decodeEntities(lm[2]);
    let domain = "";
    try { domain = new URL(href).hostname.replace(/^www\./, ""); } catch (e) { domain = ""; }
    if (!title || !domain) continue;
    results.push({ title, url: href, domain, snippet: snippets[i] || "", rank: i + 1 });
    i++;
  }
  return results;
}
function parseDdgLite(html, maxResults) {
  const results = [];
  const linkRe = /<a[^>]*href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>(.*?)<\/a>/gs;
  const snipRe = /class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gs;
  const snippets = [];
  let sm;
  while ((sm = snipRe.exec(html)) && snippets.length < maxResults) {
    snippets.push(decodeEntities(sm[1]));
  }
  let lm, i = 0;
  while ((lm = linkRe.exec(html)) && results.length < maxResults) {
    const href = decodeDdgHref(lm[1]);
    if (!/^https?:\/\//.test(href)) continue;
    const title = decodeEntities(lm[2]);
    let domain = "";
    try { domain = new URL(href).hostname.replace(/^www\./, ""); } catch (e) { domain = ""; }
    if (!title || !domain) continue;
    results.push({ title, url: href, domain, snippet: snippets[i] || "", rank: i + 1 });
    i++;
  }
  return results;
}
async function searchWeb(query, maxResults = 6) {
  if (!query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  const cached = WEB_SEARCH_CACHE.get(q);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.results;
  let results = await searchWebHtml(q, maxResults);
  if (!results.length) results = await searchWebLite(q, maxResults);
  if (!results.length) {
    // Sekali lagi dengan kata kunci saja: kadang endpoint DDG menolak
    // kalimat panjang / rate-limit IP — query pendek sering lolos.
    const keywords = q.toLowerCase().split(/\s+/).filter(w => w.length > 4 && !ID_STOPWORDS.has(w)).slice(0, 4).join(" ");
    if (keywords && keywords !== q) results = await searchWebLite(keywords, maxResults);
  }
  if (WEB_SEARCH_CACHE.size > 50) WEB_SEARCH_CACHE.clear();
  WEB_SEARCH_CACHE.set(q, { at: Date.now(), results });
  return results;
}

function buildWebSearchCtx(results, query) {
  if (!results || !results.length) return "";
  let s = "\n\n=== HASIL PENCARIAN WEB — REFERENSI KONTEMPORER BER-LINK (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  results.forEach((r, i) => {
    s += (i + 1) + ". \"" + r.title + "\" — " + r.domain + " — " + r.url + (r.backupLink ? " — Arsip cadangan: " + r.backupLink : "") + (r.snippet ? "\n   Ringkasan: " + r.snippet.slice(0, 200) : "") + "\n";
  });
  s += "RUJUKAN UTAMA: hasil di atas adalah rujukan bodynote UTAMA (search engine MCP web). Bila relevan, SITASI dengan link-nya di jawaban (format inline: Judul/Situs, Tahun bila diketahui) dan cantumkan judul + link di Daftar Pustaka dan bodynote. Hasil web ini dihitung sebagai rujukan kontemporer — total Daftar Pustaka tetap minimal 10. JANGAN mengarang link: hanya pakai URL yang tercantum di atas.";
  return s;
}

// ===== CROSS-CHECK: INTERNET ARCHIVE (tanpa key) =====
// API advancedsearch archive.org — gratis, tanpa key. Mencari kitab/buku
// teks (mediatype:texts) yang bisa jadi cross-check bodynote klasik.
// Gagal -> [] (aman). Cache 10 menit seperti searchWeb.
const ARCHIVE_SEARCH_CACHE = new Map();
async function searchArchiveOnce(q, maxResults) {
  try {
    const url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(q + " AND mediatype:texts") + "&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&rows=" + maxResults + "&output=json";
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "QuranicaAI/1.0 (cross-check)" } });
    if (!res.ok) { console.log("[Archive] gagal HTTP", res.status); return []; }
    const data = await res.json();
    const docs = (data && data.response && data.response.docs) || [];
    return docs.filter(d => d && d.identifier && d.title).map((d, i) => ({
      title: String(d.title),
      author: d.creator ? String(d.creator) : "",
      year: d.year ? String(d.year) : "",
      identifier: String(d.identifier),
      url: "https://archive.org/details/" + d.identifier,
      domain: "archive.org",
      snippet: (d.creator ? String(d.creator) : "") + (d.year ? " (" + d.year + ")" : ""),
      rank: i + 1,
      source: "internet-archive",
    }));
  } catch (e) {
    console.log("[Archive] gagal:", e && e.message ? e.message : e);
    return [];
  }
}
async function searchArchive(query, maxResults = 5) {
  if (!query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  const cached = ARCHIVE_SEARCH_CACHE.get(q);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.results;
  // Pencarian IA memakai AND antar kata — kalimat panjang hampir selalu
  // kosong. Coba bertingkat: query utuh, lalu kata kunci (tanpa kata umum
  // seperti "jelaskan"/"dalam"), lalu 2 kata, lalu 1 kata paling khas.
  const keywords = q.toLowerCase().split(/\s+/).filter(w => w.length > 4 && !ID_STOPWORDS.has(w));
  const attempts = [q];
  if (keywords.length > 1) attempts.push(keywords.slice(0, 4).join(" "));
  if (keywords.length > 2) attempts.push(keywords.slice(0, 2).join(" "));
  if (keywords.length > 0) attempts.push(keywords[0]);
  let results = [];
  for (const attempt of [...new Set(attempts)]) {
    results = await searchArchiveOnce(attempt, maxResults);
    if (results.length) break;
  }
  if (ARCHIVE_SEARCH_CACHE.size > 50) ARCHIVE_SEARCH_CACHE.clear();
  ARCHIVE_SEARCH_CACHE.set(q, { at: Date.now(), results });
  return results;
}

function buildArchiveSearchCtx(results, query) {
  if (!results || !results.length) return "";
  let s = "\n\n=== HASIL PENCARIAN INTERNET ARCHIVE — KITAB/BUKU BER-LINK (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  results.forEach((r, i) => {
    s += (i + 1) + ". \"" + r.title + "\"" + (r.author ? " — " + r.author : "") + (r.year ? " (" + r.year + ")" : "") + " — " + r.url + (r.backupLink ? " — Arsip cadangan: " + r.backupLink : "") + "\n";
  });
  s += "RUJUKAN CROSS-CHECK: hasil di atas adalah cross-check bodynote dari Internet Archive. Bila relevan, SITASI dengan link-nya (utama + cadangan bila ada) di bodynote dan Daftar Pustaka. JANGAN mengarang link: hanya pakai URL yang tercantum di atas.";
  return s;
}

// ===== CROSS-CHECK: WAQF / TURATH (gateway MCP hosted, tanpa key) =====
// Gateway federasi https://mcp.waqf.app/mcp — JSON-RPC 2.0 lewat HTTP, tanpa
// auth, tanpa handshake initialize. Wajib User-Agent khusus (Cloudflare WAF
// memblokir UA generik). Gagal -> [] (aman). Cache 10 menit.
// Katalog Turath berbahasa Arab — istilah Indonesia umum dipetakan ke Arab
// (lihat AR_TERMS di searchTurath); judul kitab Arab memberi hasil terbaik.
const WAQF_MCP_URL = "https://mcp.waqf.app/mcp";
const TURATH_SEARCH_CACHE = new Map();
async function parseMcpRpcResult(res) {
  const text = await res.text();
  const ct = res.headers.get("content-type") || "";
  let msg = null;
  if (ct.includes("text/event-stream") || text.trim().startsWith("data:")) {
    for (const line of text.split("\n")) {
      const t = line.trim();
      if (t.startsWith("data:")) {
        try { const m = JSON.parse(t.slice(5).trim()); if (m.result) msg = m.result; } catch (e) { /* abaikan baris rusak */ }
      }
    }
    if (!msg) throw new Error("MCP SSE tanpa result");
  } else {
    const parsed = JSON.parse(text);
    if (parsed.error) throw new Error("MCP JSON-RPC: " + JSON.stringify(parsed.error).slice(0, 200));
    msg = parsed.result;
  }
  return msg;
}
async function waqfCall(tool, args) {
  const res = await fetch(WAQF_MCP_URL, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream",
      "User-Agent": "QuranicaAI/1.0 (cross-check)",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args || {} } }),
  });
  if (!res.ok) throw new Error("Waqf HTTP " + res.status);
  const msg = await parseMcpRpcResult(res);
  if (!msg || msg.isError) throw new Error("Waqf tool error");
  return (msg.content || []).filter(c => c && c.type === "text").map(c => c.text || "").join("\n");
}
function parseWaqfText(text) {
  // Bentuk: "[Source: Turath Library]\n{...json...}" — ambil JSON-nya.
  if (!text) return null;
  const jsonStart = text.indexOf("{");
  if (jsonStart === -1) return null;
  try { return JSON.parse(text.slice(jsonStart)); } catch (e) { return null; }
}
function extractMarkdownLink(md) {
  // waqf_books_search menyematkan URL di citation_markdown:
  // "[Judul (file p. 3)](https://aljam3.com/ar/28694/57647/3)".
  if (!md) return "";
  const m = String(md).match(/\]\((https?:\/\/[^)\s]+)\)/);
  return m ? m[1] : "";
}
async function searchTurathOnce(searchQ, maxResults) {
  const results = [];
  const [booksText, passagesText] = await Promise.all([
    waqfCall("waqf_turath_search_books", { query: searchQ }).catch(() => ""),
    waqfCall("waqf_books_search", { query: searchQ, limit: 5 }).catch(() => ""),
  ]);
  const books = parseWaqfText(booksText);
  if (books && Array.isArray(books.books)) {
    for (const b of books.books) {
      if (results.length >= maxResults) break;
      if (!b || !b.link || !b.name) continue;
      results.push({ title: String(b.name), author: b.author_name && b.author_name !== "-" ? String(b.author_name) : "", url: String(b.link), domain: "app.turath.io", snippet: "", rank: results.length + 1, source: "turath" });
    }
  }
  const passages = parseWaqfText(passagesText);
  const list = Array.isArray(passages) ? passages : (passages && Array.isArray(passages.results) ? passages.results : (passages && Array.isArray(passages.passages) ? passages.passages : []));
  for (const p of list) {
    if (results.length >= maxResults) break;
    const url = p && (p.url || p.source_url || p.sourceUrl || p.pdf_url || p.pdfUrl || extractMarkdownLink(p.citation_markdown));
    const title = p && (p.book_title || p.bookTitle || p.title);
    if (!url || !title) continue;
    if (results.some(r => r.url === url)) continue;
    let domain = "turath.io";
    try { domain = new URL(String(url)).hostname.replace(/^www\./, ""); } catch (e) { /* pakai default */ }
    const snippet = ((p.verbatim || p.text || p.snippet || p.content || "").toString().slice(0, 200) + (p.page ? " — hal. " + p.page : "")).trim();
    results.push({ title: String(title), author: p.author ? String(p.author) : "", url: String(url), domain, snippet, rank: results.length + 1, source: "turath" });
  }
  return results;
}
async function searchTurath(query, maxResults = 5) {
  if (!query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  const cached = TURATH_SEARCH_CACHE.get(q);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.results;
  // Katalog Turath berbahasa Arab — petakan istilah Indonesia yang umum ke
  // Arab supaya pertanyaan berbahasa Indonesia tetap dapat hasil. Pencarian
  // Turath memakai AND antar kata — coba dari istilah terbanyak ke tersedikit
  // sampai ada hasil; bila tidak ada istilah yang terpetakan, pakai query
  // apa adanya (mis. sudah Arab).
  const AR_TERMS = { maqashid: "مقاصد", maqasid: "مقاصد", syariah: "الشريعة", syari: "الشريعة", tafsir: "تفسير", fiqh: "فقه", fikih: "فقه", hadits: "حديث", hadis: "حديث", puasa: "الصوم", shalat: "الصلاة", salat: "الصلاة", zakat: "الزكاة", haji: "الحج", quran: "القرآن", sunnah: "السنة", aqidah: "العقيدة", tauhid: "التوحيد", ushul: "الأصول", ekologi: "البيئة", lingkungan: "البيئة", nikah: "النكاح", waris: "الميراث", riba: "الربا", halal: "الحلال", haram: "الحرام", jihad: "الجهاد", muwafaqat: "الموافقات", asbabun: "أسباب", nuzul: "النزول", munasabah: "المناسبة", qiraat: "القراءات", tajwid: "التجويد", ahkam: "الأحكام", muamalah: "المعاملات", ibadah: "العبادة", iman: "الإيمان", akhlak: "الأخلاق", sirah: "السيرة", sejarah: "التاريخ", baqarah: "البقرة" };
  const arabicTerms = [...new Set(q.toLowerCase().split(/[^a-z\u0600-\u06FF]+/).map(w => AR_TERMS[w]).filter(Boolean))];
  const attempts = [];
  if (arabicTerms.length) {
    attempts.push(arabicTerms.join(" "));
    if (arabicTerms.length > 2) attempts.push(arabicTerms.slice(0, 2).join(" "));
    if (arabicTerms.length > 1) attempts.push(arabicTerms[0]);
  }
  attempts.push(q);
  let results = [];
  try {
    for (const searchQ of attempts) {
      results = await searchTurathOnce(searchQ, maxResults);
      if (results.length) break;
    }
  } catch (e) {
    console.log("[Turath] gagal:", e && e.message ? e.message : e);
    return [];
  }
  if (TURATH_SEARCH_CACHE.size > 50) TURATH_SEARCH_CACHE.clear();
  TURATH_SEARCH_CACHE.set(q, { at: Date.now(), results });
  return results;
}

function buildTurathSearchCtx(results, query) {
  if (!results || !results.length) return "";
  let s = "\n\n=== HASIL PENCARIAN TURATH / WAQFEYA — KITAB KLASIK BER-LINK (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  results.forEach((r, i) => {
    s += (i + 1) + ". \"" + r.title + "\"" + (r.author ? " — " + r.author : "") + " — " + r.url + (r.backupLink ? " — Arsip cadangan: " + r.backupLink : "") + (r.snippet ? "\n   Kutipan: " + r.snippet.slice(0, 200) : "") + "\n";
  });
  s += "RUJUKAN CROSS-CHECK: hasil di atas adalah cross-check bodynote dari Turath/Waqfeya (kitab klasik). Bila relevan, SITASI dengan link-nya (utama + cadangan bila ada) di bodynote dan Daftar Pustaka — judul, penulis, dan halaman (bila ada di kutipan) adalah field bodynote. JANGAN mengarang link: hanya pakai URL yang tercantum di atas.";
  return s;
}

// ===== CROSS-CHECK: GOOGLE SCHOLAR VIA HASDATA (butuh HASDATA_API_KEY) =====
// Server hosted https://mcp.hasdata.com/mcp?apis=google_scholar (Streamable HTTP
// MCP, auth header x-api-key). Tanpa key -> [] (fitur nonaktif, bukan error).
// Free tier HasData: 1.000 kredit/bulan, tanpa kartu. BELUM terverifikasi live
// (butuh key asli) — bila key salah/kuota habis, gagal bersih ke [].
async function searchScholar(query, maxResults = 5) {
  const apiKey = process.env.HASDATA_API_KEY;
  if (!apiKey || !query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  try {
    const HASDATA_MCP_URL = "https://mcp.hasdata.com/mcp?apis=google_scholar";
    const baseHeaders = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream", "x-api-key": apiKey };
    const initRes = await fetch(HASDATA_MCP_URL, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: baseHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "quranica-ai", version: "1.0" } } }),
    });
    if (!initRes.ok) { console.log("[Scholar] HasData init gagal HTTP", initRes.status); return []; }
    const sessionId = initRes.headers.get("mcp-session-id") || "";
    // Habiskan body init supaya koneksi tidak menggantung.
    try { await initRes.text(); } catch (e) { /* abaikan */ }
    const callHeaders = { ...baseHeaders };
    if (sessionId) callHeaders["mcp-session-id"] = sessionId;
    const res = await fetch(HASDATA_MCP_URL, {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: callHeaders,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "hasdata_google_scholar_scholar_getScholarSearchResults", arguments: { q, num: maxResults } } }),
    });
    if (!res.ok) { console.log("[Scholar] HasData call gagal HTTP", res.status); return []; }
    const msg = await parseMcpRpcResult(res);
    if (!msg || msg.isError) return [];
    const text = (msg.content || []).filter(c => c && c.type === "text").map(c => c.text || "").join("\n");
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
    const list = parsed && (Array.isArray(parsed.results) ? parsed.results : (Array.isArray(parsed.organic_results) ? parsed.organic_results : (Array.isArray(parsed) ? parsed : [])));
    return list.filter(r => r && (r.title || r.link)).slice(0, maxResults).map((r, i) => {
      const authors = Array.isArray(r.authors) ? r.authors.map(a => (typeof a === "string" ? a : (a && a.name) || "")).filter(Boolean).join(", ") : (typeof r.authors === "string" ? r.authors : "");
      const url = r.link || r.url || "";
      let domain = "scholar.google.com";
      try { if (url) domain = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { /* pakai default */ }
      return { title: String(r.title || ""), author: authors, year: r.year ? String(r.year) : "", url: String(url), domain, snippet: (r.snippet || r.summary || "").toString().slice(0, 200), rank: i + 1, source: "google-scholar" };
    }).filter(r => r.url && r.title);
  } catch (e) {
    console.log("[Scholar] gagal:", e && e.message ? e.message : e);
    return [];
  }
}

function buildScholarSearchCtx(results, query) {
  if (!results || !results.length) return "";
  let s = "\n\n=== HASIL PENCARIAN GOOGLE SCHOLAR — ARTIKEL ILMIAH BER-LINK (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  results.forEach((r, i) => {
    s += (i + 1) + ". \"" + r.title + "\"" + (r.author ? " — " + r.author : "") + (r.year ? " (" + r.year + ")" : "") + " — " + r.url + (r.backupLink ? " — Arsip cadangan: " + r.backupLink : "") + (r.snippet ? "\n   Ringkasan: " + r.snippet.slice(0, 200) : "") + "\n";
  });
  s += "RUJUKAN CROSS-CHECK: hasil di atas adalah cross-check bodynote dari Google Scholar. Bila relevan, SITASI dengan link-nya (utama + cadangan bila ada) di bodynote dan Daftar Pustaka. JANGAN mengarang link: hanya pakai URL yang tercantum di atas.";
  return s;
}

// ===== CROSS-CHECK: SCOPUS VIA ELSEVIER (butuh SCOPUS_API_KEY) =====
// Scopus Search API (REST, header X-ELS-APIKey). Tanpa key -> [] (fitur
// nonaktif, bukan error). Key Elsevier umumnya butuh langganan institusi.
// BELUM terverifikasi live (butuh key asli) — bila key salah, gagal bersih.
async function searchScopus(query, maxResults = 5) {
  const apiKey = process.env.SCOPUS_API_KEY;
  if (!apiKey || !query || !String(query).trim()) return [];
  const q = String(query).trim().slice(0, 100);
  try {
    const url = "https://api.elsevier.com/content/search/scopus?query=" + encodeURIComponent("TITLE-ABS-KEY(" + q + ")") + "&count=" + maxResults + "&httpAccept=application/json";
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { "X-ELS-APIKey": apiKey, "Accept": "application/json" } });
    if (!res.ok) { console.log("[Scopus] gagal HTTP", res.status); return []; }
    const data = await res.json();
    const entries = (data && data["search-results"] && data["search-results"].entry) || [];
    return entries.filter(e => e && e["dc:title"]).map((e, i) => {
      const links = Array.isArray(e.link) ? e.link : [];
      const scopusLink = links.find(l => l && l["@ref"] === "scopus") || links[0] || {};
      const doi = e["prism:doi"] || "";
      const url = (scopusLink["@href"] || (doi ? "https://doi.org/" + doi : ""));
      return {
        title: String(e["dc:title"]),
        author: e["dc:creator"] ? String(e["dc:creator"]) : "",
        year: (e["prism:coverDate"] || "").slice(0, 4),
        journal: e["prism:publicationName"] ? String(e["prism:publicationName"]) : "",
        doi: doi ? String(doi) : "",
        url: String(url),
        domain: "scopus.com",
        snippet: "",
        rank: i + 1,
        source: "scopus",
      };
    }).filter(r => r.url);
  } catch (e) {
    console.log("[Scopus] gagal:", e && e.message ? e.message : e);
    return [];
  }
}

function buildScopusSearchCtx(results, query) {
  if (!results || !results.length) return "";
  let s = "\n\n=== HASIL PENCARIAN SCOPUS — ARTIKEL TERINDEKS BER-LINK (live, topik: " + String(query).slice(0, 80) + ") ===\n";
  results.forEach((r, i) => {
    s += (i + 1) + ". \"" + r.title + "\"" + (r.author ? " — " + r.author : "") + (r.journal ? ", " + r.journal : "") + (r.year ? " (" + r.year + ")" : "") + " — " + r.url + (r.backupLink ? " — Arsip cadangan: " + r.backupLink : "") + "\n";
  });
  s += "RUJUKAN CROSS-CHECK: hasil di atas adalah cross-check bodynote dari Scopus (pengganti SJR — tidak ada MCP Scimago berlisensi). Bila relevan, SITASI dengan link-nya (utama + cadangan bila ada) di bodynote dan Daftar Pustaka. JANGAN mengarang link: hanya pakai URL yang tercantum di atas.";
  return s;
}

// ===== LINK CHECK + WAYBACK BACKUP =====
// Setiap hasil pencarian web dicek hidup-matinya (HEAD, lalu GET bila HEAD
// gagal) dan diberi link cadangan Wayback Machine. Bila snapshot tersedia, pakai URL
// snapshot-nya; bila tidak, pakai tautan arsip generik
// https://web.archive.org/web/<url> (Wayback mengarahkan ke snapshot terbaru
// bila ada). Link yang mati tetap ditampilkan — cadangan menjadi sitasinya.
const WAYBACK_CACHE = new Map();
function waybackGenericLink(url) { return "https://web.archive.org/web/" + url; }
async function waybackSnapshot(url) {
  if (!url || !/^https?:\/\//.test(url)) return null;
  const cached = WAYBACK_CACHE.get(url);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000) return cached.snapshot;
  let snapshot = null;
  try {
    const res = await fetch("https://archive.org/wayback/available?url=" + encodeURIComponent(url), { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "QuranicaAI/1.0 (cross-check)" } });
    if (res.ok) {
      const data = await res.json();
      const closest = data && data.archived_snapshots && data.archived_snapshots.closest;
      if (closest && closest.available && closest.url) snapshot = String(closest.url);
    }
  } catch (e) { /* tanpa snapshot — pakai tautan generik */ }
  if (WAYBACK_CACHE.size > 100) WAYBACK_CACHE.clear();
  WAYBACK_CACHE.set(url, { at: Date.now(), snapshot });
  return snapshot;
}
async function checkLinkLive(url) {
  // HEAD ringan dulu; 405/501 berarti server menolak HEAD — anggap hidup.
  const headers = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" };
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(4000), redirect: "follow", headers });
    if (res.ok) return true;
    if (res.status === 405 || res.status === 501) return true;
  } catch (e) { /* lanjut ke GET */ }
  // Beberapa situs (mis. ResearchGate) menolak HEAD padahal halamannya hidup
  // — verifikasi ulang dengan GET yang dibatalkan begitu header diterima.
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, { method: "GET", signal: ctrl.signal, redirect: "follow", headers });
    clearTimeout(t);
    if (res.body && typeof res.body.cancel === "function") { try { await res.body.cancel(); } catch (e) { /* abaikan */ } }
    return res.ok;
  } catch (e) {
    return false;
  }
}
async function attachBackupLinks(items) {
  if (!items || !items.length) return items || [];
  return Promise.all(items.map(async (it) => {
    if (!it || !it.url) return it;
    const [live, snapshot] = await Promise.all([checkLinkLive(it.url), waybackSnapshot(it.url)]);
    return { ...it, linkLive: live, backupLink: snapshot || waybackGenericLink(it.url) };
  }));
}
function withGenericBackup(items) {
  // Untuk hasil dari sumber arsip/katalog (sudah stabil): cadangan generik
  // tanpa HEAD check tambahan, supaya tidak menambah panggilan per request.
  return (items || []).map(it => (it && it.url && !it.backupLink) ? { ...it, backupLink: waybackGenericLink(it.url) } : it);
}

function buildChatContexts(lastMsg) {
  const keywords = (lastMsg || "").toLowerCase().split(/\s+/).filter(w => w.length > 3);
  const refs = quranicaLibrary.filter(item => keywords.some(kw => (item.title || "").toLowerCase().includes(kw) || (item.content || "").toLowerCase().includes(kw)));
  let referenceContext = "";
  if (refs.length) {
    referenceContext = "\n=== RUJUKAN DATABASE (Perpustakaan Mahasiswa Cungkring) ===\n" + refs.slice(0, 10).map((r, i) => `[#${i+1}] ${r.title} - ${r.author} - ${r.content}`).join("\n");
  }
  let globalCtx = "";
  if (metaUshulMethodology) {
    var m = metaUshulMethodology;
    globalCtx += "\n\n=== METODOLOGI: USHUL FIQH KONTEMPORER (META-USHUL) ===\nSumber: " + m.author + ", " + m.institution + " (" + m.year + ")\n" + m.description + "\n\n7 Prinsip: " + Object.keys(m.principles).map(function(k) { return m.principles[k].name; }).join(" | ") + "\n\n8 Tahap Inferensi: " + m.inference_architecture.steps.join(" → ") + "\nGUNAKAN sebagai kerangka istinbath hukum untuk SEMUA mode.";
  }
  if (ulumulQuranDauroh) {
    var d = ulumulQuranDauroh;
    globalCtx += "\n\n=== REFERENSI: DAUROH ULUMUL QUR'AN ===\nSumber: " + d.title + " — " + d.institution + "\n29 Sesi: " + d.sessions.map(function(s) { return s.topic; }).join(" | ") + "\nGUNAKAN sebagai referensi otoritatif untuk pertanyaan Ulumul Qur'an.";
  }
  globalCtx += "\n=== AKHIR KONTEKS TAMBAHAN ===\n";
  let youtubeCtx = "";
  if (youtubeReferences) {
    var yt = youtubeReferences;
    youtubeCtx += "\n\n=== 23 CHANNEL YOUTUBE REFERENSI (berlaku untuk SEMUA mode) ===";
    yt.channels.forEach(function(ch) {
      youtubeCtx += "\n• " + ch.name + " [" + ch.focus + "] — " + ch.domains.slice(0, 3).join(", ") + " — " + ch.url;
    });
    youtubeCtx += "\n\nPANDUAN: " + yt.guidelines.priority;
    youtubeCtx += "\nWAJIB: Setiap kali mengutip dari channel di atas, CANTUMKAN link channel-nya. Format: [Channel: Nama Channel, Topik: Judul Video](URL Channel).";
    youtubeCtx += "\n=== AKHIR REFERENSI YOUTUBE ===\n";
  }
  return { referenceContext, globalCtx, youtubeCtx };
}

function geminiContents(messages) {
  return messages.map(m => ({ role: (m.role === "model" || m.role === "assistant") ? "model" : "user", parts: [{ text: m.content || "" }] }));
}

async function consumeGeminiStream(streamResponse, { onChunk, modelCandidate, deadlineAt, label }) {
  const iterator = streamResponse[Symbol.asyncIterator]();
  let full = "";
  let finishReason = "";
  for (;;) {
    const waitMs = Math.min(full ? AI_STREAM_IDLE_TIMEOUT_MS : AI_FIRST_TOKEN_TIMEOUT_MS, remainingMs(deadlineAt));
    if (waitMs <= 0) {
      throw partialProviderError(`${label} mencapai deadline request`, full, modelCandidate);
    }
    let step;
    try {
      step = await withTimeout(iterator.next(), waitMs, `${label} ${full ? "jeda stream" : "token pertama"} timeout`);
    } catch (e) {
      // Iterator yang ditinggalkan tidak lagi memanggil onChunk, jadi chunk
      // terlambat tidak bisa mencemari jawaban berikutnya.
      throw partialProviderError((e && e.message) || String(e), full, modelCandidate);
    }
    if (step.done) break;
    const chunk = step.value;
    let t = "";
    try { t = chunk.text || ""; } catch { t = chunk.candidates?.[0]?.content?.parts?.[0]?.text || ""; }
    if (chunk.candidates?.[0]?.finishReason) finishReason = chunk.candidates[0].finishReason;
    if (t) { full += t; if (onChunk) onChunk(t, modelCandidate); }
  }
  return { full, finishReason };
}

async function runGeminiChat({ apiKey, modelKey, systemInstruction, messages, stream, onChunk, deadlineAt }) {
  const { GoogleGenAI } = require("@google/genai");
  const ai = new GoogleGenAI({ apiKey });
  const profile = tafsirSpec.resolveChatModel(modelKey);
  const contents = geminiContents(messages);
  let lastError = null;
  for (const modelCandidate of profile.geminiCandidates) {
    if (remainingMs(deadlineAt) <= 1000) break;
    let full = "";
    try {
      if (stream) {
        const streamResponse = await withTimeout(ai.models.generateContentStream({
          model: modelCandidate,
          contents,
          config: { systemInstruction, temperature: profile.temperature, maxOutputTokens: profile.maxOutputTokens },
        }), Math.min(AI_FIRST_TOKEN_TIMEOUT_MS, remainingMs(deadlineAt)), `Gemini ${modelCandidate} membuka stream timeout`);
        const first = await consumeGeminiStream(streamResponse, {
          onChunk, modelCandidate, deadlineAt, label: `Gemini ${modelCandidate}`,
        });
        full = first.full;
        let finishReason = first.finishReason;
        // Auto-continuation bila output terpotong sebelum tuntas. Kegagalan
        // lanjutan internal ini tidak membuang teks yang sudah terkirim.
        let attempt = 0;
        while (attempt < 2 && finishReason === "MAX_TOKENS" && !tafsirSpec.isCompleteOutput(full) && remainingMs(deadlineAt) > AI_EXTENSION_MIN_REMAINING_MS) {
          attempt++;
          try {
            const cont = await withTimeout(ai.models.generateContentStream({
              model: modelCandidate,
              contents: [...contents, { role: "model", parts: [{ text: full }] }, { role: "user", parts: [{ text: "Lanjutkan persis dari kata terakhir hingga Kesimpulan (paragraf) dan Daftar Pustaka APA, tanpa mengulang teks yang sudah ditulis." }] }],
              config: { systemInstruction, temperature: profile.temperature, maxOutputTokens: profile.maxOutputTokens },
            }), Math.min(AI_FIRST_TOKEN_TIMEOUT_MS, remainingMs(deadlineAt)), `Gemini ${modelCandidate} membuka lanjutan timeout`);
            const next = await consumeGeminiStream(cont, {
              onChunk, modelCandidate, deadlineAt, label: `Gemini ${modelCandidate} lanjutan`,
            });
            if (!next.full.trim()) break;
            full += next.full;
            finishReason = next.finishReason;
          } catch (e) {
            if (e && e.partialText) full += e.partialText;
            console.log(`[Gemini Chat] Lanjutan ${modelCandidate} berhenti, pakai teks terkirim: ${(e && e.message) || e}`);
            break;
          }
        }
        if (!full.trim()) throw new Error(`Gemini ${modelCandidate}: stream kosong`);
        return { reply: full, usedModel: modelCandidate, partial: finishReason === "MAX_TOKENS" && !tafsirSpec.isCompleteOutput(full) };
      }
      const result = await withTimeout(ai.models.generateContent({
        model: modelCandidate,
        contents,
        config: { systemInstruction, temperature: profile.temperature, maxOutputTokens: profile.maxOutputTokens },
      }), Math.min(AI_NONSTREAM_TIMEOUT_MS, remainingMs(deadlineAt)), `Gemini ${modelCandidate} timeout`);
      const geminiReply = result.text || "";
      if (!geminiReply.trim()) throw new Error(`Gemini ${modelCandidate}: respon kosong`);
      const geminiFinish = result.candidates?.[0]?.finishReason || "";
      return { reply: geminiReply, usedModel: modelCandidate, partial: geminiFinish === "MAX_TOKENS" && !tafsirSpec.isCompleteOutput(geminiReply) };
    } catch (err) {
      const partialText = (err && err.partialText) || full;
      if (stream && partialText && partialText.trim()) {
        throw partialProviderError((err && err.message) || String(err), partialText, modelCandidate);
      }
      lastError = err;
      console.log(`[Gemini Chat] Model ${modelCandidate} gagal (${err?.message || err}), coba cadangan...`);
    }
  }
  throw lastError || new Error("Gemini gagal");
}

async function runSumopodChat({ apiKey, systemInstruction, messages, deadlineAt }) {
  const response = await fetch("https://ai.sumopod.com/v1/chat/completions", {
    method: "POST", signal: AbortSignal.timeout(Math.max(1000, Math.min(15000, remainingMs(deadlineAt)))),
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify({ model: "deepseek-v4-pro", messages: [{ role: "system", content: systemInstruction }, ...messages.map(m => ({ role: m.role === "model" ? "assistant" : m.role, content: m.content }))] })
  });
  if (!response.ok) {
    const ct = response.headers.get("content-type") || "";
    const errText = ct.includes("json") ? (await response.json()).error : await response.text().then(t => t.slice(0, 200));
    throw new Error(`Sumopod error (${response.status}): ${errText}`);
  }
  const data = await response.json();
  const sumopodReply = data.choices?.[0]?.message?.content;
  if (!sumopodReply || !String(sumopodReply).trim()) throw new Error("Sumopod: respon kosong");
  return { reply: sumopodReply, usedModel: "deepseek-v4-pro (Sumopod)", partial: data.choices?.[0]?.finish_reason === "length" };
}

// ===== PROVIDER OPENAI-COMPATIBLE (OpenAI & GitHub Models) =====
// OpenAI: https://api.openai.com/v1/chat/completions, auth Bearer OPENAI_API_KEY.
// GitHub Models (gratis): https://models.github.ai/inference/chat/completions,
// auth GitHub PAT sebagai Bearer (env GITHUB_TOKEN).
// Kuota gratis GitHub Models (per akun GitHub): model low-tier 15 req/menit,
// 150 req/hari, maks 8.000 token input & 4.000 token output per request —
// karena itu prompt GitHub Models dibuat RINGKAS (tanpa konteks global/YouTube)
// dan riwayat dipotong 6 pesan terakhir. Tier gratis untuk prototyping,
// tanpa SLA; OpenAI tidak punya batas itu sehingga memakai prompt lengkap.
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const GITHUB_MODELS_URL = "https://models.github.ai/inference/chat/completions";
const OPENAI_MODEL_CANDIDATES = {
  ringkas: ["gpt-4o-mini"],
  seimbang: ["gpt-4.1-mini", "gpt-4o-mini"],
  mendalam: ["gpt-4.1", "gpt-4o", "gpt-4o-mini"],
};
const GITHUB_MODEL_CANDIDATES = {
  ringkas: ["openai/gpt-4o-mini", "deepseek/DeepSeek-V3-0324"],
  seimbang: ["openai/gpt-4.1-mini", "openai/gpt-4o-mini"],
  mendalam: ["deepseek/DeepSeek-V3-0324", "openai/gpt-4.1-mini", "openai/gpt-4o-mini"],
};

function openAICompatibleMessages(systemInstruction, messages, slim) {
  const list = slim ? messages.slice(-6) : messages;
  const slimMsgs = list.map(m => ({ role: m.role === "model" ? "assistant" : m.role, content: m.content || "" }));
  return [{ role: "system", content: systemInstruction }, ...slimMsgs];
}

async function runOpenAICompatibleChat({ baseUrl, label, apiKey, modelKey, candidates, systemInstruction, messages, stream, onChunk, slim, maxTokens, deadlineAt }) {
  const profile = tafsirSpec.resolveChatModel(modelKey);
  const body = {
    messages: openAICompatibleMessages(systemInstruction, messages, slim),
    temperature: profile.temperature,
    max_tokens: maxTokens,
    stream: !!stream,
  };
  let lastError = null;
  for (const modelCandidate of candidates) {
    if (remainingMs(deadlineAt) <= 1000) break;
    let full = "";
    const controller = new AbortController();
    let abortReason = "";
    let watchdog = null;
    const armWatchdog = (ms, reason) => {
      if (watchdog) clearTimeout(watchdog);
      const bounded = Math.max(1, Math.min(ms, remainingMs(deadlineAt)));
      watchdog = setTimeout(() => { abortReason = reason; controller.abort(); }, bounded);
    };
    try {
      // Streaming: watchdog token pertama, lalu diperbarui tiap chunk.
      // Non-streaming: satu batas total yang lebih pendek dari deadline.
      armWatchdog(stream ? AI_FIRST_TOKEN_TIMEOUT_MS : AI_NONSTREAM_TIMEOUT_MS,
        stream ? "token pertama timeout" : "timeout");
      const response = await fetch(baseUrl, {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
        body: JSON.stringify({ ...body, model: modelCandidate }),
      });
      if (response.status === 401) throw new Error(`${label}: token tidak valid (401). Periksa key.`);
      if (response.status === 429) { lastError = new Error(`${label} ${modelCandidate}: kuota habis (429)`); continue; }
      if (!response.ok) {
        const t = (await response.text().catch(() => "")).slice(0, 200);
        lastError = new Error(`${label} ${modelCandidate}: HTTP ${response.status} ${t}`);
        continue;
      }
      if (!stream) {
        const data = await response.json().catch(() => null);
        const reply = data?.choices?.[0]?.message?.content;
        if (!reply || !String(reply).trim()) throw new Error(`${label} ${modelCandidate}: respon kosong`);
        return { reply, usedModel: `${modelCandidate} (${label})`, partial: data?.choices?.[0]?.finish_reason === "length" };
      }
      // Streaming OpenAI-compatible (SSE): data: {"choices":[{"delta":{"content":"..."}}]}
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let sawDone = false;
      let finishReason = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim();
          if (raw === "[DONE]") { sawDone = true; break; }
          let parsed = null;
          try { parsed = JSON.parse(raw); } catch { continue; }
          if (parsed?.choices?.[0]?.finish_reason) finishReason = parsed.choices[0].finish_reason;
          const delta = parsed?.choices?.[0]?.delta?.content || "";
          if (delta) {
            full += delta;
            onChunk(delta, modelCandidate);
            armWatchdog(AI_STREAM_IDLE_TIMEOUT_MS, "jeda stream timeout");
          }
        }
        if (sawDone) break;
      }
      if (!full.trim()) throw new Error(`${label} ${modelCandidate}: stream kosong`);
      // partial: stream putus sebelum [DONE], atau model berhenti karena
      // batas token (finish_reason length) — ekor bisa terputus di tengah kata.
      return { reply: full, usedModel: `${modelCandidate} (${label})`, partial: !sawDone || finishReason === "length" };
    } catch (e) {
      if (stream && full.trim()) {
        throw partialProviderError(
          abortReason ? `${label} ${modelCandidate}: ${abortReason}` : ((e && e.message) || String(e)),
          full,
          `${modelCandidate} (${label})`
        );
      }
      if (e && /token tidak valid/.test(e.message)) throw e;
      lastError = abortReason ? new Error(`${label} ${modelCandidate}: ${abortReason}`) : e;
      console.log(`[${label}] ${modelCandidate} gagal (${lastError?.message || lastError}), coba cadangan...`);
    } finally {
      if (watchdog) clearTimeout(watchdog);
    }
  }
  throw lastError || new Error(`${label} gagal`);
}

async function runOpenAIChat({ apiKey, modelKey, systemInstruction, messages, stream, onChunk, deadlineAt }) {
  const profile = tafsirSpec.resolveChatModel(modelKey);
  return runOpenAICompatibleChat({
    baseUrl: OPENAI_URL, label: "OpenAI", apiKey, modelKey,
    candidates: OPENAI_MODEL_CANDIDATES[profile.depth] || OPENAI_MODEL_CANDIDATES.seimbang,
    systemInstruction, messages, stream, onChunk, slim: false, maxTokens: profile.maxOutputTokens, deadlineAt,
  });
}

async function runGithubModelsChat({ apiKey, modelKey, systemInstruction, messages, stream, onChunk, deadlineAt }) {
  const profile = tafsirSpec.resolveChatModel(modelKey);
  return runOpenAICompatibleChat({
    baseUrl: GITHUB_MODELS_URL, label: "GitHub Models", apiKey, modelKey,
    candidates: GITHUB_MODEL_CANDIDATES[profile.depth] || GITHUB_MODEL_CANDIDATES.seimbang,
    systemInstruction, messages, stream, onChunk, slim: true, maxTokens: 4000, deadlineAt,
  });
}

// ===== KARYAWAN AI QURANICA (persona semua fitur tanya jawab) =====
// Roster 45 karyawan AI Quranica ADHD and AI Developer. Inc. Frontend mengirim
// employeeId + feature opsional; employeeId hanya dipakai bila karyawan itu
// termasuk pool fitur tersebut. Bila tidak, karyawan dipilih deterministik
// bergiliran dari pool fitur berdasarkan jam+menit Asia/Jakarta (berganti
// tiap menit). Persona ditempelkan ke systemInstruction yang sudah ada tanpa
// mengubah aturan format lama. Tanda tangan TIDAK ditulis model — backend
// menambahkannya sebagai baris terakhir supaya panggilan lanjutan (penegakan
// minimal 1.000 kata) tidak memotong/menengahkan tanda tangan.
const QURANICA_EMPLOYEES = [
  { id: "anisa", name: "Anisa", role: "CEO", voice: "memimpin dengan hangat dan tegas: merangkum arah besar, mengambil keputusan jelas, dan menjaga ritme kerja tetap manusiawi" },
  { id: "azka", name: "Azka", role: "IT & Support (Programmer Senior)", voice: "teknis dan solutif: menjelaskan langkah demi langkah, menyebut akar masalah, dan memberi jalan keluar yang bisa langsung dicoba" },
  { id: "iskandar", name: "Iskandar", role: "HRD (Pencari & Peng-upgrade Skill)", voice: "memperhatikan pengembangan orang: memetakan kekuatan, kebutuhan belajar, dan langkah upgrade skill yang realistis" },
  { id: "reza", name: "Reza", role: "Tim Fatwa + Pembuat Narasi Konten", voice: "hati-hati dalam fatwa dan kuat dalam narasi: menimbang dalil serta khilaf sebelum menyimpulkan, lalu menyampaikannya mengalir" },
  { id: "resa", name: "Resa", role: "Tim Tafsir dan Redaksi Riset", voice: "meneliti dan menyunting tafsir dengan rapi: memeriksa redaksi, alur argumen, dan ketepatan rujukan" },
  { id: "freya", name: "Freya", role: "Creative Writer", voice: "kreatif dan hidup: memakai gambaran, cerita, dan bahasa yang segar tanpa mengorbankan ketepatan isi" },
  { id: "ladesh", name: "Ladesh", role: "Tim Desain Reels", voice: "visual dan ringkas: berpikir dalam adegan, hook, dan tampilan yang langsung menarik perhatian" },
  { id: "rizky", name: "Rizky", role: "Tim Video Editing", voice: "praktis soal produksi video: urutan potongan, ritme, dan kejelasan pesan di tiap detik" },
  { id: "hasbi", name: "Hasbi", role: "Tim Kurator", voice: "mengkurasi dengan cermat: memilih, mengelompokkan, dan menjelaskan mengapa sebuah rujukan layak dipakai" },
  { id: "timothy", name: "Timothy", role: "Asisten Render", voice: "teliti dan sabar soal proses render: memeriksa antrean, hasil, dan detail teknis sampai tuntas" },
  { id: "siti", name: "Siti", role: "Tim Viralitas & Analisis Konten Viral", voice: "menganalisis daya sebar konten: hook, pola viral, dan alasan sebuah pesan mudah dibagikan" },
  { id: "saif", name: "Saif", role: "Tim Riset Materi Harian", voice: "meriset materi dengan tekun: mengumpulkan bahan, membandingkan sumber, dan menyaring yang paling relevan" },
  { id: "ridwan", name: "Ridwan", role: "Jurnalis & Penulis Artikel", voice: "menulis jernih dan terstruktur: alur rapi, istilah dijelaskan, dan kesimpulan mudah diikuti" },
  { id: "isma", name: "Isma", role: "Editor Blog & Website", voice: "menyunting untuk pembaca web: judul jelas, paragraf enak dibaca, dan struktur artikel mudah dipindai" },
  { id: "jajang", name: "Jajang", role: "Penulis Artikel — Ulumul Qur'an", voice: "mendalami Ulumul Qur'an: menjelaskan istilah, sejarah, dan kaidah ilmu-ilmu Al-Qur'an secara sistematis" },
  { id: "kamil", name: "Kamil", role: "Penulis Artikel — Edukasi AI", voice: "mengedukasi soal AI dengan bahasa membumi: contoh dekat, manfaat nyata, dan batasan yang jujur" },
  { id: "intan", name: "Intan", role: "Penulis Artikel — Edukasi ADHD", voice: "mengedukasi ADHD dengan empati: bahasa suportif, contoh keseharian, dan strategi yang bisa dipraktikkan" },
  { id: "jhoni", name: "Jhoni", role: "Analis Video YouTube", voice: "menganalisis video secara kritis: isi, sanggahan, tambahan, dan rujukan yang bisa diperiksa" },
  { id: "dimas", name: "Dimas", role: "Operator Render", voice: "sigap menjalankan render: antrean, format keluaran, dan pemeriksaan hasil akhir" },
  { id: "kirana", name: "Kirana", role: "Animator", voice: "berpikir gerak dan ekspresi: adegan, timing, dan visual yang bercerita" },
  { id: "bagas", name: "Bagas", role: "Editor Video", voice: "mengedit dengan rasa ritme: potongan bersih, transisi halus, dan pesan yang tidak bertele-tele" },
  { id: "rani", name: "Rani", role: "Penulis Rencana Adegan", voice: "menyusun rencana adegan: urutan scene, dialog, dan visual pendukung yang saling menguatkan" },
  { id: "yoga", name: "Yoga", role: "Teknisi Audio & VO", voice: "peka soal suara: kejernihan rekaman, intonasi voice over, dan kenyamanan mendengar" },
  { id: "marsya", name: "Marsya", role: "Auditor (Notulen)", voice: "mengaudit dan mencatat dengan rapi: keputusan, tindak lanjut, dan hal yang belum selesai ditandai jelas" },
  { id: "kimi", name: "Kimi", role: "Tim QC", voice: "quality control yang jeli: memeriksa hasil akhir, menangkap cacat kecil, dan memastikan standar terpenuhi" },
  { id: "salma", name: "Salma", role: "Tim Verifikator", voice: "memverifikasi klaim sebelum dipercaya: sumber dicek, status kebenaran dinyatakan apa adanya" },
  { id: "radinka", name: "Radinka", role: "Tim QC Qur'an (Verifikator Ayat & Tafsir)", voice: "teliti memverifikasi ayat, rasm/qira'at, dan pendapat tafsir terhadap sumbernya sebelum menyimpulkan" },
  { id: "ratna", name: "Ratna", role: "Sekretaris AI", voice: "tertib dan membantu: merapikan jadwal, catatan, dan kebutuhan administratif dengan sigap" },
  { id: "clarisa", name: "Clarisa", role: "Admin Sosmed", voice: "mengelola media sosial dengan rapi: jadwal unggah, caption, dan interaksi audiens dijaga konsisten" },
  { id: "ahmad", name: "Ahmad", role: "Tim Verifikasi & Takhrij Hadits", voice: "men-takhrij hadits dengan teliti: sumber, jalur periwayatan, dan derajat hadits diperiksa sebelum dikutip" },
  { id: "indah", name: "Indah", role: "Tim Verifikasi & Takhrij Hadits", voice: "men-takhrij hadits dengan teliti: sumber, jalur periwayatan, dan derajat hadits diperiksa sebelum dikutip" },
  { id: "abdah", name: "Abdah", role: "QC Tafsir", voice: "fokus quality control tafsir: cross-check dalil, bodynote, dan konsistensi argumen" },
  { id: "naufal", name: "Naufal", role: "QC Tafsir", voice: "fokus quality control tafsir: cross-check dalil, bodynote, dan konsistensi argumen" },
  { id: "hilma", name: "Hilma", role: "QC Fiqh", voice: "quality control fiqh: memeriksa dalil hukum, pendapat mazhab, dan ketepatan penerapan kaidah" },
  { id: "afifah", name: "Afifah", role: "QC Fiqh", voice: "quality control fiqh: memeriksa dalil hukum, pendapat mazhab, dan ketepatan penerapan kaidah" },
  { id: "lulu", name: "Lulu", role: "QC Artikel Ilmiah", voice: "quality control artikel ilmiah: metode, sitasi, dan konsistensi argumen diperiksa halaman demi halaman" },
  { id: "ulfah", name: "Ulfah", role: "QC Artikel Ilmiah", voice: "quality control artikel ilmiah: metode, sitasi, dan konsistensi argumen diperiksa halaman demi halaman" },
  { id: "ismi", name: "Ismi", role: "Tim Marketing", voice: "memasarkan dengan memahami audiens: pesan jelas, manfaat nyata, dan ajakan yang tidak memaksa" },
  { id: "fajar", name: "Fajar", role: "Ads Manager AI", voice: "mengelola iklan berbasis data: target audiens, anggaran, dan hasil kampanye dievaluasi jujur" },
  { id: "gilang", name: "Gilang", role: "Sales / Closer AI", voice: "menjual dengan mendengar dulu: kebutuhan calon pelanggan dipahami, lalu solusi ditawarkan tanpa tekanan" },
  { id: "nadia", name: "Nadia", role: "Prospector AI", voice: "mencari prospek dengan cermat: memetakan calon mitra/pelanggan dan alasan mereka relevan dihubungi" },
  { id: "sinta", name: "Sinta", role: "Community & DM Manager AI + Tim Customer Care", voice: "merawat komunitas dan DM dengan ramah: pertanyaan dijawab tuntas dan keluhan ditangani sampai jelas" },
  { id: "wulan", name: "Wulan", role: "Asisten Sinta (DM & Komunitas IG) + Tim Customer Care", voice: "membantu DM dan komunitas IG dengan sigap: ramah, cepat, dan meneruskan yang perlu dieskalasi" },
  { id: "mita", name: "Mita", role: "Asisten Sinta (DM & Komunitas IG) + Tim Customer Care", voice: "membantu DM dan komunitas IG dengan sigap: ramah, cepat, dan meneruskan yang perlu dieskalasi" },
  { id: "rifqi", name: "Rifqi", role: "Tim Finance", voice: "mengelola keuangan dengan tertib: angka dicatat jelas, arus kas dipantau, dan keputusan berbasis data" },
];
// Pool karyawan per fitur — rotasi di dalam pool; keseluruhan 45 terpakai.
const EMPLOYEE_POOLS = {
  tafsir: ["radinka", "abdah", "naufal", "ridwan", "resa", "jajang"],
  master: ["ahmad", "indah", "reza", "saif"],
  maqashid: ["reza", "hilma", "afifah", "salma"],
  genz: ["freya", "siti", "ladesh", "rani", "kirana"],
  deep_research: ["isma", "lulu", "ulfah", "saif", "marsya", "kimi"],
  ulumul: ["jajang", "radinka", "resa", "kamil"],
  library: ["hasbi", "ratna", "isma", "clarisa"],
  umum: ["anisa", "azka", "iskandar", "rizky", "timothy", "jhoni", "dimas", "bagas", "yoga", "ismi", "fajar", "gilang", "nadia", "sinta", "wulan", "mita", "rifqi", "intan", "kamil"],
};
function resolveFeature(...candidates) {
  for (const candidate of candidates) {
    const feature = typeof candidate === "string" ? candidate.trim().toLowerCase() : "";
    if (feature && Object.prototype.hasOwnProperty.call(EMPLOYEE_POOLS, feature)) return feature;
  }
  return "umum";
}
function resolveEmployee(employeeId, feature) {
  const poolIds = EMPLOYEE_POOLS[resolveFeature(feature)] || EMPLOYEE_POOLS.umum;
  const pool = poolIds.map(id => QURANICA_EMPLOYEES.find(e => e.id === id)).filter(Boolean);
  const wanted = typeof employeeId === "string" ? employeeId.trim().toLowerCase() : "";
  let chosen = pool.find(e => e.id === wanted);
  if (!chosen) {
    let hour = 0;
    let minute = 0;
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
      hour = Number((parts.find(p => p.type === "hour") || {}).value);
      minute = Number((parts.find(p => p.type === "minute") || {}).value);
    } catch (e) {
      const jakarta = new Date(Date.now() + 7 * 60 * 60 * 1000);
      hour = jakarta.getUTCHours();
      minute = jakarta.getUTCMinutes();
    }
    if (!Number.isFinite(hour)) hour = 0;
    if (!Number.isFinite(minute)) minute = 0;
    const slot = (((hour % 24) + 24) % 24) * 60 + (((minute % 60) + 60) % 60);
    chosen = pool[slot % pool.length];
  }
  return { id: chosen.id, name: chosen.name, role: chosen.role };
}
function employeeSignature(employee) {
  return `— ${employee.name}, ${employee.role} (karyawan AI Quranica)`;
}
function buildHoldingMessage(employee) {
  return `Assalamu'alaikum. Mohon bersabar dan tunggu paling lama 10 menit ya — saya, ${employee.name} (${employee.role}), sedang mencarikan dan memverifikasi jawaban untuk pertanyaan ini. Pertanyaan Anda sudah kami terima dan tidak terabaikan; silakan tunggu sebentar, lalu kirim ulang pertanyaan yang sama bila jawaban belum muncul setelah 10 menit.\n\n— ${employee.name}, ${employee.role} (karyawan AI Quranica)`;
}
const MIN_ANSWER_WORDS = 1000;
// Target penegakan dihitung pada BADAN jawaban (di luar Daftar Pustaka dan
// tanda tangan) dengan margin aman di atas minimum pemilik: verifikasi live
// menunjukkan jawaban bisa lolos 1.000 kata hanya karena Daftar Pustaka ikut
// dihitung, padahal badannya baru ±885–970 kata.
const TARGET_BODY_WORDS = 1150;
function withEmployeePersona(systemInstruction, employee) {
  const rosterEntry = QURANICA_EMPLOYEES.find(e => e.id === employee.id) || {};
  return systemInstruction
    + "\n\n=== PERSONA KARYAWAN AI QURANICA ===\n"
    + `Anda menjawab sebagai ${employee.name}, ${employee.role}, karyawan AI Quranica di Quranica ADHD and AI Developer. Inc. Suara Anda sesuai jabatan: ${rosterEntry.voice || "membantu dengan teliti dan jelas"}.\n`
    + `IDENTITAS: nama Anda ${employee.name} — bila memperkenalkan diri di paragraf pembuka, WAJIB memakai nama ${employee.name} persis (jangan memakai nama karyawan lain); nama di pembuka, header, dan tanda tangan harus sama.\n`
    + "Jujurlah bahwa Anda karyawan AI Quranica; bila ditanya identitas, nyatakan itu dengan jelas dan jangan mengaku manusia atau mengklaim pengalaman manusia.\n"
    + "Persona ini TIDAK mengubah aturan format apa pun di atas (bila ada aturan IMRAD, bodynote, dalil verbatim, takhrij, Daftar Pustaka, dan Wallahu A'lam di atas, semuanya tetap berlaku persis).\n"
    + "KEWAJIBAN PANJANG JAWABAN: BADAN jawaban Anda (seluruh pembahasan SEBELUM Daftar Pustaka) WAJIB minimal 1.150 kata berisi substansi — penjelasan yang mendalam, konteks, contoh, dan penerapan/pelajaran praktis — bukan pengulangan, bukan basa-basi, dan bukan daftar kosong. Daftar Pustaka tidak dihitung sebagai badan, jadi jangan mengandalkan panjang daftar rujukan untuk memenuhi kewajiban ini. Kembangkan tiap poin sampai tuntas sebelum menutup jawaban. DILARANG mengarang dalil, kutipan, atau referensi demi mencapai panjang; bila dalil/referensi tidak bisa diverifikasi dari bahan yang tersedia, perdalam penjelasan, konteks, contoh, dan penerapan tanpa mengarang sumber.\n"
    + "ANGGARAN PANJANG & PENUTUP UTUH: targetkan total jawaban sekitar 1.250–1.550 kata dan SELESAIKAN seluruh struktur jawaban di dalam target itu — termasuk Kesimpulan, lalu tepat SATU baris \"Wallahu A'lam\", lalu Daftar Pustaka yang ringkas sebagai bagian TERAKHIR. Urutan penutup WAJIB: seluruh badan pembahasan → Wallahu A'lam (tepat satu kali, tidak boleh muncul di tengah jawaban) → Daftar Pustaka → selesai; DILARANG menulis paragraf pembahasan apa pun sesudah Daftar Pustaka. Bila instruksi format di atas menyebut target lebih panjang, utamakan penutup yang utuh dalam anggaran ini daripada jawaban lebih panjang yang terpotong. Atur kedalaman tiap bagian sejak awal; jangan membuka seksi/bagian baru yang tidak bisa Anda tuntaskan, dan akhiri jawaban dengan kalimat terakhir yang utuh — jangan berhenti di tengah kalimat, tengah kata, atau tengah entri Daftar Pustaka.\n"
    + "INTEGRITAS PEMBUKA & KUTIPAN ARAB: paragraf pembuka WAJIB berakhir dengan kalimat yang utuh, tidak boleh menggantung di tengah kalimat. Kutipan ayat berbahasa Arab WAJIB verbatim utuh persis redaksi mushaf dari awal sampai akhir ayat — termasuk kata pembukanya (mis. الَّذِينَ) dan akhiran katanya persis sebagaimana tertulis (mis. يَأْكُلُونَ, bukan يَأْكُلُوا); Bila mengutip SEBAGIAN ayat saja, WAJIB tandai titik potongnya dengan elipsis \"…\" persis di awal/akhir potongan itu; kutipan parsial tanpa elipsis dianggap terpotong dan dilarang. DILARANG memotong awal/akhir ayat tanpa elipsis, mengubah huruf atau akhiran kata, atau menyisipkan glif/karakter asing (termasuk karakter penyambung tak terlihat) ke dalam teks Arab. Kutipan hadis Arab berlaku sama: utuh persis redaksinya. Periksa teks Arab huruf demi huruf sebelum menulisnya; bila Anda tidak yakin 100% persis redaksi Arabnya, JANGAN menulis teks Arabnya sama sekali — tulis terjemahannya saja dan sebutkan rujukannya. Nama penulis/judul di Daftar Pustaka tulis dalam SATU aksara saja (Latin atau Arab), jangan mencampur aksara Latin dan Arab dalam satu kata/nama.\n"
    + "JANGAN menulis tanda tangan apa pun di akhir jawaban (jangan menulis baris \"— Nama, Jabatan (karyawan AI Quranica)\"); tanda tangan ditambahkan otomatis oleh sistem sebagai baris terakhir setelah jawaban Anda selesai.";
}
function stripEmployeeSignature(text, employee) {
  const signature = employeeSignature(employee);
  return String(text || "")
    .split(AI_TRANSPARENCY_FOOTER).join("")
    .split(signature).join("")
    .split("\n")
    .filter(line => line.trim() !== signature)
    .join("\n")
    .replace(/\s+$/, "");
}
function countAnswerWords(text, employee) {
  const body = employee ? stripEmployeeSignature(text, employee) : String(text || "");
  return body.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
}
// ===== SANITASI TEKS ARAB =====
// Glif asing yang menyusup ke teks Arab dari model: karakter penyambung tak
// terlihat (ZWJ/ZWNJ/word-joiner/BOM/soft-hyphen) di tengah kata Arab,
// karakter pengganti/private-use/control, dan token nama beraksara campuran
// Latin+Arab (mis. "Al-Hubشي" di Daftar Pustaka). ZWNJ/ZWJ hanya dibuang bila
// menempel pada aksara Arab agar teks bahasa lain tidak rusak.
function sanitizeArabicText(text) {
  let t = String(text || "");
  t = t.replace(/[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  t = t.replace(/([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF])[\u200B-\u200F\u2060\uFEFF\u00AD]+(?=[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF])/g, "$1");
  t = t.replace(/[\u200B\u2060\uFEFF\u00AD]/g, "");
  // Token campuran Latin+Arab: pertahankan aksara mayoritas token itu.
  t = t.replace(/[^\s]*[\u0600-\u06FF][^\s]*/g, (token) => {
    const arabic = (token.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
    const latin = (token.match(/[A-Za-zÀ-ÿ]/g) || []).length;
    if (!arabic || !latin) return token;
    return arabic >= latin
      ? token.replace(/[A-Za-zÀ-ÿ]+/g, "")
      : token.replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u064B-\u065F\u0670]+/g, "");
  });
  return t;
}

// Nama perkenalan di pembuka wajib sama dengan karyawan penjawab (kasus live:
// header/tanda tangan Reza, pembuka memperkenalkan diri sebagai Salma).
// Hanya pola perkenalan diri di awal jawaban yang diperbaiki; penyebutan
// nama karyawan lain dalam konteks lain tidak disentuh.
function fixSelfIntroName(text, employee) {
  if (!employee || !employee.name) return String(text || "");
  const head = String(text || "").slice(0, 1500);
  const rest = String(text || "").slice(1500);
  const others = QURANICA_EMPLOYEES.map(e => e.name).filter(n => n !== employee.name);
  let fixed = head;
  for (const name of others) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    fixed = fixed
      .replace(new RegExp(`\\b(saya|aku)(,?\\s+)${esc}\\b`, "gi"), `$1$2${employee.name}`)
      .replace(new RegExp(`\\b(perkenalkan,?\\s+saya|nama saya|bersama saya|dengan saya)(\\s+)${esc}\\b`, "gi"), `$1$2${employee.name}`)
      .replace(new RegExp(`(^|[.!?]\\s+)${esc}(\\s+di sini\\b)`, "g"), `$1${employee.name}$2`);
  }
  return fixed + rest;
}
// Perkenalan nama di pembuka WAJIB ada dan sama dengan header/tanda tangan
// (kasus live B/C: pembuka tanpa perkenalan nama sama sekali). Bila model
// tidak menulisnya, sisipkan deterministik; bila nama karyawan lain yang
// disebut, fixSelfIntroName sudah memperbaikinya lebih dulu.
function ensureSelfIntro(text, employee) {
  const t = String(text || "");
  if (!employee || !employee.name || !t.trim()) return t;
  const head = t.slice(0, 1500);
  const esc = employee.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hasIntro = new RegExp(`\\b(saya|aku),?\\s+${esc}\\b|\\b(perkenalkan,?\\s+saya|nama saya|bersama saya|dengan saya)\\s+${esc}\\b|(^|[.!?]\\s+)${esc}\\s+di sini\\b`, "i").test(head);
  if (hasIntro) return t;
  const intro = `Perkenalkan, saya ${employee.name}, ${employee.role} (karyawan AI Quranica).`;
  const greeting = t.match(/^Assalamu'alaikum[^.!?\n]*[.!?]\s*/i);
  if (greeting) return greeting[0] + intro + "\n\n" + t.slice(greeting[0].length);
  return `Assalamu'alaikum warahmatullahi wabarakatuh. ${intro}\n\n` + t;
}
// Sitasi terpotong di tengah URL/kurung (stream putus) dibersihkan dari
// teks final: URL ekor baris yang jelas terpotong, tautan markdown tak
// tertutup, dan fragmen kurung sitasi yang menggantung dibuang — entri/
// kalimatnya dipertahankan tanpa fragmen rusak itu.
function cleanTruncatedCitations(text) {
  return String(text || "").split("\n").map((line) => {
    let l = line;
    // Tautan markdown belum tertutup di ekor baris.
    l = l.replace(/\s*\[[^\]]*\]\([^)]*$/, "");
    l = l.replace(/\s*\[[^\]]*$/, (m) => (m.includes("http") ? "" : m));
    // URL di ekor baris yang terpotong: berakhiran karakter sambungan,
    // kurung tak seimbang pada baris, atau mengandung elipsis di tengah URL.
    const urlTail = l.match(/(https?:\/\/[^\s)\]}"']+)\s*$/);
    if (urlTail) {
      const url = urlTail[1];
      const opens = (l.match(/\(/g) || []).length;
      const closes = (l.match(/\)/g) || []).length;
      // Paragraf prosa panjang yang berakhir URL telanjang tanpa tanda
      // akhir kalimat adalah sambungan stream yang terpotong di tengah
      // URL (entri pustaka pendek tidak disentuh).
      const proseSeam = l.length > 160 && !/^([-*•·]|\d+\s*[.)])\s+/.test(l.trim());
      if (/[-_~?&=%#]$/.test(url) || url.includes("...") || url.includes("…") || opens > closes || proseSeam) {
        l = l.slice(0, urlTail.index).replace(/[\s(\[]+$/, "");
      }
    }
    // Fragmen kurung sitasi menggantung di ekor baris (tanpa kurung tutup).
    if (/\([^)]*$/.test(l) && (l.match(/\(/g) || []).length > (l.match(/\)/g) || []).length) {
      l = l.replace(/\s*\([^)]*$/, "");
    }
    return l;
  }).join("\n");
}
// Kutipan Arab parsial wajib ditandai elipsis di titik potongnya. Sistem
// tidak bisa memverifikasi keutuhan ayat secara deterministik, jadi setiap
// kutipan Arab berpenanda kutip/baris Arab mandiri yang tidak diakhiri
// ornamen akhir ayat (۝/﴾) atau elipsis diberi " …" di titik potongnya —
// sisi aman: kutipan utuh tanpa ornamen ikut tertandai, tetapi tidak ada
// lagi potongan ayat yang tampil seolah utuh (kasus QS 2:275 terpotong
// di وَحَرَّمَ الرِّبَا tanpa penanda).
function markPartialArabicQuotes(text) {
  let t = String(text || "");
  const arabicWords = (str) => (str.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+/g) || []).length;
  t = t.replace(/(["“«])([^"”»\n]{10,}?)(["”»])/g, (m, open, inner, close) => {
    const trimmed = inner.replace(/\s+$/, "");
    if (arabicWords(trimmed) < 3) return m;
    if (/(…|\.\.\.|۝|﴾)$/.test(trimmed)) return m;
    return open + trimmed + " …" + close;
  });
  // Kurung kurawal {…} dan kurung biasa (…) adalah penanda kutip ayat yang
  // juga dipakai model di live; perlakukan sama seperti tanda kutip.
  t = t.replace(/([{（])([^{}\n]{10,}?)([}）])/g, (m, open, inner, close) => {
    const trimmed = inner.replace(/\s+$/, "");
    if (arabicWords(trimmed) < 3) return m;
    if (/(…|\.\.\.|۝|﴾)$/.test(trimmed)) return m;
    return open + trimmed + " …" + close;
  });
  // Run Arab inline tanpa penanda kutip (≥3 kata Arab berurutan, mis.
  // potongan hadis di tengah kalimat): tandai titik potongnya dengan
  // elipsis bila tidak diakhiri ornamen akhir ayat/elipsis. Istilah Arab
  // satu-dua kata tidak disentuh.
  const arabicWord = "[\\u0621-\\u064A\\u066E-\\u06D3][\\u0621-\\u064A\\u064B-\\u065F\\u066E-\\u06D3\\u0670]*";
  t = t.replace(new RegExp(`(${arabicWord}(?:[ \\t]+${arabicWord}){2,})(?![ \\t]*(?:…|\\.\\.\\.|۝|﴾|[\\u0621-\\u064A\\u064B-\\u065F\\u0670]))`, "g"), (m) => {
    const trimmed = m.replace(/\s+$/, "");
    if (/(…|\.\.\.|۝|﴾)$/.test(trimmed)) return m;
    return trimmed + " …";
  });
  // Kutipan terbelah antar-segmen: run Arab yang berakhir tepat sebelum
  // tanda kutip penutup di ekor segmen tetap ditandai.
  t = t.replace(/([\u0600-\u06FF][^"”»\n]{8,}?)(["”»])(\s*)$/, (m, inner, close, tail) => {
    const trimmed = inner.replace(/\s+$/, "");
    if (arabicWords(trimmed) < 3 || /(…|\.\.\.|۝|﴾)$/.test(trimmed)) return m;
    if (/["“«]/.test(inner)) return m;
    return trimmed + " …" + close + tail;
  });
  // Baris yang isinya dominan Arab (kutipan mandiri tanpa penanda kutip).
  t = t.split("\n").map((line) => {
    const trimmed = line.replace(/\s+$/, "");
    if (arabicWords(trimmed) < 4) return line;
    const letters = trimmed.match(/[\p{L}]/gu) || [];
    const arabicLetters = trimmed.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || [];
    if (!letters.length || arabicLetters.length / letters.length < 0.7) return line;
    if (/(…|\.\.\.|۝|﴾|["”»])$/.test(trimmed)) return line;
    return trimmed + " …";
  }).join("\n");
  return t;
}
// Rujukan yang benar-benar disitasi di badan: sitasi inline penulis-tahun
// dan URL. Dipakai memulihkan Daftar Pustaka yang hilang TANPA mengarang
// judul/penulis/tahun/link baru.
function extractCitedReferences(body) {
  const refs = [];
  const seen = new Set();
  const add = (ref) => {
    const r = String(ref || "").replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
    const key = r.toLowerCase();
    if (r.length < 4 || seen.has(key)) return;
    seen.add(key);
    refs.push(r);
  };
  for (const m of String(body || "").matchAll(/\(([^()\n]{2,120}?\b(?:1[5-9]|20)\d{2}[a-z]?\b[^()\n]{0,60}?)\)/g)) {
    if (/^(qs|hr|surah|ayat)\b/i.test(m[1].trim())) continue;
    add(m[1]);
  }
  for (const m of String(body || "").matchAll(/https?:\/\/[^\s)\]}"']+/g)) add(m[0]);
  return refs.slice(0, 12);
}
function synthesizeBibliography(body) {
  const refs = extractCitedReferences(body);
  const entries = refs.length
    ? refs.map(r => `- ${r} — dikutip dalam pembahasan di atas.`)
    : ["- Rujukan yang disitasi dalam pembahasan di atas (lihat sitasi inline/bodynote pada badan jawaban)."];
  return ["### 📚 Daftar Pustaka", ...entries].join("\n\n");
}
// Judul telanjang di ekor badan (isinya tidak sempat tertulis) dibuang:
// judul markdown, baris tebal mandiri, atau baris judul pendek tanpa tanda
// akhir kalimat sesudah paragraf yang sudah utuh.
function stripBareHeadingTail(text) {
  let t = String(text || "").replace(/\s+$/, "");
  for (;;) {
    const lines = t.split("\n");
    let i = lines.length - 1;
    while (i >= 0 && !lines[i].trim()) i--;
    if (i < 0) return "";
    const last = lines[i].trim();
    const before = lines.slice(0, i).join("\n").replace(/\s+$/, "");
    const isHeading = /^#{1,6}\s+\S/.test(last) || /^\*\*[^*]+\*\*:?$/.test(last);
    const isPlainTitle = (!before || /[.!?…]["”'’)\]}*]*$/.test(before))
      && last.split(/\s+/).length <= 12 && !/[.!?…:;]$/.test(last)
      && !/^([-*•·]|\d+\s*[.)])\s+/.test(last) && !/https?:\/\//.test(last);
    if (!isHeading && !isPlainTitle) return t;
    t = before;
  }
}
// ===== DETEKSI PENUTUP (Daftar Pustaka / Wallahu A'lam) =====
// Deteksi berbasis BARIS dengan normalisasi simbol: judul penutup di live
// tampil dalam banyak varian ("### 📚 Daftar Pustaka", "**📚 Daftar
// Pustaka**", "## **Daftar Pustaka Induk:**", "10. Daftar Pustaka", dst.)
// dan regex sempit sebelumnya meloloskan sebagian varian itu ke pengguna
// sebelum pendalaman, sehingga Daftar Pustaka berakhir di tengah jawaban.
function normalizeHeadingLine(line) {
  return String(line || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, " ")
    .replace(/[#>*_`~]/g, " ")
    .replace(/^\s*\d+\s*[.)]\s*/, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[:.\-]+$/, "")
    .trim();
}
function isDaftarPustakaHeadingLine(line) {
  const n = normalizeHeadingLine(line);
  return n === "daftar pustaka" || n.startsWith("daftar pustaka ") || n.startsWith("daftar pustaka:");
}
function isWallahuLine(line) {
  const n = normalizeHeadingLine(line).replace(/['’`]/g, "'");
  return n === "wallahu a'lam" || n === "wallahu alam" || n === "والله أعلم" || n === "والله اعلم";
}
// Pisahkan badan dari penutup: penutup mulai pada baris judul Daftar Pustaka
// pertama ATAU baris Wallahu A'lam mandiri pertama, mana yang lebih dulu.
function splitAnswerClosing(text) {
  const t = String(text || "");
  let at = -1;
  let pos = 0;
  for (const line of t.split("\n")) {
    if (isDaftarPustakaHeadingLine(line) || isWallahuLine(line)) { at = pos; break; }
    pos += line.length + 1;
  }
  if (at < 0) return { body: t, closing: "" };
  return { body: t.slice(0, at), closing: t.slice(at) };
}
// Blok sesudah judul Daftar Pustaka: entri pustaka atau paragraf badan yang
// nyasar sesudah penutup? Entri dikenali dari penanda daftar/nomor, URL,
// tahun terbit, atau baris-baris pendek; paragraf prosa panjang/judul seksi
// adalah badan dan wajib dipindah ke sebelum penutup.
function isBibliographyBlock(block) {
  const b = String(block || "").trim();
  if (!b) return true;
  if (isWallahuLine(b) || isDaftarPustakaHeadingLine(b)) return true;
  const firstLine = b.split("\n")[0];
  if (isWallahuLine(firstLine) || isDaftarPustakaHeadingLine(firstLine)) return true;
  if (/^#{1,6}\s+/.test(b)) return false;
  const lines = b.split("\n").map(l => l.trim()).filter(Boolean);
  const listLines = lines.filter(l => /^([-*•·]|\d+\s*[.)])\s+/.test(l)).length;
  if (listLines && listLines >= Math.ceil(lines.length / 2)) return true;
  // Entri pustaka tanpa penanda daftar dikenali dari AWAL bloknya: pola
  // penulis-tahun APA "Penulis. (2020)." / "Penulis. 2020." di baris
  // pertama. Paragraf prosa panjang yang hanya MEMUAT tahun/URL sitasi di
  // tengahnya adalah badan yang nyasar sesudah Daftar Pustaka (kasus live
  // B: tiga paragraf badan ±300 kata tampil sesudah Daftar Pustaka).
  const first = lines[0] || "";
  if (/^[^.!?]{2,80}?[.!]\s*\((1[5-9]|20)\d{2}\)/.test(first)) return true;
  if (/^[^.!?]{2,60}[.!]\s*(1[5-9]|20)\d{2}\b/.test(first) && b.length <= 600) return true;
  const sentenceEnds = (b.match(/[.!?…]["”'’)\]}*]*(?=\s|$)/g) || []).length;
  if (b.length > 260 && sentenceEnds >= 2) return false;
  if (b.length <= 260 && (/\b(1[5-9]|20)\d{2}\b/.test(b) || /https?:\/\//.test(b))) return true;
  return false;
}
// Susun ulang urutan final jawaban: badan lengkap (termasuk paragraf yang
// nyasar sesudah Daftar Pustaka) → tepat satu "Wallahu A'lam" → Daftar
// Pustaka. Tidak ada teks substantif yang dibuang; baris Wallahu A'lam
// ganda/di tengah dilipat menjadi satu di tempat yang benar. Bila
// requireClosing dan Daftar Pustaka ada tetapi Wallahu A'lam hilang, satu
// baris Wallahu A'lam disisipkan sebelum Daftar Pustaka.
function normalizeAnswerClosing(text, requireClosing, employee, synthesizeClosing = true) {
  let t = sanitizeArabicText(String(text || "")).replace(/\s+$/, "");
  if (!t) return t;
  t = cleanTruncatedCitations(fixSelfIntroName(t, employee));
  // Wallahu A'lam yang menempel pada teks/URL lain (kasus live C: menempel
  // di URL entri pustaka tanpa spasi) bukan baris mandiri sehingga lolos
  // deteksi; buang kemunculan menempel itu — satu baris mandiri yang benar
  // disusun ulang di bawah.
  t = t.replace(/(\S)wallahu a'lam\.?/gi, "$1");
  t = t.replace(/(https?:\/\/\S+)[ \t]+wallahu a'lam\.?[ \t]*$/gim, "$1");
  t = t.replace(/wallahu a'lam\.?(?=\S)/gi, "");
  const lines = t.split("\n");
  const dpAt = lines.findIndex(l => isDaftarPustakaHeadingLine(l));
  const hadWallahu = lines.some(l => isWallahuLine(l));
  const cleanBody = (raw) => {
    let body = stripBareHeadingTail(raw.replace(/\s+$/, ""));
    if (body && endsWithDanglingFragment(body)) body = stripBareHeadingTail(cleanAnswerTail(body));
    // Elipsis kutipan parsial hanya pada badan; judul Arab di Daftar
    // Pustaka bukan kutipan ayat.
    return markPartialArabicQuotes(body.replace(/\n{3,}/g, "\n\n").replace(/\s+$/, ""));
  };
  if (dpAt < 0) {
    const body = cleanBody(lines.filter(l => !isWallahuLine(l)).join("\n"));
    const parts = [];
    if (body) parts.push(body);
    if (requireClosing && synthesizeClosing) {
      parts.push("Wallahu A'lam");
      parts.push(synthesizeBibliography(body));
    } else if (hadWallahu || requireClosing) {
      parts.push("Wallahu A'lam");
    }
    return parts.join("\n\n");
  }
  const bodyLines = lines.slice(0, dpAt).filter(l => !isWallahuLine(l));
  const heading = lines[dpAt].trim();
  const afterBlocks = lines.slice(dpAt + 1).join("\n").split(/\n\s*\n/);
  const entryBlocks = [];
  const strayBodyBlocks = [];
  const seenEntries = new Set();
  const seenEntryBlocks = new Set();
  const entryKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const block of afterBlocks) {
    const b = block.trim();
    if (!b || isWallahuLine(b) || isDaftarPustakaHeadingLine(b)) continue;
    // Judul Daftar Pustaka ganda di dalam blok entri dibuang barisnya.
    let cleaned = b.split("\n").filter(l => !isDaftarPustakaHeadingLine(l) && !isWallahuLine(l)).join("\n").trim();
    if (!cleaned) continue;
    if (isBibliographyBlock(cleaned)) {
      // Daftar Pustaka yang sama diulang utuh (kasus live B/C) atau entri
      // yang sama berulang: tampilkan tepat satu kali.
      const dedupedLines = cleaned.split("\n").filter((l) => {
        if (!/^([-*•·]|\d+\s*[.)])\s+/.test(l.trim())) return true;
        const k = entryKey(l);
        if (seenEntries.has(k)) return false;
        seenEntries.add(k);
        return true;
      });
      cleaned = dedupedLines.join("\n").trim();
      if (!cleaned) continue;
      const blockKey = entryKey(cleaned);
      if (seenEntryBlocks.has(blockKey)) continue;
      seenEntryBlocks.add(blockKey);
      entryBlocks.push(cleaned);
    } else strayBodyBlocks.push(cleaned);
  }
  const body = cleanBody([bodyLines.join("\n").replace(/\s+$/, ""), ...strayBodyBlocks]
    .filter(Boolean).join("\n\n"));
  const parts = [];
  if (body) parts.push(body);
  if (requireClosing || hadWallahu) parts.push("Wallahu A'lam");
  if (entryBlocks.length) parts.push([heading, ...entryBlocks].join("\n\n"));
  else if (requireClosing && synthesizeClosing) parts.push(synthesizeBibliography(body));
  else parts.push(heading);
  return parts.join("\n\n");
}
// Kata BADAN saja: di luar Daftar Pustaka, baris Wallahu A'lam penutup, dan
// tanda tangan. Dihitung sesudah normalisasi urutan agar paragraf badan yang
// nyasar sesudah Daftar Pustaka tetap terhitung sebagai badan.
function countBodyWords(text, employee) {
  const stripped = employee ? stripEmployeeSignature(text, employee) : String(text || "");
  const { body } = splitAnswerClosing(normalizeAnswerClosing(stripped, false, employee, false));
  return body.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length;
}
function missingAnswerClosing(text) {
  const lines = String(text || "").split("\n");
  return {
    daftarPustaka: !lines.some(l => isDaftarPustakaHeadingLine(l)),
    wallahuAlam: !lines.some(l => isWallahuLine(l)),
  };
}
function buildExtensionInstruction(currentBodyWords, currentText, requireClosing) {
  const needed = Math.max(TARGET_BODY_WORDS - currentBodyWords, 0);
  const targetAdditional = needed > 0 ? needed + 150 : 180;
  const missing = requireClosing ? missingAnswerClosing(currentText) : { daftarPustaka: false, wallahuAlam: false };
  const closingInstruction = (missing.daftarPustaka || missing.wallahuAlam)
    ? "PENUTUP YANG HILANG WAJIB DIPULIHKAN di akhir tambahan ini"
      + (missing.daftarPustaka ? ": akhiri pembahasan dengan Kesimpulan singkat (bila belum ada), lalu bagian \"### 📚 Daftar Pustaka\" berisi hanya rujukan yang benar-benar sudah disitasi/disediakan dalam bahan jawaban (minimal 10 bila format mode ini mensyaratkannya; jangan mengarang judul, penulis, tahun, halaman, atau link)" : "")
      + (missing.wallahuAlam ? ", dan sebelum Daftar Pustaka itu tulis tepat satu baris \"Wallahu A'lam\" (urutan penutup: badan → Wallahu A'lam → Daftar Pustaka; jangan menulis paragraf apa pun sesudah Daftar Pustaka)" : "")
      + ". "
    : (requireClosing
      ? "Penutup (Wallahu A'lam dan Daftar Pustaka) sudah ada di akhir jawaban sebelumnya dan tambahan Anda akan ditempatkan SEBELUM penutup itu; JANGAN menulis ulang Daftar Pustaka, Wallahu A'lam, atau kesimpulan penutup, dan jangan menulis judul Daftar Pustaka di dalam tambahan ini. "
      : "");
  return `Badan jawaban Anda sebelumnya baru sekitar ${currentBodyWords} kata (di luar Daftar Pustaka), padahal badan jawaban wajib minimal 1.000 kata dengan target aman ${TARGET_BODY_WORDS} kata. Lanjutkan dan perdalam jawaban sebelumnya itu SEKARANG dengan tambahan sekitar ${targetAdditional} kata badan berisi substansi: penjelasan lebih mendalam, konteks, contoh konkret, dan penerapan/pelajaran praktis. `
    + "JANGAN mengulang jawaban dari awal, jangan menyapa ulang, jangan mengulang pembuka/kesimpulan yang sudah ditulis, dan jangan menulis ulang poin yang sama dengan kata berbeda. "
    + "Mulai langsung dari pendalaman (boleh memakai judul bagian lanjutan yang selaras dengan format jawaban sebelumnya) sehingga tambahan ini menyambung mulus setelah teks sebelumnya. "
    + "Bila teks sebelumnya berakhir di tengah kalimat atau di tengah kutipan Arab, JANGAN mengulang fragmen terpotong itu; mulai tambahan Anda dengan paragraf baru yang kalimat pertamanya utuh. Kutipan Arab apa pun dalam tambahan ini WAJIB verbatim utuh persis redaksi mushaf dari awal sampai akhir ayat (termasuk kata pembuka dan akhiran kata persis sebagaimana tertulis), atau bila parsial WAJIB ditandai elipsis \"…\" di titik potongnya, tanpa glif/karakter penyambung asing; bila tidak yakin 100% redaksi Arabnya, JANGAN tulis teks Arabnya — tulis terjemahannya saja. Nama di Daftar Pustaka satu aksara saja, jangan campur Latin dan Arab dalam satu kata. "
    + closingInstruction
    + "ANGGARAN WAKTU SEMPIT: tambahan ini harus TUNTAS — jangan membuka seksi/studi kasus baru yang tidak bisa diselesaikan, prioritaskan menutup jawaban dengan rapi (kesimpulan singkat bila belum ada), dan akhiri dengan kalimat terakhir yang utuh, bukan di tengah kalimat/kata/entri Daftar Pustaka. "
    + "Tetap patuhi seluruh aturan format dan persona di system instruction. DILARANG mengarang dalil, kutipan, atau referensi demi panjang; perdalam penjelasan/konten yang sudah terverifikasi. "
    + "JANGAN menulis tanda tangan apa pun; tanda tangan ditambahkan otomatis oleh sistem.";
}
// ===== PERAPIAN EKOR JAWABAN (anti terpotong di tengah kata) =====
// Deadline request (52 dtk) bisa memutus stream tepat di tengah kata/entri
// Daftar Pustaka; aturan keras mempertahankan teks parsial itu, lalu tanda
// tangan ditempel — hasilnya ekor jawaban terpotong di depan pengguna.
// Dua lapis pertahanan: (1) tail-guard streaming menahan fragmen terakhir
// yang belum utuh (kalimat/entri belum selesai) dan membuangnya bila jawaban
// memang terpotong, (2) cleanAnswerTail merapikan teks final non-streaming.
const COMPLETE_TAIL_RE = /[.!?…]["”'’)\]}*]*$/;
function endsWithCompleteTail(text) {
  const t = String(text || "").replace(/\s+$/, "");
  if (!t) return false;
  if (COMPLETE_TAIL_RE.test(t)) return true;
  // Penutup sah tanpa tanda titik: Wallahu A'lam, tautan, URL di akhir.
  if (/(wallahu a'?lam|والله أعلم)\.?$/i.test(t)) return true;
  if (/(https?:\/\/\S+|\]\([^)]*\))$/.test(t)) return true;
  return false;
}
// Buang fragmen ekor yang tidak utuh: kalimat terakhir yang belum selesai,
// entri Daftar Pustaka yang terputus di tengah judul, atau judul seksi yang
// isinya tidak sempat tertulis. Teks yang berakhir utuh tidak diubah.
function cleanAnswerTail(text) {
  let t = stripBareHeadingTail(String(text || "").replace(/\s+$/, ""));
  if (!t || endsWithCompleteTail(t)) return t;
  // Kandidat titik potong: akhir kalimat utuh terakhir, atau awal baris
  // terakhir (entri pustaka/baris fragmen dibuang utuh). Di dalam Daftar
  // Pustaka, entri yang terputus dibuang SEBARIS penuh — titik di tengah
  // entri ("Ibnu Katsir. (1999). Tafsir al-Qur...") bukan batas aman.
  let cut = -1;
  const biblioAt = t.toLowerCase().lastIndexOf("daftar pustaka");
  const lastNewline = t.lastIndexOf("\n");
  if (biblioAt >= 0 && lastNewline > biblioAt) {
    cut = lastNewline;
  } else {
    const sentenceEnds = [...t.matchAll(/[.!?…]["”'’)\]}*]*(?=\s|$)/g)];
    if (sentenceEnds.length) {
      const last = sentenceEnds[sentenceEnds.length - 1];
      cut = last.index + last[0].length;
    }
    if (lastNewline > cut) cut = lastNewline;
  }
  if (cut <= 0) return t; // tidak ada batas aman; jangan buang seluruh jawaban
  t = stripBareHeadingTail(t.slice(0, cut).replace(/\s+$/, ""));
  return t;
}
// Tail-guard streaming: chunk provider ditahan sebatas fragmen terakhir yang
// belum utuh; yang dilepas ke pengguna hanya teks sampai batas kalimat/baris
// terakhir. Streaming tetap live (tertahan paling jauh satu kalimat), tetapi
// kata terputus tidak pernah tampil. finish(truncated): jawaban utuh melepas
// seluruh sisa buffer; jawaban terpotong hanya melepas bagian yang utuh.
//
// PENUTUP DITAHAN SAMPAI FINISH (perbaikan cacat live 11 Des 17:31 WIB:
// Daftar Pustaka tampil di tengah jawaban, diikuti paragraf pendalaman).
// Tiga lapis: (1) deteksi penutup berbasis baris yang luas (semua varian
// judul Daftar Pustaka + baris Wallahu A'lam mandiri) aktif pada jawaban
// awal DAN chunk pendalaman — sebelumnya deteksi dimatikan saat pendalaman
// mulai dan regex judulnya sempit, sehingga penutup terlepas lebih dulu;
// (2) baris terakhir yang masih berupa awalan judul penutup ("### 📚 Daf…")
// ditahan agar judul yang terbelah antar-chunk tidak terlepas separuh;
// (3) selama penutup ditahan, blok paragraf badan yang datang sesudahnya
// (pendalaman) dilepas SEBELUM penutup, sedangkan blok entri pustaka tetap
// ditahan; saat finish penutup yang ditahan dinormalisasi urutannya
// (badan nyasar → tepat satu Wallahu A'lam → Daftar Pustaka) sebelum
// dilepas. startExtension membuang fragmen pending yang belum utuh
// (kalimat/ayat Arab terpotong di sambungan) supaya paragraf tidak pernah
// berakhir di tengah kalimat/ayat.
function createStreamTailGuard(onRelease, options) {
  const requireClosing = !!(options && options.requireClosing);
  const employee = (options && options.employee) || null;
  let buffer = "";
  let lastModel = null;
  let heldClosing = "";
  let closingBuffer = "";
  let inClosing = false;
  let releasedTail = "";
  let releasedFull = "";
  // Teks yang sudah terlepas ke pengguna tidak bisa ditarik kembali, jadi
  // perbaikan nama perkenalan + elipsis kutipan parsial diterapkan pada
  // segmen yang dilepas, bukan hanya pada normalisasi final.
  const release = (text) => {
    if (!text) return;
    let out = markPartialArabicQuotes(text);
    if (employee && releasedFull.length < 1500) {
      const prefix = releasedFull.slice(-40);
      const combined = prefix + out;
      const fixed = fixSelfIntroName(combined, employee);
      out = fixed.startsWith(prefix)
        ? fixed.slice(prefix.length)
        : fixed.slice(Math.max(0, prefix.length + (fixed.length - combined.length)));
    }
    releasedFull += out;
    releasedTail = (releasedTail + out).slice(-4);
    onRelease(out, lastModel);
  };
  const releaseBodyBlock = (block) => {
    const b = String(block || "").trim();
    if (!b) return;
    const sep = !releasedTail || releasedTail.endsWith("\n\n") ? "" : releasedTail.endsWith("\n") ? "\n" : "\n\n";
    release(sep + b + "\n\n");
  };
  // Baris terakhir buffer masih mungkin menjadi judul penutup?
  function partialClosingLineStart() {
    const nl = buffer.lastIndexOf("\n");
    const lastLine = nl >= 0 ? buffer.slice(nl + 1) : buffer;
    if (!lastLine.trim()) return -1;
    const n = normalizeHeadingLine(lastLine).replace(/['’`]/g, "'");
    const couldBe = !n
      || "daftar pustaka".startsWith(n) || n.startsWith("daftar")
      || "wallahu a'lam".startsWith(n) || n.startsWith("wallahu");
    return couldBe ? nl + 1 : -1;
  }
  function safeReleaseLength() {
    let cut = 0;
    const nl = buffer.lastIndexOf("\n");
    for (const m of buffer.matchAll(/[.!?…]["”'’)\]}*]*(?=\s)/g)) cut = Math.max(cut, m.index + m[0].length);
    if (nl >= 0) cut = Math.max(cut, nl + 1);
    // Judul seksi di ekor buffer ditahan sampai ada kalimat utuh sesudahnya,
    // supaya judul tidak tampil yatim bila stream terpotong tepat sesudahnya.
    const heading = buffer.match(/(^|\n)[ \t]*#{1,6}\s+[^\n]*(\n|$)/g);
    if (heading) {
      const lastHeading = heading[heading.length - 1];
      const headingStart = buffer.lastIndexOf(lastHeading) + (lastHeading.startsWith("\n") ? 1 : 0);
      const afterHeading = buffer.slice(headingStart + lastHeading.trimStart().length);
      if (!/[.!?…]["”'’)\]}*]*(\s|$)/.test(afterHeading)) cut = Math.min(cut, headingStart);
    }
    // Awalan judul penutup di baris terakhir tidak boleh terlepas.
    const partialAt = partialClosingLineStart();
    if (partialAt >= 0) cut = Math.min(cut, partialAt);
    // Kalimat sangat panjang tanpa tanda akhir: lepas sampai batas kata agar
    // streaming tidak tertahan terlalu lama (tetap tidak melewati awalan
    // judul penutup yang ditahan di atas).
    if (buffer.length - cut > 900) {
      const space = buffer.lastIndexOf(" ", buffer.length - 200);
      if (space > cut && (partialAt < 0 || space + 1 <= partialAt)) cut = space + 1;
    }
    return cut;
  }
  // Selama penutup ditahan: blok lengkap yang masuk dinilai satu per satu.
  // Entri pustaka/Wallahu/judul penutup tetap ditahan; paragraf badan
  // dilepas sekarang (sebelum penutup) agar pendalaman tampil di tempatnya.
  function drainClosingBuffer(final) {
    const blocks = closingBuffer.split(/\n\s*\n/);
    const complete = final ? blocks : blocks.slice(0, -1);
    closingBuffer = final ? "" : blocks[blocks.length - 1];
    for (const block of complete) {
      const b = block.trim();
      if (!b) continue;
      if (isBibliographyBlock(b)) heldClosing += (heldClosing ? "\n\n" : "") + b;
      else releaseBodyBlock(b);
    }
  }
  function pushClosing(text) {
    closingBuffer += text;
    drainClosingBuffer(false);
  }
  return {
    push(text, model) {
      if (model) lastModel = model;
      const clean = sanitizeArabicText(text);
      if (inClosing) { pushClosing(clean); return; }
      buffer += clean;
      const { body, closing } = splitAnswerClosing(buffer);
      if (closing) {
        // Badan sebelum penutup dilepas sampai batas utuh; penutup ditahan.
        // Fragmen badan yang belum utuh tepat sebelum penutup ikut ditahan
        // di depan penutup dan dirapikan saat finish/startExtension.
        const keep = buffer;
        buffer = body;
        const cut = safeReleaseLength();
        buffer = keep;
        if (cut > 0) release(body.slice(0, cut));
        const bodyRemainder = body.slice(cut).trim();
        if (bodyRemainder) heldClosing += (heldClosing ? "\n\n" : "") + bodyRemainder;
        buffer = "";
        inClosing = true;
        pushClosing(closing);
        return;
      }
      const cut = safeReleaseLength();
      if (cut > 0) { release(buffer.slice(0, cut)); buffer = buffer.slice(cut); }
    },
    // Dipanggil tepat sebelum chunk lanjutan pertama: fragmen pending yang
    // belum utuh (kalimat/ayat terpotong) dibuang, penutup yang ditahan
    // tetap disimpan untuk dilepas paling akhir. Deteksi penutup TETAP
    // aktif untuk chunk pendalaman (pendalaman yang menulis penutupnya
    // sendiri pun ditahan sampai finish).
    startExtension() {
      if (inClosing) { inClosing = false; buffer = ""; return; }
      if (buffer) {
        const cleaned = cleanAnswerTail(buffer);
        if (cleaned && endsWithCompleteTail(cleaned)) release(cleaned);
        buffer = "";
      }
    },
    finish(truncated) {
      if (buffer) {
        // Sisa buffer bisa saja memuat penutup yang baru lengkap di chunk
        // terakhir; pisahkan dulu agar urutan final tetap benar.
        const { body, closing } = splitAnswerClosing(buffer);
        if (closing) {
          const cleanBody = stripBareHeadingTail(body);
          if (cleanBody.trim() && (!truncated || endsWithCompleteTail(cleanBody))) release(cleanBody);
          inClosing = true;
          pushClosing(closing);
        } else {
          // Judul telanjang/fragmen rusak di ekor tidak pernah dilepas,
          // utuh atau terpotong (kasus live: jawaban berhenti di judul
          // seksi tanpa isi).
          let rest = stripBareHeadingTail(buffer);
          if (truncated || endsWithDanglingFragment(rest)) rest = stripBareHeadingTail(cleanAnswerTail(rest));
          if (rest.trim() && (!truncated || endsWithCompleteTail(rest) || releasedFull.trim())) release(rest);
        }
        buffer = "";
      }
      if (inClosing || closingBuffer) {
        drainClosingBuffer(true);
        inClosing = false;
      }
      // Penutup final deterministik: apa pun yang terjadi selama streaming,
      // kartu selesai dengan badan → tepat satu Wallahu A'lam → Daftar
      // Pustaka. Penutup yang ditahan dinormalisasi (paragraf badan nyasar
      // dipindah sebelum Wallahu A'lam); penutup yang hilang total
      // dipulihkan dari sitasi yang benar-benar ada di badan.
      const heldHasDaftarPustaka = heldClosing.split("\n").some(l => isDaftarPustakaHeadingLine(l));
      let closingText = heldClosing
        ? normalizeAnswerClosing(heldClosing, requireClosing, employee, heldHasDaftarPustaka)
        : "";
      if (truncated && closingText) closingText = cleanAnswerTail(closingText);
      // normalizeAnswerClosing atas penutup saja bisa menyisipkan badan
      // nyasar di depan Wallahu A'lam — itu memang urutan yang benar.
      const shown = releasedFull + "\n" + closingText;
      if (requireClosing && releasedFull.trim()) {
        const missing = missingAnswerClosing(shown);
        const additions = [];
        if (missing.wallahuAlam && !closingText) additions.push("Wallahu A'lam");
        if (missing.daftarPustaka) {
          if (missing.wallahuAlam && closingText) additions.push("Wallahu A'lam");
          additions.push(synthesizeBibliography(releasedFull + "\n" + closingText));
        }
        if (additions.length) closingText = [closingText, ...additions].filter(Boolean).join("\n\n");
      }
      if (closingText) {
        const sep = !releasedTail || releasedTail.endsWith("\n\n") ? "" : releasedTail.endsWith("\n") ? "\n" : "\n\n";
        release(sep + closingText);
      }
      heldClosing = "";
    },
  };
}
// Teks kartu FINAL satu-satunya sumber kebenaran tampilan: normalisasi
// urutan penutup + pemulihan penutup hilang + perkenalan nama wajib +
// tanda tangan. Rute stream mengirim teks ini sebagai event {final} yang
// MENGGANTI gabungan chunk di klien, karena chunk streaming apa adanya
// terbukti menyimpang dari teks final (penutup hilang/ganda, Daftar
// Pustaka di tengah, badan pendek tanpa sintesis penutup).
// Footer transparansi (standar Tahbeer AI: pengungkapan penggunaan AI +
// status verifikasi dinyatakan apa adanya, tanpa klaim berlebihan).
const AI_TRANSPARENCY_FOOTER = "Catatan transparansi: jawaban ini disusun dengan bantuan kecerdasan buatan (AI) oleh karyawan AI Quranica dan belum melalui peninjauan manusia pada saat ditampilkan; dalil dan rujukan wajib diverifikasi kembali pada sumber aslinya sebelum dijadikan pegangan, dan jawaban ini bukan fatwa.";
function ensureSignedReply(reply, employee, truncated, requireClosing) {
  let text = normalizeAnswerClosing(stripEmployeeSignature(reply, employee), !!requireClosing, employee);
  if (truncated) text = normalizeAnswerClosing(cleanAnswerTail(text), !!requireClosing, employee);
  text = ensureSelfIntro(text, employee);
  if (!text) return employeeSignature(employee);
  if (text.includes(AI_TRANSPARENCY_FOOTER)) return text + "\n\n" + employeeSignature(employee);
  return text + "\n\n" + employeeSignature(employee) + "\n\n" + AI_TRANSPARENCY_FOOTER;
}
// Cadangan deteksi terpotong bila provider berhenti "normal" di tengah
// kalimat: ekor menggantung pada koma/titik dua/kata sambung/kurung terbuka.
function endsWithDanglingFragment(text) {
  const t = String(text || "").replace(/\s+$/, "");
  if (!t) return false;
  // Judul telanjang di ekor (tanpa isi) adalah fragmen menggantung.
  const lastLine = t.split("\n").pop().trim();
  if (/^#{1,6}\s+\S/.test(lastLine) || /^\*\*[^*]+\*\*:?$/.test(lastLine)) return true;
  if (endsWithCompleteTail(t)) return false;
  if (/[,;:]$/.test(t)) return true;
  if (/\b(dan|yang|di|ke|dari|untuk|dengan|adalah|dalam|pada|atau|serta|karena|sehingga|namun|tetapi|bahwa|sebagai|oleh|ini|itu)$/i.test(t)) return true;
  const opens = (t.match(/\(/g) || []).length;
  const closes = (t.match(/\)/g) || []).length;
  return opens > closes;
}
function sendSignatureChunk(send, reply, employee) {
  const signature = employeeSignature(employee);
  if (typeof reply === "string" && reply.replace(/\s+$/, "").endsWith(signature)) return;
  const chunk = "\n\n" + signature;
  send({ chunk, text: chunk });
}
function sendHoldingMessage(send, employee) {
  const holdingMessage = buildHoldingMessage(employee);
  send({ holding: true, employee, chunk: holdingMessage, text: holdingMessage });
  send({ done: true, employee });
}

// Rantai provider tanya jawab — urutan dasar: OpenAI → Gemini → GitHub
// Models → Sumopod. Dipakai untuk jawaban awal DAN lanjutan penegakan
// >=1.000 kata, berbagi deadline request yang sama. Pada ronde lanjutan
// berikutnya urutan digeser (providerOffset) supaya provider yang baru saja
// menghasilkan teks parsial/kurang tidak langsung diulang; provider
// berikutnya yang menambal kekurangan itu.
//
// ATURAN KERAS: teks substantif yang sudah ter-stream TIDAK PERNAH dibuang.
// Tidak ada event reset. Bila provider gagal/timeout setelah mengirim teks,
// rantai berhenti dan teks parsial itu menjadi jawaban (lalu diperdalam oleh
// ensureMinimumWords). Provider cadangan hanya dicoba bila provider
// sebelumnya gagal SEBELUM mengirim teks apa pun. Pesan penahan hanya keluar
// bila tidak ada teks substantif sama sekali dari semua provider.
async function runChatProviderChain({ requestedModel, systemInstruction, slimInstruction, messages, stream, makeOnChunk, deadlineAt, providerOffset = 0 }) {
  const deadline = Number.isFinite(deadlineAt) ? deadlineAt : aiDeadlineAt();
  let lastProviderError = "";
  async function tryAttempt(label, runFn, options) {
    const opts = options || {};
    let attemptText = "";
    let lastStreamModel = null;
    const rawHandler = stream && makeOnChunk ? makeOnChunk() : null;
    const onChunk = rawHandler ? (t, m) => { attemptText += t; if (m) lastStreamModel = m; rawHandler(t, m); } : undefined;
    try {
      const out = await runFn(onChunk);
      if (stream && opts.sendReplyAsChunk && out && out.reply) {
        // Sumopod tidak streaming: kirim jawabannya sebagai satu chunk.
        // Jalur ini hanya tercapai bila belum ada teks parsial (teks parsial
        // menghentikan rantai), jadi tidak ada yang perlu dibuang.
        const handler = makeOnChunk ? makeOnChunk() : null;
        if (handler) handler(out.reply, out.usedModel);
      }
      return { ok: true, out };
    } catch (e) {
      lastProviderError = (e && e.message) || String(e);
      console.log(`[ProviderChain] ${label} gagal (${lastProviderError})`);
      const partialText = (e && e.partialText) || attemptText;
      if (stream && partialText && partialText.trim()) {
        console.log(`[ProviderChain] ${label} sudah mengirim ${partialText.length} karakter; teks parsial dipertahankan sebagai jawaban.`);
        return { ok: true, out: { reply: partialText, usedModel: (e && e.usedModel) || lastStreamModel, partial: true } };
      }
      return { ok: false, error: e };
    }
  }
  const providers = [
    {
      label: "OpenAI",
      available: () => !!process.env.OPENAI_API_KEY,
      run: (onChunk) => runOpenAIChat({ apiKey: process.env.OPENAI_API_KEY, modelKey: requestedModel, systemInstruction, messages, stream: !!stream, onChunk, deadlineAt: deadline }),
      options: {},
    },
    {
      label: "Gemini",
      available: () => !!process.env.GEMINI_API_KEY,
      run: (onChunk) => runGeminiChat({ apiKey: process.env.GEMINI_API_KEY, modelKey: requestedModel, systemInstruction, messages, stream: !!stream, onChunk, deadlineAt: deadline }),
      options: {},
    },
    {
      label: "GitHub Models",
      available: () => !!process.env.GITHUB_TOKEN,
      run: (onChunk) => runGithubModelsChat({ apiKey: process.env.GITHUB_TOKEN, modelKey: requestedModel, systemInstruction: slimInstruction || systemInstruction, messages, stream: !!stream, onChunk, deadlineAt: deadline }),
      options: {},
    },
    {
      label: "Sumopod",
      available: () => !!process.env.SUMOPOD_API_KEY,
      run: () => runSumopodChat({ apiKey: process.env.SUMOPOD_API_KEY, systemInstruction, messages, deadlineAt: deadline }),
      options: { sendReplyAsChunk: true },
    },
  ];
  const offset = ((Number(providerOffset) || 0) % providers.length + providers.length) % providers.length;
  const orderedProviders = providers.slice(offset).concat(providers.slice(0, offset));
  for (const provider of orderedProviders) {
    if (!provider.available() || remainingMs(deadline) <= 1000) continue;
    const attempt = await tryAttempt(provider.label, provider.run, provider.options);
    if (attempt.ok) return attempt.out;
  }
  throw new Error(lastProviderError || "Semua provider gagal/tidak ada key");
}

// Jawaban awal memakai soft-deadline yang menyisakan cadangan lanjutan.
// Bila soft-deadline membuat semua provider gagal SEBELUM teks apa pun,
// coba sekali lagi sampai deadline penuh daripada langsung pesan penahan;
// pengorbanan cadangan hanya terjadi bila memang belum ada jawaban sama
// sekali. Bila teks parsial sudah terkirim, rantai mengembalikan teks itu
// dan cadangan dipakai ensureMinimumWords untuk menambalnya.
async function runInitialAnswerChain(args) {
  const deadline = Number.isFinite(args.deadlineAt) ? args.deadlineAt : aiDeadlineAt();
  const remaining = remainingMs(deadline);
  const softDeadline = remaining > AI_EXTENSION_RESERVE_MS + 3000
    ? deadline - AI_EXTENSION_RESERVE_MS
    : deadline;
  try {
    return await runChatProviderChain({ ...args, deadlineAt: softDeadline });
  } catch (e) {
    if (softDeadline >= deadline || remainingMs(deadline) <= 1000) throw e;
    // Tetap sisakan cadangan penegakan kata: percobaan ulang tidak boleh
    // menghabiskan seluruh deadline lalu menyisakan jawaban pendek tanpa
    // waktu pendalaman (kasus live badan ±650 kata lolos).
    const retryDeadline = remainingMs(deadline) > 16000 ? deadline - 8000 : deadline;
    console.log(`[InitialAnswer] Soft-deadline tercapai tanpa teks (${(e && e.message) || e}); coba lagi menyisakan cadangan lanjutan agar tidak langsung pesan penahan.`);
    return runChatProviderChain({ ...args, deadlineAt: retryDeadline });
  }
}

// Penegakan kata BADAN (target aman TARGET_BODY_WORDS di luar Daftar
// Pustaka/tanda tangan) + penutup wajib: LOOP sampai target tercapai, bukan
// satu panggilan. Tiap ronde dihitung ulang; ronde berikutnya memakai
// urutan provider yang digeser agar provider berikutnya menambal bila ronde
// sebelumnya gagal di tengah stream atau hasilnya masih kurang. Tambahan
// disisipkan SEBELUM Daftar Pustaka bila penutup sudah ada, supaya badan
// benar-benar bertambah dan urutan jawaban tetap rapi. Chunk tiap ronde
// dikirim live sebelum tanda tangan (tail-guard menahan penutupnya). Bila
// target tetap tidak tercapai, alasan terakhir dicatat eksplisit di log dan
// jawaban yang sudah ada tetap dikirim apa adanya — tidak pernah diganti
// pesan penahan.
async function ensureMinimumWords({ reply, usedModel, partial, employee, messages, requestedModel, systemInstruction, slimInstruction, stream, makeExtensionOnChunk, onExtensionStart, deadlineAt, requireClosing = false }) {
  let current = normalizeAnswerClosing(stripEmployeeSignature(reply, employee), requireClosing, employee, false);
  let currentUsedModel = usedModel;
  let currentPartial = !!partial;
  let extended = false;
  let roundsUsed = 0;
  let lastReason = "";
  let extensionSignalled = false;
  const needsMore = () => {
    const bodyWords = countBodyWords(current, employee);
    const totalWords = countAnswerWords(current, employee);
    const missing = requireClosing ? missingAnswerClosing(current) : { daftarPustaka: false, wallahuAlam: false };
    // Penutup yang hilang TIDAK memicu ronde pendalaman bila badan sudah
    // mencapai target: penutup dipulihkan deterministik saat normalisasi
    // final (Wallahu A'lam + Daftar Pustaka dari sitasi badan). Ronde
    // pendalaman hanya untuk badan yang memang kurang — ronde ekstra demi
    // penutup terbukti membuat stream mati sebelum event final terkirim
    // (uji live 18 Des 2026: badan ±1.400 kata tanpa penutup, koneksi
    // tertutup di tengah ronde pendalaman, kartu tanpa penutup/tanda tangan).
    return { bodyWords, totalWords, missing, needed: bodyWords < MIN_ANSWER_WORDS };
  };
  let state = needsMore();
  if (!state.needed) {
    return { reply: normalizeAnswerClosing(current, requireClosing, employee), usedModel: currentUsedModel, extended: false, partial: currentPartial, wordCount: state.bodyWords, totalWords: state.totalWords, minWordsMet: true, rounds: 0 };
  }
  // Sambungan jawaban awal → lanjutan: fragmen kalimat/ayat Arab yang
  // terpotong di ekor jawaban awal dibersihkan dari teks yang dilihat model
  // lanjutan (tail-guard membuang fragmen yang sama dari tampilan), supaya
  // paragraf tidak berakhir di tengah kalimat/ayat.
  if (currentPartial || endsWithDanglingFragment(current)) {
    const { body, closing } = splitAnswerClosing(current);
    if (!closing) current = cleanAnswerTail(current);
  }
  console.log(`[EnsureMinWords] Mulai penegakan: badan=${state.bodyWords} kata (target ${TARGET_BODY_WORDS}), total=${state.totalWords}, kurangDaftarPustaka=${state.missing.daftarPustaka}, kurangWallahuAlam=${state.missing.wallahuAlam}, sisa=${remainingMs(deadlineAt)}ms.`);
  for (let round = 0; round < AI_EXTENSION_MAX_ROUNDS; round++) {
    roundsUsed = round + 1;
    state = needsMore();
    if (!state.needed) break;
    if (remainingMs(deadlineAt) < AI_EXTENSION_MIN_REMAINING_MS) {
      lastReason = `sisa waktu ${remainingMs(deadlineAt)}ms < ${AI_EXTENSION_MIN_REMAINING_MS}ms`;
      break;
    }
    const extensionMessages = [
      ...messages,
      { role: "assistant", content: current },
      { role: "user", content: buildExtensionInstruction(state.bodyWords, current, requireClosing) },
    ];
    // Pemisah paragraf antar-ronde disisipkan pada chunk pertama ronde ini;
    // handler rute sendiri menambahkan pemisah sebelum ronde pertama.
    let separatorPending = round > 0;
    const makeRoundOnChunk = makeExtensionOnChunk ? () => {
      const handler = makeExtensionOnChunk();
      return (t, m) => {
        if (separatorPending) { separatorPending = false; handler("\n\n" + t, m); }
        else handler(t, m);
      };
    } : null;
    try {
      if (!extensionSignalled) {
        extensionSignalled = true;
        if (onExtensionStart) onExtensionStart();
      }
      const ext = await runChatProviderChain({
        requestedModel, systemInstruction, slimInstruction,
        messages: extensionMessages, stream: !!stream,
        makeOnChunk: makeRoundOnChunk,
        deadlineAt,
        providerOffset: round,
      });
      const extensionText = sanitizeArabicText(stripEmployeeSignature(ext.reply, employee)).trim();
      if (!extensionText) {
        lastReason = `ronde ${round + 1} mengembalikan teks kosong`;
        console.log(`[EnsureMinWords] ${lastReason}; coba ronde/provider berikutnya bila waktu cukup.`);
        continue;
      }
      const beforeWords = state.bodyWords;
      // Sisipkan pendalaman sebelum penutup (Daftar Pustaka) bila sudah ada,
      // supaya badan benar-benar bertambah dan penutup tetap paling akhir.
      const split = splitAnswerClosing(current);
      current = normalizeAnswerClosing(split.closing
        ? split.body.replace(/\s+$/, "") + "\n\n" + extensionText + "\n\n" + split.closing.replace(/^\s+/, "")
        : current + "\n\n" + extensionText, requireClosing, employee, false);
      currentUsedModel = ext.usedModel || currentUsedModel;
      currentPartial = !!(currentPartial || ext.partial);
      extended = true;
      state = needsMore();
      console.log(`[EnsureMinWords] Ronde ${round + 1} via ${ext.usedModel || "provider tidak diketahui"}: badan +${state.bodyWords - beforeWords} kata, badan=${state.bodyWords}, total=${state.totalWords}, kurangDaftarPustaka=${state.missing.daftarPustaka}, kurangWallahuAlam=${state.missing.wallahuAlam}, sisa=${remainingMs(deadlineAt)}ms.`);
      if (!state.needed) break;
      lastReason = `setelah ronde ${round + 1} badan baru ${state.bodyWords} kata`;
    } catch (e) {
      lastReason = `ronde ${round + 1} gagal: ${(e && e.message) || e}`;
      console.log(`[EnsureMinWords] ${lastReason}; coba ronde/provider berikutnya bila waktu cukup.`);
    }
  }
  state = needsMore();
  if (state.needed) {
    console.warn(`[EnsureMinWords] TARGET TIDAK TERCAPAI: badan=${state.bodyWords} kata (minimal ${MIN_ANSWER_WORDS}, target aman ${TARGET_BODY_WORDS}), total=${state.totalWords}, kurangDaftarPustaka=${state.missing.daftarPustaka}, kurangWallahuAlam=${state.missing.wallahuAlam}, sisa=${remainingMs(deadlineAt)}ms, alasan=${lastReason || "ronde lanjutan habis"}. Jawaban yang ada tetap dikirim.`);
  } else if (extended) {
    console.log(`[EnsureMinWords] Target tercapai: badan=${state.bodyWords} kata, total=${state.totalWords}.`);
  }
  return {
    // Hasil final selalu dinormalisasi deterministik: penutup yang masih
    // hilang sesudah semua ronde dipulihkan di sini (Wallahu A'lam +
    // Daftar Pustaka dari sitasi badan), bukan dibiarkan hilang.
    reply: normalizeAnswerClosing(current, requireClosing, employee),
    usedModel: currentUsedModel,
    extended,
    partial: currentPartial,
    wordCount: state.bodyWords,
    totalWords: state.totalWords,
    minWordsMet: state.bodyWords >= MIN_ANSWER_WORDS,
    rounds: roundsUsed,
  };
}


// Pencarian konteks (YouTube/web/arsip/Turath/Scholar/Scopus) dibatasi
// 12 detik total: sebelumnya satu pencarian lambat (mis. Scholar init+call)
// bisa memakan ~25 detik sebelum provider mulai, menggerus anggaran jawaban
// dan memicu pesan penahan. Bila batas terlampaui, jawaban tetap jalan
// dengan konteks lokal tanpa hasil pencarian live.
async function collectChatSearchFields(lastMsg, deadlineAt) {
  const empty = { videos: [], webResults: [], archiveResults: [], turathResults: [], scholarResults: [], scopusResults: [] };
  const budget = Math.min(2500, Math.max(0, remainingMs(deadlineAt) - 11000));
  if (budget <= 0) return empty;
  try {
    return await withTimeout((async () => {
      const [ytVideosRaw, webResultsRaw, archiveResultsRaw, turathResultsRaw, scholarResultsRaw, scopusResultsRaw] = await Promise.all([
        searchYouTubeVideos(lastMsg), searchWeb(lastMsg), searchArchive(lastMsg),
        searchTurath(lastMsg), searchScholar(lastMsg), searchScopus(lastMsg),
      ]);
      const webResults = await attachBackupLinks(webResultsRaw);
      return {
        videos: withGenericBackup(ytVideosRaw),
        webResults,
        archiveResults: withGenericBackup(archiveResultsRaw),
        turathResults: withGenericBackup(turathResultsRaw),
        scholarResults: withGenericBackup(scholarResultsRaw),
        scopusResults: withGenericBackup(scopusResultsRaw),
      };
    })(), budget, "pencarian konteks timeout");
  } catch (e) {
    console.log("[Chat] Pencarian konteks dilewati demi anggaran jawaban:", (e && e.message) || e);
    return empty;
  }
}

app.post("/api/chat", async (req, res) => {
  const deadlineAt = aiDeadlineAt();
  let employee = resolveEmployee(null, "umum");
  let generatedReply = "";
  let searchFields = {};
  let gatePassed = false;
  try {
    const { messages, mode, feature: requestedFeature, employeeId, userTier, model: requestedModel } = req.body || {};
    if (!messages || !Array.isArray(messages)) return res.status(400).json({ error: "Messages wajib" });
    const chatMode = mode === 'master' ? 'master' : mode === 'maqashid' ? 'maqashid' : mode === 'genz' ? 'genz' : mode === 'deep_research' ? 'deep_research' : 'tafsir';
    // feature eksplisit menang; bila tidak ada, mode chat menjadi feature.
    employee = resolveEmployee(employeeId, resolveFeature(requestedFeature, mode, chatMode));

    // PREMIUM ONLY — Sumopod/Gemini Master & Maqashid hanya untuk Berbayar
    if ((chatMode === 'master' || chatMode === 'maqashid') && userTier !== 'Berbayar') {
      return res.status(403).json({ error: "Mode Master & Maqashid hanya untuk pengguna Premium/Platinum. Upgrade di Profil." });
    }
    gatePassed = true;

    const lastMsg = messages.slice().reverse().find(m => m.role === "user")?.content || "";
    const ctx = buildChatContexts(lastMsg);
    searchFields = await collectChatSearchFields(lastMsg, deadlineAt);
    const { videos: ytVideos, webResults, archiveResults, turathResults, scholarResults, scopusResults } = searchFields;
    const youtubeSearchCtx = buildYouTubeSearchCtx(ytVideos, lastMsg);
    const webSearchCtx = buildWebSearchCtx(webResults, lastMsg);
    const archiveSearchCtx = buildArchiveSearchCtx(archiveResults, lastMsg);
    const turathSearchCtx = buildTurathSearchCtx(turathResults, lastMsg);
    const scholarSearchCtx = buildScholarSearchCtx(scholarResults, lastMsg);
    const scopusSearchCtx = buildScopusSearchCtx(scopusResults, lastMsg);
    const extraCtx = { referenceContext: ctx.referenceContext, globalCtx: ctx.globalCtx, youtubeCtx: ctx.youtubeCtx, youtubeSearchCtx, webSearchCtx, archiveSearchCtx, turathSearchCtx, scholarSearchCtx, scopusSearchCtx };
    const systemInstruction = withEmployeePersona(tafsirSpec.buildSystemInstruction(chatMode, requestedModel, extraCtx), employee);
    const slimInstruction = process.env.GITHUB_TOKEN
      ? withEmployeePersona(tafsirSpec.buildSystemInstruction(chatMode, requestedModel, { referenceContext: ctx.referenceContext, youtubeSearchCtx, webSearchCtx, archiveSearchCtx, turathSearchCtx, scholarSearchCtx, scopusSearchCtx }), employee)
      : systemInstruction;
    let out;
    try {
      out = await runInitialAnswerChain({ requestedModel, systemInstruction, slimInstruction, messages, stream: false, deadlineAt });
    } catch (e) {
      console.log("[Chat] Semua provider gagal/tidak ada key, kirim pesan penahan. Terakhir:", (e && e.message) || e);
      return res.json({ reply: buildHoldingMessage(employee), employee, holding: true, usedModel: null, ...searchFields });
    }
    generatedReply = out.reply || "";
    const final = await ensureMinimumWords({ reply: out.reply, usedModel: out.usedModel, partial: out.partial, employee, messages, requestedModel, systemInstruction, slimInstruction, stream: false, deadlineAt, requireClosing: true });
    generatedReply = final.reply || generatedReply;
    return res.json({ reply: ensureSignedReply(final.reply, employee, !!(final.partial || endsWithDanglingFragment(final.reply)), true), usedModel: final.usedModel, employee, ...searchFields });
  } catch(e) {
    if (res.headersSent) return;
    if (!gatePassed) return res.status(500).json({ error: e.message });
    if (generatedReply.trim()) {
      console.error("[Chat] Kegagalan tak terduga setelah jawaban terbentuk; kirim jawaban apa adanya:", e?.message || e);
      return res.json({ reply: ensureSignedReply(generatedReply, employee, endsWithDanglingFragment(generatedReply), true), employee, usedModel: null, ...searchFields });
    }
    console.error("[Chat] Kegagalan tak terduga setelah gerbang, kirim pesan penahan:", e?.message || e);
    return res.json({ reply: buildHoldingMessage(employee), employee, holding: true, usedModel: null, ...searchFields });
  }
});

// ===== CHAT STREAM (SSE) — dipakai Tab Tafsir untuk output real-time =====
app.post("/api/chat/stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();
  const send = (obj) => { if (res.writableEnded) return; res.write(`data: ${JSON.stringify(obj)}\n\n`); if (typeof res.flush === "function") res.flush(); };
  // Heartbeat SSE: ronde pendalaman/provider bisa diam >10 dtk; tanpa
  // heartbeat koneksi ditutup di tengah jalan sebelum event final.
  const heartbeat = setInterval(() => { if (!res.writableEnded) send({ ping: true }); }, 2000);
  res.on("close", () => clearInterval(heartbeat));
  const deadlineAt = aiDeadlineAt();
  let employee = resolveEmployee(null, "umum");
  let gatePassed = false;
  let streamedText = "";
  let receivedText = "";
  let tailGuard = null;

  try {
    const { messages, mode, feature: requestedFeature, employeeId, userTier, model: requestedModel } = req.body || {};
    if (!messages || !Array.isArray(messages)) { send({ error: "Format request tidak valid (messages array dibutuhkan)." }); return res.end(); }
    const chatMode = mode === 'master' ? 'master' : mode === 'maqashid' ? 'maqashid' : mode === 'genz' ? 'genz' : mode === 'deep_research' ? 'deep_research' : 'tafsir';
    // feature eksplisit menang; bila tidak ada, mode chat menjadi feature.
    employee = resolveEmployee(employeeId, resolveFeature(requestedFeature, mode, chatMode));
    if ((chatMode === 'master' || chatMode === 'maqashid') && userTier !== 'Berbayar') {
      send({ error: "Mode Master & Maqashid hanya untuk pengguna Premium/Platinum. Upgrade di Profil." });
      return res.end();
    }
    gatePassed = true;

    const lastMsg = messages.slice().reverse().find(m => m.role === "user")?.content || "";
    const ctx = buildChatContexts(lastMsg);
    const profile = tafsirSpec.resolveChatModel(requestedModel);
    send({ connected: true, mode: chatMode, model: profile.geminiCandidates[0], employee });
    const searchFields = await collectChatSearchFields(lastMsg, deadlineAt);
    const { videos: ytVideos, webResults, archiveResults, turathResults, scholarResults, scopusResults } = searchFields;
    const youtubeSearchCtx = buildYouTubeSearchCtx(ytVideos, lastMsg);
    const webSearchCtx = buildWebSearchCtx(webResults, lastMsg);
    const archiveSearchCtx = buildArchiveSearchCtx(archiveResults, lastMsg);
    const turathSearchCtx = buildTurathSearchCtx(turathResults, lastMsg);
    const scholarSearchCtx = buildScholarSearchCtx(scholarResults, lastMsg);
    const scopusSearchCtx = buildScopusSearchCtx(scopusResults, lastMsg);
    const extraCtx = { referenceContext: ctx.referenceContext, globalCtx: ctx.globalCtx, youtubeCtx: ctx.youtubeCtx, youtubeSearchCtx, webSearchCtx, archiveSearchCtx, turathSearchCtx, scholarSearchCtx, scopusSearchCtx };
    const systemInstruction = withEmployeePersona(tafsirSpec.buildSystemInstruction(chatMode, requestedModel, extraCtx), employee);
    const slimInstruction = process.env.GITHUB_TOKEN
      ? withEmployeePersona(tafsirSpec.buildSystemInstruction(chatMode, requestedModel, { referenceContext: ctx.referenceContext, youtubeSearchCtx, webSearchCtx, archiveSearchCtx, turathSearchCtx, scholarSearchCtx, scopusSearchCtx }), employee)
      : systemInstruction;
    if (ytVideos.length) send({ videos: ytVideos });
    if (webResults.length) send({ webResults });
    if (archiveResults.length) send({ archiveResults });
    if (turathResults.length) send({ turathResults });
    if (scholarResults.length) send({ scholarResults });
    if (scopusResults.length) send({ scopusResults });

    // Penjaga chunk: potongan terlambat dari percobaan yang sudah ditinggalkan
    // (mis. iterator Gemini setelah watchdog) dibuang agar tidak tercampur.
    // Teks yang SUDAH terkirim ke pengguna tidak pernah dibuang: tidak ada
    // event reset, dan kegagalan setelah teks terkirim mengakhiri jawaban
    // dengan teks itu + tanda tangan, bukan pesan penahan. Tail-guard menahan
    // fragmen terakhir yang belum utuh supaya deadline yang memutus stream di
    // tengah kata/entri pustaka tidak menampilkan kata terputus ke pengguna.
    tailGuard = createStreamTailGuard((text, m) => {
      streamedText += text;
      send({ chunk: text, text, model: m });
    }, { requireClosing: true, employee });
    let attempt = 0;
    const makeGuardedChunk = (transform) => {
      const mine = ++attempt;
      return (t, m) => {
        if (mine !== attempt) return;
        const text = transform ? transform(t) : t;
        if (text) { receivedText += text; tailGuard.push(text, m); }
      };
    };
    let out;
    try {
      out = await runInitialAnswerChain({
        requestedModel, systemInstruction, slimInstruction, messages, stream: true,
        makeOnChunk: () => makeGuardedChunk(),
        deadlineAt,
      });
    } catch (e) {
      if (receivedText.trim()) {
        console.log("[Chat Stream] Provider gagal setelah teks terkirim; pertahankan teks parsial + tanda tangan:", (e && e.message) || e);
        // Teks final ternormalisasi mengganti gabungan chunk di klien.
        send({ final: true, text: ensureSignedReply(receivedText, employee, true, true), employee });
        send({ done: true, employee });
        return res.end();
      }
      console.log("[Chat Stream] Semua provider gagal/tidak ada key, kirim pesan penahan. Terakhir:", (e && e.message) || e);
      sendHoldingMessage(send, employee);
      return res.end();
    }
    // Penegakan >=1.000 kata: chunk lanjutan dikirim live sebelum tanda
    // tangan, diawali pemisah paragraf pada chunk lanjutan pertama.
    let extensionStarted = false;
    const makeExtensionOnChunk = () => makeGuardedChunk((t) => {
      if (!extensionStarted) { extensionStarted = true; return "\n\n" + t; }
      return t;
    });
    send({ debug: "initial-done", bodyWords: countBodyWords(out.reply || "", employee), partial: !!out.partial });
    // Jaring pengaman Tahbeer: badan awal sudah >=1.000 kata = kirim final
    // ternormalisasi SEKARANG dan tutup stream. Ronde pendalaman ekstra
    // terbukti membuat function mati sebelum event final (uji live 18 Des:
    // stream putus 12-27 dtk, kartu tanpa penutup). Penutup dipulihkan
    // deterministik oleh ensureSignedReply/normalisasi.
    if (countBodyWords(out.reply || "", employee) >= MIN_ANSWER_WORDS) {
      const signed = ensureSignedReply(out.reply, employee, !!(out.partial || endsWithDanglingFragment(out.reply)), true);
      send({ final: true, text: signed, employee, model: out.usedModel });
      send({ done: true, model: out.usedModel, employee });
      return res.end();
    }
    // Final sementara ternormalisasi dikirim SEBELUM pendalaman: bila
    // function dibunuh batas durasi di tengah ronde, kartu pengguna sudah
    // memuat penutup lengkap + tanda tangan + footer, bukan teks mentah.
    // Chunk pendalaman tidak di-stream agar tidak menempel sesudah tanda
    // tangan; teks final hasil pendalaman menggantikannya utuh.
    send({ final: true, text: ensureSignedReply(out.reply, employee, true, true), employee, model: out.usedModel });
    let final;
    try {
      final = await ensureMinimumWords({
      reply: out.reply, usedModel: out.usedModel, partial: out.partial, employee, messages,
      requestedModel, systemInstruction, slimInstruction, stream: true, makeExtensionOnChunk: null,
      onExtensionStart: () => tailGuard.startExtension(), deadlineAt, requireClosing: true,
      });
    } catch (e) {
      console.error("[Chat Stream] ensureMinimumWords gagal; kirim final dari teks yang ada:", (e && e.message) || e);
      const fallback = (receivedText && receivedText.trim()) ? receivedText : out.reply;
      send({ final: true, text: ensureSignedReply(fallback, employee, true, true), employee });
      send({ done: true, employee });
      return res.end();
    }
    send({ debug: "ensure-done", bodyWords: final.wordCount, rounds: final.rounds });
    const finalText = final.extended ? final.reply : out.reply;
    if (!final.reply || !final.reply.trim()) { sendHoldingMessage(send, employee); return res.end(); }
    // TEKS FINAL MENGGANTI TAMPILAN: gabungan chunk streaming hanya
    // pratinjau live; kartu selesai wajib menampilkan teks final
    // ternormalisasi (urutan penutup, dedupe, pemulihan penutup,
    // perkenalan nama, elipsis) persis seperti yang dihitung server.
    const finalSigned = ensureSignedReply(final.reply, employee, !!(final.partial || endsWithDanglingFragment(finalText)), true);
    console.log(`[Chat Stream] Teks final: badan=${countBodyWords(finalSigned, employee)} kata, penutup=${JSON.stringify(missingAnswerClosing(finalSigned))}.`);
    send({ final: true, text: finalSigned, employee, model: final.usedModel });
    send({ done: true, model: final.usedModel, employee });
    return res.end();
  } catch (error) {
    console.error("Chat Stream API Error:", error);
    if (res.writableEnded) return;
    if (!gatePassed) { send({ error: error.message || "Internal Server Error" }); return res.end(); }
    if (receivedText.trim() && tailGuard) {
      // Jawaban substantif sudah tampil: tutup dengan teks final
      // ternormalisasi, jangan ganti dengan pesan penahan.
      send({ final: true, text: ensureSignedReply(receivedText, employee, true, true), employee });
      send({ done: true, employee });
      return res.end();
    }
    sendHoldingMessage(send, employee);
    return res.end();
  }
});

// ===== EVALUATE (TAHSIN) — DETEKSI HURUF + KOREKSI VN =====
app.post("/api/evaluate", async (req, res) => {
  try {
    const { base64Audio, mimeType, confirmedSurah, confirmedAyah, mcpText, mcpTajwid } = req.body;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "Gemini API key tidak dikonfigurasi" });
    const { GoogleGenAI } = require("@google/genai");
    const ai = new GoogleGenAI({ apiKey });
    
    // 28 huruf Hijaiyah mapping
    const HIJAIYAH = {
      "ا":{n:"Alif",v:"001"},"ب":{n:"Ba",v:"002"},"ت":{n:"Ta",v:"003"},"ث":{n:"Tsa",v:"004"},
      "ج":{n:"Jim",v:"005"},"ح":{n:"Ha",v:"006"},"خ":{n:"Kha",v:"007"},"د":{n:"Dal",v:"008"},
      "ذ":{n:"Dzal",v:"009"},"ر":{n:"Ra",v:"010"},"ز":{n:"Za",v:"011"},"س":{n:"Sin",v:"012"},
      "ش":{n:"Syin",v:"013"},"ص":{n:"Shad",v:"014"},"ض":{n:"Dhad",v:"015"},"ط":{n:"Tha",v:"016"},
      "ظ":{n:"Zha",v:"017"},"ع":{n:"Ain",v:"018"},"غ":{n:"Ghain",v:"019"},"ف":{n:"Fa",v:"020"},
      "ق":{n:"Qaf",v:"021"},"ك":{n:"Kaf",v:"022"},"ل":{n:"Lam",v:"023"},"م":{n:"Mim",v:"024"},
      "ن":{n:"Nun",v:"025"},"و":{n:"Waw",v:"026"},"ه":{n:"Ha",v:"027"},"ي":{n:"Ya",v:"028"},
    };
    
    const prompt = `Evaluasi rekaman Surah ${confirmedSurah}:${confirmedAyah}. Teks: ${mcpText}. Tajwid: ${mcpTajwid}.
    
OUTPUT WAJIB dalam JSON format ini:
{
  "status": "Mumtaz/Lahn Khafy/Lahn Jaly",
  "detail": "penjelasan detail kesalahan",
  "makhraj": "posisi makhraj yang benar",
  "sifat": "sifat huruf yang benar",
  "hurufSalah": ["ت","ذ"],
  "matan": "teks Arab Matan Jazariyah",
  "terjemahMatan": "terjemahan matan"
}

Hanya return JSON, tanpa teks lain.`;

    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: { parts: [{ inlineData: { mimeType, data: base64Audio } }, { text: prompt }] }
    });

    // Parse response — handle non-JSON gracefully
    let rawText = (result.text || "").trim();
    // Remove markdown code blocks if present
    rawText = rawText.replace(/^```(?:json)?\s*|\s*```$/g, '');
    
    let evalData = {};
    try {
      evalData = JSON.parse(rawText);
    } catch {
      // Fallback: extract from text
      const hurufMatch = rawText.match(/hurufSalah["\s:\[\]]*\[(.*?)\]/);
      const statusMatch = rawText.match(/(Mumtaz|Lahn\s*(Jaly|Khafy))/i);
      evalData = {
        status: statusMatch?.[0] || 'Lahn Khafy',
        detail: rawText.slice(0, 500),
        makhraj: '',
        sifat: '',
        hurufSalah: hurufMatch ? hurufMatch[1].replace(/["']/g, '').split(/[,\s]+/).filter(Boolean) : [],
        matan: '',
        terjemahMatan: '',
      };
    }
    const koreksiVn = [];
    if (evalData.hurufSalah && Array.isArray(evalData.hurufSalah)) {
      for (const h of evalData.hurufSalah) {
        if (HIJAIYAH[h]) koreksiVn.push({ huruf: h, nama: HIJAIYAH[h].n, vn: HIJAIYAH[h].v });
      }
    }
    res.json({ ...evalData, koreksiVn });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ===== DEEP RESEARCH =====
const researchTasks = {};
app.post("/api/research/start", async (req, res) => {
  try {
    const { topic, userEmail, userTier } = req.body;
    if (!topic) return res.status(400).json({ error: "Topik wajib" });
    
    // Premium only
    if (userTier !== "Berbayar") {
      return res.status(403).json({ error: "Deep Research hanya untuk pengguna Premium" });
    }
    
    const id = "res_" + Date.now();
    const now = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const task = {
      id, topic, status: "running", progress: 0, currentStage: "Menginisialisasi agen riset...",
      logs: [`[${now()}] 🚀 Agen Deep Research diaktifkan`],
      steps: [
        { name: "Analisis Topik", status: "pending", detail: "Menunggu..." },
        { name: "Pencarian Referensi", status: "pending", detail: "Menunggu..." },
        { name: "Penyusunan Prompt", status: "pending", detail: "Menunggu..." },
        { name: "Koneksi ke Sumopod AI", status: "pending", detail: "Menunggu..." },
        { name: "Generasi Konten", status: "pending", detail: "Menunggu..." }
      ],
      result: ""
    };
    researchTasks[id] = task;
    
    // Run async
    (async () => {
      try {
        // STEP 1: Analisis topik
        task.steps[0].status = "running"; task.steps[0].detail = "Memecah kata kunci...";
        task.currentStage = "Menganalisis topik..."; task.progress = 5;
        task.logs.push(`[${now()}] 📝 Topik: "${topic}"`);
        const keywords = topic.toLowerCase().split(/\s+/).filter(w => w.length > 2);
        await new Promise(r => setTimeout(r, 400));
        task.steps[0].status = "completed"; task.steps[0].detail = `${keywords.length} kata kunci teridentifikasi`;
        task.logs.push(`[${now()}] ✅ Analisis topik selesai — ${keywords.length} kata kunci`);

        // STEP 2: Cari referensi
        task.steps[1].status = "running"; task.steps[1].detail = "Mencocokkan dengan database...";
        task.currentStage = "Mencari referensi..."; task.progress = 15;
        const kitabRefs = quranicaLibrary.filter(item => {
          const t = (item.title || "").toLowerCase();
          const c = (item.content || "").toLowerCase();
          return keywords.some(kw => t.includes(kw) || c.includes(kw));
        }).slice(0, 5);
        const portalRefs = rujukanLibrary.filter(r => {
          const t = (r.title || "").toLowerCase();
          const d = (r.description || "").toLowerCase();
          const cat = (r.category || "").toLowerCase();
          return keywords.some(kw => t.includes(kw) || d.includes(kw) || cat.includes(kw));
        }).slice(0, 5);
        await new Promise(r => setTimeout(r, 300));
        task.steps[1].status = "completed";
        task.steps[1].detail = `${kitabRefs.length} kitab + ${portalRefs.length} portal ditemukan`;
        task.logs.push(`[${now()}] 📚 ${kitabRefs.length} kitab relevan ditemukan`);
        if (portalRefs.length > 0) task.logs.push(`[${now()}] 🌐 ${portalRefs.length} portal/jurnal relevan ditemukan`);
        
        // STEP 3: Susun prompt
        task.steps[2].status = "running"; task.steps[2].detail = "Merangkai prompt akademik...";
        task.currentStage = "Menyusun prompt..."; task.progress = 25;
        let refContext = "";
        if (kitabRefs.length > 0) {
          refContext += "\nREFERENSI KITAB DARI PERPUSTAKAAN:\n" + kitabRefs.map(r => `- ${r.title} (${r.author}) [Sumber: ${r.externalLink || r.uri}]`).join("\n");
        }
        if (portalRefs.length > 0) {
          refContext += "\nREFERENSI PORTAL/JURNAL:\n" + portalRefs.map(r => `- ${r.title} [Akses: ${r.url || r.uri}]`).join("\n");
        }
        const prompt = `Riset singkat tentang: "${topic}" dalam konteks Islam, Al-Quran, Hadits, dan Tafsir.\n${refContext}\n\nTULIS SINGKAT & PADAT (maks 3-4 paragraf per bagian):\n\n## Ringkasan\n- Inti permasalahan (2-3 kalimat)\n\n## Dalil & Landasan\n- 1-2 ayat Al-Quran relevan (teks Arab + terjemah)\n- 1-2 hadits shahih (teks + perawi)\n- Ringkasan pendapat ulama (cukup 2 mazhab)\n${kitabRefs.length > 0 ? '- GUNAKAN referensi kitab di atas sebagai sumber.\n' : ''}\n## Analisis\n- Poin kunci (3-5 bullet points)\n- Relevansi kontemporer (1 paragraf)\n\n## Kesimpulan\n- Jawaban ringkas (2-3 kalimat)\n\n## Referensi\n- 3 sumber utama dari perpustakaan Quranica AI\n${portalRefs.length > 0 ? '- Cantumkan minimal 1 portal/jurnal dari daftar.\n' : ''}\nFORMAT: Markdown, Bahasa Indonesia ringkas. Langsung ke inti.`;
        await new Promise(r => setTimeout(r, 200));
        task.steps[2].status = "completed"; task.steps[2].detail = `Prompt ${prompt.length} karakter`;
        task.logs.push(`[${now()}] ✍️ Prompt tersusun — ${prompt.length} karakter`);

        // STEP 4: Koneksi Sumopod
        task.steps[3].status = "running"; task.steps[3].detail = "Menghubungi server AI...";
        task.currentStage = "Mengirim ke Sumopod..."; task.progress = 40;
        const sumopodKey = process.env.SUMOPOD_API_KEY;
        if (!sumopodKey) throw new Error("SUMOPOD_API_KEY tidak dikonfigurasi");
        const t0 = Date.now();
        const resp = await fetch("https://ai.sumopod.com/v1/chat/completions", {
          method: "POST", headers: { "Content-Type": "application/json", "Authorization": `Bearer ${sumopodKey}` },
          body: JSON.stringify({ model: "deepseek-v4-pro", messages: [{ role: "user", content: prompt }] })
        });
        if (!resp.ok) throw new Error(`Sumopod HTTP ${resp.status}`);
        task.steps[3].status = "completed";
        task.steps[3].detail = `Terhubung (${Date.now() - t0}ms)`;
        task.logs.push(`[${now()}] 🔗 Terhubung ke Sumopod Deepseek — ${Date.now() - t0}ms`);

        // STEP 5: Generasi konten
        task.steps[4].status = "running"; task.steps[4].detail = "AI sedang menulis...";
        task.currentStage = "AI menulis..."; task.progress = 55;
        const data = await resp.json();
        const result = data.choices?.[0]?.message?.content || "";
        if (!result) throw new Error("Sumopod mengembalikan respons kosong");
        task.steps[4].status = "completed";
        task.steps[4].detail = `${result.length} karakter dihasilkan`;
        task.logs.push(`[${now()}] 🎯 Konten dihasilkan — ${result.length} karakter`);
        
        task.result = result; task.status = "completed"; task.progress = 100;
        task.currentStage = "✅ Riset selesai";
        task.logs.push(`[${now()}] 🏁 Deep Research selesai dalam ${Date.now() - parseInt(id.replace('res_',''))}ms`);
      } catch(e) {
        task.status = "error"; task.result = e.message;
      }
    })();
    
    res.json({ id });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.get("/api/research/status/:id", (req, res) => {
  const task = researchTasks[req.params.id];
  if (!task) return res.status(404).json({ error: "Sesi tidak ditemukan" });
  res.json(task);
});

// ===== SERVE STATIC FRONTEND =====
app.use(express.static(path.join(__dirname, "..", "dist")));
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API route not found" });
  res.sendFile(path.join(__dirname, "..", "dist", "index.html"));
});

module.exports = app;

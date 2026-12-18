/**
 * Quranica AI - Official API Client (TypeScript / JavaScript)
 * 
 * Client ini memudahkan integrasi dan cross-check data antara Quranica AI
 * dengan aplikasi eksternal (seperti Quranica Library).
 */

import type { EmployeeFeature, QuranicaEmployee } from './employees';

export interface McpServer {
  id: string;
  name: string;
  url: string;
  type: "local-virtual" | "sse" | "http";
  status: "connected" | "disconnected";
  description: string;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: any;
}

export interface ResearchStep {
  name: string;
  status: "pending" | "running" | "completed" | "failed";
  detail: string;
  result?: string;
}

export type { EmployeeFeature, QuranicaEmployee };

export interface ResearchTask {
  id: string;
  topic: string;
  status: "idle" | "running" | "completed" | "failed";
  progress: number;
  currentStage: string;
  logs: string[];
  steps: ResearchStep[];
  result: string;
}

/**
 * Video kajian YouTube yang dikembalikan backend bersama jawaban chat
 * (POST /api/chat: field `videos`; SSE /api/chat/stream: event `{"videos": [...]}`).
 */
export interface YouTubeVideo {
  videoId: string;
  title: string;
  channel: string;
  channelId?: string;
  publishedAt?: string;
  url: string;
  description?: string;
  /** Tautan arsip Wayback Machine sebagai cadangan bila link utama mati. */
  backupLink?: string;
  /** Hasil HEAD check link utama (true = hidup; undefined = tidak dicek). */
  linkLive?: boolean;
}

/**
 * Hasil pencarian web ber-link yang dikembalikan backend bersama jawaban chat
 * (POST /api/chat: field `webResults`; SSE /api/chat/stream: event `{"webResults": [...]}`).
 */
export interface WebResult {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  rank?: number;
  /** Tautan arsip Wayback Machine sebagai cadangan bila link utama mati. */
  backupLink?: string;
  /** Hasil HEAD check link utama (true = hidup, false = mati; undefined = tidak dicek). */
  linkLive?: boolean;
}

/**
 * Satu hasil cross-check referensi dari keluarga sumber verifikasi
 * (Internet Archive, Turath/Waqfeya, Google Scholar, Scopus). Bentuk sama
 * untuk keempatnya supaya kartu UI bisa dipakai bersama; `source` membedakan
 * keluarga sumbernya. `backupLink` selalu ada (Wayback) — bila link utama
 * mati, cadangan inilah yang menjadi sitasi.
 */
export interface CrossCheckResult {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  author?: string;
  year?: string;
  journal?: string;
  doi?: string;
  rank?: number;
  source: "internet-archive" | "turath" | "google-scholar" | "scopus";
  backupLink?: string;
  linkLive?: boolean;
}

export type ArchiveResult = CrossCheckResult;
export type TurathResult = CrossCheckResult;
export type ScholarResult = CrossCheckResult;
export type ScopusResult = CrossCheckResult;

export class QuranicaApiClient {
  private baseUrl: string;

  constructor(baseUrl: string = "") {
    // Jika berjalan di browser, default ke origin yang sama
    this.baseUrl = baseUrl || (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");
  }

  /**
   * --- 1. MODEL CONTEXT PROTOCOL (MCP) SERVICES ---
   */

  /**
   * Mengambil daftar server MCP yang terdaftar di sistem.
   */
  async getMcpServers(): Promise<McpServer[]> {
    const res = await fetch(`${this.baseUrl}/api/mcp/servers`);
    if (!res.ok) throw new Error("Gagal mengambil daftar server MCP.");
    return res.json();
  }

  /**
   * Mendaftarkan server MCP baru (misalnya Quranica Library).
   */
  async registerMcpServer(name: string, url: string, description?: string): Promise<McpServer> {
    const res = await fetch(`${this.baseUrl}/api/mcp/servers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url, description })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Gagal mendaftarkan server MCP.");
    }
    return res.json();
  }

  /**
   * Menghapus koneksi server MCP berdasarkan ID.
   */
  async deleteMcpServer(id: string): Promise<{ success: boolean }> {
    const res = await fetch(`${this.baseUrl}/api/mcp/servers/${id}`, {
      method: "DELETE"
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Gagal menghapus server MCP.");
    }
    return res.json();
  }

  /**
   * Melakukan handshake inisialisasi / koneksi ke server MCP.
   */
  async connectMcpServer(url: string, type: string): Promise<any> {
    const res = await fetch(`${this.baseUrl}/api/mcp/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, type })
    });
    if (!res.ok) throw new Error("Handshake ke node MCP gagal.");
    return res.json();
  }

  /**
   * Mengeksekusi perintah/tool yang disediakan oleh server MCP tertentu.
   */
  async queryMcpTool(url: string, toolName: string, args: any, type: string): Promise<any> {
    const res = await fetch(`${this.baseUrl}/api/mcp/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, toolName, arguments: args, type })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Eksekusi tool MCP gagal.");
    }
    return res.json();
  }

  /**
   * --- 2. DEEP RESEARCH (KAJIAN MENDALAM) SERVICES ---
   */

  /**
   * Memulai riset atau kajian mendalam akademis baru berdasarkan topik.
   */
  async startDeepResearch(topic: string, userEmail?: string, userTier?: string): Promise<{ id: string }> {
    const res = await fetch(`${this.baseUrl}/api/research/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, userEmail, userTier })
    });
    if (!res.ok) {
      const ct = res.headers.get("content-type") || "";
      const errText = ct.includes("json") ? (await res.json()).error : await res.text().then(t => t.slice(0, 200));
      throw new Error(errText || "Gagal memulai Deep Research.");
    }
    return res.json();
  }

  /**
   * Memonitor status dan progres pengerjaan Deep Research secara real-time.
   */
  async getResearchStatus(id: string): Promise<ResearchTask> {
    const res = await fetch(`${this.baseUrl}/api/research/status/${id}`);
    if (!res.ok) throw new Error("Sesi riset tidak ditemukan.");
    return res.json();
  }

  /**
   * --- 3. CHAT & TANYA JAWAB (GOOGLE GEMINI API) ---
   */

  /**
   * Mengirim pesan ke asisten AI Google Gemini API untuk kajian tafsir, hadits, dan maqashid syariah.
   */
  async sendChatMessage(
    messages: { role: string; content: string }[],
    mode: 'tafsir' | 'master' | 'maqashid' | 'genz' | 'deep_research' = 'tafsir',
    userTier?: string,
    model: string = 'gemini-3.8-flash',
    employeeId?: string,
    feature?: EmployeeFeature
  ): Promise<{ reply: string; usedModel?: string; employee?: QuranicaEmployee; holding?: boolean; videos?: YouTubeVideo[]; webResults?: WebResult[]; archiveResults?: CrossCheckResult[]; turathResults?: CrossCheckResult[]; scholarResults?: CrossCheckResult[]; scopusResults?: CrossCheckResult[] }> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, mode, userTier: userTier || 'Berbayar', model, employeeId, feature })
    });
    if (!res.ok) {
      const ct = res.headers.get("content-type") || "";
      const errText = ct.includes("json") ? (await res.json()).error : await res.text().then(t => t.slice(0, 200));
      throw new Error(errText || "Gagal mengirim pesan chat.");
    }
    return res.json();
  }

  /**
   * Streaming pesan chat secara real-time via Server-Sent Events (SSE) layaknya Gemini web.
   */
  async streamChatMessage(
    messages: { role: string; content: string }[],
    mode: 'tafsir' | 'master' | 'maqashid' | 'genz' | 'deep_research' = 'tafsir',
    userTier?: string,
    model: string = 'gemini-3.1-flash-lite',
    onChunk?: (chunk: string, activeModel?: string) => void,
    onDone?: (activeModel?: string, employee?: QuranicaEmployee) => void,
    onError?: (errorMsg: string) => void,
    uid?: string,
    onVideos?: (videos: YouTubeVideo[]) => void,
    onWebResults?: (results: WebResult[]) => void,
    onArchiveResults?: (results: CrossCheckResult[]) => void,
    onTurathResults?: (results: CrossCheckResult[]) => void,
    onScholarResults?: (results: CrossCheckResult[]) => void,
    onScopusResults?: (results: CrossCheckResult[]) => void,
    employeeId?: string,
    onEmployee?: (employee: QuranicaEmployee) => void,
    onHolding?: (holdingText: string, employee?: QuranicaEmployee) => void,
    onReset?: () => void,
    feature?: EmployeeFeature,
    onReplace?: (finalText: string, activeModel?: string) => void
  ): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, mode, userTier: userTier || 'Berbayar', model, uid, employeeId, feature })
    });

    if (!res.ok) {
      const ct = res.headers.get("content-type") || "";
      const errText = ct.includes("json") ? (await res.json()).error : await res.text().then(t => t.slice(0, 200));
      const msg = errText || "Gagal memulai streaming chat.";
      onError?.(msg);
      throw new Error(msg);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error("Browser tidak mendukung streaming HTTP response.");
    }

    const decoder = new TextDecoder("utf-8");
    let accumulatedText = "";
    let detectedModel = model;
    let detectedEmployee: QuranicaEmployee | undefined;
    let buffer = "";
    let isDoneDispatched = false;

    const dispatchDone = (m?: string) => {
      if (!isDoneDispatched) {
        isDoneDispatched = true;
        onDone?.(m || detectedModel, detectedEmployee);
      }
    };

    const processPayload = (payload: any) => {
      if (payload.employee && typeof payload.employee === "object") {
        detectedEmployee = payload.employee as QuranicaEmployee;
        onEmployee?.(detectedEmployee);
      }
      if (payload.model) detectedModel = payload.model;
      if (payload.reset) {
        // Aturan keras: teks substantif yang sudah tampil tidak pernah
        // dibuang. Reset hanya berlaku bila belum ada teks apa pun.
        if (!accumulatedText.trim()) onReset?.();
        return;
      }
      if (payload.holding) {
        // Pesan penahan hanya untuk keadaan tanpa jawaban substantif. Bila
        // teks jawaban sudah ter-stream, pertahankan teks itu (tambahkan
        // tanda tangan karyawan bila belum ada) dan abaikan penahan.
        if (accumulatedText.trim()) {
          if (detectedEmployee) {
            const signature = `— ${detectedEmployee.name}, ${detectedEmployee.role} (karyawan AI Quranica)`;
            if (!accumulatedText.replace(/\s+$/, "").endsWith(signature)) {
              const chunk = `\n\n${signature}`;
              accumulatedText += chunk;
              onChunk?.(chunk, detectedModel);
            }
          }
          if (payload.done) dispatchDone(detectedModel);
          return;
        }
        const holdingText = payload.chunk !== undefined ? payload.chunk : payload.text;
        if (typeof holdingText === "string" && holdingText) {
          accumulatedText = holdingText;
          // Pemanggil lama tanpa onHolding tetap menerima pesan penahan
          // sebagai jawaban biasa lewat onChunk.
          if (onHolding) onHolding(holdingText, detectedEmployee);
          else onChunk?.(holdingText, detectedModel);
        }
        if (payload.done) dispatchDone(detectedModel);
        return;
      }
      if (payload.error) {
        onError?.(payload.error);
        throw new Error(payload.error);
      }
      if (Array.isArray(payload.videos) && payload.videos.length > 0) {
        onVideos?.(payload.videos);
      }
      if (Array.isArray(payload.webResults) && payload.webResults.length > 0) {
        onWebResults?.(payload.webResults);
      }
      if (Array.isArray(payload.archiveResults) && payload.archiveResults.length > 0) {
        onArchiveResults?.(payload.archiveResults);
      }
      if (Array.isArray(payload.turathResults) && payload.turathResults.length > 0) {
        onTurathResults?.(payload.turathResults);
      }
      if (Array.isArray(payload.scholarResults) && payload.scholarResults.length > 0) {
        onScholarResults?.(payload.scholarResults);
      }
      if (Array.isArray(payload.scopusResults) && payload.scopusResults.length > 0) {
        onScopusResults?.(payload.scopusResults);
      }
      if (payload.final && typeof payload.text === "string" && payload.text) {
        // Teks final ternormalisasi dari server adalah satu-satunya sumber
        // kebenaran tampilan kartu: ganti gabungan chunk streaming.
        accumulatedText = payload.text;
        onReplace?.(payload.text, detectedModel);
        if (payload.done) dispatchDone(detectedModel);
        return;
      }
      const chunkText = payload.chunk !== undefined ? payload.chunk : payload.text;
      if (chunkText) {
        accumulatedText += chunkText;
        onChunk?.(chunkText, detectedModel);
      }
      if (payload.done) {
        dispatchDone(detectedModel);
      }
    };

    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const rawJson = trimmed.slice(5).trim();
      if (!rawJson) return;
      let payload: any;
      try {
        payload = JSON.parse(rawJson);
      } catch {
        return; // frame tak lengkap/bukan JSON: abaikan
      }
      processPayload(payload);
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        // Split on single newlines to process SSE data frames as soon as they reach the browser
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          processLine(line);
        }
      }

      // Pastikan sisa buffer terakhir jika ada diproses
      if (buffer.trim()) {
        processLine(buffer);
      }
    } finally {
      reader.releaseLock();
    }

    dispatchDone(detectedModel);
    return accumulatedText;
  }

  /**
   * --- 4. KUOTA & PATUNGAN PENELITIAN SERVICES ---
   */

  /**
   * Memeriksa kuota chat terkini berdasarkan Alamat IP dan status login pengguna.
   */
  async getQuotaStatus(uid?: string): Promise<{
    ip: string;
    isLoggedIn: boolean;
    tier: "Reguler" | "Premium" | "Platinum" | "Guest";
    limit: number | "unlimited";
    used: number;
    remaining: number | "unlimited";
    period: "lifetime" | "monthly" | "daily" | "unlimited";
    canDeepResearch: boolean;
  }> {
    const url = uid 
      ? `${this.baseUrl}/api/user/quota?uid=${encodeURIComponent(uid)}`
      : `${this.baseUrl}/api/user/quota`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error("Gagal mengambil status kuota.");
    }
    return res.json();
  }

  /**
   * Mengirimkan konfirmasi infaq / patungan penelitian untuk upgrade akun ke Premium/Platinum.
   */
  async submitPatunganPayment(payload: {
    uid: string;
    email: string;
    donorName?: string;
    tier: "Premium" | "Platinum";
    amount: number;
    paymentMethod: string;
    niat?: string;
  }): Promise<{
    success: boolean;
    user: any;
    quota: any;
    message?: string;
  }> {
    const res = await fetch(`${this.baseUrl}/api/payment/patungan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Gagal memproses donasi patungan penelitian.");
    }
    return res.json();
  }
}

export const apiClient = new QuranicaApiClient();

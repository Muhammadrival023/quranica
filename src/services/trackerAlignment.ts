/**
 * trackerAlignment.ts — Pelacak Bacaan Real-Time (word-level alignment)
 *
 * Port TypeScript dari mesin alignment repo upstream:
 *   yayaiu6/Real-Time-Quran-recitation-tracker-System (MIT License)
 *   Copyright (c) 2025 yahya mahrouf
 *   https://github.com/yayaiu6/Real-Time-Quran-recitation-tracker-System
 *
 * Algoritma mengikuti pendekatan Tarteel AI yang dipakai upstream
 * (fuzzy matching berbasis teks, BUKAN Dynamic Time Warping akustik):
 *   1. Normalisasi teks Arab (buang harakat/tatweel, samakan huruf)
 *   2. Segmentasi sliding-window + skor Levenshtein (alpha 0.7, beta 0.3)
 *   3. Needleman-Wunsch word alignment (biaya hapus/sisip 0.8, ambang kata 0.7)
 *   4. Mode ganda: tracking (jendela lokal) / search (seluruh ayat)
 *   5. Analisis urutan: loncat kata, mundur jauh, tidak cocok dengan ayat
 *
 * ADAPTASI terhadap upstream (dicatat jujur, bukan disembunyikan):
 * - Upstream melacak SATU HALAMAN mushaf (indeks kata global se-Quran).
 *   Quranica melacak SATU AYAT (tab Tahsin memilih surah+ayat), jadi
 *   "halaman" di sini = ayat target; indeks kata bersifat lokal per ayat.
 * - Mode search upstream memakai ayat utuh sebagai segmen; di sini search
 *   memakai sliding-window di seluruh ayat karena transkrip yang dibaca
 *   biasanya hanya sebagian ayat.
 * - Ambang loncat upstream 12 kata (skala halaman) diadaptasi menjadi
 *   5 kata (skala ayat) — loncat 12 kata di satu ayat sudah berarti
 *   melewatkan sebagian besar ayat.
 * - ASR upstream (Groq Whisper API / NeMo Conformer-CTC) TIDAK di-port:
 *   model NeMo ~130 MB tidak bisa jalan di Vercel serverless dan Whisper
 *   butuh GROQ_API_KEY. Sebagai gantinya dipakai Web Speech API browser
 *   (SpeechRecognition, lang ar-SA) — lihat RealTimeTracker.tsx.
 *   Follow-up: endpoint /api/tracker-transcribe berbasis Groq Whisper
 *   bila nanti tersedia GROQ_API_KEY.
 *
 * Lisensi MIT upstream mengizinkan port ini dengan syarat pemberitahuan
 * hak cipta di atas tetap disertakan — jangan hapus header ini.
 */

export type WordStatus = 'pending' | 'correct' | 'unsure' | 'wrong' | 'missed';
export type AlignmentType = 'match' | 'insert' | 'delete';
export type TrackerMode = 'tracking' | 'search';

export interface VerseWord {
  /** posisi kata di dalam ayat (0-based) */
  index: number;
  /** kata asli bertanda baca (untuk tampilan) */
  display: string;
  /** kata ternormalisasi (untuk pencocokan) */
  normalized: string;
}

export interface AlignmentMatch {
  spokenWord: string | null;
  /** indeks kata Quran (null bila kata tambahan dari pembaca) */
  quranIndex: number | null;
  similarity: number;
  /** "match" = kata berpasangan; "insert" = kata tambahan terucap;
   *  "delete" = kata Quran terlewat (upstream memakai nama yang sama) */
  type: AlignmentType;
  isCorrect: boolean;
}

export interface AlignmentResult {
  matches: AlignmentMatch[];
  confidence: number;
  furthestIndex: number;
  segmentScore: number;
  mode: TrackerMode;
}

export interface SequenceAlert {
  type: 'skip' | 'page_mismatch' | 'backwards';
  severity: 'warning' | 'error';
  message: string;
  details: Record<string, unknown>;
}

export interface TrackerStats {
  accuracy: number;
  correct: number;
  unsure: number;
  wrong: number;
  missed: number;
  attempted: number;
  progress: number;
  level: 'Mumtaz' | 'Jayyid Jiddan' | 'Jayyid' | 'Perlu Latihan';
  wordsToRepeat: string[];
}

/** Konstanta disalin dari upstream AlignmentConfig + config.py (nilai efektif app.py). */
export const TRACKER_CONFIG = {
  ALPHA: 0.7,
  BETA: 0.3,
  SEGMENT_THRESHOLD: 0.5,
  WORD_THRESHOLD: 0.7,
  DELETE_COST: 0.8,
  INSERT_COST: 0.8,
  WINDOW_SIZE: 40,
  BACKWARD_MARGIN: 15,
  CONFIDENCE_THRESHOLD: 0.3,
  MAX_LOW_CONFIDENCE_CHUNKS: 3,
  MIN_SEGMENT_WORDS: 5,
  MAX_SEGMENT_WORDS: 25,
  SEGMENT_STRIDE: 3,
  /** Adaptasi skala ayat (upstream: 12 kata skala halaman). */
  SKIP_MIN_WORDS: 5,
  BACKWARDS_TOLERANCE: 3,
  LOW_CONFIDENCE_THRESHOLD: 0.3,
  MIN_SEGMENT_SCORE: 0.4,
} as const;

// ============================================================================
// Normalisasi + Levenshtein (port langsung dari quran_alignment.py)
// ============================================================================

/** Buang harakat/tatweel/tanda baca; samakan ٱ→ا, ى→ي, ة→ه. */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[^\u0621-\u063A\u0641-\u064A\s]/g, '')
    .replace(/ٱ/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

/** Jarak edit Levenshtein (DP klasik; setara python-Levenshtein). */
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array<number>(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

/** Kemiripan kata 0..1 (1 = identik). */
export function wordSimilarity(w1: string, w2: string): number {
  if (!w1 || !w2) return 0;
  const maxLen = Math.max(w1.length, w2.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(w1, w2) / maxLen;
}

/** Pecah teks ayat tampil menjadi kata-kata (display + normalisasi, indeks 1:1). */
export function buildVerseWords(displayText: string): VerseWord[] {
  return displayText
    .split(/\s+/)
    .filter(Boolean)
    .map((display, index) => ({ index, display, normalized: normalizeArabic(display) }));
}

// ============================================================================
// Frasa khusus: Basmallah + Istiatha (port SpecialPhraseHandler)
// ============================================================================

const BASMALLAH_WORDS = normalizeArabic('بسم الله الرحمن الرحيم').split(' ');
const ISTIATHA_WORDS = normalizeArabic('أعوذ بالله من الشيطان الرجيم').split(' ');

function matchesPhrase(spoken: string[], phrase: string[], threshold = 0.7): boolean {
  if (spoken.length < phrase.length) return false;
  let total = 0;
  for (let i = 0; i < phrase.length; i++) total += wordSimilarity(spoken[i], phrase[i]);
  return total / phrase.length >= threshold;
}

function startsWithPhrase(verseWords: VerseWord[], phrase: string[]): boolean {
  if (verseWords.length < phrase.length) return false;
  return phrase.every((pw, i) => verseWords[i].normalized === pw);
}

/**
 * Buang Istiatha/Basmallah yang diucapkan SEBELUM ayat.
 * PENTING: frasa TIDAK dibuang bila ayat itu sendiri diawali frasa
 * tersebut (mis. QS Al-Fatihah 1:1 ISINYA basmallah) — kalau tidak,
 * isi ayat ikut terbuang dan alignment gagal total.
 */
export function stripSpecialPhrases(
  words: string[],
  verseWords: VerseWord[] = [],
): { remaining: string[]; detected: string[] } {
  const detected: string[] = [];
  let remaining = [...words];
  if (!startsWithPhrase(verseWords, ISTIATHA_WORDS) && matchesPhrase(remaining, ISTIATHA_WORDS)) {
    detected.push('istiatha');
    remaining = remaining.slice(ISTIATHA_WORDS.length);
  }
  if (!startsWithPhrase(verseWords, BASMALLAH_WORDS) && matchesPhrase(remaining, BASMALLAH_WORDS)) {
    detected.push('basmallah');
    remaining = remaining.slice(BASMALLAH_WORDS.length);
  }
  return { remaining, detected };
}

// ============================================================================
// Segmentasi + skor (port SegmentGenerator + SegmentScorer)
// ============================================================================

interface SegmentCandidate {
  words: VerseWord[];
  text: string;
  startIndex: number;
  endIndex: number;
  score: number;
}

function generateSegmentsFromWords(words: VerseWord[]): SegmentCandidate[] {
  const segments: SegmentCandidate[] = [];
  // Ayat pendek (< 5 kata): seluruh ayat jadi satu segmen.
  if (words.length < TRACKER_CONFIG.MIN_SEGMENT_WORDS) {
    if (words.length > 0) {
      segments.push({
        words,
        text: words.map((w) => w.normalized).join(' '),
        startIndex: words[0].index,
        endIndex: words[words.length - 1].index,
        score: 0,
      });
    }
    return segments;
  }
  for (let s = 0; s < words.length; s += TRACKER_CONFIG.SEGMENT_STRIDE) {
    for (let len = TRACKER_CONFIG.MIN_SEGMENT_WORDS; len <= TRACKER_CONFIG.MAX_SEGMENT_WORDS; len++) {
      if (s + len > words.length) break;
      const segWords = words.slice(s, s + len);
      segments.push({
        words: segWords,
        text: segWords.map((w) => w.normalized).join(' '),
        startIndex: segWords[0].index,
        endIndex: segWords[segWords.length - 1].index,
        score: 0,
      });
    }
  }
  return segments;
}

function scoreSegment(spokenText: string, segmentText: string): number {
  const dist = levenshtein(spokenText, segmentText);
  const maxLen = Math.max(spokenText.length, segmentText.length);
  if (maxLen === 0) return 0;
  const normDist = dist / maxLen;
  const lengthPenalty = Math.abs(spokenText.length - segmentText.length) / maxLen;
  return Math.max(0, 1 - (TRACKER_CONFIG.ALPHA * normDist + TRACKER_CONFIG.BETA * lengthPenalty));
}

function findBestSegments(spokenText: string, candidates: SegmentCandidate[], topN = 3): SegmentCandidate[] {
  for (const c of candidates) c.score = scoreSegment(spokenText, c.text);
  return candidates
    .filter((c) => c.score >= TRACKER_CONFIG.SEGMENT_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}

// ============================================================================
// Needleman-Wunsch word alignment (port WordAligner)
// ============================================================================

export function alignWords(spokenWords: string[], segmentWords: VerseWord[]): AlignmentMatch[] {
  const m = spokenWords.length;
  const n = segmentWords.length;
  if (m === 0 || n === 0) return [];

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  dp[0][0] = 0;
  for (let j = 1; j <= n; j++) dp[0][j] = dp[0][j - 1] + TRACKER_CONFIG.INSERT_COST;
  for (let i = 1; i <= m; i++) dp[i][0] = dp[i - 1][0] + TRACKER_CONFIG.DELETE_COST;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const similarity = wordSimilarity(spokenWords[i - 1], segmentWords[j - 1].normalized);
      const matchCost = 1 - similarity;
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + matchCost,
        dp[i - 1][j] + TRACKER_CONFIG.DELETE_COST,
        dp[i][j - 1] + TRACKER_CONFIG.INSERT_COST,
      );
    }
  }

  // Backtrack
  const matches: AlignmentMatch[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i === 0) {
      j -= 1;
      matches.push({ spokenWord: null, quranIndex: segmentWords[j].index, similarity: 0, type: 'delete', isCorrect: false });
    } else if (j === 0) {
      i -= 1;
      matches.push({ spokenWord: spokenWords[i], quranIndex: null, similarity: 0, type: 'insert', isCorrect: false });
    } else {
      const similarity = wordSimilarity(spokenWords[i - 1], segmentWords[j - 1].normalized);
      const matchCost = 1 - similarity;
      if (dp[i][j] === dp[i - 1][j - 1] + matchCost) {
        matches.push({
          spokenWord: spokenWords[i - 1],
          quranIndex: segmentWords[j - 1].index,
          similarity,
          type: 'match',
          isCorrect: similarity >= TRACKER_CONFIG.WORD_THRESHOLD,
        });
        i -= 1;
        j -= 1;
      } else if (dp[i][j] === dp[i - 1][j] + TRACKER_CONFIG.DELETE_COST) {
        matches.push({ spokenWord: spokenWords[i - 1], quranIndex: null, similarity: 0, type: 'insert', isCorrect: false });
        i -= 1;
      } else {
        matches.push({ spokenWord: null, quranIndex: segmentWords[j - 1].index, similarity: 0, type: 'delete', isCorrect: false });
        j -= 1;
      }
    }
  }
  return matches.reverse();
}

// ============================================================================
// Mesin utama (port QuranAlignmentEngine.align_transcript)
// ============================================================================

export function alignTranscript(
  spokenWords: string[],
  verseWords: VerseWord[],
  anchorPos: number,
  mode: TrackerMode = 'tracking',
): AlignmentResult {
  const empty: AlignmentResult = { matches: [], confidence: 0, furthestIndex: anchorPos, segmentScore: 0, mode };
  if (spokenWords.length === 0 || verseWords.length === 0) return empty;

  const { remaining } = stripSpecialPhrases(spokenWords, verseWords);
  // Bila transkrip hanya berisi frasa khusus (belum mulai ayat), pakai
  // seluruh transkrip seperti upstream — skornya akan rendah (benar).
  const alignmentWords = remaining.length > 0 ? remaining : spokenWords;
  const spokenText = alignmentWords.join(' ');

  let candidates: SegmentCandidate[];
  if (mode === 'tracking') {
    const start = Math.max(anchorPos - TRACKER_CONFIG.BACKWARD_MARGIN, 0);
    const end = Math.min(start + TRACKER_CONFIG.WINDOW_SIZE, verseWords.length);
    candidates = generateSegmentsFromWords(verseWords.slice(start, end));
  } else {
    candidates = generateSegmentsFromWords(verseWords);
  }
  if (candidates.length === 0) return empty;

  const best = findBestSegments(spokenText, candidates, 3);
  if (best.length === 0) return empty;

  // Take the best segment and perform word-level alignment.
  // Penyimpangan kecil dari upstream: upstream me-align `spokenWords`
  // utuh (frasa khusus ikut jadi kata 'insert' tambahan); di sini yang
  // di-align adalah `alignmentWords` (sudah bersih dari frasa khusus)
  // supaya frasa pembuka tidak dihitung sebagai kesalahan baca.
  const matches = alignWords(alignmentWords, best[0].words);
  const sims = matches.filter((mm) => mm.type === 'match').map((mm) => mm.similarity);
  const confidence = sims.length > 0 ? sims.reduce((a, b) => a + b, 0) / sims.length : 0;

  let furthestIndex = anchorPos;
  for (const mm of matches) {
    if (mm.quranIndex !== null && mm.isCorrect) furthestIndex = Math.max(furthestIndex, mm.quranIndex);
  }

  return { matches, confidence, furthestIndex, segmentScore: best[0].score, mode };
}

// ============================================================================
// Analisis urutan (port SequenceAnalyzer, pesan dalam Bahasa Indonesia)
// ============================================================================

export function analyzeSequence(
  prevPos: number,
  result: AlignmentResult,
  verseWords: VerseWord[],
  consecutiveLowConfidence: number,
): SequenceAlert | null {
  const correctMatches = result.matches.filter(
    (m) => m.type === 'match' && m.isCorrect && m.quranIndex !== null,
  );

  if (correctMatches.length === 0) {
    if (
      consecutiveLowConfidence >= 3 &&
      result.confidence < TRACKER_CONFIG.LOW_CONFIDENCE_THRESHOLD &&
      result.segmentScore < TRACKER_CONFIG.MIN_SEGMENT_SCORE
    ) {
      return {
        type: 'page_mismatch',
        severity: 'error',
        message: 'Bacaan saat ini tidak cocok dengan ayat target. Pastikan Anda membaca ayat yang sama dengan yang tampil.',
        details: { confidence: result.confidence, segmentScore: result.segmentScore, consecutiveLowConfidence },
      };
    }
    return null;
  }

  const indices = correctMatches.map((m) => m.quranIndex as number);
  const minIdx = Math.min(...indices);
  const maxIdx = Math.max(...indices);

  // Loncat ke depan (melewatkan kata)
  const gap = minIdx - prevPos;
  if (gap >= TRACKER_CONFIG.SKIP_MIN_WORDS) {
    const skipped = verseWords.slice(prevPos + 1, minIdx);
    return {
      type: 'skip',
      severity: 'warning',
      message: `Anda melompati ${gap} kata (${skipped.length > 0 ? skipped.map((w) => w.display).slice(0, 3).join(' ') + '…' : ''}). Ulangi dari kata yang terlewat.`,
      details: { numWordsSkipped: gap, fromIndex: prevPos + 1, toIndex: minIdx - 1 },
    };
  }

  // Mundur jauh
  if (maxIdx < prevPos - TRACKER_CONFIG.BACKWARDS_TOLERANCE) {
    const distance = prevPos - maxIdx;
    return {
      type: 'backwards',
      severity: 'warning',
      message: `Anda mundur ${distance} kata dari posisi terakhir. Mungkin ada pengulangan — lanjutkan dari posisi benar.`,
      details: { prevPos, currentPos: maxIdx, backwardsDistance: distance },
    };
  }

  return null;
}

// ============================================================================
// Statistik + umpan balik adaptif
// ============================================================================

export function computeStats(statuses: WordStatus[], verseWords: VerseWord[]): TrackerStats {
  const correct = statuses.filter((s) => s === 'correct').length;
  const unsure = statuses.filter((s) => s === 'unsure').length;
  const wrong = statuses.filter((s) => s === 'wrong').length;
  const missed = statuses.filter((s) => s === 'missed').length;
  const attempted = correct + unsure + wrong + missed;
  const accuracy = attempted > 0 ? Math.round(((correct + unsure * 0.5) / attempted) * 100) : 0;
  const furthest = statuses.reduce((acc, s, i) => (s !== 'pending' ? Math.max(acc, i) : acc), -1);
  const progress = verseWords.length > 0 ? Math.round(((furthest + 1) / verseWords.length) * 100) : 0;
  const level: TrackerStats['level'] =
    accuracy >= 90 ? 'Mumtaz' : accuracy >= 75 ? 'Jayyid Jiddan' : accuracy >= 60 ? 'Jayyid' : 'Perlu Latihan';
  const wordsToRepeat = verseWords
    .filter((w, i) => statuses[i] === 'wrong' || statuses[i] === 'missed' || statuses[i] === 'unsure')
    .map((w) => w.display);
  return { accuracy, correct, unsure, wrong, missed, attempted, progress, level, wordsToRepeat };
}

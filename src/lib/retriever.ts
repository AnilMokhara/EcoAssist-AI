import kbData from "@/data/knowledge_base.json";
import type { Concern, KBEntry } from "./contracts";

const KB = kbData as KBEntry[];
export const THRESHOLD = 0.4; // raise = stricter, lower = more lenient

export interface Correction {
  from: string;
  to: string;
}

export interface NormalizationChange {
  from: string;
  to: string;
}

export interface EvidenceEntry {
  id: string;
  topic: string;
  category: Concern;
  score: number | null; // null for inherited follow-up context entries
  matched_terms: string[];
}

export interface RetrievalEvidence {
  mode:
    | "direct"
    | "followup"
    | "more_tips"
    | "more_tips_exhausted"
    | "blocked_no_match"
    | "blocked_guardrail_2";
  threshold: number;
  top_score: number;
  guardrail_1: "passed" | "blocked";
  guardrail_2: "passed" | "blocked" | "skipped";
  generation: "gemini" | "kb_fallback" | "none";
  concern_mode: "auto" | "manual";
  selected_concern: Concern;
  corrections: Correction[];
  normalizations: NormalizationChange[];
  filtered_tokens: string[];
  matched_entries: EvidenceEntry[];
  follow_up_parent_ids?: string[];
  shown_tips_excluded?: number;
}

const STOP = new Set(
  (
    "a an the is are was were be to of in on for and or how what why " +
    "when where which who can could do does i my me we our you your it its this that " +
    "with at from should would will way ways some any about tell please help much many " +
    "best reduce save use using make home suggest give tip tips advice idea ideas " +
    "need want get got problem issue having there here fix stop manage managing handle " +
    "handling deal properly effectively daily everyday household house"
  ).split(" ")
);

const NORM_RULES: Array<{ re: RegExp; to: string }> = [
  { re: /\bsdg(\d+)\b/gi, to: "sdg $1" },
  { re: /\bwaste[\s-]+water\b/gi, to: "wastewater" },
  { re: /\bgr[ae]y[\s-]+water\b/gi, to: "greywater" },
  { re: /\bgraywater\b/gi, to: "greywater" },
  { re: /\brain[\s-]+water\b/gi, to: "rainwater" },
];

function normalizeWithTrace(text: string): {
  normalized: string;
  normalizations: NormalizationChange[];
} {
  let normalized = text.toLowerCase();
  const normalizations: NormalizationChange[] = [];
  const seen = new Set<string>();

  for (const rule of NORM_RULES) {
    normalized = normalized.replace(rule.re, (match: string, ...args: unknown[]) => {
      const maybeGroup = args[0];
      const target =
        typeof maybeGroup === "string"
          ? rule.to.replace("$1", maybeGroup)
          : rule.to;
      if (match.toLowerCase() !== target.toLowerCase()) {
        const key = `${match.toLowerCase()}->${target.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          normalizations.push({ from: match, to: target });
        }
      }
      return target;
    });
  }

  return { normalized, normalizations };
}

const normalize = (text: string) => normalizeWithTrace(text).normalized;

const rawTokens = (text: string) =>
  normalize(text).match(/[a-z0-9]+/g) ?? [];

const stem = (w: string) =>
  w.length > 4
    ? w.replace(/(ing|ed|es|s)$/, "").replace(/e$/, "")
    : w.replace(/s$/, "");

const tokens = (text: string) =>
  rawTokens(text)
    .filter((w) => !STOP.has(w))
    .map(stem);

const roundScore = (n: number) => Math.round(n * 100) / 100;

// Damerau-Levenshtein distance: handles substitution, insertion, deletion, and adjacent swap
function damerau(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () =>
    new Array<number>(lb + 1).fill(0)
  );
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;

  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[la][lb];
}

const maxAllowedEdits = (a: string, b: string) => {
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen < 4 || maxLen - minLen > 2) return 0;
  if (maxLen >= 7 && minLen >= 5) return 2;
  return 1;
};

const firstCharOk = (a: string, b: string) =>
  a[0] === b[0] ||
  (a.length > 1 && b.length > 1 && a[0] === b[1] && a[1] === b[0]);

const DOCS = KB.map((entry) => ({
  entry,
  strong: new Set(tokens(entry.topic + " " + entry.keywords.join(" "))),
  weak: new Set(tokens(entry.content + " " + entry.practical_tips.join(" "))),
}));

// Exact stems across the KB so valid words are never falsely "corrected"
const ALL_EXACT_STEMS = new Set<string>();
const vocabFreq = new Map<string, number>();

for (const d of DOCS) {
  for (const s of d.strong) ALL_EXACT_STEMS.add(s);
  for (const s of d.weak) ALL_EXACT_STEMS.add(s);

  const strongRaw = rawTokens(
    d.entry.topic + " " + d.entry.keywords.join(" ")
  ).filter((w) => !STOP.has(w) && w.length >= 4 && /^[a-z]+$/.test(w));

  for (const w of strongRaw) {
    vocabFreq.set(w, (vocabFreq.get(w) ?? 0) + 1);
  }
}

const VOCAB = Array.from(vocabFreq.entries()).map(([raw, freq]) => ({
  raw,
  stem: stem(raw),
  freq,
}));

function findCorrection(raw: string): { raw: string; stem: string } | null {
  if (!/^[a-z]+$/.test(raw) || raw.length < 4) return null;
  const rStem = stem(raw);

  let best: { raw: string; stem: string; dist: number; freq: number } | null =
    null;

  for (const v of VOCAB) {
    const limit = maxAllowedEdits(raw, v.raw);
    const stemLimit = maxAllowedEdits(rStem, v.stem);
    if (limit === 0 && stemLimit === 0) continue;

    const rawDist = limit > 0 ? damerau(raw, v.raw) : 99;
    const stemDist = stemLimit > 0 ? damerau(rStem, v.stem) : 99;
    const dist = Math.min(rawDist, stemDist);
    const effectiveLimit = rawDist <= stemDist ? limit : stemLimit;
    const maxLen = Math.max(raw.length, v.raw.length);

    if (
      dist > 0 &&
      dist <= effectiveLimit &&
      (firstCharOk(raw, v.raw) || (maxLen >= 7 && dist === 1))
    ) {
      if (
        !best ||
        dist < best.dist ||
        (dist === best.dist && v.freq > best.freq)
      ) {
        best = { raw: v.raw, stem: v.stem, dist, freq: v.freq };
      }
    }
  }

  return best ? { raw: best.raw, stem: best.stem } : null;
}

const idf = (t: string) => {
  const df = DOCS.filter((d) => d.strong.has(t) || d.weak.has(t)).length;
  return Math.log((DOCS.length + 1) / (df + 1)) + 1;
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function retrieve(query: string, concern: Concern, autoDetect = false) {
  const { normalized, normalizations } = normalizeWithTrace(query);
  const filteredRaw = [
    ...new Set((normalized.match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w))),
  ];

  const corrections: Correction[] = [];
  let correctedQuery = normalized;
  const resolvedMap = new Map<string, { weight: number; label: string }>();

  for (const raw of filteredRaw) {
    const rStem = stem(raw);
    if (ALL_EXACT_STEMS.has(rStem)) {
      resolvedMap.set(rStem, { weight: 1.0, label: raw });
      continue;
    }

    const fix = findCorrection(raw);
    if (fix) {
      corrections.push({ from: raw, to: fix.raw });
      correctedQuery = correctedQuery.replace(
        new RegExp(`\\b${escapeRegex(raw)}\\b`, "gi"),
        fix.raw
      );
      if ((resolvedMap.get(fix.stem)?.weight ?? 0) < 0.9) {
        resolvedMap.set(fix.stem, { weight: 0.9, label: fix.raw });
      }
    } else {
      resolvedMap.set(rStem, { weight: 1.0, label: raw });
    }
  }

  const resolved = Array.from(resolvedMap.entries()).map(([t, info]) => ({
    t,
    weight: info.weight,
    label: info.label,
  }));
  const total = resolved.reduce((sum, r) => sum + idf(r.t), 0);

  const ranked = DOCS.map((d) => {
    let hit = 0;
    let strongHits = 0;
    const matchedTerms: string[] = [];
    for (const r of resolved) {
      if (d.strong.has(r.t)) {
        hit += idf(r.t) * r.weight;
        strongHits++;
        matchedTerms.push(r.label);
      } else if (d.weak.has(r.t)) {
        hit += idf(r.t) * r.weight * 0.5;
        matchedTerms.push(r.label);
      }
    }
    return {
      entry: d.entry,
      score: strongHits && total ? hit / total : 0,
      matchedTerms,
    };
  });

  // In autoDetect mode, rank purely by relevance so a guessed fallback concern never skews results.
  const boost = (r: (typeof ranked)[number]) =>
    autoDetect ? r.score : r.score + (r.entry.category === concern ? 0.1 : 0);

  const rankedMatches = ranked
    .filter((r) => r.score >= THRESHOLD)
    .sort((a, b) => boost(b) - boost(a))
    .slice(0, 3);

  const matches = rankedMatches.map((r) => r.entry);

  const matchDetails: EvidenceEntry[] = rankedMatches.map((r) => ({
    id: r.entry.id,
    topic: r.entry.topic,
    category: r.entry.category,
    score: roundScore(r.score),
    matched_terms: r.matchedTerms,
  }));

  const bestRaw = [...ranked].sort((a, b) => b.score - a.score)[0];
  const topScore = roundScore(bestRaw?.score ?? 0);
  const closestCandidate: EvidenceEntry | null =
    bestRaw && bestRaw.score > 0
      ? {
          id: bestRaw.entry.id,
          topic: bestRaw.entry.topic,
          category: bestRaw.entry.category,
          score: roundScore(bestRaw.score),
          matched_terms: bestRaw.matchedTerms,
        }
      : null;

  const inConcern = autoDetect
    ? undefined
    : ranked
        .filter((r) => r.entry.category === concern)
        .sort((a, b) => b.score - a.score)[0]?.entry;

  return {
    matches,
    inConcern,
    corrections,
    normalizations,
    correctedQuery,
    matchDetails,
    topScore,
    closestCandidate,
    filteredTokens: resolved.map((r) => r.label),
  };
}

export function getEntriesByIds(ids: string[]): KBEntry[] {
  const byId = new Map(KB.map((e) => [e.id, e]));
  const result: KBEntry[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const entry = byId.get(id);
    if (entry) {
      result.push(entry);
      seen.add(id);
    }
  }
  return result;
}

export function getRelatedEntries(
  primary: KBEntry,
  excludeIds: Set<string>,
  limit = 6
): KBEntry[] {
  return KB.filter(
    (e) => e.category === primary.category && !excludeIds.has(e.id)
  ).slice(0, limit);
}
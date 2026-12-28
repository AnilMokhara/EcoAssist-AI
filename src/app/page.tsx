"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import CameraButton from "@/components/CameraButton";
import EcoPlanModal, { type SavedTip } from "@/components/EcoPlanModal";
import VoiceButton from "@/components/VoiceButton";
import InstallAppButton from "@/components/InstallAppButton";
import { CONCERNS, type Concern } from "@/lib/contracts";

interface Correction {
  from: string;
  to: string;
}

interface EvidenceEntry {
  id: string;
  topic: string;
  category: string;
  score: number | null;
  matched_terms: string[];
}

interface RetrievalEvidence {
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
  selected_concern: string;
  corrections: Correction[];
  normalizations: Correction[];
  filtered_tokens: string[];
  matched_entries: EvidenceEntry[];
  follow_up_parent_ids?: string[];
  shown_tips_excluded?: number;
}

interface ChatResponse {
  answer: string;
  recommendations?: string[];
  sdg_tags?: Array<string | { code?: string; name?: string }>;
  sdg_codes?: string[];
  sources?: Array<string | { title?: string; name?: string; topic?: string }>;
  source_ids?: string[];
  is_known?: boolean;
  is_unknown?: boolean;
  is_error?: boolean;
  is_followup?: boolean;
  status?: string;
  detected_item?: string;
  detected_domain?: string;
  did_you_mean?: string;
  is_greeting?: boolean;
  evidence?: RetrievalEvidence;
}

interface LegacyHistoryItem {
  id: string;
  query: string;
  domain: string;
  response: ChatResponse;
}

interface ChatMessage {
  role: "user" | "bot";
  text?: string;
  imageUrl?: string;
  data?: ChatResponse;
  domain?: string;
}

interface ConversationThread {
  id: string;
  title: string;
  domain: string;
  updatedAt: number;
  messages: ChatMessage[];
}

const API_URL = "/api/chat";
const VISION_URL = "/api/vision";
const THREADS_STORAGE_KEY = "ecoassist_chat_threads_v2";
const LEGACY_STORAGE_KEY = "ecoassist_chat_history_v1";
const MAX_THREADS = 25;
const ECO_PLAN_STORAGE_KEY = "ecoassist_eco_plan_v1";
const LANG_STORAGE_KEY = "ecoassist_lang_v1";

type LangCode = "en" | "te" | "hi";
const LANG_LABELS: Record<LangCode, string> = { en: "EN", te: "\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41", hi: "\u0939\u093f\u0928\u094d\u0926\u0940" };
const SPEECH_LOCALE: Record<LangCode, string> = { en: "en-IN", te: "te-IN", hi: "hi-IN" };
const clientTranslationCache = new Map<string, { answer: string; recommendations: string[] }>();

const tipKey = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

function extractSdgCodes(data: ChatResponse): string[] {
  const raw = data.sdg_tags || data.sdg_codes || [];
  return raw
    .map((s) => (typeof s === "string" ? s : s.code || ""))
    .filter(Boolean);
}

function extractFirstSource(data: ChatResponse): string {
  const first = (data.sources || [])[0];
  if (!first) return "";
  return typeof first === "string"
    ? first
    : first.title || first.name || first.topic || "";
}

const GREETING_RE =
  /^(hi|hello|hey|hlo|yo|namaste|good\s+(morning|afternoon|evening)|help)[!.?\s]*$/i;

const CLIENT_STOP = new Set(
  "a an the is are to of in on for and or how what why when where can do does i my me we our you your it this that with at from should way some any about tell please help save reduce use using fix stop suggest give tip tips advice".split(
    " "
  )
);

const DOMAIN_KEYWORDS: Record<Concern, string[]> = {
  "Water Conservation": [
    "water", "tap", "taps", "leak", "leaking", "faucet", "drip", "shower",
    "bath", "bucket", "rainwater", "harvest", "harvesting", "groundwater",
    "laundry", "washing machine", "irrigation", "garden", "greywater",
    "wastewater", "aerator", "flush", "pipes", "sdg 6",
  ],
  "Electricity Savings": [
    "electricity", "electric", "power", "bill", "energy", "led", "bulb", "bulbs",
    "light", "lights", "standby", "charger", "plug", "ac", "air conditioner",
    "cooling", "fan", "ceiling fan", "fridge", "refrigerator", "solar",
    "rooftop", "bee", "inverter", "sdg 7", "sdg 9",
  ],
  "Waste Management": [
    "waste", "garbage", "trash", "bin", "segregation", "wet waste", "dry waste",
    "compost", "composting", "kitchen waste", "food waste", "e-waste",
    "electronic", "phone", "phones", "hazardous", "paint", "chemical",
    "medicine", "burn", "smoke", "single-use", "straw", "sdg 11",
  ],
  Recycling: [
    "recycle", "recycling", "plastic", "bottle", "bottles", "pet", "hdpe",
    "paper", "cardboard", "box", "glass", "jar", "metal", "aluminum", "can",
    "tin", "battery", "batteries", "upcycle", "reuse", "rinse", "donate",
    "sdg 12", "sdg 14",
  ],
  "Climate Change": [
    "climate", "climate change", "global warming", "co2", "carbon", "footprint",
    "greenhouse", "emissions", "fossil", "heatwave", "flood", "drought",
    "sea level", "public transport", "bus", "train", "metro", "carpool",
    "tree", "trees", "renewable", "sdg 1", "sdg 2", "sdg 3", "sdg 4", "sdg 5",
    "sdg 8", "sdg 10", "sdg 13", "sdg 15", "sdg 16", "sdg 17",
  ],
};

const normalizeText = (s: string) =>
  s
    .toLowerCase()
    .replace(/\bsdg(\d+)\b/g, "sdg $1")
    .replace(/\bwaste[\s-]+water\b/g, "wastewater")
    .replace(/\bgr[ae]y[\s-]+water\b/g, "greywater")
    .replace(/\bgraywater\b/g, "greywater")
    .replace(/\brain[\s-]+water\b/g, "rainwater");

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function isGreetingOnly(text: string): boolean {
  return GREETING_RE.test(text.trim());
}

function pickThreadTitle(msgs: ChatMessage[], fallback: string): string {
  const firstMeaningful = msgs.find(
    (m) => m.role === "user" && m.text && !isGreetingOnly(m.text)
  );
  const raw = (firstMeaningful?.text || fallback || "New conversation").trim();
  return raw.length > 80 ? `${raw.slice(0, 77)}...` : raw;
}

function countUserTurns(msgs: ChatMessage[]): number {
  return msgs.filter((m) => m.role === "user").length;
}

function formatThreadTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function sanitizeMessagesForStorage(msgs: ChatMessage[]): ChatMessage[] {
  return msgs.map((m) => {
    if (!m.imageUrl) return m;
    const copy: ChatMessage = { ...m };
    delete copy.imageUrl;
    return copy;
  });
}

function persistThreadsToStorage(list: ConversationThread[]): void {
  const slim = list.slice(0, MAX_THREADS).map((t) => ({
    ...t,
    messages: sanitizeMessagesForStorage(t.messages),
  }));

  try {
    localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Fallback if browser storage quota is tight: save fewer recent threads
    try {
      localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(slim.slice(0, 10)));
    } catch {
      // ignore storage quota errors
    }
  }
}

function loadThreadsFromStorage(): ConversationThread[] {
  try {
    const rawV2 = localStorage.getItem(THREADS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (t): t is ConversationThread =>
            Boolean(t) &&
            typeof t.id === "string" &&
            typeof t.title === "string" &&
            Array.isArray(t.messages)
        );
      }
    }

    // One-time migration from v1 single-turn history
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as LegacyHistoryItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const migrated: ConversationThread[] = parsed
          .slice(0, MAX_THREADS)
          .map((item, idx) => {
            const known = item.response?.is_known !== false;
            const savedDomain = known
              ? item.response?.detected_domain ||
                (item.domain !== "General" ? item.domain : "")
              : "";
            const ts = Number(item.id);
            return {
              id: item.id || `legacy-${idx}`,
              title: (item.query || "Saved chat").slice(0, 80),
              domain: savedDomain || "General",
              updatedAt: Number.isFinite(ts) && ts > 0 ? ts : Date.now() - idx * 60000,
              messages: [
                { role: "user", text: item.query },
                {
                  role: "bot",
                  data: item.response,
                  domain: savedDomain || undefined,
                },
              ],
            };
          });
        persistThreadsToStorage(migrated);
        return migrated;
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function extractSourceIds(data?: ChatResponse): string[] {
  if (!data) return [];
  if (Array.isArray(data.source_ids) && data.source_ids.length > 0) {
    return data.source_ids;
  }
  const ids: string[] = [];
  for (const s of data.sources || []) {
    const label = typeof s === "string" ? s : s.title || s.name || s.topic || "";
    const match = label.match(/\(([^()]+)\)\s*$/);
    if (match?.[1]) ids.push(match[1].trim());
  }
  return ids;
}

function buildConversationContext(thread: ChatMessage[]) {
  const history = thread
    .filter((m) =>
      m.role === "user"
        ? Boolean(m.text)
        : Boolean(m.data && !m.data.is_greeting && !m.data.is_error)
    )
    .slice(-6)
    .map((m) => ({
      role: m.role,
      text: (m.role === "user" ? m.text || "" : m.data?.answer || "").slice(
        0,
        320
      ),
    }));

  let lastSourceIds: string[] = [];
  let lastDomain = "";
  const shownTips: string[] = [];
  const seenTips = new Set<string>();

  for (let i = thread.length - 1; i >= 0; i--) {
    const m = thread[i];
    if (
      m.role === "bot" &&
      m.data &&
      m.data.is_known !== false &&
      !m.data.is_greeting &&
      !m.data.is_error
    ) {
      if (!lastSourceIds.length) {
        const ids = extractSourceIds(m.data);
        if (ids.length) {
          lastSourceIds = ids;
          lastDomain = m.data.detected_domain || m.domain || "";
        }
      }
      for (const tip of m.data.recommendations || []) {
        const key = tip.toLowerCase().trim();
        if (key && !seenTips.has(key)) {
          seenTips.add(key);
          shownTips.push(tip);
        }
      }
    }
  }

  return {
    history,
    last_source_ids: lastSourceIds,
    last_domain: lastDomain,
    shown_tips: shownTips.slice(0, 30),
  };
}

function damerauDist(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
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

function detectDomain(query: string): Concern | null {
  const q = normalizeText(query);
  if (!q.trim()) return null;

  const words = (q.match(/[a-z0-9]+/g) ?? []).filter(
    (w) => !CLIENT_STOP.has(w)
  );

  let bestDomain: Concern | null = null;
  let bestScore = 0;

  for (const [domain, entries] of Object.entries(DOMAIN_KEYWORDS) as Array<
    [Concern, string[]]
  >) {
    let score = 0;
    for (const kw of entries) {
      if (kw.includes(" ") || kw.includes("-")) {
        if (new RegExp(`\\b${escapeRegex(kw)}\\b`, "i").test(q)) {
          score += 2;
        }
        continue;
      }
      if (words.includes(kw)) {
        score += 1;
        continue;
      }
      if (kw.length >= 4) {
        for (const w of words) {
          const minLen = Math.min(w.length, kw.length);
          const maxLen = Math.max(w.length, kw.length);
          if (minLen < 4 || maxLen - minLen > 2) continue;
          const limit = maxLen >= 7 && minLen >= 5 ? 2 : 1;
          const d = damerauDist(w, kw);
          const firstOk =
            w[0] === kw[0] ||
            (w.length > 1 && kw.length > 1 && w[0] === kw[1] && w[1] === kw[0]);
          if (d > 0 && d <= limit && (firstOk || (maxLen >= 7 && d === 1))) {
            score += 0.85;
            break;
          }
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestDomain = domain;
    }
  }
  return bestScore > 0 ? bestDomain : null;
}

const SUGGESTIONS = [
  { text: "How do I fix a leaking tap?", cls: "water" },
  { text: "How can I lower my electricity bill?", cls: "energy" },
  { text: "How do I compost kitchen waste?", cls: "waste" },
  { text: "What causes climate change?", cls: "climate" },
];

const SCOPE_SUGGESTIONS = [
  "How do I save electricity?",
  "How do I fix a leaking tap?",
  "How do I compost kitchen waste?",
];

const LeafIcon = ({ size = 18 }: { size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </svg>
);

const CloseIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
  >
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

const MenuIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
  >
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

const SendIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);

const ShieldIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

function PipelineLoader({ mode }: { mode: "chat" | "vision" }) {
  const [stage, setStage] = useState(0);

  const steps =
    mode === "vision"
      ? [
          "Scanning image with EcoScan",
          "Matching item to verified KB",
          "Preparing tips & SDG tags",
        ]
      : [
          "Checking verified knowledge base",
          "Checking UN SDGs & guardrails",
          "Writing grounded summary",
        ];

  useEffect(() => {
    const t1 = window.setTimeout(() => setStage(1), 480);
    const t2 = window.setTimeout(() => setStage(2), 1150);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  return (
    <div className="pipeline-loader" aria-live="polite">
      {steps.map((label, idx) => {
        const state = idx < stage ? "done" : idx === stage ? "active" : "pending";
        return (
          <div key={label} className={`pipeline-step ${state}`}>
            <span className="pipeline-marker" aria-hidden="true">
              {state === "done" ? "\u2713" : ""}
            </span>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function HomePage() {
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMode, setLoadingMode] = useState<"chat" | "vision">("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedConcern, setSelectedConcern] = useState<"Auto" | Concern>("Auto");
  const [domainBadge, setDomainBadge] = useState("Auto-detecting domain");
  const [savedTips, setSavedTips] = useState<SavedTip[]>([]);
  const [planOpen, setPlanOpen] = useState(false);
  const [planTab, setPlanTab] = useState<"plan" | "calc">("plan");
  const [lang, setLang] = useState<LangCode>("en");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const activeThreadIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeThreadIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    setThreads(loadThreadsFromStorage());
    try {
      const raw = localStorage.getItem(ECO_PLAN_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedTips(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistSavedTips = (next: SavedTip[]) => {
    try {
      localStorage.setItem(ECO_PLAN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const savedTipKeys = React.useMemo(
    () => new Set(savedTips.map((t) => t.key)),
    [savedTips]
  );

  const pendingTipCount = savedTips.filter((t) => !t.done).length;

  const toggleSaveTip = (item: Omit<SavedTip, "key" | "done" | "savedAt">) => {
    const key = tipKey(item.text);
    if (!key) return;
    setSavedTips((prev) => {
      const exists = prev.some((t) => t.key === key);
      const next = exists
        ? prev.filter((t) => t.key !== key)
        : [{ ...item, key, done: false, savedAt: Date.now() }, ...prev];
      persistSavedTips(next);
      return next;
    });
  };

  const saveAllTips = (items: Array<Omit<SavedTip, "key" | "done" | "savedAt">>) => {
    setSavedTips((prev) => {
      const existing = new Set(prev.map((t) => t.key));
      const additions: SavedTip[] = [];
      for (const item of items) {
        const key = tipKey(item.text);
        if (key && !existing.has(key)) {
          existing.add(key);
          additions.push({ ...item, key, done: false, savedAt: Date.now() });
        }
      }
      if (!additions.length) return prev;
      const next = [...additions, ...prev];
      persistSavedTips(next);
      return next;
    });
  };

  const toggleTipDone = (key: string) => {
    setSavedTips((prev) => {
      const next = prev.map((t) => (t.key === key ? { ...t, done: !t.done } : t));
      persistSavedTips(next);
      return next;
    });
  };

  const removeSavedTip = (key: string) => {
    setSavedTips((prev) => {
      const next = prev.filter((t) => t.key !== key);
      persistSavedTips(next);
      return next;
    });
  };

  const clearDoneTips = () => {
    setSavedTips((prev) => {
      const next = prev.filter((t) => !t.done);
      persistSavedTips(next);
      return next;
    });
  };

  useEffect(() => {
    try {
      const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
      if (savedLang === "en" || savedLang === "te" || savedLang === "hi") setLang(savedLang);
    } catch {
      // ignore storage errors
    }
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleLangChange = (next: LangCode) => {
    setLang(next);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const upsertThread = (
    threadId: string,
    fallbackTitle: string,
    domain: string,
    threadMessages: ChatMessage[]
  ) => {
    setThreads((prev) => {
      const existing = prev.find((t) => t.id === threadId);
      const updated: ConversationThread = {
        id: threadId,
        title: pickThreadTitle(threadMessages, existing?.title || fallbackTitle),
        domain: domain || existing?.domain || "General",
        updatedAt: Date.now(),
        messages: threadMessages,
      };
      const next = [updated, ...prev.filter((t) => t.id !== threadId)].slice(
        0,
        MAX_THREADS
      );
      persistThreadsToStorage(next);
      return next;
    });
  };

  const badgeForThread = (threadMessages: ChatMessage[], fallbackDomain: string) => {
    for (let i = threadMessages.length - 1; i >= 0; i--) {
      const m = threadMessages[i];
      if (m.role !== "bot" || !m.data || m.data.is_greeting || m.data.is_error) {
        continue;
      }
      if (m.data.is_known === false) return "Sustainability scope";
      const d = m.data.detected_domain || m.domain || "";
      if (d) return `Detected: ${d}`;
    }
    return fallbackDomain && fallbackDomain !== "General"
      ? `Detected: ${fallbackDomain}`
      : "Auto-detecting domain";
  };

  const handleConcernChange = (val: "Auto" | Concern) => {
    setSelectedConcern(val);
    if (val === "Auto") {
      const guessed = input.trim().length > 2 ? detectDomain(input) : null;
      const activeCtx = buildConversationContext(messages);
      setDomainBadge(
        guessed
          ? `Detected: ${guessed}`
          : activeCtx.last_domain
            ? `Continuing: ${activeCtx.last_domain}`
            : "Auto-detecting domain"
      );
    } else {
      setDomainBadge(`Selected: ${val}`);
    }
  };

  const handleSubmit = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query || loading) return;

    const baseMessages = messages;
    const threadId = activeId ?? Date.now().toString();
    setActiveId(threadId);
    activeThreadIdRef.current = threadId;

    if (isGreetingOnly(query)) {
      const nextMessages: ChatMessage[] = [
        ...baseMessages,
        { role: "user", text: query },
        {
          role: "bot",
          data: {
            is_known: true,
            is_greeting: true,
            answer:
              "Hi! Ask me about water conservation, electricity savings, waste management, recycling, or climate change \u2014 or tap the camera icon to scan an item with EcoScan.",
          },
        },
      ];
      setInput("");
      if (selectedConcern === "Auto") {
        setDomainBadge(badgeForThread(nextMessages, ""));
      }
      setMessages(nextMessages);
      upsertThread(threadId, "New conversation", "General", nextMessages);
      return;
    }

    const ctx = buildConversationContext(baseMessages);
    const isAuto = selectedConcern === "Auto";
    const clientGuess = isAuto ? detectDomain(query) : selectedConcern;
    const requestConcern: Concern = clientGuess ?? CONCERNS[0];
    const pendingMessages: ChatMessage[] = [
      ...baseMessages,
      { role: "user", text: query },
    ];

    setDomainBadge(
      isAuto
        ? clientGuess
          ? `Detected: ${clientGuess}`
          : ctx.last_domain
            ? `Continuing: ${ctx.last_domain}`
            : "Checking knowledge base..."
        : `Selected: ${selectedConcern}`
    );
    setInput("");
    setMessages(pendingMessages);
    upsertThread(
      threadId,
      query,
      clientGuess || ctx.last_domain || "General",
      pendingMessages
    );
    setLoadingMode("chat");
    setLoading(true);

    try {
      let queryForApi = query;
      if (/[\u0C00-\u0C7F\u0900-\u097F]/.test(query)) {
        try {
          const trRes = await fetch("/api/translate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "to_english", text: query }),
          });
          if (trRes.ok) {
            const trData = (await trRes.json()) as { translated?: string };
            if (trData.translated?.trim()) queryForApi = trData.translated.trim();
          }
        } catch {
          // fall back to original query
        }
      }

      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: queryForApi,
          concern: requestConcern,
          auto_detect: isAuto,
          history: ctx.history,
          last_source_ids: ctx.last_source_ids,
          shown_tips: ctx.shown_tips,
        }),
      });
      if (res.status === 429) {
        const rlErr = (await res.json().catch(() => null)) as { answer?: string } | null;
        throw new Error(rlErr?.answer || "Too many requests right now. Please wait a moment and try again.");
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ChatResponse = await res.json();

      const resolvedDomain =
        data.is_known === false
          ? ""
          : data.detected_domain || clientGuess || ctx.last_domain || "";

      const finalMessages: ChatMessage[] = [
        ...pendingMessages,
        { role: "bot", data, domain: resolvedDomain || undefined },
      ];

      upsertThread(
        threadId,
        query,
        resolvedDomain || ctx.last_domain || "General",
        finalMessages
      );

      if (activeThreadIdRef.current === threadId) {
        setDomainBadge(
          data.is_known === false
            ? "Sustainability scope"
            : resolvedDomain
              ? `${isAuto ? "Detected" : "Selected"}: ${resolvedDomain}`
              : "Auto-detecting domain"
        );
        setMessages(finalMessages);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes("Too many requests")
          ? err.message
          : "Unable to reach the EcoAssist AI backend right now. Please try again shortly.";
      const finalMessages: ChatMessage[] = [
        ...pendingMessages,
        {
          role: "bot",
          data: {
            answer: msg,
            is_known: false,
            is_unknown: true,
            is_error: true,
          },
        },
      ];
      upsertThread(threadId, query, ctx.last_domain || "General", finalMessages);
      if (activeThreadIdRef.current === threadId) {
        setDomainBadge(
          isAuto ? "Auto-detecting domain" : `Selected: ${selectedConcern}`
        );
        setMessages(finalMessages);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleImageCapture = async (
    imageBase64: string,
    mimeType: string,
    previewUrl: string
  ) => {
    if (loading) return;

    const baseMessages = messages;
    const threadId = activeId ?? Date.now().toString();
    setActiveId(threadId);
    activeThreadIdRef.current = threadId;

    setLoadingMode("vision");
    setLoading(true);
    setDomainBadge("Scanning image...");
    setMessages([
      ...baseMessages,
      {
        role: "user",
        text: "EcoScan: analyzing captured item...",
        imageUrl: previewUrl,
      },
    ]);

    try {
      const res = await fetch(VISION_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          concern: selectedConcern === "Auto" ? undefined : selectedConcern,
        }),
      });
      const data: ChatResponse = await res.json();
      if (res.status === 429) {
        throw new Error(data.answer || "Too many requests right now. Please wait a moment and try again.");
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const detectedDomain =
        data.is_known === false
          ? ""
          : data.detected_domain || "Sustainability Scan";
      const label = data.detected_item
        ? `EcoScan: ${data.detected_item}`
        : "EcoScan photo";

      const finalMessages: ChatMessage[] = [
        ...baseMessages,
        { role: "user", text: label, imageUrl: previewUrl },
        { role: "bot", data, domain: detectedDomain || undefined },
      ];

      upsertThread(threadId, label, detectedDomain || "General", finalMessages);

      if (activeThreadIdRef.current === threadId) {
        setDomainBadge(
          data.is_known === false
            ? "Sustainability scope"
            : `Detected: ${detectedDomain}`
        );
        setMessages(finalMessages);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes("Too many requests")
          ? err.message
          : "Unable to analyze the image right now. Please try again with a clearer photo.";
      const finalMessages: ChatMessage[] = [
        ...baseMessages,
        { role: "user", text: "EcoScan photo", imageUrl: previewUrl },
        {
          role: "bot",
          data: {
            is_known: false,
            is_unknown: true,
            is_error: true,
            answer: msg,
          },
        },
      ];
      upsertThread(threadId, "EcoScan photo", "General", finalMessages);

      if (activeThreadIdRef.current === threadId) {
        setDomainBadge(
          selectedConcern === "Auto"
            ? "Auto-detecting domain"
            : `Selected: ${selectedConcern}`
        );
        setMessages(finalMessages);
      }
    } finally {
      setLoading(false);
    }
  };

  const openThread = (thread: ConversationThread) => {
    setActiveId(thread.id);
    activeThreadIdRef.current = thread.id;
    setMessages(thread.messages);
    setDomainBadge(badgeForThread(thread.messages, thread.domain));
    setSidebarOpen(false);
  };

  const startNewChat = () => {
    setActiveId(null);
    activeThreadIdRef.current = null;
    setMessages([]);
    setDomainBadge(
      selectedConcern === "Auto"
        ? "Auto-detecting domain"
        : `Selected: ${selectedConcern}`
    );
    setInput("");
    setSidebarOpen(false);
  };

  const deleteThread = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      persistThreadsToStorage(next);
      return next;
    });
    if (activeThreadIdRef.current === id) {
      startNewChat();
    }
  };

  const clearAllHistory = () => {
    setThreads([]);
    try {
      localStorage.removeItem(THREADS_STORAGE_KEY);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // ignore
    }
    startNewChat();
  };

  return (
    <>
      <div className="bg-orb orb-1" />
      <div className="bg-orb orb-2" />
      <div className="bg-orb orb-3" />

      <div className="app-shell">
        <aside className={`sidebar glass${sidebarOpen ? " open" : ""}`}>
          <div className="sidebar-top">
            <div className="brand">
              <div className="brand-icon">
                <LeafIcon size={18} />
              </div>
              <span>EcoAssist AI</span>
            </div>
            <button
              className="sidebar-toggle-btn"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <CloseIcon />
            </button>
          </div>

          <button className="new-chat-btn glass-btn" onClick={startNewChat}>
            <span>+</span>
            <span>New chat</span>
          </button>

          <div className="history-section">
            <div className="history-header">
              <span>Conversations</span>
              <button
                className="clear-history-btn"
                onClick={clearAllHistory}
                title="Clear all conversations"
              >
                Clear
              </button>
            </div>
            <div className="history-list">
              {threads.length === 0 ? (
                <p className="empty-history">No conversations yet.</p>
              ) : (
                threads.map((thread) => {
                  const turns = countUserTurns(thread.messages);
                  return (
                    <div
                      key={thread.id}
                      className={`history-item-wrap${thread.id === activeId ? " active" : ""}`}
                    >
                      <button
                        type="button"
                        className="history-item-btn"
                        onClick={() => openThread(thread)}
                        title={`${thread.title} (${thread.domain})`}
                      >
                        <span className="history-item-title">{thread.title}</span>
                        <span className="history-item-meta">
                          {thread.domain !== "General" ? `${thread.domain} \u00b7 ` : ""}
                          {turns} {turns === 1 ? "turn" : "turns"}
                          {" \u00b7 "}
                          {formatThreadTime(thread.updatedAt)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="history-delete-btn"
                        onClick={(e) => deleteThread(thread.id, e)}
                        aria-label={`Delete conversation ${thread.title}`}
                        title="Delete conversation"
                      >
                        {"\u00d7"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="profile-card glass-subtle">
            <div className="profile-avatar">EA</div>
            <div className="profile-info">
              <div className="profile-name">EcoAssist Team</div>
              <div className="profile-role">{"LBRCE \u00b7 AI & ML"}</div>
            </div>
          </div>
        </aside>

        <div
          className={`sidebar-backdrop${sidebarOpen ? " open" : ""}`}
          onClick={() => setSidebarOpen(false)}
        />

        <main className="main-area">
          <header className="top-bar">
            <div className="top-bar-left">
              <button
                className="menu-btn glass-btn-icon"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
              >
                <MenuIcon />
              </button>
              <span className="model-label">
                EcoAssist <span className="model-pill">Verified KB</span>
              </span>
            </div>

            <div className="top-bar-right">
              <label
                className="concern-picker glass-subtle"
                title="Choose a focus area or let EcoAssist detect automatically"
              >
                <span className="concern-label">Concern:</span>
                <select
                  className="concern-select"
                  value={selectedConcern}
                  onChange={(e) =>
                    handleConcernChange(e.target.value as "Auto" | Concern)
                  }
                  aria-label="Environmental concern"
                >
                  <option value="Auto">Auto-detect</option>
                  {CONCERNS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <div className="auto-domain-indicator glass-subtle">
                <span>{domainBadge}</span>
              </div>

              <select
                className="lang-select glass-subtle"
                value={lang}
                onChange={(e) => handleLangChange(e.target.value as LangCode)}
                aria-label="Response and voice language"
                title="Switch response and voice language (KB stays verified in English)"
              >
                <option value="en">EN</option>
                <option value="te">{"\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41"}</option>
                <option value="hi">{"\u0939\u093f\u0928\u094d\u0926\u0940"}</option>
              </select>

              <InstallAppButton />

              <Link
                href="/eval"
                className="eval-nav-btn"
                title="Open Evaluation & KB Coverage Dashboard"
              >
                Insights
              </Link>

              <button
                type="button"
                className="eco-plan-btn"
                onClick={() => {
                  setPlanTab("plan");
                  setPlanOpen(true);
                }}
                title="Open My Eco Plan & Savings Calculator"
              >
                <span>Eco Plan</span>
                {pendingTipCount > 0 && (
                  <span className="eco-plan-count">{pendingTipCount}</span>
                )}
              </button>
            </div>
          </header>

          <section className="chat-container">
            {messages.length === 0 ? (
              <div className="welcome-screen">
                <div className="welcome-glow">
                  <LeafIcon size={28} />
                </div>
                <h1 className="welcome-title">Hello, Explorer</h1>
                <p className="welcome-subtitle">
                  Ask anything about water, energy, waste, recycling, or climate
                  change {"\u2014"} or scan an item with EcoScan Camera. Every tip and UN
                  SDG tag comes from our verified knowledge base.
                </p>
                <div className="suggestion-grid">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s.text}
                      className="suggestion-card glass"
                      onClick={() => handleSubmit(s.text)}
                    >
                      <span>{s.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="messages-thread">
                {messages.map((m, idx) =>
                  m.role === "user" ? (
                    <div key={idx} className="message-row user">
                      <div className="user-bubble">
                        {m.imageUrl && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={m.imageUrl}
                            alt={m.text || "Scanned item"}
                            className="scan-thumb"
                          />
                        )}
                        <span>{m.text}</span>
                      </div>
                    </div>
                  ) : (
                    <BotMessage
                      key={idx}
                      data={m.data!}
                      domain={m.domain}
                      onSuggestion={handleSubmit}
                      savedTipKeys={savedTipKeys}
                      onToggleSaveTip={toggleSaveTip}
                      onSaveAllTips={saveAllTips}
                      lang={lang}
                      autoTranslate={idx === messages.length - 1}
                    />
                  )
                )}
                {loading && (
                  <div className="message-row bot">
                    <div className="bot-avatar">
                      <LeafIcon size={18} />
                    </div>
                    <div className="bot-card glass">
                      <PipelineLoader mode={loadingMode} />
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} className="chat-end-anchor" />
              </div>
            )}
          </section>

          <footer className="input-wrapper">
            <form
              className="input-box glass"
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit(input);
              }}
            >
              <CameraButton disabled={loading} onCapture={handleImageCapture} />
              <VoiceButton
                lang={lang}
                disabled={loading}
                onTranscript={(spoken) => {
                  setInput(spoken);
                  handleSubmit(spoken);
                }}
              />
              <textarea
                id="queryInput"
                rows={1}
                maxLength={500}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (selectedConcern === "Auto") {
                    const guessed =
                      val.trim().length > 2 ? detectDomain(val) : null;
                    const activeCtx = buildConversationContext(messages);
                    setDomainBadge(
                      guessed
                        ? `Detected: ${guessed}`
                        : activeCtx.last_domain
                          ? `Continuing: ${activeCtx.last_domain}`
                          : "Auto-detecting domain"
                    );
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(input);
                  }
                }}
                placeholder="Ask a sustainability question, follow up, or scan an item..."
              />
              <button
                type="submit"
                className="send-btn"
                disabled={loading || !input.trim()}
                aria-label="Send message"
              >
                <SendIcon />
              </button>
            </form>
            <p className="disclaimer">
              Answers, practical tips, and UN SDG tags come strictly from
              EcoAssist AI&apos;s verified knowledge base.
            </p>
          </footer>
        </main>
      </div>

      <EcoPlanModal
        open={planOpen}
        initialTab={planTab}
        tips={savedTips}
        onClose={() => setPlanOpen(false)}
        onToggleDone={toggleTipDone}
        onRemoveTip={removeSavedTip}
        onClearDone={clearDoneTips}
      />
    </>
  );
}

function EvidenceDrawer({
  evidence,
  isOutOfScope,
}: {
  evidence: RetrievalEvidence;
  isOutOfScope: boolean;
}) {
  const [open, setOpen] = useState(false);

  const isFollowUpMode =
    evidence.mode === "followup" ||
    evidence.mode === "more_tips" ||
    evidence.mode === "more_tips_exhausted";

  const clampedScore = Math.max(0, Math.min(1, evidence.top_score));
  const thresholdPct = Math.max(0, Math.min(100, evidence.threshold * 100));
  const meetsThreshold = evidence.top_score >= evidence.threshold;

  const modeLabel: Record<RetrievalEvidence["mode"], string> = {
    direct: "Direct KB match",
    followup: "Follow-up context",
    more_tips: "More unseen tips",
    more_tips_exhausted: "All category tips shown",
    blocked_no_match: "Blocked: no KB match",
    blocked_guardrail_2: "Blocked: unsupported by facts",
  };

  const genLabel: Record<RetrievalEvidence["generation"], string> = {
    gemini: "Gemini grounded",
    kb_fallback: "KB direct text",
    none: "Skipped",
  };

  const badgeText = isFollowUpMode
    ? "Follow-up"
    : `${evidence.top_score.toFixed(2)} / ${evidence.threshold.toFixed(2)}`;

  const queryChanges = [
    ...evidence.normalizations.map((n) => ({ ...n, kind: "normalized" })),
    ...evidence.corrections.map((c) => ({ ...c, kind: "typo" })),
  ];

  return (
    <div className="evidence-wrap">
      <button
        type="button"
        className={`evidence-toggle${open ? " open" : ""}${isOutOfScope ? " blocked" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <ShieldIcon />
        <span>{isOutOfScope ? "Why blocked?" : "Why this answer?"}</span>
        <span className="evidence-mini-score">{badgeText}</span>
        <span className="evidence-chevron">{open ? "\u25be" : "\u25b8"}</span>
      </button>

      {open && (
        <div className="evidence-drawer">
          <div className="evidence-status-row">
            <span
              className={`ev-badge ${evidence.guardrail_1 === "passed" ? "pass" : "block"}`}
            >
              Guardrail 1: {evidence.guardrail_1}
            </span>
            <span
              className={`ev-badge ${
                evidence.guardrail_2 === "passed"
                  ? "pass"
                  : evidence.guardrail_2 === "blocked"
                    ? "block"
                    : "skip"
              }`}
            >
              Guardrail 2: {evidence.guardrail_2}
            </span>
            <span className="ev-badge neutral">{genLabel[evidence.generation]}</span>
            <span className="ev-badge neutral">{modeLabel[evidence.mode]}</span>
          </div>

          {!isFollowUpMode ? (
            <div className="evidence-section">
              <div className="evidence-label-row">
                <span>TF-IDF Retrieval Score</span>
                <span className="evidence-score-text">
                  <strong>{evidence.top_score.toFixed(2)}</strong> vs{" "}
                  {evidence.threshold.toFixed(2)} threshold (
                  {evidence.concern_mode === "auto"
                    ? "Auto-detect"
                    : `Manual: ${evidence.selected_concern}`}
                  )
                </span>
              </div>
              <div className="evidence-bar-track">
                <div
                  className={`evidence-bar-fill${meetsThreshold ? " pass" : " block"}`}
                  style={{ width: `${Math.round(clampedScore * 100)}%` }}
                />
                <div
                  className="evidence-threshold-mark"
                  style={{ left: `${thresholdPct}%` }}
                  title={`Threshold: ${evidence.threshold.toFixed(2)}`}
                />
              </div>
            </div>
          ) : (
            <div className="evidence-section">
              <div className="evidence-note">
                Inherited context from{" "}
                <strong>
                  {(evidence.follow_up_parent_ids || []).join(", ") || "previous turn"}
                </strong>
                {typeof evidence.shown_tips_excluded === "number" &&
                evidence.shown_tips_excluded > 0
                  ? ` \u00b7 excluded ${evidence.shown_tips_excluded} previously shown tip${evidence.shown_tips_excluded === 1 ? "" : "s"}`
                  : ""}
                .
              </div>
            </div>
          )}

          {queryChanges.length > 0 && (
            <div className="evidence-section">
              <div className="evidence-subheading">Query cleanup</div>
              <div className="evidence-chips">
                {queryChanges.map((ch, idx) => (
                  <span key={`${ch.from}-${idx}`} className="evidence-chip fix">
                    {ch.from} {"\u2192"} {ch.to}
                  </span>
                ))}
              </div>
            </div>
          )}

          {evidence.filtered_tokens.length > 0 && (
            <div className="evidence-section">
              <div className="evidence-subheading">Evaluated tokens</div>
              <div className="evidence-chips">
                {evidence.filtered_tokens.map((tok) => (
                  <span key={tok} className="evidence-chip">
                    {tok}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="evidence-section">
            <div className="evidence-subheading">
              {isOutOfScope && evidence.mode === "blocked_no_match"
                ? "Closest candidate below threshold"
                : "Grounded KB entries"}
            </div>
            {evidence.matched_entries.length === 0 ? (
              <div className="evidence-note">
                No knowledge base entries shared strong matching terms with this query.
              </div>
            ) : (
              <div className="evidence-entries">
                {evidence.matched_entries.map((entry) => (
                  <div key={entry.id} className="evidence-entry">
                    <div className="evidence-entry-top">
                      <span className="evidence-entry-id">{entry.id}</span>
                      <span className="evidence-entry-topic">{entry.topic}</span>
                      <span className="evidence-entry-score">
                        {entry.score === null ? "Context" : entry.score.toFixed(2)}
                      </span>
                    </div>
                    <div className="evidence-entry-meta">
                      <span>{entry.category}</span>
                      {entry.matched_terms.length > 0 && (
                        <span>
                          {" \u00b7 Matched: "}
                          {entry.matched_terms.join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function BotMessage({
  data,
  domain,
  onSuggestion,
  savedTipKeys,
  onToggleSaveTip,
  onSaveAllTips,
  lang,
  autoTranslate,
}: {
  data: ChatResponse;
  domain?: string;
  onSuggestion: (q: string) => void;
  savedTipKeys: Set<string>;
  onToggleSaveTip: (item: Omit<SavedTip, "key" | "done" | "savedAt">) => void;
  onSaveAllTips: (items: Array<Omit<SavedTip, "key" | "done" | "savedAt">>) => void;
  lang: LangCode;
  autoTranslate: boolean;
}) {
  const [copiedCard, setCopiedCard] = useState(false);
  const [translated, setTranslated] = useState<{ answer: string; recommendations: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const recsKey = (data.recommendations || []).join("||");
  const cacheKey = lang !== "en" ? `${lang}:${data.answer}|${recsKey}` : "";

  const requestTranslation = React.useCallback(async () => {
    if (lang === "en" || !data.answer) return;
    const hit = clientTranslationCache.get(cacheKey);
    if (hit) {
      setTranslated(hit);
      setShowOriginal(false);
      return;
    }
    setTranslating(true);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "from_english",
          target: lang,
          answer: data.answer,
          recommendations: data.recommendations || [],
        }),
      });
      if (res.ok) {
        const out = (await res.json()) as { answer: string; recommendations: string[] };
        if (out.answer) {
          clientTranslationCache.set(cacheKey, out);
          setTranslated(out);
          setShowOriginal(false);
        }
      }
    } catch {
      // leave English visible on error
    } finally {
      setTranslating(false);
    }
  }, [lang, cacheKey, data.answer, data.recommendations]);

  useEffect(() => {
    setTranslated(null);
    setShowOriginal(false);
    if (lang !== "en" && autoTranslate && !data.is_error && !data.is_greeting) {
      void requestTranslation();
    }
  }, [lang, autoTranslate, data.is_error, data.is_greeting, requestTranslation]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const useTranslated = lang !== "en" && Boolean(translated) && !showOriginal;
  const displayAnswer = useTranslated ? translated!.answer : data.answer;
  const displayRecs = useTranslated
    ? translated!.recommendations
    : data.recommendations || [];

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const combined = [displayAnswer, ...displayRecs.slice(0, 4)].join(". ");
      const u = new SpeechSynthesisUtterance(combined);
      u.lang = useTranslated ? SPEECH_LOCALE[lang] : "en-IN";
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    } catch {
      setSpeaking(false);
    }
  };
  if (data.is_greeting) {
    return (
      <div className="message-row bot">
        <div className="bot-avatar">
          <LeafIcon size={18} />
        </div>
        <div className="bot-card glass">
          <p className="bot-answer">{data.answer}</p>
          <div className="greeting-chips">
            {SUGGESTIONS.slice(0, 3).map((s) => (
              <button
                key={s.text}
                type="button"
                className="greeting-chip"
                onClick={() => onSuggestion(s.text)}
              >
                {s.text}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const isError = data.is_error === true;
  const answerLower = (data.answer || "").toLowerCase();
  const isOutOfScope =
    !isError &&
    (data.is_known === false ||
      data.is_unknown === true ||
      data.status === "unknown" ||
      answerLower.includes("not available in our sustainability knowledge base") ||
      answerLower.includes("outside what i can answer"));
  const isUnknown = isError || isOutOfScope;

  const sdgs = data.sdg_tags || data.sdg_codes || [];
  const sourceNames = (data.sources || [])
    .map((s) =>
      typeof s === "string" ? s : s.title || s.name || s.topic || ""
    )
    .filter(Boolean);

  return (
    <div className="message-row bot">
      <div className="bot-avatar">
        <LeafIcon size={18} />
      </div>
      <div
        className={`bot-card glass${
          isError ? " unknown" : isOutOfScope ? " out-of-scope" : ""
        }`}
      >
        {isOutOfScope && <span className="scope-pill">Sustainability Scope</span>}
        {!isUnknown && (domain || data.is_followup) && (
          <div className="pill-row">
            {domain && <span className="detected-pill">{domain}</span>}
            {data.is_followup && (
              <span className="followup-pill">Follow-up</span>
            )}
          </div>
        )}
        {!isUnknown && data.did_you_mean && (
          <div className="did-you-mean">{data.did_you_mean}</div>
        )}
        <p className="bot-answer">{displayAnswer}</p>
        {!isError && (
          <div className="msg-util-row">
            <button
              type="button"
              className={`msg-util-btn${speaking ? " active" : ""}`}
              onClick={handleSpeak}
            >
              {speaking ? "Stop audio" : "Listen"}
            </button>
            {lang !== "en" && (
              <button
                type="button"
                className="msg-util-btn"
                disabled={translating}
                onClick={() => {
                  if (translated) {
                    setShowOriginal((v) => !v);
                  } else {
                    void requestTranslation();
                  }
                }}
              >
                {translating
                  ? "Translating..."
                  : translated
                    ? showOriginal
                      ? `Show ${LANG_LABELS[lang]}`
                      : "Show English"
                    : `Translate to ${LANG_LABELS[lang]}`}
              </button>
            )}
          </div>
        )}

        {isOutOfScope && (
          <div className="scope-try-row">
            <span className="scope-try-label">Try asking:</span>
            <div className="greeting-chips">
              {SCOPE_SUGGESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="greeting-chip"
                  onClick={() => onSuggestion(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {!isUnknown &&
          Array.isArray(data.recommendations) &&
          data.recommendations.length > 0 && (
            <div className="tips-block">
              <div className="tips-header">
                <div className="tips-title">
                  {data.is_followup ? "More Practical Tips" : "Practical Tips"}
                </div>
                <div className="tips-actions">
                  <button
                    type="button"
                    className="tips-mini-btn"
                    onClick={() =>
                      onSaveAllTips(
                        (data.recommendations || []).map((t) => ({
                          text: t,
                          domain: domain || data.detected_domain || "Sustainability",
                          sdgCodes: extractSdgCodes(data),
                          source: extractFirstSource(data),
                        }))
                      )
                    }
                  >
                    {(data.recommendations || []).every((t) => savedTipKeys.has(tipKey(t)))
                      ? "All saved"
                      : "Save all"}
                  </button>
                  <button
                    type="button"
                    className="tips-mini-btn"
                    onClick={async () => {
                      const lines = [
                        data.answer,
                        "",
                        ...(data.recommendations || []).map((t) => `- ${t}`),
                        ...(sourceNames.length ? ["", `Sources: ${sourceNames.join(", ")}`] : []),
                      ].join("\n");
                      try {
                        await navigator.clipboard.writeText(lines);
                      } catch {
                        const ta = document.createElement("textarea");
                        ta.value = lines;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand("copy");
                        document.body.removeChild(ta);
                      }
                      setCopiedCard(true);
                      window.setTimeout(() => setCopiedCard(false), 1600);
                    }}
                  >
                    {copiedCard ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>
              <ul className="tips-list actionable">
                {data.recommendations.map((tip, i) => {
                  const isSaved = savedTipKeys.has(tipKey(tip));
                  const visibleTip = displayRecs[i] || tip;
                  return (
                    <li key={i} className="tip-row">
                      <span className="tip-row-text">{visibleTip}</span>
                      <button
                        type="button"
                        className={`tip-save-btn${isSaved ? " saved" : ""}`}
                        onClick={() =>
                          onToggleSaveTip({
                            text: tip,
                            domain: domain || data.detected_domain || "Sustainability",
                            sdgCodes: extractSdgCodes(data),
                            source: extractFirstSource(data),
                          })
                        }
                        title={isSaved ? "Remove from My Eco Plan" : "Save to My Eco Plan"}
                      >
                        {isSaved ? "Saved \u2713" : "+ Save"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

        {!isUnknown && sdgs.length > 0 && (
          <div className="sdg-row">
            {sdgs.map((sdg, i) => (
              <span key={i} className="sdg-badge">
                {typeof sdg === "string"
                  ? sdg
                  : `${sdg.code || ""}${sdg.name ? ` \u00b7 ${sdg.name}` : ""}`}
              </span>
            ))}
          </div>
        )}

        {!isUnknown && sourceNames.length > 0 && (
          <div className="sources-line">
            Sources: {sourceNames.join(" \u00b7 ")}
          </div>
        )}

        {!isError && data.evidence && (
          <EvidenceDrawer evidence={data.evidence} isOutOfScope={isOutOfScope} />
        )}
      </div>
    </div>
  );
}
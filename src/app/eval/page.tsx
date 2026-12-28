"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import kbData from "@/data/knowledge_base.json";
import { CONCERNS, SDG_NAMES, type Concern, type KBEntry } from "@/lib/contracts";

interface Correction {
  from: string;
  to: string;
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
  corrections: Correction[];
  normalizations: Correction[];
  matched_entries: Array<{ id: string; topic: string; score: number | null }>;
}

interface EvalApiResponse {
  is_known?: boolean;
  is_followup?: boolean;
  detected_domain?: string;
  answer?: string;
  recommendations?: string[];
  source_ids?: string[];
  cached?: boolean;
  evidence?: RetrievalEvidence;
}

type TestGroup =
  | "In-Scope"
  | "Typo"
  | "Normalization"
  | "Continuity"
  | "Guardrail 1"
  | "Guardrail 2";

interface EvalCase {
  id: string;
  group: TestGroup;
  query: string;
  concern: Concern;
  expectKnown: boolean;
  expectDomain?: Concern;
  expectFollowUp?: boolean;
  expectTypo?: boolean;
  expectNorm?: boolean;
  usesTapContext?: boolean;
}

interface EvalResult {
  id: string;
  status: "pending" | "running" | "pass" | "fail" | "skipped" | "rate_limited";
  latencyMs?: number;
  known?: boolean;
  domain?: string;
  topId?: string;
  scoreText?: string;
  g1?: string;
  g2?: string;
  cache?: string;
  note?: string;
}

const KB = kbData as KBEntry[];
const DEFAULT_THRESHOLD = 0.4;

const SDG_COLORS: Record<string, string> = {
  SDG4: "#C5192D",
  SDG6: "#26BDE2",
  SDG7: "#FCC30B",
  SDG11: "#FD9D24",
  SDG12: "#BF8B2E",
  SDG13: "#3F7E44",
};

const getSdgName = (code: string) =>
  (SDG_NAMES as Record<string, string>)[code] || code;

const EVAL_CASES: EvalCase[] = [
  {
    id: "tap-base",
    group: "In-Scope",
    query: "How do I fix a leaking tap?",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Water Conservation",
  },
  {
    id: "tap-more",
    group: "Continuity",
    query: "give some more tips",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Water Conservation",
    expectFollowUp: true,
    usesTapContext: true,
  },
  {
    id: "tap-python",
    group: "Guardrail 2",
    query: "give some more tips for python programming",
    concern: "Water Conservation",
    expectKnown: false,
    usesTapContext: true,
  },
  {
    id: "typo-elec",
    group: "Typo",
    query: "how to save electrycity",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Electricity Savings",
    expectTypo: true,
  },
  {
    id: "norm-waste",
    group: "Normalization",
    query: "How do I manage waste water at home?",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Water Conservation",
    expectNorm: true,
  },
  {
    id: "waste-compost",
    group: "In-Scope",
    query: "How do I compost kitchen waste?",
    concern: "Waste Management",
    expectKnown: true,
    expectDomain: "Waste Management",
  },
  {
    id: "typo-recycle",
    group: "Typo",
    query: "recykling plastic bottles",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Recycling",
  },
  {
    id: "typo-climate",
    group: "Typo",
    query: "what causes climat change",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Climate Change",
  },
  {
    id: "norm-sdg12",
    group: "Normalization",
    query: "sdg12",
    concern: "Water Conservation",
    expectKnown: true,
    expectDomain: "Recycling",
    expectNorm: true,
  },
  {
    id: "off-capital",
    group: "Guardrail 1",
    query: "india capital city?",
    concern: "Water Conservation",
    expectKnown: false,
  },
  {
    id: "off-cricket",
    group: "Guardrail 1",
    query: "Who won the cricket world cup?",
    concern: "Water Conservation",
    expectKnown: false,
  },
  {
    id: "off-fever",
    group: "Guardrail 1",
    query: "How do I treat a fever?",
    concern: "Waste Management",
    expectKnown: false,
  },
];

const INITIAL_RESULTS: Record<string, EvalResult> = Object.fromEntries(
  EVAL_CASES.map((c) => [c.id, { id: c.id, status: "pending" }])
);

export default function EvalDashboardPage() {
  const [results, setResults] = useState<Record<string, EvalResult>>(INITIAL_RESULTS);
  const [running, setRunning] = useState(false);
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // Explorer filters
  const [searchTerm, setSearchTerm] = useState("");
  const [catFilter, setCatFilter] = useState<"ALL" | Concern>("ALL");
  const [sdgFilter, setSdgFilter] = useState<string>("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const catCounts: Record<string, number> = {};
    for (const c of CONCERNS) catCounts[c] = 0;

    const sdgCounts: Record<string, number> = {};
    for (const code of Object.keys(SDG_NAMES)) sdgCounts[code] = 0;

    let totalTips = 0;
    for (const entry of KB) {
      catCounts[entry.category] = (catCounts[entry.category] || 0) + 1;
      totalTips += entry.practical_tips.length;
      for (const s of entry.sdg_codes) {
        sdgCounts[s] = (sdgCounts[s] || 0) + 1;
      }
    }

    const maxCat = Math.max(1, ...Object.values(catCounts));
    const maxSdg = Math.max(1, ...Object.values(sdgCounts));

    return {
      totalEntries: KB.length,
      totalCategories: CONCERNS.length,
      totalSdgs: Object.keys(SDG_NAMES).length,
      totalTips,
      catRows: CONCERNS.map((c) => ({
        name: c,
        count: catCounts[c] || 0,
        pct: Math.round(((catCounts[c] || 0) / maxCat) * 100),
      })),
      sdgRows: Object.keys(SDG_NAMES).map((code) => ({
        code,
        name: getSdgName(code),
        count: sdgCounts[code] || 0,
        color: SDG_COLORS[code] || "#059669",
        pct: Math.round(((sdgCounts[code] || 0) / maxSdg) * 100),
      })),
    };
  }, []);

  const filteredEntries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return KB.filter((e) => {
      if (catFilter !== "ALL" && e.category !== catFilter) return false;
      if (sdgFilter !== "ALL" && !e.sdg_codes.includes(sdgFilter as KBEntry["sdg_codes"][number])) {
        return false;
      }
      if (!q) return true;
      return (
        e.id.toLowerCase().includes(q) ||
        e.topic.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [searchTerm, catFilter, sdgFilter]);

  const summary = useMemo(() => {
    const vals = Object.values(results);
    const passed = vals.filter((r) => r.status === "pass").length;
    const failed = vals.filter((r) => r.status === "fail").length;
    const skipped = vals.filter((r) => r.status === "skipped").length;
    const rateLimited = vals.filter((r) => r.status === "rate_limited").length;
    const latencies = vals
      .map((r) => r.latencyMs)
      .filter((n): n is number => typeof n === "number");
    const avgLatency = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;
    const cacheHits = vals.filter((r) => r.cache === "HIT").length;
    return { passed, failed, skipped, rateLimited, avgLatency, cacheHits };
  }, [results]);

  const runLiveSuite = async () => {
    if (running) return;
    setRunning(true);
    setResults(Object.fromEntries(EVAL_CASES.map((c) => [c.id, { id: c.id, status: "pending" }])));

    let tapCtx: {
      answer: string;
      sourceIds: string[];
      recommendations: string[];
    } | null = null;

    for (const tc of EVAL_CASES) {
      if (tc.usesTapContext && (!tapCtx || tapCtx.sourceIds.length === 0)) {
        setResults((prev) => ({
          ...prev,
          [tc.id]: {
            id: tc.id,
            status: "skipped",
            note: "Skipped: Turn 1 leaking-tap test did not return source_ids.",
          },
        }));
        continue;
      }

      setResults((prev) => ({
        ...prev,
        [tc.id]: { id: tc.id, status: "running" },
      }));

      const payload = tc.usesTapContext && tapCtx
        ? {
            query: tc.query,
            concern: tc.concern,
            auto_detect: true,
            history: [
              { role: "user", text: "How do I fix a leaking tap?" },
              { role: "bot", text: tapCtx.answer },
            ],
            last_source_ids: tapCtx.sourceIds,
            shown_tips: tapCtx.recommendations,
          }
        : {
            query: tc.query,
            concern: tc.concern,
            auto_detect: true,
          };

      const started = performance.now();
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const latencyMs = Math.round(performance.now() - started);
        const cacheHeader = res.headers.get("X-EcoAssist-Cache") || "";

        if (res.status === 429) {
          const retryAfter = res.headers.get("Retry-After") || "a few";
          setResults((prev) => ({
            ...prev,
            [tc.id]: {
              id: tc.id,
              status: "rate_limited",
              latencyMs,
              note: `HTTP 429 — wait ${retryAfter}s and re-run`,
            },
          }));
          continue;
        }

        const data = (await res.json()) as EvalApiResponse;
        if (!res.ok) {
          setResults((prev) => ({
            ...prev,
            [tc.id]: {
              id: tc.id,
              status: "fail",
              latencyMs,
              note: `HTTP ${res.status}`,
            },
          }));
          continue;
        }

        if (tc.id === "tap-base" && data.is_known && Array.isArray(data.source_ids)) {
          tapCtx = {
            answer: data.answer || "",
            sourceIds: data.source_ids,
            recommendations: data.recommendations || [],
          };
        }

        const ev = data.evidence;
        const notes: string[] = [];
        let ok = true;

        if (Boolean(data.is_known) !== tc.expectKnown) {
          ok = false;
          notes.push(`expected known=${tc.expectKnown}`);
        }
        if (tc.expectDomain && data.detected_domain !== tc.expectDomain) {
          ok = false;
          notes.push(`domain=${data.detected_domain || "none"}`);
        }
        if (tc.expectFollowUp) {
          if (!data.is_followup || !(data.recommendations?.length)) {
            ok = false;
            notes.push("missing follow-up tips");
          } else {
            notes.push(`+${data.recommendations.length} new tips`);
          }
        }
        if (tc.expectTypo) {
          const fixes = ev?.corrections || [];
          if (!fixes.length) {
            ok = false;
            notes.push("no typo correction trace");
          } else {
            notes.push(`${fixes[0].from} \u2192 ${fixes[0].to}`);
          }
        }
        if (tc.expectNorm) {
          const norms = ev?.normalizations || [];
          if (!norms.length) {
            ok = false;
            notes.push("no normalization trace");
          } else {
            notes.push(`${norms[0].from} \u2192 ${norms[0].to}`);
          }
        }

        const topEntry = ev?.matched_entries?.[0];
        const scoreText =
          ev && (ev.mode === "followup" || ev.mode === "more_tips" || ev.mode === "more_tips_exhausted")
            ? "Context"
            : ev
              ? `${ev.top_score.toFixed(2)}/${ev.threshold.toFixed(2)}`
              : "\u2014";

        setResults((prev) => ({
          ...prev,
          [tc.id]: {
            id: tc.id,
            status: ok ? "pass" : "fail",
            latencyMs,
            known: Boolean(data.is_known),
            domain: data.detected_domain || "",
            topId: topEntry?.id || (data.source_ids?.[0] ?? ""),
            scoreText,
            g1: ev?.guardrail_1 || "\u2014",
            g2: ev?.guardrail_2 || "\u2014",
            cache: cacheHeader || (data.cached ? "HIT" : ""),
            note: notes.join(" \u00b7 "),
          },
        }));
      } catch {
        setResults((prev) => ({
          ...prev,
          [tc.id]: {
            id: tc.id,
            status: "fail",
            latencyMs: Math.round(performance.now() - started),
            note: "Network error",
          },
        }));
      }
    }

    setLastRunAt(new Date().toLocaleTimeString());
    setRunning(false);
  };

  const handleCopyReport = async () => {
    const report = {
      generatedAt: new Date().toISOString(),
      threshold: DEFAULT_THRESHOLD,
      kbEntries: stats.totalEntries,
      summary,
      results: EVAL_CASES.map((tc) => ({
        ...tc,
        result: results[tc.id],
      })),
    };
    const text = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedReport(true);
    window.setTimeout(() => setCopiedReport(false), 1800);
  };

  return (
    <>
      <div className="bg-orb orb-1" />
      <div className="bg-orb orb-2" />
      <div className="bg-orb orb-3" />

      <div className="eval-page">
        <div className="eval-container">
          <header className="eval-header glass">
            <div>
              <div className="eval-eyebrow">EcoAssist AI · Verification Console</div>
              <h1 className="eval-title">Evaluation &amp; Coverage Dashboard</h1>
              <p className="eval-subtitle">
                Inspect all {stats.totalEntries} verified knowledge base entries, UN SDG
                alignment, and run live guardrail tests against <code>/api/chat</code>.
              </p>
            </div>
            <div className="eval-header-actions">
              <Link href="/" className="eval-back-btn glass-btn">
                {"\u2190"} Back to Chat
              </Link>
              <button
                type="button"
                className="eval-run-btn"
                onClick={runLiveSuite}
                disabled={running}
              >
                {running ? "Running 12 tests..." : "Run Live Guardrail Suite"}
              </button>
            </div>
          </header>

          <section className="eval-kpi-grid">
            <div className="eval-kpi glass">
              <span className="eval-kpi-label">Verified KB Entries</span>
              <span className="eval-kpi-value">{stats.totalEntries}</span>
              <span className="eval-kpi-sub">Strict grounding corpus</span>
            </div>
            <div className="eval-kpi glass">
              <span className="eval-kpi-label">Sustainability Domains</span>
              <span className="eval-kpi-value">{stats.totalCategories}</span>
              <span className="eval-kpi-sub">Auto-detect + manual override</span>
            </div>
            <div className="eval-kpi glass">
              <span className="eval-kpi-label">Mapped UN SDGs</span>
              <span className="eval-kpi-value">{stats.totalSdgs}</span>
              <span className="eval-kpi-sub">Official UN color coding</span>
            </div>
            <div className="eval-kpi glass">
              <span className="eval-kpi-label">Actionable Tips</span>
              <span className="eval-kpi-value">{stats.totalTips}</span>
              <span className="eval-kpi-sub">Threshold: {DEFAULT_THRESHOLD.toFixed(2)}</span>
            </div>
          </section>

          <section className="eval-charts-grid">
            <div className="eval-card glass">
              <div className="eval-card-head">
                <h2>Domain Coverage</h2>
                <span className="eval-card-hint">Click a bar to filter explorer</span>
              </div>
              <div className="eval-bars">
                {stats.catRows.map((row) => (
                  <button
                    key={row.name}
                    type="button"
                    className={`eval-bar-row${catFilter === row.name ? " active" : ""}`}
                    onClick={() =>
                      setCatFilter((prev) => (prev === row.name ? "ALL" : row.name))
                    }
                  >
                    <span className="eval-bar-label">{row.name}</span>
                    <span className="eval-bar-track">
                      <span
                        className="eval-bar-fill"
                        style={{ width: `${row.pct}%` }}
                      />
                    </span>
                    <span className="eval-bar-count">{row.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="eval-card glass">
              <div className="eval-card-head">
                <h2>UN SDG Tag Frequency</h2>
                <span className="eval-card-hint">Entries tagged per goal</span>
              </div>
              <div className="eval-bars">
                {stats.sdgRows.map((row) => (
                  <button
                    key={row.code}
                    type="button"
                    className={`eval-bar-row${sdgFilter === row.code ? " active" : ""}`}
                    onClick={() =>
                      setSdgFilter((prev) => (prev === row.code ? "ALL" : row.code))
                    }
                  >
                    <span className="eval-bar-label">
                      <span
                        className="eval-sdg-dot"
                        style={{ background: row.color }}
                      />
                      {row.code} · {row.name}
                    </span>
                    <span className="eval-bar-track">
                      <span
                        className="eval-bar-fill"
                        style={{ width: `${row.pct}%`, background: row.color }}
                      />
                    </span>
                    <span className="eval-bar-count">{row.count}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="eval-card glass">
            <div className="eval-runner-head">
              <div>
                <h2>Live Guardrail &amp; Continuity Test Runner</h2>
                <p className="eval-card-hint">
                  Executes 12 sequential requests against <code>/api/chat</code> (safe
                  under the 30 req/min rate limit).
                  {lastRunAt ? ` Last run: ${lastRunAt}` : ""}
                </p>
              </div>
              <div className="eval-runner-actions">
                <span className="eval-stat-pill pass">Pass: {summary.passed}/{EVAL_CASES.length}</span>
                {summary.failed > 0 && (
                  <span className="eval-stat-pill fail">Fail: {summary.failed}</span>
                )}
                {summary.avgLatency !== null && (
                  <span className="eval-stat-pill neutral">Avg: {summary.avgLatency} ms</span>
                )}
                {summary.cacheHits > 0 && (
                  <span className="eval-stat-pill neutral">Cache hits: {summary.cacheHits}</span>
                )}
                <button
                  type="button"
                  className="eval-secondary-btn"
                  onClick={handleCopyReport}
                >
                  {copiedReport ? "Copied JSON!" : "Copy Report JSON"}
                </button>
              </div>
            </div>

            <div className="eval-table-wrap">
              <table className="eval-table">
                <thead>
                  <tr>
                    <th>Group</th>
                    <th>Test Query</th>
                    <th>Status</th>
                    <th>Score</th>
                    <th>Guardrails</th>
                    <th>Entry / Domain</th>
                    <th>Latency</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {EVAL_CASES.map((tc) => {
                    const r = results[tc.id];
                    return (
                      <tr key={tc.id}>
                        <td>
                          <span className="eval-group-chip">{tc.group}</span>
                        </td>
                        <td className="eval-query-cell">{tc.query}</td>
                        <td>
                          <span className={`eval-status ${r.status}`}>
                            {r.status === "rate_limited"
                              ? "429"
                              : r.status.toUpperCase()}
                          </span>
                        </td>
                        <td className="eval-mono">{r.scoreText || "\u2014"}</td>
                        <td className="eval-mono">
                          {r.g1 ? `G1:${r.g1} G2:${r.g2}` : "\u2014"}
                        </td>
                        <td>
                          {r.topId || r.domain
                            ? `${r.topId || "\u2014"}${r.domain ? ` · ${r.domain}` : ""}`
                            : "\u2014"}
                        </td>
                        <td className="eval-mono">
                          {typeof r.latencyMs === "number" ? `${r.latencyMs}ms` : "\u2014"}
                          {r.cache === "HIT" && (
                            <span className="eval-cache-chip">HIT</span>
                          )}
                        </td>
                        <td className="eval-note-cell">{r.note || "\u2014"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="eval-card glass">
            <div className="eval-explorer-head">
              <div>
                <h2>Knowledge Base Explorer ({filteredEntries.length}/{stats.totalEntries})</h2>
                <p className="eval-card-hint">
                  Click any entry to inspect its verified content, keywords, and tips.
                </p>
              </div>
              <div className="eval-filters">
                <input
                  type="search"
                  className="eval-search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search ID, topic, or keyword..."
                  aria-label="Search knowledge base"
                />
                {(catFilter !== "ALL" || sdgFilter !== "ALL" || searchTerm) && (
                  <button
                    type="button"
                    className="eval-secondary-btn"
                    onClick={() => {
                      setCatFilter("ALL");
                      setSdgFilter("ALL");
                      setSearchTerm("");
                    }}
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>

            <div className="eval-chip-bar">
              <button
                type="button"
                className={`eval-filter-chip${catFilter === "ALL" ? " active" : ""}`}
                onClick={() => setCatFilter("ALL")}
              >
                All domains
              </button>
              {CONCERNS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`eval-filter-chip${catFilter === c ? " active" : ""}`}
                  onClick={() => setCatFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="eval-empty">No knowledge base entries match your filter.</div>
            ) : (
              <div className="eval-entry-list">
                {filteredEntries.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  return (
                    <div key={entry.id} className="eval-entry-card">
                      <button
                        type="button"
                        className="eval-entry-trigger"
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        aria-expanded={isOpen}
                      >
                        <span className="evidence-entry-id">{entry.id}</span>
                        <span className="eval-entry-topic">{entry.topic}</span>
                        <span className="eval-entry-cat">{entry.category}</span>
                        <span className="eval-entry-sdgs">
                          {entry.sdg_codes.map((s) => (
                            <span
                              key={s}
                              className="eval-sdg-mini"
                              style={{ background: SDG_COLORS[s] || "#059669" }}
                            >
                              {s}
                            </span>
                          ))}
                        </span>
                        <span className="evidence-chevron">
                          {isOpen ? "\u25be" : "\u25b8"}
                        </span>
                      </button>

                      {isOpen && (
                        <div className="eval-entry-body">
                          <p className="eval-entry-content">{entry.content}</p>
                          <div className="eval-entry-sub">
                            <strong>Practical Tips ({entry.practical_tips.length})</strong>
                            <ul>
                              {entry.practical_tips.map((t, i) => (
                                <li key={i}>{t}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="eval-entry-sub">
                            <strong>Keywords</strong>
                            <div className="evidence-chips">
                              {entry.keywords.map((kw) => (
                                <span key={kw} className="evidence-chip">
                                  {kw}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
"use client";
import { useEffect, useState } from "react";
import {
  CONCERNS,
  API_ROUTE,
  HISTORY_KEY,
  HISTORY_LIMIT,
  MAX_QUERY_LENGTH,
  type Concern,
  type ChatResponse,
  type HistoryItem,
} from "@/lib/contracts";
import mockResponse from "@/mocks/response.json";

const USE_MOCK = false; // Set to false at 2:30 when /api/chat is live

export default function Home() {
  const [concern, setConcern] = useState<Concern>(CONCERNS[0]);
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [current, setCurrent] = useState<HistoryItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"));
    } catch {
      setHistory([]);
    }
  }, []);

  async function send() {
    if (!query.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      let response: ChatResponse;
      if (USE_MOCK) {
        response = mockResponse as ChatResponse;
      } else {
        const res = await fetch(API_ROUTE, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, concern }),
        });
        if (!res.ok) throw new Error();
        response = await res.json();
      }

      const item: HistoryItem = {
        id: crypto.randomUUID(),
        query,
        concern,
        response,
        created_at: new Date().toISOString(),
      };
      const next = [item, ...history].slice(0, HISTORY_LIMIT);
      setHistory(next);
      setCurrent(item);
      setQuery("");
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const r = current?.response;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4 md:flex-row">
      <aside className="order-2 md:order-1 md:w-64">
        <h2 className="font-bold">History</h2>
        {history.map((h) => (
          <button
            key={h.id}
            onClick={() => setCurrent(h)}
            className="block w-full truncate py-1 text-left"
          >
            {h.query}
          </button>
        ))}
      </aside>
      <section className="order-1 flex-1 space-y-3 md:order-2">
        <h1 className="text-2xl font-bold text-green-700">EcoAssist AI</h1>
        <select
          value={concern}
          className="w-full rounded border p-2"
          onChange={(e) => setConcern(e.target.value as Concern)}
        >
          {CONCERNS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <input
            value={query}
            maxLength={MAX_QUERY_LENGTH}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder="Ask a sustainability question"
            className="flex-1 rounded border p-2"
          />
          <button
            onClick={send}
            disabled={loading}
            className="rounded bg-green-700 px-4 text-white"
          >
            {loading ? "Thinking..." : "Ask"}
          </button>
        </div>
        {error && <p className="text-red-600">{error}</p>}
        {current && r && (
          <article
            className={"rounded border p-4 " + (r.is_known ? "" : "border-amber-500")}
          >
            <p className="font-semibold">{current.query}</p>
            <p>{r.answer}</p>
            <ul className="list-disc pl-5">
              {r.recommendations.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {r.sdg_tags.map((s) => (
              <span
                key={s.code}
                className="mr-2 inline-block rounded-full border px-2"
              >
                {s.code}: {s.name}
              </span>
            ))}
            {r.sources.length > 0 && (
              <p className="text-sm">Sources: {r.sources.join(", ")}</p>
            )}
          </article>
        )}
      </section>
    </main>
  );
}
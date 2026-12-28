"use client";

import React, { useEffect, useRef, useState } from "react";

interface ChatResponse {
  answer: string;
  recommendations?: string[];
  sdg_tags?: Array<string | { code?: string; name?: string }>;
  sdg_codes?: string[];
  sources?: Array<string | { title?: string; name?: string; topic?: string }>;
  is_known?: boolean;
  is_unknown?: boolean;
  status?: string;
}

interface HistoryItem {
  id: string;
  query: string;
  domain: string;
  response: ChatResponse;
}

const API_URL = "/api/chat";
const STORAGE_KEY = "ecoassist_chat_history_v1";

const DOMAIN_KEYWORDS: Record<string, string[]> = {
  "Water Conservation": [
    "water", "tap", "leak", "leaking", "leeking", "faucet", "drip", "shower",
    "bath", "bucket", "rainwater", "harvest", "groundwater", "laundry",
    "washing machine", "irrigation", "garden", "greywater", "aerator", "flush"
  ],
  "Electricity Savings": [
    "electricity", "electric", "power", "bill", "energy", "led", "bulb",
    "light", "standby", "charger", "plug", "ac", "air conditioner", "cooling",
    "fan", "ceiling fan", "fridge", "refrigerator", "solar", "rooftop", "bee", "star"
  ],
  "Waste Management": [
    "waste", "garbage", "trash", "bin", "segregation", "wet waste", "dry waste",
    "compost", "composting", "kitchen waste", "food waste", "e-waste", "electronic",
    "hazardous", "paint", "chemical", "medicine", "burn", "smoke", "single-use", "straw"
  ],
  Recycling: [
    "recycle", "recycling", "plastic", "pet", "hdpe", "paper", "cardboard",
    "box", "glass", "jar", "metal", "aluminum", "can", "tin", "battery",
    "batteries", "upcycle", "reuse", "rinse", "donate"
  ],
  "Climate Change": [
    "climate", "climate change", "global warming", "co2", "carbon", "footprint",
    "greenhouse", "emissions", "fossil", "heatwave", "flood", "drought", "sea level",
    "public transport", "bus", "train", "metro", "carpool", "tree", "trees", "renewable"
  ]
};

function detectDomain(query: string): string {
  const q = query.toLowerCase();
  let bestDomain = "Water Conservation";
  let bestScore = 0;

  for (const [domain, words] of Object.entries(DOMAIN_KEYWORDS)) {
    let score = 0;
    for (const word of words) {
      if (q.includes(word)) {
        score += word.includes(" ") ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestDomain = domain;
    }
  }
  return bestDomain;
}

const SUGGESTIONS = [
  { text: "How do I fix a leaking tap?", cls: "water" },
  { text: "How can I lower my electricity bill?", cls: "energy" },
  { text: "How do I compost kitchen waste?", cls: "waste" },
  { text: "What causes climate change?", cls: "climate" }
];

// Simple inline Leaf SVG (works offline)
const LeafIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
    <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
  </svg>
);

export default function HomePage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{ role: "user" | "bot"; text?: string; data?: ChatResponse; domain?: string }>>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [domainBadge, setDomainBadge] = useState("Auto-detecting domain");
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setHistory(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const saveHistory = (items: HistoryItem[]) => {
    const trimmed = items.slice(0, 30);
    setHistory(trimmed);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query || loading) return;

    const detected = detectDomain(query);
    setDomainBadge(`Detected: ${detected}`);
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: query }]);
    setLoading(true);

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, concern: detected })
      });
      const data: ChatResponse = await res.json();

      setMessages((prev) => [...prev, { role: "bot", data, domain: detected }]);
      const entry: HistoryItem = {
        id: Date.now().toString(),
        query,
        domain: detected,
        response: data
      };
      setActiveId(entry.id);
      saveHistory([entry, ...history]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "bot",
          domain: detected,
          data: {
            answer: "Unable to reach the EcoAssist AI backend right now. Please try again shortly.",
            is_unknown: true
          }
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const openHistoryItem = (item: HistoryItem) => {
    setActiveId(item.id);
    setDomainBadge(`Detected: ${item.domain}`);
    setMessages([
      { role: "user", text: item.query },
      { role: "bot", data: item.response, domain: item.domain }
    ]);
    setSidebarOpen(false);
  };

  const startNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setDomainBadge("Auto-detecting domain");
    setInput("");
    setSidebarOpen(false);
  };

  const clearAllHistory = () => {
    saveHistory([]);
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
              <div className="brand-icon"><LeafIcon size={18} /></div>
              <span>EcoAssist AI</span>
            </div>
            <button className="sidebar-toggle-btn" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
              ✕
            </button>
          </div>

          <button className="new-chat-btn glass-btn" onClick={startNewChat}>
            <span>+</span>
            <span>New chat</span>
          </button>

          <div className="history-section">
            <div className="history-header">
              <span>Recent</span>
              <button className="clear-history-btn" onClick={clearAllHistory} title="Clear history">
                Clear
              </button>
            </div>
            <div className="history-list">
              {history.length === 0 ? (
                <p className="empty-history">No conversations yet.</p>
              ) : (
                history.map((item) => (
                  <button
                    key={item.id}
                    className={`history-item${item.id === activeId ? " active" : ""}`}
                    onClick={() => openHistoryItem(item)}
                    title={`${item.query} (${item.domain})`}
                  >
                    {item.query}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="profile-card glass-subtle">
            <div className="profile-avatar">EA</div>
            <div className="profile-info">
              <div className="profile-name">EcoAssist Team</div>
              <div className="profile-role">LBRCE · AI &amp; ML</div>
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
              <button className="menu-btn glass-btn-icon" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
                ☰
              </button>
              <span className="model-label">
                EcoAssist <span className="model-pill">Verified KB</span>
              </span>
            </div>
            <div className="auto-domain-indicator glass-subtle">
              <span>{domainBadge}</span>
            </div>
          </header>

          <section className="chat-container">
            {messages.length === 0 ? (
              <div className="welcome-screen">
                <div className="welcome-glow"><LeafIcon size={28} /></div>
                <h1 className="welcome-title">Hello, Explorer</h1>
                <p className="welcome-subtitle">
                  Ask anything about water, energy, waste, recycling, or climate change. I&apos;ll automatically detect the right sustainability domain and answer from our verified knowledge base.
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
                      <div className="user-bubble">{m.text}</div>
                    </div>
                  ) : (
                    <BotMessage key={idx} data={m.data!} domain={m.domain} />
                  )
                )}
                {loading && (
                  <div className="message-row bot">
                    <div className="bot-avatar"><LeafIcon size={18} /></div>
                    <div className="bot-card glass">
                      <div className="typing-dots"><span /><span /><span /></div>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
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
              <textarea
                id="queryInput"
                rows={1}
                maxLength={500}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (val.trim().length > 2) {
                    setDomainBadge(`Detected: ${detectDomain(val)}`);
                  } else if (messages.length === 0) {
                    setDomainBadge("Auto-detecting domain");
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(input);
                  }
                }}
                placeholder="Ask a sustainability question..."
              />
              <button type="submit" className="send-btn" disabled={loading || !input.trim()} aria-label="Send message">
                ↑
              </button>
            </form>
            <p className="disclaimer">
              Answers, practical tips, and UN SDG tags come strictly from EcoAssist AI&apos;s verified knowledge base.
            </p>
          </footer>
        </main>
      </div>
    </>
  );
}

function BotMessage({ data, domain }: { data: ChatResponse; domain?: string }) {
  const isUnknown =
    data.is_known === false ||
    data.is_unknown ||
    data.status === "unknown" ||
    (data.answer || "").toLowerCase().includes("not available in our sustainability knowledge base");

  const sdgs = data.sdg_tags || data.sdg_codes || [];
  const sourceNames = (data.sources || [])
    .map((s) => (typeof s === "string" ? s : s.title || s.name || s.topic || ""))
    .filter(Boolean);

  return (
    <div className="message-row bot">
      <div className="bot-avatar"><LeafIcon size={18} /></div>
      <div className={`bot-card glass${isUnknown ? " unknown" : ""}`}>
        {!isUnknown && domain && <span className="detected-pill">{domain}</span>}
        <p className="bot-answer">{data.answer}</p>

        {!isUnknown && Array.isArray(data.recommendations) && data.recommendations.length > 0 && (
          <div className="tips-block">
            <div className="tips-title">Practical Tips</div>
            <ul className="tips-list">
              {data.recommendations.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          </div>
        )}

        {!isUnknown && sdgs.length > 0 && (
          <div className="sdg-row">
            {sdgs.map((sdg, i) => (
              <span key={i} className="sdg-badge">
                {typeof sdg === "string" ? sdg : `${sdg.code || ""}${sdg.name ? " · " + sdg.name : ""}`}
              </span>
            ))}
          </div>
        )}

        {!isUnknown && sourceNames.length > 0 && (
          <div className="sources-line">Sources: {sourceNames.join(" · ")}</div>
        )}
      </div>
    </div>
  );
}

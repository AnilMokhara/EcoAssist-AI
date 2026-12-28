"use client";

import React, { useEffect, useRef, useState } from "react";
import CameraButton from "@/components/CameraButton";
import { CONCERNS, type Concern } from "@/lib/contracts";

interface ChatResponse {
  answer: string;
  recommendations?: string[];
  sdg_tags?: Array<string | { code?: string; name?: string }>;
  sdg_codes?: string[];
  sources?: Array<string | { title?: string; name?: string; topic?: string }>;
  is_known?: boolean;
  is_unknown?: boolean;
  status?: string;
  detected_item?: string;
  detected_domain?: string;
  is_greeting?: boolean;
}

interface HistoryItem {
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

const API_URL = "/api/chat";
const VISION_URL = "/api/vision";
const STORAGE_KEY = "ecoassist_chat_history_v1";
const GREETING_RE =
  /^(hi|hello|hey|hlo|yo|namaste|good\s+(morning|afternoon|evening)|help)[!.?\s]*$/i;

const DOMAIN_KEYWORDS: Record<Concern, string[]> = {
  "Water Conservation": [
    "water", "tap", "leak", "leaking", "leeking", "faucet", "drip", "shower",
    "bath", "bucket", "rainwater", "harvest", "groundwater", "laundry",
    "washing machine", "irrigation", "garden", "greywater", "aerator", "flush",
  ],
  "Electricity Savings": [
    "electricity", "electric", "power", "bill", "energy", "led", "bulb",
    "light", "standby", "charger", "plug", "ac", "air conditioner", "cooling",
    "fan", "ceiling fan", "fridge", "refrigerator", "solar", "rooftop", "bee", "star",
  ],
  "Waste Management": [
    "waste", "garbage", "trash", "bin", "segregation", "wet waste", "dry waste",
    "compost", "composting", "kitchen waste", "food waste", "e-waste", "electronic",
    "hazardous", "paint", "chemical", "medicine", "burn", "smoke", "single-use", "straw",
  ],
  Recycling: [
    "recycle", "recycling", "plastic", "pet", "hdpe", "paper", "cardboard",
    "box", "glass", "jar", "metal", "aluminum", "can", "tin", "battery",
    "batteries", "upcycle", "reuse", "rinse", "donate",
  ],
  "Climate Change": [
    "climate", "climate change", "global warming", "co2", "carbon", "footprint",
    "greenhouse", "emissions", "fossil", "heatwave", "flood", "drought", "sea level",
    "public transport", "bus", "train", "metro", "carpool", "tree", "trees", "renewable",
  ],
};

function detectDomain(query: string): Concern {
  const q = query.toLowerCase();
  let bestDomain: Concern = "Water Conservation";
  let bestScore = 0;

  for (const [domain, words] of Object.entries(DOMAIN_KEYWORDS) as Array<
    [Concern, string[]]
  >) {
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
  { text: "What causes climate change?", cls: "climate" },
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

export default function HomePage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedConcern, setSelectedConcern] = useState<"Auto" | Concern>("Auto");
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
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const appendHistory = (entry: HistoryItem) => {
    setActiveId(entry.id);
    setHistory((prev) => {
      const trimmed = [entry, ...prev].slice(0, 30);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // ignore storage quota errors
      }
      return trimmed;
    });
  };

  const handleConcernChange = (val: "Auto" | Concern) => {
    setSelectedConcern(val);
    if (val === "Auto") {
      setDomainBadge(
        input.trim().length > 2
          ? `Detected: ${detectDomain(input)}`
          : "Auto-detecting domain"
      );
    } else {
      setDomainBadge(`Selected: ${val}`);
    }
  };

  const handleSubmit = async (rawQuery: string) => {
    const query = rawQuery.trim();
    if (!query || loading) return;

    if (GREETING_RE.test(query)) {
      setInput("");
      setMessages((prev) => [
        ...prev,
        { role: "user", text: query },
        {
          role: "bot",
          data: {
            is_known: true,
            is_greeting: true,
            answer:
              "Hi! Ask me about water conservation, electricity savings, waste management, recycling, or climate change — or tap the camera icon to scan an item with EcoScan.",
          },
        },
      ]);
      return;
    }

    const concern: Concern =
      selectedConcern === "Auto" ? detectDomain(query) : selectedConcern;

    setDomainBadge(
      selectedConcern === "Auto"
        ? `Detected: ${concern}`
        : `Selected: ${concern}`
    );
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: query }]);
    setLoading(true);

    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, concern }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ChatResponse = await res.json();

      setMessages((prev) => [...prev, { role: "bot", data, domain: concern }]);
      appendHistory({
        id: Date.now().toString(),
        query,
        domain: concern,
        response: data,
      });
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "bot",
          domain: concern,
          data: {
            answer:
              "Unable to reach the EcoAssist AI backend right now. Please try again shortly.",
            is_known: false,
            is_unknown: true,
          },
        },
      ]);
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
    setLoading(true);
    setDomainBadge("Scanning image...");
    setMessages((prev) => [
      ...prev,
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const detectedDomain = data.detected_domain || "Sustainability Scan";
      const label = data.detected_item
        ? `EcoScan: ${data.detected_item}`
        : "EcoScan photo";

      setDomainBadge(`Detected: ${detectedDomain}`);
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { role: "user", text: label, imageUrl: previewUrl },
        { role: "bot", data, domain: detectedDomain },
      ]);

      appendHistory({
        id: Date.now().toString(),
        query: label,
        domain: detectedDomain,
        response: data,
      });
    } catch {
      setDomainBadge(
        selectedConcern === "Auto"
          ? "Auto-detecting domain"
          : `Selected: ${selectedConcern}`
      );
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { role: "user", text: "EcoScan photo", imageUrl: previewUrl },
        {
          role: "bot",
          data: {
            is_known: false,
            is_unknown: true,
            answer:
              "Unable to analyze the image right now. Please try again with a clearer photo.",
          },
        },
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
      { role: "bot", data: item.response, domain: item.domain },
    ]);
    setSidebarOpen(false);
  };

  const startNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setDomainBadge(
      selectedConcern === "Auto"
        ? "Auto-detecting domain"
        : `Selected: ${selectedConcern}`
    );
    setInput("");
    setSidebarOpen(false);
  };

  const clearAllHistory = () => {
    setHistory([]);
    try {
      localStorage.setItem(STORAGE_KEY, "[]");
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
              <span>Recent</span>
              <button
                className="clear-history-btn"
                onClick={clearAllHistory}
                title="Clear history"
              >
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
                  change — or scan an item with EcoScan Camera. Every tip and UN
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
                    />
                  )
                )}
                {loading && (
                  <div className="message-row bot">
                    <div className="bot-avatar">
                      <LeafIcon size={18} />
                    </div>
                    <div className="bot-card glass">
                      <div className="typing-dots">
                        <span />
                        <span />
                        <span />
                      </div>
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
              <textarea
                id="queryInput"
                rows={1}
                maxLength={500}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (selectedConcern === "Auto") {
                    if (val.trim().length > 2) {
                      setDomainBadge(`Detected: ${detectDomain(val)}`);
                    } else if (messages.length === 0) {
                      setDomainBadge("Auto-detecting domain");
                    }
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(input);
                  }
                }}
                placeholder="Ask a sustainability question or scan an item..."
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
    </>
  );
}

function BotMessage({
  data,
  domain,
  onSuggestion,
}: {
  data: ChatResponse;
  domain?: string;
  onSuggestion: (q: string) => void;
}) {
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

  const isUnknown =
    data.is_known === false ||
    data.is_unknown === true ||
    data.status === "unknown" ||
    (data.answer || "")
      .toLowerCase()
      .includes("not available in our sustainability knowledge base");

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
      <div className={`bot-card glass${isUnknown ? " unknown" : ""}`}>
        {!isUnknown && domain && (
          <span className="detected-pill">{domain}</span>
        )}
        <p className="bot-answer">{data.answer}</p>

        {!isUnknown &&
          Array.isArray(data.recommendations) &&
          data.recommendations.length > 0 && (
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
      </div>
    </div>
  );
}
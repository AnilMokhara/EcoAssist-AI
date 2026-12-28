# EcoAssist AI

A grounded, verifiable sustainability assistant built with Next.js App Router, TypeScript, and Gemini. Every answer, practical tip, and UN SDG tag is anchored to a verified local knowledge base with dual anti-hallucination guardrails, transparent retrieval evidence, EcoScan camera identification, action tracking, and multilingual voice support.

**Live Demo:** https://ecoassistai.vercel.app  
**Evaluation Dashboard:** https://ecoassistai.vercel.app/eval  
**Team:** EcoAssist Team (LBRCE - AI & ML)

---

## Key Features

- **Dual-Guardrail Grounded Chat (`/api/chat`):** Custom TF-IDF retriever (`THRESHOLD = 0.40`) blocks out-of-scope queries before Gemini runs (Guardrail 1), and Gemini replies `UNKNOWN` if retrieved facts do not answer the question (Guardrail 2). Out-of-scope requests display a calm **Sustainability Scope** card with clickable suggestions instead of an error box.
- **"Why This Answer?" Evidence Drawer (RAG X-Ray):** Every response and block exposes TF-IDF score vs. the `0.40` threshold, Guardrail 1 & 2 status, normalization/typo rewrites, evaluated tokens, matched KB entry IDs, and whether the text came from Gemini or KB fallback.
- **Typo Correction & Compound Normalization:** Damerau-Levenshtein matching handles misspellings (for example `electrycity -> electricity`, `tapos -> taps`) with a *"I think your question is about..."* banner, plus automatic normalization (`sdg12 -> sdg 12`, `waste water -> wastewater`, `grey water -> greywater`, `rain water -> rainwater`).
- **Multi-Turn Continuity & Persistent Sidebar Threads:** Follow-ups such as *"give some more tips"* inherit prior verified KB context while excluding already-shown tips. Full conversation threads persist in `localStorage` (`ecoassist_chat_threads_v2`) with automatic migration from legacy v1 history, per-thread deletion, and a 3-stage pipeline loading indicator.
- **EcoScan Camera Mode (`/api/vision`):** Single-call Gemini multimodal classification returning structured JSON, MIME and ~3 MB payload validation, explicit `source_ids`, and full retrieval `evidence` so scanned items support follow-ups and the Evidence Drawer.
- **Eco Action Hub (`My Eco Plan` + Savings Calculator):** Save verified tips into a persistent action checklist with progress tracking and WhatsApp-ready copy, plus an illustrative household savings calculator (electricity, water, INR bill, and CO2 avoided).
- **Live `/eval` Dashboard:** Interactive domain and UN SDG coverage charts, searchable KB Explorer, and a one-click 12-case live guardrail & continuity runner with latency, cache-hit badges, and JSON report export.
- **Installable PWA, Voice & Multilingual Mode (EN / TE / HI):** Web app manifest (`src/app/manifest.ts`), lightweight service worker (`public/sw.js` skipping `/api/*`), browser SpeechRecognition mic input + Read Aloud (`en-IN` / `te-IN` / `hi-IN`), and `/api/translate` that translates Telugu/Devanagari inputs *before* retrieval and verified English replies *after* retrieval.
- **API Resilience:** Per-instance IP sliding-window rate limiting (`30 req/min` on `/api/chat` and `/api/translate`, `12 req/min` on `/api/vision`), bounded TTL caching (`10 min` for fresh Gemini answers and translations, `5 min` for guardrail blocks), and automatic KB text fallback when Gemini is unavailable.

---

## Architecture

```text
User (Text / Voice / Camera / TE or HI)
  ?
  ??[non-English input]??> POST /api/translate (to_english, rate-limited & cached)
  ??[camera image]??????> POST /api/vision (1-call JSON classifier -> KB retrieval)
  ??[text / follow-up]??> POST /api/chat
                            ?
                            ?? Normalize + Damerau-Levenshtein typo correction
                            ?? TF-IDF Retrieval vs THRESHOLD = 0.40  (Guardrail 1)
                            ?    ?? No match & not follow-up ??> Calm Scope Card
                            ?    ?? Match / Follow-up context ??> Gemini grounded summary
                            ?                                   (Guardrail 2: UNKNOWN check)
                            ?? Returns answer + KB tips + UN SDG tags + source_ids + evidence
  ?
  ??[TE / HI selected]??> POST /api/translate (from_english, post-retrieval)
```

---

## Knowledge Base Summary (52 Verified Entries, 156 Actionable Tips)

### Domain Coverage

| Domain | Entries |
| :--- | ---: |
| Water Conservation | 8 |
| Electricity Savings | 9 |
| Waste Management | 8 |
| Recycling | 9 |
| Climate Change | 18 |

### UN SDG Tag Frequency

| SDG | Tagged Entries |
| :--- | ---: |
| SDG4 | 11 |
| SDG6 | 13 |
| SDG7 | 9 |
| SDG11 | 28 |
| SDG12 | 28 |
| SDG13 | 23 |

---

## Savings Calculator Benchmarks (Illustrative Estimates)

All calculator outputs are labeled as illustrative estimates and allow editable tariff (`INR/kWh`) and AC running draw (`kW`):

- **Grid CO2 factor:** `0.675 kg CO2/kWh` ? Central Electricity Authority (CEA), *CO2 Baseline Database for the Indian Power Sector*, v22.0 (August 2026), FY 2025-26 all-India weighted average.
- **AC thermostat saving:** `~6%` electricity saved per `1?C` increase ? Bureau of Energy Efficiency (BEE), Ministry of Power, Government of India.
- **Dripping tap:** `~11,356 L/year` per tap at 1 drip/sec (`>3,000 US gal/year`) ? US EPA WaterSense.
- **Standard showerhead:** `~9.46 L/min` (`2.5 US gpm`) ? US EPA WaterSense.
- **LED bulb swap:** `51 W` delta per bulb (`60 W` incandescent vs. `~9 W` 800-lumen LED assumption).

---

## API Endpoints & Limits

| Endpoint | Method | Rate Limit | Cache | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `/api/chat` | `POST` | `30 / min` per IP | `10 min` known / `5 min` blocked (fresh turns only) | Grounded chat, follow-ups, typo trace & `evidence` |
| `/api/vision` | `POST` | `12 / min` per IP | None | Single-call EcoScan image classifier + KB match (`<= ~3 MB`, JPEG/PNG/WebP) |
| `/api/translate` | `POST` | `30 / min` per IP | `10 min` | EN <-> TE / HI translation preserving English KB grounding |

> **Note:** Rate limits and TTL caches are in-memory per serverless instance (best-effort protection for demos and concurrent traffic).

---

## Tech Stack

- **Framework:** Next.js 16.5.3 (App Router, Turbopack, Cache Components), React, TypeScript
- **AI Model:** Google GenAI SDK (`gemini-3.5-flash-lite` default, configurable via `GEMINI_MODEL`)
- **Retrieval & Guardrails:** Custom TF-IDF retriever, Damerau-Levenshtein typo corrector, compound normalizer, strict dual guardrails
- **Client Features:** Web Speech API (STT/TTS), `localStorage` threads & Eco Plan, PWA manifest & service worker
- **Deployment:** Vercel CI/CD (`main` branch)

---

## Local Development

```bash
npm install
```

Create `.env.local` with your Gemini API key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Run locally:

```bash
npm run dev
```

Then open `http://localhost:3000` (chat) and `http://localhost:3000/eval` (dashboard & 12-case live guardrail suite). On Windows PowerShell, use `npm.cmd run dev` / `npm.cmd run build` if script execution policy blocks `npm.ps1`.

To verify live guardrails, typo handling, and continuity, run the 12-case suite directly on `/eval`.

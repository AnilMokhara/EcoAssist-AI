# EcoAssist AI — Intelligent Environmental Awareness & Recommendation System

**EcoAssist AI** is an AI-powered sustainability assistant built to bridge the awareness gap around environmental protection, water conservation, electricity savings, waste management, recycling, and climate change.

Unlike generic chatbots, EcoAssist AI is strictly grounded in a curated sustainability knowledge base, automatically maps queries to relevant **UN Sustainable Development Goals (SDGs)**, delivers personalized practical actions, and honestly refuses off-topic or unverified queries instead of hallucinating.

---

## Core Features (7 Functional Deliverables)

1. **User Query Interface:** Clean, responsive chatbot UI with environmental concern selection and starter prompts.
2. **Verified Knowledge Base:** Structured JSON knowledge base (`src/data/knowledge_base.json`) covering Water Conservation, Electricity Savings, Waste Management, Recycling, and Climate Change.
3. **Intelligent Answer Generation:** Custom TypeScript TF-IDF & keyword retriever (`src/lib/retriever.ts`) paired with the **Google Gemini API** (`@google/genai`) to generate concise, grounded answers.
4. **Personalized Recommendations:** Tailors practical, actionable tips based on the user's selected environmental concern.
5. **UN SDG Identification:** Automatically tags and displays relevant UN SDGs (**SDG 4, SDG 6, SDG 7, SDG 11, SDG 12, SDG 13**) with every response.
6. **Conversation History:** Persists past questions, answers, recommendations, and SDG tags in browser `localStorage` so users can revisit previous queries anytime.
7. **Dual-Guardrail Unknown Query Handling:**
   - **Guardrail 1 (Retrieval Threshold):** Rejects off-topic or low-confidence queries before calling the AI model.
   - **Guardrail 2 (Strict Grounding):** Instructs Gemini to answer *only* from retrieved context or return `UNKNOWN`, while tips, SDG tags, and sources are attached directly from verified JSON data.

---

## Target UN Sustainable Development Goals

| SDG Code | Goal Name |
| :--- | :--- |
| **SDG 4** | Quality Education |
| **SDG 6** | Clean Water and Sanitation |
| **SDG 7** | Affordable and Clean Energy |
| **SDG 11** | Sustainable Cities and Communities |
| **SDG 12** | Responsible Consumption and Production |
| **SDG 13** | Climate Action |

---

## System Architecture

```text
[Chat UI: Next.js + Tailwind CSS]
        │  POST /api/chat { query, concern }
        ▼
[Retriever: src/lib/retriever.ts]
        │  TF-IDF + Keyword Scoring against knowledge_base.json
        ▼
[Guardrail 1: score >= THRESHOLD?]
   ├── No  ──► Return Fallback Reply (is_known: false, empty tips/SDGs)
   └── Yes ──► [Gemini API: gemini-3.5-flash-lite (Guardrail 2)]
                     │  Generates grounded answer (< 120 words)
                     ▼
               [Server attaches verified tips, SDG tags & sources from JSON]
                     │
                     ▼
               [UI renders Answer + SDG Badges + saves to localStorage]
```

---

## Tech Stack

- **Framework:** Next.js (App Router, TypeScript)
- **Styling & Icons:** Tailwind CSS, Lucide React
- **AI Model:** Google Gemini API (`@google/genai`, `gemini-3.5-flash-lite`)
- **Search & Guardrails:** Custom TypeScript TF-IDF & Keyword Retriever
- **Data & Storage:** Static JSON Knowledge Base, Browser `localStorage`
- **Deployment:** Vercel

---

## Project Structure

```text
ecoassist-ai/
├── src/
│   ├── app/
│   │   ├── api/chat/route.ts       # Backend API route, Gemini call & Guardrail 2
│   │   ├── page.tsx                # Main Chat UI, Concern Selector & History
│   │   ├── layout.tsx              # App layout
│   │   └── globals.css             # Tailwind styles
│   ├── components/                 # Reusable UI components
│   ├── data/
│   │   └── knowledge_base.json     # Curated sustainability entries & SDG mappings
│   └── lib/
│       ├── contracts.ts            # Shared TypeScript interfaces & constants
│       └── retriever.ts            # TF-IDF similarity search & Guardrail 1
├── docs/
│   ├── SOURCES.md                  # Verified source links for KB entries
│   └── TEST_QUESTIONS.md           # In-scope & off-topic evaluation queries
└── package.json
```

---

## Getting Started (Local Setup)

### 1. Clone the repository
```bash
git clone [https://github.com/AnilMokhara/EcoAssist-AI.git](https://github.com/AnilMokhara/EcoAssist-AI.git)
cd EcoAssist-AI
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
Create a `.env.local` file in the root directory and add your Google AI Studio API key:
```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

### 4. Run the development server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## API Reference

### `POST /api/chat`

**Request Body:**
```json
{
  "query": "How do I fix a leaking tap?",
  "concern": "Water Conservation"
}
```

**Response (`200 OK`):**
```json
{
  "is_known": true,
  "answer": "Replacing a worn washer usually stops a leaking tap.",
  "recommendations": [
    "Check taps and toilets for leaks monthly",
    "Replace worn washers"
  ],
  "sdg_tags": [
    { "code": "SDG6", "name": "Clean Water and Sanitation" },
    { "code": "SDG12", "name": "Responsible Consumption and Production" }
  ],
  "sources": [
    "Fixing leaking taps (water-01)"
  ]
}
```

---

## Team Roles

- **Frontend & UI/UX:** Chat interface, concern selector, UN SDG badges, and `localStorage` conversation history.
- **Knowledge Base & Content:** Verified sustainability dataset (`knowledge_base.json`), source documentation, and test suite.
- **Backend, AI & DevOps:** Shared TypeScript contracts, TF-IDF retriever, dual guardrails, Gemini API integration, and Vercel deployment.

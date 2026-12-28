// SHARED CONTRACT. Frozen at 0:30. Change only if all 3 members agree.
export const CONCERNS = [
  "Water Conservation",
  "Electricity Savings",
  "Waste Management",
  "Recycling",
  "Climate Change",
] as const;
export type Concern = (typeof CONCERNS)[number];

export const SDG_NAMES = {
  SDG4: "Quality Education",
  SDG6: "Clean Water and Sanitation",
  SDG7: "Affordable and Clean Energy",
  SDG11: "Sustainable Cities and Communities",
  SDG12: "Responsible Consumption and Production",
  SDG13: "Climate Action",
} as const;
export type SDGCode = keyof typeof SDG_NAMES;

export interface KBEntry {
  id: string; // "water-01"
  category: Concern;
  topic: string;
  keywords: string[];
  content: string;
  practical_tips: string[];
  sdg_codes: SDGCode[];
}

export interface ChatRequest {
  query: string;
  concern: Concern;
}

export interface SDGTag {
  code: SDGCode;
  name: string;
}

export interface ChatResponse {
  is_known: boolean;
  answer: string;
  recommendations: string[];
  sdg_tags: SDGTag[];
  sources: string[];
}

export interface HistoryItem {
  id: string;
  query: string;
  concern: Concern;
  response: ChatResponse;
  created_at: string; // ISO date
}

export const API_ROUTE = "/api/chat";
export const HISTORY_KEY = "ecoassist_history";
export const HISTORY_LIMIT = 50;
export const MAX_QUERY_LENGTH = 500;
export const FALLBACK_ANSWER =
  "That question isn't related to sustainability, so it's outside what I can answer from my verified knowledge base. If you ask about water conservation, electricity savings, waste management, recycling, or climate change, I'd be happy to help \u2014 or tap the camera icon to scan an item with EcoScan.";

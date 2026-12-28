import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import {
  CONCERNS,
  SDG_NAMES,
  type ChatResponse,
  type Concern,
} from "@/lib/contracts";
import { retrieve } from "@/lib/retriever";


const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const UNKNOWN_MSG =
  "That doesn't look related to sustainability, so it's outside what I can answer from my verified knowledge base. If you scan or ask about water conservation, electricity savings, waste management, recycling, or climate change, I'd be happy to help.";

interface VisionExtraction {
  is_sustainability_item?: boolean;
  detected_item?: string;
  concern?: string;
  search_query?: string;
}

function parseJsonSafe(raw: string): VisionExtraction | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned) as VisionExtraction;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is not configured." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const rawBase64: string =
      typeof body?.imageBase64 === "string"
        ? body.imageBase64.replace(/^data:[^;]+;base64,/, "").trim()
        : "";
    const mimeType: string =
      typeof body?.mimeType === "string" ? body.mimeType.toLowerCase() : "";
    const selectedConcern: string =
      typeof body?.concern === "string" ? body.concern : "";

    if (!rawBase64 || !ALLOWED_MIME.has(mimeType)) {
      return NextResponse.json(
        { error: "Please provide a valid JPEG, PNG, or WEBP image." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

    const visionRes = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType,
            data: rawBase64,
          },
        },
        {
          text: "Inspect this image for EcoAssist AI and return the required JSON object.",
        },
      ],
      config: {
        responseMimeType: "application/json",
        systemInstruction: [
          "You are the visual classifier for EcoAssist AI, a sustainability assistant.",
          "Decide if the image clearly shows something related to one of these 5 categories:",
          CONCERNS.join(", "),
          "(examples: leaking tap, plastic bottle, glass jar, aluminum can, cardboard, kitchen/food waste, old phone/e-waste, battery, LED/CFL bulb, AC/appliance, charger left plugged in, solar panel, tree/pollution).",
          "Return ONLY JSON matching this exact shape:",
          '{"is_sustainability_item": boolean, "detected_item": "short 2-5 word name", "concern": "one exact category above", "search_query": "short 4-8 word natural question matching the item"}',
          'If the image is unrelated (selfie, pet, blank wall, textbook, shoe, meme), set "is_sustainability_item": false and leave "search_query": "".',
        ].join(" "),
      },
    });

    const parsed = parseJsonSafe(visionRes.text ?? "");
    if (!parsed || !parsed.is_sustainability_item || !parsed.search_query) {
      const itemLabel = parsed?.detected_item?.trim();
      const response: ChatResponse & { detected_item?: string } = {
        is_known: false,
        answer: itemLabel
          ? `I detected "${itemLabel}", which isn't related to sustainability, so it's outside what I can answer from my verified knowledge base. If you scan or ask about water conservation, electricity savings, waste management, recycling, or climate change, I'd be happy to help.`
          : UNKNOWN_MSG,
        recommendations: [],
        sdg_tags: [],
        sources: [],
        detected_item: itemLabel || undefined,
      };
      return NextResponse.json(response);
    }

    const concern: Concern = CONCERNS.includes(selectedConcern as Concern)
      ? (selectedConcern as Concern)
      : CONCERNS.includes(parsed.concern as Concern)
      ? (parsed.concern as Concern)
      : CONCERNS[0];

    const detectedItem = parsed.detected_item?.trim() || "scanned item";

    const { matches } = retrieve(parsed.search_query, concern);

    if (matches.length === 0) {
      const response: ChatResponse & {
        detected_item: string;
        detected_domain: Concern;
      } = {
        is_known: false,
        answer: `Detected "${detectedItem}", but detailed guidance for it is not yet available in our verified sustainability knowledge base.`,
        recommendations: [],
        sdg_tags: [],
        sources: [],
        detected_item: detectedItem,
        detected_domain: concern,
      };
      return NextResponse.json(response);
    }

    const primary = matches[0];
    const recommendations = Array.from(new Set(primary.practical_tips)).slice(
      0,
      4
    );

    const sdgCodes = Array.from(
      new Set(matches.flatMap((m) => m.sdg_codes))
    );
    const sdg_tags = sdgCodes.map((code) => ({
      code,
      name: SDG_NAMES[code as keyof typeof SDG_NAMES] ?? code,
    }));

    const sources = matches.map((m) => `${m.topic} (${m.id})`);

    let answer = `Detected "${detectedItem}". ${primary.content}`;
    try {
      const summaryRes = await ai.models.generateContent({
        model,
        contents: `Detected item: ${detectedItem}\nVerified fact: ${primary.content}`,
        config: {
          systemInstruction:
            'Explain in 1 to 2 clear sentences (max 45 words) what the user scanned and the key sustainability fact using ONLY the verified fact provided. Never say "based on the provided context" and do not list bullet points.',
        },
      });
      if (summaryRes.text?.trim()) {
        answer = summaryRes.text.trim();
      }
    } catch {
      // Fallback to direct KB content if second Gemini call fails
    }

    const response: ChatResponse & {
      detected_item: string;
      detected_domain: Concern;
    } = {
      is_known: true,
      answer,
      recommendations,
      sdg_tags,
      sources,
      detected_item: detectedItem,
      detected_domain: concern,
    };

    return NextResponse.json(response);
  } catch (err) {
    console.error("Vision route error:", err);
    return NextResponse.json(
      { error: "Failed to analyze image." },
      { status: 500 }
    );
  }
}
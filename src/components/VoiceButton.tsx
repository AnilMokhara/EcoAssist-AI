"use client";

import React, { useEffect, useRef, useState } from "react";

interface SpeechAlt {
  transcript: string;
}

interface SpeechResult {
  0: SpeechAlt;
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<SpeechResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((e: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => BrowserSpeechRecognition;

interface VoiceButtonProps {
  lang: "en" | "te" | "hi";
  disabled?: boolean;
  onTranscript: (text: string) => void;
}

const SPEECH_LANG: Record<"en" | "te" | "hi", string> = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
};

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export default function VoiceButton({
  lang,
  disabled,
  onTranscript,
}: VoiceButtonProps) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const recRef = useRef<BrowserSpeechRecognition | null>(null);

  useEffect(() => {
    setSupported(Boolean(getSpeechCtor()));
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  if (!supported) return null;

  const toggleListening = () => {
    if (disabled) return;
    setErrorMsg("");

    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        setListening(false);
      }
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = SPEECH_LANG[lang];
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    rec.onresult = (e) => {
      const first = e.results?.[0]?.[0]?.transcript?.trim();
      if (first) onTranscript(first);
    };

    rec.onerror = (e) => {
      const code = e.error || "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        setErrorMsg("Microphone permission blocked");
      } else if (code === "no-speech") {
        setErrorMsg("No speech detected");
      } else if (code !== "aborted") {
        setErrorMsg("Voice input unavailable");
      }
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };

    try {
      recRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setErrorMsg("Could not start microphone");
    }
  };

  return (
    <button
      type="button"
      className={`voice-btn${listening ? " listening" : ""}`}
      onClick={toggleListening}
      disabled={disabled}
      aria-label={listening ? "Stop voice input" : "Start voice input"}
      title={errorMsg || (listening ? "Listening... tap to stop" : `Speak (${SPEECH_LANG[lang]})`)}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" x2="12" y1="19" y2="22" />
      </svg>
    </button>
  );
}
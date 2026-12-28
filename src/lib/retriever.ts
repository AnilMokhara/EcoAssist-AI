import kbData from "@/data/knowledge_base.json";
import type { Concern, KBEntry } from "./contracts";

const KB = kbData as KBEntry[];
export const THRESHOLD = 0.4; // raise = stricter, lower = more lenient

const STOP = new Set(
  (
    "a an the is are was were be to of in on for and or how what why " +
    "when where which who can could do does i my me we our you your it its this that " +
    "with at from should would will way ways some any about tell please help much many " +
    "best reduce save use using make home"
  ).split(" ")
);

const stem = (w: string) =>
  w.length > 4
    ? w.replace(/(ing|ed|es|s)$/, "").replace(/e$/, "")
    : w.replace(/s$/, "");

const tokens = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((w) => !STOP.has(w))
    .map(stem);

const DOCS = KB.map((entry) => ({
  entry,
  strong: new Set(tokens(entry.topic + " " + entry.keywords.join(" "))),
  weak: new Set(tokens(entry.content + " " + entry.practical_tips.join(" "))),
}));

const idf = (t: string) => {
  const df = DOCS.filter((d) => d.strong.has(t) || d.weak.has(t)).length;
  return Math.log((DOCS.length + 1) / (df + 1)) + 1;
};

export function retrieve(query: string, concern: Concern) {
  const q = [...new Set(tokens(query))];
  const total = q.reduce((sum, t) => sum + idf(t), 0);

  const ranked = DOCS.map((d) => {
    let hit = 0;
    let strongHits = 0;
    for (const t of q) {
      if (d.strong.has(t)) {
        hit += idf(t);
        strongHits++;
      } else if (d.weak.has(t)) {
        hit += 0.5 * idf(t);
      }
    }
    return { entry: d.entry, score: strongHits && total ? hit / total : 0 };
  });

  // The concern only re-orders matches. It never lets a weak match pass.
  const boost = (r: (typeof ranked)[number]) =>
    r.score + (r.entry.category === concern ? 0.1 : 0);

  const matches = ranked
    .filter((r) => r.score >= THRESHOLD)
    .sort((a, b) => boost(b) - boost(a))
    .slice(0, 3)
    .map((r) => r.entry);

  const inConcern = ranked
    .filter((r) => r.entry.category === concern)
    .sort((a, b) => b.score - a.score)[0]?.entry;

  return { matches, inConcern };
}

import type { Rule, Weekday } from "./schedule";

/** Compact rule as written by scripts/build-data.mjs: [day(0-6, 7=holiday-only), from, to, weekBits, holidays(0|1)] */
export type CompactRule = [number, number, number, number, number];

export interface SideCorrection {
  source: string;
  reported: string; // YYYY-MM-DD
  note?: string;
}
export interface SideRecord {
  id: number; // feature id shared with line geometry
  cnn: string;
  side: "L" | "R";
  street: string;
  limits: string;
  blockside: string;
  mid: [number, number]; // lon, lat
  r: CompactRule[];
  /** Present when scripts/build-data.mjs applied a posted-sign correction. */
  corrected?: SideCorrection;
}
/** Shape of the full build-input index (data/full/sweep-index.json). Not served: the app loads chunks (see chunks.ts). */
export interface SweepIndex {
  generated: string;
  source: string;
  sides: SideRecord[];
}

export function decodeRule(c: CompactRule): Rule {
  const [day, from, to, bits, hol] = c;
  return {
    day: day === 7 ? "H" : (day as Weekday),
    from, to,
    weeks: [0, 1, 2, 3, 4].map((i) => ((bits >> i) & 1) === 1) as Rule["weeks"],
    holidays: hol === 1,
  };
}

export function encodeRule(r: Rule): CompactRule {
  const bits = r.weeks.reduce((acc, w, i) => acc | ((w ? 1 : 0) << i), 0);
  return [r.day === "H" ? 7 : r.day, r.from, r.to, bits, r.holidays ? 1 : 0];
}

/** One block as listed in search.json (first side of the CNN). */
export interface StreetHit { id: number; cnn: string; street: string; limits: string; mid: [number, number] }

export function streetHitsFromRows(rows: [number, string, string, string, number, number][]): StreetHit[] {
  return rows.map(([id, cnn, street, limits, lon, lat]) => ({ id, cnn, street, limits, mid: [lon, lat] }));
}

/** Very small offline street search over the dataset (no external geocoder). */
export function searchStreets<T extends { cnn: string; street: string; limits: string }>(sides: T[], q: string, limit = 8): T[] {
  const needle = q.trim().toLowerCase().replace(/\s+/g, " ");
  if (needle.length < 2) return [];
  const terms = needle.split(" ");
  const seen = new Set<string>();
  const out: T[] = [];
  for (const s of sides) {
    const hay = `${s.street} ${s.limits}`.toLowerCase();
    if (!terms.every((t) => hay.includes(t))) continue;
    if (seen.has(s.cnn)) continue;
    seen.add(s.cnn);
    out.push(s);
  }
  out.sort((a, b) => {
    const as = a.street.toLowerCase().startsWith(terms[0]) ? 0 : 1;
    const bs = b.street.toLowerCase().startsWith(terms[0]) ? 0 : 1;
    return as - bs || a.street.localeCompare(b.street) || a.limits.localeCompare(b.limits);
  });
  return out.slice(0, limit);
}

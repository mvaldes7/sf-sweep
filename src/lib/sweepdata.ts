import { boxAround, cellPath, cellsForBox, type CellChunk, type Manifest, type RuleCountsFile, type SearchFile } from "./chunks";
import { decodeRule, type SideRecord } from "./data";
import type { Rule } from "./schedule";

export type Fetcher = (url: string) => Promise<Response>;
export interface Ingest { sides: SideRecord[]; lines: [number, [number, number][]][] }

/**
 * Lazy sweep data: a small manifest first, then only the grid-cell chunks the visible map area (or a tapped,
 * searched or parked block) needs. Loaded sides accumulate in `sides` / `byId` / `rulesById`; a chunk is
 * fetched once, and a failed fetch is forgotten so the next call retries it.
 */
export class SweepStore {
  manifest: Manifest | null = null;
  readonly sides: SideRecord[] = [];
  readonly byId = new Map<number, SideRecord>();
  readonly rulesById = new Map<number, Rule[]>();
  /** Called with whatever a chunk added (sides not seen before, and their geometry). */
  onIngest: (added: Ingest) => void = () => {};
  private readonly cells = new Map<string, Promise<void>>();
  private searchP: Promise<SearchFile["rows"]> | null = null;
  private countsP: Promise<RuleCountsFile> | null = null;
  private readonly seenLines = new Set<number>();

  constructor(private readonly base: string, private readonly fetcher: Fetcher = (u) => fetch(u)) {}

  private async json<T>(rel: string): Promise<T> {
    const res = await this.fetcher(`${this.base}/${rel}`);
    if (!res.ok) throw new Error(`${rel} ${res.status}`);
    return (await res.json()) as T;
  }

  async init(): Promise<Manifest> {
    const m = await this.json<Manifest>("manifest.json");
    if (m?.version !== 1 || !m.grid || !m.cells) throw new Error("manifest invalid");
    this.manifest = m;
    return m;
  }

  /** Cells that exist for the box and have not loaded yet. */
  pendingFor(west: number, south: number, east: number, north: number): string[] {
    const m = this.manifest;
    if (!m) return [];
    return cellsForBox(m.grid, west, south, east, north).filter((k) => k in m.cells && !this.isLoaded(k));
  }
  private loaded = new Set<string>();
  isLoaded(key: string) { return this.loaded.has(key); }

  private loadCell(key: string): Promise<void> {
    let p = this.cells.get(key);
    if (!p) {
      p = this.json<CellChunk>(cellPath(key)).then((c) => {
        if (!Array.isArray(c?.sides) || !Array.isArray(c?.lines)) throw new Error(`chunk ${key} invalid`);
        const added: Ingest = { sides: [], lines: [] };
        for (const s of c.sides) {
          if (this.byId.has(s.id)) continue;
          this.byId.set(s.id, s); this.rulesById.set(s.id, s.r.map(decodeRule)); this.sides.push(s); added.sides.push(s);
        }
        for (const l of c.lines) if (!this.seenLines.has(l[0])) { this.seenLines.add(l[0]); added.lines.push(l); }
        this.loaded.add(key);
        if (added.sides.length || added.lines.length) this.onIngest(added);
      });
      this.cells.set(key, p);
      p.catch(() => { if (this.cells.get(key) === p) this.cells.delete(key); });
    }
    return p;
  }

  /** Load every cell the box touches. Resolves when all are in; rejects (after loading the rest) if any failed. */
  async ensureBox(west: number, south: number, east: number, north: number): Promise<void> {
    const m = this.manifest;
    if (!m) throw new Error("manifest not loaded");
    const keys = cellsForBox(m.grid, west, south, east, north).filter((k) => k in m.cells);
    const results = await Promise.allSettled(keys.map((k) => this.loadCell(k)));
    const failed = results.filter((r) => r.status === "rejected");
    if (failed.length) throw new Error(`${failed.length} of ${keys.length} data chunks failed to load`);
  }

  /** Load the cells within `padLat` degrees of latitude of a point (about 111 km per degree). */
  ensureAround(lon: number, lat: number, padLat: number): Promise<void> {
    const [w, s, e, n] = boxAround(lon, lat, padLat);
    return this.ensureBox(w, s, e, n);
  }

  /** One row per block for street search. Fetched on first use. */
  loadSearch(): Promise<SearchFile["rows"]> {
    const m = this.manifest;
    if (!m) return Promise.reject(new Error("manifest not loaded"));
    const p = (this.searchP ??= this.json<SearchFile>(m.files.search).then((f) => {
      if (!Array.isArray(f?.rows)) throw new Error("search invalid");
      return f.rows;
    }));
    p.catch(() => { if (this.searchP === p) this.searchP = null; });
    return p;
  }

  /** Distinct rule sets with side counts: exact citywide Plan numbers without loading every chunk. */
  loadRuleCounts(): Promise<RuleCountsFile> {
    const m = this.manifest;
    if (!m) return Promise.reject(new Error("manifest not loaded"));
    const p = (this.countsP ??= this.json<RuleCountsFile>(m.files.ruleCounts).then((f) => {
      if (!Array.isArray(f?.rules)) throw new Error("rule counts invalid");
      return f;
    }));
    p.catch(() => { if (this.countsP === p) this.countsP = null; });
    return p;
  }
}

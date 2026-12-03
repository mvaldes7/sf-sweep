// Pure part (no node imports, so tests and the type check can load it). The CLI/writer is scripts/split-data.ts.
// Splits the full sweep index + geometry (scripts/build-data.mjs output) into the chunked layout the app loads:
// a manifest, per-grid-cell chunks (schedule + geometry for blocks touching the cell), a street search file and
// citywide rule counts. The full files are build inputs only and are never served.
import {
  DEFAULT_CELL, cellPath, cellsForBox,
  type CellChunk, type ChunkLine, type ChunkSide, type Manifest, type RuleCountsFile, type SearchFile,
} from "../src/lib/chunks.ts";

interface FullIndex { generated: string; source: string; sides: ChunkSide[] }
interface FullGeo { features: { id: number; geometry: { coordinates: [number, number][] } }[] }

/** Soft ceiling per chunk: the grid is tuned so real data sits well under it; the build fails if it is exceeded. */
export const MAX_CELL_BYTES = 600_000;

export function splitSweepData(index: FullIndex, geo: FullGeo, cell = DEFAULT_CELL) {
  const lines = new Map<number, [number, number][]>();
  for (const f of geo.features) lines.set(f.id, f.geometry.coordinates);

  // Both sides of a block always land in the same cells so the sign card can show the pair.
  const byCnn = new Map<string, ChunkSide[]>();
  for (const s of index.sides) {
    const g = byCnn.get(s.cnn);
    if (g) g.push(s); else byCnn.set(s.cnn, [s]);
  }
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const boxes = new Map<string, [number, number, number, number]>();
  for (const [cnn, ss] of byCnn) {
    let w = Infinity, s0 = Infinity, e = -Infinity, n = -Infinity;
    for (const s of ss) {
      for (const [x, y] of [s.mid, ...(lines.get(s.id) ?? [])]) { w = Math.min(w, x); e = Math.max(e, x); s0 = Math.min(s0, y); n = Math.max(n, y); }
    }
    boxes.set(cnn, [w, s0, e, n]);
    west = Math.min(west, w); east = Math.max(east, e); south = Math.min(south, s0); north = Math.max(north, n);
  }
  if (!byCnn.size) throw new Error("split-data: index has no sides");
  const lon0 = Math.floor(west / cell.dLon) * cell.dLon;
  const lat0 = Math.floor(south / cell.dLat) * cell.dLat;
  const grid = {
    lon0: +lon0.toFixed(6), lat0: +lat0.toFixed(6), dLon: cell.dLon, dLat: cell.dLat,
    cols: Math.floor((east - lon0) / cell.dLon) + 1, rows: Math.floor((north - lat0) / cell.dLat) + 1,
  };

  const cells = new Map<string, CellChunk>();
  for (const [cnn, ss] of byCnn) {
    const [w, s0, e, n] = boxes.get(cnn)!;
    for (const key of cellsForBox(grid, w, s0, e, n)) {
      let chunk = cells.get(key);
      if (!chunk) { chunk = { sides: [], lines: [] }; cells.set(key, chunk); }
      for (const s of ss) {
        chunk.sides.push(s);
        const ln = lines.get(s.id);
        if (ln) chunk.lines.push([s.id, ln] as ChunkLine);
      }
    }
  }

  const files: Record<string, string> = {};
  const sizes: Record<string, number> = {};
  for (const [key, chunk] of [...cells].sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))) {
    chunk.sides.sort((a, b) => a.id - b.id);
    chunk.lines.sort((a, b) => a[0] - b[0]);
    const body = JSON.stringify(chunk);
    const bytes = new TextEncoder().encode(body).length;
    if (bytes > MAX_CELL_BYTES) throw new Error(`split-data: cell ${key} is ${bytes} bytes (> ${MAX_CELL_BYTES}); use a finer grid`);
    files[cellPath(key)] = body;
    sizes[key] = bytes;
  }

  const rows: SearchFile["rows"] = [];
  const seen = new Set<string>();
  for (const s of index.sides) {
    if (seen.has(s.cnn)) continue;
    seen.add(s.cnn);
    rows.push([s.id, s.cnn, s.street, s.limits, s.mid[0], s.mid[1]]);
  }
  files["search.json"] = JSON.stringify({ version: 1, rows } satisfies SearchFile);

  const counts = new Map<string, { r: ChunkSide["r"]; n: number }>();
  for (const s of index.sides) {
    const k = JSON.stringify(s.r);
    const c = counts.get(k);
    if (c) c.n++; else counts.set(k, { r: s.r, n: 1 });
  }
  files["rule-counts.json"] = JSON.stringify({
    version: 1, total: index.sides.length, rules: [...counts.values()].map((c) => [c.r, c.n]),
  } satisfies RuleCountsFile);

  const manifest: Manifest = {
    version: 1, generated: index.generated, source: index.source, grid, cells: sizes,
    totals: { sides: index.sides.length, blocks: byCnn.size },
    files: { search: "search.json", ruleCounts: "rule-counts.json" },
  };
  files["manifest.json"] = JSON.stringify(manifest);
  return { files, manifest };
}


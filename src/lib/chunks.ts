/**
 * Sweep data is served as a manifest plus small per-area chunks instead of one multi-MB index.
 * Layout under /data/sweep (written by scripts/split-data.ts):
 *   manifest.json        grid definition + which cells exist (loaded first, tiny)
 *   cells/{col}-{row}.json   { sides, lines } for every block whose geometry touches that grid cell
 *   search.json          one row per block (CNN) for street search (loaded on the first search)
 *   rule-counts.json     distinct rule sets with side counts, for the citywide Plan counts
 * Types and grid math live here so the build script, the app and the tests share one definition.
 * Keep this file free of imports that need a bundler: scripts run it with Node's type stripping.
 */
export interface SideCorrection { source: string; reported: string; note?: string }
export type ChunkRule = [number, number, number, number, number];
export interface ChunkSide {
  id: number; cnn: string; side: "L" | "R"; street: string; limits: string; blockside: string;
  mid: [number, number]; r: ChunkRule[]; corrected?: SideCorrection;
}
/** [side id, [lon, lat][]] */
export type ChunkLine = [number, [number, number][]];
export interface CellChunk { sides: ChunkSide[]; lines: ChunkLine[] }

export interface Grid { lon0: number; lat0: number; dLon: number; dLat: number; cols: number; rows: number }
export interface Manifest {
  version: 1;
  generated: string;
  source: string;
  grid: Grid;
  /** cell key -> file size in bytes */
  cells: Record<string, number>;
  totals: { sides: number; blocks: number };
  files: { search: string; ruleCounts: string };
}
/** [side id, cnn, street, limits, lon, lat], first side of each block (CNN) in id order. */
export type SearchRow = [number, string, string, string, number, number];
export interface SearchFile { version: 1; rows: SearchRow[] }
export interface RuleCountsFile { version: 1; total: number; rules: [ChunkRule[], number][] }

export const DEFAULT_CELL = { dLon: 0.02, dLat: 0.015 };

export const cellKey = (col: number, row: number) => `${col}-${row}`;
export const cellPath = (key: string) => `cells/${key}.json`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Keys of the grid cells a lon/lat box touches. A box that only partly overlaps the grid is clipped to it;
 * a box entirely outside the grid (a user outside San Francisco, say) touches nothing.
 */
export function cellsForBox(grid: Grid, west: number, south: number, east: number, north: number): string[] {
  const c0 = Math.floor((west - grid.lon0) / grid.dLon), c1 = Math.floor((east - grid.lon0) / grid.dLon);
  const r0 = Math.floor((south - grid.lat0) / grid.dLat), r1 = Math.floor((north - grid.lat0) / grid.dLat);
  if (c1 < 0 || c0 > grid.cols - 1 || r1 < 0 || r0 > grid.rows - 1) return [];
  const out: string[] = [];
  for (let c = clamp(c0, 0, grid.cols - 1); c <= clamp(c1, 0, grid.cols - 1); c++) {
    for (let r = clamp(r0, 0, grid.rows - 1); r <= clamp(r1, 0, grid.rows - 1); r++) out.push(cellKey(c, r));
  }
  return out;
}

/** Box around a point, `pad` degrees of latitude on each side (longitude scaled to match). */
export function boxAround(lon: number, lat: number, padLat: number): [number, number, number, number] {
  const padLon = padLat / Math.cos((lat * Math.PI) / 180);
  return [lon - padLon, lat - padLat, lon + padLon, lat + padLat];
}

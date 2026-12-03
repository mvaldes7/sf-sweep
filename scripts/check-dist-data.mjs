// Fails the build/deploy when the generated data is missing or invalid in dist
// (run `pnpm data`, `pnpm tickets`, and `pnpm basemap` first).
// Set ALLOW_MISSING_DATA=1 to skip (CI only; CI has no generated data).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ADDRESS_SHARDS, addressShard } from "../src/lib/addresses.ts";
import { CORRECTIONS_PATH, invalidCorrections, loadCorrections } from "./corrections.mjs";

export const REQUIRED_FILES = [
  "data/sweep/manifest.json", "data/sweep/search.json", "data/sweep/rule-counts.json", "data/sweep-times.json",
  "data/basemap/meta.json", "data/basemap/0/0/0.mvt",
];

export const JSON_DATA_FILES = ["data/sweep/manifest.json", "data/sweep/search.json", "data/sweep/rule-counts.json", "data/sweep-times.json"];

/** The pre-split whole-city files. They are build inputs now (data/full) and must not ship: each is over 3 MB. */
export const LEGACY_FULL_FILES = ["data/sweep-index.json", "data/sweep-sides.geojson"];

/** Every file the app serves from data/sweep must stay under this (chunks are a few hundred KB; this is a hard ceiling). */
export const SWEEP_MAX_FILE_BYTES = 3 * 1000 * 1000;

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function missingData(dist = "dist") {
  const missing = REQUIRED_FILES.filter((f) => !existsSync(join(dist, f)) || statSync(join(dist, f)).size === 0);
  const z15 = join(dist, "data/basemap/15");
  if (!existsSync(z15) || readdirSync(z15).length === 0) missing.push("data/basemap/15/* (max zoom tiles)");
  return missing;
}

/**
 * Parse and check the top-level shape of the generated JSON files.
 * Skips missing or empty files; those are reported by missingData.
 * An HTML 404 (or any other non-JSON body) saved under these names fails.
 */
export function invalidCorrectionsFile(path = CORRECTIONS_PATH) {
  if (!existsSync(path) || statSync(path).size === 0) return [`${path}: missing or empty`];
  try {
    return invalidCorrections(JSON.parse(readFileSync(path, "utf8"))).map((m) => `${path}: ${m}`);
  } catch {
    return [`${path}: not valid JSON`];
  }
}

export function invalidJsonData(dist = "dist") {
  const problems = [];
  const check = (rel, validate) => {
    const path = join(dist, rel);
    if (!existsSync(path) || statSync(path).size === 0) return;
    let data;
    try {
      data = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      problems.push(`${rel}: not valid JSON (refusing HTML 404 pages or other non-JSON bodies)`);
      return;
    }
    const err = validate(data);
    if (err) problems.push(`${rel}: ${err}`);
  };

  check("data/sweep/manifest.json", (data) => {
    if (!isPlainObject(data)) return "expected a JSON object with grid, cells and files";
    const missing = ["generated", "source", "grid", "cells", "files"].filter((k) => !(k in data));
    if (missing.length) return `missing top-level keys: ${missing.join(", ")}`;
    return null;
  });

  check("data/sweep/search.json", (data) => {
    if (!isPlainObject(data) || !Array.isArray(data.rows)) return "expected a JSON object with a rows array";
    return null;
  });

  check("data/sweep/rule-counts.json", (data) => {
    if (!isPlainObject(data) || !Array.isArray(data.rules)) return "expected a JSON object with a rules array";
    return null;
  });

  check("data/sweep-times.json", (data) => {
    if (!isPlainObject(data)) return "expected a JSON object with range and sides";
    const missing = ["range", "sides"].filter((k) => !(k in data));
    if (missing.length) return `missing top-level keys: ${missing.join(", ")}`;
    if (!isPlainObject(data.range) || !("from" in data.range) || !("to" in data.range)) {
      return "range must be an object with from and to";
    }
    if (!isPlainObject(data.sides)) return "sides must be an object keyed by side id";
    return null;
  });

  return problems;
}

/** Manifest shape plus every listed chunk: present, valid JSON, right shape, under the size ceiling. */
export function invalidSweepChunks(dist = "dist") {
  const problems = [];
  const base = join(dist, "data/sweep");
  for (const f of LEGACY_FULL_FILES) {
    if (existsSync(join(dist, f))) problems.push(`${f}: whole-city file must not be served (build inputs live in data/full; the app loads data/sweep/ chunks)`);
  }
  const mpath = join(base, "manifest.json");
  if (!existsSync(mpath) || statSync(mpath).size === 0) return problems;
  let m;
  try { m = JSON.parse(readFileSync(mpath, "utf8")); } catch { return problems; } // reported by invalidJsonData
  const g = m?.grid;
  if (!isPlainObject(m) || m.version !== 1 || !isPlainObject(g) || !isPlainObject(m.cells) || !isPlainObject(m.files)) {
    return [...problems, "data/sweep/manifest.json: expected version 1 with grid, cells and files"];
  }
  for (const k of ["lon0", "lat0", "dLon", "dLat", "cols", "rows"]) {
    if (typeof g[k] !== "number" || !Number.isFinite(g[k])) problems.push(`data/sweep/manifest.json: grid.${k} must be a number`);
  }
  for (const key of Object.keys(m.cells)) {
    const rel = `data/sweep/cells/${key}.json`;
    const path = join(dist, rel);
    if (!existsSync(path) || statSync(path).size === 0) { problems.push(`${rel}: listed in the manifest but missing`); continue; }
    try {
      const c = JSON.parse(readFileSync(path, "utf8"));
      if (!isPlainObject(c) || !Array.isArray(c.sides) || !Array.isArray(c.lines)) problems.push(`${rel}: expected { sides, lines } arrays`);
    } catch { problems.push(`${rel}: not valid JSON`); }
  }
  for (const f of listFiles(base)) {
    const size = statSync(f).size;
    if (size >= SWEEP_MAX_FILE_BYTES) problems.push(`${f}: ${size} bytes, over the ${SWEEP_MAX_FILE_BYTES} byte limit for served sweep files`);
  }
  return problems;
}

/**
 * The address index ships as dist/addresses/{n}.json shards plus manifest.json (never the old 6.6 MB addresses.json).
 * Every shard must exist, parse, stay under the size ceiling, and hold only streets that hash to that shard
 * (the client fetches exactly one shard per search, so a street in the wrong shard would be unfindable).
 */
export function invalidAddressShards(dist = "dist") {
  const problems = [];
  if (existsSync(join(dist, "addresses.json"))) problems.push("addresses.json: whole address index must not be served (the app loads addresses/{n}.json shards)");
  const mpath = join(dist, "addresses/manifest.json");
  if (!existsSync(mpath) || statSync(mpath).size === 0) return [...problems, "addresses/manifest.json: missing (run node scripts/build-addresses.mjs)"];
  let m;
  try { m = JSON.parse(readFileSync(mpath, "utf8")); } catch { return [...problems, "addresses/manifest.json: not valid JSON"]; }
  if (!isPlainObject(m) || m.version !== 1 || m.shards !== ADDRESS_SHARDS || !isPlainObject(m.files) || !Number.isInteger(m.count)) {
    return [...problems, `addresses/manifest.json: expected version 1 with ${ADDRESS_SHARDS} shards, files and count`];
  }
  let rows = 0;
  for (let n = 0; n < m.shards; n++) {
    const rel = `addresses/${n}.json`;
    const path = join(dist, rel);
    if (!existsSync(path) || statSync(path).size === 0) { problems.push(`${rel}: missing`); continue; }
    const size = statSync(path).size;
    if (size >= SWEEP_MAX_FILE_BYTES) problems.push(`${rel}: ${size} bytes, over the ${SWEEP_MAX_FILE_BYTES} byte limit`);
    try {
      const shard = JSON.parse(readFileSync(path, "utf8"));
      if (!isPlainObject(shard) || shard.version !== 1 || !isPlainObject(shard.streets)) { problems.push(`${rel}: expected { version: 1, streets }`); continue; }
      for (const [street, list] of Object.entries(shard.streets)) {
        if (addressShard(street) !== n) problems.push(`${rel}: street ${street} belongs in shard ${addressShard(street)}`);
        rows += Array.isArray(list) ? list.length : 0;
      }
    } catch { problems.push(`${rel}: not valid JSON`); }
  }
  if (rows !== m.count) problems.push(`addresses: shards hold ${rows} points but manifest says ${m.count}`);
  for (const f of listFiles(join(dist, "addresses"))) {
    if (!/addresses[\\/](manifest|\d+)\.json$/.test(f)) problems.push(`${f}: unexpected file in addresses/`);
  }
  return problems;
}

function listFiles(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p)); else out.push(p);
  }
  return out;
}

/** Union of every side in the built chunks (a block touching several cells appears once), sorted by id. */
export function readChunkSides(dist = "dist") {
  const mpath = join(dist, "data/sweep/manifest.json");
  const m = JSON.parse(readFileSync(mpath, "utf8"));
  const byId = new Map();
  for (const key of Object.keys(m.cells)) {
    const c = JSON.parse(readFileSync(join(dist, `data/sweep/cells/${key}.json`), "utf8"));
    for (const s of c.sides) byId.set(s.id, s);
  }
  return { sides: [...byId.values()].sort((a, b) => a.id - b.id) };
}

/** When a built index is present, every corrections entry must appear with a `corrected` flag. */
export function invalidCorrectedIndex(index, corrections = loadCorrections()) {
  const problems = [];
  if (!index || !Array.isArray(index.sides)) return ["sweep chunks: sides must be an array"];
  for (const c of corrections.corrections || []) {
    const hits = index.sides.filter((s) => String(s.cnn) === String(c.cnn) && s.side === c.side);
    if (!hits.length) {
      problems.push(`sweep chunks: correction cnn ${c.cnn} side ${c.side} was not applied (side missing)`);
      continue;
    }
    for (const s of hits) {
      if (!s.corrected || typeof s.corrected !== "object") {
        problems.push(`sweep chunks: side ${s.id} (cnn ${c.cnn} ${c.side}) is missing the corrected flag`);
      }
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const corr = invalidCorrectionsFile();
  if (process.env.ALLOW_MISSING_DATA === "1") {
    // Addresses come from the committed snapshot, not generated data, so they are always checked when a dist exists.
    const addr = existsSync(join(process.argv[2] || "dist", "addresses")) ? invalidAddressShards(process.argv[2] || "dist") : [];
    if (corr.length || addr.length) { console.error(`Invalid corrections file or address shards:\n  ${[...corr, ...addr].join("\n  ")}`); process.exit(1); }
    console.log("data check skipped (ALLOW_MISSING_DATA=1)"); process.exit(0);
  }
  const dist = process.argv[2] || "dist";
  const missing = missingData(dist);
  const invalid = [...invalidJsonData(dist), ...corr];
  invalid.push(...invalidSweepChunks(dist), ...invalidAddressShards(dist));
  if (!invalid.length && !missing.length) {
    try { invalid.push(...invalidCorrectedIndex(readChunkSides(dist))); }
    catch (e) { invalid.push(`sweep chunks: unreadable (${e.message})`); }
  }
  if (missing.length || invalid.length) {
    if (missing.length) console.error(`Missing generated data in ${dist}/:\n  ${missing.join("\n  ")}`);
    if (invalid.length) console.error(`Invalid generated data in ${dist}/:\n  ${invalid.join("\n  ")}`);
    console.error("Run `pnpm data`, `pnpm tickets`, and `pnpm basemap`, then `pnpm build`. To restore ticket times without rerunning the citations pipeline, fetch sweep-times.json from a specific older Pages deployment with curl --fail (never from the production hostname). See docs/DEPLOY.md.");
    process.exit(1);
  }
  console.log("data check passed");
}

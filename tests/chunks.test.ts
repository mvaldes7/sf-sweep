import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import holidaysJson from "../src/data/holidays.json";
import { boxAround, cellsForBox, type CellChunk, type Manifest, type SearchFile } from "../src/lib/chunks";
import { decodeRule, searchStreets, streetHitsFromRows, type SweepIndex } from "../src/lib/data";
import { HolidayTable, ruleActiveAt, type Holiday } from "../src/lib/schedule";
import { SweepStore } from "../src/lib/sweepdata";
import { SWEEP_MAX_FILE_BYTES } from "../scripts/check-dist-data.mjs";
import { MAX_CELL_BYTES, splitSweepData } from "../scripts/split-sweep.ts";

const fixture = (name: string) => JSON.parse(readFileSync(`tests/fixtures/data/${name}`, "utf8"));
const index = fixture("sweep-index.json") as SweepIndex;
const geo = fixture("sweep-sides.geojson");
const hol = new HolidayTable(holidaysJson.holidays as Holiday[]);
const PT = (iso: string, off = "-08:00") => new Date(`${iso}${off}`).getTime();

function split(i = index, g = geo, cell?: { dLon: number; dLat: number }) {
  const { files, manifest } = splitSweepData(i, g, cell);
  const cells = (key: string) => JSON.parse(files[`cells/${key}.json`]) as CellChunk;
  return { files, manifest, cells };
}

describe("split data", () => {
  it("emits a manifest, one file per cell, search and rule counts, all far under 3 MB", () => {
    const { files, manifest } = split();
    expect(Object.keys(files).sort()).toEqual([
      "cells/" + Object.keys(manifest.cells)[0] + ".json", ...Object.keys(manifest.cells).slice(1).map((k) => `cells/${k}.json`),
      "manifest.json", "rule-counts.json", "search.json",
    ].sort());
    for (const [name, body] of Object.entries(files)) {
      expect(new TextEncoder().encode(body).length, name).toBeLessThan(SWEEP_MAX_FILE_BYTES);
    }
    expect(MAX_CELL_BYTES).toBeLessThan(SWEEP_MAX_FILE_BYTES);
    expect(manifest.totals).toEqual({ sides: index.sides.length, blocks: 2 });
  });

  it("keeps Mike's 30th Ave west-side correction: CNN 1642000 shows Friday 7:00 to 7:30 AM", () => {
    const { manifest, cells } = split();
    const west = Object.keys(manifest.cells).flatMap((k) => cells(k).sides).find((s) => s.cnn === "1642000" && s.side === "R");
    expect(west).toBeTruthy();
    expect(west!.blockside).toBe("West");
    expect(west!.r).toEqual([[5, 7, 7.5, 31, 0]]);
    expect(west!.corrected).toMatchObject({ source: "posted sign, reported by Mike", reported: "2026-11-21" });
    const rules = west!.r.map(decodeRule);
    expect(rules).toHaveLength(1);
    // Friday Dec 4, 2026 (not a holiday): sweeping at 7:15, clear at 7:30 and 7:45.
    expect(ruleActiveAt(rules[0], PT("2026-12-04T07:15:00"), hol)).toBe(true);
    expect(ruleActiveAt(rules[0], PT("2026-12-04T07:30:00"), hol)).toBe(false);
    expect(ruleActiveAt(rules[0], PT("2026-12-04T07:45:00"), hol)).toBe(false);
    // The east side keeps its own Thursday window and is not marked corrected.
    const east = Object.keys(manifest.cells).flatMap((k) => cells(k).sides).find((s) => s.cnn === "1642000" && s.side === "L");
    expect(east!.r).toEqual([[4, 10, 12, 10, 0]]);
    expect(east!.corrected).toBeUndefined();
  });

  it("puts both sides of a block, and their lines, in the same chunk", () => {
    const { manifest, cells } = split();
    for (const cnn of ["1642000", "13069000"]) {
      const holders = Object.keys(manifest.cells).filter((k) => cells(k).sides.some((s) => s.cnn === cnn));
      expect(holders.length).toBeGreaterThan(0);
      for (const k of holders) {
        const c = cells(k);
        expect(c.sides.filter((s) => s.cnn === cnn).map((s) => s.side).sort()).toEqual(["L", "R"]);
        for (const s of c.sides) expect(c.lines.some((l) => l[0] === s.id), `line for ${s.id}`).toBe(true);
      }
    }
  });

  it("covers every side and line, and a block touching two cells is in both", () => {
    const wide = structuredClone(index);
    const w = wide.sides.find((s) => s.id === 20807)!;
    const g = structuredClone(geo);
    const line = g.features.find((f: { id: number }) => f.id === 20807);
    // Stretch one block across a cell boundary (0.02 deg grid).
    line.geometry.coordinates = [[-122.4999, 37.7788], [-122.4601, 37.7789]];
    const { manifest, cells } = split(wide, g);
    const holders = Object.keys(manifest.cells).filter((k) => cells(k).sides.some((s) => s.id === w.id));
    expect(holders.length).toBeGreaterThan(1);
    const all = new Set(Object.keys(manifest.cells).flatMap((k) => cells(k).sides.map((s) => s.id)));
    expect(all).toEqual(new Set(index.sides.map((s) => s.id)));
  });

  it("search rows list one entry per block, in index order, and street search works on them", () => {
    const { files } = split();
    const rows = (JSON.parse(files["search.json"]) as SearchFile).rows;
    expect(rows.map((r) => r[1])).toEqual(["13069000", "1642000"]);
    const hits = searchStreets(streetHitsFromRows(rows), "30th ave");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ id: 19466, cnn: "1642000", street: "30th Ave" });
  });

  it("rule counts add up to every side", () => {
    const { files } = split();
    const rc = JSON.parse(files["rule-counts.json"]);
    expect(rc.total).toBe(index.sides.length);
    expect(rc.rules.reduce((n: number, [, c]: [unknown, number]) => n + c, 0)).toBe(index.sides.length);
  });

  it("refuses a cell over the soft ceiling", () => {
    const fat = structuredClone(index);
    fat.sides[0].street = "x".repeat(MAX_CELL_BYTES);
    expect(() => split(fat)).toThrow(/finer grid/);
  });
});

describe("grid math", () => {
  const { manifest } = split();
  it("finds the cells a box touches and clamps to the grid", () => {
    const g = manifest.grid;
    expect(cellsForBox(g, g.lon0, g.lat0, g.lon0 + 0.001, g.lat0 + 0.001)).toEqual(["0-0"]);
    expect(cellsForBox(g, -200, -90, 200, 90)).toHaveLength(g.cols * g.rows);
    // Entirely outside the grid (east of the city): nothing to load, not the nearest edge cell.
    expect(cellsForBox(g, g.lon0 + g.cols * g.dLon + 0.01, g.lat0, g.lon0 + g.cols * g.dLon + 0.02, g.lat0 + 0.01)).toEqual([]);
    expect(cellsForBox(g, g.lon0 - 0.02, g.lat0 - 0.02, g.lon0 - 0.01, g.lat0 - 0.01)).toEqual([]);
    const [w, s, e, n] = boxAround(-122.49, 37.7788, 0.002);
    expect(n - s).toBeCloseTo(0.004);
    expect(e - w).toBeGreaterThan(n - s);
  });
});

describe("SweepStore", () => {
  function fakeFetcher(failFirst: string[] = []) {
    const { files } = split();
    const hits: string[] = [];
    const failed = new Set<string>();
    const fn = async (url: string) => {
      const rel = url.replace("/data/sweep/", "");
      hits.push(rel);
      if (failFirst.includes(rel) && !failed.has(rel)) { failed.add(rel); return new Response("no", { status: 503 }); }
      return files[rel] === undefined ? new Response("nope", { status: 404 }) : new Response(files[rel]);
    };
    return { fn, hits };
  }
  const around30th: [number, number] = [-122.49, 37.7788];

  it("loads the manifest, then only the cells it is asked for, once each", async () => {
    const { fn, hits } = fakeFetcher();
    const store = new SweepStore("/data/sweep", fn);
    const m = await store.init() as Manifest;
    expect(store.sides).toHaveLength(0);
    const added: number[] = [];
    store.onIngest = (a) => added.push(...a.sides.map((s) => s.id));
    await store.ensureAround(...around30th, 0.002);
    expect(store.byId.get(19466)?.street).toBe("30th Ave");
    expect(store.byId.has(769)).toBe(false); // Valencia St is in another cell
    expect(store.rulesById.get(19466)).toHaveLength(1);
    const cellHits = hits.filter((h) => h.startsWith("cells/"));
    await store.ensureAround(...around30th, 0.002);
    expect(hits.filter((h) => h.startsWith("cells/"))).toEqual(cellHits);
    expect(new Set(added).size).toBe(added.length);
    expect(cellHits.length).toBeLessThan(Object.keys(m.cells).length + 1);
    expect(hits).not.toContain("search.json");
  });

  it("rejects when a cell fails, keeps the others, and retries only the failed cell", async () => {
    const probe = split();
    const key = Object.keys(probe.manifest.cells)[0];
    const { fn, hits } = fakeFetcher([`cells/${key}.json`]);
    const store = new SweepStore("/data/sweep", fn);
    await store.init();
    const g = probe.manifest.grid;
    await expect(store.ensureBox(g.lon0, g.lat0, g.lon0 + g.cols * g.dLon, g.lat0 + g.rows * g.dLat)).rejects.toThrow(/failed to load/);
    const loadedAfterFail = store.sides.length;
    expect(loadedAfterFail).toBeGreaterThan(0);
    expect(loadedAfterFail).toBeLessThan(index.sides.length + 1);
    await store.ensureBox(g.lon0, g.lat0, g.lon0 + g.cols * g.dLon, g.lat0 + g.rows * g.dLat);
    expect(store.sides).toHaveLength(index.sides.length);
    expect(hits.filter((h) => h === `cells/${key}.json`)).toHaveLength(2);
  });

  it("loads search and rule counts lazily and retries after an error", async () => {
    const { fn, hits } = fakeFetcher(["search.json"]);
    const store = new SweepStore("/data/sweep", fn);
    await store.init();
    expect(hits).toEqual(["manifest.json"]);
    await expect(store.loadSearch()).rejects.toThrow(/503/);
    expect((await store.loadSearch()).length).toBe(2);
    expect((await store.loadRuleCounts()).total).toBe(index.sides.length);
  });

  it("fails clearly when the manifest is missing", async () => {
    const store = new SweepStore("/data/sweep", async () => new Response("", { status: 404 }));
    await expect(store.init()).rejects.toThrow(/manifest.json 404/);
    await expect(store.ensureBox(0, 0, 1, 1)).rejects.toThrow(/manifest not loaded/);
  });
});

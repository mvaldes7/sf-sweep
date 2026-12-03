import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FeatureCollection } from "geojson";
import holidaysJson from "../src/data/holidays.json";
import { PAGES_MAX_FILE_BYTES, makeTempFiles, oversized, readJsonIfExists, writeTempFiles } from "../scripts/check-asset-size.mjs";
import { crossesMidnight } from "../src/lib/schedule";
import { splitSweepData } from "../scripts/split-sweep.ts";
import { shardAddresses, MAX_SHARD_BYTES } from "../scripts/shard-addresses.ts";
import { ADDRESS_SHARDS, addressShard } from "../src/lib/addresses";
import { type CompactRule, decodeRule, type SweepIndex } from "../src/lib/data";

describe("holiday table expiry", () => {
  it("covers at least 90 days past today (fails near expiry: re-check SFMTA and extend holidays.json)", () => {
    const last = holidaysJson.holidays.map((h) => h.date).sort().at(-1)!;
    expect(new Date(`${last}T00:00:00Z`).getTime()).toBeGreaterThan(Date.now() + 90 * 86400000);
  });
});

describe("Pages 25MB per-file limit", () => {
  it("flags files over the limit", async () => {
    const d = makeTempFiles({ "ok.json": 2, "big.bin": PAGES_MAX_FILE_BYTES + 1 });
    const bad = await oversized(d);
    expect(bad.map((b) => b.path.split("/").pop())).toEqual(["big.bin"]);
  });
  it("current public/data files are under the limit", async () => {
    expect(await oversized("public/data")).toEqual([]);
  });
});

describe("dataset midnight crossing", () => {
  const d = readJsonIfExists("data/full/sweep-index.json") as { sides: { r: CompactRule[] }[] } | null;
  it.skipIf(!d)("no rule in the built dataset crosses midnight (logic handles it anyway)", () => {
    const crossing = d!.sides.flatMap((s) => s.r.map(decodeRule)).filter(crossesMidnight);
    expect(crossing).toEqual([]);
  });
});

describe("dist data check", () => {
  it("reports missing data and passes when everything is present", async () => {
    const { missingData, REQUIRED_FILES } = await import("../scripts/check-dist-data.mjs");
    const empty = makeTempFiles({ "index.html": 10 });
    expect(missingData(empty).length).toBe(REQUIRED_FILES.length + 1);
    const full = makeTempFiles(Object.fromEntries([...REQUIRED_FILES, "data/basemap/15/5240/12663.mvt"].map((f) => [f, 10])));
    expect(missingData(full)).toEqual([]);
    const noTiles = makeTempFiles(Object.fromEntries(REQUIRED_FILES.filter((f) => !f.endsWith(".mvt")).map((f) => [f, 10])));
    expect(missingData(noTiles).join(" ")).toMatch(/0\/0\/0\.mvt.*15/);
  });
});

const HTML_404 = readFileSync("public/404.html", "utf8");
const fixtureFile = (name: string) => readFileSync(`tests/fixtures/data/${name}`, "utf8");

function writeDist(files: Record<string, string>): string {
  return writeTempFiles({ "index.html": "x", ...files });
}

/** Ticket-times file shape used by src/main.ts. */
type SweepTimes = { range: { from: string; to: string }; sides: Record<string, [number, number, number, number][]> };

describe("dist JSON shape check", () => {
  it("fails when an HTML 404 is saved under each generated data name", async () => {
    const { invalidJsonData, JSON_DATA_FILES } = await import("../scripts/check-dist-data.mjs");
    for (const name of JSON_DATA_FILES) {
      const problems = invalidJsonData(writeDist({ [name]: HTML_404 })).join("\n");
      expect(problems, name).toMatch(new RegExp(`${name.replaceAll(".", "\\.")}: not valid JSON`));
      expect(problems, name).toMatch(/HTML 404/);
    }
  });

  it("fails when JSON is the wrong top-level shape", async () => {
    const { invalidJsonData } = await import("../scripts/check-dist-data.mjs");
    const problems = invalidJsonData(writeDist({
      "data/sweep/manifest.json": JSON.stringify({ generated: "x", source: "y" }),
      "data/sweep/search.json": JSON.stringify({ rows: {} }),
      "data/sweep/rule-counts.json": JSON.stringify({ rules: 1 }),
      "data/sweep-times.json": JSON.stringify({ generated: "x", sides: [] }),
    })).join("\n");
    expect(problems).toMatch(/manifest\.json: missing top-level keys: grid, cells, files/);
    expect(problems).toMatch(/search\.json: expected a JSON object with a rows array/);
    expect(problems).toMatch(/rule-counts\.json: expected a JSON object with a rules array/);
    expect(problems).toMatch(/sweep-times\.json: missing top-level keys: range/);
    const timesArray = invalidJsonData(writeDist({
      "data/sweep-times.json": JSON.stringify({ range: { from: "2024-01-01", to: "2026-01-01" }, sides: [] }),
    })).join("\n");
    expect(timesArray).toMatch(/sweep-times\.json: sides must be an object keyed by side id/);
  });

  it("accepts chunks built from the committed browser fixtures", async () => {
    const { invalidJsonData, invalidSweepChunks, missingData, readChunkSides, invalidCorrectedIndex } = await import("../scripts/check-dist-data.mjs");
    const d = writeDist(fixtureDist());
    expect(invalidJsonData(d)).toEqual([]);
    expect(invalidSweepChunks(d)).toEqual([]);
    expect(missingData(d).some((m) => m.includes("sweep"))).toBe(false);
    expect(readChunkSides(d).sides.map((s: { id: number }) => s.id)).toEqual([769, 9504, 19466, 20807]);
    expect(invalidCorrectedIndex(readChunkSides(d))).toEqual([]);
  });

  it("flags a missing or malformed chunk, an oversized file, and the legacy whole-city files", async () => {
    const { invalidSweepChunks, SWEEP_MAX_FILE_BYTES } = await import("../scripts/check-dist-data.mjs");
    const files = fixtureDist();
    const cellKeys = Object.keys(JSON.parse(files["data/sweep/manifest.json"]).cells);
    delete files[`data/sweep/cells/${cellKeys[0]}.json`];
    files[`data/sweep/cells/${cellKeys[1]}.json`] = JSON.stringify({ sides: {} });
    files["data/sweep/cells/9-9.json"] = "x".repeat(SWEEP_MAX_FILE_BYTES);
    files["data/sweep-index.json"] = fixtureFile("sweep-index.json");
    const problems = invalidSweepChunks(writeDist(files)).join("\n");
    expect(problems).toMatch(new RegExp(`cells/${cellKeys[0]}\\.json: listed in the manifest but missing`));
    expect(problems).toMatch(new RegExp(`cells/${cellKeys[1]}\\.json: expected \\{ sides, lines \\} arrays`));
    expect(problems).toMatch(/9-9\.json: \d+ bytes, over the/);
    expect(problems).toMatch(/data\/sweep-index\.json: whole-city file must not be served/);
  });

  it("fails the corrected-flag check when Mike's block lost its flag in the chunks", async () => {
    const { invalidSweepChunks, readChunkSides, invalidCorrectedIndex } = await import("../scripts/check-dist-data.mjs");
    const files = fixtureDist();
    for (const [name, body] of Object.entries(files)) {
      if (!name.includes("/cells/")) continue;
      const c = JSON.parse(body);
      for (const s of c.sides) delete s.corrected;
      files[name] = JSON.stringify(c);
    }
    const d = writeDist(files);
    expect(invalidSweepChunks(d)).toEqual([]);
    expect(invalidCorrectedIndex(readChunkSides(d)).join("\n")).toMatch(/side 19466 \(cnn 1642000 R\) is missing the corrected flag/);
  });
});

/** The committed fixtures, split into the served chunk layout, plus the ticket times file. */
function fixtureDist(): Record<string, string> {
  const { files } = splitSweepData(JSON.parse(fixtureFile("sweep-index.json")), JSON.parse(fixtureFile("sweep-sides.geojson")));
  return {
    ...Object.fromEntries(Object.entries(files).map(([k, v]) => [`data/sweep/${k}`, v])),
    "data/sweep-times.json": fixtureFile("sweep-times.json"),
  };
}

describe("browser data fixtures", () => {
  it("keeps index, sides, and times ids and rules consistent", () => {
    const index = JSON.parse(fixtureFile("sweep-index.json")) as SweepIndex;
    const geo = JSON.parse(fixtureFile("sweep-sides.geojson")) as FeatureCollection;
    const times = JSON.parse(fixtureFile("sweep-times.json")) as SweepTimes;
    expect(index.sides.length).toBeGreaterThan(0);
    const byId = new Map(index.sides.map((s) => [s.id, s]));
    expect(byId.size).toBe(index.sides.length);
    expect(new Set(geo.features.map((f) => f.id))).toEqual(new Set(byId.keys()));
    expect(geo.features.every((f) => f.properties?.fid === f.id)).toBe(true);
    expect(times.range.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(times.range.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const [sid, rows] of Object.entries(times.sides)) {
      const side = byId.get(Number(sid));
      expect(side, `times side ${sid} is in the index`).toBeTruthy();
      for (const [ruleIdx, median, iqr, n] of rows) {
        expect(Number.isInteger(ruleIdx) && ruleIdx >= 0 && ruleIdx < side!.r.length).toBe(true);
        expect(n).toBeGreaterThan(0);
        expect(median).toBeGreaterThanOrEqual(0);
        expect(iqr).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("address shards", () => {
  const streets = { "30TH AVE": [["534", -48970, 77904, 1642000]], "MARKET ST": [["1", -40000, 78000, 5]], "01ST ST": [["1", -41000, 78000, 6]], "VALENCIA ST": [["1000", -42000, 76000, 7]] };
  const snapshot = { version: 1 as const, dataset: "3mea-di5p", license: "PDDL", count: 4, streets: streets as never };
  const dist = (files: Record<string, string>) => writeDist(Object.fromEntries(Object.entries(files).map(([k, v]) => [`addresses/${k}`, v])));

  it("splits every point into the shard its street hashes to, and drops none", () => {
    const { files, manifest } = shardAddresses(snapshot);
    expect(Object.keys(files)).toHaveLength(ADDRESS_SHARDS + 1);
    let rows = 0;
    for (let n = 0; n < ADDRESS_SHARDS; n++) {
      for (const [street, list] of Object.entries(JSON.parse(files[`${n}.json`]).streets as Record<string, unknown[]>)) {
        expect(addressShard(street)).toBe(n);
        rows += list.length;
      }
    }
    expect(rows).toBe(4);
    expect(manifest.shards).toBe(ADDRESS_SHARDS);
    expect(manifest.count).toBe(4);
  });

  it("refuses a shard over the size ceiling", () => {
    const rows = Array.from({ length: 30000 }, (_, i) => [String(i + 1), -48970, 77904, 1642000]);
    expect(() => shardAddresses({ ...snapshot, streets: { "30TH AVE": rows } as never })).toThrow(/raise ADDRESS_SHARDS/);
    expect(MAX_SHARD_BYTES).toBeLessThan(3_000_000);
  });

  it("guard accepts good shards and flags a legacy file, a misplaced street, a missing shard and an oversized shard", async () => {
    const { invalidAddressShards, SWEEP_MAX_FILE_BYTES } = await import("../scripts/check-dist-data.mjs");
    const good = shardAddresses(snapshot).files;
    expect(invalidAddressShards(dist(good))).toEqual([]);
    const bad = { ...good };
    const wrong = (addressShard("MARKET ST") + 1) % ADDRESS_SHARDS;
    bad[`${wrong}.json`] = JSON.stringify({ version: 1, streets: { "MARKET ST": [["1", 0, 0, 5]] } });
    delete bad["7.json"];
    bad["8.json"] = "x".repeat(SWEEP_MAX_FILE_BYTES);
    const files = Object.fromEntries(Object.entries(bad).map(([k, v]) => [`addresses/${k}`, v]));
    files["addresses.json"] = "{}";
    const problems = invalidAddressShards(writeDist(files)).join("\n");
    expect(problems).toMatch(/addresses\.json: whole address index must not be served/);
    expect(problems).toMatch(/street MARKET ST belongs in shard/);
    expect(problems).toMatch(/addresses\/7\.json: missing/);
    expect(problems).toMatch(/addresses\/8\.json: \d+ bytes, over the/);
    expect(problems).toMatch(/shards hold \d+ points but manifest says 4/);
  });

  it("guard fails when the manifest is missing", async () => {
    const { invalidAddressShards } = await import("../scripts/check-dist-data.mjs");
    expect(invalidAddressShards(dist({ "0.json": "{}" })).join("\n")).toMatch(/manifest\.json: missing/);
  });
});

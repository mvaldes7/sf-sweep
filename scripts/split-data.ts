#!/usr/bin/env node
// Writes the chunked sweep data (see scripts/split-sweep.ts) from the full build inputs.
//
// Usage: node scripts/split-data.ts [--in data/full] [--out public/data/sweep]
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { splitSweepData } from "./split-sweep.ts";

type Full = Parameters<typeof splitSweepData>;

export async function writeSplit(inDir: string, outDir: string) {
  const index = JSON.parse(await readFile(join(inDir, "sweep-index.json"), "utf8")) as Full[0];
  const geo = JSON.parse(await readFile(join(inDir, "sweep-sides.geojson"), "utf8")) as Full[1];
  const { files, manifest } = splitSweepData(index, geo);
  // outDir is dedicated to generated chunks; start clean so stale cells never ship.
  await rm(outDir, { recursive: true, force: true });
  await mkdir(join(outDir, "cells"), { recursive: true });
  for (const [rel, body] of Object.entries(files)) await writeFile(join(outDir, rel), body);
  const sizes = Object.values(manifest.cells);
  console.log(`wrote ${Object.keys(manifest.cells).length} cells + manifest/search/rule-counts to ${outDir} (largest cell ${Math.max(...sizes)} bytes)`);
  return { manifest, written: (await readdir(outDir)).length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const arg = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  await writeSplit(arg("--in", "data/full"), arg("--out", "public/data/sweep"));
}

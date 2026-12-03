#!/usr/bin/env node
// Expands the committed EAS snapshot (scripts/data/addresses.json.gz) into public/addresses/: ADDRESS_SHARDS shard
// files plus manifest.json. Never contacts DataSF. Needs Node >= 22.18 (imports the shared .ts shard function).
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync, brotliCompressSync } from 'node:zlib';
import { shardAddresses } from './shard-addresses.ts';
const raw = gunzipSync(await readFile('scripts/data/addresses.json.gz'));
const text = raw.toString('utf8');
if (/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|\uFE0F/u.test(text)) throw new Error('Emoji in address index');
const data = JSON.parse(text);
if (data.version !== 1 || data.dataset !== '3mea-di5p' || data.license !== 'PDDL' || data.count < 200000) throw new Error('Invalid address snapshot');
const { files, manifest } = shardAddresses(data);
// public/addresses/ is generated and ignored; start clean so a stale shard never ships.
await rm('public/addresses', { recursive: true, force: true });
await rm('public/addresses.json', { force: true }); // the pre-shard single file must not be served
await mkdir('public/addresses', { recursive: true });
for (const [name, body] of Object.entries(files)) await writeFile(`public/addresses/${name}`, body);
const sizes = Object.values(manifest.files);
console.log(`Addresses: ${data.count} points in ${manifest.shards} shards (largest ${Math.max(...sizes)} bytes raw, total ${sizes.reduce((a, b) => a + b, 0)}; whole file ${raw.length} raw, ${gzipSync(raw, { level: 9 }).length} gzip, ${brotliCompressSync(raw).length} brotli)`);

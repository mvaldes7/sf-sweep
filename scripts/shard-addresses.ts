// Pure part of scripts/build-addresses.mjs (no node imports): splits the address snapshot into shards by the first
// word of the normalized street name. See ADDRESS_SHARDS in src/lib/addresses.ts for why that key is safe.
import { ADDRESS_SHARDS, addressShard, type AddressRow } from "../src/lib/addresses.ts";

export interface AddressSnapshot { version: 1; dataset: string; license: string; count: number; streets: Record<string, AddressRow[]> }

/** Soft ceiling per shard; real data is well under it. The build fails if a shard exceeds it. */
export const MAX_SHARD_BYTES = 600_000;

export function shardAddresses(snapshot: AddressSnapshot) {
  const parts: Record<string, AddressRow[]>[] = Array.from({ length: ADDRESS_SHARDS }, () => ({}));
  for (const [street, rows] of Object.entries(snapshot.streets)) parts[addressShard(street)][street] = rows;
  const files: Record<string, string> = {};
  const sizes: Record<string, number> = {};
  parts.forEach((streets, n) => {
    const body = JSON.stringify({ version: 1, streets });
    const bytes = new TextEncoder().encode(body).length;
    if (bytes > MAX_SHARD_BYTES) throw new Error(`address shard ${n} is ${bytes} bytes (> ${MAX_SHARD_BYTES}); raise ADDRESS_SHARDS`);
    files[`${n}.json`] = body;
    sizes[n] = bytes;
  });
  const manifest = { version: 1, dataset: snapshot.dataset, license: snapshot.license, count: snapshot.count, shards: ADDRESS_SHARDS, files: sizes };
  files["manifest.json"] = JSON.stringify(manifest);
  return { files, manifest };
}

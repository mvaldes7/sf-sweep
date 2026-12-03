# Data pipeline

Source: DataSF Street Sweeping Schedule, dataset `yhqp-riqs` (https://data.sf.gov/d/yhqp-riqs), SODA endpoint
`https://data.sf.gov/resource/yhqp-riqs.json`. About 37,900 rows; rows are updated "as needed".

```
pnpm data                 # full city -> data/full/ (build inputs) + public/data/sweep/ (served chunks)
node scripts/build-data.mjs --limit 2000   # quick partial run
```

What it does:

1. Pages through SODA (50,000 rows per request, no API key needed).
2. Groups rows into one feature per (cnn, side). DataSF gives the shared centerline for both sides, so each side is
   offset about 4 m: `L` to the left of the digitized direction, `R` to the right (`scripts/offset.mjs`).
3. Applies `src/data/corrections.json` (posted-sign overrides for specific cnn + side). Matching sides get the
   corrected rules and a `corrected` record (source, date reported, optional note).
4. Writes the full build inputs to `data/full/` (gitignored, never served): `sweep-index.json` (compact rules +
   labels + label point per side) and `sweep-sides.geojson` (offset lines, feature id = `fid`). `pnpm tickets`
   reads these too.
5. Splits them with `scripts/split-data.ts` into `public/data/sweep/`, which is what the app loads:
   - `manifest.json`: grid definition (0.02 x 0.015 degree cells) and the cells that exist.
   - `cells/{col}-{row}.json`: `{ sides, lines }` for every block whose geometry touches the cell. Both sides of a
     block are always in the same cells; a block that crosses a cell edge is in each cell it touches (the app
     de-duplicates by side id). Real data: 55 cells, median 104 KB, largest 286 KB. The build fails if a cell is
     over 600 KB, and `check-dist-data.mjs` fails on any served sweep file of 3 MB or more.
   - `search.json`: one row per block (CNN), loaded on the first street search.
   - `rule-counts.json`: distinct rule sets with side counts, so the Plan "N sides swept" is citywide without loading
     every cell.
   Run it alone with `node scripts/split-data.ts [--in data/full] [--out public/data/sweep]` (the browser CI job
   does this for the committed fixtures).
6. If `tippecanoe` is installed (or `TIPPECANOE=/path/to/tippecanoe`), writes `sweep.pmtiles` with layer `sides`.

Last full run while building v1 (2026-11-02): 37,878 rows, 22,556 sides, 22 rows skipped (null geometry).

## Building PMTiles

tippecanoe (BSD-2, free) was not installable in the build sandbox, so v1 ships with the GeoJSON fallback
(about 3.8 MB raw, roughly 1 MB gzipped by Pages). To build tiles on a machine with tippecanoe:

```
brew install tippecanoe          # macOS; on Linux build from https://github.com/felt/tippecanoe
pnpm data                        # now also writes public/data/sweep.pmtiles
```

Then host it (Pages /data) and set `VITE_SWEEP_PMTILES_URL` (see DEPLOY.md). The app automatically uses PMTiles when that
variable is set and GeoJSON otherwise.

Optional basemap: download a Protomaps extract for SF (`pmtiles extract https://build.protomaps.com/<date>.pmtiles sf.pmtiles --bbox=-122.52,37.70,-122.35,37.84`),
or run `pnpm basemap`; it is served from Pages at /data/sf-basemap.pmtiles (`VITE_BASEMAP_PMTILES_URL=off` disables it).

## Assumptions and gaps

- Week of month = ceil(day / 7): days 1-7 are week 1, 29-31 are week 5. DataSF does not document this.
- Hours are SF local time (America/Los_Angeles). DataSF `fromhour`/`tohour` are integers; corrections may use
  minute-precision times such as 7:30 (`7.5` hours past midnight). `to` of 0 means midnight (24:00);
  a crossing window is `to > 0 && to < from` (for example 22-2).
- Rows with weekday "Holiday" apply only on dates in `src/data/holidays.json`.
- Side offset direction depends on how each centerline was digitized; spot-check against `blockside`.
- Posted signs win. The app says so on every sign card.


## Schedule corrections

`src/data/corrections.json` is version-controlled and overrides DataSF for specific block sides (CNN + L/R).
Each entry has the corrected weekday, weeks of month and hours (`HH:MM`, including half hours such as `07:30`),
the source (for example "posted sign, reported by Mike"), the date reported, and an optional note. Street, limits
and blockside, when present, must match the DataSF side or the data build fails.

`pnpm data` applies the file in `scripts/build-data.mjs`, so the map, My car, MOVE BY, the rendered sign and
`.ics` all use the corrected hours. The app shows a "Corrected from posted sign" label with the date. Posted
signs remain authoritative. A deploy is required before production shows a new correction.

After changing corrections, rerun `pnpm tickets` as well as `pnpm data`. Ticket-window stats are keyed by
rule index on each side; a correction that adds, removes or reorders rules will point those stats at the
wrong window if you reuse an older `sweep-times.json`. A `sweep-times.json` copied from an older Pages
deployment will not line up for corrected sides.

`scripts/check-dist-data.mjs` validates the file even when `ALLOW_MISSING_DATA=1`. On a full data build it
also checks that each correction appears on the matching side in the built chunks with a `corrected` flag.

## Holidays

`src/data/holidays.json` is hand-maintained from the SFMTA enforcement calendar
(https://www.sfmta.com/getting-around/drive-park/holiday-enforcement-schedule, HTML only, checked 2026-11-02).
SFMTA published dates through 2027-01-01; later 2027 entries are marked `projected` and must be confirmed.
Rule: daytime sweeping is not enforced on listed holidays; nightly (12am-6am) sweeping is not enforced only on
New Year's Day, Thanksgiving Day and Christmas Day. Rows with `holidays = 1` are swept anyway.

## Address search (Pages-only)

- **San Francisco Addresses - Enterprise Addressing System**, DataSF **`3mea-di5p`**:
  https://data.sf.gov/d/3mea-di5p
- Metadata/license: https://data.sf.gov/api/views/3mea-di5p.json (`licenseId: PDDL`),
  **Open Data Commons Public Domain Dedication and License 1.0**:
  https://opendatacommons.org/licenses/pddl/1-0/
- API: https://data.sf.gov/resource/3mea-di5p.json . City and County of San Francisco,
  Department of Technology; active **base** addresses, nightly source updates, not apartment units.

`pnpm addresses:refresh` downloads selected fields with stable EAS BaseID pagination, checks
PDDL and minimum coverage, drops invalid/zero-number records, deduplicates identical points,
then writes the versioned `scripts/data/addresses.json.gz`. Review and commit that snapshot.
Normal `pnpm dev` / `pnpm build` **never contact DataSF**: `scripts/build-addresses.mjs`
expands it into ignored `public/addresses/`, copied to `dist/addresses/` by Vite: 32 shard files
`{n}.json` (each `{ version: 1, streets }`; largest 322 KB, average about 208 KB) plus `manifest.json`
(count, shard count, byte sizes). A street lives in the shard of the first word of its normalized name
(FNV-1a hash mod 32, `addressShard` in `src/lib/addresses.ts`; the build script imports that same function,
so Node 22.18 or newer is needed). A query only matches streets with that same first word, so one search
fetches exactly one shard. The build reports sizes, fails any shard over 600 KB, and `check-dist-data.mjs`
fails if the old whole-city `addresses.json` is served, a shard is missing or 3 MB or more, or a street is in
the wrong shard. Changing the shard count or hash orphans every deployed shard; do it deliberately. No R2 upload, Worker
change, D1 change, account, API key, geocoder, or paid resource is needed.

Version 1 groups tuples by street: `[houseWithSuffix, longitudeOffset, latitudeOffset, CNN]`.
Coordinates are integers at 1e-5 degrees (~1 m): lon = offset/100000 - 122,
lat = offset/100000 + 37. Street names appear once; the committed gzip snapshot is ~1.4 MB.
224,327 usable/deduplicated points from 224,349 source rows in the initial snapshot;
6,643,431 bytes raw, 1,459,566 gzip, 812,407 Brotli. Pages handles HTTP compression.
Initial JS grows by 3.97 kB raw / 1.52 kB gzip over main (MapLibre remains the dominant bundle).
Only an address-shaped query lazy-loads a shard (one per street group, cached for the session); street-only
searches don't load any. User queries remain client-side. A failed shard fetch shows "Addresses
unavailable..." and is not cached, so the next keystroke retries; street search still works.
The service worker's existing same-origin network-first policy provides offline fallback
once an address search has loaded its shard; it is not an extra startup/precache download.

House letter suffixes are tried exactly first; if absent, an explicitly labelled base-address
fallback is offered. Apartment/unit text is ignored, not unit-geocoded. Numeric ordinals,
word ordinals through fiftieth, type abbreviations, punctuation and case are normalized.
Unknown house numbers are never interpolated or silently changed to nearby addresses.

EAS supplies the block's CNN. Selection requires the **same CNN and normalized street**;
within that block, distance to the existing left/right **offset** midpoints estimates the
building side (the midpoint difference projects across the street). No arbitrary nearest
block fallback. Setbacks/corner buildings, unusual geometry, and one-sided coverage can
make this estimate imperfect: the UI says it is estimated, shows both available sides,
and says to check the posted sign. If no matching sweep segment exists, the map still
flies to the address and explicitly reports missing coverage, without a stale detail card.

Browser regression: `pnpm exec playwright install chromium && pnpm test:e2e` uses local
sweeping data (prepare as above) and the versioned EAS index. CI reads current public
sweeping data and basemap tiles from the production Pages static assets, with no credentials
and no writes. Chromium tests run at 1440x1000 and 390x844, exercise keyboard selection,
534 30th Ave (East), 1000 Valencia St (West), suffix/unit fallback, empty results, and
street-only lazy loading. Screenshots are uploaded as the Actions artifact
`address-search-chromium-screenshots`. These tests never park a car or enable alerts.

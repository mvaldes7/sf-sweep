# SF Sweep Roadmap

SF Sweep is a mobile-first PWA that shows San Francisco street-cleaning status for each side of every block.
Production: https://sf-sweep.pages.dev. The site is a static Cloudflare Pages app with an optional Web Push
Worker; there is no user account.

Sources for this file: merged PRs, GitHub issues, `docs/`, and recorded product decisions. Items whose status
could not be confirmed are marked **(status unclear)**.

Planned work lives in GitHub issues (and in the backlog below). Issue
[#10](https://github.com/mvaldes7/sf-sweep/issues/10) was implemented in [#14](https://github.com/mvaldes7/sf-sweep/pull/14),
merged Nov 27, 2026 behind a default-off flag.

## Shipped

Dates are merge dates (Pacific time), except the Nov 18 and Dec 3 production deploys, which are Pages uploads rather than
git merges.

### Foundation (Nov 4, 2026)

- SF Sweep v1: MapLibre map with per-side lines, Live and Plan modes, sign cards, offline street search, locate
  me, on-device parked car, .ics fallback, Web Push Worker + D1, SFMTA holidays, data pipeline and CI
  ([#1](https://github.com/mvaldes7/sf-sweep/pull/1)).
- Mobile polish: compact car bar, Plan-mode legend, inline location toast, contrast tweaks, compass wording for
  sign sides from DataSF `blockside` ([#2](https://github.com/mvaldes7/sf-sweep/pull/2)).

### Ticket risk and ticket times (Nov 5, 2026)

- Ticket risk on Park here (safe / within 12h / within 2h or sweeping now) and "Find a safe spot nearby"
  ([#3](https://github.com/mvaldes7/sf-sweep/pull/3)).
- "Tickets usually ~..." line from DataSF parking citations (`pnpm tickets`, `public/data/sweep-times.json`)
  ([#4](https://github.com/mvaldes7/sf-sweep/pull/4)).

### Viewport and address search (Nov 10, 2026)

- Keep the map canvas filling the viewport on iOS after search ([#6](https://github.com/mvaldes7/sf-sweep/pull/6)).
- Client-side house-number search from a DataSF EAS address snapshot
  ([#7](https://github.com/mvaldes7/sf-sweep/pull/7)).

### Sign polish, CI fixtures, data guard, and production rebuild (Nov 18, 2026)

- MOVE BY box border and text follow the car-bar ticket-risk color (safe green, amber, red). Sign cards in the
  block detail are ordered Monday to Sunday, with holiday-only signs last
  ([#5](https://github.com/mvaldes7/sf-sweep/pull/5), merged Nov 18 after earlier review).
- Production Pages deploy `667d6c4e`, a fresh rebuild from `9a3d9ab` (the #5 merge). Ticket times were rebuilt
  from DataSF citations covering 2024-11-19 to 2026-11-13 (`sweep-times.json` is 455,525 bytes; `generated`
  2026-11-19T06:20:58.081Z, which is Nov 18, 2026, 10:20 PM PT). That file is still what
  https://sf-sweep.pages.dev/data/sweep-times.json and https://667d6c4e.sf-sweep.pages.dev/data/sweep-times.json
  serve. The rollback target is `8c1d0705` (the Nov 10 deploy, which is missing `sweep-times.json`).
- Browser CI uses committed fixtures under `tests/fixtures/data/` instead of curling the live site, and sets
  `VITE_BASEMAP_PMTILES_URL=off` ([#9](https://github.com/mvaldes7/sf-sweep/pull/9)).
- Production builds must include `sweep-times.json`. `scripts/check-dist-data.mjs` requires that file, parses
  the three generated JSON files, and fails on an HTML 404 or the wrong top-level shape. Deploy docs include
  `pnpm tickets` and recovery via `curl --fail` from a specific older deployment, never from the production
  hostname ([#8](https://github.com/mvaldes7/sf-sweep/pull/8)).

### Schedule corrections and sign-week labels (Nov 21, 2026)

- Posted-sign schedule overrides live in a versioned `src/data/corrections.json` file and are applied when
  `pnpm data` runs. The first entry is 30th Ave west, Geary–Anza, Friday 07:00–07:30 except holidays
  ([#12](https://github.com/mvaldes7/sf-sweep/pull/12)).
- When DataSF stores the same weekday and hours as two rows split by week of month, those weeks are unioned
  so the My car card and the rendered sign can show EVERY WEEK
  ([#13](https://github.com/mvaldes7/sf-sweep/pull/13)).

### Photo reports behind a flag (Nov 27, 2026)

- Photo reports of new or changed street-cleaning signs
  ([#10](https://github.com/mvaldes7/sf-sweep/issues/10),
  [#14](https://github.com/mvaldes7/sf-sweep/pull/14), merged as `d4acaf5`). Shipped in code, off by default.
  A "Report a sign" action (photo, device location, optional days and times) stays hidden unless
  `VITE_PHOTO_REPORTS=1` and `VITE_REPORTS_API_BASE` are set at build time. The reports Worker stores photos
  in KV and metadata in D1, rate-limits submits, and on confirm returns a proposed `corrections.json` entry.
  The map does not change until that entry is applied. Turnstile is optional and off in v1. The live Worker
  is still the 503 stub. Deploying the real Worker, flipping the flag, and a frontend Pages deploy each need
  Mike's separate OK.

### Curb Watch restyle and lazy sweep chunks (Dec 3, 2026)

- **Curb Watch restyle.** Mike: "implement that same color scheme and styling into
  sf-sweep". Restyles the app to match [Curb Watch](https://sf-curb-watch.lovable.app/): warm parchment
  surfaces, frosted glass panels (18px blur, 20px corners), teal accent `#005e5a` for selected tabs, chips,
  Play, Park here and focus rings, Space Grotesk for UI text and JetBrains Mono for times and counts (both
  OFL, self-hosted through `@fontsource`, no Google Fonts CDN), and Curb Watch's status paint (`#35c26d`,
  `#fbd530`, `#fd2a37`) on map lines and legend swatches only. Protomaps basemap retinted to Curb Watch's
  map tokens. The 2D map, the 6-hour play-to-start slider (restyled, not rebuilt), dashed "within 1 hr"
  lines, the SFMTA sign facsimile and Noto Sans map labels are unchanged. Merged as
  [#15](https://github.com/mvaldes7/sf-sweep/pull/15) (`a155a4c`) and live in production through deployment
  `8d54cb42` (below); `a155a4c` was never deployed on its own.
  - **Light-only, by Mike's call (Dec 3, 2026: "go light-on").** The system dark theme, its tokens and the
    dark basemap variant were removed. `color-scheme` and `theme-color` are light only.
  - Fixed in this PR: light-theme status text contrast. Words now use darker `--clear-text`, `--soon-text`,
    `--now-text` and `--safe-text` tokens (at least 4.5:1 on the paper and glass surfaces). The legend uses
    dark labels next to color swatches instead of colored words.
  - Fixed in this PR: the light `--soon` color drifted between CSS (`#a87400`) and the map (`#c98a00`). CSS
    tokens and `PALETTE` in `src/main.ts` now share one set of values.
  - Fixed in this PR: map status badges (OK / 1 HR / NOW) drew their label in the status color, which fails
    contrast on the paper map; labels are now dark text with a status-colored ring.
  - Fixed in this PR: tabs, chips, pills, the close button and the locate button now have 44px hit areas.
  - Finding: pale yellow `#fbd530` on the paper basemap is about 1.03:1, so the dashed "within 1 hr" line
    sits on a darker olive casing and a stronger light glow to stay readable when zoomed out.
- **Split the 3.95 MB sweep index into lazy chunks.** Mike: "if it would be better for
  mobile users, then yes, perhaps I should split it up". The app used to download `sweep-index.json` (3.95 MB) and
  `sweep-sides.geojson` (3.77 MB) in full before it could draw a street, and the index was also too big to
  upload through the Cloudflare connector (about 4 MB request cap). Now `pnpm data` still builds those two files, but
  only as gitignored inputs in `data/full/`, and `scripts/split-data.ts` turns them into `public/data/sweep/`:
  a 1 KB `manifest.json`, one `cells/{col}-{row}.json` per 0.02 x 0.015 degree grid cell (schedule plus line
  geometry for every block that touches the cell; 55 cells, median 104 KB, largest 286 KB), `search.json` (one
  row per block, loaded on the first street search) and `rule-counts.json` (23 KB, exact citywide Plan counts).
  The app loads the cells for the visible map plus a margin, and fetches the cells it needs for a searched
  address, a parked car or Safe spot. Nothing in `dist` is over 1 MB except the then-existing `addresses.json`
  (sharded since, see Shipped) and the JS bundle; no sweep file reaches 3 MB, and `check-dist-data.mjs` fails the build if one does,
  if the old whole-city files are served, or if a chunk is missing. Mike's 30th Ave west-side correction
  (CNN 1642000, Friday 7:00 to 7:30 AM) is covered by a unit test, the chunk guard and the address e2e.
  Chunks that fail to load show a "Some blocks did not load" pill with a Retry button; first-paint loading is
  gated on where the user is (car, location, or after 1.5 s the city view). Known limit: the zoomed-out city view
  needs nearly every chunk, so it downloads about the same as before (still split into small requests).
  - Merged as [#16](https://github.com/mvaldes7/sf-sweep/pull/16) (`8776418`) and deployed to production as Pages
    deployment `8d54cb42-b3c0-4e8b-b5f6-34658a39c39e` (Dec 3, 2026, 3:22 PM PST; rollback target
    `f736a5fb-7f28-4145-aa40-5f849e8a9956`). `addresses.json` was not part of that change; it was split next.
- **Split `addresses.json` (6.6 MB) into lazy shards.** House-number search used to download one 6,643,431-byte
  `addresses.json` (812 KB Brotli) on the first address-shaped query, the last served file over 3 MB.
  `scripts/build-addresses.mjs` expands the committed snapshot into 32 shards, `public/addresses/{n}.json`
  (largest 322 KB, average about 208 KB), plus a small `manifest.json`. A street goes to the shard of the first
  word of its normalized name (FNV-1a hash mod 32, `addressShard` in `src/lib/addresses.ts`). Lookup only matches
  streets that equal the query street or start with it plus a space, so a search fetches one shard, once per
  session. Merged as [#17](https://github.com/mvaldes7/sf-sweep/pull/17) (`77e111b`) and deployed to production as
  Pages deployment `80250e48-a06c-4aaf-8351-c82b5f736391` (Dec 3, 2026, 3:48 PM PST; rollback target
  `8d54cb42-b3c0-4e8b-b5f6-34658a39c39e`).
- **Stop the My car card covering the Plan date on a phone (Dec 3, 2026).** Mike: "Fix this overlap issue." On a
  phone in Plan mode with a parked car, both cards were `position: fixed` at the same bottom edge, so the car
  card covered the "PLAN - SWEEPING ON" date heading. `#plan` and `#car` now live in a `#dock` column (plan above
  car, 8px gap) that sits above the attribution bar. The column's max height leaves the header, a 96px strip of
  map, and the attribution visible; it scrolls if both cards cannot fit. `--top-h` is measured live. Desktop is
  unchanged: plan stays bottom-left, car stays bottom-right. A Playwright test asserts no bounding-box overlap at
  390x844 and 360x740, with and without a saved car, and on desktop. Before/after shots are in
  `docs/layout-shots/`. Merged as [#18](https://github.com/mvaldes7/sf-sweep/pull/18) (`3e1e023`) and deployed to
  production as Pages deployment `96e05556-bf9b-44b5-9d12-cd517c1891ed` (Dec 3, 2026, 5:56 PM PST; rollback
  target `80250e48-a06c-4aaf-8351-c82b5f736391`).
- **Curb Watch app icon (Dec 3, 2026).** Mike: "update the app icon to match the new color scheme." The same
  street-grid motif, recolored to a parchment `#eae8de` background. `#18` also temporarily drew every stroke in
  teal `#005e5a`. `scripts/build-icons.py` writes `public/icons/icon.svg`, PNG fallbacks (`icon-32.png`,
  `icon-192.png`, `icon-512.png`), a 180px `apple-touch-icon.png`, a maskable 512 with the motif inset in the 80%
  safe zone, and `public/favicon.ico` (16/32/48). The manifest keeps `theme_color` and `background_color` at
  `#eae8de` and lists the maskable icon separately (`purpose: maskable`). `index.html` `theme-color` stays
  `#eae8de`. No emoji. Shipped in the same [#18](https://github.com/mvaldes7/sf-sweep/pull/18) deploy as the
  overlap fix (`3e1e023`, Pages `96e05556-bf9b-44b5-9d12-cd517c1891ed`). Mike later clarified he wanted the
  original red, green, and yellow street lines kept, with only the background updated (see the icon line
  correction below).

- **Restore the original red, green, and yellow street lines on the parchment icon (Dec 3, 2026).**
  Mike: "I liked the red, green, and yellow lines, I just wanted the background updated." The pre-#18 icon
  (`fcdad62` through `3e1e023^`) used green horizontals `#2bd96b`, a red solid vertical `#ff4d5e`, and a yellow
  dashed vertical `#ffc83d` on near-black `#0b0b0d`. This change puts those exact strokes back and keeps the
  parchment `#eae8de` background and manifest/theme colors from #18. `pnpm icons` regenerates every size.
  WCAG 2.1 contrast against parchment is weak for all three strokes (green 1.52:1, red 2.64:1, yellow 1.26:1;
  graphics floor is 3:1). Colors are left as Mike asked; the previous all-teal icon was 6.22:1. The maskable
  motif stays inside the center 80% circle (`MASKABLE_SCALE=0.76`; farthest line pixel 161px vs a 204.8px safe
  radius). Old, new, and circle-masked previews are in `docs/icon-shots/`. Merged as
  [#19](https://github.com/mvaldes7/sf-sweep/pull/19) (`30519228`) and deployed to
  production as Pages deployment `4b82f366-7212-4e54-92ec-4e2d85a94396` (Dec 3, 2026, 11:24 PM PST; rollback
  target `96e05556-bf9b-44b5-9d12-cd517c1891ed`).

## In progress

- **Agent rules: roadmap and deploy log after a work item ships** (in review, this PR): adds the "After a work item ships: roadmap and deploy log" checklist to `AGENTS.md` and a pointer in `CLAUDE.md`, so agents keep `ROADMAP.md` statuses current and log each production Pages deploy in `docs/DEPLOY.md` and here. Mike: "yes" (to adding the same rules to the other app repos; relayed by Product Lead). Docs only.

## Planned / backlog

GitHub issues hold the backlog.

- Follow-up: add a Turnstile bot check to photo reports later (create the widget, set `TURNSTILE_SECRET` and
  `VITE_TURNSTILE_SITE_KEY`). v1 ships without it.
- Photo-report retention: rejected and confirmed rows are kept 90 days. `cleanupExpiredReports` in the reports
  Worker deletes older rows in batches of 100 (one D1 statement, no KV deletes; photos already expire at 30 days
  or are removed on reject). Cleanup runs in the background after the review list is built, and can be put on a
  cron when the real Worker is deployed.
- Possible follow-up: shrink `search.json` (958 KB; a street-name table would cut it by about a third).
- ~~Light-theme contrast for `--soon` and `--clear` in `src/style.css`~~. Addressed by the Curb Watch restyle
  (separate status text tokens; see Curb Watch restyle in Shipped).
- Optional Curb Watch follow-ups, only if Mike asks: a 24-hour citywide histogram on the slider, the
  2-hour green-to-yellow-to-red color ramp, and a 35° map tilt. Each is a product change, not a style token.
- An optional ruleset on `main` (required checks, no direct pushes). The repo currently has no rulesets and
  `main` is not branch-protected.

## Decided against

- A dark theme. The app is light-only in the Curb Watch parchment look (Mike, Dec 3, 2026: "go light-on").
- Switching the basemap to OpenFreeMap / Positron for the Curb Watch look; the Protomaps extract is retinted
  instead (Dec 3, 2026).

- Cloudflare R2 for static data, including the basemap; Pages serves those files (Nov 4, 2026). A single
  `.pmtiles` basemap is not used on Pages because range requests do not get a 206 (tested Nov 4, 2026).
- Workers Paid, custom domains and other paid Cloudflare add-ons; stay on the free plan (`docs/DEPLOY.md`).
- Tow-away and other non-street-cleaning restrictions; posted signs for street cleaning only.

## Product principles

- Posted signs are authoritative. Ticket times and address-side estimates are hints.
- Street cleaning only; park-here data stays on the device.
- Merges are not production releases. Pages has no Git integration; every `wrangler pages deploy` needs Mike's
  explicit OK.
- Free Cloudflare tiers only (Pages, Workers Free, D1). No card or paid plans.
- No emoji in the UI.
- Every merge, production deploy, Worker deploy and new cloud resource needs Mike's explicit approval.

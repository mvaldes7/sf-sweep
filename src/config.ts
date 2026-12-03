/** Build-time configuration (Vite env). No secrets live here: VAPID public key is public by design. */
export const config = {
  /** Folder with the chunked sweep data: manifest.json, cells/*.json, search.json, rule-counts.json (same-origin /data/sweep on Pages) */
  sweepBase: (import.meta.env.VITE_SWEEP_BASE || "/data/sweep").replace(/\/$/, ""),
  /** URL of sweep.pmtiles; when empty line geometry comes from the per-cell chunks instead */
  pmtilesUrl: import.meta.env.VITE_SWEEP_PMTILES_URL || "",
  /** Ticket-time line data (scripts/build-ticket-times.ts); optional, loaded on first block detail */
  timesUrl: import.meta.env.VITE_SWEEP_TIMES_URL || "/data/sweep-times.json",
  /**
   * Protomaps basemap (SF extract), built by `pnpm basemap` into public/data/basemap as static z/x/y tiles.
   * A URL ending in .pmtiles uses range requests instead. Set "off" to disable.
   */
  basemapPmtilesUrl: import.meta.env.VITE_BASEMAP_PMTILES_URL === "off" ? "" : (import.meta.env.VITE_BASEMAP_PMTILES_URL || "/data/basemap/{z}/{x}/{y}.mvt"),
  /** Alerts Worker base URL, e.g. https://sf-sweep-alerts.<account>.workers.dev */
  apiBase: import.meta.env.VITE_API_BASE || "",
  vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY || "",
  /** Citywide fallback view (center of SF) used when geolocation is unavailable. */
  cityCenter: [-122.4425, 37.7599] as [number, number],
  cityZoom: 12,
  alertLeadMin: 60,
  /**
   * Photo reports (issue #10). Off unless VITE_PHOTO_REPORTS is "1" or "true".
   * Leave this unset in production so the Report a sign button stays hidden even if the frontend is redeployed.
   */
  photoReports: import.meta.env.VITE_PHOTO_REPORTS === "1" || import.meta.env.VITE_PHOTO_REPORTS === "true",
  reportsApiBase: import.meta.env.VITE_REPORTS_API_BASE || "",
  /** Optional. Empty in v1: the form does not load or render a Turnstile widget. */
  turnstileSiteKey: import.meta.env.VITE_TURNSTILE_SITE_KEY || "",
};


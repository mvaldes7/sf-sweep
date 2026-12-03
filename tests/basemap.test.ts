import { describe, expect, it } from "vitest";
import { BASEMAP_COLORS, basemapLabelLayers, basemapLayers, basemapSource } from "../src/lib/basemap";

const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };

describe("basemap style builder", () => {
  it("covers parks, water, buildings, street names and neighborhoods from Protomaps layers", () => {
    {
      const all = [...basemapLayers(), ...basemapLabelLayers()];
      const srcLayers = new Set(all.map((l) => (l as { "source-layer"?: string })["source-layer"]));
      for (const sl of ["water", "landuse", "buildings", "roads", "places"]) expect(srcLayers.has(sl)).toBe(true);
      expect(new Set(all.map((l) => l.id)).size).toBe(all.length);
      expect(all.every((l) => (l as { source?: string }).source === "base")).toBe(true);
    }
  });
  it("is a light-only warm paper basemap (Curb Watch map tokens)", () => {
    expect(BASEMAP_COLORS).not.toHaveProperty("dark");
    expect(lum(BASEMAP_COLORS.bg)).toBeGreaterThan(0.85);
    expect(BASEMAP_COLORS).toMatchObject({ bg: "#eae8de", earth: "#dedbce", park: "#c5d2c3", water: "#b2c5ca", building: "#cecbbf" });
    // labels stay darker than the land they sit on
    expect(lum(BASEMAP_COLORS.label)).toBeLessThan(lum(BASEMAP_COLORS.earth) - 0.3);
  });
  it("defaults to static z/x/y tiles resolved against the origin (Pages has no 206 range support)", () => {
    const s = basemapSource("/data/basemap/{z}/{x}/{y}.mvt", "https://sf-sweep.pages.dev") as { tiles: string[]; maxzoom: number };
    expect(s.tiles).toEqual(["https://sf-sweep.pages.dev/data/basemap/{z}/{x}/{y}.mvt"]);
    expect(s.maxzoom).toBe(15);
  });
  it("source uses the pmtiles protocol with attribution", () => {
    const s = basemapSource("/data/sf-basemap.pmtiles") as { url: string; attribution: string };
    expect(s.url).toBe("pmtiles:///data/sf-basemap.pmtiles");
    expect(s.attribution).toMatch(/OpenStreetMap/);
  });
});

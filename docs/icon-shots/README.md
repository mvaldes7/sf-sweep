# Icon previews

Generated for the parchment-background icon that restores the original v1 street-line colors.

- `old-icon-512.png` — pre-#18 icon (`3e1e023^`): near-black `#0b0b0d` with green / red / yellow lines.
- `new-icon-512.png` — this change: same lines on parchment `#eae8de`, rounded square.
- `maskable-full-512.png` — unmasked maskable 512 (full-bleed parchment, motif scaled to 0.76).
- `maskable-circle-preview.png` — the maskable icon clipped to a circle, with a ring at the 80% safe-zone diameter. Every line pixel sits inside that ring (farthest 161px vs a 204.8px radius).

Regenerate the app icons with `pnpm icons`. These preview files are written by hand alongside a PR, not by that script.

# Plan and car card layout shots

Before/after screenshots for the mobile overlap fix (plan date covered by the My car card).

| File | Viewport | Saved car |
| --- | --- | --- |
| `before-390-car.png` / `after-390-car.png` | 390x844 | yes |
| `before-390-plan.png` / `after-390-plan.png` | 390x844 | no |
| `before-360-car.png` / `after-360-car.png` | 360x740 | yes |
| `before-360-plan.png` / `after-360-plan.png` | 360x740 | no |
| `before-desktop-car.png` / `after-desktop-car.png` | 1440x1000 | yes |
| `before-desktop-plan.png` / `after-desktop-plan.png` | 1440x1000 | no |

Regenerate the after set from a running dev server with `node scripts/shoot-layout.mjs http://127.0.0.1:4173 after docs/layout-shots`.

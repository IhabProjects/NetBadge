# NetBadge Brand Lock (v1, 25 Nov 2026)

Paste the block below verbatim into every generation prompt. Attach the approved logo PNG
(`assets/logo-2048.png`, Higgsfield media 1f5069ee-e4fe-438f-9c6b-cf09d8742902) as the same reference every time.

```text
BRAND LOCK — NetBadge
Colors (exact hex, flat only):
  Ceramic #F4F2EE = background
  Ink #151A21 = text and logo
  Lanyard Navy #1F3B5C = primary accent (buttons, links, selected states)
  Slate #7C8591 = secondary text, borders, disabled
  Agreed Green #1E9E5A = ONLY the state "recording, everyone agreed" (badge LED + that one UI state). Never decorative.
Type: Outfit SemiBold 600 for headings and wordmark; Inter Regular 400 for body, transcripts, summaries.
Logo: two equal rounded rectangles overlapping, overlap left empty (two parties, one shared space). Ink only. Never redraw.
Shape language: soft rounded rectangles echoing the NBeta badge (matte ceramic-white shell, lanyard). Corner radius 12 px cards, 16 px sheets, 999 px pills.
Spacing: 4 px base grid (4, 8, 12, 16, 24, 32, 48).
Tone: calm, trustworthy, consent-first, serious not playful.
Forbidden: decorative green; gradients; neon; glow; shadows heavier than 1 soft elevation; faces; eyes, lenses, cameras or waveforms (surveillance cues); mascots; real brands; taglines or body copy inside generated images; playful/startup-cute styling; recoloring or redrawing the logo.
```

## Assets
| File | What |
|---|---|
| `assets/logo.svg` | Approved mark, exact Recraft geometry, Ink, transparent. Fingerprint `325420d7…2c5bae` |
| `assets/logo-2048.png` | Same mark, 2048 px transparent PNG (generation reference) |
| `assets/lockup-horizontal.svg` | Mark + "NetBadge" wordmark (Outfit 600, outlined paths) |
| `assets/lockup-stacked.svg` | Mark above wordmark (badge nameplate, splash) |
| `assets/app-icon-1024.png` | Mark at 600 px on Ceramic, 1024 px. Inside Android adaptive-icon safe zone |

## Rules
- Lockup: mark height = 1.35 x wordmark cap height; gap = 0.30 x mark height. Clear space = 0.5 x mark height on all sides (inferred, not tested in print).
- Minimum size: mark 16 px tall on screen (checked legible at 32 px icon); wordmark lockup 24 px tall. On the 85 x 55 mm nameplate, mark >= 8 mm tall.
- Logo on dark backgrounds: not yet produced. Ask before making a Ceramic-colored variant (deterministic export, 0 credits).
- Wordmark in lockup SVGs is outlined (not editable text). In the app, set "NetBadge" in Outfit 600 via expo-google-fonts.
- Fonts: https://fonts.google.com/specimen/Outfit, https://fonts.google.com/specimen/Inter (OFL). Inter has no Arabic; if Arabic UI is added later, pair with IBM Plex Sans Arabic or Noto Sans Arabic.
- Green test: if green appears anywhere other than the agreed-recording state, it is a bug.

## Source of record
Higgsfield brandkit state snapshot: https://d2ol7oe51mr4n9.cloudfront.net/user_3JZ0t8xykEjC2yuPQNWv2RwfPTa/036b7e64-f667-4e62-99c6-3f74c6bd14ee.json (palette r1, logo r1, typography r1).

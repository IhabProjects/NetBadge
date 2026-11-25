# Phase 2 prompts (each prompt = body + Brand Lock verbatim)

## Brand Lock (appended to every prompt)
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

## b1_idle
Studio product render of the NBeta networking badge prototype, front view, centered, soft even daylight, plain Ceramic #F4F2EE backdrop, one soft contact shadow only. Matte ceramic-white rounded-rectangle shell about 85 x 55 mm, landscape, slim edge, one round tactile button at lower right, a thin horizontal LED strip along the top edge, Lanyard Navy #1F3B5C fabric lanyard attached through a rounded slot at top center. Attached NetBadge mark printed small in Ink on the face, unchanged. No text, no wordmark, no people, no hands, no camera, no grille that looks like a lens. LED strip OFF: frosted white, unlit, no color.

## b2_recording
Studio product render of the NBeta networking badge prototype, front view, centered, soft even daylight, plain Ceramic #F4F2EE backdrop, one soft contact shadow only. Matte ceramic-white rounded-rectangle shell about 85 x 55 mm, landscape, slim edge, one round tactile button at lower right, a thin horizontal LED strip along the top edge, Lanyard Navy #1F3B5C fabric lanyard attached through a rounded slot at top center. Attached NetBadge mark printed small in Ink on the face, unchanged. No text, no wordmark, no people, no hands, no camera, no grille that looks like a lens. LED strip ON: solid even Agreed Green #1E9E5A light, subtle, no glow halo, no bloom. This is the recording, everyone agreed state.

## s1_record
Flat UI direction mockup of one Android phone screen, portrait 9:16, screen only, no device frame, no hands, no people. Ceramic #F4F2EE background, Ink #151A21 text, Outfit SemiBold headings, Inter body. Lucide-style 1.5 px line icons. Cards radius 12, bottom sheets radius 16, pill buttons. 4 px spacing grid, generous whitespace. Small NetBadge mark (attached logo, Ink, unchanged) top-left. Only the exact English text given below in quotes; no other words, no lorem ipsum, no tagline. Screen 1, Recording with consent announcement. Top status pill with a small solid green #1E9E5A dot and label "Recording". Large timer "00:12". Card titled "Announcement played" containing: "This conversation is being recorded for note taking, following Moroccan Law 09-08. If everyone agrees, please say yes. If anyone says no, the recording is deleted.". Secondary Slate line "Double press to stop and delete". This is the only screen where green appears, and only on the recording dot.

## s2_consent
Flat UI direction mockup of one Android phone screen, portrait 9:16, screen only, no device frame, no hands, no people. Ceramic #F4F2EE background, Ink #151A21 text, Outfit SemiBold headings, Inter body. Lucide-style 1.5 px line icons. Cards radius 12, bottom sheets radius 16, pill buttons. 4 px spacing grid, generous whitespace. Small NetBadge mark (attached logo, Ink, unchanged) top-left. Only the exact English text given below in quotes; no other words, no lorem ipsum, no tagline. Screen 2, consent check result. Heading "Did everyone agree?". Two speaker rows: "Speaker A" with quote "Yes, of course." and "Speaker B" with quote "Yeah, that's fine.", each quote in a Ceramic card with thin Slate border. Result card with Lanyard Navy #1F3B5C check icon and text "Agreed. The quote is “Yeah, that's fine.”". No green on this screen.

## s3_list
Flat UI direction mockup of one Android phone screen, portrait 9:16, screen only, no device frame, no hands, no people. Ceramic #F4F2EE background, Ink #151A21 text, Outfit SemiBold headings, Inter body. Lucide-style 1.5 px line icons. Cards radius 12, bottom sheets radius 16, pill buttons. 4 px spacing grid, generous whitespace. Small NetBadge mark (attached logo, Ink, unchanged) top-left. Only the exact English text given below in quotes; no other words, no lorem ipsum, no tagline. Screen 3, home: summaries list, newest first. Heading "Conversations". Four cards, each with time on the right in Slate: card 1 "Fintech founder, Casablanca" "18:42"; card 2 "Not recorded" "18:20" with Slate line "No clear yes from everyone" and no other detail; card 3 "Agritech pilot, Meknes" "17:55"; card 4 "Investor, seed stage" "17:30". Navy selected tab bar at bottom with labels "Conversations" and "Badge". No green.

## s4_detail
Flat UI direction mockup of one Android phone screen, portrait 9:16, screen only, no device frame, no hands, no people. Ceramic #F4F2EE background, Ink #151A21 text, Outfit SemiBold headings, Inter body. Lucide-style 1.5 px line icons. Cards radius 12, bottom sheets radius 16, pill buttons. 4 px spacing grid, generous whitespace. Small NetBadge mark (attached logo, Ink, unchanged) top-left. Only the exact English text given below in quotes; no other words, no lorem ipsum, no tagline. Screen 4, summary detail. Back arrow, heading "Fintech founder, Casablanca", Slate subline "18:42 · 6 min". Three sections with Outfit labels "Who", "Discussed", "Follow up", each with one short bullet followed by a Navy timestamp link chip like "02:14", "03:40", "05:02". Below, a transcript preview row with one segment underlined in a dotted Slate line and a small label "Low confidence". Navy text button "Open full transcript". No green.

## s5_delete
Flat UI direction mockup of one Android phone screen, portrait 9:16, screen only, no device frame, no hands, no people. Ceramic #F4F2EE background, Ink #151A21 text, Outfit SemiBold headings, Inter body. Lucide-style 1.5 px line icons. Cards radius 12, bottom sheets radius 16, pill buttons. 4 px spacing grid, generous whitespace. Small NetBadge mark (attached logo, Ink, unchanged) top-left. Only the exact English text given below in quotes; no other words, no lorem ipsum, no tagline. Screen 5, two-tap delete. Dimmed summary detail behind a bottom sheet (radius 16). Sheet heading "Delete this conversation?". Body "Summary, transcript and any audio are removed from your phone and the cloud.". Full-width Ink pill button "Delete" and Slate outline pill "Cancel". No red, no green, no warning triangles.

## Retry state (25 Nov)
- Approved: "approve 9.75" for 7 jobs (b1, b2, s1–s5), prompts unchanged, ONE change: reference = media 5c3d23d9-1e95-4ab5-bf01-2ae9cd576d6a (assets/app-icon-1024.png, opaque Ceramic). Old transparent ref 1f5069ee… caused black bg + glow.
- Settings: badges 2k / medium / 4:5; screens 1k / high / 9:16. Max 4 concurrent jobs per submit.
- Blocked by Higgsfield "daily generation limit for your grace period". Rerun after reset. This is each asset's 1 allowed retry.

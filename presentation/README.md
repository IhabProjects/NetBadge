# NetBadge presentation kit

Everything needed for the pitch deck, a poster or a demo-day screen. All images are real screens of the app (iOS simulator, test account), not mock-ups.

| Folder / file | What it is | Use it for |
|---|---|---|
| `hero.png` | Title slide, 1920×1080: lockup, tagline, three phones | Opening slide, cover image, social banner |
| `slides/` | 10 feature slides, 1920×1080, alternating Ceramic and Navy | Drop straight into Keynote, PowerPoint or Google Slides |
| `phones/` | Every screen in a device frame with a shadow, transparent PNG | Build your own slides on any background |
| `screenshots/raw/` | Full-resolution screenshots (1206×2622, status bar 9:41) | App store, print, close-ups |
| `brand/` | Logo mark, lockups (ink and ceramic, PNG + SVG), app icon, `palette.png`, `type.png` | Brand slide, sponsors, badge print |
| `build.py` | Rebuilds `phones/`, `slides/`, `hero.png` and the brand sheets from `screenshots/raw/` | After new screenshots: `python3 presentation/build.py` |

## Suggested deck (12 slides, about 6 minutes)

1. **Title** · `hero.png`. "Remember everyone you meet. Only with their yes."
2. **The problem.** Entrepreneurs meet dozens of people at an event and forget most of what was said within days. Every missed follow-up is a lost client, partner or investor. (Text slide, Ceramic background.)
3. **Consent first** · `slides/01-record-live-consent.png`. A spoken announcement starts every recording. If anyone says no, the recording is deleted on the spot. Moroccan Law 09-08 compliant by design: the AI only suggests, the code decides, and a false "agreed" never happens (0 in our evals).
4. **Your events** · `slides/02-events.png`. The home screen is the result, not a list of recordings: who to follow up with first, and the promises to keep.
5. **Ranked with proof** · `slides/03-event.png`. People are ranked against your goal for that event, and every reason quotes what they said. No quote, no rank.
6. **Everyone remembered** · `slides/04-conversation.png`. Contact cards: who they are, what they need and offer, what each side promised.
7. **Follow up in one tap** · `slides/05-follow-up.png`. LinkedIn, email or WhatsApp, in English or French, with a real detail from the talk.
8. **Never drop a promise** · `slides/06-promises.png`.
9. **Events find you** · `slides/07-discover.png`. A weekly scout agent fills Discover with upcoming events in your city, flyers included.
10. **Search any city** · `slides/08-search-live.png`. Four search agents in parallel; results stream in.
11. **Ask NetBadge** · `slides/09-ask.png`. A chat agent over your own conversations, with quotes you can open.
12. **The badge** · `slides/10-badge.png`. One press to record, double press to delete; the phone is a backup badge. Close with the team and the ask.

## Talking points (numbers you can say)

- **0 false "agreed"** across 100 consent eval runs and 30 spoken-audio clips. When unsure, NetBadge deletes.
- **C2 correct consent decisions: 99/100** with gpt-5.5. Every quote it shows is checked word for word.
- **Live consent:** a yes or a no shows up about 2 seconds after it is said.
- **Ask NetBadge:** the first words of the answer arrive in about 4 seconds.
- **Weekly scout:** the first scan found 11 real upcoming events in Rabat (Technopark, AI Hub, social impact summit…).
- **Privacy:** audio is encrypted and deleted after processing. Declined conversations keep only the time and the reason.

## Brand in one line

Ceramic `#F4F2EE` background, Ink `#151A21` text, Lanyard Navy `#1F3B5C` for actions. **Green `#1E9E5A` means only "recording, everyone agreed".** Type: Outfit for headings, Inter for text.

## Demo tips

- Use the app on an iPhone with Expo Go, on the same Wi-Fi as the laptop running the server.
- The test account (`EXPO_PUBLIC_API_TOKEN=netbadge-agents-test`) has the "Fintech Demo Night" event with a ranked investor, promises and drafts ready to show.
- For a live consent demo, two people say "yes" right after the announcement; then show the strip change to "2 voices · all said yes".

"""
Builds the NetBadge presentation kit from the raw simulator screenshots:
  phones/   each screen in a device frame with a soft shadow (transparent PNG, for any deck)
  slides/   1920x1080 feature slides: headline + body on brand colour, phone on the right
  hero.png  title slide: lockup, tagline, three phones
  brand/    palette and type specimen (plus the logo exports already in the folder)
Run:  python3 presentation/build.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "screenshots" / "raw"
FONTS = ROOT.parent / "client" / "node_modules" / "@expo-google-fonts"

CERAMIC = (244, 242, 238)
SURFACE = (251, 250, 248)
INK = (21, 26, 33)
NAVY = (31, 59, 92)
SLATE = (124, 133, 145)
SECONDARY = (96, 103, 113)
BORDER = (228, 225, 220)
AGREED = (30, 158, 90)


def font(family: str, weight: str, size: int) -> ImageFont.FreeTypeFont:
    name = {"outfit": "outfit/{w}/Outfit_{w}.ttf", "inter": "inter/{w}/Inter_{w}.ttf"}[family].format(w=weight)
    return ImageFont.truetype(str(FONTS / name), size)


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def phone(shot: Path, width: int = 900) -> Image.Image:
    """Screenshot inside a dark bezel with rounded corners and a soft drop shadow (RGBA)."""
    s = Image.open(shot).convert("RGB")
    scale = width / s.width
    s = s.resize((width, round(s.height * scale)), Image.LANCZOS)
    bezel = round(width * 0.035)
    radius = round(width * 0.155)
    w, h = s.width + 2 * bezel, s.height + 2 * bezel
    body = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    frame = Image.new("RGBA", (w, h), (14, 17, 22, 255))
    body.paste(frame, (0, 0), rounded_mask((w, h), radius + bezel))
    # thin highlight ring on the bezel
    ImageDraw.Draw(body).rounded_rectangle((2, 2, w - 3, h - 3), radius=radius + bezel - 2, outline=(70, 76, 86, 255), width=3)
    body.paste(s, (bezel, bezel), rounded_mask(s.size, radius))
    pad = round(width * 0.12)
    out = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    shadow = Image.new("RGBA", out.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((pad, pad + round(pad * 0.35), pad + w, pad + h + round(pad * 0.35)), radius=radius + bezel, fill=(21, 26, 33, 95))
    shadow = shadow.filter(ImageFilter.GaussianBlur(pad * 0.45))
    out.alpha_composite(shadow)
    out.alpha_composite(body, (pad, pad))
    return out


def fit(img: Image.Image, height: int) -> Image.Image:
    return img.resize((round(img.width * height / img.height), height), Image.LANCZOS)


def wrap(draw: ImageDraw.ImageDraw, text: str, f: ImageFont.FreeTypeFont, max_w: int):
    lines, line = [], ""
    for word in text.split():
        test = f"{line} {word}".strip()
        if draw.textlength(test, font=f) <= max_w:
            line = test
        else:
            lines.append(line)
            line = word
    lines.append(line)
    return lines


def text_block(draw, x, y, eyebrow, title, body, dark, max_w=760):
    fg = CERAMIC if dark else INK
    muted = (190, 198, 210) if dark else SECONDARY
    accent = (160, 186, 214) if dark else NAVY
    f_eye = font("inter", "600SemiBold", 26)
    draw.text((x, y), eyebrow.upper(), font=f_eye, fill=accent, spacing=4)
    y += 62
    f_t = font("outfit", "700Bold", 76)
    for line in wrap(draw, title, f_t, max_w):
        draw.text((x, y), line, font=f_t, fill=fg)
        y += 88
    y += 26
    f_b = font("inter", "400Regular", 32)
    for line in wrap(draw, body, f_b, max_w):
        draw.text((x, y), line, font=f_b, fill=muted)
        y += 48
    return y


def logo_corner(slide: Image.Image, dark: bool):
    mark = Image.open(ROOT / "brand" / ("lockup-horizontal-ceramic.png" if dark else "lockup-horizontal-ink.png")).convert("RGBA")
    mark = fit(mark, 44)
    slide.alpha_composite(mark, (120, 990 - mark.height))


SLIDES = [
    ("12b-record-live-consent", "Consent first", "If anyone says no, it is deleted on the spot", "A spoken announcement starts every recording. NetBadge listens for a yes from every voice, live, and keeps nothing without it.", True),
    ("01-events", "Your events", "Who to follow up with, first", "After every event NetBadge ranks the people you met against your goal, and keeps your promises in view.", False),
    ("03-event", "Ranking agent", "Ranked against your goal, with proof", "Every reason quotes what the person actually said, with the second it was said. No quote, no rank.", True),
    ("04-conversation", "Contact cards", "Everyone you met, remembered", "Who they are, what they need, what they offer and what each of you promised, each line linked to the transcript.", False),
    ("05-follow-up", "Follow-up drafter", "Follow up in one tap", "LinkedIn, email or WhatsApp, in English or French, built on a real detail from your conversation.", True),
    ("06-promises", "Promises", "Never drop a promise", "“I will send you the deck by Friday” becomes a to-do, with the words that were said.", False),
    ("02-discover", "Weekly scout", "Events find you", "Every week NetBadge searches your city for startup and networking events, flyers included, before you even look.", True),
    ("09-search-live", "Discover", "Search any city, by field", "Four search agents run in parallel across Luma, Eventbrite, incubators and LinkedIn. Results stream in as they are found, flyers first.", False),
    ("08-ask", "Ask NetBadge", "Your second brain for events", "Ask anything about the people you met. The answer streams in, with quotes you can open.", True),
    ("10-badge", "NBeta badge", "One press. Hands free.", "The badge records, announces itself and deletes on a double press. The phone works as a backup badge.", False),
]


def build_slide(shot, eyebrow, title, body, dark, out: Path):
    bg = NAVY if dark else CERAMIC
    slide = Image.new("RGBA", (1920, 1080), bg + (255,))
    d = ImageDraw.Draw(slide)
    if not dark:
        d.ellipse((1120, -260, 2180, 800), fill=(233, 230, 224, 255))
    else:
        d.ellipse((1120, -260, 2180, 800), fill=(38, 69, 104, 255))
    text_block(d, 120, 300, eyebrow, title, body, dark)
    ph = fit(phone(RAW / f"{shot}.png"), 1240)
    slide.alpha_composite(ph, (1920 - ph.width - 90, 1080 - ph.height + 230))
    logo_corner(slide, dark)
    slide.convert("RGB").save(out, quality=95)


def build_hero(out: Path):
    slide = Image.new("RGBA", (1920, 1080), CERAMIC + (255,))
    d = ImageDraw.Draw(slide)
    d.ellipse((780, 120, 2300, 1640), fill=(233, 230, 224, 255))
    lock = fit(Image.open(ROOT / "brand" / "lockup-horizontal-ink.png").convert("RGBA"), 86)
    slide.alpha_composite(lock, (120, 150))
    f_t = font("outfit", "700Bold", 80)
    y = 330
    for line in ["Remember everyone", "you meet.", "Only with their yes."]:
        d.text((120, y), line, font=f_t, fill=INK)
        y += 92
    f_b = font("inter", "400Regular", 34)
    for line in wrap(d, "A consent-first networking badge and an agentic app that turns event conversations into follow-ups.", f_b, 660):
        y += 0
        d.text((120, y + 40), line, font=f_b, fill=SECONDARY)
        y += 50
    f_s = font("inter", "500Medium", 26)
    d.text((120, 960), "CSC 3324 · Al Akhawayn University", font=f_s, fill=SLATE)
    phones = [("03-event", 900, -10), ("01-events", 1040, 0), ("08-ask", 900, 10)]
    xs = [1190, 1470, 1745]
    for (shot, h, _), x in zip(phones, xs):
        ph = fit(phone(RAW / f"{shot}.png"), h)
        top = 1080 - ph.height + (170 if h < 1000 else 230)
        slide.alpha_composite(ph, (x - ph.width // 2, top))
    slide.convert("RGB").save(out, quality=95)


def build_palette(out: Path):
    swatches = [
        ("Ceramic", "#F4F2EE", CERAMIC, "Background"),
        ("Ink", "#151A21", INK, "Text"),
        ("Lanyard Navy", "#1F3B5C", NAVY, "Accent, actions"),
        ("Slate", "#7C8591", SLATE, "Borders, icons"),
        ("Agreed green", "#1E9E5A", AGREED, "Only: recording, everyone agreed"),
    ]
    img = Image.new("RGB", (1920, 1080), CERAMIC)
    d = ImageDraw.Draw(img)
    d.text((120, 110), "Colour", font=font("outfit", "700Bold", 72), fill=INK)
    d.text((120, 200), "Calm, trustworthy, serious about consent. Green means one thing only.", font=font("inter", "400Regular", 30), fill=SECONDARY)
    w, gap, x, y = 300, 36, 120, 330
    for name, hexv, rgb, use in swatches:
        d.rounded_rectangle((x, y, x + w, y + 420), radius=28, fill=rgb, outline=BORDER, width=2)
        d.text((x, y + 450), name, font=font("inter", "600SemiBold", 30), fill=INK)
        d.text((x, y + 492), hexv, font=font("inter", "400Regular", 28), fill=SECONDARY)
        for i, line in enumerate(wrap(d, use, font("inter", "400Regular", 24), w)):
            d.text((x, y + 536 + i * 34), line, font=font("inter", "400Regular", 24), fill=SLATE)
        x += w + gap
    img.save(out, quality=95)


def build_type(out: Path):
    img = Image.new("RGB", (1920, 1080), CERAMIC)
    d = ImageDraw.Draw(img)
    d.text((120, 110), "Type", font=font("outfit", "700Bold", 72), fill=INK)
    d.text((120, 260), "Outfit", font=font("outfit", "600SemiBold", 150), fill=INK)
    d.text((126, 450), "Display and headings · SemiBold / Bold", font=font("inter", "500Medium", 30), fill=SECONDARY)
    d.text((126, 500), "Aa Bb Cc 0123456789 — Follow up first", font=font("outfit", "600SemiBold", 52), fill=NAVY)
    d.text((1000, 260), "Inter", font=font("inter", "500Medium", 150), fill=INK)
    d.text((1006, 450), "Body and interface · Regular / Medium", font=font("inter", "500Medium", 30), fill=SECONDARY)
    body = "Every reason quotes what the person actually said, with the second it was said."
    for i, line in enumerate(wrap(d, body, font("inter", "400Regular", 36), 760)):
        d.text((1006, 510 + i * 52), line, font=font("inter", "400Regular", 36), fill=INK)
    img.save(out, quality=95)


def main():
    for shot in sorted(RAW.glob("*.png")):
        phone(shot).save(ROOT / "phones" / shot.name)
    for i, (shot, eyebrow, title, body, dark) in enumerate(SLIDES, start=1):
        build_slide(shot, eyebrow, title, body, dark, ROOT / "slides" / f"{i:02d}-{shot.split('-', 1)[1]}.png")
    build_hero(ROOT / "hero.png")
    build_palette(ROOT / "brand" / "palette.png")
    build_type(ROOT / "brand" / "type.png")
    print("built:", len(list((ROOT / "phones").glob("*.png"))), "phones,", len(SLIDES), "slides, hero, palette, type")


if __name__ == "__main__":
    main()

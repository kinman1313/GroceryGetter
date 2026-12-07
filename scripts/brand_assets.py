#!/usr/bin/env python3
"""
Generate every brand asset from the master logo badge.

    python3 scripts/brand_assets.py [path/to/logo.png]

With no argument it uses src/assets/brand/logo-master.png. Pass a new high-resolution export to
replace the master; the badge is detected automatically: the largest circle in the image, on a
transparent or flat background. Requires Pillow (pip install pillow).

Outputs
  src/assets/brand/logo-master.png   the circular badge on transparency (source of truth)
  src/assets/brand/logo.png          512 px badge used by the <Brand> component
  src/assets/brand/logo-128.png      small badge inlined into the share-card image
  src/app/icon.png                   browser tab / bookmark icon (Next.js file convention)
  src/app/favicon.ico                16/32/48 px favicon for older browsers
  src/app/apple-icon.png             180 px iOS home-screen icon (opaque: iOS ignores transparency)
  src/app/opengraph-image.png        1200x630 link preview for the site
  public/brand/icon-192.png, icon-512.png, maskable-512.png   installable-app (manifest) icons
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
MASTER = ROOT / "src/assets/brand/logo-master.png"
FONT_BOLD = ROOT / "src/assets/fonts/Inter-Bold.ttf"
FONT_REG = ROOT / "src/assets/fonts/Inter-Regular.ttf"
BG = (31, 52, 38)  # deep green from the badge ring, used behind opaque icons
CREAM = (246, 233, 200)
GOLD = (233, 178, 64)


def find_badge(img: Image.Image) -> tuple[float, float, float]:
    """Center and radius of the badge: the largest blob that differs from the background colour."""
    rgb = img.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    alpha = img.getchannel("A").load() if img.mode == "RGBA" else None
    corners = [px[2, h // 2], px[w - 3, h // 2], px[w // 2, h - 3]]
    bg = tuple(sorted(c[i] for c in corners)[1] for i in range(3))

    def fg(x: int, y: int) -> bool:
        if alpha is not None and alpha[x, y] < 128:
            return False
        r, g, b = px[x, y]
        return abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) > 60

    # Scan rows through the middle: the badge is the widest foreground run.
    best = (0, 0, 0)  # width, x0, y
    for y in range(int(h * 0.3), int(h * 0.7)):
        run_start, x = None, 0
        while x < w:
            if fg(x, y):
                run_start = x if run_start is None else run_start
            elif run_start is not None:
                if x - run_start > best[0]:
                    best = (x - run_start, run_start, y)
                run_start = None
            x += 1
    width, x0, row = best
    cx = x0 + width / 2

    # Vertical extent: walk out from that row along the centre column, tolerating short gaps
    # (thin background between lettering) but stopping at real background, so captions or labels
    # above or below the badge are not counted.
    def extent(x: float, y: int, dx: int, dy: int) -> int:
        last, gap = (x if dx else y), 0
        while gap <= 6:
            x, y = x + dx, y + dy
            if not (0 <= int(x) < w and 0 <= y < h):
                break
            if fg(int(x), y):
                last, gap = (x if dx else y), 0
            else:
                gap += 1
        return int(last)

    top, bottom = extent(cx, row, 0, -1), extent(cx, row, 0, 1)
    cy = (top + bottom) / 2
    # Re-measure the width through the true centre with the same gap tolerance: dark artwork inside
    # the badge can match the background colour and split a naive run.
    left, right = extent(int(cx), int(cy), -1, 0), extent(int(cx), int(cy), 1, 0)
    cx = (left + right) / 2
    r = min(right - left + 1, bottom - top + 1) / 2 - 1  # 1px inset avoids a background halo
    return cx, cy, r


def cut_circle(img: Image.Image, cx: float, cy: float, r: float, size: int) -> Image.Image:
    """Crop the badge, scale it to `size`, and give it an anti-aliased circular alpha edge."""
    box = (cx - r, cy - r, cx + r, cy + r)
    crop = img.convert("RGBA").crop(tuple(round(v) for v in box)).resize((size, size), Image.LANCZOS)
    scale = 4
    mask = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(mask).ellipse((scale, scale, size * scale - scale, size * scale - scale), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(crop, (0, 0), mask)
    return out


def on_background(badge: Image.Image, size: int, fill: float, bg=BG) -> Image.Image:
    canvas = Image.new("RGBA", (size, size), bg + (255,))
    s = round(size * fill)
    b = badge.resize((s, s), Image.LANCZOS)
    canvas.alpha_composite(b, ((size - s) // 2, (size - s) // 2))
    return canvas


def sharpen(img: Image.Image) -> Image.Image:
    """Gentle unsharp mask so an upscaled small source reads crisper."""
    return img.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))


def og_image(badge: Image.Image) -> Image.Image:
    w, h = 1200, 630
    img = Image.new("RGBA", (w, h), BG + (255,))
    d = ImageDraw.Draw(img)
    # soft vignette rings echoing the badge
    for k, a in ((520, 18), (430, 14)):
        d.ellipse((330 - k // 2 - 40, h // 2 - k // 2, 330 + k // 2 - 40, h // 2 + k // 2), outline=CREAM + (a,), width=3)
    b = sharpen(badge.resize((440, 440), Image.LANCZOS))
    img.alpha_composite(b, (70, (h - 440) // 2))
    big = ImageFont.truetype(str(FONT_BOLD), 58)
    mid = ImageFont.truetype(str(FONT_REG), 30)
    small = ImageFont.truetype(str(FONT_BOLD), 26)
    x = 570
    d.text((x, 150), "THE INFLATION BUSTER", font=small, fill=GOLD)
    y = 195
    for line in ("Eat for your macros.", "Pay the discount price.", "Every week."):
        d.text((x, y), line, font=big, fill=CREAM)
        y += 70
    d.text((x, y + 22), "Weekly ads near you, turned into a meal", font=mid, fill=(214, 222, 210))
    d.text((x, y + 62), "plan and an aisle-by-aisle list.", font=mid, fill=(214, 222, 210))
    return img.convert("RGB")


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else MASTER
    img = Image.open(src)
    if src != MASTER:
        cx, cy, r = find_badge(img)
        side = round(2 * r)
        master = cut_circle(img, cx, cy, r, side)
        MASTER.parent.mkdir(parents=True, exist_ok=True)
        master.save(MASTER, optimize=True)
        print(f"master: badge at ({cx:.1f}, {cy:.1f}) r={r:.1f} -> {side}px {MASTER.relative_to(ROOT)}")
    master = Image.open(MASTER).convert("RGBA")
    upscaled = master.width < 512

    logo = master.resize((512, 512), Image.LANCZOS)
    logo = sharpen(logo) if upscaled else logo
    logo.save(ROOT / "src/assets/brand/logo.png", optimize=True)
    logo.resize((128, 128), Image.LANCZOS).save(ROOT / "src/assets/brand/logo-128.png", optimize=True)

    logo.resize((256, 256), Image.LANCZOS).save(ROOT / "src/app/icon.png", optimize=True)
    logo.save(ROOT / "src/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    on_background(logo, 180, 0.94).convert("RGB").save(ROOT / "src/app/apple-icon.png", optimize=True)

    pub = ROOT / "public/brand"
    pub.mkdir(parents=True, exist_ok=True)
    logo.resize((192, 192), Image.LANCZOS).save(pub / "icon-192.png", optimize=True)
    logo.save(pub / "icon-512.png", optimize=True)
    # Maskable icons get cropped to a circle or squircle by the OS: keep the badge inside the 80% safe zone.
    on_background(logo, 512, 0.78).convert("RGB").save(pub / "maskable-512.png", optimize=True)

    og_image(master).save(ROOT / "src/app/opengraph-image.png", optimize=True)
    print("wrote logo.png, icon.png, favicon.ico, apple-icon.png, opengraph-image.png, public/brand/*" + (" (upscaled from a small master: send a high-res export for sharper large sizes)" if upscaled else ""))


if __name__ == "__main__":
    main()

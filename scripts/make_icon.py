#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ADI Silhouette — icon generator (Beta 0.7.1 redesign).

Reproducible, Pillow-only (no network, no numpy). Run from the repo root:

    python scripts/make_icon.py

Produces:
  build/icon.ico                       multi-size ICO (16/24/32/48/64/128/256)
  build/icon.png                       256x256 PNG
  release_beta071/icon-preview.png     preview grid (256/48/32/16 on dark + light)

Design concept — "声音的剪影" (the silhouette of sound)
----------------------------------------------------------
A single, original mark that fuses the product name ("ADI Silhouette", a
profile silhouette) with the product's core output (an audio spectrum). It
replaces the old five-bar rainbow gradient.

  * Tile  : a flat near-black rounded square — the "dark silent instrument"
            surface, matching the app's graphite theme (--bg #0e1012 /
            --surface-1 #16191c) so the icon sits naturally on any background.
  * Mark  : a smooth human profile + neck silhouette, facing right, filled
            with the ADI brand gradient (deep purple #810068 at the crown
            fading to pink #d58bc9 at the neck) — the same accent pair used
            across the UI (--accent-strong / --accent).
  * Sound : the back/crown of the head is carved into vertical rounded
            spectrum bars whose tops trace the skull curve, so the silhouette
            itself is "made of" the audio visualizer. This is the personal,
            recognizable hook: the head's hair/back is a bar chart of sound.

Legibility strategy
-------------------
At >= 32px the crown is split into 6 spectrum bars (the audio cue). At 16/24px
the mark is rendered as one solid silhouette (bars would turn to noise), so a
single strong profile remains readable in the taskbar / file icon.

The mark carries no name, no avatar, no signature — only an abstract profile
of spectrum bars, which is the user's own "sound silhouette" motif.
"""

import os
from PIL import Image, ImageDraw, ImageFont

# --------------------------------------------------------------------------
# Palette (matches renderer/styles.css — graphite theme)
# --------------------------------------------------------------------------
TILE = (18, 20, 26)          # flat near-black tile  (between --bg / --surface-1)
TILE_EDGE = (44, 50, 61)     # subtle inner hairline (--line #2a3036)
ACCENT_DEEP = (129, 0, 104)  # #810068  (--accent-strong)
ACCENT_PINK = (213, 139, 201)  # #d58bc9 (--accent)

# Preview backgrounds
PREVIEW_DARK = (24, 26, 32)
PREVIEW_LIGHT = (238, 241, 245)  # --bg paper #eef1f5

# --------------------------------------------------------------------------
# Geometry — a human profile facing right, normalised to a unit box.
# Coordinates are fractions: x left->right, y top->bottom.
# --------------------------------------------------------------------------

# Full head + neck silhouette (closed). Catmull-Rom smoothing is applied.
PROFILE = [
    (0.60, 0.28),  # forehead, front-top
    (0.68, 0.33),  # forehead
    (0.72, 0.40),  # nasion / brow
    (0.78, 0.46),  # nose tip
    (0.70, 0.53),  # under the nose
    (0.74, 0.60),  # chin
    (0.66, 0.68),  # jaw
    (0.62, 0.76),  # throat
    (0.58, 0.92),  # neck, front base
    (0.44, 0.92),  # neck, back base
    (0.40, 0.74),  # nape
    (0.30, 0.58),  # occiput (back of head)
    (0.24, 0.40),  # back of head, upper
    (0.46, 0.20),  # crown (top)
]

# Where the spectrum bars live (the "hair"): horizontal span across the crown.
HAIR_X0 = 0.22
HAIR_X1 = 0.60
HAIR_BASELINE = 0.36   # bottom of the carved gaps -> bar bottoms
BAR_COUNT = 6          # number of bars (so BAR_COUNT - 1 gaps)

# Tile corner radius (fraction of tile size) — a soft, modern squircle.
TILE_RADIUS = 0.225


def catmull_rom(points, samples_per_seg=24, closed=True):
    """Sample a smooth closed/open curve through `points` (Catmull-Rom)."""
    pts = list(points)
    if closed:
        pts = [pts[-1]] + pts + [pts[0], pts[1]]
    else:
        pts = [pts[0]] + pts + [pts[-1]]
    out = []
    n = len(pts)
    for i in range(1, n - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
                       + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                       + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
            y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
                       + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                       + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
            out.append((x, y))
    return out


def v_gradient(size, y0, y1, top, bottom):
    """Vertical gradient image (RGB) over `size`, clamped to the band y0..y1."""
    w, h = size
    col = Image.new("RGB", (1, h))
    span = max(1.0, y1 - y0)
    for y in range(h):
        if y <= y0:
            t = 0.0
        elif y >= y1:
            t = 1.0
        else:
            t = (y - y0) / span
        c = tuple(int(round(top[i] + (bottom[i] - top[i]) * t)) for i in range(3))
        col.putpixel((0, y), c)
    return col.resize((w, h))


def render_mark(size, bars):
    """
    Render the full icon (RGBA) at `size` px. `bars` toggles the spectrum
    carving; small sizes pass bars=False for a solid, legible silhouette.
    """
    size = int(size)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # --- tile: flat rounded square + hairline inner edge ---
    radius = int(round(TILE_RADIUS * size))
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=TILE)
    inset = max(1, int(round(size * 0.012)))
    d.rounded_rectangle(
        [inset, inset, size - 1 - inset, size - 1 - inset],
        radius=max(1, radius - inset),
        outline=TILE_EDGE,
        width=max(1, int(round(size * 0.006))),
    )

    # --- mark box (unit coords -> pixels) ---
    mx0, my0 = 0.155 * size, 0.125 * size
    mx1, my1 = 0.845 * size, 0.875 * size
    mw, mh = mx1 - mx0, my1 - my0

    def P(u, v):
        return (mx0 + u * mw, my0 + v * mh)

    # --- silhouette mask (white = mark) ---
    mask = Image.new("L", (size, size), 0)
    dm = ImageDraw.Draw(mask)
    outline = [P(u, v) for u, v in catmull_rom(PROFILE, samples_per_seg=26)]
    dm.polygon(outline, fill=255)

    # --- carve spectrum bars into the crown/back (only when requested) ---
    if bars:
        gap_count = BAR_COUNT - 1
        if gap_count > 0:
            spacing = (HAIR_X1 - HAIR_X0) / BAR_COUNT
            gap_w = spacing * 0.46
            for k in range(1, BAR_COUNT):  # gaps between bars
                cx = HAIR_X0 + k * spacing
                x0, y0 = P(cx - gap_w / 2.0, HAIR_BASELINE)
                x1, y1 = P(cx + gap_w / 2.0, HAIR_BASELINE)
                # extend gap upward past the crown so the carve starts at the
                # skull curve; rounded bottom makes the bar ends soft.
                top_y = my0 - 4
                r = max(1, int(round((x1 - x0) / 2.0)))
                dm.rounded_rectangle(
                    [x0, top_y, x1, y0], radius=r, fill=0
                )

    # --- colour the mask with the vertical brand gradient ---
    grad = v_gradient((size, size), my0, my1, ACCENT_DEEP, ACCENT_PINK)
    mark = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mark.paste(grad, (0, 0), mask)
    img.alpha_composite(mark)

    return img
def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    build_dir = os.path.join(root, "build")
    preview_dir = os.path.join(root, "release_beta071")
    os.makedirs(build_dir, exist_ok=True)
    os.makedirs(preview_dir, exist_ok=True)

    # Supersample factor for clean anti-aliasing.
    SS = 4
    master_size = 256

    # Detail master (bars) for sizes >= 32; solid master for 16/24.
    detail_hi = render_mark(master_size * SS, bars=True).resize(
        (master_size, master_size), Image.LANCZOS
    )
    solid_hi = render_mark(master_size * SS, bars=False).resize(
        (master_size, master_size), Image.LANCZOS
    )

    # Per-size images.
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    images = {}
    for s in ico_sizes:
        src = detail_hi if s >= 32 else solid_hi
        images[s] = src.resize((s, s), Image.LANCZOS) if s != master_size else src

    # 1) multi-size ICO
    ico_path = os.path.join(build_dir, "icon.ico")
    images[256].save(ico_path, format="ICO", sizes=[(s, s) for s in ico_sizes])

    # 2) 256 PNG
    png_path = os.path.join(build_dir, "icon.png")
    images[256].save(png_path, format="PNG")

    # 3) preview grid: 256 / 48 / 32 / 16 on dark and light rows
    _write_preview(preview_dir, images)

    print("Wrote %s (%d sizes)" % (ico_path, len(ico_sizes)))
    print("Wrote %s" % png_path)
    print("Wrote %s" % os.path.join(preview_dir, "icon-preview.png"))


def _write_preview(preview_dir, images):
    cols = [256, 48, 32, 16]
    rows = [("dark", PREVIEW_DARK), ("light", PREVIEW_LIGHT)]
    pad = 24
    label_h = 26
    gutter = 20

    cell_w = max(cols) + pad * 2
    cell_h = max(cols) + pad * 2 + label_h
    grid_w = gutter + (cell_w + gutter) * len(cols)
    grid_h = gutter + (cell_h + gutter) * len(rows)

    canvas = Image.new("RGB", (grid_w, grid_h), (10, 11, 14))
    d = ImageDraw.Draw(canvas)
    font = None
    for candidate in ("segoeui.ttf", "arial.ttf"):
        try:
            font = ImageFont.truetype(candidate, 16)
            break
        except Exception:
            continue
    if font is None:
        try:
            font = ImageFont.load_default()
        except Exception:
            font = None

    for ri, (name, bg) in enumerate(rows):
        for ci, s in enumerate(cols):
            x0 = gutter + (cell_w + gutter) * ci
            y0 = gutter + (cell_h + gutter) * ri
            d.rectangle([x0, y0, x0 + cell_w - 1, y0 + cell_h - 1], fill=bg)

            icon = images[s]
            ix = x0 + (cell_w - s) // 2
            iy = y0 + pad + (max(cols) - s) // 2
            canvas.paste(icon, (ix, iy), icon)

            # label
            text = "%s · %d" % (name, s)
            if font is not None:
                tw = d.textlength(text, font=font) if hasattr(d, "textlength") else None
                tx = x0 + cell_w // 2 - (tw or 0) / 2
                d.text((tx, y0 + cell_h - label_h + 3), text, fill=(150, 155, 168), font=font)

    out = os.path.join(preview_dir, "icon-preview.png")
    canvas.save(out, format="PNG")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Check generated brand art against docs/brand/STYLEGUIDE.md section 11 (automatic checks V-01 to V-09).

The eye checks V-10 to V-14 cannot be automated: use --review to write small JPEGs (and --crop for
a zoom on a region), look at them, and record the decision with finalize-art.py.

  python scripts/brand/validate-art.py                           # latest attempt of every asset
  python scripts/brand/validate-art.py --asset scene-birthday --all
  python scripts/brand/validate-art.py --asset scene-birthday --review
  python scripts/brand/validate-art.py --asset scene-birthday --review --crop 0.5,0.1,1,0.6
  python scripts/brand/validate-art.py --sheet art-staging/_review/sheet.png
  python scripts/brand/validate-art.py --calibrate               # raw measures, no pass or fail

Thresholds live in art-manifest.json under "validation" and are quoted in STYLEGUIDE section 11.
Writes art-staging/<id>/aNN.check.json next to every attempt it checks.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import artlib as A

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
REVIEW_WIDTH = 1100


def histogram(rgb: np.ndarray, mask: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """5-bit colour histogram of the masked pixels: (bin centre colours, pixel counts)."""
    q = (rgb[mask] >> 3).astype(np.uint32)
    keys = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
    counts = np.bincount(keys, minlength=32768)
    present = np.nonzero(counts)[0]
    colours = np.stack([(present >> 10) & 31, (present >> 5) & 31, present & 31], axis=1) * 8 + 4
    return colours.astype(np.float64), counts[present].astype(np.float64)


def share_near(colours: np.ndarray, counts: np.ndarray, targets: list[str], max_de: float) -> float:
    lab = A.srgb_to_lab(colours)
    goal = A.srgb_to_lab(np.array([A.hex_rgb(t) for t in targets], dtype=np.float64))
    distance = np.sqrt(((lab[:, None, :] - goal[None, :, :]) ** 2).sum(-1)).min(axis=1)
    return float(counts[distance <= max_de].sum() / counts.sum())


def neon_share(colours: np.ndarray, counts: np.ndarray, chroma_limit: float) -> float:
    """Share of pixels more vivid than anything in the palette. Lab chroma, because HSV saturation flags every dark or
    deep colour with a zero channel (a crimson like #B00040 reads as 100 percent saturated)."""
    lab = A.srgb_to_lab(colours)
    chroma = np.hypot(lab[:, 1], lab[:, 2])
    return float(counts[chroma > chroma_limit].sum() / counts.sum())


def dhash(img: Image.Image) -> int:
    grey = A.flatten(img).convert("L").resize((17, 16), Image.LANCZOS)
    a = np.asarray(grey, dtype=np.int16)
    bits = (a[:, 1:] > a[:, :-1]).flatten()
    value = 0
    for bit in bits:
        value = (value << 1) | int(bit)
    return value


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def zone_report(img: Image.Image, zone: dict, thresholds: dict) -> dict:
    width, height = img.size
    x0, y0, x1, y1 = zone["rect"]
    crop = np.asarray(A.flatten(img))[int(y0 * height):int(y1 * height), int(x0 * width):int(x1 * width)]
    pixels = crop.reshape(-1, 3)
    median = np.median(pixels, axis=0)
    lab = A.srgb_to_lab(pixels)
    de = np.sqrt(((lab - A.srgb_to_lab(median)) ** 2).sum(-1))
    loud = (de > thresholds["safeZoneDeltaE"]).reshape(crop.shape[:2])
    calm = 1.0 - float(loud.mean())
    # A lamp cord or a rim hardly moves the share of the whole zone, but text cannot sit on it. So every band of 1 percent of
    # the image height must be calm too (the first story backdrop passed at 92 percent with its lamp inside the zone).
    band = max(2, height // 100)
    rows = loud.mean(axis=1)
    worst_band = float(max(rows[i:i + band].mean() for i in range(max(1, len(rows) - band + 1))))
    text = zone["text"]
    ratio = A.contrast_ratio(A.hex_rgb(text), median)
    return {"rect": zone["rect"], "median": A.rgb_hex(median), "text": text, "calm": round(calm, 4),
            "worstBand": round(worst_band, 4), "contrast": round(ratio, 2)}


def erode(mask: np.ndarray, radius: int) -> np.ndarray:
    """Box erosion of a boolean mask. The image border counts as outside."""
    out = mask
    for axis in (0, 1):
        acc = out.copy()
        for k in range(1, radius + 1):
            acc &= np.roll(out, k, axis) & np.roll(out, -k, axis)
        out = acc
    return out


def translucent_interior(alpha: np.ndarray, th: dict) -> float:
    """Share of a cut-out's interior whose alpha is below the solid limit. The interior is every visible pixel at least
    5 px from a transparent one, so anti-aliased outlines do not count. The model's background removal sometimes leaves a
    whole fill half transparent, which then changes colour with the backdrop."""
    interior = erode(alpha > 8, 5)
    if not interior.any():
        return 0.0
    return float((interior & (alpha < th["cutoutSolidAlpha"])).sum() / interior.sum())


def night_edge_share(rgb: np.ndarray, th: dict) -> float:
    """Night art: the plum background and the plum outlines are too close to tell apart (dE about 6).
    Count the dark pixels within 4 px of a clearly lighter fill instead, which are the visible edges."""
    small = rgb[::2, ::2]
    lab = A.srgb_to_lab(small.reshape(-1, 3)).reshape(small.shape)
    dark = lab[..., 0] < th["nightDarkL"]
    fill = ~dark
    near = fill.copy()
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            near |= np.roll(np.roll(fill, dy, 0), dx, 1)
    return float((dark & near).mean())


def collect_hashes(manifest: dict) -> dict[str, int]:
    hashes: dict[str, int] = {}
    for asset in manifest["assets"]:
        found = A.attempts(asset["id"])
        if found:
            hashes[asset["id"]] = dhash(A.open_rgba(A.attempt_png(asset["id"], found[-1])))
    return hashes


def measure(asset: dict, number: int, manifest: dict, hashes: dict[str, int]) -> dict:
    th = manifest["validation"]["thresholds"]
    path = A.attempt_png(asset["id"], number)
    raw = path.read_bytes()
    img = A.open_rgba(path)
    width, height = img.size
    arr = np.asarray(img)
    alpha = arr[..., 3]
    transparent_asset = bool(asset.get("transparent"))
    night = A.is_night(asset)
    mask = alpha >= 128
    opaque_share = float(mask.mean())
    colours, counts = histogram(arr[..., :3], mask) if mask.any() else (np.zeros((0, 3)), np.zeros(0))

    out: dict = {"size": [width, height], "signatureOk": raw[:8] == PNG_SIGNATURE, "fileKb": round(len(raw) / 1024),
                 "opaqueShare": round(opaque_share, 4)}
    if counts.size:
        top = np.sort(counts)[::-1][: int(th["topColours"])].sum() / counts.sum()
        out["flatCoverage"] = round(float(top), 4)
        palette = manifest["validation"]["nightPalette" if night else "palette"]
        out["paletteShare"] = round(share_near(colours, counts, palette, th["paletteDeltaE"]), 4)
        if night:
            out["inkShare"] = round(night_edge_share(arr[..., :3], th), 4)
        else:
            out["inkShare"] = round(share_near(colours, counts, [manifest["validation"]["ink"]], th["inkDeltaE"]), 4)
        out["neonShare"] = round(neon_share(colours, counts, th["neonChroma"]), 4)

    transparent_share = float((alpha < 16).mean())
    out["transparentShare"] = round(transparent_share, 4)
    block = 8
    top_corners = [alpha[:block, :block], alpha[:block, -block:]]
    bottom_corners = [alpha[-block:, :block], alpha[-block:, -block:]]
    out["topCornersClear"] = all(int(c.max()) < 8 for c in top_corners)
    out["bottomCornersClear"] = all(int(c.max()) < 8 for c in bottom_corners)
    out["alphaMin"] = int(alpha.min())
    if transparent_asset:
        out["translucentInterior"] = round(translucent_interior(alpha, th), 4)

    budget = A.budget_kb(asset)
    webp_source = img if transparent_asset else A.flatten(img)
    data, quality = A.encode_webp(webp_source, budget)
    out["webp"] = {"kb": round(len(data) / 1024, 1), "quality": quality, "budgetKb": budget}

    mine = hashes.get(asset["id"])
    nearest, distance = None, None
    for other, value in hashes.items():
        if other == asset["id"] or mine is None:
            continue
        d = hamming(mine, value)
        if distance is None or d < distance:
            nearest, distance = other, d
    out["hashNearest"] = {"asset": nearest, "distance": distance}

    out["safeZones"] = [zone_report(img, z, th) for z in asset.get("safeZones", [])]
    return out


def judge(asset: dict, m: dict, manifest: dict) -> dict:
    th = manifest["validation"]["thresholds"]
    transparent_asset = bool(asset.get("transparent"))
    edge_cutout = asset.get("styleKey") == "cutout-edge"
    wanted = tuple(asset["size"])
    checks: dict[str, dict] = {}

    def put(key: str, ok: bool, detail: str) -> None:
        checks[key] = {"pass": bool(ok), "detail": detail}

    put("V-01", m["signatureOk"] and tuple(m["size"]) == wanted, f"{m['size'][0]}x{m['size'][1]}, wanted {wanted[0]}x{wanted[1]}")

    if transparent_asset:
        corners = m["topCornersClear"] and (edge_cutout or m["bottomCornersClear"])
        solid = m.get("translucentInterior", 0.0)
        put("V-02", corners and m["transparentShare"] >= th["cutoutMinTransparent"] and solid <= th["cutoutTranslucentMax"],
            f"transparent {m['transparentShare']:.0%} (min {th['cutoutMinTransparent']:.0%}), corners clear: {corners}, "
            f"interior below alpha {th['cutoutSolidAlpha']}: {solid:.1%} (max {th['cutoutTranslucentMax']:.0%})")
    else:
        put("V-02", m["alphaMin"] >= 250, f"opaque, lowest alpha {m['alphaMin']}")

    flat_min = th["flatCoverageCutout"] if transparent_asset else th["flatCoverage"]
    put("V-03", m.get("flatCoverage", 0) >= flat_min, f"top-64 colours cover {m.get('flatCoverage', 0):.0%} (min {flat_min:.0%})")
    put("V-04", m.get("paletteShare", 0) >= th["paletteShare"], f"{m.get('paletteShare', 0):.0%} within dE {th['paletteDeltaE']} of the palette (min {th['paletteShare']:.0%})")
    ink = m.get("inkShare", 0)
    label = "dark edges next to fills" if A.is_night(asset) else "ink outlines"
    ink_max = th["inkMaxCutout"] if transparent_asset else th["inkMax"]
    put("V-05", th["inkMin"] <= ink <= ink_max, f"{label} {ink:.1%} (range {th['inkMin']:.0%} to {ink_max:.0%})")
    put("V-06", m.get("neonShare", 1) <= th["neonMax"], f"colours above chroma {th['neonChroma']}: {m.get('neonShare', 1):.1%} (max {th['neonMax']:.0%})")

    web = m["webp"]
    if web["budgetKb"] is None:
        put("V-07", True, f"{web['kb']} KB at q{web['quality']} (composited asset, no web budget)")
    else:
        put("V-07", web["kb"] <= web["budgetKb"], f"{web['kb']} KB at q{web['quality']} (budget {web['budgetKb']} KB)")

    near = m["hashNearest"]
    if near["distance"] is None:
        put("V-08", True, "no other asset to compare with yet")
    else:
        put("V-08", near["distance"] >= th["hashMinDistance"], f"nearest {near['asset']} at {near['distance']} of 256 bits (min {th['hashMinDistance']})")

    if m["safeZones"]:
        worst_calm = min(z["calm"] for z in m["safeZones"])
        worst_band = max(z["worstBand"] for z in m["safeZones"])
        worst_contrast = min(z["contrast"] for z in m["safeZones"])
        put("V-09", worst_calm >= th["safeZoneCalm"] and worst_band <= th["safeZoneBandMax"] and worst_contrast >= th["safeZoneContrast"],
            f"calm {worst_calm:.0%} (min {th['safeZoneCalm']:.0%}), busiest 1% band {worst_band:.1%} (max {th['safeZoneBandMax']:.0%}), "
            f"contrast {worst_contrast}:1 (min {th['safeZoneContrast']}:1)")
    else:
        put("V-09", True, "no text-safe zone declared")

    # V-15: alt text exists unless the asset is decorative.
    alt = asset.get("alt") or {}
    put("V-15", asset.get("decorative", False) or all(alt.get(k) for k in ("nl", "en", "es")), "alt text in NL, EN and ES")
    return checks


def review_images(asset: dict, number: int, crop: tuple[float, float, float, float] | None) -> list[str]:
    folder = A.STAGING / "_review"
    folder.mkdir(parents=True, exist_ok=True)
    img = A.open_rgba(A.attempt_png(asset["id"], number))
    written: list[str] = []
    if crop:
        x0, y0, x1, y1 = crop
        w, h = img.size
        img = img.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
        scale_to = REVIEW_WIDTH
    else:
        scale_to = REVIEW_WIDTH
    scale = min(1.0, scale_to / img.width) if not crop else min(2.0, scale_to / img.width)
    size = (max(1, int(img.width * scale)), max(1, int(img.height * scale)))
    small = img.resize(size, Image.LANCZOS)
    suffix = "-crop" if crop else ""
    path = folder / f"{asset['id']}-a{number:02d}{suffix}.jpg"
    if asset.get("transparent"):
        sheet = Image.new("RGB", (size[0], size[1] * 2), A.PAPER)
        sheet.paste(A.flatten(small, A.PAPER), (0, 0))
        sheet.paste(A.flatten(small, A.PLUM_PANEL), (0, size[1]))
        sheet.save(path, quality=88)
    else:
        A.flatten(small).save(path, quality=88)
    written.append(str(path))
    return written


def font(size: int):
    for name in ("arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def contact_sheet(rows: list[tuple[dict, int, dict | None]], target: str, columns: int = 5, cell: int = 300) -> None:
    label_h = 44
    rows_count = (len(rows) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * (cell + 12) + 12, rows_count * (cell + label_h + 12) + 12), (236, 228, 214))
    draw = ImageDraw.Draw(sheet)
    small, tiny = font(15), font(13)
    for i, (asset, number, result) in enumerate(rows):
        x = 12 + (i % columns) * (cell + 12)
        y = 12 + (i // columns) * (cell + label_h + 12)
        img = A.open_rgba(A.attempt_png(asset["id"], number))
        flat = A.flatten(img, A.PLUM_PANEL if A.is_night(asset) else A.PAPER)
        flat.thumbnail((cell, cell), Image.LANCZOS)
        sheet.paste(flat, (x + (cell - flat.width) // 2, y + (cell - flat.height) // 2))
        draw.rectangle([x, y, x + cell, y + cell], outline=(42, 18, 48), width=1)
        draw.text((x, y + cell + 4), f"{asset['id']} a{number:02d}", fill=(42, 18, 48), font=small)
        if result:
            bad = [k for k, v in result["checks"].items() if not v["pass"]]
            status = "auto PASS" if not bad else "FAIL " + " ".join(bad)
            draw.text((x, y + cell + 24), status, fill=(11, 122, 75) if not bad else (194, 65, 12), font=tiny)
    path = A.ROOT / target if not target.startswith(("/", "\\")) and ":" not in target else target
    sheet.save(path)
    print(f"contact sheet: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate generated brand art (STYLEGUIDE section 11, V-01 to V-09).")
    parser.add_argument("--asset", help="comma separated asset ids")
    parser.add_argument("--group", help="only assets of this group")
    parser.add_argument("--all", action="store_true", help="check every attempt, not only the latest")
    parser.add_argument("--attempt", type=int, help="check this attempt number (with one --asset)")
    parser.add_argument("--no-write", action="store_true", help="do not write aNN.check.json")
    parser.add_argument("--review", action="store_true", help="write review JPEGs to art-staging/_review")
    parser.add_argument("--crop", help="x0,y0,x1,y1 as fractions, a zoomed review of that region")
    parser.add_argument("--sheet", help="write a contact sheet PNG of the checked attempts")
    parser.add_argument("--calibrate", action="store_true", help="print raw measures instead of pass or fail")
    args = parser.parse_args()

    manifest = A.load_manifest()
    wanted = [s.strip() for s in args.asset.split(",")] if args.asset else None
    selected: list[tuple[dict, int]] = []
    for asset in manifest["assets"]:
        if wanted and asset["id"] not in wanted:
            continue
        if args.group and asset["group"] != args.group:
            continue
        found = A.attempts(asset["id"])
        if not found:
            continue
        if args.attempt:
            numbers = [n for n in found if n == args.attempt]
        else:
            numbers = found if args.all else [found[-1]]
        selected.extend((asset, n) for n in numbers)
    if not selected:
        print("Nothing to check: no attempts found for the selection.")
        return 1

    hashes = collect_hashes(manifest)
    crop = tuple(float(v) for v in args.crop.split(",")) if args.crop else None
    sheet_rows: list[tuple[dict, int, dict | None]] = []
    failures = 0
    for asset, number in selected:
        m = measure(asset, number, manifest, hashes)
        checks = judge(asset, m, manifest)
        result = {"asset": asset["id"], "attempt": number, "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                  "measures": m, "checks": checks, "autoPass": all(c["pass"] for c in checks.values())}
        if not args.no_write and not args.calibrate:
            A.attempt_check(asset["id"], number).write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        sheet_rows.append((asset, number, result))
        print(f"\n{asset['id']} a{number:02d}  {'AUTO PASS' if result['autoPass'] else 'AUTO FAIL'}")
        if args.calibrate:
            keep = {k: m[k] for k in ("flatCoverage", "paletteShare", "inkShare", "neonShare", "transparentShare") if k in m}
            print("  " + json.dumps(keep) + f"  webp={m['webp']['kb']}KB/q{m['webp']['quality']}  hash={m['hashNearest']}")
            for z in m["safeZones"]:
                print(f"  zone calm={z['calm']} median={z['median']} contrast={z['contrast']}")
        else:
            for key, c in checks.items():
                print(f"  {key}  {'ok  ' if c['pass'] else 'FAIL'}  {c['detail']}")
        if not result["autoPass"]:
            failures += 1
        if args.review:
            for written in review_images(asset, number, crop):
                print(f"  review image: {written}")

    if args.sheet:
        contact_sheet(sheet_rows, args.sheet)
    print(f"\n{len(selected)} attempt(s) checked, {failures} with an automatic failure.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Shared helpers for the Roundmates brand art scripts.

Used by validate-art.py and finalize-art.py: the manifest, the attempt folders in
art-staging/, colour maths (CIELAB, WCAG contrast) and the WebP budgets.
"""
from __future__ import annotations

import io
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MANIFEST = HERE / "art-manifest.json"
STAGING = ROOT / "art-staging"
PUBLIC_BRAND = ROOT / "client" / "public" / "brand"
DECISIONS = ROOT / "docs" / "brand" / "art-decisions.json"
PAPER = (251, 243, 228)
PLUM_PANEL = (58, 29, 68)

_ATTEMPT = re.compile(r"^a(\d\d)\.png$")


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def assets_by_id(manifest: dict) -> dict[str, dict]:
    return {a["id"]: a for a in manifest["assets"]}


def attempts(asset_id: str) -> list[int]:
    folder = STAGING / asset_id
    if not folder.is_dir():
        return []
    found = [int(m.group(1)) for p in folder.iterdir() if (m := _ATTEMPT.match(p.name))]
    return sorted(found)


def attempt_png(asset_id: str, number: int) -> Path:
    return STAGING / asset_id / f"a{number:02d}.png"


def attempt_meta(asset_id: str, number: int) -> Path:
    return STAGING / asset_id / f"a{number:02d}.json"


def attempt_check(asset_id: str, number: int) -> Path:
    return STAGING / asset_id / f"a{number:02d}.check.json"


def is_night(asset: dict) -> bool:
    return asset.get("styleKey") == "night"


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def rgb_hex(rgb) -> str:
    r, g, b = (int(round(float(v))) for v in rgb)
    return f"#{r:02X}{g:02X}{b:02X}"


def srgb_to_lab(rgb) -> np.ndarray:
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    matrix = np.array([[0.4124564, 0.3575761, 0.1804375],
                       [0.2126729, 0.7151522, 0.0721750],
                       [0.0193339, 0.1191920, 0.9503041]])
    xyz = c @ matrix.T
    t = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(t > 216 / 24389, np.cbrt(t), (24389 / 27 * t + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def relative_luminance(rgb) -> float:
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])


def contrast_ratio(a, b) -> float:
    la, lb = relative_luminance(a), relative_luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def open_rgba(path: Path) -> Image.Image:
    img = Image.open(path)
    img.load()
    return img.convert("RGBA")


def flatten(img: Image.Image, background=PAPER) -> Image.Image:
    base = Image.new("RGBA", img.size, (*background, 255))
    base.alpha_composite(img.convert("RGBA"))
    return base.convert("RGB")


def budget_kb(asset: dict) -> int | None:
    """WebP budget in KB from STYLEGUIDE section 10. Social backdrops are composited, never served."""
    if asset.get("group") == "social":
        return None
    width, height = asset["size"]
    if asset.get("transparent"):
        return 110
    if width * height <= 1_100_000:
        return 90
    return 160 if width >= 1500 else 120


def encode_webp(img: Image.Image, max_kb: int | None, qualities=(88, 84, 80, 76, 72, 68, 64)) -> tuple[bytes, int]:
    """Smallest-loss WebP that fits max_kb. Returns the best effort (lowest quality tried) if none fits."""
    best: tuple[bytes, int] | None = None
    for quality in qualities:
        buffer = io.BytesIO()
        img.save(buffer, "WEBP", quality=quality, method=6)
        data = buffer.getvalue()
        best = (data, quality)
        if max_kb is None or len(data) <= max_kb * 1024:
            return best
    assert best is not None
    return best

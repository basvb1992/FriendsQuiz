#!/usr/bin/env python3
"""Record review decisions for generated brand art and publish the approved images.

Every attempt gets a decision, approved or rejected, with the automatic results (validate-art.py)
and the eye checks V-10 to V-14 (STYLEGUIDE section 11). Nothing is published without both.

  python scripts/brand/finalize-art.py status
  python scripts/brand/finalize-art.py approve scene-birthday 1 --note "Zoomed on the cake and bunting: no text."
  python scripts/brand/finalize-art.py reject scene-birthday 1 --fail V-10 --note "Letters on the banner."
  python scripts/brand/finalize-art.py refresh      # after validate-art.py --all, re-embed the latest automatic results
  python scripts/brand/finalize-art.py build        # WebP files, the TypeScript registry and the log

build writes
  client/public/brand/<id>.webp and <id>-sm.webp        served images
  scripts/brand/backdrops/<id>.webp                     social backdrops (composited into share images)
  client/src/brandArt.generated.ts                      registry with sizes and NL/EN/ES alt text
  docs/brand/validation-log.md                          the log, generated from docs/brand/art-decisions.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image

import artlib as A

EYE = {
    "V-10": "No text, letters, numbers or logos",
    "V-11": "Cast rules",
    "V-12": "Tone and audience",
    "V-13": "Composition",
    "V-14": "Fit with the system",
}
REVIEWER = "Copilot (AI assistant): looked at an 1100 px review image of every attempt and zoomed crops where the guide asks for it"
SMALL_WIDTH = 640
# Mini-game art is only shown as a thumbnail from its small file, twelve to a page: (width, budget in KB).
SMALL_BY_GROUP = {"minigame": (224, 14)}
SMALL_BUDGET_KB = 45
BACKDROPS = A.ROOT / "scripts" / "brand" / "backdrops"
REGISTRY = A.ROOT / "client" / "src" / "brandArt.generated.ts"
LOG = A.ROOT / "docs" / "brand" / "validation-log.md"


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def load_decisions() -> dict:
    if A.DECISIONS.exists():
        return json.loads(A.DECISIONS.read_text(encoding="utf-8"))
    return {"version": 1, "reviewer": REVIEWER, "assets": {}}


def save_decisions(data: dict) -> None:
    A.DECISIONS.parent.mkdir(parents=True, exist_ok=True)
    A.DECISIONS.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_check(asset_id: str, number: int) -> dict:
    path = A.attempt_check(asset_id, number)
    if not path.exists():
        sys.exit(f"No automatic result for {asset_id} a{number:02d}. Run validate-art.py --asset {asset_id} --attempt {number} first.")
    result = json.loads(path.read_text(encoding="utf-8"))
    png = A.attempt_png(asset_id, number)
    if png.stat().st_mtime > path.stat().st_mtime + 1:
        sys.exit(f"{png.name} changed after it was validated. Run validate-art.py again.")
    return result


def compact_measures(result: dict) -> dict:
    m = result["measures"]
    near = m.get("hashNearest", {})
    zones = m.get("safeZones", [])
    return {
        "flat": m.get("flatCoverage"), "palette": m.get("paletteShare"), "ink": m.get("inkShare"),
        "neon": m.get("neonShare"), "webpKb": m["webp"]["kb"], "hashDistance": near.get("distance"),
        "calm": min((z["calm"] for z in zones), default=None),
    }


def revision_text(asset_id: str, number: int) -> str | None:
    meta = A.attempt_meta(asset_id, number)
    if not meta.exists():
        return None
    prompt = json.loads(meta.read_text(encoding="utf-8")).get("prompt", "")
    marker = "Revision:"
    return prompt.split(marker, 1)[1].strip() if marker in prompt else None


def record(asset_id: str, number: int, decision: str, failed_eye: list[str], note: str) -> None:
    manifest = A.load_manifest()
    if asset_id not in A.assets_by_id(manifest):
        sys.exit(f"Unknown asset {asset_id}.")
    if number not in A.attempts(asset_id):
        sys.exit(f"{asset_id} has no attempt {number}.")
    if len(note.strip()) < 10:
        sys.exit("Give a --note of at least 10 characters: what you looked at and what you saw.")
    result = read_check(asset_id, number)
    auto_failed = [k for k, v in result["checks"].items() if not v["pass"]]
    if decision == "approved" and auto_failed:
        sys.exit(f"Cannot approve: automatic checks failed ({', '.join(auto_failed)}). Regenerate, or fix the brief.")
    for key in failed_eye:
        if key not in EYE:
            sys.exit(f"Unknown eye check {key}. Use one of {', '.join(EYE)}.")
    if decision == "rejected" and not (failed_eye or auto_failed):
        sys.exit("A rejection needs a failed check: pass --fail V-10 (or another eye check).")
    data = load_decisions()
    entry = data["assets"].setdefault(asset_id, {"approved": None, "attempts": {}})
    if decision == "approved":
        previous = entry.get("approved")
        if previous and str(previous) in entry["attempts"] and previous != number:
            entry["attempts"][str(previous)]["decision"] = "superseded"
        entry["approved"] = number
    elif entry.get("approved") == number:
        entry["approved"] = None
    entry["attempts"][str(number)] = {
        "decision": decision,
        "date": now(),
        "sha256": sha256_file(A.attempt_png(asset_id, number)),
        "revision": revision_text(asset_id, number),
        "auto": {k: v for k, v in result["checks"].items()},
        "measures": compact_measures(result),
        "eye": {k: ("fail" if k in failed_eye else "pass") for k in EYE},
        "failed": sorted(set(auto_failed + failed_eye)),
        "note": note.strip(),
    }
    save_decisions(data)
    print(f"{asset_id} a{number:02d}: {decision}" + (f" (failed: {', '.join(entry['attempts'][str(number)]['failed'])})" if decision == "rejected" else ""))


def cmd_status() -> None:
    manifest = A.load_manifest()
    data = load_decisions()
    print(f"{'asset':<28} {'attempts':<9} {'approved':<9} undecided")
    for asset in manifest["assets"]:
        found = A.attempts(asset["id"])
        entry = data["assets"].get(asset["id"], {"approved": None, "attempts": {}})
        undecided = [n for n in found if str(n) not in entry["attempts"]]
        print(f"{asset['id']:<28} {len(found):<9} {str(entry.get('approved') or '-'):<9} {', '.join(f'a{n:02d}' for n in undecided) or '-'}")


def trim_cutout(img: Image.Image, keep_bottom: bool) -> Image.Image:
    alpha = np.asarray(img.getchannel("A"))
    ys, xs = np.where(alpha > 8)
    if xs.size == 0:
        return img
    margin = max(16, round(0.03 * max(img.size)))
    x0, x1 = max(0, int(xs.min()) - margin), min(img.width, int(xs.max()) + 1 + margin)
    y0 = max(0, int(ys.min()) - margin)
    y1 = img.height if keep_bottom else min(img.height, int(ys.max()) + 1 + margin)
    return img.crop((x0, y0, x1, y1))


def publish(asset: dict, number: int) -> dict:
    asset_id = asset["id"]
    source = A.attempt_png(asset_id, number)
    out: dict = {"id": asset_id, "group": asset["group"], "transparent": bool(asset.get("transparent")), "alt": asset["alt"], "attempt": number}
    if not source.exists():
        sys.exit(f"{source} is missing; regenerate or restore art-staging/ before building.")
    img = A.open_rgba(source)
    if asset.get("transparent"):
        img = trim_cutout(img, keep_bottom=asset.get("styleKey") == "cutout-edge")
    else:
        img = A.flatten(img)
    if asset["group"] == "social":
        BACKDROPS.mkdir(parents=True, exist_ok=True)
        path = BACKDROPS / f"{asset_id}.webp"
        data, quality = A.encode_webp(img, None, qualities=(92,))
        path.write_bytes(data)
        out.update({"file": f"scripts/brand/backdrops/{asset_id}.webp", "kb": round(len(data) / 1024, 1), "quality": quality,
                    "width": img.width, "height": img.height, "served": False})
        return out
    A.PUBLIC_BRAND.mkdir(parents=True, exist_ok=True)
    budget = A.budget_kb(asset)
    data, quality = A.encode_webp(img, budget)
    full = A.PUBLIC_BRAND / f"{asset_id}.webp"
    full.write_bytes(data)
    sm_width, sm_budget = SMALL_BY_GROUP.get(asset["group"], (SMALL_WIDTH, SMALL_BUDGET_KB))
    small_width = min(sm_width, img.width)
    small_height = max(1, round(img.height * small_width / img.width))
    small = img if small_width == img.width else img.resize((small_width, small_height), Image.LANCZOS)
    small_data, small_quality = A.encode_webp(small, sm_budget, qualities=(86, 82, 78, 74, 70, 66, 62, 58, 54))
    (A.PUBLIC_BRAND / f"{asset_id}-sm.webp").write_bytes(small_data)
    out.update({
        "file": f"client/public/brand/{asset_id}.webp", "kb": round(len(data) / 1024, 1), "quality": quality, "budgetKb": budget,
        "width": img.width, "height": img.height, "version": hashlib.sha256(data).hexdigest()[:8],
        "smKb": round(len(small_data) / 1024, 1), "smQuality": small_quality, "smWidth": small_width, "smHeight": small_height,
        "overBudget": (budget is not None and len(data) > budget * 1024) or len(small_data) > sm_budget * 1024,
        "served": True,
    })
    return out


def ts_string(value: str) -> str:
    return "'" + value.replace("\\", "\\\\").replace("'", "\\'") + "'"


def write_registry(published: list[dict]) -> None:
    served = [p for p in published if p["served"]]
    lines = [
        "// Generated by scripts/brand/finalize-art.py from docs/brand/art-decisions.json. Do not edit by hand.",
        "// Images are made with Azure MAI-Image-2.7 and approved against docs/brand/STYLEGUIDE.md (see docs/brand/validation-log.md).",
        "import { tr } from './language';",
        "",
        "export interface BrandArt {",
        "  readonly id: BrandArtId;",
        "  readonly group: string;",
        "  readonly src: string;",
        "  readonly srcSm: string;",
        "  readonly width: number;",
        "  readonly height: number;",
        "  readonly widthSm: number;",
        "  readonly heightSm: number;",
        "  readonly transparent: boolean;",
        "  readonly alt: string;",
        "}",
        "",
        "export type BrandArtId =" + ("\n  | ".join([""] + [ts_string(p["id"]) for p in served]) or " never") + ";",
        "",
        "export const brandArt: Record<BrandArtId, BrandArt> = {",
    ]
    for p in served:
        alt = p["alt"]
        lines += [
            f"  {ts_string(p['id'])}: {{",
            f"    id: {ts_string(p['id'])}, group: {ts_string(p['group'])}, transparent: {'true' if p['transparent'] else 'false'},",
            f"    src: {ts_string('/brand/' + p['id'] + '.webp?v=' + p['version'])}, srcSm: {ts_string('/brand/' + p['id'] + '-sm.webp?v=' + p['version'])},",
            f"    width: {p['width']}, height: {p['height']}, widthSm: {p['smWidth']}, heightSm: {p['smHeight']},",
            f"    alt: tr({ts_string(alt['nl'])}, {ts_string(alt['en'])}, {ts_string(alt['es'])}),",
            "  },",
        ]
    lines += ["};", ""]
    REGISTRY.write_text("\n".join(lines), encoding="utf-8")


def write_log(manifest: dict, data: dict, published: dict[str, dict]) -> None:
    assets = manifest["assets"]
    total = sum(len(e["attempts"]) for e in data["assets"].values())
    approved = sum(1 for e in data["assets"].values() if e.get("approved"))
    rejected = sum(1 for e in data["assets"].values() for a in e["attempts"].values() if a["decision"] == "rejected")
    pending = [a["id"] for a in assets if a["id"] not in data["assets"] or not data["assets"][a["id"]].get("approved")]
    out = [
        "# Roundmates art validation log",
        "",
        "Generated by `scripts/brand/finalize-art.py` from `docs/brand/art-decisions.json`. Do not edit by hand.",
        "",
        "Images are made with Azure MAI-Image-2.7 from the briefs in `scripts/brand/art-manifest.json` and checked against",
        "`docs/brand/STYLEGUIDE.md` section 11 **every time**: V-01 to V-09 and V-15 by `scripts/brand/validate-art.py`,",
        "V-10 to V-14 by eye. The eye checks were done by the AI assistant that ran the pipeline (it looked at an 1100 px review",
        "image of each attempt and at zoomed crops of screens, signs, clothes and bunting). A person has not yet signed these off;",
        "the owner should look at the approved set before publishing.",
        "",
        "## Summary",
        "",
        f"- Briefs in the manifest: {len(assets)}",
        f"- Attempts reviewed: {total}, rejected: {rejected}",
        f"- Assets with an approved image: {approved} of {len(assets)}" + (f" (still open: {', '.join(pending)})" if pending else ""),
        "",
        "Legend: auto = V-01 to V-09 and V-15, eye = V-10 to V-14. Values: flat = top-64 colour coverage, palette = share within dE 20",
        "of the palette, ink = outline share, neon = over-saturated share, hash = distance to the nearest other asset (of 256 bits).",
        "",
    ]
    for asset in assets:
        entry = data["assets"].get(asset["id"])
        if not entry:
            continue
        out += [f"## {asset['id']}", "", f"{asset['group']}, {asset['size'][0]} x {asset['size'][1]}"
                + (", transparent" if asset.get("transparent") else "") + (", night" if A.is_night(asset) else "")
                + f". Used for: {asset['usage']}.", ""]
        out += ["| Attempt | Decision | Auto | Eye | Measures | Note |", "| --- | --- | --- | --- | --- | --- |"]
        for key in sorted(entry["attempts"], key=int):
            a = entry["attempts"][key]
            auto_ok = all(v["pass"] for v in a["auto"].values())
            eye_ok = all(v == "pass" for v in a["eye"].values())
            m = a.get("measures", {})
            def pct(v):
                return "n/a" if v is None else f"{v * 100:.0f}%"
            measures = f"flat {pct(m.get('flat'))}, palette {pct(m.get('palette'))}, ink {pct(m.get('ink'))}, neon {pct(m.get('neon'))}, hash {m.get('hashDistance')}"
            note = a["note"].replace("|", "/").replace("\n", " ")
            if a.get("revision"):
                note += f" (revision: {a['revision'].replace('|', '/')})"
            if a["failed"]:
                note = f"Failed {', '.join(a['failed'])}. " + note
            out.append(f"| a{int(key):02d} | {a['decision']} | {'pass' if auto_ok else 'fail'} | {'pass' if eye_ok else 'fail'} | {measures} | {note} |")
        pub = published.get(asset["id"])
        if pub:
            if pub["served"]:
                out += ["", f"Published: attempt {pub['attempt']} as `{pub['file']}` ({pub['width']} x {pub['height']}, {pub['kb']} KB at q{pub['quality']}"
                        + (f", budget {pub['budgetKb']} KB" if pub.get("budgetKb") else "") + f") and a {pub['smWidth']} px variant ({pub['smKb']} KB)."
                        + (" **Over budget.**" if pub.get("overBudget") else "")]
            else:
                out += ["", f"Published: attempt {pub['attempt']} as backdrop `{pub['file']}` ({pub['kb']} KB), composited into share images."]
        out.append("")
    LOG.write_text("\n".join(out), encoding="utf-8")


def cmd_build() -> None:
    manifest = A.load_manifest()
    data = load_decisions()
    published: list[dict] = []
    undecided: list[str] = []
    for asset in manifest["assets"]:
        entry = data["assets"].get(asset["id"], {"approved": None, "attempts": {}})
        undecided += [f"{asset['id']} a{n:02d}" for n in A.attempts(asset["id"]) if str(n) not in entry["attempts"]]
        if entry.get("approved"):
            result = publish(asset, int(entry["approved"]))
            published.append(result)
            flag = "  OVER BUDGET" if result.get("overBudget") else ""
            print(f"{asset['id']:<28} a{result['attempt']:02d} -> {result['file']} {result['kb']} KB{flag}")
    write_registry(published)
    write_log(manifest, data, {p["id"]: p for p in published})
    print(f"registry: {REGISTRY.relative_to(A.ROOT)}\nlog: {LOG.relative_to(A.ROOT)}")
    if undecided:
        print("Attempts without a decision (review them, then approve or reject): " + ", ".join(undecided))


def cmd_refresh() -> int:
    """Re-embed the latest automatic results (after the validator or its thresholds changed). Decisions and notes stay."""
    data = load_decisions()
    problems = 0
    for asset_id, entry in data["assets"].items():
        for key, attempt in entry["attempts"].items():
            number = int(key)
            png = A.attempt_png(asset_id, number)
            check = A.attempt_check(asset_id, number)
            if not png.exists() or not check.exists():
                print(f"{asset_id} a{number:02d}: no PNG or no automatic result, left as it was")
                continue
            if sha256_file(png) != attempt["sha256"]:
                print(f"{asset_id} a{number:02d}: the PNG changed since the decision, review it again")
                problems += 1
                continue
            result = json.loads(check.read_text(encoding="utf-8"))
            attempt["auto"] = dict(result["checks"])
            attempt["measures"] = compact_measures(result)
            failing = [k for k, v in result["checks"].items() if not v["pass"]]
            if attempt["decision"] == "approved" and failing:
                print(f"{asset_id} a{number:02d}: approved, but {', '.join(failing)} now fails. Fix the thresholds with a reason or regenerate.")
                problems += 1
    save_decisions(data)
    print("refreshed" if not problems else f"{problems} problem(s)")
    return 1 if problems else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Record review decisions and publish approved brand art.")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="attempts, approvals and attempts without a decision")
    sub.add_parser("refresh", help="re-embed the latest automatic results into the decisions (run validate-art.py --all first)")
    sub.add_parser("build", help="write WebP files, the registry and the validation log for the approved attempts")
    for name in ("approve", "reject"):
        p = sub.add_parser(name)
        p.add_argument("asset")
        p.add_argument("attempt", type=int)
        p.add_argument("--note", required=True, help="what you looked at and what you saw")
        if name == "reject":
            p.add_argument("--fail", default="", help="comma separated failed eye checks, for example V-10,V-13")
    args = parser.parse_args()
    if args.command == "status":
        cmd_status()
    elif args.command == "refresh":
        return cmd_refresh()
    elif args.command == "build":
        cmd_build()
    elif args.command == "approve":
        record(args.asset, args.attempt, "approved", [], args.note)
    else:
        record(args.asset, args.attempt, "rejected", [s.strip() for s in args.fail.split(",") if s.strip()], args.note)
    return 0


if __name__ == "__main__":
    sys.exit(main())

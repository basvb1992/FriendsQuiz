#!/usr/bin/env python3
"""Generate Roundmates brand art with MAI-Image-2.7 on the Azure AI Foundry endpoint.

Every request is billable and the deployment is rate limited, so this script
  * never overwrites a file (each attempt is a new aNN.png in art-staging/<id>/),
  * waits between requests (default 62 s, the deployment allows 1 request per minute),
  * stops after --max generations,
  * never prints, logs or writes the API key or token.

Setup (values stay in your shell, not in the repository):
  az login
  $env:MAI_ENDPOINT   = "https://<resource>.services.ai.azure.com"
  $env:MAI_DEPLOYMENT = "<deployment name>"
  # The API key is read from Azure at run time with your own login. Set these three:
  $env:MAI_ACCOUNT = "<resource name>"; $env:MAI_RESOURCE_GROUP = "<rg>"; $env:MAI_SUBSCRIPTION = "<subscription id>"
  # or provide the key yourself (never commit it): $env:MAI_IMAGE_API_KEY
  # --auth token uses an Entra token instead; that needs the MAI data-plane role on the resource.

Examples:
  python scripts/brand/generate-art.py --list
  python scripts/brand/generate-art.py --dry-run --only hero-living-room
  python scripts/brand/generate-art.py --only hero-living-room --max 1
  python scripts/brand/generate-art.py --only hero-living-room --revise "Make the sofa smaller."
  python scripts/brand/generate-art.py --probe "a gold circle on cream paper" --size 768x768 --name calibrate
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MANIFEST = HERE / "art-manifest.json"
STAGING = ROOT / "art-staging"
THROTTLE_FILE = STAGING / ".throttle"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
MIN_SIDE = 768
MAX_PIXELS = 4_194_304


class GenerationError(RuntimeError):
    pass


def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def az(*args: str) -> str:
    exe = shutil.which("az")
    if not exe:
        raise GenerationError("Azure CLI (az) was not found on PATH.")
    proc = subprocess.run([exe, *args], capture_output=True, text=True, timeout=120)
    if proc.returncode != 0:
        first = (proc.stderr.strip().splitlines() or ["no details"])[0][:200]
        raise GenerationError(f"'az {' '.join(args[:2])}' failed: {first}")
    return proc.stdout.strip()


def endpoint_url() -> str:
    base = os.environ.get("MAI_ENDPOINT", "").strip().rstrip("/")
    if not base.startswith("https://"):
        raise GenerationError("Set MAI_ENDPOINT to the https:// Foundry resource endpoint.")
    return f"{base}/mai/v1/images/generations"


def auth_headers(mode: str) -> dict[str, str]:
    key = os.environ.get("MAI_IMAGE_API_KEY", "").strip()
    if key:
        return {"api-key": key}
    account, group, sub = (os.environ.get(n, "").strip() for n in ("MAI_ACCOUNT", "MAI_RESOURCE_GROUP", "MAI_SUBSCRIPTION"))
    if mode != "token" and account and group and sub:
        return {"api-key": az("cognitiveservices", "account", "keys", "list", "--name", account,
                              "--resource-group", group, "--subscription", sub, "--query", "key1", "-o", "tsv")}
    if mode == "key":
        raise GenerationError("Set MAI_IMAGE_API_KEY, or MAI_ACCOUNT, MAI_RESOURCE_GROUP and MAI_SUBSCRIPTION.")
    token = az("account", "get-access-token", "--resource", "https://cognitiveservices.azure.com",
               "--query", "accessToken", "-o", "tsv")
    return {"Authorization": f"Bearer {token}"}


def throttle(min_interval: float) -> None:
    STAGING.mkdir(exist_ok=True)
    try:
        last = float(THROTTLE_FILE.read_text())
    except (OSError, ValueError):
        last = 0.0
    wait = min_interval - (time.time() - last)
    if wait > 0:
        print(f"  waiting {wait:.0f}s for the rate limit ...", flush=True)
        time.sleep(wait)
    THROTTLE_FILE.write_text(str(time.time()))


def request_image(prompt: str, width: int, height: int, transparent: bool, headers: dict[str, str],
                  min_interval: float, retries: int = 3) -> tuple[bytes, dict]:
    deployment = os.environ.get("MAI_DEPLOYMENT", "").strip()
    if not deployment:
        raise GenerationError("Set MAI_DEPLOYMENT to the deployment name.")
    if width < MIN_SIDE or height < MIN_SIDE or width * height > MAX_PIXELS:
        raise GenerationError(f"Size {width}x{height} must have both sides >= {MIN_SIDE} and at most {MAX_PIXELS} pixels.")
    payload = {"model": deployment, "prompt": prompt, "width": width, "height": height}
    if transparent:
        payload["background"] = "transparent"
    url = endpoint_url()
    for attempt in range(1, retries + 1):
        throttle(min_interval)
        started = time.time()
        try:
            response = requests.post(url, headers={**headers, "Content-Type": "application/json"}, json=payload,
                                     timeout=(10, 300), allow_redirects=False)
        except requests.Timeout:
            print(f"  timeout on attempt {attempt}", flush=True)
            continue
        elapsed = time.time() - started
        if response.status_code == 429:
            wait = float(response.headers.get("Retry-After", "65") or 65)
            print(f"  429 rate limited, waiting {wait:.0f}s", flush=True)
            time.sleep(min(max(wait, 5), 180))
            continue
        if not 200 <= response.status_code < 300:
            detail = ""
            try:
                detail = str(response.json().get("error", {}).get("message", ""))[:300]
            except ValueError:
                pass
            raise GenerationError(f"HTTP {response.status_code} {detail}".strip())
        try:
            data = response.json()["data"][0]
            png = base64.b64decode(data["b64_json"], validate=True)
        except (KeyError, IndexError, ValueError, TypeError) as exc:
            raise GenerationError("Foundry returned an invalid image response.") from exc
        if not png.startswith(PNG_SIGNATURE):
            raise GenerationError("Foundry returned data that is not a PNG image.")
        meta = {
            "elapsedSeconds": round(elapsed, 1),
            "requestId": response.headers.get("x-request-id") or response.headers.get("apim-request-id") or "",
            "revisedPrompt": data.get("revised_prompt"),
        }
        return png, meta
    raise GenerationError("The request failed after retries (rate limit or timeout).")


def build_prompt(manifest: dict, asset: dict, revision: str | None = None) -> str:
    style = manifest["style"]
    parts = [
        f"Create {asset['subject']} for {asset['use']}.",
        f"Composition: {asset['composition']}",
        f"Environment: {asset['environment']}" if asset.get("environment") else "",
        f"Style: {style['core'][asset.get('styleKey', 'flat')]}",
        f"Palette: {style['palette']}",
        f"Lighting: {asset.get('lighting') or style['lighting']}" if asset.get("group") != "minigame" else "",
        f"Characters: {style['characters']}" if asset.get("characters", True) else "",
        "Text: none. Do not render any letters, words, numbers, logos or watermarks.",
        f"Do not include {style['avoid']}" + (f", {asset['avoid']}" if asset.get("avoid") else "") + ".",
        f"Revision: {revision}" if revision else "",
    ]
    return " ".join(p.strip() for p in parts if p).strip()


def next_attempt(folder: Path) -> int:
    existing = [int(p.stem[1:]) for p in folder.glob("a*.png") if p.stem[1:].isdigit()]
    return max(existing, default=0) + 1


def save_attempt(folder: Path, number: int, png: bytes, meta: dict) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"a{number:02d}.png"
    if target.exists():
        raise GenerationError(f"Refusing to overwrite {target}.")
    target.write_bytes(png)
    (folder / f"a{number:02d}.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return target


def parse_size(value: str) -> tuple[int, int]:
    try:
        w, h = (int(x) for x in value.lower().split("x"))
    except ValueError as exc:
        raise argparse.ArgumentTypeError("use WIDTHxHEIGHT, for example 1536x864") from exc
    return w, h


def select_assets(manifest: dict, args: argparse.Namespace) -> list[dict]:
    assets = manifest["assets"]
    if args.only:
        wanted = [x.strip() for x in args.only.split(",") if x.strip()]
        unknown = sorted(set(wanted) - {a["id"] for a in assets})
        if unknown:
            raise GenerationError(f"Unknown asset id(s): {', '.join(unknown)}")
        assets = [a for a in assets if a["id"] in wanted]
    if args.group:
        assets = [a for a in assets if a.get("group") == args.group]
    if args.todo:
        assets = [a for a in assets if not list((STAGING / a["id"]).glob("a*.png"))]
    return assets


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true", help="list assets and attempt counts")
    ap.add_argument("--only", help="comma separated asset ids")
    ap.add_argument("--group", help="only assets of this group")
    ap.add_argument("--todo", action="store_true", help="only assets without any attempt yet")
    ap.add_argument("--dry-run", action="store_true", help="print the prompts, do not call the API")
    ap.add_argument("--revise", help="extra instruction appended to the prompt for a new attempt")
    ap.add_argument("--max", type=int, default=3, help="maximum number of generations in this run (default 3)")
    ap.add_argument("--min-interval", type=float, default=62.0, help="seconds between requests")
    ap.add_argument("--auth", choices=("auto", "token", "key"), default="auto")
    ap.add_argument("--probe", help="generate one free-form calibration image from this prompt")
    ap.add_argument("--size", type=parse_size, default=(1024, 1024))
    ap.add_argument("--transparent", action="store_true")
    ap.add_argument("--name", default="probe")
    args = ap.parse_args()

    try:
        if args.probe:
            headers = auth_headers(args.auth)
            png, meta = request_image(args.probe, *args.size, args.transparent, headers, args.min_interval)
            folder = STAGING / "_probes"
            target = save_attempt(folder, next_attempt(folder), png, {
                "name": args.name, "prompt": args.probe, "size": list(args.size), "transparent": args.transparent,
                "createdAt": datetime.now(timezone.utc).isoformat(), "sha256": hashlib.sha256(png).hexdigest(), **meta})
            print(f"wrote {target.relative_to(ROOT)} ({len(png) // 1024} KB, {meta['elapsedSeconds']}s)")
            return 0

        manifest = load_manifest()
        assets = select_assets(manifest, args)
        if args.list:
            for a in assets:
                folder = STAGING / a["id"]
                n = len(list(folder.glob("a*.png")))
                print(f"{a['id']:28} {a['size'][0]}x{a['size'][1]:<5} {a.get('group', ''):12} attempts={n}")
            return 0
        if not assets:
            print("nothing to generate")
            return 0
        if args.dry_run:
            for a in assets:
                prompt = build_prompt(manifest, a, args.revise)
                print(f"--- {a['id']} ({len(prompt.split())} words)\n{prompt}\n")
            return 0

        headers = auth_headers(args.auth)
        done = 0
        for a in assets:
            if done >= args.max:
                print(f"stopped after --max {args.max}; rerun to continue")
                break
            prompt = build_prompt(manifest, a, args.revise)
            folder = STAGING / a["id"]
            number = next_attempt(folder)
            print(f"[{a['id']}] attempt {number} ...", flush=True)
            width, height = a["size"]
            try:
                png, meta = request_image(prompt, width, height, bool(a.get("transparent")), headers, args.min_interval)
            except GenerationError as exc:
                print(f"  FAILED: {exc}", flush=True)
                if "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                    return 2
                continue
            target = save_attempt(folder, number, png, {
                "id": a["id"], "attempt": number, "prompt": prompt, "revision": args.revise, "size": [width, height],
                "transparent": bool(a.get("transparent")), "model": "MAI-Image-2.7",
                "createdAt": datetime.now(timezone.utc).isoformat(), "sha256": hashlib.sha256(png).hexdigest(), **meta})
            print(f"  wrote {target.relative_to(ROOT)} ({len(png) // 1024} KB, {meta['elapsedSeconds']}s)", flush=True)
            done += 1
        return 0
    except GenerationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())

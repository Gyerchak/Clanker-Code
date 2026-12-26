"""Offline diagnostic for a local StyleLab gallery. Requires Pillow and NumPy.

Run with LAB_DIR STYLES_DIR NEW_OUTPUT_DIR. Optional --clips takes a private
JSON object mapping style slugs to local silent video paths. --guides points
to a matching atelier.mjs output directory for those clips. Never executes
catalog scripts. The only portable result is calibrate.json. All comparisons
are by style, across different subjects. They do not measure identity,
motion or artistic quality. A held-out still may share its source with a fit
still. Thresholds are editing heuristics fixed before measuring the gallery.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess

import numpy as np
from PIL import Image

SIZE = (144, 96)
KEYS = ["value", "contrast", "chroma", "warmth", "edge", "texture", "quiet", "center", "border"]
CONTROLS = ["midtones", "contrast", "saturation", "detail"]
# Typical departures for each statistic, used to put the terms on similar scales.
SCALE = np.array([.18, .24, .12, .13, .13, .024, .20, .14, .14])
WEIGHT = np.array([2, 1.5, 1.5, .7, 1, 1, 1, .6, .6])
CAUTION = re.compile(r"\b(technique study|related|edition|inspired|proxy|alternative|unverified|unconfirmed|substitute)\b", re.I)


def catalog(root):
    source = (root / "catalog.js").read_text()
    match = re.fullmatch(r"\s*const\s+data\s*=\s*(\[.*\])\s*;?\s*", source, re.S)
    if not match:
        raise ValueError("Expected a JSON array assigned to const data")
    rows = json.loads(match[1])
    index = {x["slug"]: x for x in rows}
    if len(index) != len(rows):
        raise ValueError("Duplicate style slug")
    return index


def normalized(image):
    if min(image.size) < 48:
        return
    image = image.convert("RGB")
    # Remove symmetric encoded black bars. Leave isolated dark areas intact.
    luma = np.asarray(image.convert("L"))
    crop = []
    for rows in (luma.T, luma):
        flat = (rows.max(axis=1) < 16) & (rows.mean(axis=1) < 6)
        count = int(np.argmax(~(flat & flat[::-1])))
        crop.append(count if 2 <= count < len(rows) * .32 else 0)
    x, y = crop
    image = image.crop((x, y, image.width-x, image.height-y))
    rgb = np.asarray(image.resize(SIZE, Image.Resampling.BOX), dtype=np.float32) / 255
    gray = luminance(rgb)
    # Reject blank plates and simple rows of uniform color swatches.
    if gray.std() < .018 or min(np.mean(abs(np.diff(gray, axis=i)) > .015) for i in (0, 1)) < .012:
        return
    return rgb


def luminance(rgb):
    return rgb @ np.array([.2126, .7152, .0722], dtype=np.float32)


def highpass(y):
    pad = np.pad(y, 1, mode="edge")
    return y - .25*(pad[1:-1,:-2] + pad[1:-1,2:] + pad[:-2,1:-1] + pad[2:,1:-1])


def measure(rgb):
    y = luminance(rgb)
    # Contrast = 90th minus 10th percentile. Chroma is absolute RGB range
    # (black pixels have little weight). Warmth uses signed red minus blue.
    contrast = np.diff(np.percentile(y, [10, 90]))[0]
    gx = np.diff(y, axis=1, append=y[:, -1:])
    gy = np.diff(y, axis=0, append=y[-1:])
    edges = np.hypot(gx, gy)
    # Quiet area is a low-variance tile fraction, only a proxy for empty space.
    quiet = (y.reshape(12, 8, 18, 8).std(axis=(1,3)) < .04).mean()
    total = max(1e-6, edges.sum())
    center = edges[24:72,36:108].sum()/total
    border = 1 - edges[12:84,18:126].sum()/total
    return np.array([y.mean(), contrast, np.ptp(rgb, axis=2).mean(),
                     (rgb[:,:,0]-rgb[:,:,2]).mean(), (edges > .085).mean(),
                     abs(highpass(y)).mean(), quiet, center, border], dtype=float)


def propose(source, target):
    delta = target - source
    # Corrections operate on the original scene. Never substitute hues,
    # transfer a palette, reframe the subject or import reference pixels.
    return np.round(np.clip([.55*delta[0], .65*delta[1], 1.2*delta[2], 6*delta[5]],
                            [-.065,-.14,-.16,-.18], [.065,.14,.16,.18]), 4)


def adjusted(rgb, controls):
    lift, contrast, saturation, detail = controls.astype(np.float32)
    y = luminance(rgb)
    # Roll off exposure/contrast at black and white. Test actual adjusted
    # pixels in memory, including clipping. Never write modified image files.
    toned = y + 4*y*(1-y)*(lift + contrast*(y-.5)) + detail*highpass(y)
    return np.clip(toned[:,:,None] + (rgb-y[:,:,None])*(1+saturation), 0, 1)


def distance(values, target):
    return float(np.average(np.abs(values-target)/SCALE, weights=WEIGHT))


def add(frames, rgb, issues, avoid=()):
    if rgb is None:
        issues["flat-or-small"] += 1
    elif any(np.mean(abs(rgb-other)) < .025 for other in [*frames, *avoid]):
        issues["near-duplicate"] += 1
    else:
        frames.append(rgb)


def pictures(root, row, issues):
    refs, studies = [], []
    key = row["key"]
    if not re.fullmatch(r"[0-9]+", key):
        raise ValueError("Invalid study number")
    for path in row.get("refs", []):
        if not re.fullmatch("reference/" + key + r"-\d+\.jpg", path):
            raise ValueError("Reference number mismatch")
        try:
            with Image.open(root / path) as image:
                add(refs, normalized(image), issues)
        except OSError:
            issues["missing-reference-file"] += 1
    # Supplement sparse gallery evidence only with clips cited for this
    # entry. These are additional frames, not independent source works.
    if len(refs) < 2:
        for path in row.get("clips", []):
            if not re.fullmatch(r"clips/[\w.-]+\.mp4", path):
                raise ValueError("Invalid clip name")
            for frame in video_frames(root / path, issues):
                add(refs, frame, issues)
    # Reserve the pose study for testing instead of relying on gallery order.
    versions = sorted(row["versions"], key=lambda v: (v["kind"] == "Pose study", v["code"]))
    for version in versions:
        code = version["code"]
        if not re.fullmatch(key + r"(?:-(?:proof|[a-z]))?", code):
            raise ValueError("Study number mismatch")
        base = root / "studies" / code
        try:
            path = base.with_suffix(".png")
            if base.with_suffix(".json").exists():
                meta = json.loads(base.with_suffix(".json").read_text())
            else:
                # Some retakes have separate graph and completion sidecars.
                graph = json.loads(base.with_suffix(".png.json").read_text())
                done = json.loads(base.with_suffix(".png.complete.json").read_text())
                meta = {"prompt":graph["description"]["inputs"]["text"], "sha256":done["outputSha256"]}
            if (not version.get("prompt") or version["prompt"] != meta.get("prompt") or
                    meta.get("sha256") != hashlib.sha256(path.read_bytes()).hexdigest()):
                issues["study-provenance"] += 1
                continue
            with Image.open(path) as image:
                add(studies, normalized(image), issues, refs)
        except (OSError, ValueError, KeyError):
            issues["missing-study-file"] += 1
    return refs, studies


def video_frames(path, issues):
    path = Path(path).resolve(strict=True)
    # Four separated moments from the one source. No audio or file output.
    duration = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
        "format=duration", "-of", "csv=p=0", str(path)], timeout=15))
    refs = []
    for phase in (.18, .38, .62, .82):
        raw = subprocess.check_output(["ffmpeg", "-v", "error", "-nostdin", "-ss", str(duration*phase),
            "-i", str(path), "-frames:v", "1", "-an", "-vf", "scale=432:288", "-pix_fmt", "rgb24",
            "-f", "rawvideo", "-"], timeout=25)
        if len(raw) == 432*288*3:
            add(refs, normalized(Image.frombytes("RGB", (432,288), raw)), issues)
        else:
            issues["missing-video-frame"] += 1
    return refs


def guide_studies(root, slug, refs, issues):
    subjects = json.loads((root / "report.json").read_text())["subjects"]
    row = next(item for item in subjects if item["slug"] == slug)
    studies = []
    for i, exposure in enumerate(row["exposures"]):
        if exposure["image"] != f"{slug}/{i}.png":
            raise ValueError("Guide slug mismatch")
        with Image.open(root / exposure["image"]) as image:
            add(studies, normalized(image), issues, refs)
    return studies


def compare(refs, studies, caution):
    held = int(len(refs) > 1 and len(studies) > 1)
    status = ("no-reference" if not refs else "reference-only" if len(studies) < 2 else
              "held-out" if held else "single-reference")
    record = [status, int(caution), len(studies), len(refs), held]
    if not refs:
        return record, {}
    targets = [measure(pic) for pic in refs]
    target = np.median(targets[:-1] if held else targets, axis=0)
    record.append(target.round(4).tolist())
    if len(studies) < 2:
        return record, {}
    measured = [measure(pic) for pic in studies]
    fit = np.median(measured[:-1], axis=0)
    controls = propose(fit, target)
    changed = [measure(adjusted(pic, controls)) for pic in studies]
    checks = []
    for i, (src, dst) in enumerate(zip(measured, changed)):
        ref = targets[-1] if i == len(studies)-1 else target
        checks.append([round(distance(arr, ref), 5) for arr in (src, dst)])
    before, after = checks[-1]
    # One fixed proposal per style. Keep failures in the report. Do not retry
    # using the test frame. Publishing a cue is gated by this same diagnostic.
    accepted = bool(after < .98*before and sum(b for _, b in checks[:-1]) < sum(a for a, _ in checks[:-1]))
    record += [controls.tolist(), before, after, int(accepted)]
    return record, {"checks":checks, "fitStudy":fit.round(4).tolist(),
                    "testTarget":targets[-1].round(4).tolist(),
                    "testStudy":measured[-1].round(4).tolist(),
                    "after":changed[-1].round(4).tolist()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("gallery", "styles", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--clips", type=Path)
    parser.add_argument("--guides", type=Path)
    parser.add_argument("--only", nargs="+", help="Smoke test selected slugs")
    args = parser.parse_args()
    args.output.mkdir(mode=0o700, parents=True, exist_ok=False)
    gallery = catalog(args.gallery)
    clips = json.loads(args.clips.read_text()) if args.clips else {}
    names = {re.sub(r"^\d+-", "", p.stem) for p in args.styles.glob("*.md")}
    if not names or not set(clips) <= names or not set(args.only or []) <= names:
        raise ValueError("Check the selected style slugs and inventory")
    records, report = {}, {}
    skipped = Counter()
    for slug in sorted(args.only or names):
        issues = Counter()
        if slug in gallery:
            row = gallery[slug]
            refs, studies = pictures(args.gallery, row, issues)
            caution = any(CAUTION.search(s["note"]) for s in row.get("sources", []))
        elif slug in clips:
            refs = video_frames(clips[slug], issues)
            studies = guide_studies(args.guides, slug, refs, issues) if args.guides else []
            caution = True
        else:
            records[slug] = ["no-catalog", 0, 0, 0, 0]
            continue
        records[slug], detail = compare(refs, studies, caution)
        if slug in clips and records[slug][0] == "held-out":
            records[slug][0] = "vector-guide"
        report[slug] = {"issues":issues, **detail}
        skipped.update(issues)
    rows = list(records.values())
    summary = {"total":len(records), "studies":sum(row[2] for row in rows), "references":sum(row[3] for row in rows),
               "status":Counter(row[0] for row in rows), "cautions":sum(row[1] for row in rows), "issues":skipped}
    for status in ("held-out", "single-reference", "vector-guide"):
        subset = [r for r in rows if r[0] == status]
        if subset:
            summary[status] = {"before":round(float(np.mean([r[7] for r in subset])), 5),
                "after":round(float(np.mean([r[8] for r in subset])), 5),
                "improved":sum(r[8]<r[7] for r in subset), "accepted":sum(r[9] for r in subset)}
    missing = {slug:row[0] for slug,row in records.items() if not row[3]}
    for file, obj in (("coverage", summary), ("missing", missing), ("checks", report)):
        (args.output / (file+".json")).write_text(json.dumps(obj, indent=2)+"\n")
    portable = {"version":1, "metrics":KEYS, "controls":CONTROLS, "rows":records}
    (args.output / "calibrate.json").write_text(json.dumps(portable, separators=(",",":"))+"\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

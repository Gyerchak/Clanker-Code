"""Measure local stills or sampled video frames against bundled style statistics."""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import time

sys.dont_write_bytecode = True
from calibrate import KEYS, SCALE, WEIGHT, Image, distance, measure, normalized, np

HERE = Path(__file__).resolve().parent
LOCAL = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,avi,mpegts,mpeg,flv,ogg"]
# Actions for a measurement below or above its reference value.
ACTIONS = {
    "value": ("Lift the midtones without clipping highlights.", "Lower the midtones and preserve shadow separation."),
    "contrast": ("Separate the main lit and shaded planes.", "Bring the large shadow and light masses closer in value."),
    "chroma": ("Deepen the existing local colors.", "Mute supporting colors before touching accents."),
    "warmth": ("Test a warmer rim on the lit plane.", "Cool the supporting shadows and preserve skin tones."),
    "edge": ("Sharpen the focal silhouette against its background.", "Simplify competing outlines behind the subject."),
    "texture": ("Break up one focal surface with fine material marks.", "Merge distant marks into broad planes."),
    "quiet": ("Open a low-detail area behind the focal shape.", "Add supporting detail to one broad empty plane."),
    "center": ("Bring a key contour into the central field.", "Move secondary edges away from the center."),
    "border": ("Extend a supporting shape into the margin.", "Quiet the outer margins by grouping small shapes."),
}


def command(args, deadline):
    left = deadline - time.monotonic()
    if left <= 0:
        raise ValueError("Sampling time limit reached. Try fewer frames.")
    result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, timeout=min(20, left))
    if result.returncode:
        raise ValueError("Could not decode a local video. Check the file format and video stream.")
    return result


def frames(path, count, deadline):
    if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}:
        with Image.open(path, formats=("JPEG", "PNG", "WEBP", "BMP", "TIFF")) as image:
            if image.width*image.height > 32_000_000:
                raise ValueError("Still exceeds 32 megapixels")
            if getattr(image, "is_animated", False):
                raise ValueError("Provide a still or a video for animated images.")
            yield None, normalized(image)
        return
    probe = command(["ffprobe", "-v", "error", *LOCAL, "-select_streams", "v:0", "-show_entries",
        "stream=width,height,start_time,duration:format=duration", "-of", "json", str(path)], deadline)
    info = json.loads(probe.stdout)
    if not info.get("streams"):
        raise ValueError("No video stream")
    stream = info["streams"][0]
    duration = float(stream.get("duration") or info.get("format", {}).get("duration") or 0)
    start = float(stream.get("start_time") or 0)
    if not 0 < duration <= 86400 or not math.isfinite(start) or stream["width"]*stream["height"] > 36_000_000:
        raise ValueError("Need a video up to 24 hours and 36 megapixels per frame with a known duration")
    for index in range(count):
        seek = (index+.5)*duration/count
        result = command(["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "info", *LOCAL,
            "-copyts", "-ss", str(seek), "-threads", "2", "-i", str(path), "-map", "0:v:0",
            "-an", "-sn", "-dn", "-frames:v", "1", "-vf", "scale=432:288,showinfo",
            "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], deadline)
        pts = re.search(rb"\bn:\s*0\s+pts:\s*-?\d+\s+pts_time:([\d.eE+-]+)", result.stderr)
        if not pts or len(result.stdout) != 432*288*3:
            yield round(seek, 3), None
            continue
        stamp = round(float(pts[1])-start, 3)
        yield stamp, normalized(Image.frombytes("RGB", (432,288), result.stdout))


def metrics(row):
    return dict(zip(KEYS, row.round(5).tolist()))


def diagnose(path, count, target, deadline):
    samples, raw, skipped = [], [], []
    for stamp, rgb in frames(path, count, deadline):
        if rgb is None:
            skipped.append(stamp)
            continue
        values = measure(rgb)
        raw.append(values)
        sample = {"seconds":stamp, "metrics":metrics(values)}
        if target is not None:
            sample["distance"] = round(distance(values, target), 5)
        samples.append(sample)
    take = {"file":path.name, "samples":samples, "skipped":skipped, "differences":[]}
    if not raw:
        take["warning"] = "No usable sample. Inspect the crop and retry with visible subject detail."
        return take
    median = np.median(raw, axis=0)
    take["median"] = metrics(median)
    if target is None:
        return take
    take["distance"] = round(distance(median, target), 5)
    delta = median - target
    for i in np.argsort(-abs(delta)*WEIGHT/SCALE)[:3]:
        if abs(delta[i]) < .1*SCALE[i]:
            continue
        key = KEYS[i]
        # Inspect the largest departure in the same direction as the median.
        at = np.argmax((np.asarray(raw)[:,i] - target[i])*np.sign(delta[i]))
        take["differences"].append({"metric":key, "delta":round(float(delta[i]),5),
            "inspectSeconds":samples[at]["seconds"], "action":ACTIONS[key][int(delta[i] > 0)]})
    return take


def cue(slug):
    for path in (HERE.parent.parent / "agents/10-creative-style").glob("*-"+slug+".md"):
        if re.sub(r"^\d+-", "", path.stem) != slug:
            continue
        text = path.read_text(encoding="utf-8")
        for field in ("Reference cue", "Direction test", "Correction", "Frame design"):
            line = re.search(r"^\*\*" + field + r"\.\*\* (.+)$", text, re.M)
            if line:
                return line[1][:300]
    return "Check the silhouette, subject separation and contact points at delivery size."


def timestamp(seconds):
    if seconds is None:
        return "still"
    minutes, rest = divmod(seconds, 60)
    return f"{int(minutes):02d}:{rest:06.3f}"


def markdown(report):
    lines = ["# Frame diagnosis · " + report["style"], "", report["evidence"], report["limits"],
             "", "Visual check — " + report["cue"]]
    for i, take in enumerate(report["takes"], 1):
        name = re.sub(r"[^\w. -]", "_", take["file"])
        lines += ["", f"## Take {i} · {name}", ""]
        if take.get("warning"):
            lines.append(take["warning"])
            continue
        lines.append("Sampled " + ", ".join(timestamp(s["seconds"]) for s in take["samples"]) + ".")
        if take["skipped"]:
            lines.append(f"Skipped {len(take['skipped'])} flat, small or unavailable frames.")
        if "distance" not in take:
            lines.append("No numerical comparison. Use the visual check above.")
            continue
        lines += [f"Weighted distance of median measurements {take['distance']:.3f}.",
                  "Each inspection time marks the largest sampled departure in the indicated direction.", ""]
        for gap in take["differences"]:
            key = gap["metric"]
            lines.append(f"- {key.capitalize()} {take['median'][key]:.3f} vs reference {report['targets'][key]:.3f}. "
                         f"Inspect {timestamp(gap['inspectSeconds'])}. {gap['action']}")
        if not take["differences"]:
            lines.append("No large numerical gap. Inspect the subject and staging directly.")
    return "\n".join(lines)+"\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--style", required=True, help="Bundled style slug")
    parser.add_argument("--candidate", action="append", type=Path, required=True)
    parser.add_argument("--samples", type=int, default=12)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists() or args.out.is_symlink():
        parser.error("Choose a new output directory")
    if len(args.candidate) > 8 or not 1 <= args.samples <= 24:
        parser.error("Use up to eight takes and 1–24 samples each")
    table = json.loads((HERE / "calibrate.json").read_text(encoding="utf-8"))
    row = table["rows"].get(args.style)
    if not row or table["metrics"] != KEYS or table["version"] != 1:
        parser.error("Unknown style or incompatible calibration data")
    status, caution, _, refs, held = row[:5]
    target = np.array(row[5]) if refs else None
    evidence = {
        "no-reference":"No usable reference. Review the written direction.",
        "no-catalog":"No calibrated reference for this style. Review the written direction.",
        "single-reference":"Limited evidence from one reference frame. Its subject and lighting can dominate.",
        "held-out":"Reference statistics reserve one frame for the original calibration check. Frames may share a source.",
        "vector-guide":"Limited evidence from one video and flat guide drawings. Surface finish needs direct review.",
        "reference-only":"Reference frames only. No paired study check.",
    }[status]
    if caution and status != "vector-guide":
        evidence += " The source may illustrate a related technique only."
    limits = ("Lower distance indicates closer image statistics only. Framing, lighting and subject affect these values. "
              "Review contact, motion and style by eye. Samples can miss short events.")
    report = {"style":args.style, "status":status, "evidence":evidence, "limits":limits, "cue":cue(args.style),
              "targetFrames":refs-held, "targets":metrics(target) if refs else None, "takes":[]}
    deadline = time.monotonic()+120
    try:
        for path in args.candidate:
            if not path.is_file():
                raise ValueError("Each candidate must be a local file")
            report["takes"].append(diagnose(path.resolve(), args.samples, target, deadline))
        args.out.mkdir(mode=0o700, parents=True, exist_ok=False)
        for name, body in (("diagnosis.md", markdown(report)), ("diagnosis.json", json.dumps(report,indent=2,allow_nan=False)+"\n")):
            with (args.out / name).open("x", encoding="utf-8") as file:
                file.write(body)
    except (OSError, ValueError, subprocess.TimeoutExpired, Image.DecompressionBombError) as error:
        parser.error(str(error))
    print(args.out / "diagnosis.md")


if __name__ == "__main__":
    main()

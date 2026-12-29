"""Small offline adapter for JuneYaooo/rea-video. Run with the tool venv's Python -I."""
from argparse import Namespace
from contextlib import ExitStack, redirect_stdout
from functools import partial
from importlib.util import find_spec
from io import StringIO
import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch


DEFAULTS = dict(minShotSeconds=0.35, cutThreshold=0.30, dissolve=True,
                lang="en", packaging=True, ocr=False, ocrLang="zh",
                asr=False, asrLang="auto", speakers=False, stems=False,
                tiles=False, tileEvery=0.5, tileGrid=False, tileMax=48, moments=False,
                engine="minimax-h3", previewTimes=[])
CHOICES = {"lang": ("en", "zh"), "ocrLang": ("zh", "en", "ja", "ko"),
           "asrLang": ("auto", "bn", "es")}
LIMITS = {"minShotSeconds": (0.1, 10), "cutThreshold": (0.05, 1),
          "tileEvery": (0.25, 60), "tileMax": (1, 48)}


def planning_engines():
    # Apply the pinned CLI's video-generator filter to bundled profiles only.
    from rea_video.plan import CAP
    import yaml

    profiles = yaml.safe_load((CAP / "models" / "video.yaml").read_text(encoding="utf-8"))
    return {p["id"] for p in profiles["models"] if p["category"] == "video"
            and p["status"] not in ("shutdown", "deprecated")
            and {"video.t2v", "video.i2v_first_frame"}.intersection(p["primitives"])}


def settings(raw):
    if len(raw) > 4096:
        raise ValueError("REA-Media settings are too large.")
    values = json.loads(raw)
    if not isinstance(values, dict) or values.keys() - DEFAULTS.keys():
        raise ValueError("Expected a JSON object with known REA-Media settings.")
    for key, value in values.items():
        if key in LIMITS:
            low, high = LIMITS[key]
            numeric = type(value) is int or (type(value) is float and key != "tileMax")
            valid = numeric and low <= value <= high
        elif key in CHOICES:
            valid = value in CHOICES[key]
        elif key == "engine":
            valid = isinstance(value, str) and value in planning_engines()
        elif key == "previewTimes":
            valid = (isinstance(value, list) and len(value) <= 12
                     and all(type(t) in (int, float) and 0 <= t < 1800 for t in value))
        else:
            valid = type(value) is bool
        if not valid:
            raise ValueError(f"Invalid REA-Media setting {key}.")
    return Namespace(**(DEFAULTS | values))


def offline(event, args):
    # The upstream detector attempts an optional YuNet download on a
    # cache miss. Its own offline path uses OpenCV's bundled Haar detector.
    if event in {"urllib.Request", "socket.connect", "socket.getaddrinfo"}:
        raise OSError("Network access disabled during local inspection")


def no_download(*args, **kwargs):
    raise OSError("Model downloads disabled during local inspection")


def runtime():
    os.environ.pop("REA_VIDEO_HOME", None)
    import rea_video
    # The pinned modules import fetch by value. Disable it before loading them.
    from rea_video import util
    util.fetch = no_download
    from rea_video.pipeline import decompose
    from rea_video.shots import build_track, detect_shots
    import videomd

    if rea_video.SCHEMA != "rea_video.breakdown.v1" or rea_video.__version__ != "0.1.0":
        raise ValueError("Use the supported JuneYaooo/rea-video revision listed in /setup-tools.")
    for name in ("ffmpeg", "ffprobe"):
        if not shutil.which(name):
            raise ValueError(f"{name} is missing from PATH.")
    return rea_video.__version__


def timing(row):
    # Return measured times, avoiding arbitrary text from tags and captions.
    item = {key: row[key] for key in ("index", "start", "end", "transition_in")}
    if row.get("beats"):
        item["beats"] = row["beats"][:8]
    if row.get("base"):
        item["estimate"] = row["base"]["label"]
        item["confidence"] = row["base"].get("confidence")
    return item


def features():
    # Status is a dependency check only. No weights are read here.
    sherpa = find_spec("sherpa_onnx") is not None
    return dict(ocr=any(find_spec(mod) is not None for mod in ("rapidocr", "rapidocr_onnxruntime")),
                asr=sherpa, speakers=sherpa, stems=find_spec("onnxruntime") is not None)


def model_status():
    # Report presence only. Read neither model data nor user configuration.
    inventory = json.loads(Path(__file__).with_name("models.json").read_text(encoding="utf-8"))
    root = Path(os.environ.get("CLANKER_MEDIA_MODELS", ""))
    def present(name):
        path = root / name
        return (root.is_absolute() and path.is_relative_to(root) and ".." not in path.parts
                and path.resolve() == path and path.is_file() and path.stat().st_size > 0)

    available = {}
    for model in inventory["models"]:
        try:
            available[model["id"]] = all(present(f["target"]) for f in model["files"])
        except (OSError, RuntimeError):
            available[model["id"]] = False
    return {feature: all(available[key] for key in required)
            for feature, required in inventory["features"].items()}


def check_models(opts, info, warnings):
    # Trust only the launcher-provided cache. The request cannot name paths.
    cache = Path(os.environ.get("CLANKER_MEDIA_MODELS", ""))
    os.environ.pop("REA_OCR_REC_MODEL", None)
    os.environ.pop("REA_VIDEO_MODELS", None)
    if cache.is_absolute() and cache.is_dir() and cache.resolve() == cache:
        os.environ["REA_VIDEO_MODELS"] = str(cache)
    os.environ["REA_ASR_LANG"] = opts.asrLang
    os.environ["REA_OCR_LANG"] = opts.ocrLang
    models = model_status()
    for key, installed in features().items():
        if not getattr(opts, key):
            continue
        reason = None
        if key != "ocr" and not info.has_audio:
            reason = "no audio stream"
        elif key == "stems" and info.duration > 300:
            reason = "WAV export is limited to five minutes"
        elif not installed:
            package = {"ocr": "RapidOCR", "asr": "sherpa-onnx", "speakers": "sherpa-onnx",
                       "stems": "onnxruntime"}[key]
            reason = f"{package} unavailable"
        elif not models.get(key + "." + getattr(opts, key + "Lang") if key in ("ocr", "asr") else key):
            reason = "local model files are missing or linked"
        else:
            try:
                if key == "ocr":
                    from rea_video import overlay
                    if opts.ocrLang != "zh":
                        name, _, digest = overlay._REC_MODELS[opts.ocrLang]
                        model = cache / name
                        if not model.is_file() or overlay._sha256(model) != digest:
                            reason = f"missing or invalid {opts.ocrLang} recognizer {name}"
                    if not reason and overlay.get_ocr() is None:
                        reason = f"no usable local {opts.ocrLang} recognizer"
                elif key == "asr":
                    from rea_video import speech
                    loaders = {"auto": speech.ensure_models, "bn": speech.ensure_bn_models,
                               "es": speech.ensure_es_models}
                    loaders[opts.asrLang]()
                elif key == "speakers":
                    from rea_video import speakers
                    speakers.ensure_models()
                elif key == "stems":
                    from rea_video import stems
                    stems.ensure_model()
            except Exception:
                reason = "required local models are missing or unreadable"
        if reason:
            warnings.append(f"Skipped {key}: {reason}.")
            setattr(opts, key, False)
    return models


def write_tiles(source, info, opts):
    from PIL import Image
    from rea_video.cli import cmd_tiles

    # cmd_tiles prints JSON and writes one labelled JPEG per row. Keep stdout
    # for the adapter response and combine the rows into one bounded sheet.
    if max(info.width, info.height) > 4 * min(info.width, info.height):
        raise ValueError("Tile sheets support aspect ratios between 1:4 and 4:1.")
    with TemporaryDirectory(dir=".") as tmp:
        args = Namespace(video=source, start=0, end=info.duration, every=opts.tileEvery,
                         cols=6, cell=320, max=opts.tileMax, grid=opts.tileGrid,
                         focus=None, out=str(Path(tmp) / "tiles.jpg"))
        with redirect_stdout(StringIO()):
            cmd_tiles(args)
        rows = sorted(Path(tmp).glob("tiles*.jpg"))
        if not rows or len(rows) > 8:
            raise ValueError("Could not produce the requested frame tiles.")
        sizes = []
        for path in rows:
            with Image.open(path) as row:
                sizes.append(row.size)
        width, height = max(w for w, h in sizes), sum(h for w, h in sizes)
        if width * height > 20_000_000:
            raise ValueError("Tile sheet exceeds the size limit.")
        sheet = Image.new("RGB", (width, height), (20, 20, 20))
        y = 0
        for path in rows:
            with Image.open(path) as row:
                sheet.paste(row, (0, y))
                y += row.height
        sheet.save("report/tiles.jpg", quality=88)


def write_previews(source, info, times, warnings):
    from rea_video.media import extract_frame

    width, height = info.display_size
    if min(width, height) < 2 or max(width, height) > 20 * min(width, height):
        warnings.append("Skipped previews: unsupported frame dimensions.")
        return
    target_width = min(width, round(960 * width / max(width, height)))
    folder = Path("report/previews")
    for index, seconds in enumerate(times, 1):
        if seconds >= info.duration:
            warnings.append(f"Skipped preview {index}: outside the clip.")
            continue
        try:
            # Only publish complete frames, named by requested seek time.
            with TemporaryDirectory(dir=".") as tmp:
                frame = extract_frame(source, seconds, Path(tmp) / "preview.jpg", width=target_width)
                if not 0 < frame.stat().st_size <= 4 * 1024 * 1024:
                    warnings.append(f"Skipped preview {index}: unexpected frame size.")
                    continue
                folder.mkdir(exist_ok=True)
                frame.replace(folder / f"{index:02d}-{round(seconds * 1000)}ms.jpg")
        except Exception:
            warnings.append(f"Skipped preview {index}: frame export failed.")


def inspect(mode, source, opts):
    from rea_video.media import video_info
    from rea_video.shots import build_track, detect_shots

    info = video_info(source)
    result = dict(width=info.width, height=info.height, fps=round(info.fps, 3),
                  seconds=round(info.duration, 3), audio=info.has_audio, codec=info.vcodec)
    if mode == "probe":
        return result
    if not (0 < info.duration <= 1800 and 0 < info.fps <= 240 and
            0 < info.width * info.height <= 4096 * 2304 and
            max(info.nb_frames, info.duration * info.fps) <= 108000):
        raise ValueError("Choose a clip up to 30 minutes, 108,000 frames and 4K with a known duration.")
    detector = partial(detect_shots, min_shot_s=opts.minShotSeconds,
                       cut_threshold=opts.cutThreshold, dissolve=opts.dissolve)
    if mode == "timing":
        shots = [shot.to_dict() for shot in detector(build_track(source, info))]
    elif mode == "breakdown":
        from rea_video import pipeline
        warnings = []
        models = check_models(opts, info, warnings)
        # decompose binds its own detector and provides no tuning arguments.
        # This isolated process serves one clip. Restore the binding on exit.
        with ExitStack() as overrides:
            overrides.enter_context(patch.object(pipeline, "detect_shots", detector))
            # The pinned vocal separator also tries the optional effects model.
            # Do not let that second pass read a linked or absent model.
            if opts.stems and not models["effects"]:
                from rea_video import effects
                overrides.enter_context(patch.object(effects, "extract_effects", lambda *_: {"ok": False}))
                warnings.append("Skipped effects track. Local model files are missing or linked.")
            data = pipeline.decompose(
                source, "report", lang=opts.lang, use_vlm=False, whole_vlm=False,
                engine=opts.engine if opts.engine != DEFAULTS["engine"] else None,
                stems=opts.stems, asr=opts.asr, speakers=opts.speakers, ocr=opts.ocr,
                packaging=opts.packaging, memory=False, survey=False, moments=opts.moments)
        for key, name in (("asr", "speech"), ("speakers", "speakers"), ("stems", "stems")):
            if getattr(opts, key) and not (data.get(name) or {}).get("ok"):
                warnings.append(f"No {key} result. Check audio suitability and cached models.")
        if opts.moments and not data.get("moments"):
            warnings.append("Local moment measurements unavailable.")
        shots = data["shots"]
        for name in ("VIDEO.md", "report.html", "video/timeline.md", "storyboard.jpg"):
            if not (Path("report") / name).is_file():
                raise ValueError(f"Missing report output {name}.")
        if opts.tiles:
            try:
                write_tiles(source, info, opts)
            except (Exception, SystemExit) as exc:
                warnings.append(f"Skipped frame sheet ({type(exc).__name__}). Check clip dimensions and decoding.")
        if opts.previewTimes:
            write_previews(source, info, opts.previewTimes, warnings)
        if warnings:
            result["warnings"] = warnings
    else:
        raise ValueError("Unknown REA-Media analysis.")
    result.update(shots=len(shots), timeline=[timing(row) for row in shots[:100]])
    return result


if __name__ == "__main__":
    os.umask(0o077)
    sys.addaudithook(offline)
    try:
        version = runtime()
        mode = sys.argv[1]
        opts = settings(sys.argv[3] if len(sys.argv) > 3 else "{}")
        data = dict(features=features(), models=model_status()) if mode == "status" else inspect(mode, sys.argv[2], opts)
        print(json.dumps(dict(version=version, **data), allow_nan=False))
    except Exception as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)

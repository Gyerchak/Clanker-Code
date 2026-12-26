"""Small offline adapter for JuneYaooo/rea-video. Run with the tool venv's Python -I."""
import json
import os
from pathlib import Path
import shutil
import sys


def offline(event, args):
    # The upstream detector attempts an optional YuNet download on a
    # cache miss. Its own offline path uses OpenCV's bundled Haar detector.
    if event in {"urllib.Request", "socket.connect", "socket.getaddrinfo"}:
        raise OSError("Network access disabled during local inspection")


def runtime():
    import rea_video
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


def inspect(mode, source):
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
    if mode == "timing":
        shots = [shot.to_dict() for shot in detect_shots(build_track(source, info))]
    elif mode == "breakdown":
        from rea_video.pipeline import decompose
        data = decompose(source, "report", lang="en", use_vlm=False, whole_vlm=False,
                         stems=False, asr=False, speakers=False, ocr=False, memory=False,
                         survey=False, moments=False)
        shots = data["shots"]
        for name in ("VIDEO.md", "report.html", "video/timeline.md", "storyboard.jpg"):
            if not (Path("report") / name).is_file():
                raise ValueError(f"Missing report output {name}.")
    else:
        raise ValueError("Unknown REA-Animation analysis.")
    result.update(shots=len(shots), timeline=[timing(row) for row in shots[:100]])
    return result


if __name__ == "__main__":
    os.umask(0o077)
    sys.addaudithook(offline)
    try:
        version = runtime()
        mode = sys.argv[1]
        data = {} if mode == "status" else inspect(mode, sys.argv[2])
        print(json.dumps(dict(version=version, **data), allow_nan=False))
    except Exception as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)

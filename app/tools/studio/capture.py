"""Estimate one performer in a continuous take. Keep raw confidence and timing."""
import json
from pathlib import Path
import subprocess
import sys

import mediapipe as mp
import numpy as np

job = json.loads(Path(sys.argv[-1]).read_text())
out, fps = Path(job["out"]), job["fps"]
filters = ["fps=" + str(fps)]
if job.get("crop"):
    filters.append("crop=" + job["crop"])
# A fixed square preserves camera proportions and avoids guessing phone rotation.
filters += ["scale=768:768:force_original_aspect_ratio=decrease", "pad=768:768:(ow-iw)/2:(oh-ih)/2"]
cmd = ["ffmpeg", "-v", "error", "-nostdin", "-ss", str(job["start"]), "-protocol_whitelist", "file",
       "-i", job["source"], "-t", str(job["seconds"]), "-vf", ",".join(filters),
       "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]
vision = mp.tasks.vision
options = vision.PoseLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path=job["model"]),
                                       running_mode=vision.RunningMode.VIDEO, num_poses=1)
frames, missing, uncertain = [], [], []
with vision.PoseLandmarker.create_from_options(options) as model, subprocess.Popen(cmd, stdout=subprocess.PIPE) as video:
    while data := video.stdout.read(768 * 768 * 3):
        pixels = np.frombuffer(data, np.uint8).reshape((768, 768, 3))
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=pixels)
        index = len(frames)
        result = model.detect_for_video(image, round(1000 * index / fps))
        frame = {"frame": index + 1, "time": job["start"] + index / fps}
        if result.pose_world_landmarks:
            pose = result.pose_world_landmarks[0]
            screen = result.pose_landmarks[0]
            frame["world"] = [[p.x, p.y, p.z, p.visibility] for p in pose]
            frame["center"] = [(screen[23].x + screen[24].x)/2, (screen[23].y + screen[24].y)/2]
            weak = [i for i in [11,12,13,14,15,16,23,24,25,26,27,28] if pose[i].visibility < .55]
            if weak:
                uncertain.append({"frame": index + 1, "joints": weak})
        else:
            missing.append(index + 1)
        frames.append(frame)
    if video.wait():
        raise RuntimeError("Could not decode the requested interval")
report = dict(fps=fps, frames=frames, missing=missing, uncertain=uncertain)
(out / "capture.json").write_text(json.dumps(report))
print(f"{len(frames)} frames • {len(missing)} missed • {len(uncertain)} uncertain")
if len(frames) - len(missing) < 2:
    raise ValueError("Need at least two tracked poses. Trim to a clear single take or crop around the actor.")

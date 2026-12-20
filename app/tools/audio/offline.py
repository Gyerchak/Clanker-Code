"""Load only pre-existing local Diffusers snapshots, with no download fallback."""
import os
from pathlib import Path
import subprocess
import sys

model, target, seconds, steps, seed = sys.argv[1:]
stable = model == "stable-audio"
repo = "stabilityai--stable-audio-open-1.0" if stable else "cvssp--audioldm2"
hub = Path(os.environ.get("HF_HOME", Path.home()/".cache/huggingface"))/"hub"
cache = Path(os.environ.get("HF_HUB_CACHE", hub))/("models--" + repo)
ref = cache/"refs/main"
if not ref.is_file():
    sys.exit(f"Missing local snapshot for {model}")
root = cache/"snapshots"/ref.read_text().strip()
components = ["projection_model", "vae", "text_encoder"]
components += ["transformer"] if stable else ["unet", "language_model", "text_encoder_2", "vocoder"]
for item in components:
    if not any(f.is_file() and f.stat().st_size for f in (root/item).glob("*.safetensors")):
        sys.exit(f"Missing local weights for {item}")
if not (root/"model_index.json").is_file():
    sys.exit("Missing model index")

def query(*args):
    try:
        return subprocess.check_output(["nvidia-smi", *args, "--format=csv,noheader,nounits"],
                                       timeout=8, text=True).strip()
    except (OSError, subprocess.SubprocessError):
        sys.exit("Unable to confirm GPU availability")

memory = query("--query-gpu=memory.free,utilization.gpu").splitlines()
if len(memory) != 1 or query("--query-compute-apps=pid"):
    sys.exit("Expected one GPU with no other compute tasks")
free, busy = map(int, memory[0].split(","))
if free < (10000 if stable else 7000) or busy > 15:
    sys.exit("GPU busy or insufficient free VRAM")

import torch
import soundfile
if stable:
    sys.path.append(str(Path.home()/"ai-tools/gpu-bench/pylib"))
    from diffusers import StableAudioPipeline as Pipeline
else:
    from diffusers import AudioLDM2Pipeline as Pipeline

if not torch.cuda.is_available():
    sys.exit("CUDA unavailable")
torch.manual_seed(int(seed))
pipe = Pipeline.from_pretrained(str(root), local_files_only=True, use_safetensors=True,
                                torch_dtype=torch.bfloat16).to("cuda")
options = {"audio_end_in_s" if stable else "audio_length_in_s": float(seconds)}
with torch.inference_mode():
    audio = pipe(os.environ.pop("AUDIO_PROMPT"), num_inference_steps=int(steps), **options).audios[0]
if hasattr(audio, "detach"):
    audio = audio.detach().float().cpu().numpy()
rate = pipe.vae.sampling_rate if stable else pipe.vocoder.config.sampling_rate
import numpy
peak = numpy.max(numpy.abs(audio))
if not numpy.isfinite(peak) or peak <= 0:
    sys.exit("Invalid or silent audio")
soundfile.write(target, audio.T / max(1, peak/.9), rate, subtype="PCM_24")

# Local person replacement

Place a cutout or moving performer into an existing photo or shot. Processing runs locally on CPU with Python 3, OpenCV, NumPy, FFmpeg with libx264, and ffprobe. No model downloads or network services are needed. Run the examples from this directory, or use the path to `replace.py` from another directory.

## Draw a placement and export a job

1. Open [picker.html](picker.html) directly in a modern browser. It works offline. Put the source, target and optional layers in one folder with distinct filenames.
2. Select the original scene and replacement. Inspect the start and end frames of videos. Drag a rectangle around the original person on the **start** frame, or enter exact pixel coordinates. Letterboxing is excluded. Select optional layers as needed. The picker shows input frames. The CLI produces the actual composite.
3. Enter the media directory for the commands. Use an absolute path or a path relative to the directory containing `studio.mjs`. Save `replacement.json` alongside the inputs, moving it from Downloads if necessary. Only filenames and settings are stored. No media is uploaded or copied.
4. From the directory containing `studio.mjs`, run the displayed preview command. Inspect `review.jpg` before running the full command. Use new output directory names when repeating a render.

For a folder named `shot` inside `tools/`, the commands from `tools/` are

```sh
node studio.mjs replace --job shot/replacement.json --out shot/preview --preview
node studio.mjs replace --job shot/replacement.json --out shot/render
```

You can also use `python3 replacement/replace.py` in place of `node studio.mjs replace`. A minimal version 1 job looks like this.

```json
{
  "version": 1,
  "target": "scene.mp4",
  "source": "performer.png",
  "box": [310, 84, 290, 710]
}
```

Optional fields are `source_mask`, `target_mask`, `protect`, `plate`, `static` (boolean), `match` and `feather`. The loader accepts UTF-8 JSON up to 64 KiB with unique keys. Files must be regular local media within the job folder. Use forward slashes for nested paths. Absolute paths, parent traversal, escaping symlinks, percent signs, colons, unknown fields and extra CLI settings are rejected. Only `--out` and `--preview` accompany `--job`. For manual keyframes or a source rectangle use direct flags.

Jobs support the still formats below and MP4, M4V, MOV, WebM, MKV or AVI video. Browser decoding varies by codec. If preview fails, use a browser-compatible copy or the direct CLI. Use square pixels and bake image orientation before picking to keep coordinates consistent.

## Start with a preview

Use a supplied cutout with a transparent background and a similar camera angle. The box is the target person's first-frame rectangle in pixels, measured from the top left. Include the whole silhouette and leave some surrounding background outside the box. The replacement fits inside the rectangle with its feet centered along the bottom edge.

```sh
python3 replace.py --source performer.png --target scene.jpg \
  --box 310,84,290,710 --out photo-edit

python3 replace.py --source performer.png --target scene.mp4 \
  --box 310,84,290,710 --preview --out first-look
```

Open `review.jpg`. The columns show the original with placement, the removal mask, and the composite. A preview renders just the first frame. Adjust the box if the feet or scale look wrong. Use a fresh directory for each run. Outputs appear after a successful render.

## Render a shot

```sh
python3 replace.py --source performance.mov --source-mask silhouette.mkv \
  --target scene.mp4 --box 310,84,290,710 --target-mask actor.png \
  --plate empty-room.png --protect foreground.png --match 0.3 \
  --feather 1.5 --out shot-edit
```

Only `--source`, `--target`, `--box` and `--out` are required. Use one continuous shot. Source audio is ignored. A still source follows the subject as a rigid cutout. Choose moving footage for changing poses. Every moving layer should begin at frame zero and cover the target duration.

| Option | How to use it |
| --- | --- |
| `--source-mask` | Full source size. White selects the replacement. Gray gives partial opacity. Without this option, embedded transparency is used when available, otherwise GrabCut estimates the foreground. |
| `--source-box x,y,w,h` | Select a source subject with GrabCut. Overrides embedded alpha. The rectangle stays fixed in a source clip. Use a mask video for a moving subject. |
| `--target-mask` | Full target size. White erases the original subject. A still mask is cropped to the first box and follows the track. Video masks are in scene coordinates. Without a mask, GrabCut runs inside the current box on each frame. |
| `--plate` | Aligned empty scene image or video at target size. Without a plate, local inpainting estimates the hidden background. It can smear large areas or flicker across frames. |
| `--protect` | Full target size. White restores the original over the composite. Use for a railing, table or a passing object. A still remains fixed in scene coordinates. |
| `--match` | Blend toward the removed subject's average color, from 0 (off) to 1. Check skin tones and clothing before increasing. |
| `--feather` | Soften cutout edges by 0 to 20 pixels. Default 1. |

Use grayscale masks with visible black and white pixels. Mask files use brightness and ignore alpha. Make removal masks solid. Inpainting treats all nonzero pixels as foreground. GrabCut uses color contrast and can select background or lose fine details. Check hair and gaps between limbs. For complex footage supply rotoscoped masks.

### Fix a track

Default tracking estimates translation and scale from optical flow inside the previous matte. It needs textured features and can drift. Use `--static` for fixed placement. To override motion, add `--keyframes boxes.json` with increasing rows of frame number, left, top, width and height.

```json
[[20, 330, 84, 290, 710], [48, 395, 100, 280, 690]]
```

The initial box defines frame zero. Values interpolate linearly and hold after the last row. Review `track.csv` to locate drift. Keep each box fully inside the picture. Split at cuts, exits or long occlusions.

## Delivery and checks

- Stills produce an opaque `result.png`. Use 8-bit PNG, JPEG, BMP, single-frame WebP or TIFF, with orientation baked into the pixels.
- Video produces H.264 in `result.mkv` and copies all target audio streams. Incompatible streams cause an error. Video is normalized to the target average frame rate. Use standard SDR square-pixel footage. Variable-rate material can duplicate or drop frames. Check sync, particularly around edits.
- Inspect `report.json`, `track.csv`, `review.jpg` and the full playback. The review samples up to five frames before video compression. Keep the originals and describe edited media as a composite.
- Run `python3 test_replace.py` to exercise synthetic stills, automatic extraction, occlusions, tracking, masks, manual keyframes, copied audio and invalid inputs. Temporary fixtures live under `~/.cache/clanker-tests` and are removed after the run.

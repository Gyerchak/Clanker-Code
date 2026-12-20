"""Local foreground replacement with tracked or hand-authored placement."""
import argparse
import csv
import json
import math
import subprocess as sp
import sys
import tempfile
from contextlib import ExitStack, contextmanager
from fractions import Fraction
from pathlib import Path

import cv2 as cv
import numpy as np


def rectangle(value):
    try:
        x, y, w, h = map(int, value.split(','))
        if min(x, y) >= 0 and min(w, h) >= 4:
            return x, y, w, h
    except ValueError:
        pass
    raise argparse.ArgumentTypeError('expected x,y,width,height in pixels, minimum size 4')


MEDIA_SUFFIXES = {'.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tiff', '.tif',
                  '.mov', '.mp4', '.webm', '.mkv', '.avi', '.m4v'}
VIDEO_FORMATS = 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi'


def unique_fields(items):
    values = {}
    for key, value in items:
        if key in values:
            raise ValueError(f'duplicate job field {key!r}')
        values[key] = value
    return values


def load_job(file):
    if file.suffix.lower() != '.json' or not file.is_file() or file.stat().st_size > 65536:
        raise ValueError('expected a local JSON job up to 64 KiB')
    data = json.loads(file.read_text(encoding='utf-8'), object_pairs_hook=unique_fields)
    files = {'source', 'target', 'plate', 'source_mask', 'target_mask', 'protect'}
    allowed = files | {'version', 'box', 'static', 'match', 'feather'}
    if not isinstance(data, dict) or set(data) - allowed:
        raise ValueError('unexpected job structure or field')
    if type(data.get('version')) is not int or data.pop('version') != 1:
        raise ValueError('expected job version 1')
    if not {'source', 'target', 'box'} <= data.keys():
        raise ValueError('job requires source, target and box')
    root = file.resolve().parent
    for key in files & data.keys():
        name = data[key]
        if (not isinstance(name, str) or any(ord(c) < 32 or c in ':\\%' for c in name)
                or any(part in ('', '.', '..') for part in name.split('/'))
                or Path(name).suffix.lower() not in MEDIA_SUFFIXES):
            raise ValueError(f'invalid relative media path for {key}')
        path = (root/name).resolve(strict=True)
        if not path.is_relative_to(root) or not path.is_file() or path.suffix.lower() not in MEDIA_SUFFIXES:
            raise ValueError(f'expected {key} media within the job folder')
        data[key] = path
    box = data['box']
    if (type(box) is not list or len(box) != 4 or any(type(n) is not int for n in box)
            or min(box) < 0 or min(box[2:]) < 4):
        raise ValueError('invalid placement box')
    data['box'] = tuple(box)
    if type(data.get('static', False)) is not bool:
        raise ValueError('expected a boolean static setting')
    for key, limit in [('match', 1), ('feather', 20)]:
        value = data.get(key, 0)
        if type(value) not in (int, float) or not 0 <= value <= limit:
            raise ValueError(f'invalid {key}')
    return data


def arguments():
    p = argparse.ArgumentParser(description=__doc__, allow_abbrev=False,
                                argument_default=argparse.SUPPRESS)
    p.add_argument('--job', type=Path, help='local replacement job from picker.html')
    for name in ('source', 'target', 'out'):
        p.add_argument('--' + name, type=Path, required=name == 'out',
                       help='new directory' if name == 'out' else 'local image or video')
    p.add_argument('--box', type=rectangle, help='target x,y,width,height')
    src = p.add_mutually_exclusive_group()
    src.add_argument('--source-box', type=rectangle, help='source GrabCut rectangle')
    src.add_argument('--source-mask', type=Path, help='white foreground, full source dimensions')
    p.add_argument('--target-mask', type=Path, help='white area to erase, full target dimensions')
    p.add_argument('--protect', type=Path, help='white areas retain the original in front of the replacement')
    p.add_argument('--plate', type=Path, help='aligned clean background image or video')
    track = p.add_mutually_exclusive_group()
    track.add_argument('--static', action='store_true', help='lock the target box')
    track.add_argument('--keyframes', type=Path, help='JSON array of [frame,x,y,w,h] rows')
    p.add_argument('--match', type=float, help='color matching strength 0 to 1')
    p.add_argument('--feather', type=float, help='edge softness in pixels, 0 to 20')
    p.add_argument('--preview', action='store_true', help='render only frame zero')
    fields = vars(p.parse_args())
    if 'job' in fields:
        if fields.keys() - {'job', 'out', 'preview'}:
            p.error('--job accepts only --out and --preview')
        fields.update(load_job(fields.pop('job')))
    elif not {'box', 'source', 'target'} <= fields.keys():
        p.error('supply --job or --source, --target and --box')
    defaults = dict(source_box=None, source_mask=None, target_mask=None, protect=None,
                    plate=None, static=False, keyframes=None, match=0, feather=1, preview=False)
    args = argparse.Namespace(**(defaults | fields))
    if not (0 <= args.match <= 1 and 0 <= args.feather <= 20):
        p.error('match or feather outside allowed range')
    return args


def probe(path):
    if not path.is_file():
        raise ValueError(f'expected a local file at {path}')
    data = sp.check_output(['ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', VIDEO_FORMATS,
                            '-show_streams', '-show_format', '-of', 'json', str(path.resolve())])
    return json.loads(data)


def video(info):
    return next(s for s in info['streams'] if s['codec_type'] == 'video'
                and not s.get('disposition', {}).get('attached_pic'))


def audio(info):
    return [s['codec_name'] for s in info['streams'] if s['codec_type'] == 'audio']


def single(path):
    return path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tiff', '.tif'}


@contextmanager
def frames(path, fps, one_frame=False):
    """Repeat stills, resample moving layers to the target timeline."""
    if single(path):
        image = cv.imread(str(path), cv.IMREAD_UNCHANGED)
        if image is None or image.dtype != np.uint8:
            raise ValueError(f'need a readable 8-bit image at {path}')
        if image.ndim == 2:
            image = cv.cvtColor(image, cv.COLOR_GRAY2BGR)
        yield lambda: image
        return
    stream = video(probe(path))
    w, h = stream['width'], stream['height']
    rotation = sum(s.get('rotation', 0) for s in stream.get('side_data_list', []))
    if rotation % 90:
        raise ValueError('normalize arbitrary video rotation before rendering')
    if rotation % 180:
        w, h = h, w
    cmd = ['ffmpeg', '-v', 'error', '-nostdin', '-xerror', '-protocol_whitelist', 'file', '-format_whitelist', VIDEO_FORMATS,
           '-i', str(path.resolve()), '-map', '0:V:0', '-vf', f'setpts=PTS-STARTPTS,fps={fps}',
           '-pix_fmt', 'bgra', '-f', 'rawvideo', '-']
    if one_frame:
        cmd[-1:-1] = ['-frames:v', '1']
    with sp.Popen(cmd, stdout=sp.PIPE) as process:
        def read():
            raw = process.stdout.read(w*h*4)
            if not raw:
                if process.wait():
                    raise ValueError(f'decoding failed for {path}')
                return None
            return np.frombuffer(raw, np.uint8).reshape(h, w, 4)
        try:
            yield read
        finally:
            if process.poll() is None:
                process.terminate()


@contextmanager
def encoder(path, target, info, fps, size):
    start = float(video(info).get('start_time', 0)) - float(info['format'].get('start_time', 0))
    cmd = ['ffmpeg', '-v', 'error', '-nostdin', '-n', '-copyts', '-start_at_zero',
           '-itsoffset', str(start), '-f', 'rawvideo', '-pixel_format', 'bgr24',
           '-video_size', '%dx%d' % size, '-framerate', str(fps), '-i', '-',
           '-protocol_whitelist', 'file', '-format_whitelist', VIDEO_FORMATS, '-i', str(target.resolve()),
           '-map', '0:v:0', '-map', '1:a?', '-map_metadata', '-1', '-c:a', 'copy',
           '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-fps_mode', 'passthrough',
           '-pix_fmt', 'yuv420p' if all(n % 2 == 0 for n in size) else 'yuv444p', str(path)]
    with sp.Popen(cmd, stdin=sp.PIPE) as process:
        try:
            yield lambda frame: process.stdin.write(frame.tobytes())
        except BaseException:
            process.terminate()
            raise
        process.stdin.close()
        if process.wait():
            raise ValueError('encoding failed, check target audio compatibility with Matroska')


def check(box, image):
    x, y, w, h = box
    if min(x, y) < 0 or x+w > image.shape[1] or y+h > image.shape[0] or min(w,h) < 4:
        raise ValueError(f'box {box} outside frame, adjust placement or keyframes')
    return box


def crop(img, box):
    x, y, w, h = box
    return img[y:y+h, x:x+w]


def segment(image, box):
    """Use only the box and a local margin to bound work on large photos."""
    x, y, w, h = check(box, image)
    left, top = max(x-32, 0), max(y-32, 0)
    patch = image[top:y+h+32, left:x+w+32, :3]
    if patch.shape[:2] == (h, w):
        raise ValueError('GrabCut needs a margin around the box or a supplied mask')
    scale = min(1, 800/max(patch.shape[:2]))
    small = cv.resize(patch, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    rect = tuple(round(n*scale) for n in (x-left, y-top, w, h))
    labels, _, _ = cv.grabCut(small, None, rect, None, None, 3, cv.GC_INIT_WITH_RECT)
    matte = cv.resize((labels & 1)*255, patch.shape[1::-1])
    full = np.zeros(image.shape[:2], np.uint8)
    full[top:top+len(patch), left:left+patch.shape[1]] = matte
    return full


def mask(layer, shape):
    if layer.shape[:2] != shape:
        raise ValueError('mask or plate dimensions differ from corresponding input')
    return cv.cvtColor(layer[:, :, :3], cv.COLOR_BGR2GRAY)


def foreground(image, supplied, box):
    if supplied is not None:
        alpha = mask(supplied, image.shape[:2])
    elif box is None and image.shape[2] == 4 and image[:, :, 3].min() < 255:
        alpha = image[:, :, 3]
    else:
        h, w = image.shape[:2]
        alpha = segment(image, box or (1, 1, w-2, h-2))
    bounds = cv.boundingRect((alpha > 8).astype(np.uint8))
    if min(bounds[2:]) < 2:
        raise ValueError('empty source foreground, supply a mask or tighter source box')
    return crop(image[:, :, :3], bounds), crop(alpha, bounds)


def track(prev, gray, matte, box):
    def lost():
        raise ValueError('tracking lost, supply --keyframes or split at the shot change')
    points = cv.goodFeaturesToTrack(prev, 160, 0.01, 4, mask=matte)
    if points is None or len(points) < 4:
        lost()
    moved, status, error = cv.calcOpticalFlowPyrLK(prev, gray, points, None)
    back, valid, _ = cv.calcOpticalFlowPyrLK(gray, prev, moved, None)
    keep = ((status & valid).ravel().astype(bool) & (error.ravel() < 35)
            & (np.linalg.norm(back-points, axis=2).ravel() < 1.5))
    if keep.sum() < max(4, len(points)*0.25):
        lost()
    transform, inliers = cv.estimateAffinePartial2D(points[keep], moved[keep])
    if transform is None or inliers.mean() < 0.5:
        lost()
    scale = math.hypot(*transform[0, :2])
    if not 0.8 <= scale <= 1.25:
        lost()
    x, y, w, h = box
    cx, cy = transform @ [x+w/2, y+h/2, 1]
    return (cx-w*scale/2, cy-h*scale/2, w*scale, h*scale)


def keyframes(args):
    rows = [[0, *args.box]]
    if args.keyframes:
        for row in json.loads(args.keyframes.read_text()):
            if (not isinstance(row, list) or len(row) != 5 or any(type(n) != int for n in row)
                    or row[0] <= rows[-1][0]):
                raise ValueError('keyframes require increasing [frame,x,y,w,h] after frame zero')
            rows.append(row)
    return np.array(rows).T


def compose(target, person, alpha, erase, box, plate, args, gain):
    x, y, w, h = box
    scale = min(w/person.shape[1], h/person.shape[0])
    dw, dh = (max(1, round(n*scale)) for n in person.shape[1::-1])
    dest = (x+(w-dw)//2, y+h-dh, dw, dh)
    expanded = cv.dilate(erase, np.ones((5, 5), np.uint8))
    if plate is None:
        base = cv.inpaint(target, expanded, 4, cv.INPAINT_TELEA)
    else:
        if plate.shape[:2] != target.shape[:2]:
            raise ValueError('plate must match target dimensions')
        weight = cv.GaussianBlur(expanded, (5,5), 1)[:, :, None].astype(np.float32)/255
        base = (plate[:, :, :3]*weight + target*(1-weight)).astype(np.uint8)
    if args.match:
        ref = np.array(cv.mean(target, mask=erase)[:3])
        src = np.array(cv.mean(person, mask=alpha)[:3])
        estimate = np.clip((ref+10)/(src+10), 0.6, 1.6)
        gain = estimate if gain is None else 0.85*gain + 0.15*estimate
        person = np.clip(person*(1+args.match*(gain-1)), 0, 255).astype(np.float32)
    a = alpha.astype(np.float32)/255
    rgba = np.dstack((person*a[:, :, None], a))
    patch = cv.resize(rgba, (dw, dh), interpolation=cv.INTER_AREA if scale < 1 else cv.INTER_LINEAR)
    if args.feather:
        pad = math.ceil(args.feather*3)
        padded = cv.copyMakeBorder(patch, pad, pad, pad, pad, cv.BORDER_CONSTANT)
        blurred = cv.GaussianBlur(padded, (0,0), args.feather)
        # Keep foreground detail intact while softening the silhouette.
        soft = blurred[pad:-pad, pad:-pad]
        edge = np.abs(soft[:, :, 3:]-patch[:, :, 3:]) > 0.001
        patch = np.where(edge, soft, patch)
    roi = crop(base, dest)
    roi[:] = np.clip(patch[:, :, :3] + roi*(1-patch[:, :, 3:]), 0, 255)
    return base, gain


def review(target, erase, result, box, index):
    scale = min(1, 480/target.shape[1], 400/target.shape[0])
    before = target.copy()
    cv.rectangle(before, box, (0, 204, 255), 2)
    row = np.hstack((before, cv.cvtColor(erase, cv.COLOR_GRAY2BGR), result))
    row = cv.resize(row, None, fx=scale, fy=scale, interpolation=cv.INTER_AREA)
    return cv.putText(row, str(index), (8, 24), cv.FONT_HERSHEY_SIMPLEX, .65, (0,204,255), 2)


def save(path, image):
    if not cv.imwrite(str(path), image):
        raise ValueError(f'could not write {path}')


def render(args, out):
    moving = not single(args.target) and not args.preview
    info = probe(args.target) if not single(args.target) else None
    fps = Fraction(video(info)['avg_frame_rate']) if info else Fraction(25)
    if fps <= 0 or fps > 240:
        raise ValueError('unsupported frame rate')
    path = out / ('result.mkv' if moving else 'result.png')
    keys = keyframes(args)
    box = args.box
    gain = prev = erase = None
    samples = []
    count = 0
    with ExitStack() as stack:
        target = stack.enter_context(frames(args.target, fps, not moving))
        inputs = {name: stack.enter_context(frames(file, fps, not moving))
                  for name, file in vars(args).items()
                  if name in ('source', 'source_mask', 'target_mask', 'plate', 'protect') and file}
        log = csv.writer(stack.enter_context((out/'track.csv').open('w', newline='')))
        log.writerow(['frame','x','y','width','height'])
        while (raw := target()) is not None:
            layers = {key: read() for key, read in inputs.items()}
            for name, layer in layers.items():
                if layer is None:
                    raise ValueError(f'{name} ended early at frame {count}')
            original = np.ascontiguousarray(raw[:, :, :3])
            if not count and moving:
                write = stack.enter_context(encoder(path, args.target, info, fps, original.shape[1::-1]))
            gray = cv.cvtColor(original, cv.COLOR_BGR2GRAY)
            if args.keyframes:
                box = tuple(np.interp(count, keys[0], k) for k in keys[1:])
            elif count and not args.static:
                box = track(prev, gray, erase, box)
            prev = gray
            rect = check(tuple(round(n) for n in box), original)
            log.writerow([count, *rect])
            if args.target_mask:
                erase = mask(layers['target_mask'], gray.shape)
                if single(args.target_mask):
                    x, y, w, h = rect
                    resized = cv.resize(crop(erase, args.box), (w,h))
                    erase = np.zeros_like(gray)
                    erase[y:y+h, x:x+w] = resized
            else:
                erase = segment(original, rect)
            if cv.countNonZero(crop(erase, rect)) < 4:
                raise ValueError(f'empty target foreground at frame {count}, check box or mask')
            if not count or not single(args.source) or (args.source_mask and not single(args.source_mask)):
                person, alpha = foreground(layers['source'], layers.get('source_mask'), args.source_box)
            result, gain = compose(original, person, alpha, erase, rect, layers.get('plate'), args, gain)
            if args.protect:
                holdout = mask(layers['protect'], gray.shape).astype(np.float32)[:, :, None]/255
                result = np.rint(original*holdout + result*(1-holdout)).astype(np.uint8)
            row = review(original, erase, result, rect, count)
            if len(samples) == 5:
                # Retain frame zero and the latest sample, thin interior samples as needed.
                gaps = [samples[i+1][0]-samples[i-1][0] for i in range(1, 4)]
                samples.pop(1 + int(np.argmin(gaps)))
            samples.append((count, row))
            count += 1
            if moving:
                write(result)
            else:
                save(path, result)
                break
    if not count:
        raise ValueError('target has no readable frames')
    if moving and audio(probe(path)) != audio(info):
        raise ValueError('audio stream verification failed')
    save(out/'review.jpg', np.vstack([row for _, row in samples]))
    report = dict(result=path.name, frames=count, fps=str(fps) if moving else None,
                  copied_audio=audio(info) if moving else [], review_frames=[i for i, _ in samples],
                  placement='keyframes' if args.keyframes else 'fixed' if args.static or not moving else 'flow',
                  background='plate' if args.plate else 'inpaint', match=args.match)
    (out/'report.json').write_text(json.dumps(report, indent=2)+'\n')


def main():
    args = arguments()
    cv.setNumThreads(4)
    if args.out.exists():
        raise ValueError('choose a new output directory')
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        folder = Path(tmp)/'render'
        folder.mkdir()
        render(args, folder)
        folder.rename(args.out)
    print(args.out/'report.json')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, RuntimeError, StopIteration, KeyError, OSError, ZeroDivisionError, cv.error, sp.SubprocessError) as exc:
        sys.exit(f'replacement failed: {exc or "missing video stream"}')

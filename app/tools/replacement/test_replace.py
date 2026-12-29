"""Generate geometric stand-ins, then verify the public CLI and decoded output."""
import csv
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile

import cv2 as cv
import numpy as np


def run(*args, fail=False):
    result = sp.run([sys.executable, Path(__file__).with_name('replace.py').resolve(),
                     '--target', args[0], '--source', args[1], '--out', args[2],
                     '--box', '40,24,80,112', *args[3:]], cwd=work, capture_output=True, text=True)
    assert bool(result.returncode) == fail, result.stderr
    return result.stderr


def sound(path):
    return sp.check_output(['ffmpeg', '-v', 'error', '-i', path, '-map', '0:a', '-c', 'copy',
                            '-f', 's16le', '-'], cwd=work)


def verify():
    src = np.zeros((112, 80, 4), np.uint8)
    cv.circle(src, (40, 20), 19, (20, 220, 60, 255), -1)
    cv.rectangle(src, (12, 38), (68, 111), (20, 220, 60, 255), -1)
    cv.imwrite(str(work/'person.png'), src)
    cv.imwrite(str(work/'person-mask.png'), src[:, :, 3])
    cv.imwrite(str(work/'opaque.png'), src[:, :, :3])
    plate = np.full((160, 240, 3), 38, np.uint8)
    cv.imwrite(str(work/'plate.png'), plate)
    for i in range(12):
        frame = plate.copy()
        cv.rectangle(frame, (45+3*i, 30), (114+3*i, 130), (20, 60, 230), -1)
        for y in range(40, 130, 15):
            for x in range(55, 110, 15):
                cv.circle(frame, (x+3*i, y), 3, (20, 190, 230), -1)
        cv.imwrite(str(work/f'{i:02}.png'), frame)
        if i == 0:
            cv.imwrite(str(work/'erase.png'), (frame[:, :, 2] > 100).astype(np.uint8)*255)
    run('00.png','person.png','photo')
    photo = cv.imread(str(work/'photo/result.png'))
    assert np.all(photo[84,80] == [20,220,60]) and np.all(photo[:15] == 38)
    holdout = np.zeros(plate.shape[:2], np.uint8)
    holdout[80:90] = 255
    cv.imwrite(str(work/'holdout.png'), holdout)
    run('00.png','opaque.png','protected','--source-box','3,1,73,111','--protect','holdout.png')
    protected = cv.imread(str(work/'protected/result.png'))
    assert protected[84,80,2] == 230 and protected[70,80,1] == 220
    assert 'new output' in run('00.png','person.png','photo',fail=True)
    sp.run(['ffmpeg','-v','error','-framerate','12','-i','%02d.png','-f','lavfi','-i',
            'sine=frequency=350:duration=1','-c:a','pcm_s16le','-c:v','ffv1','clip.mkv'],
           cwd=work, check=True)
    run('clip.mkv','opaque.png','tracked','--source-mask','person-mask.png',
        '--target-mask','erase.png','--plate','plate.png')
    assert sound('clip.mkv') == sound('tracked/result.mkv')
    with (work/'tracked/track.csv').open() as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 12 and abs(int(rows[-1]['x'])-73) <= 1, rows
    raw = sp.check_output(['ffmpeg','-v','error','-i','tracked/result.mkv','-pix_fmt','bgr24',
                           '-f','rawvideo','-'],cwd=work)
    output = np.frombuffer(raw,np.uint8).reshape(12,160,240,3)
    assert output[-1,80,113,1] > 200 and output[-1,80,60,2] < 50
    (work/'keys.json').write_text('[[11,73,24,80,112]]')
    run('clip.mkv','clip.mkv','manual','--keyframes','keys.json','--match','0.5')
    assert json.loads((work/'manual/report.json').read_text())['frames'] == 12
    sp.run(['ffmpeg','-v','error','-i','clip.mkv','-c:v','libx264','-pix_fmt','yuv420p',
            '-c:a','aac','scene.mp4'], cwd=work, check=True)
    run('scene.mp4','person.png','mp4','--static','--target-mask','erase.png')
    report = json.loads((work/'mp4/report.json').read_text())
    assert report['frames'] == 12 and report['copied_audio'] == ['aac']
    run('clip.mkv','person.png','preview','--preview')
    assert (work/'preview/result.png').exists()
    assert 'dimensions' in run('00.png','person.png','bad','--target-mask','person-mask.png',fail=True)
    assert not (work/'bad').exists()
    # A portable job resolves inputs against the manifest, independently of cwd.
    folder = work/'job'
    folder.mkdir()
    for name in ('person.png','scene.mp4','erase.png','plate.png','holdout.png'):
        (folder/name).write_bytes((work/name).read_bytes())
    valid = dict(version=1, source='person.png', target='scene.mp4',
                 target_mask='erase.png', plate='plate.png', protect='holdout.png',
                 box=[40,24,80,112], static=True, match=.25, feather=.5)
    manifest = folder/'replacement.json'
    def job(data, dest, *args, fail=False):
        manifest.write_text(data if isinstance(data,str) else json.dumps(data))
        command = [sys.executable, Path(__file__).with_name('replace.py').resolve(),
                   '--job', 'job/replacement.json', '--out', dest, *args]
        proc = sp.run(command, cwd=work, capture_output=True, text=True)
        assert bool(proc.returncode) == fail, proc.stderr
        assert 'Traceback' not in proc.stderr, proc.stderr
        assert (work/dest).exists() != fail
    job(valid,'from-picker','--preview')
    assert (work/'from-picker/result.png').exists()
    job(valid,'from-picker-video')
    assert json.loads((work/'from-picker-video/report.json').read_text())['frames'] == 12
    (folder/'link.png').symlink_to(work/'person.png')
    for invalid in [dict(version=True), dict(out='new'), dict(static=1), dict(feather=-1),
                    dict(match=float('nan')), dict(box=[1,2,True,4]), dict(box=[0,0,500,500]),
                    dict(source='../person.png'), dict(source='link.png'), dict(source=''),
                    dict(source=str(work/'person.png')), dict(source='https://invalid/person.png'),
                    dict(protect='absent.png'), dict(plate='replacement.json'), dict(source=42)]:
        job(valid|invalid,'bad-job',fail=True)
    job('{"version":1,"version":2}','bad-job',fail=True)
    job(valid,'bad-job','--static',fail=True)
    print('Replacement smoke tests passed')


if __name__ == '__main__':
    root = Path.home()/'.cache/clanker-tests'
    root.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as directory:
        work = Path(directory)
        verify()

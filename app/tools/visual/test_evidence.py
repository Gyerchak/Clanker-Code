"""Run python3 -B tools/visual/test_evidence.py with the optional Studio video stack."""
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile
import unittest
import cv2 as cv
import numpy as np
from compare import visual
from evidence import planes, cadence, motion_advice

class TimingTests(unittest.TestCase):
    def setUp(self):
        cache=tempfile.TemporaryDirectory()
        self.addCleanup(cache.cleanup)
        self.root=Path(cache.name)

    def clip(self,name,frames,fps=24):
        path=self.root/name
        sp.run(["ffmpeg","-v","error","-nostdin","-f","rawvideo","-s","160x96","-pix_fmt","gray","-r",str(fps),
                "-i","pipe:0","-threads","1",str(path)],check=True,input=np.ascontiguousarray(frames,np.uint8).tobytes())
        return path

    def test_motion_boundaries_and_still_frames(self):
        blocks=np.zeros((24,96,160),np.uint8)
        blocks[12:]=255
        held=self.clip("held.mkv",blocks)
        gif=self.clip("change.gif",blocks)
        for file in [held,gif]:
            _,_,_,timing=visual(file,0,3,2,None)
            self.assertEqual(timing["decoded"],24)
            self.assertEqual(timing["possibleCuts"],[12])
            self.assertEqual(timing["longestHoldFrames"],12)
            self.assertEqual(timing["trackedPairs"],0)
            self.assertIsNone(timing["localMotion"])
        self.assertEqual(cadence(held,.5,.5)["decoded"],12)
        still=self.root/"still.png"
        cv.imwrite(str(still),blocks[0])
        metrics,ids,_,timing=visual(still,0,3,2,(0,0,.4,.7))
        self.assertEqual(ids,[0])
        self.assertEqual(metrics["quiet_area"],1)
        self.assertIsNone(timing)

    def test_camera_and_subject(self):
        pixels=np.random.default_rng(42).integers(0,255,(96,160),dtype=np.uint8)
        moving=np.stack([np.roll(pixels,i,axis=1) for i in range(24)])
        take=cadence(self.clip("moving.mkv",moving))
        self.assertEqual(take["possibleCuts"],[])
        self.assertGreater(take["trackedPairs"],16)
        self.assertAlmostEqual(take["globalMotion"],1/160,delta=.001)
        self.assertLess(take["localMotion"],.002)
        self.assertEqual(motion_advice(take,[take]),[])
        self.assertTrue(motion_advice(take,[dict(take,longestHoldFrames=17)]))
        self.assertFalse(motion_advice(take,[dict(take,longestHoldFrames=17,variableRatePossible=True)]))
        self.assertLess(planes(cv.cvtColor(pixels,cv.COLOR_GRAY2BGR))["quiet_area"],.05)

    def test_shuffled_output_and_private_proxies(self):
        blocks=np.zeros((24,96,160),np.uint8)
        blocks[12:]=200
        other=np.roll(blocks,5,axis=0)
        ref=self.clip("source.mkv",blocks)
        take=self.clip("draft.mkv",other)
        folder=self.root/"review"
        cmd=[sys.executable,"-B",str(Path(__file__).with_name("compare.py")),"--motion","--samples","3",
             "--reference",str(ref),"--candidate",str(take),"--out",str(folder),"--ref-crop","0,0,0.8,1"]
        sp.run(cmd,check=True,stdout=sp.DEVNULL)
        page=(folder/"review.html").read_text()
        self.assertNotIn("source.mkv",page.split("<details>")[0])
        self.assertEqual(page.count("<video "),2)
        for row in json.loads((folder/"report.json").read_text())["items"]:
            preview=folder/f"sample-{row['sample']:02}.mp4"
            self.assertEqual(cadence(preview)["decoded"],row["cadence"]["decoded"])
        self.assertNotEqual(sp.run(cmd,capture_output=True).returncode,0)

if __name__=="__main__":unittest.main()

"""Small frame measurements for directing comparisons. Values are inspection cues."""
import json
from pathlib import Path
import math
import subprocess as sp
import cv2 as cv
import numpy as np

def planes(im):
    """Measure edge placement, sharpness and value grouping at the same resolution."""
    gray=cv.cvtColor(im,cv.COLOR_BGR2GRAY).astype(np.float32)/255
    x=cv.Sobel(gray,cv.CV_32F,1,0,ksize=3)
    y=cv.Sobel(gray,cv.CV_32F,0,1,ksize=3)
    gradient=cv.magnitude(x,y)
    points=gradient>.25
    axis=np.minimum(np.abs(x),np.abs(y)) < gradient*.16
    blurred=cv.GaussianBlur(gray,(0,0),1.7)
    areas=np.array([[tile.mean() for tile in np.array_split(row,4,axis=1)] for row in np.array_split(gradient,3)])
    # Spectral and spatial detail respond differently to a busy background
    # and a crisp silhouette. Inspect a crop before interpreting either.
    return dict(
        axial_edges=float(np.count_nonzero(axis & points)/max(1,np.count_nonzero(points))),
        high_frequency=float(np.mean(np.abs(gray-blurred))),
        quiet_area=float(np.mean(cv.dilate(gradient,np.ones((3,3),np.uint8))<.08)),
        focal_concentration=float(areas.max()/max(1e-8,areas.sum())),
        border_detail=float((areas[:,0].sum()+areas[:,-1].sum())/max(1e-8,areas.sum())),
        tonal_steps=float(np.percentile(gray,90)-np.percentile(gray,10)),
    )

def cadence(file,start=0,seconds=6,crop=None):
    """Inspect actual decoded frame pairs, independently of contact-sheet sampling."""
    media=str(Path(file).resolve())
    cmd=["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=avg_frame_rate,r_frame_rate","-of","json","-protocol_whitelist","file",media]
    stream=json.loads(sp.check_output(cmd))["streams"][0]
    def rate(k):
        a,b=stream.get(k,"0/1").split("/")
        return int(a)/int(b) if int(b) else 0
    fps=rate("avg_frame_rate")
    if not math.isfinite(fps) or not 1<=fps<=240:raise ValueError("Use indexed video between 1 and 240 fps")
    if not 0<seconds<=60 or not 0<=start<86400:raise ValueError("Use a local excerpt of up to 60 seconds")
    w,h=160,96
    filt=""
    if crop:
        x,y,cw,ch=crop
        filt=f"crop=iw*{cw}:ih*{ch}:iw*{x}:ih*{y},"
    cmd=["ffmpeg","-v","error","-nostdin","-threads","1","-protocol_whitelist","file","-ss",str(start),"-i",media,
        "-t",str(seconds),"-an","-sn","-vf",filt+f"scale={w}:{h}:flags=area,format=gray","-fps_mode","passthrough",
        "-frames:v",str(int(seconds*240)+1),"-threads","1","-f","rawvideo","-pix_fmt","gray","pipe:1"]
    prev=None
    held=longest=0
    pairs=[]
    with sp.Popen(cmd,stdout=sp.PIPE) as pipe:
        while True:
            data=pipe.stdout.read(w*h)
            if not data:break
            frame=np.frombuffer(data,dtype=np.uint8).reshape(h,w)
            if prev is not None:
                delta=cv.absdiff(frame,prev)
                change=float((delta>9).mean())
                held=held+1 if change<.008 and float(delta.mean())<1.6 else 0
                longest=max(held,longest)
                likely_cut=change>.62 and float(delta.mean())>41
                camera=residual=None
                if held==0:
                    pts=cv.goodFeaturesToTrack(prev,70,.015,5)
                    if pts is not None and len(pts)>=9:
                        dest,valid,err=cv.calcOpticalFlowPyrLK(prev,frame,pts,None,winSize=(11,11),maxLevel=2)
                        ok=(valid.ravel()>0)&(err.ravel()<20)
                        if ok.sum()>=9:
                            model,inliers=cv.estimateAffinePartial2D(pts[ok],dest[ok],ransacReprojThreshold=1.6,maxIters=100)
                            reliable=model is not None and inliers.mean()>.55
                            # A one-pixel pan over fine detail can change nearly every
                            # pixel. Test the registered image before calling it a cut.
                            if reliable and likely_cut and inliers.sum()>.55*len(pts):
                                aligned=cv.warpAffine(prev,model,(w,h),borderMode=cv.BORDER_REPLICATE)
                                if cv.absdiff(frame,aligned).mean()<.6*delta.mean():likely_cut=False
                            if reliable and not likely_cut:
                                midpoint=np.array([w/2,h/2])
                                camera=float(np.linalg.norm(model[:,:2]@midpoint+model[:,2]-midpoint)/w)
                                flow=dest[ok]-cv.transform(pts[ok],model)
                                residual=float(np.percentile(np.linalg.norm(flow,axis=-1),90)/w)
                pairs.append((change,held>0,likely_cut,camera,residual))
            prev=frame
        if pipe.wait()!=0:raise ValueError("Video decode failed")
    if not pairs:raise ValueError("Need at least two decoded frames")
    def typical(i):
        values=[p[i] for p in pairs if p[i] is not None]
        return round(float(np.median(values)),6) if values else None
    return {"fps":round(fps,4),"variableRatePossible":abs(fps-rate("r_frame_rate"))>.01,"decoded":len(pairs)+1,
            "stillFraction":round(sum(p[1] for p in pairs)/len(pairs),4),"longestHoldFrames":longest+1,
            "changeMedian":typical(0),"possibleCuts":[n+1 for n,p in enumerate(pairs) if p[2]],
            "globalMotion":typical(3),"localMotion":typical(4),"trackedPairs":sum(p[3] is not None for p in pairs),
            "changeCurve":[round(p[0],4) for p in pairs]}

def advice(delta):
    hints={
      "axial_edges":("Check for unintended horizontal or vertical edges","Check grid alignment and the tilt of dominant edges"),
      "high_frequency":("Check ringing and fine texture at final size","Compare an edge crop for missing fine marks"),
      "quiet_area":("Check for missing surface or background marks","Simplify the area next to the focal silhouette"),
      "focal_concentration":("Check if detail has collapsed into one corner","Group fine marks nearer the main action"),
      "border_detail":("Inspect distracting edges near the frame boundary","Check how the reference uses foreground framing"),
      "tonal_steps":("Inspect clipped highlights and blocked shadow","Separate the dark, middle and light shapes"),
    }
    limits=dict(axial_edges=.15,high_frequency=.015,quiet_area=.15,focal_concentration=.06,border_detail=.13,tonal_steps=.18)
    rank=sorted((abs(delta[k])/limits[k],k) for k in hints if k in delta)
    return [hints[k][int(delta[k]<0)] for ratio,k in rank[::-1] if ratio>=1][:2]

def motion_advice(take, refs):
    """Compare durations instead of raw frame counts. Avoid a verdict on timing."""
    def reliable(c):
        return not c["variableRatePossible"] and c["decoded"]>=max(12,c["fps"]*.5)
    if not reliable(take):return []
    def hold(c):return c["longestHoldFrames"]/c["fps"]
    match=[r for r in refs if reliable(r) and abs(r["decoded"]/r["fps"]-take["decoded"]/take["fps"])<.25]
    if not match:return []
    delta=hold(take)-float(np.median([hold(r) for r in match]))
    notes=[]
    if abs(delta)>.12:
        notes.append(f"Longest near-hold differs by {delta:+.2f} s. Check the pause around the change of pose.")
    def tracked(c):return c["globalMotion"] is not None and c["trackedPairs"]>=max(8,c["decoded"]*.3)
    peers=[r for r in match if tracked(r)]
    if peers and tracked(take):
        ref_speed=float(np.median([r["globalMotion"]*r["fps"] for r in peers]))
        speed=take["globalMotion"]*take["fps"]
        if abs(speed-ref_speed)>max(.025,.5*ref_speed):
            notes.append("Dominant motion is "+("faster" if speed>ref_speed else "slower")+
                         ". Check a stationary landmark before changing the performance.")
    return notes

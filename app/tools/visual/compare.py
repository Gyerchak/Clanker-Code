"""Private reference studies. No identity matching and no automatic style approval."""
import argparse, base64, hashlib, html, json, os, random, subprocess, sys
from pathlib import Path
import cv2 as cv
import numpy as np

def small(im):
    return cv.resize(im,(256,144),interpolation=cv.INTER_AREA)

def measurements(im):
    gray=cv.cvtColor(im,cv.COLOR_BGR2GRAY)
    hsv=cv.cvtColor(im,cv.COLOR_BGR2HSV)
    edges=cv.Canny(gray,50,130)
    dx=np.abs(cv.Sobel(gray,cv.CV_32F,1,0))
    dy=np.abs(cv.Sobel(gray,cv.CV_32F,0,1))
    value=lambda a:float(a.mean())
    stats={"light":value(gray)/255, "contrast":float(gray.std())/128,
           "dark":value(gray<40), "bright":value(gray>205), "chroma":value(hsv[:,:,1])/255,
           "warm":value(im[:,:,2].astype(float)-im[:,:,0])/255, "edge_density":value(edges>0),
           "horizontal":float(dy.sum()/(1e-5+dy.sum()+dx.sum()))}
    for i,strip in enumerate(np.array_split(gray,3)): stats[["upper","middle","lower"][i]]=value(strip)/255
    return stats

def movie_frames(file,start,count,seconds):
    cap=cv.VideoCapture(str(file))
    if not cap.isOpened(): raise ValueError(f"Cannot decode {file}")
    try:
        n=int(cap.get(cv.CAP_PROP_FRAME_COUNT)); fps=cap.get(cv.CAP_PROP_FPS)
        if n<1 or fps<=0: raise ValueError("Convert to indexed, constant-rate video first")
        first=int(round(start*fps)); end=min(n,first+max(1,round(seconds*fps)))
        if first>=n: raise ValueError("Start exceeds the clip")
        if first: cap.set(cv.CAP_PROP_POS_FRAMES,first)
        picks=set(np.linspace(first,end-1,min(count,end-first),dtype=int))
        for i in range(first,end):
            if not cap.grab(): raise ValueError(f"Missing frame {i}")
            if i in picks:
                ok,im=cap.retrieve()
                if not ok: raise ValueError(f"Cannot decode frame {i}")
                yield i,im
    finally: cap.release()

def visual(file, start, count, seconds, crop):
    im=cv.imread(str(file))
    frames=[(0,im)] if im is not None else movie_frames(file,start,count,seconds)
    rows=[]; ids=[]; samples=[]; changes=[]; last=None
    for i,im in frames:
        if crop:
            x,y,w,h=crop; height,width=im.shape[:2]
            im=im[round(y*height):round((y+h)*height),round(x*width):round((x+w)*width)]
        if im.size==0:raise ValueError("Crop is empty")
        thumb=small(im)
        if last is not None:changes.append(float(cv.absdiff(thumb,last).mean()/255))
        rows.append(measurements(thumb));ids.append(int(i));last=thumb
        # Small local previews retain aspect even when comparing dissimilar gates.
        h,w=im.shape[:2]; ratio=min(512/w,288/h,1.)
        reduced=cv.resize(im,(max(1,round(w*ratio)),max(1,round(h*ratio))),interpolation=cv.INTER_AREA)
        samples.append("data:image/jpeg;base64,"+base64.b64encode(cv.imencode(".jpg",reduced)[1]).decode())
    m={k:float(np.median([r[k] for r in rows])) for k in rows[0]}
    if changes:
        m.update(motion_proxy=float(np.median(changes)),peak_change=max(changes))
    return m,ids,[samples[i] for i in sorted(set([0,len(samples)//2,len(samples)-1]))]

def sound(file,start,seconds):
    result=subprocess.run(["ffmpeg","-v","error","-nostdin","-ss",str(start),"-i",str(file.resolve()),"-t",str(seconds),"-vn","-ac","1","-ar","24000","-f","f32le","pipe:1"],check=True,stdout=subprocess.PIPE)
    x=np.frombuffer(result.stdout,dtype="<f4")
    if len(x)<1024 or not np.isfinite(x).all() or np.max(np.abs(x))<1e-6: raise ValueError("Need audible material of at least 43 ms")
    parts=np.lib.stride_tricks.sliding_window_view(x,1024)[::512]
    rms=np.sqrt(np.mean(parts**2,axis=1)); spectrum=np.abs(np.fft.rfft(parts*np.hanning(1024),axis=1))**2
    freq=np.fft.rfftfreq(1024,1/24000)
    total=spectrum.sum()
    # Relative power and dynamics reduce sensitivity to different mastering levels.
    m={k:float(spectrum[:,(freq>=a)&(freq<b)].sum()/total) for k,a,b in
       [("bass",0,160),("body",160,800),("presence",800,4000),("air",4000,12001)]}
    m.update(silence=float(np.mean(rms<.02*rms.max())), crest=float(np.sqrt(np.mean(x*x))/np.max(np.abs(x))),
             dynamics=float(1-np.percentile(rms,15)/max(1e-9,np.percentile(rms,95))))
    return m,[],[]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ["reference","candidate","foil"]:parser.add_argument("--"+key,action="append",type=Path,required=key!="foil",default=[])
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("--audio",action="store_true")
    parser.add_argument("--seconds",type=float,default=5)
    parser.add_argument("--start",type=float,default=0)
    parser.add_argument("--samples",type=int,default=17)
    parser.add_argument("--ref-crop",help="Reference content only, normalized left,top,width,height")
    parser.add_argument("--seed",type=int,default=617)
    a=parser.parse_args()
    if not (1<=a.samples<=64 and 0<a.seconds<=60 and 0<=a.start<86400): parser.error("Use 1–64 samples and up to 60 seconds")
    crop=list(map(float,a.ref_crop.split(","))) if a.ref_crop else None
    if crop:
        if a.audio or len(crop)!=4 or min(crop)<0 or min(crop[2:])<=0 or crop[0]+crop[2]>1 or crop[1]+crop[3]>1: parser.error("Use a normalized rectangle on a visual reference")
    if a.out.exists(): raise FileExistsError(a.out)
    groups={"reference":a.reference,"candidate":a.candidate,"foil":a.foil}
    results=[]; seen=set(); previews=[]
    for group,paths in groups.items():
        for f in paths:
            if not f.is_file():raise ValueError("Provide local input files")
            with f.open("rb") as stream: digest=hashlib.file_digest(stream,"sha256").hexdigest()
            if digest in seen:raise ValueError("Use distinct files for independent comparisons")
            seen.add(digest)
            if a.audio:
                m,idx,images=sound(f,a.start,a.seconds)
            else:
                m,idx,images=visual(f,a.start,a.samples,a.seconds,crop if group=="reference" else None)
            results.append(dict(group=group,file=f.name,sha256=digest,metrics=m,frames=idx))
            if a.audio:
                snippet=subprocess.check_output(["ffmpeg","-v","error","-nostdin","-ss",str(a.start),"-i",str(f.resolve()),"-t",str(a.seconds),"-vn","-ac","2","-ar","44100","-f","wav","pipe:1"])
                markup='<audio controls preload="none" src="data:audio/wav;base64,'+base64.b64encode(snippet).decode()+'"></audio>'
            else:markup="".join('<img src="'+x+'">' for x in images)
            previews.append((results[-1],markup))
    ref=results[:len(a.reference)]
    keys=sorted(set.intersection(*(set(r["metrics"]) for r in results)))
    center={k:float(np.median([row["metrics"][k] for row in ref])) for k in keys}
    for row in results:
        delta={k:round(row["metrics"][k]-v,4) for k,v in center.items()}
        row["differences"]=delta
        row["inspect"]=sorted(delta,key=lambda k:abs(delta[k]),reverse=True)[:3]
        row["meanAbsoluteDifference"]=round(float(np.mean(list(map(abs,delta.values())))),5)
    random.Random(a.seed).shuffle(previews)
    report=['''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio · Blind review</title>
<style>body{background:#12151a;color:#ecedf0;font:16px/1.5 system-ui;max-width:1100px;margin:auto;padding:3vw}h1{font-size:clamp(28px,5vw,64px);letter-spacing:-.05em;margin:0}b,summary{color:#d2f484}summary{cursor:pointer}section,details{padding:18px;border:1px solid #444;border-radius:12px;margin:18px 0}article{display:flex;gap:6px;flex-wrap:wrap}img,audio{flex:1;min-width:min(100%,280px);max-width:100%;object-fit:contain;image-rendering:auto}p{overflow-wrap:anywhere}textarea{box-sizing:border-box;width:100%;padding:10px;color:inherit;background:#1a2028;border:1px solid #505961;border-radius:5px;font:inherit}button{padding:12px;border:0;border-radius:7px;background:#d2f484}</style>
<b>AGENT CODE / STUDIO</b><h1>Blind review</h1><p>Guess the source family before revealing the key. What gives it away? Where does it drift? Write your observations, then save them before leaving.</p>''']
    answers=[]
    for i,(r,markup) in enumerate(previews,1):
        r["sample"]=i
        report.append(f'<section><p><b>Sample {i:02}</b></p><article>{markup}</article><p><textarea aria-label="Sample {i} notes" placeholder="Guess · strongest cue · first mismatch · next change"></textarea></p></section>')
        differences=" · ".join(f'{k} {r["differences"][k]:+.3f}' for k in r["inspect"])
        answers.append(f'<p>Sample {i:02} · {r["group"]} · {html.escape(r["file"])}<br>{differences}</p>')
    report.extend(['''<button onclick="save()">Save review notes</button><script>function save(){const a=document.createElement('a');a.download='review.txt';a.href=URL.createObjectURL(new Blob([Array.from(document.querySelectorAll('textarea'),(n,i)=>'Sample '+(i+1)+' · '+n.value).join('\\n')],{type:'text/plain'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}</script><details><summary>Reveal references and differences</summary><p>Largest signed differences from the median reference. Positive means more. These are inspection cues. Judge full motion and expression in the originals.</p>''',*answers,"</details>"])
    a.out.mkdir(mode=0o700,parents=True)
    (a.out/"review.html").write_text("".join(report),encoding="utf-8")
    (a.out/"report.json").write_text(json.dumps(dict(audio=a.audio,seconds=a.seconds,start=a.start,refCrop=crop,median=center,items=results),ensure_ascii=False,indent=2,allow_nan=False),encoding="utf-8")
    print(a.out/"review.html")
if __name__=="__main__":
    try: main()
    except Exception as error: sys.exit(str(error))

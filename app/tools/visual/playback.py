"""Portable, private comparison proxies. File names refer only to shuffled samples."""
import subprocess

def proxy(source, target, start, seconds, crop):
    filters=[]
    if crop:
        x,y,w,h=crop
        filters.append(f"crop=iw*{w}:ih*{h}:iw*{x}:ih*{y}")
    filters.append("scale=960:540:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=area")
    subprocess.run(["ffmpeg","-v","error","-nostdin","-n","-threads","1","-protocol_whitelist","file",
                    "-ss",str(start),"-i",str(source.resolve()),"-t",str(seconds),"-map","0:v:0","-an","-sn","-dn",
                    "-map_metadata","-1","-map_chapters","-1","-vf",",".join(filters),"-fps_mode","passthrough",
                    "-c:v","libx264","-threads","2","-preset","veryfast","-crf","17","-pix_fmt","yuv420p",
                    "-movflags","+faststart",str(target)],check=True)

def player(n):
    clips="".join(f'<figure><video src="sample-{i:02}.mp4" playsinline muted preload="auto"></video><figcaption>Sample {i:02}</figcaption></figure>' for i in range(1,n+1))
    return '''<style>
#clips{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:12px}
#clips figure{margin:0}#clips video{display:block;width:100%;aspect-ratio:16/9;background:#080b0f}
#controls{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:14px 0}
#controls input{flex:1;min-width:120px;accent-color:#d2f484}#controls output{font-variant-numeric:tabular-nums}
#controls button,#controls select{cursor:pointer;font:inherit;padding:8px 14px}
</style><div id="clips">'''+clips+'''</div>
<div id="controls"><button id="toggle" disabled>Play together</button><input id="seek" type="range" min="0" max="0" step="0.001" value="0" aria-label="Seek all samples" disabled>
<output id="clock">Loading clips…</output><select id="speed" aria-label="Playback speed"><option value="1">1×</option><option value="0.5">½×</option><option value="0.25">¼×</option></select></div>
<p>Silent previews share the shortest interval. Check exact frames in the originals.</p>
<script>
const videos=Array.from(document.querySelectorAll('#clips video'))
const [toggle,seek,clock,speed]=document.querySelector('#controls').children
let running=false, tick
const label=t=>{seek.value=t;clock.textContent=t.toFixed(3)+' s'}
function stop(){
  running=false
  cancelAnimationFrame(tick)
  videos.forEach(v=>v.pause())
  toggle.textContent='Play together'
}
function jump(t){videos.forEach(v=>v.currentTime=t);label(t)}
function update(){
  if(!running)return
  const t=videos[0].currentTime
  if(videos.some(v=>v.ended)||t>=Number(seek.max)){stop();label(Number(seek.max));return}
  for(const v of videos.slice(1))if(!v.seeking&&Math.abs(v.currentTime-t)>.09)v.currentTime=t
  label(t)
  tick=requestAnimationFrame(update)
}
function ready(){
  if(!videos.every(v=>Number.isFinite(v.duration)&&v.duration>0))return
  seek.max=Math.min(...videos.map(v=>v.duration))
  seek.disabled=toggle.disabled=false
  label(videos[0].currentTime)
}
function fail(){stop();clock.textContent='Check the local MP4s and browser playback.'}
for(const v of videos){v.onloadedmetadata=ready;v.onerror=fail}
ready()
seek.oninput=()=>{stop();jump(Number(seek.value))}
speed.onchange=()=>videos.forEach(v=>v.playbackRate=Number(speed.value))
toggle.onclick=async()=>{
  if(running){stop();return}
  if(Number(seek.value)>=Number(seek.max)-.001)jump(0)
  speed.onchange()
  running=true
  toggle.textContent='Pause'
  try{await Promise.all(videos.map(v=>v.play()));update()}catch(e){if(running)fail()}
}
</script>'''

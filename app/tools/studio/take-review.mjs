import {spawnSync} from "node:child_process"
import {existsSync,mkdirSync,writeFileSync} from "node:fs"
import {join,resolve} from "node:path"
import {parseArgs} from "node:util"
import {readShotClock,overviewMarks} from "./shot-clock.mjs"
import {input,videos} from "./assets.mjs"

const limit=7200
const help=`take-review GUIDE FINAL --out NEW_FOLDER [--at 9,12,17 | --shots shots.json]
Compare two trusted local movies with matching constant fps and timestamps (up to ${limit} frames).
Choose up to 12 zero-based frames. The sheet includes their neighbors. Picture only.`
const local=["-protocol_whitelist","file"]
const round=n=>+n.toFixed(5)
const ratio=value=>{
  const [a,b]=String(value).split("/")
  return Number(a)/Number(b)
}
function run(tool,args,input){
  const p=spawnSync(tool,["-v","error",...args],{input,timeout:180000,maxBuffer:90*1024*1024})
  if(p.error)throw p.error
  if(p.status!==0||p.stderr.length)throw Error(tool+" could not read the take. "+p.stderr.toString().slice(-400))
  return p.stdout
}
function timing(file){
  const {streams,frames}=JSON.parse(run("ffprobe",[...local,"-select_streams","V:0","-show_entries",
    "stream=avg_frame_rate,r_frame_rate,time_base:frame=pts_time,duration_time","-of","json","-i",file]))
  const stream=streams?.[0]
  if(!stream||!frames?.length)throw Error("Choose a movie with decoded video frames · "+file)
  if(frames.length>limit)throw Error("Trim both movies to the same interval of up to "+limit+" frames")
  const fps=ratio(stream.avg_frame_rate)||ratio(stream.r_frame_rate)
  if(!Number.isFinite(fps)||fps<=0)throw Error("Missing frame rate · export a constant fps movie · "+file)
  // Allow timestamp rounding in containers with millisecond clocks.
  const tolerance=Math.min(0.001,ratio(stream.time_base),0.49/fps)+0.000002
  const pts=frames.map(f=>Number(f.pts_time))
  for(const [i,t] of pts.entries()){
    if(!Number.isFinite(t)||(i&&t<=pts[i-1])||Math.abs(t-pts[0]-i/fps)>tolerance ||
       Math.abs(Number(frames[i].duration_time??1/fps)-1/fps)>tolerance)
      throw Error("Irregular PTS or duration at frame "+i+" · export at constant fps · "+file)
  }
  return {file,fps,pts,tolerance}
}
function align(a,b){
  if(a.pts.length!==b.pts.length)throw Error(`Decoded frame counts differ (${a.pts.length} vs ${b.pts.length}). Trim to the same frames.`)
  if(Math.abs(a.fps-b.fps)>1e-6)throw Error(`Frame rates differ (${a.fps} vs ${b.fps}). Export at the same fps.`)
  const i=a.pts.findIndex((t,i)=>Math.abs(t-b.pts[i])>Math.max(a.tolerance,b.tolerance))
  if(i>=0)throw Error(`PTS differ at frame ${i} (${a.pts[i]} vs ${b.pts[i]} s). Align both starts and export at the same fps.`)
}

// Passthrough preserves repeats and never manufactures a missing frame.
function decode(file,filter,frames,size){
  const data=run("ffmpeg",["-nostdin","-xerror",...local,"-an","-i",file,"-map","0:V:0","-an","-sn",
    "-vf",filter,"-fps_mode","passthrough","-pix_fmt","rgb24","-f","rawvideo","pipe:1"])
  if(data.length!==frames*size)throw Error("Unexpected decoded picture count · "+file)
  return data
}
function measure({file,pts}){
  const w=80,h=45,size=w*h*3
  const pixels=decode(file,`scale=${w}:${h}:flags=area`,pts.length,size)
  return pts.map((_,frame)=>{
    let edges=0,x=0,y=0,change=0
    const base=frame*size
    for(let i=0;i<size;i++){
      const k=base+i,u=Math.floor(i/3)%w,v=Math.floor(i/(3*w))
      const weight=(u?Math.abs(pixels[k]-pixels[k-3]):0)+(v?Math.abs(pixels[k]-pixels[k-3*w]):0)
      edges+=weight
      x+=u*weight
      y+=v*weight
      if(frame)change+=Math.abs(pixels[k]-pixels[k-size])
    }
    return {center:edges?[round(x/edges/w),round(y/edges/h)]:null,change:frame?change/(size*255):null}
  })
}
function compare(guide,final){
  const counts={guideRepeats:0,finalRepeats:0,finalHoldsDuringChange:0,possibleCuts:0}
  const checks=new Set()
  const rows=guide.map((a,frame)=>{
    const b=final[frame]
    const offset=a.center&&b.center?b.center.map((v,i)=>round(v-a.center[i])):null
    const cues=[]
    if(a.change===0)counts.guideRepeats++
    if(b.change===0)counts.finalRepeats++
    if(b.change===0&&a.change>0){
      if(!counts.finalHoldsDuringChange)checks.add(frame)
      counts.finalHoldsDuringChange++
      cues.push("Final repeats while guide changes")
    }
    if(a.change===0&&b.change>0)cues.push("Guide repeats while final changes")
    if(Math.max(a.change,b.change)>=0.12){
      if(!counts.possibleCuts)checks.add(frame)
      counts.possibleCuts++
      cues.push("Check cut or flash in "+(Math.min(a.change,b.change)>=0.12?"both":a.change>b.change?"guide":"final"))
    }
    return {frame,offset,guideChange:frame?round(a.change):null,finalChange:frame?round(b.change):null,cues,
      gap:Math.abs(a.change-b.change),distance:offset?Math.hypot(...offset):0}
  })
  const peak=key=>rows.reduce((best,row)=>row[key]>best[key]?row:best)
  const movement=peak("gap"),staging=peak("distance")
  if(movement.gap){
    movement.cues.push("Largest change difference")
    checks.add(movement.frame)
  }
  if(staging.distance){
    staging.cues.push("Largest edge center offset")
    checks.add(staging.frame)
  }
  return {rows,counts,checks}
}
function select({rows,checks},requested){
  const chosen=new Set()
  function around(frame){
    for(const i of [frame-1,frame,frame+1])if(rows[i])chosen.add(i)
  }
  for(const frame of new Set(requested)){
    rows[frame].cues.unshift("Requested check")
    around(frame)
  }
  checks.forEach(around)
  chosen.add(0)
  chosen.add(rows.length-1)
  chosen.add(Math.floor(rows.length/2))
  return rows.filter(r=>chosen.has(r.frame)).map(({gap,distance,...row})=>row)
}
// Fixed 5×7 labels keep headless and minimal FFmpeg builds independent of
// drawtext, fontconfig and the user's fonts. Only our own text is rendered.
const glyphs={
  G:[14,17,16,23,17,17,14],U:[17,17,17,17,17,17,14],I:[31,4,4,4,4,4,31],
  D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],
  N:[17,25,25,21,19,19,17],A:[14,17,17,31,17,17,17],L:[16,16,16,16,16,16,31],
  0:[14,17,19,21,25,17,14],1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],
  3:[30,1,1,14,1,1,30],4:[2,6,10,18,31,2,2],5:[31,16,16,30,1,1,30],
  6:[14,16,16,30,17,17,14],7:[31,1,2,4,8,8,8],8:[14,17,17,14,17,17,14],
  9:[14,17,17,15,1,1,14],"#":[10,10,31,10,31,10,10],
}
function label(pixels,stride,x,y,text) {
  for(const char of text){
    const bitmap=glyphs[char]
    if(bitmap)for(let row=0;row<7;row++)for(let col=0;col<5;col++){
      if(!(bitmap[row] & (16>>col)))continue
      const p=((y+row*2)*stride+x+col*2)*3
      pixels.fill(238,p,p+6)
      pixels.fill(238,p+stride*3,p+stride*3+6)
    }
    x+=12
  }
}
function sheet(files,rows){
  const filter="select='"+rows.map(r=>"eq(n,"+r.frame+")").join("+")+"',"+
    "scale='min(384,216*dar)':'min(216,384/dar)',setsar=1,pad=384:216:(ow-iw)/2:(oh-ih)/2"
  const size=384*216*3, width=772, height=rows.length*250-4
  const pixels=Buffer.alloc(width*height*3,Buffer.from([32,37,52]))
  for(const [side,file] of files.entries()){
    const data=decode(file,filter,rows.length,size)
    const x=side*388
    rows.forEach(({frame},i)=>{
      const y=i*250
      label(pixels,width,x+10,y+8,(side?"FINAL":"GUIDE")+"  #"+frame)
      for(let line=0;line<216;line++){
        const start=i*size+line*384*3
        data.copy(pixels,((y+30+line)*width+x)*3,start,start+384*3)
      }
    })
  }
  return run("ffmpeg",["-nostdin","-f","rawvideo","-s",width+"x"+height,"-pix_fmt","rgb24","-i","pipe:0",
    "-frames:v","1","-c:v","png","-f","image2pipe","pipe:1"],pixels)
}
function notes({frames,fps,counts,selected,shots}){
  return ["# Guide and final", "",`${frames} aligned frames at ${fps} fps. Frame numbers start at zero. Picture only.`,
    "",`Repeated transitions in guide / final · ${counts.guideRepeats} / ${counts.finalRepeats}. Final repeats during guide changes · ${counts.finalHoldsDuringChange}. Possible cuts · ${counts.possibleCuts}.`,
    ...(shots?["",shots.length+" planned shots · see review.json for every marked frame. The sheet samples up to 12 planned marks with neighbors. Use --at to inspect a specific contact or cut."]:[]),
    "", "Play both movies at speed. Step through each contact and check for sliding, gaps and delayed release. Across each cut compare screen direction, eyeline and pose.",
    "", "![Guide on the left and final on the right, ordered by frame](pairs.png)", "",
    "Offset is final minus guide RGB edge center as fractions of width and height, positive right and down. Flat frames have no center. Change is mean absolute RGB difference from the preceding frame on a 0–1 scale. A change of 0.12 or more suggests checking for a cut, flash or fast pan.",
    "", "Measurements use 80×45 thumbnails. Repeats mean identical thumbnails. Texture, camera and lighting can shift these cues. Verify subject movement and contact in the originals.",
    "", "| Frame | Offset x, y | Guide change | Final change | Inspect |","|---|---|---|---|---|",
    ...selected.map(r=>`| ${r.frame} | ${r.offset?.join(", ")??"—"} | ${r.guideChange??"—"} | ${r.finalChange??"—"} | ${r.cues.join(". ")} |`),""].join("\n")
}
export function reviewTake(args){
  if(args.includes("--help"))return help
  const str={type:"string"}
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{out:str,at:str,shots:str}})
  if(!values.out||positionals.length!==2)throw Error(help)
  const out=resolve(values.out)
  if(existsSync(out))throw Error("Choose a new output folder · "+out)
  if(values.at!==undefined&&!/^\d+(,\d+){0,11}$/.test(values.at))throw Error(help)
  if(values.shots!==undefined&&values.at!==undefined)throw Error(help)
  const files=positionals.map(f=>input(f,videos))
  const [guide,final]=files.map(timing)
  align(guide,final)
  const frames=guide.pts.length
  const shots=values.shots===undefined?undefined:readShotClock(values.shots,frames,guide.fps)
  const requested=shots?overviewMarks(shots):values.at?.split(",").map(Number)??[]
  if(requested.some(n=>n>=frames))throw Error("Choose --at frames from 0 to "+(frames-1))
  const result=compare(measure(guide),measure(final))
  const selected=select(result,requested)
  const report={guide:guide.file,final:final.file,frames,fps:guide.fps,start:guide.pts[0],requested,counts:result.counts,selected}
  if(shots)report.shots=shots.map(({start,end,marks})=>({start,end,checks:marks.map(frame=>{
    const {gap,distance,...row}=result.rows[frame]
    return row
  })}))
  const png=sheet(files,selected)
  if(!png.length)throw Error("Unable to make the frame sheet.")
  mkdirSync(out,{mode:0o700})
  const write=(name,data)=>writeFileSync(join(out,name),data,{flag:"wx",mode:0o600})
  write("pairs.png",png)
  write("review.json",JSON.stringify(report,null,2)+"\n")
  write("review.md",notes(report))
  return {summary:join(out,"review.md"),report,sheet:join(out,"pairs.png")}
}

// Local, picture-only reference measurements. A cut candidate is a cue to
// inspect two frames, never a claim about what the editor intended.
import {spawnSync} from "node:child_process"
import {statSync, writeFileSync} from "node:fs"
import {join,resolve} from "node:path"

const width=160, height=90, stride=width*height*3
const round=n=>+n.toFixed(4)
const average=values=>values.reduce((sum,n)=>sum+n,0)/values.length
const local=["-v","error","-protocol_whitelist","file,pipe"]
function run(cmd,args,input) {
  const result=spawnSync(cmd,args,{input,maxBuffer:90*1024*1024,timeout:180000})
  if(result.error)throw result.error
  if(result.status!==0)throw Error(cmd+" could not read picture data. "+result.stderr.toString().slice(-320))
  return result.stdout
}
const ratio=s=>{const [a,b]=String(s).split("/");return Number(a)/Number(b)}
export function probe(file,countFrames=false) {
  const path=resolve(file)
  if(!statSync(path).isFile())throw Error("Choose a local file.")
  const data=JSON.parse(run("ffprobe",[...local,...(countFrames?["-count_frames"]:[]),"-of","json","-show_entries",
    "format=duration:stream=codec_type,width,height,avg_frame_rate,duration,nb_frames,nb_read_frames","-i",path]))
  const v=data.streams.find(s=>s.codec_type==="video")
  if(!v)throw Error("A picture stream is required.")
  const duration=Number(v.duration??data.format?.duration)
  return {width:v.width,height:v.height,duration:duration>0?duration:0,
    fps:round(ratio(v.avg_frame_rate))||0,frames:Number(countFrames?v.nb_read_frames:v.nb_frames)||0,audio:data.streams.some(s=>s.codec_type==="audio")}
}
function measure(data,prev) {
  const gray=new Uint8Array(stride/3), palette=new Map()
  let delta=0,light=0,light2=0,saturation=0,edge=0,cx=0,cy=0,inside=0
  for(let i=0;i<gray.length;i++){
    const k=3*i,r=data[k],g=data[k+1],b=data[k+2]
    const l=gray[i]=(54*r+183*g+19*b)>>8
    const x=i%width,y=(i-x)/width
    light+=l
    light2+=l*l
    saturation+=Math.max(r,g,b)-Math.min(r,g,b)
    if(prev)delta+=Math.abs(r-prev[k])+Math.abs(g-prev[k+1])+Math.abs(b-prev[k+2])
    const weight=(x?Math.abs(l-gray[i-1]):0)+(y?Math.abs(l-gray[i-width]):0)
    edge+=weight
    cx+=weight*x/width
    cy+=weight*y/height
    if(x>=width/4&&x<width*.75&&y>=height/4&&y<height*.75)inside+=weight
    const color=((r>>5)<<6)|((g>>5)<<3)|(b>>5)
    palette.set(color,1+(palette.get(color)??0))
  }
  const n=gray.length
  const colors=[...palette].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([v])=>
    "#"+[6,3,0].map(shift=>(((v>>shift)&7)*32+16).toString(16).padStart(2,"0")).join(""))
  return {delta:round(delta/(stride*255)),luma:round(light/n/255),
    contrast:round(Math.sqrt(Math.max(0,light2/n-(light/n)**2))/255),
    chroma:round(saturation/n/255),edge:round(edge/(2*n*255)),center:round(inside/(edge||1)),
    centroid:[round(cx/(edge||1)),round(cy/(edge||1))],colors}
}

export function inspectPicture(file,count=12,range,countFrames=false) {
  if(!Number.isInteger(count)||count<3||count>48)throw Error("Use 3 to 48 overview samples.")
  const meta=probe(file,countFrames)
  const start=range?.start??0
  if(range && (!Number.isFinite(start)||start<0||start>=meta.duration||
     !Number.isFinite(range.seconds)||range.seconds<=0))
    throw Error("Use --start inside the video and a positive --seconds duration.")
  const duration=range?Math.min(range.seconds,meta.duration-start):meta.duration
  const seek=range?["-ss",String(start),"-t",String(duration)]:[]
  const hz=duration ? Math.min(1790/duration,Math.max(6,count/duration),meta.fps||24) : 0
  const filter=[hz?"fps="+hz+":round=up":null,"scale="+width+":"+height+":flags=area","setsar=1"].filter(Boolean).join(",")
  const data=run("ffmpeg",[...local,"-nostdin",...seek,"-i",resolve(file),"-an","-sn","-map","0:v:0","-vf",filter,
    "-frames:v",hz?"1800":"1","-pix_fmt","rgb24","-f","rawvideo","pipe:1"])
  if(!data.length||data.length%stride)throw Error("No complete frames decoded.")
  const frame=i=>data.subarray(i*stride,(i+1)*stride)
  const length=range?Math.min(data.length/stride,Math.ceil(duration*hz)):data.length/stride
  const rows=Array.from({length},(_,i)=>({index:i,time:hz?round(start+i/hz):0,...measure(frame(i),i?frame(i-1):null)}))
  const changes=rows.slice(1).map(r=>r.delta).sort((a,b)=>a-b)
  // A hard change against a shared background is often smaller than a
  // flash. Compare with the local rhythm as well as a global floor.
  const baseline=changes[Math.floor(changes.length/2)]||0
  const peaks=rows.filter(({index,delta})=>{
    if(index===0||delta<.068)return false
    const neighbors=rows.slice(Math.max(1,index-5),index+6).filter(r=>r.index!==index).map(r=>r.delta).sort((a,b)=>a-b)
    const median=neighbors[Math.floor(neighbors.length/2)]??baseline
    return delta>Math.min(Math.max(.10,baseline*1.95),median*1.8)
  })
  const cuts=[]
  for(const row of peaks.sort((a,b)=>b.delta-a.delta))
    if(!cuts.some(c=>Math.abs(c.index-row.index)<=Math.max(1,hz*.24)))cuts.push(row)
  const visible=new Set(Array.from({length:Math.min(count,rows.length)},(_,i)=>Math.round(i*(rows.length-1)/(Math.min(count,rows.length)-1||1))))
  for(const cut of cuts.slice(0,6)){visible.add(cut.index-1);visible.add(cut.index)}
  const overview=Array.from(visible).sort((a,b)=>a-b).map(i=>rows[i])
  const stats=Object.fromEntries(["luma","contrast","chroma","edge","center"].map(k=>[k,round(average(rows.map(row=>row[k])))]))
  stats.change=changes.length?round(average(changes)):0
  stats.held=changes.length?round(changes.filter(n=>n<.005).length/changes.length):1
  // Check for near-identical framing separated by a scene change. Use
  // sparse samples, then confirm candidates across every decoded pixel.
  const recurrences=[]
  for(const now of overview){
    const sample=frame(now.index)
    if(now.contrast<.06)continue
    for(const before of overview){
      if(now.time-before.time<1.5)break
      if(Math.abs(now.luma-before.luma)>.05||!cuts.some(c=>c.index>before.index && c.index<=now.index))continue
      const past=frame(before.index)
      let diff=0
      for(let k=0;k<stride;k++)diff+=Math.abs(sample[k]-past[k])
      if(diff/(stride*255)<.05){
        recurrences.push({first:before.time,repeat:now.time,difference:round(diff/(stride*255))})
        break
      }
    }
  }
  const report={meta,stats,recurrences,sampleHz:round(hz),decoded:rows.length,overview,
    possibleCuts:cuts.sort((a,b)=>a.time-b.time).map(row=>({at:row.time,change:row.delta}))}
  if(range)report.range={start,end:round(start+duration)}
  // Restore source aspect on the sheet. All metrics are computed before padding.
  const cols=Math.min(4,overview.length),lines=Math.ceil(overview.length/cols)
  const tiles=Buffer.concat(overview.map(row=>frame(row.index)))
  const fit=Math.min(320/meta.width,180/meta.height)
  const scale="scale="+Math.max(1,Math.round(meta.width*fit))+":"+Math.max(1,Math.round(meta.height*fit))
  const sheet=run("ffmpeg",["-v","error","-f","rawvideo","-s",width+"x"+height,"-pix_fmt","rgb24","-i","pipe:0","-vf",
    scale+",setsar=1,pad=320:180:(ow-iw)/2:(oh-ih)/2,tile="+cols+"x"+lines+":padding=4",
    "-frames:v","1","-vcodec","png","-f","image2pipe","pipe:1"],tiles)
  if(!sheet.length)throw Error("Unable to make the frame sheet.")
  return {report,sheet}
}
export function writePicture(dir,base,{report,sheet}) {
  const write=(ext,data)=>writeFileSync(join(dir,base+"."+ext),data,{flag:"wx",mode:0o600})
  write("png",sheet)
  write("json",JSON.stringify(report,null,2)+"\n")
  write("md",["# Picture study","![Selected frames]("+base+".png)",
    "Read across, then down. The overview includes frames around up to six large transitions. Verify each suspected cut at source speed. A flash or pan can also cause a large change.",
    ...(report.range?["Selected interval "+report.range.start+"–"+report.range.end+" seconds. Tile times are approximate offsets from the start of the original video."]:[]),
    "Sampled "+report.decoded+" frames at "+report.sampleHz+" Hz. "+report.possibleCuts.length+" possible cuts. Near holds occupy "+Math.round(report.stats.held*100)+"% of sampled transitions.",
    "| Tile | Seconds | Change | Edge centre x,y | Dominant colours |\n|---|---|---|---|---|\n"+
    report.overview.map((r,i)=>"| "+(i+1)+" | "+r.time+" | "+r.delta+" | "+r.centroid.join(", ")+" | "+r.colors.join(" ")+" |").join("\n"),
    ...(report.recurrences.length ? ["## Similar framing after a transition",
      "Check for deliberate callbacks or reused acting. Similar colours and backgrounds can trigger this check.",
      report.recurrences.map(r=>"- "+r.first+"s and "+r.repeat+"s").join("\n")] : []),
    "## Shot notes","For each line or story beat record the change in meaning, the new visual information and the reason to cut. Mark the supporting foot or prop, eyeline, major shapes and depth planes. Track these across the edit. Describe one deliberate difference in your original shot.",
    "The edge centre follows picture detail. It cannot identify an actor. Colours are approximate. No sound is extracted."].join("\n\n")+"\n")
}

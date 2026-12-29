import { clankerEnv } from "../env.mjs"
import {spawnSync} from "node:child_process"
import {existsSync,mkdirSync,writeFileSync} from "node:fs"
import {homedir} from "node:os"
import {join,resolve} from "node:path"
import {parseArgs} from "node:util"
import {input,images,videos,audio} from "./assets.mjs"
import {toolRoot} from "../catalog.mjs"

const str={type:"string"},flag={type:"boolean"},multi={...str,multiple:true,default:[]}
const time={start:str,seconds:str,crop:str}
const options={
  edit:{...time,layer:multi,audio:multi,mute:flag,gain:str,width:str},
  retarget:{...time,fps:str,render:flag,rig:str,map:str},
  detail:{object:multi,bevel:str,subdivide:str,turntable:flag}
}
const help={
  edit:"edit VIDEO [--start S --seconds S --crop W:H:X:Y --layer IMAGE_OR_VIDEO … --width PX --audio FILE … --gain 0.3 --mute] --out NEW_FOLDER",
  retarget:"retarget VIDEO [--start S --seconds S --crop W:H:X:Y --fps 24 --render | --rig SCENE.blend --map bones.json] --out NEW_FOLDER",
  detail:"detail SCENE.blend --object MESH … [--bevel WIDTH --subdivide 0..3 --turntable] --out NEW_FOLDER"
}

function number(value,min,max,integer=false){
  const n=Number(value)
  if(!String(value).trim()||!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))
    throw Error("Expected "+(integer?"integer ":"")+"in "+min+"…"+max+" · "+value)
  return n
}
function run(cmd,args){
  const p=spawnSync(cmd,args,{stdio:["ignore","inherit","inherit"],env:{...process.env,PYTHONDONTWRITEBYTECODE:"1"}})
  if(p.error)throw p.error
  if(p.status!==0)throw Error(cmd+" failed · inspect the output above")
}
function probe(file){
  const p=spawnSync("ffprobe",["-v","error","-protocol_whitelist","file","-of","json","-show_entries","stream=codec_type,width,height:format=duration",file],{encoding:"utf8"})
  if(p.error)throw p.error
  if(p.status!==0)throw Error(p.stderr)
  const {streams,format}=JSON.parse(p.stdout)
  return {video:streams.find(s=>s.codec_type==="video"),audio:streams.some(s=>s.codec_type==="audio"),duration:Number(format.duration)}
}
const encode=["-c:v","libx264","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart"]
function edit(job,info){
  const {source,start,seconds,crop,out,layers,sounds}=job
  const files=[source,...layers,...sounds]
  const args=["-v","error","-nostdin","-n","-ss",String(start)]
  for(const file of files)args.push("-protocol_whitelist","file","-i",file)
  const filters=["[0:v]"+(crop?"crop="+crop+",":"")+"setpts=PTS-STARTPTS[v0]"]
  layers.forEach((_,i)=>{
    const n=i+1
    filters.push("["+n+":v]setpts=PTS-STARTPTS,scale="+job.width+":-2[layer"+n+"]",
      "[v"+i+"][layer"+n+"]overlay=x="+(16+i*(job.width+16))+":y=H-h-16[v"+n+"]")
  })
  const tracks=[]
  if(info.audio&&!job.mute)tracks.push("[0:a]")
  sounds.forEach((_,i)=>{
    filters.push("["+(layers.length+i+1)+":a]asetpts=PTS-STARTPTS,volume="+job.gain+"[a"+i+"]")
    tracks.push("[a"+i+"]")
  })
  if(tracks.length)filters.push(tracks.join("")+"amix=inputs="+tracks.length+":normalize=0,alimiter=limit=0.95:latency=1[mix]")
  args.push("-filter_complex",filters.join(";"),"-map","[v"+layers.length+"]")
  if(tracks.length)args.push("-map","[mix]","-c:a","aac","-b:a","192k")
  const target=join(out,"edit.mp4")
  run("ffmpeg",[...args,"-t",String(seconds),...encode,target])
  const result=probe(target)
  if(!result.video||!result.duration)throw Error("Empty edit")
}
export function media(command,args){
  if(args.includes("--help"))return help[command]
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{...options[command],out:str}})
  if(!v.out||positionals.length!==1)throw Error(help[command])
  const out=resolve(v.out)
  const source=input(positionals[0],command==="detail"?[".blend"]:videos)
  const job={command,out,source}
  let info
  if(command==="detail"){
    if(!v.object.length||v.object.some(n=>!n.trim()))throw Error(help.detail)
    job.objects=[...new Set(v.object)]
    if(v.turntable){
      if(job.objects.length!==1)throw Error("Choose one mesh for a turntable")
      job.turntable=true
      job.fps=24
    }
    job.bevel=number(v.bevel??0.002,0,100)
    job.subdivide=number(v.subdivide??0,0,3,true)
    if(!job.bevel&&!job.subdivide)throw Error("Choose a nonzero bevel or subdivision")
  }else{
    info=probe(source)
    if(!info.video||!Number.isFinite(info.duration))throw Error("Use a video with a known duration")
    job.start=number(v.start??0,0,info.duration)
    const remaining=info.duration-job.start
    job.seconds=number(v.seconds??remaining,0.001,remaining+1e-6)
    if(v.crop){
      if(!/^\d+:\d+:\d+:\d+$/.test(v.crop))throw Error("Use --crop W:H:X:Y")
      const [w,h,x,y]=v.crop.split(":").map(Number)
      if(!w||!h||w%2||h%2||x+w>info.video.width||y+h>info.video.height)throw Error("Use even crop dimensions inside the image")
      job.crop=v.crop
    }
    if(command==="edit"){
      job.layers=v.layer.map(f=>input(f,[...images,...videos]))
      job.sounds=v.audio.map(f=>input(f,[...audio,...videos]))
      job.width=number(v.width??Math.max(2,Math.floor((Number(v.crop?.split(":")[0])||info.video.width)/8)*2),2,8192,true)
      job.gain=number(v.gain??0.3,0,4)
      job.mute=!!v.mute
    }else{
      job.fps=number(v.fps??24,1,60,true)
      if(Boolean(v.rig)!==Boolean(v.map)||(v.rig&&v.render))throw Error(help.retarget)
      if(v.rig){job.rig=input(v.rig,[".blend"]);job.map=input(v.map,[".json"])}
      job.render=!!v.render
      const home=clankerEnv("MEDIAPIPE_HOME")||join(homedir(),"ai-tools/mediapipe")
      job.model=resolve(clankerEnv("POSE_MODEL")||join(home,"models/pose_landmarker_full.task"))
      job.python=clankerEnv("MEDIAPIPE_PYTHON")||join(home,"bin/python")
      if(!existsSync(job.model))throw Error("Set CLANKER_POSE_MODEL to your local Pose Landmarker .task")
    }
  }
  mkdirSync(out,{mode:0o700})
  const file=join(out,"job.json")
  writeFileSync(file,JSON.stringify(job,null,2)+"\n",{flag:"wx",mode:0o600})
  if(command==="edit")edit(job,info)
  else{
    const script=name=>join(toolRoot,"studio",name+".py")
    if(command==="retarget")run(job.python,[script("capture"),file])
    const scene=command==="detail"?source:job.rig
    run("blender",["-b","--factory-startup","--disable-autoexec",...(scene?[scene]:[]),"--python-exit-code","1","-P",script(command),"--",file])
    if(job.render||job.turntable)run("ffmpeg",["-v","error","-nostdin","-n","-framerate",String(job.fps),"-start_number","1","-i",join(out,"frames/%04d.png"),...encode,join(out,job.turntable?"turntable.mp4":"preview.mp4")])
  }
  return out
}

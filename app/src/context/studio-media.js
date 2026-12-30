// Only a previously catalogued, unchanged file can reach a decoder. Media
// stays local to the game. Child processes receive a descriptor, never a URL.
import {setTimeout as wait} from "node:timers/promises"
import {spawn} from "node:child_process"
import {open} from "node:fs/promises"
import path from "node:path"
import {findBinary} from "./platform.js"
import {openScreen} from "./workscope.js"
import {renderModel} from "./studio-model.js"

const formats = {
  image:"png_pipe,jpeg_pipe,bmp_pipe,tiff_pipe,webp_pipe,mov,mp4,m4a,3gp,3g2,mj2,avif",
  gif:"gif,apng", video:"mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi",
  audio:"wav,ogg,mp3,mov,mp4,m4a,3gp,3g2,mj2,aac,flac",
}
const pixels = (w,h) => w*h*4
const background = 0xff241910
function run(name,args,signal,stdio,timeout) {
  signal?.throwIfAborted()
  const exe=findBinary(name)
  if(!exe)throw Error("Missing "+name)
  const child=spawn(exe,args,{stdio,windowsHide:true,timeout,killSignal:"SIGKILL",
    env:{...process.env,LC_ALL:"C",AV_LOG_FORCE_NOCOLOR:"1"}})
  const stop=()=>child.kill("SIGKILL")
  signal?.addEventListener("abort",stop,{once:true})
  const done=new Promise(resolve=>{
    child.once("error",()=>resolve(false))
    child.once("close",code=>{
      signal?.removeEventListener("abort",stop)
      resolve(code===0)
    })
  })
  return {child,stop,done}
}

async function collect(name,args,handle,signal,max) {
  // A separate open file description prevents probes from advancing the
  // position used by the video decoder. Native Studio runs on Linux.
  const input=await open("/proc/self/fd/"+handle.fd,"r")
  let proc
  try {
    proc=run(name,args,signal,["ignore","pipe","ignore",input.fd],12000)
    const pieces=[]
    let length=0
    for await(const part of proc.child.stdout) {
      if((length+=part.length)>max)throw Error("Preview exceeds limit")
      pieces.push(part)
    }
    if(!await proc.done)throw Error("Cannot read preview")
    return Buffer.concat(pieces,length)
  } finally { proc?.stop(); await input.close() }
}

async function pdf(handle,{page=0,frame,signal},width,height) {
  const descriptor="/proc/self/fd/3"
  const info=await collect("pdfinfo",[descriptor],handle,signal,131072)
  const pages=Number(info.toString().match(/^Pages:\s+(\d+)/m)?.[1])
  if(!Number.isSafeInteger(pages)||!pages)throw Error("Invalid PDF")
  const number=String(Math.max(1,Math.min(pages,Math.trunc(page)+1)))
  const data=await collect("pdftoppm",["-singlefile","-f",number,"-l",number,"-scale-to",String(width),descriptor],handle,signal,width*width*3+256)
  const header=data.toString("ascii",0,64).match(/^P6\s+(\d+)\s+(\d+)\s+255\n/)
  const w=Number(header?.[1]), h=Number(header?.[2])
  if(!header||!w||!h||data.length!==header[0].length+w*h*3)throw Error("Invalid page")
  const out=Buffer.alloc(pixels(width,height))
  new Uint32Array(out.buffer,out.byteOffset,width*height).fill(background)
  const scale=Math.min(width/w,height/h)
  const dw=Math.round(w*scale),dh=Math.round(h*scale)
  const left=(width-dw)>>1,top=(height-dh)>>1
  for(let y=0;y<dh;y++) {
    const row=header[0].length+Math.min(h-1,Math.floor(y/scale))*w*3
    for(let x=0;x<dw;x++) {
      const i=row+Math.min(w-1,Math.floor(x/scale))*3,j=((y+top)*width+x+left)*4
      out[j]=data[i];out[j+1]=data[i+1];out[j+2]=data[i+2]
    }
  }
  await frame(out)
  return {pages}
}

// Draw real sample peaks, grouped into pairs of pixels, around the centre.
function waveform(bytes,w,h) {
  const out=Buffer.alloc(pixels(w,h))
  const canvas=new Uint32Array(out.buffer,out.byteOffset,w*h)
  canvas.fill(background)
  const columns=Math.floor((w-32)/4),mid=h>>1
  const samples=Math.floor(bytes.length/4)
  for(let i=0;i<columns;i++) {
    let peak=0
    for(let j=Math.floor(i*samples/columns);j<Math.floor((i+1)*samples/columns);j++)
      peak=Math.max(peak,Math.abs(bytes.readInt16LE(4*j)),Math.abs(bytes.readInt16LE(4*j+2)))
    const size=1+Math.round(Math.sqrt(peak/32768)*h*0.42)
    for(let y=mid-size;y<mid+size;y++) {
      const offset=y*w+16+i*4
      canvas[offset]=canvas[offset+1]=Math.abs(y-mid)>h*0.24?0xff83b2fa:0xffe6ce6d
    }
  }
  return out
}

function outputSound(stream,signal) {
  // Decode once. Only raw stereo PCM goes to the sound device. A missing
  // output device must not interrupt a video or block its decoder pipe.
  let player
  if(findBinary("mpv"))player=run("mpv",["--no-config","--load-scripts=no","--no-terminal","--no-video",
    "--demuxer=rawaudio","--demuxer-rawaudio-format=s16le","--demuxer-rawaudio-rate=48000",
    "--demuxer-rawaudio-channels=stereo","--cache=no","--audio-buffer=0.1","-"],signal,["pipe","ignore","ignore"])
  else if(findBinary("pw-play"))player=run("pw-play",["--raw","--rate=48000","--channels=2","--format=s16","-"],
    signal,["pipe","ignore","ignore"])
  if(!player){stream.resume();return}
  player.child.stdin.on("error",()=>stream.resume())
  player.child.once("close",()=>stream.resume())
  stream.pipe(player.child.stdin)
  return player
}

const inputArgs=kind=>["-v","error","-max_alloc","268435456","-protocol_whitelist","fd",
  "-format_whitelist",formats[kind],"-fd","3","-i","fd:"]
async function decode(handle,kind,{signal,frame,preview},width,height) {
  const audio=kind==="audio", motion=kind==="video"||kind==="gif"
  const once=preview||!motion&&!audio
  let sound=audio&&!preview
  if(kind==="video"&&!preview && findBinary("ffprobe")) {
    const probe=await collect("ffprobe",[...inputArgs(kind),"-select_streams","a:0","-show_entries","stream=codec_type","-of","csv=p=0"],handle,signal,4096)
    sound=probe.toString().trim()==="audio"
  }
  const filters=[...(!once?["fps=15"]:[]),
    "scale="+width+":"+height+":force_original_aspect_ratio=decrease:flags=lanczos",
    "pad="+width+":"+height+":(ow-iw)/2:(oh-ih)/2:color=0x101924"]
  const pcm=["-map","0:a:0","-ac","2","-ar","48000","-f","s16le"]
  const args=["-nostdin","-filter_threads","1","-threads","2",...(!once?["-readrate","1"]:[]),...inputArgs(kind)]
  if(!audio)args.push("-map","0:v:0","-vf",filters.join(","),"-threads","1",...(once?["-frames:v","1"]:[]),
    "-pix_fmt","rgba","-f","rawvideo","pipe:1")
  else args.push(...pcm,...(preview?["-t","0.25"]:[]),"pipe:1")
  if(sound&&!audio)args.push(...pcm,"pipe:4")
  const proc=run("ffmpeg",args,signal,["ignore","pipe","ignore",handle.fd,sound&&!audio?"pipe":"ignore"],once?12000:0)
  const {stdout,stdio}=proc.child
  const size=audio?19200:pixels(width,height)
  let player,received=0,offset=0,buffer=Buffer.allocUnsafe(size),startTime
  async function publish(data) {
    // FFmpeg can decode the first half-second as a burst even with readrate.
    // Present on the same clock as 48 kHz audio, including short GIFs.
    startTime ??= performance.now()
    const delay=startTime+received*(audio?100:1000/15)-performance.now()
    if(!once && delay>1)await wait(delay,undefined,{signal})
    if(!once || !received)await frame(audio?waveform(data,width,height):data)
    received++
  }
  try {
    if(sound)player=outputSound(audio?stdout:stdio[4],signal)
    for await(const chunk of stdout) {
      signal?.throwIfAborted()
      let start=0
      while(start<chunk.length) {
        const length=Math.min(size-offset,chunk.length-start)
        chunk.copy(buffer,offset,start,start+length)
        start+=length
        offset+=length
        if(offset!==size)continue
        await publish(buffer)
        offset=0
        buffer=Buffer.allocUnsafe(size)
      }
    }
    if(audio&&offset>=4)await publish(buffer.subarray(0,offset))
    if(!await proc.done||!received)throw Error("No playable frames")
    if(player)await player.done
  } finally { proc.stop();player?.stop() }
}

export async function renderStudioMedia(source,options) {
  const {signal,frame,zoom,angle=0}=options
  signal?.throwIfAborted()
  const {entry,root,kind}=source
  if(!entry||entry.kind!==kind||!Object.hasOwn(formats,kind)&&kind!=="pdf"&&kind!=="model")
    throw Error("Unsupported media")
  const opened=await openScreen(root,entry)
  if(!opened)throw Error("Capture changed")
  const {handle}=opened
  const scale=zoom&&["image","pdf","model"].includes(kind)?3:1
  const width=544*scale,height=306*scale
  try {
    signal?.throwIfAborted()
    if(kind==="pdf")return await pdf(handle,options,width,height)
    if(kind==="model") {
      const extension=path.extname(entry.name).slice(1).toLowerCase()
      const rgba=await renderModel({handle,extension,width,height,angle,signal})
      if(!Buffer.isBuffer(rgba)||rgba.length!==pixels(width,height))throw Error("Invalid model frame")
      await frame(rgba)
    } else await decode(handle,kind,options,width,height)
  } finally { await handle.close() }
}

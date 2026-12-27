// Audio never crosses the game bridge. One scalar per 32 ms is enough for
// the jaw animation, including pauses and playback after a seek.
const step=32
export function speechLevels(pcm, rate=16000, channels=1) {
  if (!Buffer.isBuffer(pcm) || !Number.isInteger(rate) || rate<8000 || rate>192000 ||
      !Number.isInteger(channels) || channels<1 || channels>8 || pcm.length>64*1024*1024) return []
  const frames=Math.floor(pcm.length/2/channels)
  const width=Math.max(1,Math.floor(rate*step/1000))
  const levels=[]
  let peak=.04
  for(let i=0;i<frames;i+=width) {
    const end=Math.min(frames,i+width)
    let sum=0,count=0
    for(let n=i;n<end;n+=Math.max(1,Math.floor(rate/12000))) {
      for(let channel=0;channel<channels;channel++) {
        const sample=pcm.readInt16LE((n*channels+channel)*2)/32768
        sum+=sample*sample
        count++
      }
    }
    const rms=Math.sqrt(sum/(count||1))
    peak=Math.max(peak,rms)
    levels.push(rms)
  }
  return levels.map(x=>Math.min(100,Math.round(112*Math.sqrt(Math.max(0,x-.004)/peak))))
}

export function wavLevels(wave) {
  if(!Buffer.isBuffer(wave) || wave.length<44 || wave?.toString("ascii",0,4)!=="RIFF" || wave.toString("ascii",8,12)!=="WAVE")return []
  let rate=0,channels=0
  for(let at=12;at+8<=wave.length;) {
    const name=wave.toString("ascii",at,at+4)
    const length=wave.readUInt32LE(at+4)
    const base=at+8
    if(length>wave.length-base)return []
    if(name==="fmt " && length>=16) {
      if(wave.readUInt16LE(base)!==1 || wave.readUInt16LE(base+14)!==16)return []
      channels=wave.readUInt16LE(base+2)
      rate=wave.readUInt32LE(base+4)
    }
    if(name==="data" && rate)return speechLevels(wave.subarray(base,base+length),rate,channels)
    at=base+length+(length%2)
  }
  return []
}

let current
let timer
const subscribers=new Set()
function broadcast(value) {
  for(const send of subscribers)send(value)
}
function tick() {
  if(!current)return
  const i=Math.floor((performance.now()-current.start)/step)
  if(i>=current.levels.length)return finish(current)
  const amplitude=current.levels[Math.max(0,i)]||0
  if(current.value!==amplitude){current.value=amplitude;broadcast(amplitude)}
}
function finish(job) {
  if(job!==current)return
  clearInterval(timer)
  current=undefined
  broadcast(0)
}
export function beginSpeech(levels,seconds=0) {
  if(current)finish(current)
  if(!levels?.length || !subscribers.size)return ()=>{}
  const job=current={levels,start:performance.now()-1000*Math.max(0,Number(seconds)||0),value:-1}
  timer=setInterval(tick,step)
  timer.unref?.()
  tick()
  return ()=>finish(job)
}
export function followSpeech(send) {
  subscribers.add(send)
  if(current)send(current.value)
  return ()=>{
    subscribers.delete(send)
    if(!subscribers.size && current)finish(current)
  }
}
export function needsSpeechLevels(){return subscribers.size>0}

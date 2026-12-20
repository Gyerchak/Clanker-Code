import {createHash} from "node:crypto"
import {arrange, keys, random, validate} from "../audio/score.js"
import {soundDirection} from "./direction.mjs"

// Each sketch is a seed for an original arrangement. Tempo and orchestration are
// chosen independently of the variation seed. Chords and melody share a mode.
const modes = {
  dorian:[0,2,3,5,7,9,10], bright:[0,2,4,6,7,9,11], major:[0,2,4,5,7,9,11],
  minor:[0,2,3,5,7,8,10], shadow:[0,1,3,5,7,8,10], open:[0,2,4,5,7,9,10],
}
const treatments = [
  // Mode, pattern of roots in scale degrees, lead gate, drum level, velocity accent
  ["Realism|Live action|Fantastic art|lucamaxxim|Tarot|Fallout","shadow",[0,0,1,0,3,1,4,0],.93,.22,9],
  ["Virtual music|Visual novels|Sandbox games|Western animation","bright",[0,4,1,5,3,0,1,0],.54,.78,15],
  ["My Little Pony|Life sims|Animated features|Star Stable Online","major",[0,3,1,4,5,3,4,0],.84,.6,12],
  ["League Worlds|Team action games|Transformers|Strategy games|Superhero animation|Comics|JoJo","minor",[0,5,2,6,3,5,4,0],.68,1,20],
  ["Heroes III|Heroes V|Middle-earth|Historical games|Central Asia|Andes|Eastern European animation|Political art history","open",[0,3,4,0,5,3,6,0],.79,.65,13],
]
export function sketch(style,options={}) {
  const cue=soundDirection(style)
  const {bars=8,key="D",seed=42,bpm=cue.bpm}=options
  if(!Number.isInteger(bars)||bars<1||bars>32||!Number.isInteger(bpm)||bpm<60||bpm>200||
     !keys.includes(key)||!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error("Use 1–32 bars, 60–200 BPM, a sharp or natural key and a 32-bit unsigned seed")
  const salt=createHash("sha256").update(style?.slug||"brief").digest().readUInt32LE(0)
  const mixSeed=(seed^salt)>>>0
  const score=arrange({style:cue.preset,bars,key,seed:mixSeed,bpm})
  const [,mode,roots,gate,drums,accent]=treatments.find(([families])=>families.split("|").includes(style?.category))??
    ["","dorian",[0,0,3,4,5,3,6,0],.87,.69,14]
  const intervals=modes[mode], rand=random(mixSeed)
  const scale=d=>intervals[(d%7+7)%7]+12*Math.floor(d/7)
  const tonic=36+keys.indexOf(key)
  const bar=4*score.ppq, motif=[0,2,4,3,1,0].map((n,i)=>i===0?0:n+Math.floor(rand()*3)-1)
  const root=b=>b===bars-1?0:roots[b%8]
  const tracks=score.tracks
  for(const name of ["kick","snare","hats"]){
    tracks[name]=tracks[name].filter(([at])=>!(drums<.3 && (name==="hats" || at%bar!==0)))
    for(const n of tracks[name])n[3]=Math.max(1,Math.round(n[3]*drums))
  }
  for(const n of tracks.bass){
    const r=root(Math.floor(n[0]/bar))
    n[1]=tonic+scale(r+(n[0]%bar?4:0))
    n[3]=Math.round(n[3]*(drums < .3 ? .63 : .9))
  }
  let i=0
  for(const n of tracks.chords) {
    const b=Math.floor(n[0]/bar),r=root(b)
    const voice=[0,2,4,7][i++%4]
    n[1]=tonic+12+scale(r+voice)
    if(r>3 && voice>=4)n[1]-=12
  }
  let prev=-1
  tracks.lead=tracks.lead.filter(note=>{
    const b=Math.floor(note[0]/bar), pos=note[0]%bar
    if(b!==prev){prev=b;i=0}
    const degree=motif[i++%motif.length]
    const end=b===bars-1
    if(!end && b%8===6 && pos>0)return false
    const answer=b%4===1||b%4===3
    const move=answer && pos>0?4-degree:degree
    note[1]=tonic+24+scale(end&&pos>=960?0:root(b)+move)
    if(note[1]>84)note[1]-=12
    note[2]=Math.max(1,Math.round(note[2]*(end&&pos>=960?1:gate)))
    note[3]=Math.min(120,Math.round(note[3]*.87)+(pos%960===0?accent:0))
    return true
  })
  score.direction={style:style?.slug??null,mode,seed,method:cue.method}
  validate(score)
  return score
}

export function vocal(score,{singer,phonemizer,lyrics,transpose=0}){
  validate(score)
  if(!singer?.trim()||!lyrics?.trim()||!Number.isInteger(transpose))throw Error("Supply --singer ID and --lyrics with space-separated syllables")
  const syllables=lyrics.trim().split(/\s+/)
  if(syllables.length!==score.tracks.lead.length && syllables.length!==1)
    throw Error("Use one vowel for a study, or exactly "+score.tracks.lead.length+" syllables")
  const notes=score.tracks.lead.map(([tick,n,length],i)=>{
    const midi=n+transpose
    if(midi<0||midi>127)throw Error("Outside the MIDI range")
    return {tick,length,midi,lyric:syllables[i%syllables.length]}
  })
  return {title:"Vocal study",bpm:score.bpm,tracks:[{singer,phonemizer,notes}]}
}

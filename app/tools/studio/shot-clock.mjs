// Treat shot data as inert, whole-frame observations in the director format.
// Cut ranges are half-open. All marks use the same zero-based movie clock.
import {lstatSync,readFileSync} from "node:fs"

export function readShotClock(file,frames,fps) {
  const stat=lstatSync(file)
  if(!stat.isFile() || stat.size>4*1024*1024)throw Error("Choose a regular shot list up to 4 MiB.")
  const plan=JSON.parse(readFileSync(file,"utf8"))
  if(plan?.frames!==frames||plan.fps!==fps)throw Error("The shot list must match the decoded frame count and fps.")
  const shots=plan.shots
  if(!Array.isArray(shots)||!shots.length||shots.length>frames||shots[0]?.start!==0)
    throw Error("Start the shot list at frame zero.")
  return shots.map((shot,index)=>{
    const start=shot?.start, end=index+1<shots.length?shots[index+1]?.start:frames
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>frames)
      throw Error("Check shot order at shot "+(index+1))
    if(!Array.isArray(shot.check??[]) || !Array.isArray(shot.beats??[]))throw Error("Expected check and beats lists.")
    const marks=[start,...(shot.hero===undefined?[]:[shot.hero]),...(shot.check??[]),...(shot.beats??[]).map(b=>b?.frame),end-1]
    if(marks.some(n=>!Number.isInteger(n)||n<start||n>=end))throw Error("Check marks outside shot "+(index+1))
    return {start,end,marks:[...new Set(marks)].sort((a,b)=>a-b)}
  })
}

// The sheet stays a manageable size for long films. The JSON retains all
// requested cuts and marks, including those between the sampled shots.
export function overviewMarks(shots){
  const all=[...new Set(shots.flatMap(s=>s.marks))]
  if(all.length<=12)return all
  const cuts=shots.slice(1).map(s=>s.start)
  const pool=cuts.length>=12?cuts:all
  return Array.from({length:12},(_,i)=>pool[Math.round(i*(pool.length-1)/11)])
}

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { midi, validate } from "./score.js"
import { song } from "./synth.js"

export function exportSong(dir,score) {
  validate(score)
  mkdirSync(dir)
  mkdirSync(join(dir,"stems"))
  writeFileSync(join(dir,"score.json"),JSON.stringify(score,null,2)+"\n",{flag:"wx"})
  writeFileSync(join(dir,"arrangement.mid"),midi(score),{flag:"wx"})
  const { tracks,...metadata } = score
  return { ...metadata,...song(dir,score),stems:Object.keys(tracks),midi:"arrangement.mid",preview:"mix.wav" }
}

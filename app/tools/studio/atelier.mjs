// Run from the checkout with node tools/studio/atelier.mjs NEW_DIRECTORY [900 910 ...]
import {execFileSync} from "node:child_process"
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs"
import {join, resolve} from "node:path"
import {productionStudy} from "./study.mjs"

const probes = new Map(`900 Ticket silhouette against the stair and sleeve
901 Falling petal against the cuff hatching
902 Window, locket and shifting reflected sliver
903 Coil spread above a rim-lit pivot
904 Separation between the paired hanging points
905 Reflected glove spacing across the seam
906 Lifted hem line above the curb
907 Stretch from the pin to the right of the frame
908 Cape occlusion versus the reflected seal
909 Brim crossing a hoop against the ramp
910 Rib intersections and a moving basket
911 Tracery curves against a darkening floor
912 Depth of arch orders and door coverage
913 Vent hinge and the return of a loose curve
914 Needle angle before the dark center opens
915 Moving pier against a narrowing umbrella
916 Board occlusion between mullions
917 Closing gap between parcel and receiving arm
920 Bowl position across the courtyard grid
921 Opening map below three grouped heads
922 Occlusion in a small reflected rectangle
923 Sash displacement in a vertical group
924 Reaching hand and falling drop
925 Vertical clearance under the bough
926 Oar rotation across horizontal marks
927 Umbrella tilt across slanting rain
928 Blade separation around a single fixed pivot
930 Radial spacing of twelve figures
931 Alignment of the key bow and eye
932 Arm extension while the coil stays fixed
933 Path and branch displacement relative to the canopy
934 Held head and changing stamp clearance
935 Shifting load above planted feet
936 Canoe displacement over a dotted light field
937 Fish travel and lengthening painted traces
938 Growth of a cleared print within a grain field
939 Forked scratch crossing a colored bar
940 Spool size and slack at the entry
941 Traveler position under the two profiles
942 Moving shadow against a tiny figure
943 Changing distance between two figures beside a root
944 Moving group relative to the raised support
950 Arch clearance beside a seated face
951 Bridge tilt and painted wing
952 Lifted corner against a patterned strip
953 Cord displacement below a raised lip
954 Highlight travel across patterned stone
955 Negative spaces around the central stem
956 Number of impressions behind the cylinder
957 Curvature of a band bearing repeated animals
958 Dark backing visible between pale ribs
959 Reflected sliver moving around a black cup
960 Glare crossing a radial pattern
961 Transfer centered between two profiles
962 Light position relative to paired bosses
963 Silhouette of the inclined figure
964 Gold silhouette rotating from a fabric fold
965 Tiny clip against an oversized jaw
966 Increasing orbital density within equal cells
967 Opposed movements of gaze and hand
968 Passing attraction, head turn and ear lift
969 Top-heavy shear across stacked pancakes
970 Trapdoor angle relative to the descending face
972 Moving floor reflection and dancer lean
973 Separation of offset silhouettes
974 Peeling silhouette against its outline
975 Opening lane and red jacket marks
976 Slider displacement across the window grid
977 One displaced lid among closed cans
978 Print position against a fixed crease
980 Banner diagonal across a receding bridge
981 Pale figure crossing red repeats on dark cloth
982 Layered print scale, wrench and repeated openings
983 Rule extension against stationary trees
984 Forearm angle beneath floating discs
985 Near stance against a second figure and seed heads
986 Side tiles and moving squares near the boot`.split("\n").map(line => [Number(line.slice(0,3)),line.slice(4)]))

const range = (first, last) => Array.from({length: last - first + 1}, (_, i) => first+i)
const ids = [...range(900,917), ...range(920,928), ...range(930,944),
  ...range(950,970), ...range(972,978), ...range(980,986)]
const [destination, ...subset] = process.argv.slice(2)
if (!destination || subset.some(id => !ids.includes(Number(id)))) {
  throw Error("Use node tools/studio/atelier.mjs NEW_DIRECTORY [900 910 ...]")
}
const out = resolve(destination)
const styles = resolve(import.meta.dirname, "../../agents/10-creative-style")
const files = readdirSync(styles)
const subjects = ids.filter(id => !subset.length || subset.includes(String(id))).map(id => {
  const name = files.find(file => file.startsWith(id+"-") && file.endsWith(".md"))
  if (!name) throw Error("Missing profile "+id)
  const body = readFileSync(join(styles,name),"utf8")
  const recipe = productionStudy({body})
  if (!recipe) throw Error("Missing study "+id)
  const slug = name.slice(4,-3)
  if (!/^[a-z0-9-]+$/.test(slug)) throw Error("Invalid slug "+slug)
  return {id, slug, probe:probes.get(id), title:body.match(/^title: (.+)$/m)[1],
    question:body.match(/\*\*Direction test\.\*\* (.+)/)?.[1] || recipe.repair, recipe}
})

mkdirSync(out, {mode:0o700})
const bin = join(out,"atelier")
const flags = execFileSync("pkg-config",["--cflags","--libs","cairo"],{encoding:"utf8"}).trim().split(/\s+/)
execFileSync("g++",["-std=c++23","-Wall","-Wextra","-O1",join(import.meta.dirname,"atelier.cpp"),"-o",bin,...flags])
const limit = "Three original flat drawings per exercise test selected shapes, grouping and pose changes. The written study is a target. Material finish, full action, physical continuity and resemblance to external sources require separate review."
const cards = []
const html = text => text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
for (const item of subjects) {
  const {slug,id,title,recipe,question} = item
  const cwd = join(out,slug)
  mkdirSync(cwd)
  const data = execFileSync(bin,[String(id),...recipe.palette],{cwd,encoding:"utf8"})
  item.exposures = data.trim().split("\n").map((row,i)=>{
    const [range,edges,changed] = row.split(" ").map(Number)
    const flags = []
    if (range < 55) flags.push("narrow value range")
    if (edges < 400) flags.push("few strong edges")
    if (i && changed < 120) flags.push("small pose change")
    return {image:slug+"/"+i+".png",range,edges,changed:i ? changed : null,flags}
  })
  const flags = item.exposures.flatMap(e => e.flags)
  cards.push(`<article><h2>${id} · ${html(title)}</h2>
  <div>${item.exposures.map(e=>`<img alt="Drawing for ${id}" src="${e.image}">`).join("")}</div>
  <p>Drawing study · ${html(item.probe)}</p><p>Full brief · ${html(question)} <b>${flags.join(", ")}</b></p>
  <details><summary>Study target and measurements</summary>
  <p>${html(recipe.construction)} ${html(recipe.motion)}</p><p>${html(recipe.repair)}</p>
  <pre>${item.exposures.map(e=>`Range ${e.range}   Edges ${e.edges}   Changed ${e.changed ?? "—"}`).join("\n")}</pre></details></article>`)
}
const metrics = "Range measures the 1st to 99th percentile span of 8-bit luma. Edges count pixels differing by over 30 from the left or upper neighbor. Changed counts pixels differing by over 12 from the previous drawing. Flags mark ranges below 55, fewer than 400 edges or fewer than 120 changed pixels. These are inspection prompts."
writeFileSync(join(out,"report.json"),JSON.stringify({limit,metrics,subjects},null,2)+"\n")
writeFileSync(join(out,"index.html"),`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Atelier</title>
<style>body{background:#16191d;color:#edece9;font:16px/1.5 system-ui;margin:4vw auto;max-width:1280px;padding:1em}div{display:flex;gap:.5%}img{width:33%}article{margin:3em 0}b{color:#f3be75}summary{cursor:pointer}</style>
<h1>Atelier · ${subjects.length} studies</h1><p>${limit}</p><p>${metrics}</p>${cards.join("\n")}`)
execFileSync("magick",["montage", ...subjects.map(s=>s.exposures[1].image),
  "-tile",Math.min(subjects.length,7)+"x","-geometry","184x104+2+2","-background","#16191d","montage.png"],{cwd:out})
console.log(JSON.stringify({out,count:subjects.length,flags:subjects.filter(s=>s.exposures.some(e=>e.flags.length)).map(s=>s.id)}))

"use strict"
// File-compatible demo. All clocks use simulation time, including effects
// and cooldowns, so pausing freezes the full encounter.
const $ = id => document.getElementById(id)
const elements = [
  { title:"Wind", name:"The Skyweaver", role:"Agility", color:"#8af1ca", speed:1.35,
    desc:"Glide between strikes. Swift movement lets you slip out of marked ground.",
    moves:["Gale needle","Air curtain","Second wind","Tempest"],
    path:"M4 20H32C45 20 45 4 35 4C26 4 26 15 33 14M7 25H39C46 25 48 17 42 17M4 30H27C41 30 39 44 31 44C22 44 23 34 29 36M9 15H20C29 15 25 6 19 10" },
  { title:"Water", name:"The Tidekeeper", role:"Restoration", color:"#86d5ff", heal:28,
    desc:"Outlast the rival. Restore extra vitality each time you draw from the spring.",
    moves:["Riptide","Reef wall","Deep spring","Maelstrom"],
    path:"M24 3C19 14 7 19 7 29A17 17 0 0 0 41 29C41 18 29 13 24 3ZM8 32C13 22 22 19 30 27C35 32 40 28 40 24M13 35C15 29 22 27 25 31C29 36 22 40 20 36" },
  { title:"Earth", name:"The Cairnwarden", role:"Protection", color:"#efc273", shield:4,
    desc:"Hold your ground. A longer ward shields you from the rival’s shockwaves.",
    moves:["Flint shard","Rampart","Root bloom","Landslide"],
    path:"M3 37 16 15 20 20 27 6 45 37H3ZM7 37 20 25 25 28 32 17 38 29 32 26 25 33 20 30 13 37M14 42H34" },
  { title:"Fire", name:"The Emberhand", role:"Power", color:"#ff996d", power:1.25,
    desc:"Strike hard from afar. Both attacks deal a quarter more damage.",
    moves:["Cinder","Heat veil","Rekindle","Sunfall"],
    path:"M23 3C38 11 26 22 36 25Q41 21 38 15C51 32 38 44 25 44C10 45 3 31 10 18Q10 26 16 25C23 21 16 12 23 3ZM24 43C15 39 18 32 25 26C24 33 33 32 30 39Z" },
]
const skills = [
  {key:"Q", effect:"Strike rival", delay:2},
  {key:"W", effect:"Block damage", delay:8, path:"M24 3Q33 10 41 9V23Q40 36 24 45Q8 36 7 23V9Q15 10 24 3ZM24 10V37M13 16 24 24 35 16"},
  {key:"E", effect:"Restore health", delay:10, path:"M24 43C8 42 4 32 4 18Q17 18 24 29Q31 18 44 18C44 32 40 42 24 43ZM24 43V29M14 20Q16 10 24 4Q32 10 34 20M10 26 24 41 38 26"},
  {key:"R", effect:"Heavy strike", delay:12, path:"M24 2 29 14 41 7 34 19 46 24 34 29 41 41 29 34 24 46 19 34 7 41 14 29 2 24 14 19 7 7 19 14ZM24 15 33 24 24 33 15 24Z"},
]
const icon = path => '<svg aria-hidden="true" viewBox="0 0 48 48"><path d="' + path + '"/></svg>'
const reduced = matchMedia("(prefers-reduced-motion: reduce)")
const menu = $("menu"), arena = $("arena"), modal = $("dialog")
const field = $("field"), ctx = field.getContext("2d"), map = $("map").getContext("2d")
let choice, phase = "menu", duel, width, height, last, frame
let historyRows = []
try { historyRows = JSON.parse(localStorage.getItem("fourfold-v1") || "[]").filter(r => typeof r.win === "boolean" && elements[r.pick]) } catch {}
const pressed = new Set()

function choose(index) {
  choice = index
  const e = elements[index]
  document.documentElement.style.setProperty("--accent", e.color)
  for (const [i, button] of [...$("elements").children].entries()) button.setAttribute("aria-pressed", i === index)
  $("seal").innerHTML = $("you").innerHTML = icon(e.path)
  $("school").textContent = e.name
  $("desc").textContent = e.desc
  $("moves").innerHTML = skills.map((s,i) =>
    '<div class="move"><kbd>'+s.key+'</kbd>'+icon(s.path || e.path)+'<div><strong>'+e.moves[i]+'</strong><small>'+s.effect+'</small></div><small>'+s.delay+'s</small></div>').join("")
}
elements.forEach((element, index) => {
  const button = document.createElement("button")
  button.innerHTML = icon(element.path) + "<div><strong>"+element.title+"</strong><small>"+element.role+"</small></div>"
  button.style.setProperty("--tint",element.color)
  button.onclick = () => choose(index)
  $("elements").append(button)
})
choose(0)

function show(title, paragraphs, actions) {
  $("heading").textContent = title
  $("details").replaceChildren()
  for (const text of paragraphs) {
    const p = document.createElement("p")
    p.textContent = text
    $("details").append(p)
  }
  $("actions").replaceChildren()
  for (const [index,[name,action]] of actions.entries()) {
    const button = document.createElement("button")
    button.textContent = name
    button.className = index ? "" : "primary"
    button.onclick = () => { modal.close(); action?.() }
    $("actions").append(button)
  }
  modal.showModal()
}
$("guide").onclick = () => show("Field guide", [
  "Bring the rival to zero health or finish ahead after 45 seconds. Both sides start with 100 health.",
  "Tap the field or use arrow keys to move. Escape red rings before they fill. Every third attack is a field-wide pulse. Use your ward to block it.",
  "Tap an ability or press Q to strike, W to ward, E to heal and R for a heavy strike. Attacks aim automatically. The number on each seal counts seconds until it is ready.",
  "Use Escape or the pause button to rest."
], [["Return"]])
$("record").onclick = () => show("Recent duels", historyRows.length ? historyRows.map(r =>
  [r.win ? "Victory" : "Defeat", elements[r.pick].title, r.score].join("   ·   ")) : ["Complete a practice duel to see your last five results on this device."], [["Return"]])
function home() {
  cancelAnimationFrame(frame)
  phase = "menu"
  arena.hidden = true
  menu.hidden = false
  $("start").focus()
}
function start() {
  cancelAnimationFrame(frame)
  duel = { t:0, player:{x:.5,y:.65}, rival:{x:.5,y:.29}, hp:100, enemy:100, cooldown:[0,0,0,0],
    attack:0, danger:null, next:1.3, ward:0, effects:[], notice:"Move out of red circles", until:2,
    difficulty:Number($("difficulty").value), element:elements[choice] }
  $("skills").replaceChildren()
  skills.forEach((skill,i) => {
    const button = document.createElement("button")
    button.title = duel.element.moves[i] + " · " + skill.effect
    button.setAttribute("aria-label",skill.key + " " + skill.effect)
    button.innerHTML = icon(skill.path || duel.element.path)+"<kbd>"+skill.key+"</kbd><output></output>"
    button.onclick = () => use(i)
    $("skills").append(button)
  })
  menu.hidden = true
  arena.hidden = false
  resize()
  resume()
}
$("start").onclick = start
function resume() {
  pressed.clear()
  phase = "duel"
  last = performance.now()
  frame = requestAnimationFrame(loop)
}
function pause() {
  if (phase !== "duel") return
  phase = "paused"
  cancelAnimationFrame(frame)
  show("Duel paused",["The clock and abilities are frozen."],[["Resume",resume],["Restart",start],["Leave arena",home]])
}
$("pause").onclick = pause
modal.oncancel = event => {
  if (phase === "menu") return
  event.preventDefault()
  modal.close()
  if (phase === "paused") resume()
  else home()
}
function finish() {
  phase = "result"
  const win = duel.hp > duel.enemy
  const score = duel.hp + " – " + duel.enemy
  historyRows = [{win,score,pick:choice},...historyRows].slice(0,5)
  try { localStorage.setItem("fourfold-v1",JSON.stringify(historyRows)) } catch {}
  show(win ? "Victory" : "Defeat",[duel.element.title+" · "+score+" health", "Time in the arena · "+Math.ceil(duel.t)+" s"],[["Duel again",start],["Change element",home]])
}

const limit = (v,lo,hi) => Math.min(hi,Math.max(lo,v))
const scale = () => Math.min(width,height)
function resize() {
  if (arena.hidden) return
  width = field.clientWidth
  height = field.clientHeight
  const ratio = Math.min(2,window.devicePixelRatio || 1)
  field.width = Math.round(width * ratio)
  field.height = Math.round(height * ratio)
  ctx.setTransform(ratio,0,0,ratio,0,0)
  if (duel) draw()
}
window.addEventListener("resize",resize)
field.onpointerdown = e => { if (phase === "duel") duel.target = {x:e.clientX/width,y:e.clientY/height} }
document.addEventListener("visibilitychange",() => { if (document.hidden) pause() })
window.addEventListener("blur",()=>pressed.clear())
window.addEventListener("keyup",e => pressed.delete(e.key))
window.addEventListener("keydown",event => {
  if (modal.open || event.altKey || event.metaKey || event.ctrlKey) return
  const key = event.key
  if (phase === "menu") {
    if (event.target === $("difficulty")) return
    if (/^[1-4]$/.test(key)) choose(Number(key)-1)
    if (key === "Enter" && event.target === document.body) start()
    return
  }
  if (phase !== "duel") return
  if (key === "Escape") {
    event.preventDefault()
    return pause()
  }
  if (key.startsWith("Arrow")) {
    event.preventDefault()
    duel.target = null
    pressed.add(key)
  }
  const i = skills.findIndex(skill => skill.key === key.toUpperCase())
  if (i >= 0 && !event.repeat) use(i)
})

function use(i) {
  const d = duel
  if (phase !== "duel" || d.cooldown[i] > d.t) return
  if (i === 2 && d.hp === 100) return
  d.cooldown[i] = d.t + skills[i].delay
  const attack = i === 0 || i === 3
  if (attack) d.enemy = Math.max(0,d.enemy - (i === 0 ? 8 : 24) * (d.element.power || 1))
  if (i === 1) d.ward = d.t + (d.element.shield || 2.4)
  if (i === 2) d.hp = Math.min(100,d.hp + (d.element.heal || 16))
  d.effects.push({ t:d.t, point:{ ...(attack ? d.rival : d.player) }, size:i === 3 ? 115 : 64, color:d.element.color })
  d.notice = d.element.moves[i]
  d.until = d.t + 1
  updateHud()
  if (!d.enemy) finish()
}

function update(dt) {
  const d = duel, p = d.player
  d.t += dt
  d.rival.x = .5 + Math.sin(d.t*.53)*.21
  let dx = Number(pressed.has("ArrowRight")) - Number(pressed.has("ArrowLeft"))
  let dy = Number(pressed.has("ArrowDown")) - Number(pressed.has("ArrowUp"))
  if (d.target) {
    dx = (d.target.x-p.x)*width
    dy = (d.target.y-p.y)*height
  }
  const dist = Math.hypot(dx,dy)
  if (dist) {
    const travel = Math.min(d.target ? dist : Infinity,dt * scale()*.45*(d.element.speed || 1))
    p.x += travel * dx/dist/width
    p.y += travel * dy/dist/height
  }
  p.x = limit(p.x,35/width,1-35/width)
  p.y = limit(p.y,85/height,Math.max(85/height,1-152/height))
  if (d.t >= d.next && !d.danger) {
    d.attack++
    d.danger = { ...p, pulse:d.attack%3===0, start:d.t, duration:1.45/d.difficulty, radius:scale()*.16 }
  }
  const danger = d.danger
  if (danger && d.t >= danger.start + danger.duration) {
    const inRange = danger.pulse || Math.hypot((danger.x-p.x)*width,(danger.y-p.y)*height) <= danger.radius
    const damage = inRange && d.ward <= d.t ? Math.round((danger.pulse ? 22 : 14)*d.difficulty) : 0
    d.hp = Math.max(0,d.hp-damage)
    d.notice = damage ? "−"+damage+" vitality" : inRange ? "Blocked" : "Evaded"
    d.until = d.t + .8
    d.effects.push({ t:d.t, point:danger, size:danger.radius, color:"#ff9366" })
    d.next = d.t+1.25/d.difficulty
    d.danger = null
  }
  d.effects = d.effects.filter(fx => d.t-fx.t<.45)
  updateHud()
  if (!d.hp || d.t>=45) finish()
}

function updateHud() {
  const d = duel
  $("clock").textContent = "00:"+String(Math.max(0,45-Math.floor(d.t))).padStart(2,"0")
  $("hp").textContent = d.hp+" / 100"
  $("health").style.width = d.hp+"%"
  $("scoreMe").textContent = d.hp
  $("scoreRival").textContent = d.enemy
  $("callout").textContent = d.danger?.pulse ? "Shockwave · Ward now" : d.t < d.until ? d.notice : d.ward > d.t ? "Ward active" : ""
  for (const [i,btn] of [...$("skills").children].entries()) {
    const remaining = Math.ceil(d.cooldown[i]-d.t)
    btn.disabled = remaining>0 || (i===2 && d.hp===100)
    btn.lastElementChild.textContent = remaining>0 ? remaining : ""
  }
}
function ring(c,x,y,r,fill,stroke,line=1) {
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  if (fill) { c.fillStyle=fill; c.fill() }
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=line; c.stroke() }
}
function diamond(c,x,y,r,color) {
  c.save()
  c.translate(x,y)
  c.rotate(Math.PI/4)
  c.fillStyle=color
  c.fillRect(-r,-r,r*2,r*2)
  c.restore()
}
const stone = document.createElement("canvas")
const floor = stone.getContext("2d")
function terrain() {
  stone.width = field.width
  stone.height = field.height
  floor.setTransform(stone.width/width,0,0,stone.height/height,0,0)
  const x = width/2, y = height*.46, r=scale()*.36
  const water = floor.createRadialGradient(x,y,0,x,y,Math.max(width,height)*.58)
  water.addColorStop(0,"#397269")
  water.addColorStop(1,"#081e26")
  floor.fillStyle=water
  floor.fillRect(0,0,width,height)
  let seed = 28
  const random = () => (seed = seed*16807%2147483647)/2147483647
  for (let i=0;i<640;i++) {
    floor.fillStyle = i%2 ? "#accba61c" : "#00131c31"
    floor.fillRect(random()*width,random()*height,random()*38+2,random()*2)
  }
  floor.save()
  floor.translate(x,y)
  for(let i=0;i<8;i++){
    floor.rotate(Math.PI/4)
    floor.fillStyle="#284643"
    floor.fillRect(r*.82,-r*.12,width,r*.24)
    floor.fillStyle="#ad956570"
    floor.fillRect(r*.82,-r*.12,width,2)
    floor.fillRect(r*.82,r*.12,width,2)
    for(let j=1;j<12;j++){
      floor.fillStyle="#102f32"
      floor.fillRect(r*(1+j*.2),-r*.12,3,r*.24)
      diamond(floor,r*(1.1+j*.2),0,3,"#a8996688")
    }
  }
  floor.restore()
  ring(floor,x,y,r,"#142c30","#b3a16f",3)
  ring(floor,x,y,r*.96,"#243e3f","#7d7954",1)
  ring(floor,x,y,r*.90,"#31514b","#907a4b",2)
  floor.save()
  floor.translate(x,y)
  for (let i=0;i<32;i++) {
    floor.rotate(Math.PI/16)
    floor.fillStyle="#102d30aa"
    floor.fillRect(r*.38,-1,r*.52,2)
    diamond(floor,r*.93,0,3,"#b39761")
    if(i%4===0) {
      floor.strokeStyle = "#b09861a6"
      floor.beginPath()
      floor.moveTo(0,0)
      floor.lineTo(r*.7,-r*.17)
      floor.lineTo(r*.85,0)
      floor.lineTo(r*.7,r*.17)
      floor.closePath()
      floor.stroke()
    }
  }
  floor.restore()
  for (const size of [.38,.41,.69,.72]) ring(floor,x,y,r*size,null,"#928a6390",2)
  ring(floor,x,y,r*.32,"#193639","#a39262")
  floor.save()
  floor.translate(x,y)
  floor.strokeStyle="#b49e6e"
  floor.lineWidth=1.5
  for (let i=0;i<8;i++) {
    floor.rotate(Math.PI/4)
    floor.beginPath()
    floor.moveTo(0,0)
    floor.quadraticCurveTo(-r*.09,-r*.15,0,-r*.29)
    floor.quadraticCurveTo(r*.09,-r*.15,0,0)
    floor.stroke()
  }
  diamond(floor,0,0,r*.045,"#b49e6e")
  floor.restore()
  for (const [i,e] of elements.entries()) {
    const angle = Math.PI*i/2
    const px=x+r*.75*Math.sin(angle),py=y+r*.75*Math.cos(angle)
    ring(floor,px,py,r*.13,"#203738","#aa925c")
    floor.save()
    floor.translate(px-r*.09,py-r*.09)
    floor.scale(r*.18/48,r*.18/48)
    floor.strokeStyle=e.color+"96"
    floor.lineWidth=2
    floor.stroke(new Path2D(e.path))
    floor.restore()
  }
  for (let i=0;i<120;i++) {
    const angle=random()*Math.PI*2,distance=r*(1.18+random()*1.75)
    const px=x+Math.sin(angle)*distance,py=y+Math.cos(angle)*distance
    if(Math.abs(Math.cos(angle*4))>.84) continue
    const radius=(.025+random()*.07)*r
    ring(floor,px,py+5,radius,"#091d24")
    ring(floor,px,py,radius,"#123533","#244e48",2)
    ring(floor,px-radius*.17,py-radius*.28,radius*.7,i%5===0?"#a76338":"#27534b")
    ring(floor,px-radius*.16,py-radius*.43,radius*.46,i%5===0?"#be8252":"#427460")
  }
}
function fighter(point, color, hp, glyph, guarded) {
  const x = point.x*width, y = point.y*height
  if (guarded) ring(ctx,x,y,37,color+"24",color,3)
  ctx.shadowBlur=18
  ctx.shadowColor=color
  ring(ctx,x,y,23,"#14282b",color,2)
  ctx.shadowBlur=0
  ctx.save()
  ctx.translate(x-16,y-16)
  ctx.scale(2/3,2/3)
  ctx.strokeStyle=color
  ctx.lineWidth=2.8
  ctx.stroke(new Path2D(glyph))
  ctx.restore()
  ctx.fillStyle="#05171b"
  ctx.fillRect(x-31,y-37,62,7)
  ctx.fillStyle=color
  ctx.fillRect(x-30,y-36,60*hp/100,5)
  ring(map,point.x*216,point.y*216,11,color,"#132a2a",3)
}
function draw() {
  const d=duel, danger=d.danger
  if(stone.width!==field.width || stone.height!==field.height) terrain()
  ctx.drawImage(stone,0,0,width,height)
  map.drawImage(stone,0,0,216,216)
  if (danger) {
    const progress = (d.t-danger.start)/danger.duration
    if(danger.pulse) {
      ctx.fillStyle="#dc592a30"
      ctx.fillRect(0,0,width,height)
      ring(ctx,d.player.x*width,d.player.y*height,45+(1-progress)*scale()*.4,null,"#ffab80",4)
    } else {
      const x=danger.x*width,y=danger.y*height
      ring(ctx,x,y,danger.radius,"#d746393c","#ffac72",2)
      ring(ctx,x,y,danger.radius*progress,"#fd4a2980","#ff8c56")
    }
  }
  for (const fx of d.effects) {
    const progress=(d.t-fx.t)/.45
    ctx.globalAlpha=1-progress
    ring(ctx,fx.point.x*width,fx.point.y*height,fx.size*(reduced.matches?1:progress),null,fx.color,4)
  }
  ctx.globalAlpha=1
  fighter(d.rival,"#ff927a",d.enemy,skills[3].path,false)
  fighter(d.player,d.element.color,d.hp,d.element.path,d.ward>d.t)
}
function loop(now) {
  if(phase!=="duel") return
  const dt=Math.max(0,Math.min(.1,(now-last)/1000))
  last=now
  update(dt)
  draw()
  if (phase==="duel") frame=requestAnimationFrame(loop)
}

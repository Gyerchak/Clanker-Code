const strideX = 129, strideY = 98
const baseX = 89, baseY = 86
export const arrival = { x: 42, y: 58 }
export const worldPalette = { amber: "#ffc871", sky: "#88e7ec", violet: "#dfa1ff" }
export const gameLines = Object.freeze([
  "Follow the catwalk to a studio. Press Enter by its door to see who is working inside.",
  "Open Sessions to find a particular room. Selecting one walks you to it.",
  "Studio desks show current and finished work. Inspect a task to see its recorded details.",
])

const rect = (ctx, color, x, y, w, h) => {
  ctx.fillStyle = color
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h)
}
const clamp = (value, least, most) => Math.max(least, Math.min(most, value))
const noise = (x, y) => ((Math.imul(x + 27, 1597334677) ^ Math.imul(y + 83, 3812015801)) >>> 0) % 97

export function makeWorld(sessions) {
  const columns = Math.max(1, Math.min(12, Math.ceil(Math.sqrt(sessions.length * 1.6))))
  return {
    columns, width: baseX + (columns - 1) * strideX + 76,
    height: baseY + Math.max(1, Math.ceil(sessions.length / columns)) * strideY + 28,
    rooms: sessions.map((session, index) => ({
      ...session, x: baseX + index % columns * strideX, y: baseY + Math.floor(index / columns) * strideY,
    })),
  }
}

export function closestRoom(world, x, y, reach = 33) {
  const col = Math.round((x - baseX) / strideX), row = Math.round((y - baseY + (reach===35?10:0)) / strideY)
  if (col < 0 || col >= world.columns || row < 0) return
  const room = world.rooms[row * world.columns + col]
  if (room && Math.abs(x - room.x) <= (reach===35 ? 46 : reach) && y >= room.y - (reach===35 ? 56 : reach) && y <= room.y + reach / 2) return room
}

export function cameraFor(world, actor, width, height) {
  return {
    x: world.width < width ? Math.round((world.width-width)/2) : Math.round(clamp(actor.x - width / 2, 0, Math.max(0, world.width - width))),
    y: Math.round(clamp(actor.y - height / 2, 0, Math.max(0, world.height - height))),
  }
}

export function limitToWorld(world, x, y) {
  return { x: clamp(x, 12, world.width - 12), y: clamp(y, 22, world.height - 16) }
}

function districtFloor(ctx, camera, width, height, world) {
  rect(ctx, "#11192b", 0, 0, Math.max(width, world.width), Math.max(height, world.height))
  const left = Math.floor(camera.x / 16) * 16
  const top = Math.floor(camera.y / 16) * 16
  const right = camera.x + width, bottom = camera.y + height
  for (let y = top; y < bottom; y += 16) {
    for (let x = left; x < right; x += 16) {
      const grit = noise(x / 16, y / 16)
      rect(ctx, grit < 40 ? "#1b2b3e" : grit < 78 ? "#1d2e42" : "#1f2c42", x, y, 16, 16)
      if (grit < 27) {
        rect(ctx, "#28394e", x + grit % 9 + 2, y + 3, 3, 1)
        rect(ctx, "#15253a", x + 5, y + 12, 4, 1)
      }
    }
  }
  for (let col = Math.max(0, Math.floor((left - baseX) / strideX)); col < world.columns; col++) {
    const x = baseX + col * strideX
    if (x > right + 26) break
    rect(ctx, "#20394b", x - 5, 0, 11, world.height)
    rect(ctx, "#2a4656", x - 6, 0, 1, world.height)
  }
  for (let y = baseY + Math.max(0, Math.floor((top - baseY) / strideY)) * strideY; y <= bottom + 30; y += strideY) {
    rect(ctx, "#283b50", 18, y + 14, world.width - 38, 13)
    rect(ctx, "#35495d", 18, y + 14, world.width - 38, 1)
    rect(ctx, "#1b293e", 18, y + 26, world.width - 38, 2)
    for (let x = Math.max(24, left); x < right; x += 14) rect(ctx, "#35495d", x, y + 20, 6, 1)
  }
  rect(ctx, "#122a37", 14, 12, 55, 37)
  rect(ctx, "#164654", 17, 15, 49, 31)
  rect(ctx, "#1b5762", 21, 17, 40, 26)
  rect(ctx, "#31717a", 26, 22, 14, 1)
  rect(ctx, "#2f6d79", 37, 36, 16, 1)
  rect(ctx, "#1c303f", 17, 47, 49, 3)
  for (let row = Math.max(0, Math.floor((top - baseY) / strideY)); baseY + row * strideY < bottom + 40; row++) {
    for (let col = 0; col <= world.columns; col++) {
      const x = baseX - 56 + col * strideX, y = baseY - 38 + row * strideY
      if (x < left - 12 || x > right + 12) continue
      rect(ctx, "#152536", x - 4, y + 5, 10, 4)
      rect(ctx, "#2f5760", x - 2, y - 1, 6, 8)
      rect(ctx, "#6b9b8c", x - 1, y - 4, 4, 5)
      rect(ctx, "#3d7171", x - 4, y + 1, 9, 3)
    }
  }
}

const active = value => /^(?:running|working|live|active|busy)$/i.test(value ?? "")
const roomColor = state => active(state) ? "#9deccb" : /paused|hold|waiting/i.test(state ?? "") ? "#ffd08e" : "#94a9e3"

const palettes = [
  ["#67c7c5","#27515f","#20384c","#def6d1"],
  ["#efad72","#775044","#443a49","#ffe1ab"],
  ["#beacf7","#574c79","#34395a","#e9e2ff"],
  ["#efa1a6","#834858","#493446","#ffe7ce"],
  ["#94c98d","#3c6757","#27424b","#dcf3ad"],
]
function seated(ctx,x,y,color,typing,tick) {
  const beat = typing && Math.floor(tick/230)%2
  rect(ctx,"#162037",x-5,y+2,11,7)
  rect(ctx,color,x-4,y+2,9,5)
  rect(ctx,"#243148",x-4,y-5,9,7)
  rect(ctx,color,x-3,y-6,7,3)
  rect(ctx,"#eeccae",x-3,y-3,7,4)
  rect(ctx,"#212439",x-1,y-2,1,1)
  rect(ctx,"#212439",x+2,y-2,1,1)
  rect(ctx,"#182c43",x-5,y-3,2,4)
  rect(ctx,"#182c43",x+4,y-3,2,4)
  rect(ctx,"#ffdfb3",x+4,y+4-beat,3,2)
  rect(ctx,"#35455d",x-4,y+6,10,3)
}
function desk(ctx,dx,y,i,state,occupied,tick,paper) {
  rect(ctx,"#121c32",dx-9,y-22,20,13)
  rect(ctx,"#aa8874",dx-9,y-22,20,10)
  rect(ctx,"#dfbc95",dx-9,y-22,20,1)
  rect(ctx,"#1b2438",dx-7,y-28,14,9)
  rect(ctx,occupied?roomColor(state):"#476071",dx-6,y-27,12,6)
  rect(ctx,"#213752",dx-5,y-26,9,1)
  rect(ctx,"#213752",dx-5,y-24,5,1)
  rect(ctx,"#424458",dx-2,y-19,4,3)
  rect(ctx,paper,dx-6,y-15,12,2)
  if(occupied) seated(ctx,dx-3,y-11,palettes[(i+2)%5][0],active(state),tick)
  else rect(ctx,"#374c62",dx-5,y-9,11,5)
}

export function drawDesk(ctx,index,state) {
  desk(ctx,9,28,index,state,true,0,"#dfebec")
}

function studio(ctx, room, selected, nearby, tick) {
  const { x, y } = room
  const lamp = roomColor(room.status)
  const lit = active(room.status)
  const workers = Math.max(0, (room.agents?.length ?? 1) - 1)
  const [trim,wall,floor,paper] = palettes[noise(x,y)%palettes.length]
  // Recessed floor, cut-away walls, soft pool of light at the doorway.
  rect(ctx,"#132034",x-47,y-40,94,50)
  rect(ctx,floor,x-45,y-41,90,47)
  rect(ctx,wall,x-45,y-41,90,15)
  rect(ctx,trim,x-45,y-41,90,2)
  rect(ctx,"#101a3155",x-45,y-27,90,3)
  for(let i=0;i<5;i++) rect(ctx,"#16223650",x-43,y-22+i*6,86,1)
  for(const a of [-45,42]) {
    rect(ctx,wall,x+a,y-38,3,45)
    rect(ctx,trim,x+a,y-38,1,44)
  }
  rect(ctx,"#152638",x-38,y-37,25,9)
  for(let i=0;i<4;i++) rect(ctx,i%2?paper:trim,x-36+i*5,y-36+i%3,3,6-i%3)
  rect(ctx,paper,x+30,y-37,7,9)
  rect(ctx,wall,x+31,y-35,5,1)
  rect(ctx,wall,x+31,y-32,3,1)
  // Windows above each studio and a distinct pool of monitor light.
  for(let i=0;i<3;i++){
    rect(ctx,"#233952",x-9+i*11,y-38,11,10)
    rect(ctx,lit?"#a8dbc5":"#77a4b9",x-8+i*11,y-37,9,8)
    rect(ctx,"#567498",x-8+i*11,y-33-i,5,4+i)
    rect(ctx,"#d1e4d7",x-5+i*11,y-37,2,2)
  }
  const population = Math.min(3, workers)
  for(let i=0;i<3;i++){
    const dx=x+(i-1)*21
    const state=room.states?.[i+1]
    desk(ctx,dx,y,i,state,i<population,tick+i*127,paper)
  }
  // The lead stands in the aisle. Desk names and the full roster live in the inspector.
  rect(ctx,"#11192b",x-40,y,12,2)
  rect(ctx,"#425c70",x-38,y-4,3,5)
  rect(ctx,"#425c70",x-33,y-4,3,5)
  rect(ctx,trim,x-38,y-10,8,7)
  rect(ctx,paper,x-35,y-10,2,5)
  rect(ctx,"#eeb690",x-38,y-17,8,7)
  rect(ctx,"#212439",x-35,y-14,1,1)
  rect(ctx,"#212439",x-31,y-14,1,1)
  rect(ctx,"#4f3646",x-39,y-18,8,3)
  rect(ctx,"#4f3646",x-39,y-16,2,4)
  rect(ctx,"#eeb690",x-30,y-9,3,2)
  if (workers > population) {
    ctx.font="bold 8px monospace"
    ctx.textBaseline="middle"
    ctx.fillStyle=paper
    ctx.fillText("+"+(workers-population),x+27,y-4,15)
  }
  for(const a of [-44,12])rect(ctx,trim,x+a,y+5,32,2)
  rect(ctx,selected||nearby?lamp:wall,x-12,y+5,24,4)
  const title=Array.from(room.title || "Session")
  const text=title.length>18?title.slice(0,17).join("")+"…":title.join("")
  rect(ctx,selected||nearby?"#142336":"#152336e0",x-51,y-56,102,13)
  rect(ctx,lamp,x-48,y-52,4,4)
  ctx.font="bold 8px monospace"
  ctx.textBaseline="middle"
  ctx.fillStyle=selected||nearby?lamp:"#dfebec"
  ctx.fillText(text,x-41,y-49,90)
  if(selected || nearby) {
    rect(ctx,lamp,x-47,y+7,34,2)
    rect(ctx,lamp,x+12,y+7,34,2)
    rect(ctx,lamp,x-47,y-41,2,50)
    rect(ctx,lamp,x+45,y-41,2,50)
  }
}

function face(ctx, actor, tick, moving) {
  const x = Math.round(actor.x), y = Math.round(actor.y)
  const stride = moving && Math.floor(tick / 110) % 2
  rect(ctx, "#151e2f", x - 7, y + 1, 15, 3)
  rect(ctx, "#2c1f3e", x - 5, y - 13, 11, 12)
  rect(ctx, "#a0cdd0", x - 4, y - 14, 9, 3)
  rect(ctx, "#bfded5", x - 3, y - 15, 5, 2)
  rect(ctx, "#213f55", x - 4, y - 11, 9, 4)
  rect(ctx, "#c7f7d8", actor.facing < 0 ? x - 3 : x + 1, y - 10, 3, 2)
  rect(ctx, "#e99178", x - 4, y - 7, 9, 2)
  rect(ctx, "#eec785", actor.facing < 0 ? x + 4 : x - 7, y - 6, 3, 1)
  rect(ctx, "#7274a6", x - 4, y - 5, 8, 4)
  rect(ctx, "#bbc5de", x - 1, y - 4, 2, 2)
  rect(ctx, "#3c4867", x - 4, y - 1, 3, stride ? 2 : 3)
  rect(ctx, "#3c4867", x + 1, y - 1, 3, stride ? 3 : 2)
}

function companion(ctx, friend, tick, speaking, tint) {
  const x = Math.round(friend.x), y = Math.round(friend.y)
  const lift = Math.floor(tick / 180) % 3 - 1
  const top = y - 11 + lift
  rect(ctx, "#1a2738", x - 5, y, 11, 2)
  rect(ctx, "#26394e", x - 7, top + 1, 14, 7)
  rect(ctx, tint, x - 5, top, 11, 9)
  rect(ctx, tint, x - 7, top + 3, 15, 4)
  rect(ctx, tint, x + 3, top - 4, 2, 4)
  rect(ctx, "#183449", x - 3, top + 3, 2, 2)
  rect(ctx, "#183449", x + 1, top + 3, 2, 2)
  if (speaking) rect(ctx, "#183449", x - 1, top + 6, Math.floor(tick / 140) % 2 ? 3 : 2, 1)
}

export function drawWorld(ctx, world, camera, actor, friend, options) {
  const { width, height } = ctx.canvas
  const { tick, selected, near, moving, speaking, tint, showCompanion, animatedCompanion } = options
  ctx.save()
  ctx.translate(-camera.x, -camera.y)
  districtFloor(ctx, camera, width, height, world)
  rect(ctx, "#37465e", 24, 48, 34, 17)
  rect(ctx, "#425c70", 28, 50, 26, 13)
  rect(ctx, "#afbcac", 34, 54, 14, 1)
  const first = Math.max(0, Math.floor((camera.y - baseY - 40) / strideY)) * world.columns
  const last = Math.min(world.rooms.length, (Math.ceil((camera.y + height - baseY + 40) / strideY) + 1) * world.columns)
  for (let i = first; i < last; i++) {
    const room = world.rooms[i]
    if (room.x >= camera.x - 52 && room.x <= camera.x + width + 52)
      studio(ctx, room, room.id === selected, room.id === near, tick)
  }
  if (showCompanion) companion(ctx, friend, animatedCompanion ? tick : 0, speaking && animatedCompanion, tint)
  face(ctx, actor, tick, moving)
  ctx.restore()
}

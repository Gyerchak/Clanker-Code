import mineflayer from "mineflayer"
import { once } from "node:events"
import { setTimeout as delay } from "node:timers/promises"

export async function connectMinecraft(s, signal, fail) {
  signal.throwIfAborted()
  const bot = mineflayer.createBot({
    host: "127.0.0.1", port: s.port, username: s.username, auth: "offline",
    // The local server cannot offer a resource pack through this adapter.
    hideErrors: true,
  })
  bot.on("resourcePack", () => bot.denyResourcePack())
  bot.on("error", () => fail("Minecraft connection error"))
  bot.on("end", () => fail("Minecraft disconnected"))
  signal.addEventListener("abort", () => {
    if (bot.entity) bot.clearControlStates()
    bot.end()
  }, { once: true })
  await once(bot, "spawn", { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) })
  return {
    observe() {
      const { position, yaw, onGround } = bot.entity
      const { x, y, z } = position.floored()
      const nearby = [[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]
        .map(offset => bot.blockAt(position.offset(...offset))?.name)
      return { x, y, z, yaw, onGround, nearby, health: bot.health, food: bot.food }
    },
    async act(action) {
      if (action === "lookLeft" || action === "lookRight")
        return bot.look(bot.entity.yaw + (action === "lookLeft" ? 1 : -1) * Math.PI / 4, 0, true)
      bot.setControlState(action, true)
      try { await delay(350, null, { signal }) }
      finally { bot.clearControlStates() }
    },
  }
}

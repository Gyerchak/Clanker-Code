// Shared by the terminal, browser and phone. A clock passing the deadline
// does not tell us how much of the next Codex window has already been used.
export function quotaValue(item, now = Date.now()) {
  const expired = item.resetsAt && item.resetsAt <= now
  if (expired && item.poolId === "codex") return { used: 0, text: "—" }
  const used = expired ? 0 : item.hit ? 100 : Math.max(0, Math.min(100, item.utilization ?? 0))
  const value = Math.min(99.99, used).toFixed(2)
  return { used, text: (used >= 100 ? "100" : !expired && item.estimated ? "~" + value : value.replace(/0$/, "")) + "%" }
}

export function quotaNote(item, now = Date.now()) {
  if (item.poolId !== "codex") return ""
  if (item.resetsAt && item.resetsAt <= now) return "Awaiting provider update"
  const notes = []
  if (item.estimated && Number.isFinite(item.reported)) notes.push("Provider " + item.reported + "%")
  const change = item.change
  if (Number.isFinite(change?.from) && Number.isFinite(change.to) && Number.isFinite(change.at)) {
    const when = new Date(change.at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })
    notes.push("Window changed " + when + " · " + change.from + "% → " + change.to + "%")
  }
  return notes.join(" · ")
}

// Use the device's calendar day, including across midnight and DST changes.
// Fixed short names keep the terminal's width calculation independent of locale.
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const pad = n => String(n).padStart(2, "0")

export function quotaReset(at, now = Date.now(), columns = Infinity) {
  if (!Number.isFinite(at) || at <= now) return
  const date = new Date(at)
  if (!Number.isFinite(date.getTime())) return
  const time = pad(date.getHours()) + ":" + pad(date.getMinutes())
  const day = date.getDate() + " " + months[date.getMonth()]
  const stamp = day + " " + time
  const minutes = Math.ceil((at - now) / 60000)
  const hours = Math.floor(minutes / 60)
  const remaining = minutes < 60 ? minutes + "m" : hours < 24
    ? hours + "h" + pad(minutes % 60) + "m"
    : Math.floor(hours / 24) + "d" + hours % 24 + "h"
  const short = "Resets " + stamp
  const full = "Resets " + days[date.getDay()] + " " + stamp
  const suffix = " · " + remaining
  const sidebar = [full + suffix, short + suffix, full, short].find(s => s.length <= columns) ?? short
  const footer = "↻ " + (date.toDateString() === new Date(now).toDateString() ? time : stamp)
  return { sidebar, footer, remaining }
}

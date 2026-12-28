// Find local midnight from a calendar date, including skipped and repeated
// wall-clock hours. An absent local date has coincident boundaries.
const day = 86400000
const calendarCache = new Map()

function dateFormat(zone) {
  try { return new Intl.DateTimeFormat("sv-SE", {timeZone: zone || "UTC", year:"numeric", month:"2-digit", day:"2-digit"}) }
  catch { throw new RangeError("Choose a valid calendar time zone.") }
}

function midnight(date, nominal, iso) {
  let low = nominal - 2*day
  let high = nominal + 2*day
  while (low < high) {
    const middle = Math.floor((low+high)/2)
    if (date.format(middle) < iso) low = middle+1
    else high = middle
  }
  return low
}

export function calendarYear(year, zone, now) {
  const date = dateFormat(zone)
  const currentYear = Number(date.format(now).slice(0,4))
  const chosen = year === undefined || year === "" ? currentYear : Number(year)
  if (!Number.isInteger(chosen) || chosen < 1970 || chosen > 2100)
    throw new RangeError("Choose a year from 1970 to 2100.")
  const timezone = date.resolvedOptions().timeZone
  const key = chosen+"@"+timezone
  if (calendarCache.has(key)) return { ...calendarCache.get(key), currentYear }
  const edges = [], dates = []
  for (let nominal = Date.UTC(chosen,0,1); nominal <= Date.UTC(chosen+1,0,1); nominal += day) {
    const iso = new Date(nominal).toISOString().slice(0,10)
    edges.push(midnight(date, nominal, iso))
    if (nominal < Date.UTC(chosen+1,0,1)) dates.push(iso)
  }
  const calendar={year:chosen,timezone,edges:Object.freeze(edges),dates:Object.freeze(dates)}
  if (calendarCache.size>=12) calendarCache.delete(calendarCache.keys().next().value)
  calendarCache.set(key,calendar)
  return {...calendar,currentYear}
}

// Clip the first and last interval to the user's range. An hourly chart
// retains both occurrences of a repeated hour, days follow local midnight,
// weeks start on Monday and months start on the first.
export function intervalEdges(start, end, interval, zone, limit = 120) {
  if (!["hour", "day", "week", "month"].includes(interval)) return
  const date = dateFormat(zone)
  const edges = [start]
  if (interval === "hour") {
    const clock = new Intl.DateTimeFormat("en-GB", {timeZone: date.resolvedOptions().timeZone, hour:"2-digit", minute:"2-digit"})
    while (edges.length <= limit) {
      const last = edges.at(-1)
      const minute = Number(clock.format(last).slice(-2))
      const next = (Math.floor(last / 60000) + 60 - minute) * 60000
      if (next >= end) break
      edges.push(next)
    }
  } else {
    const local = new Date(date.format(start) + "T00:00:00Z")
    if (interval === "week") local.setUTCDate(local.getUTCDate() - (local.getUTCDay()+6)%7)
    if (interval === "month") local.setUTCDate(1)
    while (edges.length <= limit) {
      if (interval === "month") local.setUTCMonth(local.getUTCMonth()+1)
      else local.setUTCDate(local.getUTCDate() + (interval === "week" ? 7 : 1))
      const next = midnight(date, +local, local.toISOString().slice(0,10))
      if (next >= end) break
      if (next > edges.at(-1)) edges.push(next)
    }
  }
  if (edges.length > limit) return
  edges.push(end)
  return edges
}

/** Split only measured increases in a comparable plan window. */
export function quotaAttribution(sourceWeights) {
  let previous, running = {}, groups = {}
  return point => {
    const comparable = previous?.deadline && point.deadline && Math.abs(previous.deadline-point.deadline)<=5000
    if (!comparable || point.used < previous.used) {running = {}; groups = {}}
    if (comparable && !previous.estimated && !point.estimated && point.used>previous.used) {
      const {weights,total,breakdown} = sourceWeights(previous.at, point.at)
      if (total > 0) {
        const rate = (point.used-previous.used)/total
        for (const [id,weight] of weights) running[id] = (running[id] ?? 0) + rate*weight
        for (const [id,weight] of breakdown ?? []) groups[id] = (groups[id] ?? 0) + rate*weight
      }
    }
    previous = point
    const assigned = Object.values(running).reduce((sum,value)=>sum+value,0)
    const scale = assigned > point.used ? point.used/assigned : 1
    const scaled = map => Object.fromEntries(Object.entries(map).map(([id,value])=>[id,value*scale]))
    return {bySource:scaled(running), unallocated:Math.max(0,point.used-assigned),
      ...(Object.keys(groups).length && {byGroup:scaled(groups)})}
  }
}

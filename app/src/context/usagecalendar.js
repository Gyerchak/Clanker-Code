// Find local midnight from a calendar date, including skipped and repeated
// wall-clock hours. An absent local date has coincident boundaries.
const day = 86400000
const calendarCache = new Map()

export function calendarYear(year, zone, now) {
  let date
  try { date = new Intl.DateTimeFormat("sv-SE", {timeZone: zone || "UTC", year:"numeric", month:"2-digit", day:"2-digit"}) }
  catch { throw new RangeError("Choose a valid calendar time zone.") }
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
    let low = nominal - 2*day
    let high = nominal + 2*day
    while (low < high) {
      const middle = Math.floor((low+high)/2)
      if (date.format(middle) < iso) low = middle+1
      else high = middle
    }
    edges.push(low)
    if (nominal < Date.UTC(chosen+1,0,1)) dates.push(iso)
  }
  const calendar={year:chosen,timezone,edges:Object.freeze(edges),dates:Object.freeze(dates)}
  if (calendarCache.size>=12) calendarCache.delete(calendarCache.keys().next().value)
  calendarCache.set(key,calendar)
  return {...calendar,currentYear}
}

/** Split only measured increases in a comparable plan window. */
export function quotaAttribution(sourceWeights) {
  let previous, running = {}
  return point => {
    const comparable = previous?.deadline && point.deadline && Math.abs(previous.deadline-point.deadline)<=5000
    if (!comparable || point.used < previous.used) running = {}
    if (comparable && !previous.estimated && !point.estimated && point.used>previous.used) {
      const {weights,total} = sourceWeights(previous.at, point.at)
      if (total > 0) for (const [id,weight] of weights)
        running[id] = (running[id] ?? 0) + (point.used-previous.used)*weight/total
    }
    previous = point
    const assigned = Object.values(running).reduce((sum,value)=>sum+value,0)
    const scale = assigned > point.used ? point.used/assigned : 1
    return {bySource:Object.fromEntries(Object.entries(running).map(([id,value])=>[id,value*scale])),
      unallocated:Math.max(0,point.used-assigned)}
  }
}

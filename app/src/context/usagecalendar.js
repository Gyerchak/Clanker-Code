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

// Index the range by local calendar units. Only materialize the boundaries
// being displayed, even for an hourly selection spanning many years.
export function intervalAxis(start, end, interval, zone) {
  if (!["hour", "day", "week", "month"].includes(interval)) return
  const date = dateFormat(zone)
  const timezone = date.resolvedOptions().timeZone
  const hour = 3600000
  let slot, boundary
  if (interval === "hour") {
    const clock = new Intl.DateTimeFormat("en-GB", {timeZone:timezone, minute:"2-digit"})
    const offset = (Math.floor(start/60000) - Number(clock.format(start))) * 60000 % hour
    // Index by elapsed hours so the two occurrences of 02:00 in autumn
    // remain distinct. The origin also handles fractional time-zone offsets.
    slot = at => Math.floor((at-offset)/hour)
    boundary = n => n*hour + offset
  } else {
    slot = at => {
      const iso = date.format(at)
      if (interval === "month") return Number(iso.slice(0,4))*12 + Number(iso.slice(5,7))-1
      const ordinal = Date.parse(iso + "T00:00:00Z")/day
      return interval === "week" ? Math.floor((ordinal+3)/7) : ordinal
    }
    boundary = n => {
      const nominal = interval === "month" ? Date.UTC(Math.floor(n/12),n%12,1) :
        (interval === "week" ? 7*n-3 : n)*day
      return midnight(date,nominal,new Date(nominal).toISOString().slice(0,10))
    }
  }
  const first = slot(start), count = slot(end-1)-first+1
  const edge = index => index === 0 ? start : index === count ? end : boundary(first+index)
  return {count, edge, slot, timezone, interval}
}

// Retain the small-range convenience API for callers requesting a whole grid.
export function intervalEdges(start, end, interval, zone, limit = 120) {
  const axis = intervalAxis(start,end,interval,zone)
  if (!axis || axis.count > limit) return
  return Array.from({length:axis.count+1},(_,i)=>axis.edge(i))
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

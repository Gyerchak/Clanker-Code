import { placements } from "./sidebar-layout.js"

// Each direction advances independently. Reconnecting requests the receiving
// database's durable cursor, including after a lost response or a restart.
const identity = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id)
const index = n => Number.isSafeInteger(n) && n>=0

export function answerHistory(peers, body) {
  const local = peers.machine()
  if (body?.version !== 1 || !identity(body.from) || local.id === body.from)
    throw new RangeError("Choose another computer running a compatible version.")
  const info = () => ({version:1,clankerIds:true,machine:local,want:peers.cursor(body.from)})
  if (body.hello === true) return info()
  if (body.target !== local.id || body.page?.machine?.id !== body.from || !index(body.after))
    throw new RangeError("The paired computer has changed.")
  const received = peers.ingest(body.page)
  return {...info(),received,page:peers.page(body.after, body.clankerIds === true)}
}

export async function exchangePages(peers, call, expectedId) {
  const from = peers.machine().id
  const hello = await call({version:1,hello:true,from})
  const target = hello?.machine?.id
  if (hello?.version!==1 || !identity(target) || from===target || !index(hello.want)) throw new Error("Choose another compatible Clanker-Code computer.")
  if (expectedId && expectedId!==target) throw new Error("This address now belongs to another installation. Disable sync and pair it again.")
  let sent=0, received=0, want=hello.want
  // Bound a single pass so a large first import can be resumed in chunks.
  for (let turn=0;turn<128;turn++) {
    const after=peers.cursor(target)
    const page=peers.page(want, hello.clankerIds === true)
    const result=await call({version:1,clankerIds:true,from,target,after,page})
    if (result?.version!==1 || result.machine?.id!==target || result.page?.machine?.id!==target ||
        result.page.after!==after || !index(result.want) || result.want < (page.rows.at(-1)?.seq ?? want) ||
        !index(result.received) || result.received>page.rows.length) throw new Error("Incomplete sync response. Retry to continue.")
    received+=peers.ingest(result.page)
    sent+=result.received
    want=result.want
    if (!result.page.more && !page.more) return {target,sent,received,more:false}
  }
  return {target,sent,received,more:true}
}

// A receiving desktop applies these display choices only after a preview.
// Never merge arbitrary configuration, commands, profiles or permission flags.
export function portableAppearance(config) {
  return {
    theme:typeof config?.theme==="string" && /^[a-z0-9._-]{1,60}$/i.test(config.theme) ? config.theme : "opencode",
    sidebarPlacement:placements.includes(config?.sidebarPlacement) ? config.sidebarPlacement : "both",
    sidebarMode:config?.sidebarMode==="hide" ? "hide" : "auto",
    showDetails:config?.showDetails!==false,
    scrollbar:config?.scrollbar===true,
  }
}

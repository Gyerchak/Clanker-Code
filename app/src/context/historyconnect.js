import { exchangeHistory, rememberedServers, enableHistorySync } from "../remote/client.js"
import { historyPeers } from "./usagehistory.js"
import { exchangePages, portableAppearance } from "./historysync.js"

const syncing = new Map()
const describe = error => String(error?.message ?? error).replace(/[\x00-\x1f\x7f-\x9f]/g," ").slice(0,160)

export function syncStatus() {
  const peers = historyPeers()
  return {machine:peers.machine(),servers:rememberedServers().map(server=>({
    ...server, status:peers.status(server.address), busy:syncing.has(server.address)
  }))}
}

export function setHistoryConnection(address, enabled) {
  enableHistorySync(address,enabled)
  if (!enabled) historyPeers().forgetTarget(address)
}

export function syncComputer(address, force = false) {
  if (syncing.has(address)) return syncing.get(address)
  const peers = historyPeers()
  if (!peers.claim(address,force)) return Promise.resolve()
  const run = exchangeHistory(address, call=>exchangePages(peers,call,peers.status(address)?.target))
    .then(summary => {
      peers.complete(address,summary)
      return summary
    },error => {
      peers.complete(address,undefined,describe(error))
      throw error
    }).finally(()=>syncing.delete(address))
  syncing.set(address, run)
  return run
}

// No listener is started by this timer. Only deliberately linked hosts
// with an existing remembered login can be contacted.
export function startHistorySync() {
  function check() {
    try {
      for (const server of rememberedServers()) {
        if (server.syncing && server.remembered && server.https) void syncComputer(server.address).catch(()=>{})
      }
    } catch { /* A read-only profile must still be able to chat. */ }
  }
  const first = setTimeout(check,4000), timer = setInterval(check,30000)
  first.unref?.()
  timer.unref?.()
  return () => {clearInterval(timer); clearTimeout(first)}
}

export async function fetchAppearance(address) {
  const target = historyPeers().status(address)?.target
  if (!target) throw new Error("Complete the first sync before copying display settings.")
  const data = await exchangeHistory(address,call=>call({version:1,appearance:true}))
  if (data?.machine?.id!==target || !data.appearance) throw new Error("Check the linked computer before copying display settings.")
  return portableAppearance(data.appearance)
}

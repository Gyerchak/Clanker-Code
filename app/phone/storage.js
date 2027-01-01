// Look up only the Clanker-Code keys a client uses. Early phone builds used
// occ.* before acode.*. Never move a tab-only sign-in into persistent storage.
function previousKeys(key) {
  const name = key.slice("clanker.".length)
  const keys = ["acode." + name]
  if (["token", "tab", "showFiles", "showTools"].includes(name)) keys.push("occ." + name)
  return keys
}

export function browserStore(access) {
  // A browser may deny access to the storage object itself, or reject writes
  // when full. Keep new values available to this page in either case.
  const pending = new Map()
  function setItem(key, value) {
    try {
      const storage = access()
      storage.setItem(key, value)
      pending.delete(key)
      for (const old of previousKeys(key)) storage.removeItem(old)
    } catch {
      pending.set(key, value)
    }
  }

  return {
    setItem,
    getItem(key) {
      if (pending.has(key)) return pending.get(key)
      try {
        const storage = access()
        const current = storage.getItem(key)
        if (current !== null) return current
        for (const old of previousKeys(key)) {
          const value = storage.getItem(old)
          if (value === null) continue
          // Only retire the previous copy after a successful write.
          setItem(key, value)
          return value
        }
      } catch {}
      return null
    },
    removeItem(key) {
      // Also clear unmigrated and superseded tokens so logout survives reload.
      for (const name of [...previousKeys(key), key]) {
        try { access().removeItem(name) }
        catch { pending.set(key, null) }
      }
      if (pending.get(key) !== null) pending.delete(key)
    },
  }
}

export const localStore = browserStore(() => localStorage)
export const sessionStore = browserStore(() => sessionStorage)

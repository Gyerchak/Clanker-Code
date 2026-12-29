import os from "node:os"
import path from "node:path"
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { cacheDir, dataDir, stateDir, configDir } from "./paths.js"
import { boxRegistryDir, currentBox, listBoxes } from "./boxidentity.js"
import { clankerEnv } from "./environment.js"
import { isRemoteLinkInput } from "./filelinks.js"
import { openReview } from "./humanreview.js"
import { trashLocations } from "./aitrash-locations.js"
import { createTrashSession } from "./aitrash.js"
import { startTrashServer } from "./aitrash-server.js"

const here=path.dirname(fileURLToPath(import.meta.url))
const webRoot=[path.resolve(here,"../web"),path.resolve(here,"../../web")]
  .find(root=>existsSync(path.join(root,"aitrash.html")))

export async function launchAiTrash(tab, prompt="", browser=false) {
  if (!tab || tab.disposed || isRemoteLinkInput()) throw Error("Open AiTrash on the local desktop.")
  if (!webRoot) throw Error("AiTrash is missing from this installation.")
  if (typeof prompt!=="string" || prompt.length>2000) throw Error("Use at most 2,000 characters for the cleanup prompt.")
  const activeBox=clankerEnv("BOX_DIR") ? currentBox()?.dir : undefined
  const model=tab.store.model
  const allowed=()=>!tab.disposed && !isRemoteLinkInput()
  const directory=path.join(stateDir,"aitrash")
  const groups=await trashLocations({
    activeBox, boxes:listBoxes(),
    cacheDir, dataDir, stateDir:path.dirname(boxRegistryDir()),
    exclude:[directory,configDir,path.dirname(webRoot),path.join(os.homedir(),".codex"),path.join(os.homedir(),".claude")],
  })
  const session=await createTrashSession({directory,groups,allowed,prompt,
    model:!model || model.includes("@current") ? "" : model})
  if (!allowed()) throw Error("The originating tab closed.")
  const app=await startTrashServer({session,webRoot})
  if (browser) return app.url
  try { await openReview(app.url) }
  catch {
    app.close()
    throw Error("Could not open the local AiTrash window. Check your default browser.")
  }
}

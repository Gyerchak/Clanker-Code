import { randomBytes } from "node:crypto"
import { readFile } from "node:fs/promises"
import { createServer } from "node:http"
import path from "node:path"
import { TrashRequestError } from "./aitrash.js"

// This server has no integration with remote pairing, the agent tool list or
// the chat transcript. The launcher passes its secret in a URL fragment.
export async function startTrashServer({session,webRoot,timeout=30*60_000}) {
  const token=randomBytes(32).toString("base64url")
  const assets=new Map()
  for (const [file,mime] of [["aitrash.html","text/html"],["aitrash.css","text/css"],["aitrash.js","text/javascript"]]) {
    const bytes=await readFile(path.join(webRoot,file))
    assets.set(file==="aitrash.html" ? "/" : "/"+file,{bytes,mime})
  }
  let origin, timer, closed=false
  const server=createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    res.setHeader("Cache-Control","no-store")
    res.setHeader("Referrer-Policy","no-referrer")
    res.setHeader("X-Content-Type-Options","nosniff")
    res.setHeader("Cross-Origin-Resource-Policy","same-origin")
    res.setHeader("Cross-Origin-Opener-Policy","same-origin")
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const answer=(status,value)=>res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"}).end(JSON.stringify(value))
    if (closed || "http://"+req.headers.host!==origin || (req.headers.origin && req.headers.origin!==origin))
      return answer(403,{error:"Use the local AiTrash window."})
    if (req.method==="GET" && assets.has(req.url)) {
      const {bytes,mime}=assets.get(req.url)
      return res.writeHead(200,{"Content-Type":mime+"; charset=utf-8"}).end(bytes)
    }
    if (req.method!=="POST" || req.url!=="/api") return answer(404,{error:"Unknown resource."})
    if (req.headers.origin!==origin || req.headers.authorization!=="Bearer "+token ||
        req.headers["content-type"]?.split(";",1)[0]!=="application/json")
      return answer(403,{error:"Open /memoryclean in local Clanker-Code."})
    try {
      let text=""
      req.setEncoding("utf8")
      for await (const chunk of req) {
        text+=chunk
        if (text.length>64*1024) return answer(413,{error:"Request is too large."})
      }
      const input=JSON.parse(text)
      timer.refresh()
      const state=await session.act(input)
      return answer(200,state)
    } catch (error) {
      if (error instanceof TrashRequestError) return answer(409,{error:error.message})
      return answer(400,{error:"Unable to process this request. Check the report and local permissions."})
    }
  })
  function close() {
    if (closed) return
    closed=true
    clearTimeout(timer)
    session.close()
    server.close()
    server.closeAllConnections()
  }
  try {
    await new Promise((ok,fail)=>{
      server.once("error",fail)
      server.listen(0,"127.0.0.1",ok)
    })
    origin="http://127.0.0.1:"+server.address().port
    timer=setTimeout(close,timeout).unref()
    server.unref()
    return {url:origin+"/#"+token,close,get closed(){return closed}}
  } catch (error) { close(); throw error }
}

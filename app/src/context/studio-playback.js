// One cancellable decoder per game. Each packed frame is one stream write
// so catalog updates can never be interleaved with pixels.
export function studioPlayback(render, send) {
  let job
  function stop() {
    job?.abort()
    job=undefined
  }
  function retain(room) {
    if(job && (room?.key!==job.key || !room.images.some(item=>item.key===job.capture)))stop()
  }
  async function play(action,room) {
    if(action.key!==room?.key)return
    const source=action.capture ? room.images.find(item=>item.key===action.capture) : room.images[action.index]
    if(!source)return
    stop()
    const active=job=Object.assign(new AbortController(),{key:room.key,capture:source.key})
    const {signal}=active
    const {key,serial,preview=true,page=0,angle=0,zoom=false}=action
    const header=(op,value)=>Buffer.from([op,key,serial??action.index,value].join("\t")+"\n")
    let drawn=false
    async function frame(bytes) {
      signal.throwIfAborted()
      if(!Buffer.isBuffer(bytes) || (bytes.length!==544*306*4 && !(zoom && bytes.length===1632*918*4)))
        throw Error("Invalid media frame")
      drawn=true
      await send(Buffer.concat([header("PIX",bytes.length),bytes]))
    }
    let pages=0
    try {
      const result=await render(source,{signal,frame,preview,page,angle,zoom})
      if(drawn)pages=result?.pages??1
    } catch {
      // A stale or unsupported file must not expose a path or decoder output.
      active.abort()
    }
    if(job!==active)return
    job=undefined
    if(serial)await send(header("MEDIAEND",pages))
    else if(!drawn)await send(header("PIX",0))
  }
  return {play,retain,stop}
}

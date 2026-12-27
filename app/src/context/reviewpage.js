// Fixed local UI. Keep all filenames, prompts, and file contents out of HTML.
export const reviewPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Clanker-Code · Local review</title>
<link rel="stylesheet" href="style.css"><script defer src="review.js"></script></head>
<body><main>
<header><strong>Clanker-Code</strong> <span>Local review</span><output id="progress"></output></header>
<h1>Check the result</h1>
<p>Inspect each part and choose a verdict. Only your answers go back to the agent.</p>
<form><section></section>
<footer><button id="submit" type="submit">Send answers</button><button type="button" id="cancel">Cancel review</button>
<span id="message" role="status"></span></footer></form>
</main></body></html>`

export const reviewCss = `
:root{color-scheme:dark; font:16px/1.5 system-ui;background:#10171d;color:#eef6fa}
body{margin:0}main{max-width:1080px;margin:auto;padding:2rem 5vw}
header{display:flex;gap:1rem;align-items:center;color:#8ce4cb}header span,p,small{color:#abc0c8}
output{margin-left:auto}h1{font-size:clamp(28px,4vw,48px);margin:1rem 0 0;letter-spacing:-.04em}
h2{font-size:1.2rem;margin:.5rem 0 1rem}article{padding:1.2rem;margin:1.5rem 0;border-radius:16px;border:1px solid #354450;background:#19232c;overflow-wrap:anywhere}
.viewer{background:#0b0f13;max-height:70vh;overflow:auto;border-radius:8px}
img,video,audio{display:block;margin:auto}audio{width:100%}.fit>*{max-width:100%;max-height:65vh;object-fit:contain}
pre{white-space:pre-wrap;padding:1rem;margin:0;font:14px/1.5 monospace}
button,label,input{font:inherit;border:1px solid #41505a;border-radius:8px;padding:.5rem .85rem;color:inherit;background:#20313b}
button,label{cursor:pointer}button:hover,label:hover{border-color:#9cdbec}
label:has(:checked),#submit{background:#8ce4cb;color:#102220;border-color:#8ce4cb}
input[type=radio]{accent-color:#175646;margin-right:.5rem}
input[type=text]{min-width:8rem;flex:1;background:#0d141a}
.row,footer{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin-top:1rem}
footer{position:sticky;bottom:0;background:#10171dfa;padding:1rem 0}
#submit:disabled{opacity:.5}#message{font-size:.9rem;color:#ffc989}
`

export const reviewJs = `
const el=(tag,text,parent)=>{
  const item=document.createElement(tag)
  if(text!==undefined)item.textContent=text
  if(parent)parent.append(item)
  return item
}
const form=document.querySelector("form"), section=document.querySelector("section")
const message=document.querySelector("#message"), submit=document.querySelector("#submit")
const button=(row,label,fn)=>{
  const b=el("button",label,row)
  b.type="button";b.onclick=fn
  return b
}
let complete=false
const responses=[]
const progress=()=>{
  const count=responses.filter(fn=>fn().verdict).length
  document.querySelector("#progress").textContent=count+" / "+responses.length
  submit.disabled=!responses.length||count!==responses.length
}
async function send(cancel){
  if(complete)return
  submit.disabled=true
  try{
    const reply=await fetch("answers",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(cancel?{cancel:true}:{answers:responses.map(fn=>fn())})})
    if(!reply.ok)throw Error()
    complete=true
    form.replaceChildren()
    document.querySelector("h1").textContent=cancel?"Review cancelled":"Answers sent"
    document.querySelector("p").textContent="You can close this window."
  }catch{message.textContent="The review is unavailable or has expired.";progress()}
}
form.onsubmit=e=>{e.preventDefault();send(false)}
document.querySelector("#cancel").onclick=()=>send(true)
function part(item,i){
  const card=el("article",undefined,section)
  el("small",String(i+1).padStart(2,"0")+" / "+item.kind.toUpperCase()+(item.name?" · "+item.name:""),card)
  el("h2",item.question,card)
  if(item.type){
    const view=el("div",undefined,card)
    view.className="viewer fit"
    const tag={image:"img",audio:"audio",video:"video",text:"pre"}[item.type]
    const media=el(tag,undefined,view)
    const tools=el("div",undefined,card);tools.className="row"
    const status=el("small","Checking…",tools)
    const check=async()=>{
      status.textContent="Checking…"
      try{
        const path="part/"+i
        if(tag==="pre"){
          const r=await fetch(path)
          if(!r.ok)throw Error()
          const value=await r.text()
          media.textContent=value
          status.textContent=value.split("\\n").length+" lines · "+value.length+" characters"
        }else{
          media.onerror=()=>{status.textContent="This browser could not decode the file."}
          if(tag==="img")media.onload=()=>{status.textContent=media.naturalWidth+" × "+media.naturalHeight+" px"}
          else{
            media.controls=true
            media.onloadedmetadata=()=>{status.textContent=(tag==="video"?media.videoWidth+" × "+media.videoHeight+" · ":"")+media.duration.toFixed(2)+" s"}
          }
          media.src=path
          if(tag!=="img")media.load()
        }
      }catch{status.textContent="File unavailable."}
    }
    if(tag==="video"||tag==="audio")button(tools,"Replay",async()=>{
      media.currentTime=0
      try{await media.play()}catch{status.textContent="Playback unavailable."}
    })
    if(tag==="img"||tag==="video"){
      const size=button(tools,"Native size",()=>{
        size.textContent=view.classList.toggle("fit")?"Native size":"Fit window"
      })
    }
    button(tools,"Re-run check",check)
    check()
  }
  const row=el("div",undefined,card);row.className="row"
  for(const [id,title] of [["pass","Pass"],["fix","Needs work"],["skip","Skip"]]){
    const label=el("label",undefined,row), radio=el("input",undefined,label)
    radio.type="radio";radio.name="result"+i;radio.value=id;radio.required=true;radio.onchange=progress
    label.append(title)
  }
  const note=el("input",undefined,row)
  note.type="text";note.placeholder="Optional note";note.maxLength=160;note.autocomplete="off"
  note.setAttribute("aria-label","Note for part "+(i+1))
  responses.push(()=>({verdict:row.querySelector(":checked")?.value,note:note.value.trim()}))
}
progress()
fetch("parts").then(r=>r.json()).then(parts=>{parts.forEach(part);progress()})
  .catch(()=>{message.textContent="This review is unavailable."})
`

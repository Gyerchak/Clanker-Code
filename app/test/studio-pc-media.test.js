import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { findBinary } from "../src/context/platform.js"
import { screenCandidates } from "../src/context/studio-image.js"
import { renderStudioMedia } from "../src/context/studio-media.js"

const linux=process.platform==="linux"
const ffmpeg=linux && findBinary("ffmpeg")
const fd=ffmpeg && /^\s*fd\s*$/m.test(spawnSync(ffmpeg,["-hide_banner","-protocols"],{
  encoding:"utf8",timeout:5000,
}).stdout?.split("Output:")[0]??"")
const decoding={skip:fd?false:"Linux FFmpeg with fd input required",timeout:15000}

async function fixture(t,name,contents) {
  const root=await mkdtemp(path.join(await realpath(tmpdir()),"studio-media-"))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const folder=path.join(root,"captures")
  const file=path.join(folder,name)
  await mkdir(folder)
  await writeFile(file,contents)
  const [source]=await screenCandidates([{name:"captures",path:folder}],root)
  assert.ok(source)
  return {source,file,root}
}

test("capture identity, type and cancellation are checked before decoding",{skip:!linux},async t=>{
  const {source,file}=await fixture(t,"invalid.png","unplayable")
  const options={preview:true,frame:assert.fail}
  await assert.rejects(renderStudioMedia({...source,kind:"audio"},options),/Unsupported media/)
  await assert.rejects(renderStudioMedia(source,{...options,signal:AbortSignal.abort()}),{name:"AbortError"})
  await writeFile(file,"different content")
  await assert.rejects(renderStudioMedia(source,options),/Capture changed/)
})

test("FFmpeg refuses invalid image data without publishing a partial frame",decoding,async t=>{
  const {source}=await fixture(t,"broken.png","not a picture")
  await assert.rejects(renderStudioMedia(source,{preview:true,frame:assert.fail}),/No playable frames/)
})

test("animated media has one silent preview and aborts after the first playback frame",decoding,async t=>{
  // Two 1x1 indexed frames with independent graphic control blocks.
  const gif=Buffer.from("47494638396101000100800000ff00000000ff"+
    "21f904000a0000002c0000000001000100000202440100"+
    "21f904000a0000002c00000000010001000002024c01003b","hex")
  const {source}=await fixture(t,"sample.gif",gif)
  const frames=[]
  await renderStudioMedia(source,{preview:true,frame:bytes=>frames.push(bytes)})
  assert.equal(frames.length,1)
  assert.equal(frames[0].length,544*306*4)
  const control=new AbortController()
  let count=0
  await assert.rejects(renderStudioMedia(source,{preview:false,signal:control.signal,frame(){
    count++
    control.abort()
  }}),/abort|No playable frames/i)
  assert.equal(count,1)
})

test("audio preview is silent and playback delivers stereo PCM to an isolated sink",decoding,async t=>{
  // A single short pulse train, mono 16-bit PCM at 48 kHz.
  const samples=9600
  const wav=Buffer.alloc(44+samples*2)
  wav.write("RIFF")
  wav.writeUInt32LE(wav.length-8,4)
  wav.write("WAVEfmt ",8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(48000,24)
  wav.writeUInt32LE(96000,28)
  wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34)
  wav.write("data",36)
  wav.writeUInt32LE(samples*2,40)
  for(let i=0;i<samples;i+=17)wav.writeInt16LE(16000,44+i*2)
  const {source,root}=await fixture(t,"pulse.wav",wav)
  const sink=path.join(root,"mpv"),output=path.join(root,"raw")
  await writeFile(sink,'#!/bin/sh\n/bin/cat > "${0%/*}/raw"\n',{mode:0o700})
  const original=process.env.PATH
  process.env.PATH=root+path.delimiter+original
  t.after(()=>{
    process.env.PATH=original
    findBinary("mpv",{refresh:true})
  })
  assert.equal(findBinary("mpv",{refresh:true}),sink)
  const frames=[]
  const frame=data=>frames.push(data)
  await renderStudioMedia(source,{preview:true,frame})
  assert.equal(frames.length,1)
  assert.equal(frames[0].length,544*306*4)
  await assert.rejects(readFile(output),{code:"ENOENT"})
  await renderStudioMedia(source,{preview:false,frame})
  const pcm=await readFile(output)
  assert.equal(pcm.length,samples*4)
  assert.ok(pcm.some(byte=>byte!==0))
  assert.equal(frames.length,3)
})

function twoPages() {
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>"]
  for(const id of [5,6])objects.push("<< /Type /Page /Parent 2 0 R /Resources << >> /MediaBox [0 0 64 64] /Contents "+id+" 0 R >>")
  for(const color of ["1 0 0","0 0 1"]){
    const stream=color+" rg 0 0 64 64 re f\n"
    objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream")
  }
  let pdf="%PDF-1.4\n",index="xref\n0 7\n0000000000 65535 f \n"
  for(const [i,object] of objects.entries()) {
    index+=String(pdf.length).padStart(10,"0")+" 00000 n \n"
    pdf+=(i+1)+" 0 obj\n"+object+"\nendobj\n"
  }
  return pdf+index+"trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF\n"
}

test("PDF paging selects the requested page and zoom increases the packed resolution",
  {skip:!linux||!findBinary("pdfinfo")||!findBinary("pdftoppm")},async t=>{
    const {source}=await fixture(t,"colors.pdf",twoPages())
    for(const [page,width,height,rgb] of [[0,544,306,[255,0,0]],[1,1632,918,[0,0,255]]]){
      const frames=[]
      const result=await renderStudioMedia(source,{page,zoom:page===1,frame:bytes=>frames.push(bytes)})
      assert.equal(result.pages,2)
      assert.equal(frames.length,1)
      assert.equal(frames[0].length,width*height*4)
      const mid=(height/2*width+width/2)*4
      assert.deepEqual([...frames[0].subarray(mid,mid+3)],rgb)
    }
  })

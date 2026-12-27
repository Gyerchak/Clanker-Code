import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"
import {test} from "node:test"
import {buildSync} from "esbuild"

test("terminal drops accept local URI lists, spaces and UTF-8 while retaining prose", t=>{
  const dir=mkdtempSync(join(tmpdir(),"clanker-terminal-drop-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  symlinkSync(fileURLToPath(new URL("../node_modules",import.meta.url)),join(dir,"node_modules"))
  buildSync({bundle:true,format:"esm",platform:"node",packages:"external",outfile:join(dir,"attachments.mjs"),
    stdin:{resolveDir:fileURLToPath(new URL("../src/context/",import.meta.url)),contents:'export {pastedPaths} from "./attachments";'}})
  mkdirSync(join(dir,"folder"))
  for (const name of ["folder/café plan.txt","two  spaces.txt","it's real.txt","basic.txt"])
    writeFileSync(join(dir,name),"synthetic fixture")
  const child=spawnSync(process.execPath,["--conditions=browser","--input-type=module","-e",String.raw`
    import assert from "node:assert/strict"
    import {join} from "node:path"
    import {pathToFileURL} from "node:url"
    const {pastedPaths}=await import("./attachments.mjs")
    const cwd=process.cwd()
    const cafe=join(cwd,"folder","café plan.txt"), spaces=join(cwd,"two  spaces.txt"), quote=join(cwd,"it's real.txt")
    const uri=path=>String(pathToFileURL(path))
    const paths=text=>pastedPaths(text,cwd)
    assert.deepEqual(paths("# GTK drop\r\n"+uri(cafe)+"\r\n\r\n"+uri(spaces)+"\r\n"),[cafe,spaces])
    assert.deepEqual(paths("\uFEFF"+uri(cafe)+"\n"+uri(quote)),[cafe,quote])
    assert.deepEqual(paths('"'+cafe+'" "'+spaces+'"'),[cafe,spaces])
    assert.deepEqual(paths(cafe+" "+spaces+" "+quote),[cafe,spaces,quote])
    assert.deepEqual(paths("folder/café\\ plan.txt"),[cafe])
    assert.deepEqual(paths(uri(cafe)+" "+uri(spaces)),[cafe,spaces])
    assert.deepEqual(paths(join(cwd,"folder")),[join(cwd,"folder")])
    assert.equal(paths("Please read "+cafe),undefined)
    assert.equal(paths("basic.txt"),undefined)
    assert.equal(paths(uri(cafe)+"\nhttps://example.test/a"),undefined)
    assert.equal(paths(uri(cafe)+"\nfile:///missing.txt"),undefined)
    assert.equal(paths(uri(cafe).replace("file:///","file://untrusted.example/")),undefined)
    assert.equal(paths(uri(cafe)+"#fragment"),undefined)
  `],{cwd:dir,encoding:"utf8",timeout:10000,env:{...process.env,XDG_CONFIG_HOME:join(dir,"config"),
    XDG_STATE_HOME:join(dir,"state"),XDG_DATA_HOME:join(dir,"data"),XDG_CACHE_HOME:join(dir,"cache")}})
  assert.ifError(child.error)
  assert.equal(child.status,0,child.stderr)
})

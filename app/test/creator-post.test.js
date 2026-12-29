import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { creatorPost as lookup } from '../tools/studio/creator-post.mjs'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'

const handle = 'example_author'
const title = 'Harbor Lights'
const id = '1111111111111111111'
const secret = 'PRIVATE_FIXTURE_TOKEN'
const args = ['--creator', handle, '--title', title, '--seconds', '30', '--limit', '7']

// Exercise the exact subprocess contract without running programs or using the network.
function sandbox(t, overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'creator-post-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const post = { id, title, duration: 30, upload_date: '20260101' }
  const log = []
  const details = {
    ...post, uploader: handle, uploader_id: '5555555555555555555',
    webpage_url: 'https://www.tiktok.com/@' + handle + '/video/' + id,
    formats:[{ext:'mp4',protocol:'https',vcodec:'h265',acodec:'aac'}],
    ...overrides.metadata
  }
  const spawn = (tool, argv, opts) => {
    assert.equal(opts.shell,false)
    log.push({tool,argv})
    const child=Object.assign(new EventEmitter(), {stdout:new PassThrough(),kill(){}})
    queueMicrotask(() => {
      if(overrides.fail) {
        child.emit('error',new Error(secret))
        return
      }
      const line = obj => child.stdout.write(JSON.stringify(obj)+'\n')
      if(tool==='ffprobe') {
        line({format:{duration:String(overrides.probe ?? 30)}, streams:[
          {codec_type:'video',codec_name:'h264',width:720,height:1280,nb_read_packets:900},
          {codec_type:'audio',codec_name:'aac',channels:2,nb_read_packets:overrides.silent?0:100}
        ]})
      } else if(argv.includes('--flat-playlist')) {
        for(const row of [
          {...post,id:'2222222222222222222',title:title+' remix'},
          {...post,id:'3333333333333333333',title:'Harbor Light'},
          {...post,id:'4444444444444444444',duration:60},post
        ])line(row)
      } else if(argv.includes('--dump-single-json')) line(details)
      else child.stdout.write('fake MP4')
      child.stdout.end()
      child.emit('close',0)
    })
    return child
  }
  return { creatorPost:args=>lookup(args,{spawn}), out:join(dir,'clip $HOME ; (1).mp4'), calls:()=>log }
}

test('discovery skips approximate titles and wrong durations before verifying the exact post', async t => {
  const { calls, creatorPost } = sandbox(t)
  await creatorPost(args.slice())
  const log = calls()
  assert.deepEqual(log.map(call => call.tool), ['yt-dlp', 'yt-dlp'])
  const [list, detail] = log.map(call => call.argv)
  assert.ok(list.includes('--flat-playlist'))
  assert.equal(list[list.indexOf('--print') + 1], '%(.{id,duration,upload_date,title})j')
  assert.ok(list.includes('7'))
  assert.ok(list.some(value => value.endsWith('/@' + handle)))
  assert.ok(detail.includes('--skip-download') && detail.includes('--dump-single-json'))
  assert.ok(detail.some(value => value.endsWith('/video/' + id)))
})

test('normalizes case and spacing and tolerates a one-second difference', async t => {
  const { calls, creatorPost } = sandbox(t)
  await creatorPost(['--creator', handle, '--title', '  HARBOR   lights ', '--seconds', '31'])
  assert.ok(calls().some(({ argv }) => argv.includes('--dump-single-json') && argv.some(v => v.endsWith(id))))
})

test('rejects unsafe handles before launching any tool', async t => {
  const { calls, creatorPost } = sandbox(t)
  await assert.rejects(creatorPost(['--creator', 'example_author;echo bad', ...args.slice(2)]))
  assert.deepEqual(calls(), [])
})

test('rejects a different uploader even when the post URL and title match', async t => {
  const { calls, out, creatorPost } = sandbox(t, { metadata: { uploader: 'example_other' } })
  await assert.rejects(creatorPost([...args, '--out', out]))
  assert.ok(calls().some(({ argv }) => argv.includes('--dump-single-json')))
  assert.equal(calls().length, 2)
  assert.equal(existsSync(out), false)
})

test('tool errors do not expose credentials or signed URL tokens', async t => {
  const { calls, creatorPost } = sandbox(t, { fail: true })
  await assert.rejects(creatorPost(args.slice()), error => {
    assert.ok(!String(error).includes(secret), 'leaked tool stderr')
    return true
  })
  assert.equal(calls().length, 1)
})

test('preserves an existing destination', async t => {
  const { out, calls, creatorPost } = sandbox(t)
  writeFileSync(out, 'keep this')
  await assert.rejects(creatorPost([...args, '--out', out]))
  assert.equal(readFileSync(out, 'utf8'), 'keep this')
  assert.equal(calls().length,0)
})

test('retrieves only the verified post once and probes the MP4 with safe argv', async t => {
  const { out, calls, creatorPost } = sandbox(t)
  await creatorPost([...args, '--out', out])
  const log = calls()
  assert.deepEqual(log.map(call => call.tool), ['yt-dlp', 'yt-dlp', 'yt-dlp', 'ffprobe'])
  const download = log[2].argv
  assert.ok(download.includes(`https://www.tiktok.com/@${handle}/video/${id}`))
  assert.ok(!download.includes('--skip-download'))
  assert.equal(download[download.indexOf('-o')+1], '-')
  assert.equal(log.at(-1).argv.at(-1), out)
  assert.equal(readFileSync(out, 'utf8'), 'fake MP4')
})

test('rejects a download whose probed duration differs substantially', async t => {
  const { out, calls, creatorPost } = sandbox(t, { probe: 90 })
  await assert.rejects(creatorPost([...args, '--out', out]))
  assert.ok(calls().some(call => call.tool === 'ffprobe'))
})

test('refuses private metadata, unavailable formats, changed IDs and invalid files', async t => {
  for (const metadata of [{availability:'private'}, {formats:[]}, {id:'9876543210987654321'}]) {
    const { creatorPost,calls,out }=sandbox(t,{metadata})
    await assert.rejects(creatorPost([...args,'--out',out]))
    assert.equal(calls().length,2)
    assert.equal(existsSync(out),false)
  }
  const { creatorPost,out }=sandbox(t,{silent:true})
  await assert.rejects(creatorPost([...args,'--out',out]))
  assert.equal(existsSync(out),false)
})

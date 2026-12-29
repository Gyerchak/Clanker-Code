import { spawn as spawnProcess } from 'node:child_process';
import { closeSync, fstatSync, lstatSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const maxBytes = 1_000_000_000;
const base = ['--ignore-config', '--no-remote-components', '--no-cache-dir',
  '--no-plugin-dirs', '--no-js-runtimes', '--socket-timeout', '15', '--retries', '1', '--extractor-retries', '1'];

function normalize(title) {
  return typeof title === 'string'
    ? title.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, ' ').trim()
    : '';
}

function argumentsFor(args) {
  const usage = 'Expected --creator HANDLE --title TEXT --seconds N [--limit 1..5000] [--out NEW.mp4]';
  let values;
  try {
    const options = Object.fromEntries(['creator', 'title', 'seconds', 'limit', 'out']
      .map(key => [key, { type: 'string' }]));
    const parsed = parseArgs({ args, options, tokens: true });
    if (parsed.tokens.length !== Object.keys(parsed.values).length) throw new Error();
    values = parsed.values;
  } catch { throw new Error(usage); }
  const { title, seconds, limit = '5000', out } = values;
  const creator = values.creator?.replace(/^@/, '').toLowerCase() ?? '';
  const key = normalize(title);
  if (!/^[a-z0-9._]{1,24}$/i.test(creator) || creator.endsWith('.') ||
      !key || key.length > 4096 || /https?:\/\//i.test(title) ||
      !/^\d+(?:\.\d+)?$/.test(seconds) || !Number.isFinite(+seconds) || +seconds <= 0 ||
      !/^[1-9]\d*$/.test(limit) || +limit > 5000 ||
      (out !== undefined && (!/\.mp4$/i.test(out) || /[\x00-\x1f]|:\/\//.test(out)))) {
    throw new Error(usage);
  }
  return { creator, key, seconds: +seconds, limit: +limit, out };
}

// A true result from consume ends a lazy playlist immediately. Never forward diagnostics.
function run(options, stage, command, args, consume) {
  return new Promise((accept, reject) => {
    let child, timer, done = false;
    function finish(error, stop = true) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (stop) {
        try { child?.kill('SIGKILL'); } catch { /* already closed */ }
      }
      if (error) reject(new Error(stage + ' ' + error));
      else accept();
    }
    const fail = () => finish('failed');
    try {
      child = (options.spawn ?? spawnProcess)(command, args, {
        shell: false, stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TMPDIR: process.env.TMPDIR,
          TEMP: process.env.TEMP, TMP: process.env.TMP, LANG: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' }
      });
      timer = setTimeout(() => finish('timed out'), options.timeoutMs ?? 300_000);
      child.on('error', fail);
      child.once('close', code => finish(code === 0 ? null : 'failed', false));
      child.stdout.on('error', fail);
      child.stdout.on('data', chunk => {
        if (done) return;
        try { if (consume(chunk)) finish(); } catch { fail(); }
      });
    } catch { fail(); }
  });
}

async function json(options, stage, command, args) {
  const chunks = [];
  let size = 0;
  await run(options, stage, command, args, chunk => {
    if ((size += chunk.length) > 8_388_608) throw new Error();
    chunks.push(Buffer.from(chunk));
  });
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new Error(stage + ' returned invalid metadata'); }
}

async function discover(options, profile, limit, matches) {
  let scanned = 0, id, pending = Buffer.alloc(0);
  function entry(line) {
    if (!line.trim()) return false;
    const post = JSON.parse(line);
    scanned++;
    if (matches(post) && typeof post.id === 'string' && /^[1-9]\d{14,19}$/.test(post.id)) {
      id = post.id;
    }
    return !!id || scanned >= limit;
  }
  await run(options, 'Creator lookup', 'yt-dlp', [...base, '--flat-playlist', '--skip-download',
    '--lazy-playlist', '--playlist-end', String(limit), '--print',
    '%(.{id,duration,upload_date,title})j', profile], chunk => {
    pending = Buffer.concat([pending, Buffer.from(chunk)]);
    if (pending.length > 262144) throw new Error();
    let end;
    while ((end = pending.indexOf(10)) >= 0) {
      if (entry(pending.toString('utf8', 0, end))) return true;
      pending = pending.subarray(end + 1);
    }
    return false;
  });
  if (!id && scanned < limit && pending.length) {
    try { entry(pending.toString()); } catch { throw new Error('Invalid playlist entry'); }
  }
  if (!id) throw new Error('No matching public post found');
  return { id, scanned };
}

async function download(options, url, file, seconds) {
  let fd;
  try { fd = openSync(file, 'wx+', 0o600); }
  catch { throw new Error('Output must be a new writable MP4 file'); }
  function sameFile() {
    const stat = fstatSync(fd);
    const current = lstatSync(file);
    return current.dev === stat.dev && current.ino === stat.ino;
  }
  try {
    let bytes = 0;
    await run(options, 'Post download', 'yt-dlp', [...base, '--no-playlist', '--no-progress',
      '--max-filesize', String(maxBytes), '-f', 'best[ext=mp4][protocol=https][vcodec!=none][acodec!=none]',
      '-o', '-', url], chunk => {
      if ((bytes += chunk.length) > maxBytes) throw new Error();
      writeFileSync(fd, chunk);
    });
    if (!bytes || fstatSync(fd).size !== bytes) throw new Error();

    // Verify the same local file on Linux, macOS and Windows. Do not follow playlists or URLs.
    if (!sameFile()) throw new Error();
    const probe = await json(options, 'Media verification', 'ffprobe', ['-v', 'error',
      '-protocol_whitelist', 'file', '-f', 'mov', '-count_packets', '-show_entries',
      'format=duration:stream=codec_type,codec_name,nb_read_packets,width,height,channels:stream_disposition=attached_pic',
      '-of', 'json', '-i', file]);
    const streams = probe.streams.filter(s => s.codec_name && s.codec_name !== 'unknown' && +s.nb_read_packets > 0);
    const duration = Number(probe.format.duration);
    if (!streams.some(s => s.codec_type === 'video' && s.width > 0 && s.height > 0 && !s.disposition?.attached_pic) ||
        !streams.some(s => s.codec_type === 'audio' && s.channels > 0) ||
        !(duration > 0 && Math.abs(duration - seconds) <= 1) || !sameFile()) throw new Error();
  } catch {
    try { if (sameFile()) unlinkSync(file); }
    catch { throw new Error('Download failed. Check output for a partial file'); }
    throw new Error('Download or MP4 verification failed');
  } finally { closeSync(fd); }
}

// The caller must authorize --out explicitly and exclude protected music.
export async function creatorPost(argv, options = {}) {
  const { creator, key, seconds, limit, out } = argumentsFor(argv);
  if (out && lstatSync(resolve(out), { throwIfNoEntry: false }))
    throw new Error('Output already exists. Verify or reuse it before starting another download.');
  const profile = 'https://www.tiktok.com/@' + creator;
  const matches = post => normalize(post?.title) === key &&
    typeof post.duration === 'number' && post.duration > 0 && Math.abs(post.duration - seconds) <= 1;
  const { id, scanned } = await discover(options, profile, limit, matches);
  const url = profile + '/video/' + id;
  const post = await json(options, 'Post verification', 'yt-dlp',
    [...base, '--no-playlist', '--skip-download', '--dump-single-json', url]);
  // Some public TikTok responses omit availability. Require a public, unauthenticated
  // combined MP4 format in that case as well. A title alone never authorizes a match.
  const available = post?.formats?.some(f => f.ext === 'mp4' && f.protocol === 'https' &&
    f.vcodec && f.vcodec !== 'none' && f.acodec && f.acodec !== 'none' && !f.has_drm);
  if (!available || post?.id !== id || post.webpage_url !== url || (post.availability != null && post.availability !== 'public') ||
      typeof post.uploader !== 'string' || post.uploader.replace(/^@/, '').toLowerCase() !== creator.toLowerCase() ||
      !matches(post) || /[\x00-\x1f]|https?:\/\//i.test(post.title)) {
    throw new Error('Public post identity or metadata could not be verified');
  }
  const result = { id, url, title: post.title, creator, duration: post.duration, scanned };
  if (out !== undefined) {
    result.file = resolve(out);
    await download(options, url, result.file, seconds);
  }
  return result;
}

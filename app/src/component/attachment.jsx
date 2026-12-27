import { FrameBufferRenderable, NativeImage, RGBA, resolveImageRenderProtocol } from "@opentui/core"
import { extend, useRenderer, useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount, Show } from "solid-js"
import { addThumb, sizeText, displayPath } from "../context/attachments"
import { spawn } from "node:child_process"
import { statSync } from "node:fs"
import { resolve } from "node:path"
import { cellScratch, cellSize, photoPan, photoViewport, quadrantCell } from "../context/mediacells"
import { config } from "../context/config"
import { openCommand } from "../context/platform"
import { canDecode, canPlaySound, durationText, mediaSource, playFrames, playSound, probe, stillFrame } from "../context/media"
import { filetype } from "../routes/tools"
import { syntax, theme } from "../context/theme"
import { useLayer } from "../context/keymap"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { dialog } from "../ui/dialog"

// Attachment chips and previews, shared by the prompt (what will be sent) and the transcript (what was sent).
// Pictures open a full-screen inspector. GIFs, videos and sound keep their inline playback controls.

/**
 * A frame buffer Solid can create: @opentui/solid constructs an element first and sets width/height after, but
 * FrameBufferRenderable needs them in its constructor (it threw on every picture). Starts at 1×1, redraws on resize.
 */
class PixelsRenderable extends FrameBufferRenderable {
  constructor(ctx, options) {
    super(ctx, { ...options, width: Number.isSafeInteger(options?.width) && options.width > 0 ? options.width : 1, height: Number.isSafeInteger(options?.height) && options.height > 0 ? options.height : 1 })
  }
  onResize(width, height) {
    super.onResize(width, height)
    this.redraw?.()
  }
}
extend({ pixels: PixelsRenderable })

const BADGE = { image: "img", pdf: "pdf", text: "file", dir: "dir", binary: "bin", video: "vid", audio: "aud" }

function facts(item) {
  return [
    item.width && item.height ? `${item.width}×${item.height}` : "",
    item.duration ? durationText(item.duration) : "",
    item.lines ? `${item.lines} lines` : "",
    sizeText(item.size),
  ]
    .filter(Boolean)
    .join(" · ")
}

/** One chip: kind badge, name, size; `onRemove` adds a ✕. */
export function AttachmentChip(props) {
  const media = () => ["image", "pdf", "video", "audio"].includes(props.item.kind)
  return (
    <text fg={theme.text} wrapMode="none" onMouseUp={event => {
      if (event.button !== 0) return
      event.stopPropagation()
      const action = props.onRemove ?? props.onPress
      action?.()
    }}>
      <span style={{ bg: media() ? theme.secondary : theme.accent, fg: theme.backgroundPanel, bold: true }}>
        {" "}
        {BADGE[props.item.kind] ?? "file"}{" "}
      </span>
      <span style={{ bg: theme.backgroundElement, fg: theme.text }}>
        {" "}
        {props.item.token && (props.item.kind === "image" || props.item.kind === "pdf") ? `${props.item.token} ` : ""}
        {props.item.path ? displayPath(props.item.path) : props.item.name}{" "}
      </span>
      <Show when={facts(props.item)}>
        <span style={{ bg: theme.backgroundElement, fg: theme.textMuted }}>{facts(props.item)} </span>
      </Show>
      <Show when={props.onRemove}>
        <span style={{ bg: theme.backgroundElement, fg: theme.error }}>✕ </span>
      </Show>
    </text>
  )
}

/** Bytes per pixel of a frame: RGB, or RGBA (premultiplied from ffmpeg, straight from ImageMagick). */
const channelsOf = (frame) => (frame.channels === 4 ? 4 : 3)

/** The colour a cell shows for one pixel: transparent parts show the chat's background `bg` ([r, g, b]). */
function pixel(rgb, i, channels, premultiplied, bg) {
  if (channels === 3) return RGBA.fromInts(rgb[i], rgb[i + 1], rgb[i + 2], 255)
  const a = rgb[i + 3] / 255
  const keep = premultiplied ? 1 : a
  const mix = (c, back) => Math.max(0, Math.min(255, Math.round(c * keep + back * (1 - a))))
  return RGBA.fromInts(mix(rgb[i], bg[0]), mix(rgb[i + 1], bg[1]), mix(rgb[i + 2], bg[2]), 255)
}

const frameColumns = frame => frame.quadrants ? frame.w / 2 : frame.w

/** Render 2×2 samples per cell. Existing thumbnails and waveforms keep their 1×2 format. */
function Pixels(props) {
  let view
  const cell = cellScratch()
  const draw = () => {
    const frame = props.frame
    if (!view || view.isDestroyed || !frame) return
    const buffer = view.frameBuffer
    const rows = Math.floor(frame.h / 2)
    // Until layout gives the buffer its size, a drawing would be cut: onResize draws again.
    const columns = frameColumns(frame)
    if (buffer.width < columns || buffer.height < rows) return
    const rgb = frame.rgb
    const channels = channelsOf(frame)
    const premultiplied = frame.alpha === "pre"
    const bg = (props.background ?? theme.backgroundPanel).toInts()
    const stride = frame.stride ?? frame.w * channels
    for (let y = 0; y < rows; y++) {
      const top = y * 2 * stride
      const bottom = (y * 2 + 1) * stride
      for (let x = 0; x < columns; x++) {
        if (frame.quadrants) {
          const glyph = quadrantCell(rgb, top + x * 8, bottom + x * 8, bg, cell, premultiplied)
          const { fg, bg: back } = cell
          buffer.setCell(x, y, glyph, RGBA.fromInts(fg[0], fg[1], fg[2], 255), RGBA.fromInts(back[0], back[1], back[2], 255))
          continue
        }
        buffer.setCell(x, y, "▀", pixel(rgb, top + x * channels, channels, premultiplied, bg), pixel(rgb, bottom + x * channels, channels, premultiplied, bg))
      }
    }
    view.requestRender()
  }
  createEffect(on([() => props.frame, () => props.background], draw))
  return (
    <pixels
      width={frameColumns(props.frame)}
      height={Math.floor(props.frame.h / 2)}
      flexShrink={0}
      ref={(r) => {
        view = r
        r.redraw = draw
        setTimeout(draw, 0)
      }}
    />
  )
}

/**
 * A frame that can be drawn: whole positive pixel sizes and enough bytes. Anything else (a thumbnail saved by
 * an older Clanker-Code in another shape, a cut-off decode) is skipped: a frame buffer of NaN width throws while the
 * transcript is drawn, which used to stop the saved tabs from coming back.
 */
function drawable(frame) {
  if (!frame?.rgb || !Number.isSafeInteger(frame.w) || !Number.isSafeInteger(frame.h)) return false
  if (frame.w < 1 || frame.h < 2 || frame.w > 2000 || frame.h > 4000) return false
  if (frame.quadrants && (frame.w % 2 || frame.channels !== 4)) return false
  const packed = frame.w * channelsOf(frame)
  const stride = frame.stride ?? packed
  return stride >= packed && frame.rgb.length >= (Math.floor(frame.h / 2) * 2 - 1) * stride + packed
}

/** A thumbnail as stored ({ w, h rows, rgb base64 }), as a frame, when it is in that shape. */
function thumbFrame(thumb) {
  if (!thumb || typeof thumb.rgb !== "string") return undefined
  const frame = { w: thumb.w, h: thumb.h * 2, rgb: Buffer.from(thumb.rgb, "base64"), channels: thumb.channels === 4 ? 4 : 3 }
  return drawable(frame) ? frame : undefined
}

/** A frame at its size: a new size gets a new buffer (the old one can't change size under a drawing). */
function Frame(props) {
  const size = createMemo(() => (drawable(props.frame) ? `${frameColumns(props.frame)}x${props.frame.h}` : ""))
  return (
    <Show when={size()} keyed>
      {() => <Pixels frame={props.frame} background={props.background} />}
    </Show>
  )
}

/** The small prompt-time thumbnail (base64 RGB) as pixels; kept for plugins that used it. */
export function ThumbView(props) {
  const frame = createMemo(() => thumbFrame(props.thumb))
  return <Frame frame={frame()} background={props.background} />
}

const stills = new Map()
async function cachedStill(key, make) {
  if (!stills.has(key)) {
    if (stills.size >= 48) stills.delete(stills.keys().next().value)
    const pending = make().catch(() => undefined)
    stills.set(key, pending)
    pending.then(frame => { if (!frame && stills.get(key) === pending) stills.delete(key) })
  }
  return stills.get(key)
}

const mediaCapabilities = new WeakMap()
function rendererCapabilities(renderer) {
  if (!mediaCapabilities.has(renderer)) {
    const [caps, setCaps] = createSignal(renderer.capabilities)
    renderer.on("capabilities", () => setCaps(renderer.capabilities))
    mediaCapabilities.set(renderer, caps)
  }
  return mediaCapabilities.get(renderer)
}

const fitFocus = { zoom: "fit", x: 0.5, y: 0.5 }
const entirePhoto = (crop, info) => crop.width === info.width && crop.height === info.height

function openOriginal(file) {
  if (!file || isRemoteLinkInput()) return
  const [command, args] = openCommand(file)
  try {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true })
    child.on("error", () => {})
    child.unref()
  } catch {}
}

function photoFrame(image, viewport) {
  const { crop, columns, rows } = viewport
  const w = columns * 2, h = rows * 2
  let region, scaled
  try {
    const input = entirePhoto(crop, image) ? image : (region = image.extract(crop))
    const pixelDetail = w >= input.width && h >= input.height
    scaled = input.resize({ width: w, height: h, kernel: pixelDetail ? "nearest" : "area" })
    const raw = scaled.raw()
    return { w, h, stride: raw.stride, rgb: raw.data, channels: 4, quadrants: true }
  } finally {
    scaled?.dispose()
    region?.dispose()
  }
}

/** Reuse the same source-region viewer for sent photographs and report evidence. */
export function inspectPhoto(item, allowed) {
  if (allowed && !allowed()) return
  dialog.push(() => <PhotoViewer item={item} allowed={allowed} />, undefined, "xlarge")
}

function PhotoViewer(props) {
  const renderer = useRenderer()
  const dimensions = useTerminalDimensions()
  const caps = rendererCapabilities(renderer)
  const item = props.item
  const source = mediaSource(item)
  const file = source && resolve(source)
  const [asset, setAsset] = createSignal()
  const [loading, setLoading] = createSignal(true)
  const [focus, setFocus] = createSignal(fitFocus)
  const [nativeFailed, setNativeFailed] = createSignal(false)
  const [frame, setFrame] = createSignal()
  const [decoding, setDecoding] = createSignal(false)
  const [resolution, setResolution] = createSignal(renderer.resolution)
  let original
  const load = new AbortController()
  // OpenTUI requests new pixel dimensions on resize; the reply comes after
  // the cell resize event and repaints without emitting another resize.
  const refreshResolution = () => setResolution(renderer.resolution)
  renderer.on("frame", refreshResolution)
  renderer.on("resize", refreshResolution)
  onMount(() => {
    dialog.setFullscreen(true)
    void (async () => {
      try {
        const owner = renderer.nativeScene.resourceContext
        if (item.bytes || file) original = await NativeImage.load(item.bytes ?? file, { owner, signal: load.signal })
        if (load.signal.aborted) {
          original?.dispose()
          return
        }
        if (original) setAsset({ image: original, info: original.info() })
      } catch {
        if (file && !load.signal.aborted && canDecode()) {
          const info = await probe(file, load.signal)
          if (!load.signal.aborted && info?.width && info?.height) setAsset({ info })
        }
      } finally {
        if (!load.signal.aborted) setLoading(false)
      }
    })()
  })
  onCleanup(() => {
    renderer.off("frame", refreshResolution)
    renderer.off("resize", refreshResolution)
    load.abort()
    original?.dispose()
  })
  createEffect(() => { if (props.allowed && !props.allowed()) dialog.pop() })
  const protocol = createMemo(() => {
    return asset()?.image && !nativeFailed()
      ? resolveImageRenderProtocol("auto", caps(), !!resolution())
      : "blocks"
  })
  const viewport = createMemo(() => {
    const info = asset()?.info
    if (!info) return
    const { width, height } = dimensions()
    const res = resolution()
    const hasResolution = !!(res?.width && res.height && width && height)
    const native = protocol() !== "blocks"
    const aspect = hasResolution ? res.height * width / (res.width * height) : 2
    const pixels = {
      native,
      x: native && hasResolution ? res.width / width : 2,
      y: native && hasResolution ? res.height / height : 2 * aspect,
    }
    return photoViewport(info, Math.max(1, Math.min(400, width - 2)),
      Math.max(1, Math.min(200, height - (width < 55 ? 7 : 5))), pixels, focus())
  })
  createEffect(() => {
    const area = viewport()
    const current = asset()
    setFrame(undefined)
    setDecoding(false)
    if (!area || protocol() !== "blocks") return
    if (current.image) {
      try {
        setFrame(photoFrame(current.image, area))
        return
      } catch {}
    }
    if (!file || !canDecode()) return
    const decode = new AbortController()
    setDecoding(true)
    onCleanup(() => decode.abort())
    void stillFrame(file, current.info, area.columns, area.rows, {
      crop: area.crop, quadrants: true, pixelDetail: true, signal: decode.signal,
    }).then(next => {
      if (decode.signal.aborted) return
      setFrame(next)
      setDecoding(false)
    })
  })
  const changeZoom = (factor) => {
    const area = viewport()
    if (!area) return
    const zoom = Math.max(area.fit, Math.min(area.max, area.scale * factor))
    const next = zoom === area.fit ? "fit" : zoom
    setFocus(current => current.zoom === next ? current : { ...current, zoom: next })
  }
  const move = (x, y) => {
    const area = viewport()
    if (!area) return
    const { crop } = area
    const next = photoPan(asset().info, crop, x * crop.width / 3, y * crop.height / 3)
    setFocus(current => current.x === next.x && current.y === next.y ? current : { ...current, ...next })
  }
  const fit = () => setFocus(fitFocus)
  const detail = () => setFocus(current => ({ ...current, zoom: "detail" }))
  useLayer({ priority: 105, commands: () => [], handler(event) {
    if (event.ctrl || event.meta || event.super || event.alt) return false
    switch (event.sequence ?? event.name) {
      case "0": fit(); return true
      case "1": detail(); return true
      case "=":
      case "+": changeZoom(2); return true
      case "-": changeZoom(0.5); return true
    }
    switch (event.name) {
      case "left": move(-1, 0); return true
      case "up": move(0, -1); return true
      case "down": move(0, 1); return true
      case "right": move(1, 0); return true
      default: return false
    }
  } })
  const press = fn => event => {
    event.stopPropagation()
    if (event.button === 0 && !renderer.getSelection()?.getSelectedText()) fn()
  }
  return <box width="100%" height="100%" flexShrink={0} paddingLeft={1} paddingRight={1}>
    <box flexDirection="row" justifyContent="space-between" gap={1} flexShrink={0}>
      <text fg={theme.text} wrapMode="none" truncate flexShrink={1}>
        {item.name ?? item.caption ?? "Image"} {asset()?.info ? ` · ${asset().info.width}×${asset().info.height}` : ""}
      </text>
      <text fg={theme.accent} flexShrink={0} onMouseUp={press(() => dialog.pop())}>Esc Close</text>
    </box>
    <box flexDirection="row" flexWrap="wrap" columnGap={2} flexShrink={0}>
      <text fg={theme.accent} onMouseUp={press(fit)}>Fit 0</text>
      <text fg={theme.accent} onMouseUp={press(detail)}>{protocol() === "blocks" || !resolution() ? "Detail 1" : "1:1 (1)"}</text>
      <text fg={theme.accent} onMouseUp={press(() => changeZoom(0.5))}>−</text>
      <text fg={theme.accent} onMouseUp={press(() => changeZoom(2))}>+</text>
      <text fg={theme.accent} onMouseUp={press(() => move(-1, 0))}>←</text>
      <text fg={theme.accent} onMouseUp={press(() => move(0, -1))}>↑</text>
      <text fg={theme.accent} onMouseUp={press(() => move(0, 1))}>↓</text>
      <text fg={theme.accent} onMouseUp={press(() => move(1, 0))}>→</text>
      <Show when={file}><text fg={theme.accent} onMouseUp={press(() => openOriginal(file))}>Open original ↗</text></Show>
    </box>
    <box flexGrow={1} flexShrink={1} alignItems="center" justifyContent="center" overflow="hidden">
      <Show when={viewport()}>
        <Show when={protocol() !== "blocks"} fallback={<Frame frame={frame()} />}>
          <image source={asset().image} protocol={protocol()} fit="fill" flexShrink={0}
            width={viewport().columns} height={viewport().rows} crop={viewport().crop} onError={() => setNativeFailed(true)} />
        </Show>
      </Show>
      <Show when={loading() || decoding()}><text fg={theme.textMuted}>Decoding image…</text></Show>
      <Show when={!loading() && !decoding() && (!asset() || protocol() === "blocks" && !frame())}>
        <text fg={theme.textMuted}>Preview unavailable</text>
      </Show>
    </box>
  </box>
}

/** Keep the original file available even if neither decoder can show an inline preview. */
function MediaPreview(props) {
  const renderer = useRenderer()
  const dimensions = useTerminalDimensions()
  const open = () => props.open
  const [playing, setPlaying] = createSignal()
  const [space, setSpace] = createSignal(0)
  const caps = rendererCapabilities(renderer)
  const [nativeFailed, setNativeFailed] = createSignal(false)
  let host
  const source = createMemo(() => mediaSource(props.item))
  createEffect(on(source, () => setNativeFailed(false)))
  const [info] = createResource(source, async file => canDecode() ? await probe(file) : undefined)
  const animated = () => props.item.kind === "video" || (props.item.kind === "image" && /gif|webp/.test(props.item.mime ?? "") && (info()?.frames ?? 0) > 1)
  const audio = () => props.item.kind === "audio"
  const sound = () => audio() || (props.item.kind === "video" && info()?.hasAudio)
  const photo = () => props.item.kind === "image" && !animated()
  const pixels = () => info()?.width ? info() : props.item
  const native = createMemo(() => {
    dimensions().width
    if (!photo() || !source() || nativeFailed() || !pixels().width || info.loading) return false
    return resolveImageRenderProtocol("auto", caps(), !!renderer.resolution) !== "blocks"
  })
  // Measure the actual chat column and the terminal's font proportions.
  // Stable dimensions avoid restarting a movie on unrelated layout changes.
  const size = createMemo(() => {
    const { width, height } = dimensions()
    const res = renderer.resolution
    const aspect = res?.width && res.height ? res.height * width / (res.width * height) : 2
    const expanded = open() && (!photo() || !source())
    const cols = Math.max(1, Math.min(space() || width - 14, expanded ? 400 : 46))
    const rows = Math.max(1, Math.min(Math.floor(height * (expanded ? 0.76 : 0.32)), expanded ? 200 : 14))
    const area = pixels()
    return cellSize(area.width, area.height, cols, rows, aspect)
  }, undefined, { equals: (a, b) => a?.columns === b.columns && a?.rows === b.rows })

  const [still] = createResource(
    () => info.loading || native() ? undefined : { file: source(), ...size() },
    async ({ file, columns, rows }) => {
      if (file && canDecode()) {
        const stamp = statSync(file, { throwIfNoEntry: false })?.mtimeMs
        const key = JSON.stringify([file, stamp, columns, rows])
        const frame = await cachedStill(key, () => stillFrame(file, info(), columns, rows, {
          at: props.item.kind === "video" ? 1 : undefined, audio: audio(), quadrants: true,
        }))
        if (frame) return frame
      }
      if (props.item.kind !== "image" || !props.item.data) return thumbFrame(props.item.thumb)
      const copy = { ...props.item, thumb: undefined }
      await addThumb(copy, columns, rows)
      return thumbFrame(copy.thumb)
    },
  )

  // One owner for both decoders. Resize changes restart picture and sound together.
  createEffect(() => {
    const file = source()
    if (!open() || !file || info.loading) return
    const stops = []
    if (animated() && canDecode()) {
      const w = size().columns * 2, h = size().rows * 2
      const fps = Math.min(24, Math.max(8, Math.round(info()?.fps ?? 15)))
      stops.push(playFrames(file, w, h, rgb => setPlaying({ w, h, rgb, channels: 4, alpha: "pre", quadrants: true }), fps, info()?.stream))
    }
    if (sound() && canPlaySound()) stops.push(playSound(file))
    onCleanup(() => {
      for (const stop of stops) stop()
      setPlaying(undefined)
    })
  })

  const picture = () => (open() && playing()) || (!info.loading && !still.loading && still())
  const inspect = () => photo() && source() ? inspectPhoto(props.item) : props.toggle()
  const press = fn => event => {
    event.stopPropagation()
    if (event.button === 0 && !renderer.getSelection()?.getSelectedText()) fn()
  }
  const label = () => {
    if (photo() && source()) return "⤢ Inspect image"
    if (!open()) return photo() ? "▸ expand" : "▶ play"
    return photo() ? "▾ collapse" : "■ stop"
  }
  return (
    <box
      ref={r => (host = r)}
      onSizeChange={() => host && host.width > 0 && setSpace(host.width)}
      flexDirection="column"
      flexShrink={0}
      paddingTop={1}
      onMouseUp={press(inspect)}
    >
      <Show when={native()} fallback={<Frame frame={picture()} background={props.background} />}>
        <image source={source()} width={size().columns} height={size().rows} fit="fit"
          protocol="auto" flexShrink={0} onError={() => setNativeFailed(true)} />
      </Show>
      <box flexDirection="row" flexWrap="wrap" columnGap={2}>
        <text fg={theme.textMuted} onMouseUp={press(inspect)}>{audio() ? "♪ " : ""}{label()}</text>
        <Show when={source()}>
          <text fg={theme.accent} onMouseUp={press(() => openOriginal(source()))}>⤢ open original</text>
        </Show>
        <Show when={!canPlaySound() && sound()}><text fg={theme.textMuted}>No sound · install mpv</text></Show>
      </box>
    </box>
  )
}

/** What a sent prompt carried: chips, pictures and media (small until clicked), the head of text files. */
export function AttachmentPreview(props) {
  const [open, setOpen] = createSignal(false)
  const toggle = () => setOpen(value => !value)
  const press = () => {
    if (config.attachmentPreviews !== false && props.item.kind === "image" &&
        !/gif|webp/.test(props.item.mime ?? "") && mediaSource(props.item)) inspectPhoto(props.item)
    else toggle()
  }
  const media = () => ["image", "video", "audio"].includes(props.item.kind)
  const head = () => {
    const lines = (props.item.text ?? "").split("\n")
    return open() ? lines.slice(0, 200).join("\n") : lines.slice(0, 6).join("\n")
  }
  const more = () => Math.max(0, (props.item.lines ?? 0) - (open() ? 200 : 6))
  return (
    <box flexDirection="column" flexShrink={0} gap={0}>
      <AttachmentChip item={props.item} onPress={press} />
      <Show when={config.attachmentPreviews !== false}>
        <Show when={media() && (props.item.path || props.item.originalId || props.item.data || props.item.thumb)}>
          <MediaPreview item={props.item} background={props.background} open={open()} toggle={toggle} />
        </Show>
        <Show when={props.item.kind === "text" && props.item.text}>
          <box paddingTop={1} paddingLeft={1} border={["left"]} borderColor={theme.border} onMouseUp={() => setOpen((value) => !value)}>
            <code filetype={filetype(props.item.name)} content={head()} syntaxStyle={syntax()} drawUnstyledText={true} fg={theme.textMuted} />
            <Show when={more() > 0}>
              <text fg={theme.textMuted}>… {more()} more lines (click to {open() ? "collapse" : "expand"})</text>
            </Show>
          </box>
        </Show>
      </Show>
    </box>
  )
}

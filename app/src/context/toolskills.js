import { locateTool } from "../../tools/catalog.mjs"
export const descriptions = {
  node:"Run project scripts and JavaScript ES modules using the project’s runtime.",
  python3:"Use the project interpreter for data processing, media automation and local analysis.",
  ffmpeg:"Trim, filter, composite and encode time-based media. Keep source files intact.",
  ffprobe:"Read media streams, timestamps, sample rates and durations before editing.",
  magick:"Inspect or convert image formats, profiles and resolution.",
  blender:"Build and render editable geometry, lighting, camera paths and rigged movement.",
  ComfyUI:"Inspect local graph inputs, loaders, device capacity and expected outputs before submitting a job.",
  OpenUtau:"Edit phonemes, pitch, articulation and singer tracks in an editable vocal project.",
  Kokoro:"Render local speech from a supported language and installed voice.",
  "FL-Studio":"Arrange local MIDI and stems in the configured workstation.",
  qgis:"Style and inspect georeferenced layers, projections and print layouts.",
  ogr2ogr:"Transform vector layers with explicit source and destination coordinate systems.",
  gdalinfo:"Inspect raster size, bands, coordinate reference, extent and missing values.",
  gdalwarp:"Resample or mosaic raster tiles to a common extent and projection.",
  gdaldem:"Derive hillshade and relief products from elevation rasters.",
  git:"Inspect history and isolate project changes.",
  rg:"Find source references and text patterns quickly.",
  jq:"Inspect, filter and normalize structured JSON.",
  cmake:"Configure the project and build selected native targets.",
  ctest:"Run relevant tests in the configured native build directory.",
  "g++":"Compile C++ sources with the project’s chosen standard and flags.",
  npm:"Run project package scripts and inspect locked dependency versions.",
  ollama:"Discover installed local language models and their capabilities.",
  tesseract:"Extract text from scans using installed language data.",
  pdftotext:"Extract selectable document text while preserving relevant layout.",
  "nvidia-smi":"Check live GPU memory and utilization before allocating a job.",
}
export function toolChoices(cards) {
  return [...new Set([...Object.keys(descriptions),...cards.flatMap(c=>[...c.tools,...c.optional])])].sort((a,b)=>a.localeCompare(b))
    .map(name=>({title:name,slug:name,summary:descriptions[name]??"Local dependency for "+cards.filter(c=>[...c.tools,...c.optional].includes(name)).map(c=>c.title).slice(0,2).join(", "),
      body:descriptions[name]??"Use the installed tool for the steps described in its workflow."}))
}
export function skillText(cards, tools, lookup=locateTool) {
  const names=new Set([...tools,...cards.flatMap(c=>c.tools)])
  const parts=cards.map(c=>"### "+c.title+"\n\n"+c.body)
  if(names.size)parts.push("### Tool reference\n\n"+[...names].map(key=>{
    const file=lookup(key)
    return "- "+key+" · "+(file||"check availability")+" · "+(descriptions[key]??"Check the local version and supported options before use.")
  }).join("\n"))
  return parts.join("\n\n")
}

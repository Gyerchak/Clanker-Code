import { extname } from "node:path"

const extensions = new Set([".mp4", ".m4v", ".mov", ".mkv", ".webm", ".avi", ".gif"])
export const isReaVideo = file => typeof file === "string" && extensions.has(extname(file).toLowerCase())

import assert from "node:assert/strict"
import test from "node:test"
import { recycleWindows } from "../src/context/aitrash-windows.js"

test("AiTrash rejects ambiguous Windows paths before launching PowerShell", async () => {
  for (const file of [
    "", "C:\\", "relative.tmp", "C:relative.tmp", "C:\\folder\\..\\file.tmp",
    "\\\\server\\share\\file.tmp", "\\\\?\\D:\\file.tmp", "D:\\file.tmp:stream",
    "D:\\file.tmp ", "D:\\folder\\", "D:\\*.tmp", "D:\\file\0.tmp",
  ]) await assert.rejects(recycleWindows(file), /absolute local Windows file path/)
})

test("AiTrash has no Windows fallback on other systems", { skip: process.platform === "win32" }, async () => {
  await assert.rejects(recycleWindows("D:\\example\\photo & 'file'.tmp"), /Recycle Bin is unavailable/)
})

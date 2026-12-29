import path from "node:path"

// Preserve the original extension in the isolated snapshot. REA selects its
// parser from that suffix, even when the file contains only a single module.
export const javascriptInput = file => /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(file)

export function reaAnalysis(file, selected = "artifact") {
  if (javascriptInput(file)) return "javascript"
  if (/\.(?:gql|graphql)$/i.test(file)) return "api"
  if (/\.json$/i.test(file) && (selected === "api" || /^(?:openapi|swagger)(?:[._-].*)?\.json$/i.test(path.basename(file)))) return "api"
  return "artifact"
}

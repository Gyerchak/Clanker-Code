// Setup suggestions only. Never merge this directory into the connection plan.
// IDs double as auth.json names, so keep the existing Google aliases stable.
const workspaceGuide = "https://developers.google.com/workspace/guides/configure-mcp-servers"
const workspace = [
  ["gmail", "Gmail", "gmailmcp", "Mail, drafts and labels"],
  ["gdrive", "Google Drive", "drivemcp", "Find and read Drive files"],
  ["gcal", "Google Calendar", "calendarmcp", "Calendars, events and meetings"],
  ["gdocs", "Google Docs", "docsmcp", "Documents"],
  ["gsheets", "Google Sheets", "sheetsmcp", "Spreadsheets"],
  ["gslides", "Google Slides", "slidesmcp", "Presentations"],
  ["google-chat", "Google Chat", "chatmcp", "Spaces and messages"],
  ["google-tasks", "Google Tasks", "tasksmcp", "Task lists"],
  ["google-contacts", "Google Contacts", "people", "People and contacts"],
].map(([value,title,host,description]) => ({
  value, title, description, category:"Google", auth:"Google OAuth access token",
  url:"https://"+host+".googleapis.com/mcp/v1", guide:workspaceGuide,
}))

export const mcpCatalog = [
  ...workspace,
  { value:"google-workspace", title:"Google Workspace", category:"Google", description:"Universal Search · preview",
    url:"https://workspacemcp.googleapis.com/mcp/v1", auth:"Google OAuth access token",
    guide:"https://developers.google.com/workspace/guides/universal-search-mcp" },
  { value:"gmaps", title:"Google Maps", category:"Google", description:"Places and routes",
    url:"https://mapstools.googleapis.com/mcp", auth:"Google Maps API key", header:"X-Goog-Api-Key", env:"GOOGLE_MAPS_API_KEY",
    guide:"https://developers.google.com/maps/ai/maps-experience-agent-tools" },
  { value:"bigquery", title:"BigQuery", category:"Google", description:"Datasets and queries",
    url:"https://bigquery.googleapis.com/mcp", auth:"Google OAuth access token",
    guide:"https://docs.cloud.google.com/bigquery/docs/use-bigquery-mcp" },
  { value:"youtube", title:"YouTube", category:"Google", description:"Bring a YouTube MCP server", env:"YOUTUBE_API_KEY" },
  { value:"gcloud", title:"Google Cloud", category:"Google", description:"Bring a Google Cloud MCP server" },
  { value:"firebase", title:"Firebase", category:"Google", description:"Bring a Firebase MCP server" },
  { value:"notebooklm", title:"NotebookLM", category:"Google", description:"Bring a NotebookLM MCP server" },
  { value:"fal", title:"fal", category:"Images and design", description:"Generate images, video or audio · may incur charges",
    url:"https://mcp.fal.ai/mcp-relay", guide:"https://fal.ai/docs/documentation/setting-up/mcp" },
  { value:"replicate", title:"Replicate", category:"Images and design", description:"Run image and video models · may incur charges",
    url:"https://mcp.replicate.com/sse", type:"sse", guide:"https://mcp.replicate.com/" },
  { value:"canva", title:"Canva", category:"Images and design", description:"Designs and assets · requires a Canva OAuth app",
    url:"https://api.canva.com/connect/v1/mcp", guide:"https://www.canva.dev/blog/developers/canva-mcp-ga/" },
  { value:"figma", title:"Figma", category:"Images and design", description:"Design files and components",
    url:"https://mcp.figma.com/mcp", guide:"https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/" },
  { value:"twitter", title:"X (Twitter)", category:"Social", description:"X API · app bearer tokens are read-only",
    url:"https://api.x.com/mcp", auth:"X bearer token", guide:"https://docs.x.com/tools/mcp" },
  { value:"buffer", title:"Buffer", category:"Social", description:"Linked channels, drafts and scheduling",
    url:"https://mcp.buffer.com/mcp", guide:"https://developers.buffer.com/guides/integrations/mcp.html" },
  { value:"metricool", title:"Metricool", category:"Social", description:"Facebook, Instagram and X (Twitter) via Metricool",
    url:"https://ai.metricool.com/mcp", guide:"https://help.metricool.com/how-to-connect-metricools-mcp-eqp9h" },
  { value:"upload-post", title:"Upload-Post", category:"Social", description:"Post to linked Facebook, Instagram, X and other channels",
    url:"https://mcp.upload-post.com/mcp", auth:"Upload-Post API key", header:"Authorization", scheme:"ApiKey",
    guide:"https://docs.upload-post.com/guides/mcp-server-integration/" },
  { value:"meta-ads", title:"Meta Ads", category:"Social", description:"Facebook and Instagram advertising accounts only",
    url:"https://mcp.facebook.com/ads", guide:"https://secure.facebook.com/business/tools/ads-mcp-server" },
  { value:"github", title:"GitHub", category:"Development and work", description:"Repositories, issues and pull requests",
    url:"https://api.githubcopilot.com/mcp/", auth:"GitHub personal access token", env:"GITHUB_PERSONAL_ACCESS_TOKEN",
    guide:"https://github.com/github/github-mcp-server" },
  { value:"notion", title:"Notion", category:"Development and work", description:"Workspace pages and databases",
    url:"https://mcp.notion.com/mcp", guide:"https://developers.notion.com/guides/mcp/get-started-with-mcp" },
]

const directory = new Map(mcpCatalog.map(service => [service.value,service]))
export const mcpPreset = id => directory.get(id)
export const serviceName = id => mcpPreset(id)?.title

// Provider-specific authentication formats apply to fixed endpoints only.
// A manually entered URL always starts with a fresh, optional bearer token.
export function remoteMcpServer({url,type="http",header="Authorization",scheme}, token="") {
  let parsed
  try { parsed = new URL(url) } catch { throw Error("Enter a valid server URL.") }
  if (!["http","sse"].includes(type)) throw Error("Select HTTP or SSE.")
  const local = ["localhost","127.0.0.1","[::1]"].includes(parsed.hostname)
  if (parsed.username || parsed.password || parsed.hash ||
      !(parsed.protocol==="https:" || (local && parsed.protocol==="http:")))
    throw Error("Use HTTPS or local HTTP without embedded credentials or fragments.")
  const key = token.trim()
  if (key && /[^!-~]/.test(key)) throw Error("Enter one credential without spaces.")
  const prefix = header==="Authorization" ? (scheme || "Bearer")+" " : ""
  return {type,url:parsed.href,...(key ? {headers:{[header]:prefix+key}} : {})}
}

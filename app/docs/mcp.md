# MCP servers

Open **MCP servers** just below **Context** in the left session sidebar. Click the heading to expand or collapse the full list. The count shows active servers out of all reported entries. In the terminal, click the count for the status list or right-click the heading for settings. You can also use `/mcps` and `/mcp-settings`. The local web sidebar has **Status** and **MCP settings** buttons. Paired remote clients receive an aggregate count.

## Startup and access

A new session offers saved, enabled servers to its harness during startup. No prompt or Git checkout is required. Existing **Off** and **Allow on request** choices still apply. Opening the directory of available services never installs software or adds an account.

- **Connect by default** applies to the current harness. Sharing can run a local command and give the harness the server's environment and authentication headers. Only configure servers you trust. Changes to an idle harness reconnect it. An active turn keeps its tools until it finishes.
- Select an individual server to override the default. Choose **Connect at startup**, **Off** or **Use harness default**. A server disabled in the local MCP file stays off until you edit that entry.
- **Allow on request** keeps GitHub, Google or YouTube out of the initial list. Begin a prompt with `@github`, `@google` or `@youtube` to request that group for one turn. Google mentions such as `@gmail` and `@gdrive` request the Google group. Turn off any Google servers you want excluded.
- Existing native CLI and project connections follow the original harness's rules. Import missing entries from Claude Code, opencode, Gemini or Antigravity explicitly if you want Clanker-Code to manage them. The dedicated `media-*` adapters stay limited to explicit image or video generation.

**Connected** means a working connection was reported. **Shared** means the adapter accepted the list without confirming individual servers. **Needs auth** can mean sign-in, a replacement token or additional permissions are required. **Unsupported** means this harness cannot use the transport. With a server selected, use **Ctrl+R** to reconnect. Use **Ctrl+E** locally to edit the private MCP file.

## Add a service

In `/mcp-settings`, type a service name, select **Set up**, and review the endpoint and provider's setup instructions. Authorize only the access you need. **Use harness sign-in** passes the address to an external client that supports the provider's OAuth flow. Some providers require an OAuth app or administrator approval. The built-in client needs a usable access token or a separately authenticated local command. A manually entered token can expire. Review the destination, then choose **Save server** to start the connection according to your access settings.

| Service | What to set up |
| --- | --- |
| [Google Workspace services](https://developers.google.com/workspace/guides/configure-mcp-servers) | Gmail, Drive, Calendar, Docs, Sheets, Slides, Chat, Tasks and Contacts have individual endpoints. Set up each one you need using Google OAuth. A Gemini key does not grant access to Workspace data. |
| [Workspace Universal Search](https://developers.google.com/workspace/guides/universal-search-mcp) | Separate preview service for searching across Workspace. |
| [Google Maps](https://developers.google.com/maps/ai/maps-experience-agent-tools) and [BigQuery](https://docs.cloud.google.com/bigquery/docs/use-bigquery-mcp) | Configure the relevant Google project. Maps uses a Maps key and BigQuery uses OAuth. |
| [fal](https://fal.ai/docs/documentation/setting-up/mcp) and [Replicate](https://mcp.replicate.com/) | Image and video generation can incur charges. fal uses HTTP and Replicate uses SSE. Check the provider's sign-in instructions. |
| [Canva](https://www.canva.dev/blog/developers/canva-mcp-ga/) and [Figma](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/) | Connect a design account. Canva requires an OAuth application. |
| [X (Twitter)](https://docs.x.com/tools/mcp) | Use the X API MCP server. An app bearer token is read-only. Actions for a user require user authorization. |
| Facebook and Instagram | Connect your channels through [Metricool](https://help.metricool.com/faqs-about-the-metricool-mcp-1i3w0) or [Upload-Post](https://docs.upload-post.com/guides/mcp-server-integration/). [Buffer](https://developers.buffer.com/guides/integrations/mcp.html) supports linked channels and scheduling. [Meta Ads](https://secure.facebook.com/business/tools/ads-mcp-server) is for advertising accounts. |
| [GitHub](https://github.com/github/github-mcp-server) and [Notion](https://developers.notion.com/guides/mcp/get-started-with-mcp) | Connect repositories, issues, pages or databases. Git Auto works independently. |

For YouTube, Firebase, Google Cloud and NotebookLM, supply a compatible server or import one. **Add custom server** accepts an installed command, a streamable HTTP URL or an SSE URL. Remote addresses require HTTPS. Local loopback addresses can use HTTP. Advanced arguments, environment variables and headers belong in the local MCP file. Keep credentials out of prompts and URLs.

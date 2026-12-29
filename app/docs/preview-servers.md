# Keep a local preview running

Ask Clanker-Code to start a local preview of your game or app. For example, “Serve the game in the public folder on port 8090 and keep it open.” Review the command and folder in the launch approval. The **Preview servers** section in `/workers` and the **Work** sidebar shows its port and state. Open `/servers` to see every preview managed by this window.

## Change how the server appears

Open `/preferences` or `/preference-settings` and right-click **Keep servers running**. **Ctrl+O** opens the same choices. Enter on the preference toggles it. The editor indicates which settings you are changing.

| Mode | On the next launch |
| --- | --- |
| Background | The default. A server row stays visible without a terminal pane. |
| Persistent terminal | A pane inside Clanker-Code shows recent process output while you work. |
| Off | The managed launch tool and its automatic instructions are disabled. |

Pausing Preferences also disables new managed launches. Changing the preference leaves existing previews alone. They belong to the window and survive completed turns, switching models and closing individual tabs. Live updates wait for previews to stop. Quitting the window stops its processes. A machine restart ends them.

## Manage a running preview

Right-click a server in **Subagents** or select it in `/servers`. Use **View output** to show the live terminal. **Hide** returns it to the background without closing the port. In the local terminal, **Send line** forwards a line to the program’s standard input if it accepts input. The output pane holds a limited tail in memory. It is not a full interactive shell. Local terminal output and input are hidden while Remote is enabled. The local web app has a separate read-only output pane and a **Servers** panel with a link to the listening port.

**Terminate process** stops the selected process and its attached children directly. A stopped row prevents another managed launch on that port. **Restart server** explicitly reruns the previously approved command. **Clear finished entry** removes the row and frees the port for a new request. No model call is needed for these actions.

## When a page does not load

**Starting** means Clanker-Code is waiting for a TCP listener at `127.0.0.1` on the selected port. **Running** means the port accepted a connection. Check the actual page too. If the server chose another port, inspect its output and correct the launch arguments. Clanker-Code leaves occupied ports alone.

The bundled [preview-server skill](../skills/preview-server/SKILL.md) asks agents to reuse `server_status` and launch a foreground executable with `server_start`. Give the executable and arguments separately, set the relative project folder, and bind to loopback. The server runs as the local user with a limited environment. Review what the project serves before approving. Plan and read-only modes, disabled test execution, and unavailable tool bridges can prevent managed launches.

Only processes started through the managed tool appear here. An unrelated terminal, a harness’s own shell, or a program that detaches from its process group has its own lifecycle. A crashed server is left stopped for inspection.

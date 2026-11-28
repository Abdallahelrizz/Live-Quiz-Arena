# The graphical interface: read this second

Written 2026-11-28 for the team. Read [01-how-fat-rat-works.md](01-how-fat-rat-works.md) first: the interface is a new face on the same client, and every networking answer in that file still holds. About 20 minutes.

## 1. The one-sentence answer

The window shows an HTML page, but the page does no networking: it asks Python, and Python uses the same `ClientSession` (`fatrat/client/core.py`) as the terminal clients, with raw TCP and UDP sockets.

## 2. The picture

```
 ┌───────────── one Python process (one window) ─────────────┐
 │                                                           │
 │  page (HTML/CSS/JS)        bridge.py            core.py   │      game server
 │  web/host.js  ──call()──►  Bridge.command() ─► host_command() ──TCP──►  (fatrat/server)
 │               ◄─receive()─ ui pusher thread ◄─ on_event()  ◄──TCP/UDP──
 │                                                           │
 └───────────────────────────────────────────────────────────┘
        no HTTP server, no WebSocket: pywebview passes these calls inside the process
```

| File | Job | Python or JS |
|---|---|---|
| `fatrat/client/gui/app.py` | Builds the page and opens the window (`python3 -m fatrat.client.gui host` or `player`) | Python |
| `fatrat/client/gui/bridge.py` | The only thing the page can call. Turns a click into a `ClientSession` call; turns a `ClientSession` event into a call in the page | Python |
| `fatrat/client/gui/web/host.html`, `player.html` | Empty pages: three regions and the script list | HTML |
| `web/common.css`, `host.css`, `player.css` | The look, copied from the Claude Design files in `docs/gui-design/` | CSS |
| `web/art.js` | The eight cheeses and Mr Fat Rat as inline SVG, copied exactly from the design | JS |
| `web/common.js` | `call()`, `fatrat.receive()`, `paint()`, `esc()`, the 4-per-second clock | JS |
| `web/host.js`, `web/player.js` | One function per screen; one `act()` that handles every button | JS |

## 3. Why there is no HTTP

pywebview gives us a real window (WebKit on macOS, Edge WebView2 on Windows) that can show HTML. It can also run a little web server, but only if you give it a file path. `app.py: build_page` instead reads `host.html`, puts the CSS and JS files inside it, and gives the window **one string**. So no server is started. `tests/gui_check.py` checks this: the interface process listens on no TCP port.

Calls between the page and Python go through pywebview's in-process bridge: on macOS, a message handler of the WebKit view. That is not networking; it is like calling a function.

## 4. A click, traced: the host presses "Close question"

1. The button is `<button data-act="close">` (`host.js: questionScreen`).
2. One click listener for the whole page (`common.js: startApp`) finds `data-act` and calls `hostApp.act('close')`.
3. `act` runs `cmd('CLOSE_QUESTION', {}, 'close')`, which calls `call('command', 'CLOSE_QUESTION', {})`.
4. pywebview runs `Bridge.command` **on a new thread**, so the window does not freeze while we wait.
5. `Bridge.command` checks the name is a host command and calls `session.host_command('CLOSE_QUESTION')`. From here it is exactly the terminal host: `core.py` adds `expected_control_rev`, frames the JSON, sends it on TCP and waits for the `RESULT`.
6. The answer goes back to the page as `{ok: true}` or `{ok: false, code, text}`. A refusal is shown in a bubble **above the button that caused it** (`anchored('close', ...)`), never as a pop-up.
7. The screen does **not** change yet. It changes when the server's new `STATE` arrives (step 5 of the next trace).

## 5. A STATE, traced: from the server to the screen

1. The client's TCP reader thread (`core.py: _read_loop`) receives the `STATE` and calls `on_event('state', data)`.
2. `Bridge._on_event` adds who we are (PIN, actor ID, role, but **never the reconnect token**) and puts it in a queue. It does not touch the window.
3. The **ui pusher** thread (`Bridge._push_loop`) takes it and runs `fatrat.receive('state', ...)` in the page.
   *Why a separate thread?* Running code in the page waits until the page is done. The TCP reader must never wait for the screen, because it also answers `PING`; if it stalled, the server could think we vanished.
4. `hostApp.onEvent` stores the STATE and calls `render()`.
5. `render()` builds the HTML of the right screen (`lobbyScreen`, `questionScreen`, `resultsScreen`, `finalScreen`) from the STATE and `paint()`s it. `paint` only touches the page if the HTML changed, so animations do not restart and nothing flickers.

## 6. The countdown and the answered count

- Four times a second the page calls `Bridge.clock()`, which returns `core.py`'s `countdown_ms()` (the estimate between server snapshots) and `countdown_is_stale()`. Only the clock region is redrawn (`#rail` on the host, `#pclock` on the player).
- If no UDP snapshot came for 3 s, `stale` is true and the time shows **"≈ 12"** with "Time is approximate". The server alone decides when the question closes; at zero the screen says "Waiting for results", never a result.
- The host's answered count comes from UDP `LIVE_STATUS` events (`'live'`), as in the design.

## 7. What the page is not allowed to know or do

- **Players never see question or answer text.** The server leaves it out of the player's STATE, so the player page cannot show it even by mistake. It shows cheeses only.
- **No secrets in the page.** The reconnect token stays in Python (`storage.py`).
- **Escape everything from the network.** A player could call themselves `<img src=x onerror=...>`. Every name and question goes through `esc()` before it becomes HTML (`common.js`). Without it, a player could run code in the host's window.
- **The page decides nothing about the game.** Buttons ask; the server decides; the next STATE shows the result.
- **Offline.** System fonts, inline SVG and CSS animations only. `tests/test_gui_bridge.py` fails if the pages name any web address.

## 8. Typing is never interrupted

The page has three regions: `#screen` (redrawn from STATE), the clock region, and `#modal` (panels and the question editor). The editor is drawn **only when the host acts on it**, never by a STATE. Otherwise a player joining would redraw the page and wipe what the host was typing. Typed text is also kept in `H.ui.form` as it is typed.

## 9. Editing the question on screen, in the interface

"Edit this question" sends `EDIT_BEGIN`. The server pauses the question and sends a STATE with `pause_reason: EDITING`; that STATE opens the editor (`host.js: onEvent`). "Save and restart" sends the form to `Bridge.save_question('current', ...)`, which builds the question with `quizfile.make_question` (it keeps the question and choice IDs) and sends `EDIT_COMMIT`. "Cancel" sends `EDIT_CANCEL`. If the host's window closes mid-edit, the next STATE after reconnecting reopens the editor.

## 10. How it was tested

| Test | What | Result (one Mac, 2026-11-28) |
|---|---|---|
| `tests/test_gui_bridge.py` (in `python3 -m unittest`) | The bridge against the real server with a fake window: errors land on the right field, the token never reaches the page, quiz files stay in their folder, a whole question through two bridges, pages load nothing from the internet | 9 pass |
| `tests/gui_check.py` (run by hand; opens two windows) | The real windows against a server process with four bots: join, wrong PIN, reconnect, answer, edit during play, players panel, 8 choices, final ranking, new room, no listening port, no redraw loop | 38/38 |
| `docs/test-results/2026-11-28/gui-screens/` | Every screen rendered with real STATE messages from the room engine (not a live game) | for looking at |

## 11. Running it

```bash
python3 -m pip install --user -r requirements-gui.txt     # once; only the interface needs it
python3 -m fatrat.server                                   # prints the IPv4 address
python3 -m fatrat.client.gui host --server <IP>            # the projector; add --fullscreen
python3 -m fatrat.client.gui player --server <IP>          # each player
```

The terminal clients still work without installing anything, and are the fallback if a laptop cannot run the interface.

## 12. Not done

On 2026-11-28 the player ran on a Windows laptop over Wi-Fi (Edge WebView2, Python 3.14, no code change) against the server on the Mac; screenshots of both sides are in `docs/test-results/2026-11-28/two-devices/`. The host has run only on macOS.

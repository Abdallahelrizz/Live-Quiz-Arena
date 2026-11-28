# Fat-Rat

CSC430 Computer Networks course project, Lebanese American University, Fall 2026.
Team: Abdallah Elrizz (202301345), Rayan Madi (202401943), Tala Daouk (202304053).

Fat-Rat is a multiplayer, Kahoot-style quiz written in Python with raw TCP and UDP sockets and threads. A host creates a room and gets a PIN, players join with the PIN and a name, and the server runs timed multiple-choice questions, scores the answers and shows a leaderboard after each question.

**Status on 28 November 2026**

- Report sections 1 and 2 are submitted (`submitted_documents/`).
- The game server, the terminal host and player clients and the simulated players are built and pass their tests **on one Mac**.
- The whole section 2 protocol is implemented, including heartbeat, rate limiting and question editing during play.
- The graphical interface is built from the team's Claude Design screens (`docs/gui-design/`) and tested on the same Mac.
- Run with a client on a second device (2026-11-28): server and host on a Mac, the graphical player on a Windows laptop over home Wi-Fi, three rooms of five at once, with a Wireshark capture on Wi-Fi and screenshots of both machines (`docs/test-results/2026-11-28/two-devices/`).
- Final report (sections 1 to 6) built on 2026-11-28: `output/pdf/CSC430_Fat_Rat_Final_Report.pdf`, made by `docs/build_final_report.py`; the team still reviews it before submission. The host interface has run only on macOS.

Details: [status and remaining work](docs/status-and-next-steps.md), [the full plan](docs/project-plan.md), [how the code works](docs/study/01-how-fat-rat-works.md), [how the interface works](docs/study/02-the-gui.md).

## Requirements

Python 3.8 or newer. The server, the terminal clients and the tests use only the standard library. The graphical interface needs one package, pywebview: `python3 -m pip install --user -r requirements-gui.txt`. Run every command from this folder. On Windows use `py` instead of `python3`.

## Playing

1. **Start the server** on one computer. It prints the IPv4 address the others must use.

   ```bash
   python3 -m fatrat.server
   ```

   To check the address yourself: `ipconfig getifaddr en0` on macOS, `ipconfig` on Windows. All devices must be on the same network. If a firewall asks, allow Python to accept incoming connections (TCP 43000, UDP 43001).

2. **Start the host** on any computer. It creates the room and shows the PIN and the questions.

   ```bash
   python3 -m fatrat.client.terminal_host --server <server IP> --quiz quizzes/networks.json
   ```

   With the graphical interface instead (the host window is the projector; add `--fullscreen`):

   ```bash
   python3 -m fatrat.client.gui host --server <server IP>
   ```

3. **Each player joins** from their own computer with the PIN, in the graphical interface (`python3 -m fatrat.client.gui player --server <server IP>`) or in the terminal:

   ```bash
   python3 -m fatrat.client.terminal_player --server <server IP>
   ```

4. The host starts the quiz (`start` in the terminal, **Start quiz** in the window) once at least five players are connected. Not enough people? Add simulated players:

   ```bash
   python3 -m fatrat.client.bot --server <server IP> --pin <PIN> --players 5
   ```

Host commands: `load <file>`, `questions`, `append <file>`, `edit` (the question on screen), `edit <n>`, `move <n> <m>`, `delete <n>`, `start`, `pause`, `resume`, `close`, `next`, `players`, `kick <name>`, `end`, `quit`. Editing the question on screen pauses it; once saved it restarts with its full time.
Player: type the number of your answer; `leave` to leave for good; `quit` to close and come back later.

Three rooms running at once, hosts and players all simulated:

```bash
python3 -m fatrat.client.bot --server <server IP> --rooms 3 --players 5 --quiz quizzes/quick-demo.json
```

## Quiz files

A quiz is a JSON file you can write by hand; see `quizzes/networks.json`. Each question has `text`, 2 to 8 `choices`, the position of the `correct` choice (starting at 0) and `time_seconds` (1 to 300). A quiz has 1 to 30 questions.

## Tests

```bash
python3 -m unittest -v                                      # 129 tests, about 20 s
python3 tests/gui_check.py                                  # opens the real windows and plays a game: 38 checks
python3 -m protocol_check.rooms_client --server <server IP>  # 40 checks against a running server: 50 players, 3 rooms
```

To show how the client copes with UDP loss, duplication and reordering, start the server with `python3 -m fatrat.server --impair-udp` (test mode: it drops, repeats and delays countdown datagrams on purpose).

Results and raw outputs are in `docs/test-results/`. The earlier protocol-only test and its own test server are described in [docs/protocol-test.md](docs/protocol-test.md).

## Layout

| Path | Contents |
|---|---|
| `fatrat/protocol/` | The application-layer protocol: TCP framing, message catalogue, validation, UDP filter. |
| `fatrat/server/` | The game server: sockets and threads, rooms, scoring, timers, UDP. |
| `fatrat/client/` | `core.py` (all client networking), terminal host and player, bots, quiz files, saved identity. |
| `fatrat/client/gui/` | The graphical interface: `app.py` (window), `bridge.py` (page ↔ `core.py`), `web/` (HTML, CSS, JS). |
| `quizzes/` | Sample quiz files. |
| `tests/` | Automated tests: protocol, room engine, and full games over real sockets. |
| `protocol_check/` | The earlier protocol test server and its check clients. |
| `wireshark/` | `fatrat.lua`, a Wireshark plugin that decodes Fat-Rat messages in captures (not used by the game). |
| `docs/` | Protocol specification, gameplay decisions, plan, status, study notes, test results; `docs/gui-design/` holds the Claude Design source files. |
| `source_documents/`, `submitted_documents/` | Course PDFs; the submitted sections 1 and 2. |

Ports: TCP 43000, UDP 43001. Wireshark filter: `tcp.port == 43000 || udp.port == 43001`. To see message names instead of raw bytes, copy `wireshark/fatrat.lua` into Wireshark's personal Lua plugins folder (Wireshark → About → Folders) and restart it. Captures and what they show: `docs/test-results/2026-11-28/wireshark/`.

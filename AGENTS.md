# Fat-Rat: project memory for AI agents

**Last updated: 2026-11-28 by Claude Code**

`AGENTS.md` (read by Codex) and `CLAUDE.md` (read by Claude Code) are identical copies. When you change one, copy it over the other and update the timestamp line in both. Check with `cmp AGENTS.md CLAUDE.md`.

## Read first

1. Shared memory rules: `~/Documents/Vault/RULES.md`. Read them at the start of every task. After work, update the vault notes and append a line to `~/Documents/Vault/log.md`.
2. Vault entry note: `~/Documents/Vault/LAUprojects/csc430-computer-networks/_overview.md`. Protocol test note: `LAUprojects/csc430-computer-networks/testing/csc430-protocol-test.md`.
3. Repository: `README.md` (entry point), `docs/project-plan.md` (the approved plan for all remaining work), `docs/status-and-next-steps.md` (checklist), `docs/study/01-how-fat-rat-works.md` (how the code works), `docs/protocol-test.md` (the earlier protocol test).

## The project

CSC430 Computer Networks, LAU, Fall 2026. Team: Abdallah Elrizz (202301345), Rayan Madi (202401943), Tala Daouk (202304053). **Fat-Rat** is a multiplayer, Kahoot-style quiz in Python using raw `socket` TCP and UDP plus `threading`. No frameworks. Requirements: `source_documents/Project Requirements.pdf`.

The requirements PDF does **not** define phases or dates. It defines three deliverables:
1. Source code and README.
2. A technical report PDF with sections 1–6.
3. A live demo, worth 50% and graded individually.

The deadline of **Friday 2026-11-06 for report sections 1–2** comes from Abdallah, not from the PDF.

## Current status (2026-11-28)

**Read this block first; the table below it is the 5 November picture and is kept for history.**

- Sections 1–2 were submitted (`submitted_documents/`). Final submission and demo are expected around **2026-11-30** (Abdallah's estimate on 2026-11-16; confirm with the instructor).
- Abdallah approved a nine-section plan on 2026-11-16: `docs/project-plan.md`. Order: backend first, then GUI. The instructor said he would appreciate an extraordinary GUI; the requirements PDF gives a GUI no credit by itself.
- **Built and tested on one Mac on 2026-11-16 and 17:** the game server (`fatrat/server/`), the client core, terminal host, terminal player and bots (`fatrat/client/`). Every message of section 2 is implemented, including heartbeat, rate limit (10/s, burst 20), size budget and the seven editing messages. 118 automated tests passed then (57 protocol, 39 room engine, 14 over real sockets, 8 client files); the rooms check passes 40/40 against the real server; bots completed 3 rooms of 5 and one room of 50; a full quiz was played through the terminal clients. A planted missing-lock bug was caught by the concurrent-create test. Outputs in `docs/test-results/2026-11-16/` and `2026-11-17/`. The original November-5 test list in `docs/status-and-next-steps.md` is reconciled: only the multi-device items and Wireshark remain.
- **GUI built and tested on one Mac on 2026-11-28:** `fatrat/client/gui/` (`python3 -m fatrat.client.gui host|player --server <IP>`). Abdallah designed three screens in Claude Design (source files in `docs/gui-design/`, read its README); they were ported to plain HTML/CSS/JS with the exact colours, cheese SVGs and rat, and every other screen of `docs/gui-design-brief.md` was built in the same style. pywebview window; the page is given as one HTML string (`app.py: build_page`), so no HTTP server starts; page ↔ Python through pywebview's in-process bridge (`bridge.py`), which drives the unchanged `core.py`. Events go to the page through a queue and a "ui pusher" thread so the TCP reader never waits for the screen. 129 automated tests pass as of the evening (9 bridge tests, plus the client stall and question-start UDP tests added later that day); `tests/gui_check.py` (run by hand, opens windows) passed 38/38 against a server process with four bots; renders of every screen in `docs/test-results/2026-11-28/gui-screens/` (headless Chrome with real STATE data, not live captures). Study notes: `docs/study/02-the-gui.md`.
- pywebview is the only non-standard-library package and only the GUI needs it: `python3 -m pip install --user -r requirements-gui.txt`. On this Mac's Apple Python 3.9, pyobjc 12 has no wheels and fails to build; the file pins pyobjc < 12 there. The terminal clients remain the no-install fallback; the terminal host has every editing command.
- **Wireshark (2026-11-28):** Abdallah installed Wireshark 4.6.9 and ran ChmodBPF; capture works without sudo (`dumpcap -i lo0`). Loopback captures of three rooms, framing and impaired UDP are in `docs/test-results/2026-11-28/wireshark/` with a README of frames to screenshot. `wireshark/fatrat.lua` is our dissector (installed in `~/.local/lib/wireshark/plugins/`). The captures showed 25 unneeded GET_STATE at question starts; fixed in `core.py: _on_state` (`_live_attempt` resets the UDP silence clock) with a test. In zsh, `$VAR` holding a command does not word-split; use bash for tshark helper scripts. Background jobs in non-interactive bash ignore SIGINT: stop them with SIGTERM.
- **Second device done (2026-11-28, about 21:42–21:58):** server and host on this Mac (192.168.1.54), the GUI player on Abdallah's Windows laptop (ASUS Zenbook, Python 3.14, pywebview 6.2.1 with pythonnet, Edge WebView2; 192.168.1.8) over home Wi-Fi; the code reached it through OneDrive sync. Three rounds, each with 4 bots in the laptop's room and 2 more bot rooms of 5 at the same time; all finished. Wi-Fi capture `docs/test-results/2026-11-28/wireshark/two-devices.pcapng` (only the laptop's traffic: bots on the Mac stay on loopback); it showed 14 TCP retransmissions over Wi-Fi, and Wireshark "TCP Keep-Alive" rows that come from the macOS stack, not our code. Screenshots were taken by scripts: the Mac host with `screencapture -l <window>` (this VS Code session has Screen Recording permission), Windows with a PowerShell loop, Wireshark with `Wireshark -r file -Y filter -g frame` and `screencapture -l`. Everything is in `docs/test-results/2026-11-28/two-devices/` (README). The GUI host has run only on macOS.
- **Final report built (2026-11-28, Abdallah asked):** `output/docx/CSC430_Fat_Rat_Final_Report.docx` and `output/pdf/CSC430_Fat_Rat_Final_Report.pdf` (31 pages, table of contents on page 2, all text Times New Roman at Abdallah's request), made by `docs/build_final_report.py` from the Word file of sections 1-2 exactly as submitted (copied to `docs/assets/report-sections-1-2-as-submitted.docx`) plus `docs/report-sections-3-to-6-draft.md` (now the source of sections 3-6, with figure lines) and the screenshots. Changes to sections 1-2: cover subtitle and date ("29 November 2026", the submission date Abdallah gave), the cover summary, one sentence added to 1.1 (terminal and graphical clients), two sentences that pointed to Section 4 (1.2, 2.13); the reference list moved from the end of section 2 to section 6 with the same numbers [1]-[5]. Then `osascript docs/tools/update_report_in_word.applescript` makes Word fill in the table of contents and export the PDF (Word is sandboxed: it can only open files in the project folder; if it hangs, a hidden Word dialog is waiting). Section 6's AI note is one short sentence, as Abdallah asked; do not expand it. python-docx is not installed for Apple's Python 3.9 (PyPI was too slow here to download lxml); the build used another local Python 3.12 that has lxml, with the python-docx wheel on PYTHONPATH. The team still has to: check references [6]-[10] and read the whole PDF.
- **Submission package (2026-11-28 night, layout chosen by Abdallah):** due Sunday 2026-11-29 23:59; one member submits. `~/Desktop/CSC430_Fat_Rat.zip` (20 MB) holds a folder `CSC430_Fat_Rat/` with exactly three items: `README.md` (how to run and use; not a report), `CSC430_Fat_Rat_Technical_Report.pdf`, and `Fat-Rat-Project.zip` = the git project (tracked + new files) without AI or working files: no CLAUDE.md, AGENTS.md, docs/reviews, protocol-review, gui-design README (private claude.ai link) and brief, plan, status, study notes, gameplay decisions, section-2 spec, report drafts/builders/tools/assets, output/, tmp/, course PDFs; its README.md is the run/use README. Still naming AI in one line each, kept because report 2.13 cites them: docs/protocol-test.md, docs/test-results/2026-11-05-codex/ (3 files); also the planted-bug log. Tested from a fresh unzip: 129 tests, OK, 3 skipped (report-consistency tests: their source documents are not in the package). The stylesheet comment no longer names Claude Design. Rebuild the package if anything changes before submission.
- The Windows screenshot script (`windows-shots.ps1`) kept running on Abdallah's laptop after round 3 (player window left open); 1,353 extra screenshots were moved to `tmp/two-devices/windows-screens-all/` (not submitted; may contain unrelated screen content).
- **Not done:** team review of the final PDF, submitting the zip, demo rehearsal. Error-case screenshots (wrong PIN, name taken) are in `docs/test-results/2026-11-28/extra-screens/` and in report 4.3 (Figure 4); window captures come out blank while the Mac's screen is locked, so take screenshots only when it is unlocked. **Which Word file to build on (checked 2026-11-28):** the one that matches the submitted PDF is `~/Library/CloudStorage/OneDrive-LebaneseAmericanUniversity/CSC430_Fat_Rat_Sections_1_and_2.docx` (OneDrive root, saved 2026-11-05 16:22, one minute before the PDF; it has the logo, names/IDs and 2.13). `docs/build_report.py` also produces that content. The copy in `output/docx/` was restored from an older commit and lacks the logo, names and 2.13; do not use it as the base of the final report.
- `python3 -m fatrat.server --impair-udp` is a test mode that drops, duplicates and reorders LIVE_STATUS on purpose, for the demo and for §4.
- **GUI decision:** pywebview window driven by `fatrat/client/core.py`, with no HTTP or WebSocket (built 2026-11-28 at Abdallah's request). Abdallah decided on 2026-11-28 not to ask the instructor: where the frontend lives does not matter as long as the networking is raw sockets and it can be shown. pywebview stays. Standalone Claude Design (claude.ai/design) closes by 2026-12-14 and now lives inside Claude; if the design is edited, copy the files into `docs/gui-design/` again.
- **The team cannot yet explain the system.** The demo is 50% and individual. After each piece of work, add to `docs/study/` (walkthrough and `demo-questions.md`). Keep the code simple enough to explain.
- Apple's Python on this Mac keeps bytecode in `~/Library/Caches/com.apple.python`. If a file is changed twice within one second with the same size, a stale cache can be used; `touch` the file.

## Status on 2026-11-05 (history)

| Part | Status |
|---|---|
| Report §1 Application Description | Written; supplied LAU logo and all three names/IDs added by Codex at Abdallah's request on 2026-11-05. |
| Report §2 Application-Layer Protocol | Written; 32 message types, 32 error codes. Covered protocol/test-server scenarios passed on 2026-11-05; not every protocol behavior is tested. Codex independently reran 57 unit tests and 227 network assertions and added results as section 2.13. |
| Report §3 Design and Implementation | Not written. Some of its material now exists: the protocol layer, the threads and locks of the test server. |
| Report §4 Testing and Sample Runs | Not written. Protocol test results exist; the two-device run and Wireshark captures are still missing. |
| Report §5 Challenges, §6 References | Section 5 and the full-project references remain later work; references and AI disclosure already accompany sections 1–2. |
| Protocol code (`fatrat/protocol/`) | **Built and tested.** Meant to be reused by the real game. |
| Game application (real server, host and player clients, interface) | **Not built.** |
| Before submitting §1–§2 | Logo/names/IDs and protocol validation are included; export/check the submission PDF after any final user edits. |

## Timeline

All times EET (UTC+2). Times before 2026-11-05 02:00 come from git, file times and the vault log.

| When | Who | What |
|---|---|---|
| 2026-11-03 11:57 | Abdallah | Initial commit: course PDFs in `source_documents/`. |
| 2026-11-03 | Claude Desktop | Vault notes made from the three course PDFs. |
| 2026-11-04 | Codex | Gameplay decisions, protocol specification (`docs/section-2-protocol.md`), Word report for §1–§2, reciprocal Claude reviews. Team renamed the game Fat-Rat; 5–50 players, 2–8 choices, 1–30 questions. |
| 2026-11-05 00:56–01:28 | Codex | Protocol v7 (saved host identity, one unfinished room per host, CLOSE_ROOM); final Word report (01:08); README and status checklist; git commit at 01:28. |
| 2026-11-05 ~02:00 | Claude Code | Abdallah said the instructor asked for a test. Requirements PDF re-checked: it has no phases. Agreed with Abdallah that the test means **testing the §2 protocol**. Started `fatrat/protocol/framing.py` (02:14). |
| 2026-11-05 11:42–11:46 | Claude Code | Built the protocol layer (catalogue, validation, UDP filter) and 57 automated tests; all pass. 7 planted bugs, all caught. |
| 2026-11-05 11:52–11:53 | Claude Code | First protocol check run: 35/35 on loopback, then 147/147 with 5 players over the Mac's LAN address. |
| 2026-11-05 ~12:00–12:50 | Claude Code | Abdallah asked to also check the maximum and multiple rooms. Added real rooms to the test server (`rooms.py`) and `rooms_client.py`: largest quiz, 50-player maximum, 3 rooms at once. 4 planted server bugs, all caught. |
| 2026-11-05 12:50–12:52 | Claude Code | Final run, all passing: 57 unit tests, protocol check 36/36 and 151/151 (5 players), rooms check 40/40. Wrote `docs/protocol-test.md`, updated README, status checklist and vault. |
| 2026-11-05 13:03 | Claude Code | Wrote this file (AGENTS.md = CLAUDE.md) and the vault note `csc430-protocol-test`. Abdallah will edit the report himself to show the test. |
| 2026-11-05 15:41 | Abdallah + Claude Code | **Decision:** Wireshark captures and the second-device run wait for Section 4. They are not needed for the §1–§2 submission, and teammates have no time now; one person can do them later. Section 3 will be written after the real game is built. |
| 2026-11-10 12:53 | Abdallah | Commit "final update": submitted PDF added under `submitted_documents/`; the Word report was deleted from `output/docx/` in that commit. |
| 2026-11-16 | Abdallah + Claude Code | Plan for all remaining work approved (`docs/project-plan.md`). Word report restored from commit `1c54dc1` so the report-consistency tests run again. Built the game server, client core, terminal clients and bots; 89 tests pass; 40/40 rooms check against the real server; study notes started. Nothing committed. |
| 2026-11-28 (late night) | Abdallah + Claude Code | Abdallah asked for the final report. Built `output/pdf/CSC430_Fat_Rat_Final_Report.pdf` (31 pages, Figures 1-11, table of contents, Times New Roman) with `docs/build_final_report.py` on top of the submitted §1-2 Word file; consistency test now also checks the final report; 129 tests pass. Error-case screenshots retaken once the screen was unlocked and added to 4.3. Nothing committed. |
| 2026-11-28 (night) | Abdallah + Claude Code | Second-device run on home Wi-Fi: server, GUI host and bots on the Mac, GUI player on Abdallah's Windows laptop (first GUI run on Windows, no code change). Three rounds with three rooms at once; Wi-Fi capture and screenshots of host, player, server log and Wireshark, taken by scripts. Report draft §4.6, status, README, demo questions updated. Nothing committed. |
| 2026-11-28 (evening) | Abdallah + Claude Code | Abdallah chose a phone hotspot for the second-device run (not cloud deployment; Cloudflare's free tier cannot host raw TCP/UDP and would hide the protocol). Wireshark unlocked; three loopback captures taken and analysed; dissector `wireshark/fatrat.lua` written and installed; GET_STATE-at-question-start bug found in the capture and fixed; UDP-impairment test made robust (6 s question; it needed at least 15 datagrams). 129 tests pass (slower on battery: macOS stretches 1 ms sleeps to about 23 ms). Report draft §4.5 Wireshark and §5 updated. Nothing committed. |
| 2026-11-28 (later) | Abdallah + Claude Code | Compared the project with the requirements PDF and the submitted §2. Added the client's 20 s stall rule promised in §2 (`core.py: STALL_SECONDS`) with a test that fails without it; docstrings for `gui/__main__.py` and six `main()`/`player_join` functions. 128 tests pass; `gui_check.py` 38/38 again. Added a "Before submitting" list to `docs/status-and-next-steps.md`. Nothing committed. |
| 2026-11-28 | Abdallah + Claude Code | Abdallah committed "finalized project before GUI" and added the Claude Design files (`docs/gui-design/`). Built the GUI (`fatrat/client/gui/`): ported the three designed screens, built the rest of the brief in the same style, bridge to `core.py`, no HTTP. Installed pywebview 6.2.1 with pyobjc 11.1 (pyobjc 12 fails on Python 3.9). 127 tests pass; `tests/gui_check.py` 38/38; screen renders saved. Study note 02, demo questions, README, report draft §3.8/§4/§5 updated. Nothing committed. |
| 2026-11-17 (later) | Abdallah + Claude Code | Terminal host editing commands (`edit`, `edit <n>`, `move`, `questions`); `ClientSession.new_connection`; 20 more tests (concurrent create with a planted-bug check, closing races, lost create and close replies, UDP rebinding and silence, saved identity and quiz files); 118 pass. Status checklist reconciled; GUI design brief written. Nothing committed; Abdallah will push. |
| 2026-11-17 | Abdallah + Claude Code | Abdallah asked to finish the remaining backend work. Added heartbeat, rate limit, size budget, the seven editing messages, lost-create recovery in the host client, `--impair-udp`; 98 tests pass. Wrote the draft of report §3–§6. Nothing committed. |

2026-11-05 — Codex independently reran the existing suite on loopback: 57/57 unit, 36/36 single-client, 151/151 five-client, 40/40 rooms; saved raw outputs in docs/test-results/2026-11-05-codex/. At Abdallah's explicit request, added section 2.13 validation and the supplied LAU logo with all three names/IDs; kept black/white formatting and native equations. Full game, second-device run and Wireshark remain outstanding.

## Repository layout

| Path | Contents |
|---|---|
| `fatrat/server/main.py` | **The game server.** Sockets, accept loop, one reader thread per connection, request routing. `python3 -m fatrat.server`. |
| `fatrat/server/connection.py` | One TCP connection: outgoing queue and writer thread; `error()` and `result()` builders. |
| `fatrat/server/registry.py` | All rooms, PINs, host ownership, creation ledger. Registry lock. |
| `fatrat/server/room.py` | One room: members, phases, answers, scoring at close, pause, removal, resume, UDP binding, `tick()`. One lock per room. |
| `fatrat/server/projection.py`, `scoring.py`, `timer.py`, `udp_service.py` | Per-recipient STATE; score and leaderboard; room timer thread; UDP socket. |
| `fatrat/client/core.py` | `ClientSession`: all client networking, no interface code. Events: state, live, connection, notice. |
| `fatrat/client/terminal_host.py`, `terminal_player.py`, `terminal_common.py` | Terminal interfaces. |
| `fatrat/client/bot.py` | Simulated players and hosts; `run_rooms()` is also used by the tests. |
| `fatrat/client/storage.py`, `quizfile.py`; `quizzes/` | Saved host identity and tokens (`~/.fatrat/profile.json`); quiz file format and `make_question`; sample quizzes. |
| `fatrat/client/gui/` | The graphical interface: `app.py` (window, `build_page`), `bridge.py` (the only thing the page can call), `web/` (HTML, CSS, `art.js` cheeses and rat, `common.js`, `host.js`, `player.js`). |
| `docs/gui-design/`, `docs/gui-design-brief.md` | Claude Design source files of the GUI (templates, not plain HTML; see its README) and the brief they were made from. |
| `wireshark/fatrat.lua` | Wireshark Lua dissector for Fat-Rat (TCP 43000 framed JSON, UDP 43001 datagrams); for reading captures only. |
| `requirements-gui.txt` | pywebview (and the pyobjc < 12 pin for Python 3.9 on macOS); only the GUI needs it. |
| `fatrat/common.py` | Shared helpers (IDs, tokens, clock, LAN address, logging). `protocol_check/common.py` re-exports them. |
| `tests/test_room.py`, `tests/test_game.py`, `tests/test_client_files.py`, `tests/test_gui_bridge.py` | Room engine tests with a fake clock; full games over real sockets; the client's saved identity and quiz files; the GUI bridge with a fake window. |
| `tests/gui_check.py` | Run by hand: opens the real GUI windows against a server process and plays a game (38 checks). Not part of `unittest`. |
| `docs/study/` | Walkthrough of the code and demo questions with answers. |
| `source_documents/` | Course PDFs: requirements, Wireshark getting started, HTTP Wireshark sample lab. |
| `docs/section-2-protocol.md` | Detailed protocol specification (source of the report's §2). |
| `docs/gameplay-decisions.md`, `docs/protocol-review.md`, `docs/reviews/` | Agreed gameplay, review findings, raw reviews. |
| `docs/build_report.py`, `output/docx/CSC430_Fat_Rat_Sections_1_and_2.docx` | Codex's builder of §1–§2 and an older copy of its output (no logo, names or 2.13). |
| `docs/build_final_report.py`, `docs/assets/report-sections-1-2-as-submitted.docx`, `output/docx/CSC430_Fat_Rat_Final_Report.docx`, `output/pdf/` | Final report: builder, the §1–§2 Word file as submitted (its base), the result and its PDF. |
| `docs/status-and-next-steps.md` | Checklist of done and remaining work. |
| `docs/protocol-test.md` | Protocol test: commands, Wireshark steps, check list, results. |
| `fatrat/protocol/framing.py` | TCP framing: `uint32_be(N)` + UTF-8 JSON, exact-read loop, 1 MiB limit, 10 s partial-frame timeout, strict JSON. |
| `fatrat/protocol/catalogue.py` | The 32 message types (sender, receiver, transport, fields), 32 error codes, limits. |
| `fatrat/protocol/messages.py` | Validation: envelope, data fields, RESULT per request, ERROR rules, STATE rules, quiz limits. |
| `fatrat/protocol/udp.py` | 512-byte datagrams; LIVE_STATUS filter (source, binding, IDs, control_rev, strictly increasing seq). |
| `tests/` | 129 automated tests: 57 protocol, `test_room.py` 39, `test_game.py` 16, `test_client_files.py` 8, `test_gui_bridge.py` 9. `test_report_consistency.py` reads the Word reports' tables (as submitted, final, and the older copy) and fails if they differ from `catalogue.py`. |
| `protocol_check/server.py` | **Test server, not the game server.** Scripted one-question session per player with deliberate UDP loss, duplication, reordering and corruption; also hosts real rooms. |
| `protocol_check/rooms.py` | Room engine of the test server: CREATE_ROOM, JOIN_ROOM (50 cap), PUT_QUIZ, START_QUIZ (5-player gate), answers, scoring, NEXT_QUESTION, LEAVE_ROOM, LIVE_STATUS. No pause, editing, removal, reconnect or heartbeat. |
| `protocol_check/client.py` | Protocol check (T/V/U/A/F checks). |
| `protocol_check/rooms_client.py` | Rooms check (L/C/R checks). |
| `tmp/report-qa/` | Codex's internal render checks of the report; not deliverables. |

## How to run

Python 3.8+, standard library only (this Mac has 3.9.6). Run from the repository folder.

```bash
python3 -m fatrat.server                                        # the game server; prints its IPv4 address
python3 -m fatrat.client.terminal_host --server <IP> --quiz quizzes/networks.json
python3 -m fatrat.client.terminal_player --server <IP>
python3 -m fatrat.client.bot --server <IP> --pin <PIN> --players 5      # fill a room
python3 -m fatrat.client.bot --server <IP> --rooms 3 --players 5        # three whole rooms
python3 -m fatrat.client.gui host --server <IP>                 # graphical host (needs requirements-gui.txt); --fullscreen
python3 -m fatrat.client.gui player --server <IP>               # graphical player
python3 -m unittest -v                                          # 129 automated tests, about 20 s on mains power
python3 tests/gui_check.py                                      # opens the GUI windows and plays a game, 38 checks
python3 -m protocol_check.server                                # prints its IPv4 address and a test-room PIN
python3 -m protocol_check.client --server <IP> --pin <PIN>      # protocol check, about 25 s
python3 -m protocol_check.client --server <IP> --pin <PIN> --players 5 --skip-slow
python3 -m protocol_check.rooms_client --server <IP>            # largest quiz, 50-player maximum, 3 rooms, about 20 s
```

Ports: TCP 43000, UDP 43001. Wireshark filter: `tcp.port == 43000 || udp.port == 43001`.

## Test results (2026-11-05, server and client on one Mac)

| Run | Result |
|---|---|
| Automated tests | 57/57 |
| Protocol check, 1 player | 36/36 |
| Protocol check, 5 players at once | 151/151 |
| Rooms check | 40/40 |
| Planted bugs caught | 11/11 (7 in protocol code, 4 in the test server) |

Numbers worth quoting:
- The worst-case LIVE_STATUS datagram is 464 bytes (limit 512).
- The largest allowed quiz is a 428,179-byte PUT_QUIZ frame, accepted and echoed back intact.
- 46 players joined at the same time in 0.09 s.
- With a full room, 49 connected players received STATE OPEN within about 20 ms, and their 49 simultaneous answers were accepted in 5 ms.
- In a race of 3 joins for 1 free slot, exactly 1 was accepted.
- Across 3 rooms at once, room 1 timed out at its own 6 s while rooms 2–3 closed as soon as everyone answered.

**Not yet done (updated 2026-11-28):**
- The protocol and rooms check scripts with a client on a second device (the game itself ran on two devices on 2026-11-28, with Wireshark captures; see Current status).
- A 50-player run across real devices.

**Not covered by the test:** pause/resume, editing, removal, RESUME_SESSION and reconnect tokens, PING/PONG, rate limiting, the GET_STATE fallback after UDP silence, SESSION_REPLACED.

## Showing the test in the report

Abdallah explicitly asked Codex to add the tests and finish the report, then supplied the logo and names/IDs. These edits are now authorized and included. The requirements put testing in §4 ("describe the results of your concurrency, error-handling, and other tests", with screenshots and Wireshark). Options:
- add a short "Protocol validation" subsection at the end of §2 now, or
- keep it for §4.

Current decision: protocol results are included now as section 2.13; full-game testing, second-device run and Wireshark remain Section 4 work.

Material to include: the results table above, the numbers above, and screenshots of the PASS output, the server log, the server IP (`ipconfig getifaddr en0` on macOS, `ipconfig` on Windows) and Wireshark (see `docs/protocol-test.md`).

Draft text to edit:

> **Protocol validation.** Before implementing the game, the protocol in this section was implemented as a reusable Python module (TCP framing, the message catalogue and validation, and the UDP snapshot filter) and tested. 57 automated tests check the following:
> - framing: partial and coalesced reads, length limits and stalled frames
> - every message type's fields and transport, the error codes and the quiz limits
> - UDP filtering
>
> One test reads this report's message and error tables and confirms that they match the code. A scripted test server and simulated clients then exercised the protocol over real TCP and UDP sockets, and all 227 checks passed. The scenarios included:
> - deliberate UDP loss, duplication and reordering
> - malformed and oversized input
> - a 50-player room with the 51st player rejected and a race for the last slot
> - three concurrent rooms with five players each and separate timers and scores
>
> These runs used one computer; the run with a client on a second device and the Wireshark captures are reported in Section 4.

Update the last sentence once the two-device run and the captures exist.

## Rules for agents in this repository

- Report status honestly:
  - The test server is a test peer, not the game. Never say the game works.
  - Do not mark plans as results.
  - Keep `README.md`, `docs/status-and-next-steps.md`, `docs/protocol-test.md`, the vault notes and this file in agreement.
- If you change the report's message or error tables, update `fatrat/protocol/catalogue.py` too, and the reverse. `tests/test_report_consistency.py` enforces this.
- Build the real server and clients on `fatrat/protocol/`. Use the standard library only. Document every file and important function; the requirements grade this.
- Do not edit the Word report unless Abdallah asks. Commit only when asked. Abdallah manages committing/pushing; check git status for the current state.
- Next steps, in order: the "Before submitting" list in `docs/status-and-next-steps.md` (final report PDF with the chosen screenshots, submission package, rehearsal). The second-device run, three rooms on the network, Wireshark and live screenshots are done (2026-11-28).
- GUI code rules: the page never does networking and never sees the reconnect token; escape every network string with `esc()`; no web fonts, CDNs or external files (`test_gui_bridge.PageTests` enforces it); keep `#modal` forms out of STATE-driven redraws.
- `protocol_check/server.py` is the old test server. `fatrat/server/` is the game server. `protocol_check.rooms_client` works against both; `protocol_check.client` needs the old test server (it expects its scripted session).

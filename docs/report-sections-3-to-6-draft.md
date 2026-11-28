# Fat-Rat report: draft of sections 3 to 6

Text of report sections 3 to 6. Written 2026-11-17 by Claude Code from the code, updated through 2026-11-28 with the test results. `docs/build_final_report.py` puts it after the submitted sections 1 and 2 to make the final Word report. Lines `![caption](path)` are figures; two paths separated by ` | ` are shown side by side.

---

## 3. Design and Implementation

### 3.1 Client-server architecture

Fat-Rat has one server program and two kinds of client, host and player, all written in Python with the standard `socket` and `threading` modules.

The server holds every room in memory and is the only authority for room membership, the question clock, which answers are accepted, and the scores. Clients never compute a result. They send requests and display the state the server sends back. The host is an ordinary client with extra rights in its own room, so it can run on any machine.

Each client keeps one TCP connection open for the whole session and one UDP socket. The code has three layers:

| Layer | Package | Responsibility |
|---|---|---|
| Protocol | `fatrat/protocol/` | TCP framing, the message catalogue, validation, the UDP snapshot filter. Shared by server and clients. |
| Server | `fatrat/server/` | Sockets, threads, the room registry, the room engine, scoring, timers. |
| Client | `fatrat/client/` | `core.py` performs all networking. The terminal host, terminal player, simulated players and the graphical interface sit on top of it and contain no socket code. |

### 3.2 Organization of threads

Server threads:

| Thread | Number | Task |
|---|---|---|
| Main | 1 | Accepts TCP connections until the server is stopped. |
| Reader | 1 per connection | Receives one frame at a time, validates it and passes it to the room. |
| Writer | 1 per connection | Writes queued outgoing frames to the socket. |
| Room timer | 1 per room | Closes the question at its deadline; sends a `LIVE_STATUS` datagram to each registered client about once per second. |
| UDP receiver | 1 | Receives `UDP_HELLO` registrations. |
| Heartbeat | 1 | Sends `PING` to quiet connections and drops those that do not answer within 15 s. |

Client threads: the caller's thread sends requests and waits for replies; a TCP reader thread receives all frames; a UDP receiver thread receives snapshots; a reconnect thread exists only after a connection loss.

One reader thread per connection was chosen because it matches the blocking socket calls directly: each thread simply waits in `recv`. With at most 50 players per room this is well within what threads handle, and it keeps each connection's code sequential and easy to reason about. A separate writer thread per connection exists so that no other thread ever blocks on a slow client.

### 3.3 Rooms and quiz state

The registry maps PINs and room IDs to rooms, records which host owns which unfinished room, and keeps a ledger of successful creation requests. A room holds its host, its players, the quiz, the phase, the current question attempt, the accepted answers and the scores.

A room is always in one phase: `LOBBY`, `OPEN`, `PAUSED`, `RESULTS` or `FINISHED`. Only the server changes the phase. After every change it sends each member a `STATE` message that is a complete snapshot filtered for that recipient: a player receives choice identifiers and symbol positions but never question text, answer text or the correct answer while a question is open; the host also receives the texts, the quiz and the participant list. Because every `STATE` is complete, a client that missed anything simply replaces what it shows.

Each time a question is opened it becomes a new *attempt* with its own identifier. Answers name the attempt, so an answer to an earlier version of a question can never be counted for a later one.

Rooms live until the server stops. A host is recognised by a random token saved on the host's device, not by an account; the registry allows one unfinished room per token.

### 3.4 Shared resources and synchronization

| Shared resource | Accessed by | Protection |
|---|---|---|
| All state of one room | Reader threads of its members, its timer thread, the UDP thread | One lock per room |
| Room tables, host ownership, creation ledger | Reader threads creating, joining or finishing rooms | One registry lock |
| UDP binding table | Reader threads, the UDP thread | A small dedicated lock |
| One connection's outgoing bytes | Any thread that produces a message for that client | A queue drained by a single writer thread |
| A connection's heartbeat and rate counters | Its reader thread, the heartbeat thread | A small lock per connection |

Race conditions this prevents, each covered by a test:

- **Capacity.** The player count is checked and the player added while holding the room lock. When three clients race for one free slot, exactly one is accepted.
- **Deadline against answer.** The timer thread and an answering player's reader thread both need the room lock. In addition, every request first closes the question if its deadline has passed, so a late answer is refused even when the timer thread has not yet run.
- **Single scoring.** Points are awarded in one place, when the question closes, under the lock. No answer can be scored twice and no result can be seen before the close.
- **One room per host.** Creation checks and inserts under the registry lock, so two simultaneous creation requests from one host cannot both succeed.
- **Replaced connections.** A request is processed only if it came from the member's current connection. Requests still queued from a connection that was replaced, removed or closed are discarded.

Deadlock is avoided by a fixed order: the registry lock is always taken before a room lock, never after, and no thread holds two room locks. The two requests that can release a host's ownership (`NEXT_QUESTION` on the last question and `CLOSE_ROOM`) take the registry lock first for that reason.

No socket operation is performed while a lock is held. Handlers place replies in the connection's queue while holding the room lock, which fixes their order, and the writer thread sends them afterwards. A slow client therefore cannot stall its room; if its queue reaches 1000 frames it is disconnected.

### 3.5 Timing policy

The server measures time with a monotonic millisecond clock, which is unaffected by changes to the wall clock. When a question opens the server records its deadline. The time of an answer is the server's clock at the moment the answer is accepted under the room lock; clients send no timestamps. This is simple and cannot be falsified, at the cost that network delay counts against the player.

Players learn the remaining time from `LIVE_STATUS` datagrams over UDP, about one per second, and count down locally between them. The display is an estimate; only the server's deadline decides.

Pausing stores the remaining time and resuming sets a new deadline from it, so a pause never costs points. If the host's connection is lost while a question is open, the question is paused until the host returns and resumes it. A player's disconnection does not shorten the question: the player keeps the right to return and answer.

A question closes when every eligible player has answered, when the deadline passes, or when the host closes it.

### 3.6 Scoring policy

A correct answer earns between 500 and 1000 points depending on speed:

    score = round(500 + 500 × remaining time ÷ time limit)

A wrong or missing answer earns 0. The computation uses integers only, `500 + (1000·r + L) // (2·L)`, so every run gives the same result. Scores accumulate over questions. The leaderboard uses dense ranks: players with equal totals share a rank and the next total takes the next rank. Players who left or were removed keep their row and are labelled.

### 3.7 Other design decisions

- **Reconnection.** Each player receives a random reconnect token on joining. After a connection loss the client reconnects and resumes the same identity, score and submitted answer. A second connection with the same token replaces the first.
- **Repeated requests.** Every request carries a unique identifier. A repeated answer or host command returns the original reply without running again.
- **Stale host commands.** Host commands carry the revision of the state the host last saw. If the room has changed, the server refuses with `STALE_STATE` and sends the current state.
- **Editing.** The host may add, delete, reorder and edit questions not yet played. Editing the current question pauses it and, on commit, restarts it as a new attempt with its full time; earlier answers to it are discarded unscored. Played questions are locked.
- **Limits.** 5 connected players to start, at most 50 active players per room, 2 to 8 choices, 1 to 30 questions, 1 to 300 seconds per question, frames up to 1 MiB, datagrams up to 512 bytes, 10 requests per second per connection with a burst of 20.
- **Heartbeat.** A client that disappears without closing its connection is detected by `PING`/`PONG` and then treated like any other disconnection.

### 3.8 Graphical interface

The interface was designed in Claude Design (`docs/gui-design/`) and is shown in a native window by the Python package pywebview (`fatrat/client/gui/`). The window displays an HTML page; the page contains no networking. It has three parts:

| Part | File | Job |
|---|---|---|
| Page | `gui/web/host.html`, `player.html` with their CSS and JavaScript | Draws the screens from the latest `STATE`; sends the user's actions to Python |
| Bridge | `gui/bridge.py` | The only object the page can call. Turns each action into a `ClientSession` call and each `ClientSession` event into a call in the page |
| Client core | `client/core.py` | The same TCP and UDP code the terminal clients and the simulated players use |

The page and Python communicate inside one process through pywebview's bridge. No HTTP server and no WebSocket is used: the page is given to the window as one HTML string with its styles and scripts inside it, so pywebview never starts its built-in web server, and a check confirmed that the interface process listens on no TCP port. All network traffic is the client's own sockets to the game server. Everything is drawn with system fonts, inline SVG and CSS, so the interface works on a network with no internet access.

The interface keeps the protocol's guarantees. A player's page receives only what the server put in that player's `STATE`, so it never has the question or answer text. Every button sends a request and the screen changes only when the server's reply and the next `STATE` arrive. Names and questions are escaped before being shown, because they come from other users. The reconnect token stays in Python and is never passed to the page.

![The same question on the host's shared screen (left, macOS) and on a player's device (right, Windows). The player sees only the cheese symbols and the countdown; the question and answer texts are on the host's screen only.](docs/test-results/2026-11-28/two-devices/mac-screens/04-host-question-1-open.png | docs/test-results/2026-11-28/two-devices/windows-screens/w03-question-1-answer-pad.png)

pywebview also installs a small web framework (bottle) as a dependency, which it uses only when it is given a file path to serve. The interface never gives it one, and the check above confirms that no port is opened.

Two more threads exist in an interface client. pywebview runs each call from the page on its own thread, so a slow request never freezes the window. Running code in the page waits until the page has finished, and the client's TCP reader thread must never wait for the screen (it also answers `PING`). Events are therefore placed in a queue that one dedicated thread passes to the page in order.

---

## 4. Testing and Sample Runs

### 4.1 What was tested and how

| Level | What | Count | Result |
|---|---|---|---|
| Protocol unit tests | Framing with split and merged reads, every message type, quiz limits, the UDP filter | 57 | all pass |
| Room engine unit tests | Rules of the room with a controllable clock and no sockets | 39 | all pass |
| End-to-end tests | Real server and clients over TCP and UDP sockets on one machine | 16 | all pass |
| Client file tests | The saved host identity and reconnect tokens; quiz files | 8 | all pass |
| Interface bridge tests | The bridge between the interface and the client core, against the real server, without a window | 9 | all pass |
| Rooms check | Scripted clients: largest quiz, 50 players, start gate, race for the last slot, three rooms | 40 checks | 40/40 |
| Interface check | The real host and player windows against a server process, with four simulated players: joining, errors, reconnecting, answering, editing during play, results, final ranking | 38 checks | 38/38 |
| Second device | Server and host on a Mac, the graphical player on a Windows laptop over home Wi-Fi, three rooms of five at the same time (section 4.6) | 3 rounds | all finished |

Raw outputs are in `docs/test-results/2026-11-16/`, `2026-11-17/` and `2026-11-28/`. All of the above ran on one computer over the loopback interface between 16 and 28 November 2026. The run with a second device is in 4.6.

### 4.2 Concurrency results

- 46 players joining the same room at the same moment were all accepted; the 51st player was refused with `ROOM_FULL`.
- Three clients racing for one free slot: exactly one accepted.
- 49 simultaneous answers in a full room: each accepted exactly once.
- Three rooms of five players ran at the same time with separate PINs, questions, timers and scores; no client received a message from another room. One room waited for its own timeout while the other two closed as soon as everyone had answered.
- One room of 50 simulated players completed a three-question quiz: 150 answers accepted.
- These capacity results come from simulated clients on one machine. No 50-player run across real devices was made; the network run in 4.6 used one real client on a second device plus simulated players.
- Eight threads sent `CREATE_ROOM` for the same host at the same moment, 20 times over: each time exactly one room was created and the other seven were told which room it was. To check that this test really depends on the lock, the registry lock was removed on purpose: all eight threads then created a room, and the test failed. The lock was restored afterwards.

### 4.3 Error-handling results

- Invalid PIN, duplicate name, empty name, full room, finished room: refused with the specific error code; the connection stays usable.
- Duplicate, late, paused and invalid-choice answers: refused; the first accepted answer stands.
- A frame with an impossible length and a frame containing invalid JSON each closed only the offending connection; the room and its other clients continued.
- A player whose connection was cut reconnected automatically and found its answer and score intact.
- A host whose connection was cut: the question paused; the host returned to the same room and resumed.
- A client that stopped answering `PING` was dropped while the others stayed connected.
- A client sending 40 requests at once was answered `RATE_LIMITED` after its burst; another client was unaffected.
- The reply to `CREATE_ROOM` was lost on purpose (the connection was cut as it arrived). When the host program was started again it sent the same saved request, the server recognised it, and the host returned to the room it had created; no second room appeared.
- The host ended the room at the moment the question's time ran out: the question was closed and scored first, and the host's command, decided on the old state, was refused with `STALE_STATE`. Ending the room while editing discarded the edit and the unscored question.

![Two refused joins on the player's screen: a PIN that no room has (left) and a name already used in the room (right). The server answers ERROR (INVALID_PIN, NAME_TAKEN) and the player can correct the field and try again on the same connection.](docs/test-results/2026-11-28/extra-screens/e1-player-wrong-pin.png | docs/test-results/2026-11-28/extra-screens/e2-player-name-taken.png)

### 4.4 UDP loss, duplication and reordering

With the server's test option `--impair-udp`, every 4th datagram to each client is dropped, every 5th is sent twice and every 7th is delivered after the next. In the automated test the client rejected the duplicates and the out-of-order datagrams, the displayed countdown never increased, and the question still closed and showed results, because the result travels over TCP. When UDP was blocked completely, the client asked once for the state over TCP after the quiet period, marked its countdown as approximate, and the question still closed and showed results.

### 4.5 Wireshark captures

The captures were taken with the filter `tcp port 43000 or udp port 43001` while the real server ran with real clients; the files are in `docs/test-results/2026-11-28/wireshark/`. To make them readable, a small Wireshark plugin (`wireshark/fatrat.lua`) names each message and shows its JSON. It finds message boundaries in TCP with the same 4-byte length rule as the server, so Wireshark's view of the stream is an independent check of the framing. The three captures below were taken on one computer (loopback interface); the capture on Wi-Fi with a second device is described in 4.6.

- **Connections and messages.** With three rooms of five players running at once, the capture holds 20 TCP connections (3 hosts, 15 players, and two test clients) and 18 UDP flows (one per host and player). Each connection starts with the three-way handshake (frames 1–3) and ends with FIN.
- **Framing.** Every TCP message begins with its 4-byte length. One `JOIN_ROOM` sent in three pieces, the length itself cut in half, was reassembled into one message (frames 5, 7, 9 of `framing.pcapng`); two `JOIN_ROOM`s written together arrived in one 242-byte segment and were both answered (frames 13, 15, 17).
- **Errors.** A `JOIN_ROOM` with a wrong PIN was answered with `ERROR INVALID_PIN` and the connection stayed open. A frame whose length prefix exceeded 1 MiB was marked malformed by Wireshark, and the server closed only that connection while the three rooms continued.
- **UDP registration and the countdown.** `REQUEST_UDP_BIND` over TCP, `UDP_HELLO` over UDP and `UDP_BOUND` over TCP appear in that order for each client, followed by `LIVE_STATUS` datagrams about once a second with increasing `seq`. The largest datagram was 386 bytes, within the 512-byte limit; the largest `STATE` carried 4,595 bytes of JSON.
- **Heartbeat.** `PING`/`PONG` pairs appear on connections that were quiet for 5 s.
- **Loss, duplication and reordering.** With `--impair-udp`, one client received: sequence numbers 4, 8, 12, 16 and 20 never; 5, 10 and 15 twice; 14 after 15 and 21 after 22. The client dropped every copy and every late datagram, its countdown never went backwards, and the quiz finished normally over TCP.

### 4.6 A client on a second device, three rooms on the network

On 28 November the server ran on a MacBook on a home Wi-Fi network and a player ran on a Windows laptop (ASUS Zenbook, Python 3.14) on the same network. The server printed its address when it started (`Server IPv4 address : 192.168.1.54`), the same address `ipconfig getifaddr en0` gives on macOS; the laptop's own address, from `ipconfig`, was 192.168.1.8. The laptop ran the graphical player. It was the first time the interface ran on Windows (Edge WebView2); it needed only `py -m pip install -r requirements-gui.txt` and no change to the code.

Three rounds were played. Each time the Windows player joined a room hosted from the Mac's graphical host, four simulated players filled the room to five, and when the quiz started two more rooms of five simulated players started on the same server: three rooms at the same time, with one real client on another device. All rooms finished normally. Over the network:

- The laptop's first `JOIN_ROOM` used a PIN no room had and was answered `ERROR INVALID_PIN`; on the same connection it then joined the room.
- Its answers were accepted with the time left measured by the server (8.6 s and 3.3 s in round 3).
- The host paused a question for 5 s. The laptop showed "The host paused the quiz", and every `LIVE_STATUS` sent to it during the pause carried the same time left (15,744 ms) until the host resumed.
- When the laptop's window was closed in the middle of a quiz, the server kept the player's place and the room carried on; the next time the player started, it offered to rejoin that room with the saved token.

The screenshots below were taken by scripts during round 3 on both machines; all of them, with the logs, are in `docs/test-results/2026-11-28/two-devices/`.

![The server's log during round 3. It printed its address when it started; rooms 099704, 410398 and 944345 run at the same time, and `WindowsRat`'s answer arrives from 192.168.1.8, the Windows laptop. The lines were shown with `head` and `grep` after the run; the running server printed the same lines.](docs/test-results/2026-11-28/two-devices/mac-screens/05-server-log-three-rooms-cropped.png)

The laptop's own address, from `ipconfig` on Windows:

    Wireless LAN adapter Wi-Fi:
       IPv4 Address. . . . . . . . . . . : 192.168.1.8
       Subnet Mask . . . . . . . . . . . : 255.255.255.0
       Default Gateway . . . . . . . . . : 192.168.1.1

![Left: the host's lobby on the Mac, with room PIN 099 704, the server address players must type, and the Windows player WindowsRat among the five players. Right: the player's join screen on Windows, with the server address 192.168.1.54; it also offers to rejoin the room of the previous round with the saved reconnect token.](docs/test-results/2026-11-28/two-devices/mac-screens/03-host-lobby-with-windows-player.png | docs/test-results/2026-11-28/two-devices/windows-screens/w01-join-screen.png)

![On the Windows laptop: the result of question 1, correct with 8.6 s left, +715 points (left), and question 2 paused by the host (right).](docs/test-results/2026-11-28/two-devices/windows-screens/w04-question-1-correct.png | docs/test-results/2026-11-28/two-devices/windows-screens/w05-question-2-paused.png)

![End of round 3: the results of the last question with the leaderboard on the host (left) and the final ranking on the Windows laptop, first of five (right).](docs/test-results/2026-11-28/two-devices/mac-screens/11-host-results-question-3.png | docs/test-results/2026-11-28/two-devices/windows-screens/w08-final-rank.png)

**Wireshark on Wi-Fi** (`two-devices.pcapng`, 477 packets, captured on the Mac's Wi-Fi interface). Only the two laptops appear, because the simulated players run on the server machine and their traffic stays inside it. The laptop opened 3 TCP connections, one per round, each with the three-way handshake, and the messages follow the same order as on loopback: `JOIN_ROOM`, `RESULT`, `STATE`, `REQUEST_UDP_BIND`, `UDP_HELLO`, `UDP_BOUND`, then `LIVE_STATUS` about once a second. The 80 `LIVE_STATUS` datagrams had no gaps in `seq` and the largest carried 379 bytes of JSON; the laptop never needed `GET_STATE`. From `PING` to `PONG` took 6.2 ms in the middle case of 50, and at most 375 ms. 
![Wireshark on the Mac's Wi-Fi interface: the laptop (192.168.1.8) connects to the server (192.168.1.54) with the three-way handshake, then JOIN_ROOM (selected), RESULT and STATE over TCP, REQUEST_UDP_BIND and its RESULT, and UDP_HELLO over UDP. The bytes pane shows the JOIN_ROOM's JSON after the 4-byte length.](docs/test-results/2026-11-28/two-devices/wireshark-screens/ws1-windows-joins-over-wifi.png)

![LIVE_STATUS datagrams to the laptop, one a second with increasing seq. While the host paused (seq 18 to 24) the time left stays at 15,744 ms; after RESUME_QUIZ it counts down again.](docs/test-results/2026-11-28/two-devices/wireshark-screens/ws2-udp-countdown-frozen-during-pause.png)

Two things appeared only on Wi-Fi:

- Wi-Fi lost some TCP segments early in round 1: Wireshark marks 14 retransmissions and 15 duplicate acknowledgements from the laptop. TCP resent the data and neither program noticed; this is the reliability we chose TCP for.
- Wireshark labels 45 empty segments from the Mac "TCP Keep-Alive". Our code does not ask for TCP keep-alive and they are absent from the loopback captures; they come from the macOS TCP stack. Our own liveness check is the `PING`/`PONG` messages.

![TCP over Wi-Fi in round 1: retransmitted segments from the server and duplicate acknowledgements from the laptop. The game itself saw nothing.](docs/test-results/2026-11-28/two-devices/wireshark-screens/ws3-tcp-retransmission-over-wifi.png)

---

## 5. Challenges and Limitations

### 5.1 Challenges met during development

- **A command sent before the previous result was visible.** The server replies `RESULT` and then sends the new `STATE`. A host program that issued a second command immediately after the first reply still held the old revision and was refused with `STALE_STATE`. An end-to-end test exposed it. The client now waits briefly for the `STATE` that follows a successful host command.
- **Order of messages across threads.** Several threads produce messages for the same client. Sending directly from each would let frames interleave or arrive in a different order from the one in which the room changed. Queuing every message while the room lock is held, with one writer thread per connection, solved both.
- **A deadline that depends on a thread waking up.** Relying only on a timer thread would let an answer slip in after the deadline if that thread were delayed. Each request therefore checks the deadline itself before doing anything else.
- **Telling the old connection from the new one.** After a reconnect, messages from the old connection may still be waiting. Each request is checked against the member's current connection and discarded otherwise.
- **Testing time-dependent rules.** Waiting for real timers made tests slow and imprecise. The room engine is tested with a replaceable clock, so a deadline can be reached to the millisecond.
- **Keeping the network threads free of the screen.** Passing an event to the interface page waits until the page has run it. Doing that on the client's TCP reader thread would let a busy window delay the answers to the server's `PING`. Events go into a queue instead, and one separate thread passes them to the page.
- **A problem found with Wireshark.** The first capture of three rooms contained 25 `GET_STATE` requests although UDP was working. The client measured "UDP silence" from the last snapshot of the previous question, and the server sends no `LIVE_STATUS` between questions, so at the start of most questions the client wrongly concluded that UDP had gone quiet and asked over TCP; the interface also briefly marked the time as approximate. The silence clock now restarts when a new question opens. A test checks it, and a later capture with deliberate UDP loss showed only the 2 requests the design expects.
- **A promise in section 2 that the code did not keep.** Checking the implementation against the submitted section 2 before submission showed that the client did not yet treat 20 seconds without a complete TCP frame as a dead connection; it waited forever. Because the server sends at least a `PING` after 5 quiet seconds, the client now uses a 20-second read timeout and reconnects when it expires. A new test silences the server and checks that the client reconnects as the same player; with the old code that test fails.
- **Installing the interface package.** On the macOS Python 3.9 used for development, the newest version of pywebview's macOS dependency (pyobjc 12) has no ready-made package for Python 3.9 and failed to build. Staying on version 11 solved it; `requirements-gui.txt` records this.

### 5.2 Limitations

- All state is in memory. Stopping the server ends every room; there is no recovery after a server crash.
- Nothing is encrypted or authenticated beyond random tokens. Anyone on the same network who captures the traffic can read it. This is outside the scope of the project.
- A player who never receives the reply to its first join cannot recover that identity and must join under another name.
- Network delay counts against the player, because the server uses its own receive time.
- Tested capacity is 50 simulated players on one machine. Across the network the test used one real client on a second device plus simulated players: three rooms of five at the same time.
- The graphical interface was built and tested on a Mac (WebKit). The player interface also ran on a Windows laptop (Edge WebView2) during the second-device run; the host interface has run only on macOS. The terminal clients remain available and need no extra package.

---

## 6. References

[1] Lebanese American University. CSC430 Computer Networks, Fall 2026. Course Project: Live Quiz Arena Socket Programming. Project Requirements.pdf, supplied course specification.

[2] Eddy, W., editor. RFC 9293: Transmission Control Protocol. IETF, August 2022, section 2.2. https://www.rfc-editor.org/rfc/rfc9293.html

[3] Eggert, L., Fairhurst, G., and Shepherd, G. RFC 8085: UDP Usage Guidelines. IETF, March 2017, sections 3.2 and 3.3. https://www.rfc-editor.org/rfc/rfc8085.html

[4] Python Software Foundation. Socket Programming HOWTO. https://docs.python.org/3/howto/sockets.html

[5] Python Software Foundation. time.monotonic and time.monotonic_ns. https://docs.python.org/3/library/time.html#time.monotonic

[6] Python Software Foundation. The Python Standard Library: socket, threading, queue, json, struct, secrets and unittest. https://docs.python.org/3/library/

[7] Lebanese American University. CSC430 course material on Blackboard: Wireshark: Getting Started, and the HTTP Wireshark sample lab.

[8] Wireshark Foundation. Wireshark User's Guide, and the Lua API reference used for the Fat-Rat dissector. https://www.wireshark.org/docs/

[9] pywebview documentation: the native window that shows the interface and its JavaScript–Python bridge. https://pywebview.flowrl.com/

[10] Anthropic. Claude Design, used by the team to design the interface screens.

AI tools (OpenAI Codex and Anthropic Claude) were used as assistants during development and in preparing this report.

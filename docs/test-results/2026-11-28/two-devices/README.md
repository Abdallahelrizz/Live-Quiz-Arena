# Two-device run, 2026-11-28 (home Wi-Fi)

The game with a client on a second device, as the project requires (Technical 6), plus three rooms at the same time on the network and a Wireshark capture on the Wi-Fi interface. Three rounds were played between 21:42 and 21:58 (EET).

## Setup

| | Server, host and bots | Second device |
|---|---|---|
| Machine | MacBook, macOS, Apple Python 3.9.6 | ASUS Zenbook laptop, Windows, Python 3.14.0 |
| Address | 192.168.1.54 on Wi-Fi (`en0`), printed by the server at start | 192.168.1.8 on Wi-Fi (`windows-screens/ipconfig.txt`) |
| Ran | `python3 -m fatrat.server`; the host GUI; bots (`fatrat.client.bot`) | the GUI player: `py -m fatrat.client.gui player --server 192.168.1.54` |
| Network | home Wi-Fi router 192.168.1.1, both laptops on it | |

- **First run of the GUI on Windows.** pywebview 6.2.1 with pythonnet 3.2.1 (Edge WebView2) installed with `py -m pip install -r requirements-gui.txt`; the Mac-only pyobjc lines were skipped as intended. The player worked with no code change.
- The Windows laptop got the code through OneDrive sync of the project folder.
- The bots run on the Mac and connect to 192.168.1.54. Traffic from the Mac to its own address does not leave the machine (it goes over loopback), so the Wi-Fi capture holds only the Windows laptop's traffic. The bots' traffic is in the loopback captures in `../wireshark/`.

## The three rounds

| Round | Room (host on the Mac) | Windows player | Other rooms at the same time |
|---|---|---|---|
| 1, 21:42–21:48 | 676079, Abdallah driving the host GUI, quick-demo (8/8/10 s) | "Abdallah the second". Its first JOIN_ROOM used PIN 000000 and got ERROR `INVALID_PIN`; the same connection joined room 676079 15 s later (5/50). Missed questions 1 and 2 on purpose, answered question 3. | 355588 and 701815, 5 bots each, 6 questions; all three rooms played from 21:47:11 to 21:47:45 |
| 2, 21:48–21:49 | 318126, Abdallah driving the host GUI | "jhfhkg". Answered question 1 with 4.0 s left, then the window was closed (21:49:26, a FIN from the laptop); the server kept the player's place. The host then tried edit (pauses), cancel, resume, End room (`FINISHED (HOST_CLOSED)`). | 749241 and 240442 |
| 3, 21:54–21:57 | 099704, host GUI driven by `tools/round3-host-driver.py`, quick-demo with 20 s per question | "WindowsRat". Answered question 1 correctly with 8.6 s left (+715), question 2 with 3.3 s left, missed question 3; final rank #1 with 1,298 points. Host paused question 2 for 5 s. | 410398 and 944345 |

All rooms finished normally. Server log: `server-log.txt` (every line has the client's address; 192.168.1.8 is the Windows laptop). Bot output: `bot-rooms*.txt`, `bots-in-user-room*.txt`. The PIN of round 3: `round3-pin.txt`.

## Screenshots

Taken by scripts, not by hand: on the Mac, `screencapture -l <window>` of the host window at each step (`tools/round3-host-driver.py`); on Windows, a full-screen capture every 2 seconds while the player window was open (`tools/windows-shots.ps1`), of which the 8 below were kept (all of them are in `tmp/two-devices/windows-screens-all/`, not submitted). All from round 3.

| Mac host (`mac-screens/`) | Windows player (`windows-screens/`) |
|---|---|
| `01-host-connect-server-ip` server address 192.168.1.54 | `w01-join-screen` server 192.168.1.54, and the offer to rejoin round 2's room with the saved token |
| `02-host-lobby-quiz-loaded` PIN 099 704, quiz loaded | `w02-lobby-joined` "You're in!" |
| `03-host-lobby-with-windows-player` WindowsRat and 4 bots, 5/50 | `w03-question-1-answer-pad` cheese buttons only, countdown |
| `04-host-question-1-open` question text, countdown, answered 4/5 | `w04-question-1-correct` +715, #1 of 5 |
| `05-server-log-three-rooms` the server log of round 3, 21:56:03–21:56:16: rooms 099704, 410398 and 944345 interleaved, and WindowsRat's answer from 192.168.1.8. Shown in Terminal with `head`/`grep` after the run; the live server printed the same lines. | `w05-question-2-paused` "The host paused the quiz" |
| `06-host-results-question-1`, `09-…-2`, `11-…-3` results and leaderboard | `w06-question-3-answer-pad` 8 cheeses |
| `07-host-question-2-paused` | `w07-question-3-no-answer` +0, correct answer shown |
| `08-host-players-panel` | `w08-final-rank` #1, "Fattest rat in the room!" |
| `10-host-question-3-eight-choices`, `12-host-final-podium` | |

Wireshark screenshots (`wireshark-screens/`, the capture opened in Wireshark 4.6.9 with our plugin):

| File | Shows |
|---|---|
| `ws1-windows-joins-over-wifi` | Frames 254–266: the laptop's SYN, SYN-ACK, ACK, then JOIN_ROOM (selected; JSON in the bytes pane), RESULT, STATE, REQUEST_UDP_BIND, RESULT, UDP_HELLO |
| `ws2-udp-countdown-frozen-during-pause` | LIVE_STATUS seq 13–25 to the laptop: the time left counts down, stays at 15,744 ms for seq 18–24 while the host paused, then counts down again |
| `ws3-tcp-retransmission-over-wifi` | Round 1: Wi-Fi lost segments, TCP retransmitted them (red/black rows, duplicate ACKs from the laptop); the game saw nothing |

To show a message's JSON tree in a screenshot, click the "Fat-Rat message" line in the details pane to expand it.

## The Wi-Fi capture

`../wireshark/two-devices.pcapng`: `dumpcap -i en0 -f "tcp port 43000 or udp port 43001"`, 477 packets in 677 s, none dropped.

| | |
|---|---|
| Hosts | 192.168.1.8 (Windows) ↔ 192.168.1.54 (Mac server) only |
| TCP connections | 3, one per round, each opened with SYN, SYN-ACK, ACK. Rounds 1 and 2 end with a FIN from the laptop (frames 198, 250); round 3 was still connected when the capture stopped. No resets. |
| TCP messages | 50 PING and 50 PONG, 25 STATE, 10 RESULT, 4 JOIN_ROOM, 4 SUBMIT_ANSWER, 3 REQUEST_UDP_BIND, 3 UDP_BOUND, 1 ERROR (frame 7, `INVALID_PIN`, "no room has that PIN") |
| UDP | 3 UDP_HELLO from the laptop, 80 LIVE_STATUS to it; the largest datagram carries 379 bytes of JSON (limit 512) |
| GET_STATE | 0: UDP never went quiet for 3 s during a question |
| Heartbeat round trip | PING to PONG over Wi-Fi: 50 pairs, median 6.2 ms, minimum 3.0 ms, maximum 374.5 ms |
| Key frames | Round 1: wrong PIN 5 → ERROR 7, JOIN_ROOM 22 → RESULT 24 → STATE 25. Round 3: SYN 254, JOIN_ROOM 258, STATE 261, REQUEST_UDP_BIND 263, UDP_HELLO 266, UDP_BOUND 267, question 1 STATE 269 and LIVE_STATUS seq 1 (frame 270, 20,000 ms left), SUBMIT_ANSWER 293 → STATE 297, pause seen in LIVE_STATUS 325–338 |

### What the Wi-Fi showed that loopback could not

- **TCP recovering from loss.** Wireshark marks 14 segments as retransmissions (2 of them spurious) and 15 duplicate ACKs with SACK from the laptop, all on the first connection between 46 s and 102 s of the capture. TCP resent them; the server and client logs show nothing unusual, and the round finished normally. The loopback captures have none.
- **"TCP Keep-Alive" rows.** Wireshark labels 45 empty segments from the Mac as TCP Keep-Alive (sequence number one below the next byte), 17–346 ms (median 128 ms) after the segment before them, and the laptop acknowledges 44 of them. They are not ours: Fat-Rat never sets `SO_KEEPALIVE`, macOS has `net.inet.tcp.always_keepalive = 0` and a 2-hour keep-alive idle time, and the loopback captures have none. They come from the macOS TCP stack on the Wi-Fi interface; we did not find out why. Our heartbeat is the PING/PONG messages.
- **Real UDP.** The Mac sent LIVE_STATUS about once a second with no gaps in `seq` (round 3: seq 1–56). The capture is taken on the sending side, so it cannot show whether each datagram arrived; the laptop never sent GET_STATE, which it does after 3 s without an accepted snapshot during a question.

## Not shown here

- 50 players on real devices: the 50-player runs are simulated clients on one machine (2026-11-05 and 2026-11-17).
- The terminal clients on the second device: only the GUI player was run there.

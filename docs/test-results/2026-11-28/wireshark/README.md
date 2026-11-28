# Wireshark captures, 2026-11-28

Four captures of the real game server (ports 43000/43001) and real clients, taken with `dumpcap` and the capture filter `tcp port 43000 or udp port 43001`. The first three are on one Mac's loopback interface `lo0` (`python3 -m fatrat.server --ip 127.0.0.1`). The fourth, `two-devices.pcapng`, is on the Mac's Wi-Fi interface `en0` during the run with a Windows laptop; it is described, with its screenshots, in `../two-devices/README.md`.

## Reading them

Open a `.pcapng` file in Wireshark. Wireshark does not know our protocol, so we wrote a small plugin, `wireshark/fatrat.lua`, that names every message (JOIN_ROOM, STATE, LIVE_STATUS seq=12, ...) and shows its JSON as a tree. It is installed in this Mac's Wireshark (`~/.local/lib/wireshark/plugins/fatrat.lua`); restart Wireshark after installing it. To see the raw bytes, select a packet and look at the bytes pane: the first 4 bytes of each TCP message are its length.

Useful display filters: `fatrat` (TCP messages), `fatrat_udp` (datagrams), `fatrat.type == "STATE"`, `tcp.stream == 0` (one connection), `tcp.flags.syn == 1` (connection starts).

## The captures

| File | What happened | Packets |
|---|---|---|
| `three-rooms.pcapng` | A JOIN_ROOM with a wrong PIN; a connection sending a frame with an impossible length; then 3 rooms of 5 simulated players at the same time, each playing `quick-demo.json` to the end. 20 TCP connections, 18 UDP flows. | 1,562 in 17 s |
| `framing.pcapng` | One JOIN_ROOM sent in three pieces (the 4-byte length itself cut in half), then two JOIN_ROOMs in a single write. | 21 |
| `impaired-udp.pcapng` | One room of 5 with the server started with `--impair-udp` (drops every 4th LIVE_STATUS to a client, sends every 5th twice, delays every 7th). | 746 in 35 s |
| `two-devices.pcapng` | Wi-Fi, 2026-11-28 21:47–21:58: the Windows laptop (192.168.1.8) joining and playing three rounds against the server on the Mac (192.168.1.54). Only the laptop's traffic: the bots ran on the Mac, so theirs stayed on loopback. | 477 in 677 s |

Logs of the server and clients for each capture are next to it (`*.server-log.txt`, `*.clients-log.txt`).

## Frames to screenshot for report section 4

| Show | File | Frames | What it proves |
|---|---|---|---|
| TCP connection setup | `three-rooms` | 1–3 | SYN, SYN-ACK, ACK to port 43000 |
| A framed request and its error | `three-rooms` | 5, 7 | JOIN_ROOM with a wrong PIN; the server answers ERROR `INVALID_PIN` and the connection stays open. In the bytes pane, the first 4 bytes are the length of the JSON that follows |
| Connection close | `three-rooms` | 9 | FIN from the client after it finished |
| Bad input closes only that connection | `three-rooms` | 17, 19 | 12 bytes whose length prefix is far above 1 MiB (Wireshark marks it malformed); the server closes that one connection (FIN, frame 19) while the rooms carry on |
| Room creation | `three-rooms` | 35, 41, 42 | CREATE_ROOM, then RESULT, then STATE |
| UDP registration | `three-rooms` | 67, 101, 132 | REQUEST_UDP_BIND over TCP, UDP_HELLO over UDP with the nonce, UDP_BOUND over TCP |
| Countdown over UDP | `three-rooms` | filter `fatrat_udp` | LIVE_STATUS datagrams about once a second with increasing `seq`; the largest is 386 bytes, under our 512-byte limit |
| Heartbeat | `three-rooms` | 690 | PING from the server; the PONG follows |
| One message split over three segments | `framing` | 5, 7, 9 | 2 bytes (half the length prefix), 28 bytes, 95 bytes; Wireshark reassembles one JOIN_ROOM, as our `framing.py` does |
| Two messages in one segment | `framing` | 13, 15, 17 | One 242-byte segment holds two JOIN_ROOMs; the server answers both |
| Lost, duplicated and reordered datagrams | `impaired-udp` | see `impaired-udp.one-client-sequence.txt` | For one client: seq 4, 8, 12, 16 and 20 lost; 5, 10 and 15 received twice; 14 arrives after 15 and 21 after 22. The client drops the copies and the late ones (frames 250, 358, 462, 463, 636), and the game finished normally over TCP |

## What the captures also showed

The first capture contained 25 `GET_STATE` requests although UDP was working. The client measured "UDP silence" from the previous question, and no LIVE_STATUS is sent between questions, so at the start of most questions it thought UDP had gone quiet and asked over TCP. Fixed on 2026-11-28 in `client/core.py: _on_state` (the silence clock restarts when a new question opens) with a test, `tests/test_game.py: test_a_new_question_does_not_count_as_udp_silence`. `three-rooms.pcapng` was taken before the fix; `framing.pcapng` and `impaired-udp.pcapng` after it. The impaired capture has 2 GET_STATE requests instead of 25, which fits the design: with every 4th datagram dropped and some delayed, a client can go 3 s without an accepted snapshot (seq 19 to 22 in the sequence file), and that is when it asks once over TCP.

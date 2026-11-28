# Fat-Rat status and remaining work

Updated: 2026-11-28 by Claude Code.

**Sections 1 and 2 are submitted. The game server, the terminal clients and the graphical interface are built, implement every message of section 2, and pass their tests on one Mac (server and terminal clients 2026-11-17, interface 2026-11-28). On 2026-11-28 the game also ran with the graphical player on a Windows laptop over home Wi-Fi, three rooms at once, with a Wi-Fi Wireshark capture and screenshots from both machines.** Not yet done: putting sections 3 to 6 into the report (a draft exists: [report-sections-3-to-6-draft.md](report-sections-3-to-6-draft.md)), demo rehearsals. The whole plan, with dates, is in [project-plan.md](project-plan.md). Final submission and demo are expected around 2026-11-30 (Abdallah, 2026-11-16; exact date to confirm with the instructor).

## Game build (2026-11-16, 17 and 28)

Built on `fatrat/protocol/`, standard library only. How it works: [study/01-how-fat-rat-works.md](study/01-how-fat-rat-works.md).

- [x] Server `fatrat/server/`: accept loop, reader and writer thread per connection, registry (PINs, one unfinished room per host, creation ledger), room engine with one lock per room, per-recipient STATE, scoring and leaderboard, one timer thread per room, UDP registration and LIVE_STATUS.
- [x] Server messages working: CREATE_ROOM, JOIN_ROOM, RESUME_SESSION, PUT_QUIZ, START_QUIZ, SUBMIT_ANSWER, PAUSE_QUIZ, RESUME_QUIZ, CLOSE_QUESTION, NEXT_QUESTION, CLOSE_ROOM, REMOVE_PLAYER, LEAVE_ROOM, GET_STATE, REQUEST_UDP_BIND, UDP_HELLO, UDP_BOUND, LIVE_STATUS, REMOVED, SESSION_REPLACED, RESULT, ERROR, STATE.
- [x] Disconnects: a player keeps identity, slot and score; a host drop pauses an open question; token reconnect; a second connection replaces the first; repeated requests are not run twice; stale host commands get STALE_STATE.
- [x] Client `fatrat/client/`: `core.py` (all networking, automatic reconnect, UDP filter, local countdown, GET_STATE after UDP silence), saved host identity and reconnect tokens, quiz files, terminal host, terminal player, bots.
- [x] Tests on one Mac, loopback: 129 automated tests pass (57 protocol, 39 room engine with a fake clock, 16 over real sockets, 8 for the client's files, 9 for the interface bridge).
- [x] Wireshark captures on this Mac's loopback (2026-11-28): three rooms of five at once, a split and a coalesced message, and deliberate UDP loss/duplication/reordering, decoded with our plugin `wireshark/fatrat.lua`. Files, frame numbers to screenshot and findings: `docs/test-results/2026-11-28/wireshark/README.md`. The captures exposed 25 unneeded GET_STATE requests at question starts; fixed in `core.py: _on_state` with a test. Latest output: `docs/test-results/2026-11-28/unit-tests.txt`. The earlier rooms check passes 40/40 against the real server. Bots ran 3 rooms of 5 and one room of 50 to the end. A full quiz was played through the terminal host and player. Outputs: `docs/test-results/2026-11-16/`.
- [x] PING/PONG heartbeat: a client silent for 15 s after a PING is dropped and handled as a normal disconnect (tested).
- [x] Rate limit: 10 requests per second per connection with a burst of 20, then RATE_LIMITED with retry_after_ms; the client waits and retries once (tested). SERVER_BUSY at 500 rooms. Note: the report says 10 per second; the burst of 20 is an implementation detail to mention in section 3.
- [x] Size budget: joins and quiz changes that could make the host STATE exceed one frame are refused (tested with a lowered limit).
- [x] Editing: EDIT_BEGIN, EDIT_COMMIT, EDIT_CANCEL, EDIT_QUESTION, ADD_QUESTION, DELETE_QUESTION, REORDER_QUESTIONS on the server (tested). The terminal host can use all of them: `edit` (the question on screen), `edit <n>`, `move <n> <m>`, `append <file>`, `delete <n>`, `questions` (tested over real sockets, 2026-11-17).
- [x] Lost CREATE_ROOM reply: the host client saves the request ID before sending and resends the same request; the server answers ROOM_ALREADY_CREATED. Tested on both sides, including a real lost reply over sockets (2026-11-17).
- [x] `--impair-udp` server test mode: drops, duplicates and reorders LIVE_STATUS; the client rejects the bad ones and the game is unaffected (tested).
- [x] UDP silence: after 3 s without a snapshot the client refreshes once over TCP with GET_STATE and marks the countdown approximate; the question still closes by TCP (tested 2026-11-17).
- [x] Concurrency test proven to bite: with the registry lock removed on purpose, the simultaneous-create test fails (8 rooms instead of 1); restored afterwards. `docs/test-results/2026-11-17/planted-bug.txt`.
- [x] Draft of report sections 3, 5 and 6, and of section 4 with the results that exist: [report-sections-3-to-6-draft.md](report-sections-3-to-6-draft.md).
- [x] Graphical interface (2026-11-28): `fatrat/client/gui/`, built from the Claude Design files in `docs/gui-design/` with pywebview, no HTTP or WebSocket. Host: connect, lobby, quiz library and editor, question open/paused/editing, players and questions panels, results, final podium. Player: join and rejoin, lobby, answer pad, locked in, time's up, paused, own result, final rank, removed/replaced/refused. Tested on one Mac: 9 bridge tests in `python3 -m unittest`, and `tests/gui_check.py` drove the real windows through a game with four bots, 38/38 (`docs/test-results/2026-11-28/`). How it works: `docs/study/02-the-gui.md`.
- [x] Graphical player on Windows and on a second device (2026-11-28): Windows laptop, Python 3.14, pywebview 6.2.1 with Edge WebView2, no code change. The host interface has run only on macOS. `docs/test-results/2026-11-28/two-devices/README.md`.
- [x] Checked against the requirements PDF and the submitted section 2 (2026-11-28). Found and fixed: the client's 20-second stall rule promised in section 2 was missing (now `core.py: STALL_SECONDS`, tested, and the test fails without it); one module and six command-line functions had no docstring.

## Before submitting (from the requirements PDF, 2026-11-28)

- [x] **Second device (required, Technical 6), 2026-11-28:** server and host on the Mac (192.168.1.54), the graphical player on a Windows laptop (192.168.1.8, `ipconfig` saved) on home Wi-Fi; three rounds, all finished. `docs/test-results/2026-11-28/two-devices/README.md`. For the demo: university Wi-Fi may block device-to-device traffic; test on the network you will demo on and keep a phone hotspot as a backup.
- [x] **Three rooms of at least five players at once (Functional 7)**, with the Windows laptop in one of them and bots filling the rest, three times on 2026-11-28 (server log in the same folder).
- [x] **Wireshark on the network (Report 4):** `two-devices.pcapng` on the Mac's Wi-Fi interface, 477 packets between the two laptops; Wireshark screenshots in `two-devices/wireshark-screens/`. Also showed TCP retransmissions over Wi-Fi, invisible to the game. Frames of the loopback captures to screenshot: `docs/test-results/2026-11-28/wireshark/README.md`.
- [x] **Live screenshots (Report 4):** 12 of the Mac host and server log, 8 of the Windows player, 3 of Wireshark, all from round 3 (`two-devices/`). Left for the team: choose which go into the report.
- [x] **Final report built (2026-11-28):** `output/pdf/CSC430_Fat_Rat_Final_Report.pdf`, 31 pages with a table of contents, all Times New Roman, by `docs/build_final_report.py` and `docs/tools/update_report_in_word.applescript` (sections 1-2 as submitted with small updates, sections 3-6 from `report-sections-3-to-6-draft.md`, Figures 3-10 from the two-device run). Cover date 29 November 2026 (submission day). Left for the team: read it, check references [6]-[10], submit.
- [ ] (original item) **Final report PDF with sections 1 to 6 (Deliverable 2):** move the §3–§6 draft into the Word report with the evidence, check section 1 still describes the application (it should mention the terminal and graphical clients), word the AI-use statement in the team's own terms, export the PDF. **Which Word file to build on (checked 2026-11-28):** the one that matches the submitted PDF is `~/Library/CloudStorage/OneDrive-LebaneseAmericanUniversity/CSC430_Fat_Rat_Sections_1_and_2.docx` (OneDrive root, saved 2026-11-05 16:22, one minute before the PDF; it has the logo, names/IDs and 2.13). `docs/build_report.py` also produces that content. The copy in `output/docx/` was restored from an older commit and lacks the logo, names and 2.13; do not use it as the base of the final report.
- [x] **Submission zip prepared (2026-11-28):** `~/Desktop/CSC430_Fat_Rat.zip` = application + run/use README + technical report, without agent notes, plans or `tmp/`; tested from an unzipped copy. Due Sunday 2026-11-29 23:59; one member submits it.
- [ ] **Live demo (50%, individual):** each member studies `docs/study/01-how-fat-rat-works.md`, `02-the-gui.md` and `demo-questions.md`; at least one rehearsal on the real devices.
- [ ] Confirm the exact submission and demo date.

The sections below are kept from 5 November. The protocol test section describes the earlier test server. The two original lists further down were reconciled with the tests on 2026-11-17.

## Protocol test (built 2026-11-05)

Details, commands and the full check list are in [protocol-test.md](protocol-test.md).

- [x] Built the protocol layer in `fatrat/protocol/` (framing, catalogue, validation, UDP filter), meant to be reused by the real server and clients.
- [x] 57 automated tests pass, including a check that the Word report's message and error tables match the code.
- [x] Protocol check passes on this Mac: 36/36 with one player, 151/151 with five at once. It covers framing, invalid messages, UDP loss, duplication and reordering, answers, and fatal input.
- [x] Rooms check passes on this Mac: 40/40. It covers the largest quiz, the 50-player maximum, the 51st player rejected, the last-slot race, the start gate, and three rooms at once with 5 players each.
- [x] Planted bugs (7 in the protocol code, 4 in the test server) were all caught by the tests.
- [ ] Run the protocol and rooms checks with the client on a **second device**. (Not done with these check scripts; the game itself ran with a client on a second device on 2026-11-28.)
- [ ] Capture the TCP and UDP traffic in Wireshark; screenshots are listed in protocol-test.md. Deferred to Section 4 (Abdallah, 2026-11-05). Install with `brew install --cask wireshark-app`.
- [x] Add the protocol results to section 2.13 at Abdallah's request; second-device and Wireshark work remains deferred to Section 4.
- [x] Independently rerun the existing suite with Codex: 57 unit tests and 227 network assertions passed on one Mac over loopback; save raw outputs under docs/test-results/2026-11-05-codex/.

These checks ran against `protocol_check/server.py`, a test server. They show that the covered scenarios pass on the test server; unexercised protocol behavior is not established. They are not results for the future game server, so the application tests below stay unchecked until that server exists.

## Completed design and document checks

- [x] Documented the Fat-Rat name, 5–50 player policy excluding the host, 2–8 choices, 1–30 questions, cheese symbols and score-based mascot presentation.
- [x] Integrated saved host identity, one unfinished room per host, successive rooms after finish/close, reconnect behavior, creation recovery and CLOSE_ROOM into the protocol and report.
- [x] Recorded six completed Claude reviews and Codex's assessment/corrections in [protocol-review.md](protocol-review.md), with raw responses in [reviews](reviews/).
- [x] Checked scoring calculations and equivalent integer rounding at representative time limits and remaining times. This was arithmetic validation, not a running-server scoring test.
- [x] Checked the 32 unique message types and document structure for the revised protocol fields and stale pending-policy text.
- [x] Generated the Word report with formal logo/team opening and section 2.13, rendered it, and visually inspected the final pages, using exact image comparisons to preserve inspection of unchanged pages after small corrections.
- [x] Verified black text, black table borders, white backgrounds, monochrome embedded diagrams and two editable native Word equations.

The current artifact is [the sections 1 and 2 report](../output/docx/CSC430_Fat_Rat_Sections_1_and_2.docx). Local document-QA evidence is in `tmp/report-qa/verification.txt`; its final render is `tmp/report-qa/protocol-validation-final/`. Rendered QA PDFs and page images are internal checks, not the submission PDF.

## Original implementation list (from 5 November), reconciled on 2026-11-17

- [x] Build the Python raw-socket TCP/UDP server and threaded room/session handling. `fatrat/server/`.
- [x] Build the host and player clients, saved identity/reconnect handling, quiz save/load/editing and all agreed gameplay. `fatrat/client/`, terminal interfaces.
- [x] Choose the interface toolkit, produce eight distinguishable cheese icons and implement the Mr Fat Rat score presentation: pywebview showing the Claude Design screens; the eight cheese SVGs and the rat that grows with the score are in `fatrat/client/gui/web/art.js` (2026-11-28).
- [x] Add meaningful automated tests and test clients for the implemented behavior. `tests/`, `fatrat/client/bot.py`, `protocol_check/rooms_client.py`.
- [x] Document installation, dependencies, server/client commands, LAN setup and important code in the README/source.

## Original application test list (from 5 November), reconciled on 2026-11-17

Everything ticked here ran **on one Mac over loopback**. Test names are in `tests/`; `rooms check` is `protocol_check/rooms_client.py` run against the game server.

- [x] Full gameplay: joins, answers, scoring, grouped ties, final rankings and host advancement. `test_scores_use_server_time...`, `test_leaderboard_dense_ranks_and_ties`, `test_next_question_then_finish...`, `test_three_rooms_of_five...`, bots, a full terminal game.
- [x] Boundaries: 4 versus 5 connected players at start (`test_start_needs...`); the 50-player cap counting disconnected players and the 51st rejected (`test_fifty_player_cap_and_slot_reuse`); concurrent joins for the last slot (rooms check C13); resume at capacity (`test_resume_in_a_full_room_uses_the_kept_slot`); leave and removal freeing a slot while keeping history (`test_leave_revokes...`, `test_remove_player`).
- [x] Quiz boundaries: 1/30/31 questions, 1/2/8/9 choices, timer limits and invalid content (`tests/test_messages.py`, `test_question_limits_and_frozen_history`); the outgoing-size budget, tested with a lowered limit (`test_room_refuses_growth...`).
- [x] Duplicate, invalid and late answers; TCP split and merged reads (`tests/test_framing.py`); malformed messages (`test_bad_bytes...`); pause, timeout and close races (`test_late_answer...`, `test_close_room_at_a_passed_deadline...`, `test_close_room_racing_the_final_next_question`); current-question restarts and future edits versus advancement (`EditingTests`).
- [x] Player and host disconnection and reconnect, token persistence (`ProfileTests`), revoked tokens, lost replies (`test_lost_create_reply...`, `test_lost_close_reply...`), session replacement and stale-connection cleanup (`test_second_connection_replaces_the_first`).
- [x] Host ownership: concurrent creation, lost creation reply, repeated creation after finish, closing while editing, closing versus deadline, lost closing reply, late action on an old room. The `RoomCreationAndJoinTests`, `HostControlTests` and `EditingTests` added on 2026-11-17.
- [x] UDP loss, duplication, delay and reordering (`--impair-udp`, `test_lost_duplicated_and_reordered_udp...`); sequence and revision filtering (`tests/test_udp.py`); recovery when UDP goes silent (`test_udp_silence_triggers_a_tcp_refresh...`); rebinding after reconnect (`test_reconnect_drops_the_old_binding...`). Scores and phase never depend on UDP.
- [ ] 50-player load test **across real devices**, with the hardware and network recorded. Done so far: one room of 50 simulated players on one Mac (`docs/test-results/2026-11-16/`).
- [ ] Three simultaneous rooms, each with its own host and at least five players, **with at least one client on another physical device**. Done so far: three rooms of five on one Mac.
- [ ] Capture the TCP and UDP traffic in Wireshark and keep the screenshots.

## Report and submission work still required

- [x] Add Abdallah Elrizz (202301345), Rayan Madi (202401943) and Tala Daouk (202304053), with the supplied institutional logo.
- [ ] Apply any page-length guidance subsequently supplied by the instructor; the provided requirements specify no page/word limit.
- [x] Sections 1 and 2 submitted as `submitted_documents/CSC430_Fat_Rat_Sections_1_and_2.pdf`. The final report PDF (sections 1 to 6) is still to export.
- [ ] After implementation, write Section 3 Design and Implementation.
- [ ] Record the functional, capacity, LAN and Wireshark evidence in Section 4 Testing and Sample Runs, including the instructor's requested proof that it works.
- [ ] Write Section 5 Challenges and Limitations from actual implementation/testing experience.
- [ ] Update Section 6 References and AI assistance disclosure as the full project develops; references already accompany the sections 1 and 2 report.

Next steps, in order (2026-11-28): move the section 3 to 6 draft into the report with the chosen screenshots and export the PDF, package the submission, rehearse the demo. See [project-plan.md](project-plan.md).

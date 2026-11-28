# GUI screens, 2026-11-28

Every screen of the host and player windows, for checking the design and for the team to look at.

**How these were made:** the real page code (`fatrat/client/gui/web/`, built with `app.build_page`) was rendered in headless Chrome at 1920×1080 (host) and 1280×800 (player), with animations switched off. The data is real STATE messages produced by the server's room engine (`fatrat/server/room.py`) for a 32-player room. The pages were fed those messages through a stand-in for the Python bridge. **They are not screenshots of a live game.** The live windows were checked separately by `tests/gui_check.py` (see `../gui-check.txt`), which cannot take pictures on this Mac.

For report section 4, take real screenshots during a live run with a client on another device.

| File | Screen |
|---|---|
| `host-connect.png` | Host: connect and create a room |
| `host-lobby.png` | Host: lobby with the PIN, quiz and players (one offline) |
| `host-library.png` | Host: quiz library (one broken file shown as unusable) |
| `host-open.png`, `host-open8.png`, `host-open-720.png` | Host: question open with 4 and 8 choices; 1280×720 with an approximate time |
| `host-paused.png`, `host-editing.png` | Host: paused; editing the question on screen |
| `host-end.png` | Host: "waiting for results" and the End room confirmation |
| `host-players.png`, `host-questions.png` | Host: players panel; questions panel during play |
| `host-results.png`, `host-final.png` | Host: results with the leaderboard; final podium |
| `player-join.png` | Player: join, with a saved room to rejoin and a PIN error in place |
| `player-lobby.png`, `player-pad.png`, `player-pad8.png` | Player: lobby; answer pad with 4 and 8 cheeses |
| `player-locked.png`, `player-missed.png` | Player: answer locked in; time's up |
| `player-right.png`, `player-wrong.png`, `player-final.png` | Player: result after a question; final rank |
| `player-paused.png`, `player-removed.png` | Player: host editing with the reconnect banner; removed by the host |

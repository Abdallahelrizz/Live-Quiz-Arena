# Error-case screenshots

`tools/error_shot.py` opens the real player window against a local server (127.0.0.1, ports 43180/43181) and saves two screenshots: a join with a PIN that no room has (`e1-player-wrong-pin.png`) and a join with a name already used in the room (`e2-player-name-taken.png`). Server log of the run: `server-log.txt` (`INVALID_PIN`, then `NAME_TAKEN`). Used in report section 4.3.

The first attempt on 2026-11-28 gave blank images because the Mac's screen was locked (macOS draws window contents only when the screen is unlocked); they were retaken the same night with the screen unlocked.

    python3 docs/test-results/2026-11-28/extra-screens/tools/error_shot.py

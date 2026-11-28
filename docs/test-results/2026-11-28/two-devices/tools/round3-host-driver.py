"""Round 3 of the two-device run (2026-11-28): screenshots for report section 4.

Opens the real host window against the server on 192.168.1.54, plays a quiz
with 4 bots plus the player on the Windows laptop, runs 2 more bot rooms at the
same time, and saves window screenshots (screencapture -l) at each stage.
Run from the repository folder with Apple's python3 (pywebview installed).
"""
import json, os, subprocess, sys, tempfile, time
sys.path.insert(0, os.getcwd())
import Quartz
import webview
from fatrat.client.bot import PlayerBot
from fatrat.client.gui.app import build_page
from fatrat.client.gui.bridge import Bridge

IP, PORT = "192.168.1.54", 43000
RUN = "docs/test-results/2026-11-28/two-devices"
OUT = os.path.join(RUN, "mac-screens")
LOG = os.path.join(RUN, "server-log.txt")
os.makedirs(OUT, exist_ok=True)

tmp = tempfile.mkdtemp(prefix="fatrat-round3-")
quiz_dir = os.path.join(tmp, "quizzes")
os.makedirs(quiz_dir)
quiz = json.load(open("quizzes/quick-demo.json"))
for q in quiz["questions"]:
    q["time_seconds"] = 20                     # time for a person on the other laptop
json.dump(quiz, open(os.path.join(quiz_dir, "quick-demo.json"), "w"), indent=2)

bridge = Bridge("HOST", IP, PORT, os.path.join(tmp, "host.json"), quiz_dir, "Abdallah")
win = webview.create_window("Fat-Rat · Host", html=build_page("host"), js_api=bridge, width=1440, height=900,
                            min_size=(1024, 700), background_color="#FFF6E0")
bridge._attach_window(win)
win.events.closed += bridge._shutdown


def say(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def js(code):
    return win.evaluate_js(code)


def text():
    return js("document.body.innerText") or ""


def wait(needle, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if needle in text():
            return True
        time.sleep(0.25)
    say(f"timed out waiting for {needle!r}")
    return False


def click(sel):
    js(f"document.querySelector({json.dumps(sel)}).click()")


def fill(sel, value):
    js(f"(e => {{ e.value = {json.dumps(value)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); }})"
       f"(document.querySelector({json.dumps(sel)}))")


def window_id(owner=None, pid=None, name_part=""):
    for w in Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionAll, Quartz.kCGNullWindowID):
        if w.get("kCGWindowLayer") != 0:
            continue
        if pid is not None and w.get("kCGWindowOwnerPID") != pid:
            continue
        if owner is not None and w.get("kCGWindowOwnerName") != owner:
            continue
        if name_part in (w.get("kCGWindowName") or ""):
            return w["kCGWindowNumber"]
    return None


def shot(name, wid):
    if wid is None:
        say(f"no window for {name}")
        return
    path = os.path.join(OUT, name + ".png")
    subprocess.run(["screencapture", "-x", "-o", "-l", str(wid), path])
    say(f"saved {path}")


def windows_player_joined(pin):
    with open(LOG) as f:
        for line in f:
            parts = line.split()
            if len(parts) > 2 and f"JOIN_ROOM -> room {pin}:" in line and not parts[1].startswith(IP + ":"):
                return line.strip()
    return None


def open_server_terminal():
    path = os.path.join(tmp, "server-log.command")
    log = os.path.abspath(LOG)
    with open(path, "w") as f:
        f.write(f"#!/bin/bash\nclear\necho '$ python3 -m fatrat.server'\nhead -5 '{log}'\n"
                f"echo '...'\ntail -n 0 -f '{log}'\n")
    os.chmod(path, 0o755)
    subprocess.run(["open", "-a", "Terminal", path])


def driver():
    bots, rooms = [], None
    try:
        time.sleep(2.0)
        wid = window_id(pid=os.getpid(), name_part="Fat-Rat")
        wait("Host a game")
        fill("#f-server", IP)
        time.sleep(0.5)
        shot("01-host-connect-server-ip", wid)
        click("[data-act=connect]")
        wait("Type this PIN")
        pin = js("H.me.pin")
        with open(os.path.join(RUN, "round3-pin.txt"), "w") as f:
            f.write(pin + "\n")
        say(f"ROOM PIN {pin}")
        click("[data-act=open][data-panel=library]")
        wait("quick-demo.json")
        click('[data-act=lib-load][data-file="quick-demo.json"]')
        wait("Quick Demo")
        time.sleep(1.0)
        shot("02-host-lobby-quiz-loaded", wid)

        for i in range(4):
            bot = PlayerBot(IP, PORT, f"Bot-{i + 1}", max_delay=6.0)
            bot.join(pin)
            bots.append(bot)
        say("4 bots joined; waiting for the Windows player")
        end, joined = time.time() + 900, None
        while time.time() < end and not joined:
            joined = windows_player_joined(pin)
            time.sleep(0.5)
        if not joined:
            say("the Windows player never joined")
            return
        say(f"joined: {joined}")
        open_server_terminal()
        wait("Everyone ready?")
        time.sleep(2.0)
        shot("03-host-lobby-with-windows-player", wid)

        rooms = subprocess.Popen([sys.executable, "-m", "fatrat.client.bot", "--server", IP, "--rooms", "2",
                                  "--players", "5", "--quiz", "quizzes/networks.json"],
                                 stdout=open(os.path.join(RUN, "bot-rooms-round3.txt"), "w"), stderr=subprocess.STDOUT)
        time.sleep(2.0)
        click("[data-act=start]")
        wait("Which transport carries Fat-Rat answers?")
        time.sleep(4.0)
        shot("04-host-question-1-open", wid)
        shot("05-server-terminal-three-rooms", window_id(owner="Terminal"))
        wait("Leaderboard", 40)
        time.sleep(1.5)
        shot("06-host-results-question-1", wid)
        time.sleep(6.0)

        click("[data-act=next]")
        wait("Which transport carries the Fat-Rat countdown?")
        time.sleep(4.0)
        click("[data-act=pause]")
        wait("Paused")
        time.sleep(1.5)
        shot("07-host-question-2-paused", wid)
        time.sleep(4.0)
        click("[data-act=resume]")
        time.sleep(1.0)
        click("[data-act=open][data-panel=players]")
        wait("Bot-4")
        time.sleep(1.0)
        shot("08-host-players-panel", wid)
        click("[data-act=modal-close]")
        wait("Leaderboard", 40)
        time.sleep(1.5)
        shot("09-host-results-question-2", wid)
        time.sleep(6.0)

        click("[data-act=next]")
        wait("What marks the end")
        time.sleep(4.0)
        shot("10-host-question-3-eight-choices", wid)
        wait("Show final ranking", 40)
        time.sleep(1.5)
        shot("11-host-results-question-3", wid)
        time.sleep(6.0)
        click("[data-act=next]")
        wait("Final ranking")
        time.sleep(3.0)
        shot("12-host-final-podium", wid)
        shot("13-server-terminal-end", window_id(owner="Terminal"))
        time.sleep(8.0)
    except Exception as exc:
        say(f"harness error: {exc!r}")
    finally:
        for bot in bots:
            bot.session.auto_reconnect = False
            bot.session.close()
        if rooms is not None:
            try:
                rooms.wait(timeout=60)
            except subprocess.TimeoutExpired:
                rooms.terminate()
        say("done")
        win.destroy()


webview.start(driver)

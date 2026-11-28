"""Screenshots of two error cases for report section 4 (2026-11-28).

Starts a game server on 127.0.0.1 (ports 43180/43181) and opens the real
player window. It joins with a PIN that no room has, then creates a room in
which the name "Tala" is already taken and tries to join it with that name.
After each refusal it saves a screenshot of the window (screencapture -l, macOS).
The window is kept on top and alone: macOS stops drawing a web view that another window
covers, which would give a blank screenshot.
Run from the repository folder:
    python3 docs/test-results/2026-11-28/extra-screens/tools/error_shot.py
"""
import json, os, subprocess, sys, tempfile, time
sys.path.insert(0, os.getcwd())
import Quartz
import webview
from fatrat.client.bot import PlayerBot
from fatrat.client.core import ClientSession
from fatrat.client.gui.app import build_page
from fatrat.client.gui.bridge import Bridge
from fatrat.common import new_token

TCP, UDP = 43180, 43181
OUT = "docs/test-results/2026-11-28/extra-screens"
tmp = tempfile.mkdtemp(prefix="fatrat-errshot-")
server = subprocess.Popen([sys.executable, "-m", "fatrat.server", "--ip", "127.0.0.1", "--tcp-port", str(TCP),
                           "--udp-port", str(UDP)], stdout=open(os.path.join(OUT, "server-log.txt"), "w"),
                          stderr=subprocess.STDOUT)
time.sleep(1.0)

bridge = Bridge("PLAYER", "127.0.0.1", TCP, os.path.join(tmp, "player.json"), None, "")
win = webview.create_window("Fat-Rat · Player", html=build_page("player"), js_api=bridge, width=1280, height=800, on_top=True,
                            background_color="#FFF6E0")
bridge._attach_window(win)


def text():
    return win.evaluate_js("document.body.innerText") or ""


def wait(needle, timeout=15):
    end = time.time() + timeout
    while time.time() < end:
        if needle in text():
            return True
        time.sleep(0.25)
    print("timed out waiting for", repr(needle), flush=True)
    return False


def click(sel):
    win.evaluate_js(f"document.querySelector({json.dumps(sel)}).click()")


def fill(sel, value):
    win.evaluate_js(f"(e => {{ e.value = {json.dumps(value)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); }})"
                    f"(document.querySelector({json.dumps(sel)}))")


def shot(name):
    wid = None
    for w in Quartz.CGWindowListCopyWindowInfo(Quartz.kCGWindowListOptionAll, Quartz.kCGNullWindowID):
        if w.get("kCGWindowOwnerPID") == os.getpid() and "Fat-Rat" in (w.get("kCGWindowName") or ""):
            wid = w["kCGWindowNumber"]
    path = os.path.join(OUT, name + ".png")
    subprocess.run(["screencapture", "-x", "-o", "-l", str(wid), path])
    print("saved", path, flush=True)


def driver():
    host = ClientSession("127.0.0.1", TCP, auto_reconnect=False)
    bot = None
    try:
        time.sleep(2.0)
        wait("Join a game")
        fill("#f-server", "127.0.0.1"); fill("#f-pin", "123456"); fill("#f-name", "Tala")
        click("[data-act=join]")
        if wait("No room has that PIN"):
            time.sleep(0.8)
            shot("e1-player-wrong-pin")
        host.connect()                                   # a room in which "Tala" is taken
        pin = host.create_room("Abdallah", new_token())["pin"]
        bot = PlayerBot("127.0.0.1", TCP, "Tala", use_udp=False)
        bot.join(pin)
        fill("#f-pin", pin)
        click("[data-act=join]")
        if wait("already"):
            time.sleep(0.8)
            shot("e2-player-name-taken")
    except Exception as exc:
        print("harness error:", repr(exc), flush=True)
    finally:
        if bot is not None:
            bot.session.auto_reconnect = False
            bot.session.close()
        host.close()
        win.destroy()


webview.start(driver)
server.terminate()

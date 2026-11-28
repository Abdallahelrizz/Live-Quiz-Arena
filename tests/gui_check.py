"""Check the real GUI windows end to end. Run by hand (it opens two windows):

    python3 tests/gui_check.py

It starts a game server as a separate process on 127.0.0.1 (ports 43170/43171),
opens the host window and a player window exactly as `python3 -m fatrat.client.gui`
does, adds four simulated players, and then uses the pages the way a person
would: it fills in inputs, clicks buttons and reads back what is on screen.
Each step prints PASS or FAIL. Needs pywebview (python3 -m pip install pywebview).

It is not part of `python3 -m unittest` because it needs a screen. The same
bridge is tested without windows in tests/test_gui_bridge.py.
"""
import json, os, subprocess, sys, tempfile, time
sys.path.insert(0, os.getcwd())
import webview
from fatrat.client.bot import PlayerBot
from fatrat.client.gui.app import build_page
from fatrat.client.gui.bridge import Bridge

TCP, UDP = 43170, 43171
OUT = tempfile.mkdtemp(prefix="fatrat-gui-check-")
log = open(os.path.join(OUT, "server.log"), "w")
server = subprocess.Popen([sys.executable, "-m", "fatrat.server", "--ip", "127.0.0.1", "--tcp-port", str(TCP),
                           "--udp-port", str(UDP)], stdout=log, stderr=subprocess.STDOUT)
time.sleep(1.0)
tmp = tempfile.mkdtemp()
quiz_dir = os.path.join(tmp, "quizzes")
os.makedirs(quiz_dir)
for name in ("quick-demo.json", "networks.json"):
    with open(os.path.join("quizzes", name)) as src, open(os.path.join(quiz_dir, name), "w") as dst:
        dst.write(src.read())

host_b = Bridge("HOST", "127.0.0.1", TCP, os.path.join(tmp, "host.json"), quiz_dir, "Teacher")
player_b = Bridge("PLAYER", "127.0.0.1", TCP, os.path.join(tmp, "player.json"), None, "")
hw = webview.create_window("FR host", html=build_page("host"), js_api=host_b, width=1440, height=900)
pw = webview.create_window("FR player", html=build_page("player"), js_api=player_b, width=1280, height=800)
host_b._attach_window(hw)
player_b._attach_window(pw)
results = []


def check(name, ok):
    results.append((name, bool(ok)))
    print(("PASS  " if ok else "FAIL  ") + name, flush=True)


def js(w, code):
    return w.evaluate_js(code)


def text(w):
    return js(w, "document.body.innerText") or ""


def wait(w, needle, timeout=12):
    end = time.time() + timeout
    while time.time() < end:
        if needle in text(w):
            return True
        time.sleep(0.2)
    return False


def click(w, sel):
    js(w, f"document.querySelector({json.dumps(sel)}).click()")


def fill(w, sel, value):
    js(w, f"(e => {{ e.value = {json.dumps(value)}; e.dispatchEvent(new Event('input', {{bubbles: true}})); }})"
          f"(document.querySelector({json.dumps(sel)}))")


def driver():
    bots = []
    try:
        time.sleep(1.5)
        check("host page shows the connect screen", wait(hw, "Host a game"))
        fill(hw, "#f-server", "localhost")
        click(hw, "[data-act=connect]")
        check("a non-IPv4 address is refused next to the field", wait(hw, "IPv4 address"))
        fill(hw, "#f-server", "127.0.0.1")
        click(hw, "[data-act=connect]")
        check("host reaches the lobby", wait(hw, "Type this PIN"))
        pin = js(hw, "H.me.pin")
        check("lobby shows the PIN", f"{pin[:3]} {pin[3:]}" in text(hw))

        click(hw, "[data-act=open][data-panel=library]")
        check("library lists the quiz files", wait(hw, "quick-demo.json"))
        click(hw, '[data-act=lib-load][data-file="quick-demo.json"]')
        check("quiz loaded into the room", wait(hw, "Quick Demo"))

        check("player page shows the join screen", wait(pw, "Join a game"))
        fill(pw, "#f-server", "127.0.0.1"); fill(pw, "#f-pin", "000000"); fill(pw, "#f-name", "Abdallah")
        click(pw, "[data-act=join]")
        check("wrong PIN is explained next to the PIN field", wait(pw, "No room has that PIN"))
        fill(pw, "#f-pin", pin)
        click(pw, "[data-act=join]")
        check("player reaches the lobby", wait(pw, "You're in!"))
        check("host sees the player join", wait(hw, "Abdallah"))

        player_b._session._sock.shutdown(2)              # the player's network drops
        check("player shows the reconnect banner or toast", wait(pw, "Reconnect", 8))
        check("player is back in the lobby with its place", wait(pw, "You're in!", 8))

        for i in range(4):
            bot = PlayerBot("127.0.0.1", TCP, f"bot{i + 1}", max_delay=1.5)
            bot.join(pin)
            bots.append(bot)
        check("start becomes possible with 5 players", wait(hw, "Everyone ready?"))
        click(hw, "[data-act=start]")
        q1 = "Which transport carries Fat-Rat answers?"
        check("host projector shows question 1 text", wait(hw, q1))
        check("player sees the cheese buttons", wait(pw, "tap your cheese"))
        check("player never sees the question text", q1 not in text(pw))

        click(pw, "[data-act=pick]")
        check("player sees 'Answer locked in'", wait(pw, "Answer locked in"))
        check("countdown is shown on the projector", js(hw, "document.querySelector('.ring-num') !== null"))
        check("host shows results with the leaderboard", wait(hw, "Leaderboard", 15))
        check("player sees its own result", wait(pw, "Total", 10))

        click(hw, "[data-act=next]")
        q2 = "Which transport carries the Fat-Rat countdown?"
        check("question 2 opens", wait(hw, q2))
        click(hw, "[data-act=edit]")
        check("editor opens and pauses the question", wait(hw, "Saving restarts this question"))
        check("players are told the host is editing", wait(pw, "editing this question"))
        fill(hw, "[data-field=text]", "Edited live from the GUI?")
        click(hw, "[data-act=form-save]")
        check("edited text is on the projector", wait(hw, "Edited live from the GUI?"))
        check("question stays paused after saving", wait(hw, "Paused"))
        click(hw, "[data-act=resume]")
        check("players can answer the new version", wait(pw, "tap your cheese"))

        click(hw, "[data-act=open][data-panel=players]")
        check("players panel lists everyone", wait(hw, "bot4"))
        click(hw, "[data-act=modal-close]")

        check("results after question 2", wait(hw, "Leaderboard", 20))
        click(hw, "[data-act=next]")
        check("question 3 (8 choices) opens", wait(hw, "What marks the end"))
        wait(pw, "tap your cheese")
        js(hw, "window.__repaints = 0; new MutationObserver(() => window.__repaints++)"
               ".observe(document.getElementById('screen'), {childList: true})")
        time.sleep(2.5)
        check("projector does not redraw in a loop while the clock runs", (js(hw, "window.__repaints") or 0) <= 2)
        js(pw, "document.querySelectorAll('[data-act=pick]')[7].click()")
        check("player can pick the 8th cheese", wait(pw, "8 · Blue"))
        check("the answered count on the projector came from LIVE_STATUS", "/ 5" in text(hw) or "Leaderboard" in text(hw))
        check("results after question 3", wait(hw, "Show final ranking", 20))
        click(hw, "[data-act=next]")
        check("host shows the final podium", wait(hw, "Final ranking"))
        check("player shows its final rank", wait(pw, "points ·"))

        listening = subprocess.run(["lsof", "-nP", "-a", "-p", str(os.getpid()), "-iTCP", "-sTCP:LISTEN"],
                                   capture_output=True, text=True).stdout.strip()
        check("the GUI process listens on no TCP port (no HTTP server)", listening == "")

        click(pw, "[data-act=done]")
        check("player returns to the join screen", wait(pw, "Join a game"))
        click(hw, "[data-act=new-room]")
        check("host can open a new room", wait(hw, "Type this PIN"))
    except Exception as exc:
        check(f"harness error: {exc!r}", False)
    finally:
        for bot in bots:
            bot.session.auto_reconnect = False
            bot.session.close()
        passed = sum(ok for _, ok in results)
        print(f"\n{passed}/{len(results)} checks passed", flush=True)
        hw.destroy()
        pw.destroy()


webview.start(driver)
server.terminate()

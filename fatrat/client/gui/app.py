"""Open the Fat-Rat window for the host (the projector) or for a player.

    python3 -m fatrat.client.gui host   --server 192.168.1.35 [--fullscreen]
    python3 -m fatrat.client.gui player --server 192.168.1.35

The window comes from pywebview: a native window (WebKit on macOS, Edge
WebView2 on Windows) that shows our HTML page. It is the only package the
interface needs (python3 -m pip install pywebview); the server, the
terminal clients and the tests need none.

No HTTP server is started. build_page() reads web/<role>.html, puts the CSS
and JavaScript files it links inside it, and the window gets that one HTML
string. pywebview only starts its own little web server when it is given a
plain file path, so we never give it one. The page and Python talk through
pywebview's in-process bridge (bridge.py); all networking is the raw TCP and
UDP sockets of fatrat/client/core.py.
"""

from __future__ import annotations

import argparse
import os
import re

from fatrat.client.gui.bridge import DEFAULT_QUIZ_DIR, Bridge
from fatrat.client.storage import DEFAULT_PATH
from fatrat.common import TCP_PORT

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")


def _read(name: str) -> str:
    with open(os.path.join(WEB, name), encoding="utf-8") as handle:
        return handle.read()


def build_page(role: str) -> str:
    """web/host.html or web/player.html with its CSS and JS files placed inside it."""
    html = _read(f"{role}.html")
    html = re.sub(r'<link rel="stylesheet" href="([\w.-]+)">',
                  lambda m: "<style>\n" + _read(m.group(1)) + "\n</style>", html)
    html = re.sub(r'<script src="([\w.-]+)"></script>',
                  lambda m: "<script>\n" + _read(m.group(1)) + "\n</script>", html)
    return html


def main() -> None:
    """Command line: read the options, create the Bridge, open the window and run until it closes.

    Exits with a short message if pywebview is not installed. Returns when
    the window is closed; the Bridge then closes the connection (the room
    keeps the player's place, as with any disconnect).
    """
    parser = argparse.ArgumentParser(description="Fat-Rat graphical interface.")
    parser.add_argument("role", choices=("host", "player"))
    parser.add_argument("--server", default="", help="server IPv4 address shown by the server")
    parser.add_argument("--port", type=int, default=TCP_PORT)
    parser.add_argument("--name", default="", help="name to fill in")
    parser.add_argument("--profile", default=DEFAULT_PATH, help="file holding the saved identity")
    parser.add_argument("--quizzes", default=DEFAULT_QUIZ_DIR, help="folder of quiz files (host)")
    parser.add_argument("--fullscreen", action="store_true", help="fill the screen (for the projector)")
    args = parser.parse_args()
    try:
        import webview
    except ImportError:
        print("The graphical interface needs pywebview:  python3 -m pip install pywebview\n"
              "The terminal clients need nothing: python3 -m fatrat.client.terminal_host / terminal_player")
        raise SystemExit(1)

    bridge = Bridge(args.role.upper(), args.server, args.port, args.profile, args.quizzes, args.name)
    host = args.role == "host"
    window = webview.create_window(
        "Fat-Rat · Host" if host else "Fat-Rat · Player", html=build_page(args.role), js_api=bridge,
        width=1440 if host else 1280, height=900 if host else 800, min_size=(1024, 700),
        fullscreen=args.fullscreen, background_color="#FFF6E0")
    bridge._attach_window(window)
    window.events.closed += bridge._shutdown
    webview.start()


if __name__ == "__main__":
    main()

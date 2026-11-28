"""The Fat-Rat graphical interface (host and player), built on fatrat.client.core.

    python3 -m fatrat.client.gui host   --server <server IPv4>
    python3 -m fatrat.client.gui player --server <server IPv4>

app.py opens the window, bridge.py connects the page to ClientSession, and
web/ holds the page itself (HTML, CSS, JavaScript). See docs/study/02-the-gui.md.
"""

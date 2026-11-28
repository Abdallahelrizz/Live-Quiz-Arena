"""Tests of the GUI bridge (fatrat/client/gui/bridge.py) against the real server.

No window and no pywebview: a fake window records the JavaScript that the
bridge would run in the page, so these tests run anywhere. The real windows
are checked by hand with tests/gui_check.py.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import threading
import time
import unittest
from unittest import mock

from fatrat.client.bot import PlayerBot
from fatrat.client.gui.app import build_page
from fatrat.client.gui.bridge import Bridge
from fatrat.server.main import GameServer
from tests.test_game import wait_until

QUIZZES = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "quizzes")


class FakeWindow:
    """Records fatrat.receive(kind, payload) calls instead of running them in a page."""

    def __init__(self):
        self.events = []

    def run_js(self, script: str) -> None:
        match = re.fullmatch(r"fatrat\.receive\((.*?), (.*)\)", script, re.S)
        self.events.append((json.loads(match.group(1)), json.loads(match.group(2))))

    def last(self, kind: str):
        return next((p for k, p in reversed(self.events) if k == kind), None)

    def destroy(self) -> None:
        pass


_patchers = [mock.patch(t, lambda *a: None) for t in (
    "fatrat.server.main.log", "fatrat.server.room.log", "fatrat.server.registry.log",
    "fatrat.server.udp_service.log", "fatrat.server.connection.log", "fatrat.client.terminal_host.say")]


def setUpModule():
    for p in _patchers:
        p.start()


def tearDownModule():
    time.sleep(0.2)
    for p in _patchers:
        p.stop()


class BridgeTestCase(unittest.TestCase):
    def setUp(self):
        self.server = GameServer("127.0.0.1", tcp_port=0, udp_port=0, interval=0.2)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.close)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = folder.name
        self.quiz_dir = os.path.join(self.dir, "quizzes")
        shutil.copytree(QUIZZES, self.quiz_dir)
        self.bridges, self.bots = [], []
        self.addCleanup(lambda: [b._shutdown() for b in self.bridges])
        self.addCleanup(lambda: [b.session.close() for b in self.bots])

    def bridge(self, role: str, name: str = "") -> (Bridge, FakeWindow):
        b = Bridge(role, "127.0.0.1", self.server.tcp_port, os.path.join(self.dir, f"{role}-{len(self.bridges)}.json"),
                   self.quiz_dir, name)
        window = FakeWindow()
        b._attach_window(window)
        self.bridges.append(b)
        return b, window

    def host_in_lobby(self):
        host, window = self.bridge("HOST")
        self.assertTrue(host.host_connect("127.0.0.1", "Teacher")["ok"])
        self.assertTrue(wait_until(lambda: window.last("state") is not None))
        return host, window, window.last("state")["me"]["pin"]


class HostBridgeTests(BridgeTestCase):
    def test_connect_errors_name_the_field(self):
        host, _ = self.bridge("HOST")
        self.assertEqual(host.host_connect("localhost", "T")["field"], "server")          # IPv4 only
        host._port = 1                                                                    # nothing listens there
        reply = host.host_connect("127.0.0.1", "T")
        self.assertEqual((reply["code"], reply["field"]), ("UNREACHABLE", "server"))

    def test_events_reach_the_page_in_order_and_never_carry_the_token(self):
        host, window, pin = self.host_in_lobby()
        state = window.last("state")
        self.assertEqual(state["state"]["phase"], "LOBBY")
        self.assertEqual(state["me"]["role"], "HOST")
        self.assertEqual(state["server"], f"127.0.0.1:{self.server.tcp_port}")
        self.assertNotIn("reconnect_token", json.dumps(window.events))                   # secrets stay in Python
        self.assertNotIn(host._profile.host_token(host._key()), json.dumps(window.events))
        kinds = [k for k, _ in window.events]
        self.assertEqual(kinds[0], "connection")                                          # in the order they happened
        self.assertEqual(window.events[0][1], {"status": "connected", "attempt": 0})

    def test_only_host_commands_pass_through_command(self):
        host, _, _ = self.host_in_lobby()
        self.assertEqual(host.command("SUBMIT_ANSWER", {})["code"], "INVALID_MESSAGE")
        refused = host.command("START_QUIZ")
        self.assertEqual(refused["code"], "INVALID_STATE")                               # no quiz yet: server's own reason
        self.assertTrue(refused["text"])

    def test_quiz_library_files(self):
        host, window, _ = self.host_in_lobby()
        names = [q["file"] for q in host.list_quizzes()["quizzes"]]
        self.assertIn("quick-demo.json", names)
        self.assertTrue(host.load_quiz_file("quick-demo.json")["ok"])
        self.assertTrue(wait_until(lambda: window.last("state")["state"]["title"] == "Quick Demo"))
        copy = host.duplicate_quiz_file("quick-demo.json")
        self.assertEqual(copy["file"], "quick-demo copy.json")
        saved = host.save_quiz_file()
        self.assertEqual(saved["file"], "quick-demo.json")                               # named after the title
        self.assertTrue(host.delete_quiz_file(copy["file"])["ok"])
        self.assertNotIn(copy["file"], os.listdir(self.quiz_dir))
        with open(os.path.join(self.dir, "outside.json"), "w") as handle:
            handle.write("{}")
        self.assertFalse(host.delete_quiz_file("../outside.json")["ok"])                 # only files in the folder
        self.assertTrue(os.path.exists(os.path.join(self.dir, "outside.json")))
        self.assertEqual(host.load_quiz_file("notes.txt")["code"], "INVALID_QUIZ")

    def test_question_form_is_checked_then_sent(self):
        host, window, _ = self.host_in_lobby()
        bad = host.save_question("new", {"title": "T", "text": "Q?", "choices": ["only one"], "correct": 0, "seconds": 20})
        self.assertEqual(bad["code"], "INVALID_QUIZ")
        self.assertIsNone(window.last("state")["state"]["quiz"])                         # nothing was sent
        good = host.save_question("new", {"title": "Made in the GUI", "text": "Q?", "choices": ["a", "b"],
                                          "correct": 1, "seconds": 15})
        self.assertTrue(good["ok"])
        self.assertTrue(wait_until(lambda: window.last("state")["state"]["title"] == "Made in the GUI"))
        q = window.last("state")["state"]["quiz"]["questions"][0]
        self.assertEqual(q["correct_choice_id"], q["choices"][1]["choice_id"])
        edited = host.save_question("edit", {"text": "Q2?", "choices": ["a", "b", "c"], "correct": 2, "seconds": 9,
                                             "question_id": q["question_id"],
                                             "choice_ids": [c["choice_id"] for c in q["choices"]] + [None]})
        self.assertTrue(edited["ok"])
        self.assertTrue(wait_until(lambda: window.last("state")["state"]["quiz"]["questions"][0]["text"] == "Q2?"))
        after = window.last("state")["state"]["quiz"]["questions"][0]
        self.assertEqual([c["choice_id"] for c in after["choices"]][:2], [c["choice_id"] for c in q["choices"]])


class PlayerBridgeTests(BridgeTestCase):
    def test_join_errors_name_the_field_and_success_is_remembered(self):
        _, _, pin = self.host_in_lobby()
        player, window = self.bridge("PLAYER")
        self.assertEqual(player.player_join("127.0.0.1", "12", "Rayan")["field"], "pin")
        wrong = "000000" if pin != "000000" else "111111"
        self.assertEqual(player.player_join("127.0.0.1", wrong, "Rayan")["field"], "pin")
        self.assertEqual(player.player_join("127.0.0.1", pin, "")["field"], "name")
        self.assertTrue(player.player_join("127.0.0.1", pin, "Rayan")["ok"])
        self.assertTrue(wait_until(lambda: window.last("state") is not None))
        other, _ = self.bridge("PLAYER")
        self.assertEqual(other.player_join("127.0.0.1", pin, "rayan")["field"], "name")  # name taken
        self.assertEqual(player._profile.saved(player._key(), "PLAYER")["username"], "Rayan")

    def test_rejoin_after_closing_the_window_keeps_the_identity(self):
        _, _, pin = self.host_in_lobby()
        player, window = self.bridge("PLAYER")
        player.player_join("127.0.0.1", pin, "Tala")
        self.assertTrue(wait_until(lambda: window.last("state") is not None))
        actor = window.last("state")["me"]["actor_id"]
        player._shutdown()                                                               # window closed
        again = Bridge("PLAYER", "127.0.0.1", self.server.tcp_port, player._profile.path, None, "")
        again_window = FakeWindow()
        again._attach_window(again_window)
        self.bridges.append(again)
        self.assertEqual(again.hello()["saved"]["username"], "Tala")
        self.assertTrue(again.player_rejoin("127.0.0.1")["ok"])
        self.assertTrue(wait_until(lambda: again_window.last("state") is not None))
        self.assertEqual(again_window.last("state")["me"]["actor_id"], actor)

    def test_a_whole_question_through_the_bridges(self):
        host, host_window, pin = self.host_in_lobby()
        host.load_quiz_file("quick-demo.json")
        player, window = self.bridge("PLAYER")
        player.player_join("127.0.0.1", pin, "Abdallah")
        for i in range(4):
            bot = PlayerBot("127.0.0.1", self.server.tcp_port, f"bot{i}", max_delay=0.3, use_udp=False)
            bot.join(pin)
            self.bots.append(bot)
        self.assertTrue(wait_until(lambda: len(host_window.last("state")["state"]["participants"]) == 5))
        self.assertTrue(host.command("START_QUIZ")["ok"])
        self.assertTrue(wait_until(lambda: window.last("state")["state"]["phase"] == "OPEN"))
        q = window.last("state")["state"]["current_question"]
        self.assertNotIn("text", q)                                                      # players get symbols only
        self.assertGreater(player.clock()["ms"], 0)
        self.assertTrue(player.answer(q["choices"][0]["choice_id"])["ok"])
        self.assertEqual(player.answer(q["choices"][1]["choice_id"])["code"], "ALREADY_ANSWERED")
        self.assertTrue(wait_until(lambda: window.last("state")["state"]["phase"] == "RESULTS", timeout=10))
        self.assertIsNotNone(window.last("state")["state"]["last_result"]["own_result"])


class PageTests(unittest.TestCase):
    def test_pages_are_self_contained_and_load_nothing_from_the_network(self):
        for role in ("host", "player"):
            page = build_page(role)
            self.assertNotIn("<link", page)
            self.assertNotIn("<script src", page)
            self.assertNotIn("support.js", page)
            self.assertIsNone(re.search(r"https?://", page), f"{role} page names a web address")
            self.assertIsNone(re.search(r"@import|url\(", page))


if __name__ == "__main__":
    unittest.main()

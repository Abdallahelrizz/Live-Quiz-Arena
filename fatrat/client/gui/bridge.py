"""The bridge between the web page and the network code.

The page (web/host.html or web/player.html) never touches the network. It
calls the public methods of Bridge, and Bridge calls ClientSession in
fatrat/client/core.py, exactly as the terminal clients do.

    page  -> Python   window.pywebview.api.<method>(...) runs a Bridge method on its
                      own thread and gives the page its return value (a dict).
    Python -> page    every ClientSession event (state, live, connection, notice) is
                      passed to the page as  fatrat.receive(kind, payload).

Both directions stay inside this one process: pywebview hands the call to
the window directly. There is no HTTP server and no WebSocket; the only
network traffic is ClientSession's own TCP and UDP sockets to the game server.

Threads
-------
ClientSession's events arrive on its TCP reader and UDP threads. Running
JavaScript waits until the page has finished, and the TCP reader must never
wait for the screen (it also answers PING). So events are put in a queue and
one "ui pusher" thread hands them to the page in order.

Every method returns {"ok": True, ...} or {"ok": False, "code", "text"} with a
friendly text, and sometimes "field" to say which input the error belongs to.
Methods whose names start with "_" are not visible to the page.

This module does not import pywebview, so it can be tested without a window.
"""

from __future__ import annotations

import ipaddress
import json
import os
import queue
import re
import threading
from typing import Optional

from fatrat.client.core import ClientSession, NotConnected, RequestFailed
from fatrat.client.quizfile import QuizFileError, load_quiz, make_question, save_quiz
from fatrat.client.storage import Profile
from fatrat.client.terminal_common import explain
from fatrat.client.terminal_host import attach
from fatrat.common import TCP_PORT
from fatrat.protocol.catalogue import MAX_TITLE

DEFAULT_QUIZ_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "quizzes")

# The only requests the host page may send through command(). Answers use answer().
HOST_COMMANDS = frozenset({
    "PUT_QUIZ", "START_QUIZ", "PAUSE_QUIZ", "RESUME_QUIZ", "CLOSE_QUESTION", "NEXT_QUESTION",
    "CLOSE_ROOM", "REMOVE_PLAYER", "EDIT_BEGIN", "EDIT_COMMIT", "EDIT_CANCEL", "EDIT_QUESTION",
    "ADD_QUESTION", "DELETE_QUESTION", "REORDER_QUESTIONS"})

# Which join form field an error belongs to, so the page can show it next to that field.
JOIN_FIELDS = {"INVALID_PIN": "pin", "NAME_TAKEN": "name", "INVALID_USERNAME": "name"}


def failed(text: str, code: str = "ERROR", field: Optional[str] = None, **extra) -> dict:
    return {"ok": False, "code": code, "text": text, "field": field, **extra}


class Bridge:
    def __init__(self, role: str, server: str = "", port: int = TCP_PORT, profile_path: Optional[str] = None,
                 quiz_dir: Optional[str] = None, name: str = ""):
        self._role = role                          # "HOST" or "PLAYER"
        self._default_server, self._port, self._default_name = server, port, name
        self._profile = Profile(profile_path) if profile_path else Profile()
        self._quiz_dir = os.path.abspath(quiz_dir or DEFAULT_QUIZ_DIR)
        self._session: Optional[ClientSession] = None
        self._server = ""                          # IPv4 address of the current session
        self._name = ""
        self._window = None
        self._attempt = 0                          # reconnect attempts, shown on screen
        self._events: "queue.Queue" = queue.Queue()
        threading.Thread(target=self._push_loop, name="ui pusher", daemon=True).start()

    # ------------------------------------------------------------------
    # Python -> page
    # ------------------------------------------------------------------

    def _attach_window(self, window) -> None:
        self._window = window

    def _push_loop(self) -> None:
        """The ui pusher thread: hand each event to the page, one at a time, in order."""
        while True:
            kind, payload = self._events.get()
            window = self._window
            if window is None:
                continue
            try:
                window.run_js(f"fatrat.receive({json.dumps(kind)}, {json.dumps(payload)})")
            except Exception:                      # the window is closing: nothing to show
                pass

    def _on_event(self, session: ClientSession, kind: str, payload) -> None:
        """Called by ClientSession on its own threads. Never blocks: it only queues."""
        if session is not self._session:
            return                                 # an old session that is being closed
        if kind == "state":
            payload = {"state": payload, "me": self._me(), "server": self._key()}
        elif kind == "connection":
            if payload == "closed":
                return
            self._attempt = self._attempt + 1 if payload == "reconnecting" else 0
            payload = {"status": payload, "attempt": self._attempt}
        elif kind == "notice" and self._role == "PLAYER":
            self._profile.forget(self._key(), "PLAYER")   # removed, replaced or refused: nothing to rejoin
        self._events.put((kind, payload))

    def _me(self) -> Optional[dict]:
        """Who we are in the room, without the reconnect token (the page never needs it)."""
        identity = self._session.identity if self._session else None
        if not identity:
            return None
        return {key: identity[key] for key in ("room_id", "pin", "actor_id", "role")}

    def _key(self) -> str:
        return f"{self._server}:{self._port}"

    # ------------------------------------------------------------------
    # Connecting
    # ------------------------------------------------------------------

    def _check_server(self, server: str) -> Optional[dict]:
        try:
            ipaddress.IPv4Address(server)
        except ValueError:
            return failed("Type the server's IPv4 address, for example 192.168.1.35. "
                          "The server prints it when it starts.", "BAD_ADDRESS", "server")
        return None

    def _connect(self, server: str) -> Optional[dict]:
        """Open a fresh connection to `server`. Returns an error dict, or None when connected."""
        self._close_session()
        session = ClientSession(server, self._port)
        session.on_event = lambda kind, payload: self._on_event(session, kind, payload)
        self._session, self._server, self._attempt = session, server, 0
        try:
            session.connect()
        except OSError as exc:
            self._session = None
            return failed(f"No Fat-Rat server answers at {server}:{self._port} "
                          f"({exc.strerror or exc}). Is the server running, and are you on the same network?",
                          "UNREACHABLE", "server")
        return None

    def _close_session(self) -> None:
        session, self._session = self._session, None
        if session is not None:
            session.auto_reconnect = False
            session.close()

    def _start_udp(self) -> None:
        # UDP registration runs beside the game: if it fails, only the live countdown is missing.
        threading.Thread(target=self._session.enable_udp, name="udp bind", daemon=True).start()

    def _run(self, action, field: Optional[str] = None) -> dict:
        """Run one network action and turn its outcome into a dict for the page."""
        if self._session is None:
            return failed("Not connected to a server.", "NOT_CONNECTED")
        try:
            result = action()
        except RequestFailed as exc:
            return failed(explain(exc), exc.code, field, data=exc.data)
        except NotConnected:
            return failed("No answer from the server. Check the connection and try again.", "NOT_CONNECTED")
        except QuizFileError as exc:
            return failed(f"{exc}.", "INVALID_QUIZ")
        return {"ok": True, "result": result if isinstance(result, dict) else None}

    def hello(self) -> dict:
        """What the page shows before connecting: role, defaults, and a room the player can rejoin."""
        saved = None
        if self._role == "PLAYER" and self._default_server:
            entry = self._profile.saved(f"{self._default_server}:{self._port}", "PLAYER")
            if entry:
                saved = {"pin": entry["pin"], "username": entry["username"]}
        return {"ok": True, "role": self._role, "server": self._default_server, "port": self._port,
                "name": self._default_name, "saved": saved}

    def clock(self) -> dict:
        """Time left on the question, estimated by core.py between server snapshots."""
        if self._session is None:
            return {"ms": 0, "stale": False}
        return {"ms": self._session.countdown_ms(), "stale": self._session.countdown_is_stale()}

    def quit(self) -> dict:
        window = self._window
        if window is not None:
            window.destroy()
        return {"ok": True}

    def _shutdown(self) -> None:
        """The window was closed. A plain disconnect: the room keeps our place."""
        self._window = None
        self._close_session()

    # ------------------------------------------------------------------
    # Host
    # ------------------------------------------------------------------

    def host_connect(self, server: str, name: str) -> dict:
        """Connect and create a room, or return to this host's unfinished room (terminal_host.attach)."""
        server, name = server.strip(), name.strip() or "Host"
        problem = self._check_server(server) or self._connect(server)
        if problem:
            return problem
        self._name = name
        result = self._run(lambda: attach(self._session, self._profile, self._key(), name))
        if result["ok"]:
            self._start_udp()
        elif result["code"] == "INVALID_USERNAME":
            result["field"] = "name"
        return result

    def new_room(self) -> dict:
        """After a room finished: create the next one (a connection belongs to one room)."""
        def again():
            self._session.new_connection()
            attach(self._session, self._profile, self._key(), self._name)
        result = self._run(again)
        if result["ok"]:
            self._start_udp()
        return result

    def command(self, mtype: str, data: Optional[dict] = None) -> dict:
        """One host command. core.py adds expected_control_rev from the STATE the host is looking at."""
        if mtype not in HOST_COMMANDS:
            return failed(f"{mtype} is not a host command.", "INVALID_MESSAGE")
        return self._run(lambda: self._session.host_command(mtype, **(data or {})))

    def save_question(self, mode: str, fields: dict) -> dict:
        """Build a question from the form and send it.

        mode: "current" (EDIT_COMMIT, the question on screen), "edit" (EDIT_QUESTION),
        "add" (ADD_QUESTION at the end) or "new" (PUT_QUIZ: a new quiz with this
        first question). make_question checks the rules first, so a mistake is
        explained before anything is sent.
        """
        def send():
            question = make_question(fields["text"], fields["choices"], int(fields["correct"]),
                                     float(fields["seconds"]), fields.get("question_id"),
                                     fields.get("choice_ids") or ())
            if mode == "current":
                return self._session.host_command("EDIT_COMMIT", question=question)
            if mode == "edit":
                return self._session.host_command("EDIT_QUESTION", question=question)
            if mode == "add":
                return self._session.host_command("ADD_QUESTION", question=question, before_question_id=None)
            if mode == "new":
                return self._session.host_command("PUT_QUIZ", title=fields.get("title", "").strip(),
                                                  questions=[question])
            raise QuizFileError(f"unknown form mode {mode!r}")
        try:
            return self._run(send)
        except (KeyError, TypeError, ValueError):
            return failed("Fill in the question, its choices and its time.", "INVALID_QUIZ")

    # -- quiz files in the quiz folder (the page only ever names a file, never a path) --

    def _quiz_path(self, file: str) -> str:
        name = os.path.basename(str(file))
        if not name.endswith(".json"):
            raise QuizFileError("quiz files end in .json")
        return os.path.join(self._quiz_dir, name)

    def _free_path(self, stem: str) -> str:
        path, n = os.path.join(self._quiz_dir, stem + ".json"), 2
        while os.path.exists(path):
            path, n = os.path.join(self._quiz_dir, f"{stem} {n}.json"), n + 1
        return path

    def list_quizzes(self) -> dict:
        quizzes = []
        if os.path.isdir(self._quiz_dir):
            for name in sorted(os.listdir(self._quiz_dir), key=str.lower):
                if not name.endswith(".json"):
                    continue
                try:
                    title, questions = load_quiz(os.path.join(self._quiz_dir, name))
                    quizzes.append({"file": name, "title": title, "count": len(questions)})
                except QuizFileError as exc:
                    quizzes.append({"file": name, "error": str(exc)})
        return {"ok": True, "quizzes": quizzes, "folder": self._quiz_dir}

    def load_quiz_file(self, file: str) -> dict:
        """Load a saved quiz into the room (PUT_QUIZ, lobby only)."""
        def put():
            title, questions = load_quiz(self._quiz_path(file))
            return self._session.host_command("PUT_QUIZ", title=title, questions=questions)
        return self._run(put)

    def save_quiz_file(self) -> dict:
        """Save the room's current quiz to the quiz folder, named after its title."""
        quiz = self._session.state.get("quiz") if self._session and self._session.state else None
        if not quiz:
            return failed("Load or create a quiz first.", "NO_QUIZ")
        stem = re.sub(r"[^a-z0-9]+", "-", quiz["title"].lower()).strip("-") or "quiz"
        os.makedirs(self._quiz_dir, exist_ok=True)
        path = os.path.join(self._quiz_dir, stem + ".json")
        save_quiz(path, quiz["title"], quiz["questions"])
        return {"ok": True, "file": os.path.basename(path)}

    def duplicate_quiz_file(self, file: str) -> dict:
        try:
            title, questions = load_quiz(self._quiz_path(file))
            path = self._free_path(os.path.basename(file)[:-len(".json")] + " copy")
            save_quiz(path, (title + " (copy)")[:MAX_TITLE], questions)
        except (QuizFileError, OSError) as exc:
            return failed(f"{exc}.", "FILE_ERROR")
        return {"ok": True, "file": os.path.basename(path)}

    def delete_quiz_file(self, file: str) -> dict:
        try:
            os.remove(self._quiz_path(file))
        except (QuizFileError, OSError) as exc:
            return failed(f"{exc}.", "FILE_ERROR")
        return {"ok": True}

    # ------------------------------------------------------------------
    # Player
    # ------------------------------------------------------------------

    def player_join(self, server: str, pin: str, name: str) -> dict:
        """JOIN_ROOM with the typed server address, PIN and name.

        Checks the PIN's form and the address first, then connects (reusing a
        connection left open by a refused join) and joins. On success the room
        and reconnect token are saved for rejoining; on failure the result
        names the field the error belongs to (server, pin or name).
        """
        server, pin, name = server.strip(), re.sub(r"\s", "", pin), name.strip()
        if not re.fullmatch(r"\d{6}", pin):
            return failed("The PIN has 6 digits. It is on the big screen.", "INVALID_PIN", "pin")
        problem = self._check_server(server)
        if problem:
            return problem
        session = self._session
        if session is None or not session.connected or session.identity or self._server != server:
            problem = self._connect(server)        # an unattached connection is reused after a refused join
            if problem:
                return problem
        result = self._run(lambda: self._session.join(pin, name), field=None)
        if not result["ok"]:
            result["field"] = JOIN_FIELDS.get(result["code"])
            return result
        self._name = name
        self._profile.remember(self._key(), "PLAYER", self._session.identity, name)
        self._start_udp()
        return result

    def player_rejoin(self, server: str) -> dict:
        """Come back to the saved room with the saved reconnect token (RESUME_SESSION)."""
        server = server.strip()
        problem = self._check_server(server)
        if problem:
            return problem
        saved = self._profile.saved(f"{server}:{self._port}", "PLAYER")
        if not saved:
            return failed("There is no saved room for this server.", "NO_SAVED_ROOM")
        problem = self._connect(server)
        if problem:
            return problem
        result = self._run(lambda: self._session.resume(saved["room_id"], saved["reconnect_token"]))
        if result["ok"]:
            self._name = saved["username"]
            self._start_udp()
        else:
            self._profile.forget(self._key(), "PLAYER")
        return result

    def answer(self, choice_id: str) -> dict:
        """SUBMIT_ANSWER for the question in the latest STATE. The server takes the time itself."""
        return self._run(lambda: self._session.submit_answer(choice_id))

    def leave(self) -> dict:
        """LEAVE_ROOM: leave for good (the score stays on the board)."""
        self._session.auto_reconnect = False
        result = self._run(lambda: self._session.request("LEAVE_ROOM", {}))
        self._profile.forget(self._key(), "PLAYER")
        self._close_session()
        return result

    def reset(self) -> dict:
        """Back to the join screen after the quiz ended or the player was removed."""
        if self._session is not None:
            self._profile.forget(self._key(), "PLAYER")
        self._close_session()
        return {"ok": True}

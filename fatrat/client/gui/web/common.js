/* What the host page and the player page share.

   How the page talks to Python (fatrat/client/gui/bridge.py), inside one process:
     page -> Python   call('method', ...args) runs Bridge.method and returns a Promise
                      of its answer, {ok: true, ...} or {ok: false, code, text, field}.
     Python -> page   for every event of core.py, Python runs fatrat.receive(kind, payload):
                      'state'       a new STATE from the server   {state, me, server}
                      'live'        a LIVE_STATUS from UDP         {remaining_ms, answered_count, eligible_count}
                      'connection'  connected / lost / reconnecting / resumed   {status, attempt}
                      'notice'      REMOVED, SESSION_REPLACED or REVOKED
   No HTTP and no WebSocket: pywebview passes these calls directly.

   How the screen is drawn: each app has a render() that builds the HTML of the
   current screen from the latest STATE. paint() only touches the page when the
   HTML really changed, so animations do not restart and nothing flickers.
   The countdown is the only thing that changes on its own; it is redrawn four
   times a second from Bridge.clock(), which reads core.py's countdown_ms(). */

const fatrat = {
  app: null,
  receive(kind, payload) {
    if (this.app) this.app.onEvent(kind, payload);
  },
};

function call(method, ...args) {
  return window.pywebview.api[method](...args).catch((err) => ({ ok: false, code: 'ERROR', text: String(err) }));
}

/* Escape text before putting it into HTML. Names and questions come from other people
   over the network; without this a player called "<img onerror=...>" could run code here. */
function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Put html into the element with this id, only if it changed. */
function paint(id, html) {
  const el = document.getElementById(id);
  if (el && el._html !== html) {
    el.innerHTML = html;
    el._html = html;
  }
}

function secondsLeft(ms) { return Math.max(0, Math.ceil(ms / 1000)); }
function formatPin(pin) { return pin ? `${pin.slice(0, 3)} ${pin.slice(3)}` : ''; }
function points(n) { return Number(n || 0).toLocaleString('en-US'); }

/* The server's leaderboard groups equal scores in one row (one rank, several players).
   For display, one line per player with the shared rank: 1, 2, 2, 3. */
function flatBoard(rows) {
  const out = [];
  for (const row of rows || []) {
    for (const p of row.players) {
      out.push({ rank: row.rank, score: row.score, id: p.player_id, name: p.username, participation: p.participation });
    }
  }
  return out;
}

const DOTS = '<span class="fr-d">•</span><span class="fr-d fr-d2">•</span><span class="fr-d fr-d3">•</span>';

/* Small line icons from the designs. */
const ICON = {
  pause: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  arrow: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  arrowBig: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  edit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  players: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.9.6 3.1 2.4 3.5 5.4"/></svg>',
  list: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="#24160A" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>',
  lock: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#FFD23F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  lockSmall: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  cross: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trophy: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/></svg>',
};

/* Why a question closed, with the design's icons. */
const CLOSE_REASON = {
  ALL_ANSWERED: { text: 'Everyone answered', icon: 'M17 20c0-3-2.2-5-5-5s-5 2-5 5M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M20 9l-3 3-1.5-1.5' },
  TIMEOUT: { text: 'Time is up', icon: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 9v4l2.5 2M9 2h6' },
  HOST_CLOSED: { text: 'Closed by the host', icon: 'M6 6l12 12M18 6L6 18' },
};

function fieldError(errors, name) {
  return errors && errors[name] ? `<div class="field-error" role="alert">${esc(errors[name])}</div>` : '';
}

/* Start an app object: {start(), onEvent(kind, payload), act(name, element), input(element), clockWanted(), tick(clock)}.
   One click listener for the whole page: every button carries data-act="name". */
function startApp(app) {
  fatrat.app = app;
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) app.act(el.dataset.act, el);
  });
  document.addEventListener('input', (e) => { if (app.input) app.input(e.target); });
  document.addEventListener('change', (e) => { if (app.input) app.input(e.target); });
  document.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('[data-enter]');
    if (e.key === 'Enter' && el && el.tagName !== 'TEXTAREA') { e.preventDefault(); app.act(el.dataset.enter, el); }
  });
  let started = false, asking = false;
  const begin = () => {
    if (started || !(window.pywebview && window.pywebview.api)) return;
    started = true;
    app.start();
    setInterval(() => {                      // the countdown: ask core.py four times a second
      if (asking || !app.clockWanted()) return;
      asking = true;
      call('clock').then((c) => { asking = false; app.tick(c); });
    }, 250);
  };
  window.addEventListener('pywebviewready', begin);
  begin();
}

/* Fat-Rat player page. Players never see the question or answer texts: the STATE a
   player receives does not contain them (the server filters it), so the page shows
   only the cheese symbols and reads the question from the big screen.

   Screens: join -> lobby -> answer pad -> answer locked in / time's up -> own result
            -> ... -> final rank. Also: paused, removed, opened elsewhere, cannot rejoin.

   Regions: #screen (redrawn from STATE), #pclock (the countdown, 4 times a second),
   #extra (connection banner and toasts). */

const P = {
  s: null, me: null, server: '',
  conn: 'connected', attempt: 0,
  clock: { ms: 0, stale: false },
  ui: {
    defaults: {}, saved: null, errors: {}, joining: false,
    picked: null, pickedAttempt: null,   // the answer the server accepted, until a STATE confirms it
    sending: null, answerError: null,
    notice: null, toast: null, confirmLeave: false, mode: null,
  },
};

/* The answer this player gave to the current attempt, or null. */
function chosenId() {
  const q = P.s && P.s.current_question;
  if (!q) return null;
  return P.s.self.submitted_choice_id || (P.ui.pickedAttempt === q.attempt_id ? P.ui.picked : null);
}

/* What the main area shows. Recomputed every clock tick; the screen is redrawn only when it changes. */
function modeFor(s) {
  if (P.ui.notice) return 'notice';
  if (!s) return 'join';
  if (s.phase !== 'OPEN') return s.phase;
  const late = secondsLeft(P.clock.ms) <= 0;
  if (chosenId()) return late ? 'locked-late' : 'locked';
  return late ? 'missed' : 'choosing';
}

const playerApp = {
  start() { hello(); },

  onEvent(kind, p) {
    if (kind === 'state') {
      const q = p.state.current_question;
      if (!q || q.attempt_id !== P.ui.pickedAttempt) { P.ui.picked = null; }
      if (P.s && P.s.current_question && q && P.s.current_question.attempt_id !== q.attempt_id) P.ui.answerError = null;
      P.s = p.state; P.me = p.me; P.server = p.server;
      P.clock = { ms: p.state.remaining_ms, stale: P.clock.stale };
      P.ui.errors = {};
    } else if (kind === 'connection') {
      P.conn = p.status; P.attempt = p.attempt;
      if (p.status === 'resumed') showToast('Reconnected. Your place and score were kept.');
    } else if (kind === 'notice') {
      P.ui.notice = p;
    } else {
      return;                              // 'live': the countdown is read through Bridge.clock
    }
    render();
  },

  clockWanted() { return !!(P.s && (P.s.phase === 'OPEN' || P.s.phase === 'PAUSED')); },
  tick(c) {
    if (!c || typeof c.ms !== 'number') return;
    P.clock = c;
    paint('pclock', clockHtml());
    if (modeFor(P.s) !== P.ui.mode) render();
  },

  act(name, el) {
    switch (name) {
      case 'join': return join();
      case 'rejoin': return rejoin();
      case 'pick': return pick(el.dataset.id);
      case 'leave-ask': P.ui.confirmLeave = true; return render();
      case 'leave-no': P.ui.confirmLeave = false; return render();
      case 'leave-yes': return call('leave').then(backToStart);
      case 'done': return call('reset').then(backToStart);
    }
  },
};

/* Number keys 1-8 answer too. */
document.addEventListener('keydown', (e) => {
  if (P.ui.mode !== 'choosing' || e.target.tagName === 'INPUT') return;
  const n = Number(e.key), q = P.s.current_question;
  const choice = q.choices.find((c) => c.symbol_index + 1 === n);
  if (choice) pick(choice.choice_id);
});

function hello() {
  call('hello').then((h) => {
    P.ui.defaults = { server: h.server, pin: '', name: h.name };
    P.ui.saved = h.saved;
    render();
  });
}

function backToStart() {
  P.s = null; P.me = null; P.ui.notice = null; P.ui.confirmLeave = false; P.ui.errors = {};
  hello();
}

async function join() {
  const d = P.ui.defaults = {
    server: document.getElementById('f-server').value, pin: document.getElementById('f-pin').value,
    name: document.getElementById('f-name').value,
  };
  P.ui.errors = {}; P.ui.joining = true; render();
  const r = await call('player_join', d.server, d.pin, d.name);
  P.ui.joining = false;
  if (!r.ok) P.ui.errors = { [r.field || 'form']: r.text }; else P.ui.saved = null;
  render();
}

async function rejoin() {
  const server = document.getElementById('f-server').value;
  P.ui.joining = true; render();
  const r = await call('player_rejoin', server);
  P.ui.joining = false; P.ui.saved = null;
  if (!r.ok) P.ui.errors = { form: `Could not rejoin: ${r.text} Join with the PIN instead.` };
  render();
}

/* Send the answer. The server records the time itself; the page sends only which cheese. */
async function pick(id) {
  if (P.ui.sending || chosenId()) return;
  const q = P.s.current_question;
  P.ui.sending = id; P.ui.answerError = null; render();
  const r = await call('answer', id);
  P.ui.sending = null;
  if (r.ok) { P.ui.picked = id; P.ui.pickedAttempt = q.attempt_id; }
  else if (r.code === 'ALREADY_ANSWERED' && r.data) { P.ui.picked = r.data.choice_id; P.ui.pickedAttempt = q.attempt_id; }
  else P.ui.answerError = r.text;
  render();
}

function showToast(text) {
  P.ui.toast = text;
  clearTimeout(P.toastTimer);
  P.toastTimer = setTimeout(() => { P.ui.toast = null; render(); }, 4000);
}

/* ------------------------------------------------------------------ drawing */

function render() {
  P.ui.mode = modeFor(P.s);
  paint('screen', screenHtml(P.ui.mode));
  paint('pclock', clockHtml());
  const lost = P.s && (P.conn === 'lost' || P.conn === 'reconnecting');
  paint('extra', (lost ? `<div class="banner" role="status">Connection lost. Reconnecting… attempt ${Math.max(1, P.attempt)}</div>` : '') +
    (P.ui.toast ? `<div class="toast" role="status">${esc(P.ui.toast)}</div>` : ''));
}

function screenHtml(mode) {
  if (mode === 'notice') return noticeScreen(P.ui.notice);
  if (mode === 'join') return joinScreen();
  const s = P.s;
  let body;
  if (mode === 'LOBBY') body = lobbyBody(s);
  else if (mode === 'choosing') body = padBody(s);
  else if (mode === 'locked' || mode === 'locked-late') body = lockedBody(s, mode === 'locked-late');
  else if (mode === 'missed') body = missedBody();
  else if (mode === 'PAUSED') body = pausedBody(s);
  else if (mode === 'RESULTS') body = resultBody(s);
  else body = finalBody(s);
  return `<div class="pscreen">${header(s)}<main class="pmain">${body}</main></div>`;
}

function myRow(s) {
  const board = flatBoard(s.leaderboard);
  return { board, mine: board.find((p) => p.id === P.me.actor_id), top: board.length ? board[0].score : 0 };
}

function header(s) {
  const { mine, top } = myRow(s);
  const score = s.self.total_score;
  const label = s.phase === 'LOBBY' ? 'Lobby' : (s.phase === 'FINISHED' ? 'Final' : `Question ${s.question_index + 1} of ${s.question_count}`);
  return `<header class="phead">
    <div class="pq">${label}</div>
    <div id="pclock"></div>
    <div class="pme">${ratSvg(fatFor(score, top), 58)}
      <div style="line-height:1.1;min-width:0"><div class="pme-name">${esc(s.self.username)}</div>
        <div class="pme-score">${points(score)} pts${mine && s.phase !== 'LOBBY' ? ` · #${mine.rank}` : ''}</div></div></div>
  </header>`;
}

function clockHtml() {
  const s = P.s;
  if (!s || !(s.phase === 'OPEN' || s.phase === 'PAUSED') || !s.current_question) return '';
  const ms = P.clock.ms, rem = secondsLeft(ms), q = s.current_question;
  const est = P.clock.stale && s.phase === 'OPEN';
  const offset = (94.25 * (1 - Math.min(1, ms / q.time_limit_ms))).toFixed(1);
  return `<div class="pclock" style="background:${rem <= 5 ? '#FF6B6B' : '#FFD23F'}" aria-label="${rem} seconds left">
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="15" fill="none" stroke="#24160A" stroke-opacity="0.2" stroke-width="6"/>
      <circle cx="20" cy="20" r="15" fill="none" stroke="#24160A" stroke-width="6" stroke-dasharray="94.25" stroke-dashoffset="${offset}" transform="rotate(-90 20 20)"/>
    </svg>
    <div class="pclock-num">${rem <= 0 ? '0' : (est ? '≈ ' : '') + rem}</div></div>`;
}

/* -- join -- */
function joinScreen() {
  const d = P.ui.defaults, e = P.ui.errors, saved = P.ui.saved;
  return `<div class="welcome"><div class="form-card fr-pop">
    <div class="brand"><div class="fr-bob" style="width:96px;display:flex">${ratSvg(0.35, 96)}</div><div class="logo">FAT<span>·</span>RAT</div></div>
    <h1>Join a game</h1>
    <p class="lead">The big screen shows the server address and the PIN.</p>
    ${saved ? `<div class="note"><span>Rejoin room <b>${formatPin(saved.pin)}</b> as <b>${esc(saved.username)}</b>?</span>
      <button type="button" class="btn-s yellow" data-act="rejoin" ${P.ui.joining ? 'disabled' : ''}>Rejoin</button></div>` : ''}
    <label class="field"><span>Server address</span>
      <input id="f-server" value="${esc(d.server)}" placeholder="192.168.1.35" data-enter="join" autocomplete="off" spellcheck="false"></label>
    ${fieldError(e, 'server')}
    <label class="field"><span>PIN</span>
      <input id="f-pin" class="pin" value="${esc(d.pin)}" inputmode="numeric" maxlength="7" placeholder="000 000" data-enter="join" autocomplete="off"></label>
    ${fieldError(e, 'pin')}
    <label class="field"><span>Your name</span>
      <input id="f-name" value="${esc(d.name)}" maxlength="32" data-enter="join" autocomplete="off"></label>
    ${fieldError(e, 'name')}${fieldError(e, 'form')}
    <button type="button" class="btn-big fr-btn" data-act="join" ${P.ui.joining ? 'disabled' : ''}>${P.ui.joining ? 'Joining…' : 'Join'}</button>
  </div></div>`;
}

/* -- lobby -- */
function lobbyBody(s) {
  const leave = P.ui.confirmLeave
    ? `<div class="note"><span>Leave for good? You cannot come back under this name.</span>
        <span class="btn-row"><button type="button" class="btn-s" data-act="leave-no">Stay</button>
        <button type="button" class="btn-s red" data-act="leave-yes">Leave</button></span></div>`
    : '<button type="button" class="leave-link" data-act="leave-ask">Leave room</button>';
  return `<div class="center fr-pop">
    <div class="fr-wig" style="width:220px">${ratSvg(0.35, 220)}</div>
    <h1 class="big-title tight">You're in!</h1>
    <div class="answer-line">${esc(s.self.username)}</div>
    <div class="big-sub">Waiting for the host to start ${DOTS}</div>
    <div class="small-note">Room PIN ${formatPin(P.me.pin)} · watch the big screen</div>
    ${leave}</div>`;
}

/* -- answer pad (design: Player-AnswerPad.dc.html) -- */
function padBody(s) {
  const q = s.current_question, k = q.choices.length;
  const cols = { 2: 2, 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4 }[k];
  const iconSize = k <= 2 ? 170 : (k <= 4 ? 120 : (k <= 6 ? 96 : 78));
  const labelFont = k <= 4 ? '34px' : '26px';
  const buttons = q.choices.map((c) => {
    const ch = CHEESES[c.symbol_index];
    return `<button type="button" class="cbtn fr-cb" data-act="pick" data-id="${esc(c.choice_id)}" aria-label="Answer ${ch.n}, ${ch.name}"
      style="background:${ch.color}" ${P.ui.sending ? 'disabled' : ''}>
      <span class="cbtn-icon">${cheeseSvg(ch.n, iconSize)}</span>
      <span class="cbtn-label" style="font-size:${labelFont}">${ch.name}</span></button>`;
  }).join('');
  const hint = P.ui.answerError ? `<div class="field-error" role="alert" style="text-align:center">${esc(P.ui.answerError)}</div>`
    : `<p class="hint">${P.ui.sending ? 'Sending your answer…' : 'Read the question on the big screen, then tap your cheese.'}</p>`;
  return `${hint}<div class="pad" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))">${buttons}</div>`;
}

function lockedBody(s, late) {
  const q = s.current_question, id = chosenId();
  const c = q.choices.find((x) => x.choice_id === id) || q.choices[0], ch = CHEESES[c.symbol_index];
  return `<div class="center fr-pop">
    <div class="picked" style="background:${ch.color}">
      <span class="picked-icon">${cheeseSvg(ch.n, 170)}</span>
      <div style="text-align:left"><div class="picked-kicker">You picked</div><div class="picked-name">${ch.n} · ${ch.name}</div></div>
      <div class="lock-badge">${ICON.lock}</div>
    </div>
    <h1 class="big-title">Answer locked in</h1>
    <div class="big-sub">${late ? 'Time is up. Waiting for results' : 'Waiting for the others'} ${DOTS}</div>
    <div class="small-note">Your first answer is final. Points show when the question closes.</div></div>`;
}

function missedBody() {
  return `<div class="center fr-pop" style="gap:16px">
    <div class="fr-wig" style="width:220px">${ratSvg(0.35, 220)}</div>
    <h1 class="big-title tight">Time's up</h1>
    <div class="big-sub">No answer this round. Waiting for results ${DOTS}</div></div>`;
}

function pausedBody(s) {
  const answered = !!chosenId();
  const view = {
    MANUAL: ['The host paused the quiz', answered ? 'Your answer is kept.' : 'You can still answer when it continues.'],
    EDITING: ['The host is editing this question', 'If it changes, it starts again with full time and everyone answers again.'],
    HOST_DISCONNECTED: ['The host lost connection', 'Please wait. Nobody loses their place.'],
  }[s.pause_reason];
  return `<div class="center fr-pop" style="gap:16px">
    <div class="fr-wig" style="width:220px">${ratSvg(0.35, 220)}</div>
    <h1 class="big-title tight">${view[0]}</h1>
    <div class="big-sub">${view[1]}</div></div>`;
}

/* -- own result after a question -- */
function resultBody(s) {
  const r = s.last_result, own = r.own_result, q = s.current_question;
  const { board, mine, top } = myRow(s);
  const right = q.choices.find((c) => c.choice_id === r.correct_choice_id), rc = CHEESES[right.symbol_index];
  const picked = own.choice_id ? q.choices.find((c) => c.choice_id === own.choice_id) : null;
  const pc = picked ? CHEESES[picked.symbol_index] : null;
  const verdict = own.correct ? `<div class="verdict" style="background:#1F7A3A">${ICON.check}Correct!</div>`
    : (picked ? `<div class="verdict" style="background:#C62828">${ICON.cross}Wrong</div>`
      : '<div class="verdict" style="background:#4A3520">No answer</div>');
  const last = s.question_index + 1 >= s.question_count;
  return `<div class="center fr-pop" style="gap:14px">
    ${verdict}
    <div class="${own.points > 0 ? 'fr-nom' : ''}" style="width:200px">${ratSvg(fatFor(own.total_score, top), 200, mine && mine.rank === 1)}</div>
    <div class="gained">+${points(own.points)}</div>
    <div class="total-line">Total ${points(own.total_score)}${mine ? ` · #${mine.rank} of ${board.length}` : ''}</div>
    <div class="lines">
      <div class="answer-line">Correct answer <span class="icon-box">${cheeseSvg(rc.n, 44)}</span>${rc.n} · ${rc.name}</div>
      ${pc && !own.correct ? `<div class="answer-line">You picked <span class="icon-box">${cheeseSvg(pc.n, 44)}</span>${pc.n} · ${pc.name}</div>` : ''}
    </div>
    <div class="small-note">${last ? 'That was the last question. The final ranking is next.' : 'The next question is coming. Watch the big screen.'}</div></div>`;
}

/* -- final rank -- */
function finalBody(s) {
  const { board, mine, top } = myRow(s);
  const rank = mine ? mine.rank : null;
  const line = rank === 1 ? 'Fattest rat in the room!' : (rank && rank <= 3 ? 'On the podium!' : 'Thanks for playing!');
  return `<div class="center fr-pop" style="gap:14px">
    <div class="${rank === 1 ? 'fr-bob' : 'fr-wig'}" style="width:260px">${ratSvg(fatFor(s.self.total_score, top), 260, rank === 1)}</div>
    <div class="final-rank">${rank ? `#${rank}` : ''}</div>
    <h1 class="big-title tight" style="font-size:52px">${line}</h1>
    <div class="total-line">${points(s.self.total_score)} points · ${board.length} player${board.length === 1 ? '' : 's'}</div>
    ${s.finish_reason === 'HOST_CLOSED' ? '<div class="small-note">The host ended the quiz early.</div>' : ''}
    <button type="button" class="btn-big fr-btn" data-act="done">Done</button></div>`;
}

function noticeScreen(n) {
  const view = {
    REMOVED: ['You were removed', n.message || 'The host removed you from this quiz.'],
    SESSION_REPLACED: ['Opened on another device', 'Your place continues in the other window, so this one stopped.'],
    REVOKED: ['Cannot rejoin', n.message || 'This room no longer accepts this player.'],
  }[n.type] || ['Disconnected', ''];
  return `<div class="welcome"><div class="overlay-card fr-pop">
    <div class="fr-wig" style="width:180px">${ratSvg(0.35, 180)}</div>
    <h2>${view[0]}</h2><p>${esc(view[1])}</p>
    <button type="button" class="btn-big fr-btn" data-act="done">Back to start</button></div></div>`;
}

startApp(playerApp);

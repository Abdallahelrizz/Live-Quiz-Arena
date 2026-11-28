/* Fat-Rat host page. The host window is also the projector, so it shows the question
   and answer texts (players see only the cheese symbols).

   Everything on screen comes from the latest STATE the server sent (H.s). The page
   never decides anything about the game: a button sends a host command through
   Python (call('command', ...)), the server answers, and the new STATE redraws the
   screen. The answered count comes from UDP LIVE_STATUS; the countdown from
   core.py's estimate (Bridge.clock).

   Screens: connect -> lobby -> question (open or paused) -> results -> ... -> final.
   Panels over them: players, questions, quiz library, and the question editor.

   Three regions of the page are drawn separately:
     #screen  the current screen, redrawn from STATE
     #rail    the countdown and answered count inside the question screen, 4 times a second
     #modal   the open panel; the question editor is drawn only when the host acts on it,
              never by a STATE, so typing is never interrupted by a player joining. */

const H = {
  s: null,             // latest STATE data (host view: includes texts, quiz, participants)
  me: null,            // {room_id, pin, actor_id, role}
  server: '',          // "ip:port" of the server
  conn: 'connected',   // connected | lost | reconnecting | resumed
  attempt: 0,          // reconnect attempt number
  live: null,          // latest {answered_count, eligible_count} for the current attempt
  liveAttempt: null,
  clock: { ms: 0, stale: false },
  before: null,        // {attempt, scores} taken while a question is open, to show "+points" in results
  ui: {
    defaults: {}, connectErrors: {}, connecting: false,
    error: null,       // {where, text}: shown in a bubble above the button that caused it
    confirmEnd: false,
    modal: null,       // 'players' | 'questions' | 'library' | null
    form: null,        // the question editor (see openForm)
    panelMsg: null, removeAsk: null, delAsk: null, libDelAsk: null, library: null, notice: null,
  },
};

const activePlayers = (s) => s.participants.filter((p) => p.participation === 'ACTIVE');
const isLive = (s) => s.phase === 'OPEN' || s.phase === 'PAUSED';
const firstEditable = (s) => (s.phase === 'LOBBY' || s.phase === 'FINISHED' || s.question_index == null) ? 0 : s.question_index + 1;
const quizQuestions = (s) => (s.quiz ? s.quiz.questions : []);
const ipOf = (server) => (server.endsWith(':43000') ? server.slice(0, -6) : server);

/* ------------------------------------------------------------------ events */

const hostApp = {
  start() {
    call('hello').then((h) => { H.ui.defaults = { server: h.server, name: h.name || 'Host' }; render(); });
  },

  onEvent(kind, p) {
    if (kind === 'state') {
      const s = p.state, q = s.current_question;
      H.s = s; H.me = p.me; H.server = p.server;
      if (q && q.attempt_id !== H.liveAttempt) { H.live = s.live; H.liveAttempt = q.attempt_id; }
      else if (s.live) H.live = s.live;
      if (q && isLive(s) && (!H.before || H.before.attempt !== q.attempt_id)) {
        const scores = {};
        for (const pl of s.participants) scores[pl.player_id] = pl.total_score;
        H.before = { attempt: q.attempt_id, scores };          // totals before this question is scored
      }
      H.clock = { ms: s.remaining_ms, stale: H.clock.stale };
      const editing = s.phase === 'PAUSED' && s.pause_reason === 'EDITING';
      const formIsCurrent = H.ui.form && H.ui.form.mode === 'current';
      if (editing && !formIsCurrent) openForm('current', quizQuestions(s)[s.question_index], s.question_index);
      if (!editing && formIsCurrent) H.ui.form = null;      // saved or cancelled
      if (s.phase !== 'LOBBY' && H.ui.modal === 'library') H.ui.modal = null;
    } else if (kind === 'live') {
      H.live = p;
      if (H.s && H.s.phase === 'PAUSED') render();   // the pause card shows the answered count too
      else paintRail();
      return;
    } else if (kind === 'connection') {
      H.conn = p.status; H.attempt = p.attempt;
    } else if (kind === 'notice') {
      H.ui.notice = p;
    }
    render();
  },

  clockWanted() { return !!(H.s && isLive(H.s)); },
  tick(c) { if (c && typeof c.ms === 'number') { H.clock = c; paintRail(); } },

  input(el) {
    const f = H.ui.form, field = el.dataset.field;
    if (!f || !field) return;
    if (field === 'title' || field === 'text' || field === 'seconds') f[field] = el.value;
    else if (field === 'choice') f.choices[Number(el.dataset.i)].text = el.value;
    else if (field === 'correct') f.correct = Number(el.dataset.i);
  },

  act(name, el) {
    const s = H.s, i = Number(el.dataset.i);
    switch (name) {
      case 'connect': return connect();
      case 'start': return cmd('START_QUIZ', {}, 'start');
      case 'pause': return cmd('PAUSE_QUIZ', {}, 'pause');
      case 'resume': return cmd('RESUME_QUIZ', {}, 'resume');
      case 'close': return cmd('CLOSE_QUESTION', {}, 'close');
      case 'next': return cmd('NEXT_QUESTION', {}, 'next');
      case 'edit': return cmd('EDIT_BEGIN', { question_id: s.current_question.question_id }, 'edit');
      case 'edit-open': return openForm('current', quizQuestions(s)[s.question_index], s.question_index, true);
      case 'edit-cancel': H.ui.form = null; return cmd('EDIT_CANCEL', {}, 'edit-cancel');
      case 'end-ask': H.ui.confirmEnd = !H.ui.confirmEnd; return render();
      case 'end-keep': H.ui.confirmEnd = false; return render();
      case 'end-confirm': H.ui.confirmEnd = false; return cmd('CLOSE_ROOM', {}, 'end');
      case 'new-room': return call('new_room').then((r) => { if (!r.ok) showError('new-room', r.text); });
      case 'quit': return call('quit');
      case 'open': return openPanel(el.dataset.panel);
      case 'modal-close': H.ui.modal = null; H.ui.panelMsg = null; return render();
      // players panel
      case 'remove-ask': H.ui.removeAsk = el.dataset.id; return render();
      case 'remove-no': H.ui.removeAsk = null; return render();
      case 'remove-yes': H.ui.removeAsk = null; return panelCmd('REMOVE_PLAYER', { player_id: el.dataset.id });
      // questions panel
      case 'q-edit': return openForm('edit', quizQuestions(s)[i], i);
      case 'q-add': return openForm('add', null, quizQuestions(s).length);
      case 'q-up': return move(i, i - 1);
      case 'q-down': return move(i, i + 1);
      case 'q-del-ask': H.ui.delAsk = i; return render();
      case 'q-del-no': H.ui.delAsk = null; return render();
      case 'q-del-yes': H.ui.delAsk = null; return panelCmd('DELETE_QUESTION', { question_id: quizQuestions(s)[i].question_id });
      case 'q-save-file': return call('save_quiz_file').then((r) => panelResult(r, r.ok && `Saved as ${r.file} in the quiz folder.`));
      // quiz library
      case 'lib-load': return call('load_quiz_file', el.dataset.file).then((r) => {
        if (r.ok) { H.ui.modal = null; render(); } else panelResult(r);
      });
      case 'lib-dup': return call('duplicate_quiz_file', el.dataset.file).then((r) => { panelResult(r, r.ok && `Copied as ${r.file}.`); loadLibrary(); });
      case 'lib-del-ask': H.ui.libDelAsk = el.dataset.file; return render();
      case 'lib-del-no': H.ui.libDelAsk = null; return render();
      case 'lib-del-yes': H.ui.libDelAsk = null;
        return call('delete_quiz_file', el.dataset.file).then((r) => { panelResult(r, r.ok && 'Deleted.'); loadLibrary(); });
      case 'lib-new': return openForm('new', null, 0);
      // question editor
      case 'form-add': H.ui.form.choices.push({ text: '', id: null }); return paintForm();
      case 'form-remove': {
        const f = H.ui.form;
        f.choices.splice(i, 1);
        if (f.correct === i) f.correct = 0; else if (f.correct > i) f.correct -= 1;
        return paintForm();
      }
      case 'form-cancel':
        if (H.ui.form.mode === 'current') { H.ui.form = null; return cmd('EDIT_CANCEL', {}, 'edit-cancel'); }
        H.ui.form = null; return render();
      case 'form-save': return saveForm();
    }
  },
};

/* ------------------------------------------------------------------ actions */

async function connect() {
  const server = document.getElementById('f-server').value, name = document.getElementById('f-name').value;
  H.ui.defaults = { server, name };
  H.ui.connectErrors = {}; H.ui.connecting = true; render();
  const r = await call('host_connect', server, name);
  H.ui.connecting = false;
  if (!r.ok) H.ui.connectErrors = { [r.field || 'form']: r.text };
  render();
}

/* Send a host command. On a refusal the reason appears next to the button (where). */
async function cmd(type, data, where) {
  H.ui.error = null;
  const r = await call('command', type, data);
  if (!r.ok) showError(where, r.text); else render();
  return r;
}

function showError(where, text) {
  H.ui.error = { where, text };
  render();
  clearTimeout(H.errorTimer);
  H.errorTimer = setTimeout(() => { H.ui.error = null; render(); }, 6000);
}

async function panelCmd(type, data) {
  const r = await call('command', type, data);
  panelResult(r);
}

function panelResult(r, okText) {
  H.ui.panelMsg = r.ok ? (okText ? { text: okText } : null) : { bad: true, text: r.text };
  render();
}

function move(from, to) {
  const s = H.s, start = firstEditable(s), ids = quizQuestions(s).slice(start).map((q) => q.question_id);
  const [id] = ids.splice(from - start, 1);
  ids.splice(to - start, 0, id);
  return panelCmd('REORDER_QUESTIONS', { question_ids: ids });
}

function openPanel(name) {
  H.ui.modal = name; H.ui.panelMsg = null; H.ui.removeAsk = H.ui.delAsk = H.ui.libDelAsk = null;
  if (name === 'library') { H.ui.library = null; loadLibrary(); }
  render();
}

function loadLibrary() {
  call('list_quizzes').then((r) => { H.ui.library = r; render(); });
}

/* The question editor. mode: 'current' (the question on screen, EDIT_COMMIT),
   'edit' (a later question), 'add' (a new question at the end), 'new' (a new quiz). */
function openForm(mode, q, index, redraw) {
  H.ui.form = {
    mode, number: index + 1, title: '', errors: {}, serverError: null, saving: false,
    text: q ? q.text : '',
    choices: q ? q.choices.map((c) => ({ text: c.text, id: c.choice_id })) : [1, 2, 3, 4].map(() => ({ text: '', id: null })),
    correct: q ? q.choices.findIndex((c) => c.choice_id === q.correct_choice_id) : 0,
    seconds: q ? String(q.time_limit_ms / 1000) : '20',
    question_id: q ? q.question_id : null,
  };
  H.ui.form.drawn = false;
  if (redraw !== false) render();
}

function checkForm(f) {
  const e = {};
  if (f.mode === 'new' && !f.title.trim()) e.title = 'Give the quiz a title.';
  if (!f.text.trim()) e.text = 'Write the question.';
  if (f.choices.length < 2) e.choices = 'A question needs at least 2 choices.';
  else if (f.choices.some((c) => !c.text.trim())) e.choices = 'Every choice needs some text, or remove it.';
  const sec = Number(f.seconds);
  if (!Number.isFinite(sec) || sec < 1 || sec > 300) e.seconds = 'The time is 1 to 300 seconds.';
  return e;
}

async function saveForm() {
  const f = H.ui.form;
  f.errors = checkForm(f); f.serverError = null;
  if (Object.keys(f.errors).length) return paintForm();
  f.saving = true; paintForm();
  const r = await call('save_question', f.mode, {
    title: f.title, text: f.text, choices: f.choices.map((c) => c.text), correct: f.correct, seconds: f.seconds,
    question_id: f.question_id, choice_ids: f.choices.map((c) => c.id),
  });
  if (H.ui.form !== f) return;                 // already closed by the STATE that followed
  f.saving = false;
  if (r.ok) { H.ui.form = null; if (f.mode === 'new') H.ui.modal = null; render(); }
  else { f.serverError = r.text; paintForm(); }
}

/* ------------------------------------------------------------------ drawing */

function render() {
  paint('screen', screenHtml());
  paintRail();
  paintModal();
}

function paintRail() {
  if (document.getElementById('rail') && H.s && H.s.current_question && isLive(H.s)) paint('rail', railHtml());
}

function paintModal() {
  const f = H.ui.form;
  if (f) { if (!f.drawn) paintForm(); return; }
  paint('modal', H.ui.modal && H.s ? panelHtml(H.ui.modal) : '');
}

function paintForm() {
  const f = H.ui.form;
  if (!f) return;
  f.drawn = true;
  paint('modal', formHtml(f));
}

function screenHtml() {
  const s = H.s;
  if (H.ui.notice) return noticeScreen(H.ui.notice);
  if (!s) return connectScreen();
  let html;
  if (s.phase === 'LOBBY') html = lobbyScreen(s);
  else if (isLive(s)) html = questionScreen(s);
  else if (s.phase === 'RESULTS') html = resultsScreen(s);
  else html = finalScreen(s);
  return html;
}

function topbar(label, extra) {
  const lost = H.conn !== 'connected' && H.conn !== 'resumed';
  return `<header class="topbar">
    <div class="brand"><div class="brand-rat fr-bob">${ratSvg(0.55, 80)}</div><div class="logo">FAT<span>·</span>RAT</div></div>
    <div class="pills">
      <div class="pill-dark">${esc(label)}</div>${extra || ''}
      <div class="pill-pin">PIN <b>${formatPin(H.me && H.me.pin)}</b></div>
      <div class="conn${lost ? ' lost' : ''}"><i></i>${lost ? 'Reconnecting' : 'Connected'} · ${esc(H.server)}</div>
    </div>
  </header>`;
}

function anchored(where, button, right) {
  const e = H.ui.error;
  const bubble = e && e.where === where ? `<div class="bubble${right ? ' right' : ''}" role="alert">${esc(e.text)}</div>` : '';
  return `<div class="anchor">${bubble}${button}</div>`;
}

function playersButton(s) {
  const active = activePlayers(s), offline = active.filter((p) => !p.connected).length;
  return `<button type="button" class="btn-ghost fr-btn" data-act="open" data-panel="players">${ICON.players}Players · ${active.length}${offline ? ` <small>(${offline} offline)</small>` : ''}</button>`;
}

function questionsButton() {
  return `<button type="button" class="btn-ghost fr-btn" data-act="open" data-panel="questions">${ICON.list}Questions</button>`;
}

function endRoomButton() {
  const pop = H.ui.confirmEnd ? `<div class="popover"><b>End the room for everyone?</b><p>The open question will not be scored.</p>
      <div class="btn-row"><button type="button" class="btn-s" data-act="end-keep">Keep playing</button>
      <button type="button" class="btn-s red" data-act="end-confirm">End room</button></div></div>` : '';
  return anchored('end', `<div class="anchor">${pop}<button type="button" class="btn-end fr-btn" data-act="end-ask">End room</button></div>`, true);
}

/* -- connect -- */
function connectScreen() {
  const d = H.ui.defaults, e = H.ui.connectErrors;
  return `<div class="welcome"><div class="form-card fr-pop">
    <div class="brand"><div class="brand-rat fr-bob" style="width:96px">${ratSvg(0.55, 96)}</div><div class="logo">FAT<span>·</span>RAT</div></div>
    <h1>Host a game</h1>
    <p class="lead">Start the server first: it prints the IPv4 address to type here. This window is the big screen the room watches.</p>
    <label class="field"><span>Server address</span>
      <input id="f-server" value="${esc(d.server)}" placeholder="192.168.1.35" data-enter="connect" autocomplete="off" spellcheck="false"></label>
    ${fieldError(e, 'server')}
    <label class="field"><span>Your name</span>
      <input id="f-name" value="${esc(d.name)}" maxlength="32" data-enter="connect" autocomplete="off"></label>
    ${fieldError(e, 'name')}${fieldError(e, 'form')}
    <button type="button" class="btn-big fr-btn" data-act="connect" ${H.ui.connecting ? 'disabled' : ''}>${H.ui.connecting ? 'Connecting…' : 'Create room'}</button>
  </div></div>`;
}

/* -- lobby -- */
function lobbyScreen(s) {
  const active = activePlayers(s), connected = active.filter((p) => p.connected).length;
  const canStart = !!s.quiz && connected >= 5;
  const hint = !s.quiz ? 'Choose a quiz first' : (connected < 5 ? `5 connected players needed (${connected} now)` : 'Everyone ready?');
  const chips = active.length ? active.map((p) => `<div class="chip fr-pop${p.connected ? '' : ' off'}">${ratSvg(0.25, 40)}<span>${esc(p.username)}</span></div>`).join('')
    : '<div class="empty">Nobody yet. Players join with the PIN.</div>';
  return `<div class="screen">
    ${topbar('Lobby')}
    <main class="lobby">
      <section class="lobby-left">
        <div class="join-card">
          <div class="join-step">Open <b>Fat-Rat Player</b> and connect to <b>${esc(ipOf(H.server))}</b></div>
          <div class="big-pin">${formatPin(H.me.pin)}</div>
          <div class="join-step">Type this PIN and your name</div>
        </div>
        <div class="quiz-card">
          <div class="answered-label">Quiz</div>
          <div class="quiz-title">${s.quiz ? esc(s.quiz.title) : 'No quiz yet'}</div>
          <div class="quiz-sub">${s.quiz ? `${s.question_count} question${s.question_count === 1 ? '' : 's'}` : 'Pick a saved quiz or make a new one.'}</div>
          <div class="btn-row" style="justify-content:flex-start">
            <button type="button" class="btn-s" data-act="open" data-panel="library">Choose a quiz</button>
            ${s.quiz ? '<button type="button" class="btn-s" data-act="open" data-panel="questions">Edit questions</button>' : ''}
          </div>
        </div>
      </section>
      <section class="board">
        <div class="board-head"><h2>Players</h2><div class="board-count">${active.length} / 50 joined</div></div>
        <div class="chips">${chips}</div>
      </section>
    </main>
    <footer class="controls">
      <div class="controls-row">${playersButton(s)}${endRoomButton()}</div>
      <div class="controls-row"><span class="start-hint">${esc(hint)}</span>
        ${anchored('start', `<button type="button" class="btn-next fr-btn" data-act="start" ${canStart ? '' : 'disabled'}>Start quiz ${ICON.arrowBig}</button>`, true)}</div>
    </footer>
    ${connectionOverlay()}
  </div>`;
}

/* -- question open / paused (design: Main.dc.html) -- */
function questionScreen(s) {
  const q = s.current_question, k = q.choices.length;
  const cols = { 2: 2, 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4 }[k];
  const iconSize = k <= 4 ? 104 : (k <= 6 ? 84 : 68);
  const answerFont = k <= 4 ? 'clamp(34px, 3vw, 60px)' : (k <= 6 ? 'clamp(28px, 2.4vw, 48px)' : 'clamp(24px, 2vw, 40px)');
  const tiles = q.choices.map((c, i) => {
    const ch = CHEESES[c.symbol_index];
    return `<div class="answer fr-tile" style="background:${ch.color};animation-delay:${i * 60}ms">
      <div class="icon-box">${cheeseSvg(ch.n, iconSize)}</div>
      <div class="answer-body"><div class="answer-label">${ch.n} · ${ch.name}</div>
        <div class="answer-text" style="font-size:${answerFont}">${esc(c.text)}</div></div></div>`;
  }).join('');
  const paused = s.phase === 'PAUSED';
  return `<div class="screen">
    ${topbar(`Question ${s.question_index + 1} of ${s.question_count}`)}
    <main class="stage">
      <section class="qcol">
        <div class="qcard"><h1>${esc(q.text)}</h1></div>
        <div class="answers" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))">${tiles}</div>
      </section>
      <aside class="rail" id="rail">${railHtml()}</aside>
    </main>
    <footer class="controls">
      <div class="controls-label">Host controls</div>
      <div class="controls-row">
        ${anchored('pause', `<button type="button" class="btn-ghost fr-btn" data-act="pause" ${paused ? 'disabled' : ''}>${ICON.pause}Pause</button>`)}
        ${anchored('close', `<button type="button" class="btn-main fr-btn" data-act="close" ${s.pause_reason === 'EDITING' ? 'disabled' : ''}>${ICON.arrow}Close question</button>`)}
        ${anchored('edit', `<button type="button" class="btn-ghost fr-btn" data-act="edit" ${s.pause_reason === 'EDITING' ? 'disabled' : ''}>${ICON.edit}Edit this question</button>`)}
        ${playersButton(s)}${questionsButton()}${endRoomButton()}
      </div>
    </footer>
    ${pausedOverlay(s)}
  </div>`;
}

function railHtml() {
  const s = H.s, q = s.current_question;
  const ms = H.clock.ms, rem = secondsLeft(ms);
  const live = H.live || { answered_count: 0, eligible_count: activePlayers(s).length };
  const answered = live.answered_count, eligible = live.eligible_count;
  const allIn = eligible > 0 && answered >= eligible;
  const waiting = s.phase === 'OPEN' && (rem <= 0 || allIn);
  const est = H.clock.stale && s.phase === 'OPEN';
  const hurry = rem <= 5;
  const offset = (603.19 * (1 - Math.min(1, ms / q.time_limit_ms))).toFixed(1);
  const pct = eligible ? Math.round(answered / eligible * 100) : 0;
  const clock = waiting ? `<div class="wait">
      <div class="wait-reason">${allIn ? 'Everyone answered' : 'Time is up'}</div>
      <div class="wait-title">Waiting for results</div>
      <div class="wait-dots">${DOTS}</div></div>`
    : `<div class="ring${hurry && s.phase === 'OPEN' ? ' fr-hurry' : ''}">
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="96" fill="none" stroke="#4A3520" stroke-width="20"/>
        <circle cx="110" cy="110" r="96" fill="none" stroke="${hurry ? '#FF6B6B' : '#FFD23F'}" stroke-width="20" stroke-linecap="round"
          stroke-dasharray="603.19" stroke-dashoffset="${offset}" transform="rotate(-90 110 110)"/>
      </svg>
      <div class="ring-text"><div class="ring-num${est ? ' approx' : ''}">${est ? '≈ ' : ''}${rem}</div><div class="ring-unit">seconds</div></div>
    </div>
    ${est ? '<div class="approx-note">Time is approximate</div>' : ''}
    ${s.phase === 'PAUSED' ? '<div class="frozen-note">Clock stopped</div>' : ''}`;
  return `<div class="clock-card">${clock}</div>
    <div class="answered-card">
      <div class="answered-label">Answered</div>
      <div class="answered-num">${answered}<span> / ${eligible}</span></div>
      <div class="bar"><div style="width:${pct}%"></div></div>
    </div>`;
}

/* The design's overlay: paused, editing, or host disconnected. */
function pausedOverlay(s) {
  if (H.conn === 'lost' || H.conn === 'reconnecting') return connectionOverlay(s);
  if (s.phase !== 'PAUSED') return '';
  if (s.pause_reason === 'EDITING' && H.ui.form && H.ui.form.mode === 'current') return '';   // the editor is shown instead
  const live = H.live || { answered_count: 0, eligible_count: activePlayers(s).length };
  const kicker = `Question ${s.question_index + 1} of ${s.question_count} · ${live.answered_count} / ${live.eligible_count} answered`;
  const view = {
    MANUAL: ['Paused', 'The clock is stopped. Players keep their answers.',
      anchored('resume', `<button type="button" class="btn-resume fr-btn" data-act="resume">${ICON.play}Resume</button>`)],
    EDITING: ['Editing this question', 'The host is changing this question. Hang tight, rats.',
      `<div class="btn-row"><button type="button" class="btn-plain" data-act="edit-cancel">Cancel edit</button>
       <button type="button" class="btn-save" data-act="edit-open">Open the editor</button></div>`],
    HOST_DISCONNECTED: ['Host disconnected', 'You are back. The game waits until you resume. Nobody lost their place.',
      anchored('resume', `<button type="button" class="btn-resume fr-btn" data-act="resume">${ICON.play}Resume</button>`)],
  }[s.pause_reason];
  return `<div class="overlay"><div class="overlay-card fr-tile">
    <div style="width:160px">${ratSvg(0.55, 160)}</div>
    <div class="kicker">${esc(kicker)}</div><h2>${view[0]}</h2><p>${view[1]}</p>${view[2]}
  </div></div>`;
}

function connectionOverlay() {
  if (H.conn !== 'lost' && H.conn !== 'reconnecting') return '';
  return `<div class="overlay"><div class="overlay-card fr-tile">
    <div style="width:160px">${ratSvg(0.55, 160)}</div>
    <h2>Host disconnected</h2>
    <p>The game is on hold until the host is back. Nobody loses their place.</p>
    <div class="reconnecting">Reconnecting… attempt ${Math.max(1, H.attempt)} ${DOTS}</div>
  </div></div>`;
}

/* -- results (design: Results.dc.html) -- */
function resultsScreen(s) {
  const q = s.current_question, r = s.last_result;
  const right = q.choices.find((c) => c.choice_id === r.correct_choice_id);
  const ch = CHEESES[right.symbol_index];
  const wrong = q.choices.filter((c) => c !== right);
  const board = flatBoard(s.leaderboard), top = board.slice(0, 10), max = board.length ? board[0].score : 0;
  const before = H.before && H.before.attempt === r.attempt_id ? H.before.scores : null;
  const rows = top.map((p, i) => {
    const gain = before ? p.score - (before[p.id] || 0) : null;
    const tag = p.participation === 'ACTIVE' ? '' : p.participation.toLowerCase();
    const badge = p.rank === 1 ? '#FFD23F' : (p.rank === 2 ? '#E2E2E2' : (p.rank === 3 ? '#E8A867' : '#FFFFFF'));
    const bg = p.rank <= 3 ? '#FFF1C2' : (i % 2 ? '#FFFFFF' : '#FBF6EA');
    return `<li class="fr-row" style="background:${bg};animation-delay:${i * 70}ms;opacity:${tag ? 0.6 : 1}">
      <div class="rank" style="background:${badge}">${p.rank}</div>
      <div class="row-rat${gain > 0 ? ' fr-nom' : ''}">${ratSvg(fatFor(p.score, max), 80, p.rank === 1)}</div>
      <div class="row-name"><b>${esc(p.name)}</b>${tag ? `<span class="tag">${tag}</span>` : ''}</div>
      ${gain == null ? '<span></span>' : `<div class="gain" style="background:${gain > 0 ? '#1F7A3A' : '#EFE6D2'};color:${gain > 0 ? '#FFFFFF' : '#4A3520'}">+${gain}</div>`}
      <div class="score">${points(p.score)}</div></li>`;
  }).join('');
  const reason = CLOSE_REASON[r.reason];
  const last = s.question_index + 1 >= s.question_count;
  const wrongCols = wrong.length <= 3 ? 3 : 4;
  return `<div class="screen">
    ${topbar(`Question ${s.question_index + 1} of ${s.question_count} · Results`,
      `<div class="pill-reason"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#24160A" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${reason.icon}"/></svg>${reason.text}</div>`)}
    <main class="results">
      <section class="reveal">
        <h1>${esc(q.text)}</h1>
        <div class="correct-card fr-pop-slow" style="background:${ch.color}">
          <span class="icon-white">${cheeseSvg(ch.n, 130)}</span>
          <div style="min-width:0">
            <div class="correct-badge">${ICON.check}Correct answer</div>
            <div class="correct-text${right.text.length > 18 ? ' long' : ''}">${esc(right.text)}</div>
            <div class="correct-sym">${ch.n} · ${ch.name}</div>
          </div>
        </div>
        <div class="wrong-grid" style="grid-template-columns:repeat(${wrongCols}, minmax(0, 1fr))">${wrong.map((w) => {
          const wc = CHEESES[w.symbol_index];
          return `<div class="wrong"><span class="wrong-icon">${cheeseSvg(wc.n, 52)}</span>
            <div style="min-width:0"><div class="wrong-text">${esc(w.text)}</div><div class="wrong-sym">${wc.n} · ${wc.name}</div></div></div>`;
        }).join('')}</div>
        <div class="feed">
          <div class="feed-rat">${ratSvg(0.7, 130)}</div>
          <div><div class="feed-title">Cheese time! Every rat that got it right just ate.</div>
            <div class="feed-sub">Faster answers earn more: 500 to 1000 points. Wrong or missing: 0.</div></div>
        </div>
      </section>
      <section class="board">
        <div class="board-head"><h2>Leaderboard</h2><div class="board-count">Top ${top.length} of ${board.length}</div></div>
        <ol>${rows}</ol>
      </section>
    </main>
    <footer class="controls">
      <div class="controls-row">${playersButton(s)}${questionsButton()}${endRoomButton()}</div>
      ${anchored('next', `<button type="button" class="btn-next fr-btn" data-act="next">${last ? `Show final ranking ${ICON.trophy}` : `Next question ${ICON.arrowBig}`}</button>`, true)}
    </footer>
    ${connectionOverlay()}
  </div>`;
}

/* -- final podium (new screen in the same style) -- */
function finalScreen(s) {
  const board = flatBoard(s.leaderboard), max = board.length ? board[0].score : 0;
  const step = (rank, height, ratSize, color) => {
    const here = board.filter((p) => p.rank === rank);
    if (!here.length) return '<div class="step"></div>';
    return `<div class="step fr-pop-slow" style="animation-delay:${(3 - rank) * 150}ms">
      <div class="${rank === 1 ? 'fr-bob' : ''}">${ratSvg(fatFor(here[0].score, max), ratSize, rank === 1)}</div>
      <div class="step-names">${here.slice(0, 3).map((p) => esc(p.name)).join('<br>')}${here.length > 3 ? `<br><small>and ${here.length - 3} more</small>` : ''}</div>
      <div class="step-score">${points(here[0].score)} pts</div>
      <div class="step-block" style="height:${height}%;background:${color}">${rank}</div></div>`;
  };
  const rows = board.map((p, i) => {
    const tag = p.participation === 'ACTIVE' ? '' : p.participation.toLowerCase();
    return `<li style="background:${p.rank <= 3 ? '#FFF1C2' : (i % 2 ? '#FFFFFF' : '#FBF6EA')};opacity:${tag ? 0.6 : 1}">
      <div class="rank" style="background:${p.rank === 1 ? '#FFD23F' : (p.rank === 2 ? '#E2E2E2' : (p.rank === 3 ? '#E8A867' : '#FFFFFF'))}">${p.rank}</div>
      <div class="row-rat">${ratSvg(fatFor(p.score, max), 64, p.rank === 1)}</div>
      <div class="row-name"><b>${esc(p.name)}</b>${tag ? `<span class="tag">${tag}</span>` : ''}</div><span></span>
      <div class="score">${points(p.score)}</div></li>`;
  }).join('');
  const early = s.finish_reason === 'HOST_CLOSED';
  return `<div class="screen">
    ${topbar('Final ranking', `<div class="pill-reason">${early ? 'The host ended the room early' : `${ICON.trophy}Quiz complete`}</div>`)}
    <main class="final">
      <section class="podium">${step(2, 34, 130, '#E2E2E2')}${step(1, 46, 170, '#FFD23F')}${step(3, 26, 120, '#E8A867')}</section>
      <section class="board scroll">
        <div class="board-head"><h2>Everyone</h2><div class="board-count">${board.length} player${board.length === 1 ? '' : 's'}</div></div>
        <ol>${rows || '<div class="empty">Nobody played.</div>'}</ol>
      </section>
    </main>
    <footer class="controls">
      <div class="controls-row">${playersButton(s)}</div>
      <div class="controls-row">
        <button type="button" class="btn-ghost fr-btn" data-act="quit">Close</button>
        ${anchored('new-room', `<button type="button" class="btn-next fr-btn" data-act="new-room">New room ${ICON.arrowBig}</button>`, true)}
      </div>
    </footer>
    ${connectionOverlay()}
  </div>`;
}

function noticeScreen(n) {
  return `<div class="welcome"><div class="overlay-card fr-pop">
    <div style="width:160px">${ratSvg(0.55, 160)}</div>
    <h2>Opened elsewhere</h2><p>This room was opened in another host window, so this one is no longer connected.</p>
    <button type="button" class="btn-big fr-btn" data-act="quit">Close this window</button></div></div>`;
}

/* ------------------------------------------------------------------ panels */

function panelHtml(name) {
  const s = H.s;
  const msg = H.ui.panelMsg ? `<div class="panel-msg${H.ui.panelMsg.bad ? ' bad' : ''}" role="status">${esc(H.ui.panelMsg.text)}</div>` : '';
  const close = '<button type="button" class="btn-s" data-act="modal-close">Close</button>';
  let head, body, foot;
  if (name === 'players') {
    const active = activePlayers(s);
    head = `<div><div class="kicker">${active.length} of 50 · ${active.filter((p) => !p.connected).length} offline</div><h2>Players</h2></div>`;
    body = s.participants.length ? s.participants.map((p) => {
      const ask = H.ui.removeAsk === p.player_id;
      const tag = p.participation === 'ACTIVE' ? '' : `<span class="tag">${p.participation.toLowerCase()}</span>`;
      const actions = p.participation !== 'ACTIVE' ? '' : (ask
        ? `<b>Remove ${esc(p.username)}?</b><button type="button" class="btn-s" data-act="remove-no">Keep</button>
           <button type="button" class="btn-s red" data-act="remove-yes" data-id="${esc(p.player_id)}">Remove</button>`
        : `<button type="button" class="btn-s" data-act="remove-ask" data-id="${esc(p.player_id)}">Remove</button>`);
      return `<div class="item${p.participation === 'ACTIVE' ? '' : ' locked'}">
        <span class="dot${p.connected ? '' : ' off'}" title="${p.connected ? 'connected' : 'offline'}"></span>
        <div class="item-main"><div class="item-title">${esc(p.username)} ${tag}</div>
          <div class="item-sub">${points(p.total_score)} points · ${p.connected ? 'connected' : 'offline'}</div></div>
        <div class="item-actions">${actions}</div></div>`;
    }).join('') : '<div class="empty">Nobody has joined yet.</div>';
    foot = `<div></div>${close}`;
  } else if (name === 'questions') {
    const qs = quizQuestions(s), start = firstEditable(s);
    head = `<div><div class="kicker">${s.quiz ? esc(s.quiz.title) : 'No quiz loaded'}</div><h2>Questions</h2></div>`;
    body = qs.map((q, i) => {
      const now = isLive(s) && i === s.question_index, locked = i < start;
      let actions;
      if (now) actions = s.pause_reason === 'EDITING' ? '<b>Being edited</b>' : '<b>On screen now</b><button type="button" class="btn-s" data-act="edit">Edit</button>';
      else if (locked) actions = `<span class="item-sub" style="display:flex;gap:6px;align-items:center">${ICON.lockSmall}Played</span>`;
      else if (H.ui.delAsk === i) actions = `<b>Delete?</b><button type="button" class="btn-s" data-act="q-del-no">Keep</button>
          <button type="button" class="btn-s red" data-act="q-del-yes" data-i="${i}">Delete</button>`;
      else actions = `<button type="button" class="btn-s" data-act="q-edit" data-i="${i}">Edit</button>
          <button type="button" class="btn-s" data-act="q-up" data-i="${i}" ${i === start ? 'disabled' : ''} aria-label="Move up">↑</button>
          <button type="button" class="btn-s" data-act="q-down" data-i="${i}" ${i === qs.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
          <button type="button" class="btn-s" data-act="q-del-ask" data-i="${i}" ${qs.length <= 1 ? 'disabled' : ''}>Delete</button>`;
      return `<div class="item${locked && !now ? ' locked' : ''}${now ? ' now' : ''}">
        <div class="item-num">${i + 1}</div>
        <div class="item-main"><div class="item-title">${esc(q.text)}</div>
          <div class="item-sub">${q.choices.length} choices · ${q.time_limit_ms / 1000} s</div></div>
        <div class="item-actions">${actions}</div></div>`;
    }).join('') || '<div class="empty">No quiz is loaded.</div>';
    foot = `<div class="btn-row">
        <button type="button" class="btn-s yellow" data-act="q-add" ${!s.quiz || qs.length >= 30 ? 'disabled' : ''}>Add question</button>
        <button type="button" class="btn-s" data-act="q-save-file" ${s.quiz ? '' : 'disabled'}>Save quiz to file</button>
        ${s.phase === 'LOBBY' ? '<button type="button" class="btn-s" data-act="open" data-panel="library">Choose another quiz</button>' : ''}
      </div>${close}`;
  } else {
    const lib = H.ui.library;
    head = `<div><div class="kicker">${lib ? esc(lib.folder) : ''}</div><h2>Quiz library</h2></div>`;
    body = !lib ? '<div class="empty">Loading…</div>' : (lib.quizzes.length ? lib.quizzes.map((z) => {
      const ask = H.ui.libDelAsk === z.file;
      const del = ask ? `<b>Delete this file?</b><button type="button" class="btn-s" data-act="lib-del-no">Keep</button>
          <button type="button" class="btn-s red" data-act="lib-del-yes" data-file="${esc(z.file)}">Delete</button>`
        : `<button type="button" class="btn-s" data-act="lib-del-ask" data-file="${esc(z.file)}">Delete</button>`;
      if (z.error) return `<div class="item locked"><div class="item-main"><div class="item-title">${esc(z.file)}</div>
          <div class="item-sub">Cannot be used: ${esc(z.error)}</div></div><div class="item-actions">${del}</div></div>`;
      return `<div class="item"><div class="item-main"><div class="item-title">${esc(z.title)}</div>
          <div class="item-sub">${z.count} question${z.count === 1 ? '' : 's'} · ${esc(z.file)}</div></div>
        <div class="item-actions">
          <button type="button" class="btn-s yellow" data-act="lib-load" data-file="${esc(z.file)}">Use this quiz</button>
          <button type="button" class="btn-s" data-act="lib-dup" data-file="${esc(z.file)}">Duplicate</button>${del}</div></div>`;
    }).join('') : '<div class="empty">No quiz files yet. Make a new one.</div>');
    foot = `<button type="button" class="btn-s yellow" data-act="lib-new">New quiz</button>${close}`;
  }
  return `<div class="modal-back"><div class="panel fr-pop">
    <div class="panel-head">${head}</div>
    <div class="panel-body">${msg}${body}</div>
    <div class="panel-foot">${foot}</div></div></div>`;
}

/* The question editor. For the question on screen it looks like the design's
   "Editing this question" card; otherwise it is a panel. */
function formHtml(f) {
  const e = f.errors;
  const choices = f.choices.map((c, i) => `<div class="choice-row">
      <span class="icon-box">${cheeseSvg(i + 1, 40)}</span>
      <input type="text" class="choice-input" data-field="choice" data-i="${i}" value="${esc(c.text)}" maxlength="300"
        placeholder="Choice ${i + 1}" aria-label="Choice ${i + 1}">
      <label class="correct-pick"><input type="radio" name="correct" data-field="correct" data-i="${i}" ${f.correct === i ? 'checked' : ''}>Correct</label>
      <button type="button" class="btn-s" data-act="form-remove" data-i="${i}" ${f.choices.length <= 2 ? 'disabled' : ''} aria-label="Remove choice ${i + 1}">✕</button>
    </div>`).join('');
  const fields = `<div class="editor">
    ${f.mode === 'new' ? `<label class="field"><span>Quiz title</span><input data-field="title" value="${esc(f.title)}" maxlength="100"></label>${fieldError(e, 'title')}` : ''}
    <label class="field"><span>Question</span><textarea data-field="text" maxlength="1000">${esc(f.text)}</textarea></label>${fieldError(e, 'text')}
    <div class="field"><span>Choices (2 to 8), mark the correct one</span>
      <div class="choices${f.choices.length > 4 ? ' two' : ''}">${choices}</div></div>
    ${fieldError(e, 'choices')}
    <div class="editor-line">
      <label class="field"><span>Time (seconds)</span><input class="seconds" type="number" min="1" max="300" data-field="seconds" value="${esc(f.seconds)}"></label>
      <button type="button" class="btn-s" data-act="form-add" ${f.choices.length >= 8 ? 'disabled' : ''}>Add a choice</button>
    </div>
    ${fieldError(e, 'seconds')}
    ${f.serverError ? `<div class="field-error" role="alert">${esc(f.serverError)}</div>` : ''}
  </div>`;
  const saveText = f.saving ? 'Saving…' : ({ current: 'Save and restart', new: 'Create quiz' }[f.mode] || 'Save');
  const buttons = `<div class="btn-row"><button type="button" class="btn-plain" data-act="form-cancel">Cancel</button>
    <button type="button" class="btn-save" data-act="form-save" ${f.saving ? 'disabled' : ''}>${saveText}</button></div>`;
  if (f.mode === 'current') {
    const s = H.s;
    return `<div class="modal-back"><div class="overlay-card editor-card fr-tile">
      <div class="kicker">Question ${s.question_index + 1} of ${s.question_count} · paused for everyone</div>
      <h2>Editing this question</h2>
      <div class="warn">Saving restarts this question with its full time. Answers given so far are discarded.</div>
      <div class="editor-scroll">${fields}</div>${buttons}</div></div>`;
  }
  const title = { edit: `Edit question ${f.number}`, add: 'Add a question', new: 'New quiz' }[f.mode];
  const kicker = f.mode === 'new' ? 'Starts the room with this first question; add more after' : 'Upcoming questions can change; played ones cannot';
  return `<div class="modal-back"><div class="panel fr-pop">
    <div class="panel-head"><div><div class="kicker">${kicker}</div><h2>${title}</h2></div></div>
    <div class="panel-body">${fields}</div>
    <div class="panel-foot"><div></div>${buttons}</div></div></div>`;
}

startApp(hostApp);

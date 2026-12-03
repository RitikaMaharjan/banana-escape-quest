// Browser side of the game. The server decides everything that matters
// (timer, answers, score); this file only displays state and sends events.
// AI-assisted (Claude, Anthropic): timer, hints, sound, door and leaderboard UI were added with AI help.

const $ = (id) => document.getElementById(id);
const locksEl = $('locks');
const board = $('board');
const startCard = $('startCard');
const puzzleArea = $('puzzleArea');
const answerInput = $('answerInput');
const message = $('message');

let state = null;
let activeLock = null;
let deadline = 0;
let timerId = null;
let lastSecond = null; // for the countdown ticks
let warned = false; // the 30-second warning plays once per run

// ---- Sound: everything is synthesised with the Web Audio API (no sound files needed) ----
let audioCtx = null;
let master = null;
let noiseBuf = null;
let muted = false;
try {
  muted = localStorage.getItem('muted') === '1';
} catch (err) {
  // Storage unavailable: sound stays on.
}

function getCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    master = audioCtx.createGain();
    master.gain.value = 0.9;
    master.connect(audioCtx.destination);

    // One second of white noise, reused for clunks and whooshes.
    noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// A pitched beep. "to" slides the pitch to another frequency over the note.
function tone(freq, at, dur, { type = 'sine', vol = 0.1, to = null } = {}) {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

// Filtered noise: metal clunks (lowpass) and whooshes (bandpass).
function noise(at, dur, { vol = 0.1, freq = 800, to = null, type = 'lowpass' } = {}) {
  const src = audioCtx.createBufferSource();
  const filter = audioCtx.createBiquadFilter();
  const gain = audioCtx.createGain();
  src.buffer = noiseBuf;
  filter.type = type;
  filter.frequency.setValueAtTime(freq, at);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, at + dur);
  gain.gain.setValueAtTime(vol, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(at, Math.random() * 0.4);
  src.stop(at + dur + 0.02);
}

const SOUNDS = {
  // picking a lock
  select: (t) => tone(520, t, 0.05, { type: 'square', vol: 0.04 }),
  // countdown tick in the last 10 seconds
  tick: (t) => tone(1400, t, 0.03, { type: 'square', vol: 0.04 }),
  // 30 seconds left
  warn: (t) => {
    tone(880, t, 0.1, { type: 'square', vol: 0.06 });
    tone(880, t + 0.16, 0.1, { type: 'square', vol: 0.06 });
  },
  // the clock starts
  start: (t) => {
    tone(300, t, 0.35, { type: 'sawtooth', vol: 0.05, to: 900 });
    tone(1200, t + 0.36, 0.2, { type: 'square', vol: 0.06 });
  },
  // a lock opens: metal clunk, then a bright chime
  correct: (t) => {
    noise(t, 0.09, { vol: 0.25, freq: 1800, to: 200 });
    tone(140, t, 0.14, { vol: 0.25, to: 60 });
    tone(988, t + 0.1, 0.1, { type: 'triangle', vol: 0.1 });
    tone(1319, t + 0.19, 0.3, { type: 'triangle', vol: 0.1 });
  },
  // wrong answer: low buzzer
  wrong: (t) => {
    tone(160, t, 0.28, { type: 'sawtooth', vol: 0.08, to: 90 });
    tone(120, t, 0.28, { type: 'square', vol: 0.05, to: 70 });
  },
  // lock jammed: two buzzes and a thud
  jam: (t) => {
    SOUNDS.wrong(t);
    SOUNDS.wrong(t + 0.3);
    noise(t + 0.6, 0.15, { vol: 0.2, freq: 600, to: 120 });
  },
  // hint: three rising soft notes
  hint: (t) => [659, 784, 988].forEach((f, i) => tone(f, t + i * 0.08, 0.18, { vol: 0.09 })),
  // escaped: last bolt clunk, creaking door, whoosh, then a fanfare
  win: (t) => {
    noise(t, 0.09, { vol: 0.25, freq: 1800, to: 200 });
    tone(140, t, 0.14, { vol: 0.25, to: 60 });
    tone(70, t + 0.15, 0.9, { type: 'sawtooth', vol: 0.05, to: 150 });
    tone(74, t + 0.15, 0.9, { type: 'sawtooth', vol: 0.04, to: 158 });
    noise(t + 0.25, 0.8, { vol: 0.08, freq: 300, to: 2500, type: 'bandpass' });
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + 0.95 + i * 0.11, 0.3, { type: 'triangle', vol: 0.1 }));
  },
  // time ran out: falling notes and a thud
  lose: (t) => {
    [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.2, 0.28, { type: 'sawtooth', vol: 0.06 }));
    noise(t + 0.8, 0.2, { vol: 0.2, freq: 500, to: 100 });
  },
};

function play(name) {
  if (muted) return;
  try {
    getCtx();
    SOUNDS[name](audioCtx.currentTime + 0.01);
  } catch (err) {
    // Sound is optional.
  }
}

// ---- Helpers ----
function setMessage(text, kind) {
  message.textContent = text;
  message.className = kind || '';
}

async function api(path, options) {
  const res = await fetch(path, options);
  if (res.status === 401) {
    window.location.href = 'login.html';
    throw new Error('Not logged in');
  }
  return { ok: res.ok, data: await res.json() };
}

const post = (path, body) => api(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

function networkError(err) {
  if (err.message !== 'Not logged in') setMessage('Could not reach the server.', 'error');
}

function formatClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---- Timer: a repeating event that updates the clock, the bar and the countdown sounds ----
function tick() {
  const left = deadline - Date.now();
  $('timer').textContent = formatClock(left);
  $('timer').classList.toggle('low', left <= 30000);
  $('timeFill').style.width = `${Math.max(0, Math.min(100, (left / state.timeLimitMs) * 100))}%`;

  const secondsLeft = Math.ceil(left / 1000);
  if (left > 0 && left <= 10000 && secondsLeft !== lastSecond) play('tick');
  if (left > 0 && left <= 30000 && !warned) {
    warned = true;
    play('warn');
  }
  lastSecond = secondsLeft;

  if (left <= 0) {
    stopTimer();
    refreshState(); // let the server confirm the timeout
  }
}

function startTimer() {
  stopTimer();
  tick();
  timerId = setInterval(tick, 250);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
}

// ---- Rendering ----
// The door: one bolt per lock slides away when that lock opens;
// the whole door swings open when you escape, and flashes red when time runs out.
function renderDoor(s) {
  const door = $('door');
  door.querySelectorAll('.bolt').forEach((bolt, i) => {
    bolt.classList.toggle('open', s.solved.includes(i + 1));
  });
  door.classList.toggle('swung', s.status === 'won');
  door.classList.toggle('alarm', s.status === 'timeout');
}

function renderStartCard(s) {
  const texts = {
    won: ['You escaped!', `Score ${s.score} in ${(s.timeTakenMs / 1000).toFixed(1)} seconds. Can you beat it?`, 'Play again'],
    timeout: ["Time's up!", `You opened ${s.solved.length} of ${s.totalLocks} locks.`, 'Try again'],
  };
  const [title, text, button] = texts[s.status] || [
    'Ready to escape?',
    `Open ${s.totalLocks} locks in ${formatClock(s.timeLimitMs)}. Mistakes and hints cost points.`,
    'Start',
  ];
  $('startTitle').textContent = title;
  $('startText').textContent = text;
  $('startBtn').textContent = button;

  // colour the result card: green for a win, red for a timeout
  startCard.classList.toggle('result-won', s.status === 'won');
  startCard.classList.toggle('result-lost', s.status === 'timeout');
}

function renderUsed(s) {
  $('usedInfo').textContent = `Mistakes: ${s.wrong}  |  Hints used: ${s.hints}`;
}

function renderLocks() {
  locksEl.replaceChildren();
  for (let id = 1; id <= state.totalLocks; id++) {
    const open = state.solved.includes(id);
    const btn = document.createElement('button');
    btn.className = 'lock';
    if (open) btn.classList.add('open');
    if (id === activeLock) btn.classList.add('active');
    btn.textContent = open ? `Lock ${id}: open` : `Lock ${id}`;
    btn.disabled = open;
    btn.addEventListener('click', () => openLock(id));
    locksEl.appendChild(btn);
  }
  $('progress').textContent = `${state.solved.length} / ${state.totalLocks}`;
  $('progressFill').style.width = `${(state.solved.length / state.totalLocks) * 100}%`;
  renderUsed(state);
}

function applyState(s) {
  const wasActive = state && state.status === 'active';
  state = s;
  const running = s.status === 'active';

  renderDoor(s);
  board.hidden = !running;
  startCard.hidden = running;

  if (running) {
    deadline = Date.now() + s.remainingMs;
    startTimer();
    renderLocks();
    return;
  }

  stopTimer();
  activeLock = null;
  puzzleArea.hidden = true;
  renderStartCard(s);

  if (wasActive) {
    loadLeaderboard();
    if (s.status === 'won') {
      play('win');
      setMessage('You escaped! All locks are open.', 'success');
    } else {
      play('lose');
      setMessage("Time's up!", 'error');
    }
  }
}

async function refreshState() {
  try {
    applyState((await api('/api/game/state')).data);
  } catch (err) {
    networkError(err);
  }
}

async function loadLeaderboard() {
  try {
    const { data } = await api('/api/game/leaderboard');
    const list = $('leaderboard');
    const me = $('username').textContent;
    list.replaceChildren();

    if (data.scores.length === 0) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'No escapes yet. Be the first!';
      list.appendChild(li);
    }

    data.scores.forEach((row) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="name"></span><span class="pts"></span><span class="muted"></span>';
      li.children[0].textContent = row.username;
      li.children[1].textContent = `${row.score} pts`;
      li.children[2].textContent = `${(row.time_ms / 1000).toFixed(1)}s`;
      if (row.username === me) li.classList.add('me'); // highlight your own row
      list.appendChild(li);
    });
  } catch (err) {
    // The leaderboard is optional; ignore failures.
  }
}

// ---- Server-sent event: the server pushes "leaderboard" when anyone wins ----
function listenForLeaderboardUpdates() {
  if (!window.EventSource) return;
  const source = new EventSource('/api/game/leaderboard/stream');
  source.addEventListener('leaderboard', loadLeaderboard);
  // the little "live" badge shows only while the stream is connected
  source.onopen = () => $('liveDot').classList.add('on');
  source.onerror = () => $('liveDot').classList.remove('on');
}

// ---- Game actions ----
async function startGame() {
  try {
    const { data } = await post('/api/game/start');
    warned = false;
    lastSecond = null;
    setMessage('Pick a lock to begin. The clock is running!', 'info');
    play('start');
    applyState(data);
  } catch (err) {
    networkError(err);
  }
}

async function openLock(id) {
  setMessage('Loading puzzle...', 'info');
  try {
    const { ok, data } = await post(`/api/game/lock/${id}/puzzle`);
    if (!ok) {
      setMessage(data.error || 'Could not load a puzzle.', 'error');
      if (data.error && data.error.startsWith('No game')) refreshState();
      return;
    }
    activeLock = id;
    play('select');
    $('puzzleTitle').textContent = `Lock ${id}`;
    $('puzzleImage').src = data.question;
    $('attempts').textContent = `Attempts left: ${data.attemptsLeft}`;
    $('hintText').textContent = '';
    $('hintBtn').disabled = false;
    answerInput.value = '';
    puzzleArea.hidden = false;
    answerInput.focus();
    setMessage('Find the missing digit and submit your answer.', 'info');
    renderLocks();
  } catch (err) {
    networkError(err);
  }
}

async function useHint() {
  if (activeLock === null) return;
  try {
    const { ok, data } = await post(`/api/game/lock/${activeLock}/hint`);
    if (!ok) {
      setMessage(data.error || 'No hint available.', 'error');
      return;
    }
    play('hint');
    $('hintText').textContent = data.hint;
    $('hintBtn').disabled = data.hintsLeft === 0;
    state = { ...state, hints: data.hints };
    renderUsed(state);
  } catch (err) {
    networkError(err);
  }
}

async function submitAnswer() {
  if (activeLock === null) {
    setMessage('Choose a lock first.', 'error');
    return;
  }
  const answer = answerInput.value.trim();
  if (answer === '') {
    setMessage('Please enter an answer first.', 'error');
    return;
  }

  const lockId = activeLock;
  try {
    const { ok, data } = await post(`/api/game/lock/${lockId}/answer`, { answer });
    if (!ok) {
      setMessage(data.error || 'Something went wrong.', 'error');
      if (data.error && data.error.startsWith('No game')) refreshState();
      return;
    }

    if (data.correct) {
      puzzleArea.hidden = true;
      activeLock = null;
      applyState(data);
      if (data.status === 'active') {
        play('correct');
        setMessage('Correct! The lock opens.', 'success');
      }
    } else if (data.jammed) {
      applyState(data);
      play('jam');
      setMessage('Lock jammed! Here is a fresh puzzle.', 'error');
      openLock(lockId);
    } else {
      applyState(data);
      play('wrong');
      $('attempts').textContent = `Attempts left: ${data.attemptsLeft}`;
      answerInput.select();
      setMessage('Wrong answer. Try again.', 'error');
    }
  } catch (err) {
    networkError(err);
  }
}

// ---- Events ----
$('startBtn').addEventListener('click', startGame);
$('resetBtn').addEventListener('click', startGame);
$('submitBtn').addEventListener('click', submitAnswer);
$('hintBtn').addEventListener('click', useHint);

answerInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') submitAnswer();
});

$('muteBtn').addEventListener('click', () => {
  muted = !muted;
  $('muteBtn').textContent = muted ? 'Sound: off' : 'Sound: on';
  try {
    localStorage.setItem('muted', muted ? '1' : '0');
  } catch (err) {
    // Ignore storage problems.
  }
});

$('logoutBtn').addEventListener('click', async () => {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } finally {
    window.location.href = 'login.html';
  }
});

async function init() {
  $('muteBtn').textContent = muted ? 'Sound: off' : 'Sound: on';
  try {
    const me = await api('/api/auth/me');
    $('username').textContent = me.data.username;
    await refreshState();
    loadLeaderboard();
    listenForLeaderboardUpdates();
  } catch (err) {
    networkError(err);
  }
}

init();
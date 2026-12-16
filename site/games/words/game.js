"use strict";

// Word lists live in lists/<length>.json as { answers: [...], allowed: [...] }.
// answers are common words; allowed is every word accepted as a guess.
// See WORDLIST-NOTICE.txt for the SCOWL word list copyright.

const LENGTHS = [3, 4, 5, 6, 7, 8];
const TRIES_OPTIONS = [4, 5, 6, 7, 8];
const MAX_TRIES = Math.max(...TRIES_OPTIONS);
const DEFAULTS = { len: 5, tries: 6, hard: false };
const FLIP_MS = 220;   // delay between tiles when revealing a row

const SETTINGS_KEY = "dvs-games.words.settings";
const GAME_KEY = "dvs-games.words.game";
const statsKey = (len) => `dvs-games.words.stats.${len}`;
const lastKey = (len) => `dvs-games.words.last.${len}`;

const boardEl = document.getElementById("board");
const keyboardEl = document.getElementById("keyboard");
const toastEl = document.getElementById("toast");
const resultEl = document.getElementById("result");
const hardEl = document.getElementById("hard");

// ---- storage helpers -------------------------------------------------------

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
const writeJSON = (key, value) => localStorage.setItem(key, JSON.stringify(value));

function loadSettings() {
  const s = { ...DEFAULTS, ...(readJSON(SETTINGS_KEY) || {}) };
  if (!LENGTHS.includes(s.len)) s.len = DEFAULTS.len;
  if (!TRIES_OPTIONS.includes(s.tries)) s.tries = DEFAULTS.tries;
  s.hard = Boolean(s.hard);
  return s;
}

// ---- word lists ------------------------------------------------------------

const lists = {};
async function getList(len) {
  if (!lists[len]) {
    const res = await fetch(`lists/${len}.json`);
    if (!res.ok) throw new Error(`word list ${len}: HTTP ${res.status}`);
    const data = await res.json();
    lists[len] = { answers: data.answers, allowed: new Set(data.allowed) };
  }
  return lists[len];
}

// ---- scoring ---------------------------------------------------------------

// Two passes so repeated letters are marked correctly: exact matches claim
// their letters first, then "near" only uses letters that are left over.
function score(guess, answer) {
  const n = answer.length;
  const result = Array(n).fill("miss");
  const left = {};
  for (let i = 0; i < n; i++) {
    if (guess[i] === answer[i]) result[i] = "hit";
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < n; i++) {
    if (result[i] !== "hit" && left[guess[i]] > 0) {
      result[i] = "near";
      left[guess[i]] -= 1;
    }
  }
  return result;
}

const ordinal = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] || "th"); // n is at most 8

// Hard mode: every revealed hint must be used. Returns an error message or null.
function hardModeProblem(guess, previous, answer) {
  for (const prev of previous) {
    const marks = score(prev, answer);
    for (let i = 0; i < prev.length; i++) {
      if (marks[i] === "hit" && guess[i] !== prev[i]) {
        return `${ordinal(i + 1)} letter must be ${prev[i].toUpperCase()}`;
      }
    }
    const need = {};
    marks.forEach((m, i) => { if (m !== "miss") need[prev[i]] = (need[prev[i]] || 0) + 1; });
    for (const [ch, count] of Object.entries(need)) {
      if ([...guess].filter((c) => c === ch).length < count) {
        return `Guess must contain ${ch.toUpperCase()}${count > 1 ? ` (${count}×)` : ""}`;
      }
    }
  }
  return null;
}

// ---- state -----------------------------------------------------------------

let settings = loadSettings();
let game = null;      // { len, tries, hard, answer, guesses: [], over }
let current = "";     // letters typed in the active row
let busy = true;      // true while loading or a row is flipping
let rows = [];

function saveGame() { writeJSON(GAME_KEY, game); }

function loadStats(len) {
  const s = readJSON(statsKey(len));
  if (s && Array.isArray(s.dist) && s.dist.length === MAX_TRIES) return s;
  return { played: 0, wins: 0, streak: 0, best: 0, dist: Array(MAX_TRIES).fill(0) };
}

function recordResult(won) {
  const s = loadStats(game.len);
  s.played += 1;
  if (won) {
    s.wins += 1;
    s.streak += 1;
    s.best = Math.max(s.best, s.streak);
    s.dist[game.guesses.length - 1] += 1;
  } else {
    s.streak = 0;
  }
  writeJSON(statsKey(game.len), s);
  return s;
}

// ---- settings UI -----------------------------------------------------------

function makeChips(containerId, values, onPick) {
  const el = document.getElementById(containerId);
  const buttons = values.map((v) => {
    const b = document.createElement("button");
    b.className = "chip";
    b.textContent = String(v);
    b.addEventListener("click", () => onPick(v));
    el.appendChild(b);
    return { v, b };
  });
  return (selected) => buttons.forEach(({ v, b }) => b.setAttribute("aria-pressed", String(v === selected)));
}

const markLen = makeChips("len-chips", LENGTHS, (len) => changeSettings({ len }));
const markTries = makeChips("tries-chips", TRIES_OPTIONS, (tries) => changeSettings({ tries }));
hardEl.addEventListener("change", () => changeSettings({ hard: hardEl.checked }));

function showSettings() {
  markLen(settings.len);
  markTries(settings.tries);
  hardEl.checked = settings.hard;
}

function changeSettings(patch) {
  if (busy && game) return;
  const next = { ...settings, ...patch };
  if (next.len === settings.len && next.tries === settings.tries && next.hard === settings.hard) return;
  const inProgress = game && !game.over && game.guesses.length > 0;
  if (inProgress && !confirm("Changing settings starts a new word. Give up on this one?")) {
    showSettings();
    return;
  }
  if (inProgress) recordResult(false); // abandoning counts as a loss, so streaks stay honest
  settings = next;
  writeJSON(SETTINGS_KEY, settings);
  showSettings();
  newGame();
}

// ---- board -----------------------------------------------------------------

function buildBoard(len, tries) {
  boardEl.style.setProperty("--len", len);
  boardEl.replaceChildren();
  rows = [];
  for (let r = 0; r < tries; r++) {
    const row = document.createElement("div");
    row.className = "row";
    const tiles = [];
    for (let c = 0; c < len; c++) {
      const t = document.createElement("div");
      t.className = "tile";
      row.appendChild(t);
      tiles.push(t);
    }
    boardEl.appendChild(row);
    rows.push({ el: row, tiles });
  }
}

function renderCurrent() {
  const { tiles } = rows[game.guesses.length];
  tiles.forEach((t, i) => {
    const ch = current[i] || "";
    if (t.textContent !== ch) {
      t.textContent = ch;
      t.classList.toggle("filled", Boolean(ch));
    }
  });
}

function paintRow(r, word, marks, animate) {
  const { tiles } = rows[r];
  tiles.forEach((t, i) => {
    t.textContent = word[i];
    const apply = () => {
      t.classList.remove("filled");
      t.classList.add(marks[i]);
    };
    if (!animate) return apply();
    setTimeout(() => {
      t.classList.add("reveal");
      setTimeout(apply, 220); // swap colour at the midpoint of the flip
    }, i * FLIP_MS);
  });
  const ms = animate ? (word.length - 1) * FLIP_MS + 450 : 0;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- keyboard --------------------------------------------------------------

const RANK = { miss: 1, near: 2, hit: 3 };
const keyEls = {};

["qwertyuiop", "asdfghjkl", "+zxcvbnm-"].forEach((letters) => {
  const krow = document.createElement("div");
  krow.className = "krow";
  for (const ch of letters) {
    const b = document.createElement("button");
    b.className = "key";
    if (ch === "+") {
      b.textContent = "Enter";
      b.classList.add("wide");
      b.dataset.key = "Enter";
    } else if (ch === "-") {
      b.textContent = "⌫";
      b.classList.add("wide");
      b.dataset.key = "Backspace";
      b.setAttribute("aria-label", "Delete letter");
    } else {
      b.textContent = ch;
      b.dataset.key = ch;
      keyEls[ch] = b;
    }
    krow.appendChild(b);
  }
  keyboardEl.appendChild(krow);
});

function paintKeys(word, marks) {
  [...word].forEach((ch, i) => {
    const el = keyEls[ch];
    const prev = el.dataset.mark;
    if (!prev || RANK[marks[i]] > RANK[prev]) {
      el.dataset.mark = marks[i];
      el.classList.remove("hit", "near", "miss");
      el.classList.add(marks[i]);
    }
  });
}

function clearKeys() {
  Object.values(keyEls).forEach((el) => {
    el.classList.remove("hit", "near", "miss");
    delete el.dataset.mark;
  });
}

// ---- messages and results --------------------------------------------------

let toastTimer;
function toast(msg, ms = 1500) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), ms);
}

function shake() {
  const { el } = rows[game.guesses.length];
  el.classList.remove("shake");
  void el.offsetWidth; // restart the animation
  el.classList.add("shake");
}

const PRAISE = ["Genius!", "Brilliant!", "Great!", "Nice!", "Solid!", "Phew!", "Close one!", "Just made it!"];

function showResult(won, stats) {
  const n = game.guesses.length;
  const word = game.answer.toUpperCase();
  document.getElementById("result-title").textContent = won ? (n === game.tries ? "Just made it!" : PRAISE[n - 1]) : "Out of guesses";
  document.getElementById("result-sub").textContent = won
    ? `You found ${word} in ${n} ${n === 1 ? "guess" : "guesses"}.`
    : `The word was ${word}.`;
  document.getElementById("s-played").textContent = stats.played;
  document.getElementById("s-winpct").textContent = stats.played ? Math.round((100 * stats.wins) / stats.played) : 0;
  document.getElementById("s-streak").textContent = stats.streak;
  document.getElementById("s-best").textContent = stats.best;
  document.getElementById("dist-label").textContent = `Wins by number of guesses (${game.len}-letter words)`;

  const shown = stats.dist.slice(0, game.tries);
  const max = Math.max(1, ...shown);
  document.getElementById("dist").replaceChildren(...shown.map((count, i) => {
    const row = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = String(i + 1);
    const bar = document.createElement("span");
    bar.className = "bar" + (won && i === n - 1 ? " now" : "");
    bar.style.width = `${Math.max(8, (100 * count) / max)}%`;
    bar.textContent = String(count);
    row.append(label, bar);
    return row;
  }));

  resultEl.hidden = false;
  keyboardEl.hidden = true;
  document.getElementById("new-game").focus();
}

// ---- input -----------------------------------------------------------------

async function submit() {
  busy = true;
  try {
    await check();
  } finally {
    busy = false;
  }
}

async function check() {
  const { len, answer } = game;
  if (current.length < len) {
    shake();
    return toast("Not enough letters");
  }
  const { allowed } = await getList(len);
  if (!allowed.has(current)) {
    shake();
    return toast("Not in word list");
  }
  if (game.hard) {
    const problem = hardModeProblem(current, game.guesses, answer);
    if (problem) {
      shake();
      return toast(problem, 2000);
    }
  }

  const word = current;
  const marks = score(word, answer);
  const row = game.guesses.length;
  game.guesses.push(word);
  current = "";
  const won = word === answer;
  game.over = won || game.guesses.length === game.tries;
  saveGame();

  await paintRow(row, word, marks, true);
  paintKeys(word, marks);

  if (game.over) {
    const stats = recordResult(won);
    setTimeout(() => showResult(won, stats), won ? 300 : 600);
  }
}

function press(key) {
  if (busy || !game || game.over) return;
  if (key === "Enter") {
    submit().catch((err) => {
      console.error(err);
      toast("Couldn't load the word list. Reload to try again.", 4000);
    });
    return;
  }
  if (key === "Backspace") {
    current = current.slice(0, -1);
  } else if (/^[a-z]$/.test(key) && current.length < game.len) {
    current += key;
  } else {
    return;
  }
  renderCurrent();
}

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === "Enter" && !resultEl.hidden) return; // let Enter press "New word"
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === "Enter" || k === "Backspace" || /^[a-z]$/.test(k)) {
    e.preventDefault();
    press(k);
  }
});

keyboardEl.addEventListener("click", (e) => {
  const b = e.target.closest(".key");
  if (b) {
    b.blur(); // so a later physical Enter doesn't re-click this button
    press(b.dataset.key);
  }
});

// ---- start -----------------------------------------------------------------

function resetView(len, tries) {
  current = "";
  buildBoard(len, tries);
  clearKeys();
  resultEl.hidden = true;
  keyboardEl.hidden = false;
}

async function newGame() {
  busy = true;
  const { len, tries, hard } = settings;
  resetView(len, tries);
  try {
    const { answers } = await getList(len);
    const last = localStorage.getItem(lastKey(len));
    let answer;
    do {
      answer = answers[Math.floor(Math.random() * answers.length)];
    } while (answer === last && answers.length > 1);
    localStorage.setItem(lastKey(len), answer);
    game = { len, tries, hard, answer, guesses: [], over: false };
    saveGame();
  } catch (err) {
    console.error(err);
    toast("Couldn't load the word list. Check your connection and reload.", 5000);
    return;
  }
  busy = false;
}

document.getElementById("new-game").addEventListener("click", newGame);

// Resume an unfinished game after a refresh (with the settings it was started
// with); otherwise start a new one with the saved settings.
async function start() {
  const saved = readJSON(GAME_KEY);
  const valid = saved && !saved.over && LENGTHS.includes(saved.len) && TRIES_OPTIONS.includes(saved.tries) &&
    typeof saved.answer === "string" && saved.answer.length === saved.len && Array.isArray(saved.guesses);
  if (!valid) {
    showSettings();
    return newGame();
  }
  settings = { len: saved.len, tries: saved.tries, hard: Boolean(saved.hard) };
  showSettings();
  game = {
    ...settings,
    answer: saved.answer,
    guesses: saved.guesses.filter((g) => typeof g === "string" && g.length === saved.len).slice(0, saved.tries - 1),
    over: false,
  };
  resetView(game.len, game.tries);
  game.guesses.forEach((g, r) => {
    const marks = score(g, game.answer);
    paintRow(r, g, marks, false);
    paintKeys(g, marks);
  });
  saveGame();
  getList(game.len).catch(() => toast("Couldn't load the word list. Reload to try again.", 5000));
  busy = false;
}

start();

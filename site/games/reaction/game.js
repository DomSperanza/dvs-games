"use strict";

const ROUNDS = 5;
const MIN_WAIT_MS = 1200;
const MAX_WAIT_MS = 4000;
const BEST_KEY = "dvs-games.reaction.best";

const pad = document.getElementById("pad");
const title = document.getElementById("pad-title");
const sub = document.getElementById("pad-sub");
const roundsEl = document.getElementById("rounds");
const lastEl = document.getElementById("last");
const avgEl = document.getElementById("avg");
const bestEl = document.getElementById("best");

// idle -> waiting -> go -> (result | early) -> waiting ... -> done
let state = "idle";
let times = [];
let timer = null;
let goAt = 0;

const fmt = (ms) => `${Math.round(ms)} ms`;
const average = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function loadBest() {
  const v = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

function showBest() {
  const best = loadBest();
  bestEl.textContent = best ? fmt(best) : "–";
}

function setPad(cls, big, small) {
  pad.className = cls;
  title.textContent = big;
  sub.textContent = small;
}

function renderRounds() {
  roundsEl.replaceChildren(
    ...times.map((t, i) => {
      const s = document.createElement("span");
      s.textContent = `#${i + 1}: ${fmt(t)}`;
      return s;
    })
  );
  lastEl.textContent = times.length ? fmt(times[times.length - 1]) : "–";
  avgEl.textContent = times.length ? fmt(average(times)) : "–";
}

function startRound() {
  state = "waiting";
  setPad("waiting", "Wait for green…", `Round ${times.length + 1} of ${ROUNDS}`);
  const wait = MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS);
  timer = setTimeout(() => {
    state = "go";
    goAt = performance.now();
    setPad("go", "GO!", "Hit it now");
  }, wait);
}

function finish() {
  state = "done";
  const avg = average(times);
  const best = loadBest();
  const isRecord = !best || avg < best;
  if (isRecord) localStorage.setItem(BEST_KEY, String(avg));
  showBest();
  setPad("", `Average: ${fmt(avg)}`, isRecord ? "New best! Click to play again" : "Click to play again");
}

function press() {
  switch (state) {
    case "idle":
    case "done":
      times = [];
      renderRounds();
      startRound();
      break;
    case "waiting":
      clearTimeout(timer);
      state = "early";
      setPad("early", "Too soon!", "Click to retry this round");
      break;
    case "early":
      startRound();
      break;
    case "go": {
      times.push(performance.now() - goAt);
      renderRounds();
      if (times.length >= ROUNDS) {
        finish();
      } else {
        state = "result";
        setPad("", fmt(times[times.length - 1]), "Click for the next round");
      }
      break;
    }
    case "result":
      startRound();
      break;
  }
}

// pointerdown fires sooner than click, which matters for a reaction test.
pad.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  press();
});

document.addEventListener("keydown", (e) => {
  if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
    e.preventDefault();
    press();
  }
});

document.getElementById("reset-best").addEventListener("click", () => {
  localStorage.removeItem(BEST_KEY);
  showBest();
});

showBest();

"use strict";

const GRID = 20;                 // cells per side
const START_TICK_MS = 140;       // starting speed
const MIN_TICK_MS = 60;          // fastest speed
const SPEEDUP_PER_FOOD_MS = 3;
const BEST_KEY = "dvs-games.snake.best";

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const CELL = canvas.width / GRID;

const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");
const startBtn = document.getElementById("start");

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const KEYMAP = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

const css = getComputedStyle(document.documentElement);
const COLORS = {
  grid: css.getPropertyValue("--panel-2").trim() || "#20253d",
  snake: css.getPropertyValue("--good").trim() || "#3ddc97",
  head: "#121212",
  food: css.getPropertyValue("--bad").trim() || "#ff5d73",
};

let snake, dir, queuedDirs, food, score, tickMs, timer, running, paused;
let best = Number(localStorage.getItem(BEST_KEY)) || 0;
bestEl.textContent = best;

function reset() {
  const mid = Math.floor(GRID / 2);
  snake = [{ x: mid, y: mid }, { x: mid - 1, y: mid }, { x: mid - 2, y: mid }];
  dir = DIRS.right;
  queuedDirs = [];
  score = 0;
  tickMs = START_TICK_MS;
  scoreEl.textContent = "0";
  placeFood();
}

function placeFood() {
  const free = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (!snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
    }
  }
  food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

// Queue turns so two quick key presses between ticks both register,
// and ignore a turn straight back into the snake's own neck.
function turn(name) {
  if (!running || paused) return;
  const next = DIRS[name];
  const last = queuedDirs.length ? queuedDirs[queuedDirs.length - 1] : dir;
  if (next.x === -last.x && next.y === -last.y) return;
  if (next === last) return;
  if (queuedDirs.length < 3) queuedDirs.push(next);
}

function tick() {
  if (queuedDirs.length) dir = queuedDirs.shift();
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  const hitWall = head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID;
  const willEat = food && head.x === food.x && head.y === food.y;
  // The tail moves away this tick unless we eat, so it's safe to move into it.
  const body = willEat ? snake : snake.slice(0, -1);
  const hitSelf = body.some((s) => s.x === head.x && s.y === head.y);

  if (hitWall || hitSelf) return gameOver();

  snake.unshift(head);
  if (willEat) {
    score += 1;
    scoreEl.textContent = String(score);
    tickMs = Math.max(MIN_TICK_MS, tickMs - SPEEDUP_PER_FOOD_MS);
    placeFood();
    if (!food) return gameOver(true);
  } else {
    snake.pop();
  }

  draw();
  timer = setTimeout(tick, tickMs);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = COLORS.grid;
  for (let y = 0; y < GRID; y++) {
    for (let x = (y % 2); x < GRID; x += 2) {
      ctx.globalAlpha = 0.35;
      ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
  ctx.globalAlpha = 1;

  if (food) {
    ctx.fillStyle = COLORS.food;
    ctx.beginPath();
    ctx.arc((food.x + 0.5) * CELL, (food.y + 0.5) * CELL, CELL * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  snake.forEach((s, i) => {
    ctx.fillStyle = i === 0 ? COLORS.head : COLORS.snake;
    const pad = 1.5;
    ctx.beginPath();
    ctx.roundRect(s.x * CELL + pad, s.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 5);
    ctx.fill();
  });
}

function showOverlay(titleText, subText, buttonText) {
  overlayTitle.textContent = titleText;
  overlaySub.textContent = subText;
  startBtn.textContent = buttonText;
  overlay.hidden = false;
  startBtn.focus();
}

function start() {
  clearTimeout(timer);
  reset();
  running = true;
  paused = false;
  overlay.hidden = true;
  draw();
  timer = setTimeout(tick, tickMs);
}

function togglePause() {
  if (!running) return;
  paused = !paused;
  if (paused) {
    clearTimeout(timer);
    showOverlay("Paused", `Score: ${score}`, "Resume");
  } else {
    overlay.hidden = true;
    timer = setTimeout(tick, tickMs);
  }
}

function gameOver(won = false) {
  running = false;
  clearTimeout(timer);
  draw();
  let sub = `Score: ${score}`;
  if (score > best) {
    best = score;
    localStorage.setItem(BEST_KEY, String(best));
    bestEl.textContent = String(best);
    sub += " (new best!)";
  }
  showOverlay(won ? "You filled the board!" : "Game over", sub, "Play again");
}

startBtn.addEventListener("click", () => (paused ? togglePause() : start()));

document.addEventListener("keydown", (e) => {
  if (KEYMAP[e.code]) {
    e.preventDefault();
    turn(KEYMAP[e.code]);
  } else if (e.code === "Space") {
    e.preventDefault();
    if (running) togglePause();
    else start();
  }
});

document.querySelectorAll(".dpad button").forEach((b) => {
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    turn(b.dataset.dir);
  });
});

// Swipe on the board.
let touchStart = null;
canvas.addEventListener("pointerdown", (e) => {
  touchStart = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", (e) => {
  if (!touchStart) return;
  const dx = e.clientX - touchStart.x;
  const dy = e.clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
  if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? "right" : "left");
  else turn(dy > 0 ? "down" : "up");
});

reset();
draw();

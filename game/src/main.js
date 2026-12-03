// Ember Circuit — boot and the one loop. Input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is there. The
// game moves between five screens: title, countdown, play, paused and results.
//
// ?seed=N fixes the track decorations and the rivals' jitter. ?shot=start|
// play|battle|end (with &seed=N) stages that scene instead of running the
// loop, paints it until the camera has settled on the player, and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, COUNTDOWN_SECONDS, LAPS, STEP } from './config.js';
import { buildResults, createRace, EVENT_FINISH, EVENT_LAP, formatTime, resetRace, stepRace } from './car.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace();
const renderer = createRenderer(canvas);
const audio = createAudio();
void seed; // ?seed=N is accepted for reproducible shots; the track is fixed.

function readBest() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '', 10);
    return Number.isFinite(value) && value > 0 ? value : Infinity;
  } catch {
    return Infinity;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  const player = race.cars.find((c) => c.isPlayer);
  const best = player.lapTimes.length > 0 ? Math.min(...player.lapTimes) * 1000 : readBest();
  const results = scene.screen === SCREEN_RESULTS ? buildResults(race) : null;
  let painted = 0;
  function paint() {
    renderer.draw({ race, screen: scene.screen, countdown: scene.countdown ?? 'GO', countdownSec: scene.countdownSec ?? 0, results, bestLapMs: best });
    painted += 1;
    // The camera eases toward the player, so paint enough frames for it to
    // settle on the scene before the screenshot is taken.
    if (painted < 40) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let results = null;
  let countdown = COUNTDOWN_SECONDS;
  let countdownShown = COUNTDOWN_SECONDS;
  let accumulator = 0;
  let last = performance.now();
  let button = null;

  function announce(message) {
    status.textContent = message;
  }

  function startCountdown() {
    resetRace(race);
    results = null;
    countdown = COUNTDOWN_SECONDS;
    countdownShown = COUNTDOWN_SECONDS;
    screen = SCREEN_COUNTDOWN;
    audio.unlock();
    audio.countdownBeep(false);
    announce('Ready. Three, two, one, go.');
  }

  function finishRace() {
    results = buildResults(race);
    screen = SCREEN_RESULTS;
    const player = race.cars.find((c) => c.isPlayer);
    if (player.lapTimes.length > 0) {
      const bestLap = Math.min(...player.lapTimes) * 1000;
      if (bestLap < best) {
        best = bestLap;
        saveBest(best);
      }
    }
    audio.finishBeep();
    const row = results.find((r) => r.isPlayer);
    announce(`Race over. You finished ${row.position} of 4. Best lap ${formatTime(best)}.`);
  }

  function insideButton(click) {
    return button !== null && click.x >= button.x && click.x <= button.x + button.w && click.y >= button.y && click.y <= button.y + button.h;
  }

  function handleActions() {
    const actions = input.takeActions();
    const clicks = input.takeClicks();
    const clickedButton = clicks.some(insideButton);
    if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM || clickedButton)) {
      startCountdown();
    } else if (screen === SCREEN_RESULTS && (actions & ACTION_CONFIRM || clickedButton)) {
      startCountdown();
    } else if (screen === SCREEN_PLAY && actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED && (actions & (ACTION_PAUSE | ACTION_CONFIRM) || clickedButton)) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    } else if (screen === SCREEN_COUNTDOWN && actions & ACTION_PAUSE) {
      screen = SCREEN_TITLE;
      announce('Ember Circuit. Press Enter or click to start.');
    }
  }

  function step() {
    const player = race.cars.find((c) => c.isPlayer);
    if (screen === SCREEN_TITLE) return;
    if (screen === SCREEN_COUNTDOWN) {
      countdown -= STEP;
      const shown = Math.ceil(countdown);
      if (shown !== countdownShown && shown > 0) {
        countdownShown = shown;
        audio.countdownBeep(false);
      }
      if (countdown <= 0) {
        screen = SCREEN_PLAY;
        audio.countdownBeep(true);
        announce('Go!');
      }
      return;
    }
    const events = stepRace(race, input.driving(), STEP);
    if (events & EVENT_LAP) {
      const lap = player.lapsDone;
      if (lap < LAPS) {
        audio.lapBeep();
        announce(`Lap ${lap + 1} of ${LAPS}.`);
      }
    }
    if (events & EVENT_FINISH) finishRace();
    audio.setEngine(Math.min(player.speed / player.topSpeed, 1), Math.abs(player.slip) > 0.22 && player.speed > 340);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const countdownText = screen === SCREEN_COUNTDOWN ? (countdown > 0 ? String(Math.ceil(countdown)) : 'GO') : 'GO';
    button = renderer.draw({ race, screen, countdown: countdownText, countdownSec: screen === SCREEN_COUNTDOWN ? countdown : 0, results, bestLapMs: best });
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Circuit. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

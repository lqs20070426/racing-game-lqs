// The screenshot scenes behind ?shot=start|play|battle|end. Each one plays the
// real rules forward from a fresh grid for a fixed number of steps, the
// player's car driven by the same autopilot as the rivals, so the frame is
// what a short race really looks like and the same seed always gives the same
// frame. The start scene is the lights over the grid, play is a mid-race pack
// at its closest, battle is a later, closer fight, and end is the results
// screen after three laps.
import { LAPS, STEP } from './config.js';
import { resetRace, stepRace } from './car.js';
import { driveAutopilot } from './opponents.js';
import { SCREEN_COUNTDOWN, SCREEN_PLAY, SCREEN_RESULTS } from './render.js';

const SAMPLE = STEP;
/** How long each scene races before the frame is taken. */
const PLAY_FROM_SECONDS = 20;
const PLAY_TO_SECONDS = 45;
const BATTLE_FROM_SECONDS = 45;
const BATTLE_TO_SECONDS = 75;
const END_LIMIT_SECONDS = 300;
/** How often the pack's spread is checked while hunting its closest moment. */
const CHECK_EVERY_STEPS = 30;

/** One autopilot step of the whole race. */
function raceStep(race) {
  const player = race.cars.find((c) => c.isPlayer);
  const controls = driveAutopilot(player, race, SAMPLE);
  stepRace(race, controls, SAMPLE);
}

/**
 * Drive the player's car with the autopilot for `seconds` of race time, or
 * until the player finishes. Returns true when the race is over.
 */
function raceForward(race, seconds) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    raceStep(race);
    if (race.over) return true;
  }
  return race.over;
}

/** How far the field has strung out: first car to last car, in track metres. */
function spreadOf(race) {
  const progress = race.cars.map((car) => car.progress);
  return Math.max(...progress) - Math.min(...progress);
}

/**
 * Race from `fromSeconds` to `toSeconds`, remember when the four cars were
 * closest together, then race again from the grid to that moment, so the
 * frame shows the pack as a pack instead of four cars on their own. The
 * physics is deterministic, so the second run lands on the same moment; only
 * the smoke puffs differ, and they never move a car.
 */
function raceToClosestPack(race, fromSeconds, toSeconds) {
  raceForward(race, fromSeconds);
  let bestTime = race.time;
  let bestSpread = spreadOf(race);
  const totalSteps = Math.floor((toSeconds - fromSeconds) / SAMPLE);
  for (let i = 0; i < totalSteps; i += 1) {
    raceStep(race);
    if (race.over) break;
    if ((i + 1) % CHECK_EVERY_STEPS === 0) {
      const spread = spreadOf(race);
      if (spread < bestSpread) {
        bestSpread = spread;
        bestTime = race.time;
      }
    }
  }
  resetRace(race);
  raceForward(race, bestTime);
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * Any name that is not play, battle or end is the start scene: the cars on
 * the grid under the gantry, all three red lights lit and the big 1 — a
 * start that reads as a start, not cars already at speed.
 */
export function stageShot(name, race) {
  resetRace(race);
  if (name === 'play') {
    raceToClosestPack(race, PLAY_FROM_SECONDS, PLAY_TO_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'battle') {
    raceToClosestPack(race, BATTLE_FROM_SECONDS, BATTLE_TO_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    const finished = raceForward(race, END_LIMIT_SECONDS);
    return { screen: finished ? SCREEN_RESULTS : SCREEN_PLAY };
  }
  return { screen: SCREEN_COUNTDOWN, countdown: '1', countdownSec: 0.9 };
}

export { LAPS };

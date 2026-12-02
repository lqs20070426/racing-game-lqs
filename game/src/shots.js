// The screenshot scenes behind ?shot=start|play|battle|end. Each one plays the
// real rules forward from a fresh grid for a fixed number of steps, the
// player's car driven by the same autopilot as the rivals, so the frame is
// what a short race really looks like and the same seed always gives the same
// frame. The start scene is the green light, play is a mid-race pack, battle
// is a later, closer fight, and end is the results screen after three laps.
import { LAPS, STEP } from './config.js';
import { resetRace, stepRace } from './car.js';
import { driveAutopilot } from './opponents.js';
import { SCREEN_PLAY, SCREEN_RESULTS } from './render.js';

const SAMPLE = STEP;
/** How long each scene races before the frame is taken. */
const START_SECONDS = 1.6;
const PLAY_SECONDS = 30;
const BATTLE_SECONDS = 52;
const END_LIMIT_SECONDS = 300;

/**
 * Drive the player's car with the autopilot for `seconds` of race time, or
 * until the player finishes. Returns true when the race is over.
 */
function raceForward(race, seconds) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const player = race.cars.find((c) => c.isPlayer);
    const controls = driveAutopilot(player, race, SAMPLE);
    stepRace(race, controls, SAMPLE);
    if (race.over) return true;
  }
  return race.over;
}

/**
 * Set `race` to the named scene and return the screen to draw over it.
 * Any name that is not play, battle or end is the start scene.
 */
export function stageShot(name, race) {
  resetRace(race);
  if (name === 'play') {
    raceForward(race, PLAY_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'battle') {
    raceForward(race, BATTLE_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    const finished = raceForward(race, END_LIMIT_SECONDS);
    return { screen: finished ? SCREEN_RESULTS : SCREEN_PLAY };
  }
  raceForward(race, START_SECONDS);
  return { screen: SCREEN_PLAY };
}

export { LAPS };

// Ember Circuit — the embers the circuit is named for. A hundred tiny
// motes drift up over the whole world, swaying and twinkling, so the track
// reads as an ember-lit place in every frame and not just a green field
// with an orange car. They are pure decoration and never move a car.
//
// Every ember's place is a pure function of the race clock: a home spot
// fixed at build time, a slow rise, a sideways sway and a brightness
// pulse, all from one seed. The same race time always shows the same
// embers, so a screenshot staged from a race is reproducible, and a live
// race sees them drift and breathe.
import { WORLD } from './config.js';
import { createRandom } from './random.js';

const COUNT = 110;
const SEED = 20261204;

/** One ember: where it starts, how fast it rises, how it sways and glows. */
const EMBERS = (() => {
  const random = createRandom(SEED);
  const list = [];
  for (let i = 0; i < COUNT; i += 1) {
    list.push({
      x: random.range(0, WORLD.width),
      y: random.range(0, WORLD.height),
      rise: random.range(14, 42),
      sway: random.range(8, 26),
      swaySpeed: random.range(0.4, 1.1),
      phase: random.range(0, Math.PI * 2),
      r: random.range(1.6, 4.2),
      twinkle: random.range(0.6, 1.6),
    });
  }
  return list;
})();

/** Where ember `i` is at race time `t` (seconds), and how bright it burns. */
export function emberAt(i, t) {
  const e = EMBERS[i];
  const x = e.x + Math.sin(t * e.swaySpeed + e.phase) * e.sway;
  // Rise forever, wrapping back to the bottom of the world.
  const y = (((e.y - e.rise * t) % WORLD.height) + WORLD.height) % WORLD.height;
  const glow = 0.55 + 0.45 * Math.sin(t * e.twinkle + e.phase);
  return { x, y, r: e.r, glow };
}

export const EMBER_COUNT = COUNT;

// Ember Circuit — the cars and the race. A car is a velocity-vector body: the
// engine pushes along its nose, steering turns the nose, and grip drags the
// velocity back onto the nose. Loosen the grip at speed and the tail steps out:
// that slip is the drift the renderer draws as skid marks and the audio hears
// as a squeal. The same step runs the player and the rivals.
import { CAR, GRASS, LAPS, PLAYER, RIVALS, ROAD_DRAG } from './config.js';
import { LENGTH, gridSlots, nearest } from './track.js';
import { driveAI } from './opponents.js';
import { DUST, SMOKE, makePuff, updateParticles } from './particles.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;

/** A car on the grid: position, motion, race state and lap times. */
export function createCar(def, slot) {
  return {
    name: def.name,
    color: def.color,
    dark: def.dark,
    shape: def.shape ?? 'ember',
    corner: def.corner ?? 1,
    isPlayer: def.name === PLAYER.name,
    topSpeed: def.topSpeed,
    accel: def.accel,
    skill: def.skill ?? 1,
    offset: def.offset ?? 0,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    slip: 0,
    braking: false,
    offTrack: false,
    hint: 0,
    s: 0,
    progress: 0,
    crossings: 0,
    lapsDone: 0,
    lapStart: 0,
    lapTimes: [],
    finished: false,
    finishTime: 0,
    progress: 0,
  };
}

/** Four cars on the grid: pole Vex, Juno, the player, then Mira. */
export function createRace() {
  const slots = gridSlots();
  const defs = [RIVALS[0], RIVALS[1], PLAYER, RIVALS[2]];
  const cars = defs.map((def, i) => createCar(def, slots[i]));
  for (const car of cars) {
    const near = nearest(car.x, car.y, 0);
    car.hint = near.index;
    car.s = near.s;
    // No crossing yet: progress sits just short of zero, pole ahead of the
    // back row, and the first line crossing brings it to zero and starts lap 1.
    car.progress = near.s - LENGTH;
  }
  return { cars, time: 0, over: false, skids: [], particles: [], flash: null };
}

/** Put every car back on the grid and clear the race clock. */
export function resetRace(race) {
  const fresh = createRace();
  race.cars = fresh.cars;
  race.time = 0;
  race.over = false;
  race.skids = [];
  race.particles = [];
}

/** Signed smallest angle from a to b, in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * One physics step for one car. `controls` is { steer (-1..1), throttle (0..1),
 * brake (0..1) }. Returns an event mask (EVENT_LAP when a lap line is crossed,
 * EVENT_FINISH when the car completes its last lap).
 */
export function stepCar(car, controls, dt, race) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // How fast the car is moving along its nose (signed).
  let forward = car.vx * fx + car.vy * fy;
  const near = nearest(car.x, car.y, car.hint);
  car.hint = near.index;
  car.offTrack = near.distance > 90 - 8;

  // Engine and brakes push straight along the nose.
  const top = car.offTrack ? GRASS.maxSpeed : car.topSpeed;
  if (controls.throttle > 0 && forward < top) {
    car.vx += fx * car.accel * controls.throttle * dt;
    car.vy += fy * car.accel * controls.throttle * dt;
    forward += car.accel * controls.throttle * dt;
  }
  if (controls.brake > 0) {
    if (forward > 0) {
      car.vx -= fx * 1050 * controls.brake * dt;
      car.vy -= fy * 1050 * controls.brake * dt;
      forward -= 1050 * controls.brake * dt;
    } else {
      car.vx -= fx * 320 * controls.brake * dt;
      car.vy -= fy * 320 * controls.brake * dt;
      forward -= 320 * controls.brake * dt;
    }
  }
  if (forward < -200) {
    car.vx -= fx * (forward + 200);
    car.vy -= fy * (forward + 200);
    forward = -200;
  }
  // Over the top speed the engine gives up and drag pulls the car back.
  if (forward > top) {
    const excess = forward - top;
    car.vx -= fx * excess * Math.min(1, 2.4 * dt);
    car.vy -= fy * excess * Math.min(1, 2.4 * dt);
    forward -= excess * Math.min(1, 2.4 * dt);
  }

  // Steering bites harder the faster the car goes, then washes out near the top.
  const steerAuthority = Math.min(Math.abs(forward) / 240, 1) * (1 - 0.35 * Math.min(Math.abs(forward) / car.topSpeed, 1));
  car.angle += controls.steer * 2.7 * steerAuthority * dt * Math.sign(forward || 1);
  car.steer = controls.steer;
  // The brake lights read while the driver is on the brakes and the car is
  // still moving forward; reversing out of a spin shows no lights.
  car.braking = controls.brake > 0 && forward > 40;

  // Grip: the nose turns, the velocity follows. Split the velocity into the
  // part along the new nose and the sideways slide, and let the grip eat the
  // slide. At high speed with hard steering the grip loosens and the tail
  // steps out — that slide is the drift.
  const drifting = Math.abs(controls.steer) > 0.75 && Math.abs(forward) > 340 && !car.offTrack;
  const grip = car.offTrack ? GRASS.grip : drifting ? 3.2 : 8.5;
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const along = car.vx * nfx + car.vy * nfy;
  let latX = car.vx - nfx * along;
  let latY = car.vy - nfy * along;
  const keep = Math.max(0, 1 - grip * dt);
  latX *= keep;
  latY *= keep;
  car.vx = nfx * along + latX;
  car.vy = nfy * along + latY;
  // Rolling drag, heavier on the grass.
  const drag = car.offTrack ? GRASS.drag : ROAD_DRAG;
  car.vx -= car.vx * drag * dt;
  car.vy -= car.vy * drag * dt;

  const prevX = car.x;
  const prevY = car.y;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  // Slip angle: how far the motion points away from the nose.
  car.slip = angleDiff(car.angle, Math.atan2(car.vy, car.vx)) * (car.speed > 60 ? 1 : 0);

  // Skid marks from the rear wheels while the tail is out.
  if (drifting && Math.abs(car.slip) > 0.22 && race.skids.length < 900) {
    const bx = car.x - nfx * CAR.length * 0.42;
    const by = car.y - nfy * CAR.length * 0.42;
    const px = -nfy;
    const py = nfx;
    for (const side of [-1, 1]) {
      race.skids.push({
        x1: bx + px * CAR.width * 0.36 * side,
        y1: by + py * CAR.width * 0.36 * side,
        x2: prevX - nfx * CAR.length * 0.42 + px * CAR.width * 0.36 * side,
        y2: prevY - nfy * CAR.length * 0.42 + py * CAR.width * 0.36 * side,
        age: 0,
      });
    }
  }
  // Smoke from a drifting tail, dust from a car off the asphalt: the drift
  // and the scrape read without sound. One puff a step at most, per car.
  if (race.particles && race.particles.length < 420) {
    const bx = car.x - nfx * CAR.length * 0.42;
    const by = car.y - nfy * CAR.length * 0.42;
    if (drifting && Math.abs(car.slip) > 0.22) {
      race.particles.push(makePuff(bx, by, -car.vx * 0.12, -car.vy * 0.12, SMOKE));
    } else if (car.offTrack && car.speed > 150) {
      race.particles.push(makePuff(bx, by, -car.vx * 0.08, -car.vy * 0.08, DUST));
    }
  }

  // Lap counting by line crossings, not by distance alone: the cars start just
  // behind the line, so the first crossing only begins lap 1 — the next three
  // complete the race. Progress is laps completed times the lap length plus
  // the arc distance past the line, so it never jumps when the arc wraps.
  const prevS = car.s;
  car.s = near.s;
  let events = 0;
  if (prevS > LENGTH * 0.85 && car.s < LENGTH * 0.15) {
    car.crossings += 1;
    if (car.crossings === 1) {
      car.lapStart = race.time;
    } else {
      car.lapsDone = car.crossings - 1;
      car.lapTimes.push(race.time - car.lapStart);
      car.lapStart = race.time;
      events |= EVENT_LAP;
      if (car.lapsDone >= LAPS) {
        car.finished = true;
        car.finishTime = race.time;
        events |= EVENT_FINISH;
      }
    }
  } else if (prevS < LENGTH * 0.15 && car.s > LENGTH * 0.85 && car.crossings > 0) {
    // Crossed the line backwards: undo the crossing, never below the start.
    car.crossings -= 1;
    if (car.crossings >= 1) {
      car.lapsDone = car.crossings - 1;
      car.lapTimes.pop();
      car.lapStart = race.time;
    }
  }
  car.progress = (car.crossings - 1) * LENGTH + car.s;
  return events;
}

/** Cars in race order: furthest along wins. Ties break by arc distance. */
export function raceOrder(cars) {
  return [...cars].sort((a, b) => b.progress - a.progress || b.s - a.s);
}

/** 1-based position of `car` in the field. */
export function positionOf(race, car) {
  return raceOrder(race.cars).indexOf(car) + 1;
}

/**
 * Advance the whole race one step. The player takes `playerControls`; the
 * rivals drive themselves. Returns an event mask for the player car.
 */
export function stepRace(race, playerControls, dt) {
  race.time += dt;
  let events = 0;
  const player = race.cars.find((c) => c.isPlayer);
  const before = positionOf(race, player);
  for (const car of race.cars) {
    const controls = car.isPlayer ? playerControls : driveAI(car, race, dt);
    const e = stepCar(car, controls, dt, race);
    if (car.isPlayer) events |= e;
  }
  // A place gained is worth a shout: the overtake flash the renderer draws.
  const after = positionOf(race, player);
  if (after < before) {
    race.flash = { text: `OVERTAKE!  P${after}`, until: race.time + 2.2 };
  }
  // Skid marks fade out over six seconds.
  for (let i = race.skids.length - 1; i >= 0; i -= 1) {
    race.skids[i].age += dt;
    if (race.skids[i].age > 6) race.skids.splice(i, 1);
  }
  // Smoke and dust fade within a couple of seconds.
  if (race.particles) updateParticles(race.particles, dt);
  if (race.cars.find((c) => c.isPlayer).finished) race.over = true;
  return events;
}

/** Milliseconds as M:SS.mmm, for lap times. */
export function formatTime(ms) {
  if (!Number.isFinite(ms)) return '--:--.---';
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Race results once the player has finished: every car, ordered, with times. */
export function buildResults(race) {
  const rows = raceOrder(race.cars).map((car, i) => {
    let time = car.finishTime * 1000;
    if (!car.finished) {
      // Projected: the distance still to cover at the car's recent pace.
      const remaining = LAPS * LENGTH - car.progress;
      const pace = Math.max(car.speed, 120);
      time = race.time * 1000 + (remaining / pace) * 1000;
    }
    return {
      position: i + 1,
      name: car.name,
      color: car.color,
      isPlayer: car.isPlayer,
      time,
      gap: '',
      bestLap: car.lapTimes.length > 0 ? Math.min(...car.lapTimes) * 1000 : Infinity,
    };
  });
  // Every gap is measured against the winner, never against the player, so
  // the row of a 2nd-placed player reads +0:01.519, not +0:00.000.
  const winnerTime = rows[0].time;
  for (const row of rows) {
    if (row.position > 1) row.gap = `+${formatTime(row.time - winnerTime)}`;
  }
  return rows;
}

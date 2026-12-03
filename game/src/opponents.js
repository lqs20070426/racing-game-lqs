// Ember Circuit — the rival drivers. Each one chases a point up the road on its
// own line (its lateral offset), brakes for the corner it can see coming, and
// eases off or presses on so the field never strings out: a rival a long way
// behind the player finds a little extra pace, one a long way ahead loses a
// little, and the pack stays a race instead of a parade.
import { pointAt, tangentAt, turnAhead } from './track.js';
import { angleDiff } from './car.js';

/**
 * Controls for one rival this step: { steer (-1..1), throttle (0..1), brake }.
 * `race` gives the field, so the driver can see the car ahead and the player.
 */
export function driveAI(car, race, dt) {
  void dt;
  const lookahead = 150 + car.speed * 0.42;
  const targetS = car.s + lookahead;
  const target = pointAt(targetS);
  const heading = tangentAt(targetS);
  const nx = -Math.sin(heading);
  const ny = Math.cos(heading);
  // Aim for the point ahead, shifted onto this car's own line.
  const aimX = target.x + nx * car.offset;
  const aimY = target.y + ny * car.offset;
  const wantAngle = Math.atan2(aimY - car.y, aimX - car.x);
  let steer = angleDiff(car.angle, wantAngle) * 2.4;
  steer = Math.max(-1, Math.min(1, steer));

  // Corner speed: the sharper the turn ahead, the slower the target. Each
  // rival brakes for corners its own way: Vex carries the most speed in,
  // Mira the least, so the cars do not all drive the same line.
  const turn = turnAhead(car.s + 60, 300);
  let targetSpeed = car.topSpeed * (1 - Math.min(turn / 1.5, 0.62)) * (car.corner ?? 1);
  // The hairpins want a real brake, not a lift.
  if (turn > 1.1) targetSpeed = Math.min(targetSpeed, 300);

  // Rubber band: keep the field close for the whole race. A rival a long way
  // behind the player finds extra pace, one a long way ahead loses some, so
  // the pack stays a race instead of a parade — and the standings panel
  // shows gaps in tenths, not seconds.
  const player = race.cars.find((c) => c.isPlayer);
  if (player) {
    const gap = player.progress - car.progress;
    if (gap > 350) targetSpeed *= 1.1;
    else if (gap < -350) targetSpeed *= 0.9;
  }

  // Don't run into the car ahead: lift when a bumper is right in front.
  let throttle = 1;
  let brake = 0;
  for (const other of race.cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = Math.abs(-dx * Math.sin(car.angle) + dy * Math.cos(car.angle));
    if (ahead > 0 && ahead < 78 && side < 34) {
      targetSpeed = Math.min(targetSpeed, other.speed * 0.92 + 40);
    }
  }

  if (car.speed < targetSpeed) {
    throttle = 1;
    brake = 0;
  } else if (car.speed > targetSpeed + 60) {
    throttle = 0;
    brake = 0.9;
  } else {
    throttle = 0.35;
    brake = 0;
  }

  // A spin or a bad line: crawl back onto the road instead of sitting still.
  if (car.speed < 40 && car.offTrack) {
    throttle = 1;
    steer = Math.max(-1, Math.min(1, angleDiff(car.angle, tangentAt(car.s)) * 2));
  }

  return { steer, throttle, brake };
}

/** The same driver, used as the autopilot for the player's car in screenshots. */
export function driveAutopilot(car, race, dt) {
  return driveAI(car, race, dt);
}

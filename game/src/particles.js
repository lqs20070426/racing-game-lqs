// Ember Circuit — the puffs a car leaves behind. A drifting car sheds pale
// tyre smoke from its rear wheels, a car off the asphalt kicks up dust, and
// both fade within a couple of seconds. Particles are pure decoration: they
// never move a car, so a screenshot with smoke in it is still real gameplay.
//
// A particle is { x, y, vx, vy, r, age, life, shade } where shade 0 is tyre
// smoke and 1 is dust; the renderer draws it as a soft grey or tan circle.
export const SMOKE = 0;
export const DUST = 1;

/** One puff at (x, y), drifting with (vx, vy), growing as it ages. */
export function makePuff(x, y, vx, vy, shade) {
  return {
    x,
    y,
    vx,
    vy,
    r: 5 + Math.random() * 4,
    age: 0,
    life: 1.1 + Math.random() * 0.7,
    shade,
  };
}

/**
 * Age every particle by dt and drop the spent ones. A race holds at most a
 * few hundred puffs; the cap keeps a long drift from growing the list.
 */
export function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.4 * dt;
    p.vy *= 1 - 1.4 * dt;
  }
  if (particles.length > 420) particles.splice(0, particles.length - 420);
}

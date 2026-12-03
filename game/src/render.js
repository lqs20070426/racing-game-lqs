// Ember Circuit — everything the eye sees. The track is painted once onto an
// offscreen canvas (grass, kerbs, asphalt, start line, gantry, grandstands,
// tyre stacks, corner names, trees), and each frame draws that painting
// through a camera that follows the player's car, then the skid marks, the
// cars, the speed lines, the HUD and the screens. Nothing here moves the
// game; it only shows it.
//
// The four cars are told apart by silhouette, not just by colour: the
// player's ember car carries a rear spoiler, Vex is a long-nose dart, Juno
// a short hatch, Mira a wide glider with a roof fin.
import { CAMERA, CAR, LAPS, TRACK_HALF, TRACK_WIDTH, WORLD } from './config.js';
import { CENTRELINE, decorations, nearest, pointAt, startLine } from './track.js';
import { createRandom } from './random.js';
import { formatTime, positionOf, raceOrder } from './car.js';
import { DUST } from './particles.js';
import { EMBER_COUNT, emberAt } from './embers.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const ORDINALS = ['1st', '2nd', '3rd', '4th'];
const KMH_PER_PX = 0.375;

/** Rounded-rectangle path, for panels and buttons. */
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The centreline as one canvas path, reused for every stroke of the track. */
function trackPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(CENTRELINE[0].x, CENTRELINE[0].y);
  for (let i = 1; i < CENTRELINE.length; i += 1) ctx.lineTo(CENTRELINE[i].x, CENTRELINE[i].y);
  ctx.closePath();
}

/** The start gantry: two posts and a beam across the track carrying the name,
 * set just before the line so the checkers stay uncovered. */
function paintGantry(ctx) {
  const line = startLine();
  const dx = Math.cos(line.angle);
  const dy = Math.sin(line.angle);
  const nx = -dy;
  const ny = dx;
  const post = TRACK_HALF + 34;
  const beamH = 26;
  ctx.save();
  ctx.translate(line.x - dx * 44, line.y - dy * 44);
  ctx.rotate(line.angle);
  // Posts, just outside the kerbs.
  ctx.fillStyle = '#20242a';
  ctx.fillRect(-14, -post - 8, 28, 16);
  ctx.fillRect(-14, post - 8, 28, 16);
  // Beam across the road, with the circuit name on it.
  ctx.fillStyle = '#20242a';
  ctx.fillRect(-16, -post, 32, post * 2);
  ctx.fillStyle = '#ff5a2a';
  ctx.fillRect(-16, -post, 32, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(0, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('EMBER CIRCUIT', 0, 1);
  ctx.restore();
  ctx.restore();
}

/** Grandstands with a crowd in them, and tyre stacks at the corners. */
function paintTrackside(ctx, decor, random) {
  // Grandstands: a dark base, a roof stripe, and rows of coloured dots for
  // the crowd, so the straight feels watched.
  const crowd = ['#ffd34d', '#e8ebef', '#ff5a2a', '#2f7fe0', '#8b46d6', '#7ddc5a'];
  for (const stand of decor.stands) {
    ctx.fillStyle = '#23282e';
    rr(ctx, stand.x, stand.y, stand.w, stand.h, 6);
    ctx.fill();
    ctx.fillStyle = '#ff5a2a';
    ctx.fillRect(stand.x + 6, stand.y + 6, stand.w - 12, 7);
    for (let row = 0; row < stand.rows; row += 1) {
      const y = stand.y + 22 + row * 14;
      for (let x = stand.x + 12; x < stand.x + stand.w - 10; x += 13) {
        ctx.fillStyle = crowd[Math.floor(random.next() * crowd.length)];
        ctx.beginPath();
        ctx.arc(x, y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Tyre stacks: three dark rings with a pale hub, piled at the corner exits.
  for (const tyre of decor.tyres) {
    ctx.fillStyle = '#191919';
    ctx.beginPath();
    ctx.arc(tyre.x, tyre.y, tyre.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#333333';
    ctx.beginPath();
    ctx.arc(tyre.x, tyre.y, tyre.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#555555';
    ctx.beginPath();
    ctx.arc(tyre.x, tyre.y, tyre.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Corner names, painted on the grass in quiet capitals.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const sign of decor.signs) {
    ctx.fillText(sign.text, sign.x, sign.y);
  }
}

/** Paint the whole world once: grass, runoff, kerbs, asphalt, start line, trees. */
function paintTrack(random) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');

  // Grass, with mown patches for texture.
  ctx.fillStyle = '#4d7a38';
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = random.next() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.ellipse(random.range(0, WORLD.width), random.range(0, WORLD.height), random.range(60, 220), random.range(40, 140), random.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }

  // Sand runoff at the three hard braking zones.
  const decor = decorations(random);
  for (const patch of decor.sand) {
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath();
    ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.ellipse(patch.x, patch.y, patch.rx * 0.8, patch.ry * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Kerbs: a white band, then red dashes over it, so the edge reads red/white.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx);
  ctx.strokeStyle = '#e8e6df';
  ctx.lineWidth = TRACK_WIDTH + 22;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#d23c2e';
  ctx.lineWidth = TRACK_WIDTH + 22;
  ctx.setLineDash([46, 46]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Asphalt, then white edge lines left by a narrower asphalt stroke.
  trackPath(ctx);
  ctx.strokeStyle = '#3a3f47';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#e8e6df';
  ctx.lineWidth = TRACK_WIDTH - 4;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#43484f';
  ctx.lineWidth = TRACK_WIDTH - 16;
  ctx.stroke();

  // Dashed centre line.
  trackPath(ctx);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 44]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish: a checkered band across the asphalt.
  const line = startLine();
  const dx = Math.cos(line.angle);
  const dy = Math.sin(line.angle);
  const nx = -dy;
  const ny = dx;
  const cols = 8;
  const rows = 2;
  const cell = TRACK_WIDTH / cols;
  const band = 22;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const along = (r - rows / 2) * band + band / 2;
      const across = (c - cols / 2) * cell + cell / 2;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(line.x + dx * along + nx * across - cell / 2, line.y + dy * along + ny * across - band / 2, cell, band);
    }
  }

  // The gantry stands over the start line, so the line means something.
  paintGantry(ctx);

  // Trees, kept off the asphalt by the decoration pass.
  for (const tree of decor.trees) {
    ctx.fillStyle = tree.shade < 0.5 ? '#2f6b2a' : '#3a7d33';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grandstands, tyre stacks and corner names sit on top of the grass.
  paintTrackside(ctx, decor, random);

  // Ember blooms: little clusters of orange on the grass, so the circuit's
  // name is in the ground as well as the air. Painted last, so the trees,
  // stands and signs keep the places the seed already gave them.
  const bloomColors = ['#ff7a2a', '#ffb02e', '#ff5a2a'];
  for (let i = 0; i < 36; i += 1) {
    const bx = random.range(80, WORLD.width - 80);
    const by = random.range(80, WORLD.height - 80);
    if (nearest(bx, by, 0).distance < TRACK_HALF + 60) continue;
    for (let k = 0; k < 3; k += 1) {
      ctx.fillStyle = bloomColors[Math.floor(random.next() * bloomColors.length)];
      ctx.beginPath();
      ctx.arc(bx + random.range(-9, 9), by + random.range(-9, 9), random.range(2, 4), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

/**
 * One car, nose along its heading, tail sliding a touch when it drifts.
 * Each shape has its own silhouette: the player's ember car wears a rear
 * spoiler, Vex is long-nosed, Juno is short, Mira is wide with a roof fin.
 */
function drawCar(ctx, car) {
  const shape = car.shape ?? 'ember';
  const length = shape === 'dart' ? CAR.length + 10 : shape === 'hatch' ? CAR.length - 8 : CAR.length;
  const width = shape === 'glider' ? CAR.width + 6 : CAR.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle + car.slip * 0.35);
  // Wheels.
  ctx.fillStyle = '#141414';
  const wl = length * 0.32;
  const ww = width * 0.5;
  for (const [wx, wy] of [[-wl, -ww], [wl, -ww], [-wl, ww], [wl, ww]]) {
    ctx.fillRect(wx - 7, wy - 4, 14, 8);
  }
  // Body: a pointed nose for the dart, a plain rounded body for the rest.
  ctx.fillStyle = car.color;
  if (shape === 'dart') {
    ctx.beginPath();
    ctx.moveTo(-length / 2, -width / 2 + 3);
    ctx.lineTo(length / 2 - 10, -width / 2);
    ctx.lineTo(length / 2, 0);
    ctx.lineTo(length / 2 - 10, width / 2);
    ctx.lineTo(-length / 2, width / 2 - 3);
    ctx.closePath();
    ctx.fill();
  } else {
    rr(ctx, -length / 2, -width / 2, length, width, 7);
    ctx.fill();
  }
  // Rear spoiler on the player's ember car; a roof fin on the glider.
  if (shape === 'ember') {
    ctx.fillStyle = car.dark;
    ctx.fillRect(-length / 2 - 2, -width / 2 - 2, 6, width + 4);
  } else if (shape === 'glider') {
    ctx.fillStyle = car.dark;
    ctx.fillRect(-length * 0.1, -2, length * 0.34, 4);
  }
  // Nose stripe and cockpit.
  ctx.fillStyle = car.dark;
  ctx.fillRect(length * 0.18, -width / 2 + 2, length * 0.22, width - 4);
  ctx.fillStyle = '#1d2733';
  rr(ctx, -length * 0.08, -width / 2 + 4, length * 0.26, width - 8, 4);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(length / 2 - 3, -width / 2 + 2, 3, 5);
  ctx.fillRect(length / 2 - 3, width / 2 - 7, 3, 5);
  // Brake lights: two red glows at the tail while the driver is braking.
  if (car.braking) {
    ctx.fillStyle = '#ff2e2e';
    ctx.fillRect(-length / 2 - 2, -width / 2 + 1, 4, 6);
    ctx.fillRect(-length / 2 - 2, width / 2 - 7, 4, 6);
  }
  // Number on the roof, so the cars tell apart at a glance.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(car.isPlayer ? '1' : car.name[0], -length * 0.28, 0);
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const trackCanvas = paintTrack(createRandom(20261203));
  let width = 0;
  let height = 0;
  let dpr = 1;
  let camX = 500;
  let camY = 1520;
  let zoom = CAMERA.zoom;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    // Only touch the backing store when the size actually changed: setting
    // canvas.width clears it, and the loop repaints every frame anyway.
    if (cw !== canvas.width || ch !== canvas.height) {
      width = w;
      height = h;
      canvas.width = cw;
      canvas.height = ch;
    }
  }
  resize();
  window.addEventListener('resize', resize);

  /** The whole circuit, shrunk into a corner box, with a dot per car. */
  function drawMinimap(race) {
    const boxW = 200;
    const boxH = 136;
    const x0 = width - boxW - 16;
    const y0 = height - boxH - 16;
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,18,0.72)';
    rr(ctx, x0, y0, boxW, boxH, 10);
    ctx.fill();
    const scale = Math.min((boxW - 24) / WORLD.width, (boxH - 24) / WORLD.height);
    const ox = x0 + (boxW - WORLD.width * scale) / 2;
    const oy = y0 + (boxH - WORLD.height * scale) / 2;
    ctx.beginPath();
    ctx.moveTo(ox + CENTRELINE[0].x * scale, oy + CENTRELINE[0].y * scale);
    for (let i = 1; i < CENTRELINE.length; i += 1) ctx.lineTo(ox + CENTRELINE[i].x * scale, oy + CENTRELINE[i].y * scale);
    ctx.closePath();
    ctx.strokeStyle = '#8b939e';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#3a3f47';
    ctx.lineWidth = 3;
    ctx.stroke();
    // A white ring where the start line is, so the map shows where a lap begins.
    const start = pointAt(0);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + start.x * scale, oy + start.y * scale, 5, 0, Math.PI * 2);
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Bottom-left: the running order with the gap to the car ahead, so a
   * screenshot shows the field is a race and not a parade. */
  function drawStandings(race) {
    const order = raceOrder(race.cars);
    const panelW = 216;
    const rowH = 26;
    const panelH = 34 + order.length * rowH;
    const x0 = 16;
    const y0 = height - panelH - 16;
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,18,0.72)';
    rr(ctx, x0, y0, panelW, panelH, 10);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#c8cdd4';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('STANDINGS', x0 + 14, y0 + 22);
    order.forEach((car, i) => {
      const y = y0 + 34 + i * rowH + 14;
      ctx.fillStyle = car.color;
      ctx.fillRect(x0 + 14, y - 12, 12, 12);
      ctx.fillStyle = car.isPlayer ? '#ffffff' : '#c8cdd4';
      ctx.font = car.isPlayer ? 'bold 16px Arial, sans-serif' : '16px Arial, sans-serif';
      ctx.fillText(`${i + 1}. ${car.name}`, x0 + 34, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#c8cdd4';
      let gap = 'LEADER';
      if (i > 0) {
        const ahead = order[i - 1];
        const seconds = (ahead.progress - car.progress) / Math.max(car.speed, 120);
        gap = `+${seconds.toFixed(1)}s`;
      }
      ctx.fillText(gap, x0 + panelW - 14, y);
      ctx.textAlign = 'left';
    });
    ctx.restore();
  }

  /** Top-left: lap and position. Top-right: speed and lap times. */
  function drawHud(race, bestLapMs) {
    const player = race.cars.find((c) => c.isPlayer);
    const pos = positionOf(race, player);
    const lap = Math.min(player.lapsDone + 1, LAPS);
    const speedKmh = Math.round(player.speed * KMH_PER_PX);
    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // Lap + position panel.
    ctx.fillStyle = 'rgba(10,14,18,0.72)';
    rr(ctx, 16, 16, 218, 108, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`LAP ${lap}/${LAPS}`, 32, 54);
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillStyle = pos === 1 ? '#ffd34d' : '#ffffff';
    ctx.fillText(ORDINALS[pos - 1], 32, 104);
    // The last lap gets its own shout.
    if (lap === LAPS && !player.finished) {
      ctx.fillStyle = '#ff5a2a';
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.fillText('FINAL LAP', 150, 54);
    }

    // Speed + times panel, with a speed bar under the number.
    ctx.fillStyle = 'rgba(10,14,18,0.72)';
    rr(ctx, width - 258, 16, 242, 108, 10);
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText(`${speedKmh}`, width - 96, 62);
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillStyle = '#c8cdd4';
    ctx.fillText('km/h', width - 32, 62);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(width - 242, 70, 210, 5);
    ctx.fillStyle = '#ff5a2a';
    ctx.fillRect(width - 242, 70, 210 * Math.min(player.speed / player.topSpeed, 1), 5);
    ctx.textAlign = 'left';
    ctx.font = '16px Arial, sans-serif';
    // Once the race is over the timer shows the last lap, not a stopped clock.
    const lapMs = player.finished && player.lapTimes.length > 0
      ? player.lapTimes[player.lapTimes.length - 1] * 1000
      : (race.time - player.lapStart) * 1000;
    ctx.fillStyle = '#c8cdd4';
    ctx.fillText(`LAP ${formatTime(lapMs)}`, width - 242, 92);
    ctx.fillText(`BEST ${formatTime(bestLapMs)}`, width - 242, 112);
    if (player.offTrack) {
      ctx.fillStyle = '#ffb02e';
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', width / 2, 44);
    }
    ctx.restore();
  }

  /** The circuit's namesake: tiny glowing motes drifting over the world,
   * drawn additively so they read as embers, not dust. */
  function drawEmbers(race) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < EMBER_COUNT; i += 1) {
      const e = emberAt(i, race.time);
      ctx.fillStyle = `rgba(255,122,42,${0.16 * e.glow})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,176,46,${0.85 * e.glow})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A gold shout when the player gains a place, fading over its last half
   * second: an overtake the screenshots can catch and the driver can feel. */
  function drawFlash(race) {
    const flash = race.flash;
    if (!flash) return;
    const left = flash.until - race.time;
    if (left <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, left / 0.5);
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 12;
    ctx.fillText(flash.text, width / 2, 92);
    ctx.restore();
  }

  /** Short white streaks at the screen edges while the car is flat out. */
  function drawSpeedLines(race) {
    const player = race.cars.find((c) => c.isPlayer);
    const ratio = player.speed / player.topSpeed;
    if (ratio < 0.62) return;
    const alpha = (ratio - 0.62) / 0.38;
    const tick = Math.floor(race.time * 24);
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * alpha})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i += 1) {
      const seed = (tick * 31 + i * 7919) % 1000;
      const edge = seed % 4;
      const along = ((seed * 37) % 1000) / 1000;
      const len = 26 + ((seed * 13) % 40);
      ctx.beginPath();
      if (edge === 0) { ctx.moveTo(along * width, 0); ctx.lineTo(along * width, len); }
      else if (edge === 1) { ctx.moveTo(along * width, height); ctx.lineTo(along * width, height - len); }
      else if (edge === 2) { ctx.moveTo(0, along * height); ctx.lineTo(len, along * height); }
      else { ctx.moveTo(width, along * height); ctx.lineTo(width - len, along * height); }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTitle(race, bestLapMs) {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,14,0.45)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText('EMBER CIRCUIT', width / 2, height * 0.3);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('3 LAPS  ·  4 CARS  ·  ONE HAIRPIN TOO MANY', width / 2, height * 0.3 + 44);
    ctx.font = '20px Arial, sans-serif';
    ctx.fillStyle = '#e8ebef';
    ctx.fillText('Arrows / WASD to drive  ·  brake early for the hairpins  ·  P to pause', width / 2, height * 0.3 + 84);
    // Start button.
    const bw = 320;
    const bh = 64;
    const bx = width / 2 - bw / 2;
    const by = height * 0.3 + 116;
    ctx.fillStyle = '#ff5a2a';
    rr(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillText('START RACE', width / 2, by + 41);
    ctx.font = '18px Arial, sans-serif';
    ctx.fillStyle = '#c8cdd4';
    ctx.fillText('or press Enter', width / 2, by + bh + 30);
    if (Number.isFinite(bestLapMs)) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillText(`BEST LAP  ${formatTime(bestLapMs)}`, width / 2, by + bh + 62);
    }
    ctx.restore();
    return { x: bx, y: by, w: bw, h: bh };
  }

  /**
   * The countdown, with the start lights above the number: three red lamps
   * that light one by one, then all green at GO — a start that reads as a
   * start even before the cars move.
   */
  function drawCountdown(number, countdownSec) {
    ctx.save();
    ctx.textAlign = 'center';
    const lit = number === 'GO' ? 0 : Math.max(0, Math.min(3, 3 - Math.ceil(countdownSec) + 1));
    const cy = height * 0.42 - 118;
    for (let i = 0; i < 3; i += 1) {
      const x = width / 2 + (i - 1) * 56;
      ctx.fillStyle = '#20242a';
      ctx.beginPath();
      ctx.arc(x, cy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = number === 'GO' ? '#7ddc5a' : i < lit ? '#ff2e2e' : '#3a1512';
      ctx.beginPath();
      ctx.arc(x, cy, 15, 0, Math.PI * 2);
      ctx.fill();
      if (number === 'GO' || i < lit) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.fillStyle = number === 'GO' ? '#7ddc5a' : '#ffffff';
    ctx.font = 'bold 150px Arial, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 24;
    ctx.fillText(number, width / 2, height * 0.42);
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.fillText('PAUSED', width / 2, height * 0.45);
    ctx.font = '22px Arial, sans-serif';
    ctx.fillStyle = '#c8cdd4';
    ctx.fillText('Press P or click to keep racing', width / 2, height * 0.45 + 44);
    ctx.restore();
  }

  function drawResults(race, results, bestLapMs) {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,14,0.6)';
    ctx.fillRect(0, 0, width, height);
    const pw = 620;
    const ph = 460;
    const px = width / 2 - pw / 2;
    const py = height / 2 - ph / 2;
    ctx.fillStyle = 'rgba(16,20,26,0.94)';
    rr(ctx, px, py, pw, ph, 16);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px Arial, sans-serif';
    ctx.fillText('RACE OVER', width / 2, py + 58);
    const playerRow = results.find((r) => r.isPlayer);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillStyle = playerRow.position === 1 ? '#ffd34d' : '#ffffff';
    ctx.fillText(`You finished ${ORDINALS[playerRow.position - 1]}`, width / 2, py + 96);
    ctx.textAlign = 'left';
    ctx.font = '20px Arial, sans-serif';
    let y = py + 140;
    for (const row of results) {
      ctx.fillStyle = row.color;
      ctx.fillRect(px + 48, y - 16, 18, 18);
      ctx.fillStyle = row.isPlayer ? '#ffffff' : '#c8cdd4';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.fillText(`${row.position}. ${row.name}`, px + 78, y);
      ctx.font = '20px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(row.position === 1 ? formatTime(row.time) : row.gap, px + pw - 48, y);
      ctx.textAlign = 'left';
      y += 36;
    }
    // The fastest lap of the whole field gets its star, whoever set it.
    const fastest = results.filter((r) => Number.isFinite(r.bestLap)).sort((a, b) => a.bestLap - b.bestLap)[0];
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 18px Arial, sans-serif';
    if (fastest) ctx.fillText(`★ Fastest lap: ${fastest.name} — ${formatTime(fastest.bestLap)}`, px + 48, y + 8);
    ctx.fillStyle = '#c8cdd4';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText(`Your best lap: ${formatTime(bestLapMs)}`, px + 48, y + 34);
    const bw = 280;
    const bh = 56;
    const bx = width / 2 - bw / 2;
    const by = py + ph - 78;
    // A checkered strip above the button, so the finish reads as a finish.
    const cell = 14;
    const stripW = bw + 80;
    for (let c = 0; c < Math.floor(stripW / cell); c += 1) {
      ctx.fillStyle = c % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(bx - 40 + c * cell, by - 30, cell, cell);
    }
    ctx.fillStyle = '#ff5a2a';
    rr(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN', width / 2, by + 37);
    ctx.restore();
    return { x: bx, y: by, w: bw, h: bh };
  }

  /**
   * Paint one frame. `view` is { race, screen, countdown, countdownSec,
   * results, bestLapMs }. Returns the clickable button rect for the title
   * and results screens, if any.
   */
  function draw(view) {
    const { race, screen } = view;
    const player = race.cars.find((c) => c.isPlayer);
    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Camera: follow the player, pull back a little at full speed, wider still
    // on the title screen so the whole circuit shape reads in one frame.
    const targetZoom = screen === SCREEN_TITLE ? CAMERA.zoomTitle : CAMERA.zoom - (CAMERA.zoom - CAMERA.zoomFast) * Math.min(player.speed / player.topSpeed, 1);
    zoom += (targetZoom - zoom) * 0.08;
    const focus = screen === SCREEN_TITLE ? pointAt(2400) : player;
    camX += (focus.x - camX) * 0.12;
    camY += (focus.y - camY) * 0.12;
    // Never show the void past the world's edge: clamp the view, or centre it
    // when the view is wider than the world (the title screen's wide shot).
    const viewW = width / zoom;
    const viewH = height / zoom;
    camX = viewW >= WORLD.width ? WORLD.width / 2 : Math.max(viewW / 2, Math.min(WORLD.width - viewW / 2, camX));
    camY = viewH >= WORLD.height ? WORLD.height / 2 : Math.max(viewH / 2, Math.min(WORLD.height - viewH / 2, camY));
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camX, -camY);

    ctx.drawImage(trackCanvas, 0, 0);
    // Skid marks, fading with age (they linger six seconds now, so a drift
    // through a corner is still there to see on the next straight).
    for (const skid of race.skids) {
      ctx.strokeStyle = `rgba(20,20,20,${0.55 * (1 - skid.age / 6)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
    // Smoke and dust puffs, swelling and fading with age.
    for (const p of race.particles ?? []) {
      const t = p.age / p.life;
      ctx.fillStyle = p.shade === DUST
        ? `rgba(201,168,106,${0.5 * (1 - t)})`
        : `rgba(232,232,232,${0.5 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + t * 1.6), 0, Math.PI * 2);
      ctx.fill();
    }
    // Rivals first, the player last so it sits on top in a pack.
    for (const car of raceOrder(race.cars)) {
      if (!car.isPlayer) drawCar(ctx, car);
    }
    drawCar(ctx, player);
    // Embers drift over the track and the cars, so the circuit's name is
    // visible in the air itself, not only on the gantry.
    drawEmbers(race);
    ctx.restore();

    drawSpeedLines(race);
    if (screen !== SCREEN_TITLE) drawHud(race, view.bestLapMs);
    if (screen !== SCREEN_TITLE && screen !== SCREEN_RESULTS) drawMinimap(race);
    if (screen === SCREEN_PLAY || screen === SCREEN_COUNTDOWN || screen === SCREEN_PAUSED) drawStandings(race);
    if (screen === SCREEN_PLAY) drawFlash(race);

    let button = null;
    if (screen === SCREEN_TITLE) button = drawTitle(race, view.bestLapMs);
    else if (screen === SCREEN_COUNTDOWN) drawCountdown(view.countdown, view.countdownSec ?? 0);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_RESULTS) button = drawResults(race, view.results, view.bestLapMs);
    return button;
  }

  return { draw, resize };
}

// Ember Circuit — everything the eye sees. The track is painted once onto an
// offscreen canvas (grass, kerbs, asphalt, start line, trees), and each frame
// draws that painting through a camera that follows the player's car, then the
// skid marks, the cars, the speed lines, the HUD and the screens. Nothing here
// moves the game; it only shows it.
import { CAMERA, CAR, LAPS, TRACK_HALF, TRACK_WIDTH, WORLD } from './config.js';
import { CENTRELINE, decorations, pointAt, startLine } from './track.js';
import { createRandom } from './random.js';
import { formatTime, positionOf, raceOrder } from './car.js';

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

  return canvas;
}

/** One car, nose along its heading, tail sliding a touch when it drifts. */
function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle + car.slip * 0.35);
  // Wheels.
  ctx.fillStyle = '#141414';
  const wl = CAR.length * 0.32;
  const ww = CAR.width * 0.5;
  for (const [wx, wy] of [[-wl, -ww], [wl, -ww], [-wl, ww], [wl, ww]]) {
    ctx.fillRect(wx - 7, wy - 4, 14, 8);
  }
  // Body.
  ctx.fillStyle = car.color;
  rr(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
  ctx.fill();
  // Nose stripe and cockpit.
  ctx.fillStyle = car.dark;
  ctx.fillRect(CAR.length * 0.18, -CAR.width / 2 + 2, CAR.length * 0.22, CAR.width - 4);
  ctx.fillStyle = '#1d2733';
  rr(ctx, -CAR.length * 0.08, -CAR.width / 2 + 4, CAR.length * 0.26, CAR.width - 8, 4);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(CAR.length / 2 - 3, -CAR.width / 2 + 2, 3, 5);
  ctx.fillRect(CAR.length / 2 - 3, CAR.width / 2 - 7, 3, 5);
  // Number on the roof, so the cars tell apart at a glance.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(car.isPlayer ? '1' : car.name[0], -CAR.length * 0.28, 0);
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

    // Speed + times panel.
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
    ctx.textAlign = 'left';
    ctx.font = '16px Arial, sans-serif';
    const currentLap = (race.time - player.lapStart) * 1000;
    ctx.fillText(`LAP ${formatTime(currentLap)}`, width - 242, 92);
    ctx.fillText(`BEST ${formatTime(bestLapMs)}`, width - 242, 112);
    if (player.offTrack) {
      ctx.fillStyle = '#ffb02e';
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', width / 2, 44);
    }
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

  function drawCountdown(number) {
    ctx.save();
    ctx.textAlign = 'center';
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
    const ph = 430;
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
    ctx.fillStyle = '#c8cdd4';
    ctx.font = '18px Arial, sans-serif';
    ctx.fillText(`Best lap: ${formatTime(bestLapMs)}`, px + 48, y + 8);
    const bw = 280;
    const bh = 56;
    const bx = width / 2 - bw / 2;
    const by = py + ph - 78;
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
   * Paint one frame. `view` is { race, screen, countdown, results, bestLapMs }.
   * Returns the clickable button rect for the title/results screens, if any.
   */
  function draw(view) {
    const { race, screen } = view;
    const player = race.cars.find((c) => c.isPlayer);
    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Camera: follow the player, pull back a little at full speed, wider still
    // on the title screen so the whole circuit shape reads in one frame.
    const targetZoom = screen === SCREEN_TITLE ? 0.42 : CAMERA.zoom - (CAMERA.zoom - CAMERA.zoomFast) * Math.min(player.speed / player.topSpeed, 1);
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
    // Skid marks, fading with age.
    for (const skid of race.skids) {
      ctx.strokeStyle = `rgba(20,20,20,${0.55 * (1 - skid.age / 4)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
    // Rivals first, the player last so it sits on top in a pack.
    for (const car of raceOrder(race.cars)) {
      if (!car.isPlayer) drawCar(ctx, car);
    }
    drawCar(ctx, player);
    ctx.restore();

    drawSpeedLines(race);
    if (screen !== SCREEN_TITLE) drawHud(race, view.bestLapMs);
    if (screen !== SCREEN_TITLE && screen !== SCREEN_RESULTS) drawMinimap(race);

    let button = null;
    if (screen === SCREEN_TITLE) button = drawTitle(race, view.bestLapMs);
    else if (screen === SCREEN_COUNTDOWN) drawCountdown(view.countdown);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_RESULTS) button = drawResults(race, view.results, view.bestLapMs);
    return button;
  }

  return { draw, resize };
}

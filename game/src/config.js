// Ember Circuit — tunables for the whole game. One place for every number the
// other files share: the world, the track, the cars, the race and the screens.
export const STEP = 1 / 60;
export const LAPS = 3;

// The world the track lives in (pixels). The camera shows a window of it.
export const WORLD = { width: 2800, height: 1900 };

// Track geometry.
export const TRACK_WIDTH = 180;
export const TRACK_HALF = TRACK_WIDTH / 2;

// How far a car's centre may stray past the asphalt edge before it is off track.
export const OFFTRACK_MARGIN = 8;

// Car size (pixels) and feel. The cars are drawn a touch larger than the
// asphalt is wide, so a four-car pack reads in one frame.
export const CAR = { length: 50, width: 26 };

// Player car tuning. The player's car is the ember-red one with the rear
// spoiler; its shape is drawn in render.js, its pace is set here.
export const PLAYER = {
  name: 'You',
  color: '#ff5a2a',
  dark: '#c23a12',
  shape: 'ember',
  topSpeed: 640,
  accel: 560,
  brake: 1050,
  reverseMax: 200,
  grip: 8.5,
  driftGrip: 3.2,
};

// The three rivals: same race, different cars. Each one has its own
// silhouette and its own way through a corner, so the field is not three
// copies of one driver: Vex brakes latest and carries the most speed into
// a corner, Juno is the steady all-rounder, Mira gives up a little corner
// speed for a wider, safer line.
export const RIVALS = [
  { name: 'Vex', color: '#2f7fe0', dark: '#1d4f9e', shape: 'dart', topSpeed: 612, accel: 545, skill: 0.97, offset: -34, corner: 1.07 },
  { name: 'Juno', color: '#f2c200', dark: '#a88700', shape: 'hatch', topSpeed: 598, accel: 530, skill: 0.93, offset: 30, corner: 1.0 },
  { name: 'Mira', color: '#8b46d6', dark: '#5c2a94', shape: 'glider', topSpeed: 584, accel: 520, skill: 0.89, offset: -10, corner: 0.94 },
];

// Grass is slow and slippery; the racing line is fast.
export const GRASS = { maxSpeed: 260, drag: 1.6, grip: 4.5 };
export const ROAD_DRAG = 0.12;

// Screen names the renderer and the loop agree on.
export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

// Best lap saved in localStorage under this key (milliseconds).
export const BEST_KEY = 'ember-circuit-best-lap-ms';

// Countdown: three seconds of lights, then GO.
export const COUNTDOWN_SECONDS = 3;

// Camera: base zoom and how much it pulls back at full speed. The zoom is
// close enough that the four cars read as cars, wide enough to see the next
// corner coming.
export const CAMERA = { zoom: 0.68, zoomFast: 0.55, zoomTitle: 0.46 };

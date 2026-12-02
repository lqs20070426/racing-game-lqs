// Ember Circuit — keyboard and mouse. Arrows or WASD drive; Space or Enter
// confirms on the title and results screens; P or Escape pauses. Clicks are
// reported in canvas pixels so the title and results buttons work with a mouse.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const STEER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD']);
const THROTTLE_KEYS = new Set(['ArrowUp', 'KeyW']);
const BRAKE_KEYS = new Set(['ArrowDown', 'KeyS']);
const CONFIRM_KEYS = new Set(['Enter', 'Space']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  const clicks = [];

  function onKeyDown(event) {
    if (STEER_KEYS.has(event.code) || THROTTLE_KEYS.has(event.code) || BRAKE_KEYS.has(event.code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.code);
    if (CONFIRM_KEYS.has(event.code)) actions |= ACTION_CONFIRM;
    if (PAUSE_KEYS.has(event.code)) actions |= ACTION_PAUSE;
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    clicks.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** This step's driving: steering, throttle and brake, each 0..1 or -1..1. */
    driving() {
      const left = keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0;
      const right = keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0;
      return {
        steer: right - left,
        throttle: keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0,
        brake: keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0,
      };
    },
    /** Action bits pressed since the last read; reading clears them. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Clicks since the last read, in canvas pixels; reading clears them. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}

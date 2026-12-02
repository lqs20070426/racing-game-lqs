// Ember Circuit — sound, synthesised, no audio files. A sawtooth engine hum
// whose pitch follows the speed, a filtered-noise squeal while the car drifts,
// and short beeps for the countdown, the lap line and the finish.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineFilter = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let skidFilter = null;
  let running = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: two detuned saws through a low-pass filter.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 28;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Skid: a looped noise buffer through a band-pass filter.
      const length = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      skidSource = ctx.createBufferSource();
      skidSource.buffer = buffer;
      skidSource.loop = true;
      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 950;
      skidFilter.Q.value = 1.4;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(ctx.destination);
      skidSource.start();
      running = true;
      return true;
    } catch {
      return false;
    }
  }

  /** Call from a user gesture: browsers only let sound start after one. */
  function unlock() {
    if (ensure() && ctx.state === 'suspended') void ctx.resume();
  }

  /** Engine pitch and volume from speed (0..1); `drifting` opens the squeal. */
  function setEngine(speedRatio, drifting) {
    if (!running) return;
    const now = ctx.currentTime;
    const rpm = 0.25 + speedRatio * 0.75;
    engineOsc.frequency.setTargetAtTime(52 + rpm * 190, now, 0.06);
    engineOsc2.frequency.setTargetAtTime(26 + rpm * 96, now, 0.06);
    engineFilter.frequency.setTargetAtTime(380 + rpm * 1600, now, 0.08);
    engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.05, now, 0.1);
    skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, now, 0.05);
  }

  function beep(frequency, duration, when = 0) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  return {
    unlock,
    setEngine,
    countdownBeep(final) {
      beep(final ? 1320 : 880, final ? 0.5 : 0.22);
    },
    lapBeep() {
      beep(990, 0.14);
      beep(1320, 0.2, 0.14);
    },
    finishBeep() {
      beep(784, 0.18);
      beep(988, 0.18, 0.16);
      beep(1175, 0.4, 0.32);
    },
  };
}

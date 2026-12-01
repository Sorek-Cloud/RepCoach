let ctx: AudioContext | undefined;
let enabled = true;

export function setSoundEnabled(v: boolean) {
  enabled = v;
}

/** iOS only allows audio after a user gesture; call this from a tap handler. */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    // play a silent buffer to fully unlock on iOS
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch {
    /* audio not available */
  }
}

export function beep(freq = 880, ms = 160, volume = 0.25) {
  if (!enabled || !ctx) return;
  try {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.value = volume;
    o.connect(g);
    g.connect(ctx.destination);
    const t = ctx.currentTime;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.start(t);
    o.stop(t + ms / 1000 + 0.02);
  } catch {
    /* ignore */
  }
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported on iOS */
  }
}

export function doneChime() {
  beep(660, 180);
  setTimeout(() => beep(880, 180), 200);
  setTimeout(() => beep(1175, 320), 400);
}

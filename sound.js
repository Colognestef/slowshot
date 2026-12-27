// Alle Geräusche werden erzeugt, es gibt keine Audiodateien.
let ctx, noise;
export function wake() { // muss aus einer Berührung heraus aufgerufen werden
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * .2, ctx.sampleRate);
      noise.getChannelData(0).forEach((_, i, a) => a[i] = Math.random() * 2 - 1);
    }
  } catch { ctx = null; }
}
function tick(at, freq, len, vol) {
  if (!ctx || !noise) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.4;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t); s.stop(t + len);
}
export const click = () => { tick(0, 2600, .03, 1.2); tick(.012, 900, .06, 1.4); tick(.055, 3400, .025, .7); };
export const ratchet = () => tick(0, 3000 + Math.random() * 500, .018, .6);
export const locked = () => tick(0, 380, .05, 1);
export const rewind = () => { for (let i = 0; i < 34; i++) tick(i * .042, 1500 + i * 25, .025, .35); };
export function charge() {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(3200, t); o.frequency.exponentialRampToValueAtTime(9500, t + 1.8);
  g.gain.setValueAtTime(.012, t); g.gain.linearRampToValueAtTime(0, t + 1.9);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1.9);
}

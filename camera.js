// Die Kamera auf dem Startscreen. Metall und Belederung kommen aus den Gehäusefarben in style.css.
import { drawLens } from './lens.js';

// Genarbtes Leder: Zellmuster mit seitlichem Licht, einmal berechnet und nahtlos gekachelt
function leather(n = 200, cells = 260) {
  const P = Array.from({ length: cells }, () => [Math.random() * n, Math.random() * n]), h = new Float32Array(n * n);
  const wrap = d => Math.min(Math.abs(d), n - Math.abs(d));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let best = 1e9;
    for (const [a, b] of P) { const dx = wrap(x - a), dy = wrap(y - b), d = dx * dx + dy * dy; if (d < best) best = d; }
    h[y * n + x] = -(Math.min(1, Math.sqrt(best) / 8) ** 2);
  }
  const c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), img = x.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) {
    const at = (a, b) => h[(b + n) % n * n + (a + n) % n], light = (at(i + 1, y) - at(i - 1, y)) * .8 + (at(i, y + 1) - at(i, y - 1)) * 1.3, o = (y * n + i) * 4;
    img.data.fill(light < 0 ? 0 : 255, o, o + 3); // Schatten schwarz, Licht weiß
    img.data[o + 3] = Math.min(150, Math.abs(light) * (light < 0 ? 330 : 150));
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL();
}
const grip = (x, y, w, h) => Array.from({ length: Math.floor(w / 3) }, (_, i) => `M${x + 1 + i * 3} ${y}v${h}`).join('');
const stop = (o, v) => `<stop offset="${o}" style="stop-color:var(${v})"/>`;

export function drawCamera(svg) {
  svg.setAttribute('viewBox', '0 0 393 268');
  svg.innerHTML = `<defs>
    <linearGradient id="plate" x2="0" y2="1">${stop(0, '--m-hi')}${stop(.14, '--m')}${stop(.8, '--m')}${stop(1, '--m-lo')}</linearGradient>
    <linearGradient id="dial">${stop(0, '--m-lo')}${stop(.3, '--m-hi')}${stop(.62, '--m')}${stop(1, '--m-lo')}</linearGradient>
    <linearGradient id="knob">${stop(0, '--b-lo')}${stop(.35, '--b-hi')}${stop(.7, '--b')}${stop(1, '--b-lo')}</linearGradient>
    <linearGradient id="pane" x2="1" y2="1"><stop stop-color="#8fb0d8"/><stop offset=".4" stop-color="#27324a"/><stop offset="1" stop-color="#6b4a78"/></linearGradient>
    <linearGradient id="fall" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".07"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
    <radialGradient id="ground"><stop stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <pattern id="hide" width="100" height="100" patternUnits="userSpaceOnUse"><image href="${leather()}" width="100" height="100"/></pattern>
    <clipPath id="shape"><path d="M36 28H357Q379 28 379 50V212Q379 232 357 232H36Q14 232 14 212V50Q14 28 36 28Z"/></clipPath></defs>
  <ellipse cx="196" cy="246" rx="190" ry="18" fill="url(#ground)"/>
  <rect x="42" y="10" width="42" height="22" rx="3" fill="url(#dial)"/><path d="${grip(43, 13, 40, 16)}" style="stroke:var(--m-lo)" stroke-width="1.1"/>
  <rect x="262" y="3" width="52" height="28" rx="3" fill="url(#dial)"/><path d="${grip(263, 6, 50, 22)}" style="stroke:var(--m-lo)" stroke-width="1.1"/>
  <rect x="327" y="13" width="26" height="18" rx="2.5" fill="url(#knob)"/>
  <g clip-path="url(#shape)">
    <rect x="14" y="28" width="365" height="66" fill="url(#plate)"/><path d="M14 28.7H379" style="stroke:var(--m-hi)" stroke-width="1.4"/>
    <rect x="14" y="93" width="365" height="128" style="fill:var(--hide)"/><rect x="14" y="93" width="365" height="128" fill="url(#hide)"/><rect x="14" y="93" width="365" height="128" fill="url(#fall)"/>
    <path d="M14 93H379" stroke="#000" stroke-width="1.6"/><rect x="14" y="220" width="365" height="12" fill="url(#plate)"/><path d="M14 220H379" stroke="#000" stroke-width="1.2"/></g>
  <rect x="302" y="43" width="56" height="35" rx="4" fill="#050505"/><rect x="307" y="48" width="46" height="25" rx="2" fill="url(#pane)"/>
  <rect x="174" y="45" width="40" height="26" rx="3" fill="#050505"/><rect x="177.500" y="48.500" width="33" height="19" rx="1.500" fill="#cfd4d6"/>
  <circle cx="118" cy="60" r="11" fill="#050505"/><circle cx="118" cy="60" r="7" fill="url(#pane)"/>
  <text x="32" y="65.500" style="fill:var(--engrave)" font-family="Barlow,sans-serif" font-weight="500" font-size="16">Slowshot</text>
  <svg x="94" y="55" width="205" height="205" viewBox="0 0 500 500"></svg>`.replace(/(\.\d)00"/g, '$1"');
  drawLens(svg.querySelector('svg'));
}

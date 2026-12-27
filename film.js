// Die Dunkelkammer: aus einer nüchternen Aufnahme wird ein Abzug.
// Bewusst ohne ctx.filter, weil Safari das nicht zuverlässig unterstützt.
const rng = seed => () => {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
// Je Kanal [Schwarzwert, Gamma, Weißwert]: Schatten anheben, Lichter einfärben.
const FILMS = {
  gold:  { sat: 1.12, r: [18, .90, 255], g: [12, .99, 246], b: [16, 1.16, 214] },
  green: { sat: .94,  r: [8, 1.10, 243], g: [18, .94, 252], b: [22, 1.00, 238] },
  bw:    { mono: true, r: [10, 1.4, 250], g: [10, 1.4, 250], b: [10, 1.4, 246] } // leicht warmes Fotopapier
};
const N = 512;
let noise;
function grainTile() {
  if (noise) return noise;
  const raw = Float32Array.from({ length: N * N }, () => Math.random() + Math.random() + Math.random() - 1.5);
  noise = new Float32Array(N * N);
  const m = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) // leicht verklumpt wie echtes Korn
    noise[y * N + x] = raw[y * N + x] * .7 + (raw[y * N + (x + 1 & m)] + raw[(y + 1 & m) * N + x] + raw[(y + 1 & m) * N + (x + 1 & m)]) * .45;
  return noise;
}
const curve = ([lo, gamma, hi], gain, punch = .35) => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let v = Math.min(1, Math.pow(i / 255, gamma) * gain);
    v = v * (1 - punch) + v * v * (3 - 2 * v) * punch; // weiche S-Kurve
    lut[i] = lo + v * (hi - lo);
  }
  return lut;
};

export async function develop(shot, roll) {
  const rnd = rng(shot.seed);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([shot.raw], { type: 'image/jpeg' }));
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  const w = img.naturalWidth, h = img.naturalHeight, long = Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);

  // Plastiklinse: Lichter überstrahlen, alles ist einen Hauch weich.
  const s = document.createElement('canvas');
  s.width = Math.max(1, w >> 4); s.height = Math.max(1, h >> 4);
  s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
  x.globalAlpha = .22; x.drawImage(s, 0, 0, w, h);
  x.globalCompositeOperation = 'screen'; x.globalAlpha = .13; x.drawImage(s, 0, 0, w, h);
  x.globalAlpha = 1;

  if (shot.flash) { // harter Blitz: helle Mitte, abgesoffener Rand
    let g = x.createRadialGradient(w / 2, h * .48, 0, w / 2, h * .48, long * .42);
    g.addColorStop(0, 'rgba(225,238,255,.34)'); g.addColorStop(1, 'rgba(225,238,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  x.globalCompositeOperation = 'multiply'; // Randabschattung
  const v = x.createRadialGradient(w / 2, h / 2, long * .24, w / 2, h / 2, long * .66);
  const edge = shot.flash ? 60 : 125 + rnd() * 30 | 0;
  v.addColorStop(0, '#fff'); v.addColorStop(1, `rgb(${edge},${edge - 6},${edge - 10})`);
  x.fillStyle = v; x.fillRect(0, 0, w, h);

  // Farbe und Korn
  const f = FILMS[roll.film], gain = .97 + rnd() * .17, warm = (rnd() - .5) * .07;
  const shift = (rnd() - .5) * .03, cast = f.mono ? 0 : 1, punch = f.mono ? .95 : .35;
  const R = curve(f.r, gain * (1 + warm * cast), punch), G = curve(f.g, gain * (1 + shift * cast), punch), B = curve(f.b, gain * (1 - warm * cast), punch);
  const tile = grainTile(), ox = rnd() * N | 0, oy = rnd() * N | 0, amount = 10.5 + rnd() * 5.5, scale = 1100 / long;
  const data = x.getImageData(0, 0, w, h), d = data.data;
  for (let py = 0, i = 0; py < h; py++) {
    const row = ((py * scale | 0) + oy & N - 1) * N;
    for (let px = 0; px < w; px++, i += 4) {
      if (f.mono) { // Rot zählt etwas mehr: hellere Haut, dunklerer Himmel
        const v = d[i] * .42 + d[i + 1] * .46 + d[i + 2] * .12 + .5 | 0;
        const n = tile[row + ((px * scale | 0) + ox & N - 1)] * amount * (1.25 - v / 300);
        d[i] = R[v] + n; d[i + 1] = G[v] + n; d[i + 2] = B[v] + n;
        continue;
      }
      const r = R[d[i]], g = G[d[i + 1]], b = B[d[i + 2]];
      const l = r * .3 + g * .59 + b * .11;
      const n = tile[row + ((px * scale | 0) + ox & N - 1)] * amount * (1.15 - l / 300);
      d[i] = l + (r - l) * f.sat + n;
      d[i + 1] = l + (g - l) * f.sat + n;
      d[i + 2] = l + (b - l) * f.sat + n * 1.1;
    }
  }
  x.putImageData(data, 0, 0);

  // Lichtleck: ungefähr jedes dritte Bild, immer von einer Kante her
  if (rnd() < .36) {
    x.globalCompositeOperation = 'screen';
    const side = rnd() * 4 | 0, at = rnd(), strength = .55 + rnd() * .4;
    const cx = side === 0 ? 0 : side === 1 ? w : at * w, cy = side === 2 ? 0 : side === 3 ? h : at * h;
    for (const [size, colour] of f.mono ? [[.62, '120,120,118'], [.4, '190,190,186'], [.17, '245,245,240']] : [[.62, '225,45,12'], [.4, '255,120,20'], [.17, '255,225,150']]) {
      const rad = long * size * (.75 + rnd() * .45);
      x.save(); x.translate(cx, cy); x.scale(side < 2 ? .62 : 1.3, side < 2 ? 1.3 : .62);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, `rgba(${colour},${strength})`); g.addColorStop(.45, `rgba(${colour},${strength * .42})`); g.addColorStop(1, `rgba(${colour},0)`);
      x.fillStyle = g; x.fillRect(-rad, -rad, rad * 2, rad * 2); x.restore();
    }
  }
  x.globalCompositeOperation = 'source-over';
  if (roll.stamp) await stamp(x, w, h, new Date(shot.takenAt), f.mono);

  return toBuffer(c);
}

async function stamp(x, w, h, date, mono) {
  const px = Math.round(Math.min(w, h) * .036), pad = Math.min(w, h) * .065;
  const font = `${px}px DSEG7`;
  await document.fonts.load(font, '0123456789').catch(() => {});
  const p = n => String(n).padStart(2, '0');
  x.save();
  x.font = font; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
  x.fillStyle = mono ? '#f4f3ee' : '#ff9140'; x.shadowColor = mono ? '#000' : '#ff4a10'; x.shadowBlur = px * .45; x.globalAlpha = .92;
  const year = p(date.getFullYear() % 100), right = w - pad, y = h - pad;
  const yw = x.measureText(year).width;
  x.fillText(year, right, y);
  x.fillRect(right - yw - px * .22, y - px, px * .11, px * .3); // Apostroph vor dem Jahr
  x.fillText(p(date.getMonth() + 1), right - yw - px * .75, y);
  x.fillText(p(date.getDate()), right - yw * 2 - px * 1.4, y);
  x.restore();
}

export const toBuffer = async (canvas, q = .9) => {
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', q));
  canvas.width = canvas.height = 0; // Safari gibt Canvas-Speicher sonst spät frei
  if (!blob) throw new Error('Bild konnte nicht gespeichert werden');
  return blob.arrayBuffer();
};

export async function rotate(buffer) {
  const img = new Image(), url = URL.createObjectURL(new Blob([buffer], { type: 'image/jpeg' }));
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  const c = document.createElement('canvas');
  c.width = img.naturalHeight; c.height = img.naturalWidth;
  const x = c.getContext('2d');
  x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(img, 0, 0);
  return toBuffer(c, .94);
}

// Für die Party: großes Bild unter 1,6 MB und ein kleines Vorschaubild
export async function forUpload(buffer) {
  const img = new Image(), url = URL.createObjectURL(new Blob([buffer], { type: 'image/jpeg' }));
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  const at = (long, q) => {
    const k = Math.min(1, long / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return toBuffer(c, q);
  };
  let full;
  for (const q of [.84, .74, .6, .45]) { full = await at(1600, q); if (full.byteLength < 1_600_000) break; }
  return { full, thumb: await at(420, .68) };
}

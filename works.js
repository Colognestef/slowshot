// Das Innenleben hinter dem durchsichtigen Gehäuse.
// Es wird nach den echten Positionen der Bedienelemente gezeichnet und passt so auf jedes Display.
const f1 = n => n.toFixed(1);
const polar = (r, a) => `${f1(r * Math.cos(a))} ${f1(r * Math.sin(a))}`;

// Zahnrad um den Nullpunkt; ein Zahn zeigt bei 0 Grad nach rechts.
function gear(teeth, m, fill, dark, holes = 5) {
  const r = m * teeth / 2, out = r + m * .85, inn = r - m * 1.05, step = 2 * Math.PI / teeth;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    d += `${i ? 'L' : 'M'}${polar(inn, a - step * .34)}L${polar(out, a - step * .14)}L${polar(out, a + step * .14)}L${polar(inn, a + step * .34)}`;
  }
  d += 'Z';
  const hr = r * .2;
  for (let i = 0; i < holes; i++) { // Aussparungen
    const a = i / holes * 2 * Math.PI, x = Math.cos(a) * r * .55, y = Math.sin(a) * r * .55;
    d += `M${f1(x - hr)} ${f1(y)}a${f1(hr)} ${f1(hr)} 0 1 0 ${f1(hr * 2)} 0a${f1(hr)} ${f1(hr)} 0 1 0 ${f1(-hr * 2)} 0Z`;
  }
  return `<path d="${d}" style="fill:${dark}" transform="translate(0 3)" fill-rule="evenodd"/><path d="${d}" style="fill:${fill}" fill-rule="evenodd"/>
    <circle r="${f1(r * .8)}" fill="none" style="stroke:${dark}" stroke-width="1.5" opacity=".5"/><circle r="${f1(r * .2)}" style="fill:${dark}"/><circle r="${f1(r * .11)}" fill="#e9eef0"/>`;
}
const deg = r => r * 180 / Math.PI;
// Winkel des zweiten Rades, damit seine Lücke genau auf den Zahn des ersten trifft
const mesh = (a1, t1, t2, dir) => dir + 180 + 180 / t2 - (a1 - dir) * t1 / t2;

const screw = (x, y) => `<g transform="translate(${f1(x)} ${f1(y)})"><circle r="10" style="fill:var(--drop)" opacity=".5"/><circle r="6.5" fill="#dfe7e8"/><path d="M-4 0H4M0 -4V4" stroke="#5f7276" stroke-width="1.8" transform="rotate(28)"/></g>`;

let state = null;

export function drawWorks(svg, view, el, size) {
  const base = view.getBoundingClientRect(), W = base.width, H = base.height;
  if (!W) return;
  const box = e => { const r = e.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height, cx: r.left - base.left + r.width / 2, cy: r.top - base.top + r.height / 2 }; };
  const film = box(el.film), side = box(el.side), wheel = box(el.wheel), shut = box(el.shutter), foot = box(el.foot);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  // Räderwerk: Transportrad -> Zwischenrad -> Zackenrad am Film. Modul aus dem Abstand, dann passen die Zähne immer.
  const a = { x: wheel.cx, y: wheel.cy + 6 }, fh = Math.min(film.h * .86, 92), fy = film.cy;
  const c = { x: film.x + film.w - 44, y: fy + fh * .12 };
  const dx = c.x - a.x, dy = c.y - a.y, D = Math.hypot(dx, dy), dir = deg(Math.atan2(dy, dx));
  const idlers = Math.max(1, Math.ceil((D / 6.5 - 20) / 10)), m = D / (20 + 10 * idlers); // weite Wege: mehr Zwischenräder
  const T = [22, ...Array(idlers).fill(10), 18];
  const mids = Array.from({ length: idlers }, (_, i) => { const k = m * (16 + 10 * i) / D; return { x: a.x + dx * k, y: a.y + dy * k }; });

  const pitch = fh * 1.3, can = fh * .66, x0 = film.x + can * .8, centre = film.x + can + (film.w - can) * .4;
  let frames = '';
  for (let n = 1; n <= size; n++) {
    const x = centre - (n - 1) * pitch;
    frames += `<rect x="${f1(x - pitch * .45)}" y="${f1(fy - fh * .29)}" width="${f1(pitch * .9)}" height="${f1(fh * .58)}" rx="2" fill="#7d3413" opacity=".75"/><text x="${f1(x)}" y="${f1(fy + fh * .1)}" text-anchor="middle" font-size="${f1(fh * .3)}" fill="#ffb469">${n}</text>`;
  }
  const long = pitch * (size + 4), perf = y => `<path d="M${f1(centre + pitch * 2 - long)} ${f1(y)}H${f1(centre + pitch * 2)}" style="stroke:var(--back)" stroke-width="${f1(fh * .085)}" stroke-dasharray="${f1(pitch / 16)} ${f1(pitch / 16)}"/>`;

  // Platine und Blitz-Kondensator
  const p = { x: side.x - 12, y: side.y - 14, w: side.w + 26, h: side.h + 28 };
  const batW = Math.min(150, foot.w * .42), batY = foot.cy - 19, batX = foot.x + 2;

  svg.innerHTML = `<defs>
    <clipPath id="gate"><rect x="${f1(x0)}" y="0" width="${f1(film.x + film.w - x0 + 8)}" height="${H}"/></clipPath>
    <linearGradient id="tin" x1="0" x2="1"><stop stop-color="#b98a00"/><stop offset=".3" stop-color="#ffe06a"/><stop offset=".6" stop-color="#ffd21f"/><stop offset="1" stop-color="#a87c00"/></linearGradient>
    <linearGradient id="cell" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#5d666b"/><stop offset=".25" stop-color="#cfd8db"/><stop offset=".5" stop-color="#8b979c"/><stop offset="1" stop-color="#3f484c"/></linearGradient></defs>
  <g fill="none" stroke="#fff" opacity=".22" stroke-width="2"><rect x="9" y="9" width="${f1(W - 18)}" height="${f1(H - 18)}" rx="34"/><circle cx="${f1(shut.cx)}" cy="${f1(shut.cy)}" r="${f1(shut.w * .74)}"/></g>
  <g fill="none" stroke-width="4" stroke-linecap="round">
    <path d="M${f1(batX + batW)} ${f1(batY + 19)}C${f1(W * .62)} ${f1(batY + 40)} ${f1(W - 4)} ${f1(batY)} ${f1(W - 13)} ${f1(wheel.y - 30)}S${f1(W - 20)} ${f1(film.y)} ${f1(p.x + p.w - 14)} ${f1(p.y + p.h - 6)}" stroke="#ff2e7e"/>
    <path d="M${f1(batX + 4)} ${f1(batY + 19)}C-6 ${f1(batY - 30)} 26 ${f1(shut.cy)} 13 ${f1(film.y + film.h)}S10 ${f1(film.y - 30)} ${f1(p.x + 14)} ${f1(p.y + p.h - 8)}" stroke="#123a44"/></g>
  <g><rect x="${f1(p.x)}" y="${f1(p.y)}" width="${f1(p.w)}" height="${f1(p.h)}" rx="8" fill="#12805a"/>
    <g fill="none" stroke="#f2c94c" stroke-width="2">${[7, 12, 17].map(o => `<path d="M${f1(p.x + o)} ${f1(p.y + 18)}V${f1(p.y + p.h * .5 + o)}l8 8V${f1(p.y + p.h - 10)}"/><path d="M${f1(p.x + 26 + o * 4)} ${f1(p.y + 6)}H${f1(p.x + p.w - 6 - o / 2)}V${f1(p.y + p.h - 30 - o * 2)}"/>`).join('')}</g>
    ${[.2, .42, .66, .86].map(k => `<circle cx="${f1(p.x + 6)}" cy="${f1(p.y + p.h * k)}" r="3.4" fill="#f2c94c"/><circle cx="${f1(p.x + p.w - 6)}" cy="${f1(p.y + p.h * k)}" r="3.4" fill="#f2c94c"/>`).join('')}</g>
  <g clip-path="url(#gate)"><g id="film-run" font-family="Racing,sans-serif">
    <rect x="${f1(centre + pitch * 2 - long)}" y="${f1(fy - fh / 2)}" width="${f1(long)}" height="${f1(fh)}" fill="#b9541c"/>${perf(fy - fh * .4)}${perf(fy + fh * .4)}${frames}</g></g>
  <g><rect x="${f1(film.x + can * .3)}" y="${f1(fy - fh * .68)}" width="${f1(can * .4)}" height="${f1(fh * 1.3)}" rx="4" fill="#123a44"/>
    <rect x="${f1(film.x)}" y="${f1(fy - fh * .56)}" width="${f1(can)}" height="${f1(fh * 1.12)}" rx="5" fill="url(#tin)"/>
    <path d="M${f1(film.x)} ${f1(fy - fh * .1)}h${f1(can)}v${f1(fh * .3)}h${f1(-can)}z" fill="#ff2e7e"/>
    <rect x="${f1(film.x - 2)}" y="${f1(fy - fh * .6)}" width="${f1(can + 4)}" height="6" rx="3" fill="#123a44"/><rect x="${f1(film.x - 2)}" y="${f1(fy + fh * .54)}" width="${f1(can + 4)}" height="6" rx="3" fill="#123a44"/></g>
  <g fill="none" stroke="#c9d5d8" stroke-width="5">${[.6, .66].map(k => `<circle cx="${f1(shut.cx)}" cy="${f1(shut.cy)}" r="${f1(shut.w * k)}" stroke-dasharray="7 4"/>`).join('')}</g>
  <g><rect x="${f1(batX + batW - 3)}" y="${f1(batY + 11)}" width="8" height="16" rx="2" fill="#cfd8db"/><rect x="${f1(batX)}" y="${f1(batY)}" width="${f1(batW)}" height="38" rx="5" fill="url(#cell)"/>
    <rect x="${f1(batX + batW * .68)}" y="${f1(batY)}" width="${f1(batW * .24)}" height="38" fill="#ffd21f"/><path d="M${f1(batX + batW * .8 - 6)} ${f1(batY + 19)}h12m-6 -6v12M${f1(batX + 12)} ${f1(batY + 19)}h12" stroke="#07272d" stroke-width="3"/></g>
  ${screw(24, 24 + (parseFloat(getComputedStyle(view).paddingTop) - 16))}${screw(W - 22, H - 22)}${screw(22, H - 22)}
  <g id="g1" transform="translate(${f1(a.x)} ${f1(a.y)})"><g>${gear(T[0], m, 'var(--g-main)', 'var(--g-main-dk)', 6)}</g></g>
  <g id="g3" transform="translate(${f1(c.x)} ${f1(c.y)})"><g>${gear(T[2], m, 'var(--g-film)', 'var(--g-film-dk)', 5)}</g></g>
  ${mids.map((b, i) => `<g id="g2-${i}" transform="translate(${f1(b.x)} ${f1(b.y)})"><g>${gear(10, m, i % 2 ? 'var(--g-main)' : 'var(--g-mid)', i % 2 ? 'var(--g-main-dk)' : 'var(--g-mid-dk)', 0)}</g></g>`).join('')}`;

  const $ = s => svg.querySelector(s);
  state = { run: $('#film-run'), g: ['#g1', ...mids.map((_, i) => '#g2-' + i), '#g3'].map(s => $(s + '>g')), T, dir, pitch, r3: m * 9 };
}

// frames: wie viele Bilder der Film schon weitergelaufen ist (z. B. 3.5)
export function turnWorks(frames) {
  if (!state) return;
  const { run, g, T, dir, pitch, r3 } = state, shift = frames * pitch;
  run.setAttribute('transform', `translate(${f1(shift)} 0)`);
  let a = deg(shift / r3) * 18 / 22;
  T.forEach((t, i) => { if (i) a = mesh(a, T[i - 1], t, dir); g[i].setAttribute('transform', `rotate(${(a % 360).toFixed(2)})`); });
}

// Uhr auf dem Startscreen: transparente Scheibe mit Uhrwerk, Zeiger auf neun
export function drawClock(svg) {
  const m = 9, A = { x: 150, y: 262 }, t = [20, 12, 16], d1 = -38, d2 = 28;
  const B = { x: A.x + m * 16 * Math.cos(d1 * Math.PI / 180), y: A.y + m * 16 * Math.sin(d1 * Math.PI / 180) };
  const C = { x: B.x + m * 14 * Math.cos(d2 * Math.PI / 180), y: B.y + m * 14 * Math.sin(d2 * Math.PI / 180) };
  const a2 = mesh(0, t[0], t[1], d1), a3 = mesh(a2, t[1], t[2], d2), put = (p, a, g) => `<g transform="translate(${f1(p.x)} ${f1(p.y)}) rotate(${f1(a)})">${g}</g>`;
  svg.innerHTML = `<defs><clipPath id="face"><circle cx="200" cy="200" r="192"/></clipPath></defs>
    <circle cx="200" cy="200" r="200" style="fill:var(--disc-rim)"/>
    <g clip-path="url(#face)"><circle cx="200" cy="200" r="192" style="fill:var(--disc-in)"/>
      ${put(A, 0, gear(t[0], m, '#f4fbfb', '#b9a3ad', 6))}${put(C, a3, gear(t[2], m, 'var(--disc-gear)', 'var(--disc-gear-dk)', 5))}${put(B, a2, gear(t[1], m, '#ffd21f', '#a87c00', 4))}
      <circle cx="200" cy="200" r="192" style="fill:var(--disc)" opacity=".5"/>
      <path d="M40 130A176 176 0 0 1 130 40" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" opacity=".6"/></g>
    <path d="M200 200V54M200 200H102" stroke="#fff" stroke-width="22" stroke-linecap="round"/><circle cx="200" cy="200" r="19" fill="#fff"/>`;
}

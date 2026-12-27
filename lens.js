// Das Objektiv auf dem Startscreen: Seine Skala ist eine Uhr, und die Marke steht auf neun.
const f = n => n.toFixed(1);
export function drawLens(svg) {
  const at = (r, h) => { const a = h / 12 * 2 * Math.PI - Math.PI / 2; return [250 + r * Math.cos(a), 250 + r * Math.sin(a)]; };
  const hours = Array.from({ length: 12 }, (_, i) => { const h = i + 1, [x, y] = at(202, h); return `<text x="${f(x)}" y="${f(y)}" dy=".36em" text-anchor="middle">${h}</text>`; }).join('');
  const ticks = Array.from({ length: 60 }, (_, i) => { if (i % 5 === 0) return ''; const [a, b] = at(219, i / 5), [c, d] = at(214, i / 5); return `M${f(a)} ${f(b)}L${f(c)} ${f(d)}`; }).join('');
  const iris = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 2 * Math.PI, b = a + 1.5; return `<path d="M${f(250 + 34 * Math.cos(a))} ${f(250 + 34 * Math.sin(a))}L${f(250 + 62 * Math.cos(b))} ${f(250 + 62 * Math.sin(b))}"/>`; }).join('');
  const [mx, my] = at(236, 9), [nx, ny] = at(219, 9);
  svg.innerHTML = `<defs>
    <linearGradient id="barrel" x1=".1" y1="0" x2=".9" y2="1"><stop style="stop-color:var(--m-hi)"/><stop offset=".3" style="stop-color:var(--m)"/><stop offset=".55" style="stop-color:var(--m-lo)"/><stop offset=".8" style="stop-color:var(--m)"/><stop offset="1" style="stop-color:var(--m-hi)"/></linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#5a5a5a"/><stop offset=".45" stop-color="#0a0a0a"/><stop offset="1" stop-color="#3c3c3c"/></linearGradient>
    <radialGradient id="glass" cx=".5" cy=".5" r=".5"><stop stop-color="#020204"/><stop offset=".42" stop-color="#080a14"/><stop offset=".7" stop-color="#131a35"/><stop offset=".9" stop-color="#1c1630"/><stop offset="1" stop-color="#050507"/></radialGradient>
    <radialGradient id="cyan"><stop stop-color="#7fb6e8" stop-opacity=".75"/><stop offset="1" stop-color="#3b6fb0" stop-opacity="0"/></radialGradient>
    <radialGradient id="rose"><stop stop-color="#c06aa8" stop-opacity=".6"/><stop offset="1" stop-color="#7a2f70" stop-opacity="0"/></radialGradient>
    <radialGradient id="amber"><stop stop-color="#f0c27a" stop-opacity=".55"/><stop offset="1" stop-color="#a86a20" stop-opacity="0"/></radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <path id="engrave" d="M250 402A152 152 0 1 1 250.1 402"/><clipPath id="front"><circle cx="250" cy="250" r="128"/></clipPath></defs>
  <circle cx="250" cy="250" r="241" fill="url(#barrel)"/>
  <circle cx="250" cy="250" r="241" fill="none" style="stroke:var(--m-lo)" stroke-width="14" stroke-dasharray="3.2 3.2"/>
  <circle cx="250" cy="250" r="227" fill="none" style="stroke:var(--m-lo)" stroke-width="2"/>
  <path d="${ticks}" style="stroke:var(--engrave)" stroke-width="1.6" opacity=".7"/>
  <g style="fill:var(--engrave)" font-family="Barlow,sans-serif" font-weight="500" font-size="21">${hours}</g>
  <path d="M${f(mx)} ${f(my)}L${f(nx)} ${f(ny)}" stroke="#e0262d" stroke-width="6"/>
  <circle cx="250" cy="250" r="180" fill="url(#rim)"/><circle cx="250" cy="250" r="176" fill="#0b0b0b"/>
  <text fill="#e9e9e9" font-family="Barlow,sans-serif" font-weight="500" font-size="17.5" letter-spacing=".6"><textPath href="#engrave" startOffset="25%" text-anchor="middle">Slowshot 24 / 27</textPath><textPath href="#engrave" startOffset="60%" text-anchor="middle">Entwickelt um 9 Uhr</textPath></text>
  <circle cx="250" cy="250" r="133" fill="url(#rim)"/><circle cx="250" cy="250" r="128" fill="url(#glass)"/>
  <g clip-path="url(#front)">
    <g fill="none" stroke="#fff"><circle cx="250" cy="250" r="112" opacity=".09"/><circle cx="250" cy="250" r="92" opacity=".07" stroke-width="3"/><circle cx="250" cy="250" r="66" opacity=".12"/></g>
    <circle cx="250" cy="250" r="62" fill="#050506"/><g stroke="#2b2c31" stroke-width="1.2">${iris}</g><circle cx="250" cy="250" r="33" fill="#000"/>
    <ellipse cx="196" cy="184" rx="58" ry="40" fill="url(#cyan)" transform="rotate(-42 196 184)"/>
    <ellipse cx="308" cy="318" rx="46" ry="30" fill="url(#rose)" transform="rotate(-42 308 318)"/>
    <ellipse cx="284" cy="288" rx="17" ry="11" fill="url(#amber)" transform="rotate(-42 284 288)"/>
    <path d="M134 262A118 118 0 0 1 262 134C236 164 176 180 134 262Z" fill="url(#sheen)"/>
  </g>`;
}

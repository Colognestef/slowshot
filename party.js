// Party-Modus: viele Handys, ein gemeinsamer Film. Der Server gibt die Bilder erst um 9 Uhr heraus.
import * as db from './db.js';
import { API } from './config.js';
import { develop, forUpload } from './film.js';

export const enabled = !!API;
const $ = id => document.getElementById(id);
const DAY = 86400000;
let ui; // Funktionen aus app.js

class ApiError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
async function api(method, path, { token, body, headers, signal } = {}) {
  const raw = body instanceof Blob;
  let r;
  try {
    r = await fetch(API + path, { method, signal, body: raw ? body : body && JSON.stringify(body), headers: { ...(token && { authorization: 'Bearer ' + token }), ...headers } });
  } catch { throw new ApiError(0, 'offline'); }
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => ({}))).error ?? 'server');
  return r;
}
const get = async (...a) => (await api(...a)).json();
const TEXT = {
  offline: 'Keine Verbindung zum Party-Server. Prüf dein Netz und versuch es noch einmal.',
  wrong_password: 'Das Passwort stimmt nicht.',
  slow_down: 'Zu viele Versuche. Warte eine Minute.',
  no_password_set: 'Auf dem Server ist noch kein Gastgeber-Passwort eingerichtet.',
  password_too_short: 'Das Gastgeber-Passwort auf dem Server ist zu kurz. Es braucht mindestens 12 Zeichen.',
  bad_date: 'Wähl ein Datum von heute an.',
  no_party: 'Diese Party gibt es nicht mehr.',
  closed: 'Der Gastgeber hat diese Party geschlossen.',
  over: 'Diese Party ist schon vorbei.',
  full: 'Diese Party ist voll.',
  too_early: 'Das Labor braucht noch einen Moment. Versuch es gleich noch einmal.'
};
const explain = e => TEXT[e.code] ?? 'Das hat nicht geklappt. Versuch es noch einmal.';
// Bekannte Fehler erklären, statt nur „hat nicht geklappt“ zu melden
const guard = fn => async (...a) => { $('toast').hidden = true; try { await fn(...a); } catch (e) { if (!(e instanceof ApiError)) console.error(e); ui.toast(explain(e)); } };

const linkTo = id => `${location.origin}${location.pathname}#p=${id}`;
export const partyInLink = () => enabled ? location.hash.match(/^#p=([\w-]{16})$/)?.[1] ?? null : null;
const record = async key => (await db.allRolls()).find(r => r.id === key);
const long = t => new Date(t).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const time = t => new Date(t).toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' }) + ' Uhr';

/* ---------- Einstieg über den Link ---------- */
export async function openParty(id) {
  ui.show('wait');
  const mine = await record('party-' + id);
  let info;
  try { info = await get('GET', '/p/' + id, { token: mine?.party.token }); } catch (e) {
    if (e.code === 'no_party' && mine) { await db.deleteRoll(mine.id); ui.useRoll(null, mine.id); }
    if (e.code === 'offline' && mine) return resume(mine);
    ui.toast(explain(e));
    return ui.home();
  }
  if (info.now >= info.readyAt) return openGallery(id);
  if (mine) return resume(mine);
  if (info.closed) { ui.toast(TEXT.closed); return ui.home(); }
  paintJoin(info);
  ui.show('join', info.shell);
}
function resume(r) {
  if (r.status !== 'active') return ui.goLab();
  ui.useRoll(r); ui.goCamera();
}

let joining;
function paintJoin(info) {
  joining = info;
  $('join-name').textContent = info.name;
  $('join-lead').textContent = `Du hast ${info.size} Bilder. Alle Gäste fotografieren auf denselben Film, und am ${long(info.readyAt)} um ${time(info.readyAt)} seht ihr gemeinsam, was drauf ist.`;
  $('join-consent').textContent = `Meine Bilder und mein Name dürfen bis zum ${new Date(info.deleteAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })} auf einem Server in der EU liegen. Sehen kann sie dann jeder, der den Partylink hat.`;
}

/* ---------- Party starten und verwalten ---------- */
let hosting, hostTimer;
async function openHost(r) {
  hosting = r;
  $('host-name').textContent = r.party.name;
  $('host-when').textContent = `Die Bilder gibt es am ${long(r.readyAt)} um ${time(r.readyAt)}. Gelöscht wird alles am ${long(r.deleteAt)}.`;
  $('host-count').textContent = '';
  drawQr($('host-qr'), linkTo(r.party.id));
  ui.show('host', r.shell);
  poster = null;
  makePoster(r).then(f => { if (hosting === r) poster = f; }).catch(console.error);
  clearInterval(hostTimer);
  hostTimer = setInterval(() => { if ($('host').hidden) clearInterval(hostTimer); else if (!document.hidden) refreshHost().catch(() => { }); }, 30000);
  await refreshHost();
}
async function refreshHost() {
  const r = hosting;
  try {
    const i = await get('GET', '/p/' + r.party.id, { token: r.party.token });
    if (hosting !== r) return;
    $('host-count').textContent = `${i.guests === 1 ? '1 Gast' : i.guests + ' Gäste'}, ${ui.photos(i.photos)}`;
    $('host-close').textContent = i.closed ? 'Party wieder öffnen' : 'Party schließen';
    $('host-close').dataset.closed = i.closed;
    $('host-join').textContent = i.now >= i.readyAt ? 'Galerie ansehen' : 'Selbst mitfotografieren';
  } catch (e) {
    if (e.code === 'no_party') { await db.deleteRoll(r.id); ui.toast(TEXT.no_party); return ui.goLab(); }
    throw e;
  }
}

let qrLib;
const modules = async text => {
  qrLib ??= import('./qr.js').then(m => m.qrcode ?? m.default);
  const q = (await qrLib)(0, 'M'); q.addData(text); q.make();
  return { n: q.getModuleCount(), dark: (y, x) => q.isDark(y, x) };
};
async function drawQr(canvas, text, size = 1000) {
  const { n, dark } = await modules(text), px = Math.floor(size / (n + 8)), x = canvas.getContext('2d');
  canvas.width = canvas.height = px * (n + 8); // vier Module Rand, sonst erkennen Kameras den Code schlecht
  x.fillStyle = '#fff'; x.fillRect(0, 0, canvas.width, canvas.height); x.fillStyle = '#000';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (dark(i, j)) x.fillRect((j + 4) * px, (i + 4) * px, px, px);
}
let poster;
async function makePoster(r) {
  await Promise.all(['500 100px Barlow', '400 50px Barlow', '600 50px Barlow'].map(f => document.fonts.load(f))).catch(() => { });
  const c = document.createElement('canvas'), qr = document.createElement('canvas'), W = 1240, H = 1754;
  await drawQr(qr, linkTo(r.party.id), 940);
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const [ground, ink] = ui.shellColour(r.shell);
  x.fillStyle = ground; x.fillRect(0, 0, W, H);
  x.fillStyle = ink; x.textAlign = 'center';
  let s = 150; do x.font = `500 ${s -= 6}px Barlow, sans-serif`; while (x.measureText(r.party.name).width > W - 140 && s > 40);
  x.fillText(r.party.name, W / 2, 250);
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(130, 340, 980, 980, 10); x.fill();
  x.drawImage(qr, 150, 360, 940, 940);
  x.fillStyle = ink; x.font = '600 62px Barlow, sans-serif'; x.fillText('Scannen und mitfotografieren', W / 2, 1440);
  x.font = '400 44px Barlow, sans-serif'; x.fillText('24 Bilder für jeden, ganz ohne App', W / 2, 1515);
  x.fillText('Heute fotografiert, morgen um 9 Uhr entwickelt', W / 2, 1610);
  const b = await new Promise(ok => c.toBlob(ok, 'image/png'));
  return new File([b], 'slowshot-einladung.png', { type: 'image/png' });
}

/* ---------- Bilder im Hintergrund hochladen ---------- */
let running = false, again = false, retry;
const stopped = new Set();
export function kick(delay = 0) { if (enabled) { clearTimeout(retry); retry = setTimeout(upload, delay); } }
async function upload() {
  if (running) { again = true; return; }
  running = true;
  let failed = false;
  try {
    for (const r of (await db.allRolls()).filter(r => r.id.startsWith('party-') && !stopped.has(r.id))) {
      for (let s of await db.shotsOf(r.id)) {
        try {
          if (!s.up) { // einmal entwickeln, dann bleibt nur noch das Hochladen
            const up = await forUpload(await develop(s, r)), { raw, ...rest } = s;
            if (!await record(r.id)) break; // Party inzwischen gelöscht
            s = { ...rest, up };
            await db.saveShot(s);
          }
          await api('PUT', `/p/${r.party.id}/photos/${s.id}`, { token: r.party.token, body: new Blob([s.up.thumb, s.up.full], { type: 'image/jpeg' }), headers: { 'x-thumb-size': String(s.up.thumb.byteLength), 'x-taken-at': String(s.takenAt) } });
          await db.deleteShot(s.id);
        } catch (e) {
          if (!(e instanceof ApiError)) throw e;
          if (e.code === 'film_full') { await db.deleteShot(s.id); continue; }
          if (e.status >= 400 && e.status < 500 && e.status !== 429) { stopped.add(r.id); break; } // geschlossen oder gelöscht: nicht endlos versuchen
          failed = true; break;
        }
        ui.progress();
      }
    }
  } catch (e) { console.error(e); failed = true; } finally {
    running = false;
    if (again) { again = false; kick(); } else if (failed) kick(15000);
  }
}
export const waiting = async r => (await db.shotsOf(r.id)).length;

/* ---------- Gemeinsame Galerie ---------- */
export async function openGallery(id) {
  ui.show('wait');
  const all = await db.allRolls(), host = all.find(r => r.id === 'host-' + id), mine = all.find(r => r.id === 'party-' + id);
  if (mine?.status === 'active') { await db.saveRoll({ ...mine, status: 'lab', droppedAt: Date.now() }); ui.useRoll(null, mine.id); }
  const tokens = [mine?.party.token, host?.party.token].filter(Boolean);
  // Als Gast erkennt der Server eigene Bilder, als Gastgeber darf man alle löschen. Eine geschlossene Party sieht nur der Gastgeber.
  const load = async (path, raw) => {
    for (const [i, token] of [...tokens, undefined].entries()) {
      try { const r = await api('GET', `/p/${id}${path}`, { token }); return raw ? r.blob() : r.json(); }
      catch (e) { if (e.code !== 'closed' || i >= tokens.length) throw e; }
    }
  };
  try {
    const info = await load('');
    let after = '';
    const more = async () => {
      if (after === null) return [];
      const page = await load('/photos' + (after && '?after=' + after));
      after = page.next;
      return page.photos.map(p => {
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(p.thumb), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
        const it = {
          url, alt: `Bild von ${p.by}, ${new Date(p.taken).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`, by: p.by,
          async load() { // großes Bild erst holen, wenn es gebraucht wird
            it.busy ??= load('/photos/' + p.id, true).then(b => { it.file = new File([b], `slowshot-${p.id}.jpg`, { type: 'image/jpeg' }); it.full = URL.createObjectURL(it.file); });
            try { await it.busy; } catch (e) { it.busy = null; throw e; }
          },
          release() { if (it.full) URL.revokeObjectURL(it.full); it.file = it.full = it.busy = null; }
        };
        const key = p.mine ? mine?.party.token : host?.party.token;
        if (key || host) it.remove = () => api('DELETE', `/p/${id}/photos/${p.id}`, { token: key ?? host.party.token });
        return it;
      });
    };
    const first = await more();
    ui.openShared({ name: info.name, total: info.photos, shell: info.shell, items: first, more, done: () => after === null });
  } catch (e) {
    if (e.code === 'no_party') for (const r of [host, mine]) if (r) await db.deleteRoll(r.id);
    ui.toast(explain(e));
    await ui.home();
  }
}

/* ---------- Labor ---------- */
export function calendarLink(r) {
  const z = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, ''), esc = s => s.replace(/[\\;,]/g, '\\$&');
  const a = document.createElement('a');
  a.className = 'plain'; a.textContent = 'In den Kalender eintragen'; a.download = 'slowshot.ics';
  a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Slowshot//DE', 'BEGIN:VEVENT', `UID:${r.party.id}@slowshot`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(r.readyAt)}`, `DTEND:${z(r.readyAt + 900000)}`, `SUMMARY:${esc('Bilder von ' + r.party.name + ' sind entwickelt')}`, `URL:${linkTo(r.party.id)}`, `DESCRIPTION:${linkTo(r.party.id)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Slowshot', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
  return a;
}
// Hat der Gastgeber eine Party gelöscht, verschwindet sie auch bei den Gästen aus dem Labor.
// Ein eingelegter Film, auf dem schon Bilder sind, bleibt: den nimmt niemand mitten im Knipsen aus der Kamera.
async function tidy() {
  let gone = false, empty = false;
  for (const r of (await db.allRolls()).filter(r => r.id.startsWith('party-') || r.id.startsWith('host-'))) {
    try { await get('GET', '/p/' + r.party.id, { token: r.party.token }); } catch (e) {
      if (e.code !== 'no_party') { if (e.code === 'offline') return; continue; }
      const now = await record(r.id);
      if (!now || now.status === 'active' && now.count) continue;
      await db.deleteRoll(r.id); gone = true;
      if (now.status === 'active') { ui.useRoll(null, r.id); empty = true; }
    }
  }
  if (empty && !$('camera').hidden) await ui.home(); else if (gone) ui.progress();
}
export const removeParty = guard(async r => {
  let n = 0;
  try { n = (await get('GET', '/p/' + r.party.id, { token: r.party.token })).photos; } catch (e) { if (e.code !== 'no_party') throw e; }
  if (!await ui.ask(`„${r.party.name}“ löschen?`, `${n ? ui.photos(n) + ' und alle Namen werden' : 'Die Party wird'} sofort und endgültig gelöscht, für alle Gäste. Auch der QR-Code funktioniert dann nicht mehr.`, 'Endgültig löschen')) return;
  try { await get('DELETE', '/p/' + r.party.id, { token: r.party.token }); } catch (e) { if (e.code !== 'no_party') throw e; }
  await db.deleteRoll(r.id);
  await db.deleteRoll('party-' + r.party.id); // den eigenen Gastfilm dieser Party gibt es dann auch nicht mehr
  ui.useRoll(null, 'party-' + r.party.id);
  await ui.goLab();
});
export let startParty = null;
export const manage = guard(openHost);

/* ---------- Verdrahtung ---------- */
export async function init(functions) {
  ui = functions;
  if (!enabled) return;
  $('party-start').hidden = false;
  for (const r of await db.allRolls()) if (r.deleteAt && r.deleteAt < Date.now()) await db.deleteRoll(r.id); // auf dem Server ist die Party dann auch weg

  $('party-start').onclick = startParty = () => {
    const d = new Date(), f = $('new-form').elements;
    f.date.value = f.date.min = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    f.shell.value = $('load-form').elements.shell.value;
    if (f.film.value === '') f.film.value = 'gold';
    ui.show('new', f.shell.value);
  };
  for (const r of $('new-form').elements.shell) r.onchange = () => ui.show('new', r.value);
  $('new-form').onsubmit = guard(async e => {
    e.preventDefault();
    const form = e.target, f = new FormData(form), button = form.querySelector('.primary');
    button.disabled = true;
    try {
      const p = await get('POST', '/parties', { token: f.get('password'), body: { name: f.get('name'), date: f.get('date'), film: f.get('film'), shell: f.get('shell'), quick: ui.fast } });
      const r = { id: 'host-' + p.id, status: 'host', film: p.film, shell: p.shell, readyAt: p.readyAt, deleteAt: p.deleteAt, createdAt: Date.now(), count: 0, party: { id: p.id, name: p.name, token: p.hostToken } };
      await db.saveRoll(r);
      navigator.storage?.persist?.().catch(() => { });
      form.elements.name.value = '';
      await openHost(r);
    } finally { button.disabled = false; }
  });

  $('join-form').onsubmit = guard(async e => {
    e.preventDefault();
    const i = joining, button = e.target.querySelector('.primary');
    button.disabled = true;
    try {
      const p = await get('POST', `/p/${i.id}/join`, { body: { name: new FormData(e.target).get('name'), consent: true } });
      const r = { id: 'party-' + p.id, status: 'active', film: p.film, shell: p.shell, size: p.size, stamp: true, count: 0, wound: true, readyAt: p.readyAt, deleteAt: p.deleteAt, createdAt: Date.now(), usedAt: Date.now(), party: { id: p.id, name: p.name, token: p.token } };
      await db.saveRoll(r);
      navigator.storage?.persist?.().catch(() => { });
      ui.useRoll(r); ui.goCamera();
    } finally { button.disabled = false; }
  });

  $('host-share').onclick = guard(async () => {
    const url = linkTo(hosting.party.id);
    if (navigator.share) { try { await navigator.share({ title: hosting.party.name, text: `Knips mit bei „${hosting.party.name}“:`, url }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; }
    await navigator.clipboard.writeText(url); ui.toast('Link kopiert.');
  });
  $('host-poster').onclick = guard(async () => { if (poster) await ui.share([poster]); else ui.toast('Die Einladung wird noch gezeichnet. Tippe gleich noch einmal.'); });
  $('host-join').onclick = guard(() => openParty(hosting.party.id));
  $('host-close').onclick = guard(async () => {
    const closed = $('host-close').dataset.closed !== 'true';
    if (closed && !await ui.ask('Party schließen?', 'Niemand kann mehr beitreten, knipsen oder die Galerie ansehen, bis du sie wieder öffnest. Es wird nichts gelöscht.', 'Schließen')) return;
    await get('POST', `/p/${hosting.party.id}/closed`, { token: hosting.party.token, body: { closed } });
    await refreshHost();
  });
  $('host-delete').onclick = () => removeParty(hosting);

  addEventListener('hashchange', () => { const id = partyInLink(); if (id) openParty(id).catch(console.error); });
  addEventListener('online', () => kick());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(500); });
  kick(1500);
  setTimeout(() => tidy().catch(console.error), 1500);
}

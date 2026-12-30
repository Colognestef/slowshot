import * as db from './db.js';
import { develop, rotate, toBuffer } from './film.js';
import * as sound from './sound.js';
import * as party from './party.js';
import { drawCamera } from './camera.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const FAST = new URLSearchParams(location.search).has('schnell'); // zum Testen: Labor braucht 10 Sekunden
const FILM = { gold: 'Goldton', green: 'Kühlgrün', bw: 'Schwarzweiß' };
const SHELL = { black: ['Schwarz', '#000000', '#ffffff'], silver: ['Silber', '#dfe0e1', '#0a0a0a'], olive: ['Oliv', '#30342a', '#f6f5ee'], burgundy: ['Bordeaux', '#2b0b12', '#fbf2f2'] };
const shellOf = r => SHELL[r?.shell] ? r.shell : 'black'; // ältere Filme haben andere oder keine Gehäuse
const chosenShell = () => $('load-form').elements.shell.value;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let roll = null;      // eingelegter Film
let stream = null, camRun = 0;
let facing = 'environment'; // oder 'user' für die Frontkamera
let busy = false, wound = 1, flashOn = false, flashReady = false;
let album = null;     // { roll, items: [{ shot, url, file }] }

/* ---------- Ansichten ---------- */
let view;
function show(name, colour) {
  const was = view;
  view = name;
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== name;
  const shell = colour ?? (name === 'camera' ? shellOf(roll) : chosenShell());
  document.documentElement.dataset.shell = shell;
  paintLoad();
  const dark = name === 'lab' || name === 'album';
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]').content = dark ? '#000000' : SHELL[shell][1];
  if (view !== was) scrollTo(0, 0);
  if (name === 'camera') startCamera(); else stopCamera();
  if (name !== 'album') closeAlbum();
}
const goCamera = () => { if (roll) { paintCamera(); show('camera'); } else show('load'); };
const goLab = async () => { await paintLab(); show('lab'); };

let toastTimer;
function toast(text) {
  $('toast').textContent = text; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 5000);
}
function ask(title, text, yes) {
  const d = $('ask');
  d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text;
  const [no, ok] = d.querySelectorAll('button');
  ok.textContent = yes;
  d.returnValue = 'no';
  no.onclick = () => d.close('no'); ok.onclick = () => d.close('yes');
  d.showModal();
  return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'yes'), { once: true }));
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { console.error(e); toast('Das hat nicht geklappt. Versuch es noch einmal.'); } };

/* ---------- Film einlegen ---------- */
$('load-form').onsubmit = guard(async e => {
  e.preventDefault();
  sound.wake();
  const f = new FormData(e.target), film = f.get('film');
  const next = { id: newId(), surprise: film === 'random', film: film === 'random' ? Object.keys(FILM)[Math.random() * 3 | 0] : film, shell: f.get('shell'), size: +f.get('size'), stamp: f.has('stamp'), count: 0, wound: true, status: 'active', createdAt: Date.now() };
  await db.saveRoll(next);
  roll = next;
  navigator.storage?.persist?.().catch(() => {});
  goCamera();
});

const BOX = { gold: ['Goldton', 'Warm, wie im letzten Abendlicht'], green: ['Kühlgrün', 'Klar und kühl, sanfte Schatten'], bw: ['Schwarzweiß', 'Tiefe Schwärzen, kräftiger Kontrast'], random: ['Zufall', 'Welcher es war, siehst du im Labor'] };
function box(film, size) {
  const b = el('i', 'box'); b.dataset.film = film;
  b.append(el('b', '', BOX[film][0]), el('span', '', BOX[film][1]), el('em', '', size));
  return b;
}
function paintLoad() {
  const f = $('load-form').elements, film = f.film.value;
  $('chosen-box').replaceChildren(box(film, f.size.value));
  $('chosen-film').textContent = BOX[film][0];
  $('chosen-more').textContent = `${f.size.value} Bilder, ${f.stamp.checked ? 'mit' : 'ohne'} Datum`;
  $('shell-name').textContent = SHELL[f.shell.value][0];
  for (const n of $('rail').querySelectorAll('em')) n.textContent = f.size.value;
}
$('rail').append(...Object.keys(BOX).map((film, i) => {
  const l = el('label'), r = el('input');
  Object.assign(r, { type: 'radio', name: 'film', value: film, checked: !i }); r.setAttribute('aria-label', `${BOX[film][0]}: ${BOX[film][1]}`);
  l.append(r, box(film, 24)); return l;
}));
const centre = (l, smooth) => $('rail').scrollTo({ left: l.offsetLeft - ($('rail').clientWidth - l.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'instant' });
$('choose').onclick = () => { $('sheet').showModal(); centre($('rail').querySelector(':checked').parentNode); };
$('sheet-done').onclick = () => $('sheet').close();
$('sheet').onclick = e => { if (e.target === $('sheet') && e.clientY < $('sheet').getBoundingClientRect().top) $('sheet').close(); }; // daneben getippt
let railTimer;
$('rail').onscroll = () => { // die Schachtel in der Mitte ist gewählt
  clearTimeout(railTimer);
  railTimer = setTimeout(() => {
    if (!$('sheet').open) return;
    const mid = $('rail').scrollLeft + $('rail').clientWidth / 2, off = l => Math.abs(l.offsetLeft + l.offsetWidth / 2 - mid);
    const l = [...$('rail').children].reduce((a, b) => off(b) < off(a) ? b : a);
    l.firstChild.checked = true; paintLoad();
  }, 110);
};
$('load-form').onchange = e => { if (e.target.name === 'film') centre(e.target.parentNode, true); paintLoad(); };
for (const r of $('load-form').elements.shell) r.onchange = () => show('load'); // Farbe sofort zeigen

/* ---------- Kamera ---------- */
async function startCamera() {
  const run = ++camRun;
  $('cam-error').hidden = true;
  if (stream?.active) return;
  try {
    if (!navigator.mediaDevices) throw { name: 'Insecure' };
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    if (run !== camRun || view !== 'camera') return s.getTracks().forEach(t => t.stop());
    stream = s;
    showFacing(s.getVideoTracks()[0].getSettings().facingMode ?? facing);
    $('video').srcObject = s;
    await $('video').play();
  } catch (e) {
    if (run !== camRun || e.name === 'AbortError') return;
    $('cam-error').querySelector('p').textContent = {
      Insecure: 'Die Kamera funktioniert nur über eine https-Adresse. Öffne die Seite über deinen Hosting-Link.',
      NotAllowedError: 'Safari darf die Kamera nicht benutzen. Erlaube sie in den iPhone-Einstellungen unter Apps, Safari, Kamera.',
      NotFoundError: 'An diesem Gerät ist keine Kamera angeschlossen.'
    }[e.name] ?? 'Die Kamera ist gerade nicht erreichbar. Schließe andere Apps, die sie benutzen.';
    $('cam-error').hidden = false;
  }
}
function showFacing(now) {
  const front = now === 'user';
  facing = front ? 'user' : 'environment';
  document.querySelector('.finder').classList.toggle('front', front);
  $('flip-label').textContent = front ? 'Vorne' : 'Hinten';
  $('flip').setAttribute('aria-label', `Kamera wechseln, aktuell ${front ? 'vorne' : 'hinten'}`);
}
$('flip').onclick = async () => { // geht vor jedem Bild; iOS erlaubt nur eine Kamera gleichzeitig, also erst aus, dann an
  if (busy) return;
  sound.wake();
  showFacing(facing === 'user' ? 'environment' : 'user');
  stopCamera();
  await startCamera();
};
function stopCamera() {
  camRun++;
  stream?.getTracks().forEach(t => t.stop());
  stream = null; $('video').srcObject = null;
}
$('cam-error').querySelector('button').onclick = startCamera;
$('video').onresize = $('video').onloadedmetadata = () => {
  const v = $('video'); if (v.videoWidth) document.querySelector('.finder').classList.toggle('wide', v.videoWidth > v.videoHeight);
};

function paintCamera() {
  const left = roll.size - roll.count;
  $('counter').querySelector('.num').textContent = left;
  $('counter').setAttribute('aria-label', `${left} Bilder übrig`);
  wound = roll.wound ? 1 : 0;
  $('film-name').textContent = roll.party?.name ?? (roll.surprise ? 'Überraschungsfilm' : FILM[roll.film]);
  turn();
  hint();
}
// Der Ring zeigt immer das aktuelle Bild; ein Bild weiter sind 160 Pixel Weg, genau wie der Finger
const PITCH = 160;
let engraved = 0;
function turn() {
  if (!roll) return;
  if (engraved !== roll.size) {
    engraved = roll.size;
    $('scale').replaceChildren(...Array.from({ length: roll.size * 10 + 1 }, (_, i) => {
      const e = el(i % 10 ? 'i' : 'b', '', i % 10 || i / 10 + 1 > roll.size ? null : i / 10 + 1);
      e.style.left = i * PITCH / 10 + 'px'; return e;
    }));
  }
  wheel.style.setProperty('--x', -Math.max(0, roll.count - 1 + wound) * PITCH + 'px');
}
const hint = () => {
  $('hint').classList.remove('warn'); wheel.classList.remove('nudge');
  $('hint').textContent = wound >= 1 ? 'Bereit' : 'Ring nach links ziehen, um aufzuziehen';
};
function mustWind() { // ausgelöst, ohne aufzuziehen: deutlich zeigen, was fehlt
  sound.locked();
  hint();
  $('hint').textContent = 'Bitte erst aufziehen: Ring nach links';
  void $('hint').offsetWidth; // Animation bei jedem Drücken neu starten
  $('hint').classList.add('warn'); wheel.classList.add('nudge');
}

// Der Auslöser ist ein echter iOS-Schalter: Der Fingertipp selbst löst auf iOS 18+ das haptische Klicken aus.
$('shutter').onchange = guard(shoot);
$('shutter').onkeydown = e => { if (e.key === 'Enter') e.target.click(); };

async function shoot() {
  sound.wake();
  if (busy || !roll) return;
  if (roll.party && Date.now() >= roll.readyAt) return handIn(); // die Party ist vorbei
  if (wound < 1) return mustWind();
  const v = $('video');
  if (!stream || v.readyState < 2) return toast('Die Kamera ist noch nicht bereit.');
  busy = true;
  const flash = flashOn && flashReady, track = stream.getVideoTracks()[0];
  let torch = false;
  try {
    if (flash) {
      if (facing === 'user') { $('screen-flash').hidden = false; await wait(420); } // der Bildschirm ist der Blitz
      else if (track.getCapabilities?.().torch) torch = await track.applyConstraints({ advanced: [{ torch: true }] }).then(() => true, () => false);
      if (torch) await wait(380); // Belichtung nachregeln lassen
      document.querySelector('.finder').classList.add('fire');
    }
    sound.click();
    document.querySelector('.finder').classList.add('shut');
    const c = grab(v);
    const raw = await toBuffer(c, .92);
    const next = { ...roll, count: roll.count + 1, wound: false, usedAt: Date.now() };
    await db.saveBoth(next, { id: newId(), rollId: roll.id, n: next.count, takenAt: Date.now(), flash, seed: Math.random() * 2 ** 31 | 0, raw });
    roll = next;
    paintCamera();
    if (roll.party) party.kick(4000); // sonst schon früher, sobald das Rad einrastet
  } catch (e) {
    console.error(e);
    toast(e?.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Sichere alte Abzüge und wirf sie im Labor weg.' : 'Das Bild wurde nicht gespeichert. Drück noch einmal ab.');
  } finally {
    if (torch) track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
    await wait(110);
    $('screen-flash').hidden = true;
    document.querySelector('.finder').classList.remove('shut');
    document.querySelector('.finder').classList.remove('fire');
    if (flash) chargeFlash();
    busy = false;
  }
  if (roll.count >= roll.size) { sound.rewind(); await handIn(); }
}

function grab(v) { // auf Kleinbildformat 3:2 beschneiden
  const vw = v.videoWidth, vh = v.videoHeight, ratio = vw > vh ? 3 / 2 : 2 / 3;
  const sw = Math.min(vw, vh * ratio), sh = sw / ratio, k = Math.min(1, 1800 / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return c;
}

let flashTimer;
function chargeFlash() {
  clearTimeout(flashTimer);
  flashReady = false;
  $('flash').classList.toggle('charging', flashOn);
  $('flash-label').textContent = flashOn ? 'Blitz lädt' : 'Blitz aus';
  if (!flashOn) return;
  sound.charge();
  flashTimer = setTimeout(() => { flashReady = true; $('flash').classList.remove('charging'); $('flash-label').textContent = 'Blitz an'; }, 1900);
}
$('flash').onclick = () => {
  sound.wake();
  flashOn = !flashOn;
  $('flash').setAttribute('aria-pressed', flashOn);
  chargeFlash();
};

/* Ring: ziehen, bis er einrastet */
const wheel = $('wheel');
let lastX = null, travel = 0, moved = 0;
function wind(px) {
  if (wound >= 1 || !roll || px <= 0) return;
  travel += px;
  while (travel >= 14) { travel -= 14; sound.ratchet(); }
  wound = Math.min(1, wound + px / PITCH);
  turn();
  if (wound >= 1) {
    roll.wound = true;
    db.saveRoll(roll).catch(console.error);
    sound.locked(); hint();
    if (roll.party) party.kick(300);
  }
}
wheel.onpointerdown = e => { sound.wake(); lastX = e.clientX; moved = 0; wheel.setPointerCapture(e.pointerId); };
wheel.onpointermove = e => { if (lastX === null) return; const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx); wind(-dx); };
wheel.onpointerup = wheel.onpointercancel = () => lastX = null;
wheel.onclick = async e => { // Antippen dreht ein Stück, Tastatur und VoiceOver ganz
  if (e.detail && moved > 6) return;
  for (let i = e.detail ? 6 : 24; i--;) { wind(8); await wait(16); }
};

/* ---------- Abgabe ---------- */
// Nächster Morgen, 9:00 Uhr. Wer nach Mitternacht (bis 5 Uhr) abgibt, bekommt die Bilder noch am selben Morgen.
export function readyTime(now = new Date()) {
  if (FAST) return now.getTime() + 10000;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() < 5 ? 0 : 1), 9).getTime();
}
async function handIn() {
  await db.saveRoll({ ...roll, status: 'lab', droppedAt: Date.now(), readyAt: roll.party ? roll.readyAt : readyTime() });
  roll = null;
  await goLab();
}
$('handin').onclick = guard(async () => {
  if (busy) return;
  if (!roll.count) return toast('Auf dem Film ist noch kein Bild.');
  const left = roll.size - roll.count;
  if (await ask('Film jetzt abgeben?', `${left === 1 ? 'Ein Bild bleibt' : left + ' Bilder bleiben'} unbelichtet. Danach kannst du auf diesem Film nicht mehr knipsen.`, 'Film abgeben')) { sound.rewind(); await handIn(); }
});

/* ---------- Labor ---------- */
const day = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const photos = n => n === 1 ? '1 Bild' : n + ' Bilder';
let labRolls = [];
async function paintLab() {
  const stamp = r => r.droppedAt ?? r.createdAt;
  labRolls = (await db.allRolls()).filter(r => r.id !== roll?.id).sort((a, b) => (b.status === 'active') - (a.status === 'active') || stamp(b) - stamp(a));
  $('bags').replaceChildren(...labRolls.map(r => { const a = bag(r); if (!r.id.startsWith('party-')) a.lastChild.append(remover(r)); return a; }));
  if (!labRolls.length) {
    const box = el('div', 'empty'), b = el('button', 'primary', 'Zur Kamera');
    b.onclick = goCamera; box.append(el('p', '', 'Noch kein Film im Labor. Knips einen voll oder gib ihn früher ab.'), b);
    $('bags').append(box);
  }
  if (roll?.party && !labRolls.some(r => r.status === 'active')) { // während der Party trotzdem einen eigenen Film beginnen
    const b = el('button', 'plain', 'Eigenen Film einlegen');
    b.onclick = () => { roll = null; show('load'); }; $('bags').append(b);
  }
  if (party.enabled) { const b = el('button', 'plain', 'Party starten'); b.onclick = () => party.startParty(); $('bags').append(b); }
  tickLab();
}
// Löschen: eigene Filme und Partys, die man selbst veranstaltet. Als Gast kann man keine Party löschen.
const developing = new Set();
function remover(r) {
  const b = el('button', 'plain del', r.status === 'host' ? 'Party löschen' : r.status === 'done' ? 'Album löschen' : 'Film löschen');
  b.onclick = r.status === 'host' ? () => party.removeParty(r) : guard(() => removeFilm(r));
  return b;
}
async function removeFilm(r) {
  if (developing.has(r.id)) return toast('Dieser Film wird gerade entwickelt. Warte kurz.');
  let title, text;
  if (r.status === 'done') {
    title = `Album vom ${day(r.createdAt)} löschen?`;
    text = `${photos(r.count)} ${r.count === 1 ? 'wird' : 'werden'} endgültig gelöscht. Sichere vorher, was du behalten willst.`;
  } else {
    title = 'Film löschen?';
    text = r.count ? `${photos(r.count)} ${r.count === 1 ? 'wird' : 'werden'} endgültig gelöscht, ohne dass du ${r.count === 1 ? 'es' : 'sie'} gesehen hast.` : 'Auf dem Film ist noch kein Bild.';
  }
  if (!await ask(title, text, 'Löschen')) return;
  await db.deleteRoll(r.id);
  await goLab();
}
function bag(r) {
  const a = el('article', 'bag'), flap = el('div', 'flap'), box = el('div', 'bag-in');
  flap.append(el('b', '', r.party?.name ?? FILM[r.film]), el('span', '', r.status === 'host' ? 'Gastgeber' : photos(r.count)));
  a.append(flap, box);
  const action = (title, label, run) => { const b = el('button', 'primary', label); b.onclick = run; box.append(el('h2', '', title), b); return a; };
  if (r.status === 'host') return action(`Deine Party vom ${day(r.createdAt)}`, 'Party verwalten', () => party.manage(r));
  if (r.party && Date.now() >= r.readyAt) return action('Die Bilder sind da', 'Galerie ansehen', guard(() => party.openGallery(r.party.id)));
  if (r.status === 'active') return action(`Noch ${photos(r.size - r.count)} auf dem Film`, 'Weiterknipsen', () => { roll = r; goCamera(); });
  if (r.status !== 'done' && Date.now() < r.readyAt) {
    const same = new Date(r.readyAt).toDateString(), today = new Date(), tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const when = same === today.toDateString() ? 'heute' : same === tomorrow.toDateString() ? 'morgen' : 'am ' + day(r.readyAt);
    const time = new Date(r.readyAt).toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' });
    const c = el('div', 'count'); c.dataset.at = r.readyAt; c.setAttribute('role', 'timer');
    box.append(el('h2', '', `Abholbereit ${when} um ${time} Uhr`), c, el('p', '', `Abgegeben am ${day(r.droppedAt)}`));
    if (r.party) {
      const p = box.lastChild;
      party.waiting(r).then(n => p.textContent = n ? `${r.count - n} von ${r.count} hochgeladen. Lass die Seite noch kurz offen.` : 'Alle Bilder sind hochgeladen. Du kannst die Seite schließen.').catch(console.error);
      box.append(party.calendarLink(r));
    }
  } else {
    const b = el('button', 'primary', r.status === 'done' ? 'Abzüge ansehen' : 'Fototasche öffnen');
    b.onclick = guard(async () => { b.disabled = true; try { if (r.status !== 'done') await developRoll(r, box, b); await openAlbum(r); } finally { b.disabled = false; } });
    box.append(el('h2', '', r.status === 'done' ? `Film vom ${day(r.createdAt)}` : 'Deine Bilder sind da'), b);
  }
  return a;
}
function tickLab() {
  let due = false;
  for (const c of document.querySelectorAll('.count')) {
    const s = Math.ceil((c.dataset.at - Date.now()) / 1000);
    if (s <= 0) due = true;
    else { // feste Breite je Ziffer, damit nichts springt
      const text = [s / 3600, s / 60 % 60, s % 60].map(n => String(n | 0).padStart(2, '0')).join(':');
      if (c.textContent !== text) c.replaceChildren(...[...text].map(z => el('span', z === ':' ? 'colon' : '', z)));
    }
  }
  return due;
}
setInterval(() => { if (view === 'lab' && tickLab()) paintLab().catch(console.error); }, 500);

async function developRoll(r, box, button) {
  const bar = el('div', 'bar'), fill = el('i'), text = el('p');
  bar.append(fill); button.hidden = true; box.append(bar, text);
  developing.add(r.id);
  try {
    const shots = await db.shotsOf(r.id);
    for (const [i, s] of shots.entries()) {
      text.textContent = `Bild ${i + 1} von ${shots.length} wird abgezogen`;
      await wait(30); // Anzeige aktualisieren lassen
      if (!s.print) { // nach einem Abbruch geht es hier weiter
        const print = await develop(s, r);
        const { raw, ...rest } = s;
        await db.saveShot({ ...rest, print });
      }
      fill.style.width = (i + 1) / shots.length * 100 + '%';
    }
    r.status = 'done';
    await db.saveRoll(r);
  } finally { developing.delete(r.id); bar.remove(); text.remove(); button.hidden = false; }
}

/* ---------- Abzüge ---------- */
const makeFile = s => new File([s.print], `slowshot-${new Date(s.takenAt).toLocaleDateString('sv')}-${String(s.n).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
const item = shot => {
  const file = makeFile(shot);
  return { shot, file, url: URL.createObjectURL(file), alt: `Bild ${shot.n}, aufgenommen ${new Date(shot.takenAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}` };
};
const drop = it => { URL.revokeObjectURL(it.url); it.release?.(); };
async function openAlbum(r) {
  const items = (await db.shotsOf(r.id)).map(item);
  if (view !== 'lab') return items.forEach(drop);
  setAlbum({ roll: r, items }, day(r.createdAt));
}
function setAlbum(next, title, colour) {
  closeAlbum();
  album = next;
  const shared = !!album.more;
  $('album-title').textContent = title;
  $('prints').classList.toggle('grid', shared);
  $('v-rotate').hidden = shared;
  $('toss').hidden = shared;
  $('share-all').hidden = $('pick').hidden = !album.items.length;
  $('share-all').textContent = shared ? 'Bilder zum Sichern auswählen' : 'Alle sichern oder teilen';
  setPicking(false);
  $('album-note').textContent = !shared ? '' : album.items.length ? `${photos(album.total)} von allen Gästen` : 'Auf diesem Film ist kein Bild.';
  paintPrints();
  show('album', colour);
}
function closeAlbum() {
  if (picking) setPicking(false);
  album?.items.forEach(drop);
  album = null; $('prints').replaceChildren(); $('strip').replaceChildren();
}
const image = it => { const i = el('img'); i.src = it.full ?? it.url; i.alt = it.alt; return i; };
const print = it => {
  const b = el('button'), i = image(it); i.src = it.url; b.append(i, el('i', 'tick'));
  it.button = b; b.onclick = () => picking ? togglePick(it) : openViewer(album.items.indexOf(it)); return b;
};
const slide = it => { const d = el('div'); d.append(image(it)); return d; };
const paintPrints = () => $('prints').replaceChildren(...album.items.map(print));

// Gemeinsame Galerie: weitere Seiten laden, sobald man ans Ende kommt
async function loadMore() {
  const a = album;
  if (!a?.more || a.loading || a.done()) return;
  a.loading = true;
  try {
    const items = await a.more();
    if (album !== a) return items.forEach(drop);
    a.items.push(...items);
    $('prints').append(...items.map(print));
    if ($('viewer').open) $('strip').append(...items.map(slide));
  } finally { a.loading = false; }
  if (album === a && nearEnd()) loadMore().catch(console.error);
}
const nearEnd = () => view === 'album' && $('album-end').getBoundingClientRect().top < innerHeight * 2;
addEventListener('scroll', () => { if (album?.more && nearEnd()) loadMore().catch(console.error); }, { passive: true });

function openViewer(i) {
  $('strip').replaceChildren(...album.items.map(slide));
  $('viewer').showModal();
  $('strip').scrollLeft = i * $('strip').clientWidth;
  settle();
}
const current = () => Math.max(0, Math.min(album.items.length - 1, Math.round($('strip').scrollLeft / $('strip').clientWidth)));
let settleTimer;
$('strip').onscroll = () => { clearTimeout(settleTimer); settleTimer = setTimeout(settle, 120); };
function settle() { // große Bilder nur rund um das aktuelle im Speicher halten
  if (!album || !$('viewer').open) return;
  const a = album, at = current();
  $('v-delete').hidden = !a.items[at]?.remove;
  $('v-by').textContent = a.items[at]?.by ? `Von ${a.items[at].by}` : '';
  if (!a.more) return;
  a.items.forEach((it, i) => {
    const near = Math.abs(i - at) <= 1, img = $('strip').children[i]?.firstChild;
    if (!img) return;
    if (near) it.load().then(() => { if (album === a && it.full) img.src = it.full; }).catch(() => { });
    else if (it.full && !picking?.has(it) && Math.abs(i - at) > 3) { img.src = it.url; it.release(); }
  });
  if (at > a.items.length - 6) loadMore().catch(console.error);
}
$('viewer').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); $('strip').scrollLeft = (current() + d) * $('strip').clientWidth; } };
$('v-close').onclick = () => $('viewer').close();
$('v-share').onclick = guard(async () => { const it = album.items[current()]; if (!it.file) await it.load(); await share([it.file]); });
$('v-delete').onclick = guard(async () => {
  const a = album, i = current(), it = a.items[i];
  if (!await ask('Bild löschen?', 'Es verschwindet sofort für alle Gäste.', 'Löschen')) return;
  await it.remove();
  if (album !== a) return;
  a.items.splice(a.items.indexOf(it), 1); a.total--;
  $('strip').children[i].remove(); $('prints').children[i].remove(); drop(it);
  $('album-note').textContent = `${photos(a.total)} von allen Gästen`;
  if (a.items.length) settle(); else $('viewer').close();
});
$('share-all').onclick = guard(() => album.more ? setPicking(true) : share(album.items.map(i => i.file)));

/* Auswahl: Partybilder werden schon beim Markieren geladen, denn iOS erlaubt Teilen nur direkt nach einer Berührung */
const PICK_MAX = 30;
let picking = null, loading = 0;
function setPicking(on) {
  picking?.forEach(it => mark(it, false));
  picking = on ? new Set() : null;
  $('album').classList.toggle('picking', on);
  $('pick').textContent = on ? 'Fertig' : 'Auswählen';
  $('pick-bar').hidden = !on;
  document.querySelector('.album-actions').hidden = on;
  paintPicking();
}
function mark(it, on) {
  if (on) picking.add(it); else { picking.delete(it); if (!$('viewer').open) it.release?.(); }
  it.button?.setAttribute('aria-pressed', on);
}
function togglePick(it) {
  if (!picking.has(it) && picking.size >= PICK_MAX) return toast(`Höchstens ${PICK_MAX} Bilder auf einmal. Sichere erst diese, dann wählst du weiter.`);
  mark(it, !picking.has(it));
  loadPicked(); paintPicking();
}
function loadPicked() {
  if (!picking) return;
  for (const it of picking) {
    if (loading >= 3) return;
    if (it.file || it.busy) continue;
    loading++;
    it.load().catch(() => { if (picking?.has(it)) { mark(it, false); toast('Ein Bild konnte nicht geladen werden. Tippe es noch einmal an.'); } })
      .finally(() => { loading--; loadPicked(); paintPicking(); });
  }
}
function paintPicking() {
  if (!picking) return;
  const n = picking.size, ready = [...picking].filter(it => it.file).length, total = album.total ?? album.items.length;
  $('pick-count').textContent = !n ? 'Tippe auf die Bilder, die du sichern willst.' : ready < n ? `${ready} von ${n} geladen` : `${n} ausgewählt`;
  $('pick-save').disabled = !n || ready < n;
  $('pick-all').textContent = total <= PICK_MAX ? 'Alle' : `Nächste ${PICK_MAX}`;
}
$('pick').onclick = () => setPicking(!picking);
$('pick-all').onclick = guard(async () => { // bei großen Partys: immer die nächsten, die noch nicht gesichert sind
  const a = album, open = () => a.items.filter(it => !it.saved);
  $('pick-all').disabled = true;
  try { while (a.more && !a.done() && open().length < PICK_MAX) { await loadMore(); await wait(50); } } finally { $('pick-all').disabled = false; }
  if (album !== a || !picking) return;
  const next = (open().length ? open() : a.items).slice(0, PICK_MAX);
  for (const it of [...picking]) if (!next.includes(it)) mark(it, false);
  for (const it of next) mark(it, true);
  loadPicked(); paintPicking();
});
$('pick-save').onclick = guard(async () => {
  const chosen = [...picking].sort((x, y) => album.items.indexOf(x) - album.items.indexOf(y));
  if (!await share(chosen.map(it => it.file))) return; // abgebrochen: Auswahl bleibt stehen
  for (const it of chosen) { it.saved = true; it.button?.classList.add('saved'); if (picking?.has(it)) mark(it, false); }
  paintPicking();
});
$('v-rotate').onclick = guard(async () => {
  const i = current(), a = album, old = a.items[i];
  $('v-rotate').disabled = true;
  try {
    const shot = { ...old.shot, print: await rotate(old.shot.print) };
    await db.saveShot(shot);
    if (album !== a) return;
    a.items[i] = item(shot);
    $('strip').children[i].replaceChildren(image(a.items[i]));
    paintPrints(); URL.revokeObjectURL(old.url);
  } finally { $('v-rotate').disabled = false; }
});
async function share(files) {
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); return true; } catch (e) { if (e.name !== 'AbortError') throw e; return false; }
  }
  for (const f of files) { // Browser ohne Teilen-Menü: herunterladen
    const a = el('a'), url = URL.createObjectURL(f);
    a.href = url; a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000); await wait(150);
  }
  return true;
}
$('toss').onclick = guard(() => removeFilm(album.roll));

/* ---------- Start ---------- */
drawCamera($('body'));
document.querySelectorAll('.to-lab').forEach(b => b.onclick = guard(goLab));
document.querySelectorAll('.to-load').forEach(b => b.onclick = guard(home));
document.querySelectorAll('.to-cam').forEach(b => b.onclick = goCamera);
document.addEventListener('visibilitychange', () => { // iOS friert den Kamerastream im Hintergrund ein
  if (view !== 'camera') return;
  if (document.hidden) stopCamera(); else startCamera();
});
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);

function home() { if (roll) goCamera(); else return goLab(); }
try {
  await party.init({
    show, toast, ask, share, goLab, goCamera, home, photos, fast: FAST,
    shellColour: s => SHELL[s].slice(1),
    useRoll: (r, onlyIf) => { if (!onlyIf || roll?.id === onlyIf) roll = r; },
    progress: () => { if (view === 'lab') paintLab().catch(console.error); },
    openShared: g => { setAlbum(g, g.name); if (nearEnd()) loadMore().catch(console.error); }
  });
  const rolls = await db.allRolls();
  roll = rolls.filter(r => r.status === 'active').sort((a, b) => (b.usedAt ?? b.createdAt) - (a.usedAt ?? a.createdAt))[0] ?? null;
  $('load-form').elements.shell.value = shellOf(rolls.sort((a, b) => b.createdAt - a.createdAt)[0]); // zuletzt benutzte Farbe
  const over = roll && (roll.count >= roll.size || roll.party && Date.now() >= roll.readyAt);
  if (party.partyInLink()) await party.openParty(party.partyInLink());
  else if (over) await handIn(); // App wurde nach dem letzten Bild geschlossen
  else if (!roll && rolls.length) await goLab();
  else goCamera();
} catch (e) {
  console.error(e); show('load');
  toast('Der Bildspeicher ist nicht verfügbar. Schalte das private Surfen aus.');
}

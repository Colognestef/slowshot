import * as db from './db.js';
import { develop, rotate, toBuffer } from './film.js';
import * as sound from './sound.js';
import { drawWorks, turnWorks, drawClock } from './works.js';

const $ = id => document.getElementById(id);
const wait = ms => new Promise(r => setTimeout(r, ms));
const FAST = new URLSearchParams(location.search).has('schnell'); // zum Testen: Labor braucht 10 Sekunden
const FILM = { gold: 'Goldton', green: 'Kühlgrün', bw: 'Schwarzweiß' };
const SHELL = { turquoise: ['Türkis', '#1fc0c6'], pink: ['Pink', '#ff5f9e'], yellow: ['Gelb', '#ffc92b'], clear: ['Klar', '#d9e2e5'] };
const shellOf = r => SHELL[r?.shell] ? r.shell : 'turquoise'; // ältere Filme haben noch keine Farbe
const chosenShell = () => $('load-form').elements.shell.value;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let roll = null;      // eingelegter Film
let stream = null, camRun = 0;
let busy = false, wound = 1, flashOn = false, flashReady = false;
let album = null;     // { roll, items: [{ shot, url, file }] }

/* ---------- Ansichten ---------- */
let view;
function show(name) {
  const was = view;
  view = name;
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== name;
  const shell = name === 'camera' ? shellOf(roll) : chosenShell();
  document.documentElement.dataset.shell = shell;
  $('shell-name').textContent = SHELL[chosenShell()][0];
  const blue = name === 'lab' || name === 'album';
  document.documentElement.classList.toggle('lab', blue);
  document.querySelector('meta[name=theme-color]').content = blue ? '#d61a64' : SHELL[shell][1];
  if (view !== was) scrollTo(0, 0);
  if (name === 'camera') { layoutWorks(); startCamera(); } else stopCamera();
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
  const next = { id: newId(), film: film === 'random' ? Object.keys(FILM)[Math.random() * 3 | 0] : film, shell: f.get('shell'), size: +f.get('size'), stamp: f.has('stamp'), count: 0, wound: true, status: 'active', createdAt: Date.now() };
  await db.saveRoll(next);
  roll = next;
  navigator.storage?.persist?.().catch(() => {});
  goCamera();
});

for (const r of $('load-form').elements.shell) r.onchange = () => show('load'); // Farbe sofort zeigen

/* ---------- Kamera ---------- */
async function startCamera() {
  const run = ++camRun;
  $('cam-error').hidden = true;
  if (stream?.active) return;
  try {
    if (!navigator.mediaDevices) throw { name: 'Insecure' };
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    if (run !== camRun || view !== 'camera') return s.getTracks().forEach(t => t.stop());
    stream = s;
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
  turn();
  hint();
}
// Zahnräder und Film stehen immer passend zu Bildzahl und Transportrad
const turn = () => roll && turnWorks(Math.max(0, roll.count - 1 + wound));
function layoutWorks() {
  if (view !== 'camera' || !roll) return;
  drawWorks($('works'), $('camera'), { film: $('film-gap'), side: document.querySelector('.side'), wheel: $('wheel'), shutter: document.querySelector('.shutter'), foot: $('cam-foot') }, roll.size);
  turn();
}
const worksWatch = new ResizeObserver(layoutWorks);
for (const e of [$('camera'), $('film-gap'), $('wheel'), $('hint'), document.querySelector('.side'), document.querySelector('.controls')]) worksWatch.observe(e);
const hint = () => $('hint').textContent = wound >= 1 ? 'Bereit' : 'Am Rad weiterdrehen';

// Der Auslöser ist ein echter iOS-Schalter: Der Fingertipp selbst löst auf iOS 18+ das haptische Klicken aus.
$('shutter').onchange = guard(shoot);
$('shutter').onkeydown = e => { if (e.key === 'Enter') e.target.click(); };

async function shoot() {
  sound.wake();
  if (busy || !roll) return;
  if (wound < 1) { sound.locked(); $('hint').textContent = 'Erst am Rad drehen'; return; }
  const v = $('video');
  if (!stream || v.readyState < 2) return toast('Die Kamera ist noch nicht bereit.');
  busy = true;
  const flash = flashOn && flashReady, track = stream.getVideoTracks()[0];
  let torch = false;
  try {
    if (flash) {
      if (track.getCapabilities?.().torch) torch = await track.applyConstraints({ advanced: [{ torch: true }] }).then(() => true, () => false);
      if (torch) await wait(380); // Belichtung nachregeln lassen
      document.querySelector('.flash-window').classList.add('fire');
    }
    sound.click();
    document.querySelector('.finder').classList.add('shut');
    const c = grab(v);
    const raw = await toBuffer(c, .92);
    const next = { ...roll, count: roll.count + 1, wound: false };
    await db.saveBoth(next, { id: newId(), rollId: roll.id, n: next.count, takenAt: Date.now(), flash, seed: Math.random() * 2 ** 31 | 0, raw });
    roll = next;
    paintCamera();
  } catch (e) {
    console.error(e);
    toast(e?.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Sichere alte Abzüge und wirf sie im Labor weg.' : 'Das Bild wurde nicht gespeichert. Drück noch einmal ab.');
  } finally {
    if (torch) track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
    await wait(110);
    document.querySelector('.finder').classList.remove('shut');
    document.querySelector('.flash-window').classList.remove('fire');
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
  if (!flashOn) return;
  sound.charge();
  flashTimer = setTimeout(() => { flashReady = true; $('flash').classList.remove('charging'); }, 1900);
}
$('flash').onclick = () => {
  sound.wake();
  flashOn = !flashOn;
  $('flash').setAttribute('aria-pressed', flashOn);
  chargeFlash();
};

/* Transportrad: ziehen, bis es einrastet */
const wheel = $('wheel');
let lastX = null, travel = 0, moved = 0, wheelX = 0;
function wind(px) {
  if (wound >= 1 || !roll || px <= 0) return;
  wheelX += px; travel += px;
  wheel.style.setProperty('--x', wheelX + 'px');
  while (travel >= 14) { travel -= 14; sound.ratchet(); }
  wound = Math.min(1, wound + px / 300);
  turn();
  if (wound >= 1) {
    roll.wound = true;
    db.saveRoll(roll).catch(console.error);
    sound.locked(); hint();
  }
}
wheel.onpointerdown = e => { sound.wake(); lastX = e.clientX; moved = 0; wheel.setPointerCapture(e.pointerId); };
wheel.onpointermove = e => { if (lastX === null) return; const dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx); wind(dx); };
wheel.onpointerup = wheel.onpointercancel = () => lastX = null;
wheel.onclick = async e => { // Antippen dreht ein Stück, Tastatur und VoiceOver ganz
  if (e.detail && moved > 6) return;
  for (let i = e.detail ? 8 : 24; i--;) { wind(14); await wait(16); }
};

/* ---------- Abgabe ---------- */
// Nächster Morgen, 9:00 Uhr. Wer nach Mitternacht (bis 5 Uhr) abgibt, bekommt die Bilder noch am selben Morgen.
export function readyTime(now = new Date()) {
  if (FAST) return now.getTime() + 10000;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getHours() < 5 ? 0 : 1), 9).getTime();
}
async function handIn() {
  await db.saveRoll({ ...roll, status: 'lab', droppedAt: Date.now(), readyAt: readyTime() });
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
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const day = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const photos = n => n === 1 ? '1 Bild' : n + ' Bilder';
let labRolls = [];
async function paintLab() {
  labRolls = (await db.allRolls()).filter(r => r.status !== 'active').sort((a, b) => b.droppedAt - a.droppedAt);
  $('bags').replaceChildren(...labRolls.map(bag));
  if (!labRolls.length) {
    const box = el('div', 'empty'), b = el('button', 'primary', 'Zur Kamera');
    b.onclick = goCamera; box.append(el('p', '', 'Noch kein Film im Labor. Knips einen voll oder gib ihn früher ab.'), b);
    $('bags').append(box);
  }
  tickLab();
}
function bag(r) {
  const a = el('article', 'bag'); a.dataset.shell = shellOf(r);
  const flap = el('div', 'flap'), box = el('div', 'bag-in');
  flap.append(el('b', '', FILM[r.film]), el('span', '', photos(r.count)));
  a.append(flap, box);
  if (r.status !== 'done' && Date.now() < r.readyAt) {
    const same = new Date(r.readyAt).toDateString(), today = new Date(), tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const when = same === today.toDateString() ? 'heute' : same === tomorrow.toDateString() ? 'morgen' : 'am ' + day(r.readyAt);
    const time = new Date(r.readyAt).toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' });
    const c = el('div', 'count'); c.dataset.at = r.readyAt; c.setAttribute('role', 'timer');
    box.append(el('h2', '', `Abholbereit ${when} um ${time} Uhr`), c, el('p', '', `Abgegeben am ${day(r.droppedAt)}`));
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
    else c.textContent = [s / 3600, s / 60 % 60, s % 60].map(n => String(n | 0).padStart(2, '0')).join(':');
  }
  return due;
}
setInterval(() => { if (view === 'lab' && tickLab()) paintLab().catch(console.error); }, 500);

async function developRoll(r, box, button) {
  const bar = el('div', 'bar'), fill = el('i'), text = el('p');
  bar.append(fill); button.hidden = true; box.append(bar, text);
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
  } finally { bar.remove(); text.remove(); button.hidden = false; }
}

/* ---------- Abzüge ---------- */
const makeFile = s => new File([s.print], `slowshot-${new Date(s.takenAt).toLocaleDateString('sv')}-${String(s.n).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
const item = shot => { const file = makeFile(shot); return { shot, file, url: URL.createObjectURL(file) }; };
async function openAlbum(r) {
  const items = (await db.shotsOf(r.id)).map(item);
  if (view !== 'lab') return items.forEach(i => URL.revokeObjectURL(i.url));
  album = { roll: r, items };
  $('album-title').textContent = day(r.createdAt);
  paintPrints();
  show('album');
}
function closeAlbum() {
  album?.items.forEach(i => URL.revokeObjectURL(i.url));
  album = null; $('prints').replaceChildren(); $('strip').replaceChildren();
}
const image = (it) => { const i = el('img'); i.src = it.url; i.alt = `Bild ${it.shot.n}, aufgenommen ${new Date(it.shot.takenAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}`; return i; };
function paintPrints() {
  $('prints').replaceChildren(...album.items.map((it, i) => { const b = el('button'); b.append(image(it)); b.onclick = () => openViewer(i); return b; }));
}
function openViewer(i) {
  $('strip').replaceChildren(...album.items.map(it => { const d = el('div'); d.append(image(it)); return d; }));
  $('viewer').showModal();
  $('strip').scrollLeft = i * $('strip').clientWidth;
}
const current = () => Math.max(0, Math.min(album.items.length - 1, Math.round($('strip').scrollLeft / $('strip').clientWidth)));
$('viewer').onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); $('strip').scrollLeft = (current() + d) * $('strip').clientWidth; } };
$('v-close').onclick = () => $('viewer').close();
$('v-share').onclick = guard(() => share([album.items[current()].file]));
$('share-all').onclick = guard(() => share(album.items.map(i => i.file)));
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
    try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') throw e; }
    return;
  }
  for (const f of files) { // Browser ohne Teilen-Menü: herunterladen
    const a = el('a'), url = URL.createObjectURL(f);
    a.href = url; a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000); await wait(150);
  }
}
$('toss').onclick = guard(async () => {
  if (await ask('Abzüge wegwerfen?', `${photos(album.items.length)} von diesem Film werden endgültig gelöscht. Sichere vorher, was du behalten willst.`, 'Wegwerfen')) { await db.deleteRoll(album.roll.id); await goLab(); }
});

/* ---------- Start ---------- */
drawClock($('clock'));
document.querySelectorAll('.to-lab').forEach(b => b.onclick = guard(goLab));
document.querySelectorAll('.to-cam').forEach(b => b.onclick = goCamera);
document.addEventListener('visibilitychange', () => { // iOS friert den Kamerastream im Hintergrund ein
  if (view !== 'camera') return;
  if (document.hidden) stopCamera(); else startCamera();
});
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
$('install').hidden = standalone || !/iPhone|iPad/.test(navigator.userAgent);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);

try {
  const rolls = await db.allRolls();
  roll = rolls.find(r => r.status === 'active') ?? null;
  $('load-form').elements.shell.value = shellOf(rolls.sort((a, b) => b.createdAt - a.createdAt)[0]); // zuletzt benutzte Farbe
  if (roll && roll.count >= roll.size) await handIn(); // App wurde nach dem letzten Bild geschlossen
  else if (!roll && rolls.length) await goLab();
  else goCamera();
} catch (e) {
  console.error(e); show('load');
  toast('Der Bildspeicher ist nicht verfügbar. Schalte das private Surfen aus.');
}

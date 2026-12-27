// Prüft den Server gegen `wrangler dev`. Start: siehe README.
import { revealTime } from '../src/time.js';
const API = process.env.API ?? 'http://localhost:8787', PW = process.env.PW ?? 'nur-zum-testen-123', O = 'http://localhost:8123';
let bad = 0;
const ok = (name, cond, got) => { console.log(cond ? 'ok  ' : 'FEHL', name, cond ? '' : JSON.stringify(got)); if (!cond) bad++; };
const call = async (method, path, { token, body, headers } = {}) => {
  const raw = body instanceof Uint8Array;
  const r = await fetch(API + path, { method, body: raw ? body : body && JSON.stringify(body), headers: { origin: O, ...(token && { authorization: 'Bearer ' + token }), ...headers } });
  const type = r.headers.get('content-type') ?? '';
  return { s: r.status, h: r.headers, d: type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const jpg = (n, fill = 7) => { const a = new Uint8Array(n).fill(fill); a.set([0xff, 0xd8, 0xff]); return a; };
const put = (p, id, token, full = 5000, thumb = 300) => { const b = new Uint8Array(thumb + full); b.set(jpg(thumb, 1)); b.set(jpg(full, 2), thumb); return call('PUT', `/p/${p}/photos/${id}`, { token, body: b, headers: { 'x-thumb-size': thumb, 'x-taken-at': Date.now() } }); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

ok('9 Uhr im Winter', revealTime('2026-12-31') === Date.UTC(2027, 0, 1, 8));
ok('9 Uhr im Sommer', revealTime('2027-07-10') === Date.UTC(2027, 6, 11, 7));
ok('9 Uhr nach Zeitumstellung', revealTime('2027-03-27') === Date.UTC(2027, 2, 28, 7) && revealTime('2027-10-30') === Date.UTC(2027, 9, 31, 8));

const base = { name: 'Silvester <b>', film: 'gold', shell: 'olive', date: day(1) };
let r = await call('POST', '/parties', { token: 'falsch', body: base }); ok('falsches Passwort', r.s === 401, r);
r = await call('POST', '/parties', { token: PW, body: { ...base, date: '2020-01-01' } }); ok('Datum in der Vergangenheit', r.s === 400, r);
r = await call('POST', '/parties', { token: PW, body: base }); ok('Party angelegt', r.s === 201 && r.d.name === 'Silvester b' && !r.d.hostHash, r);
const { id, hostToken } = r.d;
ok('Löschung nach 30 Tagen', r.d.deleteAt - r.d.readyAt === 30 * 864e5);
r = await call('GET', '/p/' + 'x'.repeat(16)); ok('unbekannte Party', r.s === 404, r);
r = await call('GET', `/p/${id}`); ok('Info ohne Geheimnisse', r.s === 200 && !JSON.stringify(r.d).includes('ash') && r.h.get('access-control-allow-origin') === O, r);
r = await call('GET', `/p/${id}`, { headers: { origin: 'https://boese.example' } }); ok('fremde Seite ausgesperrt', !r.h.get('access-control-allow-origin'));
r = await call('POST', `/p/${id}/join`, { body: { name: 'Ada' } }); ok('Beitritt braucht Zustimmung', r.s === 400, r);
const ada = (await call('POST', `/p/${id}/join`, { body: { name: 'Ada', consent: true } })).d.token;
const bo = (await call('POST', `/p/${id}/join`, { body: { name: 'Bo', consent: true } })).d.token;
r = await put(id, 'fremd0001'); ok('Upload ohne Beitritt', r.s === 401, r);
r = await put(id, 'ada000001', ada); ok('Upload', r.s === 201, r);
r = await put(id, 'ada000001', ada); ok('doppelter Upload zählt nicht', r.s === 200, r);
r = await put(id, 'ada000001', bo); ok('fremde Bild-ID', r.s === 409, r);
r = await put(id, 'adagross1', ada, 2_000_001); ok('zu großes Bild', r.s === 413, r);
r = await call('PUT', `/p/${id}/photos/adakein01`, { token: ada, body: new Uint8Array(900), headers: { 'x-thumb-size': 300 } }); ok('kein JPEG', r.s === 415, r);
await Promise.all(Array.from({ length: 30 }, (_, i) => put(id, `ada1000${String(i).padStart(2, '0')}`, ada)));
r = await call('GET', `/p/${id}`, { token: ada }); ok('höchstens 24 Bilder, auch gleichzeitig', r.d.photos === 24 && r.d.me.used === 24, r.d);
for (const [n, t] of [['Gast', ada], ['Gastgeber', hostToken], ['Link', undefined]]) {
  r = await call('GET', `/p/${id}/photos`, { token: t }); ok(`vor 9 Uhr gesperrt: ${n}`, r.s === 403 && r.d.error === 'too_early', r);
  r = await call('GET', `/p/${id}/photos/ada000001`, { token: t }); ok(`Einzelbild gesperrt: ${n}`, r.s === 403, r.s);
}
r = await call('DELETE', `/p/${id}/photos/ada000001`, { token: bo }); ok('fremdes Bild löschen verboten', r.s === 403, r);
r = await call('DELETE', `/p/${id}/photos/ada000001`, { token: ada }); ok('eigenes Bild löschen', r.s === 200, r);
r = await put(id, 'ada200001', ada); ok('Löschen gibt kein neues Bild frei', r.s === 409, r);
r = await call('POST', `/p/${id}/closed`, { token: ada, body: { closed: true } }); ok('Gast darf nicht schließen', r.s === 403, r);
r = await call('POST', `/p/${id}/closed`, { token: hostToken, body: { closed: true } }); ok('Gastgeber schließt', r.d.closed === true, r);
r = await put(id, 'bo0000001', bo); ok('geschlossen: kein Upload', r.s === 403, r);
r = await call('POST', `/p/${id}/join`, { body: { name: 'Cy', consent: true } }); ok('geschlossen: kein Beitritt', r.s === 403, r);
r = await call('DELETE', `/p/${id}`, { token: ada }); ok('Gast darf Party nicht löschen', r.s === 403, r);
r = await call('DELETE', `/p/${id}`, { token: hostToken }); ok('Party gelöscht', r.s === 200, r);
r = await call('GET', `/p/${id}`); ok('danach nichts mehr da', r.s === 404, r);

if (process.env.QUICK) { // läuft mit verkürztem Probelauf (QUICK_MS in .dev.vars)
  const q = (await call('POST', '/parties', { token: PW, body: { ...base, quick: true } })).d;
  const g = (await call('POST', `/p/${q.id}/join`, { body: { name: 'Ada', consent: true } })).d.token, g2 = (await call('POST', `/p/${q.id}/join`, { body: { name: 'Bo', consent: true } })).d.token;
  await Promise.all(Array.from({ length: 40 }, (_, i) => put(q.id, `bild000${String(i).padStart(2, '0')}`, i < 20 ? g : g2)));
  await new Promise(f => setTimeout(f, q.readyAt - Date.now() + 200));
  const all = []; let after = '';
  do { r = await call('GET', `/p/${q.id}/photos${after && '?after=' + after}`, { token: g }); all.push(...r.d.photos); after = r.d.next; } while (after);
  ok('Galerie vollständig, ohne Doppelte', new Set(all.map(x => x.id)).size === 40 && all.length === 40, all.length);
  ok('eigene Bilder markiert, Namen dabei', all.filter(x => x.mine).length === 20 && all.some(x => x.by === 'Bo'));
  r = await call('GET', `/p/${q.id}/photos/${all[0].id}`); ok('großes Bild mit Link', r.s === 200 && r.d.length === 5000 && r.d[0] === 0xff, r.s);
  r = await call('POST', `/p/${q.id}/join`, { body: { name: 'Cy', consent: true } }); ok('nach 9 Uhr kein Beitritt', r.s === 403 && r.d.error === 'over', r);
  r = await put(q.id, 'spaet0001', g); ok('Nachzügler ohne Netz erlaubt', r.s === 201, r);
  await call('DELETE', `/p/${q.id}`, { token: q.hostToken });
}
for (let i = 0; i < 8; i++) r = await call('POST', '/parties', { token: 'raten' + i, body: base });
ok('Passwort-Raten wird gebremst', r.s === 429, r);
console.log(bad ? `${bad} Fehler` : 'alles in Ordnung'); process.exit(bad ? 1 : 0);

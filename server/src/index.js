import { DurableObject } from 'cloudflare:workers';
import { revealTime } from './time.js';

const DAY = 86400000;
export const LIMITS = { photos: 24, guests: 100, keepDays: 30, full: 2_000_000, thumb: 150_000, page: 24 };
const FILMS = ['gold', 'green', 'bw'], SHELLS = ['black', 'silver', 'olive', 'burgundy'];

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const answer = async fn => {
  try { return await fn(); } catch (e) {
    if (e instanceof Fail) return json({ error: e.code }, e.status);
    console.error(e); return json({ error: 'server' }, 500);
  }
};
const random = bytes => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const hex = async s => [...await hash(s)].map(b => b.toString(16).padStart(2, '0')).join('');
const bearer = req => (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
const clean = (s, max) => typeof s === 'string' ? s.replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const body = async req => { try { const b = await req.json(); if (b && typeof b === 'object') return b; } catch { } throw new Fail(400, 'bad_request'); };

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin'), allowed = env.ALLOWED_ORIGIN.split(',').includes(origin);
    const res = req.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await answer(() => route(req, env));
    const out = new Response(res.body, res);
    out.headers.set('vary', 'Origin');
    out.headers.set('x-content-type-options', 'nosniff');
    if (allowed) {
      out.headers.set('access-control-allow-origin', origin);
      out.headers.set('access-control-allow-methods', 'GET,POST,PUT,DELETE');
      out.headers.set('access-control-allow-headers', 'authorization,content-type,x-taken-at,x-thumb-size');
      out.headers.set('access-control-max-age', '86400');
    }
    return out;
  }
};

// Jede Party ist ein eigenes Durable Object in der EU, mit eigener Datenbank.
const party = (env, id) => {
  const ns = env.LOCAL ? env.PARTY : env.PARTY.jurisdiction('eu'); // LOCAL gibt es nur in .dev.vars zum Testen
  return ns.get(ns.idFromName(id));
};

async function route(req, env) {
  const path = new URL(req.url).pathname;
  if (path === '/parties' && req.method === 'POST') {
    if (!env.HOST_PASSWORD) throw new Fail(503, 'no_password_set');
    if (env.HOST_PASSWORD.length < 12) throw new Fail(503, 'password_too_short');
    if (!(await env.HOST_LIMIT.limit({ key: req.headers.get('cf-connecting-ip') ?? 'local' })).success) throw new Fail(429, 'slow_down');
    if (!crypto.subtle.timingSafeEqual(await hash(bearer(req)), await hash(env.HOST_PASSWORD))) throw new Fail(401, 'wrong_password');
    const b = await body(req), id = random(12), hostToken = random(24);
    if (!clean(b.name, 40) || !FILMS.includes(b.film) || !SHELLS.includes(b.shell)) throw new Fail(400, 'bad_request');
    let readyAt;
    if (b.quick === true) readyAt = Date.now() + (+env.QUICK_MS || 3 * 60000); // Probelauf: drei Minuten
    else {
      if (!/^20\d\d-\d\d-\d\d$/.test(b.date)) throw new Fail(400, 'bad_date');
      readyAt = revealTime(b.date);
      if (!(readyAt > Date.now() && readyAt < Date.now() + 366 * DAY)) throw new Fail(400, 'bad_date');
    }
    const info = await party(env, id).create({ id, name: clean(b.name, 40), film: b.film, shell: b.shell, readyAt, deleteAt: readyAt + LIMITS.keepDays * DAY, hostHash: await hex(hostToken) });
    return json({ ...info, hostToken }, 201);
  }
  const m = path.match(/^\/p\/([\w-]{16})(\/.*)?$/);
  if (!m) throw new Fail(404, 'not_found');
  return party(env, m[1]).fetch(req);
}

export class Party extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; }

  async create(p) {
    this.sql.exec(`
      CREATE TABLE guests (id INTEGER PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, used INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE photos (n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, guest INTEGER NOT NULL, taken INTEGER NOT NULL, thumb BLOB NOT NULL);
      CREATE TABLE files (n INTEGER PRIMARY KEY, data BLOB NOT NULL);`);
    this.prepare();
    await this.ctx.storage.put('party', { ...p, closed: false });
    await this.ctx.storage.setAlarm(p.deleteAt);
    return this.info(await this.ctx.storage.get('party'));
  }
  // Der Index liefert Galerieseiten, ohne alle Bilder zu durchsuchen; ältere Parties bekommen ihn nachträglich.
  // Die Zähler stehen im Speicher, sonst läse jede Info-Anfrage alle Zeilen.
  prepare() {
    if (this.count) return;
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_time ON photos (taken, n)');
    const one = t => this.sql.exec(`SELECT count(*) n FROM ${t}`).one().n;
    this.count = { guests: one('guests'), photos: one('photos') };
  }
  // Nach 30 Tagen verschwindet die Party samt allen Bildern und Namen.
  async alarm() { await this.wipe(); }
  async wipe() { this.count = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }

  info(p) {
    return { id: p.id, name: p.name, film: p.film, shell: p.shell, size: LIMITS.photos, readyAt: p.readyAt, deleteAt: p.deleteAt, closed: p.closed, now: Date.now(), ...this.count };
  }

  async fetch(req) { return answer(() => this.handle(req)); }

  async handle(req) {
    const p = await this.ctx.storage.get('party');
    if (!p) throw new Fail(404, 'no_party');
    this.prepare();
    const url = new URL(req.url), [, , , what = '', id = ''] = url.pathname.split('/'), key = `${req.method} ${what}`;
    const token = bearer(req), tokenHash = token && await hex(token);
    const host = tokenHash === p.hostHash;
    const guest = token && !host ? this.sql.exec('SELECT * FROM guests WHERE token = ?', tokenHash).toArray()[0] : null;
    const open = Date.now() >= p.readyAt;
    const mustHost = () => { if (!host) throw new Fail(403, 'not_host'); };
    const mustSee = () => { if (p.closed && !host) throw new Fail(403, 'closed'); if (!open) throw new Fail(403, 'too_early'); };

    switch (key) {
      case 'GET ': return json({ ...this.info(p), host, me: guest ? { name: guest.name, used: guest.used } : null });

      case 'POST join': {
        if (p.closed) throw new Fail(403, 'closed');
        if (open) throw new Fail(403, 'over');
        const b = await body(req), name = clean(b.name, 24);
        if (!name || b.consent !== true) throw new Fail(400, 'bad_request');
        if (this.count.guests >= LIMITS.guests) throw new Fail(403, 'full');
        const fresh = random(24), freshHash = await hex(fresh);
        this.sql.exec('INSERT INTO guests (name, token) VALUES (?, ?)', name, freshHash);
        this.count.guests++;
        return json({ ...this.info(p), token: fresh }, 201);
      }

      // Körper: erst das kleine Bild (x-thumb-size Bytes), dann das große.
      case 'PUT photos': {
        if (!guest) throw new Fail(401, 'not_joined');
        if (p.closed) throw new Fail(403, 'closed');
        if (Date.now() > p.readyAt + 2 * DAY) throw new Fail(403, 'over'); // Nachzügler ohne Netz haben zwei Tage
        const split = +req.headers.get('x-thumb-size'), length = +req.headers.get('content-length');
        if (!/^[a-z0-9]{8,40}$/.test(id) || !(split > 0 && split <= LIMITS.thumb)) throw new Fail(400, 'bad_request');
        if (length > LIMITS.full + LIMITS.thumb) throw new Fail(413, 'too_big');
        const data = await req.arrayBuffer(), thumb = data.slice(0, split), full = data.slice(split);
        if (full.byteLength > LIMITS.full) throw new Fail(413, 'too_big');
        for (const b of [thumb, full]) { const v = new Uint8Array(b); if (!(v[0] === 0xff && v[1] === 0xd8 && v[2] === 0xff)) throw new Fail(415, 'not_jpeg'); }
        const taken = Math.min(+req.headers.get('x-taken-at') || Date.now(), Date.now());
        // Ab hier ohne await: Zähler und Bild ändern sich gemeinsam.
        const saved = this.ctx.storage.transactionSync(() => {
          const old = this.sql.exec('SELECT guest FROM photos WHERE id = ?', id).toArray()[0];
          if (old) { if (old.guest !== guest.id) throw new Fail(409, 'taken'); return false; } // wiederholter Upload
          const used = this.sql.exec('SELECT used FROM guests WHERE id = ?', guest.id).one().used;
          if (used >= LIMITS.photos) throw new Fail(409, 'film_full');
          const n = this.sql.exec('INSERT INTO photos (id, guest, taken, thumb) VALUES (?, ?, ?, ?) RETURNING n', id, guest.id, taken, thumb).one().n;
          this.sql.exec('INSERT INTO files (n, data) VALUES (?, ?)', n, full);
          this.sql.exec('UPDATE guests SET used = used + 1 WHERE id = ?', guest.id);
          return true;
        });
        if (saved) this.count.photos++;
        return json({ ok: true }, saved ? 201 : 200);
      }

      case 'GET photos': {
        mustSee();
        if (id) {
          const f = this.sql.exec('SELECT data FROM files WHERE n = (SELECT n FROM photos WHERE id = ?)', id).toArray()[0];
          if (!f) throw new Fail(404, 'no_photo');
          return new Response(f.data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } });
        }
        // Seitenweise mit eingebetteten Vorschaubildern, das spart viele einzelne Anfragen.
        const [t, n] = (url.searchParams.get('after') ?? '0.0').split('.').map(Number);
        if (!Number.isFinite(t) || !Number.isFinite(n)) throw new Fail(400, 'bad_request');
        const rows = this.sql.exec('SELECT n, id, taken, thumb, guest, (SELECT name FROM guests WHERE id = photos.guest) name FROM photos INDEXED BY by_time WHERE (taken, n) > (?, ?) ORDER BY taken, n LIMIT ?', t, n, LIMITS.page).toArray();
        const last = rows.at(-1);
        return json({
          photos: rows.map(r => ({ id: r.id, taken: r.taken, by: r.name, mine: r.guest === guest?.id, thumb: new Uint8Array(r.thumb).toBase64?.() ?? base64(r.thumb) })),
          next: rows.length === LIMITS.page ? `${last.taken}.${last.n}` : null
        });
      }

      case 'DELETE photos': {
        const row = this.sql.exec('SELECT n, guest FROM photos WHERE id = ?', id).toArray()[0];
        if (!row) throw new Fail(404, 'no_photo');
        if (!host && row.guest !== guest?.id) throw new Fail(403, 'not_yours');
        this.ctx.storage.transactionSync(() => { this.sql.exec('DELETE FROM files WHERE n = ?', row.n); this.sql.exec('DELETE FROM photos WHERE n = ?', row.n); });
        this.count.photos--;
        return json({ ok: true });
      }

      case 'POST closed': {
        mustHost();
        const b = await body(req);
        const next = { ...p, closed: b.closed === true };
        await this.ctx.storage.put('party', next);
        return json(this.info(next));
      }

      case 'DELETE ': mustHost(); await this.wipe(); return json({ ok: true });
    }
    throw new Fail(404, 'not_found');
  }
}
const base64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };

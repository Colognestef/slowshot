// Kleiner IndexedDB-Wrapper. Bilder liegen als ArrayBuffer vor, das ist in Safari robuster als Blobs.
// Der Datenbankname stammt vom alten App-Namen und muss so bleiben, sonst sind vorhandene Filme weg.
let db;
const open = () => db ??= new Promise((ok, no) => {
  const r = indexedDB.open('neun-uhr', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('rolls', { keyPath: 'id' });
    r.result.createObjectStore('shots', { keyPath: 'id' }).createIndex('roll', 'rollId');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { db = null; no(r.error); };
});
const run = async (mode, fn) => {
  const t = (await open()).transaction(['rolls', 'shots'], mode);
  return new Promise((ok, no) => {
    const req = fn(t.objectStore('rolls'), t.objectStore('shots'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
};
export const allRolls = () => run('readonly', r => r.getAll());
export const saveRoll = roll => run('readwrite', r => r.put(roll));
export const deleteShot = id => run('readwrite', (_, s) => { s.delete(id); });
export const saveShot = shot => run('readwrite', (_, s) => s.put(shot));
// Bild und Zählerstand gehören zusammen: entweder beides oder nichts.
export const saveBoth = (roll, shot) => run('readwrite', (r, s) => { s.put(shot); r.put(roll); });
export const shotsOf = async id => (await run('readonly', (_, s) => s.index('roll').getAll(id))).sort((a, b) => a.n - b.n);
export const deleteRoll = id => run('readwrite', (r, s) => {
  r.delete(id);
  s.index('roll').openKeyCursor(id).onsuccess = e => { const c = e.target.result; if (c) { s.delete(c.primaryKey); c.continue(); } };
});

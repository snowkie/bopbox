// Autosave to the phone's own storage. Nothing leaves the device.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('bopbox', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
let db;
const saved = Array(16).fill(undefined);

export async function load() {
  db = await open();
  return new Promise((ok, no) => {
    const s = db.transaction('kv').objectStore('kv'), got = {};
    const c = s.openCursor();
    c.onerror = () => no(c.error);
    c.onsuccess = () => { if (c.result) { got[c.result.key] = c.result.value; c.result.continue(); } else ok(read(got)); };
  });
}
function read(got) {
  if (!got.project) return null;
  const audio = Array.from({ length: 16 }, (_, i) => {
    const a = got[`audio-${i}`];
    return a?.data instanceof Float32Array && a.data.length && a.rate >= 8000 && a.rate <= 96000 ? a : null;
  });
  audio.forEach((a, i) => { saved[i] = a; });
  return { project: got.project, audio };
}
export function save(project, audio) {
  if (!db) return Promise.reject(new Error('Storage is unavailable'));
  return new Promise((ok, no) => {
    const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv');
    s.put(structuredClone(project), 'project');
    const now = audio.slice();
    now.forEach((a, i) => { if (a !== saved[i]) { if (a) s.put(a, `audio-${i}`); else s.delete(`audio-${i}`); } });
    t.oncomplete = () => { now.forEach((a, i) => { saved[i] = a; }); ok(); };
    t.onerror = t.onabort = () => no(t.error);
  });
}

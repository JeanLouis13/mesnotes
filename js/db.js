// Stockage local (IndexedDB) : notes, pièces jointes (blobs), réglages, opérations en attente.
const DB = (() => {
  const NAME = 'mesnotes';
  let dbp = null;
  const listeners = new Set();
  const bc = 'BroadcastChannel' in self ? new BroadcastChannel('mesnotes') : null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('notes', { keyPath: 'id' });
        db.createObjectStore('blobs');
        db.createObjectStore('meta');
        db.createObjectStore('ops', { keyPath: 'k', autoIncrement: true });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbp;
  }

  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  function emit(kind, fromOther) {
    for (const l of listeners) { try { l(kind); } catch (e) { console.error(e); } }
    if (!fromOther && bc) bc.postMessage({ kind });
  }
  if (bc) bc.onmessage = (e) => emit(e.data.kind, true);

  return {
    open,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit,
    async allNotes() { return tx('notes', 'readonly', (s) => req(s.getAll())); },
    async getNote(id) { return tx('notes', 'readonly', (s) => req(s.get(id))); },
    async putNote(n, silent) { await tx('notes', 'readwrite', (s) => req(s.put(n))); if (!silent) emit('notes'); return n; },
    async putNotes(list) { await tx('notes', 'readwrite', (s) => Promise.all(list.map((n) => req(s.put(n))))); emit('notes'); },
    async delNote(id, silent) { await tx('notes', 'readwrite', (s) => req(s.delete(id))); if (!silent) emit('notes'); },
    async getBlob(id) { return tx('blobs', 'readonly', (s) => req(s.get(id))); },
    async putBlob(id, blob) { return tx('blobs', 'readwrite', (s) => req(s.put(blob, id))); },
    async delBlob(id) { return tx('blobs', 'readwrite', (s) => req(s.delete(id))); },
    async hasBlob(id) { return tx('blobs', 'readonly', (s) => req(s.count(id))).then((c) => c > 0); },
    async getMeta(k, def) { const v = await tx('meta', 'readonly', (s) => req(s.get(k))); return v === undefined ? def : v; },
    async setMeta(k, v) { return tx('meta', 'readwrite', (s) => req(s.put(v, k))); },
    async addOp(op) { return tx('ops', 'readwrite', (s) => req(s.add(op))); },
    async allOps() { return tx('ops', 'readonly', (s) => req(s.getAll())); },
    async delOp(k) { return tx('ops', 'readwrite', (s) => req(s.delete(k))); },
    async clearAll() {
      const db = await open();
      await new Promise((res, rej) => {
        const t = db.transaction(['notes', 'blobs', 'meta', 'ops'], 'readwrite');
        for (const n of ['notes', 'blobs', 'meta', 'ops']) t.objectStore(n).clear();
        t.oncomplete = res; t.onerror = () => rej(t.error);
      });
      emit('notes');
    },
  };
})();

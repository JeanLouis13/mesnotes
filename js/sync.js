// Synchronisation avec Google Drive (+ rappels Google Agenda).
// Notes privées : un fichier « note-<id>.json » par note dans l'espace caché de l'appli (appDataFolder).
// Notes partagées : un fichier normal du Drive partagé avec les autres personnes ; l'espace caché garde un « talon ».
const Sync = (() => {
  let state = 'off'; let error = null; let lastSync = null; let running = false; let again = false; let timer = null;
  const listeners = new Set();
  const toasts = [];
  const set = (s, e) => { state = s; error = e || null; listeners.forEach((f) => f()); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const is404 = (e) => e && (e.status === 404 || e.status === 410);

  function schedule(ms = 1200) {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }

  async function run() {
    clearTimeout(timer);
    if (!G.configured() || !G.signedIn()) { set('off'); return; }
    if (!G.hasValidToken() && !(window.MESNOTES_CONFIG || {}).MOCK) { set('auth'); return; }
    if (running) { again = true; return; }
    running = true; set('syncing');
    try {
      const job = () => doSync();
      if (navigator.locks) await navigator.locks.request('mesnotes-sync', job); else await job();
      lastSync = Date.now(); await DB.setMeta('lastSync', lastSync);
      set('ok');
    } catch (e) {
      if (e.auth) set('auth'); else if (e.net) set('offline'); else { console.warn('Synchronisation :', e); set('error', e); }
    } finally {
      running = false;
      if (again) { again = false; schedule(300); }
    }
  }

  async function doSync() {
    await pull();
    await processOps();
    await push();
  }

  // ---------- Réception ----------
  async function pull() {
    const files = await G.drive.listAppData();
    const notes = await DB.allNotes();
    const byId = new Map(notes.map((n) => [n.id, n]));
    const seen = new Set();
    let labelsFile = null;
    for (const f of files) {
      if (f.name === 'labels.json') { labelsFile = f; continue; }
      const m = /^note-(.+)\.json$/.exec(f.name);
      if (!m) continue;
      const id = m[1]; seen.add(id);
      const local = byId.get(id);
      if (local && local.deletedForever) continue;
      if (local && local.remoteId === f.id && local.remoteVersion === f.version) continue;
      if (local && local.remoteId && local.remoteId !== f.id) {
        // doublon (rare) : on supprime l'ancien fichier
        if (!local.dirty) { try { await G.drive.remove(f.id); } catch (e) { /* rien */ } }
        continue;
      }
      let data;
      try { data = JSON.parse(await G.drive.getText(f.id)); } catch (e) { if (is404(e)) continue; throw e; }
      let incoming;
      if (data.stub) {
        incoming = await loadShared(data.sharedFileId);
        if (!incoming) { await sharedGone(local, f.id, data); continue; }
      } else incoming = data;
      incoming.remoteId = f.id; incoming.remoteVersion = f.version;
      await merge(local, incoming);
    }
    // Notes supprimées ailleurs
    for (const n of notes) {
      if (!n.remoteId || seen.has(n.id) || n.deletedForever) continue;
      if (!n.dirty) await removeLocal(n);
      else { n.remoteId = null; n.remoteVersion = null; await DB.putNote(n, true); }
    }
    // Notes partagées modifiées par quelqu'un d'autre
    for (const n of await DB.allNotes()) {
      if (!n.sharedFileId || !n.remoteId || n.deletedForever) continue;
      let meta;
      try { meta = await G.drive.meta(n.sharedFileId, 'id,version,trashed'); } catch (e) {
        if (is404(e) || e.status === 403) { await sharedGone(n, n.remoteId); continue; }
        throw e;
      }
      if (meta.trashed) { await sharedGone(n, n.remoteId); continue; }
      if (meta.version === n.sharedVersion) continue;
      const incoming = await loadShared(n.sharedFileId);
      if (!incoming) continue;
      incoming.remoteId = n.remoteId; incoming.remoteVersion = n.remoteVersion;
      await merge(n, incoming);
    }
    await pullLabels(labelsFile);
    DB.emit('notes');
    prefetchBlobs();
  }

  async function loadShared(fileId) {
    try {
      const [meta, text] = await Promise.all([G.drive.meta(fileId, 'id,version,trashed,owners(emailAddress)'), G.drive.getText(fileId)]);
      if (meta.trashed) return null;
      const d = JSON.parse(text);
      d.sharedFileId = fileId; d.sharedVersion = meta.version;
      d.sharedOwnerEmail = (meta.owners && meta.owners[0] && meta.owners[0].emailAddress) || d.sharedOwnerEmail || null;
      return d;
    } catch (e) {
      if (is404(e) || e.status === 403) return null;
      throw e;
    }
  }

  async function sharedGone(local, stubId, data) {
    if (stubId) { try { await G.drive.remove(stubId); } catch (e) { /* rien */ } }
    if (local) {
      await removeLocal(local);
      toast(`La note partagée « ${local.title || 'sans titre'} » n'est plus disponible (supprimée ou plus partagée avec vous).`);
    }
  }

  async function removeLocal(n) {
    for (const a of n.attachments || []) await DB.delBlob(a.id);
    await DB.delNote(n.id, true);
  }

  async function storeEmbedded(note) {
    for (const a of note.attachments || []) {
      if (a.data) { await DB.putBlob(a.id, U.b64ToBlob(a.data, a.mime)); delete a.data; }
    }
  }

  async function merge(local, incoming) {
    await storeEmbedded(incoming);
    const keepLocal = { remoteId: incoming.remoteId, remoteVersion: incoming.remoteVersion, sharedVersion: incoming.sharedVersion };
    if (!local) { await DB.putNote(Object.assign(incoming, { dirty: false }), true); return; }
    if (!local.dirty) { await DB.putNote(Object.assign({}, local, incoming, { dirty: false }), true); return; }
    if (U.contentKey(local) === U.contentKey(incoming)) { await DB.putNote(Object.assign(local, keepLocal), true); return; }
    // Conflit : on garde les deux versions
    const copy = JSON.parse(JSON.stringify(local));
    copy.id = U.uid();
    const when = new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    copy.title = (local.title || 'Note') + ` (autre version, ${when})`;
    copy.remoteId = null; copy.remoteVersion = null; copy.sharedFileId = null; copy.sharedVersion = null; copy.sharedOwnerEmail = null;
    copy.reminders = {}; copy.createdAt = Date.now(); copy.updatedAt = Date.now(); copy.dirty = true; copy.conflict = true;
    copy.attachments = [];
    for (const a of local.attachments || []) {
      const b = await DB.getBlob(a.id);
      const na = Object.assign({}, a, { id: U.uid(), driveId: null });
      if (b) await DB.putBlob(na.id, b);
      copy.attachments.push(na);
    }
    await DB.putNote(Object.assign({}, local, incoming, { dirty: false }), true);
    await DB.putNote(copy, true);
    toast(`Une note a été modifiée sur deux appareils en même temps : les deux versions sont gardées (« ${copy.title} »).`);
  }

  async function pullLabels(file) {
    const local = await DB.getMeta('labels', { list: [], deleted: [], dirty: false, remoteId: null, version: null });
    if (!file) { if (local.remoteId) { local.remoteId = null; local.dirty = true; await DB.setMeta('labels', local); } return; }
    if (file.version === local.version && file.id === local.remoteId) return;
    const remote = JSON.parse(await G.drive.getText(file.id));
    let list; let deleted;
    if (local.dirty) {
      deleted = Array.from(new Set([...(remote.deleted || []), ...local.deleted])).slice(-200);
      list = Array.from(new Set([...(remote.list || []), ...local.list])).filter((l) => !deleted.includes(l) || local.list.includes(l) && !local.deleted.includes(l));
    } else { list = remote.list || []; deleted = remote.deleted || []; }
    await DB.setMeta('labels', { list, deleted, dirty: local.dirty, remoteId: file.id, version: file.version });
  }

  // ---------- Fichiers (photos, dessins, vocaux) ----------
  let prefetching = false;
  async function prefetchBlobs() {
    if (prefetching) return; prefetching = true;
    try {
      for (const n of await DB.allNotes()) {
        for (const a of n.attachments || []) {
          if (!a.driveId || await DB.hasBlob(a.id)) continue;
          try { await DB.putBlob(a.id, await G.drive.getBlob(a.driveId)); DB.emit('blobs'); } catch (e) { if (!is404(e)) return; }
        }
      }
    } finally { prefetching = false; }
  }
  async function fetchBlob(att) {
    if (!att.driveId || !G.signedIn()) return null;
    try { const b = await G.drive.getBlob(att.driveId); await DB.putBlob(att.id, b); return b; } catch (e) { return null; }
  }

  // ---------- Opérations en attente ----------
  async function processOps() {
    for (const op of await DB.allOps()) {
      try {
        if (op.type === 'calDelete') await G.calendar.remove(op.eventId);
        else if (op.type === 'driveDelete') await G.drive.remove(op.fileId);
        else if (op.type === 'unshare') await G.drive.unshare(op.fileId, op.permId);
      } catch (e) {
        if (e.auth || e.net) throw e;
        if (!is404(e) && e.status !== 403 && (op.tries = (op.tries || 0) + 1) < 5) continue;
      }
      await DB.delOp(op.k);
    }
  }

  // ---------- Envoi ----------
  function appUrl() { return location.origin + location.pathname; }
  function eventFor(n, slot, r) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
    const start = new Date(r.at); const end = new Date(r.at + 30 * 60000);
    const lines = [];
    if (n.text) lines.push(n.text.slice(0, 500));
    if (n.items && n.items.length) lines.push(n.items.filter((i) => !i.checked).slice(0, 15).map((i) => '☐ ' + i.text).join('\n'));
    lines.push('Ouvrir dans MesNotes : ' + appUrl() + '#note=' + n.id);
    const ev = {
      summary: r.title || n.title || 'Rappel MesNotes',
      description: lines.join('\n\n'),
      start: { dateTime: start.toISOString(), timeZone: tz },
      end: { dateTime: end.toISOString(), timeZone: tz },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
      extendedProperties: { private: { mesnotesId: n.id, mesnotesSlot: slot } },
    };
    const rr = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' }[r.repeat];
    if (rr) ev.recurrence = ['RRULE:' + rr];
    else if (/^m\d+$/.test(r.repeat || '')) ev.recurrence = ['RRULE:FREQ=MONTHLY;INTERVAL=' + r.repeat.slice(1)];
    else ev.recurrence = [];
    return ev;
  }

  async function syncCalendar(n) {
    const me = G.user && G.user.email;
    for (const [slot, r] of Object.entries(n.reminders || {})) {
      if (!r || !r.calPending) continue;
      if (r.calOwner && r.calOwner !== me) r.eventId = null;
      const ev = eventFor(n, slot, r);
      try {
        let res;
        if (r.eventId) {
          try { res = await G.calendar.patch(r.eventId, ev); } catch (e) { if (!is404(e)) throw e; res = await G.calendar.insert(ev); }
        } else res = await G.calendar.insert(ev);
        r.eventId = res.id; r.calOwner = me; r.calError = null;
      } catch (e) {
        if (e.auth || e.net) throw e;
        r.calError = e.status === 403 ? "Accès à Google Agenda non autorisé" : (e.message || 'Erreur Agenda');
      }
      r.calPending = false;
    }
  }

  async function push() {
    const dirty = (await DB.allNotes()).filter((n) => n.dirty);
    for (const n of dirty) {
      if (n.deletedForever) { await pushDelete(n); continue; }
      await syncCalendar(n);
      if (!n.sharedFileId) {
        for (const a of n.attachments || []) {
          if (a.driveId) continue;
          const b = await DB.getBlob(a.id); if (!b) continue;
          const r = await G.drive.create({ name: 'att-' + a.id, parents: ['appDataFolder'] }, b, a.mime || b.type || 'application/octet-stream');
          a.driveId = r.id;
        }
        const body = JSON.stringify(U.pickSync(n));
        let r;
        if (n.remoteId) {
          try { r = await G.drive.update(n.remoteId, {}, body, 'application/json'); } catch (e) { if (!is404(e)) throw e; n.remoteId = null; }
        }
        if (!n.remoteId) r = await G.drive.create({ name: `note-${n.id}.json`, parents: ['appDataFolder'] }, body, 'application/json');
        n.remoteId = r.id; n.remoteVersion = r.version;
      } else {
        const content = U.pickSync(n);
        content.attachments = [];
        for (const a of n.attachments || []) {
          const b = await DB.getBlob(a.id);
          content.attachments.push(Object.assign({}, a, { driveId: null, data: b ? await U.blobToB64(b) : null }));
        }
        let r;
        try {
          r = await G.drive.update(n.sharedFileId, { name: sharedName(n) }, JSON.stringify(content), G.SHARED_MIME);
        } catch (e) {
          if (is404(e) || e.status === 403) { await sharedGone(n, n.remoteId); continue; }
          throw e;
        }
        n.sharedVersion = r.version;
        if (!n.remoteId) {
          const s = await G.drive.create({ name: `note-${n.id}.json`, parents: ['appDataFolder'] }, JSON.stringify({ stub: true, id: n.id, sharedFileId: n.sharedFileId }), 'application/json');
          n.remoteId = s.id; n.remoteVersion = s.version;
        }
      }
      await commit(n);
    }
    const labels = await DB.getMeta('labels', null);
    if (labels && labels.dirty) {
      const body = JSON.stringify({ list: labels.list, deleted: labels.deleted });
      let r;
      if (labels.remoteId) { try { r = await G.drive.update(labels.remoteId, {}, body, 'application/json'); } catch (e) { if (!is404(e)) throw e; labels.remoteId = null; } }
      if (!labels.remoteId) r = await G.drive.create({ name: 'labels.json', parents: ['appDataFolder'] }, body, 'application/json');
      const cur = await DB.getMeta('labels');
      const same = JSON.stringify(cur.list) === JSON.stringify(labels.list) && JSON.stringify(cur.deleted) === JSON.stringify(labels.deleted);
      await DB.setMeta('labels', Object.assign(cur, { remoteId: r.id, version: r.version, dirty: !same }));
    }
  }

  const sharedName = (n) => 'MesNotes - ' + (n.title || 'Note sans titre').slice(0, 80);

  // Recopie le résultat de l'envoi dans la version la plus récente de la note
  async function commit(n) {
    const latest = await DB.getNote(n.id);
    if (!latest) return;
    latest.remoteId = n.remoteId; latest.remoteVersion = n.remoteVersion; latest.sharedVersion = n.sharedVersion;
    const byAtt = new Map((n.attachments || []).map((a) => [a.id, a]));
    for (const a of latest.attachments || []) if (!a.driveId && byAtt.get(a.id)) a.driveId = byAtt.get(a.id).driveId;
    for (const [slot, r] of Object.entries(n.reminders || {})) {
      const lr = latest.reminders && latest.reminders[slot];
      if (lr && lr.at === r.at && lr.repeat === r.repeat) { lr.eventId = r.eventId; lr.calOwner = r.calOwner; lr.calError = r.calError; if (lr.title === r.title) lr.calPending = false; }
      else if (r.eventId && r.eventId !== (lr && lr.eventId)) {
        // rappel modifié pendant l'envoi : l'ancien événement est repris
        if (lr) { lr.eventId = r.eventId; lr.calOwner = r.calOwner; lr.calPending = true; } else await DB.addOp({ type: 'calDelete', eventId: r.eventId });
      }
    }
    if (latest.updatedAt === n.updatedAt && JSON.stringify(latest.reminders || {}) === JSON.stringify(n.reminders || {}) || U.contentKey(latest) === U.contentKey(n)) latest.dirty = false;
    await DB.putNote(latest, true);
  }

  async function pushDelete(n) {
    const me = G.user && G.user.email;
    for (const r of Object.values(n.reminders || {})) if (r && r.eventId && (!r.calOwner || r.calOwner === me)) { try { await G.calendar.remove(r.eventId); } catch (e) { if (e.auth || e.net) throw e; } }
    if (n.remoteId) { try { await G.drive.remove(n.remoteId); } catch (e) { if (!is404(e)) throw e; } }
    if (n.sharedFileId && n.sharedOwnerEmail === me) { try { await G.drive.remove(n.sharedFileId); } catch (e) { if (!is404(e) && e.status !== 403) throw e; } }
    if (!n.sharedFileId) for (const a of n.attachments || []) if (a.driveId) { try { await G.drive.remove(a.driveId); } catch (e) { if (!is404(e)) throw e; } }
    await removeLocal(n);
    DB.emit('notes');
  }

  // ---------- Partage ----------
  async function share(note, email) {
    const me = G.user.email;
    if (!note.sharedFileId) {
      // La note devient un fichier normal du Drive, que l'on pourra partager
      const content = U.pickSync(note);
      content.attachments = [];
      for (const a of note.attachments || []) {
        const b = await DB.getBlob(a.id);
        content.attachments.push(Object.assign({}, a, { driveId: null, data: b ? await U.blobToB64(b) : null }));
      }
      content.sharedOwnerEmail = me;
      const r = await G.drive.create({ name: sharedName(note), mimeType: G.SHARED_MIME, appProperties: { mesnotes: '1' } }, JSON.stringify(content), G.SHARED_MIME);
      const oldAtt = (note.attachments || []).filter((a) => a.driveId).map((a) => a.driveId);
      const latest = await DB.getNote(note.id);
      latest.sharedFileId = r.id; latest.sharedVersion = r.version; latest.sharedOwnerEmail = me;
      for (const a of latest.attachments || []) a.driveId = null;
      // l'ancien fichier privé devient un talon
      if (latest.remoteId) {
        const s = await G.drive.update(latest.remoteId, {}, JSON.stringify({ stub: true, id: latest.id, sharedFileId: r.id }), 'application/json');
        latest.remoteVersion = s.version;
      }
      await DB.putNote(latest);
      for (const id of oldAtt) await DB.addOp({ type: 'driveDelete', fileId: id });
      note = latest;
    }
    await G.drive.share(note.sharedFileId, email,
      `${G.user.name} partage une note avec vous dans MesNotes. Ouvrez MesNotes, menu « Partagées avec moi », puis « Ajouter une note partagée ».`);
    await DB.putNote(Object.assign(await DB.getNote(note.id), { dirty: true, updatedAt: Date.now() }));
    schedule(200);
    return note;
  }

  async function addShared(files) {
    let added = 0;
    for (const f of files) {
      const d = await loadShared(f.id);
      if (!d) continue;
      const existing = (await DB.allNotes()).find((n) => n.sharedFileId === f.id);
      if (existing) continue;
      if (await DB.getNote(d.id)) d.id = U.uid();
      await storeEmbedded(d);
      d.dirty = true; d.remoteId = null; d.remoteVersion = null;
      d.updatedAt = d.updatedAt || Date.now();
      await DB.putNote(d, true); added++;
    }
    DB.emit('notes'); schedule(200);
    return added;
  }

  function toast(msg) { toasts.push(msg); listeners.forEach((f) => f()); }

  // Synchronisation régulière
  setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine && state !== 'auth') run(); }, 15000);
  addEventListener('online', () => schedule(500));
  addEventListener('focus', () => schedule(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });

  return {
    run, schedule, share, addShared, fetchBlob,
    get state() { return state; }, get error() { return error; }, get lastSync() { return lastSync; },
    takeToasts() { return toasts.splice(0); },
    onChange(f) { listeners.add(f); },
    async init() { lastSync = await DB.getMeta('lastSync', null); },
  };
})();

// Import des notes Google Keep (export « Google Takeout ») et des sauvegardes MesNotes.
const Importer = (() => {
  // ---------- Lecture d'un fichier .zip (sans bibliothèque) ----------
  async function readZip(file) {
    const size = file.size;
    const tailLen = Math.min(size, 65536 + 22);
    const tail = new DataView(await file.slice(size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("Ce fichier n'est pas un .zip valide");
    let count = tail.getUint16(eocd + 10, true);
    let cdSize = tail.getUint32(eocd + 12, true);
    let cdOff = tail.getUint32(eocd + 16, true);
    if (count === 0xffff || cdOff === 0xffffffff) {
      // ZIP64
      const loc = eocd - 20;
      if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {
        const z64off = Number(tail.getBigUint64(loc + 8, true));
        const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
        count = Number(z.getBigUint64(32, true)); cdSize = Number(z.getBigUint64(40, true)); cdOff = Number(z.getBigUint64(48, true));
      }
    }
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    const entries = [];
    let p = 0;
    for (let k = 0; k < count && p + 46 <= cd.byteLength; k++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const method = cd.getUint16(p + 10, true);
      let csize = cd.getUint32(p + 20, true); let usize = cd.getUint32(p + 24, true);
      const nlen = cd.getUint16(p + 28, true); const xlen = cd.getUint16(p + 30, true); const clen = cd.getUint16(p + 32, true);
      let off = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen));
      // champ ZIP64 éventuel
      let x = p + 46 + nlen; const xe = x + xlen;
      while (x + 4 <= xe) {
        const id = cd.getUint16(x, true); const l = cd.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (off === 0xffffffff) { off = Number(cd.getBigUint64(q, true)); q += 8; }
        }
        x += 4 + l;
      }
      if (!name.endsWith('/')) entries.push({ name, method, csize, usize, off });
      p += 46 + nlen + xlen + clen;
    }
    return {
      entries,
      async blob(e, type) {
        const lh = new DataView(await file.slice(e.off, e.off + 30).arrayBuffer());
        const start = e.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const raw = file.slice(start, start + e.csize);
        if (e.method === 0) return new Blob([raw], { type: type || '' });
        if (e.method === 8) {
          const stream = raw.stream().pipeThrough(new DecompressionStream('deflate-raw'));
          const b = await new Response(stream).blob();
          return new Blob([b], { type: type || '' });
        }
        throw new Error('Format de compression non pris en charge');
      },
    };
  }

  const KEEP_COLORS = { DEFAULT: 'default', RED: 'red', ORANGE: 'orange', YELLOW: 'yellow', GREEN: 'green', TEAL: 'teal', BLUE: 'blue',
    CERULEAN: 'darkblue', PURPLE: 'purple', PINK: 'pink', BROWN: 'brown', GRAY: 'gray' };
  const base = (p) => p.split('/').pop();
  const stem = (p) => base(p).replace(/\.[^.]+$/, '').toLowerCase();
  const guessMime = (n) => {
    const e = (n.split('.').pop() || '').toLowerCase();
    return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', '3gp': 'audio/3gpp', amr: 'audio/amr', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', webm: 'audio/webm' }[e] || '';
  };

  // Construit une source unifiée : liste de { name, getBlob() }
  async function collect(files) {
    const out = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') {
        const z = await readZip(f);
        for (const e of z.entries) out.push({ name: e.name, getBlob: () => z.blob(e, guessMime(e.name)) });
      } else out.push({ name: f.webkitRelativePath || f.name, getBlob: async () => f });
    }
    return out;
  }

  // Retourne { notes: [...], blobs: Map(attId => Blob), labels: [...] }
  async function parse(files, onProgress) {
    const src = await collect(files);
    const result = { notes: [], blobs: new Map(), labels: new Set(), kind: null };
    // Sauvegarde MesNotes ?
    for (const s of src) {
      if (!/\.json$/i.test(s.name)) continue;
      const text = await (await s.getBlob()).text();
      let d; try { d = JSON.parse(text); } catch (e) { continue; }
      if (d && d.format === 'mesnotes-backup') {
        result.kind = 'backup';
        for (const n of d.notes || []) {
          for (const a of n.attachments || []) { if (a.data) { result.blobs.set(a.id, U.b64ToBlob(a.data, a.mime)); delete a.data; } a.driveId = null; }
          result.notes.push(n);
        }
        (d.labels || []).forEach((l) => result.labels.add(l));
      } else if (d && (d.textContent !== undefined || d.listContent !== undefined) && d.createdTimestampUsec !== undefined) {
        result.kind = result.kind || 'keep';
        s.keep = d;
      }
    }
    const byStem = new Map();
    for (const s of src) if (!/\.(json|html)$/i.test(s.name)) byStem.set(stem(s.name), s);
    const keepItems = src.filter((s) => s.keep);
    let i = 0;
    for (const s of keepItems) {
      const d = s.keep; i++;
      onProgress && onProgress(i, keepItems.length);
      if (d.isTrashed) continue;
      const n = U.newNote(d.listContent ? 'list' : 'text');
      n.title = d.title || '';
      n.text = d.textContent || '';
      if (d.listContent) n.items = d.listContent.map((it) => ({ id: U.uid(), text: it.text || '', checked: !!it.isChecked }));
      n.color = KEEP_COLORS[d.color] || 'default';
      n.pinned = !!d.isPinned; n.archived = !!d.isArchived;
      n.labels = (d.labels || []).map((l) => l.name).filter(Boolean);
      n.labels.forEach((l) => result.labels.add(l));
      n.createdAt = Math.round((d.createdTimestampUsec || 0) / 1000) || Date.now();
      n.updatedAt = Math.round((d.userEditedTimestampUsec || 0) / 1000) || n.createdAt;
      n.importKey = 'keep:' + base(s.name) + ':' + d.createdTimestampUsec;
      for (const an of d.annotations || []) if (an.url && !n.text.includes(an.url)) n.text += (n.text ? '\n' : '') + an.url;
      for (const at of d.attachments || []) {
        const f = byStem.get(stem(at.filePath || ''));
        if (!f) continue;
        const mime = at.mimetype || guessMime(f.name);
        const blob = await f.getBlob();
        const id = U.uid();
        result.blobs.set(id, new Blob([blob], { type: mime }));
        n.attachments.push({ id, kind: mime.startsWith('audio') ? 'audio' : 'image', mime, name: base(f.name), driveId: null });
      }
      result.notes.push(n);
    }
    result.labels = Array.from(result.labels);
    return result;
  }

  // Sauvegarde complète (fichier .json avec photos incluses)
  async function backup() {
    const notes = (await DB.allNotes()).filter((n) => !n.deletedForever);
    const out = [];
    for (const n of notes) {
      const c = U.pickSync(n);
      c.sharedFileId = null; c.sharedOwnerEmail = null;
      for (const r of Object.values(c.reminders || {})) if (r) { r.eventId = null; r.calOwner = null; r.calPending = true; }
      c.attachments = [];
      for (const a of n.attachments || []) {
        const b = (await DB.getBlob(a.id)) || (await Sync.fetchBlob(a));
        c.attachments.push(Object.assign({}, a, { driveId: null, data: b ? await U.blobToB64(b) : null }));
      }
      out.push(c);
    }
    const labels = (await DB.getMeta('labels', { list: [] })).list;
    return new Blob([JSON.stringify({ format: 'mesnotes-backup', version: 1, date: new Date().toISOString(), notes: out, labels })], { type: 'application/json' });
  }

  return { parse, backup, readZip };
})();

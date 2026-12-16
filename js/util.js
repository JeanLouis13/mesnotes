// Outils communs et modèle de note.
const U = (() => {
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v === true) e.setAttribute(k, '');
      else e.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      e.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return e;
  }
  function debounce(fn, ms) {
    let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    d.flush = (...a) => { clearTimeout(t); fn(...a); };
    d.cancel = () => clearTimeout(t);
    return d;
  }

  // Couleurs (noms à nous, fond clair / fond sombre)
  const COLORS = [
    { id: 'default', name: 'Par défaut', light: '#ffffff', dark: '#202124' },
    { id: 'red', name: 'Corail', light: '#faafa8', dark: '#77172e' },
    { id: 'orange', name: 'Pêche', light: '#f39f76', dark: '#692b17' },
    { id: 'yellow', name: 'Sable', light: '#fff8b8', dark: '#7c4a03' },
    { id: 'green', name: 'Menthe', light: '#e2f6d3', dark: '#264d3b' },
    { id: 'teal', name: 'Sauge', light: '#b4ddd3', dark: '#0c625d' },
    { id: 'blue', name: 'Brume', light: '#d4e4ed', dark: '#256377' },
    { id: 'darkblue', name: 'Océan', light: '#aeccdc', dark: '#284255' },
    { id: 'purple', name: 'Lavande', light: '#d3bfdb', dark: '#472e5b' },
    { id: 'pink', name: 'Rose', light: '#f6e2dd', dark: '#6c394f' },
    { id: 'brown', name: 'Argile', light: '#e9e3d4', dark: '#4b443a' },
    { id: 'gray', name: 'Craie', light: '#efeff1', dark: '#232427' },
  ];
  const colorOf = (id) => COLORS.find((c) => c.id === id) || COLORS[0];

  const fmtDate = (ts) => {
    if (!ts) return '';
    const d = new Date(ts); const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const t = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return "aujourd'hui à " + t;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'hier à ' + t;
    const tm = new Date(now); tm.setDate(now.getDate() + 1);
    if (d.toDateString() === tm.toDateString()) return 'demain à ' + t;
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }) + ' à ' + t;
  };
  const fmtDuration = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  async function blobToB64(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; const CH = 0x8000;
    for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
    return btoa(s);
  }
  function b64ToBlob(b64, type) {
    const bin = atob(b64); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: type || 'application/octet-stream' });
  }

  // Réduit les photos (max 1600 px) pour garder le Drive léger
  async function compressImage(file, max = 1600) {
    if (!/^image\/(jpeg|png|webp|bmp|heic|heif)/.test(file.type) && file.type !== '') return file;
    try {
      const bmp = await createImageBitmap(file);
      const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (r === 1 && file.size < 600 * 1024) { bmp.close && bmp.close(); return file; }
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close && bmp.close();
      return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
    } catch (e) { return file; }
  }

  // ----- Modèle de note -----
  // Champs synchronisés (contenu) ; les autres sont locaux (état de synchro)
  const SYNC_FIELDS = ['id', 'type', 'title', 'text', 'items', 'color', 'labels', 'pinned', 'archived', 'trashed', 'trashedAt',
    'createdAt', 'updatedAt', 'attachments', 'reminders', 'sharedFileId', 'sharedOwnerEmail', 'importKey', 'shop', 'maint', 'recipe'];
  function newNote(type = 'text') {
    const now = Date.now();
    return { id: uid(), type, title: '', text: '', items: type === 'list' ? [] : [], color: 'default', labels: [], pinned: false,
      archived: false, trashed: false, trashedAt: null, createdAt: now, updatedAt: now, attachments: [], reminders: {},
      sharedFileId: null, sharedOwnerEmail: null, dirty: true };
  }
  const isEmpty = (n) => !n.title.trim() && !n.text.trim() && !(n.items || []).some((i) => i.text.trim()) && !(n.attachments || []).length
    && !Object.keys(n.reminders || {}).length && !(n.maint && ((n.maint.log || []).length || n.maint.brand || n.maint.due || n.maint.warranty))
    && !(n.recipe && ((n.recipe.ingredients || []).length || (n.recipe.steps || []).length));
  function pickSync(n) {
    const o = {};
    for (const k of SYNC_FIELDS) if (n[k] !== undefined) o[k] = n[k];
    o.attachments = (n.attachments || []).map((a) => ({ id: a.id, kind: a.kind, mime: a.mime, name: a.name, driveId: a.driveId || null, duration: a.duration || null }));
    return o;
  }
  function contentKey(n) {
    const o = pickSync(n);
    delete o.updatedAt;
    o.attachments = o.attachments.map((a) => a.id);
    const rs = {};
    for (const [k, r] of Object.entries(o.reminders || {})) if (r) rs[k] = { at: r.at, repeat: r.repeat || 'none', title: r.title || '' };
    o.reminders = rs;
    return JSON.stringify(o);
  }
  const noteText = (n) => [n.title, n.text, ...(n.items || []).map((i) => i.text), ...(n.labels || []),
    ...(n.maint ? [n.maint.brand, n.maint.due && n.maint.due.label, ...(n.maint.log || []).map((l) => l.op)] : []),
    ...(n.recipe ? [...(n.recipe.ingredients || []).map((i) => i.name), ...(n.recipe.steps || [])] : []),
  ].filter(Boolean).join('\n').toLowerCase();

  return { uid, esc, $, $$, h, debounce, COLORS, colorOf, fmtDate, fmtDuration, blobToB64, b64ToBlob, compressImage,
    newNote, isEmpty, pickSync, contentKey, noteText, SYNC_FIELDS };
})();

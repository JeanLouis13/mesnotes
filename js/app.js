// MesNotes : écran principal, menus et fenêtres.
const App = (() => {
  const { h, $, esc } = U;
  const VERSION = '1.0.0';
  const S = {
    notes: [], view: 'notes', query: '', layout: localStorage.getItem('mn-layout') || 'grid',
    theme: localStorage.getItem('mn-theme') || 'auto', checkedBottom: localStorage.getItem('mn-checked-bottom') !== '0',
    labels: { list: [], deleted: [] }, installPrompt: null, bannerHidden: JSON.parse(sessionStorage.getItem('mn-banner-hidden') || '{}'),
  };
  const urlCache = new Map();

  // ---------- Thème ----------
  function applyTheme() {
    const dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = dark ? '#202124' : '#1e2a4a';
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); render(); });
  const cardBg = (color) => { const c = U.colorOf(color); return document.documentElement.dataset.theme === 'dark' ? c.dark : c.light; };

  // ---------- Enregistrement ----------
  // Reprend l'état de synchronisation enregistré entre-temps (identifiants Drive, Agenda)
  function mergeState(n, f) {
    for (const k of ['remoteId', 'remoteVersion', 'sharedVersion']) if (f[k] !== undefined && f[k] !== null) n[k] = f[k];
    if (f.sharedFileId && !n.sharedFileId) { n.sharedFileId = f.sharedFileId; n.sharedOwnerEmail = f.sharedOwnerEmail; }
    const fa = new Map((f.attachments || []).map((a) => [a.id, a]));
    if (!n.sharedFileId) for (const a of n.attachments || []) { const x = fa.get(a.id); if (!a.driveId && x && x.driveId) a.driveId = x.driveId; }
    for (const [k, r] of Object.entries(n.reminders || {})) {
      const fr = (f.reminders || {})[k];
      if (!r || !fr) continue;
      if (fr.eventId && !r.eventId) { r.eventId = fr.eventId; r.calOwner = fr.calOwner; }
      if (r.calPending && !fr.calPending && fr.at === r.at && (fr.repeat || 'none') === (r.repeat || 'none') && (fr.title || '') === (r.title || '')) { r.calPending = false; r.calError = fr.calError; }
    }
  }
  async function saveNote(n, opts = {}) {
    const fresh = await DB.getNote(n.id);
    if (fresh) mergeState(n, fresh);
    if (!opts.keepDate) n.updatedAt = Date.now();
    n.dirty = true;
    await DB.putNote(n);
    Sync.schedule(opts.now ? 200 : 1500);
    return n;
  }
  function setReminder(n, slot, val) {
    n.reminders = n.reminders || {};
    const old = n.reminders[slot];
    if (!val) {
      if (old && old.eventId && (!old.calOwner || !G.user || old.calOwner === G.user.email)) DB.addOp({ type: 'calDelete', eventId: old.eventId });
      delete n.reminders[slot];
      return;
    }
    if (old && old.at === val.at && (old.repeat || 'none') === (val.repeat || 'none') && (old.title || '') === (val.title || '')) return;
    n.reminders[slot] = Object.assign({ repeat: 'none', title: '' }, val, { eventId: old ? old.eventId : null, calOwner: old ? old.calOwner : null, calPending: true });
    askNotify();
  }
  async function addAttachment(n, blob, kind, extra = {}) {
    const att = Object.assign({ id: U.uid(), kind, mime: blob.type || (kind === 'audio' ? 'audio/webm' : 'image/png'), name: extra.name || '', driveId: null, createdAt: Date.now() }, extra);
    await DB.putBlob(att.id, blob);
    n.attachments = n.attachments || [];
    n.attachments.push(att);
    return att;
  }
  async function removeAttachment(n, att) {
    n.attachments = (n.attachments || []).filter((a) => a.id !== att.id);
    if (att.driveId && !n.sharedFileId) await DB.addOp({ type: 'driveDelete', fileId: att.driveId });
    await DB.delBlob(att.id);
    if (urlCache.has(att.id)) { URL.revokeObjectURL(urlCache.get(att.id)); urlCache.delete(att.id); }
  }
  async function blobUrl(att) {
    if (urlCache.has(att.id)) return urlCache.get(att.id);
    let b = await DB.getBlob(att.id);
    if (!b) b = await Sync.fetchBlob(att);
    if (!b) return null;
    const u = URL.createObjectURL(b); urlCache.set(att.id, u); return u;
  }
  function fillImg(img, att) { blobUrl(att).then((u) => { if (u) img.src = u; else img.alt = 'Photo en attente de synchronisation'; }); return img; }

  async function trash(n) {
    const wasPinned = n.pinned;
    n.trashed = true; n.trashedAt = Date.now(); n.pinned = false;
    await saveNote(n, { keepDate: true });
    toast('Note placée dans la corbeille.', 'Annuler', async () => { const x = await DB.getNote(n.id); x.trashed = false; x.trashedAt = null; x.pinned = wasPinned; await saveNote(x, { keepDate: true }); });
  }
  async function restore(n) { n.trashed = false; n.trashedAt = null; await saveNote(n, { keepDate: true }); toast('Note restaurée.'); }
  async function deleteForever(n) {
    const needsRemote = G.signedIn() && (n.remoteId || n.sharedFileId || Object.values(n.reminders || {}).some((r) => r && r.eventId));
    if (!needsRemote) {
      for (const a of n.attachments || []) await DB.delBlob(a.id);
      await DB.delNote(n.id);
      return;
    }
    n.deletedForever = true; n.dirty = true;
    await DB.putNote(n); Sync.schedule(200);
  }
  async function archive(n, on) {
    const wasPinned = n.pinned;
    n.archived = on; if (on) n.pinned = false;
    await saveNote(n, { keepDate: true });
    toast(on ? 'Note archivée.' : 'Note désarchivée.', 'Annuler', async () => { const x = await DB.getNote(n.id); x.archived = !on; x.pinned = wasPinned; await saveNote(x, { keepDate: true }); });
  }
  async function pin(n, on) { n.pinned = on; if (on) n.archived = false; await saveNote(n, { keepDate: true }); }
  async function copyNote(n) {
    const c = JSON.parse(JSON.stringify(U.pickSync(n)));
    c.id = U.uid(); c.createdAt = Date.now(); c.updatedAt = Date.now(); c.reminders = {}; c.sharedFileId = null; c.sharedOwnerEmail = null; c.importKey = null;
    c.title = n.title ? n.title + ' (copie)' : '';
    c.attachments = [];
    for (const a of n.attachments || []) {
      const b = (await DB.getBlob(a.id)) || (await Sync.fetchBlob(a));
      if (b) await addAttachment(c, b, a.kind, { name: a.name, mime: a.mime, duration: a.duration, ref: a.ref });
    }
    c.dirty = true;
    await DB.putNote(c); Sync.schedule();
    toast('Copie créée.');
    return c;
  }
  function newNoteOfType(type) {
    const n = U.newNote(type === 'list' || type === 'shopping' ? type : type);
    if (type === 'shopping') { n.title = 'Liste de courses'; n.shop = { history: [] }; n.color = 'green'; }
    if (type === 'maintenance') n.maint = { category: 'voiture', brand: '', ref: '', purchase: '', km: null, log: [], due: null, warranty: null };
    if (type === 'recipe') { n.recipe = { servings: 4, prep: '', cook: '', category: 'Plat', ingredients: [], steps: [], source: '' }; n.color = 'orange'; }
    if (S.view.startsWith('label:')) n.labels = [S.view.slice(6)];
    return n;
  }
  async function createNote(type = 'text', opts = {}) {
    const n = newNoteOfType(type);
    Object.assign(n, opts.fields || {});
    Editor.open(n, Object.assign({ isNew: true }, opts));
  }

  // ---------- Petits éléments d'interface ----------
  function toast(msg, actionLabel, action, ms = 5000) {
    const box = $('#toast');
    const t = h('div', { class: 'toast' }, h('span', {}, msg));
    if (actionLabel) t.append(h('button', { onclick: () => { t.remove(); action(); } }, actionLabel));
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.remove(), ms);
  }

  const modalStack = [];
  function modal({ title, body, buttons = [], wide, onClose, cls }) {
    const foot = h('div', { class: 'd-foot' });
    const dlg = h('div', { class: 'dialog' + (wide ? ' wide' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title || '' },
      title ? h('h3', {}, title) : null, h('div', { class: 'd-body' }, body), foot);
    const bd = h('div', { class: 'backdrop' }, dlg);
    const m = { el: dlg, bd, close: (v) => { bd.remove(); const i = modalStack.indexOf(m); if (i >= 0) modalStack.splice(i, 1); onClose && onClose(v); } };
    for (const b of buttons) foot.append(h('button', { class: 'btn ' + (b.cls || ''), onclick: () => b.onclick ? b.onclick(m) : m.close() }, b.label));
    if (!buttons.length) foot.remove();
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) m.close(); });
    document.body.append(bd); modalStack.push(m);
    setTimeout(() => { const f = dlg.querySelector('input:not([type=checkbox]),textarea,select'); if (f && !('ontouchstart' in window)) f.focus(); }, 30);
    return m;
  }
  function confirmBox(msg, okLabel = 'OK', danger) {
    return new Promise((res) => {
      modal({ title: 'Confirmation', body: h('p', {}, msg), onClose: (v) => res(!!v),
        buttons: [{ label: 'Annuler', onclick: (m) => m.close(false) }, { label: okLabel, cls: danger ? 'danger' : 'primary', onclick: (m) => m.close(true) }] });
    });
  }
  function closeTopModal() { const m = modalStack[modalStack.length - 1]; if (m) { m.close(); return true; } return false; }

  let openMenu = null;
  function popMenu(anchor, items) {
    closeMenu();
    const box = h('div', { class: 'popover', role: 'menu' });
    for (const it of items) {
      if (it === '-') { box.append(h('div', { class: 'menu-sep' })); continue; }
      if (it.el) { box.append(it.el); continue; }
      box.append(h('button', { class: 'menu-item' + (it.danger ? ' danger' : ''), role: 'menuitem', title: it.tip || '', onclick: () => { closeMenu(); it.onclick(); } },
        h('span', { style: { width: '20px', textAlign: 'center' } }, it.ico || ''), it.label));
    }
    document.body.append(box);
    let x; let y;
    if (anchor instanceof Element) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 4; } else { x = anchor.x; y = anchor.y; }
    const bw = box.offsetWidth; const bh = box.offsetHeight;
    if (x + bw > innerWidth - 8) x = Math.max(8, innerWidth - bw - 8);
    if (y + bh > innerHeight - 8) y = Math.max(8, (anchor instanceof Element ? anchor.getBoundingClientRect().top - bh - 4 : innerHeight - bh - 8));
    box.style.left = x + 'px'; box.style.top = y + 'px';
    openMenu = box;
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    function outside(e) { if (!box.contains(e.target)) { closeMenu(); } }
    box._outside = outside;
    return box;
  }
  function closeMenu() { if (openMenu) { document.removeEventListener('mousedown', openMenu._outside, true); openMenu.remove(); openMenu = null; return true; } return false; }

  function paletteEl(current, onPick) {
    return h('div', { class: 'palette' }, U.COLORS.map((c) => h('button', {
      class: 'swatch' + (c.id === current ? ' on' : ''), title: c.name, 'aria-label': c.name, style: { background: cardBg(c.id) },
      onclick: () => { closeMenu(); onPick(c.id); },
    }, c.id === 'default' ? '⊘' : '')));
  }
  function colorPicker(anchor, n, after) {
    popMenu(anchor, [{ el: paletteEl(n.color, async (c) => { n.color = c; await saveNote(n, { keepDate: true }); after && after(); }) }]);
  }

  // ---------- Étiquettes ----------
  function allLabels() {
    const set = new Set(S.labels.list);
    for (const n of S.notes) if (!n.deletedForever) for (const l of n.labels || []) set.add(l);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }
  async function saveLabels(list, deleted) {
    const cur = await DB.getMeta('labels', { list: [], deleted: [], remoteId: null, version: null });
    cur.list = Array.from(new Set(list)); cur.deleted = Array.from(new Set([...(cur.deleted || []), ...(deleted || [])])).filter((l) => !cur.list.includes(l)).slice(-200); cur.dirty = true;
    await DB.setMeta('labels', cur); S.labels = cur; Sync.schedule(); render();
  }
  function labelPicker(n, after) {
    const filter = h('input', { class: 'inp', placeholder: 'Nom de l\'étiquette', 'aria-label': 'Nom de l\'étiquette' });
    const list = h('div');
    const draw = () => {
      list.innerHTML = '';
      const q = filter.value.trim();
      const labels = allLabels().filter((l) => !q || l.toLowerCase().includes(q.toLowerCase()));
      for (const l of labels) {
        const cb = h('input', { type: 'checkbox', checked: (n.labels || []).includes(l) });
        cb.addEventListener('change', async () => {
          n.labels = cb.checked ? [...(n.labels || []), l] : (n.labels || []).filter((x) => x !== l);
          await saveNote(n); after && after();
        });
        list.append(h('label', { class: 'check' }, cb, l));
      }
      if (q && !allLabels().some((l) => l.toLowerCase() === q.toLowerCase())) {
        list.append(h('button', { class: 'btn link', onclick: async () => {
          await saveLabels([...S.labels.list, q]);
          n.labels = [...(n.labels || []), q]; await saveNote(n); filter.value = ''; draw(); after && after();
        } }, `＋ Créer « ${q} »`));
      }
      if (!labels.length && !q) list.append(h('p', { class: 'hint' }, 'Aucune étiquette pour l\'instant : tapez un nom ci-dessus pour en créer une.'));
    };
    filter.addEventListener('input', draw);
    filter.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = list.querySelector('.btn.link'); if (b) b.click(); } });
    draw();
    modal({ title: 'Étiquettes de la note', body: h('div', {}, filter, list), buttons: [{ label: 'Terminé', cls: 'primary' }] });
  }
  function editLabels() {
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      const add = h('input', { class: 'inp', placeholder: 'Créer une étiquette' });
      const addBtn = h('button', { class: 'btn', onclick: async () => { const v = add.value.trim(); if (v) { await saveLabels([...S.labels.list, v]); draw(); } } }, 'Créer');
      add.addEventListener('keydown', (e) => { if (e.key === 'Enter') addBtn.click(); });
      body.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, add), addBtn));
      for (const l of allLabels()) {
        const inp = h('input', { class: 'inp', value: l, 'aria-label': 'Nom de l\'étiquette' });
        const rename = async () => {
          const v = inp.value.trim(); if (!v || v === l) return;
          for (const n of S.notes) if ((n.labels || []).includes(l)) { n.labels = Array.from(new Set(n.labels.map((x) => (x === l ? v : x)))); await saveNote(n, { keepDate: true }); }
          await saveLabels(S.labels.list.filter((x) => x !== l).concat(v), [l]);
          if (S.view === 'label:' + l) S.view = 'label:' + v;
          draw();
        };
        inp.addEventListener('change', rename);
        const del = h('button', { class: 'icon-btn small', title: 'Supprimer cette étiquette (les notes ne sont pas supprimées)', onclick: async () => {
          if (!await confirmBox(`Supprimer l'étiquette « ${l} » ? Les notes restent, seule l'étiquette leur est retirée.`, 'Supprimer', true)) return;
          for (const n of S.notes) if ((n.labels || []).includes(l)) { n.labels = n.labels.filter((x) => x !== l); await saveNote(n, { keepDate: true }); }
          await saveLabels(S.labels.list.filter((x) => x !== l), [l]);
          if (S.view === 'label:' + l) S.view = 'notes';
          draw();
        } }, '🗑');
        body.append(h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', {}, '🏷'), h('div', { class: 'grow' }, inp), del));
      }
    };
    draw();
    modal({ title: 'Modifier les étiquettes', body, buttons: [{ label: 'Terminé', cls: 'primary' }] });
  }

  // ---------- Rappels ----------
  const REPEAT_NAMES = { none: 'Une seule fois', daily: 'Tous les jours', weekly: 'Toutes les semaines', monthly: 'Tous les mois', yearly: 'Tous les ans' };
  const toLocalInput = (ts) => { const d = new Date(ts); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  function reminderDialog(n, after) {
    const cur = (n.reminders || {}).main;
    const def = new Date(); def.setHours(def.getHours() + 1, 0, 0, 0);
    const dt = h('input', { type: 'datetime-local', class: 'inp', value: toLocalInput(cur ? cur.at : def.getTime()) });
    const rep = h('select', { class: 'inp' }, Object.entries(REPEAT_NAMES).map(([v, l]) => h('option', { value: v, selected: cur && cur.repeat === v }, l)));
    const quick = (label, d) => h('button', { class: 'btn', onclick: () => { dt.value = toLocalInput(d.getTime()); } }, label);
    const today18 = new Date(); today18.setHours(18, 0, 0, 0);
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(8, 0, 0, 0);
    const monday = new Date(); monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7)); monday.setHours(8, 0, 0, 0);
    const quicks = h('div', { class: 'row' }, today18 > new Date() ? quick('Ce soir 18:00', today18) : null, quick('Demain 8:00', tomorrow), quick('Lundi 8:00', monday));
    const info = !G.configured() || !G.signedIn()
      ? h('p', { class: 'banner warn' }, 'Le rappel sera ajouté à votre Google Agenda dès que votre compte Google sera connecté.')
      : h('p', { class: 'hint' }, '📅 Le rappel est ajouté à votre Google Agenda : vos appareils vous préviennent même si MesNotes est fermée.');
    const btns = [{ label: 'Annuler' }];
    if (cur) btns.unshift({ label: 'Supprimer le rappel', cls: 'danger', onclick: async (m) => { setReminder(n, 'main', null); await saveNote(n); m.close(); after && after(); } });
    btns.push({ label: 'Enregistrer', cls: 'primary', onclick: async (m) => {
      const at = new Date(dt.value).getTime();
      if (!at) { toast('Choisissez une date et une heure.'); return; }
      setReminder(n, 'main', { at, repeat: rep.value, title: n.title || '' });
      await saveNote(n, { now: true }); m.close(); after && after();
    } });
    modal({ title: '🔔 Rappel', body: h('div', {}, quicks, h('div', { class: 'field' }, h('label', {}, 'Date et heure'), dt), h('div', { class: 'field' }, h('label', {}, 'Répétition'), rep), info), buttons: btns });
  }
  function reminderChips(n, opts = {}) {
    const out = [];
    for (const [slot, r] of Object.entries(n.reminders || {})) {
      if (!r || (opts.mainOnly && slot !== 'main')) continue;
      const past = r.at < Date.now() && (r.repeat || 'none') === 'none';
      const label = (slot === 'due' ? '🔧 ' : slot === 'warranty' ? '🛡 ' : '🔔 ') + U.fmtDate(r.at) + ((r.repeat && r.repeat !== 'none') ? ' 🔁' : '');
      const tip = (r.title ? r.title + ' — ' : '') + (r.calError ? 'Agenda : ' + r.calError : r.calPending ? 'Sera ajouté à Google Agenda à la prochaine synchronisation' : r.eventId ? 'Dans votre Google Agenda' : '');
      out.push(h(opts.clickable && slot === 'main' ? 'button' : 'span', { class: 'chip' + (past ? ' past' : '') + (r.calError ? ' alert' : ''), title: tip, onclick: opts.clickable && slot === 'main' ? () => reminderDialog(n, opts.after) : undefined }, label));
    }
    return out;
  }
  async function askNotify() {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    try { await Notification.requestPermission(); } catch (e) { /* rien */ }
  }
  // Notification locale quand MesNotes est ouverte (en plus de Google Agenda)
  let lastCheck = Date.now();
  async function checkReminders() {
    const now = Date.now();
    if (!('Notification' in window) || Notification.permission !== 'granted') { lastCheck = now; return; }
    for (const n of S.notes) {
      if (n.trashed || n.deletedForever) continue;
      for (const r of Object.values(n.reminders || {})) {
        if (r && r.at > lastCheck && r.at <= now) {
          const reg = await navigator.serviceWorker?.getRegistration();
          const opts = { body: r.title && r.title !== n.title ? r.title : (n.text || '').slice(0, 120), icon: 'icons/icon-192.png', tag: n.id, data: { noteId: n.id } };
          if (reg) reg.showNotification(n.title || 'Rappel MesNotes', opts); else new Notification(n.title || 'Rappel MesNotes', opts);
        }
      }
    }
    lastCheck = now;
  }

  // ---------- Partage ----------
  async function shareDialog(n, after) {
    if (!G.configured()) { toast('Le partage sera disponible une fois la connexion Google mise en place.'); return; }
    if (!G.signedIn()) { toast('Connectez d\'abord votre compte Google (bouton rond en haut à droite).'); return; }
    if (U.isEmpty(n)) { toast('Écrivez quelque chose dans la note avant de la partager.'); return; }
    const me = G.user.email;
    const isOwner = !n.sharedFileId || n.sharedOwnerEmail === me;
    const email = h('input', { class: 'inp', type: 'email', placeholder: 'adresse Gmail de la personne', autocomplete: 'email' });
    const people = h('div', {}, h('p', { class: 'hint' }, 'Chargement…'));
    const body = h('div', {},
      h('p', { class: 'hint' }, 'La personne reçoit un e-mail. Dans sa propre MesNotes, elle ouvre « Partagées avec moi » puis « Ajouter une note partagée ». Vous verrez ensuite chacun les modifications de l\'autre.'),
      people,
      isOwner ? h('div', { class: 'field' }, h('label', {}, 'Ajouter une personne'), email) : h('p', { class: 'hint' }, `Cette note appartient à ${n.sharedOwnerEmail || 'une autre personne'} : seule cette personne peut ajouter ou retirer des participants.`));
    const loadPeople = async () => {
      people.innerHTML = '';
      people.append(h('div', { class: 'row' }, h('span', {}, '👑'), h('b', {}, n.sharedOwnerEmail || me), h('span', { class: 'hint' }, '(propriétaire)')));
      if (!n.sharedFileId) return;
      try {
        const perms = await G.drive.permissions(n.sharedFileId);
        for (const p of perms) {
          if (p.role === 'owner') continue;
          people.append(h('div', { class: 'row', style: { marginTop: '6px' } }, h('span', {}, '👤'), h('span', { class: 'grow' }, p.emailAddress || p.displayName),
            isOwner ? h('button', { class: 'icon-btn small', title: 'Ne plus partager avec cette personne', onclick: async () => {
              if (!await confirmBox(`Ne plus partager cette note avec ${p.emailAddress} ?`, 'Retirer', true)) return;
              try { await G.drive.unshare(n.sharedFileId, p.id); toast('Partage retiré.'); } catch (e) { await DB.addOp({ type: 'unshare', fileId: n.sharedFileId, permId: p.id }); toast('Le retrait sera fait au retour d\'Internet.'); }
              loadPeople();
            } }, '✕') : null));
        }
      } catch (e) { people.append(h('p', { class: 'hint' }, 'Liste indisponible hors ligne.')); }
    };
    loadPeople();
    const btns = [{ label: 'Fermer' }];
    if (isOwner) btns.push({ label: 'Partager', cls: 'primary', onclick: async (m) => {
      const v = email.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { toast('Adresse e-mail incorrecte.'); return; }
      try {
        await Sync.share(n, v);
        Object.assign(n, await DB.getNote(n.id));
        toast(`Note partagée avec ${v}.`); email.value = ''; loadPeople(); after && after();
      } catch (e) {
        toast(e.net ? 'Pas de connexion Internet : réessayez plus tard.' : e.auth ? 'Reconnectez votre compte Google puis réessayez.' : 'Partage impossible : ' + e.message);
      }
    } });
    modal({ title: '👤 Partager la note', body, buttons: btns });
  }
  async function addSharedNotes() {
    if (!G.signedIn()) { toast('Connectez d\'abord votre compte Google.'); return; }
    if (!G.pickerAvailable()) { toast('Cette fonction sera prête une fois la connexion Google complètement configurée.'); return; }
    try {
      const files = await G.pickShared((list) => new Promise((res) => {
        if (!list.length) { toast('Aucune note n\'est partagée avec vous pour l\'instant.'); res([]); return; }
        const body = h('div', {}, list.map((f) => h('button', { class: 'menu-item', 'data-id': f.id, onclick: () => { m.close(); res([f]); } }, '📝 ' + f.name)));
        const m = modal({ title: 'Notes partagées avec moi', body, buttons: [{ label: 'Annuler', onclick: (mm) => { mm.close(); res([]); } }] });
      }));
      if (!files || !files.length) return;
      const added = await Sync.addShared(files);
      toast(added ? (added > 1 ? `${added} notes partagées ajoutées.` : 'Note partagée ajoutée.') : 'Cette note est déjà dans vos notes.');
      S.view = 'shared'; render();
    } catch (e) { toast(e.net ? 'Pas de connexion Internet.' : 'Impossible : ' + e.message); }
  }

  // ---------- Photos, vocal, visionneuse ----------
  function pickImages(capture) {
    return new Promise((res) => {
      const inp = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } });
      if (capture) inp.setAttribute('capture', 'environment');
      inp.addEventListener('change', () => { res(Array.from(inp.files || [])); inp.remove(); });
      document.body.append(inp); inp.click();
    });
  }
  async function addImages(n, files, extra) {
    const out = [];
    for (const f of files) {
      if (!f.type.startsWith('image/') && f.type) continue;
      const b = await U.compressImage(f);
      out.push(await addAttachment(n, b, 'image', Object.assign({ name: f.name || 'photo' }, extra || {})));
    }
    return out;
  }
  function recordAudio() {
    return new Promise(async (resolve) => {
      if (!navigator.mediaDevices || !window.MediaRecorder) { toast('L\'enregistrement n\'est pas possible sur cet appareil.'); resolve(null); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Micro non autorisé : autorisez le micro pour MesNotes dans le navigateur.'); resolve(null); return; }
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks = []; let start = 0; let timer = null; let result = null;
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const time = h('div', { class: 'time' }, '0:00');
      const btn = h('button', { class: 'rec-btn', title: 'Démarrer / arrêter l\'enregistrement' }, '🎤');
      const status = h('p', { class: 'hint' }, 'Appuyez sur le micro pour commencer.');
      const m = modal({ title: '🎤 Enregistrement vocal', body: h('div', { class: 'rec' }, btn, time, status), onClose: () => {
        clearInterval(timer); if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach((t) => t.stop()); resolve(result);
      }, buttons: [{ label: 'Annuler' }] });
      btn.addEventListener('click', () => {
        if (rec.state === 'inactive') {
          rec.start(250); start = Date.now(); btn.classList.add('on'); btn.textContent = '⏹'; status.textContent = 'Enregistrement… appuyez sur ⏹ pour terminer.';
          timer = setInterval(() => { time.textContent = U.fmtDuration((Date.now() - start) / 1000); }, 250);
        } else {
          rec.onstop = () => {
            const mime = (rec.mimeType || type || 'audio/webm').split(';')[0];
            result = { blob: new Blob(chunks, { type: mime }), duration: (Date.now() - start) / 1000 };
            m.close();
          };
          rec.stop();
        }
      });
    });
  }
  async function viewer(n, att, after) {
    const img = h('img', { alt: att.name || 'Image' }); fillImg(img, att);
    const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const ov = h('div', { class: 'viewer' },
      h('div', { class: 'v-bar' },
        h('button', { class: 'icon-btn', title: 'Fermer', onclick: close }, '←'), h('span', { class: 'grow' }),
        h('button', { class: 'icon-btn', title: 'Dessiner sur l\'image', onclick: async () => {
          const b = (await DB.getBlob(att.id)) || (await Sync.fetchBlob(att)); if (!b) return;
          const out = await Draw.open(b); if (!out) return;
          close(); const fresh = await DB.getNote(n.id) || n;
          const i = fresh.attachments.findIndex((a) => a.id === att.id);
          await removeAttachment(fresh, att);
          const na = await addAttachment(fresh, out, att.kind === 'drawing' ? 'drawing' : 'image', { name: att.name, ref: att.ref });
          fresh.attachments.splice(i, 0, fresh.attachments.pop());
          await saveNote(fresh); after && after(fresh, na);
        } }, '✏️'),
        h('button', { class: 'icon-btn', title: 'Télécharger', onclick: async () => {
          const u = await blobUrl(att); if (!u) return;
          const a = h('a', { href: u, download: (att.name || 'image').replace(/\.[^.]+$/, '') + (att.mime === 'image/png' ? '.png' : '.jpg') }); a.click();
        } }, '⬇'),
        h('button', { class: 'icon-btn', title: 'Supprimer', onclick: async () => {
          if (!await confirmBox('Supprimer cette image de la note ?', 'Supprimer', true)) return;
          close(); const fresh = await DB.getNote(n.id) || n; await removeAttachment(fresh, att); await saveNote(fresh); after && after(fresh);
        } }, '🗑')),
      h('div', { class: 'v-img', onclick: (e) => { if (e.target.classList.contains('v-img')) close(); } }, img));
    document.body.append(ov); document.addEventListener('keydown', key, true);
  }

  // ---------- Liste des notes ----------
  function visibleNotes() {
    const q = S.query.trim().toLowerCase();
    let list = S.notes.filter((n) => !n.deletedForever);
    const v = S.view;
    if (q) list = list.filter((n) => !n.trashed && U.noteText(n).includes(q));
    else if (v === 'trash') list = list.filter((n) => n.trashed);
    else if (v === 'archive') list = list.filter((n) => n.archived && !n.trashed);
    else if (v === 'reminders') list = list.filter((n) => !n.trashed && Object.keys(n.reminders || {}).length);
    else if (v === 'shopping') list = list.filter((n) => !n.trashed && n.type === 'shopping');
    else if (v === 'maintenance') list = list.filter((n) => !n.trashed && n.type === 'maintenance');
    else if (v === 'recipes') list = list.filter((n) => !n.trashed && n.type === 'recipe');
    else if (v === 'shared') list = list.filter((n) => !n.trashed && n.sharedFileId);
    else if (v.startsWith('label:')) list = list.filter((n) => !n.trashed && (n.labels || []).includes(v.slice(6)));
    else list = list.filter((n) => !n.trashed && !n.archived);
    if (v === 'reminders' && !q) {
      const next = (n) => Math.min(...Object.values(n.reminders).filter(Boolean).map((r) => r.at));
      return list.sort((a, b) => next(a) - next(b));
    }
    if (v === 'recipes' && !q) return list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'fr'));
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  function cardEl(n) {
    const colored = n.color && n.color !== 'default';
    const card = h('div', { class: 'card' + (colored ? ' colored' : ''), style: { background: cardBg(n.color) }, 'data-id': n.id, tabindex: '0' });
    const imgs = (n.attachments || []).filter((a) => a.kind === 'image' || a.kind === 'drawing').slice(0, n.type === 'maintenance' ? 0 : 3);
    if (imgs.length) card.append(h('div', { class: 'imgs' + (imgs.length === 1 ? ' single' : '') }, imgs.map((a) => fillImg(h('img', { alt: '', loading: 'lazy' }), a))));
    const body = h('div', { class: 'c-body' });
    const typeLabel = { shopping: '🛒 Liste de courses', maintenance: '🔧 Suivi d\'entretien', recipe: '🍳 Recette' }[n.type];
    if (typeLabel && n.type !== 'maintenance') body.append(h('div', { class: 'c-type' }, typeLabel));
    if (n.type === 'maintenance') body.append(h('div', { class: 'c-type' }, T.catOf(n.maint && n.maint.category).ico + ' ' + T.catOf(n.maint && n.maint.category).name));
    if (n.title) body.append(h('div', { class: 'c-title' }, n.title));
    if (n.type === 'text' && n.text) body.append(h('div', { class: 'c-text' }, n.text.length > 1200 ? n.text.slice(0, 1200) + '…' : n.text));
    if (n.type === 'list' || n.type === 'shopping') body.append(cardItems(n));
    if (n.type === 'maintenance') body.append(maintSummary(n));
    if (n.type === 'recipe') body.append(recipeSummary(n));
    const audios = (n.attachments || []).filter((a) => a.kind === 'audio');
    if (audios.length) body.append(h('div', { class: 'c-audio' }, '🎤 ', audios.length > 1 ? audios.length + ' enregistrements' : 'Enregistrement ' + (audios[0].duration ? U.fmtDuration(audios[0].duration) : '')));
    card.append(body);
    const chips = h('div', { class: 'chips' });
    chips.append(...reminderChips(n, { mainOnly: n.type === 'maintenance' }));
    for (const l of n.labels || []) chips.append(h('span', { class: 'chip' }, l));
    if (n.sharedFileId) chips.append(h('span', { class: 'chip', title: n.sharedOwnerEmail && G.user && n.sharedOwnerEmail !== G.user.email ? 'Partagée par ' + n.sharedOwnerEmail : 'Note partagée' }, '👥 Partagée'));
    if (n.conflict) chips.append(h('span', { class: 'chip alert', title: 'Modifiée sur deux appareils en même temps : comparez avec l\'autre version puis supprimez celle en trop.' }, '⚠ Autre version'));
    if (chips.children.length) card.append(chips);
    if (!n.trashed) {
      card.append(h('button', { class: 'pin' + (n.pinned ? ' on' : ''), title: n.pinned ? 'Retirer l\'épingle' : 'Épingler en haut', onclick: (e) => { e.stopPropagation(); pin(n, !n.pinned); } }, n.pinned ? '📌' : '📍'));
      const tools = h('div', { class: 'c-tools' },
        h('button', { title: 'Rappel', onclick: (e) => { e.stopPropagation(); reminderDialog(n); } }, '🔔'),
        h('button', { title: 'Partager', onclick: (e) => { e.stopPropagation(); shareDialog(n); } }, '👤'),
        h('button', { title: 'Couleur', onclick: (e) => { e.stopPropagation(); colorPicker(e.currentTarget, n); } }, '🎨'),
        h('button', { title: n.archived ? 'Désarchiver' : 'Archiver', onclick: (e) => { e.stopPropagation(); archive(n, !n.archived); } }, n.archived ? '📤' : '📦'),
        h('button', { title: 'Plus d\'actions', onclick: (e) => { e.stopPropagation(); cardMenu(n, e.currentTarget); } }, '⋮'));
      card.append(tools);
    } else {
      card.append(h('div', { class: 'c-tools', style: { opacity: 1 } },
        h('button', { title: 'Restaurer', onclick: (e) => { e.stopPropagation(); restore(n); } }, '♻️'),
        h('button', { title: 'Supprimer définitivement', onclick: async (e) => { e.stopPropagation(); if (await confirmBox('Supprimer définitivement cette note ? Elle ne pourra pas être récupérée.', 'Supprimer', true)) deleteForever(n); } }, '🗑')));
    }
    card.addEventListener('click', (e) => { if (e.target.closest('button,input,a')) return; if (n.trashed) { toast('Restaurez la note pour la modifier.', 'Restaurer', () => restore(n)); return; } Editor.open(n); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) Editor.open(n); });
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); cardMenu(n, { x: e.clientX, y: e.clientY }); });
    let lp = null;
    card.addEventListener('touchstart', (e) => { const t = e.touches[0]; lp = setTimeout(() => { lp = 'done'; cardMenu(n, { x: t.clientX, y: t.clientY }); }, 550); }, { passive: true });
    const cancelLp = () => { if (lp && lp !== 'done') clearTimeout(lp); };
    card.addEventListener('touchmove', cancelLp, { passive: true });
    card.addEventListener('touchend', (e) => { if (lp === 'done') e.preventDefault(); cancelLp(); lp = null; });
    return card;
  }
  function cardItems(n) {
    const wrap = h('div');
    const items = n.items || [];
    const unchecked = items.filter((i) => !i.checked && i.text.trim());
    const checked = items.filter((i) => i.checked && i.text.trim());
    const max = 10;
    const li = (it) => {
      const cb = h('input', { type: 'checkbox', checked: it.checked, title: it.checked ? 'Décocher' : 'Cocher', disabled: n.trashed });
      cb.addEventListener('click', (e) => e.stopPropagation());
      cb.addEventListener('change', async () => { it.checked = cb.checked; if (n.type === 'shopping' && it.checked) Editor.remember(n, it); await saveNote(n); });
      return h('li', { class: it.checked ? 'done' : '' }, cb, h('span', {}, it.text));
    };
    if (n.type === 'shopping') {
      let shown = 0;
      for (const a of T.AISLES) {
        const its = unchecked.filter((i) => (i.aisle || 'autre') === a.id);
        if (!its.length || shown >= max) continue;
        wrap.append(h('div', { class: 'c-aisle' }, a.ico + ' ' + a.name));
        wrap.append(h('ul', { class: 'c-items' }, its.slice(0, max - shown).map(li)));
        shown += its.length;
      }
      const rest = unchecked.length - Math.min(unchecked.length, max);
      if (rest > 0) wrap.append(h('div', { class: 'c-more' }, `… et ${rest} autre${rest > 1 ? 's' : ''}`));
      if (checked.length) wrap.append(h('div', { class: 'c-more' }, `✓ ${checked.length} dans le panier`));
      if (!unchecked.length && !checked.length) wrap.append(h('div', { class: 'c-more' }, 'Liste vide'));
      return wrap;
    }
    wrap.append(h('ul', { class: 'c-items' }, unchecked.slice(0, max).map(li)));
    if (unchecked.length > max) wrap.append(h('div', { class: 'c-more' }, `… et ${unchecked.length - max} autre${unchecked.length - max > 1 ? 's' : ''}`));
    if (checked.length) wrap.append(h('div', { class: 'c-more' }, `+ ${checked.length} élément${checked.length > 1 ? 's' : ''} coché${checked.length > 1 ? 's' : ''}`));
    return wrap;
  }
  function maintSummary(n) {
    const m = n.maint || {};
    const box = h('div', { class: 'c-meta' });
    if (m.brand) box.append(h('div', {}, m.brand + (m.ref ? ' · ' + m.ref : '')));
    if (m.km) box.append(h('div', {}, '🛣 ' + T.fmtKm(m.km)));
    const log = (m.log || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (log[0]) box.append(h('div', {}, `Dernier : ${log[0].op || 'intervention'} (${T.fmtShortDay(log[0].date)})`));
    if (m.due && (m.due.date || m.due.km)) {
      const d = m.due.date ? T.daysUntil(m.due.date) : null;
      const kmLeft = m.due.km && m.km ? m.due.km - m.km : null;
      const alert = (d !== null && d <= 30) || (kmLeft !== null && kmLeft <= 1000);
      box.append(h('div', {}, h('span', { class: 'chip' + (alert ? ' alert' : ''), style: { marginTop: '4px' } },
        '⏭ ' + (m.due.label || 'Prochain entretien') + ' : ' + [m.due.date ? T.fmtShortDay(m.due.date) : '', m.due.km ? T.fmtKm(m.due.km) : ''].filter(Boolean).join(' ou '))));
    }
    if (m.warranty && m.warranty.end) {
      const d = T.daysUntil(m.warranty.end);
      box.append(h('div', {}, h('span', { class: 'chip' + (d < 0 ? ' past' : d <= 31 ? ' alert' : ''), style: { marginTop: '4px' } }, '🛡 Garantie ' + (d < 0 ? 'terminée le ' : 'jusqu\'au ') + T.fmtShortDay(m.warranty.end))));
    }
    const total = (m.log || []).reduce((s, l) => s + (Number(l.cost) || 0), 0);
    if (total) box.append(h('div', {}, '💶 Total : ' + T.fmtEur(total)));
    return box;
  }
  function recipeSummary(n) {
    const r = n.recipe || {};
    const box = h('div', { class: 'c-meta' });
    const parts = [r.category, r.servings ? '🍽 ' + r.servings + ' pers.' : '', r.prep ? '⏱ ' + r.prep : '', r.cook ? '🔥 ' + r.cook : ''].filter(Boolean);
    if (parts.length) box.append(h('div', {}, parts.join(' · ')));
    const ings = (r.ingredients || []).filter((i) => i.text.trim());
    if (ings.length) box.append(h('div', {}, ings.slice(0, 5).map((i) => T.parseIng(i.text).name || i.text).join(', ') + (ings.length > 5 ? '…' : '')));
    return box;
  }
  function cardMenu(n, anchor) {
    if (n.trashed) {
      popMenu(anchor, [{ ico: '♻️', label: 'Restaurer', onclick: () => restore(n) },
        { ico: '🗑', label: 'Supprimer définitivement', danger: true, onclick: async () => { if (await confirmBox('Supprimer définitivement cette note ?', 'Supprimer', true)) deleteForever(n); } }]);
      return;
    }
    const sharedNotMine = n.sharedFileId && G.user && n.sharedOwnerEmail && n.sharedOwnerEmail !== G.user.email;
    popMenu(anchor, [
      { ico: '✏️', label: 'Ouvrir', onclick: () => Editor.open(n) },
      { ico: n.pinned ? '📍' : '📌', label: n.pinned ? 'Retirer l\'épingle' : 'Épingler', onclick: () => pin(n, !n.pinned) },
      { ico: '🔔', label: 'Rappel…', onclick: () => reminderDialog(n) },
      { ico: '🎨', label: 'Couleur…', onclick: () => setTimeout(() => colorPicker(anchor, n), 0) },
      { ico: '🏷', label: 'Étiquettes…', onclick: () => labelPicker(n) },
      { ico: '👤', label: 'Partager…', onclick: () => shareDialog(n) },
      '-',
      { ico: n.archived ? '📤' : '📦', label: n.archived ? 'Désarchiver' : 'Archiver', onclick: () => archive(n, !n.archived) },
      { ico: '⧉', label: 'Faire une copie', onclick: () => copyNote(n) },
      sharedNotMine
        ? { ico: '🚪', label: 'Retirer de mes notes', danger: true, onclick: async () => { if (await confirmBox('Retirer cette note partagée de vos notes ? Elle reste chez la personne qui l\'a partagée.', 'Retirer', true)) deleteForever(n); } }
        : { ico: '🗑', label: 'Supprimer', danger: true, onclick: () => trash(n) },
    ]);
  }

  function columns(list, container) {
    const w = container.clientWidth || innerWidth;
    const mobile = innerWidth <= 760;
    let ncol = S.layout === 'list' && !mobile ? 1 : Math.max(mobile ? 2 : 1, Math.floor((w + 16) / (240 + 16)));
    if (mobile && innerWidth < 340) ncol = 1;
    const box = h('div', { class: 'masonry' });
    const cols = Array.from({ length: ncol }, () => h('div', { class: 'col' }));
    cols.forEach((c) => box.append(c));
    list.forEach((n, i) => cols[i % ncol].append(cardEl(n)));
    return box;
  }

  function renderNotes() {
    const main = $('#notes');
    const list = visibleNotes();
    main.innerHTML = '';
    document.body.classList.toggle('list-mode', S.layout === 'list');
    if (!list.length) {
      const empty = {
        notes: ['📝', 'Vos notes apparaîtront ici'], trash: ['🗑', 'La corbeille est vide'], archive: ['📦', 'Les notes archivées apparaîtront ici'],
        reminders: ['🔔', 'Les notes avec un rappel apparaîtront ici'], shopping: ['🛒', 'Créez une liste de courses avec le bouton ci-dessus'],
        maintenance: ['🔧', 'Créez une fiche par équipement : voiture, chaudière…'], recipes: ['🍳', 'Ajoutez votre première recette'],
        shared: ['👥', 'Les notes partagées apparaîtront ici'],
      }[S.query ? 'search' : S.view] || (S.query ? ['🔍', 'Aucune note ne correspond à la recherche'] : ['🏷', 'Aucune note avec cette étiquette']);
      main.append(h('div', { class: 'empty' }, h('span', { class: 'big' }, empty[0]), empty[1]));
      return;
    }
    const pinned = list.filter((n) => n.pinned && !n.trashed && S.view !== 'archive');
    const others = list.filter((n) => !pinned.includes(n));
    if (pinned.length) {
      main.append(h('div', { class: 'section-title', style: { maxWidth: '1200px', margin: '0 auto 8px' } }, 'Épinglées'));
      main.append(columns(pinned, main));
      if (others.length) main.append(h('div', { class: 'section-title', style: { maxWidth: '1200px', margin: '0 auto 8px' } }, 'Autres'));
    }
    if (others.length) main.append(columns(others, main));
  }

  function renderSidebar() {
    const sb = $('#sidebar');
    sb.innerHTML = '';
    const counts = (pred) => S.notes.filter((n) => !n.deletedForever && !n.trashed && pred(n)).length;
    const item = (view, ico, label, tip, count) => h('button', {
      class: 'side-item' + (S.view === view && !S.query ? ' active' : ''), title: tip || label,
      onclick: () => { S.view = view; S.query = ''; $('#search').value = ''; document.body.classList.remove('side-open'); document.querySelectorAll('.side-scrim').forEach((x) => x.remove()); render(); scrollTo(0, 0); },
    }, h('span', { class: 'side-ico' }, ico), h('span', { class: 'side-label' }, label), count ? h('span', { class: 'side-count' }, count) : null);
    sb.append(
      item('notes', '💡', 'Notes', 'Toutes les notes (hors archives)'),
      item('reminders', '🔔', 'Rappels', 'Notes avec un rappel', counts((n) => Object.keys(n.reminders || {}).length)),
      item('shopping', '🛒', 'Courses', 'Listes de courses', counts((n) => n.type === 'shopping')),
      item('maintenance', '🔧', 'Entretien', 'Suivis d\'entretien et garanties', counts((n) => n.type === 'maintenance')),
      item('recipes', '🍳', 'Recettes', 'Recettes de cuisine', counts((n) => n.type === 'recipe')),
      item('shared', '👥', 'Partagées avec moi', 'Notes partagées avec d\'autres personnes', counts((n) => n.sharedFileId)));
    const labels = allLabels();
    if (labels.length) sb.append(h('div', { class: 'side-title' }, 'Étiquettes'));
    for (const l of labels) sb.append(item('label:' + l, '🏷', l, 'Notes avec l\'étiquette « ' + l + ' »'));
    sb.append(h('button', { class: 'side-item', title: 'Créer, renommer ou supprimer des étiquettes', onclick: editLabels }, h('span', { class: 'side-ico' }, '✏️'), h('span', { class: 'side-label' }, 'Modifier les étiquettes')));
    sb.append(item('archive', '📦', 'Archives', 'Notes archivées'), item('trash', '🗑', 'Corbeille', 'Notes supprimées (gardées 7 jours)'));
    const close = () => { document.body.classList.remove('side-open'); document.querySelectorAll('.side-scrim').forEach((x) => x.remove()); };
    sb.append(h('div', { class: 'menu-sep' }),
      h('button', { class: 'side-item', title: 'Paramètres', onclick: () => { close(); settings(); } }, h('span', { class: 'side-ico' }, '⚙'), h('span', { class: 'side-label' }, 'Paramètres')),
      h('button', { class: 'side-item', title: 'Aide (F1)', onclick: () => { close(); help(); } }, h('span', { class: 'side-ico' }, '❓'), h('span', { class: 'side-label' }, 'Aide')));
  }

  function renderComposer() {
    const c = $('#composer');
    c.innerHTML = '';
    if (['trash', 'archive', 'shared'].includes(S.view) && !S.query) return;
    const type = { shopping: 'shopping', maintenance: 'maintenance', recipes: 'recipe' }[S.view] || 'text';
    const ph = { shopping: 'Nouvelle liste de courses…', maintenance: 'Nouveau suivi d\'entretien…', recipe: 'Nouvelle recette…' }[type] || 'Créer une note…';
    const btn = (ico, tip, fn, cls) => h('button', { class: 'icon-btn ' + (cls || ''), title: tip, onclick: fn }, ico);
    c.append(h('div', { class: 'composer' },
      h('button', { class: 'ph', onclick: () => createNote(type) }, ph),
      btn('☑', 'Nouvelle liste à cocher (L)', () => createNote('list')),
      btn('🛒', 'Nouvelle liste de courses', () => createNote('shopping')),
      btn('🔧', 'Nouveau suivi d\'entretien', () => createNote('maintenance'), 'opt'),
      btn('🍳', 'Nouvelle recette', () => createNote('recipe'), 'opt'),
      btn('✏️', 'Nouvelle note avec dessin', () => createNote('text', { draw: true }), 'opt'),
      btn('🖼', 'Nouvelle note avec photo', () => createNote('text', { image: true }))));
  }

  function renderViewHead() {
    const vh = $('#viewHead');
    vh.innerHTML = '';
    if (S.query) { vh.append(h('div', { class: 'view-head' }, h('h2', {}, `Résultats pour « ${S.query} »`))); return; }
    if (S.view === 'trash') {
      const hasTrash = S.notes.some((n) => n.trashed && !n.deletedForever);
      vh.append(h('div', { class: 'view-head', style: { justifyContent: 'center' } }, h('i', {}, 'Les notes de la corbeille sont supprimées définitivement au bout de 7 jours.'),
        hasTrash ? h('button', { class: 'btn link', onclick: async () => {
          if (!await confirmBox('Vider la corbeille ? Toutes les notes qu\'elle contient seront supprimées définitivement.', 'Vider la corbeille', true)) return;
          for (const n of S.notes.filter((x) => x.trashed && !x.deletedForever)) await deleteForever(n);
          toast('Corbeille vidée.');
        } }, 'Vider la corbeille') : null));
    }
    if (S.view === 'shared') {
      vh.append(h('div', { class: 'view-head', style: { justifyContent: 'center' } },
        h('button', { class: 'btn primary', title: 'Choisir une note qu\'une autre personne a partagée avec vous', onclick: addSharedNotes }, '＋ Ajouter une note partagée'),
        h('span', { class: 'hint' }, 'Pour partager une de vos notes : ouvrez-la puis 👤.')));
    }
  }

  function renderBanner() {
    const b = $('#banner');
    b.innerHTML = '';
    const hide = (k) => h('button', { class: 'icon-btn small', title: 'Masquer', onclick: () => { S.bannerHidden[k] = 1; sessionStorage.setItem('mn-banner-hidden', JSON.stringify(S.bannerHidden)); renderBanner(); } }, '✕');
    if (!G.configured()) {
      if (!S.bannerHidden.cfg) b.append(h('div', { class: 'banner' }, h('span', { class: 'grow' }, 'ℹ️ La synchronisation Google n\'est pas encore mise en place : pour l\'instant, les notes restent sur cet appareil.'), hide('cfg')));
    } else if (!G.signedIn()) {
      if (!S.bannerHidden.sign) b.append(h('div', { class: 'banner' }, h('span', { class: 'grow' }, '☁️ Connectez votre compte Google pour retrouver vos notes sur tous vos appareils.'),
        h('button', { class: 'btn primary', onclick: signIn }, 'Se connecter'), hide('sign')));
    } else if (Sync.state === 'auth') {
      b.append(h('div', { class: 'banner warn' }, h('span', { class: 'grow' }, '🔑 La connexion Google doit être renouvelée pour continuer la synchronisation.'), h('button', { class: 'btn primary', onclick: renew }, 'Reconnecter')));
    }
    if (S.update) b.append(h('div', { class: 'banner' }, h('span', { class: 'grow' }, '✨ Une nouvelle version de MesNotes est disponible.'), h('button', { class: 'btn primary', onclick: () => { S.update.postMessage('skipWaiting'); } }, 'Mettre à jour')));
  }

  function renderTop() {
    const sb = $('#syncBtn');
    const st = !G.configured() ? 'nocfg' : !G.signedIn() ? 'off' : Sync.state;
    const pending = S.notes.filter((n) => n.dirty).length;
    const map = {
      nocfg: ['☁️', 'Synchronisation pas encore mise en place'], off: ['☁️', 'Pas de compte Google connecté : cliquez pour vous connecter'],
      ok: ['☁️', 'Synchronisé' + (Sync.lastSync ? ' (' + U.fmtDate(Sync.lastSync) + ')' : '')], idle: ['☁️', 'Synchronisation'],
      syncing: ['🔄', 'Synchronisation en cours…'], offline: ['📴', 'Hors ligne' + (pending ? ` : ${pending} modification(s) en attente` : '') + '. Tout partira au retour d\'Internet.'],
      error: ['⚠️', 'Problème de synchronisation : ' + (Sync.error && Sync.error.message || '') + '. Cliquez pour réessayer.'],
      auth: ['🔑', 'Connexion Google à renouveler : cliquez ici'],
    }[st] || ['☁️', ''];
    sb.innerHTML = ''; sb.append(h('span', {}, map[0]));
    sb.title = map[1]; sb.classList.toggle('spin', st === 'syncing');
    sb.style.opacity = st === 'nocfg' || st === 'off' ? '.45' : '1';
    sb.dataset.state = st;
    const ab = $('#accountBtn');
    ab.innerHTML = '';
    if (G.user) {
      if (G.user.photo) ab.append(h('img', { src: G.user.photo, alt: '', referrerpolicy: 'no-referrer' })); else ab.textContent = (G.user.name || G.user.email)[0].toUpperCase();
      ab.title = 'Compte Google : ' + G.user.email;
    } else { ab.textContent = '👤'; ab.title = 'Se connecter avec Google'; }
    $('#layoutBtn').textContent = S.layout === 'grid' ? '☰' : '▦';
    $('#layoutBtn').title = S.layout === 'grid' ? 'Afficher en liste' : 'Afficher en grille';
  }

  function render() {
    renderTop(); renderBanner(); renderSidebar(); renderComposer(); renderViewHead(); renderNotes();
    Editor.refreshFromStore && Editor.refreshFromStore();
  }

  async function reload() {
    S.notes = await DB.allNotes();
    S.labels = await DB.getMeta('labels', { list: [], deleted: [] });
    render();
    for (const m of Sync.takeToasts()) toast(m, null, null, 8000);
  }

  // ---------- Compte ----------
  async function signIn() {
    if (!G.configured()) { settings(); return; }
    try { await G.signIn(); toast('Compte Google connecté : ' + G.user.email); Sync.run(); } catch (e) { toast(e.message || 'Connexion impossible'); }
    render();
  }
  async function renew() {
    try { await G.requestToken(true); Sync.run(); } catch (e) { toast(e.message || 'Connexion impossible'); }
    render();
  }
  function accountMenu(anchor) {
    if (!G.configured()) { settings(); return; }
    if (!G.signedIn()) { signIn(); return; }
    popMenu(anchor, [
      { el: h('div', { style: { padding: '8px 16px 10px' } }, h('b', {}, G.user.name), h('div', { class: 'hint' }, G.user.email)) },
      '-',
      { ico: '🔄', label: 'Synchroniser maintenant', onclick: () => { if (Sync.state === 'auth') renew(); else Sync.run(); } },
      { ico: '🚪', label: 'Se déconnecter', onclick: async () => {
        if (!await confirmBox('Se déconnecter du compte Google ? Les notes restent dans votre Google Drive. Sur cet appareil, elles sont effacées (elles reviendront à la prochaine connexion).', 'Se déconnecter', true)) return;
        const pending = (await DB.allNotes()).filter((n) => n.dirty).length;
        if (pending && !await confirmBox(`${pending} modification(s) n'ont pas encore été envoyées et seront perdues. Continuer ?`, 'Continuer', true)) return;
        G.signOut(); await DB.clearAll(); urlCache.clear(); toast('Déconnecté.'); reload();
      } },
    ]);
  }

  // ---------- Paramètres ----------
  function settings() {
    const seg = (opts, cur, fn) => { const s = h('div', { class: 'seg' }); for (const [v, l] of opts) s.append(h('button', { class: v === cur ? 'on' : '', onclick: () => { fn(v); s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.textContent === l)); } }, l)); return s; };
    const acc = h('div', { class: 'settings-sec' }, h('h4', {}, '☁️ Compte Google et synchronisation'));
    if (!G.configured()) acc.append(h('p', { class: 'hint' }, 'La connexion Google n\'est pas encore mise en place pour cette installation (voir le fichier LISEZMOI). En attendant, les notes sont gardées sur cet appareil uniquement.'));
    else if (!G.signedIn()) acc.append(h('p', {}, 'Aucun compte connecté.'), h('button', { class: 'btn primary', onclick: () => { m.close(); signIn(); } }, 'Se connecter avec Google'));
    else acc.append(h('p', {}, 'Connecté : ', h('b', {}, G.user.email)), h('p', { class: 'hint' }, 'Dernière synchronisation : ' + (Sync.lastSync ? U.fmtDate(Sync.lastSync) : 'jamais')),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { Sync.state === 'auth' ? renew() : Sync.run(); toast('Synchronisation lancée.'); } }, '🔄 Synchroniser maintenant'),
        h('button', { class: 'btn', onclick: (e) => { m.close(); accountMenu($('#accountBtn')); } }, 'Se déconnecter…')));
    const look = h('div', { class: 'settings-sec' }, h('h4', {}, '🎨 Apparence'),
      h('div', { class: 'row' }, h('span', { class: 'lbl', style: { width: '90px' } }, 'Thème'), seg([['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']], S.theme, (v) => { S.theme = v; localStorage.setItem('mn-theme', v); applyTheme(); render(); })),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'lbl', style: { width: '90px' } }, 'Affichage'), seg([['grid', 'Grille'], ['list', 'Liste']], S.layout, (v) => { S.layout = v; localStorage.setItem('mn-layout', v); render(); })));
    const cb = h('input', { type: 'checkbox', checked: S.checkedBottom });
    cb.addEventListener('change', () => { S.checkedBottom = cb.checked; localStorage.setItem('mn-checked-bottom', cb.checked ? '1' : '0'); });
    const lists = h('div', { class: 'settings-sec' }, h('h4', {}, '☑ Listes'), h('label', { class: 'check' }, cb, 'Déplacer les éléments cochés en bas de la liste'));
    const data = h('div', { class: 'settings-sec' }, h('h4', {}, '📥 Importer et sauvegarder'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', title: 'Récupérer vos notes Google Keep', onclick: () => { m.close(); importKeep(); } }, '📥 Importer mes notes Keep'),
        h('button', { class: 'btn', title: 'Télécharger un fichier contenant toutes vos notes et photos', onclick: downloadBackup }, '💾 Télécharger une sauvegarde'),
        h('button', { class: 'btn', title: 'Remettre les notes d\'un fichier de sauvegarde', onclick: () => { m.close(); importKeep(true); } }, '♻️ Restaurer une sauvegarde')));
    const inst = h('div', { class: 'settings-sec' }, h('h4', {}, '📲 Installer MesNotes sur cet appareil'));
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (standalone) inst.append(h('p', { class: 'hint' }, '✅ MesNotes est installée sur cet appareil.'));
    else if (S.installPrompt) inst.append(h('button', { class: 'btn primary', onclick: async () => { S.installPrompt.prompt(); await S.installPrompt.userChoice; S.installPrompt = null; m.close(); } }, 'Installer MesNotes'));
    else if (/iphone|ipad/i.test(navigator.userAgent)) inst.append(h('p', {}, 'Dans Safari : touchez le bouton Partager ⬆ en bas, puis « Sur l\'écran d\'accueil ».'));
    else inst.append(h('p', { class: 'hint' }, 'Dans Chrome ou Edge : menu ⋮ puis « Installer MesNotes » (ou « Ajouter à l\'écran d\'accueil » sur le téléphone).'));
    const about = h('div', { class: 'settings-sec' }, h('p', { class: 'hint' }, `MesNotes version ${VERSION}`));
    const m = modal({ title: '⚙ Paramètres', wide: true, body: h('div', {}, acc, look, lists, data, inst, about), buttons: [{ label: 'Fermer', cls: 'primary' }] });
  }
  async function downloadBackup() {
    toast('Préparation de la sauvegarde…');
    const b = await Importer.backup();
    const a = h('a', { href: URL.createObjectURL(b), download: `MesNotes-sauvegarde-${T.today()}.json` });
    document.body.append(a); a.click(); a.remove();
    toast('Sauvegarde téléchargée (dossier Téléchargements).');
  }
  function importKeep(backup) {
    const file = h('input', { type: 'file', accept: backup ? '.json,application/json' : '.zip,.json,application/zip,application/json,image/*,audio/*', multiple: !backup, style: { display: 'none' } });
    const bar = h('div', { class: 'progress' }, h('div'));
    const status = h('p', { class: 'hint' });
    const body = backup ? h('div', {}, h('p', {}, 'Choisissez le fichier « MesNotes-sauvegarde-….json ». Les notes déjà présentes ne sont pas dupliquées.'), bar, status, file)
      : h('div', {},
        h('p', {}, 'Pour récupérer vos notes Google Keep :'),
        h('ol', { class: 'steps' },
          h('li', {}, 'Ouvrez ', h('a', { href: 'https://takeout.google.com/', target: '_blank', rel: 'noopener' }, 'takeout.google.com'), ' (connecté à votre compte Google).'),
          h('li', {}, 'Cliquez sur « Tout désélectionner », puis cochez seulement « Keep ».'),
          h('li', {}, 'En bas, « Étape suivante », puis « Créer une exportation » (format .zip).'),
          h('li', {}, 'Quelques minutes plus tard, Google vous envoie un e-mail : téléchargez le fichier .zip.'),
          h('li', {}, 'Revenez ici et cliquez sur « Choisir le fichier .zip ».')),
        h('p', { class: 'hint' }, 'Textes, listes, couleurs, étiquettes, épingles, archives et photos sont repris. Vous pouvez importer plusieurs fois : les notes déjà importées ne sont pas dupliquées.'),
        bar, status, file);
    const m = modal({ title: backup ? '♻️ Restaurer une sauvegarde' : '📥 Importer mes notes Google Keep', body,
      buttons: [{ label: 'Fermer' }, { label: backup ? 'Choisir le fichier' : 'Choisir le fichier .zip', cls: 'primary', onclick: () => file.click() }] });
    file.addEventListener('change', async () => {
      const files = Array.from(file.files || []);
      if (!files.length) return;
      status.textContent = 'Lecture du fichier…';
      try {
        const res = await Importer.parse(files, (i, n) => { bar.firstChild.style.width = Math.round(i / n * 100) + '%'; status.textContent = `Lecture des notes : ${i} / ${n}`; });
        if (!res.notes.length) { status.textContent = res.kind ? 'Aucune note à importer dans ce fichier.' : 'Ce fichier ne contient pas de notes Keep ni de sauvegarde MesNotes. Vérifiez que vous avez choisi le bon fichier .zip.'; return; }
        const existing = await DB.allNotes();
        const keys = new Set(existing.map((n) => n.importKey).filter(Boolean));
        const ids = new Set(existing.map((n) => n.id));
        let added = 0; let skipped = 0;
        const toPut = [];
        for (const n of res.notes) {
          if ((n.importKey && keys.has(n.importKey)) || ids.has(n.id)) { skipped++; continue; }
          if (!n.importKey && res.kind === 'backup') n.importKey = 'backup:' + n.id;
          for (const a of n.attachments || []) { const b = res.blobs.get(a.id); if (b) await DB.putBlob(a.id, b); }
          n.dirty = true; n.remoteId = null; n.remoteVersion = null; n.sharedFileId = null;
          toPut.push(n); added++;
        }
        if (toPut.length) await DB.putNotes(toPut);
        if (res.labels.length) await saveLabels([...S.labels.list, ...res.labels]);
        bar.firstChild.style.width = '100%';
        status.textContent = `✅ ${added} note${added > 1 ? 's' : ''} importée${added > 1 ? 's' : ''}` + (skipped ? ` (${skipped} déjà présente${skipped > 1 ? 's' : ''}, ignorée${skipped > 1 ? 's' : ''})` : '') + '.';
        Sync.schedule(500);
      } catch (e) { console.error(e); status.textContent = '❌ Import impossible : ' + e.message; }
    });
  }

  function help() { modal({ title: '❓ Aide de MesNotes', wide: true, body: h('div', { html: Help.html }), buttons: [{ label: 'Fermer', cls: 'primary' }] }); }

  // ---------- Démarrage ----------
  async function purgeTrash() {
    const limit = Date.now() - 7 * 86400000;
    for (const n of await DB.allNotes()) if (n.trashed && n.trashedAt && n.trashedAt < limit && !n.deletedForever) await deleteForever(n);
  }

  function bind() {
    $('#menuBtn').addEventListener('click', () => {
      if (innerWidth <= 760) {
        const open = !document.body.classList.contains('side-open');
        document.body.classList.toggle('side-open', open);
        if (open) { const s = h('div', { class: 'side-scrim', onclick: () => { document.body.classList.remove('side-open'); s.remove(); } }); document.body.append(s); }
        else document.querySelectorAll('.side-scrim').forEach((x) => x.remove());
      } else { document.body.classList.toggle('side-collapsed'); localStorage.setItem('mn-side', document.body.classList.contains('side-collapsed') ? '0' : '1'); }
    });
    if (localStorage.getItem('mn-side') === '0') document.body.classList.add('side-collapsed');
    const search = $('#search');
    const doSearch = U.debounce(() => { S.query = search.value; renderViewHead(); renderNotes(); renderSidebar(); }, 150);
    search.addEventListener('input', doSearch);
    $('#searchClear').addEventListener('click', () => { search.value = ''; S.query = ''; render(); });
    $('#syncBtn').addEventListener('click', () => {
      const st = $('#syncBtn').dataset.state;
      if (st === 'nocfg') settings(); else if (st === 'off') signIn(); else if (st === 'auth') renew(); else { Sync.run(); toast('Synchronisation lancée.'); }
    });
    $('#layoutBtn').addEventListener('click', () => { S.layout = S.layout === 'grid' ? 'list' : 'grid'; localStorage.setItem('mn-layout', S.layout); render(); });
    $('#helpBtn').addEventListener('click', help);
    $('#settingsBtn').addEventListener('click', settings);
    $('#accountBtn').addEventListener('click', (e) => accountMenu(e.currentTarget));
    $('#fab').addEventListener('click', (e) => {
      popMenu({ x: innerWidth - 230, y: innerHeight - 330 }, [
        { ico: '📝', label: 'Note', onclick: () => createNote('text') },
        { ico: '☑', label: 'Liste à cocher', onclick: () => createNote('list') },
        { ico: '🛒', label: 'Liste de courses', onclick: () => createNote('shopping') },
        { ico: '🔧', label: 'Suivi d\'entretien', onclick: () => createNote('maintenance') },
        { ico: '🍳', label: 'Recette', onclick: () => createNote('recipe') },
        { ico: '✏️', label: 'Dessin', onclick: () => createNote('text', { draw: true }) },
        { ico: '📷', label: 'Photo', onclick: () => createNote('text', { image: true }) },
        { ico: '🎤', label: 'Enregistrement vocal', onclick: () => createNote('text', { audio: true }) },
      ]);
    });
    document.addEventListener('keydown', (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
      if (e.key === 'F1') { e.preventDefault(); help(); return; }
      if (e.key === 'Escape') {
        if (closeMenu()) return;
        if (closeTopModal()) return;
        if (Editor.isOpen()) { Editor.close(); return; }
        if (typing && document.activeElement === search) { search.value = ''; S.query = ''; search.blur(); render(); }
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || modalStack.length || Editor.isOpen()) return;
      if (e.key === '/') { e.preventDefault(); search.focus(); }
      else if (e.key.toLowerCase() === 'c') { e.preventDefault(); createNote('text'); }
      else if (e.key.toLowerCase() === 'l') { e.preventDefault(); createNote('list'); }
    });
    let lastW = innerWidth;
    addEventListener('resize', U.debounce(() => { if (Math.abs(innerWidth - lastW) > 30) { lastW = innerWidth; renderNotes(); } }, 150));
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installPrompt = e; });
    addEventListener('hashchange', openFromHash);
    // Renouvelle la connexion Google au premier clic quand elle a expiré
    let lastRenew = 0;
    document.addEventListener('pointerdown', (e) => {
      if (!G.configured() || !G.signedIn() || G.hasValidToken() || (window.MESNOTES_CONFIG || {}).MOCK) return;
      if (Date.now() - lastRenew < 60000 || e.target.closest('#syncBtn,.banner')) return;
      lastRenew = Date.now();
      G.requestToken(true).then(() => Sync.run()).catch(() => render());
    }, true);
  }

  async function openFromHash() {
    const m = /#note=([^&]+)/.exec(location.hash);
    if (!m) return;
    const n = await DB.getNote(decodeURIComponent(m[1]));
    history.replaceState(null, '', location.pathname + location.search);
    if (n) Editor.open(n); else toast('Note introuvable (peut-être pas encore synchronisée).');
  }

  async function handleLaunchParams() {
    const p = new URLSearchParams(location.search);
    if (![...p.keys()].length) return;
    const title = p.get('share_title'); const text = p.get('share_text'); const url = p.get('share_url'); const nouvelle = p.get('nouvelle');
    history.replaceState(null, '', location.pathname + location.hash);
    if (title || text || url) {
      const n = U.newNote('text'); n.title = title || ''; n.text = [text, url && !(text || '').includes(url) ? url : ''].filter(Boolean).join('\n');
      await saveNote(n); toast('Note créée à partir du partage.'); Editor.open(n);
    } else if (nouvelle) createNote(nouvelle === 'liste' ? 'list' : 'text');
  }

  async function start() {
    applyTheme();
    await DB.open();
    await Sync.init();
    bind();
    DB.onChange(U.debounce(reload, 60));
    Sync.onChange(() => { renderTop(); renderBanner(); for (const m of Sync.takeToasts()) toast(m, null, null, 8000); });
    G.onChange(() => { renderTop(); renderBanner(); });
    await reload();
    await purgeTrash();
    if ('serviceWorker' in navigator && location.protocol !== 'file:' && !(window.MESNOTES_CONFIG || {}).NO_SW) {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        const watch = (w) => { if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { S.update = w; renderBanner(); } }); };
        if (reg.waiting && navigator.serviceWorker.controller) { S.update = reg.waiting; renderBanner(); }
        reg.addEventListener('updatefound', () => watch(reg.installing));
      }).catch(() => {});
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (S.update && !refreshing) { refreshing = true; location.reload(); } });
      navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'openNote' && e.data.noteId) DB.getNote(e.data.noteId).then((n) => n && Editor.open(n)); });
    }
    setInterval(checkReminders, 30000);
    setInterval(purgeTrash, 3600000);
    await handleLaunchParams();
    await openFromHash();
    Sync.run();
  }

  return {
    S, start, render, reload, saveNote, setReminder, addAttachment, removeAttachment, blobUrl, fillImg, trash, restore, deleteForever, archive, pin, copyNote,
    toast, modal, confirmBox, popMenu, closeMenu, colorPicker, paletteEl, labelPicker, reminderDialog, reminderChips, shareDialog, pickImages, addImages,
    recordAudio, viewer, cardBg, newNoteOfType, createNote, allLabels, help, settings,
  };
})();

document.addEventListener('DOMContentLoaded', () => App.start());

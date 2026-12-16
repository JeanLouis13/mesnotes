// Fenêtre d'édition d'une note (texte, liste, courses, entretien, recette).
const Editor = (() => {
  const { h, $ } = U;
  let cur = null; // { note, isNew, saved, bd, el, scroll, tab, servings, doneIng, doneSteps, showDone, logForm }

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isOpen = () => !!cur;

  async function open(n, opts = {}) {
    if (cur) await close();
    const fresh = opts.isNew ? null : await DB.getNote(n.id);
    cur = { note: clone(fresh || n), isNew: !!opts.isNew, saved: !opts.isNew, tab: null, servings: null, doneIng: new Set(), doneSteps: new Set(), showDone: false, logForm: null };
    const bd = h('div', { class: 'backdrop editor-bd' });
    const el = h('div', { class: 'editor' + (['maintenance', 'recipe'].includes(cur.note.type) ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Note' });
    bd.append(el);
    bd.addEventListener('mousedown', (e) => { if (e.target === bd) close(); });
    document.body.append(bd);
    cur.bd = bd; cur.el = el;
    build();
    if (opts.isNew && !('ontouchstart' in window)) {
      const first = cur.note.type === 'text' || cur.note.type === 'maintenance' || cur.note.type === 'recipe' ? $('[data-k=title]', el) : $('[data-k=add]', el);
      first && first.focus();
    }
    if (opts.draw) await addDrawing();
    if (opts.image) await addImages();
    if (opts.audio) await addAudio();
  }

  // ---------- Enregistrement ----------
  const persist = U.debounce(async () => { await saveNow(); }, 400);
  async function saveNow() {
    if (!cur) return;
    const n = cur.note;
    if (cur.isNew && !cur.saved && U.isEmpty(n)) return;
    cur.saved = true;
    await App.saveNote(n);
  }
  function changed() { if (cur) { cur.note.updatedAt = Date.now(); persist(); updateMeta(); } }

  async function close() {
    if (!cur) return;
    const c = cur;
    persist.cancel();
    if (c.isNew && U.isEmpty(c.note)) {
      if (c.saved) await DB.delNote(c.note.id);
      for (const a of c.note.attachments || []) await DB.delBlob(a.id);
    } else await saveNow();
    c.bd.remove();
    cur = null;
  }

  function refreshFromStore() {
    if (!cur) return;
    const store = App.S.notes.find((x) => x.id === cur.note.id);
    if (!store) {
      if (cur.saved && !cur.isNew) { cur.bd.remove(); cur = null; App.toast('Cette note a été supprimée sur un autre appareil.'); }
      return;
    }
    if (store.deletedForever) { cur.bd.remove(); cur = null; return; }
    if (store.updatedAt > cur.note.updatedAt && U.contentKey(store) !== U.contentKey(cur.note)) {
      cur.note = clone(store);
      build();
    }
  }

  // ---------- Construction ----------
  function build() {
    const c = cur; const n = c.note; const el = c.el;
    const act = document.activeElement;
    const focusKey = act && el.contains(act) ? act.dataset.k : null;
    const caret = act && 'selectionStart' in act ? act.selectionStart : null;
    const scrollTop = el.querySelector('.ed-scroll') ? el.querySelector('.ed-scroll').scrollTop : 0;
    el.innerHTML = '';
    el.style.background = App.cardBg(n.color);
    const scroll = h('div', { class: 'ed-scroll' });
    if (n.type !== 'maintenance') scroll.append(gallery());
    const title = h('input', { class: 'ed-title', 'data-k': 'title', placeholder: n.type === 'maintenance' ? 'Nom de l\'équipement (ex. : Clio, chaudière…)' : n.type === 'recipe' ? 'Nom de la recette' : 'Titre', value: n.title || '', 'aria-label': 'Titre' });
    title.addEventListener('input', () => { n.title = title.value; if (n.type === 'maintenance') T.maintReminders(n, App.setReminder); changed(); });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); const nx = $('[data-k=text],[data-k=add],[data-k^=item]', el); nx && nx.focus(); }
    });
    const pinBtn = h('button', { class: 'icon-btn', title: n.pinned ? 'Retirer l\'épingle' : 'Épingler en haut', onclick: () => { n.pinned = !n.pinned; if (n.pinned) n.archived = false; changed(); build(); } }, n.pinned ? '📌' : '📍');
    scroll.append(h('div', { class: 'ed-head' }, title, pinBtn));
    if (n.type === 'text') scroll.append(textBody());
    else if (n.type === 'list') scroll.append(listBody());
    else if (n.type === 'shopping') scroll.append(shopBody());
    else if (n.type === 'maintenance') scroll.append(maintBody());
    else if (n.type === 'recipe') scroll.append(recipeBody());
    scroll.append(audioList());
    scroll.append(chips());
    scroll.append(h('div', { class: 'ed-meta' }));
    el.append(scroll, toolbar());
    updateMeta();
    scroll.scrollTop = scrollTop;
    el.querySelectorAll('textarea').forEach(autosize);
    if (focusKey) {
      const f = el.querySelector(`[data-k="${CSS.escape(focusKey)}"]`);
      if (f) { f.focus(); if (caret !== null && 'setSelectionRange' in f) try { f.setSelectionRange(caret, caret); } catch (e) { /* rien */ } }
    }
  }
  function updateMeta() {
    if (!cur) return;
    const m = $('.ed-meta', cur.el); if (!m) return;
    const n = cur.note;
    m.textContent = (n.sharedFileId && n.sharedOwnerEmail && G.user && n.sharedOwnerEmail !== G.user.email ? `Partagée par ${n.sharedOwnerEmail} · ` : '') + 'Modifiée ' + U.fmtDate(n.updatedAt);
  }
  function autosize(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

  function gallery(filter) {
    const n = cur.note;
    const imgs = (n.attachments || []).filter((a) => (a.kind === 'image' || a.kind === 'drawing') && (!filter || filter(a)));
    const g = h('div', { class: 'ed-atts' });
    for (const a of imgs) {
      const img = App.fillImg(h('img', { alt: a.name || 'Image', title: 'Agrandir' }), a);
      img.addEventListener('click', () => App.viewer(n, a, (fresh) => { if (cur && fresh) { cur.note = clone(fresh); build(); } }));
      g.append(h('div', { class: 'att' }, img, h('button', { title: 'Supprimer l\'image', onclick: async () => {
        if (!await App.confirmBox('Supprimer cette image de la note ?', 'Supprimer', true)) return;
        await App.removeAttachment(n, a); changed(); build();
      } }, '🗑')));
    }
    return g;
  }

  function textBody() {
    const n = cur.note;
    const t = h('textarea', { class: 'ed-text', 'data-k': 'text', placeholder: 'Créer une note…', rows: 3, 'aria-label': 'Texte de la note' });
    t.value = n.text || '';
    t.addEventListener('input', () => { n.text = t.value; autosize(t); changed(); });
    return t;
  }

  // ----- Listes à cocher -----
  function itemRow(it, opts = {}) {
    const n = cur.note;
    const cb = h('input', { type: 'checkbox', checked: it.checked, title: it.checked ? 'Décocher' : 'Cocher' });
    const inp = h('input', { class: 'it', 'data-k': 'item:' + it.id, value: it.text, 'aria-label': 'Élément de liste' });
    const row = h('li', { class: 'item' + (it.checked ? ' done' : ''), 'data-id': it.id });
    if (opts.drag) row.append(h('span', { class: 'grip', title: 'Glisser pour déplacer' }, '⠿')); else row.append(h('span', { class: 'grip', style: { visibility: 'hidden' } }, ''));
    row.append(cb, inp);
    if (n.type === 'shopping') {
      const sel = h('select', { class: 'aisle-sel', title: 'Rayon : ' + T.aisleOf(it.aisle).name, 'aria-label': 'Rayon' },
        T.AISLES.map((a) => h('option', { value: a.id, selected: (it.aisle || 'autre') === a.id }, a.ico + ' ' + a.name)));
      sel.addEventListener('change', () => { it.aisle = sel.value; remember(n, it); changed(); build(); });
      row.append(sel);
    }
    row.append(h('button', { class: 'del', title: 'Supprimer l\'élément', onclick: () => { n.items = n.items.filter((x) => x !== it); changed(); build(); } }, '✕'));
    cb.addEventListener('change', () => { it.checked = cb.checked; if (n.type === 'shopping' && it.checked) remember(n, it); changed(); build(); });
    inp.addEventListener('input', () => { it.text = inp.value; changed(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const pos = inp.selectionStart; const after = it.text.slice(pos);
        it.text = it.text.slice(0, pos);
        const ni = { id: U.uid(), text: after, checked: false, aisle: n.type === 'shopping' ? it.aisle : undefined };
        n.items.splice(n.items.indexOf(it) + 1, 0, ni);
        changed(); build(); focusKey('item:' + ni.id, 0);
      } else if (e.key === 'Backspace' && inp.selectionStart === 0 && inp.selectionEnd === 0) {
        e.preventDefault();
        const vis = Array.from(cur.el.querySelectorAll('.item .it'));
        const idx = vis.indexOf(inp);
        const prevInp = vis[idx - 1];
        const prev = prevInp ? n.items.find((x) => 'item:' + x.id === prevInp.dataset.k) : null;
        if (!it.text) { n.items = n.items.filter((x) => x !== it); changed(); build(); if (prev) focusKey('item:' + prev.id, prev.text.length); }
        else if (prev && prev.checked === it.checked) { const l = prev.text.length; prev.text += it.text; n.items = n.items.filter((x) => x !== it); changed(); build(); focusKey('item:' + prev.id, l); }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const vis = Array.from(cur.el.querySelectorAll('.item .it, [data-k=add]'));
        const nx = vis[vis.indexOf(inp) + (e.key === 'ArrowDown' ? 1 : -1)];
        if (nx) { e.preventDefault(); nx.focus(); }
      }
    });
    inp.addEventListener('paste', (e) => {
      const txt = (e.clipboardData || window.clipboardData).getData('text');
      if (!txt.includes('\n')) return;
      e.preventDefault();
      const lines = txt.split(/\r?\n/).map((l) => l.replace(/^\s*([-*•☐☑✓✔]|\[[ xX]\])\s*/, '')).filter((l) => l.trim());
      it.text = (it.text + lines.shift()).trim();
      let at = n.items.indexOf(it) + 1;
      for (const l of lines) n.items.splice(at++, 0, { id: U.uid(), text: l, checked: false, aisle: n.type === 'shopping' ? T.guessAisle(l, (n.shop || {}).history) : undefined });
      changed(); build();
    });
    if (opts.drag) dragify(row);
    return row;
  }
  function focusKey(k, pos) {
    const f = cur && cur.el.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (f) { f.focus(); if (pos !== undefined) try { f.setSelectionRange(pos, pos); } catch (e) { /* rien */ } }
  }
  function dragify(row) {
    const grip = row.querySelector('.grip');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const ul = row.parentElement;
      grip.setPointerCapture(e.pointerId);
      row.classList.add('dragging');
      const move = (ev) => {
        const sibs = Array.from(ul.children).filter((x) => x !== row && x.classList.contains('item'));
        let before = null;
        for (const s of sibs) { const r = s.getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { before = s; break; } }
        if (before) ul.insertBefore(row, before); else ul.append(row);
      };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        row.classList.remove('dragging');
        const n = cur.note;
        const order = Array.from(ul.children).map((x) => x.dataset.id).filter(Boolean);
        const moved = order.map((id) => n.items.find((i) => i.id === id)).filter(Boolean);
        const rest = n.items.filter((i) => !order.includes(i.id));
        n.items = [...moved, ...rest];
        changed(); build();
      };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
  }
  function addRow(placeholder, onAdd, opts = {}) {
    const inp = h('input', { 'data-k': 'add', placeholder, 'aria-label': placeholder, list: opts.list || undefined, autocomplete: 'off' });
    const row = h('div', { class: 'add-item' }, h('span', {}, '＋'), inp);
    if (opts.datalist) row.append(opts.datalist);
    if (opts.enterOnly) {
      const commit = () => { const v = inp.value.trim(); if (!v) return; inp.value = ''; onAdd(v); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
      inp.addEventListener('change', () => { if (opts.list && inp.value && Array.from(opts.datalist.options).some((o) => o.value === inp.value)) commit(); });
      if (opts.button) row.append(h('button', { class: 'btn', onclick: commit }, 'Ajouter'));
    } else {
      inp.addEventListener('input', () => { const v = inp.value; if (!v) return; inp.value = ''; onAdd(v); });
    }
    inp.addEventListener('paste', (e) => {
      const txt = (e.clipboardData || window.clipboardData).getData('text');
      if (!txt.includes('\n')) return;
      e.preventDefault();
      txt.split(/\r?\n/).map((l) => l.replace(/^\s*([-*•☐☑✓✔]|\[[ xX]\])\s*/, '').trim()).filter(Boolean).forEach((l) => onAdd(l, true));
      build(); focusKey('add');
    });
    return row;
  }
  function listBody() {
    const n = cur.note; n.items = n.items || [];
    const box = h('div', { class: 'ed-section', style: { padding: '4px 0 8px' } });
    const bottom = App.S.checkedBottom;
    const un = bottom ? n.items.filter((i) => !i.checked) : n.items;
    const ul = h('ul', { class: 'items' }, un.map((it) => itemRow(it, { drag: true })));
    box.append(ul);
    box.append(addRow('Élément de liste', (v, bulk) => {
      const ni = { id: U.uid(), text: v, checked: false };
      n.items.splice(bottom ? n.items.filter((i) => !i.checked).length : n.items.length, 0, ni);
      if (bulk) return;
      changed(); build(); focusKey('item:' + ni.id, v.length);
    }));
    if (bottom) {
      const done = n.items.filter((i) => i.checked);
      if (done.length) {
        box.append(h('button', { class: 'done-toggle', onclick: () => { cur.showDone = !cur.showDone; build(); } }, (cur.showDone ? '▾ ' : '▸ ') + `${done.length} élément${done.length > 1 ? 's' : ''} coché${done.length > 1 ? 's' : ''}`));
        if (cur.showDone) box.append(h('ul', { class: 'items' }, done.map((it) => itemRow(it))));
      }
    }
    return box;
  }

  // ----- Liste de courses -----
  function remember(n, it) {
    n.shop = n.shop || { history: [] };
    const k = T.norm(it.text); if (!k) return;
    n.shop.history = (n.shop.history || []).filter((x) => T.norm(x.text) !== k);
    n.shop.history.unshift({ text: it.text.trim(), aisle: it.aisle || 'autre' });
    n.shop.history = n.shop.history.slice(0, 300);
  }
  function suggestions(n) {
    const seen = new Set((n.items || []).filter((i) => !i.checked).map((i) => T.norm(i.text)));
    const out = [];
    const push = (t) => { const k = T.norm(t); if (k && !seen.has(k)) { seen.add(k); out.push(t); } };
    for (const x of (n.shop || {}).history || []) push(x.text);
    for (const o of App.S.notes) if (o.type === 'shopping' && o.id !== n.id) { for (const x of (o.shop || {}).history || []) push(x.text); for (const i of o.items || []) push(i.text); }
    return out.slice(0, 400);
  }
  function addShopItem(n, text) {
    const k = T.norm(text);
    const existing = (n.items || []).find((i) => T.norm(i.text) === k);
    if (existing) { if (existing.checked) { existing.checked = false; App.toast(`« ${existing.text} » remis dans la liste.`); } return existing; }
    const it = { id: U.uid(), text, checked: false, aisle: T.guessAisle(text, (n.shop || {}).history) };
    n.items.push(it);
    return it;
  }
  function shopBody() {
    const n = cur.note; n.items = n.items || []; n.shop = n.shop || { history: [] };
    const box = h('div', { class: 'ed-section', style: { padding: '0 0 8px' } });
    const dlId = 'dl-' + n.id;
    const dl = h('datalist', { id: dlId }, suggestions(n).map((s) => h('option', { value: s })));
    box.append(addRow('Ajouter un article (Entrée)', (v, bulk) => {
      addShopItem(n, v);
      if (bulk) return;
      changed(); build(); focusKey('add');
    }, { list: dlId, datalist: dl, enterOnly: true, button: true }));
    const un = n.items.filter((i) => !i.checked);
    for (const a of T.AISLES) {
      const its = un.filter((i) => (i.aisle || 'autre') === a.id);
      if (!its.length) continue;
      box.append(h('div', { class: 'aisle-head' }, a.ico + ' ' + a.name + ` (${its.length})`));
      box.append(h('ul', { class: 'items' }, its.map((it) => itemRow(it))));
    }
    if (!un.length) box.append(h('p', { class: 'hint', style: { padding: '6px 16px' } }, n.items.length ? '🎉 Tout est dans le panier !' : 'Ajoutez des articles ci-dessus : ils seront rangés par rayon.'));
    const done = n.items.filter((i) => i.checked);
    if (done.length) {
      box.append(h('button', { class: 'done-toggle', onclick: () => { cur.showDone = !cur.showDone; build(); } }, (cur.showDone ? '▾ ' : '▸ ') + `🧺 Dans le panier (${done.length})`));
      if (cur.showDone) box.append(h('ul', { class: 'items' }, done.map((it) => itemRow(it))));
    }
    if (n.items.length) box.append(h('div', { class: 'shop-actions' },
      done.length ? h('button', { class: 'btn', title: 'Remettre tous les articles dans la liste pour les prochaines courses', onclick: () => { n.items.forEach((i) => { i.checked = false; }); changed(); build(); } }, '↺ Tout décocher') : null,
      done.length ? h('button', { class: 'btn', title: 'Enlever de la liste les articles cochés', onclick: () => { n.items = n.items.filter((i) => !i.checked); changed(); build(); App.toast('Articles cochés retirés.'); } }, '🧹 Retirer les cochés') : null,
      h('button', { class: 'btn', title: 'Vider toute la liste', onclick: async () => { if (!await App.confirmBox('Vider toute la liste ?', 'Vider', true)) return; n.items = []; changed(); build(); } }, '🗑 Vider la liste')));
    return box;
  }

  // ----- Suivi d'entretien -----
  const OPS = {
    voiture: ['Vidange', 'Révision', 'Contrôle technique', 'Pneus', 'Plaquettes de frein', 'Courroie de distribution', 'Batterie', 'Recharge climatisation', 'Assurance', 'Carrosserie'],
    moto: ['Vidange', 'Révision', 'Pneus', 'Chaîne', 'Freins', 'Batterie', 'Assurance'],
    chaudiere: ['Entretien annuel', 'Ramonage', 'Désembouage', 'Réparation', 'Remplacement de pièce'],
    clim: ['Entretien annuel', 'Nettoyage des filtres', 'Recharge de gaz', 'Réparation'],
    electromenager: ['Nettoyage', 'Détartrage', 'Réparation', 'Changement de filtre'],
    maison: ['Ramonage', 'Nettoyage toiture', 'Peinture', 'Plomberie', 'Électricité', 'Détecteur de fumée'],
    jardin: ['Tonte', 'Taille', 'Hivernage', 'Révision tondeuse', 'Traitement piscine'],
    informatique: ['Sauvegarde', 'Mise à jour', 'Nettoyage', 'Réparation'],
    autre: ['Entretien', 'Réparation', 'Contrôle'],
  };
  function field(label, input, tip) { return h('div', { class: 'field', title: tip || '' }, h('label', {}, label), input); }
  function inp(type, value, onChange, attrs = {}) {
    const i = h('input', Object.assign({ class: 'inp', type, value: value ?? '' }, attrs));
    i.addEventListener(type === 'date' || type === 'number' ? 'change' : 'input', () => onChange(i.value));
    if (type === 'number') i.addEventListener('input', () => onChange(i.value));
    return i;
  }
  const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
  function maintBody() {
    const n = cur.note;
    const m = n.maint = n.maint || { category: 'voiture', log: [] };
    m.log = m.log || [];
    const cat = T.catOf(m.category);
    const upd = () => { T.maintReminders(n, App.setReminder); changed(); };
    const box = h('div', { class: 'ed-section' });

    const catSel = h('select', { class: 'inp' }, T.MAINT_CATS.map((c) => h('option', { value: c.id, selected: c.id === m.category }, c.ico + ' ' + c.name)));
    catSel.addEventListener('change', () => { m.category = catSel.value; upd(); build(); });
    const eq = h('div', { class: 'box' }, h('h4', {}, cat.ico, ' Équipement'),
      h('div', { class: 'form-grid' },
        field('Catégorie', catSel),
        field('Marque et modèle', inp('text', m.brand, (v) => { m.brand = v; changed(); }, { 'data-k': 'm-brand', placeholder: cat.km ? 'ex. : Renault Clio 1.5 dCi' : 'ex. : Saunier Duval' })),
        field(cat.km ? 'Immatriculation' : 'N° de série / référence', inp('text', m.ref, (v) => { m.ref = v; changed(); }, { 'data-k': 'm-ref' })),
        field('Date d\'achat / de mise en service', inp('date', m.purchase, (v) => { m.purchase = v; changed(); }, { 'data-k': 'm-purchase' })),
        cat.km ? field('Kilométrage actuel', inp('number', m.km, (v) => { m.km = num(v); changed(); }, { 'data-k': 'm-km', min: 0, step: 1, inputmode: 'numeric' }), 'Mettez-le à jour de temps en temps pour être prévenu des échéances au kilomètre') : null));

    // Prochaine échéance
    const due = m.due;
    const dueBox = h('div', { class: 'box' }, h('h4', {}, '⏭ Prochaine échéance'));
    if (!due) dueBox.append(h('p', { class: 'hint' }, 'Aucune échéance prévue.'), h('button', { class: 'btn', onclick: () => {
      m.due = { label: (OPS[m.category] || OPS.autre)[0], date: T.addMonths(T.today(), 12), km: null, repeatMonths: 12, repeatKm: null }; upd(); build();
    } }, '＋ Prévoir le prochain entretien'));
    else {
      const dlId = 'ops-' + n.id;
      const repSel = h('select', { class: 'inp' }, T.REPEATS.map((r) => h('option', { value: r.v, selected: (due.repeatMonths || 0) === r.v }, r.name)));
      repSel.addEventListener('change', () => { due.repeatMonths = Number(repSel.value) || 0; changed(); });
      dueBox.append(h('div', { class: 'form-grid' },
        field('Opération', inp('text', due.label, (v) => { due.label = v; upd(); }, { 'data-k': 'd-label', list: dlId, placeholder: 'ex. : Vidange' })),
        field('Date prévue', inp('date', due.date, (v) => { due.date = v; upd(); build(); }, { 'data-k': 'd-date' })),
        cat.km ? field('Ou à (km)', inp('number', due.km, (v) => { due.km = num(v); changed(); }, { 'data-k': 'd-km', min: 0, inputmode: 'numeric' })) : null,
        field('Ensuite, à refaire', repSel),
        cat.km ? field('Ou tous les (km)', inp('number', due.repeatKm, (v) => { due.repeatKm = num(v); changed(); }, { 'data-k': 'd-rkm', min: 0, inputmode: 'numeric', placeholder: 'ex. : 15000' })) : null),
        h('datalist', { id: dlId }, (OPS[m.category] || OPS.autre).map((o) => h('option', { value: o }))));
      const info = [];
      if (due.date) { const d = T.daysUntil(due.date); info.push(d < 0 ? `⚠️ Date dépassée depuis ${-d} jour(s).` : d === 0 ? 'C\'est aujourd\'hui.' : `Dans ${d} jour(s).`); info.push(`📅 Rappel dans Google Agenda le ${T.fmtDay(due.date)} à 9 h.`); }
      if (due.km && m.km) { const left = due.km - m.km; info.push(left <= 0 ? `⚠️ Kilométrage dépassé de ${T.fmtKm(-left)}.` : `Encore ${T.fmtKm(left)}.`); }
      dueBox.append(h('p', { class: 'hint' }, info.join(' ')),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { cur.logForm = { date: T.today(), op: due.label || '', cost: '', km: m.km || '', planned: true }; build(); focusKey('l-cost'); } }, '✅ C\'est fait'),
          h('button', { class: 'btn link', onclick: async () => { if (!await App.confirmBox('Supprimer cette échéance et son rappel ?', 'Supprimer', true)) return; m.due = null; upd(); build(); } }, 'Supprimer l\'échéance')));
    }

    // Garantie
    const w = m.warranty;
    const wBox = h('div', { class: 'box' }, h('h4', {}, '🛡 Garantie'));
    if (!w) wBox.append(h('p', { class: 'hint' }, 'Aucune garantie enregistrée.'), h('button', { class: 'btn', onclick: () => {
      m.warranty = { end: T.addMonths(m.purchase || T.today(), 24), attId: null }; upd(); build();
    } }, '＋ Ajouter une garantie'));
    else {
      const att = w.attId && (n.attachments || []).find((a) => a.id === w.attId);
      wBox.append(h('div', { class: 'form-grid' },
        field('Fin de garantie', inp('date', w.end, (v) => { w.end = v; upd(); build(); }, { 'data-k': 'w-end' })),
        field('Facture', att ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => App.viewer(n, att, (f) => { if (f) { cur.note = clone(f); build(); } }) }, '📄 Voir la facture'),
          h('button', { class: 'icon-btn small', title: 'Retirer la facture', onclick: async () => { await App.removeAttachment(n, att); w.attId = null; changed(); build(); } }, '✕'))
          : h('button', { class: 'btn', onclick: async () => { const files = await App.pickImages(); if (!files.length) return; const [a] = await App.addImages(n, files.slice(0, 1), { ref: 'warranty', name: 'Facture' }); w.attId = a && a.id; changed(); build(); } }, '📷 Ajouter la facture'))));
      if (w.end) {
        const d = T.daysUntil(w.end);
        wBox.append(h('p', { class: 'hint' }, d < 0 ? `Garantie terminée depuis le ${T.fmtDay(w.end)}.` : `Encore ${d} jour(s). 📅 Rappel dans Google Agenda un mois avant la fin (${T.fmtDay(T.addMonths(w.end, -1))}).`));
      }
      wBox.append(h('button', { class: 'btn link', onclick: async () => { if (!await App.confirmBox('Supprimer la garantie et son rappel ?', 'Supprimer', true)) return; if (att) await App.removeAttachment(n, att); m.warranty = null; upd(); build(); } }, 'Supprimer la garantie'));
    }

    // Historique
    const logBox = h('div', { class: 'box' }, h('h4', {}, '🧾 Historique des interventions'));
    if (cur.logForm) logBox.append(logFormEl(n, m, cat));
    else logBox.append(h('button', { class: 'btn', onclick: () => { cur.logForm = { date: T.today(), op: '', cost: '', km: m.km || '', planned: false }; build(); focusKey('l-op'); } }, '＋ Ajouter une intervention'));
    const log = m.log.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (log.length) {
      const tbl = h('table', { class: 'log' }, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Opération'), cat.km ? h('th', { class: 'num' }, 'Km') : null, h('th', { class: 'num' }, 'Coût'), h('th', {}, '')));
      for (const l of log) {
        const att = l.attId && (n.attachments || []).find((a) => a.id === l.attId);
        tbl.append(h('tr', {}, h('td', {}, T.fmtShortDay(l.date)), h('td', {}, l.op || '', l.note ? h('div', { class: 'hint' }, l.note) : null), cat.km ? h('td', { class: 'num' }, l.km ? T.fmtKm(l.km) : '') : null,
          h('td', { class: 'num' }, T.fmtEur(l.cost)),
          h('td', { class: 'num' },
            att ? h('button', { title: 'Voir la facture', onclick: () => App.viewer(n, att, (f) => { if (f) { cur.note = clone(f); build(); } }) }, '📄') : null,
            h('button', { title: 'Supprimer cette ligne', onclick: async () => {
              if (!await App.confirmBox(`Supprimer l'intervention « ${l.op || ''} » du ${T.fmtShortDay(l.date)} ?`, 'Supprimer', true)) return;
              if (att) await App.removeAttachment(n, att);
              m.log = m.log.filter((x) => x !== l); changed(); build();
            } }, '🗑'))));
      }
      const total = m.log.reduce((s, l) => s + (Number(l.cost) || 0), 0);
      if (total) tbl.append(h('tr', {}, h('td', {}, h('b', {}, 'Total')), h('td', {}), cat.km ? h('td', {}) : null, h('td', { class: 'num' }, h('b', {}, T.fmtEur(total))), h('td', {})));
      logBox.append(tbl);
    } else if (!cur.logForm) logBox.append(h('p', { class: 'hint' }, 'Aucune intervention enregistrée.'));

    const other = (n.attachments || []).filter((a) => (a.kind === 'image' || a.kind === 'drawing') && !a.ref);
    const photos = h('div', { class: 'box' }, h('h4', {}, '🖼 Photos et documents'),
      other.length ? gallery((a) => !a.ref) : h('p', { class: 'hint' }, 'Ajoutez des photos (plaque, carnet d\'entretien, notice…) avec le bouton 🖼 en bas.'));
    const notes = h('textarea', { class: 'inp', 'data-k': 'text', placeholder: 'Remarques (pression des pneus, référence du filtre, contact du garagiste…)', rows: 2 });
    notes.value = n.text || '';
    notes.addEventListener('input', () => { n.text = notes.value; autosize(notes); changed(); });
    box.append(eq, dueBox, wBox, logBox, photos, field('Remarques', notes));
    return box;
  }
  function logFormEl(n, m, cat) {
    const f = cur.logForm;
    const dlId = 'lops-' + n.id;
    const planned = h('input', { type: 'checkbox', checked: f.planned });
    planned.addEventListener('change', () => { f.planned = planned.checked; });
    const pending = { file: null };
    const photoBtn = h('button', { class: 'btn', onclick: async () => { const files = await App.pickImages(); if (files.length) { pending.file = files[0]; photoBtn.textContent = '📄 Facture ajoutée ✓'; } } }, '📷 Photo de la facture');
    const box = h('div', { class: 'box', style: { background: 'var(--bg)' } },
      h('div', { class: 'form-grid' },
        field('Date', inp('date', f.date, (v) => { f.date = v; }, { 'data-k': 'l-date' })),
        field('Opération', inp('text', f.op, (v) => { f.op = v; }, { 'data-k': 'l-op', list: dlId, placeholder: 'ex. : Vidange' })),
        field('Coût (€)', inp('number', f.cost, (v) => { f.cost = v; }, { 'data-k': 'l-cost', min: 0, step: '0.01', inputmode: 'decimal' })),
        cat.km ? field('Kilométrage', inp('number', f.km, (v) => { f.km = v; }, { 'data-k': 'l-km', min: 0, inputmode: 'numeric' })) : null),
      h('datalist', { id: dlId }, (OPS[m.category] || OPS.autre).map((o) => h('option', { value: o }))),
      field('Détail (facultatif)', inp('text', f.note || '', (v) => { f.note = v; }, { 'data-k': 'l-note', placeholder: 'ex. : garage Dupont, huile 5W30' })),
      m.due && (m.due.repeatMonths || m.due.repeatKm) ? h('label', { class: 'check' }, planned, `C'est l'entretien prévu (« ${m.due.label || ''} ») : programmer le suivant`) : null,
      h('div', { class: 'row' }, photoBtn, h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: () => { cur.logForm = null; build(); } }, 'Annuler'),
        h('button', { class: 'btn primary', onclick: async () => {
          if (!f.date || !f.op.trim()) { App.toast('Indiquez au moins la date et l\'opération.'); return; }
          const entry = { id: U.uid(), date: f.date, op: f.op.trim(), cost: num(f.cost), km: num(f.km), note: (f.note || '').trim(), attId: null };
          if (pending.file) { const [a] = await App.addImages(n, [pending.file], { ref: 'log', name: 'Facture ' + entry.op }); entry.attId = a && a.id; }
          m.log.push(entry);
          if (entry.km && (!m.km || entry.km > m.km)) m.km = entry.km;
          if (m.due && (f.planned || !m.due.date)) {
            if (f.planned && (m.due.repeatMonths || m.due.repeatKm)) {
              if (m.due.repeatMonths) m.due.date = T.addMonths(entry.date, m.due.repeatMonths);
              if (m.due.repeatKm && entry.km) m.due.km = entry.km + m.due.repeatKm;
              App.toast('Prochaine échéance programmée' + (m.due.date ? ' : ' + T.fmtDay(m.due.date) : '') + '.');
            }
          }
          T.maintReminders(n, App.setReminder);
          cur.logForm = null; changed(); build();
        } }, 'Enregistrer')));
    return box;
  }

  // ----- Recettes -----
  function recipeBody() {
    const n = cur.note;
    const r = n.recipe = n.recipe || { servings: 4, ingredients: [], steps: [] };
    r.ingredients = r.ingredients || []; r.steps = r.steps || [];
    if (!cur.tab) cur.tab = (r.ingredients.length || r.steps.length) ? 'cook' : 'edit';
    if (!cur.servings) cur.servings = r.servings || 4;
    const box = h('div');
    box.append(h('div', { class: 'tabs' },
      h('button', { class: cur.tab === 'cook' ? 'on' : '', title: 'Afficher la recette pour cuisiner', onclick: () => { cur.tab = 'cook'; build(); } }, '👨‍🍳 Cuisiner'),
      h('button', { class: cur.tab === 'edit' ? 'on' : '', title: 'Modifier les ingrédients et les étapes', onclick: () => { cur.tab = 'edit'; build(); } }, '✏️ Modifier')));
    const sec = h('div', { class: 'ed-section' });
    box.append(sec);
    if (cur.tab === 'edit') {
      const catSel = h('select', { class: 'inp' }, T.RECIPE_CATS.map((c) => h('option', { selected: c === r.category }, c)));
      catSel.addEventListener('change', () => { r.category = catSel.value; changed(); });
      sec.append(h('div', { class: 'form-grid' },
        field('Catégorie', catSel),
        field('Pour (personnes)', inp('number', r.servings, (v) => { r.servings = Math.max(1, num(v) || 1); cur.servings = r.servings; changed(); }, { 'data-k': 'r-serv', min: 1, inputmode: 'numeric' })),
        field('Préparation', inp('text', r.prep, (v) => { r.prep = v; changed(); }, { 'data-k': 'r-prep', placeholder: 'ex. : 20 min' })),
        field('Cuisson', inp('text', r.cook, (v) => { r.cook = v; changed(); }, { 'data-k': 'r-cook', placeholder: 'ex. : 45 min à 180 °C' }))));
      sec.append(field('Source (site, livre…)', inp('text', r.source, (v) => { r.source = v; changed(); }, { 'data-k': 'r-src', placeholder: 'facultatif' })));
      sec.append(h('h4', { style: { margin: '14px 0 2px' } }, '🥕 Ingrédients'), h('p', { class: 'hint', style: { margin: '0 0 4px' } }, 'Un ingrédient par ligne, quantité en premier : « 200 g de farine », « 3 œufs », « ½ citron ».'));
      const ul = h('ul', { class: 'items', style: { padding: 0 } });
      for (const ing of r.ingredients) {
        const i = h('input', { class: 'it', 'data-k': 'ing:' + ing.id, value: ing.text, 'aria-label': 'Ingrédient' });
        i.addEventListener('input', () => { ing.text = i.value; changed(); });
        i.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); const ni = { id: U.uid(), text: '' }; r.ingredients.splice(r.ingredients.indexOf(ing) + 1, 0, ni); changed(); build(); focusKey('ing:' + ni.id); }
          else if (e.key === 'Backspace' && !i.value) { e.preventDefault(); const idx = r.ingredients.indexOf(ing); r.ingredients.splice(idx, 1); changed(); build(); const p = r.ingredients[idx - 1]; if (p) focusKey('ing:' + p.id, p.text.length); }
        });
        ul.append(h('li', { class: 'item' }, h('span', { class: 'grip', style: { visibility: 'hidden' } }), h('span', {}, '•'), i,
          h('button', { class: 'del', title: 'Supprimer', onclick: () => { r.ingredients = r.ingredients.filter((x) => x !== ing); changed(); build(); } }, '✕')));
      }
      sec.append(ul, addRow('Ajouter un ingrédient', (v, bulk) => { const ni = { id: U.uid(), text: v }; r.ingredients.push(ni); if (bulk) return; changed(); build(); focusKey('ing:' + ni.id, v.length); }));
      sec.append(h('h4', { style: { margin: '14px 0 4px' } }, '📋 Étapes'));
      r.steps.forEach((st, idx) => {
        const t = h('textarea', { class: 'inp', 'data-k': 'step:' + st.id, rows: 1, 'aria-label': 'Étape ' + (idx + 1) });
        t.value = st.text;
        t.addEventListener('input', () => { st.text = t.value; autosize(t); changed(); });
        sec.append(h('div', { class: 'step-edit' }, h('span', { class: 'num' }, idx + 1), t,
          h('button', { class: 'icon-btn small', title: 'Supprimer l\'étape', onclick: () => { r.steps.splice(idx, 1); changed(); build(); } }, '✕')));
      });
      sec.append(h('button', { class: 'btn', onclick: () => { const ns = { id: U.uid(), text: '' }; r.steps.push(ns); changed(); build(); focusKey('step:' + ns.id); } }, '＋ Ajouter une étape'));
      const t = h('textarea', { class: 'inp', 'data-k': 'text', rows: 2, placeholder: 'Astuces, variantes, accord vin…' });
      t.value = n.text || '';
      t.addEventListener('input', () => { n.text = t.value; autosize(t); changed(); });
      sec.append(field('Remarques', t));
    } else {
      const factor = cur.servings / (r.servings || cur.servings || 1);
      sec.append(h('div', { class: 'recipe-meta' },
        r.category ? h('span', {}, '🍽 ' + r.category) : null, r.prep ? h('span', {}, '⏱ Préparation : ' + r.prep) : null, r.cook ? h('span', {}, '🔥 Cuisson : ' + r.cook) : null));
      sec.append(h('div', { class: 'row' }, h('span', {}, 'Pour'),
        h('div', { class: 'stepper' },
          h('button', { title: 'Une personne de moins', onclick: () => { cur.servings = Math.max(1, cur.servings - 1); build(); } }, '−'),
          h('span', { 'data-k': 'servings' }, cur.servings),
          h('button', { title: 'Une personne de plus', onclick: () => { cur.servings += 1; build(); } }, '+')),
        h('span', {}, cur.servings > 1 ? 'personnes' : 'personne'),
        cur.servings !== r.servings ? h('span', { class: 'hint' }, `(recette prévue pour ${r.servings})`) : null));
      sec.append(h('h4', { style: { margin: '14px 0 2px' } }, '🥕 Ingrédients'));
      const ings = r.ingredients.filter((i) => i.text.trim());
      if (!ings.length) sec.append(h('p', { class: 'hint' }, 'Aucun ingrédient : onglet « Modifier » pour en ajouter.'));
      sec.append(h('ul', { class: 'ing-list' }, ings.map((ing) => {
        const cb = h('input', { type: 'checkbox', checked: cur.doneIng.has(ing.id), title: 'Cocher quand c\'est prêt' });
        cb.addEventListener('change', () => { cb.checked ? cur.doneIng.add(ing.id) : cur.doneIng.delete(ing.id); cb.parentElement.classList.toggle('done', cb.checked); });
        return h('li', { class: cur.doneIng.has(ing.id) ? 'done' : '' }, cb, h('span', {}, T.scaleIng(ing.text, factor)));
      })));
      if (ings.length) sec.append(h('button', { class: 'btn primary', style: { marginTop: '8px' }, title: 'Choisir les ingrédients à acheter', onclick: () => addToShopping(n, factor) }, '🛒 Ajouter à ma liste de courses'));
      const steps = r.steps.filter((s) => s.text.trim());
      if (steps.length) {
        sec.append(h('h4', { style: { margin: '18px 0 2px' } }, '📋 Préparation'), h('p', { class: 'hint', style: { margin: 0 } }, 'Touchez une étape quand elle est faite.'));
        sec.append(h('ol', { class: 'steps-view' }, steps.map((st) => h('li', { class: cur.doneSteps.has(st.id) ? 'done' : '', onclick: (e) => {
          cur.doneSteps.has(st.id) ? cur.doneSteps.delete(st.id) : cur.doneSteps.add(st.id); e.currentTarget.classList.toggle('done');
        } }, h('span', {}, st.text)))));
      }
      if (n.text) sec.append(h('h4', { style: { margin: '14px 0 2px' } }, '💡 Remarques'), h('div', { style: { whiteSpace: 'pre-wrap' } }, n.text));
      if (r.source) sec.append(h('p', { class: 'hint' }, 'Source : ', /^https?:\/\//.test(r.source) ? h('a', { href: r.source, target: '_blank', rel: 'noopener' }, r.source) : r.source));
    }
    return box;
  }
  async function addToShopping(n, factor) {
    const r = n.recipe;
    const ings = r.ingredients.filter((i) => i.text.trim() && !cur.doneIng.has(i.id));
    const lists = App.S.notes.filter((x) => x.type === 'shopping' && !x.trashed && !x.deletedForever && !x.archived);
    const checks = ings.map((i) => ({ text: T.shopText(i.text, factor), cb: h('input', { type: 'checkbox', checked: true }) }));
    const sel = h('select', { class: 'inp' }, lists.map((l) => h('option', { value: l.id }, l.title || 'Liste de courses')), h('option', { value: '__new' }, '＋ Nouvelle liste de courses'));
    const body = h('div', {},
      h('p', { class: 'hint' }, 'Décochez ce que vous avez déjà. Les articles seront rangés par rayon.'),
      checks.map((c) => h('label', { class: 'check' }, c.cb, c.text)),
      field('Dans la liste', sel));
    App.modal({ title: '🛒 Ajouter à ma liste de courses', body, buttons: [{ label: 'Annuler' }, { label: 'Ajouter', cls: 'primary', onclick: async (m) => {
      let target;
      if (sel.value === '__new') target = App.newNoteOfType('shopping');
      else target = await DB.getNote(sel.value);
      target.items = target.items || []; target.shop = target.shop || { history: [] };
      let added = 0;
      for (const c of checks) if (c.cb.checked) { addShopItem(target, c.text); added++; }
      if (!added) { m.close(); return; }
      const recipeName = n.title ? ` (${n.title})` : '';
      await App.saveNote(target, { now: true });
      m.close();
      App.toast(`${added} ingrédient${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} à « ${target.title || 'Liste de courses'} »${recipeName}.`, 'Ouvrir', async () => { await close(); open(await DB.getNote(target.id)); });
    } }] });
  }

  // ----- Vocal, étiquettes, barre d'outils -----
  function audioList() {
    const n = cur.note;
    const auds = (n.attachments || []).filter((a) => a.kind === 'audio');
    const box = h('div', { class: 'ed-audio' });
    for (const a of auds) {
      const au = h('audio', { controls: true, preload: 'metadata' });
      App.blobUrl(a).then((u) => { if (u) au.src = u; });
      box.append(h('div', { class: 'aud' }, h('span', {}, '🎤'), au, h('span', { class: 'hint' }, a.duration ? U.fmtDuration(a.duration) : ''),
        h('button', { class: 'icon-btn small', title: 'Supprimer l\'enregistrement', onclick: async () => {
          if (!await App.confirmBox('Supprimer cet enregistrement ?', 'Supprimer', true)) return;
          await App.removeAttachment(n, a); changed(); build();
        } }, '🗑')));
    }
    return box;
  }
  function chips() {
    const n = cur.note;
    const box = h('div', { class: 'chips', style: { padding: '6px 16px' } });
    box.append(...App.reminderChips(n, { clickable: true, after: () => { reloadCur(); } }));
    for (const l of n.labels || []) box.append(h('span', { class: 'chip' }, l, h('button', { title: 'Retirer l\'étiquette', onclick: () => { n.labels = n.labels.filter((x) => x !== l); changed(); build(); } }, '✕')));
    if (n.sharedFileId) box.append(h('button', { class: 'chip', title: 'Voir avec qui la note est partagée', onclick: () => App.shareDialog(n, reloadCur) }, '👥 Partagée'));
    if (n.conflict) box.append(h('span', { class: 'chip alert', title: 'Cette note a été modifiée sur deux appareils en même temps' }, '⚠ Autre version'), h('button', { class: 'chip', onclick: () => { n.conflict = false; changed(); build(); } }, 'C\'est la bonne'));
    return box;
  }
  async function reloadCur() {
    if (!cur) return;
    persist.cancel();
    await saveNow();
    const f = await DB.getNote(cur.note.id);
    if (f) { cur.note = clone(f); build(); }
  }

  async function addImages() {
    const files = await App.pickImages();
    if (!files.length || !cur) return;
    await App.addImages(cur.note, files);
    changed(); build();
  }
  async function addDrawing() {
    const b = await Draw.open(null);
    if (!b || !cur) return;
    await App.addAttachment(cur.note, b, 'drawing', { name: 'Dessin' });
    changed(); build();
  }
  async function addAudio() {
    const r = await App.recordAudio();
    if (!r || !cur) return;
    await App.addAttachment(cur.note, r.blob, 'audio', { name: 'Enregistrement', duration: r.duration });
    changed(); build();
  }

  function toolbar() {
    const n = cur.note;
    const b = (ico, tip, fn) => h('button', { class: 'icon-btn', title: tip, 'aria-label': tip, onclick: fn }, ico);
    const ensureSaved = async () => { persist.cancel(); cur.saved = true; await App.saveNote(n, { now: true }); };
    const sharedNotMine = n.sharedFileId && G.user && n.sharedOwnerEmail && n.sharedOwnerEmail !== G.user.email;
    return h('div', { class: 'ed-toolbar' },
      b('🔔', 'Rappel (dans Google Agenda)', () => App.reminderDialog(n, () => { changed(); build(); })),
      b('👤', 'Partager avec une autre personne', async () => { await ensureSaved(); App.shareDialog(n, reloadCur); }),
      b('🎨', 'Couleur de la note', (e) => App.popMenu(e.currentTarget, [{ el: App.paletteEl(n.color, (c) => { n.color = c; changed(); build(); }) }])),
      b('🖼', 'Ajouter une photo', addImages),
      b('✏️', 'Dessiner', addDrawing),
      b('🎤', 'Enregistrer un message vocal', addAudio),
      b('🏷', 'Étiquettes', async () => { await ensureSaved(); App.labelPicker(n, reloadCur); }),
      b(n.archived ? '📤' : '📦', n.archived ? 'Désarchiver' : 'Archiver', async () => { n.archived = !n.archived; if (n.archived) n.pinned = false; await ensureSaved(); await close(); App.toast(n.archived ? 'Note archivée.' : 'Note désarchivée.'); }),
      b('⋮', 'Plus d\'actions', (e) => App.popMenu(e.currentTarget, [
        n.type === 'text' ? { ico: '☑', label: 'Transformer en liste à cocher', onclick: () => {
          n.items = (n.text || '').split(/\r?\n/).filter((l) => l.trim()).map((l) => ({ id: U.uid(), text: l.replace(/^\s*([-*•]|\[[ xX]\])\s*/, ''), checked: /^\s*\[[xX]\]/.test(l) }));
          n.text = ''; n.type = 'list'; changed(); build();
        } } : null,
        n.type === 'list' ? { ico: '📝', label: 'Transformer en texte', onclick: () => {
          n.text = (n.items || []).map((i) => (i.checked ? '[x] ' : '') + i.text).join('\n'); n.items = []; n.type = 'text'; changed(); build();
        } } : null,
        n.type === 'list' ? { ico: '🛒', label: 'Transformer en liste de courses', onclick: () => {
          n.type = 'shopping'; n.shop = { history: [] }; for (const i of n.items) i.aisle = T.guessAisle(i.text); changed(); build();
        } } : null,
        n.type === 'list' || n.type === 'shopping' ? { ico: '↺', label: 'Décocher tous les éléments', onclick: () => { n.items.forEach((i) => { i.checked = false; }); changed(); build(); } } : null,
        { ico: '⧉', label: 'Faire une copie', onclick: async () => { await ensureSaved(); const c = await App.copyNote(n); await close(); open(c); } },
        navigator.share ? { ico: '📤', label: 'Envoyer (SMS, e-mail…)', onclick: () => navigator.share({ title: n.title, text: shareText(n) }).catch(() => {}) } : null,
        { ico: '📋', label: 'Copier le texte', onclick: () => navigator.clipboard.writeText(shareText(n)).then(() => App.toast('Texte copié.')) },
        '-',
        sharedNotMine
          ? { ico: '🚪', label: 'Retirer de mes notes', danger: true, onclick: async () => { if (!await App.confirmBox('Retirer cette note partagée de vos notes ?', 'Retirer', true)) return; await ensureSaved(); const id = n.id; await close(); App.deleteForever(await DB.getNote(id)); } }
          : { ico: '🗑', label: 'Supprimer la note', danger: true, onclick: async () => { await ensureSaved(); const id = n.id; await close(); App.trash(await DB.getNote(id)); } },
      ].filter(Boolean))),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', style: { border: 0 }, title: 'Fermer (Échap)', onclick: () => close() }, 'Fermer'));
  }
  function shareText(n) {
    const parts = [n.title];
    if (n.text) parts.push(n.text);
    if (n.items && n.items.length) parts.push(n.items.map((i) => (i.checked ? '☑ ' : '☐ ') + i.text).join('\n'));
    if (n.recipe) parts.push(n.recipe.ingredients.map((i) => '• ' + i.text).join('\n'), n.recipe.steps.map((s, k) => `${k + 1}. ${s.text}`).join('\n'));
    return parts.filter(Boolean).join('\n\n');
  }

  return { open, close, isOpen, refreshFromStore, remember, get current() { return cur; } };
})();

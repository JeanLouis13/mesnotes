// s4 : liste de courses partagée entre deux comptes Google (le Boss et sa famille).
const H = require('./helpers');
(async () => {
  await H.reset();
  const b = await H.launch();
  const A = H.assert;
  const boss = await H.device(b, { user: 'boss@gmail.com' });
  const fam = await H.device(b, { user: 'famille@gmail.com', ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
  await H.signIn(boss.page); await H.signIn(fam.page);
  // Le Boss crée sa liste de courses avec une photo, et la partage (vrais clics)
  const p = boss.page;
  await p.click('.composer [title="Nouvelle liste de courses"]');
  for (const a of ['Lait', 'Pain', 'Tomates']) { await p.fill('.editor [data-k=add]', a); await p.keyboard.press('Enter'); }
  await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 30; c.height = 30; c.getContext('2d').fillRect(0, 0, 30, 30);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const cur = Editor.current; await App.addAttachment(cur.note, blob, 'image', { name: 'ticket.png' });
  });
  await p.waitForTimeout(600);
  await H.syncNow(p);
  await p.click('.editor [title="Partager avec une autre personne"]');
  await p.fill('.dialog input[type=email]', 'famille@gmail.com');
  await p.click('.dialog .d-foot >> text=Partager');
  await p.waitForSelector('.dialog >> text=famille@gmail.com');
  A(true, 'partage envoyé à famille@gmail.com');
  await p.click('.dialog .d-foot >> text=Fermer');
  await p.click('.editor .ed-toolbar >> text=Fermer');
  await H.syncNow(p);
  let st = await H.state();
  const shared = st.files.find((f) => f.space === 'drive');
  A(shared && shared.mimeType === 'application/vnd.mesnotes.note+json' && shared.perms[0].emailAddress === 'famille@gmail.com', 'fichier partagé créé dans le Drive du Boss');
  A(await p.isVisible('.card >> text=Partagée'), 'carte marquée « Partagée »');
  // La famille ajoute la note partagée (menu « Partagées avec moi »)
  const f = fam.page;
  await f.click('#menuBtn');
  await f.click('#sidebar >> text=Partagées avec moi');
  await f.click('text=Ajouter une note partagée');
  await f.click('.dialog .menu-item >> text=Liste de courses');
  await f.waitForTimeout(500);
  await H.syncNow(f);
  let fn = await H.notes(f);
  A(fn.length === 1 && fn[0].items.length === 3 && fn[0].sharedOwnerEmail === 'boss@gmail.com', 'la famille voit la liste du Boss');
  A(await f.evaluate(async (id) => !!(await DB.getBlob(id)), fn[0].attachments[0].id), 'la photo partagée est arrivée');
  // La famille coche le pain et ajoute du café (en magasin, sur le téléphone)
  await f.click('.card >> text=Liste de courses');
  await f.locator('.editor .item', { has: f.locator('[value="Pain"]') }).locator('input[type=checkbox]').click();
  await f.fill('.editor [data-k=add]', 'Café'); await f.keyboard.press('Enter');
  await f.waitForTimeout(600);
  await f.screenshot({ path: '/tmp/s4-famille.png' });
  await f.click('.editor .ed-toolbar >> text=Fermer');
  await H.syncNow(f); await H.syncNow(p);
  let bn = (await H.notes(p)).find((n) => n.type === 'shopping');
  A(bn.items.find((i) => i.text === 'Pain').checked && bn.items.some((i) => i.text === 'Café' && i.aisle === 'sucre'), 'le Boss voit le pain coché et le café ajouté par la famille');
  // Le Boss modifie aussi -> la famille le voit, éditeur ouvert mis à jour en direct
  await f.click('.card >> text=Liste de courses');
  await p.evaluate(async () => { const n = (await DB.allNotes()).find((x) => x.type === 'shopping'); n.items.push({ id: 'x1', text: 'Beurre', checked: false, aisle: 'frais' }); await App.saveNote(n); });
  await H.syncNow(p); await H.syncNow(f);
  await f.waitForTimeout(300);
  A(await f.isVisible('.editor [value="Beurre"]'), 'ajout du Boss visible en direct dans la liste ouverte sur le téléphone');
  await f.click('.editor .ed-toolbar >> text=Fermer');
  // Le Boss arrête de partager -> la note disparaît chez la famille
  await p.click('.card >> text=Liste de courses');
  await p.click('.editor [title="Partager avec une autre personne"]');
  await p.click('.dialog [title="Ne plus partager avec cette personne"]');
  await p.click('.dialog .d-foot >> text=Retirer');
  await p.waitForTimeout(400);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await H.syncNow(f);
  A((await H.notes(f)).length === 0, 'partage retiré : la note a disparu chez la famille');
  A((await H.notes(p)).length === 1, 'la note reste chez le Boss');
  A(boss.page.errors.length === 0 && fam.page.errors.length === 0, 'aucune erreur JavaScript');
  await b.close();
  console.log('s4 OK');
})().catch((e) => { console.error(e); process.exit(1); });

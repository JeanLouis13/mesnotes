// s3 : synchronisation entre deux appareils du même compte (PC + téléphone), hors ligne, conflit, photos, suppression.
const H = require('./helpers');
(async () => {
  await H.reset();
  const b = await H.launch();
  const A = H.assert;
  const pc = await H.device(b, { user: 'boss@gmail.com' });
  const tel = await H.device(b, { user: 'boss@gmail.com', ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } });
  await H.signIn(pc.page); await H.signIn(tel.page);
  // Création sur le PC -> apparaît sur le téléphone
  await pc.page.evaluate(async () => {
    const n = U.newNote('list'); n.title = 'Vacances'; n.items = [{ id: 'a', text: 'Passeport', checked: false }, { id: 'b', text: 'Chargeur', checked: false }];
    n.labels = ['Famille']; await App.saveNote(n);
  });
  await pc.page.evaluate(() => App.saveNote(Object.assign(U.newNote('text'), { title: 'Code portail', text: '1234' })));
  await H.syncNow(pc.page); await H.syncNow(tel.page);
  let t = await H.notes(tel.page);
  A(t.length === 2 && t.some((n) => n.title === 'Vacances' && n.items.length === 2), 'notes du PC arrivées sur le téléphone');
  A(await tel.page.isVisible('.card >> text=Passeport'), 'affichées sur le téléphone');
  // Photo ajoutée sur le téléphone -> arrive sur le PC
  await tel.page.evaluate(async () => {
    const n = (await DB.allNotes()).find((x) => x.title === 'Code portail');
    const c = document.createElement('canvas'); c.width = 50; c.height = 40; c.getContext('2d').fillStyle = 'red'; c.getContext('2d').fillRect(0, 0, 50, 40);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await App.addAttachment(n, blob, 'image', { name: 'portail.png' });
    await App.saveNote(n);
  });
  await H.syncNow(tel.page); await H.syncNow(pc.page); await pc.page.waitForTimeout(500);
  const hasBlob = await pc.page.evaluate(async () => { const n = (await DB.allNotes()).find((x) => x.title === 'Code portail'); return n.attachments.length === 1 && !!(await DB.getBlob(n.attachments[0].id)); });
  A(hasBlob, 'photo prise sur le téléphone récupérée sur le PC');
  let st = await H.state();
  A(st.files.every((f) => f.space === 'appDataFolder'), 'tout est rangé dans l\'espace caché du Drive');
  // Modification sur le téléphone en vrai clic -> PC
  await tel.page.locator('.card', { hasText: 'Vacances' }).locator('input[type=checkbox]').first().click();
  await tel.page.waitForTimeout(200);
  await H.syncNow(tel.page); await H.syncNow(pc.page);
  const pv = (await H.notes(pc.page)).find((n) => n.title === 'Vacances');
  A(pv.items.find((i) => i.text === 'Passeport').checked, 'case cochée sur le téléphone, cochée sur le PC');
  // Hors ligne sur le PC
  await pc.ctx.setOffline(true);
  await pc.page.evaluate(async () => { const n = (await DB.allNotes()).find((x) => x.title === 'Code portail'); n.text = '5678 (nouveau code)'; await App.saveNote(n); });
  await H.syncNow(pc.page);
  A(await pc.page.evaluate(() => Sync.state) === 'offline', 'PC hors ligne : état « hors ligne »');
  A(await pc.page.getAttribute('#syncBtn', 'title').then((x) => x.includes('en attente')), 'bulle : modifications en attente');
  // Pendant ce temps, le téléphone modifie la même note -> conflit
  await tel.page.evaluate(async () => { const n = (await DB.allNotes()).find((x) => x.title === 'Code portail'); n.text = '9999 (code du téléphone)'; await App.saveNote(n); });
  await H.syncNow(tel.page);
  await pc.ctx.setOffline(false);
  await H.syncNow(pc.page); await H.syncNow(tel.page);
  const pcN = await H.notes(pc.page); const telN = await H.notes(tel.page);
  const portails = pcN.filter((n) => n.title.startsWith('Code portail'));
  A(portails.length === 2 && portails.some((n) => n.text.startsWith('5678')) && portails.some((n) => n.text.startsWith('9999')), 'conflit : les deux versions sont gardées');
  A(telN.filter((n) => n.title.startsWith('Code portail')).length === 2, 'le téléphone voit aussi les deux versions');
  const copy = portails.find((n) => n.conflict);
  A(copy && copy.title.includes('autre version') && copy.attachments.length === 1, 'la copie garde la photo et porte la mention « autre version »');
  // Suppression définitive sur le PC -> disparaît du téléphone, fichiers supprimés du Drive
  await pc.page.evaluate(async (id) => { const n = await DB.getNote(id); await App.trash(n); }, copy.id);
  await pc.page.click('#sidebar >> text=Corbeille');
  await pc.page.click('text=Vider la corbeille');
  await pc.page.click('.dialog .d-foot >> text=Vider la corbeille');
  await pc.page.waitForTimeout(300);
  await H.syncNow(pc.page); await H.syncNow(tel.page);
  A((await H.notes(tel.page)).filter((n) => n.title.startsWith('Code portail')).length === 1, 'note supprimée sur le PC : disparue du téléphone');
  st = await H.state();
  A(st.files.filter((f) => f.name.startsWith('note-')).length === 2, 'Drive : 2 notes restantes');
  // Étiquette renommée sur le PC
  await pc.page.click('#sidebar >> text=Modifier les étiquettes');
  const inp = pc.page.locator('.dialog input[value=Famille]');
  await inp.fill('Famille Martin'); await inp.press('Tab');
  await pc.page.click('.dialog >> text=Terminé');
  await pc.page.waitForTimeout(300);
  await H.syncNow(pc.page); await H.syncNow(tel.page);
  A((await H.notes(tel.page)).find((n) => n.title === 'Vacances').labels[0] === 'Famille Martin', 'étiquette renommée sur le PC, renommée sur le téléphone');
  // Panne passagère de Google -> état erreur puis rattrapage
  await fetch(H.BASE + '/mock/fail?n=1');
  await pc.page.evaluate(async () => { const n = (await DB.allNotes()).find((x) => x.title === 'Vacances'); n.title = 'Vacances été'; await App.saveNote(n); });
  await H.syncNow(pc.page);
  A(await pc.page.evaluate(() => Sync.state) === 'error', 'panne Google : erreur signalée');
  await H.syncNow(pc.page); await H.syncNow(tel.page);
  A((await H.notes(tel.page)).some((n) => n.title === 'Vacances été'), 'synchronisation rattrapée au passage suivant');
  // Jeton expiré -> bandeau « Reconnecter »
  await tel.page.screenshot({ path: '/tmp/s3-tel.png' });
  A(pc.page.errors.length === 0 && tel.page.errors.length === 0, 'aucune erreur JavaScript');
  await b.close();
  console.log('s3 OK');
})().catch((e) => { console.error(e); process.exit(1); });

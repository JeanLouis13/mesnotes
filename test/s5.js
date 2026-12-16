// s5 : import Google Keep (Takeout .zip), sauvegarde / restauration, dessin, photo, enregistrement vocal.
const H = require('./helpers');
const fs = require('fs');
(async () => {
  await H.reset();
  const b = await H.launch();
  const A = H.assert;
  const { page: p } = await H.device(b);
  // Import Keep
  await p.click('#settingsBtn');
  await p.click('.dialog >> text=Importer mes notes Keep');
  A(await p.isVisible('.dialog >> text=takeout.google.com'), 'explications Takeout affichées');
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('.dialog .d-foot >> text=Choisir le fichier .zip')]);
  await chooser.setFiles('/tmp/keep/takeout-20261216.zip');
  await p.waitForSelector('.dialog >> text=/notes? importées?/');
  A(await p.isVisible('.dialog >> text=3 notes importées'), '3 notes importées (la note de la corbeille Keep est ignorée)');
  await p.click('.dialog .d-foot >> text=Fermer');
  let ns = await H.notes(p);
  const bric = ns.find((n) => n.title === 'Bricolage'); const noel = ns.find((n) => n.title === 'Liste Noël'); const photo = ns.find((n) => n.title === 'Photo plaque');
  A(bric.pinned && bric.color === 'yellow' && bric.labels[0] === 'Maison' && bric.text.includes('https://exemple.fr'), 'note Keep : épinglée, couleur, étiquette, lien');
  A(noel.type === 'list' && noel.archived && noel.color === 'darkblue' && noel.items[1].checked, 'liste Keep : éléments cochés, archivée, couleur');
  A(photo.attachments.length === 1 && await p.evaluate(async (id) => !!(await DB.getBlob(id)), photo.attachments[0].id), 'photo Keep importée');
  A(await p.isVisible('#sidebar >> text=Famille'), 'étiquettes Keep dans le menu');
  // ré-import : pas de doublon
  await p.click('#settingsBtn'); await p.click('.dialog >> text=Importer mes notes Keep');
  const [ch2] = await Promise.all([p.waitForEvent('filechooser'), p.click('.dialog .d-foot >> text=Choisir le fichier .zip')]);
  await ch2.setFiles('/tmp/keep/takeout-20261216.zip');
  await p.waitForSelector('.dialog >> text=/importée/');
  await p.waitForTimeout(500); const stTxt = await p.textContent('.dialog .d-body'); console.log(stTxt.slice(-200)); A(/0 note importée \(3 déjà présentes/.test(stTxt), 'ré-import : aucun doublon');
  await p.click('.dialog .d-foot >> text=Fermer');
  // Dessin (vrais gestes de souris)
  await p.click('.composer [title="Nouvelle note avec dessin"]');
  await p.waitForSelector('.draw-canvas');
  const box = await p.locator('.draw-canvas').boundingBox();
  await p.mouse.move(box.x + 100, box.y + 100); await p.mouse.down();
  for (let i = 0; i < 20; i++) await p.mouse.move(box.x + 100 + i * 15, box.y + 100 + Math.sin(i / 3) * 60);
  await p.mouse.up();
  await p.click('.draw-bar .pen >> nth=1');
  await p.mouse.move(box.x + 200, box.y + 300); await p.mouse.down(); await p.mouse.move(box.x + 500, box.y + 320); await p.mouse.up();
  await p.screenshot({ path: '/tmp/s5-dessin.png' });
  await p.click('.draw-bar >> text=Enregistrer');
  await p.waitForSelector('.editor .ed-atts img');
  await p.fill('.editor [data-k=title]', 'Mon dessin');
  // Enregistrement vocal (micro simulé)
  await p.click('.editor [title="Enregistrer un message vocal"]');
  await p.click('.rec-btn'); await p.waitForTimeout(1500); await p.click('.rec-btn');
  await p.waitForSelector('.editor audio');
  // Photo
  const pngPath = '/tmp/keep/photo.png';
  fs.writeFileSync(pngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const [ch3] = await Promise.all([p.waitForEvent('filechooser'), p.click('.editor [title="Ajouter une photo"]')]);
  await ch3.setFiles(pngPath);
  await p.waitForTimeout(800);
  await p.click('.editor .ed-toolbar >> text=Fermer');
  ns = await H.notes(p);
  const d = ns.find((n) => n.title === 'Mon dessin');
  const kinds = d.attachments.map((a) => a.kind).sort().join(',');
  A(kinds === 'audio,drawing,image', 'dessin + vocal + photo dans la même note (' + kinds + ')');
  const aud = d.attachments.find((a) => a.kind === 'audio');
  A(aud.duration > 1 && /audio\/(mp4|webm)/.test(aud.mime), 'enregistrement de ' + aud.duration.toFixed(1) + ' s au format ' + aud.mime);
  // Visionneuse : dessiner sur la photo
  await p.locator('.card', { hasText: 'Mon dessin' }).click();
  await p.locator('.editor .ed-atts img').first().click();
  A(await p.isVisible('.viewer'), 'visionneuse ouverte');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  // Sauvegarde puis restauration dans un autre navigateur
  const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => { App.settings(); document.querySelector('.dialog button[title^="Télécharger un fichier"]').click(); })]);
  const bpath = '/tmp/keep/' + dl.suggestedFilename();
  await dl.saveAs(bpath);
  const bk = JSON.parse(fs.readFileSync(bpath, 'utf8'));
  A(bk.format === 'mesnotes-backup' && bk.notes.length === 4 && bk.notes.some((n) => n.attachments.some((a) => a.data)), 'sauvegarde téléchargée (' + dl.suggestedFilename() + ')');
  const other = await H.device(b);
  await other.page.click('#settingsBtn'); await other.page.click('.dialog >> text=Restaurer une sauvegarde');
  const [ch4] = await Promise.all([other.page.waitForEvent('filechooser'), other.page.click('.dialog .d-foot >> text=Choisir le fichier')]);
  await ch4.setFiles(bpath);
  await other.page.waitForSelector('.dialog >> text=/importée/');
  const on = await H.notes(other.page);
  A(on.length === 4 && on.find((n) => n.title === 'Mon dessin').attachments.length === 3, 'sauvegarde restaurée sur un autre appareil, avec photos et vocal');
  A(p.errors.length === 0 && other.page.errors.length === 0, 'aucune erreur JavaScript');
  await b.close();
  console.log('s5 OK');
})().catch((e) => { console.error(e); process.exit(1); });

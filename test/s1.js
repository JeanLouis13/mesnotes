// s1 : notes, listes, couleurs, étiquettes, épingle, recherche, archives, corbeille (vrais clics), persistance.
const H = require('./helpers');
(async () => {
  await H.reset();
  const b = await H.launch();
  const { page } = await H.device(b);
  const A = H.assert;
  // Note texte
  await page.click('.composer .ph');
  await page.fill('.editor [data-k=title]', 'Idées cadeaux');
  await page.fill('.editor [data-k=text]', 'Livre de cuisine\nÉcharpe');
  await page.click('.editor .ed-toolbar >> text=Fermer');
  await page.waitForSelector('.card');
  A((await page.textContent('.card')).includes('Idées cadeaux'), 'note texte créée et affichée');
  // Note vide abandonnée
  await page.click('.composer .ph');
  await page.keyboard.press('Escape');
  A((await H.notes(page)).length === 1, 'note vide fermée = pas enregistrée');
  // Liste à cocher
  await page.click('.composer [title^="Nouvelle liste à cocher"]');
  await page.fill('.editor [data-k=title]', 'À faire');
  await page.click('.editor [data-k=add]');
  await page.keyboard.type('Appeler le garage');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Payer la cantine');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Arroser');
  let n = (await H.notes(page)).find((x) => x.title === 'À faire');
  await page.waitForTimeout(600);
  n = (await H.notes(page)).find((x) => x.title === 'À faire');
  A(n && n.items.length === 3 && n.items[1].text === 'Payer la cantine', 'liste : 3 éléments saisis au clavier (Entrée)');
  await page.locator('.editor .item input[type=checkbox]').first().click();
  await page.waitForTimeout(600);
  n = (await H.notes(page)).find((x) => x.title === 'À faire');
  A(n.items.find((i) => i.text === 'Appeler le garage').checked, 'élément coché');
  A(await page.isVisible('.editor >> text=1 élément coché'), 'élément coché rangé en bas');
  // couleur
  await page.click('.editor .ed-toolbar [title="Couleur de la note"]');
  await page.click('.popover .swatch[title=Menthe]');
  // étiquette
  await page.click('.editor .ed-toolbar [title="Étiquettes"]');
  await page.fill('.dialog input.inp', 'Maison');
  await page.keyboard.press('Enter');
  await page.click('.dialog >> text=Terminé');
  await page.click('.editor .ed-toolbar >> text=Fermer');
  await page.waitForTimeout(300);
  n = (await H.notes(page)).find((x) => x.title === 'À faire');
  A(n.color === 'green' && n.labels.includes('Maison'), 'couleur et étiquette enregistrées');
  A(await page.isVisible('#sidebar >> text=Maison'), 'étiquette visible dans le menu');
  // cocher depuis la carte
  const card = page.locator('.card', { hasText: 'À faire' });
  await card.locator('input[type=checkbox]').first().click();
  await page.waitForTimeout(300);
  n = (await H.notes(page)).find((x) => x.title === 'À faire');
  A(n.items.filter((i) => i.checked).length === 2, 'coché directement sur la carte');
  // épingler
  await card.hover();
  await card.locator('.pin').click();
  await page.waitForTimeout(300);
  A(await page.isVisible('text=Épinglées'), 'section Épinglées affichée');
  // recherche
  await page.fill('#search', 'cantine');
  await page.waitForTimeout(300);
  A((await page.locator('.card').count()) === 1, 'recherche « cantine » : 1 résultat');
  await page.click('#searchClear');
  // menu étiquette
  await page.click('#sidebar >> text=Maison');
  A((await page.locator('.card').count()) === 1, 'filtre par étiquette');
  await page.click('#sidebar >> text=Notes');
  // archive via clic droit
  await page.locator('.card', { hasText: 'Idées cadeaux' }).click({ button: 'right' });
  await page.click('.popover >> text=Archiver');
  await page.waitForTimeout(300);
  A((await page.locator('.card').count()) === 1, 'note archivée disparaît de l\'accueil');
  await page.click('#sidebar >> text=Archives');
  A((await page.locator('.card').count()) === 1, 'visible dans Archives');
  await page.click('#sidebar >> text=Notes');
  // corbeille + annuler
  await page.locator('.card', { hasText: 'À faire' }).click({ button: 'right' });
  await page.click('.popover >> text=Supprimer');
  await page.waitForTimeout(300);
  A((await page.locator('.card').count()) === 0, 'note mise à la corbeille');
  await page.locator('.toast').last().locator('text=Annuler').click();
  await page.waitForTimeout(300);
  A((await page.locator('.card').count()) === 1, 'Annuler la remet');
  // texte -> liste
  await page.click('#sidebar >> text=Archives');
  await page.locator('.card', { hasText: 'Idées cadeaux' }).click();
  await page.click('.editor [title="Plus d\'actions"]');
  await page.click('.popover >> text=Transformer en liste à cocher');
  await page.waitForTimeout(500);
  n = (await H.notes(page)).find((x) => x.title === 'Idées cadeaux');
  A(n.type === 'list' && n.items.length === 2, 'texte transformé en liste');
  await page.keyboard.press('Escape');
  // persistance après rechargement
  await page.reload(); await page.waitForSelector('.composer');
  A((await H.notes(page)).length === 2, 'notes toujours là après rechargement');
  // aide F1 et paramètres
  await page.keyboard.press('F1');
  A(await page.isVisible('.dialog >> text=Aide de MesNotes'), 'aide F1');
  await page.keyboard.press('Escape');
  await page.click('#settingsBtn');
  A(await page.isVisible('.dialog >> text=Importer mes notes Keep'), 'paramètres');
  await page.click('.dialog .seg >> text=Sombre');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: '/tmp/s1-dark.png' });
  A(page.errors.length === 0, 'aucune erreur JavaScript');
  await b.close();
  console.log('s1 OK');
})().catch((e) => { console.error(e); process.exit(1); });

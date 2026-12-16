// s2 : liste de courses, recette -> courses, suivi d'entretien + rappels Google Agenda (faux Google).
const H = require('./helpers');
(async () => {
  await H.reset();
  const b = await H.launch();
  const { page } = await H.device(b, { user: 'boss@gmail.com' });
  const A = H.assert;
  await H.signIn(page);
  A(await page.evaluate(() => G.user.email) === 'boss@gmail.com', 'connecté au faux compte Google');
  // --- Courses ---
  await page.click('.composer [title="Nouvelle liste de courses"]');
  for (const a of ['Lait', 'Baguette', 'Pommes', 'Liquide vaisselle', 'Truc bizarre']) { await page.fill('.editor [data-k=add]', a); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(600);
  let s = (await H.notes(page)).find((n) => n.type === 'shopping');
  A(s.items.length === 5, '5 articles ajoutés');
  const ai = Object.fromEntries(s.items.map((i) => [i.text, i.aisle]));
  A(ai.Lait === 'frais' && ai.Baguette === 'boulangerie' && ai.Pommes === 'fruits' && ai['Liquide vaisselle'] === 'maison' && ai['Truc bizarre'] === 'autre', 'articles rangés par rayon');
  A(await page.isVisible('.editor .aisle-head >> text=Fruits et légumes'), 'titres de rayon affichés');
  // changer le rayon de « Truc bizarre »
  await page.locator('.editor .item', { has: page.locator('[value="Truc bizarre"]') }).locator('select').selectOption('epicerie');
  await page.waitForTimeout(500);
  s = (await H.notes(page)).find((n) => n.type === 'shopping');
  A(s.items.find((i) => i.text === 'Truc bizarre').aisle === 'epicerie', 'rayon modifié à la main');
  // cocher 2 articles
  await page.locator('.editor .item', { has: page.locator('[value="Lait"]') }).locator('input[type=checkbox]').click();
  await page.locator('.editor .item', { has: page.locator('[value="Pommes"]') }).locator('input[type=checkbox]').click();
  await page.waitForTimeout(500);
  A(await page.isVisible('.editor >> text=Dans le panier (2)'), '2 articles dans le panier');
  await page.click('.editor >> text=Tout décocher');
  await page.waitForTimeout(500);
  s = (await H.notes(page)).find((n) => n.type === 'shopping');
  A(s.items.every((i) => !i.checked) && s.shop.history.length >= 2, 'Tout décocher + historique des achats');
  // re-saisie d'un article existant -> pas de doublon
  await page.fill('.editor [data-k=add]', 'lait'); await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  s = (await H.notes(page)).find((n) => n.type === 'shopping');
  A(s.items.length === 5, 'pas de doublon pour « lait »');
  // rayon mémorisé : un article déjà classé à la main garde son rayon
  await page.locator('.editor .item', { has: page.locator('[value="Truc bizarre"]') }).locator('.del').click();
  await page.fill('.editor [data-k=add]', 'Truc bizarre'); await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  s = (await H.notes(page)).find((n) => n.type === 'shopping');
  A(s.items.find((i) => i.text === 'Truc bizarre').aisle === 'epicerie', 'rayon mémorisé pour les prochaines fois');
  await page.screenshot({ path: '/tmp/s2-courses.png' });
  await page.click('.editor .ed-toolbar >> text=Fermer');

  // --- Recette ---
  await page.click('.composer [title="Nouvelle recette"]');
  await page.fill('.editor [data-k=title]', 'Crêpes');
  await page.fill('.editor [data-k=r-serv]', '4');
  await page.fill('.editor [data-k=r-prep]', '10 min');
  for (const ing of ['250 g de farine', '4 œufs', '½ litre de lait', '1 pincée de sel']) { await page.fill('.editor [data-k=add]', ing); await page.waitForTimeout(50); }
  await page.waitForTimeout(300);
  await page.waitForTimeout(500); let r = (await H.notes(page)).find((n) => n.type === 'recipe');
  A(r.recipe.ingredients.length === 4, '4 ingrédients saisis');
  await page.click('.editor >> text=＋ Ajouter une étape');
  await page.keyboard.type('Mélanger la farine et les œufs.');
  await page.click('.editor >> text=＋ Ajouter une étape');
  await page.keyboard.type('Ajouter le lait petit à petit.');
  await page.click('.editor .tabs >> text=Cuisiner');
  await page.click('.editor .stepper [title="Une personne de plus"]');
  await page.click('.editor .stepper [title="Une personne de plus"]');
  A(await page.isVisible('.editor .ing-list >> text=375 g de farine'), 'quantités recalculées pour 6 personnes (375 g)');
  A(await page.isVisible('.editor .ing-list >> text=6 œufs'), '6 œufs pour 6 personnes');
  await page.screenshot({ path: '/tmp/s2-recette.png' });
  await page.click('.editor >> text=Ajouter à ma liste de courses');
  await page.locator('.dialog .check', { hasText: 'Sel' }).locator('input').uncheck();
  await page.click('.dialog .d-foot >> text=Ajouter');
  await page.waitForTimeout(500);
  s = (await H.notes(page)).find((n) => n.type === 'shopping');
  const added = s.items.map((i) => i.text);
  A(added.includes('Farine (375 g)') && added.includes('Œufs (6)') && !added.some((t) => /^Sel/.test(t)), 'ingrédients ajoutés à la liste de courses (sauf le sel décoché)');
  A(s.items.find((i) => i.text === 'Farine (375 g)').aisle === 'epicerie' && s.items.find((i) => i.text === 'Œufs (6)').aisle === 'frais', 'ingrédients rangés au bon rayon');
  await page.click('.editor .ed-toolbar >> text=Fermer');

  // --- Entretien ---
  await page.click('.composer [title="Nouveau suivi d\'entretien"]');
  await page.fill('.editor [data-k=title]', 'Clio');
  await page.fill('.editor [data-k=m-brand]', 'Renault Clio IV');
  await page.fill('.editor [data-k=m-km]', '84000');
  await page.click('.editor >> text=Prévoir le prochain entretien');
  await page.fill('.editor [data-k=d-label]', 'Vidange');
  await page.fill('.editor [data-k=d-date]', '2027-03-01');
  await page.fill('.editor [data-k=d-km]', '90000');
  await page.waitForTimeout(500);
  let m = (await H.notes(page)).find((n) => n.type === 'maintenance');
  A(m.maint.due && m.maint.due.date === '2027-03-01' && m.reminders.due, 'échéance + rappel créés');
  await page.click('.editor >> text=Ajouter une garantie');
  await page.fill('.editor [data-k=w-end]', '2027-06-30');
  await page.click('.editor >> text=Ajouter une intervention');
  await page.fill('.editor [data-k=l-op]', 'Pneus avant');
  await page.fill('.editor [data-k=l-cost]', '180.50');
  await page.fill('.editor [data-k=l-km]', '84500');
  await page.click('.editor .box >> text=Enregistrer');
  await page.waitForTimeout(400);
  await page.click('.editor >> text=C\'est fait');
  await page.fill('.editor [data-k=l-cost]', '89');
  await page.fill('.editor [data-k=l-km]', '85000');
  await page.click('.editor .box >> text=Enregistrer');
  await page.waitForTimeout(600);
  m = (await H.notes(page)).find((n) => n.type === 'maintenance');
  A(m.maint.log.length === 2 && m.maint.km === 85000, '2 interventions, kilométrage mis à jour');
  A(m.maint.due.date.startsWith('20') && m.maint.due.date !== '2027-03-01', 'vidange faite -> prochaine échéance reprogrammée (' + m.maint.due.date + ')');
  A(await page.isVisible('.editor .log >> text=269,50'), 'total des coûts affiché');
  await page.screenshot({ path: '/tmp/s2-entretien.png', fullPage: true });
  await page.click('.editor .ed-toolbar >> text=Fermer');

  // --- Rappel simple sur une note ---
  await page.click('.composer .ph');
  await page.fill('.editor [data-k=title]', 'Appeler maman');
  await page.click('.editor [title="Rappel (dans Google Agenda)"]');
  await page.click('.dialog >> text=Demain 8:00');
  await page.click('.dialog >> text=Enregistrer');
  await page.click('.editor .ed-toolbar >> text=Fermer');
  await H.syncNow(page);
  let st = await H.state();
  const titles = st.events.map((e) => e.summary).sort();
  A(st.events.length === 3, '3 événements dans Google Agenda : ' + titles.join(' | '));
  A(titles.some((t) => t === 'Clio : Vidange') && titles.some((t) => t.startsWith('Fin de garantie')) && titles.includes('Appeler maman'), 'titres des événements corrects');
  const ev = st.events.find((e) => e.summary === 'Appeler maman');
  A(/#note=/.test(ev.description) && ev.reminders.overrides[0].method === 'popup', 'événement avec lien vers la note et notification');
  // suppression du rappel -> événement supprimé
  await page.locator('.card', { hasText: 'Appeler maman' }).click();
  await page.click('.editor .chip >> text=/demain/');
  await page.click('.dialog >> text=Supprimer le rappel');
  await page.click('.editor .ed-toolbar >> text=Fermer');
  await H.syncNow(page);
  st = await H.state();
  A(st.events.length === 2 && !st.events.some((e) => e.summary === 'Appeler maman'), 'rappel supprimé -> événement retiré de l\'Agenda');
  // vue Rappels
  await page.click('#sidebar >> text=Rappels');
  A((await page.locator('.card').count()) === 1, 'vue Rappels : la fiche entretien');
  await page.click('#sidebar >> text=Notes');
  await page.screenshot({ path: '/tmp/s2-accueil.png' });
  A(page.errors.length === 0, 'aucune erreur JavaScript');
  await b.close();
  console.log('s2 OK');
})().catch((e) => { console.error(e); process.exit(1); });

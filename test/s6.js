// s6 : écrans téléphone (menu, bouton +, éditeur) et ouverture hors ligne (service worker, installation).
const H = require('./helpers');
(async () => {
  await H.reset();
  const b = await H.launch();
  const A = H.assert;
  // Téléphone (taille Samsung Galaxy)
  const { page: m } = await H.device(b, { ctx: { viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
  await m.evaluate(async () => {
    const mk = async (o) => { const n = Object.assign(U.newNote(o.type || 'text'), o); await App.saveNote(n); };
    await mk({ title: 'Courses samedi', type: 'shopping', color: 'green', items: [{ id: '1', text: 'Lait', checked: false, aisle: 'frais' }, { id: '2', text: 'Pommes', checked: false, aisle: 'fruits' }, { id: '3', text: 'Pain', checked: true, aisle: 'boulangerie' }], shop: { history: [] } });
    await mk({ title: 'Clio', type: 'maintenance', maint: { category: 'voiture', brand: 'Renault Clio IV', km: 85000, log: [{ id: 'l', date: '2026-11-02', op: 'Vidange', cost: 89 }], due: { label: 'Contrôle technique', date: '2027-01-10' }, warranty: null } });
    await mk({ title: 'Crêpes', type: 'recipe', color: 'orange', recipe: { servings: 4, prep: '10 min', cook: '20 min', category: 'Dessert', ingredients: [{ id: 'a', text: '250 g de farine' }, { id: 'b', text: '4 œufs' }], steps: [] } });
    await mk({ title: 'Code wifi', text: 'MaBox-1234\nmot de passe sur la box', color: 'yellow', pinned: true });
  });
  await m.waitForTimeout(300);
  await m.screenshot({ path: '/tmp/s6-mobile-accueil.png' });
  A(await m.isVisible('#fab'), 'bouton ＋ visible sur téléphone');
  A(await m.isVisible('#syncBtn') && await m.isVisible('#accountBtn'), 'nuage et compte visibles dans la barre du haut');
  const sb = await m.locator('#search').boundingBox();
  A(sb.width > 150, 'barre de recherche assez large (' + Math.round(sb.width) + ' px)');
  await m.click('#menuBtn');
  await m.waitForTimeout(300);
  await m.screenshot({ path: '/tmp/s6-mobile-menu.png' });
  A(await m.isVisible('#sidebar >> text=Paramètres'), 'menu latéral avec Paramètres et Aide');
  await m.click('.side-scrim', { position: { x: 360, y: 400 } });
  await m.click('#fab');
  A(await m.isVisible('.popover >> text=Liste de courses'), 'menu du bouton ＋');
  await m.click('.popover >> text=Note');
  await m.fill('.editor [data-k=title]', 'Test téléphone');
  await m.screenshot({ path: '/tmp/s6-mobile-editeur.png' });
  const tb = await m.locator('.ed-toolbar').boundingBox();
  const fermer = await m.locator('.ed-toolbar >> text=Fermer').boundingBox();
  A(fermer && fermer.x + fermer.width <= 384 && fermer.y >= tb.y, 'bouton Fermer visible dans la barre (sans débordement)');
  await m.click('.ed-toolbar >> text=Fermer');
  await m.locator('.card', { hasText: 'Courses samedi' }).click();
  await m.screenshot({ path: '/tmp/s6-mobile-courses.png' });
  await m.keyboard.press('Escape');
  A(m.errors.length === 0, 'aucune erreur JavaScript (téléphone)');

  // Hors ligne : la vraie configuration, service worker actif
  const ctx = await b.newContext({ locale: 'fr-FR' });
  const p = await ctx.newPage();
  await p.goto(H.BASE + '/');
  await p.waitForSelector('.composer');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await p.waitForSelector('.composer');
  await p.evaluate(async () => { const n = U.newNote('text'); n.title = 'Écrit hors ligne ?'; await App.saveNote(n); });
  await ctx.setOffline(true);
  await p.reload();
  await p.waitForSelector('.card >> text=Écrit hors ligne ?', { timeout: 5000 });
  A(true, 'appli rechargée SANS Internet : elle s\'ouvre et les notes sont là');
  const man = await p.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  A(man.name === 'MesNotes' && man.icons.length === 4 && man.display === 'standalone', 'fichier d\'installation (manifest) correct, disponible hors ligne');
  A(await p.isVisible('.banner >> text=pas encore mise en place'), 'sans réglages Google : message clair, l\'appli marche en local');
  await ctx.setOffline(false);
  await b.close();
  console.log('s6 OK');
})().catch((e) => { console.error(e); process.exit(1); });

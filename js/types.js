// Données propres aux listes de courses, suivis d'entretien et recettes.
const T = (() => {
  // ---------- Rayons ----------
  const AISLES = [
    { id: 'fruits', ico: '🍎', name: 'Fruits et légumes' },
    { id: 'boulangerie', ico: '🥖', name: 'Boulangerie' },
    { id: 'frais', ico: '🧀', name: 'Crèmerie et frais' },
    { id: 'viande', ico: '🥩', name: 'Boucherie, poissonnerie' },
    { id: 'epicerie', ico: '🥫', name: 'Épicerie salée' },
    { id: 'sucre', ico: '🍪', name: 'Épicerie sucrée' },
    { id: 'boissons', ico: '🧃', name: 'Boissons' },
    { id: 'surgeles', ico: '🧊', name: 'Surgelés' },
    { id: 'hygiene', ico: '🧴', name: 'Hygiène et beauté' },
    { id: 'maison', ico: '🧽', name: 'Entretien de la maison' },
    { id: 'animaux', ico: '🐾', name: 'Bébé et animaux' },
    { id: 'autre', ico: '🛒', name: 'Autres' },
  ];
  const aisleOf = (id) => AISLES.find((a) => a.id === id) || AISLES[AISLES.length - 1];
  const KW = {
    fruits: 'pomme poire banane orange citron clementine mandarine kiwi fraise framboise myrtille raisin ananas mangue peche abricot prune cerise melon pasteque avocat tomate salade laitue mache roquette epinard carotte poireau oignon echalote ail pomme de terre patate courgette aubergine poivron concombre radis champignon chou brocoli haricot vert petit pois navet celeri fenouil potiron courge citrouille betterave artichaut asperge persil ciboulette basilic coriandre menthe thym herbe gingembre endive legume fruit',
    boulangerie: 'pain baguette brioche croissant pain de mie biscotte viennoiserie tortilla wrap pita',
    frais: 'lait beurre creme fromage yaourt yaourts yoghourt oeuf oeufs emmental gruyere comte camembert mozzarella parmesan feta chevre raclette fromage blanc petit suisse skyr margarine jambon blanc lardons pate fraiche pates fraiches quiche pizza fraiche houmous tarama compote fraiche dessert creme',
    viande: 'viande poulet boeuf steak hache veau porc agneau dinde canard saucisse merguez chipolata cote filet roti escalope jambon saucisson poisson saumon cabillaud thon frais crevette moule colin truite sardine fruits de mer',
    epicerie: 'pates riz semoule quinoa lentille pois chiche farine huile vinaigre sel poivre epice moutarde mayonnaise ketchup sauce conserve thon sardines boite soupe bouillon cube olive cornichon chips apero biscuit apero mais haricots rouges puree flocons chapelure levure',
    sucre: 'sucre chocolat cafe the infusion confiture miel nutella pate a tartiner biscuit gateau cereales compote bonbon cacao madeleine sirop',
    boissons: 'eau jus soda coca limonade biere vin cidre champagne sirop lait vegetal boisson',
    surgeles: 'surgele surgeles glace frites poisson pane legumes surgeles pizza surgelee nuggets',
    hygiene: 'savon gel douche shampoing shampooing dentifrice brosse a dents deodorant coton rasoir mouchoir papier toilette serviette hygienique tampon creme solaire maquillage',
    maison: 'lessive adoucissant liquide vaisselle eponge javel nettoyant sac poubelle essuie tout papier alu film alimentaire pile ampoule allumette produit',
    animaux: 'couche lingette bebe petit pot croquette chat chien litiere patee',
  };
  const norm = (s) => String(s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();
  const KW_LIST = [];
  for (const [aisle, words] of Object.entries(KW)) {
    // expressions de plusieurs mots d'abord
    const multi = ['pomme de terre', 'haricot vert', 'petit pois', 'pain de mie', 'fromage blanc', 'petit suisse', 'jambon blanc', 'fruits de mer', 'pate a tartiner', 'gel douche', 'brosse a dents', 'papier toilette', 'liquide vaisselle', 'sac poubelle', 'essuie tout', 'papier alu', 'film alimentaire', 'creme solaire', 'petit pot', 'lait vegetal', 'poisson pane', 'haricots rouges', 'pois chiche'];
    for (const m of multi) if (words.includes(m)) KW_LIST.push([m, aisle]);
    for (const w of words.split(' ')) if (w.length > 2) KW_LIST.push([w, aisle]);
  }
  KW_LIST.sort((a, b) => b[0].length - a[0].length);
  function guessAisle(text, history) {
    const n = norm(text);
    if (!n) return 'autre';
    if (history) { const h = history.find((x) => norm(x.text) === n); if (h && h.aisle) return h.aisle; }
    const words = ' ' + n + ' ';
    for (const [k, a] of KW_LIST) {
      if (words.includes(' ' + k + ' ') || words.includes(' ' + k + 's ') || words.includes(' ' + k + 'x ')) return a;
    }
    return 'autre';
  }

  // ---------- Entretien ----------
  const MAINT_CATS = [
    { id: 'voiture', ico: '🚗', name: 'Voiture', km: true },
    { id: 'moto', ico: '🏍', name: 'Moto / scooter', km: true },
    { id: 'chaudiere', ico: '🔥', name: 'Chaudière / chauffage' },
    { id: 'clim', ico: '❄️', name: 'Climatisation / pompe à chaleur' },
    { id: 'electromenager', ico: '🧺', name: 'Électroménager' },
    { id: 'maison', ico: '🏠', name: 'Maison' },
    { id: 'jardin', ico: '🌳', name: 'Jardin / piscine' },
    { id: 'informatique', ico: '💻', name: 'Informatique / multimédia' },
    { id: 'autre', ico: '🔧', name: 'Autre' },
  ];
  const catOf = (id) => MAINT_CATS.find((c) => c.id === id) || MAINT_CATS[MAINT_CATS.length - 1];
  const REPEATS = [
    { v: 0, name: 'Pas de répétition' }, { v: 3, name: 'Tous les 3 mois' }, { v: 6, name: 'Tous les 6 mois' },
    { v: 12, name: 'Tous les ans' }, { v: 24, name: 'Tous les 2 ans' }, { v: 36, name: 'Tous les 3 ans' }, { v: 60, name: 'Tous les 5 ans' },
  ];
  const addMonths = (iso, m) => { const d = new Date(iso + 'T12:00:00'); const day = d.getDate(); d.setMonth(d.getMonth() + m); if (d.getDate() < day) d.setDate(0); return d.toISOString().slice(0, 10); };
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const at9 = (iso) => new Date(iso + 'T09:00:00').getTime();
  const fmtDay = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const fmtShortDay = (iso) => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const fmtKm = (k) => (k || k === 0) ? Number(k).toLocaleString('fr-FR') + ' km' : '';
  const fmtEur = (v) => (v || v === 0) && v !== '' ? Number(v).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) : '';
  const daysUntil = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000);

  // Met à jour les rappels Agenda d'une fiche d'entretien
  function maintReminders(n, setReminder) {
    const m = n.maint || {};
    const name = n.title || catOf(m.category).name;
    if (m.due && m.due.date) setReminder(n, 'due', { at: at9(m.due.date), repeat: 'none', title: `${name} : ${m.due.label || 'entretien à prévoir'}` });
    else setReminder(n, 'due', null);
    if (m.warranty && m.warranty.end) {
      const d = addMonths(m.warranty.end, -1);
      setReminder(n, 'warranty', { at: at9(d), repeat: 'none', title: `Fin de garantie dans 1 mois : ${name}` });
    } else setReminder(n, 'warranty', null);
  }

  // ---------- Recettes ----------
  const RECIPE_CATS = ['Apéritif', 'Entrée', 'Plat', 'Accompagnement', 'Dessert', 'Gâteau', 'Petit-déjeuner', 'Sauce', 'Boisson', 'Autre'];
  const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  const UNITS = ['kg', 'litres', 'litre', 'g', 'mg', 'l', 'cl', 'ml', 'dl', 'c. à soupe', 'c. à café', 'c.à.s', 'c.à.c', 'cs', 'cc', 'cuillères à soupe', 'cuillère à soupe', 'cuillères à café', 'cuillère à café',
    'pincées', 'pincée', 'sachets', 'sachet', 'tranches', 'tranche', 'gousses', 'gousse', 'boîtes', 'boîte', 'pots', 'pot', 'verres', 'verre', 'bottes', 'botte', 'brins', 'brin', 'feuilles', 'feuille', 'tasses', 'tasse', 'noix', 'filets', 'filet', 'morceaux', 'morceau', 'branches', 'branche', 'paquets', 'paquet', 'briques', 'brique', 'rouleaux', 'rouleau', 'pièces', 'pièce'];
  // « 200 g de farine » => { qty: 200, unit: 'g', name: 'farine' }
  function parseIng(text) {
    const s = String(text || '').trim();
    const m = /^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|[½¼¾⅓⅔])(\s*[½¼¾⅓⅔])?\s*(.*)$/.exec(s);
    if (!m) return { qty: null, unit: '', name: s, text: s };
    let qty;
    if (FRAC[m[1]] !== undefined) qty = FRAC[m[1]];
    else if (m[1].includes('/')) { const [a, b] = m[1].split('/').map((x) => parseFloat(x.replace(',', '.'))); qty = b ? a / b : a; }
    else qty = parseFloat(m[1].replace(',', '.'));
    if (m[2]) qty += FRAC[m[2].trim()] || 0;
    let rest = m[3]; let unit = '';
    const low = rest.toLowerCase();
    for (const u of UNITS) {
      if (low.startsWith(u) && (low.length === u.length || /[\s.']/.test(low[u.length]))) { unit = rest.slice(0, u.length); rest = rest.slice(u.length).trim(); break; }
    }
    rest = rest.replace(/^(de |d'|d’)\s*/i, '');
    return { qty, unit, name: rest, text: s };
  }
  function fmtQty(q) {
    if (q === null || q === undefined || isNaN(q)) return '';
    const r = Math.round(q * 100) / 100;
    const whole = Math.floor(r); const frac = r - whole;
    const near = (x) => Math.abs(frac - x) < 0.03;
    const f = near(0.5) ? '½' : near(0.25) ? '¼' : near(0.75) ? '¾' : near(1 / 3) ? '⅓' : near(2 / 3) ? '⅔' : null;
    if (r >= 10) return String(Math.round(r));
    if (f) return (whole ? whole : '') + f;
    return String(Math.round(r * 10) / 10).replace('.', ',');
  }
  // Sans unité (œufs, citrons…), on arrondit à des quantités réalistes
  function roundCount(q, unit) {
    if (unit) return q;
    if (q < 1) return Math.max(0.25, Math.round(q * 4) / 4);
    if (q < 3) return Math.round(q * 2) / 2;
    return Math.round(q);
  }
  function scaleIng(text, factor) {
    const p = parseIng(text);
    if (p.qty === null || factor === 1) return text;
    p.qty = roundCount(p.qty * factor, p.unit) / factor;
    const rest = String(text).trim().replace(/^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|[½¼¾⅓⅔])(\s*[½¼¾⅓⅔])?\s*/, '');
    return fmtQty(p.qty * factor) + ' ' + rest;
  }
  // Texte pour la liste de courses : « farine (200 g) »
  function shopText(text, factor) {
    const p = parseIng(text);
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    if (p.qty === null) return cap(p.name);
    const q = fmtQty(roundCount(p.qty * factor, p.unit));
    const name = p.name || p.text;
    return `${name.charAt(0).toUpperCase() + name.slice(1)} (${q}${p.unit ? ' ' + p.unit : ''})`;
  }

  return { AISLES, aisleOf, guessAisle, norm, MAINT_CATS, catOf, REPEATS, addMonths, today, at9, fmtDay, fmtShortDay, fmtKm, fmtEur, daysUntil,
    maintReminders, RECIPE_CATS, parseIng, scaleIng, shopText, fmtQty };
})();

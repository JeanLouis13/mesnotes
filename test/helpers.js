// Outils communs aux tests (Playwright + Chrome).
const { chromium } = require('playwright');
const PORT = Number(process.env.PORT || 8765);
const BASE = `http://localhost:${PORT}`;

async function launch() {
  return chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--lang=fr-FR'] });
}
// Un « appareil » = un contexte de navigateur avec son propre stockage
async function device(browser, opts = {}) {
  const ctx = await browser.newContext(Object.assign({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 1280, height: 860 }, permissions: ['notifications', 'microphone', 'clipboard-read', 'clipboard-write'] }, opts.ctx || {}));
  const cfg = opts.mock === false ? null : `window.MESNOTES_CONFIG = { CLIENT_ID: '', API_KEY: '', APP_ID: '', API_BASE: '${BASE}', MOCK: true, NO_SW: ${opts.sw ? 'false' : 'true'}, MOCK_USER: '${opts.user || 'moi@exemple.fr'}' };`;
  if (cfg) await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: cfg }));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => { page.errors.push(e.message); console.log('  [erreur page]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::/.test(m.text())) { page.errors.push(m.text()); console.log('  [console]', m.text()); } });
  await page.goto(BASE + '/');
  await page.waitForSelector('#composer .composer');
  return { ctx, page };
}
async function signIn(page) {
  await page.evaluate(async () => { await G.signIn(); App.render(); });
  await syncNow(page);
}
async function syncNow(page) {
  await page.evaluate(async () => { await Sync.run(); });
  await page.waitForTimeout(150);
}
const notes = (page) => page.evaluate(async () => (await DB.allNotes()).filter((n) => !n.deletedForever));
const state = async () => (await fetch(BASE + '/mock/state')).json();
const reset = () => fetch(BASE + '/mock/reset');
function assert(cond, msg) { if (!cond) throw new Error('ÉCHEC : ' + msg); console.log('  ✓', msg); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { launch, device, signIn, syncNow, notes, state, reset, assert, sleep, BASE };

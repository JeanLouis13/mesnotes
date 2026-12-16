// Faux Google (Drive + Agenda) pour tester la synchronisation sans compte réel,
// et serveur des fichiers de l'appli. Usage : node mock-server.js <dossier_app> <port>
const http = require('http');
const fs = require('fs');
const path = require('path');

const APP = path.resolve(process.argv[2] || '../app');
const PORT = Number(process.argv[3] || 8765);
let files = new Map(); let events = new Map(); let seq = 1; let failNext = 0;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const err = (res, code, msg) => send(res, code, { error: { code, message: msg } });
const readBody = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });

function parseMultipart(buf, ct) {
  const b = /boundary=(.+)$/.exec(ct)[1];
  const parts = []; const sep = Buffer.from('--' + b);
  let i = buf.indexOf(sep);
  while (i >= 0) {
    const next = buf.indexOf(sep, i + sep.length);
    if (next < 0) break;
    const part = buf.slice(i + sep.length + 2, next - 2);
    const he = part.indexOf('\r\n\r\n');
    parts.push({ headers: part.slice(0, he).toString(), body: part.slice(he + 4) });
    i = next;
  }
  return { meta: JSON.parse(parts[0].body.toString() || '{}'), data: parts[1] ? parts[1].body : Buffer.alloc(0), mime: parts[1] ? (/Content-Type: (.+)/i.exec(parts[1].headers) || [])[1] : '' };
}
const canSee = (f, u) => f.owner === u || (f.space === 'drive' && f.perms.some((p) => p.emailAddress === u));
const view = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, version: String(f.version), modifiedTime: new Date(f.mtime).toISOString(), appProperties: f.appProperties, trashed: false, owners: [{ emailAddress: f.owner }] });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method === 'OPTIONS') return send(res, 204, '');
  // --- contrôle des tests ---
  if (p === '/mock/reset') { files = new Map(); events = new Map(); seq = 1; return send(res, 200, { ok: 1 }); }
  if (p === '/mock/state') return send(res, 200, { files: [...files.values()].map((f) => ({ ...view(f), space: f.space, owner: f.owner, size: f.content.length, perms: f.perms })), events: [...events.values()] });
  if (p === '/mock/fail') { failNext = Number(url.searchParams.get('n') || 1); return send(res, 200, { ok: 1 }); }
  const isApi = p.startsWith('/drive/') || p.startsWith('/upload/') || p.startsWith('/calendar/');
  if (!isApi) {
    let fp = path.join(APP, decodeURIComponent(p === '/' ? '/index.html' : p));
    if (!fp.startsWith(APP) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) return send(res, 404, 'not found', 'text/plain');
    return send(res, 200, fs.readFileSync(fp), MIME[path.extname(fp)] || 'application/octet-stream');
  }
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer mock:')) return err(res, 401, 'no auth');
  const user = auth.slice('Bearer mock:'.length);
  if (failNext > 0) { failNext--; return err(res, 500, 'panne simulée'); }
  const body = ['POST', 'PATCH'].includes(req.method) ? await readBody(req) : null;
  let m;
  if (p === '/drive/v3/about') return send(res, 200, { user: { displayName: user.split('@')[0], emailAddress: user, photoLink: null } });
  if (p === '/drive/v3/files' && req.method === 'GET') {
    const q = url.searchParams.get('q') || '';
    let list;
    if (q.includes('sharedWithMe')) list = [...files.values()].filter((f) => f.space === 'drive' && f.owner !== user && f.perms.some((x) => x.emailAddress === user));
    else list = [...files.values()].filter((f) => f.space === (url.searchParams.get('spaces') || 'drive') && f.owner === user);
    return send(res, 200, { files: list.map(view) });
  }
  if (p === '/upload/drive/v3/files' && req.method === 'POST') {
    const mp = parseMultipart(body, req.headers['content-type']);
    const id = 'f' + (seq++);
    const f = { id, name: mp.meta.name, mimeType: mp.meta.mimeType || mp.mime, space: (mp.meta.parents || []).includes('appDataFolder') ? 'appDataFolder' : 'drive', owner: user, appProperties: mp.meta.appProperties || {}, content: mp.data, version: 1, mtime: Date.now(), perms: [] };
    files.set(id, f);
    return send(res, 200, view(f));
  }
  if ((m = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(p)) && req.method === 'PATCH') {
    const f = files.get(m[1]);
    if (!f || !canSee(f, user)) return err(res, 404, 'File not found');
    const mp = parseMultipart(body, req.headers['content-type']);
    if (mp.meta.name) f.name = mp.meta.name;
    f.content = mp.data; f.version++; f.mtime = Date.now();
    return send(res, 200, view(f));
  }
  if ((m = /^\/drive\/v3\/files\/([^/]+)$/.exec(p))) {
    const f = files.get(m[1]);
    if (!f || !canSee(f, user)) return err(res, 404, 'File not found');
    if (req.method === 'GET') return url.searchParams.get('alt') === 'media' ? send(res, 200, f.content, f.mimeType || 'application/octet-stream') : send(res, 200, view(f));
    if (req.method === 'DELETE') { if (f.owner !== user) return err(res, 403, 'not owner'); files.delete(f.id); return send(res, 204, ''); }
  }
  if ((m = /^\/drive\/v3\/files\/([^/]+)\/permissions(?:\/([^/]+))?$/.exec(p))) {
    const f = files.get(m[1]);
    if (!f || !canSee(f, user)) return err(res, 404, 'File not found');
    if (req.method === 'GET') return send(res, 200, { permissions: [{ id: 'owner', emailAddress: f.owner, role: 'owner' }, ...f.perms] });
    if (req.method === 'POST') { const j = JSON.parse(body.toString()); const perm = { id: 'p' + (seq++), emailAddress: j.emailAddress, role: j.role }; f.perms.push(perm); return send(res, 200, perm); }
    if (req.method === 'DELETE') { if (f.owner !== user) return err(res, 403, 'not owner'); f.perms = f.perms.filter((x) => x.id !== m[2]); return send(res, 204, ''); }
  }
  if (p === '/calendar/v3/calendars/primary/events' && req.method === 'POST') {
    const ev = JSON.parse(body.toString()); ev.id = 'ev' + (seq++); ev.owner = user; events.set(ev.id, ev); return send(res, 200, ev);
  }
  if ((m = /^\/calendar\/v3\/calendars\/primary\/events\/([^/]+)$/.exec(p))) {
    const ev = events.get(decodeURIComponent(m[1]));
    if (!ev || ev.owner !== user) return err(res, 404, 'Not Found');
    if (req.method === 'PATCH') { Object.assign(ev, JSON.parse(body.toString())); return send(res, 200, ev); }
    if (req.method === 'DELETE') { events.delete(ev.id); return send(res, 204, ''); }
  }
  return err(res, 400, 'route inconnue ' + req.method + ' ' + p);
});
server.listen(PORT, () => console.log('mock on', PORT));

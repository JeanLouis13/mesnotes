// Connexion Google (compte, Drive, Agenda, sélecteur de fichiers).
const G = (() => {
  const C = window.MESNOTES_CONFIG || {};
  const BASE = (C.API_BASE || 'https://www.googleapis.com').replace(/\/$/, '');
  const SCOPES = [
    'https://www.googleapis.com/auth/drive.appdata',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/calendar.events',
  ];
  const SHARED_MIME = 'application/vnd.mesnotes.note+json';
  const TOKEN_KEY = 'mesnotes-token';

  class AuthError extends Error { constructor(m) { super(m || 'Connexion Google à renouveler'); this.auth = true; } }
  class NetError extends Error { constructor(m) { super(m || 'Pas de connexion Internet'); this.net = true; } }
  class ApiError extends Error { constructor(status, m) { super(m || ('Erreur Google ' + status)); this.status = status; } }

  let token = null; let exp = 0; let user = null; let tokenClient = null; let pending = null;
  const listeners = new Set();
  const notify = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });

  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
    if (saved) { user = saved.user || null; if (saved.exp > Date.now() + 60000) { token = saved.token; exp = saved.exp; } }
  } catch (e) { /* rien */ }
  const save = () => localStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp, user }));

  const configured = () => !!(C.MOCK || C.CLIENT_ID);
  const hasValidToken = () => !!token && exp > Date.now() + 30000;
  const signedIn = () => !!user; // un compte a été connecté (même si le jeton a expiré)

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[src="${src}"]`)) { res(); return; }
      const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new NetError('Impossible de joindre Google'));
      document.head.appendChild(s);
    });
  }

  async function initClient() {
    if (tokenClient) return;
    await loadScript('https://accounts.google.com/gsi/client');
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: C.CLIENT_ID,
      scope: SCOPES.join(' '),
      callback: (r) => {
        const p = pending; pending = null;
        if (r.error) { p && p.reject(new AuthError('Connexion refusée')); return; }
        token = r.access_token; exp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        p && p.resolve(r);
      },
      error_callback: (e) => { const p = pending; pending = null; p && p.reject(new AuthError(e && e.type === 'popup_closed' ? 'Fenêtre de connexion fermée' : 'Connexion impossible')); },
    });
  }

  // interactive=true : appelé depuis un clic (fenêtre Google autorisée)
  async function requestToken(interactive, forceConsent) {
    if (C.MOCK) {
      const email = C.MOCK_USER || localStorage.getItem('mock-user') || 'moi@exemple.fr';
      token = 'mock:' + email; exp = Date.now() + 3600 * 1000;
      if (C.MOCK_TOKEN_TTL) exp = Date.now() + C.MOCK_TOKEN_TTL;
    } else {
      if (!interactive) throw new AuthError();
      await initClient();
      await new Promise((resolve, reject) => {
        pending = { resolve, reject };
        tokenClient.requestAccessToken({ prompt: forceConsent ? 'consent' : '', login_hint: user ? user.email : undefined });
      });
    }
    if (!user || forceConsent) {
      const a = await api('GET', '/drive/v3/about', { query: { fields: 'user(displayName,emailAddress,photoLink)' } });
      user = { email: a.user.emailAddress, name: a.user.displayName || a.user.emailAddress, photo: a.user.photoLink || null };
    }
    save(); notify();
    return token;
  }

  async function signIn() { return requestToken(true, !user); }
  function signOut() {
    if (token && !C.MOCK && window.google && google.accounts) { try { google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* rien */ } }
    token = null; exp = 0; user = null; localStorage.removeItem(TOKEN_KEY); notify();
  }

  async function api(method, path, opts = {}) {
    if (!hasValidToken()) {
      if (C.MOCK && user) await requestToken(false); else throw new AuthError();
    }
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(opts.query || {})) if (v !== undefined && v !== null) url.searchParams.set(k, v);
    const headers = Object.assign({ Authorization: 'Bearer ' + token }, opts.headers || {});
    let body = opts.body;
    if (body !== undefined && !(body instanceof Blob) && typeof body !== 'string') { body = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    if (!navigator.onLine && !C.MOCK) throw new NetError();
    let r;
    try { r = await fetch(url, { method, headers, body }); } catch (e) { throw new NetError(); }
    if (r.status === 401) { token = null; exp = 0; save(); notify(); throw new AuthError(); }
    if (!r.ok) {
      let msg = '';
      try { const j = await r.json(); msg = j.error && j.error.message; } catch (e) { /* rien */ }
      throw new ApiError(r.status, msg);
    }
    if (opts.raw) return r;
    if (r.status === 204) return null;
    const ct = r.headers.get('content-type') || '';
    return ct.includes('json') ? r.json() : r.text();
  }

  function multipart(meta, data, mime) {
    const b = 'mesnotes' + Math.random().toString(36).slice(2);
    const blob = new Blob([
      `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`,
      data, `\r\n--${b}--`,
    ]);
    return { body: blob, headers: { 'Content-Type': 'multipart/related; boundary=' + b } };
  }

  const FILE_FIELDS = 'id,name,version,modifiedTime,appProperties';
  const drive = {
    async listAppData() {
      const out = []; let pageToken;
      do {
        const r = await api('GET', '/drive/v3/files', { query: { spaces: 'appDataFolder', pageSize: 1000, pageToken, fields: `nextPageToken,files(${FILE_FIELDS})` } });
        out.push(...r.files); pageToken = r.nextPageToken;
      } while (pageToken);
      return out;
    },
    async create(meta, data, mime) {
      const m = multipart(meta, data, mime);
      return api('POST', '/upload/drive/v3/files', { query: { uploadType: 'multipart', fields: FILE_FIELDS }, body: m.body, headers: m.headers });
    },
    async update(id, meta, data, mime) {
      const m = multipart(meta || {}, data, mime);
      return api('PATCH', '/upload/drive/v3/files/' + id, { query: { uploadType: 'multipart', fields: FILE_FIELDS }, body: m.body, headers: m.headers });
    },
    async getText(id) { return api('GET', '/drive/v3/files/' + id, { query: { alt: 'media' }, raw: true }).then((r) => r.text()); },
    async getBlob(id) { return api('GET', '/drive/v3/files/' + id, { query: { alt: 'media' }, raw: true }).then((r) => r.blob()); },
    async meta(id, fields = FILE_FIELDS + ',trashed') { return api('GET', '/drive/v3/files/' + id, { query: { fields } }); },
    async remove(id) { return api('DELETE', '/drive/v3/files/' + id); },
    async share(id, email, message) {
      return api('POST', `/drive/v3/files/${id}/permissions`, { query: { sendNotificationEmail: 'true', emailMessage: message, fields: 'id,emailAddress,role' }, body: { role: 'writer', type: 'user', emailAddress: email } });
    },
    async permissions(id) { return api('GET', `/drive/v3/files/${id}/permissions`, { query: { fields: 'permissions(id,emailAddress,role,displayName)' } }).then((r) => r.permissions || []); },
    async unshare(id, permId) { return api('DELETE', `/drive/v3/files/${id}/permissions/${permId}`); },
  };

  const calendar = {
    insert(ev) { return api('POST', '/calendar/v3/calendars/primary/events', { body: ev }); },
    patch(id, ev) { return api('PATCH', '/calendar/v3/calendars/primary/events/' + encodeURIComponent(id), { body: ev }); },
    remove(id) { return api('DELETE', '/calendar/v3/calendars/primary/events/' + encodeURIComponent(id)); },
  };

  // Sélecteur des notes partagées avec moi. chooser(list) sert au mode test.
  async function pickShared(chooser) {
    if (C.MOCK) {
      const r = await api('GET', '/drive/v3/files', { query: { q: `sharedWithMe and mimeType='${SHARED_MIME}'`, fields: 'files(id,name)' } });
      return chooser(r.files);
    }
    if (!hasValidToken()) await requestToken(true);
    await loadScript('https://apis.google.com/js/api.js');
    await new Promise((res) => gapi.load('picker', res));
    return new Promise((resolve) => {
      const view = new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes(SHARED_MIME).setOwnedByMe(false).setMode(google.picker.DocsViewMode.LIST);
      const picker = new google.picker.PickerBuilder()
        .addView(view)
        .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(token)
        .setDeveloperKey(C.API_KEY)
        .setAppId(C.APP_ID)
        .setLocale('fr')
        .setTitle('Notes partagées avec moi')
        .setCallback((d) => {
          if (d.action === google.picker.Action.PICKED) resolve(d.docs.map((x) => ({ id: x.id, name: x.name })));
          else if (d.action === google.picker.Action.CANCEL) resolve([]);
        })
        .build();
      picker.setVisible(true);
    });
  }

  return {
    AuthError, NetError, ApiError, SHARED_MIME, configured, hasValidToken, signedIn, signIn, signOut, requestToken,
    get user() { return user; }, onChange(f) { listeners.add(f); }, api, drive, calendar, pickShared,
    pickerAvailable: () => !!(C.MOCK || (C.API_KEY && C.APP_ID)),
  };
})();

(function (global) {
  const STORAGE_KEY = 'cinema.playlists';
  const IDB_NAME = 'cinema.catalogs';
  const IDB_STORE = 'catalogs';
  const CACHE_PREFIX = 'cinema.playlist.v1:';
  const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
  const MAX_PLAYLISTS = 24;
  const NAME_MAX = 40;
  const USER_AGENT =
    'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/91.0.4472.77 TV Safari/537.36';

  const DEFAULTS = [
    {
      id: 'pl_egypt',
      name: 'Egypt IPTV',
      url: 'playlists/egypt-iptv-channels.m3u',
    },
    {
      id: 'pl_kids',
      name: 'Popular Kids',
      url: 'playlists/popular-kids-iptv.m3u',
    },
    {
      id: 'pl_sports',
      name: 'Popular Sports',
      url: 'playlists/popular-sports-iptv.m3u',
    },
    {
      id: 'pl_movies',
      name: 'Popular Movies',
      url: 'playlists/popular-movies-iptv.m3u',
    },
  ];

  let idbPromise = null;
  const memoryCache = Object.create(null);

  function uid() {
    return 'pl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function emptyCounts() {
    return { movies: 0, shows: 0, channels: 0 };
  }

  function capacitorNative() {
    const C = global.Capacitor;
    if (!C) return false;
    if (typeof C.isNativePlatform === 'function') return !!C.isNativePlatform();
    if (typeof C.getPlatform === 'function') {
      const p = C.getPlatform();
      return p === 'ios' || p === 'android';
    }
    return false;
  }

  /** Non-simple headers are only safe when CapacitorHttp patches fetch (native URLSession). */
  function capacitorHttpEnabled() {
    try {
      const cfg = global.CapacitorNativeConfig;
      if (cfg && cfg.httpEnabled === true) return true;
    } catch (e) {
      /* ignore */
    }
    return false;
  }

  function normalizePlaylist(p) {
    const counts = p && p.counts ? p.counts : emptyCounts();
    const out = {
      id: String((p && p.id) || uid()),
      name: String((p && p.name) || 'Playlist').slice(0, NAME_MAX),
      url: String((p && p.url) || '').trim(),
      username: String((p && p.username) || '').trim(),
      enabled: !!(p && p.enabled),
      counts: {
        movies: Number(counts.movies) || 0,
        shows: Number(counts.shows) || 0,
        channels: Number(counts.channels) || 0,
      },
      fetchedAt: p && p.fetchedAt ? Number(p.fetchedAt) : null,
      error: p && p.error ? String(p.error) : null,
    };
    if (!capacitorNative() && p && p.password != null && p.password !== '') {
      out.password = String(p.password);
    }
    return out;
  }

  function stripPlaylistForDisk(p) {
    const copy = normalizePlaylist(p);
    if (capacitorNative()) delete copy.password;
    return copy;
  }

  function defaultDoc() {
    return {
      playlists: DEFAULTS.map(function (d) {
        return normalizePlaylist({
          id: d.id,
          name: d.name,
          url: d.url,
          enabled: false,
          counts: emptyCounts(),
        });
      }),
      seeded: true,
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const doc = defaultDoc();
        save(doc);
        return doc;
      }
      const doc = JSON.parse(raw);
      if (!doc || !Array.isArray(doc.playlists)) {
        const fresh = defaultDoc();
        save(fresh);
        return fresh;
      }
      doc.playlists = doc.playlists.map(normalizePlaylist);
      ensureDefaults(doc);
      return doc;
    } catch (e) {
      const doc = defaultDoc();
      save(doc);
      return doc;
    }
  }

  function save(doc) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        playlists: (doc.playlists || []).map(stripPlaylistForDisk),
        seeded: true,
      })
    );
  }

  async function setPlaylistCredentials(id, username, password, opts) {
    const options = opts || {};
    const patch = { username: String(username || '').trim() };
    if (!capacitorNative()) {
      if (password != null && password !== '') patch.password = String(password);
      else if (options.clearPassword) patch.password = '';
    }
    const next = updatePlaylistFields(id, patch);
    if (capacitorNative() && global.CinemaSecureStore) {
      if (password != null && password !== '') {
        await CinemaSecureStore.setPlaylistPassword(id, password);
      } else if (options.clearPassword) {
        await CinemaSecureStore.clearPlaylistPassword(id);
      }
    }
    return next;
  }

  async function getPlaylistCredentials(playlist) {
    const pl = typeof playlist === 'string' ? getById(playlist) : playlist;
    if (!pl) return { username: '', password: '' };
    const username = String(pl.username || '').trim();
    let password = '';
    if (capacitorNative() && global.CinemaSecureStore) {
      password = (await CinemaSecureStore.getPlaylistPassword(pl.id)) || '';
    } else {
      password = String(pl.password || '');
    }
    return { username: username, password: password };
  }

  async function hasPlaylistPassword(id) {
    const creds = await getPlaylistCredentials(id);
    return !!(creds && creds.password);
  }

  function basicAuthHeader(username, password) {
    const token = btoa(unescape(encodeURIComponent(username + ':' + password)));
    return 'Basic ' + token;
  }

  function firstQueryKey(params, names) {
    for (let i = 0; i < names.length; i++) {
      if (params.has(names[i])) return names[i];
    }
    return '';
  }

  function applyAuthQueryParams(url, username, password) {
    const href = String(url || '');
    if (!username) return href;
    try {
      const u = new URL(href);
      const params = u.searchParams;
      const userKey = firstQueryKey(params, ['username', 'user']);
      const passKey = firstQueryKey(params, ['password', 'pass', 'pwd']);
      if (!userKey) {
        params.set('username', username);
        params.set(passKey || 'password', password || '');
      } else if (!passKey || !String(params.get(passKey) || '')) {
        params.set(passKey || (userKey === 'user' ? 'pass' : 'password'), password || '');
      }
      return u.toString();
    } catch (e) {
      return href;
    }
  }

  function ensureDefaults(doc) {
    let changed = false;
    const existing = Object.create(null);
    (doc.playlists || []).forEach(function (p) {
      existing[p.id] = true;
    });
    DEFAULTS.forEach(function (d) {
      if (existing[d.id]) return;
      doc.playlists.push(
        normalizePlaylist({
          id: d.id,
          name: d.name,
          url: d.url,
          enabled: false,
          counts: emptyCounts(),
        })
      );
      changed = true;
    });
    if (!doc.seeded) {
      doc.seeded = true;
      changed = true;
    }
    if (changed) save(doc);
    return doc;
  }

  function list() {
    return load().playlists.slice();
  }

  function getById(id) {
    const sid = String(id || '');
    return (
      load().playlists.find(function (p) {
        return p.id === sid;
      }) || null
    );
  }

  function hasEnabled() {
    return load().playlists.some(function (p) {
      return p.enabled;
    });
  }

  function validateName(name) {
    const n = String(name || '').trim();
    if (!n) throw new Error('Name is required.');
    if (n.length > NAME_MAX) throw new Error('Name is too long.');
    return n;
  }

  function validateUrl(url) {
    const u = String(url || '').trim();
    if (!u) throw new Error('Playlist URL is required.');
    if (/^https?:\/\//i.test(u)) return u;
    if (/^playlists\/[A-Za-z0-9._\-\/]+\.m3u8?$/i.test(u)) return u;
    throw new Error('Use an http(s) URL or a playlists/… file path.');
  }

  function resolveFetchUrl(url) {
    const u = String(url || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
    if (typeof location !== 'undefined' && location.href) {
      try {
        return new URL(u, location.href).href;
      } catch (e) {
        /* fall through */
      }
    }
    return u;
  }

  function classifyGroup(groupTitle) {
    const all = String(groupTitle || '').toLowerCase();
    if (/\b(movies?|cinema|films?)\b/.test(all)) return 'movies';
    if (/\b(series|shows?|tv\s*shows?)\b/.test(all)) return 'shows';
    return 'channels';
  }

  function stableHash(input) {
    let h = 2166136261;
    const s = String(input || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function attrValue(attrs, name) {
    const re = new RegExp(name + '="([^"]*)"', 'i');
    const m = String(attrs || '').match(re);
    return m ? m[1] : '';
  }

  function primaryGroup(groupTitle) {
    const raw = String(groupTitle || '').trim();
    if (!raw) return 'Live';
    const first = raw.split(/[;,|/]/)[0];
    return (first && first.trim()) || raw;
  }

  function parseM3U(text, playlist) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const categories = [];
    const catIndex = Object.create(null);
    const streams = [];
    const byCategory = {};
    const byId = {};
    const counts = emptyCounts();
    let pending = null;
    const playlistId = playlist && playlist.id ? String(playlist.id) : 'pl';
    const playlistName = playlist && playlist.name ? String(playlist.name) : 'Playlist';

    function ensureCategory(groupTitle) {
      const primary = primaryGroup(groupTitle);
      const catId = 'm3u:' + playlistId + ':cat:' + stableHash(primary.toLowerCase());
      if (!catIndex[catId]) {
        const name = playlistName + ' · ' + primary;
        catIndex[catId] = { id: catId, name: name };
        categories.push(catIndex[catId]);
        byCategory[catId] = [];
      }
      return catIndex[catId];
    }

    for (let i = 0; i < lines.length; i++) {
      const line = String(lines[i] || '').trim();
      if (!line) continue;
      if (line.indexOf('#EXTINF:') === 0) {
        const comma = line.indexOf(',');
        const meta = comma >= 0 ? line.slice(0, comma) : line;
        const name = comma >= 0 ? line.slice(comma + 1).trim() : 'Channel';
        const attrs = meta.replace(/^#EXTINF:-?\d*\s*/i, '');
        pending = {
          name: name || 'Channel',
          logo: attrValue(attrs, 'tvg-logo'),
          tvgId: attrValue(attrs, 'tvg-id'),
          group: attrValue(attrs, 'group-title'),
        };
        continue;
      }
      if (line.charAt(0) === '#') continue;
      if (!pending) continue;

      const url = line;
      const bucket = classifyGroup(pending.group);
      counts[bucket] += 1;
      const cat = ensureCategory(pending.group);
      const idSeed = (pending.tvgId || '') + '|' + url + '|' + pending.name;
      const id = 'm3u:' + playlistId + ':' + stableHash(idSeed);
      const item = {
        kind: 'live',
        id: id,
        num: streams.length + 1,
        name: pending.name,
        categoryId: cat.id,
        categoryName: cat.name,
        logo: pending.logo || '',
        poster: pending.logo || '',
        rating: 0,
        extension: /\.m3u8(\?|$)/i.test(url) ? 'm3u8' : 'ts',
        url: url,
        sourceId: playlistId,
        groupTitle: pending.group || '',
        classify: bucket,
      };
      streams.push(item);
      byCategory[cat.id].push(item);
      byId[id] = item;
      pending = null;
    }

    return {
      kind: 'live',
      categories: categories,
      streams: streams,
      byCategory: byCategory,
      byId: byId,
      fetchedAt: Date.now(),
      counts: counts,
      sourceId: playlistId,
    };
  }

  function openIdb() {
    if (idbPromise) return idbPromise;
    if (typeof indexedDB === 'undefined') {
      idbPromise = Promise.reject(new Error('IndexedDB unavailable'));
      return idbPromise;
    }
    idbPromise = new Promise(function (resolve, reject) {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
    return idbPromise;
  }

  function idbGet(key) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    });
  }

  function idbSet(key, value) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).put(value, key);
        req.onsuccess = function () {
          resolve();
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    });
  }

  function cacheKey(playlistId) {
    return CACHE_PREFIX + String(playlistId || '');
  }

  function deflateCatalog(catalog) {
    return {
      kind: 'live',
      fetchedAt: catalog.fetchedAt,
      counts: catalog.counts || emptyCounts(),
      sourceId: catalog.sourceId || null,
      categories: (catalog.categories || []).map(function (c) {
        return [c.id, c.name];
      }),
      streams: (catalog.streams || []).map(function (s) {
        return [
          s.id,
          s.name,
          s.categoryId,
          s.logo || '',
          s.url || '',
          s.extension || 'm3u8',
          s.num || 0,
          s.classify || 'channels',
          s.groupTitle || '',
        ];
      }),
    };
  }

  function inflateCatalog(slim) {
    const categories = (slim.categories || []).map(function (row) {
      return { id: row[0], name: row[1] };
    });
    const byCategory = {};
    const byId = {};
    categories.forEach(function (c) {
      byCategory[c.id] = [];
    });
    const streams = (slim.streams || []).map(function (row) {
      const item = {
        kind: 'live',
        id: row[0],
        name: row[1],
        categoryId: row[2],
        categoryName: '',
        logo: row[3] || '',
        poster: row[3] || '',
        url: row[4] || '',
        extension: row[5] || 'm3u8',
        num: row[6] || 0,
        rating: 0,
        sourceId: slim.sourceId || null,
        classify: row[7] || 'channels',
        groupTitle: row[8] || '',
      };
      const cat = categories.find(function (c) {
        return c.id === item.categoryId;
      });
      item.categoryName = cat ? cat.name : 'Live';
      if (!byCategory[item.categoryId]) byCategory[item.categoryId] = [];
      byCategory[item.categoryId].push(item);
      byId[item.id] = item;
      return item;
    });
    return {
      kind: 'live',
      categories: categories,
      streams: streams,
      byCategory: byCategory,
      byId: byId,
      fetchedAt: slim.fetchedAt || Date.now(),
      counts: slim.counts || emptyCounts(),
      sourceId: slim.sourceId || null,
    };
  }

  async function readPlaylistCache(playlistId) {
    const key = cacheKey(playlistId);
    if (
      memoryCache[key] &&
      memoryCache[key].fetchedAt &&
      Date.now() - memoryCache[key].fetchedAt < CATALOG_TTL_MS
    ) {
      return memoryCache[key];
    }
    try {
      const slim = await idbGet(key);
      if (slim && slim.fetchedAt && Date.now() - slim.fetchedAt < CATALOG_TTL_MS) {
        const catalog = inflateCatalog(slim);
        memoryCache[key] = catalog;
        return catalog;
      }
    } catch (e) {
      /* fall through */
    }
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const slim = JSON.parse(raw);
      if (!slim || !slim.fetchedAt || Date.now() - slim.fetchedAt > CATALOG_TTL_MS) return null;
      const catalog = inflateCatalog(slim);
      memoryCache[key] = catalog;
      return catalog;
    } catch (e2) {
      return null;
    }
  }

  async function writePlaylistCache(playlistId, catalog) {
    const key = cacheKey(playlistId);
    memoryCache[key] = catalog;
    const slim = deflateCatalog(catalog);
    try {
      await idbSet(key, slim);
      return;
    } catch (e) {
      /* fall through */
    }
    try {
      localStorage.setItem(key, JSON.stringify(slim));
    } catch (e2) {
      console.warn('Playlist cache skipped', e2 && e2.name);
    }
  }

  async function clearPlaylistCache(playlistId) {
    const key = cacheKey(playlistId);
    delete memoryCache[key];
    try {
      localStorage.removeItem(key);
    } catch (e) {
      /* ignore */
    }
    try {
      const db = await openIdb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx.objectStore(IDB_STORE).delete(key);
        req.onsuccess = function () {
          resolve();
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    } catch (e2) {
      /* ignore */
    }
  }

  function requestIsSameOrigin(requestUrl) {
    try {
      if (!global.location || !location.href) return false;
      const req = new URL(String(requestUrl || ''), location.href);
      const page = new URL(location.href);
      return req.origin === page.origin;
    } catch (e) {
      return false;
    }
  }

  function playlistFetchHeaders(extra, options) {
    // Avoid CORS preflight on Safari/WKWebView unless CapacitorHttp is actually patching fetch.
    const nativeHttp = capacitorNative() && capacitorHttpEnabled();
    const allowAuth = nativeHttp || !!(options && options.sameOrigin);
    const headers = nativeHttp
      ? {
          Accept: 'audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain,*/*',
          'User-Agent': USER_AGENT,
        }
      : { Accept: '*/*' };
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        // Authorization forces a preflight on cross-origin browser/TV fetches.
        if (k === 'Authorization' && !allowAuth) return;
        headers[k] = extra[k];
      });
    }
    return headers;
  }

  function friendlyNetworkError(err) {
    const msg = String((err && err.message) || err || '');
    if (/load failed|failed to fetch|networkerror|network request failed|the internet connection appears to be offline/i.test(msg)) {
      return new Error(
        'Could not reach the playlist URL. Check the link and network, or add username/password if the list requires auth.'
      );
    }
    return err instanceof Error ? err : new Error(msg || 'Request failed');
  }

  async function fetchText(url, credentials) {
    let target = resolveFetchUrl(url);
    const extra = {};
    const user = credentials && String(credentials.username || '').trim();
    const pass = credentials && credentials.password != null ? String(credentials.password) : '';
    if (user) {
      target = applyAuthQueryParams(target, user, pass);
      extra.Authorization = basicAuthHeader(user, pass);
    }
    const requestUrl =
      global.CinemaNet && typeof CinemaNet.requestUrl === 'function'
        ? CinemaNet.requestUrl(target)
        : target;
    let res;
    try {
      res = await fetch(requestUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: playlistFetchHeaders(extra, { sameOrigin: requestIsSameOrigin(requestUrl) }),
      });
    } catch (err) {
      throw friendlyNetworkError(err);
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  }

  function updatePlaylistFields(id, patch) {
    const doc = load();
    const idx = doc.playlists.findIndex(function (p) {
      return p.id === id;
    });
    if (idx < 0) throw new Error('Playlist not found');
    const next = normalizePlaylist(Object.assign({}, doc.playlists[idx], patch, { id: id }));
    doc.playlists[idx] = next;
    save(doc);
    return next;
  }

  async function fetchAndParse(playlist, options) {
    const opts = options || {};
    const pl = normalizePlaylist(playlist);
    if (!opts.force) {
      const cached = await readPlaylistCache(pl.id);
      if (cached) {
        updatePlaylistFields(pl.id, {
          counts: cached.counts || emptyCounts(),
          fetchedAt: cached.fetchedAt,
          error: null,
        });
        return cached;
      }
    }
    const creds = await getPlaylistCredentials(pl);
    const text = await fetchText(pl.url, creds);
    const catalog = parseM3U(text, pl);
    await writePlaylistCache(pl.id, catalog);
    updatePlaylistFields(pl.id, {
      counts: catalog.counts,
      fetchedAt: catalog.fetchedAt,
      error: null,
    });
    return catalog;
  }

  async function refreshPlaylist(id) {
    const pl = getById(id);
    if (!pl) throw new Error('Playlist not found');
    try {
      return await fetchAndParse(pl, { force: true });
    } catch (err) {
      updatePlaylistFields(id, { error: err.message || 'Could not load playlist.' });
      throw err;
    }
  }

  async function add(name, url, creds) {
    const doc = load();
    if (doc.playlists.length >= MAX_PLAYLISTS) {
      throw new Error('Playlist limit reached (' + MAX_PLAYLISTS + ').');
    }
    const credentials = creds || {};
    const pl = normalizePlaylist({
      id: uid(),
      name: validateName(name),
      url: validateUrl(url),
      username: credentials.username || '',
      password: credentials.password || '',
      enabled: false,
      counts: emptyCounts(),
    });
    doc.playlists.push(pl);
    save(doc);
    if (capacitorNative() && global.CinemaSecureStore && credentials.password) {
      await CinemaSecureStore.setPlaylistPassword(pl.id, credentials.password);
    }
    return getById(pl.id) || pl;
  }

  async function update(id, fields) {
    const patch = {};
    if (fields && fields.name != null) patch.name = validateName(fields.name);
    if (fields && fields.url != null) patch.url = validateUrl(fields.url);
    if (fields && fields.enabled != null) patch.enabled = !!fields.enabled;
    if (fields && fields.username != null) {
      patch.username = String(fields.username || '').trim();
      if (!patch.username && !capacitorNative()) patch.password = '';
    }
    if (fields && fields.password != null && fields.password !== '' && !capacitorNative()) {
      patch.password = String(fields.password);
    }
    const next = updatePlaylistFields(id, patch);
    if (capacitorNative() && global.CinemaSecureStore) {
      if (fields && fields.password != null && fields.password !== '') {
        await CinemaSecureStore.setPlaylistPassword(id, fields.password);
      } else if (fields && fields.username != null && !String(fields.username || '').trim()) {
        await CinemaSecureStore.clearPlaylistPassword(id);
      }
    }
    return getById(id) || next;
  }

  async function remove(id) {
    const doc = load();
    const sid = String(id || '');
    const before = doc.playlists.length;
    doc.playlists = doc.playlists.filter(function (p) {
      return p.id !== sid;
    });
    if (doc.playlists.length === before) throw new Error('Playlist not found');
    save(doc);
    clearPlaylistCache(sid);
    if (global.CinemaSecureStore && CinemaSecureStore.clearPlaylistPassword) {
      await CinemaSecureStore.clearPlaylistPassword(sid);
    }
    return doc.playlists;
  }

  function setEnabled(id, enabled) {
    return updatePlaylistFields(id, { enabled: !!enabled, error: enabled ? null : undefined });
  }

  function emptyLiveCatalog() {
    return {
      kind: 'live',
      categories: [],
      streams: [],
      byCategory: {},
      byId: {},
      fetchedAt: Date.now(),
    };
  }

  function mergeLiveCatalogs(parts) {
    const categories = [];
    const streams = [];
    const byCategory = {};
    const byId = {};
    const seenCat = Object.create(null);
    (parts || []).forEach(function (cat) {
      if (!cat) return;
      (cat.categories || []).forEach(function (c) {
        if (seenCat[c.id]) return;
        seenCat[c.id] = true;
        categories.push({ id: c.id, name: c.name });
        byCategory[c.id] = [];
      });
      (cat.streams || []).forEach(function (s) {
        if (byId[s.id]) return;
        const item = Object.assign({}, s);
        streams.push(item);
        byId[item.id] = item;
        if (!byCategory[item.categoryId]) {
          byCategory[item.categoryId] = [];
          if (!seenCat[item.categoryId]) {
            seenCat[item.categoryId] = true;
            categories.push({
              id: item.categoryId,
              name: item.categoryName || 'Live',
            });
          }
        }
        byCategory[item.categoryId].push(item);
      });
    });
    return {
      kind: 'live',
      categories: categories,
      streams: streams,
      byCategory: byCategory,
      byId: byId,
      fetchedAt: Date.now(),
    };
  }

  async function loadPlaylistCatalog(playlist, options) {
    const opts = options || {};
    try {
      return await fetchAndParse(playlist, opts);
    } catch (err) {
      updatePlaylistFields(playlist.id, {
        error: err.message || 'Could not load playlist.',
      });
      const cached = await readPlaylistCache(playlist.id);
      if (cached) return cached;
      throw err;
    }
  }

  async function loadEnabledLiveCatalog(options) {
    const opts = options || {};
    const enabled = load().playlists.filter(function (p) {
      return p.enabled;
    });
    if (!enabled.length) return emptyLiveCatalog();
    const parts = [];
    for (let i = 0; i < enabled.length; i++) {
      try {
        parts.push(await loadPlaylistCatalog(enabled[i], opts));
      } catch (err) {
        console.warn('Playlist load failed', enabled[i].id, err);
      }
    }
    return mergeLiveCatalogs(parts);
  }

  /** Load bundled DEFAULT playlists for this session without flipping saved enabled flags. */
  async function loadBundledLiveCatalog(options) {
    const opts = options || {};
    const doc = load();
    const byId = Object.create(null);
    (doc.playlists || []).forEach(function (p) {
      byId[p.id] = p;
    });
    const parts = [];
    for (let i = 0; i < DEFAULTS.length; i++) {
      const d = DEFAULTS[i];
      const existing = byId[d.id];
      const playlist = normalizePlaylist(
        existing
          ? Object.assign({}, existing, {
              id: d.id,
              name: existing.name || d.name,
              url: existing.url || d.url,
              enabled: true,
              counts: emptyCounts(),
            })
          : {
              id: d.id,
              name: d.name,
              url: d.url,
              enabled: true,
              counts: emptyCounts(),
            }
      );
      try {
        if (opts.onProgress) {
          opts.onProgress('Loading ' + playlist.name + '…');
        }
        parts.push(await loadPlaylistCatalog(playlist, opts));
      } catch (err) {
        console.warn('Bundled playlist load failed', d.id, err);
      }
    }
    return mergeLiveCatalogs(parts);
  }

  global.CinemaPlaylists = {
    STORAGE_KEY: STORAGE_KEY,
    DEFAULTS: DEFAULTS,
    load: load,
    save: save,
    list: list,
    getById: getById,
    hasEnabled: hasEnabled,
    ensureDefaults: function () {
      return ensureDefaults(load());
    },
    add: add,
    update: update,
    remove: remove,
    setEnabled: setEnabled,
    refreshPlaylist: refreshPlaylist,
    fetchAndParse: fetchAndParse,
    fetchText: fetchText,
    parseM3U: parseM3U,
    classifyGroup: classifyGroup,
    loadEnabledLiveCatalog: loadEnabledLiveCatalog,
    loadBundledLiveCatalog: loadBundledLiveCatalog,
    mergeLiveCatalogs: mergeLiveCatalogs,
    emptyLiveCatalog: emptyLiveCatalog,
    getPlaylistCredentials: getPlaylistCredentials,
    hasPlaylistPassword: hasPlaylistPassword,
    setPlaylistCredentials: setPlaylistCredentials,
    applyAuthQueryParams: applyAuthQueryParams,
  };
})(typeof window !== 'undefined' ? window : globalThis);

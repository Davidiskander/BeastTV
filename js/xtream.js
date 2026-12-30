(function (global) {
  const STORAGE_KEY = 'cinema.household';
  const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
  const IDB_NAME = 'cinema.catalogs';
  const IDB_STORE = 'catalogs';
  const CACHE_VERSION = 'v5';
  const USER_AGENT =
    'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/91.0.4472.77 TV Safari/537.36';

  const memory = { vod: null, live: null, series: null };
  let idbPromise = null;

  function normalizeServer(url, opts) {
    let s = String(url || '').trim();
    if (!s) return '';
    const preferHttps = !!(opts && opts.preferHttps);
    if (!/^https?:\/\//i.test(s)) s = (preferHttps ? 'https://' : 'http://') + s;
    return s.replace(/\/+$/, '');
  }

  function isCleartextServer(url) {
    const s = normalizeServer(url);
    return /^http:\/\//i.test(s);
  }

  function redactUrl(url) {
    const s = String(url || '');
    // Xtream path style: /live|movie|series/USER/PASS/...
    return s
      .replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//gi, '/$1/***/***/')
      .replace(/([?&](password|pass|pwd|username|user)=)[^&]*/gi, '$1***');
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

  let memoryHousehold = null;

  function stripPasswordForDisk(household) {
    const copy = Object.assign({}, household, {
      userInfo: sanitizeUserInfo(household && household.userInfo),
    });
    if (capacitorNative()) delete copy.password;
    return copy;
  }

  function streamBase(household) {
    const info = household && household.serverInfo;
    if (info && info.url) {
      const proto = info.server_protocol || 'http';
      const port = info.port ? ':' + info.port : '';
      return proto + '://' + info.url + port;
    }
    return normalizeServer(household.server);
  }

  function sanitizeUserInfo(info) {
    if (!info || typeof info !== 'object') return {};
    return {
      auth: info.auth,
      status: info.status,
      exp_date: info.exp_date,
      is_trial: info.is_trial,
      active_cons: info.active_cons,
      created_at: info.created_at,
      max_connections: info.max_connections,
      allowed_output_formats: info.allowed_output_formats,
      message: info.message,
    };
  }

  function maxConnections(household) {
    const n = parseInt(
      household && household.userInfo && household.userInfo.max_connections,
      10
    );
    return Number.isFinite(n) && n > 0 ? n : 1;
  }

  function allowLivePreview(household) {
    return maxConnections(household) > 1;
  }

  var epgCache = Object.create(null);
  var EPG_TTL_MS = 3 * 60 * 1000;

  function parseEpgTime(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value < 1e12 ? value * 1000 : value;
    }
    var s = String(value).trim();
    if (/^\d+$/.test(s)) {
      var n = parseInt(s, 10);
      return n < 1e12 ? n * 1000 : n;
    }
    var normalized = s.replace(' ', 'T');
    var ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  }

  function normalizeEpgEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var title =
      raw.title ||
      raw.name ||
      raw.programme ||
      raw.program_title ||
      raw.epg_title ||
      '';
    var start = parseEpgTime(
      raw.start || raw.start_timestamp || raw.time || raw.begin || raw.start_time
    );
    var end = parseEpgTime(
      raw.end || raw.end_timestamp || raw.stop || raw.finish || raw.end_time
    );
    var description =
      raw.description || raw.desc || raw.plot || raw.long_desc || raw.epg_description || '';
    if (!title && !start) return null;
    return {
      title: String(title || 'Programme'),
      start: start,
      end: end,
      description: String(description || ''),
    };
  }

  function normalizeEpgList(payload) {
    var list = payload;
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      list =
        payload.epg_listings ||
        payload.listings ||
        payload.data ||
        payload.results ||
        payload.listing ||
        [];
    }
    if (!Array.isArray(list)) return [];
    return list.map(normalizeEpgEntry).filter(Boolean);
  }

  function pickNowNext(entries, nowMs) {
    var now = nowMs || Date.now();
    var sorted = entries.slice().sort(function (a, b) {
      return (a.start || 0) - (b.start || 0);
    });
    var nowItem = null;
    var nextItem = null;
    for (var i = 0; i < sorted.length; i++) {
      var e = sorted[i];
      var startsOk = e.start == null || e.start <= now;
      var endsOk = e.end == null || e.end > now;
      if (!nowItem && startsOk && endsOk) {
        nowItem = e;
        nextItem = sorted[i + 1] || null;
        break;
      }
      if (!nowItem && e.start != null && e.start > now) {
        nextItem = e;
        break;
      }
    }
    if (!nowItem && sorted.length) {
      nowItem = sorted[0];
      nextItem = sorted[1] || null;
    }
    return { now: nowItem, next: nextItem, listings: sorted };
  }

  async function fetchEpgRaw(household, streamId) {
    var id = String(streamId);
    var shortPayload = await fetchJson(
      apiUrl(household, 'get_short_epg', { stream_id: id, limit: 4 })
    );
    var shortList = normalizeEpgList(shortPayload);
    if (shortList.length) return shortList;
    try {
      var tablePayload = await fetchJson(
        apiUrl(household, 'get_simple_data_table', { stream_id: id })
      );
      return normalizeEpgList(tablePayload);
    } catch (e) {
      return shortList;
    }
  }

  async function getNowNextEpg(household, streamId) {
    var id = String(streamId || '');
    if (!household || !id) return { now: null, next: null, listings: [] };
    var cached = epgCache[id];
    var now = Date.now();
    if (cached && now - cached.at < EPG_TTL_MS) {
      return pickNowNext(cached.listings, now);
    }
    try {
      var listings = await fetchEpgRaw(household, id);
      epgCache[id] = { at: now, listings: listings };
      return pickNowNext(listings, now);
    } catch (e) {
      return { now: null, next: null, listings: [] };
    }
  }

  function clearEpgCache() {
    epgCache = Object.create(null);
  }

  function loadHousehold() {
    if (memoryHousehold && memoryHousehold.server && memoryHousehold.username && memoryHousehold.password) {
      return memoryHousehold;
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.server || !data.username) return null;
      if (data.userInfo) data.userInfo = sanitizeUserInfo(data.userInfo);
      if (memoryHousehold && memoryHousehold.password && memoryHousehold.server === data.server) {
        data.password = memoryHousehold.password;
      }
      if (!data.password) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function saveHousehold(household) {
    memoryHousehold = household;
    const forDisk = stripPasswordForDisk(household);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(forDisk));
    if (capacitorNative() && global.CinemaSecureStore && household && household.password) {
      CinemaSecureStore.setPassword(household.password).catch(function () {});
    }
  }

  async function hydrateHousehold() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        memoryHousehold = null;
        return null;
      }
      const data = JSON.parse(raw);
      if (!data || !data.server || !data.username) {
        memoryHousehold = null;
        return null;
      }
      if (data.userInfo) data.userInfo = sanitizeUserInfo(data.userInfo);

      if (capacitorNative() && global.CinemaSecureStore) {
        let pass = await CinemaSecureStore.getPassword();
        if (!pass && data.password) {
          // Migrate plaintext localStorage password into Keychain.
          await CinemaSecureStore.setPassword(data.password);
          pass = data.password;
          delete data.password;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(stripPasswordForDisk(data)));
        }
        if (pass) data.password = pass;
      }

      if (!data.password) {
        memoryHousehold = null;
        return null;
      }
      memoryHousehold = data;
      return data;
    } catch (e) {
      memoryHousehold = null;
      return null;
    }
  }

  function clearHousehold() {
    memoryHousehold = null;
    localStorage.removeItem(STORAGE_KEY);
    if (capacitorNative() && global.CinemaSecureStore) {
      CinemaSecureStore.clearPassword().catch(function () {});
    }
    memory.vod = null;
    memory.live = null;
    memory.series = null;
    clearEpgCache();
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('cinema.catalog.') === 0) localStorage.removeItem(k);
      });
    } catch (e) {
      /* ignore */
    }
    openIdb().then(function (db) {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
    }).catch(function () {});
  }

  function apiUrl(household, action, extra) {
    const base = normalizeServer(household.server);
    const params = new URLSearchParams({
      username: household.username,
      password: household.password,
    });
    if (action) params.set('action', action);
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        params.set(k, extra[k]);
      });
    }
    return base + '/player_api.php?' + params.toString();
  }

  function fetchHeaders() {
    // Custom Accept / User-Agent force a CORS preflight in WKWebView and Safari.
    // Xtream hosts almost never answer OPTIONS, which surfaces as WebKit "Load failed".
    // Only send those headers when CapacitorHttp is actually patching fetch.
    if (capacitorNative() && capacitorHttpEnabled()) {
      return {
        Accept: 'application/json,text/plain,*/*',
        'User-Agent': USER_AGENT,
      };
    }
    return { Accept: '*/*' };
  }

  function friendlyNetworkError(err) {
    const msg = String((err && err.message) || err || '');
    if (/load failed|failed to fetch|networkerror|network request failed|the internet connection appears to be offline/i.test(msg)) {
      return new Error(
        'Could not reach the server. Check the URL and network, try http:// if HTTPS fails, and confirm the provider is online.'
      );
    }
    return err instanceof Error ? err : new Error(msg || 'Request failed');
  }

  async function fetchJson(url) {
    let res;
    const requestUrl =
      global.CinemaNet && typeof CinemaNet.requestUrl === 'function'
        ? CinemaNet.requestUrl(url)
        : url;
    try {
      res = await fetch(requestUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: fetchHeaders(),
      });
    } catch (err) {
      throw friendlyNetworkError(err);
    }
    if (res.status === 466) {
      throw new Error('Provider blocked the request (HTTP 466).');
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    try {
      return await res.json();
    } catch (err) {
      throw new Error('Unexpected response from provider.');
    }
  }

  async function authenticate(server, username, password) {
    // Preserve an explicit http(s) scheme from the caller (e.g. HTTP retry after HTTPS failure).
    const household = {
      server: normalizeServer(server, {
        preferHttps: capacitorNative() && !/^http:\/\//i.test(String(server || '').trim()),
      }),
      username: String(username || '').trim(),
      password: String(password || ''),
    };
    if (!household.server || !household.username || !household.password) {
      throw new Error('Server, username, and password are required.');
    }
    const data = await fetchJson(apiUrl(household));
    if (!data || !data.user_info) throw new Error('Unexpected response from provider.');
    const auth = data.user_info.auth;
    const status = String(data.user_info.status || '').toLowerCase();
    if (auth === 0 || auth === '0') throw new Error('Invalid username or password.');
    if (status === 'disabled' || status === 'expired' || status === 'banned') {
      throw new Error('Account is inactive or expired.');
    }
    household.userInfo = sanitizeUserInfo(data.user_info);
    household.serverInfo = data.server_info || {};
    saveHousehold(household);
    return household;
  }

  function mediaUrl(household, item) {
    if (item && item.url) return String(item.url);
    if (!household) throw new Error('No stream URL available.');
    const base = streamBase(household);
    const kind = (item && item.kind) || 'live';
    const id = encodeURIComponent(String(item.id || item));
    const user = encodeURIComponent(household.username);
    const pass = encodeURIComponent(household.password);
    if (kind === 'vod') {
      const ext = encodeURIComponent(item.extension || 'mp4');
      return base + '/movie/' + user + '/' + pass + '/' + id + '.' + ext;
    }
    if (kind === 'series' || kind === 'episode') {
      const ext = encodeURIComponent(item.extension || 'mp4');
      return base + '/series/' + user + '/' + pass + '/' + id + '.' + ext;
    }
    return base + '/live/' + user + '/' + pass + '/' + id + '.m3u8';
  }

  function streamUrl(household, streamIdOrItem) {
    if (streamIdOrItem && typeof streamIdOrItem === 'object') {
      return mediaUrl(household, streamIdOrItem);
    }
    return mediaUrl(household, { id: streamIdOrItem, kind: 'live' });
  }

  function mapLive(stream, categoryNameById) {
    const catId = String(stream.category_id != null ? stream.category_id : '');
    return {
      kind: 'live',
      id: String(stream.stream_id),
      num: stream.num != null ? Number(stream.num) : 0,
      name: stream.name || ('Channel ' + stream.stream_id),
      categoryId: catId,
      categoryName: categoryNameById[catId] || 'Live',
      logo: stream.stream_icon || '',
      poster: stream.stream_icon || '',
      rating: 0,
      extension: 'm3u8',
    };
  }

  function mapVod(stream, categoryNameById) {
    const catId = String(stream.category_id != null ? stream.category_id : '');
    const rating = parseFloat(stream.rating || stream.rating_5based || 0) || 0;
    return {
      kind: 'vod',
      id: String(stream.stream_id),
      num: stream.num != null ? Number(stream.num) : 0,
      name: stream.name || ('Movie ' + stream.stream_id),
      categoryId: catId,
      categoryName: categoryNameById[catId] || 'Movies',
      logo: stream.stream_icon || '',
      poster: stream.stream_icon || '',
      rating: rating,
      extension: stream.container_extension || 'mp4',
      plot: stream.plot || '',
    };
  }

  function mapSeries(stream, categoryNameById) {
    const catId = String(stream.category_id != null ? stream.category_id : '');
    const rating = parseFloat(stream.rating || stream.rating_5based || 0) || 0;
    const cover = stream.cover || stream.stream_icon || '';
    return {
      kind: 'series',
      id: String(stream.series_id != null ? stream.series_id : stream.stream_id),
      num: stream.num != null ? Number(stream.num) : 0,
      name: stream.name || ('Series ' + (stream.series_id || '')),
      categoryId: catId,
      categoryName: categoryNameById[catId] || 'Series',
      logo: cover,
      poster: cover,
      rating: rating,
      extension: 'mp4',
      plot: stream.plot || '',
      genre: stream.genre || '',
    };
  }

  function buildCatalog(kind, categories, streams, mapper) {
    const categoryNameById = {};
    categories.forEach(function (c) {
      categoryNameById[String(c.category_id)] = c.category_name || 'Category';
    });
    const mapped = streams.map(function (s) {
      return mapper(s, categoryNameById);
    });
    if (kind === 'vod' || kind === 'series') {
      mapped.sort(function (a, b) {
        return (b.rating || 0) - (a.rating || 0) || (a.num || 0) - (b.num || 0);
      });
    } else {
      mapped.sort(function (a, b) {
        return (a.num || 0) - (b.num || 0);
      });
    }
    const byCategory = {};
    mapped.forEach(function (s) {
      if (!byCategory[s.categoryId]) byCategory[s.categoryId] = [];
      byCategory[s.categoryId].push(s);
    });
    return {
      kind: kind,
      categories: categories.map(function (c) {
        return { id: String(c.category_id), name: c.category_name || 'Category' };
      }),
      streams: mapped,
      byCategory: byCategory,
      byId: mapped.reduce(function (acc, s) {
        acc[s.id] = s;
        return acc;
      }, {}),
      fetchedAt: Date.now(),
    };
  }

  function cacheKey(household, kind) {
    return (
      'cinema.catalog.' +
      kind +
      '.' +
      CACHE_VERSION +
      ':' +
      household.username +
      '@' +
      normalizeServer(household.server)
    );
  }

  function deflate(catalog) {
    return {
      kind: catalog.kind,
      fetchedAt: catalog.fetchedAt,
      categories: catalog.categories,
      streams: catalog.streams.map(function (s) {
        return [
          s.id,
          s.name,
          s.categoryId,
          s.logo || '',
          s.num || 0,
          s.rating || 0,
          s.extension || '',
          s.plot || '',
          s.genre || '',
        ];
      }),
    };
  }

  function inflate(slim) {
    const kind = slim.kind || 'live';
    const categoryNameById = {};
    (slim.categories || []).forEach(function (c) {
      categoryNameById[c.id] = c.name;
    });
    const mapped = (slim.streams || []).map(function (row) {
      const catId = String(row[2] || '');
      return {
        kind: kind,
        id: String(row[0]),
        name: row[1] || String(row[0]),
        categoryId: catId,
        categoryName:
          categoryNameById[catId] ||
          (kind === 'vod' ? 'Movies' : kind === 'series' ? 'Series' : 'Live'),
        logo: row[3] || '',
        poster: row[3] || '',
        num: row[4] || 0,
        rating: row[5] || 0,
        extension: row[6] || (kind === 'live' ? 'm3u8' : 'mp4'),
        plot: row[7] || '',
        genre: row[8] || '',
      };
    });
    const byCategory = {};
    mapped.forEach(function (s) {
      if (!byCategory[s.categoryId]) byCategory[s.categoryId] = [];
      byCategory[s.categoryId].push(s);
    });
    return {
      kind: kind,
      categories: slim.categories || [],
      streams: mapped,
      byCategory: byCategory,
      byId: mapped.reduce(function (acc, s) {
        acc[s.id] = s;
        return acc;
      }, {}),
      fetchedAt: slim.fetchedAt,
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
        reject(req.error || new Error('IndexedDB open failed'));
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

  async function readCache(household, kind) {
    if (
      memory[kind] &&
      memory[kind]._cacheKey === cacheKey(household, kind) &&
      Date.now() - memory[kind].fetchedAt < CATALOG_TTL_MS
    ) {
      return memory[kind];
    }
    const key = cacheKey(household, kind);
    try {
      const slim = await idbGet(key);
      if (slim && slim.fetchedAt && Date.now() - slim.fetchedAt < CATALOG_TTL_MS) {
        const catalog = inflate(slim);
        catalog._cacheKey = key;
        memory[kind] = catalog;
        return catalog;
      }
    } catch (e) {
      /* fall through to localStorage */
    }
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.fetchedAt || Date.now() - parsed.fetchedAt > CATALOG_TTL_MS) {
        return null;
      }
      const catalog = inflate(parsed);
      catalog._cacheKey = key;
      memory[kind] = catalog;
      return catalog;
    } catch (e2) {
      return null;
    }
  }

  async function writeCache(household, kind, catalog) {
    catalog._cacheKey = cacheKey(household, kind);
    memory[kind] = catalog;
    const slim = deflate(catalog);
    try {
      await idbSet(catalog._cacheKey, slim);
      return;
    } catch (e) {
      console.warn('Catalog IndexedDB cache skipped', e && e.name);
    }
    try {
      localStorage.setItem(catalog._cacheKey, JSON.stringify(slim));
    } catch (e2) {
      console.warn('Catalog disk cache skipped', e2 && e2.name);
    }
  }

  async function loadLiveCatalog(household, options) {
    const opts = options || {};
    const onProgress = opts.onProgress || function () {};
    if (!opts.force) {
      const cached = await readCache(household, 'live');
      if (cached) {
        onProgress('Loaded ' + cached.streams.length + ' channels from cache');
        refreshLive(household).catch(function () {});
        return cached;
      }
    }
    onProgress('Loading live categories…');
    const categories = await fetchJson(apiUrl(household, 'get_live_categories'));
    onProgress('Loading live channels…');
    const streams = await fetchJson(apiUrl(household, 'get_live_streams'));
    const catalog = buildCatalog(
      'live',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapLive
    );
    await writeCache(household, 'live', catalog);
    onProgress('');
    return catalog;
  }

  async function refreshLive(household) {
    const categories = await fetchJson(apiUrl(household, 'get_live_categories'));
    const streams = await fetchJson(apiUrl(household, 'get_live_streams'));
    const catalog = buildCatalog(
      'live',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapLive
    );
    await writeCache(household, 'live', catalog);
    return catalog;
  }

  async function loadVodCatalog(household, options) {
    const opts = options || {};
    const onProgress = opts.onProgress || function () {};
    if (!opts.force) {
      const cached = await readCache(household, 'vod');
      if (cached) {
        onProgress('Loaded ' + cached.streams.length + ' movies from cache');
        refreshVod(household).catch(function () {});
        return cached;
      }
    }
    onProgress('Loading movie categories…');
    const categories = await fetchJson(apiUrl(household, 'get_vod_categories'));
    onProgress('Loading on-demand movies…');
    const streams = await fetchJson(apiUrl(household, 'get_vod_streams'));
    onProgress(
      'Organizing ' + (Array.isArray(streams) ? streams.length : 0) + ' movies…'
    );
    const catalog = buildCatalog(
      'vod',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapVod
    );
    await writeCache(household, 'vod', catalog);
    onProgress('');
    return catalog;
  }

  async function refreshVod(household) {
    const categories = await fetchJson(apiUrl(household, 'get_vod_categories'));
    const streams = await fetchJson(apiUrl(household, 'get_vod_streams'));
    const catalog = buildCatalog(
      'vod',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapVod
    );
    await writeCache(household, 'vod', catalog);
    return catalog;
  }

  function seriesCacheHasGenres(catalog) {
    if (!catalog || !catalog.streams || !catalog.streams.length) return false;
    const sample = Math.min(catalog.streams.length, 40);
    for (let i = 0; i < sample; i++) {
      if (catalog.streams[i] && catalog.streams[i].genre) return true;
    }
    return false;
  }

  async function loadSeriesCatalog(household, options) {
    const opts = options || {};
    const onProgress = opts.onProgress || function () {};
    if (!opts.force) {
      const cached = await readCache(household, 'series');
      if (cached && seriesCacheHasGenres(cached)) {
        onProgress('Loaded ' + cached.streams.length + ' shows from cache');
        refreshSeries(household).catch(function () {});
        return cached;
      }
    }
    onProgress('Loading series categories…');
    const categories = await fetchJson(apiUrl(household, 'get_series_categories'));
    onProgress('Loading TV shows…');
    const streams = await fetchJson(apiUrl(household, 'get_series'));
    onProgress(
      'Organizing ' + (Array.isArray(streams) ? streams.length : 0) + ' shows…'
    );
    const catalog = buildCatalog(
      'series',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapSeries
    );
    await writeCache(household, 'series', catalog);
    onProgress('');
    return catalog;
  }

  async function refreshSeries(household) {
    const categories = await fetchJson(apiUrl(household, 'get_series_categories'));
    const streams = await fetchJson(apiUrl(household, 'get_series'));
    const catalog = buildCatalog(
      'series',
      Array.isArray(categories) ? categories : [],
      Array.isArray(streams) ? streams : [],
      mapSeries
    );
    await writeCache(household, 'series', catalog);
    return catalog;
  }

  function flattenEpisodes(info) {
    const episodes = [];
    if (!info || !info.episodes) return episodes;
    const seasons = info.episodes;
    const keys = Object.keys(seasons).sort(function (a, b) {
      return Number(a) - Number(b);
    });
    keys.forEach(function (seasonKey) {
      const list = seasons[seasonKey] || [];
      list.forEach(function (ep) {
        const id = ep.id || ep.stream_id || ep.episode_id;
        if (!id) return;
        const info = ep.info || {};
        episodes.push({
          kind: 'episode',
          id: String(id),
          name: ep.title || ep.name || ('Episode ' + (ep.episode_num || '')),
          season: Number(seasonKey) || Number(ep.season) || 0,
          episode: Number(ep.episode_num != null ? ep.episode_num : ep.episode) || 0,
          extension: (ep.container_extension || info.container_extension || 'mp4'),
          plot: info.plot || ep.plot || '',
          poster: info.movie_image || info.cover || ep.movie_image || '',
          duration: info.duration || ep.duration || '',
          durationSecs: Number(info.duration_secs || ep.duration_secs || 0) || 0,
        });
      });
    });
    return episodes;
  }

  async function loadSeriesInfo(household, seriesId) {
    const data = await fetchJson(
      apiUrl(household, 'get_series_info', { series_id: String(seriesId) })
    );
    const info = data && data.info ? data.info : {};
    const episodes = flattenEpisodes(data);
    const backdrop =
      (Array.isArray(info.backdrop_path) && info.backdrop_path[0]) ||
      info.backdrop_path ||
      info.backdrop ||
      '';
    return {
      seriesId: String(seriesId),
      name: info.name || info.title || '',
      plot: info.plot || info.description || '',
      cover: info.cover || info.movie_image || '',
      backdrop: backdrop || info.cover || info.movie_image || '',
      genre: info.genre || '',
      rating: parseFloat(info.rating || info.rating_5based || 0) || 0,
      released: info.releaseDate || info.releasedate || info.release_date || '',
      cast: info.cast || '',
      director: info.director || '',
      country: info.country || '',
      episodes: episodes,
      seasons: (function () {
        const bySeason = {};
        episodes.forEach(function (ep) {
          const key = String(ep.season || 0);
          if (!bySeason[key]) bySeason[key] = [];
          bySeason[key].push(ep);
        });
        return bySeason;
      })(),
      raw: data,
    };
  }

  async function loadCatalog(household, options) {
    return loadVodCatalog(household, options);
  }

  function topRated(catalog, limit) {
    const n = limit || 10;
    if (!catalog || !catalog.streams) return [];
    return catalog.streams
      .filter(function (s) {
        return s.poster && (s.rating || 0) > 0;
      })
      .slice()
      .sort(function (a, b) {
        return (b.rating || 0) - (a.rating || 0);
      })
      .slice(0, n);
  }

  function featured(catalog, count) {
    const n = count || 8;
    const top = topRated(catalog, 40);
    if (top.length) return top.slice(0, n);
    return (catalog.streams || [])
      .filter(function (s) {
        return !!s.poster;
      })
      .slice(0, n);
  }

  function absoluteArt(url) {
    const value = String(url || '').trim();
    return /^https?:\/\//i.test(value) ? value : '';
  }

  function mapVodInfo(data, vodId) {
    const info = (data && data.info) || {};
    const movie = (data && data.movie_data) || {};
    let backdrop = '';
    if (Array.isArray(info.backdrop_path) && info.backdrop_path.length) {
      backdrop = info.backdrop_path[0] || '';
    } else if (typeof info.backdrop_path === 'string') {
      backdrop = info.backdrop_path;
    }
    const poster = absoluteArt(info.movie_image) || absoluteArt(info.cover_big);
    return {
      id: String(vodId || movie.stream_id || ''),
      name: info.name || info.o_name || movie.name || '',
      plot: info.plot || info.description || '',
      poster: poster,
      backdrop: absoluteArt(backdrop) || absoluteArt(info.cover_big) || poster,
      genre: info.genre || '',
      cast: info.cast || info.actors || '',
      director: info.director || '',
      rating: info.rating || '',
      released: info.releasedate || info.release_date || '',
      duration: info.duration || '',
      durationSecs: Number(info.duration_secs) || 0,
      mpaa: info.mpaa_rating || info.age || '',
      country: info.country || '',
      extension: movie.container_extension || '',
    };
  }

  async function loadVodInfo(household, vodId) {
    const data = await fetchJson(apiUrl(household, 'get_vod_info', { vod_id: String(vodId) }));
    return mapVodInfo(data, vodId);
  }

  function mergeCatalogs(vod, series) {
    const streams = []
      .concat((vod && vod.streams) || [])
      .concat((series && series.streams) || []);
    const byId = {};
    streams.forEach(function (s) {
      byId[s.kind + ':' + s.id] = s;
      byId[s.id] = s;
    });
    return {
      kind: 'mixed',
      categories: [],
      streams: streams,
      byCategory: {},
      byId: byId,
      fetchedAt: Date.now(),
      vod: vod || null,
      series: series || null,
    };
  }

  global.CinemaXtream = {
    STORAGE_KEY: STORAGE_KEY,
    USER_AGENT: USER_AGENT,
    CACHE_VERSION: CACHE_VERSION,
    normalizeServer: normalizeServer,
    isCleartextServer: isCleartextServer,
    redactUrl: redactUrl,
    loadHousehold: loadHousehold,
    hydrateHousehold: hydrateHousehold,
    saveHousehold: saveHousehold,
    clearHousehold: clearHousehold,
    authenticate: authenticate,
    mediaUrl: mediaUrl,
    streamUrl: streamUrl,
    loadCatalog: loadCatalog,
    loadVodCatalog: loadVodCatalog,
    loadLiveCatalog: loadLiveCatalog,
    loadSeriesCatalog: loadSeriesCatalog,
    loadSeriesInfo: loadSeriesInfo,
    loadVodInfo: loadVodInfo,
    mapVodInfo: mapVodInfo,
    flattenEpisodes: flattenEpisodes,
    topRated: topRated,
    featured: featured,
    mergeCatalogs: mergeCatalogs,
    maxConnections: maxConnections,
    allowLivePreview: allowLivePreview,
    getNowNextEpg: getNowNextEpg,
    normalizeEpgEntry: normalizeEpgEntry,
    normalizeEpgList: normalizeEpgList,
    pickNowNext: pickNowNext,
    clearEpgCache: clearEpgCache,
    buildCatalog: buildCatalog,
    mapVod: mapVod,
    mapSeries: mapSeries,
    mapLive: mapLive,
    deflate: deflate,
    inflate: inflate,
  };
})(typeof window !== 'undefined' ? window : globalThis);

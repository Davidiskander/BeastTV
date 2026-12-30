(function (global) {
  const PAGE_SIZE = 36;
  const TOP_PICKS = 24;
  const RECENT_LIMIT = 8;
  const DEBOUNCE_MS = 60;
  const INDEX_VERSION = 2;

  const QUALITY_RE =
    /\b(4k|uhd|fhd|hd|sd|hdr|hevc|h265|h264|x264|x265|bluray|webrip|web-dl|dvdrip|cam|hdcam)\b/g;
  const YEAR_RE = /\b(?:19|20)\d{2}\b/g;

  let index = [];
  let indexKey = '';
  let bound = null;
  let kindFilter = 'all';
  let shown = PAGE_SIZE;
  let lastHits = [];
  let lastQuery = '';
  let debounceTimer = 0;
  let renderSeq = 0;
  let openQuery = '';

  function fold(value) {
    let s = String(value || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.toLowerCase();
    s = s.replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }

  function coreName(value) {
    let raw = String(value || '');
    raw = raw.replace(/^\s*[A-Za-z]{2,3}\s*[|:/\-–]\s*/, '');
    let s = fold(raw);
    s = s.replace(YEAR_RE, ' ');
    s = s.replace(QUALITY_RE, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function tokenize(value) {
    const folded = fold(value);
    return folded ? folded.split(' ') : [];
  }

  function editDistanceAtMost1(a, b) {
    if (a === b) return true;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    if (la === lb) {
      let diffs = 0;
      let swapAt = -1;
      for (let i = 0; i < la; i++) {
        if (a.charAt(i) === b.charAt(i)) continue;
        diffs += 1;
        if (diffs === 1) swapAt = i;
        if (diffs > 2) return false;
      }
      if (diffs <= 1) return true;
      return (
        diffs === 2 &&
        swapAt >= 0 &&
        a.charAt(swapAt) === b.charAt(swapAt + 1) &&
        a.charAt(swapAt + 1) === b.charAt(swapAt)
      );
    }
    if (la > lb) return editDistanceAtMost1(b, a);
    let i = 0;
    let j = 0;
    let skipped = false;
    while (i < la && j < lb) {
      if (a.charAt(i) === b.charAt(j)) {
        i += 1;
        j += 1;
        continue;
      }
      if (skipped) return false;
      skipped = true;
      j += 1;
    }
    return true;
  }

  function wordStarts(hay, token) {
    if (!hay || !token) return false;
    if (hay.indexOf(token) === 0) return true;
    return hay.indexOf(' ' + token) >= 0;
  }

  function hasToken(hay, token) {
    return !!(hay && token && hay.indexOf(token) >= 0);
  }

  function fuzzyWord(hay, token) {
    if (!hay || token.length < 4) return false;
    const words = hay.split(' ');
    const first = token.charAt(0);
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (!word || word.charAt(0) !== first) continue;
      if (editDistanceAtMost1(word, token)) return true;
    }
    return false;
  }

  function tokenMatch(entry, token) {
    if (wordStarts(entry.fold, token) || wordStarts(entry.core, token)) return 3;
    if (hasToken(entry.fold, token) || hasToken(entry.core, token)) return 2;
    if (wordStarts(entry.catFold, token) || wordStarts(entry.genreFold, token)) return 1;
    if (hasToken(entry.catFold, token) || hasToken(entry.genreFold, token)) return 1;
    if (fuzzyWord(entry.core || entry.fold, token)) return 0.5;
    return 0;
  }

  function ratingBoost(entry) {
    return Math.min(40, (entry.rating || 0) * 4);
  }

  function scoreEntry(entry, q, tokens) {
    if (entry.kind === 'live' && /^\d+$/.test(q) && String(entry.num) === q) {
      return 960;
    }
    if (entry.fold === q || entry.core === q) return 1000 + ratingBoost(entry);
    if (
      entry.fold.indexOf(q) === 0 ||
      entry.core.indexOf(q) === 0 ||
      wordStarts(entry.fold, q) ||
      wordStarts(entry.core, q)
    ) {
      return 840 + ratingBoost(entry) + Math.max(0, 20 - entry.fold.length);
    }

    if (q.length === 1) {
      if (wordStarts(entry.catFold, q)) return 180 + ratingBoost(entry);
      return 0;
    }

    let min = 9;
    let nameHits = 0;
    for (let i = 0; i < tokens.length; i++) {
      const hit = tokenMatch(entry, tokens[i]);
      if (!hit) return 0;
      if (hit >= 2) nameHits += 1;
      if (hit < min) min = hit;
    }

    let score = 200;
    if (nameHits === tokens.length && min >= 3) score = 700;
    else if (nameHits === tokens.length && (entry.fold.indexOf(q) >= 0 || entry.core.indexOf(q) >= 0)) {
      score = 540;
    } else if (nameHits === tokens.length) score = 420;
    else if (nameHits > 0) score = 260;
    else if (min >= 1) score = 180;
    else score = 120;
    return score + ratingBoost(entry);
  }

  function visibleStreams(catalog) {
    if (!catalog) return [];
    if (global.CinemaLibrary && typeof CinemaLibrary.visibleCatalog === 'function') {
      const vis = CinemaLibrary.visibleCatalog(catalog);
      return (vis && vis.streams) || [];
    }
    return catalog.streams || [];
  }

  function hiddenStamp() {
    if (!global.CinemaLibrary) return '';
    const items =
      typeof CinemaLibrary.hiddenItems === 'function' ? CinemaLibrary.hiddenItems().slice() : [];
    const cats =
      typeof CinemaLibrary.hiddenCategories === 'function'
        ? CinemaLibrary.hiddenCategories().slice()
        : [];
    items.sort();
    cats.sort();
    return items.join(',') + '/' + cats.join(',');
  }

  function catalogFingerprint(catalogs) {
    const cats = catalogs || {};
    const profile =
      global.CinemaProfiles && CinemaProfiles.getActive ? CinemaProfiles.getActive() : null;
    function part(cat, kind) {
      if (!cat) return kind + ':0';
      return (
        kind +
        ':' +
        (cat.fetchedAt || 0) +
        ':' +
        ((cat.streams && cat.streams.length) || 0)
      );
    }
    return (
      INDEX_VERSION +
      ':' +
      (profile && profile.id ? profile.id : '') +
      ':' +
      hiddenStamp() +
      ':' +
      part(cats.vod, 'vod') +
      ':' +
      part(cats.series, 'series') +
      ':' +
      part(cats.live, 'live')
    );
  }

  function buildIndex(catalogs) {
    const cats = catalogs || {};
    const next = [];
    ['vod', 'series', 'live'].forEach(function (kind) {
      visibleStreams(cats[kind]).forEach(function (stream) {
        const name = stream.name || '';
        const folded = fold(name);
        next.push({
          stream: stream,
          kind: stream.kind || kind,
          name: name,
          fold: folded,
          core: coreName(name) || folded,
          catFold: fold(stream.categoryName || ''),
          genreFold: fold(stream.genre || ''),
          num: stream.num || 0,
          rating: stream.rating || 0,
        });
      });
    });
    return next;
  }

  function ensureIndex(catalogs) {
    const key = catalogFingerprint(catalogs);
    if (key === indexKey && index.length) return index;
    index = buildIndex(catalogs);
    indexKey = key;
    return index;
  }

  function searchIndex(entries, query, options) {
    const opts = options || {};
    const kind = opts.kind && opts.kind !== 'all' ? opts.kind : '';
    const limit = opts.limit || 0;
    const q = fold(query);
    const tokens = q ? q.split(' ') : [];
    const hits = [];
    if (!q) return hits;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (kind && entry.kind !== kind) continue;
      const score = scoreEntry(entry, q, tokens);
      if (!score) continue;
      hits.push({ entry: entry, score: score });
    }
    hits.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if ((b.entry.rating || 0) !== (a.entry.rating || 0)) {
        return (b.entry.rating || 0) - (a.entry.rating || 0);
      }
      return a.entry.fold < b.entry.fold ? -1 : a.entry.fold > b.entry.fold ? 1 : 0;
    });
    if (limit && hits.length > limit) return hits.slice(0, limit);
    return hits;
  }

  function topPicks(entries, kind, limit) {
    const max = limit || TOP_PICKS;
    const pool = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (kind && kind !== 'all' && entry.kind !== kind) continue;
      if (entry.kind === 'live') continue;
      if (!(entry.stream.poster || entry.stream.logo)) continue;
      if ((entry.rating || 0) <= 0) continue;
      pool.push(entry);
    }
    pool.sort(function (a, b) {
      return (b.rating || 0) - (a.rating || 0);
    });
    if (pool.length) return pool.slice(0, max);
    const fallback = [];
    for (let i = 0; i < entries.length && fallback.length < max; i++) {
      const entry = entries[i];
      if (kind && kind !== 'all' && entry.kind !== kind) continue;
      fallback.push(entry);
    }
    return fallback;
  }

  function kindCounts(entries) {
    const counts = { all: 0, vod: 0, series: 0, live: 0 };
    for (let i = 0; i < entries.length; i++) {
      const kind = entries[i].kind;
      counts.all += 1;
      if (counts[kind] != null) counts[kind] += 1;
    }
    return counts;
  }

  function recentKey() {
    const profile =
      global.CinemaProfiles && CinemaProfiles.getActive ? CinemaProfiles.getActive() : null;
    return 'cinema.search.recent.' + (profile && profile.id ? profile.id : 'default');
  }

  function loadRecents() {
    try {
      const raw = global.localStorage && localStorage.getItem(recentKey());
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(Boolean).slice(0, RECENT_LIMIT) : [];
    } catch (err) {
      return [];
    }
  }

  function saveRecents(list) {
    try {
      if (global.localStorage) localStorage.setItem(recentKey(), JSON.stringify(list.slice(0, RECENT_LIMIT)));
    } catch (err) {}
  }

  function rememberRecent(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return;
    const next = [q].concat(
      loadRecents().filter(function (item) {
        return fold(item) !== fold(q);
      })
    );
    saveRecents(next);
  }

  function clearRecents() {
    saveRecents([]);
  }

  function $(id) {
    return document.getElementById(id);
  }

  function catalogsNow() {
    if (bound && typeof bound.getCatalogs === 'function') return bound.getCatalogs() || {};
    if (global.CinemaHome && CinemaHome.getCatalogs) return CinemaHome.getCatalogs() || {};
    return {};
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function kindLabel(kind) {
    if (kind === 'live') return 'Live TV';
    if (kind === 'series') return 'Series';
    return 'Movie';
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlightName(name, query) {
    const raw = String(name || '');
    const tokens = String(query || '')
      .trim()
      .split(/\s+/)
      .filter(function (t) {
        return t.length >= 1;
      });
    if (!tokens.length) return escapeHtml(raw);
    const re = new RegExp('(' + tokens.map(escapeRegExp).join('|') + ')', 'ig');
    let html = '';
    let last = 0;
    raw.replace(re, function (match, _g, offset) {
      html += escapeHtml(raw.slice(last, offset));
      html += '<mark>' + escapeHtml(match) + '</mark>';
      last = offset + match.length;
      return match;
    });
    html += escapeHtml(raw.slice(last));
    return html;
  }

  function setHidden(el, hidden) {
    if (!el) return;
    el.hidden = !!hidden;
    if (hidden) el.setAttribute('hidden', '');
    else el.removeAttribute('hidden');
  }

  function availableKinds() {
    const counts = kindCounts(index);
    return {
      vod: counts.vod > 0,
      series: counts.series > 0,
      live: counts.live > 0,
      all: counts.all > 0,
    };
  }

  function renderFilters() {
    const row = $('search-filters');
    if (!row) return;
    const kinds = availableKinds();
    const buttons = row.querySelectorAll('[data-kind]');
    buttons.forEach(function (btn) {
      const kind = btn.getAttribute('data-kind');
      const show = kind === 'all' || kinds[kind];
      setHidden(btn, !show);
      btn.classList.toggle('is-active', kindFilter === kind);
      btn.setAttribute('aria-pressed', kindFilter === kind ? 'true' : 'false');
    });
    if (kindFilter !== 'all' && !kinds[kindFilter]) kindFilter = 'all';
  }

  function renderRecents() {
    const box = $('search-recents');
    if (!box) return;
    const recents = loadRecents();
    if (fold(lastQuery) || !recents.length) {
      box.innerHTML = '';
      setHidden(box, true);
      return;
    }
    setHidden(box, false);
    box.innerHTML =
      '<div class="search-recents-head"><span>Recent</span>' +
      '<button type="button" class="search-clear-recents focusable" id="search-clear-recents">Clear</button></div>' +
      '<div class="search-recent-row">' +
      recents
        .map(function (q) {
          return (
            '<button type="button" class="search-chip search-recent focusable" data-recent="' +
            escapeHtml(q) +
            '">' +
            escapeHtml(q) +
            '</button>'
          );
        })
        .join('') +
      '</div>';
  }

  function hitButton(entry, query) {
    const stream = entry.stream;
    const art = stream.poster || stream.logo || '';
    const live = entry.kind === 'live';
    return (
      '<button type="button" class="search-hit focusable' +
      (live ? ' is-live' : '') +
      '" data-kind="' +
      escapeHtml(entry.kind) +
      '" data-id="' +
      escapeHtml(stream.id) +
      '">' +
      (art
        ? '<img src="' +
          escapeHtml(art) +
          '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />'
        : '<img alt="" />') +
      '<span class="meta"><span class="name">' +
      highlightName(stream.name, query) +
      '</span><span class="kind">' +
      kindLabel(entry.kind) +
      (stream.categoryName ? ' · ' + escapeHtml(stream.categoryName) : '') +
      '</span></span></button>'
    );
  }

  function renderResults() {
    const box = $('search-results');
    const status = $('search-status');
    const catalogs = catalogsNow();
    ensureIndex(catalogs);
    renderFilters();
    const q = lastQuery;
    const folded = fold(q);
    renderRecents();

    if (!index.length) {
      if (status) status.textContent = '';
      if (box) {
        box.innerHTML = '<p class="muted search-note">Library is still loading…</p>';
      }
      return;
    }

    let entries = [];
    let note = '';
    if (!folded) {
      entries = topPicks(index, kindFilter, TOP_PICKS);
      note = entries.length ? (kindFilter === 'live' ? 'Channels' : 'Top picks') : 'Search movies, shows and channels';
      lastHits = entries.map(function (entry) {
        return { entry: entry, score: 0 };
      });
    } else {
      lastHits = searchIndex(index, q, { kind: kindFilter });
      entries = lastHits.map(function (hit) {
        return hit.entry;
      });
      if (!entries.length) {
        note = 'No matches for “' + q.trim() + '”';
      } else {
        const n = entries.length;
        note = n + (n === 1 ? ' result' : ' results');
      }
    }

    if (status) status.textContent = note;
    if (!box) return;
    if (!entries.length) {
      box.innerHTML =
        '<p class="muted search-note">' +
        (folded ? 'Try a shorter name, or switch Movies / Series / Live TV.' : 'Search movies, shows and channels') +
        '</p>';
      return;
    }

    const page = entries.slice(0, shown);
    let html = page
      .map(function (entry) {
        return hitButton(entry, folded ? q : '');
      })
      .join('');
    if (entries.length > shown) {
      html +=
        '<button type="button" class="search-more focusable" id="search-more">Show more</button>';
    }
    box.innerHTML = html;
  }

  function scheduleRender() {
    if (debounceTimer) clearTimeout(debounceTimer);
    const seq = ++renderSeq;
    debounceTimer = setTimeout(function () {
      debounceTimer = 0;
      if (seq !== renderSeq) return;
      shown = PAGE_SIZE;
      renderResults();
    }, fold(lastQuery) ? DEBOUNCE_MS : 0);
  }

  function activateHit(btn) {
    if (!btn || !bound || typeof bound.onSelect !== 'function') return;
    const kind = btn.getAttribute('data-kind');
    const id = btn.getAttribute('data-id');
    const catalogs = catalogsNow();
    let cat =
      kind === 'live' ? catalogs.live : kind === 'series' ? catalogs.series : catalogs.vod;
    if (cat && global.CinemaLibrary && typeof CinemaLibrary.visibleCatalog === 'function') {
      cat = CinemaLibrary.visibleCatalog(cat);
    }
    const stream = cat && cat.byId && cat.byId[id];
    if (!stream) return;
    if (global.CinemaLibrary && typeof CinemaLibrary.isHidden === 'function' && CinemaLibrary.isHidden(stream)) {
      return;
    }
    rememberRecent(lastQuery);
    bound.onSelect(stream);
  }

  function onResultsClick(e) {
    const more = e.target.closest && e.target.closest('#search-more');
    if (more) {
      shown += PAGE_SIZE;
      renderResults();
      const hits = document.querySelectorAll('#search-results .search-hit');
      const next = $('search-more') || hits[hits.length - 1];
      if (next) next.focus();
      return;
    }
    const hit = e.target.closest && e.target.closest('.search-hit');
    if (hit) activateHit(hit);
  }

  function onChromeClick(e) {
    const chip = e.target.closest && e.target.closest('#search-filters [data-kind]');
    if (chip) {
      kindFilter = chip.getAttribute('data-kind') || 'all';
      shown = PAGE_SIZE;
      renderResults();
      return;
    }
    const recent = e.target.closest && e.target.closest('[data-recent]');
    if (recent) {
      const input = $('search-input');
      const value = recent.getAttribute('data-recent') || '';
      if (input) input.value = value;
      lastQuery = value;
      shown = PAGE_SIZE;
      renderResults();
      if (input) input.focus();
      return;
    }
    if (e.target.closest && e.target.closest('#search-clear-recents')) {
      clearRecents();
      renderRecents();
      return;
    }
    if (e.target.closest && e.target.closest('#search-clear')) {
      const input = $('search-input');
      if (input) input.value = '';
      lastQuery = '';
      shown = PAGE_SIZE;
      renderResults();
      updateClear();
      if (input) input.focus();
    }
  }

  function updateClear() {
    const input = $('search-input');
    const clear = $('search-clear');
    if (!clear) return;
    setHidden(clear, !(input && input.value));
  }

  function isOpen() {
    const modal = $('search-modal');
    return !!(modal && !modal.hidden);
  }

  function open() {
    const modal = $('search-modal');
    const input = $('search-input');
    if (!modal) return;
    modal.hidden = false;
    modal.removeAttribute('hidden');
    ensureIndex(catalogsNow());
    if (input) {
      input.value = openQuery || '';
      lastQuery = input.value;
    }
    kindFilter = 'all';
    shown = PAGE_SIZE;
    updateClear();
    renderResults();
    setTimeout(function () {
      if (input) input.focus();
    }, 0);
  }

  function close() {
    const modal = $('search-modal');
    const input = $('search-input');
    if (input) openQuery = input.value;
    if (modal) {
      modal.hidden = true;
      modal.setAttribute('hidden', '');
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = 0;
    }
    if (bound && typeof bound.onClose === 'function') bound.onClose();
  }

  function catalogsUpdated() {
    indexKey = '';
    if (!isOpen()) return;
    renderResults();
  }

  function focusables() {
    return document.querySelectorAll(
      '#search-input, #search-clear, #search-close, #search-filters .focusable:not([hidden]), #search-recents .focusable, #search-results .focusable'
    );
  }

  function handleKey(action) {
    if (!isOpen()) return false;
    if (action === 'BACK') {
      close();
      return true;
    }
    if (action === 'ENTER') {
      const active = document.activeElement;
      if (active && active.classList.contains('search-hit')) {
        active.click();
        return true;
      }
      if (active && (active.id === 'search-more' || active.classList.contains('search-chip') || active.id === 'search-clear' || active.id === 'search-clear-recents' || active.id === 'search-close')) {
        active.click();
        return true;
      }
      if (active && active.id === 'search-input') {
        const first = document.querySelector('#search-results .search-hit');
        if (first) {
          rememberRecent(lastQuery);
          first.click();
          return true;
        }
      }
    }
    return false;
  }

  function bind(handlers) {
    bound = handlers || {};
    const input = $('search-input');
    const closeBtn = $('search-close');
    const modal = $('search-modal');
    const results = $('search-results');
    if (input && !input._searchBound) {
      input._searchBound = true;
      input.addEventListener('input', function (e) {
        lastQuery = e.target.value;
        openQuery = lastQuery;
        updateClear();
        scheduleRender();
      });
    }
    if (closeBtn && !closeBtn._searchBound) {
      closeBtn._searchBound = true;
      closeBtn.addEventListener('click', close);
    }
    if (results && !results._searchBound) {
      results._searchBound = true;
      results.addEventListener('click', onResultsClick);
    }
    if (modal && !modal._searchBound) {
      modal._searchBound = true;
      modal.addEventListener('click', onChromeClick);
    }
  }

  global.CinemaSearch = {
    fold: fold,
    coreName: coreName,
    tokenize: tokenize,
    catalogFingerprint: catalogFingerprint,
    buildIndex: buildIndex,
    searchIndex: searchIndex,
    topPicks: topPicks,
    kindCounts: kindCounts,
    scoreEntry: scoreEntry,
    loadRecents: loadRecents,
    rememberRecent: rememberRecent,
    clearRecents: clearRecents,
    bind: bind,
    open: open,
    close: close,
    isOpen: isOpen,
    catalogsUpdated: catalogsUpdated,
    focusables: focusables,
    handleKey: handleKey,
    warmup: function () {
      ensureIndex(catalogsNow());
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

(function (global) {
  const VISIBLE_ROW_PAD = 3;
  const VISIBLE_COL_PAD = 7;
  const SHELF_LIMIT = 36;
  const ROW_PREVIEW_LIMIT = 10;
  // Browser/desktop: no remote focus windowing — mouse scroll must reveal every row/card.
  function isPointerBrowse() {
    if (global.CinemaPlatform && typeof CinemaPlatform.isPointerBrowse === 'function') {
      return CinemaPlatform.isPointerBrowse();
    }
    return typeof tizen === 'undefined';
  }
  if (
    typeof document !== 'undefined' &&
    document.documentElement &&
    isPointerBrowse()
  ) {
    document.documentElement.classList.add('js-pointer');
  }
  const GENRE_MODEL_LIMIT = 240;
  const MIN_GENRE_SHELF = 3;
  const GENRE_ORDER = [
    'Action',
    'Comedy',
    'Family',
    'Drama',
    'Animation',
    'Crime',
    'Sci-Fi & Fantasy',
    'Mystery',
    'Documentary',
    'Kids',
    'Reality',
    'Romance',
  ];
  const GENRE_ALIASES = {
    action: 'Action',
    'action & adventure': 'Action',
    adventure: 'Action',
    comedy: 'Comedy',
    family: 'Family',
    drama: 'Drama',
    animation: 'Animation',
    anime: 'Animation',
    crime: 'Crime',
    'sci-fi & fantasy': 'Sci-Fi & Fantasy',
    'sci-fi': 'Sci-Fi & Fantasy',
    'science fiction': 'Sci-Fi & Fantasy',
    fantasy: 'Sci-Fi & Fantasy',
    mystery: 'Mystery',
    documentary: 'Documentary',
    kids: 'Kids',
    children: 'Kids',
    reality: 'Reality',
    romance: 'Romance',
    romantic: 'Romance',
    thriller: 'Mystery',
    horror: 'Mystery',
    western: 'Action',
    soap: 'Drama',
    'war & politics': 'Drama',
    war: 'Drama',
    talk: 'Reality',
    'talk show': 'Reality',
  };

  let household = null;
  let vodCatalog = null;
  let seriesCatalog = null;
  let liveCatalog = null;
  let catalog = null;
  let tab = 'home';
  let rowsModel = [];
  let focusRow = 0;
  let focusCol = 0;
  let featuredList = [];
  let featuredIndex = 0;
  let currentFocusStream = null;
  let onPlayRequest = null;
  let onSwitchProfile = null;
  let onOpenSettings = null;
  let onOpenSeries = null;
  let onOpenInfo = null;
  let onOpenShelf = null;
  let renderToken = 0;
  let shelfState = null;
  let shelfFocus = 0;
  let onShelfClose = null;
  const SHELF_GRID_COLS = 6;
  const SHELF_GRID_ROW_PAD = 2;
  let hoverTimer = null;
  let hoverHideTimer = null;
  let hoverStream = null;
  let hoverAnchor = null;
  let hoverOpen = false;
  let favDirty = false;
  const HOVER_DELAY = 380;
  const HOVER_HIDE_DELAY = 220;
  const PLUS_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>';
  const CHECK_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5l4.2 4.2 8.8-9.2"/></svg>';

  function setHeroFav(on) {
    const btn = $('hero-fav');
    if (!btn) return;
    btn.innerHTML = on ? CHECK_SVG : PLUS_SVG;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  let mountedRowStart = 0;
  let mountedRowEnd = 0;
  let mountedColStart = 0;
  let mountedColEnd = 0;
  let rowFocusCols = {};
  let focusOnTitle = false;
  let tabRowsCache = Object.create(null);
  let activeProfileId = null;
  let liveOnlyMode = false;
  let emptyPlaylistsPrompted = false;
  let heroTimer = null;
  let heroFitBound = false;
  let heroUpdateTimer = null;
  let pendingHeroStream = null;
  const HERO_UPDATE_MS = 180;
  function emptyVodCatalog() {
    return {
      kind: 'vod',
      categories: [],
      streams: [],
      byCategory: {},
      byId: {},
      fetchedAt: Date.now(),
    };
  }

  async function loadMergedLiveCatalog(options) {
    const opts = options || {};
    const parts = [];
    if (household) {
      try {
        parts.push(await CinemaXtream.loadLiveCatalog(household, opts));
      } catch (err) {
        if (!CinemaPlaylists || !CinemaPlaylists.hasEnabled || !CinemaPlaylists.hasEnabled()) {
          throw err;
        }
        console.warn('Xtream live catalog failed', err);
      }
    }
    if (window.CinemaPlaylists && CinemaPlaylists.loadEnabledLiveCatalog) {
      try {
        parts.push(await CinemaPlaylists.loadEnabledLiveCatalog(opts));
      } catch (err) {
        console.warn('Playlist live catalog failed', err);
      }
    }
    if (!parts.length) {
      return {
        kind: 'live',
        categories: [],
        streams: [],
        byCategory: {},
        byId: {},
        fetchedAt: Date.now(),
      };
    }
    if (parts.length === 1) return parts[0];
    if (CinemaPlaylists && CinemaPlaylists.mergeLiveCatalogs) {
      return CinemaPlaylists.mergeLiveCatalogs(parts);
    }
    return parts[0];
  }

  const emptySeriesCatalog = {
    kind: 'series',
    categories: [],
    streams: [],
    byCategory: {},
    byId: {},
    fetchedAt: 0,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(msg) {
    const el = $('home-status');
    const loadingMsg = document.querySelector('.home-loading-msg');
    if (!msg) {
      if (el) {
        el.hidden = true;
        el.textContent = '';
      }
      return;
    }
    if (el) {
      el.hidden = false;
      el.textContent = msg;
    }
    if (loadingMsg) loadingMsg.textContent = msg;
  }

  let liveEpgTimer = null;
  let liveEpgRequest = 0;

  function clearLiveEpgStatus() {
    if (liveEpgTimer) {
      clearTimeout(liveEpgTimer);
      liveEpgTimer = null;
    }
  }

  function formatEpgClock(ms) {
    if (ms == null || !Number.isFinite(ms)) return '';
    const d = new Date(ms);
    const h = d.getHours();
    const m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function scheduleLiveEpg(stream) {
    clearLiveEpgStatus();
    if (!stream || stream.kind !== 'live' || !household || !CinemaXtream.getNowNextEpg) return;
    const req = ++liveEpgRequest;
    liveEpgTimer = setTimeout(function () {
      CinemaXtream.getNowNextEpg(household, stream.id).then(function (epg) {
        if (req !== liveEpgRequest) return;
        const focused = getFocusedStream();
        if (!focused || String(focused.id) !== String(stream.id)) return;
        if (!epg.now && !epg.next) {
          setStatus('');
          return;
        }
        const bits = [cleanTitle(stream.name)];
        if (epg.now) {
          bits.push(
            'Now: ' +
              epg.now.title +
              (epg.now.end ? ' · until ' + formatEpgClock(epg.now.end) : '')
          );
        }
        if (epg.next) {
          bits.push(
            'Next: ' +
              epg.next.title +
              (epg.next.start ? ' · ' + formatEpgClock(epg.next.start) : '')
          );
        }
        setStatus(bits.join('  ·  '));
      });
    }, 220);
  }

  function showLoadingShell(message) {
    const root = $('rows');
    if (!root) return;
    const msg = message || 'Loading library…';
    const home = document.getElementById('screen-home');
    if (home && isPointerBrowse()) home.classList.add('is-loading');
    let html =
      '<div class="home-loading" id="home-loading" aria-live="polite">' +
      '<div class="home-loading-spinner" aria-hidden="true"></div>' +
      '<p class="home-loading-msg">' +
      escapeHtml(msg) +
      '</p></div>';
    for (let i = 0; i < 3; i++) {
      html +=
        '<div class="row row-skeleton" aria-hidden="true">' +
        '<div class="row-title skeleton-bar"></div>' +
        '<div class="row-track">';
      for (let c = 0; c < 6; c++) {
        html += '<div class="card card-skeleton"></div>';
      }
      html += '</div></div>';
    }
    root.innerHTML = html;
    setStatus(msg);
  }

  function clearLoadingShell() {
    const home = document.getElementById('screen-home');
    if (home) home.classList.remove('is-loading');
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, '&#39;');
  }

  function cleanTitle(name) {
    return String(name || '')
      .replace(/^#\d+\s+/i, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\(\d{4}\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function catalogsBag() {
    return { vod: vodCatalog, series: seriesCatalog, live: liveCatalog };
  }

  function visibleFor(kind) {
    if (kind === 'vod') return CinemaLibrary.visibleCatalog(vodCatalog);
    if (kind === 'series') return CinemaLibrary.visibleCatalog(seriesCatalog);
    if (kind === 'live') return CinemaLibrary.visibleCatalog(liveCatalog);
    return null;
  }

  function layoutKind() {
    if (global.CinemaPlatform && typeof CinemaPlatform.layout === 'function') {
      return CinemaPlatform.layout();
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      return document.documentElement.getAttribute('data-layout') || 'tv';
    }
    return 'tv';
  }

  /** Touch + empty VOD/series → Live TV only with bundled playlists. TV never enters this mode. */
  function shouldUseLiveOnlyMode(layout, movieCount, showCount) {
    return (
      String(layout || '') === 'touch' &&
      (Number(movieCount) || 0) === 0 &&
      (Number(showCount) || 0) === 0
    );
  }

  function catalogStreamCounts() {
    return {
      movies: (vodCatalog && vodCatalog.streams && vodCatalog.streams.length) || 0,
      shows: (seriesCatalog && seriesCatalog.streams && seriesCatalog.streams.length) || 0,
      live: (liveCatalog && liveCatalog.streams && liveCatalog.streams.length) || 0,
    };
  }

  /**
   * Which browse tabs should be visible given catalog sizes.
   * Touch hides empty destinations; TV always shows all.
   */
  function tabVisibilityForCounts(counts, layout) {
    const movies = Number(counts && counts.movies) || 0;
    const shows = Number(counts && counts.shows) || 0;
    const live = Number(counts && counts.live) || 0;
    if (String(layout || '') !== 'touch') {
      return { home: true, movies: true, series: true, live: true };
    }
    const hasMovies = movies > 0;
    const hasShows = shows > 0;
    const hasLive = live > 0;
    return {
      home: hasMovies || hasShows,
      movies: hasMovies,
      series: hasShows,
      live: hasLive,
    };
  }

  function shouldPromptEmptyPlaylists(counts, layout) {
    if (String(layout || '') !== 'touch') return false;
    return (
      (Number(counts && counts.movies) || 0) === 0 &&
      (Number(counts && counts.shows) || 0) === 0 &&
      (Number(counts && counts.live) || 0) === 0
    );
  }

  function applyTabVisibility(counts) {
    const vis = tabVisibilityForCounts(counts || catalogStreamCounts(), layoutKind());
    liveOnlyMode = !vis.home && !vis.movies && !vis.series && vis.live;
    document.querySelectorAll('.nav-pill').forEach(function (btn) {
      const t = btn.getAttribute('data-tab');
      const show = !!vis[t];
      btn.hidden = !show;
      if (show) btn.removeAttribute('hidden');
      else btn.setAttribute('hidden', '');
    });
    return vis;
  }

  function setLiveOnlyTabs(on) {
    if (on) {
      applyTabVisibility({
        movies: 0,
        shows: 0,
        live: Math.max(1, (liveCatalog && liveCatalog.streams && liveCatalog.streams.length) || 0),
      });
      return;
    }
    applyTabVisibility(catalogStreamCounts());
  }

  function promptEmptyPlaylistsOnce() {
    if (emptyPlaylistsPrompted) return false;
    if (!shouldPromptEmptyPlaylists(catalogStreamCounts(), layoutKind())) return false;
    emptyPlaylistsPrompted = true;
    if (typeof onOpenSettings === 'function') {
      onOpenSettings({
        section: 'playlists',
        view: 'detail',
        reason: 'Add a playlist to get channels',
      });
    }
    return true;
  }

  function settleCatalogTabsAfterLoad() {
    const counts = catalogStreamCounts();
    const vis = applyTabVisibility(counts);
    if (counts.movies || counts.shows || counts.live) {
      emptyPlaylistsPrompted = false;
    }
    if (!vis[tab]) {
      if (vis.live) tab = 'live';
      else if (vis.movies) tab = 'movies';
      else if (vis.series) tab = 'series';
      else if (vis.home) tab = 'home';
      setTabUi();
    }
    return promptEmptyPlaylistsOnce();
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

  async function enterLiveOnlyMode(existingLive, statusMsg) {
    setLiveOnlyTabs(true);
    let bundled = emptyLiveCatalog();
    if (window.CinemaPlaylists && CinemaPlaylists.loadBundledLiveCatalog) {
      try {
        bundled = await CinemaPlaylists.loadBundledLiveCatalog({ onProgress: setStatus });
      } catch (err) {
        console.warn('Bundled playlist fallback failed', err);
      }
    }
    const parts = [];
    if (existingLive && existingLive.streams && existingLive.streams.length) {
      parts.push(existingLive);
    }
    if (bundled && bundled.streams && bundled.streams.length) {
      parts.push(bundled);
    }
    if (parts.length > 1 && CinemaPlaylists && CinemaPlaylists.mergeLiveCatalogs) {
      liveCatalog = CinemaPlaylists.mergeLiveCatalogs(parts);
    } else {
      liveCatalog = parts[0] || emptyLiveCatalog();
    }
    invalidateRowsCache();
    tab = 'live';
    setTabUi();
    catalog = liveCatalog;
    featuredList = [];
    featuredIndex = 0;
    stopFeaturedRotation();
    currentFocusStream = null;
    updateHero(null);
    renderRows(false);
    const liveCount = (liveCatalog && liveCatalog.streams.length) || 0;
    applyTabVisibility(catalogStreamCounts());
    setStatus(
      statusMsg ||
        (liveCount
          ? liveCount + ' channels'
          : 'No channels yet — add a playlist in Settings')
    );
    setTimeout(function () {
      setStatus('');
    }, 3200);
    if (settleCatalogTabsAfterLoad()) {
      return;
    }
    if (
      rowsModel.some(function (r) {
        return r.items && r.items.length;
      })
    ) {
      applyFocus();
    } else {
      const settingsBtn = $('settings-btn');
      if (settingsBtn) settingsBtn.focus();
    }
  }

  function setTabUi() {
    document.querySelectorAll('.nav-pill').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-tab') === tab);
    });
    const home = document.getElementById('screen-home');
    const hero = $('hero');
    const live = tab === 'live';
    if (home) home.classList.toggle('no-hero', live);
    if (hero) {
      hero.hidden = live;
      hero.setAttribute('aria-hidden', live ? 'true' : 'false');
    }
    if (live) {
      stopFeaturedRotation();
      const bar = document.querySelector('#screen-home .top-bar');
      if (bar) bar.classList.add('is-scrolled');
    }
  }

  function kindLabel(stream) {
    if (!stream) return '';
    if (stream.kind === 'live') return 'Live TV';
    if (stream.kind === 'series' || stream.kind === 'episode') return 'Series';
    return 'Movie';
  }

  function genreSlug(label) {
    return String(label || '')
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  }

  function normalizeGenreLabel(raw) {
    const cleaned = String(raw || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return '';
    const key = cleaned.toLowerCase();
    if (GENRE_ALIASES[key]) return GENRE_ALIASES[key];
    if (/[^\u0000-\u007f]/.test(cleaned)) return '';
    return cleaned.replace(/\b\w/g, function (ch) {
      return ch.toUpperCase();
    });
  }

  function parseGenres(value) {
    const seen = {};
    const out = [];
    String(value || '')
      .split(/[,|/]/)
      .forEach(function (part) {
        const label = normalizeGenreLabel(part);
        if (!label || seen[label]) return;
        seen[label] = true;
        out.push(label);
      });
    return out;
  }

  function buildGenreRows(seriesVis) {
    const buckets = {};
    if (!seriesVis || !seriesVis.streams) return [];
    seriesVis.streams.forEach(function (stream) {
      parseGenres(stream.genre).forEach(function (label) {
        if (!buckets[label]) buckets[label] = [];
        if (buckets[label].length >= GENRE_MODEL_LIMIT) return;
        buckets[label].push(stream);
      });
    });

    const preferred = [];
    const rest = [];
    GENRE_ORDER.forEach(function (label) {
      const items = buckets[label];
      if (!items || items.length < MIN_GENRE_SHELF) return;
      preferred.push({
        id: 'genre_' + genreSlug(label),
        title: label,
        style: 'portrait',
        items: items.slice(),
      });
      delete buckets[label];
    });
    Object.keys(buckets)
      .sort(function (a, b) {
        return buckets[b].length - buckets[a].length || a.localeCompare(b);
      })
      .forEach(function (label) {
        const items = buckets[label];
        if (!items || items.length < MIN_GENRE_SHELF) return;
        rest.push({
          id: 'genre_' + genreSlug(label),
          title: label,
          style: 'portrait',
          items: items.slice(),
        });
      });
    return preferred.concat(rest);
  }

  function buildHomeRows() {
    const rows = [];
    const vod = visibleFor('vod');
    const series = visibleFor('series');
    const mixed = CinemaXtream.mergeCatalogs(vod, series);
    const bags = catalogsBag();

    const cont = CinemaLibrary.continueWatching(mixed, 'mixed', bags);
    if (cont.length) {
      rows.push({ id: 'continue', title: 'Continue Watching', style: 'landscape', items: cont });
    }

    const topPool = []
      .concat((vod && vod.streams) || [])
      .concat((series && series.streams) || [])
      .filter(function (s) {
        return s.poster && (s.rating || 0) > 0;
      })
      .sort(function (a, b) {
        return (b.rating || 0) - (a.rating || 0);
      })
      .slice(0, 10);
    if (topPool.length) {
      rows.push({ id: 'top10', title: 'Top 10 Today', style: 'ranked', items: topPool });
    }

    const rec = CinemaLibrary.recommendations(mixed, bags);
    if (rec.length) {
      rows.push({ id: 'recommended', title: 'Recommended for You', style: 'portrait', items: rec });
    }

    const list = CinemaLibrary.myList(mixed, bags);
    if (list.length) {
      rows.push({ id: 'mylist', title: 'My List', style: 'portrait', items: list });
    }

    return rows
      .concat(buildCollectionRows(vod))
      .concat(buildGenreRows(series))
      .concat(buildCategoryRows(vod, 'portrait'));
  }

  function buildCollectionRows(vod) {
    if (!vod || !global.CinemaCollections || typeof CinemaCollections.rowsForCatalog !== 'function') {
      return [];
    }
    return CinemaCollections.rowsForCatalog(vod);
  }

  function buildCategoryRows(vis, style) {
    const rows = [];
    if (!vis) return rows;
    (vis.categories || []).forEach(function (cat) {
      // Reuse provider arrays — avoid copying tens of thousands of refs on each rebuild.
      const items = (vis.byCategory && vis.byCategory[cat.id]) || [];
      if (!items.length) return;
      rows.push({
        id: 'cat_' + cat.id,
        title: cat.name,
        style: style,
        items: items,
      });
    });
    return rows;
  }

  function invalidateRowsCache() {
    tabRowsCache = Object.create(null);
  }

  function buildRows() {
    if (tab === 'home') return buildHomeRows();
    if (tab === 'movies') {
      const vod = visibleFor('vod');
      const rows = [];
      const cont = CinemaLibrary.continueWatching(vod || { kind: 'vod', byId: {} }, 'vod', catalogsBag());
      if (cont.length) rows.push({ id: 'continue', title: 'Continue Watching', style: 'landscape', items: cont });
      const top = CinemaXtream.topRated(vod, 10);
      if (top.length) rows.push({ id: 'top10', title: 'Top 10 Movies', style: 'ranked', items: top });
      const rec = CinemaLibrary.recommendations(vod, catalogsBag());
      if (rec.length) rows.push({ id: 'recommended', title: 'Recommended for You', style: 'portrait', items: rec });
      const list = CinemaLibrary.myList(vod, catalogsBag());
      if (list.length) rows.push({ id: 'mylist', title: 'My List', style: 'portrait', items: list });
      return rows.concat(buildCollectionRows(vod)).concat(buildCategoryRows(vod, 'portrait'));
    }
    if (tab === 'series') {
      const series = visibleFor('series');
      const rows = [];
      const cont = CinemaLibrary.continueWatching(
        series || { kind: 'series', byId: {} },
        'series',
        catalogsBag()
      );
      if (cont.length) rows.push({ id: 'continue', title: 'Continue Watching', style: 'landscape', items: cont });
      const top = CinemaXtream.topRated(series, 10);
      if (top.length) rows.push({ id: 'top10', title: 'Top 10 Series', style: 'ranked', items: top });
      const rec = CinemaLibrary.recommendations(series, catalogsBag());
      if (rec.length) rows.push({ id: 'recommended', title: 'Recommended for You', style: 'portrait', items: rec });
      const list = CinemaLibrary.myList(series, catalogsBag());
      if (list.length) rows.push({ id: 'mylist', title: 'My List', style: 'portrait', items: list });
      return rows.concat(buildCategoryRows(series, 'portrait'));
    }
    if (tab === 'live') {
      const live = visibleFor('live');
      const rows = [];
      if (!live) return rows;
      const list = CinemaLibrary.myList(live, catalogsBag());
      if (list.length) {
        rows.push({ id: 'mylist', title: 'Favorite Channels', style: 'compact', items: list });
      }
      return rows.concat(buildCategoryRows(live, 'compact'));
    }
    return [];
  }

  // Exported for tests
  function buildRowsForTab(tabName, catalogs) {
    const prev = tab;
    const prevV = vodCatalog;
    const prevS = seriesCatalog;
    const prevL = liveCatalog;
    tab = tabName;
    vodCatalog = catalogs.vod || null;
    seriesCatalog = catalogs.series || null;
    liveCatalog = catalogs.live || null;
    const rows = buildRows();
    tab = prev;
    vodCatalog = prevV;
    seriesCatalog = prevS;
    liveCatalog = prevL;
    return rows;
  }

  function cardShape(style) {
    if (style === 'landscape') return 'landscape';
    if (style === 'compact') return 'compact';
    return 'portrait';
  }

  function cardStride(style) {
    // Keep in sync with css/touch.css card widths + gap (~12–16px).
    if (isPointerBrowse()) {
      var vw = Math.max(320, window.innerWidth || 390);
      if (style === 'landscape') return Math.min(Math.round(vw * 0.72), 280) + 16;
      if (style === 'compact') return Math.min(Math.round(vw * 0.28), 112) + 12;
      return Math.min(Math.round(vw * 0.4), 140) + 14;
    }
    if (style === 'landscape') return 422;
    if (style === 'compact') return tab === 'live' ? 190 : 198;
    return 242;
  }

  function rowHasSeeAll(row) {
    return !!(row && row.items && row.items.length > 1 && row.style !== 'message');
  }

  function seeAllColIndex(row) {
    if (!rowHasSeeAll(row)) return -1;
    // Keep Show more on the first page so the full grid is reachable on TV.
    return Math.min(row.items.length, ROW_PREVIEW_LIMIT);
  }

  function rowMaxCol(row) {
    if (!row || !row.items || !row.items.length) return 0;
    const seeIdx = seeAllColIndex(row);
    if (seeIdx >= 0) return seeIdx;
    return row.items.length - 1;
  }

  function isSeeAllCol(row, col) {
    return seeAllColIndex(row) === col;
  }

  function seeAllHtml(ri, ci, style) {
    const shape = cardShape(style === 'ranked' ? 'portrait' : style);
    return (
      '<button type="button" class="card ' +
      shape +
      ' see-all focusable" data-see-all="1" data-row="' +
      ri +
      '" data-col="' +
      ci +
      '" tabindex="-1">' +
      '<div class="card-art see-all-art"><span>Show more</span></div>' +
      '</button>'
    );
  }

  function cardHtml(stream, ri, ci, style, rank) {
    const fav = CinemaLibrary.isFavorite(stream) ? ' fav' : '';
    const shape = cardShape(style);
    const art = stream.poster || stream.logo || '';
    const img = art
      ? '<img class="card-art" src="' +
        escapeAttr(art) +
        '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()" />'
      : '<div class="card-art"></div>';
    const rankHtml =
      style === 'ranked' && rank ? '<div class="card-rank">' + rank + '</div>' : '';
    const progress =
      style === 'landscape' && stream.progress
        ? '<div class="progress"><i style="width:' +
          Math.max(4, Math.min(100, stream.progress * 100)) +
          '%"></i></div>'
        : '';
    const sub =
      style === 'ranked'
        ? '<span class="card-sub">' + escapeHtml(stream.categoryName || kindLabel(stream)) + '</span>'
        : '';
    return (
      '<button type="button" class="card ' +
      shape +
      ' focusable' +
      fav +
      '" data-stream-id="' +
      escapeAttr(stream.id) +
      '" data-kind="' +
      escapeAttr(stream.kind || 'vod') +
      '" data-row="' +
      ri +
      '" data-col="' +
      ci +
      '" tabindex="-1">' +
      img +
      '<div class="card-shade"></div>' +
      rankHtml +
      '<span class="card-label">' +
      escapeHtml(cleanTitle(stream.name)) +
      sub +
      '</span>' +
      progress +
      '</button>'
    );
  }

  function isOnDemand(stream) {
    if (!stream || stream.kind === 'live') return false;
    return stream.kind === 'vod' || stream.kind === 'series' || stream.kind === 'episode';
  }

  function streamFromCard(card) {
    if (!card) return null;
    if (card.hasAttribute('data-shelf-idx') && shelfState) {
      const idx = parseInt(card.getAttribute('data-shelf-idx'), 10);
      const item = shelfState.items[idx];
      if (!item) return null;
      if (String(item.id) !== String(card.getAttribute('data-stream-id') || '')) return null;
      return item;
    }
    const ri = parseInt(card.getAttribute('data-row'), 10);
    const ci = parseInt(card.getAttribute('data-col'), 10);
    const row = rowsModel[ri];
    if (!row || !row.items) return null;
    const item = row.items[ci];
    if (!item) return null;
    if (String(item.id) !== String(card.getAttribute('data-stream-id') || '')) return null;
    return item;
  }

  function plainPlot(value) {
    return String(value || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hoverMetaHtml(stream) {
    const parts = [];
    const kind =
      stream.kind === 'series' ? 'Series' : stream.kind === 'episode' ? 'Episode' : 'Movie';
    parts.push('<span class="hover-kind">' + kind + '</span>');
    if (stream.rating) {
      const score = Math.round(Number(stream.rating) * 10) / 10;
      if (score > 0) parts.push('<span class="hover-score">' + score.toFixed(1) + '</span>');
    }
    if (stream.categoryName) {
      parts.push('<span class="hover-cat">' + escapeHtml(stream.categoryName) + '</span>');
    }
    return parts.join('');
  }

  function setHoverFav(on) {
    const btn = $('card-hover-fav');
    if (!btn) return;
    btn.classList.toggle('is-on', !!on);
    btn.setAttribute('aria-label', on ? 'Remove from My List' : 'Add to My List');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.innerHTML = on ? CHECK_SVG : PLUS_SVG;
  }

  function fillHover(stream) {
    const img = $('card-hover-img');
    const art = stream.poster || stream.logo || '';
    if (img) {
      if (art) {
        img.hidden = false;
        img.referrerPolicy = 'no-referrer';
        img.src = art;
      } else {
        img.hidden = true;
        img.removeAttribute('src');
      }
    }
    const play = $('card-hover-play');
    if (play) play.setAttribute('aria-label', stream.kind === 'series' ? 'Episodes' : 'Play');
    setHoverFav(CinemaLibrary.isFavorite(stream));
    setHoverRemoveVisible(hoverAnchor);
    const meta = $('card-hover-meta');
    if (meta) meta.innerHTML = hoverMetaHtml(stream);
    const plotEl = $('card-hover-plot');
    const plot = plainPlot(stream.plot);
    if (plotEl) {
      if (plot && !/^n\/?a$/i.test(plot)) {
        plotEl.hidden = false;
        plotEl.textContent = plot;
      } else {
        plotEl.hidden = true;
        plotEl.textContent = '';
      }
    }
  }

  let hoverDetailToken = 0;

  function enrichHoverDetails(stream) {
    if (!stream || !household || !CinemaXtream) return;
    const token = ++hoverDetailToken;
    const needsPlot = !plainPlot(stream.plot);
    const needsArt = !(stream.poster || stream.logo);
    if (stream.kind === 'series' || stream.kind === 'episode') {
      const id = stream.kind === 'series' ? stream.id : stream.seriesId;
      if (!id || (!needsPlot && !needsArt && stream.rating)) return;
      if (!CinemaXtream.loadSeriesInfo) return;
      CinemaXtream.loadSeriesInfo(household, id)
        .then(function (info) {
          if (token !== hoverDetailToken) return;
          if (!hoverOpen || !hoverStream) return;
          if (String(hoverStream.id) !== String(stream.id)) return;
          if (info.plot) hoverStream.plot = info.plot;
          if (info.cover) {
            hoverStream.poster = info.cover;
            hoverStream.logo = info.cover;
          }
          if (info.rating && !hoverStream.rating) hoverStream.rating = info.rating;
          if (info.genre && !hoverStream.categoryName) hoverStream.categoryName = info.genre;
          fillHover(hoverStream);
          if (hoverAnchor) positionHover(hoverAnchor, $('card-hover'));
        })
        .catch(function () { /* keep catalog fields */ });
      return;
    }
    if (stream.kind === 'vod' && needsPlot && CinemaXtream.loadVodInfo) {
      CinemaXtream.loadVodInfo(household, stream.id)
        .then(function (info) {
          if (token !== hoverDetailToken) return;
          if (!hoverOpen || !hoverStream) return;
          if (String(hoverStream.id) !== String(stream.id)) return;
          if (info.plot) hoverStream.plot = info.plot;
          if (info.poster) hoverStream.poster = info.poster;
          if (info.rating && !hoverStream.rating) hoverStream.rating = info.rating;
          fillHover(hoverStream);
          if (hoverAnchor) positionHover(hoverAnchor, $('card-hover'));
        })
        .catch(function () { /* ignore */ });
    }
  }

  function positionHover(anchor, el) {
    const rect = anchor.getBoundingClientRect();
    const width = el.offsetWidth || 360;
    const height = el.offsetHeight || 340;
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 1080;
    let left = rect.left + rect.width / 2 - width / 2;
    let top = rect.top + rect.height / 2 - height * 0.42;
    left = Math.max(16, Math.min(left, vw - width - 16));
    top = Math.max(100, Math.min(top, vh - height - 16));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function setHoverRemoveVisible(card) {
    const btn = $('card-hover-remove');
    if (!btn) return;
    if (shelfState && shelfState.id === 'continue') {
      btn.hidden = false;
      return;
    }
    const ri = card ? parseInt(card.getAttribute('data-row'), 10) : NaN;
    const row = rowsModel[ri];
    btn.hidden = !(row && row.id === 'continue');
  }

  function showHover(card) {
    const stream = streamFromCard(card);
    if (!isOnDemand(stream) || !card.isConnected) return;
    const el = $('card-hover');
    if (!el) return;
    hoverStream = Object.assign({}, stream);
    hoverAnchor = card;
    hoverOpen = true;
    stopFeaturedRotation();
    el.classList.toggle('landscape', card.classList.contains('landscape'));
    fillHover(hoverStream);
    enrichHoverDetails(hoverStream);
    el.hidden = false;
    el.classList.remove('is-open');
    positionHover(card, el);
    function reveal() {
      if (!hoverOpen || !hoverStream || String(hoverStream.id) !== String(stream.id) || el.hidden) {
        return;
      }
      if (!card.isConnected) {
        hideHover(false);
        return;
      }
      positionHover(card, el);
      el.classList.add('is-open');
    }
    requestAnimationFrame(reveal);
    setTimeout(reveal, 40);
  }

  function scheduleHover(card) {
    clearTimeout(hoverHideTimer);
    clearTimeout(hoverTimer);
    if (!canHover()) return;
    const stream = streamFromCard(card);
    if (!isOnDemand(stream)) {
      if (hoverOpen) scheduleHoverHide();
      return;
    }
    if (
      hoverOpen &&
      hoverStream &&
      hoverStream.id === stream.id &&
      hoverStream.kind === stream.kind
    ) {
      hoverAnchor = card;
      setHoverRemoveVisible(card);
      return;
    }
    hoverTimer = setTimeout(function () {
      showHover(card);
    }, HOVER_DELAY);
  }

  function scheduleHoverHide() {
    clearTimeout(hoverTimer);
    clearTimeout(hoverHideTimer);
    hoverHideTimer = setTimeout(function () {
      hideHover();
    }, HOVER_HIDE_DELAY);
  }

  function hideHover(allowRefresh) {
    clearTimeout(hoverTimer);
    clearTimeout(hoverHideTimer);
    hoverDetailToken += 1;
    const wasOpen = hoverOpen;
    hoverOpen = false;
    hoverStream = null;
    hoverAnchor = null;
    const el = $('card-hover');
    if (el) {
      el.classList.remove('is-open');
      el.hidden = true;
    }
    if (wasOpen) {
      const home = document.getElementById('screen-home');
      if (home && home.classList.contains('active')) startFeaturedRotation();
    }
    if (allowRefresh !== false && favDirty) {
      favDirty = false;
      refreshFavUi();
    }
  }

  function toggleHoverFavorite() {
    if (!hoverStream) return;
    const on = CinemaLibrary.toggleFavorite(hoverStream);
    favDirty = true;
    setHoverFav(on);
    if (hoverAnchor) hoverAnchor.classList.toggle('fav', !!on);
    if (
      currentFocusStream &&
      currentFocusStream.id === hoverStream.id &&
      currentFocusStream.kind === hoverStream.kind
    ) {
      setHeroFav(on);
    }
  }

  function rememberStream(stream) {
    if (!stream) return;
    currentFocusStream = stream;
    for (let r = 0; r < rowsModel.length; r++) {
      const items = rowsModel[r].items || [];
      for (let c = 0; c < items.length; c++) {
        if (items[c].id === stream.id && items[c].kind === stream.kind) {
          focusRow = r;
          focusCol = c;
          return;
        }
      }
    }
  }

  function playStream(stream) {
    hideHover(false);
    stopFeaturedRotation();
    if (!stream) return;
    rememberStream(stream);
    if (stream.kind === 'series') {
      if (onOpenSeries) onOpenSeries(stream);
      return;
    }
    if (onPlayRequest) onPlayRequest(stream);
  }

  // Netflix pattern: a tap opens details; live channels play straight away.
  function activatePointerItem(stream) {
    if (!stream) return;
    if (isOnDemand(stream) && onOpenInfo) openInfo(stream);
    else playStream(stream);
  }

  function canHover() {
    return !!(global.matchMedia && global.matchMedia('(hover: hover)').matches);
  }

  function openInfo(stream) {
    const target = stream || hoverStream || getFocusedStream() || featuredList[featuredIndex];
    if (!target || target.kind === 'live' || !onOpenInfo) return;
    hideHover(false);
    stopFeaturedRotation();
    rememberStream(target);
    onOpenInfo(target);
  }

  function pointInHover(ev) {
    const hover = $('card-hover');
    if (!hover || hover.hidden || !ev) return false;
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    return !!(hit && hover.contains(hit));
  }

  function bindHoverShell() {
    const el = $('card-hover');
    if (!el || el.getAttribute('data-bound') === '1') return;
    el.setAttribute('data-bound', '1');
    el.addEventListener('mouseenter', function () {
      clearTimeout(hoverHideTimer);
    });
    el.addEventListener('mouseleave', function (ev) {
      const next = ev.relatedTarget;
      if (next && next.nodeType === 1 && next.closest && next.closest('.card')) return;
      if (pointInHover(ev)) return;
      scheduleHoverHide();
    });
    $('card-hover-play').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (hoverStream) playStream(hoverStream);
    });
    $('card-hover-fav').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleHoverFavorite();
    });
    $('card-hover-info').addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openInfo(hoverStream);
    });
    const removeBtn = $('card-hover-remove');
    if (removeBtn) {
      removeBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        removeHoverFromContinue();
      });
    }
    const scroller = $('home-scroll');
    if (scroller && scroller.getAttribute('data-scroll-bound') !== '1') {
      scroller.setAttribute('data-scroll-bound', '1');
      scroller.addEventListener('scroll', function () {
        const bar = document.querySelector('#screen-home .top-bar');
        if (bar) bar.classList.toggle('is-scrolled', scroller.scrollTop > 12);
        if (hoverOpen) hideHover();
      });
    }
    if (isPointerBrowse()) {
      document.documentElement.classList.add('js-pointer');
      window.addEventListener('scroll', function () {
        const home = $('screen-home');
        const bar = document.querySelector('#screen-home .top-bar');
        if (!bar || !home || !home.classList.contains('active')) return;
        bar.classList.toggle(
          'is-scrolled',
          window.scrollY > 12 || home.classList.contains('no-hero')
        );
        if (hoverOpen) hideHover();
      });
    }
  }

  function removeHoverFromContinue() {
    if (!hoverStream) return;
    const stream = hoverStream;
    const anchor = hoverAnchor;
    const shelfIdx = anchor ? parseInt(anchor.getAttribute('data-shelf-idx'), 10) : NaN;
    const ri = anchor ? parseInt(anchor.getAttribute('data-row'), 10) : -1;
    const ci = anchor ? parseInt(anchor.getAttribute('data-col'), 10) : -1;
    CinemaLibrary.removeFromContinue(stream);
    hideHover(false);
    if (shelfState && shelfState.id === 'continue') {
      shelfState.items = shelfState.items.filter(function (s) {
        return !(String(s.id) === String(stream.id) && s.kind === stream.kind);
      });
      if (Number.isFinite(shelfIdx) && shelfIdx < shelfFocus) {
        shelfFocus = Math.max(0, shelfFocus - 1);
      }
      if (shelfFocus >= shelfState.items.length) {
        shelfFocus = Math.max(0, shelfState.items.length - 1);
      }
      $('shelf-count').textContent = shelfState.items.length + ' titles';
      paintShelfGrid();
      applyShelfFocus(true);
      return;
    }
    if (ri === focusRow && ci >= 0 && ci < focusCol) focusCol -= 1;
    applyFocus(true);
  }

  function rowWindow() {
    if (isPointerBrowse()) {
      return { start: 0, end: rowsModel.length };
    }
    return {
      start: Math.max(0, focusRow - VISIBLE_ROW_PAD),
      end: Math.min(rowsModel.length, focusRow + VISIBLE_ROW_PAD + 1),
    };
  }

  function colWindow(row) {
    const total = rowMaxCol(row) + 1;
    if (
      isPointerBrowse() ||
      row.style === 'ranked' ||
      row.id === 'continue' ||
      row.id === 'recommended' ||
      row.id === 'mylist' ||
      (row.id && row.id.indexOf('genre_') === 0) ||
      total <= 14
    ) {
      return { start: 0, end: total };
    }
    return {
      start: Math.max(0, focusCol - VISIBLE_COL_PAD),
      end: Math.min(total, focusCol + VISIBLE_COL_PAD + 1),
    };
  }

  function rowHeight(style) {
    if (style === 'landscape') return 280;
    if (style === 'compact') return 238;
    if (style === 'message') return 120;
    return 400;
  }

  function rebuildRowsModel(allowCache) {
    if (allowCache && tabRowsCache[tab]) {
      rowsModel = tabRowsCache[tab];
      return;
    }
    rowsModel = buildRows();
    tabRowsCache[tab] = rowsModel;
  }

  /** Rebuild shelf model from catalogs, then paint DOM. Pass true to reuse a cached tab model. */
  function renderRows(allowCache) {
    rebuildRowsModel(allowCache === true);
    paintRows();
  }

  function yieldToUi() {
    return new Promise(function (resolve) {
      setTimeout(resolve, 0);
    });
  }

  /** Re-window existing rowsModel into DOM without re-filtering the catalog. */
  function paintRows() {
    hideHover(false);
    const root = $('rows');
    const token = ++renderToken;
    if (!rowsModel.length) {
      root.innerHTML =
        '<p class="muted">' +
        (tab === 'live'
          ? 'No live channels found.'
          : tab === 'series'
            ? 'No series found for this account.'
            : 'No titles found for this account.') +
        '</p>';
      mountedRowStart = 0;
      mountedRowEnd = 0;
      mountedColStart = 0;
      mountedColEnd = 0;
      return;
    }

    if (focusRow >= rowsModel.length) focusRow = Math.max(0, rowsModel.length - 1);
    if (!rowsModel[focusRow] || !rowsModel[focusRow].items.length) {
      for (let i = 0; i < rowsModel.length; i++) {
        if (rowsModel[i].items && rowsModel[i].items.length) {
          focusRow = i;
          focusCol = 0;
          break;
        }
      }
    } else if (focusCol > rowMaxCol(rowsModel[focusRow])) {
      focusCol = Math.max(0, rowMaxCol(rowsModel[focusRow]));
    }

    const win = rowWindow();
    let spacerTop = 0;
    for (let i = 0; i < win.start; i++) spacerTop += rowHeight(rowsModel[i].style);
    let spacerBottom = 0;
    for (let i = win.end; i < rowsModel.length; i++) spacerBottom += rowHeight(rowsModel[i].style);

    let html = '<div style="height:' + spacerTop + 'px"></div>';
    let colsForFocus = { start: 0, end: 0 };
    for (let ri = win.start; ri < win.end; ri++) {
      const row = rowsModel[ri];
      const cols = colWindow(row);
      if (ri === focusRow) colsForFocus = cols;
      const cardW = cardStride(row.style);
      const leftPad = cols.start * cardW;
      const browseable = rowHasSeeAll(row);
      html +=
        '<div class="row" data-row="' +
        ri +
        '"><button type="button" class="row-title' +
        (browseable ? ' is-browseable focusable' : '') +
        '" data-row-open="' +
        ri +
        '" tabindex="-1">' +
        escapeHtml(row.title) +
        (browseable
          ? ' <span class="row-more">Show more</span> <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
          : '') +
        '<span class="row-count">' +
        row.items.length +
        '</span></button><div class="row-viewport"><div class="row-track" style="padding-left:' +
        leftPad +
        'px">';
      for (let ci = cols.start; ci < cols.end; ci++) {
        if (isSeeAllCol(row, ci)) {
          html += seeAllHtml(ri, ci, row.style);
        } else if (row.items[ci]) {
          html += cardHtml(row.items[ci], ri, ci, row.style, row.style === 'ranked' ? ci + 1 : 0);
        }
      }
      html += '</div></div></div>';
    }
    html += '<div style="height:' + spacerBottom + 'px"></div>';
    if (token !== renderToken) return;
    root.innerHTML = html;
    mountedRowStart = win.start;
    mountedRowEnd = win.end;
    mountedColStart = colsForFocus.start;
    mountedColEnd = colsForFocus.end;

    root.querySelectorAll('[data-row-open]').forEach(function (btn) {
      if (!btn.classList.contains('is-browseable')) return;
      btn.addEventListener('click', function () {
        const ri = parseInt(btn.getAttribute('data-row-open'), 10) || 0;
        openShelfFromRow(ri);
      });
    });

    root.querySelectorAll('.card').forEach(function (card) {
      card.addEventListener('click', function () {
        focusRow = parseInt(card.getAttribute('data-row'), 10) || 0;
        focusCol = parseInt(card.getAttribute('data-col'), 10) || 0;
        if (card.getAttribute('data-see-all') === '1') {
          openShelfFromRow(focusRow);
          return;
        }
        if (isPointerBrowse()) {
          activatePointerItem(streamFromCard(card));
          return;
        }
        // TV pointer remote: same as pressing OK. Repaint first so the card is live.
        applyFocus();
        openFocusedCardActions();
      });
      card.addEventListener('mouseenter', function () {
        scheduleHover(card);
      });
      card.addEventListener('mouseleave', function (ev) {
        const hover = $('card-hover');
        const next = ev.relatedTarget;
        if (hover && next && next.nodeType === 1 && hover.contains(next)) return;
        if (hover && !hover.hidden && pointInHover(ev)) return;
        scheduleHoverHide();
      });
    });
  }

  function getFocusedStream() {
    const row = rowsModel[focusRow];
    if (!row || !row.items) return null;
    if (isSeeAllCol(row, focusCol)) return null;
    return row.items[focusCol] || null;
  }

  function openShelfFromRow(ri) {
    const row = rowsModel[ri];
    if (!row || !row.items || !row.items.length) return;
    if (onOpenShelf) onOpenShelf(row);
  }

  function focusRows() {
    if (rowsModel.some(function (r) {
      return r.items && r.items.length;
    })) {
      applyFocus(true);
    }
  }

  function openShelf(row, options) {
    onShelfClose = options && options.onClose;
    shelfState = {
      id: row.id,
      title: row.title || 'Titles',
      style: row.style || 'portrait',
      items: (row.items || []).slice(),
    };
    shelfFocus = 0;
    hideHover(false);
    stopFeaturedRotation();
    const back = $('shelf-back');
    if (back && !back.getAttribute('data-bound')) {
      back.setAttribute('data-bound', '1');
      back.addEventListener('click', function () {
        closeShelf();
      });
    }
    $('shelf-title').textContent = shelfState.title;
    $('shelf-count').textContent = shelfState.items.length + ' titles';
    const grid = $('shelf-grid');
    if (grid && !grid.getAttribute('data-bound')) {
      grid.setAttribute('data-bound', '1');
      grid.addEventListener('scroll', growShelfOnScroll);
      window.addEventListener('scroll', growShelfOnScroll);
    }
    paintShelfGrid();
    applyShelfFocus(true);
  }

  function closeShelf() {
    hideHover(false);
    shelfState = null;
    shelfFocus = 0;
    const grid = $('shelf-grid');
    if (grid) grid.innerHTML = '';
    if (onShelfClose) onShelfClose();
  }

  function isShelfOpen() {
    return !!shelfState;
  }

  function focusShelf() {
    if (!shelfState) return;
    applyShelfFocus(true);
  }

  function shelfCardAtFocus() {
    const grid = $('shelf-grid');
    if (!grid) return null;
    return grid.querySelector('.card[data-shelf-idx="' + shelfFocus + '"]');
  }

  function openShelfCardActions() {
    const stream = shelfState && shelfState.items[shelfFocus];
    if (!stream) return true;
    if (!isOnDemand(stream)) {
      playStream(stream);
      return true;
    }
    const card = shelfCardAtFocus();
    if (!card) {
      playStream(stream);
      return true;
    }
    showHover(card);
    focusHoverActions();
    return true;
  }

  const SHELF_PAGE = 60;

  function growShelfOnScroll() {
    if (!shelfState || !isPointerBrowse()) return;
    const grid = $('shelf-grid');
    const shown = shelfState.shown || SHELF_PAGE;
    if (!grid || shown >= shelfState.items.length) return;
    const last = grid.querySelector('.card:last-child');
    if (!last || last.getBoundingClientRect().top > window.innerHeight * 2) return;
    shelfState.shown = shown + SHELF_PAGE;
    paintShelfGrid();
  }

  function shelfGridWindow() {
    const total = shelfState ? shelfState.items.length : 0;
    // Pointer scrolling does not move focus, so never window around it.
    if (isPointerBrowse()) {
      return {
        start: 0,
        end: Math.min(total, Math.max((shelfState && shelfState.shown) || SHELF_PAGE, shelfFocus + 1)),
      };
    }
    const focusR = Math.floor(shelfFocus / SHELF_GRID_COLS);
    const startR = Math.max(0, focusR - SHELF_GRID_ROW_PAD);
    const endR = Math.min(Math.ceil(total / SHELF_GRID_COLS), focusR + SHELF_GRID_ROW_PAD + 1);
    return {
      start: startR * SHELF_GRID_COLS,
      end: Math.min(total, endR * SHELF_GRID_COLS),
    };
  }

  function paintShelfGrid() {
    const grid = $('shelf-grid');
    if (!grid || !shelfState) return;
    if (hoverOpen) hideHover(false);
    const items = shelfState.items;
    if (!items.length) {
      grid.innerHTML = '<p class="muted">No titles in this section.</p>';
      return;
    }
    if (shelfFocus >= items.length) shelfFocus = Math.max(0, items.length - 1);
    const win = shelfGridWindow();
    const style = shelfState.style === 'compact' ? 'compact' : 'portrait';
    let html = '';
    if (win.start > 0) {
      html +=
        '<div class="shelf-spacer" style="height:' +
        Math.floor(win.start / SHELF_GRID_COLS) * (style === 'compact' ? 168 : 445) +
        'px"></div>';
    }
    html += '<div class="shelf-grid-inner">';
    for (let i = win.start; i < win.end; i++) {
      html += cardHtml(items[i], 0, i, style, 0).replace(
        'data-row="0"',
        'data-shelf-idx="' + i + '"'
      );
    }
    html += '</div>';
    const totalRows = Math.ceil(items.length / SHELF_GRID_COLS);
    const endRow = Math.ceil(win.end / SHELF_GRID_COLS);
    if (endRow < totalRows && !isPointerBrowse()) {
      html +=
        '<div class="shelf-spacer" style="height:' +
        (totalRows - endRow) * (style === 'compact' ? 168 : 445) +
        'px"></div>';
    }
    grid.innerHTML = html;
    grid.querySelectorAll('.card').forEach(function (card) {
      card.addEventListener('click', function () {
        shelfFocus = parseInt(card.getAttribute('data-shelf-idx'), 10) || 0;
        applyShelfFocus(false);
        const stream = shelfState.items[shelfFocus];
        if (!stream) return;
        if (isPointerBrowse()) {
          activatePointerItem(stream);
          return;
        }
        // TV pointer remote: open the actions card (same as home rows).
        if (isOnDemand(stream)) {
          const fresh = shelfCardAtFocus();
          if (fresh) {
            showHover(fresh);
            focusHoverActions();
          }
          return;
        }
        playStream(stream);
      });
      card.addEventListener('mouseenter', function () {
        scheduleHover(card);
      });
      card.addEventListener('mouseleave', function (ev) {
        const hover = $('card-hover');
        const next = ev.relatedTarget;
        if (hover && next && next.nodeType === 1 && hover.contains(next)) return;
        if (hover && !hover.hidden && pointInHover(ev)) return;
        scheduleHoverHide();
      });
    });
  }

  function applyShelfFocus(forcePaint) {
    if (!shelfState) return;
    const items = shelfState.items;
    if (!items.length) {
      const back = $('shelf-back');
      if (back) back.focus();
      return;
    }
    const win = shelfGridWindow();
    if (
      forcePaint ||
      shelfFocus < win.start ||
      shelfFocus >= win.end ||
      !$('shelf-grid').querySelector('.card[data-shelf-idx="' + shelfFocus + '"]')
    ) {
      paintShelfGrid();
    }
    const grid = $('shelf-grid');
    grid.querySelectorAll('.card').forEach(function (c) {
      c.tabIndex = -1;
    });
    const card = grid.querySelector('.card[data-shelf-idx="' + shelfFocus + '"]');
    if (card) {
      card.tabIndex = 0;
      card.focus({ preventScroll: true });
      const scroller = grid;
      const topLimit = 24;
      const bottomLimit = scroller.clientHeight - 24;
      const srect = scroller.getBoundingClientRect();
      const rect = card.getBoundingClientRect();
      if (rect.top - srect.top < topLimit) scroller.scrollTop += rect.top - srect.top - topLimit;
      else if (rect.bottom - srect.top > bottomLimit) {
        scroller.scrollTop += rect.bottom - srect.top - bottomLimit;
      }
    }
  }

  function handleShelfKey(action) {
    if (!shelfState) return false;

    if (hoverOpen) {
      if (action === 'LEFT' || action === 'RIGHT') {
        const items = hoverFocusables();
        if (!items.length) return true;
        const zone = focusZone();
        if (zone !== 'hover') {
          items[0].focus();
          if (action === 'RIGHT' && items.length > 1) items[1].focus();
          return true;
        }
        moveAmong(items, action);
        return true;
      }
      if (action === 'BACK' || action === 'DOWN') {
        hideHover(false);
        applyShelfFocus();
        return true;
      }
      if (action === 'UP') return true;
      if (action === 'ENTER') {
        const activeHover = document.activeElement;
        if (activeHover && activeHover.classList.contains('hover-btn')) {
          activeHover.click();
          return true;
        }
      }
    }

    if (action === 'BACK') {
      closeShelf();
      return true;
    }
    const active = document.activeElement;
    if (active && active.id === 'shelf-back') {
      if (action === 'ENTER') {
        closeShelf();
        return true;
      }
      if (action === 'DOWN') {
        applyShelfFocus(true);
        return true;
      }
      if (action === 'LEFT' || action === 'RIGHT') return true;
      if (action === 'UP') return true;
    }
    if (action === 'UP' && shelfFocus < SHELF_GRID_COLS) {
      const back = $('shelf-back');
      if (back) back.focus();
      return true;
    }
    if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
      const total = shelfState.items.length;
      if (!total) return true;
      const cols = SHELF_GRID_COLS;
      let next = shelfFocus;
      if (action === 'LEFT') next = Math.max(0, shelfFocus - 1);
      if (action === 'RIGHT') next = Math.min(total - 1, shelfFocus + 1);
      if (action === 'UP') next = Math.max(0, shelfFocus - cols);
      if (action === 'DOWN') next = Math.min(total - 1, shelfFocus + cols);
      shelfFocus = next;
      applyShelfFocus();
      return true;
    }
    if (action === 'ENTER') {
      const activeEnter = document.activeElement;
      if (
        activeEnter &&
        (activeEnter.id === 'card-hover-play' ||
          activeEnter.id === 'card-hover-fav' ||
          activeEnter.id === 'card-hover-info' ||
          activeEnter.id === 'card-hover-remove')
      ) {
        activeEnter.click();
        return true;
      }
      return openShelfCardActions();
    }
    if (action === 'RED' || action === 'YELLOW') {
      const stream = shelfState.items[shelfFocus];
      if (stream) {
        CinemaLibrary.toggleFavorite(stream);
        paintShelfGrid();
        applyShelfFocus();
      }
      return true;
    }
    if (action === 'GREEN') {
      openInfo(shelfState.items[shelfFocus]);
      return true;
    }
    return false;
  }

  let heroArtToken = 0;

  function heroArtUrl(stream) {
    if (!stream) return '';
    return stream.backdrop || stream.poster || stream.logo || '';
  }

  function paintHeroArt(url) {
    const hero = $('hero');
    if (!window.CinemaArtFit) {
      const backdrop = $('hero-backdrop');
      if (!backdrop) return;
      if (url) {
        backdrop.src = url;
        backdrop.hidden = false;
      } else {
        backdrop.hidden = true;
      }
      return;
    }
    CinemaArtFit.setArt({
      img: $('hero-backdrop'),
      fill: $('hero-backdrop-fill'),
      host: hero,
      url: url,
    });
  }

  function enrichHeroBackdrop(stream) {
    if (!stream || !household || !window.CinemaXtream) return;
    if (stream.backdrop && stream.backdrop !== stream.poster) return;
    const token = ++heroArtToken;
    const kind = stream.kind;
    const apply = function (backdrop) {
      if (token !== heroArtToken) return;
      if (!backdrop) return;
      stream.backdrop = backdrop;
      if (
        currentFocusStream &&
        String(currentFocusStream.id) === String(stream.id) &&
        currentFocusStream.kind === stream.kind
      ) {
        paintHeroArt(backdrop);
      }
    };
    if ((kind === 'vod' || kind === 'movie') && CinemaXtream.loadVodInfo) {
      CinemaXtream.loadVodInfo(household, stream.id)
        .then(function (info) {
          apply(info && info.backdrop);
        })
        .catch(function () { /* keep poster */ });
      return;
    }
    if ((kind === 'series' || kind === 'episode') && CinemaXtream.loadSeriesInfo) {
      const id = kind === 'series' ? stream.id : stream.seriesId;
      if (!id) return;
      CinemaXtream.loadSeriesInfo(household, id)
        .then(function (info) {
          apply(info && info.backdrop);
        })
        .catch(function () { /* keep poster */ });
    }
  }

  function updateHero(stream) {
    currentFocusStream = stream;
    if (!stream) {
      $('hero-eyebrow').textContent = '';
      $('hero-title').textContent = 'Cinema';
      $('hero-meta-line').innerHTML = '';
      $('hero-sub').textContent =
        tab === 'live' ? 'Pick a channel' : tab === 'series' ? 'Pick a show' : 'Pick something to watch';
      setHeroFav(false);
      heroArtToken += 1;
      paintHeroArt('');
      fitHeroTitle();
      return;
    }
    paintHeroArt(heroArtUrl(stream));
    enrichHeroBackdrop(stream);
    $('hero-eyebrow').textContent = kindLabel(stream);
    $('hero-title').textContent = cleanTitle(stream.name);
    const bits = [];
    bits.push('<span>' + kindLabel(stream) + '</span>');
    if (stream.categoryName) {
      bits.push('<span>' + escapeHtml(stream.categoryName) + '</span>');
    }
    if (stream.rating) {
      bits.push(
        '<span>' + (Math.round(stream.rating * 10) / 10).toFixed(1) + ' ★</span>'
      );
    }
    $('hero-meta-line').innerHTML = bits.join('');
    $('hero-sub').textContent =
      stream.plot ||
      (stream.kind === 'live' ? 'Live channel' : '');
    setHeroFav(CinemaLibrary.isFavorite(stream));
    renderHeroDots();
    fitHeroTitle();
  }

  function fitHeroTitle() {
    const title = $('hero-title');
    const hero = $('hero');
    const meta = title && title.parentElement;
    if (!title || !hero || !meta || !hero.clientHeight) return;
    if (isPointerBrowse()) {
      title.style.fontSize = '';
      return;
    }
    let size = 64;
    title.style.fontSize = size + 'px';
    const titleStyle = window.getComputedStyle(title);
    let below = parseFloat(titleStyle.marginBottom) || 0;
    below += 32;
    let sibling = title.nextElementSibling;
    while (sibling) {
      const cs = window.getComputedStyle(sibling);
      below +=
        sibling.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      sibling = sibling.nextElementSibling;
    }
    const titleTop = meta.offsetTop + title.offsetTop;
    const maxH = Math.max(72, hero.clientHeight - titleTop - below);
    while (size > 26 && (title.scrollHeight > maxH + 1 || title.scrollWidth > title.clientWidth + 1)) {
      size -= 2;
      title.style.fontSize = size + 'px';
    }
  }

  function renderHeroDots() {
    const dots = $('hero-dots');
    if (!featuredList.length) {
      dots.innerHTML = '';
      return;
    }
    dots.innerHTML = featuredList
      .map(function (_s, i) {
        return '<span class="' + (i === featuredIndex ? 'on' : '') + '"></span>';
      })
      .join('');
  }

  function startFeaturedRotation() {
    stopFeaturedRotation();
    if (tab === 'live' || !featuredList.length) return;
    heroTimer = setInterval(function () {
      if (document.activeElement && document.activeElement.classList.contains('card')) return;
      featuredIndex = (featuredIndex + 1) % featuredList.length;
      updateHero(featuredList[featuredIndex]);
    }, 7000);
  }

  function stopFeaturedRotation() {
    if (heroTimer) {
      clearInterval(heroTimer);
      heroTimer = null;
    }
  }

  function needsRowRemount() {
    return !$('rows').querySelector('.row[data-row="' + focusRow + '"]');
  }

  function needsColRemount() {
    const rowEl = $('rows').querySelector('.row[data-row="' + focusRow + '"]');
    if (!rowEl) return true;
    // Remount only when the focused card is outside the mounted window.
    return !rowEl.querySelector('.card[data-col="' + focusCol + '"]');
  }

  function scheduleHeroUpdate(stream) {
    pendingHeroStream = stream;
    if (heroUpdateTimer) return;
    heroUpdateTimer = setTimeout(function () {
      heroUpdateTimer = null;
      updateHero(pendingHeroStream);
    }, HERO_UPDATE_MS);
  }

  function applyFocus(forcePaint) {
    if (forcePaint || needsRowRemount() || needsColRemount()) paintRows();
    const root = $('rows');
    const rowEl = root.querySelector('.row[data-row="' + focusRow + '"]');
    if (!rowEl) return;
    const track = rowEl.querySelector('.row-track');
    root.querySelectorAll('.card').forEach(function (c) {
      c.tabIndex = -1;
    });
    const titleBtn = rowEl.querySelector('.row-title.is-browseable');
    if (focusOnTitle && titleBtn) {
      hideHover(false);
      titleBtn.focus({ preventScroll: true });
      scrollRowIntoView(rowEl);
      return;
    }
    focusOnTitle = false;
    const card = track && track.querySelector('.card[data-col="' + focusCol + '"]');
    if (card) {
      card.tabIndex = 0;
      card.focus({ preventScroll: true });
      const row = rowsModel[focusRow];
      if (!isPointerBrowse()) {
        const cardWidth = cardStride(row && row.style);
        // Keep the focused card flush-left so no half-poster peeks from the left.
        track.style.transform = 'translate3d(' + -(focusCol * cardWidth) + 'px,0,0)';
      } else if (track) {
        track.style.transform = '';
        // Nudge the focused card into the horizontal viewport for keyboard users.
        try {
          card.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'auto' });
        } catch (err) {
          /* ignore */
        }
      }
      scrollRowIntoView(rowEl);
      hideHover(false);
    }
    const stream = getFocusedStream();
    if (stream && tab !== 'live') {
      stopFeaturedRotation();
      scheduleHeroUpdate(stream);
    }
    if (stream && tab === 'live') {
      scheduleLiveEpg(stream);
    } else if (tab !== 'live') {
      clearLiveEpgStatus();
    }
  }

  function openFocusedCardActions() {
    const row = rowsModel[focusRow];
    if (row && isSeeAllCol(row, focusCol)) {
      openShelfFromRow(focusRow);
      return true;
    }
    if (focusOnTitle) {
      openShelfFromRow(focusRow);
      return true;
    }
    const stream = getFocusedStream();
    if (!isOnDemand(stream)) {
      playFocused();
      return true;
    }
    const root = $('rows');
    const card =
      root &&
      root.querySelector(
        '.row[data-row="' + focusRow + '"] .card[data-col="' + focusCol + '"]'
      );
    if (!card) {
      playFocused();
      return true;
    }
    showHover(card);
    focusHoverActions();
    return true;
  }

  function scrollRowIntoView(rowEl) {
    const scroller = $('home-scroll');
    if (!scroller || !rowEl) return;
    const bar = document.querySelector('#screen-home .top-bar');
    if (focusRow === 0) {
      scroller.scrollTop = 0;
      if (bar) bar.classList.remove('is-scrolled');
      return;
    }
    const topLimit = 108;
    const bottomLimit = scroller.clientHeight - 28;
    const srect = scroller.getBoundingClientRect();
    const rect = rowEl.getBoundingClientRect();
    const rowTop = rect.top - srect.top;
    const rowBottom = rect.bottom - srect.top;
    if (rowTop < topLimit) scroller.scrollTop += rowTop - topLimit;
    else if (rowBottom > bottomLimit) scroller.scrollTop += rowBottom - bottomLimit;
    if (bar) bar.classList.toggle('is-scrolled', scroller.scrollTop > 12);
  }

  function saveRowFocusCol() {
    const row = rowsModel[focusRow];
    if (row && row.id != null) rowFocusCols[row.id] = focusCol;
  }

  function restoreRowFocusCol(row) {
    if (!row || !row.items || !row.items.length) return 0;
    const saved = rowFocusCols[row.id];
    if (saved == null) return 0;
    return Math.max(0, Math.min(rowMaxCol(row), saved));
  }

  function move(dRow, dCol) {
    if (!rowsModel.length) return;
    if (dRow !== 0) {
      if (focusOnTitle && dRow > 0) {
        focusOnTitle = false;
        applyFocus();
        return;
      }
      saveRowFocusCol();
      focusOnTitle = false;
      let next = focusRow + dRow;
      while (
        next >= 0 &&
        next < rowsModel.length &&
        !(rowsModel[next].items && rowsModel[next].items.length)
      ) {
        next += dRow > 0 ? 1 : -1;
      }
      if (next < 0 || next >= rowsModel.length) return;
      focusRow = next;
      focusCol = restoreRowFocusCol(rowsModel[focusRow]);
    }
    if (dCol !== 0) {
      if (focusOnTitle) return;
      const max = rowMaxCol(rowsModel[focusRow]);
      focusCol = Math.max(0, Math.min(max, focusCol + dCol));
      saveRowFocusCol();
    }
    applyFocus();
  }

  function topFocusables() {
    return Array.prototype.slice.call(
      document.querySelectorAll('#screen-home .top-bar .focusable')
    );
  }

  function heroFocusables() {
    if (tab === 'live') return [];
    const hero = $('hero');
    if (!hero || hero.hidden) return [];
    return Array.prototype.slice.call(hero.querySelectorAll('.hero-actions .focusable'));
  }

  function focusZone() {
    const active = document.activeElement;
    if (!active || !active.closest) return 'rows';
    if (active.closest('#screen-home .top-bar')) return 'top';
    if (active.closest('#hero .hero-actions')) return 'hero';
    if (active.closest('#card-hover')) return 'hover';
    return 'rows';
  }

  function hoverFocusables() {
    const el = $('card-hover');
    if (!el || el.hidden || !hoverOpen) return [];
    return Array.prototype.slice.call(el.querySelectorAll('.hover-btn.focusable')).filter(function (btn) {
      return !btn.hidden;
    });
  }

  function focusHoverActions() {
    const items = hoverFocusables();
    if (!items.length) return false;
    items[0].focus();
    return true;
  }

  function moveAmong(list, action) {
    if (!list || !list.length) return;
    let idx = list.indexOf(document.activeElement);
    if (idx < 0) idx = 0;
    if (action === 'LEFT' || action === 'UP') idx = (idx - 1 + list.length) % list.length;
    if (action === 'RIGHT' || action === 'DOWN') idx = (idx + 1) % list.length;
    list[idx].focus();
  }

  function focusTopBar(preferActiveTab) {
    const items = topFocusables();
    if (!items.length) return;
    if (preferActiveTab) {
      const active = items.filter(function (el) {
        return el.classList.contains('nav-pill') && el.classList.contains('is-active');
      })[0];
      (active || items[0]).focus();
      return;
    }
    items[0].focus();
  }

  function focusHeroActions() {
    const items = heroFocusables();
    if (!items.length) return false;
    items[0].focus();
    return true;
  }

  function enterRowsFromChrome() {
    if (!rowsModel.length) return;
    if (focusRow < 0 || focusRow >= rowsModel.length) focusRow = 0;
    if (!rowsModel[focusRow] || !rowsModel[focusRow].items.length) {
      for (let i = 0; i < rowsModel.length; i++) {
        if (rowsModel[i].items && rowsModel[i].items.length) {
          focusRow = i;
          break;
        }
      }
    }
    focusCol = restoreRowFocusCol(rowsModel[focusRow]);
    applyFocus(true);
  }

  function refreshFavUi() {
    const stream = getFocusedStream();
    const prevId = stream && stream.id;
    const prevKind = stream && stream.kind;
    invalidateRowsCache();
    renderRows();
    if (prevId) {
      for (let r = 0; r < rowsModel.length; r++) {
        for (let c = 0; c < (rowsModel[r].items || []).length; c++) {
          if (rowsModel[r].items[c].id === prevId && rowsModel[r].items[c].kind === prevKind) {
            focusRow = r;
            focusCol = c;
            applyFocus();
            return;
          }
        }
      }
    }
    applyFocus();
  }

  function toggleFavoriteFocused() {
    const stream = getFocusedStream() || featuredList[featuredIndex];
    if (!stream) return;
    CinemaLibrary.toggleFavorite(stream);
    refreshFavUi();
  }

  function hideFocused() {
    const stream = getFocusedStream() || featuredList[featuredIndex];
    if (!stream || stream.kind === 'live') return;
    CinemaLibrary.setItemHidden(stream, true);
    refreshFavUi();
    notifySearch();
    if (featuredList.length) {
      featuredList = featuredList.filter(function (s) {
        return !CinemaLibrary.isHidden(s);
      });
      if (featuredList[0]) updateHero(featuredList[0]);
    }
  }

  function playFocused() {
    const row = rowsModel[focusRow];
    if (row && isSeeAllCol(row, focusCol)) {
      openShelfFromRow(focusRow);
      return;
    }
    playStream(getFocusedStream() || featuredList[featuredIndex]);
  }

  function featuredFromCatalogs() {
    const vod = visibleFor('vod');
    const series = visibleFor('series');
    if (tab === 'movies') return CinemaXtream.featured(vod, 8);
    if (tab === 'series') return CinemaXtream.featured(series, 8);
    if (tab === 'home') {
      const mixed = []
        .concat(CinemaXtream.featured(vod, 6))
        .concat(CinemaXtream.featured(series, 6));
      mixed.sort(function (a, b) {
        return (b.rating || 0) - (a.rating || 0);
      });
      const seen = {};
      return mixed
        .filter(function (s) {
          const k = s.kind + ':' + s.id;
          if (seen[k]) return false;
          seen[k] = true;
          return true;
        })
        .slice(0, 8);
    }
    return [];
  }

  function busyBegin(message, immediate) {
    if (window.CinemaBusy && CinemaBusy.begin) {
      CinemaBusy.begin(message, immediate !== false);
    }
  }

  function busyEnd() {
    if (window.CinemaBusy && CinemaBusy.end) CinemaBusy.end();
  }

  async function switchTab(next) {
    if (next === tab) return;
    if (liveOnlyMode && next !== 'live') return;
    tab = next;
    setTabUi();
    focusRow = 0;
    focusCol = 0;
    focusOnTitle = false;
    rowFocusCols = {};
    setStatus('Loading…');
    busyBegin('Loading…', true);
    showLoadingShell('Loading…');
    await yieldToUi();
    try {
      let needsCatalog = false;
      if (tab === 'live') {
        needsCatalog = !liveCatalog;
        if (needsCatalog) {
          liveCatalog = await loadMergedLiveCatalog({ onProgress: setStatus });
          invalidateRowsCache();
        }
        featuredList = [];
        featuredIndex = 0;
        stopFeaturedRotation();
        currentFocusStream = null;
      } else if (tab === 'series') {
        needsCatalog = !seriesCatalog;
        if (needsCatalog) {
          seriesCatalog = household
            ? await CinemaXtream.loadSeriesCatalog(household, { onProgress: setStatus })
            : emptySeriesCatalog;
          invalidateRowsCache();
        }
        featuredList = featuredFromCatalogs();
        featuredIndex = 0;
        if (featuredList[0]) updateHero(featuredList[0]);
        startFeaturedRotation();
      } else if (tab === 'movies') {
        needsCatalog = !vodCatalog;
        if (needsCatalog) {
          vodCatalog = household
            ? await CinemaXtream.loadVodCatalog(household, { onProgress: setStatus })
            : emptyVodCatalog();
          invalidateRowsCache();
        }
        featuredList = featuredFromCatalogs();
        featuredIndex = 0;
        if (featuredList[0]) updateHero(featuredList[0]);
        startFeaturedRotation();
      } else {
        if (!vodCatalog || !seriesCatalog) {
          needsCatalog = true;
          if (!vodCatalog) {
            vodCatalog = household
              ? await CinemaXtream.loadVodCatalog(household, { onProgress: setStatus })
              : emptyVodCatalog();
          }
          if (!seriesCatalog) {
            seriesCatalog = household
              ? await CinemaXtream.loadSeriesCatalog(household, { onProgress: setStatus })
              : emptySeriesCatalog;
          }
          invalidateRowsCache();
        }
        featuredList = featuredFromCatalogs();
        featuredIndex = 0;
        if (featuredList[0]) updateHero(featuredList[0]);
        startFeaturedRotation();
      }
      catalog =
        tab === 'live'
          ? liveCatalog
          : tab === 'series'
            ? seriesCatalog
            : tab === 'movies'
              ? vodCatalog
              : CinemaXtream.mergeCatalogs(vodCatalog, seriesCatalog);
      await yieldToUi();
      renderRows(true);
      setStatus('');
      notifySearch();
      if (rowsModel.some(function (r) {
        return r.items && r.items.length;
      })) {
        applyFocus();
      } else if (featuredList[0]) {
        updateHero(featuredList[0]);
      }
    } catch (err) {
      console.error(err);
      setStatus(err.message || 'Could not load library.');
    } finally {
      clearLoadingShell();
      busyEnd();
    }
  }

  function wireChrome() {
    $('hero-play').onclick = function () {
      playFocused();
    };
    $('hero-fav').onclick = function () {
      toggleFavoriteFocused();
    };
    if ($('hero-info')) {
      $('hero-info').onclick = function () {
        openInfo(getFocusedStream() || featuredList[featuredIndex] || currentFocusStream);
      };
    }
    $('hero-hide').onclick = function () {
      hideFocused();
    };
    bindHoverShell();
    if (!heroFitBound) {
      heroFitBound = true;
      window.addEventListener('resize', function () {
        fitHeroTitle();
      });
    }
    $('profile-chip').onclick = function () {
      stopFeaturedRotation();
      if (onSwitchProfile) onSwitchProfile();
    };
    $('settings-btn').onclick = function () {
      stopFeaturedRotation();
      if (onOpenSettings) onOpenSettings();
    };
    document.querySelectorAll('.nav-pill').forEach(function (pill) {
      pill.onclick = function () {
        switchTab(pill.getAttribute('data-tab') || 'home');
      };
    });
  }

  function handleKey(action) {
    const zone = focusZone();

    if (zone === 'top') {
      if (action === 'LEFT' || action === 'RIGHT') {
        moveAmong(topFocusables(), action);
        return true;
      }
      if (action === 'UP') return true;
      if (action === 'DOWN') {
        if (!focusHeroActions()) enterRowsFromChrome();
        return true;
      }
    }

    if (zone === 'hero') {
      if (action === 'LEFT' || action === 'RIGHT') {
        moveAmong(heroFocusables(), action);
        return true;
      }
      if (action === 'UP') {
        focusTopBar(true);
        return true;
      }
      if (action === 'DOWN') {
        enterRowsFromChrome();
        return true;
      }
    }

    if (hoverOpen) {
      if (action === 'LEFT' || action === 'RIGHT') {
        const items = hoverFocusables();
        if (!items.length) return true;
        if (zone !== 'hover') {
          items[0].focus();
          if (action === 'RIGHT' && items.length > 1) items[1].focus();
          return true;
        }
        moveAmong(items, action);
        return true;
      }
      if (action === 'BACK' || action === 'DOWN') {
        hideHover(false);
        applyFocus();
        return true;
      }
      if (action === 'UP') return true;
      if (action === 'ENTER') {
        const active = document.activeElement;
        if (active && active.classList.contains('hover-btn')) {
          active.click();
          return true;
        }
      }
    }

    if (action === 'LEFT') {
      move(0, -1);
      return true;
    }
    if (action === 'RIGHT') {
      move(0, 1);
      return true;
    }
    if (action === 'UP') {
      if (focusOnTitle) {
        if (focusRow === 0 || !rowsModel.length) {
          saveRowFocusCol();
          focusOnTitle = false;
          hideHover(false);
          if (!focusHeroActions()) focusTopBar(true);
          return true;
        }
        move(-1, 0);
        return true;
      }
      if (focusRow === 0 || !rowsModel.length) {
        saveRowFocusCol();
        hideHover(false);
        if (!focusHeroActions()) focusTopBar(true);
        return true;
      }
      move(-1, 0);
      return true;
    }
    if (action === 'DOWN') {
      move(1, 0);
      return true;
    }
    if (action === 'ENTER') {
      const active = document.activeElement;
      if (active && active.id === 'profile-chip') {
        if (onSwitchProfile) onSwitchProfile();
        return true;
      }
      if (active && active.id === 'settings-btn') {
        if (onOpenSettings) onOpenSettings();
        return true;
      }
      if (active && active.id === 'hero-play') {
        playFocused();
        return true;
      }
      if (active && active.id === 'hero-fav') {
        toggleFavoriteFocused();
        return true;
      }
      if (active && active.id === 'hero-info') {
        openInfo(getFocusedStream() || featuredList[featuredIndex] || currentFocusStream);
        return true;
      }
      if (
        active &&
        (active.id === 'card-hover-play' ||
          active.id === 'card-hover-fav' ||
          active.id === 'card-hover-info' ||
          active.id === 'card-hover-remove')
      ) {
        active.click();
        return true;
      }
      if (active && active.id === 'hero-hide') {
        hideFocused();
        return true;
      }
      if (active && active.classList.contains('nav-pill')) {
        active.click();
        return true;
      }
      if (active && active.id === 'search-btn') {
        active.click();
        return true;
      }
      if (active && active.classList.contains('row-title')) {
        openShelfFromRow(parseInt(active.getAttribute('data-row-open'), 10) || focusRow);
        return true;
      }
      return openFocusedCardActions();
    }
    if (action === 'RED' || action === 'YELLOW') {
      toggleFavoriteFocused();
      return true;
    }
    if (action === 'GREEN') {
      openInfo(getFocusedStream() || featuredList[featuredIndex] || currentFocusStream);
      return true;
    }
    if (action === 'BLUE') {
      hideFocused();
      return true;
    }
    if (action === 'BACK') {
      if (hoverOpen) {
        hideHover(false);
        applyFocus();
        return true;
      }
      // Back unwinds: deep in rows -> first card -> top menu -> profiles.
      if (zone === 'rows' && rowsModel.length && (focusRow > 0 || focusCol > 0)) {
        focusRow = 0;
        focusCol = 0;
        focusOnTitle = false;
        rowFocusCols = {};
        applyFocus(true);
        return true;
      }
      if (zone !== 'top') {
        const scroller = $('home-scroll');
        if (scroller) scroller.scrollTop = 0;
        focusTopBar(true);
        return true;
      }
      stopFeaturedRotation();
      if (onSwitchProfile) onSwitchProfile();
      return true;
    }
    return false;
  }

  function paintHomeFromCatalogs(statusMsg, allowCache) {
    catalog = CinemaXtream.mergeCatalogs(vodCatalog, seriesCatalog);
    featuredList = featuredFromCatalogs();
    featuredIndex = 0;
    if (featuredList[0]) updateHero(featuredList[0]);
    else updateHero(null);
    renderRows(allowCache === true);
    if (statusMsg) setStatus(statusMsg);
    if (rowsModel.some(function (r) {
      return r.items && r.items.length;
    })) {
      applyFocus();
    }
  }

  async function show(hh, options) {
    household = hh;
    onPlayRequest = options && options.onPlay;
    onSwitchProfile = options && options.onSwitchProfile;
    onOpenSettings = options && options.onOpenSettings;
    onOpenSeries = options && options.onOpenSeries;
    onOpenInfo = options && options.onOpenInfo;
    onOpenShelf = options && options.onOpenShelf;
    wireChrome();

    const profile = CinemaProfiles.getActive();
    if (profile) {
      const avatar = $('profile-chip-avatar');
      avatar.style.background = profile.color;
      avatar.textContent = CinemaProfiles.initial(profile.name);
    }

    const profileId = profile ? String(profile.id) : '';
    if (profileId !== activeProfileId) {
      activeProfileId = profileId;
      emptyPlaylistsPrompted = false;
      invalidateRowsCache();
      if (CinemaLibrary.invalidateVisibleCatalogCache) {
        CinemaLibrary.invalidateVisibleCatalogCache();
      }
    }

    tab = 'home';
    setLiveOnlyTabs(false);
    setTabUi();
    focusRow = 0;
    focusCol = 0;
    focusOnTitle = false;
    rowFocusCols = {};
    if (!seriesCatalog) seriesCatalog = emptySeriesCatalog;
    const playlistsOnly = !household;
    showLoadingShell(playlistsOnly ? 'Loading playlists…' : 'Loading your library…');
    busyBegin(playlistsOnly ? 'Loading playlists…' : 'Loading your library…', true);
    await yieldToUi();
    try {
      if (playlistsOnly) {
        vodCatalog = emptyVodCatalog();
        seriesCatalog = emptySeriesCatalog;
        liveCatalog = await loadMergedLiveCatalog({ onProgress: setStatus });
        if (shouldUseLiveOnlyMode(layoutKind(), 0, 0)) {
          await enterLiveOnlyMode(liveCatalog);
        } else {
          invalidateRowsCache();
          tab = 'live';
          applyTabVisibility(catalogStreamCounts());
          setTabUi();
          catalog = liveCatalog;
          featuredList = [];
          featuredIndex = 0;
          stopFeaturedRotation();
          currentFocusStream = null;
          updateHero(null);
          renderRows(false);
          const liveCount = (liveCatalog && liveCatalog.streams.length) || 0;
          setStatus(
            liveCount
              ? liveCount + ' channels from playlists'
              : 'No playlists on yet — turn some on in Settings'
          );
          setTimeout(function () {
            setStatus('');
          }, 3200);
          if (settleCatalogTabsAfterLoad()) {
            /* routed to Playlists */
          } else if (
            rowsModel.some(function (r) {
              return r.items && r.items.length;
            })
          ) {
            applyFocus();
          } else {
            const settingsBtn = $('settings-btn');
            if (settingsBtn) settingsBtn.focus();
          }
        }
      } else {
        const hadHomeCache = !!tabRowsCache.home;
        const vodPromise = CinemaXtream.loadVodCatalog(household, { onProgress: setStatus });
        const seriesPromise = CinemaXtream.loadSeriesCatalog(household, {
          onProgress: setStatus,
        }).catch(function (seriesErr) {
          console.warn('Series catalog failed', seriesErr);
          return {
            kind: 'series',
            categories: [],
            streams: [],
            byCategory: {},
            byId: {},
            fetchedAt: Date.now(),
          };
        });

        vodCatalog = await vodPromise;
        // If series is already warm in memory, wait for it before the first paint so we
        // only build home rows once. Cold series still paints movies first.
        const seriesWarm = !!(seriesCatalog && seriesCatalog.streams && seriesCatalog.streams.length);
        if (seriesWarm) {
          seriesCatalog = await seriesPromise;
        } else {
          await yieldToUi();
          paintHomeFromCatalogs('Loading shows…', false);
          seriesCatalog = await seriesPromise;
          invalidateRowsCache();
        }
        await yieldToUi();
        const movieCount = (vodCatalog && vodCatalog.streams.length) || 0;
        const showCount = (seriesCatalog && seriesCatalog.streams.length) || 0;
        if (shouldUseLiveOnlyMode(layoutKind(), movieCount, showCount)) {
          liveCatalog = await loadMergedLiveCatalog({ onProgress: setStatus });
          await enterLiveOnlyMode(liveCatalog);
        } else {
          paintHomeFromCatalogs(
            movieCount + ' movies · ' + showCount + ' shows',
            hadHomeCache && seriesWarm
          );
          setTimeout(function () {
            setStatus('');
          }, 2800);
          startFeaturedRotation();
          try {
            liveCatalog = await loadMergedLiveCatalog();
          } catch (liveErr) {
            console.warn('Live catalog load failed', liveErr);
          }
          settleCatalogTabsAfterLoad();
        }
      }
    } catch (err) {
      console.error(err);
      setStatus(err.message || 'Could not load library.');
      $('rows').innerHTML =
        '<div class="home-loading"><p class="home-loading-msg">' +
        escapeHtml(err.message || 'Could not load library.') +
        '</p></div>';
      updateHero(null);
      settleCatalogTabsAfterLoad();
      notifySearch();
    } finally {
      clearLoadingShell();
      busyEnd();
    }
  }

  function hide() {
    stopFeaturedRotation();
    hideHover(false);
  }

  function afterWatch() {
    const prev = currentFocusStream;
    invalidateRowsCache();
    renderRows();
    if (prev) {
      for (let r = 0; r < rowsModel.length; r++) {
        for (let c = 0; c < (rowsModel[r].items || []).length; c++) {
          if (rowsModel[r].items[c].id === prev.id) {
            focusRow = r;
            focusCol = c;
            applyFocus();
            return;
          }
        }
      }
    }
    focusRow = 0;
    focusCol = 0;
    applyFocus();
    startFeaturedRotation();
  }

  function notifySearch() {
    if (global.CinemaSearch && typeof CinemaSearch.catalogsUpdated === 'function') {
      CinemaSearch.catalogsUpdated();
    }
  }

  function refreshFromSettings() {
    if (CinemaLibrary.invalidateLookupCache) CinemaLibrary.invalidateLookupCache();
    invalidateRowsCache();
    featuredList = featuredFromCatalogs();
    featuredIndex = 0;
    renderRows();
    applyFocus();
    notifySearch();
  }

  async function reloadLiveCatalog(options) {
    liveCatalog = await loadMergedLiveCatalog(options || { force: true });
    invalidateRowsCache();
    notifySearch();
    if (tab === 'live') {
      catalog = liveCatalog;
      renderRows(false);
      applyFocus();
    }
    return liveCatalog;
  }

  function getCatalogs() {
    return { vod: vodCatalog, series: seriesCatalog, live: liveCatalog };
  }

  global.CinemaHome = {
    show: show,
    hide: hide,
    handleKey: handleKey,
    afterWatch: afterWatch,
    switchTab: switchTab,
    getCatalogs: getCatalogs,
    refreshFromSettings: refreshFromSettings,
    reloadLiveCatalog: reloadLiveCatalog,
    stopPreview: stopFeaturedRotation,
    buildRowsForTab: buildRowsForTab,
    rebuildRowsModel: rebuildRowsModel,
    paintRows: paintRows,
    openShelf: openShelf,
    closeShelf: closeShelf,
    isShelfOpen: isShelfOpen,
    focusShelf: focusShelf,
    handleShelfKey: handleShelfKey,
    focusRows: focusRows,
    showLoadingShell: showLoadingShell,
    shouldUseLiveOnlyMode: shouldUseLiveOnlyMode,
    tabVisibilityForCounts: tabVisibilityForCounts,
    shouldPromptEmptyPlaylists: shouldPromptEmptyPlaylists,
    isLiveOnlyMode: function () {
      return liveOnlyMode;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

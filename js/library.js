(function (global) {
  const HISTORY_LIMIT = 40;
  const CONTINUE_LIMIT = 18;
  const RECOMMEND_LIMIT = 24;

  let lookupProfileId = null;
  let favoritesSet = null;
  let mergedHiddenItemsSet = null;
  let mergedHiddenCategoriesSet = null;
  let globalHiddenItemsSet = null;
  let globalHiddenCategoriesSet = null;
  let profileHiddenItemsSet = null;
  let profileHiddenCategoriesSet = null;
  let visibleCatalogCache = Object.create(null);
  let visibleCacheEpoch = 0;

  function favKey(item) {
    if (!item) return '';
    if (typeof item === 'string') return item.indexOf(':') >= 0 ? item : 'vod:' + item;
    const kind = item.kind === 'episode' ? 'series' : item.kind || 'vod';
    return kind + ':' + String(item.id);
  }

  function categoryKey(kind, categoryId) {
    return String(kind || 'vod') + ':' + String(categoryId || '');
  }

  function itemKey(item) {
    if (!item) return '';
    if (typeof item === 'string') return item;
    const kind = item.kind === 'episode' ? 'series' : item.kind || 'vod';
    return kind + ':' + String(item.id);
  }

  function getProfile() {
    return CinemaProfiles.getActive();
  }

  function toKeySet(list) {
    const set = new Set();
    (list || []).forEach(function (raw) {
      const key = String(raw);
      if (key) set.add(key);
    });
    return set;
  }

  function invalidateVisibleCatalogCache() {
    visibleCatalogCache = Object.create(null);
    visibleCacheEpoch += 1;
  }

  function invalidateLookupCache() {
    lookupProfileId = null;
    favoritesSet = null;
    mergedHiddenItemsSet = null;
    mergedHiddenCategoriesSet = null;
    globalHiddenItemsSet = null;
    globalHiddenCategoriesSet = null;
    profileHiddenItemsSet = null;
    profileHiddenCategoriesSet = null;
    invalidateVisibleCatalogCache();
  }

  function ensureLookupCache() {
    const p = getProfile();
    const id = p ? String(p.id) : '';
    if (
      lookupProfileId === id &&
      favoritesSet &&
      mergedHiddenItemsSet &&
      mergedHiddenCategoriesSet
    ) {
      return;
    }
    lookupProfileId = id;
    const doc = CinemaProfiles.load();
    const favs = (p && p.favorites) || [];
    favoritesSet = toKeySet(
      favs.map(function (f) {
        return String(f).indexOf(':') >= 0 ? String(f) : 'vod:' + f;
      })
    );
    globalHiddenItemsSet = toKeySet(doc.globalHiddenItems);
    globalHiddenCategoriesSet = toKeySet(doc.globalHiddenCategories);
    profileHiddenItemsSet = toKeySet(p && p.hiddenItems);
    profileHiddenCategoriesSet = toKeySet(p && p.hiddenCategories);
    mergedHiddenItemsSet = new Set(globalHiddenItemsSet);
    profileHiddenItemsSet.forEach(function (k) {
      mergedHiddenItemsSet.add(k);
    });
    mergedHiddenCategoriesSet = new Set(globalHiddenCategoriesSet);
    profileHiddenCategoriesSet.forEach(function (k) {
      mergedHiddenCategoriesSet.add(k);
    });
  }

  function favorites() {
    ensureLookupCache();
    return Array.from(favoritesSet);
  }

  function isFavorite(item) {
    ensureLookupCache();
    return favoritesSet.has(favKey(item));
  }

  function toggleFavorite(item) {
    const key = favKey(item);
    const active = getProfile();
    if (!active || !key) return false;
    let nowFav = false;
    CinemaProfiles.updateProfile(active.id, function (p) {
      p.favorites = (p.favorites || []).map(function (f) {
        return String(f).indexOf(':') >= 0 ? f : 'vod:' + f;
      });
      const idx = p.favorites.indexOf(key);
      if (idx === -1) {
        p.favorites.unshift(key);
        nowFav = true;
      } else {
        p.favorites.splice(idx, 1);
        nowFav = false;
      }
    });
    invalidateLookupCache();
    return nowFav;
  }

  function normalizeScope(scope) {
    return scope === 'global' ? 'global' : 'profile';
  }

  function uniqueKeys(list) {
    const out = [];
    const seen = {};
    (list || []).forEach(function (raw) {
      const key = String(raw);
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(key);
    });
    return out;
  }

  function globalHiddenCategories() {
    ensureLookupCache();
    return Array.from(globalHiddenCategoriesSet);
  }

  function globalHiddenItems() {
    ensureLookupCache();
    return Array.from(globalHiddenItemsSet);
  }

  function profileHiddenCategories() {
    ensureLookupCache();
    return Array.from(profileHiddenCategoriesSet);
  }

  function profileHiddenItems() {
    ensureLookupCache();
    return Array.from(profileHiddenItemsSet);
  }

  function hiddenCategories(scope) {
    ensureLookupCache();
    if (scope === 'global') return Array.from(globalHiddenCategoriesSet);
    if (scope === 'profile') return Array.from(profileHiddenCategoriesSet);
    return Array.from(mergedHiddenCategoriesSet);
  }

  function hiddenItems(scope) {
    ensureLookupCache();
    if (scope === 'global') return Array.from(globalHiddenItemsSet);
    if (scope === 'profile') return Array.from(profileHiddenItemsSet);
    return Array.from(mergedHiddenItemsSet);
  }

  function isCategoryHiddenInScope(kind, categoryId, scope) {
    ensureLookupCache();
    const key = categoryKey(kind, categoryId);
    const resolved = normalizeScope(scope);
    if (resolved === 'global') return globalHiddenCategoriesSet.has(key);
    return profileHiddenCategoriesSet.has(key);
  }

  function isCategoryHidden(kind, categoryId) {
    ensureLookupCache();
    return mergedHiddenCategoriesSet.has(categoryKey(kind, categoryId));
  }

  function isItemHiddenInScope(item, scope) {
    ensureLookupCache();
    const key = itemKey(item);
    if (!key) return false;
    const resolved = normalizeScope(scope);
    if (resolved === 'global') return globalHiddenItemsSet.has(key);
    return profileHiddenItemsSet.has(key);
  }

  function isItemHidden(item) {
    ensureLookupCache();
    const key = itemKey(item);
    if (!key) return false;
    if (mergedHiddenItemsSet.has(key)) return true;
    if (item && item.categoryId != null) {
      const kind = item.kind === 'episode' ? 'series' : item.kind || 'vod';
      if (mergedHiddenCategoriesSet.has(categoryKey(kind, item.categoryId))) return true;
    }
    return false;
  }

  function isHidden(item) {
    return isItemHidden(item);
  }

  function mutateHiddenList(kind, key, hidden, scope) {
    const resolved = normalizeScope(scope);
    if (resolved === 'global') {
      const field = kind === 'categories' ? 'globalHiddenCategories' : 'globalHiddenItems';
      CinemaProfiles.updateGlobal(function (doc) {
        doc[field] = doc[field] || [];
        const idx = doc[field].indexOf(key);
        if (hidden && idx === -1) doc[field].push(key);
        if (!hidden && idx !== -1) doc[field].splice(idx, 1);
      });
      invalidateLookupCache();
      return;
    }
    const active = getProfile();
    if (!active) return;
    const field = kind === 'categories' ? 'hiddenCategories' : 'hiddenItems';
    CinemaProfiles.updateProfile(active.id, function (p) {
      p[field] = p[field] || [];
      const idx = p[field].indexOf(key);
      if (hidden && idx === -1) p[field].push(key);
      if (!hidden && idx !== -1) p[field].splice(idx, 1);
    });
    invalidateLookupCache();
  }

  function setCategoryHidden(kind, categoryId, hidden, scope) {
    const key = categoryKey(kind, categoryId);
    if (!key || key === String(kind || 'vod') + ':') return;
    mutateHiddenList('categories', key, hidden, scope);
  }

  function setItemHidden(item, hidden, scope) {
    const key = itemKey(item);
    if (!key) return;
    mutateHiddenList('items', key, hidden, scope);
  }

  function setAllCategoriesHidden(kind, categories, hidden, scope) {
    const resolved = normalizeScope(scope);
    const keys = (categories || []).map(function (cat) {
      return categoryKey(kind, cat.id || cat);
    });
    if (resolved === 'global') {
      CinemaProfiles.updateGlobal(function (doc) {
        doc.globalHiddenCategories = doc.globalHiddenCategories || [];
        keys.forEach(function (key) {
          const idx = doc.globalHiddenCategories.indexOf(key);
          if (hidden && idx === -1) doc.globalHiddenCategories.push(key);
          if (!hidden && idx !== -1) doc.globalHiddenCategories.splice(idx, 1);
        });
      });
      invalidateLookupCache();
      return;
    }
    const active = getProfile();
    if (!active) return;
    CinemaProfiles.updateProfile(active.id, function (p) {
      p.hiddenCategories = p.hiddenCategories || [];
      keys.forEach(function (key) {
        const idx = p.hiddenCategories.indexOf(key);
        if (hidden && idx === -1) p.hiddenCategories.push(key);
        if (!hidden && idx !== -1) p.hiddenCategories.splice(idx, 1);
      });
    });
    invalidateLookupCache();
  }

  function visibleStreams(catalog) {
    if (!catalog || !catalog.streams) return [];
    const vis = visibleCatalog(catalog);
    return (vis && vis.streams) || [];
  }

  function visibleCatalog(catalog) {
    if (!catalog) return null;
    ensureLookupCache();
    const profile = getProfile();
    const cacheKey =
      visibleCacheEpoch +
      ':' +
      (profile ? profile.id : '') +
      ':' +
      (catalog.kind || 'vod') +
      ':' +
      (catalog.fetchedAt || 0) +
      ':' +
      ((catalog.streams && catalog.streams.length) || 0);
    if (visibleCatalogCache[cacheKey]) return visibleCatalogCache[cacheKey];

    // Fast path: nothing hidden — reuse the raw catalog object.
    if (mergedHiddenItemsSet.size === 0 && mergedHiddenCategoriesSet.size === 0) {
      visibleCatalogCache[cacheKey] = catalog;
      return catalog;
    }

    // Category-only hides: avoid per-item scans of the full stream list.
    if (mergedHiddenItemsSet.size === 0) {
      const categories = (catalog.categories || []).filter(function (c) {
        return !mergedHiddenCategoriesSet.has(categoryKey(catalog.kind, c.id));
      });
      const byCategory = {};
      const byId = {};
      const streams = [];
      categories.forEach(function (c) {
        const list = (catalog.byCategory && catalog.byCategory[c.id]) || [];
        byCategory[c.id] = list;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          streams.push(s);
          byId[s.id] = s;
        }
      });
      const out = {
        kind: catalog.kind,
        categories: categories,
        streams: streams,
        byCategory: byCategory,
        byId: byId,
        fetchedAt: catalog.fetchedAt,
      };
      visibleCatalogCache[cacheKey] = out;
      return out;
    }

    const streams = (catalog.streams || []).filter(function (s) {
      return !isHidden(s);
    });
    const byCategory = {};
    streams.forEach(function (s) {
      if (!byCategory[s.categoryId]) byCategory[s.categoryId] = [];
      byCategory[s.categoryId].push(s);
    });
    const categories = (catalog.categories || []).filter(function (c) {
      if (mergedHiddenCategoriesSet.has(categoryKey(catalog.kind, c.id))) return false;
      return (byCategory[c.id] || []).length > 0;
    });
    const out = {
      kind: catalog.kind,
      categories: categories,
      streams: streams,
      byCategory: byCategory,
      byId: streams.reduce(function (acc, s) {
        acc[s.id] = s;
        return acc;
      }, {}),
      fetchedAt: catalog.fetchedAt,
    };
    visibleCatalogCache[cacheKey] = out;
    return out;
  }

  function recordWatch(stream, extra) {
    if (!stream || !stream.id) return;
    const active = getProfile();
    if (!active) return;
    const kind = stream.kind === 'episode' ? 'episode' : stream.kind || 'vod';
    CinemaProfiles.updateProfile(active.id, function (p) {
      p.history = (p.history || []).filter(function (h) {
        return !(String(h.streamId) === String(stream.id) && (h.kind || 'vod') === kind);
      });
      p.history.unshift({
        kind: kind,
        streamId: String(stream.id),
        name: stream.name,
        categoryId: stream.categoryId,
        categoryName: stream.categoryName,
        logo: stream.logo || stream.poster || '',
        extension: stream.extension || '',
        seriesId: stream.seriesId || '',
        showName: stream.showName || '',
        season: stream.season,
        episode: stream.episode,
        progress: (extra && extra.progress) || 0,
        watchedAt: Date.now(),
      });
      if (p.history.length > HISTORY_LIMIT) p.history = p.history.slice(0, HISTORY_LIMIT);
    });
  }

  function removeFromContinue(item) {
    const active = getProfile();
    if (!active || !item || item.id == null) return;
    const kind = item.kind || 'vod';
    const id = String(item.id);
    CinemaProfiles.updateProfile(active.id, function (p) {
      p.history = (p.history || []).filter(function (h) {
        return !(String(h.streamId) === id && (h.kind || 'vod') === kind);
      });
    });
  }

  function historyKind(stream) {
    if (!stream) return 'vod';
    return stream.kind === 'episode' ? 'episode' : stream.kind || 'vod';
  }

  /** Return saved 0–1 progress for a stream, or 0 if none. */
  function getProgress(stream) {
    if (!stream || stream.id == null) return 0;
    if (stream.progress != null && Number(stream.progress) > 0) {
      return Math.min(0.98, Number(stream.progress) || 0);
    }
    const p = getProfile();
    if (!p) return 0;
    const kind = historyKind(stream);
    const id = String(stream.id);
    for (let i = 0; i < (p.history || []).length; i++) {
      const h = p.history[i];
      if (String(h.streamId) === id && (h.kind || 'vod') === kind) {
        return Math.min(0.98, Number(h.progress) || 0);
      }
    }
    return 0;
  }

  function lookupInCatalogs(catalogs, kind, id) {
    if (!catalogs) return null;
    if (kind === 'live' && catalogs.live) return catalogs.live.byId[id] || null;
    if (kind === 'series' && catalogs.series) return catalogs.series.byId[id] || null;
    if (kind === 'vod' && catalogs.vod) return catalogs.vod.byId[id] || null;
    if (catalogs.byId) {
      return catalogs.byId[kind + ':' + id] || catalogs.byId[id] || null;
    }
    return null;
  }

  function continueWatching(catalog, kind, catalogs) {
    const p = getProfile();
    if (!p || !catalog) return [];
    const out = [];
    const seen = {};
    (p.history || []).forEach(function (h) {
      if (out.length >= CONTINUE_LIMIT) return;
      const hKind = h.kind || 'vod';
      if (kind && hKind !== kind && !(kind === 'mixed')) return;
      if (kind === 'vod' && hKind !== 'vod') return;
      if (kind === 'series' && hKind !== 'series' && hKind !== 'episode') return;
      if (kind === 'live' && hKind !== 'live') return;
      const id = String(h.streamId);
      const seenKey = hKind + ':' + id;
      if (seen[seenKey]) return;
      seen[seenKey] = true;

      let live = null;
      if (hKind === 'episode') {
        live = Object.assign({}, h, {
          kind: 'episode',
          id: id,
          name: h.name,
          poster: h.logo,
          logo: h.logo,
        });
      } else if (catalogs) {
        live = lookupInCatalogs(catalogs, hKind, id);
      } else {
        live = catalog.byId[id];
      }
      if (!live) return;
      if (isHidden(live)) return;
      if (live.categoryId && isCategoryHidden(live.kind === 'episode' ? 'series' : live.kind, live.categoryId)) {
        return;
      }
      out.push(Object.assign({}, live, { progress: h.progress || 0 }));
    });
    return out;
  }

  function myList(catalog, catalogs) {
    const p = getProfile();
    if (!p || !catalog) return [];
    const kind = catalog.kind || 'vod';
    return (p.favorites || [])
      .map(function (raw) {
        const key = String(raw);
        const parts = key.split(':');
        let item = null;
        if (parts.length === 2) {
          if (kind === 'mixed' && catalogs) {
            item = lookupInCatalogs(catalogs, parts[0], parts[1]);
          } else if (parts[0] !== kind) {
            return null;
          } else {
            item = catalog.byId[parts[1]];
          }
        } else if (kind === 'vod' || kind === 'mixed') {
          item = catalog.byId[key];
        }
        if (!item || isHidden(item)) return null;
        return item;
      })
      .filter(Boolean);
  }

  function recommendations(catalog, catalogs) {
    const p = getProfile();
    if (!p || !catalog) return [];

    const continueIds = {};
    continueWatching(catalog, catalog.kind, catalogs).forEach(function (s) {
      continueIds[s.kind + ':' + s.id] = true;
    });

    const categoryScores = {};
    (p.history || []).forEach(function (h, index) {
      const hKind = h.kind === 'episode' ? 'series' : h.kind || 'vod';
      if (catalog.kind !== 'mixed' && hKind !== (catalog.kind || 'vod')) return;
      const cat = String(h.categoryId || '');
      if (!cat) return;
      categoryScores[hKind + ':' + cat] =
        (categoryScores[hKind + ':' + cat] || 0) + Math.max(1, HISTORY_LIMIT - index);
    });

    favorites().forEach(function (raw) {
      const key = String(raw);
      const parts = key.split(':');
      const id = parts.length === 2 ? parts[1] : key;
      const k = parts.length === 2 ? parts[0] : 'vod';
      const s = catalogs ? lookupInCatalogs(catalogs, k, id) : catalog.byId[id];
      if (!s) return;
      categoryScores[s.kind + ':' + s.categoryId] =
        (categoryScores[s.kind + ':' + s.categoryId] || 0) + 8;
    });

    const rankedCats = Object.keys(categoryScores).sort(function (a, b) {
      return categoryScores[b] - categoryScores[a];
    });

    const out = [];
    const used = {};
    const pool = visibleStreams(catalog);

    function pushFromCategory(catKey) {
      const parts = catKey.split(':');
      const catId = parts.length === 2 ? parts[1] : parts[0];
      const list = (catalog.byCategory && catalog.byCategory[catId]) || pool.filter(function (s) {
        return s.categoryId === catId;
      });
      for (let i = 0; i < list.length && out.length < RECOMMEND_LIMIT; i++) {
        const s = list[i];
        if (isHidden(s)) continue;
        const uk = s.kind + ':' + s.id;
        if (used[uk] || continueIds[uk]) continue;
        if (isFavorite(s) && out.length > 4) continue;
        used[uk] = true;
        out.push(s);
      }
    }

    rankedCats.forEach(pushFromCategory);
    if (out.length < RECOMMEND_LIMIT) {
      pool.forEach(function (s) {
        if (out.length >= RECOMMEND_LIMIT) return;
        const uk = s.kind + ':' + s.id;
        if (used[uk] || continueIds[uk]) return;
        used[uk] = true;
        out.push(s);
      });
    }
    return out.slice(0, RECOMMEND_LIMIT);
  }

  global.CinemaLibrary = {
    favKey: favKey,
    categoryKey: categoryKey,
    itemKey: itemKey,
    favorites: favorites,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    hiddenCategories: hiddenCategories,
    hiddenItems: hiddenItems,
    isCategoryHidden: isCategoryHidden,
    isCategoryHiddenInScope: isCategoryHiddenInScope,
    isItemHidden: isItemHidden,
    isItemHiddenInScope: isItemHiddenInScope,
    isHidden: isHidden,
    setCategoryHidden: setCategoryHidden,
    setItemHidden: setItemHidden,
    setAllCategoriesHidden: setAllCategoriesHidden,
    visibleStreams: visibleStreams,
    visibleCatalog: visibleCatalog,
    recordWatch: recordWatch,
    removeFromContinue: removeFromContinue,
    getProgress: getProgress,
    continueWatching: continueWatching,
    myList: myList,
    recommendations: recommendations,
    invalidateLookupCache: invalidateLookupCache,
    invalidateVisibleCatalogCache: invalidateVisibleCatalogCache,
  };
})(typeof window !== 'undefined' ? window : globalThis);

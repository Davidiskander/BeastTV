(function (global) {
  let catalogs = { vod: null, series: null, live: null };
  /** @type {'hub'|'detail'} */
  let view = 'hub';
  /** @type {'playlists'|'filters'|'hidden'|'vod'|'series'|'live'|'appearance'} */
  let section = 'vod';
  let scope = 'profile';
  let filterText = '';
  let onClose = null;
  let onChanged = null;
  let onPlaylistsChanged = null;
  let openPlaylistModal = null;
  let playlistBusyId = null;
  let reasonSubtitle = '';
  let playlistsOnly = false;
  let wired = false;

  const HUB_SECTIONS = ['playlists', 'filters', 'hidden', 'appearance'];
  const CATEGORY_SECTIONS = ['vod', 'series', 'live'];
  const FILTER_KIND_ROWS = [
    { section: 'vod', title: 'Movies', meta: 'Show or hide movie categories' },
    { section: 'series', title: 'Series', meta: 'Show or hide series categories' },
    { section: 'live', title: 'Live TV', meta: 'Show or hide live categories' },
  ];

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isTouchLayout() {
    if (global.CinemaPlatform && typeof CinemaPlatform.layout === 'function') {
      return CinemaPlatform.layout() === 'touch';
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      return document.documentElement.getAttribute('data-layout') === 'touch';
    }
    return false;
  }

  function isTabletTouch() {
    if (!isTouchLayout()) return false;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(min-width: 901px)').matches;
  }

  function currentCatalog() {
    if (section === 'hidden' || section === 'filters' || section === 'playlists' || section === 'appearance') return null;
    return catalogs[section] || null;
  }

  function profileName() {
    const p = CinemaProfiles.getActive();
    return p ? p.name : 'this profile';
  }

  function normalizeSection(raw) {
    const s = String(raw || '').toLowerCase();
    if (s === 'playlists' || s === 'filters' || s === 'hidden' || s === 'vod' || s === 'series' || s === 'live' || s === 'appearance' || s === 'theme') {
      return s === 'theme' ? 'appearance' : s;
    }
    if (s === 'movies' || s === 'movie') return 'vod';
    if (s === 'shows' || s === 'show') return 'series';
    if (s === 'channels' || s === 'channel') return 'live';
    if (s === 'content' || s === 'content-filters') return 'filters';
    return null;
  }

  function titleForSection(sec) {
    if (sec === 'playlists') return 'Playlists';
    if (sec === 'filters') return 'Content filters';
    if (sec === 'hidden') return 'Hidden titles';
    if (sec === 'appearance') return 'Appearance';
    if (sec === 'vod') return 'Movie categories';
    if (sec === 'series') return 'Series categories';
    if (sec === 'live') return 'Live categories';
    return 'Settings';
  }

  function subtitleForState() {
    if (reasonSubtitle) return reasonSubtitle;
    if (view === 'hub' && isTouchLayout()) {
      return 'Manage playlists, filters, hidden titles, and appearance';
    }
    if (section === 'playlists') {
      return 'Turn playlists on to add their channels to Live.';
    }
    if (section === 'filters') {
      return 'Choose what this profile can browse';
    }
    if (section === 'hidden') {
      return scope === 'global'
        ? 'Restore titles hidden for every profile'
        : 'Restore titles hidden for ' + profileName();
    }
    if (section === 'appearance') {
      return 'Choose a glass theme for ' + profileName();
    }
    return scope === 'global'
      ? 'Show or hide categories and channels for every profile'
      : 'Show or hide categories and channels for ' + profileName();
  }

  function syncScopeButtons() {
    document.querySelectorAll('.settings-scope-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-scope') === scope);
    });
  }

  function syncNavActive() {
    document.querySelectorAll('.settings-nav-item').forEach(function (btn) {
      const navSection = btn.getAttribute('data-section');
      let active = navSection === section;
      if (section === 'filters' && CATEGORY_SECTIONS.indexOf(navSection) >= 0) {
        active = false;
      }
      if (CATEGORY_SECTIONS.indexOf(section) >= 0 && navSection === section) {
        active = true;
      }
      btn.classList.toggle('is-active', active);
    });
    syncScopeButtons();
  }

  function setChrome() {
    const touch = isTouchLayout();
    const tablet = isTabletTouch();
    const hubEl = $('settings-hub');
    const detailEl = $('settings-detail');
    const backBtn = $('settings-back');
    const titleEl = $('settings-title');
    const subtitleEl = $('settings-subtitle');
    const navEl = $('settings-nav');
    const scopeTouch = $('settings-scope-touch');
    const showAll = $('settings-show-all');
    const hideAll = $('settings-hide-all');
    const addBtn = $('settings-add-playlist');
    const filter = $('settings-filter');
    const screen = $('screen-settings');

    if (titleEl) titleEl.textContent = view === 'hub' && touch ? 'Settings' : titleForSection(section);
    if (subtitleEl) subtitleEl.textContent = subtitleForState();

    const showHub = touch && view === 'hub' && !tablet;
    const showBack = touch && view === 'detail';

    if (hubEl) hubEl.hidden = !showHub;
    if (detailEl) detailEl.hidden = showHub;
    if (backBtn) {
      backBtn.hidden = !showBack;
      backBtn.setAttribute('aria-hidden', showBack ? 'false' : 'true');
    }
    if (screen) {
      screen.classList.toggle('settings-view-hub', showHub);
      screen.classList.toggle('settings-view-detail', !showHub);
      screen.classList.toggle('settings-tablet-split', tablet && touch);
    }

    // TV + tablet split keep the left rail; phone hub/detail hides it.
    if (navEl) {
      const hideNav = touch && !tablet;
      navEl.hidden = hideNav;
      navEl.setAttribute('aria-hidden', hideNav ? 'true' : 'false');
      const railScope = navEl.querySelector('.settings-scope');
      if (railScope) {
        railScope.hidden = section === 'playlists' || section === 'appearance' || (touch && !tablet);
      }
      navEl.querySelectorAll('.settings-nav-item').forEach(function (btn) {
        if (!playlistsOnly) {
          btn.hidden = false;
          return;
        }
        const keep = btn.getAttribute('data-section') === 'playlists';
        btn.hidden = !keep;
      });
    }

    const needsScope =
      section === 'filters' ||
      section === 'hidden' ||
      CATEGORY_SECTIONS.indexOf(section) >= 0;
    if (scopeTouch) {
      scopeTouch.hidden = !(touch && view === 'detail' && needsScope);
    }

    const isPlaylists = section === 'playlists';
    const isHidden = section === 'hidden';
    const isFilters = section === 'filters';
    const isCategory = CATEGORY_SECTIONS.indexOf(section) >= 0;

    const isAppearance = section === 'appearance';
    if (showAll) showAll.hidden = !isCategory || (touch && view === 'hub');
    if (hideAll) hideAll.hidden = !isCategory || (touch && view === 'hub');
    if (addBtn) addBtn.hidden = !isPlaylists || (touch && view === 'hub');
    if (filter) {
      filter.hidden = (touch && view === 'hub') || isFilters || isAppearance;
      filter.placeholder = isPlaylists ? 'Filter playlists…' : 'Filter…';
    }
    const toolbar = document.querySelector('.settings-toolbar');
    if (toolbar) toolbar.hidden = isAppearance && !(touch && view === 'hub');

    syncNavActive();
  }

  function formatCounts(counts) {
    const c = counts || {};
    const movies = Number(c.movies) || 0;
    const shows = Number(c.shows) || 0;
    const channels = Number(c.channels) || 0;
    return (
      movies +
      ' movie' +
      (movies === 1 ? '' : 's') +
      ' · ' +
      shows +
      ' show' +
      (shows === 1 ? '' : 's') +
      ' · ' +
      channels +
      ' channel' +
      (channels === 1 ? '' : 's')
    );
  }

  function restorePlaylistFocus(focusId, preferBtn) {
    if (!focusId) return;
    const row = document.querySelector(
      '#settings-list .settings-row[data-playlist-id="' + focusId + '"]'
    );
    if (!row) return;
    const target = preferBtn
      ? row.querySelector('.btn.focusable') || row.querySelector('.focusable')
      : row.querySelector('.settings-row-main') || row.querySelector('.focusable');
    if (!target) return;
    target.focus();
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function renderPlaylists(focusId, preferBtn) {
    const list = $('settings-list');
    const channels = $('settings-channels');
    if (channels) {
      channels.hidden = true;
      channels.innerHTML = '';
    }
    list.hidden = false;
    if (!window.CinemaPlaylists) {
      list.innerHTML = '<p class="muted">Playlists are unavailable.</p>';
      return;
    }
    CinemaPlaylists.ensureDefaults();
    const rows = CinemaPlaylists.list().filter(function (p) {
      return matchesFilter(p.name) || matchesFilter(p.url);
    });
    if (!rows.length) {
      list.innerHTML = '<p class="muted">No playlists yet. Add one to get started.</p>';
      return;
    }
    list.innerHTML = rows
      .map(function (p) {
        const busy = playlistBusyId === p.id;
        const status = busy
          ? 'Updating…'
          : p.error
            ? 'Error · ' + p.error
            : p.enabled
              ? 'Active'
              : 'Off';
        const authMeta = p.username ? ' · Auth' : '';
        return (
          '<div class="settings-row' +
          (p.enabled ? ' is-enabled' : '') +
          (p.error && !busy ? ' is-error' : '') +
          '" data-playlist-id="' +
          escapeHtml(p.id) +
          '">' +
          '<button type="button" class="settings-row-main focusable" data-action="playlist-toggle" data-playlist-id="' +
          escapeHtml(p.id) +
          '"' +
          (busy ? ' disabled' : '') +
          '>' +
          '<span class="settings-row-title">' +
          '<span class="settings-playlist-state">' +
          (p.enabled ? 'On' : 'Off') +
          '</span> ' +
          escapeHtml(p.name) +
          '</span>' +
          '<span class="settings-row-meta">' +
          escapeHtml(formatCounts(p.counts)) +
          authMeta +
          ' · ' +
          escapeHtml(status) +
          '</span></button>' +
          '<button type="button" class="btn ghost tiny focusable" data-action="playlist-edit" data-playlist-id="' +
          escapeHtml(p.id) +
          '"' +
          (busy ? ' disabled' : '') +
          '>Edit</button></div>'
        );
      })
      .join('');
    wireListClicks(list);
    restorePlaylistFocus(focusId, preferBtn);
  }

  function matchesFilter(name) {
    if (!filterText) return true;
    return String(name || '').toLowerCase().indexOf(filterText) !== -1;
  }

  function categoryStatus(kind, categoryId) {
    const inScope = CinemaLibrary.isCategoryHiddenInScope(kind, categoryId, scope);
    const elsewhere =
      scope === 'global'
        ? CinemaLibrary.isCategoryHiddenInScope(kind, categoryId, 'profile')
        : CinemaLibrary.isCategoryHiddenInScope(kind, categoryId, 'global');
    if (inScope && elsewhere) {
      return { hidden: true, label: 'Hidden · both' };
    }
    if (inScope) {
      return {
        hidden: true,
        label: scope === 'global' ? 'Hidden · all profiles' : 'Hidden · this profile',
      };
    }
    if (elsewhere) {
      return {
        hidden: false,
        label: scope === 'global' ? 'Visible here · hidden on profile' : 'Visible here · hidden for all',
      };
    }
    return { hidden: false, label: 'Visible' };
  }

  function restoreListFocus(focusCatId, preferBtn) {
    if (!focusCatId) return;
    const row = document.querySelector(
      '#settings-list .settings-row[data-cat-id="' + focusCatId + '"]'
    );
    if (!row) return;
    const target = preferBtn
      ? row.querySelector('.btn.focusable') || row.querySelector('.focusable')
      : row.querySelector('.settings-row-main') || row.querySelector('.focusable');
    if (!target) return;
    target.focus();
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function renderCategories(focusCatId, preferBtn) {
    const list = $('settings-list');
    const channels = $('settings-channels');
    if (channels) {
      channels.hidden = true;
      channels.innerHTML = '';
    }
    list.hidden = false;
    const cat = currentCatalog();
    if (!cat) {
      list.innerHTML = '<p class="muted">Catalog not loaded yet.</p>';
      return;
    }
    const rows = (cat.categories || []).filter(function (c) {
      return matchesFilter(c.name);
    });
    if (!rows.length) {
      list.innerHTML = '<p class="muted">No categories match.</p>';
      return;
    }
    list.innerHTML = rows
      .map(function (c) {
        const status = categoryStatus(section, c.id);
        const count = ((cat.byCategory && cat.byCategory[c.id]) || []).length;
        return (
          '<div class="settings-row" data-cat-id="' +
          escapeHtml(c.id) +
          '">' +
          '<button type="button" class="settings-row-main focusable" data-action="toggle" data-cat-id="' +
          escapeHtml(c.id) +
          '">' +
          '<span class="settings-row-title">' +
          escapeHtml(c.name) +
          '</span>' +
          '<span class="settings-row-meta">' +
          count +
          ' titles · ' +
          escapeHtml(status.label) +
          '</span></button>' +
          '<button type="button" class="btn ghost tiny focusable" data-action="toggle" data-cat-id="' +
          escapeHtml(c.id) +
          '">' +
          (status.hidden ? 'Show' : 'Hide') +
          '</button></div>'
        );
      })
      .join('');
    wireListClicks(list);
    restoreListFocus(focusCatId, preferBtn);
  }

  function renderFilterKinds() {
    const list = $('settings-list');
    const channels = $('settings-channels');
    if (channels) {
      channels.hidden = true;
      channels.innerHTML = '';
    }
    list.hidden = false;
    list.innerHTML = FILTER_KIND_ROWS.map(function (row) {
      const cat = catalogs[row.section];
      const count = cat && cat.categories ? cat.categories.length : 0;
      return (
        '<div class="settings-row settings-hub-row">' +
        '<button type="button" class="settings-row-main focusable" data-action="open-section" data-section="' +
        escapeHtml(row.section) +
        '">' +
        '<span class="settings-row-title">' +
        escapeHtml(row.title) +
        '</span>' +
        '<span class="settings-row-meta">' +
        escapeHtml(row.meta) +
        (count ? ' · ' + count + ' categories' : '') +
        '</span></button>' +
        '<span class="settings-row-chevron" aria-hidden="true">›</span></div>'
      );
    }).join('');
    wireListClicks(list);
  }

  function renderHiddenTitles() {
    const list = $('settings-list');
    const channels = $('settings-channels');
    if (channels) {
      channels.hidden = true;
      channels.innerHTML = '';
    }
    list.hidden = false;
    const keys = CinemaLibrary.hiddenItems(scope);
    const rows = [];
    keys.forEach(function (key) {
      const raw = String(key);
      const idx = raw.indexOf(':');
      if (idx < 0) return;
      const kind = raw.slice(0, idx);
      const id = raw.slice(idx + 1);
      const cat = catalogs[kind];
      const item = cat && cat.byId && cat.byId[id];
      const name = item ? item.name : key;
      if (!matchesFilter(name)) return;
      rows.push({ key: key, kind: kind, name: name });
    });
    if (!rows.length) {
      list.innerHTML =
        '<p class="muted">No hidden titles for ' +
        (scope === 'global' ? 'all profiles' : 'this profile') +
        '. Hide a title from Home with the Hide button.</p>';
      return;
    }
    list.innerHTML = rows
      .map(function (r) {
        return (
          '<div class="settings-row">' +
          '<div class="settings-row-main">' +
          '<span class="settings-row-title">' +
          escapeHtml(r.name) +
          '</span>' +
          '<span class="settings-row-meta">' +
          escapeHtml(r.kind) +
          ' · ' +
          (scope === 'global' ? 'all profiles' : 'this profile') +
          '</span></div>' +
          '<button type="button" class="btn ghost tiny focusable" data-action="restore" data-key="' +
          escapeHtml(r.key) +
          '">Show</button></div>'
        );
      })
      .join('');
    wireListClicks(list);
  }

  let appearanceSaveError = '';
  let appearanceSavedNote = '';

  function themeApi() {
    return window.CinemaTheme || null;
  }

  function renderAppearance() {
    const list = $('settings-list');
    const channels = $('settings-channels');
    if (channels) {
      channels.hidden = true;
      channels.innerHTML = '';
    }
    if (!list) return;
    list.hidden = false;
    const api = themeApi();
    if (api) api.beginAppearance();
    const saved = api ? api.savedThemeId() : 'midnight-glacier';
    const selected = api && api.previewId() ? api.previewId() : saved;
    const themes = (api && api.THEMES) || [];
    const dirty = selected !== saved;
    list.innerHTML =
      '<div class="theme-grid" role="listbox" aria-label="Themes">' +
      themes
        .map(function (theme) {
          const isCurrent = theme.id === saved;
          const isSelected = theme.id === selected;
          const flags = [];
          if (isCurrent) flags.push('Current');
          if (isSelected && dirty) flags.push('Selected');
          return (
            '<button type="button" class="theme-card focusable' +
            (isCurrent ? ' is-current' : '') +
            (isSelected ? ' is-selected' : '') +
            '" role="option" data-theme-id="' +
            escapeHtml(theme.id) +
            '" aria-selected="' +
            (isSelected ? 'true' : 'false') +
            '">' +
            '<span class="theme-preview" aria-hidden="true" style="background:' +
            theme.background +
            '">' +
            '<span class="theme-preview-nav" style="background:' +
            theme.glass +
            ';opacity:.55"></span>' +
            '<span class="theme-preview-panel" style="background:' +
            theme.glass +
            ';opacity:.4"></span>' +
            '<span class="theme-preview-play" style="background:' +
            theme.accent +
            '"></span>' +
            '</span>' +
            '<span class="theme-card-name">' +
            escapeHtml(theme.name) +
            '</span>' +
            '<span class="theme-card-desc">' +
            escapeHtml(theme.description) +
            '</span>' +
            '<span class="theme-card-flag">' +
            escapeHtml(flags.join(' · ') || '') +
            '</span>' +
            '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<div class="theme-actions">' +
      '<button type="button" id="theme-save" class="btn play focusable"' +
      (dirty ? '' : ' disabled') +
      '>Save theme</button>' +
      (appearanceSaveError
        ? '<button type="button" id="theme-retry" class="btn ghost focusable">Retry</button>' +
          '<button type="button" id="theme-cancel" class="btn ghost focusable">Cancel</button>'
        : '') +
      '</div>' +
      '<p id="theme-status" class="theme-status' +
      (appearanceSaveError ? ' is-error' : appearanceSavedNote ? ' is-ok' : '') +
      '">' +
      escapeHtml(appearanceSaveError || appearanceSavedNote) +
      '</p>';

    list.querySelectorAll('.theme-card').forEach(function (btn) {
      btn.addEventListener('click', function () {
        appearanceSaveError = '';
        appearanceSavedNote = '';
        if (api) api.preview(btn.getAttribute('data-theme-id'));
        renderAppearance();
        const again = list.querySelector('.theme-card[data-theme-id="' + btn.getAttribute('data-theme-id') + '"]');
        if (again) again.focus();
      });
    });
    const saveBtn = $('theme-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        saveAppearance();
      });
    }
    const retryBtn = $('theme-retry');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        saveAppearance();
      });
    }
    const cancelBtn = $('theme-cancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        appearanceSaveError = '';
        appearanceSavedNote = '';
        if (api) api.cancelPreview();
        renderAppearance();
      });
    }
  }

  function saveAppearance() {
    const api = themeApi();
    if (!api) return;
    try {
      api.saveSelected();
      appearanceSaveError = '';
      appearanceSavedNote = 'Theme saved';
    } catch (err) {
      appearanceSavedNote = '';
      appearanceSaveError = (err && err.message) || 'Could not save theme.';
    }
    renderAppearance();
    const saveBtn = $('theme-save');
    if (saveBtn && !saveBtn.disabled) saveBtn.focus();
    else {
      const retry = $('theme-retry');
      if (retry) retry.focus();
    }
  }

  function renderHub() {
    const hub = $('settings-hub');
    if (!hub) return;
    let rows = [
      {
        section: 'playlists',
        title: 'Playlists',
        meta: 'Add sources and turn channels on or off',
      },
      {
        section: 'filters',
        title: 'Content filters',
        meta: 'Movies, series, and live categories',
      },
      {
        section: 'hidden',
        title: 'Hidden titles',
        meta: 'Restore titles you hid from Home',
      },
      {
        section: 'appearance',
        title: 'Appearance',
        meta: 'Glass theme for this profile',
      },
    ];
    if (playlistsOnly) {
      rows = rows.filter(function (row) {
        return row.section === 'playlists';
      });
    }
    hub.innerHTML = rows
      .map(function (row) {
        return (
          '<button type="button" class="settings-hub-item focusable" data-action="open-section" data-section="' +
          escapeHtml(row.section) +
          '">' +
          '<span class="settings-hub-item-copy">' +
          '<span class="settings-hub-item-title">' +
          escapeHtml(row.title) +
          '</span>' +
          '<span class="settings-hub-item-meta">' +
          escapeHtml(row.meta) +
          '</span></span>' +
          '<span class="settings-hub-item-chevron" aria-hidden="true">›</span></button>'
        );
      })
      .join('');
    hub.querySelectorAll('[data-action="open-section"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDetail(btn.getAttribute('data-section'));
      });
    });
  }

  function maybeRefreshPlaylistsMeta() {
    if (section !== 'playlists' || !window.CinemaPlaylists) return;
    CinemaPlaylists.list().forEach(function (p) {
      if (p.fetchedAt && !p.error) return;
      CinemaPlaylists.refreshPlaylist(p.id)
        .then(function () {
          if (section === 'playlists' && view === 'detail') refreshPlaylists(p.id);
        })
        .catch(function () {
          if (section === 'playlists' && view === 'detail') refreshPlaylists(p.id);
        });
    });
  }

  function openDetail(nextSection, opts) {
    const normalized = normalizeSection(nextSection) || 'playlists';
    view = 'detail';
    section = normalized;
    filterText = '';
    const filter = $('settings-filter');
    if (filter) filter.value = '';
    render(opts);
    maybeRefreshPlaylistsMeta();
  }

  function render(opts) {
    if (section !== 'appearance' && window.CinemaTheme) {
      CinemaTheme.cancelPreview();
    }
    setChrome();
    if (isTouchLayout() && view === 'hub' && !isTabletTouch()) {
      renderHub();
      const first = document.querySelector('#settings-hub .focusable');
      if (first) first.focus();
      return;
    }
    if (section === 'playlists') {
      renderPlaylists(opts && opts.focusPlaylistId, opts && opts.preferBtn);
      return;
    }
    if (section === 'filters') {
      renderFilterKinds();
      return;
    }
    if (section === 'hidden') {
      renderHiddenTitles();
      return;
    }
    if (section === 'appearance') {
      renderAppearance();
      return;
    }
    renderCategories(opts && opts.focusCatId, opts && opts.preferBtn);
  }

  function refreshPlaylists(focusId) {
    if (section !== 'playlists' || view === 'hub') return;
    render({ focusPlaylistId: focusId });
  }

  function notifyChanged() {
    if (typeof onChanged === 'function') onChanged();
  }

  function notifyPlaylistsChanged() {
    if (typeof onPlaylistsChanged === 'function') {
      return Promise.resolve(onPlaylistsChanged());
    }
    return Promise.resolve();
  }

  function wireListClicks(root) {
    root.querySelectorAll('[data-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const action = btn.getAttribute('data-action');
        if (action === 'open-section') {
          openDetail(btn.getAttribute('data-section'));
          return;
        }
        if (action === 'toggle') {
          const id = btn.getAttribute('data-cat-id');
          const preferBtn = btn.classList.contains('btn');
          const hidden = CinemaLibrary.isCategoryHiddenInScope(section, id, scope);
          CinemaLibrary.setCategoryHidden(section, id, !hidden, scope);
          notifyChanged();
          render({ focusCatId: id, preferBtn: preferBtn });
          return;
        }
        if (action === 'restore') {
          const key = btn.getAttribute('data-key');
          CinemaLibrary.setItemHidden(key, false, scope);
          notifyChanged();
          render();
          return;
        }
        if (action === 'playlist-toggle') {
          const id = btn.getAttribute('data-playlist-id');
          const pl = CinemaPlaylists.getById(id);
          if (!pl || playlistBusyId) return;
          const nextEnabled = !pl.enabled;
          CinemaPlaylists.setEnabled(id, nextEnabled);
          playlistBusyId = id;
          render({ focusPlaylistId: id });
          const work = nextEnabled
            ? CinemaPlaylists.refreshPlaylist(id).catch(function (err) {
                console.warn('Playlist refresh failed', err);
              })
            : Promise.resolve();
          Promise.resolve(work)
            .then(function () {
              return notifyPlaylistsChanged();
            })
            .then(
              function () {
                playlistBusyId = null;
                render({ focusPlaylistId: id });
              },
              function () {
                playlistBusyId = null;
                render({ focusPlaylistId: id });
              }
            );
          return;
        }
        if (action === 'playlist-edit') {
          const id = btn.getAttribute('data-playlist-id');
          const pl = CinemaPlaylists.getById(id);
          if (!pl || typeof openPlaylistModal !== 'function') return;
          const openEdit = function (hasPassword) {
            openPlaylistModal({
              mode: 'playlist-edit',
              playlistId: pl.id,
              name: pl.name,
              url: pl.url,
              username: pl.username || '',
              hasPassword: !!hasPassword,
              onClose: function () {
                refreshPlaylists(pl.id);
              },
            });
          };
          if (CinemaPlaylists.hasPlaylistPassword) {
            CinemaPlaylists.hasPlaylistPassword(pl.id).then(openEdit).catch(function () {
              openEdit(!!pl.password || !!pl.username);
            });
          } else {
            openEdit(!!pl.password);
          }
        }
      });
    });
  }

  function back() {
    if (section === 'appearance' && window.CinemaTheme) {
      CinemaTheme.cancelPreview();
      appearanceSaveError = '';
      appearanceSavedNote = '';
    }
    if (!isTouchLayout()) {
      if (onClose) onClose();
      return true;
    }
    if (view === 'hub') {
      if (onClose) onClose();
      return true;
    }
    // Login → Manage playlists opens detail directly; Back should leave settings.
    if (playlistsOnly && section === 'playlists') {
      if (onClose) onClose();
      return true;
    }
    if (CATEGORY_SECTIONS.indexOf(section) >= 0) {
      section = 'filters';
      filterText = '';
      const filter = $('settings-filter');
      if (filter) filter.value = '';
      render();
      return true;
    }
    if (HUB_SECTIONS.indexOf(section) >= 0 || CATEGORY_SECTIONS.indexOf(section) >= 0) {
      view = 'hub';
      section = 'playlists';
      reasonSubtitle = '';
      filterText = '';
      const filter = $('settings-filter');
      if (filter) filter.value = '';
      render();
      return true;
    }
    view = 'hub';
    render();
    return true;
  }

  function setSection(nextSection, opts) {
    const normalized = normalizeSection(nextSection);
    if (!normalized) return;
    if (isTouchLayout()) {
      openDetail(normalized, opts);
      return;
    }
    view = 'detail';
    section = normalized;
    filterText = '';
    const filter = $('settings-filter');
    if (filter) filter.value = '';
    render(opts);
    maybeRefreshPlaylistsMeta();
  }

  function wire() {
    if (wired) return;
    wired = true;
    document.querySelectorAll('.settings-scope-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        scope = btn.getAttribute('data-scope') === 'global' ? 'global' : 'profile';
        render();
      });
    });
    document.querySelectorAll('.settings-nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const next = btn.getAttribute('data-section') || 'vod';
        view = 'detail';
        section = next;
        filterText = '';
        $('settings-filter').value = '';
        render();
        maybeRefreshPlaylistsMeta();
      });
    });
    const backBtn = $('settings-back');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        back();
      });
    }
    $('settings-close').addEventListener('click', function () {
      if (window.CinemaTheme) CinemaTheme.cancelPreview();
      if (onClose) onClose();
    });
    $('settings-show-all').addEventListener('click', function () {
      const cat = currentCatalog();
      if (!cat) return;
      CinemaLibrary.setAllCategoriesHidden(section, cat.categories, false, scope);
      notifyChanged();
      render();
    });
    $('settings-hide-all').addEventListener('click', function () {
      const cat = currentCatalog();
      if (!cat) return;
      CinemaLibrary.setAllCategoriesHidden(section, cat.categories, true, scope);
      notifyChanged();
      render();
    });
    const addBtn = $('settings-add-playlist');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        if (typeof openPlaylistModal !== 'function') return;
        openPlaylistModal({
          mode: 'playlist-add',
          onClose: function () {
            refreshPlaylists();
          },
        });
      });
    }
    $('settings-filter').addEventListener('input', function (e) {
      filterText = String(e.target.value || '').trim().toLowerCase();
      render();
    });
  }

  function show(opts) {
    catalogs = (opts && opts.catalogs) || catalogs;
    onClose = opts && opts.onClose;
    onChanged = opts && opts.onChanged;
    onPlaylistsChanged = opts && opts.onPlaylistsChanged;
    openPlaylistModal = opts && opts.openPlaylistModal;
    reasonSubtitle = (opts && opts.reason) || '';
    playlistsOnly = !!(opts && opts.playlistsOnly);
    scope = 'profile';
    filterText = '';
    playlistBusyId = null;

    const requested = normalizeSection(opts && opts.section);
    const requestedView = opts && opts.view;

    if (isTouchLayout()) {
      if (isTabletTouch()) {
        // Tablet: master/detail rail — no hub stack.
        view = 'detail';
        section = requested || 'playlists';
      } else if (requestedView === 'detail' || requested) {
        view = 'detail';
        section = requested || 'playlists';
      } else {
        view = 'hub';
        section = 'playlists';
      }
      if (playlistsOnly) {
        view = 'detail';
        section = 'playlists';
      }
    } else {
      view = 'detail';
      section = playlistsOnly ? 'playlists' : requested || 'vod';
    }

    wire();
    const filter = $('settings-filter');
    if (filter) filter.value = '';
    render();

    if (view === 'hub') {
      const firstHub = document.querySelector('#settings-hub .focusable');
      if (firstHub) firstHub.focus();
      return;
    }
    if (section === 'playlists') {
      maybeRefreshPlaylistsMeta();
    }
    const activeScope = document.querySelector(
      '.settings-scope-btn.is-active:not([hidden]):not([aria-hidden="true"])'
    );
    if (activeScope && section !== 'playlists' && !isTouchLayout()) {
      activeScope.focus();
      return;
    }
    const activeNav = document.querySelector('#settings-nav .settings-nav-item.is-active');
    if (activeNav && !isTouchLayout()) {
      activeNav.focus();
      return;
    }
    const firstList = document.querySelector('#settings-list .focusable');
    if (firstList) firstList.focus();
    else if ($('settings-close')) $('settings-close').focus();
  }

  function visibleFocusables(selector) {
    return Array.prototype.slice.call(document.querySelectorAll(selector)).filter(function (el) {
      if (el.disabled || el.hidden) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      let node = el;
      while (node && node !== document.body) {
        if (node.hidden) return false;
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        node = node.parentElement;
      }
      return true;
    });
  }

  function settingsZone() {
    const active = document.activeElement;
    if (!active || !active.closest) return 'list';
    if (active.id === 'settings-close') return 'header';
    if (active.id === 'settings-back') return 'header';
    if (active.classList.contains('settings-scope-btn')) return 'scope';
    if (active.classList.contains('settings-nav-item')) return 'section';
    if (active.classList.contains('settings-hub-item')) return 'hub';
    if (active.closest('.settings-toolbar')) return 'toolbar';
    if (active.classList.contains('theme-card') || active.id === 'theme-save' || active.id === 'theme-retry' || active.id === 'theme-cancel') {
      return 'appearance';
    }
    return 'list';
  }

  function moveInList(items, action) {
    if (!items.length) return;
    let idx = items.indexOf(document.activeElement);
    if (idx < 0) idx = 0;
    if (action === 'LEFT' || action === 'UP') idx = (idx - 1 + items.length) % items.length;
    if (action === 'RIGHT' || action === 'DOWN') idx = (idx + 1) % items.length;
    items[idx].focus();
  }

  function focusEl(el) {
    if (el) el.focus();
  }

  function focusFirst(items) {
    if (items && items[0]) items[0].focus();
  }

  function focusLast(items) {
    if (items && items.length) items[items.length - 1].focus();
  }

  function handleKey(action) {
    if (action === 'BACK') {
      if (section === 'appearance' && window.CinemaTheme) {
        CinemaTheme.cancelPreview();
        appearanceSaveError = '';
        appearanceSavedNote = '';
      }
      if (isTouchLayout() && view === 'detail') {
        back();
        return true;
      }
      if (onClose) onClose();
      return true;
    }
    if (action === 'ENTER') {
      const active = document.activeElement;
      if (active && active.classList.contains('focusable')) {
        if (active.tagName === 'INPUT') return false;
        active.click();
        return true;
      }
    }

    if (action !== 'UP' && action !== 'DOWN' && action !== 'LEFT' && action !== 'RIGHT') {
      return false;
    }

    const zone = settingsZone();
    const hubItems = visibleFocusables('#settings-hub .focusable');
    if (zone === 'hub' || (view === 'hub' && isTouchLayout() && !isTabletTouch())) {
      moveInList(hubItems.length ? hubItems : visibleFocusables('#settings-hub .settings-hub-item'), action);
      return true;
    }

    const scopeItems = visibleFocusables('.settings-scope-btn');
    const sectionItems = visibleFocusables('.settings-nav-item');
    const toolbarItems = visibleFocusables('.settings-toolbar .focusable');
    const listItems = visibleFocusables('#settings-list .focusable');
    const doneBtn = $('settings-close');
    const backBtn = $('settings-back');

    if (zone === 'header') {
      if (action === 'DOWN' || action === 'LEFT') {
        focusFirst(scopeItems.length ? scopeItems : sectionItems.length ? sectionItems : listItems);
        return true;
      }
      if (action === 'RIGHT' && document.activeElement === backBtn) {
        focusEl(doneBtn);
        return true;
      }
      if (action === 'LEFT' && document.activeElement === doneBtn && backBtn && !backBtn.hidden) {
        focusEl(backBtn);
        return true;
      }
      return true;
    }

    if (zone === 'scope') {
      if (action === 'LEFT' || action === 'RIGHT') {
        moveInList(scopeItems, action);
        return true;
      }
      if (action === 'DOWN') {
        focusFirst(sectionItems.length ? sectionItems : listItems);
        return true;
      }
      if (action === 'UP') {
        focusEl(doneBtn);
        return true;
      }
    }

    if (zone === 'section') {
      if (action === 'UP') {
        const idx = sectionItems.indexOf(document.activeElement);
        if (idx <= 0) {
          if (scopeItems.length) {
            const activeScope =
              scopeItems.filter(function (el) {
                return el.classList.contains('is-active');
              })[0] || scopeItems[0];
            focusEl(activeScope);
          } else {
            focusEl(doneBtn);
          }
          return true;
        }
        moveInList(sectionItems, 'UP');
        return true;
      }
      if (action === 'DOWN') {
        moveInList(sectionItems, 'DOWN');
        return true;
      }
      if (action === 'RIGHT') {
        if (toolbarItems.length) focusFirst(toolbarItems);
        else focusFirst(listItems);
        return true;
      }
      if (action === 'LEFT') return true;
    }

    if (zone === 'toolbar') {
      if (action === 'LEFT') {
        const idx = toolbarItems.indexOf(document.activeElement);
        if (idx <= 0) {
          if (scopeItems.length) focusLast(scopeItems);
          else {
            const activeSection =
              sectionItems.filter(function (el) {
                return el.classList.contains('is-active');
              })[0] || sectionItems[0];
            focusEl(activeSection);
          }
          return true;
        }
        moveInList(toolbarItems, 'LEFT');
        return true;
      }
      if (action === 'RIGHT') {
        moveInList(toolbarItems, 'RIGHT');
        return true;
      }
      if (action === 'UP') {
        focusEl(doneBtn);
        return true;
      }
      if (action === 'DOWN') {
        focusFirst(listItems);
        return true;
      }
    }

    if (zone === 'appearance') {
      const cards = visibleFocusables('.theme-card');
      const actions = visibleFocusables('.theme-actions .focusable');
      const active = document.activeElement;
      const idx = cards.indexOf(active);
      if (idx >= 0) {
        if (action === 'RIGHT' && idx % 2 === 0 && cards[idx + 1]) {
          cards[idx + 1].focus();
          return true;
        }
        if (action === 'LEFT') {
          if (idx % 2 === 1 && cards[idx - 1]) cards[idx - 1].focus();
          else {
            const activeSection =
              sectionItems.filter(function (el) {
                return el.classList.contains('is-active');
              })[0] || sectionItems[0];
            if (activeSection) activeSection.focus();
          }
          return true;
        }
        if (action === 'DOWN') {
          if (cards[idx + 2]) cards[idx + 2].focus();
          else if (actions[0]) actions[0].focus();
          return true;
        }
        if (action === 'UP') {
          if (cards[idx - 2]) cards[idx - 2].focus();
          else focusEl(doneBtn);
          return true;
        }
      }
      if (actions.indexOf(active) >= 0) {
        if (action === 'LEFT' || action === 'RIGHT') {
          moveInList(actions, action);
          return true;
        }
        if (action === 'UP' && cards.length) {
          cards[cards.length - 1].focus();
          return true;
        }
        if (action === 'DOWN') return true;
      }
      if (cards[0]) cards[0].focus();
      return true;
    }

    if (zone === 'list') {
      if (action === 'LEFT') {
        const activeSection =
          sectionItems.filter(function (el) {
            return el.classList.contains('is-active');
          })[0] || sectionItems[0];
        if (activeSection) focusEl(activeSection);
        else if (backBtn && !backBtn.hidden) focusEl(backBtn);
        return true;
      }
      if (action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
        moveInList(listItems, action === 'RIGHT' ? 'DOWN' : action);
        return true;
      }
    }

    focusFirst(listItems.length ? listItems : sectionItems);
    return true;
  }

  global.CinemaSettings = {
    show: show,
    setSection: setSection,
    back: back,
    handleKey: handleKey,
    refreshPlaylists: refreshPlaylists,
  };
})(typeof window !== 'undefined' ? window : globalThis);

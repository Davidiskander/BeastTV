(function (global) {
  let catalogs = { vod: null, series: null, live: null };
  let section = 'vod';
  let scope = 'profile';
  let filterText = '';
  let onClose = null;
  let onChanged = null;
  let onPlaylistsChanged = null;
  let openPlaylistModal = null;
  let playlistBusyId = null;
  let wired = false;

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

  function currentCatalog() {
    if (section === 'hidden') return null;
    return catalogs[section] || null;
  }

  function profileName() {
    const p = CinemaProfiles.getActive();
    return p ? p.name : 'this profile';
  }

  function setNavActive() {
    document.querySelectorAll('.settings-nav-item').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-section') === section);
    });
    document.querySelectorAll('.settings-scope-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-scope') === scope);
    });
    const scopeWrap = document.querySelector('.settings-scope');
    if (scopeWrap) scopeWrap.hidden = section === 'playlists';
    const subtitle = $('settings-subtitle');
    if (subtitle) {
      if (section === 'playlists') {
        subtitle.textContent = 'Turn playlists on to add their channels to Live.';
      } else {
        subtitle.textContent =
          scope === 'global'
            ? 'Show or hide categories and channels for every profile'
            : 'Show or hide categories and channels for ' + profileName();
      }
    }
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
        return (
          '<div class="settings-row' +
          (p.enabled ? ' is-enabled' : '') +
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

  function itemStatus(item) {
    const inScope = CinemaLibrary.isItemHiddenInScope(item, scope);
    const elsewhere =
      scope === 'global'
        ? CinemaLibrary.isItemHiddenInScope(item, 'profile')
        : CinemaLibrary.isItemHiddenInScope(item, 'global');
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

  function render(opts) {
    setNavActive();
    const isPlaylists = section === 'playlists';
    const isHidden = section === 'hidden';
    $('settings-show-all').hidden = isHidden || isPlaylists;
    $('settings-hide-all').hidden = isHidden || isPlaylists;
    const addBtn = $('settings-add-playlist');
    if (addBtn) addBtn.hidden = !isPlaylists;
    const filter = $('settings-filter');
    if (filter) {
      filter.placeholder = isPlaylists ? 'Filter playlists…' : 'Filter…';
    }
    if (isPlaylists) {
      renderPlaylists(opts && opts.focusPlaylistId, opts && opts.preferBtn);
      return;
    }
    if (isHidden) {
      renderHiddenTitles();
      return;
    }
    renderCategories(opts && opts.focusCatId, opts && opts.preferBtn);
  }

  function refreshPlaylists(focusId) {
    if (section !== 'playlists') return;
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
          openPlaylistModal({
            mode: 'playlist-edit',
            playlistId: pl.id,
            name: pl.name,
            url: pl.url,
            onClose: function () {
              refreshPlaylists(pl.id);
            },
          });
        }
      });
    });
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
        section = btn.getAttribute('data-section') || 'vod';
        filterText = '';
        $('settings-filter').value = '';
        render();
        if (section === 'playlists' && window.CinemaPlaylists) {
          CinemaPlaylists.list().forEach(function (p) {
            if (p.fetchedAt && !p.error) return;
            CinemaPlaylists.refreshPlaylist(p.id)
              .then(function () {
                if (section === 'playlists') refreshPlaylists(p.id);
              })
              .catch(function () {
                if (section === 'playlists') refreshPlaylists(p.id);
              });
          });
        }
      });
    });
    $('settings-close').addEventListener('click', function () {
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
    section = 'vod';
    scope = 'profile';
    filterText = '';
    playlistBusyId = null;
    wire();
    $('settings-filter').value = '';
    render();
    const activeScope = document.querySelector('.settings-scope-btn.is-active');
    if (activeScope && section !== 'playlists') activeScope.focus();
    else {
      const activeNav = document.querySelector('#settings-nav .settings-nav-item.is-active');
      if (activeNav) activeNav.focus();
    }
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
    if (active.classList.contains('settings-scope-btn')) return 'scope';
    if (active.classList.contains('settings-nav-item')) return 'section';
    if (active.closest('.settings-toolbar')) return 'toolbar';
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
    const scopeItems = visibleFocusables('.settings-scope-btn');
    const sectionItems = visibleFocusables('.settings-nav-item');
    const toolbarItems = visibleFocusables('.settings-toolbar .focusable');
    const listItems = visibleFocusables('#settings-list .focusable');
    const doneBtn = $('settings-close');

    if (zone === 'header') {
      if (action === 'DOWN' || action === 'LEFT') {
        focusFirst(scopeItems.length ? scopeItems : sectionItems);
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
        focusFirst(sectionItems);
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

    if (zone === 'list') {
      if (action === 'LEFT') {
        const activeSection =
          sectionItems.filter(function (el) {
            return el.classList.contains('is-active');
          })[0] || sectionItems[0];
        focusEl(activeSection);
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
    handleKey: handleKey,
    refreshPlaylists: refreshPlaylists,
  };
})(typeof window !== 'undefined' ? window : globalThis);

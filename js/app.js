(function () {
  const screens = {
    login: document.getElementById('screen-login'),
    profiles: document.getElementById('screen-profiles'),
    home: document.getElementById('screen-home'),
    shelf: document.getElementById('screen-shelf'),
    settings: document.getElementById('screen-settings'),
    episodes: document.getElementById('screen-episodes'),
    title: document.getElementById('screen-title'),
    player: document.getElementById('screen-player'),
  };

  let household = null;
  let modalMode = null;
  let modalProfileId = null;
  let modalPlaylistId = null;
  let modalAfterClose = null;
  let managingProfiles = false;
  let currentScreen = 'login';
  let episodeState = null;
  let titleStream = null;
  let titleDetail = null;
  let episodesReturnTitle = null;
  let busyDepth = 0;
  let busyTimer = null;
  let playlistLoginFlow = false;
  let settingsFromLogin = false;
  const BUSY_DELAY_MS = 500;

  const scrollMemory = {};

  function isTouchLayout() {
    if (window.CinemaPlatform && typeof CinemaPlatform.layout === 'function') {
      return CinemaPlatform.layout() === 'touch';
    }
    return document.documentElement.getAttribute('data-layout') === 'touch';
  }

  function showScreen(name) {
    const changed = name !== currentScreen;
    if (changed && isTouchLayout()) scrollMemory[currentScreen] = window.scrollY;
    currentScreen = name;
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle('active', key === name);
    });
    if (!changed || !isTouchLayout()) return;
    const y = name === 'home' || name === 'shelf' ? scrollMemory[name] || 0 : 0;
    window.scrollTo(0, y);
    // Run again after callers repaint and move focus.
    setTimeout(function () {
      if (currentScreen === name) window.scrollTo(0, y);
    }, 0);
  }

  function splashIsVisible() {
    const splash = document.getElementById('screen-splash');
    return !!(
      splash &&
      splash.classList.contains('active') &&
      !splash.hasAttribute('hidden')
    );
  }

  function setBusyVisible(on, message) {
    const el = document.getElementById('app-busy');
    if (!el) return;
    if (!on) {
      el.hidden = true;
      return;
    }
    const msg = document.getElementById('app-busy-msg');
    if (msg) msg.textContent = message || 'Loading…';
    // Touch splash already has a spinner — avoid stacking two indicators.
    if (isTouchLayout() && splashIsVisible()) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
  }

  function beginBusy(message, immediate) {
    busyDepth += 1;
    if (busyDepth > 1) {
      if (message) {
        const msg = document.getElementById('app-busy-msg');
        if (msg) msg.textContent = message;
      }
      return;
    }
    if (immediate) {
      if (busyTimer) {
        clearTimeout(busyTimer);
        busyTimer = null;
      }
      setBusyVisible(true, message);
      return;
    }
    busyTimer = setTimeout(function () {
      busyTimer = null;
      if (busyDepth > 0) setBusyVisible(true, message);
    }, BUSY_DELAY_MS);
  }

  function endBusy() {
    busyDepth = Math.max(0, busyDepth - 1);
    if (busyDepth > 0) return;
    if (busyTimer) {
      clearTimeout(busyTimer);
      busyTimer = null;
    }
    setBusyVisible(false);
  }

  function withBusy(work, message) {
    beginBusy(message);
    return Promise.resolve()
      .then(function () {
        return typeof work === 'function' ? work() : work;
      })
      .then(
        function (value) {
          endBusy();
          return value;
        },
        function (err) {
          endBusy();
          throw err;
        }
      );
  }

  window.CinemaBusy = {
    begin: beginBusy,
    end: endBusy,
    run: withBusy,
  };

  function fillLoginFromStorage() {
    const hh = CinemaXtream.loadHousehold();
    const serverEl = document.getElementById('login-server');
    const userEl = document.getElementById('login-user');
    const passEl = document.getElementById('login-pass');
    if (passEl) passEl.value = '';
    if (!hh) {
      const remembered = CinemaPairLogin && CinemaPairLogin.getRememberedServers
        ? CinemaPairLogin.getRememberedServers()
        : [];
      if (remembered.length && serverEl && !serverEl.value) serverEl.value = remembered[0];
      return;
    }
    if (serverEl) serverEl.value = hh.server || '';
    if (userEl) userEl.value = hh.username || '';
  }

  function preferHttpsLogin() {
    return !!(window.CinemaPlatform && CinemaPlatform.layout && CinemaPlatform.layout() === 'touch');
  }

  let cleartextGateResolver = null;

  function hideCleartextGate() {
    const el = document.getElementById('login-cleartext');
    if (el) el.hidden = true;
    const form = document.getElementById('login-form');
    if (form) form.classList.remove('is-cleartext-gate');
    cleartextGateResolver = null;
  }

  function resolveCleartextGate(ok) {
    const resolve = cleartextGateResolver;
    hideCleartextGate();
    if (typeof resolve === 'function') resolve(!!ok);
  }

  function askCleartextContinue(message) {
    return new Promise(function (resolve) {
      const el = document.getElementById('login-cleartext');
      const msg = document.getElementById('login-cleartext-msg');
      if (!el || !msg) {
        resolve(window.confirm(message));
        return;
      }
      if (cleartextGateResolver) resolveCleartextGate(false);
      msg.textContent = message;
      el.hidden = false;
      const form = document.getElementById('login-form');
      if (form) form.classList.add('is-cleartext-gate');
      cleartextGateResolver = resolve;
      setTimeout(function () {
        const cont = document.getElementById('login-cleartext-continue');
        if (cont) cont.focus();
        // Keep the warning and Cancel/Continue in view on short phones.
        try {
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (err) {
          /* ignore */
        }
      }, 0);
    });
  }

  function toHttpServerUrl(url) {
    return String(url || '').replace(/^https:\/\//i, 'http://');
  }

  function isSignInTransportError(err) {
    const msg = String((err && err.message) || err || '').toLowerCase();
    if (!msg) return true;
    if (
      /invalid username|inactive|expired|banned|unexpected response|are required|http \d|provider blocked|466/.test(
        msg
      )
    ) {
      return false;
    }
    if (err && err.name === 'TypeError') return true;
    // Include friendlyNetworkError() wording from xtream/playlists fetch wrappers.
    return /failed to fetch|networkerror|network request|load failed|could not reach the server|could not reach the playlist|ssl|tls|certificate|secure connection|err_connection|timed out|timeout|aborted|not allowed|blocked by cors|access-control/.test(
      msg
    );
  }

  /** HTTPS-first may get HTML/HTTP errors from an HTTP-only panel — still offer cleartext retry. */
  function shouldOfferHttpFallback(err) {
    if (isSignInTransportError(err)) return true;
    const msg = String((err && err.message) || err || '');
    if (/unexpected response from provider/i.test(msg)) return true;
    if (/^HTTP [1-5]\d\d$/i.test(msg.trim())) {
      if (/HTTP 466/i.test(msg)) return false;
      return true;
    }
    return false;
  }

  async function signInWith(server, user, pass) {
    setLoginError('');
    hideCleartextGate();

    const raw = String(server || '').trim();
    const explicitHttp = /^http:\/\//i.test(raw);
    const touchHttpsPref = preferHttpsLogin();
    let normalized = CinemaXtream.normalizeServer(raw, {
      preferHttps: touchHttpsPref && !explicitHttp,
    });

    if (touchHttpsPref && CinemaXtream.isCleartextServer(normalized)) {
      const ok = await askCleartextContinue(
        'This server uses HTTP. Credentials will be sent without encryption.'
      );
      if (!ok) {
        setLoginError('Sign-in cancelled. Prefer HTTPS, or tap Continue to allow HTTP.');
        return false;
      }
    }

    const btn = document.getElementById('login-submit');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    beginBusy('Signing in…');
    try {
      try {
        household = await CinemaXtream.authenticate(normalized, user, pass);
      } catch (err) {
        const canFallbackHttp =
          touchHttpsPref &&
          !explicitHttp &&
          !CinemaXtream.isCleartextServer(normalized) &&
          shouldOfferHttpFallback(err);
        if (!canFallbackHttp) throw err;

        endBusy();
        btn.disabled = false;
        btn.textContent = 'Continue';
        const ok = await askCleartextContinue(
          'Could not reach the server over HTTPS. Retry over HTTP? Credentials will be sent without encryption.'
        );
        if (!ok) {
          setLoginError(err.message || 'Could not sign in. Check server URL and credentials.');
          document.getElementById('login-submit').focus();
          return false;
        }
        normalized = toHttpServerUrl(normalized);
        btn.disabled = true;
        btn.textContent = 'Signing in…';
        beginBusy('Signing in…');
        household = await CinemaXtream.authenticate(normalized, user, pass);
      }
      if (window.CinemaPairLogin && CinemaPairLogin.rememberServer) {
        CinemaPairLogin.rememberServer(server);
      }
      if (window.CinemaPairLogin && CinemaPairLogin.stop) CinemaPairLogin.stop();
      CinemaProfiles.load();
      showProfiles();
      return true;
    } catch (err) {
      console.error(err && err.message ? err.message : 'sign-in failed');
      setLoginError(err.message || 'Could not sign in. Check server URL and credentials.');
      document.getElementById('login-submit').focus();
      return false;
    } finally {
      endBusy();
      btn.disabled = false;
      btn.textContent = 'Continue';
    }
  }

  window.CinemaApp = window.CinemaApp || {};
  window.CinemaApp.signInWith = signInWith;
  window.CinemaApp.setLoginError = setLoginError;

  function setLoginError(msg) {
    const el = document.getElementById('login-error');
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = msg;
  }

  function setPlaylistAuthFieldsVisible(visible) {
    const userLabel = document.getElementById('modal-user-label');
    const passLabel = document.getElementById('modal-pass-label');
    if (userLabel) userLabel.hidden = !visible;
    if (passLabel) passLabel.hidden = !visible;
  }

  function clearPlaylistAuthFields() {
    const userInput = document.getElementById('modal-user');
    const passInput = document.getElementById('modal-pass');
    if (userInput) userInput.value = '';
    if (passInput) {
      passInput.value = '';
      passInput.placeholder = '';
    }
  }

  function openModal(title, defaultValue, mode, profileId) {
    modalMode = mode || 'add';
    modalProfileId = profileId || null;
    modalPlaylistId = null;
    modalAfterClose = null;
    const modal = document.getElementById('modal');
    const deleteBtn = document.getElementById('modal-delete');
    const urlLabel = document.getElementById('modal-url-label');
    const urlInput = document.getElementById('modal-url');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-input').value = defaultValue || '';
    document.getElementById('modal-input').maxLength = 24;
    document.getElementById('modal-error').hidden = true;
    if (urlLabel) urlLabel.hidden = true;
    if (urlInput) urlInput.value = '';
    setPlaylistAuthFieldsVisible(false);
    clearPlaylistAuthFields();
    const canDelete =
      modalMode === 'rename' && CinemaProfiles.load().profiles.length > 1;
    deleteBtn.hidden = !canDelete;
    modal.hidden = false;
    setTimeout(function () {
      document.getElementById('modal-input').focus();
    }, 0);
  }

  function openPlaylistModal(opts) {
    const options = opts || {};
    modalMode = options.mode === 'playlist-edit' ? 'playlist-edit' : 'playlist-add';
    modalProfileId = null;
    modalPlaylistId = options.playlistId || null;
    modalAfterClose = typeof options.onClose === 'function' ? options.onClose : null;
    const modal = document.getElementById('modal');
    const deleteBtn = document.getElementById('modal-delete');
    const urlLabel = document.getElementById('modal-url-label');
    const urlInput = document.getElementById('modal-url');
    const userInput = document.getElementById('modal-user');
    const passInput = document.getElementById('modal-pass');
    document.getElementById('modal-title').textContent =
      modalMode === 'playlist-edit' ? 'Edit Playlist' : 'Add Playlist';
    document.getElementById('modal-input').value = options.name || '';
    document.getElementById('modal-input').maxLength = 40;
    document.getElementById('modal-error').hidden = true;
    if (urlLabel) urlLabel.hidden = false;
    if (urlInput) urlInput.value = options.url || '';
    setPlaylistAuthFieldsVisible(true);
    if (userInput) userInput.value = options.username || '';
    if (passInput) {
      passInput.value = '';
      passInput.placeholder =
        modalMode === 'playlist-edit' && options.hasPassword
          ? 'Leave blank to keep saved password'
          : '';
    }
    deleteBtn.hidden = modalMode !== 'playlist-edit';
    modal.hidden = false;
    setTimeout(function () {
      document.getElementById('modal-input').focus();
    }, 0);
  }

  function closeModal() {
    const after = modalAfterClose;
    const wasPlaylist = modalMode === 'playlist-add' || modalMode === 'playlist-edit';
    modalMode = null;
    modalProfileId = null;
    modalPlaylistId = null;
    modalAfterClose = null;
    document.getElementById('modal-delete').hidden = true;
    const urlLabel = document.getElementById('modal-url-label');
    if (urlLabel) urlLabel.hidden = true;
    setPlaylistAuthFieldsVisible(false);
    clearPlaylistAuthFields();
    document.getElementById('modal').hidden = true;
    if (typeof after === 'function') after();
    return wasPlaylist;
  }

  function focusAfterProfileModal() {
    if (managingProfiles) {
      const manageBtn = document.getElementById('profiles-manage');
      if (manageBtn) manageBtn.focus();
      else document.getElementById('profile-add').focus();
      return;
    }
    document.getElementById('profile-add').focus();
  }

  function openSearch() {
    if (window.CinemaSearch) CinemaSearch.open();
  }

  function closeSearch() {
    if (window.CinemaSearch) CinemaSearch.close();
  }

  function bindSearch() {
    if (!window.CinemaSearch) return;
    CinemaSearch.bind({
      getCatalogs: function () {
        return CinemaHome.getCatalogs ? CinemaHome.getCatalogs() : {};
      },
      onClose: function () {
        const btn = document.getElementById('search-btn');
        if (btn && currentScreen === 'home') btn.focus({ preventScroll: true });
      },
      onSelect: function (stream) {
        closeSearch();
        if (stream.kind === 'series') {
          openSeries(stream);
          return;
        }
        if (stream.kind === 'vod') {
          openTitle(stream);
          return;
        }
        showScreen('player');
        CinemaPlayer.play(household, stream, function () {
          showScreen('home');
          CinemaHome.afterWatch();
        });
      },
    });
  }

  function renderProfiles() {
    const doc = CinemaProfiles.load();
    const screen = document.getElementById('screen-profiles');
    const title = document.getElementById('profiles-title');
    const manageBtn = document.getElementById('profiles-manage');
    const manageLabel = document.getElementById('profiles-manage-label');
    const addBtn = document.getElementById('profile-add');
    const grid = document.getElementById('profile-grid');

    screen.classList.toggle('is-managing', managingProfiles);
    title.textContent = managingProfiles ? 'Manage Profiles' : "Who's watching?";
    manageLabel.textContent = managingProfiles ? 'Done' : 'Manage Profiles';
    addBtn.hidden = managingProfiles || doc.profiles.length >= 8;

    const tiles = doc.profiles
      .map(function (p) {
        return (
          '<button type="button" class="profile-tile focusable" data-profile-id="' +
          p.id +
          '">' +
          '<span class="avatar-wrap">' +
          '<span class="avatar" style="background:' +
          p.color +
          '">' +
          CinemaProfiles.initial(p.name) +
          '</span>' +
          '<span class="profile-edit-badge" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
          '<path d="M12 20h9"></path>' +
          '<path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path>' +
          '</svg>' +
          '</span>' +
          '</span>' +
          '<span class="profile-name">' +
          escapeHtml(p.name) +
          '</span></button>'
        );
      })
      .join('');

    grid.innerHTML = tiles;
    grid.appendChild(addBtn);

    grid.querySelectorAll('.profile-tile[data-profile-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const id = btn.getAttribute('data-profile-id');
        if (managingProfiles) {
          const profile = CinemaProfiles.load().profiles.find(function (p) {
            return p.id === id;
          });
          openModal('Rename Profile', profile ? profile.name : '', 'rename', id);
          return;
        }
        selectProfile(id);
      });
    });

    const first = grid.querySelector('.profile-tile[data-profile-id]');
    if (first) first.focus();
    else if (!addBtn.hidden) addBtn.focus();
    else manageBtn.focus();
  }

  function setManagingProfiles(on) {
    managingProfiles = !!on;
    renderProfiles();
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showProfiles() {
    CinemaHome.hide();
    CinemaPlayer.stop();
    CinemaProfiles.clearActive();
    if (window.CinemaTheme) CinemaTheme.bumpGeneration();
    managingProfiles = false;
    showScreen('profiles');
    renderProfiles();
  }

  function openSettings(opts) {
    settingsFromLogin = !!(opts && opts.fromLogin);
    if (settingsFromLogin) playlistLoginFlow = true;
    showScreen('settings');
    CinemaSettings.show({
      catalogs: CinemaHome.getCatalogs(),
      section: opts && opts.section,
      view: opts && opts.view,
      reason: opts && opts.reason,
      playlistsOnly: settingsFromLogin,
      onClose: function () {
        if (window.CinemaTheme) CinemaTheme.endAppearance(false);
        if (settingsFromLogin) {
          settingsFromLogin = false;
          playlistLoginFlow = false;
          if (window.CinemaPlaylists && CinemaPlaylists.hasEnabled && CinemaPlaylists.hasEnabled()) {
            enterAppAfterPlaylist();
            return;
          }
          showScreen('login');
          fillLoginFromStorage();
          const btn = document.getElementById('login-playlists');
          if (btn) btn.focus();
          else document.getElementById('login-server').focus();
          return;
        }
        showScreen('home');
        CinemaHome.refreshFromSettings();
        if (window.CinemaSearch) CinemaSearch.catalogsUpdated();
        if (CinemaHome.reloadLiveCatalog) {
          CinemaHome.reloadLiveCatalog({ force: false }).catch(function () {});
        }
      },
      onChanged: function () {
        /* live refresh when returning */
      },
      onPlaylistsChanged: function () {
        if (
          settingsFromLogin &&
          window.CinemaPlaylists &&
          CinemaPlaylists.hasEnabled &&
          CinemaPlaylists.hasEnabled()
        ) {
          settingsFromLogin = false;
          playlistLoginFlow = false;
          enterAppAfterPlaylist();
          return;
        }
        if (CinemaHome.reloadLiveCatalog) {
          return CinemaHome.reloadLiveCatalog({ force: true });
        }
      },
      openPlaylistModal: openPlaylistModal,
    });
  }

  function openShelfView(row) {
    showScreen('shelf');
    CinemaHome.openShelf(row, {
      onClose: function () {
        showScreen('home');
        CinemaHome.focusRows();
      },
    });
  }

  function plainText(value) {
    return String(value || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function meaningful(value) {
    const text = plainText(value);
    if (!text) return '';
    if (/^(n\/?a|null|undefined|none|0)$/i.test(text)) return '';
    return text;
  }

  function yearFrom(value) {
    const match = String(value || '').match(/\b(?:19|20)\d{2}\b/);
    return match ? match[0] : '';
  }

  function formatRuntime(detail) {
    if (!detail) return '';
    const raw = String(detail.duration || '');
    if (raw.indexOf(':') >= 0) {
      const parts = raw.split(':').map(function (n) {
        return parseInt(n, 10) || 0;
      });
      const h = parts.length >= 3 ? parts[0] : 0;
      const m = parts.length >= 3 ? parts[1] : parts[0];
      if (h && m) return h + 'h ' + m + 'm';
      if (h) return h + 'h';
      if (m) return m + 'm';
    }
    const secs = Number(detail.durationSecs) || 0;
    if (secs > 60) {
      const h = Math.floor(secs / 3600);
      const m = Math.round((secs % 3600) / 60);
      if (h && m) return h + 'h ' + m + 'm';
      if (h) return h + 'h';
      return m + 'm';
    }
    return '';
  }

  function setTitleStatus(msg) {
    const el = document.getElementById('title-status');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = msg;
  }

  const TITLE_PLUS_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>';
  const TITLE_CHECK_SVG =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5l4.2 4.2 8.8-9.2"/></svg>';

  function syncTitleFav(stream) {
    const on = CinemaLibrary.isFavorite(stream);
    const btn = document.getElementById('title-fav');
    btn.innerHTML = on ? TITLE_CHECK_SVG : TITLE_PLUS_SVG;
    btn.setAttribute('aria-label', on ? 'Remove from My List' : 'Add to My List');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function displayName(name) {
    return String(name || 'Title')
      .replace(/^#\d+\s+/i, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\((?:19|20)\d{2}\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  const WATCHED_AT = 0.95;

  function historyFor(stream) {
    const profile = CinemaProfiles.getActive();
    const list = (profile && profile.history) || [];
    const isSeries = stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId);
    const seriesId = String(stream.kind === 'series' ? stream.id : stream.seriesId);
    return (
      list.filter(function (h) {
        if (isSeries) return h.kind === 'episode' && String(h.seriesId) === seriesId;
        return (h.kind || 'vod') === (stream.kind || 'vod') && String(h.streamId) === String(stream.id);
      })[0] || null
    );
  }

  // The episode to continue with: last watched, or the one after it if finished.
  function resumeEpisode(stream) {
    if (!episodeState || !stream) return null;
    const entry = historyFor(stream);
    if (!entry) return null;
    const episodes = episodeState.info.episodes || [];
    for (let i = 0; i < episodes.length; i++) {
      if (String(episodes[i].id) !== String(entry.streamId)) continue;
      if (entry.progress >= WATCHED_AT) return episodes[i + 1] || null;
      return episodes[i];
    }
    return null;
  }

  function syncTitlePlay(stream) {
    let label = 'Play';
    const entry = historyFor(stream);
    if (stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId)) {
      const ep = resumeEpisode(stream);
      if (ep) label = 'Resume S' + ep.season + ':E' + ep.episode;
    } else if (entry && entry.progress > 0.02 && entry.progress < WATCHED_AT) {
      label = 'Resume';
    }
    document.getElementById('title-play-label').textContent = label;
    document.getElementById('title-remove').hidden = !entry;
  }

  function removeTitleFromContinue() {
    if (!titleStream) return;
    let entry = historyFor(titleStream);
    while (entry) {
      CinemaLibrary.removeFromContinue({ kind: entry.kind || 'vod', id: entry.streamId });
      const next = historyFor(titleStream);
      if (next && next.streamId === entry.streamId) break;
      entry = next;
    }
    delete titleStream.progress;
    syncTitlePlay(titleStream);
    document.getElementById('title-play').focus({ preventScroll: true });
  }

  function paintTitle(stream, detail) {
    titleDetail = detail;
    const eyebrow =
      stream.kind === 'series' ? 'Series' : stream.kind === 'episode' ? 'Episode' : 'Movie';
    document.getElementById('title-eyebrow').textContent = eyebrow;
    document.getElementById('title-name').textContent = displayName(
      (detail && detail.name) || stream.name
    );
    const backdrop =
      (detail && (detail.backdrop || detail.poster)) || stream.backdrop || stream.poster || stream.logo || '';
    if (window.CinemaArtFit) {
      CinemaArtFit.setArt({
        img: document.getElementById('title-backdrop'),
        fill: document.getElementById('title-backdrop-fill'),
        host: document.getElementById('screen-title'),
        url: backdrop,
      });
    } else {
      const bg = document.getElementById('title-backdrop');
      if (backdrop) {
        bg.hidden = false;
        bg.src = backdrop;
      } else {
        bg.hidden = true;
        bg.src =
          'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      }
    }

    const meta = [];
    const year = yearFrom(detail && detail.released);
    const runtime = formatRuntime(detail);
    if (year) meta.push('<span>' + escapeHtml(year) + '</span>');
    if (runtime) meta.push('<span>' + escapeHtml(runtime) + '</span>');
    const ratingRaw = (detail && detail.rating) || stream.rating;
    const ratingNum = Number(ratingRaw);
    if (Number.isFinite(ratingNum) && ratingNum > 0) {
      meta.push('<span>' + (Math.round(ratingNum * 10) / 10).toFixed(1) + ' ★</span>');
    } else if (ratingRaw && !Number.isFinite(ratingNum)) {
      meta.push('<span>' + escapeHtml(String(ratingRaw)) + '</span>');
    }
    if (detail && meaningful(detail.mpaa)) {
      meta.push('<span class="title-badge">' + escapeHtml(meaningful(detail.mpaa)) + '</span>');
    }
    const isSeriesMeta =
      stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId);
    if (!isSeriesMeta) {
      const genre = meaningful(detail && detail.genre) || meaningful(stream.categoryName);
      if (genre) meta.push('<span>' + escapeHtml(genre) + '</span>');
    }
    if (detail && detail.seasonsLabel) {
      meta.push('<span>' + escapeHtml(detail.seasonsLabel) + '</span>');
    }
    document.getElementById('title-meta').innerHTML = meta.join('');

    const plot = meaningful((detail && detail.plot) || stream.plot);
    document.getElementById('title-plot').textContent =
      plot || (stream.kind === 'series' ? 'TV series' : 'On demand');
    syncTitlePlay(stream);
    syncTitleFav(stream);

    const facts = [];
    if (detail && meaningful(detail.cast)) {
      facts.push(
        '<div><dt>Cast</dt><dd>' + escapeHtml(meaningful(detail.cast)) + '</dd></div>'
      );
    }
    const factGenre = meaningful(detail && detail.genre) || meaningful(stream.categoryName);
    if (factGenre) {
      facts.push('<div><dt>Genres</dt><dd>' + escapeHtml(factGenre) + '</dd></div>');
    }
    if (detail && meaningful(detail.director)) {
      facts.push(
        '<div><dt>Director</dt><dd>' + escapeHtml(meaningful(detail.director)) + '</dd></div>'
      );
    }
    if (detail && meaningful(detail.country)) {
      facts.push(
        '<div><dt>Country</dt><dd>' + escapeHtml(meaningful(detail.country)) + '</dd></div>'
      );
    }
    document.getElementById('title-facts').innerHTML = facts.join('');

    const panel = document.getElementById('title-episodes-panel');
    const screen = document.getElementById('screen-title');
    const isSeries = stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId);
    if (panel) panel.hidden = !isSeries;
    if (screen) screen.classList.toggle('has-episodes', !!isSeries);
    const showLabel = document.getElementById('title-episodes-show');
    if (showLabel) {
      showLabel.textContent = isSeries
        ? displayName((detail && detail.name) || stream.name || '')
        : '';
    }
  }

  function seriesDetail(stream, info) {
    const seasonKeys = info && info.seasons ? Object.keys(info.seasons) : [];
    const episodes = (info && info.episodes) || [];
    let seasonsLabel = '';
    if (seasonKeys.length) {
      seasonsLabel =
        seasonKeys.length + (seasonKeys.length === 1 ? ' season' : ' seasons');
      if (episodes.length) {
        seasonsLabel +=
          ' · ' + episodes.length + (episodes.length === 1 ? ' episode' : ' episodes');
      }
    }
    return {
      name: (info && info.name) || stream.showName || stream.name,
      plot: (info && info.plot) || stream.plot || '',
      poster: (info && info.cover) || stream.poster || '',
      backdrop: (info && (info.backdrop || info.cover)) || stream.poster || '',
      genre: (info && info.genre) || stream.categoryName || stream.genre || '',
      rating: (info && info.rating) || stream.rating || '',
      released: (info && info.released) || '',
      cast: (info && info.cast) || '',
      director: (info && info.director) || '',
      country: (info && info.country) || '',
      seasonsLabel: seasonsLabel,
    };
  }

  async function openTitle(stream) {
    if (!stream || stream.kind === 'live') return;
    titleStream = stream;
    if (stream.kind !== 'series' && !(stream.kind === 'episode' && stream.seriesId)) {
      episodeState = null;
      const panel = document.getElementById('title-episodes-panel');
      if (panel) {
        panel.hidden = true;
        const list = document.getElementById('title-episodes-list');
        const seasons = document.getElementById('title-seasons');
        if (list) list.innerHTML = '';
        if (seasons) seasons.innerHTML = '';
      }
      document.getElementById('screen-title').classList.remove('has-episodes');
    }
    showScreen('title');
    paintTitle(stream, null);
    setTitleStatus('Loading details…');
    const playBtn = document.getElementById('title-play');
    if (playBtn) playBtn.focus();
    beginBusy('Loading details…');
    try {
      if (stream.kind === 'vod') {
        const info = await CinemaXtream.loadVodInfo(household, stream.id);
        if (titleStream !== stream) return;
        titleDetail = info;
        paintTitle(stream, info);
        setTitleStatus('');
      } else if (stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId)) {
        const id = stream.kind === 'series' ? stream.id : stream.seriesId;
        const info = await CinemaXtream.loadSeriesInfo(household, id);
        if (titleStream !== stream) return;
        titleDetail = seriesDetail(stream, info);
        const showStream =
          stream.kind === 'series'
            ? stream
            : Object.assign({}, stream, {
                kind: 'series',
                id: id,
                name: stream.showName || stream.seriesName || stream.name,
              });
        episodeState = {
          show: showStream,
          info: info,
          season: Object.keys(info.seasons || {}).sort(function (a, b) {
            return Number(a) - Number(b);
          })[0] || '1',
        };
        const resume = resumeEpisode(showStream);
        if (resume) episodeState.season = String(resume.season);
        paintTitle(stream, titleDetail);
        renderEpisodePicker();
        setTitleStatus('');
      } else {
        setTitleStatus('');
      }
    } catch (err) {
      console.error(err);
      if (titleStream !== stream) return;
      setTitleStatus(err.message || 'Details are unavailable.');
    } finally {
      endBusy();
    }
  }

  function closeTitle() {
    titleStream = null;
    titleDetail = null;
    episodeState = null;
    const panel = document.getElementById('title-episodes-panel');
    if (panel) panel.hidden = true;
    const screen = document.getElementById('screen-title');
    if (screen) screen.classList.remove('has-episodes');
    setTitleStatus('');
    if (CinemaHome.isShelfOpen && CinemaHome.isShelfOpen()) {
      showScreen('shelf');
      if (CinemaHome.focusShelf) CinemaHome.focusShelf();
      return;
    }
    showScreen('home');
    CinemaHome.afterWatch();
  }

  function playFromTitle() {
    const stream = titleStream;
    if (!stream) return;
    if (stream.kind === 'series' || (stream.kind === 'episode' && stream.seriesId)) {
      if (episodeState && episodeState.info) {
        const resume = resumeEpisode(stream);
        if (resume) {
          playEpisodeById(resume.id);
          return;
        }
        const seasonEps = (episodeState.info.seasons || {})[episodeState.season] || [];
        const first = seasonEps[0] || (episodeState.info.episodes || [])[0];
        if (first) {
          playEpisodeById(first.id);
          return;
        }
      }
      const panel = document.getElementById('title-episodes-panel');
      const firstEp = document.querySelector('#title-episodes-list .focusable');
      if (panel) panel.scrollIntoView({ block: 'start' });
      if (firstEp) firstEp.focus();
      return;
    }
    showScreen('player');
    CinemaPlayer.play(household, stream, function () {
      if (titleStream) {
        showScreen('title');
        paintTitle(titleStream, titleDetail);
        const btn = document.getElementById('title-play');
        if (btn) btn.focus();
        return;
      }
      showScreen('home');
      CinemaHome.afterWatch();
    });
  }

  function formatEpisodeDuration(ep) {
    if (!ep) return '';
    const formatted = formatRuntime(ep);
    if (formatted) return formatted;
    const raw = String(ep.duration || '').trim();
    if (/^\d+$/.test(raw)) return raw + 'm';
    return raw;
  }

  async function openSeries(stream) {
    // Series episodes live on the info page (Netflix-style).
    episodesReturnTitle = null;
    await openTitle(Object.assign({}, stream, { kind: 'series' }));
  }

  function renderEpisodePicker() {
    if (!episodeState) return;
    const seasons = episodeState.info.seasons || {};
    const seasonKeys = Object.keys(seasons).sort(function (a, b) {
      return Number(a) - Number(b);
    });
    const seasonHost = document.getElementById('title-seasons');
    const listHost = document.getElementById('title-episodes-list');
    if (!seasonHost || !listHost) return;

    seasonHost.innerHTML = seasonKeys
      .map(function (key) {
        return (
          '<button type="button" class="title-season-pill focusable' +
          (key === episodeState.season ? ' is-active' : '') +
          '" data-season="' +
          key +
          '" role="tab" aria-selected="' +
          (key === episodeState.season ? 'true' : 'false') +
          '">Season ' +
          key +
          '</button>'
        );
      })
      .join('');
    seasonHost.querySelectorAll('[data-season]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const keepSeasonFocus = document.activeElement === btn;
        episodeState.season = btn.getAttribute('data-season');
        renderEpisodePicker();
        if (keepSeasonFocus) {
          const next = seasonHost.querySelector('.title-season-pill.is-active');
          if (next) next.focus();
        }
      });
    });

    const fallbackPoster =
      (episodeState.info && episodeState.info.cover) ||
      (episodeState.show && (episodeState.show.poster || episodeState.show.logo)) ||
      '';
    const eps = seasons[episodeState.season] || [];
    listHost.innerHTML = eps
      .map(function (ep, i) {
        const num = ep.episode || i + 1;
        const dur = formatEpisodeDuration(ep);
        const plot = meaningful(ep.plot) || '';
        const thumb = ep.poster || fallbackPoster;
        const thumbSrc = thumb
          ? escapeHtml(thumb)
          : 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        return (
          '<button type="button" class="title-ep-row focusable' +
          (i === 0 ? ' is-active' : '') +
          '" data-ep-id="' +
          ep.id +
          '">' +
          '<span class="title-ep-num">' +
          num +
          '</span>' +
          '<span class="title-ep-thumb-wrap">' +
          '<img class="title-ep-thumb" alt="" referrerpolicy="no-referrer" src="' +
          thumbSrc +
          '" />' +
          '</span>' +
          '<span class="title-ep-body">' +
          '<span class="title-ep-topline">' +
          '<span class="title-ep-name">' +
          escapeHtml(ep.name || 'Episode ' + num) +
          '</span>' +
          (dur ? '<span class="title-ep-dur">' + escapeHtml(dur) + '</span>' : '') +
          '</span>' +
          (plot ? '<span class="title-ep-plot">' + escapeHtml(plot) + '</span>' : '') +
          '</span></button>'
        );
      })
      .join('');

    listHost.querySelectorAll('.title-ep-row').forEach(function (btn) {
      btn.addEventListener('click', function () {
        playEpisodeById(btn.getAttribute('data-ep-id'));
      });
      btn.addEventListener('focus', function () {
        listHost.querySelectorAll('.title-ep-row.is-active').forEach(function (row) {
          row.classList.remove('is-active');
        });
        btn.classList.add('is-active');
        if (!isTouchLayout()) btn.scrollIntoView({ block: 'nearest' });
      });
    });

    // Keep legacy episode screen hosts in sync if present.
    const legacySeasons = document.getElementById('episodes-seasons');
    const legacyList = document.getElementById('episodes-list');
    if (legacySeasons) legacySeasons.innerHTML = seasonHost.innerHTML;
    if (legacyList) legacyList.innerHTML = '';
  }

  function playEpisodeById(epId) {
    if (!episodeState) return;
    const episodes = episodeState.info.episodes || [];
    let idx = -1;
    for (let i = 0; i < episodes.length; i++) {
      if (String(episodes[i].id) === String(epId)) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    const ep = episodes[idx];
    const stream = Object.assign({}, ep, {
      kind: 'episode',
      showName: episodeState.show.name,
      seriesId: episodeState.show.id,
      seriesName: episodeState.show.name,
      categoryId: episodeState.show.categoryId,
      categoryName: episodeState.show.categoryName,
      poster: episodeState.show.poster || ep.poster,
      logo: episodeState.show.logo || ep.poster,
    });
    showScreen('player');
    CinemaPlayer.play(
      household,
      stream,
      function () {
        if (titleStream || episodeState) {
          const back =
            titleStream ||
            (episodeState && episodeState.show) ||
            null;
          if (back) {
            openTitle(back);
            return;
          }
        }
        showScreen('home');
        CinemaHome.afterWatch();
      },
      { episodes: episodes, episodeIndex: idx }
    );
  }

  function closeEpisodes() {
    const back = episodesReturnTitle;
    episodesReturnTitle = null;
    episodeState = null;
    if (back) {
      openTitle(back);
      return;
    }
    showScreen('home');
  }

  async function enterHome() {
    showScreen('home');
    await CinemaHome.show(household, {
      onPlay: function (stream) {
        showScreen('player');
        CinemaPlayer.play(household, stream, function () {
          showScreen('home');
          CinemaHome.afterWatch();
        });
      },
      onSwitchProfile: function () {
        showProfiles();
      },
      onOpenSettings: function (settingsOpts) {
        openSettings(settingsOpts || {});
      },
      onOpenSeries: function (stream) {
        episodesReturnTitle = null;
        openSeries(stream);
      },
      onOpenShelf: function (row) {
        openShelfView(row);
      },
      onOpenInfo: function (stream) {
        openTitle(stream);
      },
    });
    if (window.CinemaSearch) CinemaSearch.warmup();
  }

  function selectProfile(profileId) {
    CinemaProfiles.setActive(profileId);
    if (window.CinemaTheme) CinemaTheme.bumpGeneration();
    beginBusy('Loading your library…', true);
    showScreen('home');
    if (CinemaHome.showLoadingShell) {
      CinemaHome.showLoadingShell('Loading your library…');
    }
    enterHome()
      .catch(function (err) {
        console.error(err);
      })
      .then(function () {
        // show() nests busy begin/end; clear any leftover depth from this selection.
        while (busyDepth > 0) endBusy();
      });
  }

  function armSplash() {
    const splash = document.getElementById('screen-splash');
    if (!splash) return function () { return Promise.resolve(); };
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const touch = isTouchLayout();
    if (touch) splash.classList.add('is-static');
    else splash.classList.remove('is-static');
    const started = Date.now();
    // Touch: short static logo. TV: liquid fill needs time to play.
    const hold = touch ? (reduce ? 200 : 400) : reduce ? 700 : 3300;
    let skip = false;

    function onKey(e) {
      if (splash.hasAttribute('hidden')) return;
      const action = CinemaKeys.actionFromEvent(e);
      if (!action) return;
      if (action === 'ENTER' || action === 'BACK') skip = true;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    document.addEventListener('keydown', onKey, true);

    return function releaseSplash() {
      document.removeEventListener('keydown', onKey, true);
      const wait = skip ? 0 : Math.max(0, hold - (Date.now() - started));
      return new Promise(function (resolve) {
        setTimeout(function () {
          if (skip || reduce || touch) splash.classList.add('is-quick');
          splash.classList.add('is-done');
          setTimeout(function () {
            splash.classList.remove('active');
            splash.setAttribute('hidden', '');
            // Reveal the busy overlay if catalog load is still in flight.
            if (busyDepth > 0) {
              const msg = document.getElementById('app-busy-msg');
              setBusyVisible(true, (msg && msg.textContent) || 'Loading…');
            }
            resolve();
          }, skip || reduce || touch ? 180 : 620);
        }, wait);
      });
    };
  }

  async function bootstrap() {
    document.documentElement.classList.add('js');
    // Layout axis must be set before the splash so touch gets the static logo.
    if (window.CinemaPlatform && CinemaPlatform.init) CinemaPlatform.init();
    const releaseSplash = armSplash();
    try {
    CinemaKeys.registerKeys();
    if (CinemaXtream.hydrateHousehold) {
      household = await CinemaXtream.hydrateHousehold();
    } else {
      household = CinemaXtream.loadHousehold();
    }
    fillLoginFromStorage();

    document.getElementById('episodes-close').addEventListener('click', closeEpisodes);
    document.getElementById('title-back').addEventListener('click', closeTitle);
    document.getElementById('title-play').addEventListener('click', playFromTitle);
    document.getElementById('title-remove').addEventListener('click', removeTitleFromContinue);
    document.getElementById('title-fav').addEventListener('click', function () {
      if (!titleStream) return;
      CinemaLibrary.toggleFavorite(titleStream);
      syncTitleFav(titleStream);
    });

    if (window.CinemaPlaylists && CinemaPlaylists.ensureDefaults) {
      CinemaPlaylists.ensureDefaults();
    }

    if (!household) {
      const playlistsReady =
        window.CinemaPlaylists && CinemaPlaylists.hasEnabled && CinemaPlaylists.hasEnabled();
      if (playlistsReady) {
        CinemaProfiles.load();
        const activePlaylistProfile = CinemaProfiles.getActive();
        if (activePlaylistProfile) await enterHome();
        else showProfiles();
        return;
      }
      showScreen('login');
      var touch = window.CinemaPlatform && CinemaPlatform.layout && CinemaPlatform.layout() === 'touch';
      if (!touch && window.CinemaPairLogin && CinemaPairLogin.start) CinemaPairLogin.start();
      document.getElementById('login-server').focus();
      return;
    }

    const active = CinemaProfiles.getActive();
    if (active) {
      await enterHome();
    } else {
      showProfiles();
    }
    } finally {
      await releaseSplash();
    }
  }

  document.getElementById('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const server = document.getElementById('login-server').value;
    const user = document.getElementById('login-user').value;
    const pass = document.getElementById('login-pass').value;
    await signInWith(server, user, pass);
  });

  function enterAppAfterPlaylist() {
    playlistLoginFlow = false;
    settingsFromLogin = false;
    if (window.CinemaPairLogin && CinemaPairLogin.stop) CinemaPairLogin.stop();
    CinemaProfiles.load();
    setLoginError('');
    const active = CinemaProfiles.getActive();
    if (active) {
      selectProfile(active.id);
      return;
    }
    showProfiles();
  }

  document.getElementById('login-playlists').addEventListener('click', function () {
    if (cleartextGateResolver) resolveCleartextGate(false);
    if (window.CinemaPairLogin && CinemaPairLogin.stop) CinemaPairLogin.stop();
    if (window.CinemaPlaylists && CinemaPlaylists.ensureDefaults) {
      CinemaPlaylists.ensureDefaults();
    }
    setLoginError('');
    openSettings({
      section: 'playlists',
      view: 'detail',
      fromLogin: true,
      reason: 'Turn on a playlist or add an M3U to continue without an Xtream server',
    });
  });

  document.getElementById('profile-add').addEventListener('click', function () {
    openModal('Add Profile', '', 'add');
  });

  document.getElementById('profiles-manage').addEventListener('click', function () {
    setManagingProfiles(!managingProfiles);
  });

  document.getElementById('logout-household').addEventListener('click', function () {
    CinemaXtream.clearHousehold();
    CinemaProfiles.clearActive();
    if (window.CinemaTheme) CinemaTheme.bumpGeneration();
    household = null;
    managingProfiles = false;
    if (window.CinemaPlaylists && CinemaPlaylists.hasEnabled && CinemaPlaylists.hasEnabled()) {
      showProfiles();
      return;
    }
    showScreen('login');
    fillLoginFromStorage();
    document.getElementById('login-server').focus();
  });

  document.getElementById('modal-cancel').addEventListener('click', function () {
    const wasPlaylist = closeModal();
    if (!wasPlaylist) focusAfterProfileModal();
  });

  document.getElementById('modal-delete').addEventListener('click', async function () {
    const errEl = document.getElementById('modal-error');
    if (modalMode === 'playlist-edit' && modalPlaylistId) {
      try {
        await CinemaPlaylists.remove(modalPlaylistId);
        closeModal();
        if (window.CinemaSettings && CinemaSettings.refreshPlaylists) {
          CinemaSettings.refreshPlaylists();
        }
        if (CinemaHome.reloadLiveCatalog) {
          CinemaHome.reloadLiveCatalog({ force: true }).catch(function () {});
        }
      } catch (err) {
        errEl.hidden = false;
        errEl.textContent = err.message || 'Could not delete playlist.';
      }
      return;
    }
    if (modalMode !== 'rename' || !modalProfileId) return;
    try {
      CinemaProfiles.deleteProfile(modalProfileId);
      closeModal();
      renderProfiles();
    } catch (err) {
      errEl.hidden = false;
      errEl.textContent = err.message || 'Could not delete profile.';
    }
  });

  document.getElementById('modal-ok').addEventListener('click', async function () {
    const name = document.getElementById('modal-input').value;
    const errEl = document.getElementById('modal-error');
    const urlInput = document.getElementById('modal-url');
    const userInput = document.getElementById('modal-user');
    const passInput = document.getElementById('modal-pass');
    try {
      if (modalMode === 'playlist-add' || modalMode === 'playlist-edit') {
        const url = urlInput ? urlInput.value : '';
        const username = userInput ? userInput.value : '';
        const password = passInput ? passInput.value : '';
        let playlist;
        if (modalMode === 'playlist-edit' && modalPlaylistId) {
          const prev = CinemaPlaylists.getById(modalPlaylistId);
          const fields = { name: name, url: url, username: username };
          if (password) fields.password = password;
          playlist = await CinemaPlaylists.update(modalPlaylistId, fields);
          const urlChanged = !prev || String(prev.url) !== String(playlist.url);
          const userChanged = !prev || String(prev.username || '') !== String(playlist.username || '');
          const authChanged = userChanged || !!password;
          beginBusy(urlChanged || authChanged ? 'Refreshing playlist…' : 'Saving…');
          try {
            if (urlChanged || authChanged || !playlist.fetchedAt) {
              await CinemaPlaylists.refreshPlaylist(playlist.id);
            }
          } finally {
            endBusy();
          }
        } else {
          playlist = await CinemaPlaylists.add(name, url, {
            username: username,
            password: password,
          });
          beginBusy('Loading playlist…');
          try {
            CinemaPlaylists.setEnabled(playlist.id, true);
            await CinemaPlaylists.refreshPlaylist(playlist.id);
          } finally {
            endBusy();
          }
        }
        const fromLogin = playlistLoginFlow;
        // Prevent cancel onClose from clearing the login-flow flag before we enter.
        modalAfterClose = null;
        playlistLoginFlow = false;
        closeModal();
        if (window.CinemaSettings && CinemaSettings.refreshPlaylists) {
          CinemaSettings.refreshPlaylists();
        }
        if (fromLogin) {
          enterAppAfterPlaylist();
        }
        return;
      }
      if (modalMode === 'rename' && modalProfileId) {
        CinemaProfiles.renameProfile(modalProfileId, name);
      } else {
        CinemaProfiles.addProfile(name);
      }
      closeModal();
      renderProfiles();
    } catch (err) {
      errEl.hidden = false;
      errEl.textContent = err.message || 'Could not save.';
    }
  });

  const cleartextContinue = document.getElementById('login-cleartext-continue');
  const cleartextCancel = document.getElementById('login-cleartext-cancel');
  if (cleartextContinue) {
    cleartextContinue.addEventListener('click', function () {
      resolveCleartextGate(true);
    });
  }
  if (cleartextCancel) {
    cleartextCancel.addEventListener('click', function () {
      resolveCleartextGate(false);
    });
  }

  bindSearch();
  document.getElementById('search-btn').addEventListener('click', openSearch);

  document.addEventListener('keydown', function (e) {
    const action = CinemaKeys.actionFromEvent(e);
    if (!action) return;

    if (currentScreen === 'login' && action === 'BACK') {
      e.preventDefault();
      if (window.CinemaPlatform && CinemaPlatform.exitOrBack) CinemaPlatform.exitOrBack();
      return;
    }

    if (!document.getElementById('search-modal').hidden) {
      if (window.CinemaSearch && CinemaSearch.handleKey(action)) {
        e.preventDefault();
        return;
      }
      const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
      if (action === 'DOWN' || action === 'UP' || (!typing && (action === 'LEFT' || action === 'RIGHT'))) {
        e.preventDefault();
        focusSpatial(
          window.CinemaSearch && CinemaSearch.focusables
            ? CinemaSearch.focusables()
            : document.querySelectorAll('#search-input, #search-close, #search-results .focusable'),
          action
        );
      }
      return;
    }

    if (!document.getElementById('modal').hidden) {
      if (action === 'BACK') {
        e.preventDefault();
        const wasPlaylist = closeModal();
        if (!wasPlaylist) focusAfterProfileModal();
        return;
      }
      if (action === 'ENTER') {
        const active = document.activeElement;
        if (active && active.id === 'modal-cancel') {
          e.preventDefault();
          const wasPlaylist = closeModal();
          if (!wasPlaylist) focusAfterProfileModal();
          return;
        }
        if (active && active.id === 'modal-delete') {
          e.preventDefault();
          document.getElementById('modal-delete').click();
          return;
        }
        if (
          active &&
          (active.id === 'modal-ok' ||
            active.id === 'modal-input' ||
            active.id === 'modal-url' ||
            active.id === 'modal-user' ||
            active.id === 'modal-pass')
        ) {
          e.preventDefault();
          document.getElementById('modal-ok').click();
          return;
        }
      }
      if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
        e.preventDefault();
        const modalFocusables = Array.prototype.slice
          .call(document.querySelectorAll('#modal .focusable'))
          .filter(function (el) {
            if (el.disabled || el.hidden) return false;
            let node = el;
            while (node && node !== document.body) {
              if (node.hidden) return false;
              node = node.parentElement;
            }
            return true;
          });
        focusMoveAmong(modalFocusables, action);
      }
      return;
    }

    if (currentScreen === 'player') {
      if (CinemaPlayer.handleKey(action)) {
        e.preventDefault();
      }
      return;
    }

    if (currentScreen === 'settings') {
      if (CinemaSettings.handleKey(action)) {
        e.preventDefault();
      }
      return;
    }

    if (currentScreen === 'shelf') {
      if (CinemaHome.handleShelfKey(action)) {
        e.preventDefault();
      }
      return;
    }

    if (currentScreen === 'title') {
      if (action === 'BACK') {
        e.preventDefault();
        closeTitle();
        return;
      }
      if (action === 'ENTER') {
        const active = document.activeElement;
        if (active && active.classList.contains('focusable')) {
          e.preventDefault();
          active.click();
        }
        return;
      }
      if (action === 'RED' || action === 'YELLOW') {
        e.preventDefault();
        document.getElementById('title-fav').click();
        return;
      }
      if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
        e.preventDefault();
        focusSpatial(document.querySelectorAll('#screen-title .focusable'), action);
      }
      return;
    }

    if (currentScreen === 'episodes') {
      if (action === 'BACK') {
        e.preventDefault();
        closeEpisodes();
        return;
      }
      if (action === 'ENTER') {
        const active = document.activeElement;
        if (active && active.classList.contains('focusable')) {
          e.preventDefault();
          active.click();
        }
        return;
      }
      if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
        e.preventDefault();
        focusMoveAmong(document.querySelectorAll('#screen-episodes .focusable'), action);
      }
      return;
    }

    if (currentScreen === 'home') {
      if (CinemaHome.handleKey(action)) {
        e.preventDefault();
      }
      return;
    }

    if (currentScreen === 'profiles') {
      if (action === 'BACK') {
        e.preventDefault();
        if (managingProfiles) {
          setManagingProfiles(false);
          return;
        }
        // Root screen: Back must be able to leave the app on a TV.
        if (window.CinemaPlatform && CinemaPlatform.exitOrBack) CinemaPlatform.exitOrBack();
        return;
      }
      if (action === 'ENTER') {
        const active = document.activeElement;
        if (active && active.classList.contains('focusable')) {
          e.preventDefault();
          active.click();
        }
      }
      if (action === 'LEFT' || action === 'RIGHT' || action === 'UP' || action === 'DOWN') {
        e.preventDefault();
        focusSpatial(
          document.querySelectorAll('#screen-profiles .focusable:not([hidden])'),
          action
        );
      }
      return;
    }

  });

  // Move to the nearest control in the pressed direction, as a TV user expects.
  function focusSpatial(nodeList, action) {
    const items = Array.prototype.slice.call(nodeList).filter(function (el) {
      return !el.disabled && el.getClientRects().length > 0;
    });
    if (!items.length) return;
    const active = document.activeElement;
    if (items.indexOf(active) < 0) {
      items[0].focus();
      return;
    }
    const from = active.getBoundingClientRect();
    const vertical = action === 'UP' || action === 'DOWN';
    const sign = action === 'UP' || action === 'LEFT' ? -1 : 1;
    let best = null;
    let bestScore = Infinity;
    items.forEach(function (el) {
      if (el === active) return;
      const r = el.getBoundingClientRect();
      const dx = r.left + r.width / 2 - (from.left + from.width / 2);
      const dy = r.top + r.height / 2 - (from.top + from.height / 2);
      // The target must start beyond this control's edge in that direction.
      const clear = vertical
        ? sign > 0 ? r.top >= from.bottom - 4 : r.bottom <= from.top + 4
        : sign > 0 ? r.left >= from.right - 4 : r.right <= from.left + 4;
      if (!clear) return;
      const sideGap = vertical
        ? Math.max(0, r.left - from.right, from.left - r.right)
        : Math.max(0, r.top - from.bottom, from.top - r.bottom);
      if (!vertical && sideGap > 0) return;
      const main = Math.abs(vertical ? dy : dx);
      const cross = Math.abs(vertical ? dx : dy);
      const score = main * 4 + sideGap * 2 + cross * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    if (best) {
      best.focus();
      if (best.scrollIntoView) best.scrollIntoView({ block: 'nearest' });
    }
  }

  function focusMoveAmong(nodeList, action) {
    const items = Array.prototype.slice.call(nodeList);
    if (!items.length) return;
    let idx = items.indexOf(document.activeElement);
    if (idx < 0) idx = 0;
    if (action === 'LEFT' || action === 'UP') idx = (idx - 1 + items.length) % items.length;
    if (action === 'RIGHT' || action === 'DOWN') idx = (idx + 1) % items.length;
    items[idx].focus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})();

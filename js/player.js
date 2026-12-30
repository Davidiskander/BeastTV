(function (global) {
  var Utils = global.CinemaPlayerUtils;
  var overlayTimer = null;
  var uiTimer = null;
  var currentStream = null;
  var onExit = null;
  var hls = null;
  var progressTimer = null;
  var episodeList = [];
  var episodeIndex = -1;
  var panel = null; // null | 'episodes' | 'audio'
  var focusZone = 'transport'; // top | transport | scrub | actions | panel
  var wired = false;
  var CHECKPOINT_MS = 10000;
  var pendingResume = 0;
  var startOverPlay = false;
  var progressBoundVideo = null;
  var epgTimer = null;
  var orientationLocked = false;
  var forcedLandscape = false;
  var lastSubtitleIndex = 0;
  var preferredSubtitlesOn = false;

  function els() {
    return {
      screen: document.getElementById('screen-player'),
      video: document.getElementById('player-video'),
      overlay: document.getElementById('player-overlay'),
      title: document.getElementById('player-title'),
      epg: document.getElementById('player-epg'),
      playBtn: document.getElementById('player-play'),
      back10: document.getElementById('player-back10'),
      fwd10: document.getElementById('player-fwd10'),
      closeBtn: document.getElementById('player-close'),
      scrub: document.getElementById('player-scrub'),
      scrubFill: document.getElementById('player-scrub-fill'),
      scrubKnob: document.getElementById('player-scrub-knob'),
      timeCur: document.getElementById('player-time-cur'),
      timeRem: document.getElementById('player-time-rem'),
      speedBtn: document.getElementById('player-speed'),
      audioBtn: document.getElementById('player-audio'),
      subsBtn: document.getElementById('player-subs'),
      subsLabel: document.getElementById('player-subs-label'),
      episodesBtn: document.getElementById('player-episodes'),
      nextBtn: document.getElementById('player-next'),
      seriesActions: document.getElementById('player-series-actions'),
      panel: document.getElementById('player-panel'),
      panelTitle: document.getElementById('player-panel-title'),
      panelBody: document.getElementById('player-panel-body'),
      playIcon: document.getElementById('player-play-icon'),
      pauseIcon: document.getElementById('player-pause-icon'),
    };
  }

  function showOverlay(sticky) {
    var e = els();
    e.overlay.classList.add('visible');
    if (overlayTimer) clearTimeout(overlayTimer);
    if (sticky) return;
    overlayTimer = setTimeout(function () {
      // Keep controls up while a panel is open or playback is paused.
      if (panel || (e.video.paused && e.video.currentTime > 0)) return;
      e.overlay.classList.remove('visible');
    }, 3500);
  }

  function hideOverlay() {
    if (panel) return;
    els().overlay.classList.remove('visible');
  }

  function destroyHls() {
    if (hls) {
      try {
        hls.destroy();
      } catch (err) {
        /* ignore */
      }
      hls = null;
    }
  }

  function stopProgress() {
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
    if (uiTimer) {
      clearInterval(uiTimer);
      uiTimer = null;
    }
  }

  function checkpoint() {
    var video = els().video;
    var stream = currentStream;
    if (!stream || stream.kind === 'live' || !video) return;
    // Avoid wiping a saved resume point before the seek lands.
    if (pendingResume > 0) return;
    if (!video.duration || !isFinite(video.duration) || video.duration <= 0) return;
    var progress = Math.min(0.98, video.currentTime / video.duration);
    CinemaLibrary.recordWatch(stream, { progress: progress });
  }

  function onVideoPause() {
    updatePlayIcon();
    checkpoint();
  }

  function onVideoSeeked() {
    updateScrub();
    checkpoint();
  }

  function onLoadedMetadata() {
    updateScrub();
    applyPendingResume(els().video);
  }

  function unbindProgressEvents() {
    if (!progressBoundVideo) return;
    progressBoundVideo.removeEventListener('pause', onVideoPause);
    progressBoundVideo.removeEventListener('seeked', onVideoSeeked);
    progressBoundVideo.removeEventListener('loadedmetadata', onLoadedMetadata);
    progressBoundVideo = null;
  }

  function bindProgressEvents(video) {
    unbindProgressEvents();
    if (!video) return;
    progressBoundVideo = video;
    video.addEventListener('pause', onVideoPause);
    video.addEventListener('seeked', onVideoSeeked);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
  }

  function applyPendingResume(video) {
    if (!video || startOverPlay || pendingResume <= 0) return false;
    if (!isFinite(video.duration) || video.duration <= 0) return false;
    var t = Utils.resumeTime(pendingResume, video.duration);
    if (!t) {
      pendingResume = 0;
      return true;
    }
    try {
      video.currentTime = t;
    } catch (err) {
      /* ignore — will retry on loadedmetadata */
      return false;
    }
    pendingResume = 0;
    updateScrub();
    return true;
  }

  function trackProgress(stream, video) {
    stopProgress();
    bindProgressEvents(video);
    if (!stream || stream.kind === 'live') return;
    progressTimer = setInterval(function () {
      checkpoint();
    }, CHECKPOINT_MS);
  }

  function updateScrub() {
    var e = els();
    var video = e.video;
    if (!video) return;
    var cur = video.currentTime || 0;
    var dur = video.duration;
    var live = currentStream && currentStream.kind === 'live';
    if (live || !isFinite(dur) || dur <= 0) {
      e.scrubFill.style.width = '0%';
      e.scrubKnob.style.left = '0%';
      e.timeCur.textContent = live ? 'LIVE' : Utils.formatClock(cur);
      e.timeRem.textContent = live ? '' : '--:--';
      return;
    }
    var pct = Math.max(0, Math.min(100, (cur / dur) * 100));
    e.scrubFill.style.width = pct + '%';
    e.scrubKnob.style.left = pct + '%';
    e.timeCur.textContent = Utils.formatClock(cur);
    e.timeRem.textContent = Utils.formatRemaining(cur, dur);
  }

  function updatePlayIcon() {
    var e = els();
    var paused = e.video.paused;
    if (e.playIcon) e.playIcon.style.display = paused ? 'block' : 'none';
    if (e.pauseIcon) e.pauseIcon.style.display = paused ? 'none' : 'block';
    e.playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  }

  function updateSpeedLabel() {
    var e = els();
    e.speedBtn.querySelector('.player-action-label').textContent =
      'Speed (' + Utils.speedLabel(e.video.playbackRate || 1) + ')';
  }

  function setSeriesChrome(visible) {
    var e = els();
    e.seriesActions.hidden = !visible;
  }

  function setTitle() {
    var e = els();
    if (!currentStream) {
      e.title.textContent = '';
      if (e.epg) {
        e.epg.hidden = true;
        e.epg.textContent = '';
      }
      return;
    }
    if (currentStream.kind === 'episode' || currentStream.episode != null) {
      var show = currentStream.showName || currentStream.seriesName || '';
      var ep = Utils.episodeLabel(currentStream);
      e.title.textContent = show ? show + ' · ' + ep : ep || currentStream.name || 'Now Playing';
      return;
    }
    e.title.textContent = currentStream.name || 'Now Playing';
  }

  function formatEpgClock(ms) {
    if (ms == null || !Number.isFinite(ms)) return '';
    var d = new Date(ms);
    var h = d.getHours();
    var m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function stopEpg() {
    if (epgTimer) {
      clearInterval(epgTimer);
      epgTimer = null;
    }
    var e = els();
    if (e.epg) {
      e.epg.hidden = true;
      e.epg.textContent = '';
    }
  }

  function refreshEpg() {
    var e = els();
    if (!e.epg || !currentStream || currentStream.kind !== 'live') {
      stopEpg();
      return;
    }
    var hh = currentStream._household;
    if (!hh || !CinemaXtream.getNowNextEpg) return;
    CinemaXtream.getNowNextEpg(hh, currentStream.id).then(function (epg) {
      if (!currentStream || currentStream.kind !== 'live') return;
      var parts = [];
      if (epg.now) {
        parts.push(
          'Now: ' +
            epg.now.title +
            (epg.now.end ? ' (until ' + formatEpgClock(epg.now.end) + ')' : '')
        );
      }
      if (epg.next) {
        parts.push(
          'Next: ' +
            epg.next.title +
            (epg.next.start ? ' (' + formatEpgClock(epg.next.start) + ')' : '')
        );
      }
      if (!parts.length) {
        e.epg.hidden = true;
        e.epg.textContent = '';
        return;
      }
      e.epg.hidden = false;
      e.epg.textContent = parts.join('  ·  ');
    });
  }

  function startEpg() {
    stopEpg();
    if (!currentStream || currentStream.kind !== 'live') return;
    refreshEpg();
    epgTimer = setInterval(refreshEpg, 60000);
  }

  function closePanel() {
    panel = null;
    var e = els();
    e.panel.hidden = true;
    e.panelBody.innerHTML = '';
    focusZone = 'actions';
    showOverlay();
    focusDefault();
  }

  function openPanel(kind, title, html) {
    panel = kind;
    var e = els();
    e.panel.hidden = false;
    e.panelTitle.textContent = title;
    e.panelBody.innerHTML = html;
    focusZone = 'panel';
    showOverlay(true);
    var first = e.panelBody.querySelector('.focusable');
    if (first) first.focus();
  }

  function openEpisodesPanel() {
    if (!episodeList.length) return;
    var html = episodeList
      .map(function (ep, i) {
        var on = i === episodeIndex ? ' is-current' : '';
        return (
          '<button type="button" class="player-panel-item focusable' +
          on +
          '" data-ep-index="' +
          i +
          '">' +
          '<span class="ep-code">' +
          Utils.episodeLabel(ep) +
          '</span>' +
          '<span class="ep-name">' +
          escapeHtml(ep.name || '') +
          '</span></button>'
        );
      })
      .join('');
    openPanel('episodes', 'Episodes', html);
    els().panelBody.querySelectorAll('[data-ep-index]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = parseInt(btn.getAttribute('data-ep-index'), 10);
        playEpisodeAt(idx);
        closePanel();
      });
    });
  }

  function listTextTracks() {
    var video = els().video;
    if (!video || !video.textTracks) return [];
    return Array.prototype.slice.call(video.textTracks).filter(function (t) {
      return !t.kind || t.kind === 'subtitles' || t.kind === 'captions';
    });
  }

  function showingSubtitleIndex() {
    var tracks = listTextTracks();
    for (var i = 0; i < tracks.length; i++) {
      if (tracks[i].mode === 'showing') return i;
    }
    return -1;
  }

  function persistSubtitlePref(on) {
    preferredSubtitlesOn = !!on;
    if (!global.CinemaProfiles || !CinemaProfiles.getActive) return;
    var profile = CinemaProfiles.getActive();
    if (!profile) return;
    try {
      CinemaProfiles.updateProfile(profile.id, function (p) {
        p.subtitlesOn = !!on;
      });
    } catch (err) {
      /* ignore quota / missing profile */
    }
  }

  function readSubtitlePref() {
    if (!global.CinemaProfiles || !CinemaProfiles.getActive) return false;
    var profile = CinemaProfiles.getActive();
    return !!(profile && profile.subtitlesOn);
  }

  function syncSubtitleButton() {
    var e = els();
    if (!e.subsBtn) return;
    var tracks = listTextTracks();
    var on = showingSubtitleIndex() >= 0;
    e.subsBtn.disabled = tracks.length === 0;
    e.subsBtn.classList.toggle('is-disabled', tracks.length === 0);
    e.subsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    e.subsBtn.setAttribute(
      'aria-label',
      tracks.length ? (on ? 'Hide subtitles' : 'Show subtitles') : 'No subtitles available'
    );
    if (e.subsLabel) e.subsLabel.textContent = on ? 'Subtitles on' : 'Subtitles off';
  }

  function applySubtitleChoice(index) {
    var tracks = listTextTracks();
    tracks.forEach(function (tt, idx) {
      tt.mode = index === idx ? 'showing' : 'disabled';
    });
    if (index >= 0) lastSubtitleIndex = index;
    persistSubtitlePref(index >= 0);
    syncSubtitleButton();
  }

  function applyPreferredSubtitles() {
    preferredSubtitlesOn = readSubtitlePref();
    var tracks = listTextTracks();
    if (!tracks.length) {
      syncSubtitleButton();
      return;
    }
    if (preferredSubtitlesOn) {
      var idx = lastSubtitleIndex >= 0 && lastSubtitleIndex < tracks.length ? lastSubtitleIndex : 0;
      applySubtitleChoice(idx);
    } else {
      tracks.forEach(function (tt) {
        tt.mode = 'disabled';
      });
      syncSubtitleButton();
    }
  }

  function toggleSubtitles() {
    var tracks = listTextTracks();
    if (!tracks.length) return;
    if (showingSubtitleIndex() >= 0) applySubtitleChoice(-1);
    else {
      var idx = lastSubtitleIndex >= 0 && lastSubtitleIndex < tracks.length ? lastSubtitleIndex : 0;
      applySubtitleChoice(idx);
    }
    showOverlay();
  }

  function openAudioPanel() {
    var tracks = [];
    if (hls && hls.audioTracks && hls.audioTracks.length) {
      hls.audioTracks.forEach(function (t, i) {
        tracks.push({
          type: 'audio',
          index: i,
          label: t.name || t.lang || 'Audio ' + (i + 1),
          selected: i === hls.audioTrack,
        });
      });
    }
    var video = els().video;
    var textTracks = listTextTracks();
    tracks.push({
      type: 'sub',
      index: -1,
      label: 'Subtitles Off',
      selected: showingSubtitleIndex() < 0,
    });
    textTracks.forEach(function (t, i) {
      tracks.push({
        type: 'sub',
        index: i,
        label: t.label || t.language || 'Subtitle ' + (i + 1),
        selected: t.mode === 'showing',
      });
    });
    if (tracks.length <= 1) {
      tracks.unshift({ type: 'audio', index: 0, label: 'Default audio', selected: true });
    }
    var html = tracks
      .map(function (t, i) {
        return (
          '<button type="button" class="player-panel-item focusable' +
          (t.selected ? ' is-current' : '') +
          '" data-track-i="' +
          i +
          '">' +
          escapeHtml(t.label) +
          '</button>'
        );
      })
      .join('');
    openPanel('audio', 'Audio & Subtitles', html);
    els().panelBody.querySelectorAll('[data-track-i]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = parseInt(btn.getAttribute('data-track-i'), 10);
        var t = tracks[i];
        if (!t) return;
        if (t.type === 'audio' && hls) {
          hls.audioTrack = t.index;
        }
        if (t.type === 'sub') {
          applySubtitleChoice(t.index);
        }
        closePanel();
      });
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function seekBy(delta) {
    var video = els().video;
    try {
      video.currentTime = Utils.clampSeek(video.currentTime, delta, video.duration);
    } catch (err) {
      /* ignore */
    }
    updateScrub();
    checkpoint();
    showOverlay();
  }

  function togglePlay() {
    var video = els().video;
    try {
      if (video.paused) video.play();
      else video.pause();
    } catch (err) {
      /* ignore */
    }
    updatePlayIcon();
    if (video.paused) checkpoint();
    showOverlay();
  }

  function cycleSpeed() {
    var video = els().video;
    video.playbackRate = Utils.nextSpeed(video.playbackRate || 1);
    updateSpeedLabel();
    showOverlay();
  }

  function playNextEpisode() {
    var next = Utils.nextEpisodeIndex(episodeList, currentStream && currentStream.id);
    if (next < 0) return false;
    playEpisodeAt(next);
    return true;
  }

  function playEpisodeAt(idx) {
    if (idx < 0 || idx >= episodeList.length || !currentStream) return;
    episodeIndex = idx;
    var ep = episodeList[idx];
    var stream = Object.assign({}, currentStream, ep, {
      kind: 'episode',
      id: ep.id,
      name: ep.name || currentStream.name,
      showName: currentStream.showName || currentStream.name,
      seriesId: currentStream.seriesId || currentStream.id,
      extension: ep.extension || 'mp4',
      season: ep.season,
      episode: ep.episode,
    });
    delete stream.progress;
    currentStream = stream;
    startOverPlay = false;
    pendingResume = CinemaLibrary.getProgress(stream) || 0;
    setTitle();
    setSeriesChrome(true);
    var household = stream._household;
    if (!household) return;
    var url = CinemaXtream.mediaUrl(household, stream);
    attachSource(els().video, url)
      .then(function () {
        applyPendingResume(els().video);
        trackProgress(stream, els().video);
        updatePlayIcon();
        updateScrub();
      })
      .catch(function (err) {
        console.warn('Episode playback failed', err && err.message ? err.message : err);
        els().title.textContent = (stream.name || 'Episode') + ' — playback error';
        showOverlay(true);
      });
  }

  function stop() {
    var e = els();
    stopProgress();
    stopEpg();
    checkpoint();
    unbindProgressEvents();
    pendingResume = 0;
    startOverPlay = false;
    destroyHls();
    closePanel();
    try {
      e.video.pause();
    } catch (err) {
      /* ignore */
    }
    e.video.removeAttribute('src');
    try {
      e.video.load();
    } catch (err2) {
      /* ignore */
    }
    currentStream = null;
    episodeList = [];
    episodeIndex = -1;
  }

  function isTouchLayout() {
    if (global.CinemaPlatform && typeof CinemaPlatform.layout === 'function') {
      return CinemaPlatform.layout() === 'touch';
    }
    return (
      typeof document !== 'undefined' &&
      document.documentElement &&
      document.documentElement.getAttribute('data-layout') === 'touch'
    );
  }

  function isNarrowPhone() {
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
  }

  function isPortrait() {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia && window.matchMedia('(orientation: portrait)').matches) return true;
    return window.innerHeight > window.innerWidth;
  }

  function enterTouchLandscape() {
    var screenEl = els().screen;
    if (!screenEl || !isTouchLayout()) return;
    screenEl.classList.add('is-touch-player');
    forcedLandscape = false;
    orientationLocked = false;

    var orient = typeof screen !== 'undefined' && screen.orientation;
    if (orient && typeof orient.lock === 'function') {
      try {
        var lockResult = orient.lock('landscape');
        if (lockResult && typeof lockResult.then === 'function') {
          lockResult
            .then(function () {
              orientationLocked = true;
            })
            .catch(function () {
              if (isNarrowPhone() && isPortrait()) {
                forcedLandscape = true;
                screenEl.classList.add('is-forced-landscape');
              }
            });
        } else {
          orientationLocked = true;
        }
      } catch (err) {
        if (isNarrowPhone() && isPortrait()) {
          forcedLandscape = true;
          screenEl.classList.add('is-forced-landscape');
        }
      }
    } else if (isNarrowPhone() && isPortrait()) {
      forcedLandscape = true;
      screenEl.classList.add('is-forced-landscape');
    }
  }

  function exitTouchLandscape() {
    var screenEl = document.getElementById('screen-player');
    if (screenEl) {
      screenEl.classList.remove('is-touch-player', 'is-forced-landscape');
    }
    if (orientationLocked) {
      try {
        var orient = typeof screen !== 'undefined' && screen.orientation;
        if (orient && typeof orient.unlock === 'function') orient.unlock();
      } catch (err) {
        /* ignore */
      }
    }
    orientationLocked = false;
    forcedLandscape = false;
  }

  function exit() {
    exitTouchLandscape();
    stop();
    if (typeof onExit === 'function') onExit();
  }

  function isHlsUrl(url) {
    return /\.m3u8(\?|$)/i.test(url);
  }

  function canNativeHls(video) {
    if (!video || typeof video.canPlayType !== 'function') return false;
    var a = video.canPlayType('application/vnd.apple.mpegurl');
    var b = video.canPlayType('application/x-mpegURL');
    return !!(a && a !== 'no') || !!(b && b !== 'no');
  }

  function playWhenReady(video) {
    return video.play();
  }

  function attachHlsJs(video, url) {
    var hlsOpts = { enableWorker: true, lowLatencyMode: false, maxBufferLength: 30 };
    if (global.CinemaNet && typeof CinemaNet.requestUrl === 'function') {
      hlsOpts.fetchSetup = function (context, initParams) {
        return new Request(CinemaNet.requestUrl(context.url), initParams);
      };
      hlsOpts.xhrSetup = function (xhr, requestUrl) {
        // hls.js opens after xhrSetup unless readyState is already set.
        xhr.open('GET', CinemaNet.requestUrl(requestUrl), true);
      };
    }
    hls = new global.Hls(hlsOpts);
    hls.loadSource(url);
    hls.attachMedia(video);
    return new Promise(function (resolve, reject) {
      var settled = false;
      hls.on(global.Hls.Events.MANIFEST_PARSED, function () {
        playWhenReady(video)
          .then(function () {
            settled = true;
            resolve();
          })
          .catch(function (err) {
            settled = true;
            reject(err);
          });
      });
      hls.on(global.Hls.Events.ERROR, function (_event, data) {
        if (data && data.fatal && !settled) {
          settled = true;
          reject(data);
        }
      });
    });
  }

  function attachSource(video, url) {
    destroyHls();
    video.playbackRate = 1;
    updateSpeedLabel();

    if (isHlsUrl(url)) {
      if (canNativeHls(video)) {
        video.src = url;
        return playWhenReady(video).catch(function (err) {
          if (global.Hls && global.Hls.isSupported()) {
            return attachHlsJs(video, url);
          }
          throw err;
        });
      }
      if (global.Hls && global.Hls.isSupported()) {
        return attachHlsJs(video, url);
      }
    }

    video.src = url;
    return playWhenReady(video);
  }

  function focusDefault() {
    var e = els();
    if (e.playBtn) e.playBtn.focus();
  }

  function focusablesInOverlay() {
    var e = els();
    if (panel) {
      return Array.prototype.slice.call(e.panelBody.querySelectorAll('.focusable'));
    }
    var list = [];
    if (e.closeBtn) list.push(e.closeBtn);
    if (e.back10) list.push(e.back10);
    if (e.playBtn) list.push(e.playBtn);
    if (e.fwd10) list.push(e.fwd10);
    if (e.scrub) list.push(e.scrub);
    if (e.speedBtn) list.push(e.speedBtn);
    if (e.audioBtn) list.push(e.audioBtn);
    if (e.subsBtn && !e.subsBtn.disabled) list.push(e.subsBtn);
    if (!e.seriesActions.hidden) {
      if (e.episodesBtn) list.push(e.episodesBtn);
      if (e.nextBtn) list.push(e.nextBtn);
    }
    return list.filter(Boolean);
  }

  function moveFocus(dir) {
    var items = focusablesInOverlay();
    if (!items.length) return;
    var active = document.activeElement;
    var idx = items.indexOf(active);
    if (idx < 0) idx = items.indexOf(els().playBtn);
    if (idx < 0) idx = 0;
    if (dir === 'LEFT' || dir === 'UP') idx = (idx - 1 + items.length) % items.length;
    if (dir === 'RIGHT' || dir === 'DOWN') idx = (idx + 1) % items.length;
    items[idx].focus();
    showOverlay(!!panel);
  }

  // Up / down jump between control rows: close, transport, timeline, actions.
  function moveZone(action) {
    var e = els();
    var rows = [e.closeBtn, e.playBtn, e.scrub, e.speedBtn];
    var active = document.activeElement;
    var row = 1;
    if (active === e.closeBtn) row = 0;
    else if (active === e.scrub) row = 2;
    else if (active && active.classList.contains('player-action')) row = 3;
    var next = Math.max(0, Math.min(rows.length - 1, row + (action === 'UP' ? -1 : 1)));
    if (next !== row) rows[next].focus();
    showOverlay();
  }

  function wireUi() {
    if (wired) return;
    wired = true;
    var e = els();
    e.playBtn.addEventListener('click', togglePlay);
    e.back10.addEventListener('click', function () {
      seekBy(-10);
    });
    e.fwd10.addEventListener('click', function () {
      seekBy(10);
    });
    e.closeBtn.addEventListener('click', exit);
    e.speedBtn.addEventListener('click', cycleSpeed);
    e.audioBtn.addEventListener('click', openAudioPanel);
    if (e.subsBtn) e.subsBtn.addEventListener('click', toggleSubtitles);
    e.episodesBtn.addEventListener('click', openEpisodesPanel);
    e.nextBtn.addEventListener('click', function () {
      playNextEpisode();
    });
    function seekToPointer(ev) {
      var video = e.video;
      if (!isFinite(video.duration) || video.duration <= 0) return;
      var rect = e.scrub.getBoundingClientRect();
      var pct = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      video.currentTime = pct * video.duration;
      updateScrub();
      showOverlay();
    }
    e.scrub.addEventListener('click', function (ev) {
      // detail 0 means the remote or keyboard "clicked": there is no position.
      if (!ev.detail) {
        togglePlay();
        return;
      }
      seekToPointer(ev);
      checkpoint();
    });
    // Drag to scrub with a finger or mouse.
    var dragging = false;
    e.scrub.addEventListener('pointerdown', function (ev) {
      dragging = true;
      e.scrub.classList.add('is-dragging');
      if (e.scrub.setPointerCapture) {
        try { e.scrub.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      }
      seekToPointer(ev);
    });
    e.scrub.addEventListener('pointermove', function (ev) {
      if (dragging) seekToPointer(ev);
    });
    ['pointerup', 'pointercancel'].forEach(function (name) {
      e.scrub.addEventListener(name, function () {
        dragging = false;
        e.scrub.classList.remove('is-dragging');
      });
    });
    // Only a real mouse reveals on movement. A finger tap also emits mousemove,
    // which used to show and then instantly hide the controls.
    e.screen.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'mouse') showOverlay();
    });
    e.screen.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('button, .player-panel')) {
        if (!panel) showOverlay();
        return;
      }
      if (panel) closePanel();
      else if (e.overlay.classList.contains('visible')) hideOverlay();
      else showOverlay();
    });
    e.video.addEventListener('play', updatePlayIcon);
    e.video.addEventListener('play', function () {
      showOverlay();
    });
    e.video.addEventListener('ended', function () {
      if (!currentStream || currentStream.kind === 'live') return;
      checkpoint();
      // Autoplay the next episode; otherwise return to where you came from.
      if (!playNextEpisode()) exit();
    });
    e.video.addEventListener('timeupdate', updateScrub);
    e.video.addEventListener('loadedmetadata', applyPreferredSubtitles);
    if (e.video.textTracks && e.video.textTracks.addEventListener) {
      e.video.textTracks.addEventListener('addtrack', function () {
        applyPreferredSubtitles();
      });
    }
  }

  function play(household, stream, exitCb, options) {
    onExit = exitCb;
    wireUi();
    var opts = options || {};
    startOverPlay = !!opts.startOver;
    currentStream = Object.assign({}, stream, { _household: household });
    episodeList = Array.isArray(opts.episodes) ? opts.episodes : [];
    episodeIndex = opts.episodeIndex != null ? opts.episodeIndex : -1;
    if (episodeIndex < 0 && episodeList.length && stream.id) {
      for (var i = 0; i < episodeList.length; i++) {
        if (String(episodeList[i].id) === String(stream.id)) {
          episodeIndex = i;
          break;
        }
      }
    }
    pendingResume = startOverPlay ? 0 : CinemaLibrary.getProgress(currentStream) || 0;
    if (startOverPlay) currentStream.progress = 0;
    var e = els();
    enterTouchLandscape();
    setTitle();
    startEpg();
    setSeriesChrome(episodeList.length > 0 || stream.kind === 'episode');
    closePanel();
    e.video.muted = false;
    showOverlay();
    focusDefault();
    var url = CinemaXtream.mediaUrl(household, currentStream);
    attachSource(e.video, url)
      .then(function () {
        applyPendingResume(e.video);
        applyPreferredSubtitles();
        if (uiTimer) clearInterval(uiTimer);
        trackProgress(currentStream, e.video);
        if (pendingResume <= 0) checkpoint();
        updatePlayIcon();
        updateScrub();
        uiTimer = setInterval(updateScrub, 500);
        setTimeout(applyPreferredSubtitles, 400);
        setTimeout(syncSubtitleButton, 1200);
      })
      .catch(function (err) {
        console.warn('Playback failed', err && err.message ? err.message : err);
        // Keep prior saved progress; do not record a failed start as 0.
        e.title.textContent = (stream.name || 'Now Playing') + ' — playback error';
        showOverlay(true);
      });
  }

  function handleKey(action) {
    var e = els();
    if (action === 'BACK') {
      if (panel) {
        closePanel();
        return true;
      }
      exit();
      return true;
    }
    if (action === 'PLAY_PAUSE' || action === 'RED') {
      togglePlay();
      return true;
    }
    if (action === 'PLAY') {
      try {
        e.video.play();
      } catch (err) {
        /* ignore */
      }
      updatePlayIcon();
      showOverlay();
      return true;
    }
    if (action === 'PAUSE' || action === 'STOP') {
      try {
        e.video.pause();
      } catch (err) {
        /* ignore */
      }
      updatePlayIcon();
      showOverlay();
      return true;
    }
    if (action === 'REWIND') {
      seekBy(-10);
      return true;
    }
    if (action === 'FORWARD') {
      seekBy(10);
      return true;
    }
    if (!e.overlay.classList.contains('visible') && !panel) {
      // Left / right skip immediately, even with the controls hidden.
      if ((action === 'LEFT' || action === 'RIGHT') && currentStream && currentStream.kind !== 'live') {
        e.scrub.focus();
        seekBy(action === 'LEFT' ? -10 : 10);
        return true;
      }
      showOverlay();
      focusDefault();
      return true;
    }
    if (action === 'ENTER') {
      var active = document.activeElement;
      if (active && active.classList.contains('focusable')) {
        active.click();
        return true;
      }
      togglePlay();
      return true;
    }
    if (action === 'LEFT') {
      if (document.activeElement === e.scrub) {
        seekBy(-10);
        return true;
      }
      moveFocus('LEFT');
      return true;
    }
    if (action === 'RIGHT') {
      if (document.activeElement === e.scrub) {
        seekBy(10);
        return true;
      }
      moveFocus('RIGHT');
      return true;
    }
    if (action === 'UP' || action === 'DOWN') {
      if (panel) moveFocus(action);
      else moveZone(action);
      return true;
    }
    showOverlay();
    return true;
  }

  global.CinemaPlayer = {
    play: play,
    stop: stop,
    exit: exit,
    handleKey: handleKey,
    seekBy: seekBy,
    togglePlay: togglePlay,
    cycleSpeed: cycleSpeed,
    playNextEpisode: playNextEpisode,
    getCurrent: function () {
      return currentStream;
    },
    getEpisodeList: function () {
      return episodeList.slice();
    },
  };
})(window);

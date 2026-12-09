(function (global) {
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

  function clampSeek(current, delta, duration) {
    var d = Number(duration);
    var t = Number(current) || 0;
    var next = t + (Number(delta) || 0);
    if (!isFinite(d) || d <= 0) return Math.max(0, next);
    return Math.max(0, Math.min(d, next));
  }

  /** Convert a 0–1 progress fraction into a seek time. Returns 0 when resume should not run. */
  function resumeTime(progress, duration) {
    var p = Number(progress);
    var d = Number(duration);
    if (!isFinite(p) || p <= 0.02) return 0;
    if (!isFinite(d) || d <= 0) return 0;
    if (p >= 0.98) return 0;
    var t = p * d;
    if (t < 3) return 0;
    if (d - t < 5) return 0;
    return Math.max(0, Math.min(d, t));
  }

  function formatClock(seconds) {
    var s = Math.max(0, Math.floor(Number(seconds) || 0));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    var mm = (h > 0 ? String(m).padStart(2, '0') : String(m));
    var ss = String(sec).padStart(2, '0');
    if (h > 0) return h + ':' + mm + ':' + ss;
    return mm + ':' + ss;
  }

  function formatRemaining(current, duration) {
    if (!isFinite(duration) || duration <= 0) return '--:--';
    return formatClock(Math.max(0, duration - (Number(current) || 0)));
  }

  function nextSpeed(current) {
    var cur = Number(current) || 1;
    var idx = SPEEDS.indexOf(cur);
    if (idx < 0) {
      for (var i = 0; i < SPEEDS.length; i++) {
        if (SPEEDS[i] > cur) return SPEEDS[i];
      }
      return SPEEDS[0];
    }
    return SPEEDS[(idx + 1) % SPEEDS.length];
  }

  function speedLabel(rate) {
    var r = Number(rate) || 1;
    if (r === 1) return '1x';
    return String(r).replace(/\.0$/, '') + 'x';
  }

  function nextEpisodeIndex(episodes, currentId) {
    if (!Array.isArray(episodes) || !episodes.length) return -1;
    var id = String(currentId || '');
    for (var i = 0; i < episodes.length; i++) {
      if (String(episodes[i].id) === id) {
        return i + 1 < episodes.length ? i + 1 : -1;
      }
    }
    return -1;
  }

  function episodeLabel(ep) {
    if (!ep) return '';
    var s = ep.season != null ? 'S' + ep.season : '';
    var e = ep.episode != null ? 'E' + ep.episode : '';
    var se = (s + (s && e ? ':' : '') + e).trim();
    var name = ep.name || ep.title || '';
    if (se && name) return se + " '" + name + "'";
    return se || name || '';
  }

  global.CinemaPlayerUtils = {
    SPEEDS: SPEEDS,
    clampSeek: clampSeek,
    resumeTime: resumeTime,
    formatClock: formatClock,
    formatRemaining: formatRemaining,
    nextSpeed: nextSpeed,
    speedLabel: speedLabel,
    nextEpisodeIndex: nextEpisodeIndex,
    episodeLabel: episodeLabel,
  };
})(typeof window !== 'undefined' ? window : globalThis);

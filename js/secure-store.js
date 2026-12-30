/**
 * Capacitor Keychain-backed secret storage (@aparajita/capacitor-secure-storage).
 * No-ops on TV / browser — callers keep using localStorage there.
 */
(function (global) {
  var PREFIX = 'beasttv_';
  var PASS_KEY = 'household.password';
  var ready = null;

  function isNative() {
    var C = global.Capacitor;
    if (!C) return false;
    if (typeof C.isNativePlatform === 'function') return !!C.isNativePlatform();
    if (typeof C.getPlatform === 'function') {
      var p = C.getPlatform();
      return p === 'ios' || p === 'android';
    }
    return false;
  }

  function plugin() {
    var C = global.Capacitor;
    if (!C || !C.Plugins) return null;
    return C.Plugins.SecureStorage || null;
  }

  function ensureReady() {
    if (ready) return ready;
    ready = (async function () {
      if (!isNative()) return false;
      var ss = plugin();
      if (!ss || typeof ss.set !== 'function') return false;
      try {
        if (typeof ss.setKeyPrefix === 'function') await ss.setKeyPrefix(PREFIX);
        if (typeof ss.setSynchronize === 'function') await ss.setSynchronize(false);
      } catch (e) { /* continue */ }
      return true;
    })();
    return ready;
  }

  async function setPassword(password) {
    if (!(await ensureReady())) return false;
    var ss = plugin();
    try {
      await ss.set(PASS_KEY, String(password || ''));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function getPassword() {
    if (!(await ensureReady())) return null;
    var ss = plugin();
    try {
      var v = await ss.get(PASS_KEY);
      return v == null ? null : String(v);
    } catch (e) {
      return null;
    }
  }

  async function clearPassword() {
    if (!(await ensureReady())) return false;
    var ss = plugin();
    try {
      if (typeof ss.remove === 'function') await ss.remove(PASS_KEY);
      else if (typeof ss.removeItem === 'function') await ss.removeItem(PASS_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }

  function playlistPassKey(id) {
    return 'playlist.password.' + String(id || '');
  }

  async function setPlaylistPassword(id, password) {
    if (!(await ensureReady())) return false;
    var ss = plugin();
    var key = playlistPassKey(id);
    try {
      if (!password) {
        if (typeof ss.remove === 'function') await ss.remove(key);
        else if (typeof ss.removeItem === 'function') await ss.removeItem(key);
        return true;
      }
      await ss.set(key, String(password));
      return true;
    } catch (e) {
      return false;
    }
  }

  async function getPlaylistPassword(id) {
    if (!(await ensureReady())) return null;
    var ss = plugin();
    try {
      var v = await ss.get(playlistPassKey(id));
      return v == null ? null : String(v);
    } catch (e) {
      return null;
    }
  }

  async function clearPlaylistPassword(id) {
    return setPlaylistPassword(id, '');
  }

  global.CinemaSecureStore = {
    isNative: isNative,
    setPassword: setPassword,
    getPassword: getPassword,
    clearPassword: clearPassword,
    setPlaylistPassword: setPlaylistPassword,
    getPlaylistPassword: getPlaylistPassword,
    clearPlaylistPassword: clearPlaylistPassword,
  };
})(window);

(function (global) {
  /**
   * Reads window.CINEMA_CONFIG for optional non-secret overrides.
   * Credentials are never read from config files.
   */
  function readRaw() {
    const cfg = global.CINEMA_CONFIG;
    if (!cfg || typeof cfg !== 'object') return {};
    return Object.assign({}, cfg);
  }

  global.CinemaConfig = {
    read: readRaw,
  };
})(window);

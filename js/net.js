(function (global) {
  function capacitorNative() {
    var C = global.Capacitor;
    if (!C) return false;
    if (typeof C.isNativePlatform === 'function') return !!C.isNativePlatform();
    if (typeof C.getPlatform === 'function') {
      var p = C.getPlatform();
      return p === 'ios' || p === 'android';
    }
    return false;
  }

  function pageHref() {
    try {
      return global.location && location.href ? String(location.href) : '';
    } catch (e) {
      return '';
    }
  }

  function pageIsHttp() {
    try {
      var protocol = String((global.location && location.protocol) || '');
      return protocol === 'http:' || protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  function shouldProxy(url) {
    if (!pageIsHttp() || capacitorNative()) return false;
    var href = String(url || '').trim();
    if (!/^https?:\/\//i.test(href)) return false;
    var base = pageHref();
    if (!base) return false;
    try {
      var target = new URL(href);
      var page = new URL(base);
      if (target.origin === page.origin) return false;
    } catch (e) {
      return false;
    }
    return true;
  }

  function requestUrl(url) {
    var href = String(url || '');
    if (!shouldProxy(href)) return href;
    return '/api/proxy?url=' + encodeURIComponent(href);
  }

  global.CinemaNet = {
    shouldProxy: shouldProxy,
    requestUrl: requestUrl,
  };
})(typeof window !== 'undefined' ? window : globalThis);

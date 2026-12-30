(function (global) {
  var kind = 'browser';
  var ua = String((global.navigator && navigator.userAgent) || '');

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

  function detectAppleKind() {
    // Mac Catalyst / Designed for iPad often still report iPad or Macintosh in UA.
    if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 0) return 'mac';
    if (/Mac OS X/i.test(ua) && !/iPhone|iPad|iPod/i.test(ua)) return 'mac';
    if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ipados';
    if (/iPhone|iPod/i.test(ua)) return 'ios';
    return null;
  }

  function detect() {
    if (typeof global.PalmServiceBridge !== 'undefined' || typeof global.PalmSystem !== 'undefined') {
      return 'webos';
    }
    if (typeof global.tizen !== 'undefined') {
      return 'tizen';
    }
    if (/AFT|FireTV|AmazonWebAppPlatform/i.test(ua)) return 'firetv';
    if (/Android/i.test(ua) && (/TV|Leanback|SmartTV/i.test(ua) || /BRAVIA|MIBOX|SHIELD/i.test(ua))) {
      return 'androidtv';
    }
    if (/Android/i.test(ua)) return 'android';

    if (capacitorNative()) {
      return detectAppleKind() || 'ios';
    }
    return 'browser';
  }

  kind = detect();

  function isTv() {
    return kind === 'tizen' || kind === 'webos' || kind === 'androidtv' || kind === 'firetv';
  }

  function isApple() {
    return kind === 'ios' || kind === 'ipados' || kind === 'mac';
  }

  function isPointerBrowse() {
    if (isTv()) return false;
    return kind === 'browser' || kind === 'android' || isApple();
  }

  function layoutKind() {
    // Tests / DevTools may force an axis before platform detection finishes.
    var forced = global.__CINEMA_LAYOUT_OVERRIDE__;
    if (forced === 'tv' || forced === 'touch') return forced;
    return isTv() ? 'tv' : 'touch';
  }

  function applyDeviceViewport() {
    // Touch layout (phone / tablet / Mac / desktop browser) uses a device viewport.
    // TV packs keep the fixed 1920×1080 meta from index.html.
    if (layoutKind() !== 'touch') return;
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'viewport');
      if (document.head) document.head.appendChild(meta);
    }
    meta.setAttribute(
      'content',
      'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no'
    );
    var root = document.documentElement;
    root.classList.add('js-pointer');
    if (capacitorNative()) root.classList.add('capacitor');
  }

  function applyPerfClasses() {
    var root = document.documentElement;
    var chrome = /Chrome\/(\d+)/.exec(ua);
    var chromeMajor = chrome ? parseInt(chrome[1], 10) : 99;
    var lowMemory = navigator.deviceMemory && navigator.deviceMemory <= 1;
    var oldEngine = chromeMajor < 53;
    if (lowMemory || oldEngine || (kind === 'tizen' && /Tizen 2\./.test(ua))) {
      root.classList.add('lite');
    } else if (navigator.deviceMemory && navigator.deviceMemory <= 2 && isTv()) {
      root.classList.add('flat');
    }
    if (isPointerBrowse()) root.classList.add('js-pointer');
    root.setAttribute('data-platform', kind);
    root.setAttribute('data-layout', layoutKind());
  }

  function lanIp() {
    try {
      if (kind === 'tizen' && global.webapis && webapis.network && webapis.network.getIp) {
        return webapis.network.getIp() || '';
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function exitOrBack() {
    if (kind === 'webos' && global.PalmSystem && typeof PalmSystem.platformBack === 'function') {
      try {
        PalmSystem.platformBack();
        return;
      } catch (e) { /* ignore */ }
    }
    if (kind === 'tizen' && global.tizen && tizen.application) {
      try {
        tizen.application.getCurrentApplication().exit();
        return;
      } catch (e) { /* ignore */ }
    }
    var C = global.Capacitor;
    var App = C && C.Plugins && C.Plugins.App;
    if (App && typeof App.exitApp === 'function') {
      try {
        App.exitApp();
      } catch (e) { /* ignore */ }
    }
  }

  var splashHidden = false;

  function hideNativeSplash() {
    if (splashHidden) return;
    var C = global.Capacitor;
    if (!C || !capacitorNative()) return;
    var Splash = C.Plugins && C.Plugins.SplashScreen;
    if (!Splash || typeof Splash.hide !== 'function') return;
    splashHidden = true;
    try {
      Splash.hide();
    } catch (e) {
      splashHidden = false;
    }
  }

  function initNativeShell() {
    var C = global.Capacitor;
    if (!C || !capacitorNative()) return;
    var Plugins = C.Plugins || {};
    try {
      if (Plugins.StatusBar) {
        if (typeof Plugins.StatusBar.setStyle === 'function') {
          Plugins.StatusBar.setStyle({ style: 'DARK' });
        }
        if (typeof Plugins.StatusBar.setBackgroundColor === 'function') {
          Plugins.StatusBar.setBackgroundColor({ color: '#0a0a0a' });
        }
      }
    } catch (e) { /* ignore */ }
    // Hand off to the in-app HTML splash as soon as JS is running.
    hideNativeSplash();
  }

  function applyTouchLoginChrome() {
    if (layoutKind() !== 'touch') return;
    var panel = document.getElementById('login-pair-panel');
    if (panel) {
      panel.hidden = true;
      panel.setAttribute('hidden', '');
    }
    var title = document.querySelector('#screen-login .login-card h1');
    if (title) title.textContent = 'Sign in';
    var muted = document.querySelector('#screen-login .login-card > p.muted');
    if (muted) {
      muted.textContent =
        'Enter your Xtream server URL and credentials, or add an M3U playlist instead.';
    }
  }

  function wireLoginKeyboard() {
    if (layoutKind() !== 'touch') return;
    function scrollActive() {
      var el = document.activeElement;
      if (!el || !el.closest || !el.closest('#login-form')) return;
      try {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } catch (e) {
        try { el.scrollIntoView(true); } catch (e2) { /* ignore */ }
      }
    }
    document.addEventListener('focusin', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('#login-form')) {
        setTimeout(scrollActive, 50);
      }
    });
    var C = global.Capacitor;
    var Kb = C && C.Plugins && C.Plugins.Keyboard;
    if (Kb && typeof Kb.addListener === 'function') {
      try {
        Kb.addListener('keyboardWillShow', scrollActive);
        Kb.addListener('keyboardDidShow', scrollActive);
      } catch (e) { /* ignore */ }
    }
  }

  function init() {
    applyDeviceViewport();
    applyPerfClasses();
    initNativeShell();
    applyTouchLoginChrome();
    wireLoginKeyboard();
  }

  // Apply layout + viewport as soon as this module loads (after config scripts).
  try {
    applyPerfClasses();
    applyDeviceViewport();
  } catch (e) { /* ignore */ }

  if (capacitorNative()) {
    // Hide native splash early so Capacitor does not auto-timeout-warn.
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hideNativeSplash);
    } else {
      hideNativeSplash();
    }
  }

  global.CinemaPlatform = {
    kind: function () { return kind; },
    isTv: isTv,
    isApple: isApple,
    isPointerBrowse: isPointerBrowse,
    layout: layoutKind,
    lanIp: lanIp,
    exitOrBack: exitOrBack,
    init: init,
  };
})(window);

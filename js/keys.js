(function (global) {
  const KEY = {
    LEFT: 37,
    UP: 38,
    RIGHT: 39,
    DOWN: 40,
    ENTER: 13,
    ESC: 27,
    BACK: 10009,
    MEDIA_PLAY_PAUSE: 10252,
    MEDIA_PLAY: 415,
    MEDIA_PAUSE: 19,
    MEDIA_STOP: 413,
    MEDIA_REWIND: 412,
    MEDIA_FAST_FORWARD: 417,
    MEDIA_TRACK_PREVIOUS: 10232,
    MEDIA_TRACK_NEXT: 10233,
    RED: 403,
    GREEN: 404,
    YELLOW: 405,
    BLUE: 406,
    COLOR_F1: 403,
  };

  // Keys the app intentionally handles on Tizen.
  // Arrow/Enter/Back are auto-available and must not be registered.
  // Never include Volume*, Channel*, Exit, Source, etc.
  const REGISTER_ALLOWLIST = [
    'MediaPlayPause',
    'MediaPlay',
    'MediaPause',
    'MediaStop',
    'MediaRewind',
    'MediaFastForward',
    'MediaTrackPrevious',
    'MediaTrackNext',
    'ColorF0Red',
    'ColorF1Green',
    'ColorF2Yellow',
    'ColorF3Blue',
  ];

  const PLATFORM_NEVER = [
    'VolumeUp',
    'VolumeDown',
    'VolumeMute',
    'ChannelUp',
    'ChannelDown',
    'ChannelList',
    'PreviousChannel',
    'Exit',
    'Source',
    'Menu',
    'Tools',
    'Guide',
    'Info',
    'Search',
    'Caption',
    'E-Manual',
    '3D',
    'Extra',
    'PictureSize',
    'Soccer',
    'Teletext',
    'MTS',
  ];

  // Shared remote / browser map. Back: Samsung 10009, LG/webOS+browser 461, Android KEYCODE_BACK 4.
  const ACTION_MAP = {
    37: 'LEFT',
    38: 'UP',
    39: 'RIGHT',
    40: 'DOWN',
    13: 'ENTER',
    27: 'BACK',
    4: 'BACK',
    10009: 'BACK',
    461: 'BACK',
    403: 'RED',
    404: 'GREEN',
    405: 'YELLOW',
    406: 'BLUE',
    10252: 'PLAY_PAUSE',
    415: 'PLAY',
    19: 'PAUSE',
    413: 'STOP',
    412: 'REWIND',
    417: 'FORWARD',
    10232: 'TRACK_PREVIOUS',
    10233: 'TRACK_NEXT',
    179: 'PLAY_PAUSE',
    228: 'FORWARD',
    227: 'REWIND',
  };

  function actionFromEvent(e) {
    const code = e.keyCode || e.which;
    if (ACTION_MAP[code]) return ACTION_MAP[code];
    if (e.key === 'Backspace') {
      const t = e.target;
      // Let text fields delete characters.
      return t && /^(INPUT|TEXTAREA)$/.test(t.tagName) ? null : 'BACK';
    }
    if (e.key === 'BrowserBack' || e.key === 'GoBack') return 'BACK';
    return null;
  }

  function unregisterNames(names) {
    const api = tizen.tvinputdevice;
    if (typeof api.unregisterKeyBatch === 'function') {
      try {
        api.unregisterKeyBatch(names);
        return;
      } catch (err) { /* fall through */ }
    }
    names.forEach(function (name) {
      try {
        api.unregisterKey(name);
      } catch (err) { /* ignore */ }
    });
  }

  function registerNames(names) {
    const api = tizen.tvinputdevice;
    if (typeof api.registerKeyBatch === 'function') {
      try {
        api.registerKeyBatch(names);
        return;
      } catch (err) { /* fall through */ }
    }
    names.forEach(function (name) {
      try {
        api.registerKey(name);
      } catch (err) { /* ignore */ }
    });
  }

  function registerKeys() {
    var kind = global.CinemaPlatform && CinemaPlatform.kind ? CinemaPlatform.kind() : 'browser';
    if (kind !== 'tizen') return;
    try {
      if (typeof tizen === 'undefined' || !tizen.tvinputdevice) return;

      unregisterNames(PLATFORM_NEVER);

      const supported = tizen.tvinputdevice.getSupportedKeys() || [];
      const supportedNames = {};
      supported.forEach(function (k) {
        if (k && k.name) supportedNames[k.name] = true;
      });

      const toRegister = !supported.length
        ? REGISTER_ALLOWLIST.slice()
        : REGISTER_ALLOWLIST.filter(function (name) {
            return !!supportedNames[name];
          });
      registerNames(toRegister);
    } catch (err) {
      console.warn('TV key registration skipped', err);
    }
  }

  global.CinemaKeys = {
    KEY: KEY,
    actionFromEvent: actionFromEvent,
    registerKeys: registerKeys,
    REGISTER_ALLOWLIST: REGISTER_ALLOWLIST,
    PLATFORM_NEVER: PLATFORM_NEVER,
  };
})(window);

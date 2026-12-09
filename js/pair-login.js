(function (global) {
  var SERVERS_KEY = 'cinema.rememberedServers';
  var MAX_SERVERS = 8;
  var PAIR_TTL_MS = 5 * 60 * 1000;
  var POLL_MS = 1500;
  var session = null;
  var pollTimer = null;
  var expiryTimer = null;

  function randomToken() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < 6; i++) out += chars.charAt((Math.random() * chars.length) | 0);
    return out;
  }

  function getRememberedServers() {
    try {
      var raw = localStorage.getItem(SERVERS_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter(Boolean).slice(0, MAX_SERVERS) : [];
    } catch (e) {
      return [];
    }
  }

  function rememberServer(server) {
    var normalized =
      CinemaXtream && CinemaXtream.normalizeServer
        ? CinemaXtream.normalizeServer(server)
        : String(server || '').trim();
    if (!normalized) return;
    var list = getRememberedServers().filter(function (s) {
      return s !== normalized;
    });
    list.unshift(normalized);
    try {
      localStorage.setItem(SERVERS_KEY, JSON.stringify(list.slice(0, MAX_SERVERS)));
    } catch (e) { /* ignore */ }
    renderServerHints();
  }

  function pairBaseUrl() {
    var loc = global.location;
    if (!loc) return '';
    if (loc.protocol === 'http:' || loc.protocol === 'https:') {
      return loc.origin + loc.pathname.replace(/[^/]*$/, '');
    }
    return '';
  }

  function pairUrl(token) {
    var base = pairBaseUrl();
    if (!base) return '';
    return base + 'pair.html?t=' + encodeURIComponent(token);
  }

  function apiPairUrl(token) {
    var base = pairBaseUrl();
    if (!base) return '';
    return base.replace(/\/?$/, '/') + 'api/pair?t=' + encodeURIComponent(token);
  }

  function renderQr(text) {
    var host = document.getElementById('login-qr');
    if (!host) return;
    host.innerHTML = '';
    if (!text || typeof global.qrcode !== 'function') {
      host.textContent = text || '';
      return;
    }
    try {
      var qr = global.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      host.innerHTML = qr.createSvgTag(5, 0);
    } catch (e) {
      host.textContent = text;
    }
  }

  function setPairStatus(msg) {
    var el = document.getElementById('login-pair-status');
    if (el) el.textContent = msg || '';
  }

  function renderServerHints() {
    var el = document.getElementById('login-server-hints');
    if (!el) return;
    var list = getRememberedServers();
    el.innerHTML = '';
    list.slice(0, 4).forEach(function (server) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ghost focusable login-server-hint';
      btn.textContent = server.replace(/^https?:\/\//i, '');
      btn.addEventListener('click', function () {
        var input = document.getElementById('login-server');
        if (input) {
          input.value = server;
          input.focus();
        }
      });
      el.appendChild(btn);
    });
  }

  function stop() {
    session = null;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
    var codeEl = document.getElementById('login-pair-code');
    if (codeEl) codeEl.textContent = '———';
    renderQr('');
    setPairStatus('');
  }

  function onCredentials(payload) {
    if (!session || !payload) return;
    if (payload.token && String(payload.token).toUpperCase() !== session.token) return;
    var server = payload.server;
    var user = payload.username || payload.user;
    var pass = payload.password || payload.pass;
    if (!server || !user || !pass) return;
    if (global.CinemaApp && CinemaApp.signInWith) {
      setPairStatus('Signing in from phone…');
      CinemaApp.signInWith(server, user, pass);
    }
  }

  function pollOnce() {
    if (!session) return;
    var url = apiPairUrl(session.token);
    if (!url) return;
    fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (res.status === 204) return null;
        if (!res.ok) return null;
        return res.json();
      })
      .then(function (data) {
        if (data) onCredentials(data);
      })
      .catch(function () { /* keep polling */ });
  }

  function start() {
    stop();
    renderServerHints();
    var touch = global.CinemaPlatform && CinemaPlatform.layout && CinemaPlatform.layout() === 'touch';
    if (touch) {
      var panelEarly = document.getElementById('login-pair-panel');
      if (panelEarly) {
        panelEarly.hidden = true;
        panelEarly.setAttribute('hidden', '');
      }
      return;
    }
    var token = randomToken();
    session = { token: token, createdAt: Date.now() };
    var codeEl = document.getElementById('login-pair-code');
    if (codeEl) codeEl.textContent = token;
    var panel = document.getElementById('login-pair-panel');
    if (panel) {
      panel.hidden = false;
      panel.removeAttribute('hidden');
    }

    var url = pairUrl(token);
    var link = document.getElementById('login-pair-link');
    if (url) {
      renderQr(url);
      setPairStatus('Scan with your phone on the same Wi‑Fi.');
      if (link) {
        link.hidden = false;
        link.textContent = url;
        link.href = url;
      }
      pollTimer = setInterval(pollOnce, POLL_MS);
    } else {
      renderQr('');
      setPairStatus(
        'Serve the app over the LAN for phone QR (node tools/dev-server.js), or type credentials on this TV.'
      );
      if (link) link.hidden = true;
    }

    expiryTimer = setTimeout(function () {
      setPairStatus('Pairing code expired. Refreshing…');
      start();
    }, PAIR_TTL_MS);
  }

  function acceptFromBridge(server, username, password, token) {
    onCredentials({
      server: server,
      username: username,
      password: password,
      token: token || (session && session.token),
    });
  }

  global.CinemaPairLogin = {
    start: start,
    stop: stop,
    rememberServer: rememberServer,
    getRememberedServers: getRememberedServers,
    acceptFromBridge: acceptFromBridge,
    pairUrl: pairUrl,
  };
})(window);

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

function loadNet(extra) {
  const sandbox = createSandbox(extra || {});
  loadScript('net.js', sandbox);
  return sandbox.CinemaNet;
}

describe('CinemaNet LAN proxy routing', () => {
  it('rewrites cross-origin provider URLs when the app is served over HTTP', () => {
    const net = loadNet({
      location: { protocol: 'http:', href: 'http://127.0.0.1:8765/' },
    });
    const raw = 'http://provider.test:8080/player_api.php?username=demo';
    assert.equal(net.shouldProxy(raw), true);
    assert.equal(net.requestUrl(raw), '/api/proxy?url=' + encodeURIComponent(raw));
  });

  it('leaves same-origin and relative URLs unchanged', () => {
    const net = loadNet({
      location: { protocol: 'http:', href: 'http://127.0.0.1:8765/' },
    });
    assert.equal(net.shouldProxy('http://127.0.0.1:8765/playlists/egypt.m3u'), false);
    assert.equal(net.requestUrl('/playlists/egypt.m3u'), '/playlists/egypt.m3u');
  });

  it('does not proxy packaged file apps or Capacitor shells', () => {
    const fileNet = loadNet({
      location: { protocol: 'file:', href: 'file:///opt/app/index.html' },
    });
    assert.equal(fileNet.requestUrl('http://provider.test/player_api.php'), 'http://provider.test/player_api.php');

    const nativeNet = loadNet({
      location: { protocol: 'http:', href: 'http://localhost/' },
      Capacitor: { isNativePlatform: function () { return true; } },
    });
    assert.equal(nativeNet.requestUrl('http://provider.test/player_api.php'), 'http://provider.test/player_api.php');
  });
});

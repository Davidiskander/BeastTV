'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

describe('Login security helpers', () => {
  it('preferHttps prefixes bare hosts with https', () => {
    const sandbox = createSandbox();
    loadScript('xtream.js', sandbox);
    const n = sandbox.CinemaXtream.normalizeServer('provider.example:8080', {
      preferHttps: true,
    });
    assert.equal(n, 'https://provider.example:8080');
    assert.equal(sandbox.CinemaXtream.isCleartextServer(n), false);
    assert.equal(sandbox.CinemaXtream.isCleartextServer('http://x.test'), true);
  });

  it('redactUrl strips Xtream user/pass path segments', () => {
    const sandbox = createSandbox();
    loadScript('xtream.js', sandbox);
    const raw = 'http://host/live/alice/s3cret/42.m3u8';
    const red = sandbox.CinemaXtream.redactUrl(raw);
    assert.match(red, /\/live\/\*\*\*\/\*\*\*\//);
    assert.equal(red.includes('s3cret'), false);
    assert.equal(red.includes('alice'), false);
  });

  it('saveHousehold on non-native keeps password in localStorage', () => {
    const sandbox = createSandbox();
    loadScript('xtream.js', sandbox);
    sandbox.CinemaXtream.saveHousehold({
      server: 'http://h.test',
      username: 'u',
      password: 'p',
      userInfo: { auth: 1, status: 'Active' },
    });
    const hh = sandbox.CinemaXtream.loadHousehold();
    assert.equal(hh.password, 'p');
    const raw = JSON.parse(sandbox.localStorage.getItem(sandbox.CinemaXtream.STORAGE_KEY));
    assert.equal(raw.password, 'p');
  });
});

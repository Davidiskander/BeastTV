'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./harness');

describe('Live-only catalog mode (touch vs TV)', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = loadCore();
  });

  it('touch with empty movies and shows uses live-only mode', () => {
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('touch', 0, 0), true);
  });

  it('touch with any movies keeps full tabs', () => {
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('touch', 3, 0), false);
  });

  it('touch with any shows keeps full tabs', () => {
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('touch', 0, 2), false);
  });

  it('tv never uses live-only mode even when empty', () => {
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('tv', 0, 0), false);
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('tv', 10, 10), false);
  });

  it('treats missing counts as empty', () => {
    assert.equal(sandbox.CinemaHome.shouldUseLiveOnlyMode('touch', null, undefined), true);
  });
});

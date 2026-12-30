'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

test('portrait artwork is treated as poster art', () => {
  const sandbox = createSandbox();
  loadScript('art-fit.js', sandbox);
  assert.equal(sandbox.CinemaArtFit.isPosterArt({ naturalWidth: 400, naturalHeight: 600 }), true);
  assert.equal(sandbox.CinemaArtFit.isPosterArt({ naturalWidth: 1280, naturalHeight: 720 }), false);
});

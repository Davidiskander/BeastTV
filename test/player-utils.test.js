'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./harness');

describe('CinemaPlayerUtils', () => {
  const { CinemaPlayerUtils: U } = loadCore();

  it('clamps seek within duration', () => {
    assert.equal(U.clampSeek(5, -10, 100), 0);
    assert.equal(U.clampSeek(95, 10, 100), 100);
    assert.equal(U.clampSeek(40, 10, 100), 50);
  });

  it('converts saved progress into a resume seek time', () => {
    assert.equal(U.resumeTime(0, 3600), 0);
    assert.equal(U.resumeTime(0.01, 3600), 0);
    assert.equal(U.resumeTime(0.5, 3600), 1800);
    assert.equal(U.resumeTime(0.42, 100), 42);
    assert.equal(U.resumeTime(0.99, 3600), 0);
    assert.equal(U.resumeTime(0.5, 0), 0);
  });

  it('formats clock and remaining like 24:57', () => {
    assert.equal(U.formatClock(0), '0:00');
    assert.equal(U.formatClock(65), '1:05');
    assert.equal(U.formatClock(3661), '1:01:01');
    assert.equal(U.formatRemaining(3, 1500), '24:57');
  });

  it('cycles playback speeds', () => {
    assert.equal(U.nextSpeed(1), 1.25);
    assert.equal(U.nextSpeed(2), 0.5);
    assert.equal(U.speedLabel(1), '1x');
    assert.equal(U.speedLabel(1.5), '1.5x');
  });

  it('finds next episode index', () => {
    const eps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    assert.equal(U.nextEpisodeIndex(eps, 'a'), 1);
    assert.equal(U.nextEpisodeIndex(eps, 'c'), -1);
    assert.equal(U.nextEpisodeIndex(eps, 'missing'), -1);
  });

  it('builds episode labels', () => {
    assert.equal(U.episodeLabel({ season: 1, episode: 3, name: 'The Man with the Umbrella' }), "S1:E3 'The Man with the Umbrella'");
  });
});

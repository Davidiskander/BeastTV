'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./harness');

describe('Empty catalog tab visibility + Playlists gate', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = loadCore();
  });

  it('TV always shows all tabs even when empty', () => {
    const vis = sandbox.CinemaHome.tabVisibilityForCounts(
      { movies: 0, shows: 0, live: 0 },
      'tv'
    );
    assert.equal(vis.home, true);
    assert.equal(vis.movies, true);
    assert.equal(vis.series, true);
    assert.equal(vis.live, true);
  });

  it('touch hides empty Movies / Series / Live tabs', () => {
    const vis = sandbox.CinemaHome.tabVisibilityForCounts(
      { movies: 0, shows: 0, live: 5 },
      'touch'
    );
    assert.equal(vis.home, false);
    assert.equal(vis.movies, false);
    assert.equal(vis.series, false);
    assert.equal(vis.live, true);
  });

  it('touch hides Home when both VOD and series are empty', () => {
    const vis = sandbox.CinemaHome.tabVisibilityForCounts(
      { movies: 0, shows: 0, live: 12 },
      'touch'
    );
    assert.equal(vis.home, false);
  });

  it('touch keeps Home when movies exist', () => {
    const vis = sandbox.CinemaHome.tabVisibilityForCounts(
      { movies: 3, shows: 0, live: 0 },
      'touch'
    );
    assert.equal(vis.home, true);
    assert.equal(vis.movies, true);
    assert.equal(vis.series, false);
    assert.equal(vis.live, false);
  });

  it('all-empty touch should prompt Playlists', () => {
    assert.equal(
      sandbox.CinemaHome.shouldPromptEmptyPlaylists({ movies: 0, shows: 0, live: 0 }, 'touch'),
      true
    );
  });

  it('does not prompt Playlists when any catalog has items', () => {
    assert.equal(
      sandbox.CinemaHome.shouldPromptEmptyPlaylists({ movies: 0, shows: 0, live: 1 }, 'touch'),
      false
    );
    assert.equal(
      sandbox.CinemaHome.shouldPromptEmptyPlaylists({ movies: 1, shows: 0, live: 0 }, 'touch'),
      false
    );
  });

  it('TV never prompts empty Playlists routing', () => {
    assert.equal(
      sandbox.CinemaHome.shouldPromptEmptyPlaylists({ movies: 0, shows: 0, live: 0 }, 'tv'),
      false
    );
  });
});

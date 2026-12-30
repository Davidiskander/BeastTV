'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

function loadSearch() {
  const sandbox = createSandbox();
  loadScript('search.js', sandbox);
  return sandbox;
}

function catalog(kind, items) {
  const streams = items.map(function (item, i) {
    return Object.assign(
      {
        kind: kind,
        id: kind + '-' + i,
        num: i + 1,
        categoryId: 'c1',
        categoryName: kind === 'live' ? 'News' : 'Action',
        poster: 'p.jpg',
        logo: 'p.jpg',
        rating: 0,
      },
      item
    );
  });
  const byId = {};
  streams.forEach(function (s) {
    byId[s.id] = s;
  });
  return { kind: kind, streams: streams, byId: byId, fetchedAt: 1 };
}

describe('CinemaSearch engine', () => {
  const { CinemaSearch: S } = loadSearch();

  it('folds accents, case, and punctuation', () => {
    assert.equal(S.fold('Café  Noir!'), 'cafe noir');
    assert.equal(S.fold('UK| BBC One'), 'uk bbc one');
  });

  it('strips IPTV prefixes and quality tags from the core name', () => {
    assert.equal(S.coreName('UK| The Matrix (1999) 4K'), 'the matrix');
    assert.equal(S.coreName('[HD] Evening News'), 'evening news');
  });

  it('ranks exact and prefix matches above loose contains', () => {
    const catalogs = {
      vod: catalog('vod', [
        { name: 'Matrix Reloaded', rating: 8 },
        { name: 'The Matrix', rating: 9 },
        { name: 'Animatrix', rating: 7 },
      ]),
      series: catalog('series', []),
      live: catalog('live', []),
    };
    const index = S.buildIndex(catalogs);
    const hits = S.searchIndex(index, 'matrix');
    assert.equal(hits[0].entry.name, 'The Matrix');
    assert.ok(hits.some((h) => h.entry.name === 'Matrix Reloaded'));
    assert.ok(hits.some((h) => h.entry.name === 'Animatrix'));
    const prefix = hits.find((h) => h.entry.name === 'Matrix Reloaded');
    const loose = hits.find((h) => h.entry.name === 'Animatrix');
    assert.ok(prefix.score > loose.score);
  });

  it('matches accented titles from plain queries', () => {
    const index = S.buildIndex({
      vod: catalog('vod', [{ name: 'Amélie' }]),
    });
    const hits = S.searchIndex(index, 'amelie');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].entry.name, 'Amélie');
  });

  it('finds live channels by number and cleaned name', () => {
    const index = S.buildIndex({
      live: catalog('live', [
        { name: 'UK| BBC One HD', num: 101 },
        { name: 'CNN', num: 202 },
      ]),
    });
    const byNum = S.searchIndex(index, '101');
    assert.equal(byNum[0].entry.name, 'UK| BBC One HD');
    const byName = S.searchIndex(index, 'bbc one');
    assert.equal(byName[0].entry.name, 'UK| BBC One HD');
  });

  it('filters by kind and still matches from the first letter', () => {
    const index = S.buildIndex({
      vod: catalog('vod', [{ name: 'Dune' }]),
      series: catalog('series', [{ name: 'Dark' }]),
      live: catalog('live', [{ name: 'Discovery' }]),
    });
    const movies = S.searchIndex(index, 'd', { kind: 'vod' });
    assert.equal(movies.length, 1);
    assert.equal(movies[0].entry.name, 'Dune');
    const all = S.searchIndex(index, 'd');
    assert.equal(all.length, 3);
  });

  it('tolerates a one-letter typo on longer tokens', () => {
    const index = S.buildIndex({
      vod: catalog('vod', [{ name: 'Inception' }]),
    });
    const swapped = S.searchIndex(index, 'inceptoin');
    assert.equal(swapped.length, 1);
    const missing = S.searchIndex(index, 'incepton');
    assert.equal(missing.length, 1);
  });

  it('searches a large catalog quickly', () => {
    const items = [];
    for (let i = 0; i < 20000; i++) {
      items.push({ name: 'Title ' + i + ' Adventure', rating: i % 10 });
    }
    items.push({ name: 'Needle Movie', rating: 10 });
    const index = S.buildIndex({ vod: catalog('vod', items) });
    const t0 = Date.now();
    const hits = S.searchIndex(index, 'needle');
    const elapsed = Date.now() - t0;
    assert.equal(hits[0].entry.name, 'Needle Movie');
    assert.ok(elapsed < 80, 'search took ' + elapsed + 'ms');
  });

  it('stores recent queries without duplicates', () => {
    S.clearRecents();
    S.rememberRecent('dune');
    S.rememberRecent('Dark');
    S.rememberRecent('dune');
    assert.deepEqual(S.loadRecents(), ['dune', 'Dark']);
    S.clearRecents();
    assert.deepEqual(S.loadRecents(), []);
  });
});

describe('CinemaSearch hidden titles', () => {
  it('rebuilds the index fingerprint after a title is hidden', () => {
    const sandbox = createSandbox();
    loadScript('profiles.js', sandbox);
    loadScript('library.js', sandbox);
    loadScript('search.js', sandbox);
    const doc = sandbox.CinemaProfiles.load();
    sandbox.CinemaProfiles.setActive(doc.profiles[0].id);

    const catalogs = {
      vod: catalog('vod', [{ name: 'Hidden Matrix' }, { name: 'Visible Movie' }]),
    };
    const hidden = catalogs.vod.streams[0];

    const before = sandbox.CinemaSearch.catalogFingerprint(catalogs);
    const beforeIndex = sandbox.CinemaSearch.buildIndex(catalogs);
    assert.ok(
      beforeIndex.some(function (entry) {
        return entry.stream.id === hidden.id;
      })
    );

    sandbox.CinemaLibrary.setItemHidden(hidden, true);
    const after = sandbox.CinemaSearch.catalogFingerprint(catalogs);
    assert.notEqual(after, before);

    const afterIndex = sandbox.CinemaSearch.buildIndex(catalogs);
    assert.equal(
      afterIndex.some(function (entry) {
        return entry.stream.id === hidden.id;
      }),
      false
    );
    assert.equal(sandbox.CinemaLibrary.visibleCatalog(catalogs.vod).byId[hidden.id], undefined);
  });
});

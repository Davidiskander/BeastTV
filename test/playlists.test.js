'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

function loadPlaylists() {
  const sandbox = createSandbox();
  loadScript('xtream.js', sandbox);
  loadScript('playlists.js', sandbox);
  return sandbox;
}

const SAMPLE_M3U = [
  '#EXTM3U',
  '#EXTINF:-1 tvg-id="a1" tvg-logo="http://logo/a.png" group-title="Movies",Movie One',
  'https://example.com/movie1.m3u8',
  '#EXTINF:-1 tvg-id="b1" group-title="Series;Drama",Show One',
  'https://example.com/show1.m3u8',
  '#EXTINF:-1 tvg-id="c1" group-title="Sports",Sports One',
  'https://example.com/sports1.m3u8',
  '#EXTINF:-1 group-title="Kids;Movies",Kids Movie Channel',
  'https://example.com/kids-movie.m3u8',
].join('\n');

describe('CinemaPlaylists', function () {
  it('classifies group titles into movies, shows, and channels', function () {
    const { CinemaPlaylists } = loadPlaylists();
    assert.equal(CinemaPlaylists.classifyGroup('Movies'), 'movies');
    assert.equal(CinemaPlaylists.classifyGroup('Cinema'), 'movies');
    assert.equal(CinemaPlaylists.classifyGroup('Series'), 'shows');
    assert.equal(CinemaPlaylists.classifyGroup('TV Shows'), 'shows');
    assert.equal(CinemaPlaylists.classifyGroup('Kids;Religious'), 'channels');
    assert.equal(CinemaPlaylists.classifyGroup('Kids;Movies'), 'movies');
  });

  it('parses M3U entries with counts and direct URLs', function () {
    const { CinemaPlaylists } = loadPlaylists();
    const catalog = CinemaPlaylists.parseM3U(SAMPLE_M3U, {
      id: 'pl_test',
      name: 'Test List',
    });
    assert.equal(catalog.streams.length, 4);
    assert.equal(catalog.counts.movies, 2);
    assert.equal(catalog.counts.shows, 1);
    assert.equal(catalog.counts.channels, 1);
    assert.equal(catalog.streams[0].url, 'https://example.com/movie1.m3u8');
    assert.ok(String(catalog.streams[0].id).indexOf('m3u:pl_test:') === 0);
    assert.ok(catalog.categories.some(function (c) {
      return c.name.indexOf('Test List ·') === 0;
    }));
  });

  it('seeds default playlists and toggles enabled state', function () {
    const { CinemaPlaylists } = loadPlaylists();
    CinemaPlaylists.ensureDefaults();
    const list = CinemaPlaylists.list();
    assert.ok(list.length >= 4);
    assert.ok(list.some(function (p) {
      return p.id === 'pl_egypt';
    }));
    assert.equal(CinemaPlaylists.hasEnabled(), false);
    CinemaPlaylists.setEnabled('pl_egypt', true);
    assert.equal(CinemaPlaylists.hasEnabled(), true);
    CinemaPlaylists.setEnabled('pl_egypt', false);
    assert.equal(CinemaPlaylists.hasEnabled(), false);
  });

  it('adds, updates, and removes custom playlists', async function () {
    const { CinemaPlaylists } = loadPlaylists();
    const added = await CinemaPlaylists.add('My List', 'playlists/egypt-iptv-channels.m3u');
    assert.equal(added.name, 'My List');
    const updated = await CinemaPlaylists.update(added.id, {
      name: 'Renamed',
      url: 'https://example.com/list.m3u',
    });
    assert.equal(updated.name, 'Renamed');
    assert.equal(updated.url, 'https://example.com/list.m3u');
    await CinemaPlaylists.remove(added.id);
    assert.equal(CinemaPlaylists.getById(added.id), null);
  });

  it('merges multiple live catalogs without id collisions', function () {
    const { CinemaPlaylists } = loadPlaylists();
    const a = CinemaPlaylists.parseM3U(SAMPLE_M3U, { id: 'pl_a', name: 'A' });
    const b = CinemaPlaylists.parseM3U(
      [
        '#EXTM3U',
        '#EXTINF:-1 group-title="News",News One',
        'https://example.com/news.m3u8',
      ].join('\n'),
      { id: 'pl_b', name: 'B' }
    );
    const merged = CinemaPlaylists.mergeLiveCatalogs([a, b]);
    assert.equal(merged.streams.length, 5);
    assert.ok(merged.byId[a.streams[0].id]);
    assert.ok(merged.byId[b.streams[0].id]);
  });

  it('mediaUrl returns direct playlist URLs', function () {
    const { CinemaXtream } = loadPlaylists();
    const url = CinemaXtream.mediaUrl(null, {
      kind: 'live',
      id: 'm3u:pl_test:abc',
      url: 'https://cdn.example/live.m3u8',
    });
    assert.equal(url, 'https://cdn.example/live.m3u8');
  });

  it('stores optional playlist credentials and applies auth query params', async function () {
    const { CinemaPlaylists } = loadPlaylists();
    const added = await CinemaPlaylists.add('Auth List', 'https://provider.example/get.php?type=m3u', {
      username: 'alice',
      password: 's3cret',
    });
    assert.equal(added.username, 'alice');
    assert.equal(added.password, 's3cret');
    const creds = await CinemaPlaylists.getPlaylistCredentials(added.id);
    assert.equal(creds.username, 'alice');
    assert.equal(creds.password, 's3cret');
    const withAuth = CinemaPlaylists.applyAuthQueryParams(
      'https://provider.example/get.php?type=m3u',
      'alice',
      's3cret'
    );
    assert.match(withAuth, /username=alice/);
    assert.match(withAuth, /password=s3cret/);
    const already = CinemaPlaylists.applyAuthQueryParams(
      'https://provider.example/get.php?username=bob&password=x&type=m3u',
      'alice',
      's3cret'
    );
    assert.match(already, /username=bob/);
    assert.doesNotMatch(already, /username=alice/);
    const missingPass = CinemaPlaylists.applyAuthQueryParams(
      'https://provider.example/get.php?username=bob&type=m3u',
      'alice',
      's3cret'
    );
    assert.match(missingPass, /username=bob/);
    assert.match(missingPass, /password=s3cret/);
    const userOnly = CinemaPlaylists.applyAuthQueryParams(
      'https://provider.example/get.php?user=bob&type=m3u',
      'alice',
      's3cret'
    );
    assert.match(userOnly, /user=bob/);
    assert.match(userOnly, /pass=s3cret/);
  });

  it('sends Authorization on same-origin proxied playlist fetches', async function () {
    let seen = null;
    const sandbox = createSandbox({
      location: { protocol: 'http:', href: 'http://127.0.0.1:8765/' },
      fetch: async function (url, init) {
        seen = { url: String(url), headers: (init && init.headers) || {} };
        return {
          ok: true,
          text: async function () {
            return SAMPLE_M3U;
          },
        };
      },
    });
    loadScript('net.js', sandbox);
    loadScript('xtream.js', sandbox);
    loadScript('playlists.js', sandbox);
    await sandbox.CinemaPlaylists.fetchText('https://provider.example/get.php?username=alice&type=m3u', {
      username: 'alice',
      password: 's3cret',
    });
    assert.ok(seen);
    assert.match(seen.url, /^\/api\/proxy\?url=/);
    assert.match(decodeURIComponent(seen.url), /password=s3cret/);
    assert.equal(seen.headers.Authorization, 'Basic ' + Buffer.from('alice:s3cret').toString('base64'));
  });

  it('keeps saved default playlist credentials in the live-only fallback', async function () {
    const fetched = [];
    const sandbox = createSandbox({
      fetch: async function (url) {
        fetched.push(String(url));
        return {
          ok: true,
          text: async function () {
            return SAMPLE_M3U;
          },
        };
      },
    });
    loadScript('xtream.js', sandbox);
    loadScript('playlists.js', sandbox);
    sandbox.CinemaPlaylists.ensureDefaults();
    await sandbox.CinemaPlaylists.update('pl_egypt', {
      url: 'https://provider.example/egypt.m3u',
      username: 'alice',
      password: 's3cret',
    });
    await sandbox.CinemaPlaylists.loadBundledLiveCatalog({ force: true });
    const egypt = fetched.find(function (url) {
      return url.indexOf('provider.example/egypt.m3u') >= 0;
    });
    assert.ok(egypt);
    assert.match(egypt, /username=alice/);
    assert.match(egypt, /password=s3cret/);
  });
});

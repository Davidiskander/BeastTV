'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore, makeCatalog } = require('./harness');

describe('Home rows and visibility', () => {
  let sandbox;
  let vod;
  let series;
  let live;

  beforeEach(() => {
    sandbox = loadCore();
    vod = makeCatalog(
      'vod',
      [
        { id: 'm1', name: 'Action' },
        { id: 'm2', name: 'Comedy' },
      ],
      40
    );
    series = makeCatalog(
      'series',
      [
        { id: 's1', name: 'Drama' },
        { id: 's2', name: 'Sci-Fi' },
      ],
      12,
      {
        genreCycle: [
          'Comedy',
          'Action & Adventure, Family',
          'Drama',
          'Comedy / Romance',
          'Family',
          'Animation',
        ],
      }
    );
    live = makeCatalog(
      'live',
      [
        { id: 'l1', name: 'News' },
        { id: 'l2', name: 'Sports' },
      ],
      5
    );

    const doc = sandbox.CinemaProfiles.load();
    sandbox.CinemaProfiles.setActive(doc.profiles[0].id);
  });

  it('Home mixes movies and series via genre shelves and movie categories', () => {
    const home = sandbox.CinemaHome.buildRowsForTab('home', { vod, series, live });
    const movies = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    const shows = sandbox.CinemaHome.buildRowsForTab('series', { vod, series, live });

    const homeKinds = new Set();
    home.forEach((row) =>
      row.items.forEach((item) => {
        homeKinds.add(item.kind);
      })
    );
    assert.ok(homeKinds.has('vod'));
    assert.ok(homeKinds.has('series'));

    assert.equal(
      home.find((r) => r.id === 'shelf_movies'),
      undefined
    );
    assert.equal(
      home.find((r) => r.id === 'shelf_series'),
      undefined
    );

    const comedy = home.find((r) => r.id === 'genre_comedy');
    assert.ok(comedy);
    assert.equal(comedy.title, 'Comedy');
    assert.ok(comedy.items.length > 0);
    comedy.items.forEach((item) => assert.equal(item.kind, 'series'));

    const family = home.find((r) => r.id === 'genre_family');
    assert.ok(family);
    family.items.forEach((item) => assert.equal(item.kind, 'series'));

    assert.ok(home.find((r) => r.id === 'cat_m1'));
    assert.ok(home.find((r) => r.id === 'cat_m2'));
    assert.equal(
      home.find((r) => r.id === 'cat_s1'),
      undefined
    );

    movies.forEach((row) =>
      row.items.forEach((item) => {
        assert.equal(item.kind, 'vod');
      })
    );
    assert.ok(movies.find((r) => r.id === 'cat_m1'));
    assert.ok(movies.find((r) => r.id === 'cat_m2'));

    shows.forEach((row) =>
      row.items.forEach((item) => {
        assert.ok(item.kind === 'series' || item.kind === 'episode');
      })
    );
    assert.ok(shows.find((r) => r.id === 'cat_s1'));
    assert.ok(shows.find((r) => r.id === 'cat_s2'));
  });

  it('keeps every title in a category row (no 36 cap)', () => {
    const movies = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    const action = movies.find((r) => r.id === 'cat_m1');
    assert.ok(action);
    assert.equal(action.items.length, 40);
  });

  it('keeps genre shelf models large enough for Show more', () => {
    const fat = makeCatalog(
      'series',
      [{ id: 'g1', name: 'Mixed' }],
      50,
      { genreCycle: ['Comedy'] }
    );
    const home = sandbox.CinemaHome.buildRowsForTab('home', { vod, series: fat, live });
    const comedy = home.find((r) => r.id === 'genre_comedy');
    assert.ok(comedy);
    assert.equal(comedy.items.length, 50);
  });

  it('hides a category from Movies and leaves another profile unaffected', () => {
    sandbox.CinemaLibrary.setCategoryHidden('vod', 'm1', true);
    const movies = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.equal(
      movies.find((r) => r.id === 'cat_m1'),
      undefined
    );
    assert.ok(movies.find((r) => r.id === 'cat_m2'));

    const home = sandbox.CinemaHome.buildRowsForTab('home', { vod, series, live });
    assert.equal(
      home.find((r) => r.id === 'cat_m1'),
      undefined
    );
    assert.ok(home.find((r) => r.id === 'cat_m2'));

    const doc = sandbox.CinemaProfiles.load();
    const second = sandbox.CinemaProfiles.addProfile('Kids');
    sandbox.CinemaProfiles.setActive(second.id);
    const moviesKids = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.ok(moviesKids.find((r) => r.id === 'cat_m1'));

    sandbox.CinemaProfiles.setActive(doc.profiles[0].id);
  });

  it('excludes hidden series categories from Home genre shelves', () => {
    const onlyDramaCat = series.byCategory.s1;
    onlyDramaCat.forEach((s) => {
      s.genre = 'Comedy';
    });
    series.byCategory.s2.forEach((s) => {
      s.genre = 'Family';
    });

    sandbox.CinemaLibrary.setCategoryHidden('series', 's1', true);
    const home = sandbox.CinemaHome.buildRowsForTab('home', { vod, series, live });
    const comedy = home.find((r) => r.id === 'genre_comedy');
    assert.equal(comedy, undefined);
    const family = home.find((r) => r.id === 'genre_family');
    assert.ok(family);
    family.items.forEach((item) => {
      assert.equal(item.categoryId, 's2');
    });
  });

  it('Live TV is compact, lists every visible category, and respects filters', () => {
    const liveRows = sandbox.CinemaHome.buildRowsForTab('live', { vod, series, live });
    const cats = liveRows.filter((r) => String(r.id).indexOf('cat_') === 0);
    assert.equal(cats.length, 2);
    cats.forEach((row) => {
      assert.equal(row.style, 'compact');
      assert.equal(row.items.length, 5);
    });
    assert.ok(liveRows.find((r) => r.id === 'cat_l1'));
    assert.ok(liveRows.find((r) => r.id === 'cat_l2'));
    assert.equal(
      liveRows.find((r) => r.id === 'recommended'),
      undefined
    );

    sandbox.CinemaLibrary.setCategoryHidden('live', 'l1', true);
    const filtered = sandbox.CinemaHome.buildRowsForTab('live', { vod, series, live });
    assert.equal(
      filtered.find((r) => r.id === 'cat_l1'),
      undefined
    );
    assert.ok(filtered.find((r) => r.id === 'cat_l2'));
  });

  it('hides a single live channel while keeping the category', () => {
    const channel = live.byCategory.l1[0];
    sandbox.CinemaLibrary.setItemHidden(channel, true);
    const liveRows = sandbox.CinemaHome.buildRowsForTab('live', { vod, series, live });
    const news = liveRows.find((r) => r.id === 'cat_l1');
    assert.ok(news);
    assert.equal(news.style, 'compact');
    assert.equal(news.items.length, 4);
    assert.ok(news.items.every((s) => s.id !== channel.id));
  });

  it('drops a title from continue watching without hiding it', () => {
    const movie = vod.streams[0];
    sandbox.CinemaLibrary.recordWatch(movie, { progress: 0.4 });
    const before = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    const cont = before.find((r) => r.id === 'continue');
    assert.ok(cont);
    assert.equal(cont.items[0].id, movie.id);

    sandbox.CinemaLibrary.removeFromContinue(movie);
    const after = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.equal(
      after.find((r) => r.id === 'continue'),
      undefined
    );
    const action = after.find((r) => r.id === 'cat_' + movie.categoryId);
    assert.ok(action.items.some((s) => s.id === movie.id));
  });

  it('looks up saved progress for resume playback', () => {
    const movie = vod.streams[1];
    assert.equal(sandbox.CinemaLibrary.getProgress(movie), 0);
    sandbox.CinemaLibrary.recordWatch(movie, { progress: 0.42 });
    assert.equal(sandbox.CinemaLibrary.getProgress({ kind: 'vod', id: movie.id }), 0.42);
    assert.equal(sandbox.CinemaLibrary.getProgress(Object.assign({}, movie, { progress: 0.7 })), 0.7);
  });

  it('visibleCatalog drops hidden categories entirely', () => {
    sandbox.CinemaLibrary.setCategoryHidden('series', 's1', true);
    const vis = sandbox.CinemaLibrary.visibleCatalog(series);
    assert.equal(
      vis.categories.find((c) => c.id === 's1'),
      undefined
    );
    assert.ok(vis.categories.find((c) => c.id === 's2'));
  });

  it('global category filters apply to every profile', () => {
    sandbox.CinemaLibrary.setCategoryHidden('vod', 'm1', true, 'global');
    const movies = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.equal(
      movies.find((r) => r.id === 'cat_m1'),
      undefined
    );
    assert.ok(movies.find((r) => r.id === 'cat_m2'));
    assert.ok(sandbox.CinemaLibrary.isCategoryHiddenInScope('vod', 'm1', 'global'));
    assert.equal(sandbox.CinemaLibrary.isCategoryHiddenInScope('vod', 'm1', 'profile'), false);

    const second = sandbox.CinemaProfiles.addProfile('Kids');
    sandbox.CinemaProfiles.setActive(second.id);
    const kidsMovies = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.equal(
      kidsMovies.find((r) => r.id === 'cat_m1'),
      undefined
    );
    assert.ok(kidsMovies.find((r) => r.id === 'cat_m2'));

    sandbox.CinemaLibrary.setCategoryHidden('vod', 'm1', false, 'global');
    const restored = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.ok(restored.find((r) => r.id === 'cat_m1'));
  });

  it('profile and global item filters stack', () => {
    const channel = live.byCategory.l1[0];
    const other = live.byCategory.l1[1];
    sandbox.CinemaLibrary.setItemHidden(channel, true, 'global');
    sandbox.CinemaLibrary.setItemHidden(other, true, 'profile');
    assert.ok(sandbox.CinemaLibrary.isItemHidden(channel));
    assert.ok(sandbox.CinemaLibrary.isItemHidden(other));
    assert.ok(sandbox.CinemaLibrary.isItemHiddenInScope(channel, 'global'));
    assert.equal(sandbox.CinemaLibrary.isItemHiddenInScope(channel, 'profile'), false);
    assert.ok(sandbox.CinemaLibrary.isItemHiddenInScope(other, 'profile'));
    assert.equal(sandbox.CinemaLibrary.isItemHiddenInScope(other, 'global'), false);

    const second = sandbox.CinemaProfiles.addProfile('Guest');
    sandbox.CinemaProfiles.setActive(second.id);
    assert.ok(sandbox.CinemaLibrary.isItemHidden(channel));
    assert.equal(sandbox.CinemaLibrary.isItemHidden(other), false);
  });

  it('favorite and hide lookups stay correct after cache invalidation', () => {
    const movie = vod.streams[0];
    assert.equal(sandbox.CinemaLibrary.isFavorite(movie), false);
    sandbox.CinemaLibrary.toggleFavorite(movie);
    assert.ok(sandbox.CinemaLibrary.isFavorite(movie));
    assert.ok(sandbox.CinemaLibrary.favorites().indexOf('vod:' + movie.id) !== -1);

    sandbox.CinemaLibrary.setItemHidden(movie, true);
    assert.ok(sandbox.CinemaLibrary.isItemHidden(movie));
    const vis = sandbox.CinemaLibrary.visibleCatalog(vod);
    assert.ok(vis.streams.every((s) => s.id !== movie.id));

    sandbox.CinemaLibrary.setItemHidden(movie, false);
    sandbox.CinemaLibrary.toggleFavorite(movie);
    assert.equal(sandbox.CinemaLibrary.isFavorite(movie), false);
    assert.equal(sandbox.CinemaLibrary.isItemHidden(movie), false);
  });

  it('rebuildRowsModel refreshes shelves without requiring paintRows', () => {
    assert.equal(typeof sandbox.CinemaHome.rebuildRowsModel, 'function');
    assert.equal(typeof sandbox.CinemaHome.paintRows, 'function');
    const before = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.ok(before.find((r) => r.id === 'cat_m1'));
    sandbox.CinemaLibrary.setCategoryHidden('vod', 'm1', true);
    const after = sandbox.CinemaHome.buildRowsForTab('movies', { vod, series, live });
    assert.equal(
      after.find((r) => r.id === 'cat_m1'),
      undefined
    );
  });

  it('mapSeries preserves genre from the provider payload', () => {
    const mapped = sandbox.CinemaXtream.mapSeries(
      {
        series_id: 99,
        name: 'Show',
        category_id: 's1',
        cover: 'c.jpg',
        rating: 8,
        genre: 'Comedy, Family',
        plot: 'Fun',
      },
      { s1: 'Drama' }
    );
    assert.equal(mapped.genre, 'Comedy, Family');
    assert.equal(mapped.kind, 'series');
    assert.equal(mapped.id, '99');
  });

  it('catalog cache round-trip keeps series genre', () => {
    const Xtream = sandbox.CinemaXtream;
    const catalog = Xtream.buildCatalog(
      'series',
      [{ category_id: 's1', category_name: 'Drama' }],
      [
        {
          series_id: 1,
          name: 'Funny',
          category_id: 's1',
          cover: 'c.jpg',
          rating: 7,
          genre: 'Comedy, Family',
        },
        {
          series_id: 2,
          name: 'Also Funny',
          category_id: 's1',
          cover: 'c.jpg',
          rating: 6,
          genre: 'Comedy',
        },
        {
          series_id: 3,
          name: 'Family Night',
          category_id: 's1',
          cover: 'c.jpg',
          rating: 5,
          genre: 'Family, Comedy',
        },
        {
          series_id: 4,
          name: 'Kids Night',
          category_id: 's1',
          cover: 'c.jpg',
          rating: 4,
          genre: 'Family',
        },
      ],
      Xtream.mapSeries
    );
    const restored = Xtream.inflate(Xtream.deflate(catalog));
    assert.equal(restored.streams[0].genre, 'Comedy, Family');
    assert.equal(restored.streams[1].genre, 'Comedy');
    assert.ok(restored.streams.every((s) => Object.prototype.hasOwnProperty.call(s, 'genre')));
    const home = sandbox.CinemaHome.buildRowsForTab('home', {
      vod,
      series: restored,
      live,
    });
    assert.ok(home.find((r) => r.id === 'genre_comedy'));
    assert.ok(home.find((r) => r.id === 'genre_family'));
  });

  it('adds ordered franchise collection rows on Movies and Home', () => {
    const franchiseVod = {
      kind: 'vod',
      categories: [{ id: 'm1', name: 'Action' }],
      streams: [
        {
          kind: 'vod',
          id: 'im2',
          name: 'Iron Man 2 (2010)',
          categoryId: 'm1',
          categoryName: 'Action',
          poster: 'p.jpg',
          rating: 7,
        },
        {
          kind: 'vod',
          id: 'cap',
          name: 'Captain America: The First Avenger (2011)',
          categoryId: 'm1',
          categoryName: 'Action',
          poster: 'p.jpg',
          rating: 7,
        },
        {
          kind: 'vod',
          id: 'im1',
          name: 'Iron Man (2008)',
          categoryId: 'm1',
          categoryName: 'Action',
          poster: 'p.jpg',
          rating: 8,
        },
        {
          kind: 'vod',
          id: 'jp',
          name: 'Jurassic Park (1993)',
          categoryId: 'm1',
          categoryName: 'Action',
          poster: 'p.jpg',
          rating: 8,
        },
        {
          kind: 'vod',
          id: 'jw',
          name: 'Jurassic World (2015)',
          categoryId: 'm1',
          categoryName: 'Action',
          poster: 'p.jpg',
          rating: 7,
        },
      ],
      byCategory: {},
      byId: {},
      fetchedAt: Date.now(),
    };
    franchiseVod.byCategory.m1 = franchiseVod.streams;
    franchiseVod.streams.forEach((s) => {
      franchiseVod.byId[s.id] = s;
    });

    const movies = sandbox.CinemaHome.buildRowsForTab('movies', {
      vod: franchiseVod,
      series,
      live,
    });
    const marvel = movies.find((r) => r.id === 'collection_marvel');
    assert.ok(marvel);
    assert.equal(marvel.title, 'Marvel');
    assert.equal(marvel.items.map((s) => s.id).join(','), 'cap,im1,im2');
    const jurassic = movies.find((r) => r.id === 'collection_jurassic');
    assert.ok(jurassic);
    assert.equal(jurassic.items.map((s) => s.id).join(','), 'jp,jw');
    const marvelIdx = movies.findIndex((r) => r.id === 'collection_marvel');
    const jurassicIdx = movies.findIndex((r) => r.id === 'collection_jurassic');
    const catIdx = movies.findIndex((r) => r.id === 'cat_m1');
    assert.ok(marvelIdx >= 0 && marvelIdx < jurassicIdx);
    assert.ok(jurassicIdx < catIdx);
    assert.ok(movies.find((r) => r.id === 'cat_m1'));

    const home = sandbox.CinemaHome.buildRowsForTab('home', {
      vod: franchiseVod,
      series,
      live,
    });
    assert.ok(home.find((r) => r.id === 'collection_marvel'));
    assert.ok(home.find((r) => r.id === 'collection_jurassic'));
    assert.ok(home.find((r) => r.id === 'cat_m1'));
    const homeMarvel = home.findIndex((r) => r.id === 'collection_marvel');
    const homeCat = home.findIndex((r) => r.id === 'cat_m1');
    assert.ok(homeMarvel < homeCat);

    sandbox.CinemaLibrary.setItemHidden(franchiseVod.byId.im1, true);
    const moviesAfterHide = sandbox.CinemaHome.buildRowsForTab('movies', {
      vod: franchiseVod,
      series,
      live,
    });
    const marvelAfterHide = moviesAfterHide.find((r) => r.id === 'collection_marvel');
    assert.ok(marvelAfterHide);
    assert.equal(marvelAfterHide.items.map((s) => s.id).join(','), 'cap,im2');
  });
});

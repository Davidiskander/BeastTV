'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./harness');

function vodItem(id, name, extra) {
  return Object.assign(
    {
      kind: 'vod',
      id: String(id),
      name: name,
      categoryId: 'm1',
      categoryName: 'Action',
      poster: 'p.jpg',
      logo: 'p.jpg',
      rating: 7,
      extension: 'mp4',
      num: 0,
    },
    extra || {}
  );
}

function catalogFrom(items) {
  const streams = items.slice();
  const byId = {};
  const byCategory = { m1: streams };
  streams.forEach((s) => {
    byId[s.id] = s;
  });
  return {
    kind: 'vod',
    categories: [{ id: 'm1', name: 'Action' }],
    streams,
    byCategory,
    byId,
    fetchedAt: Date.now(),
  };
}

describe('Franchise collections', () => {
  let sandbox;

  beforeEach(() => {
    sandbox = loadCore();
    const doc = sandbox.CinemaProfiles.load();
    sandbox.CinemaProfiles.setActive(doc.profiles[0].id);
  });

  it('orders MCU titles by story timeline and skips missing films', () => {
    const vod = catalogFrom([
      vodItem('im2', 'EN - Iron Man 2 (2010) 4K'),
      vodItem('cap', 'Captain America: The First Avenger (2011)'),
      vodItem('im1', 'Iron Man (2008)'),
      vodItem('hulk03', 'Hulk (2003)'),
      vodItem('avengers98', 'The Avengers (1998)'),
      vodItem('thor', 'Thor (2011) HD'),
    ]);
    const rows = sandbox.CinemaCollections.rowsForCatalog(vod);
    const marvel = rows.find((r) => r.id === 'collection_marvel');
    assert.ok(marvel);
    assert.equal(marvel.items.map((s) => s.id).join(','), 'cap,im1,im2,thor');
  });

  it('does not let Iron Man match Iron Man 2 or The Incredible Hulk match Hulk', () => {
    const vod = catalogFrom([
      vodItem('im1', 'Iron Man (2008)'),
      vodItem('im2', 'Iron Man 2 (2010)'),
      vodItem('hulk', 'The Incredible Hulk (2008)'),
      vodItem('hulk03', 'Hulk (2003)'),
    ]);
    const marvel = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_marvel');
    assert.ok(marvel);
    assert.equal(marvel.items.map((s) => s.id).join(','), 'im1,im2,hulk');
  });

  it('matches Harry Potter aliases including Philosopher\'s Stone', () => {
    const vod = catalogFrom([
      vodItem('fb', 'Fantastic Beasts and Where to Find Them (2016)'),
      vodItem('hp1', "Harry Potter and the Philosopher's Stone (2001)"),
      vodItem('hp2', 'Harry Potter and the Chamber of Secrets (2002)'),
    ]);
    const row = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_harry-potter');
    assert.ok(row);
    assert.equal(row.items.map((s) => s.id).join(','), 'fb,hp1,hp2');
  });

  it('rejects a catalog year that does not match the collection entry', () => {
    const vod = catalogFrom([
      vodItem('s1978', 'Superman (1978)'),
      vodItem('mos', 'Man of Steel (2013)'),
      vodItem('bvs', 'Batman v Superman: Dawn of Justice (2016)'),
    ]);
    const dc = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_dc');
    assert.ok(dc);
    assert.equal(dc.items.map((s) => s.id).join(','), 'mos,bvs');
  });

  it('uses Zack Snyder\'s Justice League when that is the only cut present', () => {
    const vod = catalogFrom([
      vodItem('mos', 'Man of Steel (2013)'),
      vodItem('jl', "Zack Snyder's Justice League (2021)"),
    ]);
    const dc = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_dc');
    assert.ok(dc);
    assert.equal(dc.items.map((s) => s.id).join(','), 'mos,jl');
  });

  it('keeps one copy when the same film exists in several qualities', () => {
    const vod = catalogFrom([
      vodItem('im-sd', 'Iron Man (2008)', { rating: 6 }),
      vodItem('im-4k', 'Iron Man (2008) 4K', { rating: 6 }),
      vodItem('im2', 'Iron Man 2 (2010)', { rating: 8 }),
      vodItem('thor', 'Thor (2011)', { rating: 9 }),
    ]);
    const marvel = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_marvel');
    assert.ok(marvel);
    assert.equal(marvel.items.filter((s) => /Iron Man \(2008\)/.test(s.name)).length, 1);
    assert.equal(marvel.items[0].id, 'im-4k');
  });

  it('hides a collection until at least two titles match', () => {
    const vod = catalogFrom([vodItem('im1', 'Iron Man (2008)'), vodItem('other', 'Random Movie (2010)')]);
    const rows = sandbox.CinemaCollections.rowsForCatalog(vod);
    assert.equal(
      rows.find((r) => r.id === 'collection_marvel'),
      undefined
    );
  });

  it('keeps title years such as Wonder Woman 1984 and numbered Tokyo Drift names', () => {
    const vod = catalogFrom([
      vodItem('ww', 'Wonder Woman (2017)'),
      vodItem('ww84', 'ES| Wonder Woman 1984'),
      vodItem('td', 'KRD| The Fast and the Furious Tokyo Drift 3 (2006)'),
      vodItem('f6', 'Fast & Furious 6 (2013)'),
    ]);
    const dc = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_dc');
    assert.ok(dc);
    assert.equal(dc.items.map((s) => s.id).join(','), 'ww,ww84');
    const fast = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_fast-furious');
    assert.ok(fast);
    assert.equal(fast.items.map((s) => s.id).join(','), 'f6,td');
  });

  it('places Fast & Furious titles in timeline order with Tokyo Drift after Fast 6', () => {
    const vod = catalogFrom([
      vodItem('f1', 'The Fast and the Furious (2001)'),
      vodItem('f3', 'The Fast and the Furious: Tokyo Drift (2006)'),
      vodItem('f6', 'Fast & Furious 6 (2013)'),
      vodItem('f7', 'Furious 7 (2015)'),
    ]);
    const row = sandbox.CinemaCollections.rowsForCatalog(vod).find((r) => r.id === 'collection_fast-furious');
    assert.ok(row);
    assert.equal(row.items.map((s) => s.id).join(','), 'f1,f6,f3,f7');
  });
});

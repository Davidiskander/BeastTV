'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadCore } = require('./harness');

describe('VOD info mapping', () => {
  it('maps a get_vod_info payload into title fields', () => {
    const sandbox = loadCore();
    const info = sandbox.CinemaXtream.mapVodInfo(
      {
        info: {
          name: 'Bandit',
          plot: 'A story.',
          movie_image: 'https://cdn.example/poster.jpg',
          backdrop_path: ['https://cdn.example/back.jpg'],
          genre: 'Crime / Drama',
          cast: 'Josh Duhamel',
          director: 'Allan Ungar',
          rating: '6.5',
          releasedate: '2022-09-23',
          duration: '02:06:00',
          duration_secs: 7560,
          mpaa_rating: 'R',
          country: 'Canada',
        },
        movie_data: { stream_id: 12, container_extension: 'mkv' },
      },
      12
    );

    assert.equal(info.id, '12');
    assert.equal(info.name, 'Bandit');
    assert.equal(info.plot, 'A story.');
    assert.equal(info.poster, 'https://cdn.example/poster.jpg');
    assert.equal(info.backdrop, 'https://cdn.example/back.jpg');
    assert.equal(info.genre, 'Crime / Drama');
    assert.equal(info.cast, 'Josh Duhamel');
    assert.equal(info.director, 'Allan Ungar');
    assert.equal(info.released, '2022-09-23');
    assert.equal(info.duration, '02:06:00');
    assert.equal(info.durationSecs, 7560);
    assert.equal(info.mpaa, 'R');
    assert.equal(info.country, 'Canada');
    assert.equal(info.extension, 'mkv');
  });

  it('drops relative artwork and tolerates an empty payload', () => {
    const sandbox = loadCore();
    const info = sandbox.CinemaXtream.mapVodInfo(
      {
        info: {
          movie_image: '/tmdb/poster.jpg',
          backdrop_path: '/tmdb/back.jpg',
          description: 'From description.',
        },
        movie_data: {},
      },
      '9'
    );

    assert.equal(info.id, '9');
    assert.equal(info.poster, '');
    assert.equal(info.backdrop, '');
    assert.equal(info.plot, 'From description.');
    assert.equal(info.durationSecs, 0);
  });
});

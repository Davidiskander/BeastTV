'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadXtream() {
  const sandbox = {
    window: {},
    localStorage: {
      _data: {},
      getItem(k) {
        return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null;
      },
      setItem(k, v) {
        this._data[k] = String(v);
      },
      removeItem(k) {
        delete this._data[k];
      },
    },
    fetch() {
      return Promise.reject(new Error('no network in unit test'));
    },
    URLSearchParams,
    console,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'xtream.js'), 'utf8');
  vm.runInContext(code, sandbox, { filename: 'xtream.js' });
  return sandbox.CinemaXtream;
}

test('normalizeEpgEntry maps common Xtream fields', () => {
  const X = loadXtream();
  const entry = X.normalizeEpgEntry({
    title: 'Match Day',
    start_timestamp: 1700000000,
    end_timestamp: 1700003600,
    description: 'Live football',
  });
  assert.equal(entry.title, 'Match Day');
  assert.equal(entry.start, 1700000000 * 1000);
  assert.equal(entry.end, 1700003600 * 1000);
  assert.equal(entry.description, 'Live football');
});

test('pickNowNext selects current and following programme', () => {
  const X = loadXtream();
  const now = Date.UTC(2024, 0, 1, 12, 0, 0);
  const listings = [
    { title: 'Past', start: now - 7200000, end: now - 3600000, description: '' },
    { title: 'Now Show', start: now - 600000, end: now + 600000, description: '' },
    { title: 'Next Show', start: now + 600000, end: now + 1800000, description: '' },
  ];
  const picked = X.pickNowNext(listings, now);
  assert.equal(picked.now.title, 'Now Show');
  assert.equal(picked.next.title, 'Next Show');
});

test('normalizeEpgList accepts epg_listings wrapper', () => {
  const X = loadXtream();
  const list = X.normalizeEpgList({
    epg_listings: [{ title: 'A', start: '2024-01-01 10:00:00', end: '2024-01-01 11:00:00' }],
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'A');
  assert.ok(list[0].start);
});

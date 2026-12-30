'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadScript(filename, sandbox) {
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', filename), 'utf8');
  vm.runInContext(code, sandbox, { filename: filename });
}

function createSandbox(extra) {
  const localStorageData = {};
  const localStorage = {
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(localStorageData, k) ? localStorageData[k] : null;
    },
    setItem(k, v) {
      localStorageData[k] = String(v);
    },
    removeItem(k) {
      delete localStorageData[k];
    },
    clear() {
      Object.keys(localStorageData).forEach(function (k) {
        delete localStorageData[k];
      });
    },
    key(i) {
      return Object.keys(localStorageData)[i] || null;
    },
    get length() {
      return Object.keys(localStorageData).length;
    },
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    URL,
    parseInt,
    parseFloat,
    isFinite,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    decodeURIComponent,
    unescape,
    btoa: (str) => Buffer.from(String(str), 'binary').toString('base64'),
    atob: (str) => Buffer.from(String(str), 'base64').toString('binary'),
    localStorage,
    indexedDB: undefined,
    window: null,
    globalThis: null,
    document: {
      getElementById() {
        return null;
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      },
      addEventListener() {},
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  Object.assign(sandbox, extra || {});
  vm.createContext(sandbox);
  return sandbox;
}

function loadCore() {
  const sandbox = createSandbox();
  loadScript('player-utils.js', sandbox);
  loadScript('profiles.js', sandbox);
  loadScript('library.js', sandbox);
  loadScript('net.js', sandbox);
  loadScript('xtream.js', sandbox);
  loadScript('collections.js', sandbox);
  loadScript('home.js', sandbox);
  return sandbox;
}

function makeCatalog(kind, categories, perCat, options) {
  const genreCycle = (options && options.genreCycle) || null;
  const streams = [];
  const byCategory = {};
  const byId = {};
  categories.forEach(function (cat, ci) {
    byCategory[cat.id] = [];
    for (let i = 0; i < perCat; i++) {
      const id = kind + '_' + cat.id + '_' + i;
      const item = {
        kind,
        id,
        name: kind + ' ' + cat.name + ' #' + i,
        categoryId: cat.id,
        categoryName: cat.name,
        poster: 'p.jpg',
        logo: 'p.jpg',
        rating: 5 - ci * 0.1 - i * 0.01,
        extension: kind === 'live' ? 'm3u8' : 'mp4',
        num: i,
      };
      if (genreCycle && genreCycle.length) {
        item.genre = genreCycle[(ci * perCat + i) % genreCycle.length];
      }
      streams.push(item);
      byCategory[cat.id].push(item);
      byId[id] = item;
    }
  });
  return { kind, categories, streams, byCategory, byId, fetchedAt: Date.now() };
}

module.exports = { loadCore, makeCatalog, createSandbox, loadScript };

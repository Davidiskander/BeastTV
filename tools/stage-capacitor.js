#!/usr/bin/env node
/**
 * Stage Beast TV web assets into www/ for Capacitor.
 * Never copies the developer's config.local.js; writes an empty stub instead.
 *
 *   node tools/stage-capacitor.js
 */
var fs = require('fs');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var WWW = path.join(ROOT, 'www');

var FILES = ['index.html', 'pair.html', 'config.example.js', 'icon.png'];
var DIRS = ['js', 'css', 'assets', 'vendor', 'playlists'];

var STUB_LOCAL =
  '/** Staged empty overrides — credentials stay in device localStorage. */\n' +
  'window.CINEMA_CONFIG = window.CINEMA_CONFIG || {};\n';

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  mkdirp(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  mkdirp(dest);
  fs.readdirSync(src, { withFileTypes: true }).forEach(function (ent) {
    var from = path.join(src, ent.name);
    var to = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDir(from, to);
    else if (ent.isFile()) copyFile(from, to);
  });
}

function assertCleanWww() {
  // Must never have copied the real developer override.
  var rootLocal = path.join(ROOT, 'config.local.js');
  var wwwLocal = path.join(WWW, 'config.local.js');
  if (fs.existsSync(rootLocal) && fs.existsSync(wwwLocal)) {
    var rootBody = fs.readFileSync(rootLocal, 'utf8');
    var wwwBody = fs.readFileSync(wwwLocal, 'utf8');
    if (rootBody === wwwBody && rootBody !== STUB_LOCAL) {
      throw new Error('www/config.local.js matches developer config.local.js — refusing to ship secrets');
    }
  }
  if (!fs.existsSync(wwwLocal) || fs.readFileSync(wwwLocal, 'utf8') !== STUB_LOCAL) {
    throw new Error('www/config.local.js must be the empty staged stub');
  }
  if (fs.existsSync(path.join(WWW, '.env'))) {
    throw new Error('Refusing to ship .env in www/');
  }
}

function main() {
  rmrf(WWW);
  mkdirp(WWW);

  FILES.forEach(function (name) {
    var src = path.join(ROOT, name);
    if (!fs.existsSync(src)) {
      console.warn('skip missing file:', name);
      return;
    }
    copyFile(src, path.join(WWW, name));
  });

  DIRS.forEach(function (name) {
    var src = path.join(ROOT, name);
    if (!fs.existsSync(src)) {
      console.warn('skip missing dir:', name);
      return;
    }
    copyDir(src, path.join(WWW, name));
  });

  fs.writeFileSync(path.join(WWW, 'config.local.js'), STUB_LOCAL, 'utf8');
  assertCleanWww();

  console.log('Staged Capacitor www/ from', ROOT);
}

main();

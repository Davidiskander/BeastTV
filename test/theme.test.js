'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSandbox, loadScript } = require('./harness');

function loadThemeEnv() {
  const attrs = {};
  const sandbox = createSandbox({
    document: {
      documentElement: {
        setAttribute(name, value) {
          attrs[name] = value;
        },
        getAttribute(name) {
          return attrs[name] || null;
        },
      },
    },
  });
  loadScript('profiles.js', sandbox);
  loadScript('theme.js', sandbox);
  return { sandbox, attrs };
}

test('missing or unknown theme ids resolve to midnight-glacier', () => {
  const { sandbox } = loadThemeEnv();
  assert.equal(sandbox.CinemaTheme.resolveThemeId(''), 'midnight-glacier');
  assert.equal(sandbox.CinemaTheme.resolveThemeId('nope'), 'midnight-glacier');
  assert.equal(sandbox.CinemaTheme.resolveThemeId('aurora'), 'aurora');
});

test('saving a theme keeps unrelated profile fields', () => {
  const { sandbox, attrs } = loadThemeEnv();
  const profile = sandbox.CinemaProfiles.getActive() || sandbox.CinemaProfiles.load().profiles[0];
  sandbox.CinemaProfiles.setActive(profile.id);
  sandbox.CinemaProfiles.updateProfile(profile.id, function (p) {
    p.favorites = ['vod:1'];
    p.history = [{ streamId: '1', kind: 'vod' }];
  });
  sandbox.CinemaTheme.beginAppearance();
  sandbox.CinemaTheme.preview('velvet-ember');
  sandbox.CinemaTheme.saveSelected();
  const saved = sandbox.CinemaProfiles.getActive();
  assert.equal(saved.themeId, 'velvet-ember');
  assert.deepEqual(saved.favorites, ['vod:1']);
  assert.equal(saved.history[0].streamId, '1');
  assert.equal(attrs['data-theme'], 'velvet-ember');
});

test('each profile keeps its own theme', () => {
  const { sandbox } = loadThemeEnv();
  const first = sandbox.CinemaProfiles.load().profiles[0];
  sandbox.CinemaProfiles.setActive(first.id);
  const second = sandbox.CinemaProfiles.addProfile('Kids');
  sandbox.CinemaProfiles.setActive(first.id);
  sandbox.CinemaTheme.beginAppearance();
  sandbox.CinemaTheme.preview('aurora');
  sandbox.CinemaTheme.saveSelected();
  sandbox.CinemaProfiles.setActive(second.id);
  sandbox.CinemaTheme.bumpGeneration();
  sandbox.CinemaTheme.beginAppearance();
  sandbox.CinemaTheme.preview('crimson-noir');
  sandbox.CinemaTheme.saveSelected();

  sandbox.CinemaProfiles.setActive(first.id);
  sandbox.CinemaTheme.bumpGeneration();
  assert.equal(sandbox.CinemaTheme.savedThemeId(), 'aurora');

  sandbox.CinemaProfiles.setActive(second.id);
  sandbox.CinemaTheme.bumpGeneration();
  assert.equal(sandbox.CinemaTheme.savedThemeId(), 'crimson-noir');
});

test('invalid stored theme falls back without rewriting other fields', () => {
  const { sandbox, attrs } = loadThemeEnv();
  const profile = sandbox.CinemaProfiles.load().profiles[0];
  sandbox.CinemaProfiles.setActive(profile.id);
  sandbox.CinemaProfiles.updateProfile(profile.id, function (p) {
    p.themeId = 'obsolete-theme';
    p.favorites = ['vod:9'];
  });
  sandbox.CinemaTheme.bumpGeneration();
  assert.equal(sandbox.CinemaTheme.savedThemeId(), 'midnight-glacier');
  assert.equal(attrs['data-theme'], 'midnight-glacier');
  assert.deepEqual(sandbox.CinemaProfiles.getActive().favorites, ['vod:9']);
});

test('failed save keeps the previous theme and does not report success', () => {
  const { sandbox, attrs } = loadThemeEnv();
  const profile = sandbox.CinemaProfiles.load().profiles[0];
  sandbox.CinemaProfiles.setActive(profile.id);
  sandbox.CinemaTheme.beginAppearance();
  sandbox.CinemaTheme.preview('aurora');
  sandbox.__CINEMA_THEME_SAVE_FAIL__ = true;
  assert.throws(() => sandbox.CinemaTheme.saveSelected());
  assert.equal(sandbox.CinemaProfiles.getActive().themeId || 'midnight-glacier', 'midnight-glacier');
  assert.equal(attrs['data-theme'], 'aurora');
  sandbox.__CINEMA_THEME_SAVE_FAIL__ = false;
  sandbox.CinemaTheme.saveSelected();
  assert.equal(sandbox.CinemaProfiles.getActive().themeId, 'aurora');
});

test('stale generation after profile switch does not keep the previous preview', () => {
  const { sandbox, attrs } = loadThemeEnv();
  const first = sandbox.CinemaProfiles.load().profiles[0];
  sandbox.CinemaProfiles.setActive(first.id);
  const second = sandbox.CinemaProfiles.addProfile('Guest');
  sandbox.CinemaTheme.beginAppearance();
  sandbox.CinemaTheme.preview('velvet-ember');
  sandbox.CinemaProfiles.setActive(second.id);
  sandbox.CinemaTheme.bumpGeneration();
  assert.equal(attrs['data-theme'], 'midnight-glacier');
  assert.equal(sandbox.CinemaTheme.previewId(), null);
});

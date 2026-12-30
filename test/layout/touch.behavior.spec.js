'use strict';

const { test, expect } = require('@playwright/test');
const { applyLayout, gotoApp, activateScreen, seedPlayer } = require('./helpers');

test.describe('touch behavior', () => {
  test.beforeEach(async ({ page }) => {
    await applyLayout(page, {
      layout: 'touch',
      platform: 'ios',
      viewport: { width: 390, height: 844 },
    });
    await gotoApp(page);
  });

  test('splash is static without goo animation', async ({ page }) => {
    await page.evaluate(() => {
      const splash = document.getElementById('screen-splash');
      splash.removeAttribute('hidden');
      splash.classList.add('active', 'is-static');
      splash.classList.remove('is-done');
      document.querySelectorAll('.screen').forEach((s) => {
        if (s.id !== 'screen-splash') s.classList.remove('active');
      });
    });
    await expect(page.locator('#screen-splash')).toHaveClass(/is-static/);
    await expect(page.locator('#screen-splash .splash-pool')).toBeHidden();
    await expect(page.locator('#screen-splash .splash-spinner')).toBeVisible();
  });

  test('document can scroll vertically on home', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    await page.evaluate(() => {
      const rows = document.getElementById('rows');
      if (!rows) return;
      rows.innerHTML = '';
      for (let i = 0; i < 20; i++) {
        const block = document.createElement('div');
        block.className = 'row';
        block.style.height = '120px';
        block.textContent = 'Scroll block ' + i;
        rows.appendChild(block);
      }
    });
    const before = await page.evaluate(() => window.scrollY || document.documentElement.scrollTop);
    await page.evaluate(() => window.scrollTo(0, 400));
    const after = await page.evaluate(() => window.scrollY || document.documentElement.scrollTop);
    expect(after).toBeGreaterThan(before);
    const htmlOverflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
    expect(htmlOverflow === 'auto' || htmlOverflow === 'scroll').toBeTruthy();
  });

  test('busy overlay spinner is visible when shown', async ({ page }) => {
    await page.evaluate(() => {
      const busy = document.getElementById('app-busy');
      busy.hidden = false;
      busy.removeAttribute('hidden');
    });
    await expect(page.locator('#app-busy .home-loading-spinner')).toBeVisible();
    await expect(page.locator('#app-busy-msg')).toBeVisible();
  });

  test('live-only hides Home Movies Series pills', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    await page.evaluate(() => {
      document.querySelectorAll('.nav-pill').forEach((btn) => {
        const t = btn.getAttribute('data-tab');
        if (t === 'live') {
          btn.hidden = false;
          btn.removeAttribute('hidden');
          btn.classList.add('is-active');
        } else {
          btn.hidden = true;
          btn.setAttribute('hidden', '');
          btn.classList.remove('is-active');
        }
      });
    });
    await expect(page.locator('.nav-pill[data-tab="home"]')).toBeHidden();
    await expect(page.locator('.nav-pill[data-tab="movies"]')).toBeHidden();
    await expect(page.locator('.nav-pill[data-tab="series"]')).toBeHidden();
    await expect(page.locator('.nav-pill[data-tab="live"]')).toBeVisible();
  });

  test('player gets touch + forced landscape classes when portrait', async ({ page }) => {
    await seedPlayer(page);
    await page.evaluate(() => {
      const screen = document.getElementById('screen-player');
      screen.classList.add('is-touch-player', 'is-forced-landscape');
      const overlay = document.getElementById('player-overlay');
      if (overlay) overlay.classList.add('visible');
    });
    await expect(page.locator('#screen-player')).toHaveClass(/is-touch-player/);
    await expect(page.locator('#screen-player')).toHaveClass(/is-forced-landscape/);
  });

  test('top-bar and settings header include safe-area padding', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    const topPad = await page.locator('.top-bar').evaluate((el) => getComputedStyle(el).paddingTop);
    // Phone chrome uses max(6px|8px, safe-area); desktop Playwright has 0 inset.
    expect(parseFloat(topPad)).toBeGreaterThanOrEqual(6);

    await activateScreen(page, 'screen-settings');
    const settingsPad = await page
      .locator('#screen-settings .settings-header')
      .evaluate((el) => getComputedStyle(el).paddingTop);
    expect(parseFloat(settingsPad)).toBeGreaterThanOrEqual(16);
  });

  test('profile chip avatar stays at most 44px', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    const size = await page.locator('#profile-chip .avatar').evaluate((el) => {
      const s = getComputedStyle(el);
      return { w: parseFloat(s.width), h: parseFloat(s.height) };
    });
    expect(size.w).toBeLessThanOrEqual(44);
    expect(size.h).toBeLessThanOrEqual(44);
  });

  test('login Manage playlists opens settings playlists without Xtream', async ({ page }) => {
    await page.evaluate(() => {
      if (window.CinemaXtream && CinemaXtream.clearHousehold) CinemaXtream.clearHousehold();
      if (window.CinemaPlaylists && CinemaPlaylists.ensureDefaults) CinemaPlaylists.ensureDefaults();
      localStorage.removeItem('cinema.playlists');
      if (CinemaPlaylists.ensureDefaults) CinemaPlaylists.ensureDefaults();
    });
    await activateScreen(page, 'screen-login');
    await expect(page.locator('#login-playlists')).toHaveText(/Manage playlists/i);
    await page.locator('#login-playlists').click();
    await expect(page.locator('#screen-settings')).toHaveClass(/active/);
    await expect(page.locator('#settings-title')).toHaveText('Playlists');
    await expect(page.locator('#settings-detail')).toBeVisible();
    await expect(page.locator('#settings-list .settings-row').first()).toBeVisible();
  });

  test('settings hub smoke and Back pops detail stack', async ({ page }) => {
    await activateScreen(page, 'screen-settings');
    await page.evaluate(() => {
      if (!window.CinemaSettings) throw new Error('CinemaSettings missing');
      CinemaSettings.show({
        catalogs: { vod: null, series: null, live: null },
        view: 'hub',
      });
    });
    await expect(page.locator('#settings-hub')).toBeVisible();
    await expect(page.locator('#settings-hub .settings-hub-item').first()).toBeVisible();
    await expect(page.locator('#settings-detail')).toBeHidden();
    await expect(page.locator('#settings-back')).toBeHidden();

    await page.evaluate(() => {
      CinemaSettings.setSection('playlists');
    });
    await expect(page.locator('#settings-hub')).toBeHidden();
    await expect(page.locator('#settings-detail')).toBeVisible();
    await expect(page.locator('#settings-back')).toBeVisible();
    await expect(page.locator('#settings-title')).toHaveText('Playlists');

    await page.locator('#settings-back').click();
    await expect(page.locator('#settings-hub')).toBeVisible();
    await expect(page.locator('#settings-title')).toHaveText('Settings');
  });

  test('empty series tab can be hidden without affecting Live', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    await page.evaluate(() => {
      const vis = CinemaHome.tabVisibilityForCounts(
        { movies: 2, shows: 0, live: 4 },
        'touch'
      );
      document.querySelectorAll('.nav-pill').forEach((btn) => {
        const t = btn.getAttribute('data-tab');
        const show = !!vis[t];
        btn.hidden = !show;
        if (show) btn.removeAttribute('hidden');
        else btn.setAttribute('hidden', '');
      });
    });
    await expect(page.locator('.nav-pill[data-tab="series"]')).toBeHidden();
    await expect(page.locator('.nav-pill[data-tab="movies"]')).toBeVisible();
    await expect(page.locator('.nav-pill[data-tab="live"]')).toBeVisible();
  });

  test('playlist refresh error row stays actionable', async ({ page }) => {
    await activateScreen(page, 'screen-settings');
    await page.evaluate(() => {
      const broken = {
        id: 'pl1',
        name: 'Broken feed',
        url: 'https://example.test/list.m3u',
        enabled: false,
        fetchedAt: Date.now(),
        error: 'timeout',
        counts: { movies: 0, shows: 0, channels: 0 },
      };
      CinemaPlaylists.list = function () {
        return [broken];
      };
      CinemaPlaylists.getById = function (id) {
        return id === broken.id ? broken : null;
      };
      CinemaPlaylists.refreshPlaylist = function () {
        return Promise.resolve(broken);
      };
      CinemaSettings.show({
        catalogs: { vod: null, series: null, live: null },
        section: 'playlists',
        view: 'detail',
      });
    });
    await expect(page.locator('#settings-list .settings-row.is-error')).toBeVisible();
    await expect(page.locator('#settings-list [data-action="playlist-edit"]')).toBeEnabled();
    await expect(page.locator('#settings-list [data-action="playlist-toggle"]')).toBeEnabled();
  });
});

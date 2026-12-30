'use strict';

const { test, expect } = require('@playwright/test');
const { applyLayout, gotoApp, activateScreen, seedPlayer } = require('./helpers');

test.describe('tv behavior', () => {
  test.beforeEach(async ({ page }) => {
    await applyLayout(page, {
      layout: 'tv',
      platform: 'tizen',
      viewport: { width: 1920, height: 1080 },
    });
    await gotoApp(page);
  });

  test('splash keeps liquid pool markup for animation', async ({ page }) => {
    await page.evaluate(() => {
      const splash = document.getElementById('screen-splash');
      splash.removeAttribute('hidden');
      splash.classList.add('active');
      splash.classList.remove('is-static', 'is-done');
      document.querySelectorAll('.screen').forEach((s) => {
        if (s.id !== 'screen-splash') s.classList.remove('active');
      });
    });
    await expect(page.locator('#screen-splash')).not.toHaveClass(/is-static/);
    await expect(page.locator('#screen-splash .splash-pool')).toBeAttached();
    await expect(page.locator('#screen-splash .splash-pool .blob').first()).toBeAttached();
  });

  test('all four primary tabs stay available', async ({ page }) => {
    await activateScreen(page, 'screen-home');
    await expect(page.locator('.nav-pill[data-tab="home"]')).toBeVisible();
    await expect(page.locator('.nav-pill[data-tab="movies"]')).toBeVisible();
    await expect(page.locator('.nav-pill[data-tab="series"]')).toBeVisible();
    await expect(page.locator('.nav-pill[data-tab="live"]')).toBeVisible();
  });

  test('player is not force-rotated', async ({ page }) => {
    await seedPlayer(page);
    await expect(page.locator('#screen-player')).not.toHaveClass(/is-forced-landscape/);
    const transform = await page.locator('#screen-player').evaluate((el) => getComputedStyle(el).transform);
    expect(transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)').toBeTruthy();
  });

  test('appearance focus does not preview, save persists, back restores', async ({ page }) => {
    await page.evaluate(() => {
      const doc = CinemaProfiles.load();
      const profile = doc.profiles[0];
      CinemaProfiles.setActive(profile.id);
      CinemaTheme.bumpGeneration();
    });
    await page.evaluate(() => {
      document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
      document.getElementById('screen-settings').classList.add('active');
      CinemaSettings.show({ section: 'appearance', view: 'detail' });
    });
    await expect(page.locator('.theme-card')).toHaveCount(4);
    await expect(page.locator('.theme-card.is-current')).toContainText('Midnight Glacier');
    await page.locator('.theme-card[data-theme-id="crimson-noir"]').focus();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight-glacier');
    await page.locator('.theme-card[data-theme-id="crimson-noir"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'crimson-noir');
    await expect(page.locator('.theme-card.is-selected')).toContainText('Crimson Noir');
    await page.evaluate(() => CinemaSettings.back());
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight-glacier');

    await page.evaluate(() => {
      CinemaSettings.show({ section: 'appearance', view: 'detail' });
    });
    await page.locator('.theme-card[data-theme-id="aurora"]').click();
    await page.locator('#theme-save').click();
    await expect(page.locator('#theme-status')).toHaveText('Theme saved');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'aurora');
    const stored = await page.evaluate(() => CinemaProfiles.getActive().themeId);
    expect(stored).toBe('aurora');
  });
});

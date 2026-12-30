'use strict';

const { test, expect } = require('@playwright/test');
const { applyLayout, gotoApp, activateScreen } = require('./helpers');

const FIXTURE = {
  vod: {
    kind: 'vod',
    fetchedAt: 1,
    streams: [
      {
        kind: 'vod',
        id: 'v1',
        name: 'The Matrix',
        categoryId: 'a',
        categoryName: 'Action',
        poster: '',
        rating: 9,
      },
      {
        kind: 'vod',
        id: 'v2',
        name: 'Amélie',
        categoryId: 'd',
        categoryName: 'Drama',
        poster: '',
        rating: 8,
      },
    ],
    byId: {},
  },
  series: {
    kind: 'series',
    fetchedAt: 1,
    streams: [
      {
        kind: 'series',
        id: 's1',
        name: 'Dark',
        categoryId: 'm',
        categoryName: 'Mystery',
        poster: '',
        rating: 8.5,
      },
    ],
    byId: {},
  },
  live: {
    kind: 'live',
    fetchedAt: 1,
    streams: [
      {
        kind: 'live',
        id: 'l1',
        name: 'UK| BBC One HD',
        num: 101,
        categoryId: 'n',
        categoryName: 'News',
        poster: '',
        rating: 0,
      },
    ],
    byId: {},
  },
};

FIXTURE.vod.streams.forEach((s) => {
  FIXTURE.vod.byId[s.id] = s;
});
FIXTURE.series.streams.forEach((s) => {
  FIXTURE.series.byId[s.id] = s;
});
FIXTURE.live.streams.forEach((s) => {
  FIXTURE.live.byId[s.id] = s;
});

async function openSearch(page) {
  await activateScreen(page, 'screen-home');
  await page.evaluate((fixture) => {
    window.CinemaHome.getCatalogs = function () {
      return fixture;
    };
    window.CinemaSearch.catalogsUpdated();
  }, FIXTURE);
  await page.locator('#search-btn').click();
  await expect(page.locator('#search-modal')).toBeVisible();
}

test.describe('search overlay', () => {
  test.beforeEach(async ({ page }) => {
    await applyLayout(page, {
      layout: 'tv',
      platform: 'tizen',
      viewport: { width: 1920, height: 1080 },
    });
    await gotoApp(page);
  });

  test('shows filters, top picks, and ranked matches', async ({ page }) => {
    await openSearch(page);
    await expect(page.locator('#search-filters [data-kind="vod"]')).toBeVisible();
    await expect(page.locator('#search-status')).toHaveText('Top picks');
    await page.locator('#search-input').fill('matrix');
    await expect(page.locator('#search-results .search-hit')).toHaveCount(1);
    await expect(page.locator('#search-results .search-hit .name')).toContainText('Matrix');
    await page.locator('#search-filters [data-kind="live"]').click();
    await expect(page.locator('#search-status')).toContainText('No matches');
    await page.locator('#search-input').fill('bbc');
    await expect(page.locator('#search-results .search-hit')).toHaveCount(1);
    await expect(page.locator('#search-results .search-hit')).toHaveClass(/is-live/);
  });
});

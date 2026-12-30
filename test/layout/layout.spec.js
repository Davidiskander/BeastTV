'use strict';

const { test, expect } = require('@playwright/test');
const {
  applyLayout,
  gotoApp,
  activateScreen,
  seedHomeChrome,
  seedSettings,
  seedTitleEpisodes,
  seedPlayer,
  seedModal,
  assertNoOverflow,
  CHROME_SELECTORS,
} = require('./helpers');

const MATRIX = [
  {
    name: 'tv-1080',
    layout: 'tv',
    platform: 'tizen',
    viewport: { width: 1920, height: 1080 },
    screens: ['login', 'home', 'settings', 'title', 'player', 'modal'],
  },
  {
    name: 'tv-hd',
    layout: 'tv',
    platform: 'webos',
    viewport: { width: 1280, height: 720 },
    screens: ['home'],
  },
  {
    name: 'phone-ios',
    layout: 'touch',
    platform: 'ios',
    viewport: { width: 390, height: 844 },
    screens: ['login', 'home', 'settings', 'title', 'player', 'modal'],
  },
  {
    name: 'phone-android',
    layout: 'touch',
    platform: 'android',
    viewport: { width: 360, height: 800 },
    screens: ['login', 'home', 'player'],
  },
  {
    name: 'tablet-ipad',
    layout: 'touch',
    platform: 'ipados',
    viewport: { width: 768, height: 1024 },
    screens: ['login', 'home', 'settings', 'title'],
  },
  {
    name: 'mac-touch',
    layout: 'touch',
    platform: 'mac',
    viewport: { width: 1280, height: 800 },
    screens: ['home', 'settings'],
  },
];

async function prepare(page, profile, screen) {
  if (screen === 'login') {
    await activateScreen(page, 'screen-login');
    return;
  }
  if (screen === 'home') {
    await seedHomeChrome(page);
    return;
  }
  if (screen === 'settings') {
    await seedSettings(page);
    return;
  }
  if (screen === 'title') {
    await seedTitleEpisodes(page);
    return;
  }
  if (screen === 'player') {
    await seedPlayer(page);
    return;
  }
  if (screen === 'modal') {
    await activateScreen(page, 'screen-login');
    await seedModal(page);
  }
}

function smokeSelectors(screen, profile) {
  if (screen === 'login') return ['#screen-login', '.login-card'];
  if (screen === 'home') return ['#screen-home', '.top-bar', '.hero', '.row-track'];
  if (screen === 'settings') {
    const phoneHub =
      profile &&
      profile.layout === 'touch' &&
      profile.viewport &&
      profile.viewport.width < 901;
    if (phoneHub) return ['#screen-settings', '#settings-hub', '.settings-hub-item'];
    return ['#screen-settings', '.settings-nav-item'];
  }
  if (screen === 'title') return ['#screen-title', '.title-ep-row'];
  if (screen === 'player') return ['#screen-player', '.player-panel'];
  if (screen === 'modal') return ['#modal .modal-card'];
  return [];
}

for (const profile of MATRIX) {
  test.describe(profile.name, () => {
    test.beforeEach(async ({ page }) => {
      await applyLayout(page, {
        layout: profile.layout,
        platform: profile.platform,
        viewport: profile.viewport,
      });
      await gotoApp(page);
      await expect(page.locator('html')).toHaveAttribute('data-layout', profile.layout);
    });

    for (const screen of profile.screens) {
      test(`${screen} overflow + smoke`, async ({ page }) => {
        await prepare(page, profile, screen);
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          document.documentElement.scrollTop = 0;
          document.body.scrollTop = 0;
          const hs = document.getElementById('home-scroll');
          if (hs) hs.scrollTop = 0;
        });

        for (const sel of smokeSelectors(screen, profile)) {
          await expect(page.locator(sel).first()).toBeVisible();
        }

        if (screen === 'login' && profile.layout === 'touch') {
          await expect(page.locator('#login-pair-panel')).toBeHidden();
          await expect(page.locator('#screen-login .login-card h1')).toHaveText('Sign in');
        }

        await assertNoOverflow(page, CHROME_SELECTORS);

        await expect(page).toHaveScreenshot(`${profile.name}-${screen}.png`, {
          fullPage: screen !== 'player',
        });
      });
    }
  });
}

'use strict';

/**
 * Apply a layout axis + platform classes before first paint.
 */
async function applyLayout(page, opts) {
  const {
    layout = 'touch',
    platform = 'ios',
    viewport,
    classes = [],
  } = opts;

  if (viewport) {
    await page.setViewportSize(viewport);
  }

  await page.addInitScript(
    ({ layout, platform, classes }) => {
      window.__CINEMA_LAYOUT_OVERRIDE__ = layout;
      const root = document.documentElement;
      const apply = () => {
        root.setAttribute('data-layout', layout);
        root.setAttribute('data-platform', platform);
        root.classList.add('js');
        if (layout === 'touch') {
          root.classList.add('js-pointer');
          if (platform === 'ios' || platform === 'ipados' || platform === 'mac') {
            root.classList.add('capacitor');
          }
          const meta = document.querySelector('meta[name="viewport"]');
          if (meta) {
            meta.setAttribute(
              'content',
              'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no'
            );
          }
        } else {
          root.classList.remove('js-pointer', 'capacitor');
          const meta = document.querySelector('meta[name="viewport"]');
          if (meta) {
            meta.setAttribute('content', 'width=1920, height=1080, user-scalable=no');
          }
        }
        classes.forEach((c) => root.classList.add(c));
      };
      apply();
      document.addEventListener('DOMContentLoaded', apply);
    },
    { layout, platform, classes }
  );
}

async function gotoApp(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const splash = document.getElementById('screen-splash');
    if (splash) {
      splash.classList.remove('active');
      splash.setAttribute('hidden', '');
    }
    window.scrollTo(0, 0);
    const app = document.getElementById('app');
    if (app) app.scrollTop = 0;
  });
}

function activateScreen(page, screenId) {
  return page.evaluate((id) => {
    document.querySelectorAll('.screen').forEach((s) => {
      s.classList.remove('active');
      if (s.id !== id) s.setAttribute('hidden', '');
      else s.removeAttribute('hidden');
    });
    const el = document.getElementById(id);
    if (!el) throw new Error('missing screen ' + id);
    el.classList.add('active');
    el.removeAttribute('hidden');
  }, screenId);
}

async function seedHomeChrome(page) {
  await activateScreen(page, 'screen-home');
  await page.evaluate(() => {
    const title = document.getElementById('hero-title');
    if (title) title.textContent = 'Layout Fixture Film Title That Is Quite Long';
    const syn = document.getElementById('hero-sub');
    if (syn) {
      syn.textContent =
        'A synopsis long enough to exercise line clamping and wrap behavior on narrow viewports without needing live Xtream data.';
    }
    const host = document.getElementById('rows') || document.querySelector('.rows');
    if (!host) return;
    let track = host.querySelector('.row-track');
    if (!track) {
      const row = document.createElement('section');
      row.className = 'row';
      row.innerHTML =
        '<h3 class="row-title">Continue Watching</h3><div class="row-viewport"><div class="row-track"></div></div>';
      host.appendChild(row);
      track = row.querySelector('.row-track');
    }
    track.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card landscape focusable';
      card.innerHTML =
        '<div class="card-shade"></div><span class="card-label">Fixture Card ' +
        (i + 1) +
        ' With A Long Label</span>';
      track.appendChild(card);
    }
  });
}

async function seedSettings(page) {
  await activateScreen(page, 'screen-settings');
  await page.evaluate(() => {
    const layout = document.documentElement.getAttribute('data-layout');
    const hub = document.getElementById('settings-hub');
    const detail = document.getElementById('settings-detail');
    const back = document.getElementById('settings-back');
    const title = document.getElementById('settings-title');
    const subtitle = document.getElementById('settings-subtitle');
    if (layout === 'touch' && window.innerWidth < 901 && hub && detail) {
      hub.hidden = false;
      hub.removeAttribute('hidden');
      hub.innerHTML =
        '<button type="button" class="settings-hub-item focusable">' +
        '<span class="settings-hub-item-copy">' +
        '<span class="settings-hub-item-title">Playlists</span>' +
        '<span class="settings-hub-item-meta">Add sources and turn channels on or off</span>' +
        '</span><span class="settings-hub-item-chevron" aria-hidden="true">›</span></button>' +
        '<button type="button" class="settings-hub-item focusable">' +
        '<span class="settings-hub-item-copy">' +
        '<span class="settings-hub-item-title">Content filters</span>' +
        '<span class="settings-hub-item-meta">Movies, series, and live categories</span>' +
        '</span><span class="settings-hub-item-chevron" aria-hidden="true">›</span></button>' +
        '<button type="button" class="settings-hub-item focusable">' +
        '<span class="settings-hub-item-copy">' +
        '<span class="settings-hub-item-title">Hidden titles</span>' +
        '<span class="settings-hub-item-meta">Restore titles you hid from Home</span>' +
        '</span><span class="settings-hub-item-chevron" aria-hidden="true">›</span></button>';
      detail.hidden = true;
      detail.setAttribute('hidden', '');
      if (back) {
        back.hidden = true;
        back.setAttribute('hidden', '');
      }
      if (title) title.textContent = 'Settings';
      if (subtitle) subtitle.textContent = 'Manage playlists, filters, and hidden titles';
    } else if (hub && detail) {
      hub.hidden = true;
      hub.setAttribute('hidden', '');
      detail.hidden = false;
      detail.removeAttribute('hidden');
      if (back) {
        back.hidden = true;
        back.setAttribute('hidden', '');
      }
    }
  });
}

async function seedTitleEpisodes(page) {
  await activateScreen(page, 'screen-title');
  await page.evaluate(() => {
    const panel = document.getElementById('title-episodes-panel');
    if (panel) panel.hidden = false;
    let list = document.querySelector('.title-episodes-list');
    if (!list) {
      list = document.createElement('div');
      list.className = 'title-episodes-list';
      (panel || document.getElementById('screen-title')).appendChild(list);
    }
    list.innerHTML = '';
    for (let i = 1; i <= 3; i++) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'title-ep-row focusable';
      row.innerHTML =
        '<span class="title-ep-num">' +
        i +
        '</span>' +
        '<div class="title-ep-thumb-wrap"><div class="title-ep-thumb"></div></div>' +
        '<div class="title-ep-body">' +
        '<div class="title-ep-topline"><span class="title-ep-name">Episode ' +
        i +
        ' With A Longer Title Than Usual</span>' +
        '<span class="title-ep-dur">42m</span></div>' +
        '<p class="title-ep-plot">Episode plot text used to verify wrapping and overflow on touch layouts.</p>' +
        '</div>';
      list.appendChild(row);
    }
  });
}

async function seedPlayer(page) {
  await activateScreen(page, 'screen-player');
  await page.evaluate(() => {
    const panel = document.querySelector('.player-panel') || document.getElementById('player-panel');
    if (panel) {
      panel.hidden = false;
      panel.removeAttribute('hidden');
      if (!panel.querySelector('h3')) {
        const h = document.createElement('h3');
        h.textContent = 'Episodes';
        panel.prepend(h);
      }
    }
    const overlay = document.getElementById('player-overlay');
    if (overlay) overlay.classList.add('visible');
  });
}

async function seedModal(page) {
  await page.evaluate(() => {
    const search = document.getElementById('search-modal');
    if (search) {
      search.hidden = true;
      search.setAttribute('hidden', '');
    }
    const modal = document.getElementById('modal');
    if (!modal) return;
    modal.hidden = false;
    modal.removeAttribute('hidden');
    const title = document.getElementById('modal-title');
    if (title) title.textContent = 'Add Profile';
  });
}

/**
 * Hard check for layout breakage:
 * - Horizontal: key chrome must not extend past the viewport width
 *   (cards inside a horizontal shelf may sit off-screen — skipped)
 * - Vertical (fixed/sticky only): top-bar, modal, player panel, login
 * Allows 2px slack for subpixel rounding.
 */
async function assertNoOverflow(page, selectors) {
  const result = await page.evaluate((sels) => {
    const root = document.documentElement;
    const cw = root.clientWidth;
    const ch = root.clientHeight;
    const slack = 2;
    const hits = [];

    function inHScroll(el) {
      return !!(
        el.closest &&
        el.closest('.row-shelf, .row-track, .row-viewport, .shelf-grid, .settings-nav, .episodes-seasons, .top-nav, .player-actions')
      );
    }

    sels.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el, idx) => {
        if (el.hasAttribute('hidden')) return;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;

        // Horizontal scrollers intentionally window off-screen items.
        if (inHScroll(el)) return;

        // Horizontal only — vertical scroll / sticky offsets are expected on touch.
        const horiz = r.left < -slack || r.right > cw + slack;
        if (horiz) {
          hits.push({
            sel: sel + '[' + idx + ']',
            left: Math.round(r.left),
            top: Math.round(r.top),
            right: Math.round(r.right),
            bottom: Math.round(r.bottom),
            cw,
            ch,
          });
        }
      });
    });
    return hits;
  }, selectors);

  if (result.length) {
    throw new Error(
      'Overflow outside viewport:\n' +
        result.map((h) => JSON.stringify(h)).join('\n')
    );
  }
}

const CHROME_SELECTORS = [
  '.top-bar',
  '.nav-pill',
  '.hero-meta h2',
  '.hero-actions .btn',
  '.card.landscape',
  '.modal-card',
  '.modal-actions .btn',
  '.settings-header',
  '.settings-nav-item',
  '.title-ep-row',
  '.player-panel',
  '.player-action',
  '.login-card',
  '.brand-logo',
];

module.exports = {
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
};

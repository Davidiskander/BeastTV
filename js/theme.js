(function (global) {
  const DEFAULT_THEME = 'midnight-glacier';
  const THEMES = [
    {
      id: 'midnight-glacier',
      name: 'Midnight Glacier',
      description: 'Cool navy glass with icy cyan highlights.',
      background: '#080F1C',
      glass: '#B9D9F5',
      text: '#F4F8FC',
      accent: '#5CE1FF',
    },
    {
      id: 'velvet-ember',
      name: 'Velvet Ember',
      description: 'Smoked rose glass with warm coral highlights.',
      background: '#160D16',
      glass: '#F2CADC',
      text: '#FFF5F2',
      accent: '#FF956B',
    },
    {
      id: 'aurora',
      name: 'Aurora',
      description: 'Violet glass with fresh mint highlights.',
      background: '#0E0C20',
      glass: '#D2C9FF',
      text: '#F7F5FF',
      accent: '#83F5BF',
    },
    {
      id: 'crimson-noir',
      name: 'Crimson Noir',
      description: 'Deep burgundy glass with ruby-red highlights.',
      background: '#17090F',
      glass: '#EFA7B7',
      text: '#FFF4F6',
      accent: '#FF526B',
    },
  ];

  const IDS = THEMES.map(function (t) {
    return t.id;
  });

  let generation = 0;
  let previewId = null;
  let appearanceOpen = false;
  let lastSaveError = '';

  function resolveThemeId(raw) {
    const id = String(raw || '');
    return IDS.indexOf(id) >= 0 ? id : DEFAULT_THEME;
  }

  function themeById(id) {
    const resolved = resolveThemeId(id);
    for (let i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === resolved) return THEMES[i];
    }
    return THEMES[0];
  }

  function applyVisual(id) {
    const resolved = resolveThemeId(id);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('data-theme', resolved);
    }
    return resolved;
  }

  function savedThemeId() {
    if (!global.CinemaProfiles || !CinemaProfiles.getActive) return DEFAULT_THEME;
    const profile = CinemaProfiles.getActive();
    if (!profile) return DEFAULT_THEME;
    return resolveThemeId(profile.themeId);
  }

  function activeVisualId() {
    return previewId ? resolveThemeId(previewId) : savedThemeId();
  }

  function applySaved() {
    previewId = null;
    return applyVisual(savedThemeId());
  }

  function bumpGeneration() {
    generation += 1;
    previewId = null;
    appearanceOpen = false;
    lastSaveError = '';
    applySaved();
    return generation;
  }

  function beginAppearance() {
    if (!appearanceOpen) {
      previewId = null;
      lastSaveError = '';
    }
    appearanceOpen = true;
    applyVisual(activeVisualId());
  }

  function preview(id) {
    if (!appearanceOpen) beginAppearance();
    previewId = resolveThemeId(id);
    applyVisual(previewId);
    return previewId;
  }

  function cancelPreview() {
    previewId = null;
    lastSaveError = '';
    applyVisual(savedThemeId());
  }

  function endAppearance(keepSaved) {
    appearanceOpen = false;
    if (!keepSaved) cancelPreview();
    else {
      previewId = null;
      applyVisual(savedThemeId());
    }
  }

  function saveSelected() {
    const gen = generation;
    const profile = global.CinemaProfiles && CinemaProfiles.getActive && CinemaProfiles.getActive();
    if (!profile) {
      lastSaveError = 'Choose a profile before saving a theme.';
      throw new Error(lastSaveError);
    }
    const next = resolveThemeId(previewId || savedThemeId());
    try {
      if (global.__CINEMA_THEME_SAVE_FAIL__) {
        throw new Error('Could not save theme.');
      }
      CinemaProfiles.updateProfile(profile.id, function (p) {
        p.themeId = next;
      });
    } catch (err) {
      lastSaveError = (err && err.message) || 'Could not save theme.';
      applyVisual(previewId || savedThemeId());
      throw err;
    }
    if (gen !== generation) {
      return savedThemeId();
    }
    const still = CinemaProfiles.getActive();
    if (!still || still.id !== profile.id) {
      return savedThemeId();
    }
    previewId = null;
    lastSaveError = '';
    applyVisual(next);
    return next;
  }

  function bootFromStorage() {
    try {
      const raw = global.localStorage && localStorage.getItem('cinema.profiles');
      if (!raw) {
        applyVisual(DEFAULT_THEME);
        return DEFAULT_THEME;
      }
      const doc = JSON.parse(raw);
      if (!doc || !doc.activeProfileId || !Array.isArray(doc.profiles)) {
        applyVisual(DEFAULT_THEME);
        return DEFAULT_THEME;
      }
      for (let i = 0; i < doc.profiles.length; i++) {
        if (doc.profiles[i] && doc.profiles[i].id === doc.activeProfileId) {
          return applyVisual(doc.profiles[i].themeId);
        }
      }
    } catch (e) {
      /* fall through */
    }
    return applyVisual(DEFAULT_THEME);
  }

  bootFromStorage();

  global.CinemaTheme = {
    DEFAULT_THEME: DEFAULT_THEME,
    THEMES: THEMES,
    resolveThemeId: resolveThemeId,
    themeById: themeById,
    applyVisual: applyVisual,
    savedThemeId: savedThemeId,
    activeVisualId: activeVisualId,
    applySaved: applySaved,
    bumpGeneration: bumpGeneration,
    generation: function () {
      return generation;
    },
    beginAppearance: beginAppearance,
    preview: preview,
    cancelPreview: cancelPreview,
    endAppearance: endAppearance,
    saveSelected: saveSelected,
    previewId: function () {
      return previewId;
    },
    lastSaveError: function () {
      return lastSaveError;
    },
    bootFromStorage: bootFromStorage,
  };
})(typeof window !== 'undefined' ? window : globalThis);

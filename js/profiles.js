(function (global) {
  const STORAGE_KEY = 'cinema.profiles';
  const COLORS = [
    '#ff7a12',
    '#1a73e8',
    '#34a853',
    '#f9ab00',
    '#a142f4',
    '#ff6d00',
    '#00bcd4',
    '#e91e63',
  ];

  function uid() {
    return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeProfile(p, i) {
    return {
      id: p.id || uid(),
      name: p.name || ('Profile ' + (i + 1)),
      color: p.color || COLORS[i % COLORS.length],
      favorites: Array.isArray(p.favorites) ? p.favorites.map(String) : [],
      history: Array.isArray(p.history) ? p.history : [],
      hiddenCategories: Array.isArray(p.hiddenCategories) ? p.hiddenCategories.map(String) : [],
      hiddenItems: Array.isArray(p.hiddenItems) ? p.hiddenItems.map(String) : [],
      themeId: p.themeId ? String(p.themeId) : '',
      subtitlesOn: !!p.subtitlesOn,
    };
  }

  function normalizeGlobalLists(doc) {
    doc.globalHiddenCategories = Array.isArray(doc.globalHiddenCategories)
      ? doc.globalHiddenCategories.map(String)
      : [];
    doc.globalHiddenItems = Array.isArray(doc.globalHiddenItems)
      ? doc.globalHiddenItems.map(String)
      : [];
    return doc;
  }

  function defaultDoc() {
    return normalizeGlobalLists({
      activeProfileId: null,
      profiles: [
        {
          id: uid(),
          name: 'Adult',
          color: COLORS[0],
          favorites: [],
          history: [],
          hiddenCategories: [],
          hiddenItems: [],
          themeId: 'midnight-glacier',
          subtitlesOn: false,
        },
      ],
      globalHiddenCategories: [],
      globalHiddenItems: [],
    });
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const doc = defaultDoc();
        save(doc);
        return doc;
      }
      const doc = JSON.parse(raw);
      if (!doc.profiles || !Array.isArray(doc.profiles) || !doc.profiles.length) {
        const fresh = defaultDoc();
        save(fresh);
        return fresh;
      }
      doc.profiles = doc.profiles.map(normalizeProfile);
      return normalizeGlobalLists(doc);
    } catch (e) {
      const doc = defaultDoc();
      save(doc);
      return doc;
    }
  }

  function save(doc) {
    normalizeGlobalLists(doc);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  }

  function updateGlobal(mutator) {
    const doc = load();
    mutator(doc);
    save(doc);
    return doc;
  }

  function getActive() {
    const doc = load();
    if (!doc.activeProfileId) return null;
    return (
      doc.profiles.find(function (p) {
        return p.id === doc.activeProfileId;
      }) || null
    );
  }

  function setActive(profileId) {
    const doc = load();
    const found = doc.profiles.find(function (p) {
      return p.id === profileId;
    });
    if (!found) throw new Error('Profile not found');
    doc.activeProfileId = profileId;
    save(doc);
    return found;
  }

  function clearActive() {
    const doc = load();
    doc.activeProfileId = null;
    save(doc);
  }

  function addProfile(name) {
    const doc = load();
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Enter a profile name.');
    if (doc.profiles.length >= 8) throw new Error('Maximum of 8 profiles.');
    const profile = {
      id: uid(),
      name: trimmed.slice(0, 24),
      color: COLORS[doc.profiles.length % COLORS.length],
      favorites: [],
      history: [],
      hiddenCategories: [],
      hiddenItems: [],
      themeId: 'midnight-glacier',
      subtitlesOn: false,
    };
    doc.profiles.push(profile);
    save(doc);
    return profile;
  }

  function renameProfile(profileId, name) {
    const doc = load();
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('Enter a profile name.');
    const profile = doc.profiles.find(function (p) {
      return p.id === profileId;
    });
    if (!profile) throw new Error('Profile not found');
    profile.name = trimmed.slice(0, 24);
    save(doc);
    return profile;
  }

  function deleteProfile(profileId) {
    const doc = load();
    if (doc.profiles.length <= 1) throw new Error('At least one profile is required.');
    const idx = doc.profiles.findIndex(function (p) {
      return p.id === profileId;
    });
    if (idx < 0) throw new Error('Profile not found');
    doc.profiles.splice(idx, 1);
    if (doc.activeProfileId === profileId) doc.activeProfileId = null;
    save(doc);
  }

  function updateProfile(profileId, mutator) {
    const doc = load();
    const profile = doc.profiles.find(function (p) {
      return p.id === profileId;
    });
    if (!profile) throw new Error('Profile not found');
    mutator(profile);
    if (!Array.isArray(profile.hiddenCategories)) profile.hiddenCategories = [];
    if (!Array.isArray(profile.hiddenItems)) profile.hiddenItems = [];
    save(doc);
    return profile;
  }

  function initial(name) {
    const t = String(name || '?').trim();
    return (t.charAt(0) || '?').toUpperCase();
  }

  global.CinemaProfiles = {
    STORAGE_KEY: STORAGE_KEY,
    COLORS: COLORS,
    load: load,
    save: save,
    updateGlobal: updateGlobal,
    getActive: getActive,
    setActive: setActive,
    clearActive: clearActive,
    addProfile: addProfile,
    renameProfile: renameProfile,
    deleteProfile: deleteProfile,
    updateProfile: updateProfile,
    initial: initial,
  };
})(typeof window !== 'undefined' ? window : globalThis);

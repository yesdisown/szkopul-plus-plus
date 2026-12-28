/* szkopul++ — tiny chrome.storage wrapper shared by content scripts and popup. */
(function () {
  'use strict';

  const api = globalThis.browser && globalThis.browser.storage ? globalThis.browser : globalThis.chrome;
  const KEYS = {
    pins: 'szkpp.pins',
    todo: 'szkpp.todo',
    activity: 'szkpp.activity',
    contests: 'szkpp.contests',
    settings: 'szkpp.settings',
    contestStats: 'szkpp.contestStats',
    virtual: 'szkpp.virtual',
  };

  const DEFAULT_SETTINGS = {
    home: {
      enabled: true,
      elements: {
        logo: true,
        search: true,
        snow: true,
        heatmap: true,
        contests: true,
        todo: true,
      },
    },
    features: {
      todoButtons: true,
      solveCounts: true,
      opsec: false,
    },
    results: {
      showTaskResults: true,
      showSubmissionResults: true,
      showInitialResults: true,
    },
  };

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const home = source.home && typeof source.home === 'object' ? source.home : {};
    const sourceElements = home.elements && typeof home.elements === 'object' ? home.elements : {};
    const elements = {};
    for (const key of Object.keys(DEFAULT_SETTINGS.home.elements)) {
      elements[key] = sourceElements[key] !== false;
    }
    const features = source.features && typeof source.features === 'object' ? source.features : {};
    const results = source.results && typeof source.results === 'object' ? source.results : {};
    return {
      home: {
        enabled: home.enabled !== false,
        elements,
      },
      features: {
        todoButtons: features.todoButtons !== false,
        solveCounts: features.solveCounts !== false,
        opsec: features.opsec === true,
      },
      results: {
        showTaskResults: results.showTaskResults !== false,
        showSubmissionResults: results.showSubmissionResults !== false,
        showInitialResults: results.showInitialResults !== false,
      },
    };
  }

  function isContextValid() {
    try {
      return !!(api && api.runtime && api.runtime.id);
    } catch (err) {
      return false;
    }
  }

  function dayOfYear(date) {
    const start = Date.UTC(date.getFullYear(), 0, 1);
    const current = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((current - start) / 86400000) + 1;
  }

  function getEffectSeason(date) {
    const now = date || new Date();
    const month = now.getMonth();
    const day = now.getDate();
    if (dayOfYear(now) === 256) return 'programmer';
    if ((month === 11 && day === 31) || (month === 0 && day === 1)) return 'newyear';
    if ((month === 11 && day >= 20) || (month === 0 && day <= 6)) return 'snow';
    if ((month === 2 && day >= 20) || (month === 3 && day <= 10)) return 'spring';
    if ((month === 5 && day >= 20) || (month === 6 && day <= 15)) return 'summer';
    if ((month === 8 && day >= 22) || (month === 9 && day <= 15)) return 'autumn';
    return '';
  }

  function isSnowSeason(date) {
    return getEffectSeason(date) === 'snow';
  }

  function isEffectSeason(date) {
    return getEffectSeason(date) !== '';
  }

  function isInvalidatedError(err) {
    const text = String((err && (err.message || err)) || '');
    return /Extension context invalidated|Extension context is invalid|message port closed|Could not establish connection/i.test(
      text
    );
  }

  async function read(name, fallback = []) {
    if (!isContextValid()) return fallback;
    try {
      const key = KEYS[name] || name;
      const data = await api.storage.local.get(key);
      const value = data[key];
      return value === undefined ? fallback : value;
    } catch (err) {
      if (isInvalidatedError(err) || !isContextValid()) return fallback;
      throw err;
    }
  }

  async function write(name, value) {
    if (!isContextValid()) return false;
    try {
      const key = KEYS[name] || name;
      await api.storage.local.set({ [key]: value });
      return true;
    } catch (err) {
      if (isInvalidatedError(err) || !isContextValid()) return false;
      throw err;
    }
  }

  async function readSettings() {
    let raw = null;
    try {
      raw = await read('settings', null);
    } catch (err) {
      raw = null;
    }
    return normalizeSettings(raw);
  }

  async function writeSettings(value) {
    const normalized = normalizeSettings(value);
    await write('settings', normalized);
    return normalized;
  }

  function onChange(callback) {
    api.storage.onChanged.addListener((changes, area) => {
      if (!isContextValid() || area !== 'local') return;
      for (const [name, key] of Object.entries(KEYS)) {
        if (key in changes) callback(name, changes[key].newValue === undefined ? [] : changes[key].newValue);
      }
    });
  }

  globalThis.SzkopulPP = {
    read,
    write,
    onChange,
    readSettings,
    writeSettings,
    normalizeSettings,
    isContextValid,
    isInvalidatedError,
    getEffectSeason,
    isSnowSeason,
    isEffectSeason,
    DEFAULT_SETTINGS,
    KEYS,
  };
})();

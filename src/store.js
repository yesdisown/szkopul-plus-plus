/* szkopul++ — tiny chrome.storage wrapper shared by content scripts and popup. */
(function () {
  'use strict';

  const runtimeApi = globalThis.browser && globalThis.browser.runtime ? globalThis.browser : globalThis.chrome;

  function storageLocal() {
    if (globalThis.browser && globalThis.browser.storage) return globalThis.browser.storage.local;
    return globalThis.chrome.storage.local;
  }

  function storageOnChanged() {
    if (globalThis.browser && globalThis.browser.storage) return globalThis.browser.storage.onChanged;
    return globalThis.chrome.storage.onChanged;
  }
  const KEYS = {
    pins: 'szkpp.pins',
    todo: 'szkpp.todo',
    activity: 'szkpp.activity',
    contests: 'szkpp.contests',
    settings: 'szkpp.settings',
    contestStats: 'szkpp.contestStats',
    virtual: 'szkpp.virtual',
    seenHomeVersion: 'szkpp.seenHomeVersion',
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
      solveCounts: true,
      taskPage: true,
      taskNativePdf: false,
      taskDarkPdf: false,
      taskTrimPdf: false,
      opsec: false,
      tejtex: false,
      blackDark: true,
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
        solveCounts: features.solveCounts !== false,
        taskPage: features.taskPage !== false,
        taskNativePdf: features.taskNativePdf === true,
        taskDarkPdf: features.taskDarkPdf === true,
        taskTrimPdf: features.taskTrimPdf === true,
        opsec: features.opsec === true,
        tejtex: features.tejtex === true,
        blackDark: features.blackDark !== false,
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
      return !!(runtimeApi && runtimeApi.runtime && runtimeApi.runtime.id);
    } catch (err) {
      return false;
    }
  }

  function getEffectSeason(date) {
    const now = date || new Date();
    const month = now.getMonth();
    const day = now.getDate();
    if ((month === 11 && day === 31) || (month === 0 && day === 1)) return 'newyear';
    if ((month === 11 && day >= 20) || (month === 0 && day <= 6)) return 'snow';
    if ((month === 2 && day >= 20) || (month === 3 && day <= 10)) return 'spring';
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
      const data = await storageLocal().get(key);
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
      await storageLocal().set({ [key]: value });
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

  async function hasStoredData() {
    if (!isContextValid()) return false;
    try {
      const keys = Object.values(KEYS);
      const data = await storageLocal().get(keys);
      return keys.some((key) => data[key] !== undefined);
    } catch (err) {
      return false;
    }
  }

  function onChange(callback) {
    storageOnChanged().addListener((changes, area) => {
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
    hasStoredData,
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

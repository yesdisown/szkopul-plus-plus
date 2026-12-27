/* szkopul++ — tiny chrome.storage wrapper shared by content scripts. */
(function () {
  'use strict';

  const api = globalThis.browser && globalThis.browser.storage ? globalThis.browser : globalThis.chrome;
  const KEYS = {
    pins: 'szkpp.pins',
    todo: 'szkpp.todo',
    activity: 'szkpp.activity',
    contests: 'szkpp.contests',
  };

  async function read(name, fallback = []) {
    const key = KEYS[name] || name;
    const data = await api.storage.local.get(key);
    const value = data[key];
    return value === undefined ? fallback : value;
  }

  async function write(name, value) {
    const key = KEYS[name] || name;
    await api.storage.local.set({ [key]: value });
  }

  function onChange(callback) {
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const [name, key] of Object.entries(KEYS)) {
        if (key in changes) callback(name, changes[key].newValue === undefined ? [] : changes[key].newValue);
      }
    });
  }

  globalThis.SzkopulPP = { read, write, onChange };
})();

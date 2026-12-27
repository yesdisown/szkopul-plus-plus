/* szkopul++ — extension popup logic. */
(function () {
  'use strict';

  const SPP = globalThis.SzkopulPP;
  if (!SPP) return;

  const root = document.documentElement;
  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => {
    root.setAttribute('data-bs-theme', colorScheme.matches ? 'dark' : 'light');
  };
  applyTheme();
  if (colorScheme.addEventListener) colorScheme.addEventListener('change', applyTheme);

  const mainView = document.getElementById('main-view');
  const settingsView = document.getElementById('home-settings-view');
  const homeEnabled = document.getElementById('home-enabled');
  const featureTodoButtons = document.getElementById('feature-todo-buttons');
  const featureProblemStatuses = document.getElementById('feature-problem-statuses');
  const homeSettingsBtn = document.getElementById('home-settings-btn');
  const backBtn = document.getElementById('back-btn');
  const elementInputs = Array.from(document.querySelectorAll('[data-home-element]'));

  let settings = SPP.normalizeSettings(null);

  function render() {
    homeEnabled.checked = settings.home.enabled;
    featureTodoButtons.checked = settings.features.todoButtons;
    featureProblemStatuses.checked = settings.features.problemStatuses;
    for (const input of elementInputs) {
      const key = input.dataset.homeElement;
      input.checked = settings.home.elements[key] !== false;
    }
  }

  function persist() {
    SPP.writeSettings(settings).catch((err) => {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] settings save failed', err);
    });
  }

  function showView(settingsOpen) {
    mainView.hidden = settingsOpen;
    settingsView.hidden = !settingsOpen;
    if (settingsOpen) {
      backBtn.focus();
    } else {
      homeSettingsBtn.focus();
    }
  }

  homeSettingsBtn.addEventListener('click', () => showView(true));
  backBtn.addEventListener('click', () => showView(false));

  homeEnabled.addEventListener('change', () => {
    settings.home.enabled = homeEnabled.checked;
    persist();
  });

  featureTodoButtons.addEventListener('change', () => {
    settings.features.todoButtons = featureTodoButtons.checked;
    persist();
  });

  featureProblemStatuses.addEventListener('change', () => {
    settings.features.problemStatuses = featureProblemStatuses.checked;
    persist();
  });

  for (const input of elementInputs) {
    input.addEventListener('change', () => {
      settings.home.elements[input.dataset.homeElement] = input.checked;
      persist();
    });
  }

  SPP.onChange((name, value) => {
    if (name !== 'settings') return;
    settings = SPP.normalizeSettings(value);
    render();
  });

  SPP.readSettings()
    .then((loaded) => {
      settings = loaded;
      render();
    })
    .catch(() => render());
})();

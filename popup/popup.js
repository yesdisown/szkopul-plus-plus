/* szkopul++ — extension popup logic. */
(function () {
  'use strict';

  const SPP = globalThis.SzkopulPP;
  const SV = globalThis.SzkopulPPVirtual;
  if (!SPP || !SV) return;

  const $ = (id) => document.getElementById(id);

  const root = document.documentElement;
  const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => {
    root.setAttribute('data-bs-theme', colorScheme.matches ? 'dark' : 'light');
  };
  applyTheme();
  if (colorScheme.addEventListener) colorScheme.addEventListener('change', applyTheme);

  const mainView = $('main-view');
  const settingsView = $('home-settings-view');
  const homeEnabled = $('home-enabled');
  const featureTodoButtons = $('feature-todo-buttons');
  const featureSolveCounts = $('feature-solve-counts');
  const resultsTaskResults = $('results-task-results');
  const resultsSubmissionResults = $('results-submission-results');
  const resultsInitialResults = $('results-initial-results');
  const homeSettingsBtn = $('home-settings-btn');
  const backBtn = $('back-btn');
  const elementInputs = Array.from(document.querySelectorAll('[data-home-element]'));

  const virtualCard = $('virtual-card');
  const virtualToggle = $('virtual-toggle');
  const virtualBody = $('virtual-body');
  const virtualStatus = $('virtual-status');
  const virtualSetup = $('virtual-setup');
  const virtualRun = $('virtual-run');
  const virtualFinished = $('virtual-finished');
  const virtualClear = $('virtual-clear');
  const virtualTaskList = $('virtual-task-list');
  const virtualEmpty = $('virtual-empty');
  const virtualPresets = $('virtual-presets');
  const virtualDuration = $('virtual-duration');
  const virtualStart = $('virtual-start');
  const virtualTimer = $('virtual-timer');
  const virtualStop = $('virtual-stop');
  const virtualRunMeta = $('virtual-run-meta');
  const virtualRunTaskList = $('virtual-run-task-list');
  const virtualNew = $('virtual-new');
  const warnModal = $('virtual-warn-modal');
  const warnEnable = $('virtual-warn-enable');
  const warnSkip = $('virtual-warn-skip');
  const warnCancel = $('virtual-warn-cancel');

  let settings = SPP.normalizeSettings(null);
  let virtualState = SV.normalizeState(null);
  let virtualLoaded = false;
  let virtualExpanded = false;
  let virtualMode = '';
  let persistChain = Promise.resolve();
  const pendingOwn = [];

  function esc(value) {
    return SV.escapeHtml(value);
  }

  function plural(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (n === 1) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function render() {
    homeEnabled.checked = settings.home.enabled;
    featureTodoButtons.checked = settings.features.todoButtons;
    featureSolveCounts.checked = settings.features.solveCounts;
    resultsTaskResults.checked = settings.results.showTaskResults;
    resultsSubmissionResults.checked = settings.results.showSubmissionResults;
    resultsInitialResults.checked = settings.results.showInitialResults;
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

  featureSolveCounts.addEventListener('change', () => {
    settings.features.solveCounts = featureSolveCounts.checked;
    persist();
  });

  resultsTaskResults.addEventListener('change', () => {
    settings.results.showTaskResults = resultsTaskResults.checked;
    persist();
  });

  resultsSubmissionResults.addEventListener('change', () => {
    settings.results.showSubmissionResults = resultsSubmissionResults.checked;
    persist();
  });

  resultsInitialResults.addEventListener('change', () => {
    settings.results.showInitialResults = resultsInitialResults.checked;
    persist();
  });

  for (const input of elementInputs) {
    input.addEventListener('change', () => {
      settings.home.elements[input.dataset.homeElement] = input.checked;
      persist();
    });
  }

  /* ---------------------------------------------------------------------
     Virtual contest
     --------------------------------------------------------------------- */

  function saveVirtual() {
    const json = JSON.stringify(virtualState);
    pendingOwn.push(json);
    const snapshot = JSON.parse(json);
    persistChain = persistChain
      .then(() => SPP.write('virtual', snapshot))
      .catch((err) => {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] virtual save failed', err);
      });
    return persistChain;
  }

  function getVirtualMode() {
    const run = virtualState.run;
    if (!run) return 'setup';
    return Date.now() < run.endsAt ? 'run' : 'finished';
  }

  function setVirtualExpanded(open) {
    virtualExpanded = open;
    virtualBody.hidden = !open;
    virtualCard.classList.toggle('is-open', open);
    virtualToggle.setAttribute('aria-expanded', String(open));
    if (open) renderVirtual();
  }

  virtualToggle.addEventListener('click', () => setVirtualExpanded(!virtualExpanded));

  function taskListHtml(tasks) {
    return tasks
      .map((task) => {
        return `<li class="list-group-item">
          <a class="virtual-task-link" href="${esc(SV.ORIGIN + task.url)}" target="_blank" rel="noopener" title="${esc(task.name)}">${esc(task.name)}</a>
          ${task.code ? `<span class="virtual-task-code">${esc(task.code)}</span>` : ''}
          <button type="button" class="icon-btn" data-virtual-remove="${esc(task.id)}" title="Usuń" aria-label="Usuń ${esc(task.name)}">&times;</button>
        </li>`;
      })
      .join('');
  }

  function updateDurationPresets() {
    for (const chip of virtualPresets.querySelectorAll('[data-minutes]')) {
      const active = Number(chip.dataset.minutes) === virtualState.draft.durationMin;
      chip.classList.toggle('btn-primary', active);
      chip.classList.toggle('btn-outline-secondary', !active);
    }
  }

  function renderVirtualSetup() {
    const tasks = virtualState.draft.tasks;
    virtualTaskList.innerHTML = taskListHtml(tasks);
    virtualTaskList.hidden = tasks.length === 0;
    virtualEmpty.hidden = tasks.length > 0;
    virtualClear.disabled = tasks.length === 0;
    virtualDuration.value = String(virtualState.draft.durationMin);
    updateDurationPresets();
    virtualStart.disabled = tasks.length === 0;
  }

  function updateVirtualRunTimer() {
    const run = virtualState.run;
    if (!run) return;
    virtualTimer.textContent = SV.formatClock(run.endsAt - Date.now());
  }

  function renderVirtualRun() {
    const run = virtualState.run;
    if (!run) return;
    const count = run.tasks.length;
    virtualRunMeta.textContent =
      'Start ' +
      SV.formatTime(run.startedAt) +
      ' · koniec ' +
      SV.formatTime(run.endsAt) +
      ' · ' +
      count +
      ' ' +
      plural(count, 'zadanie', 'zadania', 'zadań');
    virtualRunTaskList.innerHTML = taskListHtml(run.tasks);
    virtualRunTaskList.hidden = count === 0;
    updateVirtualRunTimer();
  }

  function renderVirtual() {
    if (!virtualLoaded) return;
    const mode = getVirtualMode();
    virtualMode = mode;
    virtualSetup.hidden = mode !== 'setup';
    virtualRun.hidden = mode !== 'run';
    virtualFinished.hidden = mode !== 'finished';
    const run = virtualState.run;
    virtualStatus.hidden = !run;
    virtualStatus.textContent = mode === 'run' ? 'W trakcie' : 'Zakończony';
    virtualStatus.classList.toggle('is-running', mode === 'run');
    if (mode === 'setup') renderVirtualSetup();
    else if (mode === 'run') renderVirtualRun();
  }

  function beginVirtualContest() {
    const tasks = SV.normalizeTaskList(virtualState.draft.tasks);
    if (!tasks.length) return;
    const durationMin = SV.normalizeDurationMin(virtualDuration.value, virtualState.draft.durationMin);
    virtualState.draft.tasks = tasks;
    virtualState.draft.durationMin = durationMin;
    const now = Date.now();
    virtualState.run = {
      id: now.toString(36) + Math.random().toString(36).slice(2, 8),
      tasks: tasks.map((task) => ({ ...task })),
      startedAt: now,
      endsAt: now + durationMin * 60000,
      durationMin,
      result: null,
    };
    saveVirtual();
    renderVirtual();
  }

  function removeVirtualTask(id, fromRun) {
    const list = fromRun ? virtualState.run && virtualState.run.tasks : virtualState.draft.tasks;
    if (!list) return;
    const index = list.findIndex((task) => task.id === id);
    if (index < 0) return;
    list.splice(index, 1);
    if (fromRun && virtualState.run) virtualState.run.result = null;
    saveVirtual();
    renderVirtual();
  }

  virtualTaskList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-virtual-remove]');
    if (!button) return;
    removeVirtualTask(button.dataset.virtualRemove, false);
  });

  virtualRunTaskList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-virtual-remove]');
    if (!button) return;
    removeVirtualTask(button.dataset.virtualRemove, true);
  });

  virtualClear.addEventListener('click', () => {
    if (!virtualState.draft.tasks.length) return;
    virtualState.draft.tasks = [];
    saveVirtual();
    renderVirtual();
  });

  virtualDuration.addEventListener('input', () => {
    const raw = Number(virtualDuration.value);
    if (!Number.isFinite(raw) || raw < 1) return;
    virtualState.draft.durationMin = Math.min(SV.MAX_DURATION_MIN, Math.round(raw));
    updateDurationPresets();
    saveVirtual();
  });

  virtualDuration.addEventListener('change', () => {
    const minutes = SV.normalizeDurationMin(virtualDuration.value, SV.DEFAULT_DURATION_MIN);
    virtualState.draft.durationMin = minutes;
    virtualDuration.value = String(minutes);
    updateDurationPresets();
    saveVirtual();
  });

  virtualPresets.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-minutes]');
    if (!chip) return;
    const minutes = Number(chip.dataset.minutes);
    virtualState.draft.durationMin = minutes;
    virtualDuration.value = String(minutes);
    updateDurationPresets();
    saveVirtual();
  });

  function resultsHidden() {
    return settings.results.showTaskResults === false && settings.results.showSubmissionResults === false;
  }

  function openWarnModal() {
    warnModal.hidden = false;
    warnEnable.focus();
  }

  function closeWarnModal() {
    warnModal.hidden = true;
  }

  virtualStart.addEventListener('click', () => {
    if (!virtualState.draft.tasks.length) return;
    if (!resultsHidden()) {
      openWarnModal();
      return;
    }
    beginVirtualContest();
  });

  warnEnable.addEventListener('click', () => {
    closeWarnModal();
    settings.results.showTaskResults = false;
    settings.results.showSubmissionResults = false;
    persist();
    render();
    beginVirtualContest();
  });

  warnSkip.addEventListener('click', () => {
    closeWarnModal();
    beginVirtualContest();
  });

  warnCancel.addEventListener('click', closeWarnModal);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !warnModal.hidden) closeWarnModal();
  });

  virtualStop.addEventListener('click', () => {
    const run = virtualState.run;
    if (!run) return;
    if (!window.confirm('Zakończyć wirtualny konkurs teraz?')) return;
    run.endsAt = Math.max(run.startedAt, Date.now());
    run.result = null;
    saveVirtual();
    renderVirtual();
  });

  virtualNew.addEventListener('click', () => {
    const run = virtualState.run;
    if (!run) return;
    virtualState.draft = {
      tasks: run.tasks.map((task) => ({ ...task })),
      durationMin: SV.normalizeDurationMin(run.durationMin),
    };
    virtualState.run = null;
    saveVirtual();
    renderVirtual();
  });

  SPP.onChange((name, value) => {
    if (name === 'settings') {
      settings = SPP.normalizeSettings(value);
      render();
      return;
    }
    if (name === 'virtual') {
      const next = SV.normalizeState(value);
      const json = JSON.stringify(next);
      const ownIndex = pendingOwn.indexOf(json);
      if (ownIndex >= 0) {
        pendingOwn.splice(0, ownIndex + 1);
        return;
      }
      if (json === JSON.stringify(virtualState)) return;
      virtualState = next;
      if (virtualLoaded) renderVirtual();
    }
  });

  window.setInterval(() => {
    if (!virtualLoaded) return;
    const mode = getVirtualMode();
    if (mode !== virtualMode) {
      renderVirtual();
      return;
    }
    if (mode === 'run') updateVirtualRunTimer();
  }, 500);

  Promise.all([
    SPP.readSettings().catch(() => SPP.normalizeSettings(null)),
    SPP.read('virtual', null).catch(() => null),
  ]).then(([loaded, virtualRaw]) => {
    settings = loaded;
    render();
    virtualState = SV.normalizeState(virtualRaw);
    virtualLoaded = true;
    renderVirtual();
  });
})();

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
  const opsecView = $('opsec-settings-view');
  const taskView = $('task-settings-view');
  const virtualView = $('virtual-view');
  const homeEnabled = $('home-enabled');
  const featureTodoButtons = $('feature-todo-buttons');
  const featureTaskPage = $('feature-task-page');
  const featureTaskNativePdf = $('feature-task-native-pdf');
  const featureTaskDarkPdf = $('feature-task-dark-pdf');
  const featureTaskTrimPdf = $('feature-task-trim-pdf');
  const featureSolveCounts = $('feature-solve-counts');
  const featureOpsec = $('feature-opsec');
  const opsecTejtex = $('opsec-tejtex');
  const featureBlackDark = $('feature-black-dark');
  const resultsTaskResults = $('results-task-results');
  const resultsSubmissionResults = $('results-submission-results');
  const resultsInitialResults = $('results-initial-results');
  const homeSettingsBtn = $('home-settings-btn');
  const opsecSettingsBtn = $('opsec-settings-btn');
  const taskSettingsBtn = $('task-settings-btn');
  const backBtn = $('back-btn');
  const opsecBackBtn = $('opsec-back-btn');
  const taskBackBtn = $('task-back-btn');
  const virtualOpen = $('virtual-open');
  const virtualBackBtn = $('virtual-back-btn');
  const virtualEntryStatus = $('virtual-entry-status');
  const elementInputs = Array.from(document.querySelectorAll('[data-home-element]'));

  const virtualSetup = $('virtual-setup');
  const virtualRun = $('virtual-run');
  const virtualClear = $('virtual-clear');
  const virtualTaskList = $('virtual-task-list');
  const virtualEmpty = $('virtual-empty');
  const virtualHours = $('virtual-hours');
  const virtualMinutes = $('virtual-minutes');
  const virtualStart = $('virtual-start');
  const virtualTimer = $('virtual-timer');
  const virtualStop = $('virtual-stop');
  const virtualRunTaskList = $('virtual-run-task-list');
  const warnModal = $('virtual-warn-modal');
  const warnEnable = $('virtual-warn-enable');
  const warnSkip = $('virtual-warn-skip');
  const warnCancel = $('virtual-warn-cancel');
  const stopModal = $('virtual-stop-modal');
  const stopConfirm = $('virtual-stop-confirm');
  const stopCancel = $('virtual-stop-cancel');

  let settings = SPP.normalizeSettings(null);
  let virtualState = SV.normalizeState(null);
  let virtualLoaded = false;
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
    featureTaskPage.checked = settings.features.taskPage !== false;
    featureTaskNativePdf.checked = settings.features.taskNativePdf === true;
    featureTaskNativePdf.disabled = settings.features.taskPage === false;
    featureTaskDarkPdf.checked = settings.features.taskDarkPdf === true && settings.features.taskNativePdf !== true;
    featureTaskDarkPdf.disabled = settings.features.taskPage === false || settings.features.taskNativePdf === true;
    featureTaskTrimPdf.checked = settings.features.taskTrimPdf === true && settings.features.taskNativePdf !== true;
    featureTaskTrimPdf.disabled = settings.features.taskPage === false || settings.features.taskNativePdf === true;
    featureSolveCounts.checked = settings.features.solveCounts;
    featureOpsec.checked = settings.features.opsec === true;
    opsecTejtex.checked = settings.features.tejtex === true;
    featureBlackDark.checked = settings.features.blackDark !== false;
    resultsTaskResults.checked = settings.results.showTaskResults;
    resultsSubmissionResults.checked = settings.results.showSubmissionResults;
    resultsInitialResults.checked = settings.results.showInitialResults;
    const effectOffSeason = !SPP.isEffectSeason();
    for (const input of elementInputs) {
      const key = input.dataset.homeElement;
      const disabled = key === 'snow' && effectOffSeason;
      input.disabled = disabled;
      input.checked = disabled ? false : settings.home.elements[key] !== false;
    }
  }

  function persist() {
    SPP.writeSettings(settings).catch((err) => {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] settings save failed', err);
    });
  }

  function showView(view) {
    mainView.hidden = view !== 'main';
    settingsView.hidden = view !== 'home';
    opsecView.hidden = view !== 'opsec';
    taskView.hidden = view !== 'task';
    virtualView.hidden = view !== 'virtual';
    if (view === 'home') backBtn.focus();
    else if (view === 'opsec') opsecBackBtn.focus();
    else if (view === 'task') taskBackBtn.focus();
    else if (view === 'virtual') virtualBackBtn.focus();
    else homeSettingsBtn.focus();
  }

  homeSettingsBtn.addEventListener('click', () => showView('home'));
  backBtn.addEventListener('click', () => showView('main'));
  opsecSettingsBtn.addEventListener('click', () => showView('opsec'));
  opsecBackBtn.addEventListener('click', () => showView('main'));
  taskSettingsBtn.addEventListener('click', () => showView('task'));
  taskBackBtn.addEventListener('click', () => showView('main'));
  virtualOpen.addEventListener('click', () => showView('virtual'));
  virtualBackBtn.addEventListener('click', () => showView('main'));

  homeEnabled.addEventListener('change', () => {
    settings.home.enabled = homeEnabled.checked;
    persist();
  });

  featureTodoButtons.addEventListener('change', () => {
    settings.features.todoButtons = featureTodoButtons.checked;
    persist();
  });

  featureTaskPage.addEventListener('change', () => {
    settings.features.taskPage = featureTaskPage.checked;
    persist();
    render();
  });

  featureTaskNativePdf.addEventListener('change', () => {
    settings.features.taskNativePdf = featureTaskNativePdf.checked;
    persist();
    render();
  });

  featureTaskDarkPdf.addEventListener('change', () => {
    settings.features.taskDarkPdf = featureTaskDarkPdf.checked;
    persist();
  });

  featureTaskTrimPdf.addEventListener('change', () => {
    settings.features.taskTrimPdf = featureTaskTrimPdf.checked;
    persist();
  });

  featureSolveCounts.addEventListener('change', () => {
    settings.features.solveCounts = featureSolveCounts.checked;
    persist();
  });

  featureOpsec.addEventListener('change', () => {
    settings.features.opsec = featureOpsec.checked;
    persist();
  });

  opsecTejtex.addEventListener('change', () => {
    settings.features.tejtex = opsecTejtex.checked;
    persist();
  });

  featureBlackDark.addEventListener('change', () => {
    settings.features.blackDark = featureBlackDark.checked;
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
    return run && Date.now() < run.endsAt ? 'run' : 'setup';
  }

  function updateVirtualEntryStatus() {
    const run = virtualState.run;
    const running = !!(virtualLoaded && run && Date.now() < run.endsAt);
    if (!running) {
      virtualEntryStatus.hidden = true;
      virtualEntryStatus.classList.remove('is-running');
      return;
    }
    virtualEntryStatus.hidden = false;
    virtualEntryStatus.classList.add('is-running');
    virtualEntryStatus.textContent = 'W trakcie ' + SV.formatClock(run.endsAt - Date.now());
  }

  const MAX_TIME_MIN = 23 * 60 + 59;

  function readTimeInputs() {
    const hRaw = virtualHours.value.trim();
    const mRaw = virtualMinutes.value.trim();
    if (hRaw === '' || mRaw === '') return null;
    const hours = Number(hRaw);
    const minutes = Number(mRaw);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || minutes < 0) return null;
    return Math.min(23, Math.floor(hours)) * 60 + Math.min(59, Math.floor(minutes));
  }

  function renderTimeInputs() {
    const total = Math.min(MAX_TIME_MIN, Math.max(1, SV.normalizeDurationMin(virtualState.draft.durationMin)));
    virtualHours.value = String(Math.floor(total / 60));
    virtualMinutes.value = String(total % 60);
  }

  function onTimeInput() {
    const total = readTimeInputs();
    if (total === null || total < 1) return;
    virtualState.draft.durationMin = Math.min(MAX_TIME_MIN, total);
    saveVirtual();
  }

  function onTimeChange() {
    let total = readTimeInputs();
    if (total === null || total < 1) total = 1;
    total = Math.min(MAX_TIME_MIN, total);
    virtualState.draft.durationMin = total;
    renderTimeInputs();
    saveVirtual();
  }

  virtualHours.addEventListener('input', onTimeInput);
  virtualMinutes.addEventListener('input', onTimeInput);
  virtualHours.addEventListener('change', onTimeChange);
  virtualMinutes.addEventListener('change', onTimeChange);

  function taskListHtml(tasks, removable) {
    return tasks
      .map((task) => {
        return `<li class="list-group-item">
          <a class="virtual-task-link" href="${esc(SV.ORIGIN + task.url)}" target="_blank" rel="noopener" title="${esc(task.name)}">${esc(task.name)}</a>
          ${task.code ? `<span class="virtual-task-code">${esc(task.code)}</span>` : ''}
          ${
            removable
              ? `<button type="button" class="icon-btn" data-virtual-remove="${esc(task.id)}" title="Usuń" aria-label="Usuń ${esc(task.name)}">&times;</button>`
              : ''
          }
        </li>`;
      })
      .join('');
  }

  function renderVirtualSetup() {
    const tasks = virtualState.draft.tasks;
    virtualTaskList.innerHTML = taskListHtml(tasks, true);
    virtualTaskList.hidden = tasks.length === 0;
    virtualEmpty.hidden = tasks.length > 0;
    virtualClear.disabled = tasks.length === 0;
    renderTimeInputs();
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
    virtualRunTaskList.innerHTML = taskListHtml(run.tasks, false);
    virtualRunTaskList.hidden = run.tasks.length === 0;
    updateVirtualRunTimer();
  }

  function renderVirtual() {
    if (!virtualLoaded) return;
    const mode = getVirtualMode();
    virtualMode = mode;
    virtualSetup.hidden = mode !== 'setup';
    virtualRun.hidden = mode !== 'run';
    if (mode === 'setup') renderVirtualSetup();
    else if (mode === 'run') renderVirtualRun();
    updateVirtualEntryStatus();
  }

  function sameValue(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function beginVirtualContest(restoreResults) {
    const tasks = SV.normalizeTaskList(virtualState.draft.tasks);
    if (!tasks.length) return;
    const parsed = readTimeInputs();
    const durationMin = Math.min(
      MAX_TIME_MIN,
      Math.max(1, parsed === null || parsed < 1 ? virtualState.draft.durationMin : parsed)
    );
    virtualState.draft.tasks = tasks;
    virtualState.draft.durationMin = durationMin;
    const now = Date.now();
    virtualState.run = {
      id: now.toString(36) + Math.random().toString(36).slice(2, 8),
      tasks: tasks.map((task) => ({ ...task })),
      startedAt: now,
      endsAt: now + durationMin * 60000,
      durationMin,
      resultsClosed: false,
      collapsed: false,
      restoreResults: restoreResults || null,
      result: null,
    };
    saveVirtual();
    renderVirtual();
  }

  function restorePendingResultsIfFinished() {
    const run = virtualState.run;
    if (!run || !run.restoreResults || Date.now() < run.endsAt) return false;
    const restore = run.restoreResults;
    run.restoreResults = null;
    settings.results.showTaskResults = restore.showTaskResults !== false;
    settings.results.showSubmissionResults = restore.showSubmissionResults !== false;
    persist();
    render();
    saveVirtual();
    return true;
  }

  virtualTaskList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-virtual-remove]');
    if (!button) return;
    const list = virtualState.draft.tasks;
    const index = list.findIndex((task) => task.id === button.dataset.virtualRemove);
    if (index < 0) return;
    list.splice(index, 1);
    saveVirtual();
    renderVirtual();
  });

  virtualClear.addEventListener('click', () => {
    if (!virtualState.draft.tasks.length) return;
    virtualState.draft.tasks = [];
    saveVirtual();
    renderVirtual();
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
    const previousResults = {
      showTaskResults: settings.results.showTaskResults !== false,
      showSubmissionResults: settings.results.showSubmissionResults !== false,
    };
    settings.results.showTaskResults = false;
    settings.results.showSubmissionResults = false;
    persist();
    render();
    beginVirtualContest(previousResults);
  });

  warnSkip.addEventListener('click', () => {
    closeWarnModal();
    beginVirtualContest();
  });

  warnCancel.addEventListener('click', closeWarnModal);

  virtualStop.addEventListener('click', () => {
    if (!virtualState.run) return;
    stopModal.hidden = false;
    stopCancel.focus();
  });

  stopCancel.addEventListener('click', () => {
    stopModal.hidden = true;
  });

  stopConfirm.addEventListener('click', () => {
    stopModal.hidden = true;
    const run = virtualState.run;
    if (!run) return;
    run.endsAt = Math.max(run.startedAt, Date.now());
    run.resultsClosed = false;
    run.result = null;
    if (!restorePendingResultsIfFinished()) saveVirtual();
    renderVirtual();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!warnModal.hidden) closeWarnModal();
    if (!stopModal.hidden) stopModal.hidden = true;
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
      if (sameValue(next, virtualState)) return;
      virtualState = next;
      if (virtualLoaded) renderVirtual();
    }
  });

  window.setInterval(() => {
    if (!virtualLoaded) return;
    restorePendingResultsIfFinished();
    updateVirtualEntryStatus();
    const mode = getVirtualMode();
    if (mode !== virtualMode) {
      renderVirtual();
      return;
    }
    if (mode === 'run' && !virtualView.hidden) updateVirtualRunTimer();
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
    restorePendingResultsIfFinished();
  });
})();

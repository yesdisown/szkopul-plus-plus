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

  const virtualStatus = $('virtual-status');
  const virtualSetup = $('virtual-setup');
  const virtualRun = $('virtual-run');
  const virtualResult = $('virtual-result');
  const virtualClear = $('virtual-clear');
  const virtualTaskList = $('virtual-task-list');
  const virtualEmpty = $('virtual-empty');
  const virtualPresets = $('virtual-presets');
  const virtualDuration = $('virtual-duration');
  const virtualHideResults = $('virtual-hide-results');
  const virtualStart = $('virtual-start');
  const virtualTimer = $('virtual-timer');
  const virtualStop = $('virtual-stop');
  const virtualRunMeta = $('virtual-run-meta');
  const virtualRunTaskList = $('virtual-run-task-list');
  const virtualRunHideResults = $('virtual-run-hide-results');
  const virtualResultLoading = $('virtual-result-loading');
  const virtualResultError = $('virtual-result-error');
  const virtualResultContent = $('virtual-result-content');
  const virtualResultStats = $('virtual-result-stats');
  const virtualResultRows = $('virtual-result-rows');
  const virtualNew = $('virtual-new');
  const virtualRecompute = $('virtual-recompute');
  const warnModal = $('virtual-warn-modal');
  const warnEnable = $('virtual-warn-enable');
  const warnSkip = $('virtual-warn-skip');
  const warnCancel = $('virtual-warn-cancel');

  let settings = SPP.normalizeSettings(null);
  let virtualState = SV.normalizeState(null);
  let virtualLoaded = false;
  let virtualMode = '';
  let resultLoading = false;
  let resultError = '';
  let computeSeq = 0;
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

  function formatPoints(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '0';
    return value.toLocaleString('pl-PL', { maximumFractionDigits: 2 });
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
    return Date.now() < run.endsAt ? 'run' : 'result';
  }

  function taskListHtml(tasks) {
    return tasks
      .map((task) => {
        return `<li class="virtual-task-item">
          <a class="virtual-task-link" href="${esc(SV.ORIGIN + task.url)}" target="_blank" rel="noopener" title="${esc(task.name)}">${esc(task.name)}</a>
          ${task.code ? `<span class="virtual-task-code">${esc(task.code)}</span>` : ''}
          <button type="button" class="virtual-task-remove" data-virtual-remove="${esc(task.id)}" title="Usuń" aria-label="Usuń ${esc(task.name)}">&times;</button>
        </li>`;
      })
      .join('');
  }

  function updateDurationPresets() {
    for (const chip of virtualPresets.querySelectorAll('[data-minutes]')) {
      chip.classList.toggle('is-active', Number(chip.dataset.minutes) === virtualState.draft.durationMin);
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
    virtualHideResults.checked = virtualState.draft.hideResults !== false;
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
    virtualRunHideResults.checked = run.hideResults !== false;
    updateVirtualRunTimer();
  }

  function renderVirtualResult() {
    const run = virtualState.run;
    if (!run) return;
    const hasResult = !!run.result;
    virtualResultLoading.hidden = !(resultLoading && !hasResult);
    virtualResultError.hidden = !resultError;
    virtualResultError.textContent = resultError || '';
    virtualResultContent.hidden = !hasResult;
    virtualRecompute.disabled = resultLoading;
    if (!hasResult) return;
    const result = run.result;
    const taskCount = result.tasks.length;
    virtualResultStats.innerHTML = `
      <div>
        <div class="virtual-stat-value">${esc(formatPoints(result.totalScore))} / ${esc(String(result.maxScore))}</div>
        <div class="virtual-stat-label">punkty</div>
      </div>
      <div>
        <div class="virtual-stat-value">${esc(String(result.solved))} / ${esc(String(taskCount))}</div>
        <div class="virtual-stat-label">rozwiązane zadania</div>
      </div>
      <div>
        <div class="virtual-stat-value">${esc(String(result.attempts))}</div>
        <div class="virtual-stat-label">${esc(plural(result.attempts, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń'))}</div>
      </div>
      <div>
        <div class="virtual-stat-value">${esc(SV.formatElapsed(result.elapsedMs))}</div>
        <div class="virtual-stat-label">czas konkursu</div>
      </div>`;
    virtualResultRows.innerHTML = result.tasks.length
      ? result.tasks
          .map((task) => {
            return `<tr>
              <td>
                <a class="virtual-task-link" href="${esc(SV.ORIGIN + task.url)}" target="_blank" rel="noopener">${esc(task.name)}</a>
                ${task.code ? `<span class="virtual-task-code">${esc(task.code)}</span>` : ''}
              </td>
              <td class="num">${task.best === null ? '—' : esc(formatPoints(task.best))}</td>
              <td class="num">${esc(String(task.attempts))}</td>
              <td class="num">${task.firstFullMs === null ? '—' : esc(SV.formatElapsed(task.firstFullMs))}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="4" class="virtual-muted">Brak zadań</td></tr>';
  }

  function renderVirtual() {
    if (!virtualLoaded) return;
    const mode = getVirtualMode();
    virtualMode = mode;
    virtualSetup.hidden = mode !== 'setup';
    virtualRun.hidden = mode !== 'run';
    virtualResult.hidden = mode !== 'result';
    virtualClear.hidden = mode !== 'setup';
    if (mode === 'setup') {
      virtualStatus.hidden = true;
      virtualStatus.classList.remove('is-running');
      renderVirtualSetup();
    } else if (mode === 'run') {
      virtualStatus.hidden = false;
      virtualStatus.textContent = 'W trakcie';
      virtualStatus.classList.add('is-running');
      renderVirtualRun();
    } else {
      virtualStatus.hidden = false;
      virtualStatus.textContent = 'Zakończony';
      virtualStatus.classList.remove('is-running');
      renderVirtualResult();
      ensureResultComputed(false);
    }
  }

  async function ensureResultComputed(force) {
    const run = virtualState.run;
    if (!run || getVirtualMode() !== 'result' || resultLoading) return;
    if (!force && SV.resultIsFresh(run)) return;
    resultLoading = true;
    resultError = '';
    renderVirtualResult();
    const seq = ++computeSeq;
    const runId = run.id;
    const endsAt = run.endsAt;
    const signature = SV.tasksSignature(run.tasks);
    try {
      const submissions = await SV.fetchRunSubmissions(run, SV.ORIGIN);
      if (seq !== computeSeq) return;
      const current = virtualState.run;
      if (
        !current ||
        current.id !== runId ||
        current.endsAt !== endsAt ||
        SV.tasksSignature(current.tasks) !== signature
      ) {
        resultLoading = false;
        return;
      }
      current.result = SV.buildSummary(current, submissions);
      resultLoading = false;
      saveVirtual();
      renderVirtual();
    } catch (err) {
      if (seq !== computeSeq) return;
      resultLoading = false;
      resultError = (err && err.message) || 'Nie udało się policzyć wyników.';
      if (virtualState.run) renderVirtualResult();
    }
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
      hideResults: virtualState.draft.hideResults !== false,
      dismissed: false,
      result: null,
    };
    computeSeq++;
    resultLoading = false;
    resultError = '';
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

  virtualHideResults.addEventListener('change', () => {
    virtualState.draft.hideResults = virtualHideResults.checked;
    saveVirtual();
  });

  virtualRunHideResults.addEventListener('change', () => {
    if (!virtualState.run) return;
    virtualState.run.hideResults = virtualRunHideResults.checked;
    saveVirtual();
  });

  function openWarnModal() {
    warnModal.hidden = false;
    warnEnable.focus();
  }

  function closeWarnModal() {
    warnModal.hidden = true;
  }

  virtualStart.addEventListener('click', () => {
    if (!virtualState.draft.tasks.length) return;
    if (virtualState.draft.hideResults === false) {
      openWarnModal();
      return;
    }
    beginVirtualContest();
  });

  warnEnable.addEventListener('click', () => {
    closeWarnModal();
    virtualState.draft.hideResults = true;
    virtualHideResults.checked = true;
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
    run.endsAt = Math.max(run.startedAt, Date.now());
    run.result = null;
    computeSeq++;
    resultLoading = false;
    resultError = '';
    saveVirtual();
    renderVirtual();
  });

  virtualNew.addEventListener('click', () => {
    const run = virtualState.run;
    if (!run) return;
    virtualState.draft = {
      tasks: run.tasks.map((task) => ({ ...task })),
      durationMin: SV.normalizeDurationMin(run.durationMin),
      hideResults: run.hideResults !== false,
    };
    computeSeq++;
    resultLoading = false;
    resultError = '';
    virtualState.run = null;
    saveVirtual();
    renderVirtual();
  });

  virtualRecompute.addEventListener('click', () => {
    ensureResultComputed(true);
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

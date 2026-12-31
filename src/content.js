/* szkopul++ — content script for https://szkopul.edu.pl */
(function () {
  'use strict';

  const SPP = globalThis.SzkopulPP;
  const SV = globalThis.SzkopulPPVirtual;
  if (!SPP || !SV) return;
  if (document.contentType === 'application/pdf') return;

  const IS_HOME = location.pathname === '/';
  const IS_ARCHIVE = /^\/task_archive\/[^/]+\/?$/.test(location.pathname);
  const ARCHIVE_STATE_KEY = 'szkpp.archiveState:' + location.pathname + location.search;
  const IS_CONTEST_TASK_QUERY =
    /^\/c\/[^/]+\/p\/?$/.test(location.pathname) && new URLSearchParams(location.search).has('task');
  const settingsPromise = SPP.readSettings().catch(() => SPP.normalizeSettings(null));
  const virtualPromise = SPP.read('virtual', null).catch(() => null);
  let currentSettings = null;
  let currentVirtual = SV.normalizeState(null);
  Promise.all([settingsPromise, virtualPromise])
    .then(([settings, virtualRaw]) => {
      currentVirtual = SV.normalizeState(virtualRaw);
      applyResultVisibility(settings);
      applyOpsec(settings);
      applyBlackDark(settings);
      syncVirtualUi();
    })
    .catch(() => {});
  let homeApplyHook = null;
  let pendingFallback = 0;
  if (IS_HOME) {
    const markPending = () => {
      const root = document.documentElement;
      if (!root) return false;
      root.classList.add('szkpp-home-pending');
      return true;
    };
    if (!markPending()) {
      const observer = new MutationObserver(() => {
        if (markPending()) observer.disconnect();
      });
      observer.observe(document, { childList: true });
    }
    pendingFallback = window.setTimeout(() => {
      document.documentElement.classList.remove('szkpp-home-pending');
    }, 4000);
  }

  function archiveStateKey() {
    return ARCHIVE_STATE_KEY;
  }

  function applyArchiveRestore(saved) {
    try {
      const shown = Array.isArray(saved && saved.shown) ? saved.shown : [];
      const shownSet = new Set(shown);
      for (const body of document.querySelectorAll('#problemgroups .problemgroup-body.collapse')) {
        if (!shownSet.has(body.id)) continue;
        body.classList.add('show');
        for (const toggle of document.querySelectorAll('.collapse-toggle[href]')) {
          if (toggle.getAttribute('href') === '#' + body.id) {
            toggle.classList.remove('collapsed');
            toggle.setAttribute('aria-expanded', 'true');
          }
        }
      }
      if (saved && Number.isFinite(saved.scrollY)) {
        const y = saved.scrollY;
        const restoreScroll = () => window.scrollTo(0, y);
        restoreScroll();
        if (document.readyState === 'complete') requestAnimationFrame(restoreScroll);
        else window.addEventListener('load', () => requestAnimationFrame(restoreScroll), { once: true });
      }
    } finally {
      if (document.documentElement) document.documentElement.classList.remove('szkpp-archive-restore-pending');
    }
  }

  function saveArchiveState() {
    if (!IS_ARCHIVE) return;
    try {
      const shown = Array.from(document.querySelectorAll('#problemgroups .problemgroup-body.collapse.show'))
        .map((el) => el.id)
        .filter(Boolean);
      sessionStorage.setItem(archiveStateKey(), JSON.stringify({ shown, scrollY: Math.round(window.scrollY) }));
    } catch (err) {
      /* ignore storage errors */
    }
  }

  let archiveRestoreState = null;
  if (IS_ARCHIVE) {
    try {
      archiveRestoreState = JSON.parse(sessionStorage.getItem(archiveStateKey()) || 'null');
    } catch (err) {
      archiveRestoreState = null;
    }
    if (archiveRestoreState && Array.isArray(archiveRestoreState.shown)) {
      try {
        history.scrollRestoration = 'manual';
      } catch (err) {
        /* ignore */
      }
      const markPending = () => {
        if (!document.documentElement) return false;
        document.documentElement.classList.add('szkpp-archive-restore-pending');
        return true;
      };
      if (!markPending()) {
        const observer = new MutationObserver(() => {
          if (markPending()) observer.disconnect();
        });
        observer.observe(document, { childList: true });
      }
      window.setTimeout(() => {
        if (document.documentElement) document.documentElement.classList.remove('szkpp-archive-restore-pending');
      }, 3000);
    }
    document.addEventListener(
      'click',
      (event) => {
        const target = event.target;
        const anchor = target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
        if (!anchor) return;
        try {
          const url = new URL(anchor.getAttribute('href') || '', location.href);
          if (url.origin === location.origin && parseTaskUrl(url.pathname)) saveArchiveState();
        } catch (err) {
          /* ignore invalid links */
        }
      },
      true
    );
    window.addEventListener('pagehide', saveArchiveState);
  }

  if (IS_ARCHIVE && archiveRestoreState) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => applyArchiveRestore(archiveRestoreState), { once: true });
    } else {
      applyArchiveRestore(archiveRestoreState);
    }
  }

  const PIN_ICON =
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.146.146A.5.5 0 0 1 4.5 0h7a.5.5 0 0 1 .5.5c0 .68-.342 1.174-.646 1.479-.126.125-.25.224-.354.298v4.431l.078.048c.203.127.476.314.751.555C12.36 7.775 13 8.527 13 9.5a.5.5 0 0 1-.5.5h-4v4.5c0 .276-.224 1.5-.5 1.5s-.5-1.224-.5-1.5V10h-4a.5.5 0 0 1-.5-.5c0-.973.64-1.725 1.17-2.189A6 6 0 0 1 5 6.708V2.277a3 3 0 0 1-.354-.298C4.342 1.674 4 1.179 4 .5a.5.5 0 0 1 .146-.354z"/></svg>';
  const PLUS_ICON =
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 2a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 8 2z"/></svg>';
  const CHECK_ICON =
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.78 4.22a.75.75 0 0 1 0 1.06l-6.5 6.5a.75.75 0 0 1-1.06 0l-3-3a.75.75 0 1 1 1.06-1.06L6.75 10.19l5.97-5.97a.75.75 0 0 1 1.06 0z"/></svg>';
  const SHUFFLE_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M0 3.5A.5.5 0 0 1 .5 3H1c2.202 0 3.827 1.24 4.874 2.418.49.552.865 1.102 1.126 1.532.26-.43.636-.98 1.126-1.532C9.173 4.24 10.798 3 13 3v1c-1.798 0-3.173 1.01-4.126 2.082A9.6 9.6 0 0 0 7.556 8a9.6 9.6 0 0 0 1.317 1.918C9.828 10.99 11.204 12 13 12v1c-2.202 0-3.827-1.24-4.874-2.418A10.6 10.6 0 0 1 7 9.05c-.26.43-.636.98-1.126 1.532C4.827 11.76 3.202 13 1 13H.5a.5.5 0 0 1 0-1H1c1.798 0 3.173-1.01 4.126-2.082A9.6 9.6 0 0 0 6.444 8a9.6 9.6 0 0 0-1.317-1.918C4.172 5.01 2.796 4 1 4H.5a.5.5 0 0 1-.5-.5m13 2.466V1.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384l-2.36 1.966a.25.25 0 0 1-.41-.192m0 9v-3.932a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384l-2.36 1.966a.25.25 0 0 1-.41-.192"/></svg>';
  const STATUS_SOLVED_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M5.1 8.2l2 2 3.8-4.2"/></svg>';
  const STATUS_ATTEMPTED_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill="currentColor" d="M8 4.6a3.4 3.4 0 0 1 0 6.8z"/></svg>';
  const STATUS_TODO_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
  const TRASH_ICON =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 1h4a1 1 0 0 1 1 1v1h3v1.5h-1l-.6 9.6A1.5 1.5 0 0 1 10.9 15.5H5.1a1.5 1.5 0 0 1-1.5-1.4L3 4.5H2V3h3V2a1 1 0 0 1 1-1m0 1.5V3h4V2.5zM5 6v6.5h1V6zm2.5 0v6.5h1V6zm2.5 0v6.5h1V6z"/></svg>';
  const SEARCH_ICON =
    '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M11.742 10.344a6.5 6.5 0 1 0-1.398 1.398h-.001q.044.06.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1 1 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0"/></svg>';
  const CLOCK_ICON = '<i class="fa-solid fa-clock" aria-hidden="true"></i>';

  const state = {
    pins: [],
    todo: [],
    contests: [],
    contestsLoaded: false,
  };
  const taskMeta = new Map();
  const heatCells = new Map();
  const FULL_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
  const ACTIVITY_VERSION = 5;
  const SOLVE_STATS_MAX_CONTESTS = 40;
  const SOLVE_STATS_AUTO_REFRESH_MS = 5000;
  const MAX_RANKING_PAGES = 60;
  const RANKING_CONCURRENCY = 4;
  let activity = { user: '', submissions: {}, complete: false, fullRefreshAt: 0, loaded: false };
  let activitySyncing = false;
  let renderTodoHook = null;
  let solveCountsBound = false;
  let solveCountsInFlight = null;
  let solveCountsLastSuccess = 0;

  SPP.onChange((name, value) => {
    if (name !== 'settings') return;
    const next = SPP.normalizeSettings(value);
    const prev = currentSettings;
    currentSettings = next;
    if (prev && prev.features.opsec !== next.features.opsec) {
      window.location.reload();
      return;
    }
    applyOpsec(next);
    applyResultVisibility(next);
    applyBlackDark(next);
    if (!prev) return;
    if (IS_HOME) {
      if (prev.home.enabled !== next.home.enabled) {
        window.location.reload();
        return;
      }
      if (next.home.enabled && homeApplyHook) homeApplyHook(next.home.elements);
    } else {
      const onContestProblems = /^\/c\/[^/]+\/p\/?$/.test(location.pathname);
      const onTodoButtonPage =
        /^\/problemset\/?$/.test(location.pathname) ||
        onContestProblems ||
        /^\/task_archive\/[^/]+\/?$/.test(location.pathname) ||
        /^\/problemset\/problem\/[^/]+/.test(location.pathname);
      if (
        (onTodoButtonPage && prev.features.todoButtons !== next.features.todoButtons) ||
        (onContestProblems && prev.features.solveCounts !== next.features.solveCounts)
      ) {
        window.location.reload();
      }
    }
  });

  function clean(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function cleanTaskTitle(text) {
    const s = clean(text);
    const stripped = s.replace(/\s*\([^()]+\)\s*$/, '').trim();
    return stripped || s;
  }

  function parseTaskUrl(pathname) {
    let m = pathname.match(/^\/c\/([^/]+)\/p\/([^/]+)\/?$/);
    if (m) {
      return { type: 'contest', slug: decodeURIComponent(m[1]), code: decodeURIComponent(m[2]) };
    }
    m = pathname.match(/^\/problemset\/problem\/([^/]+)(?:\/|$)/);
    if (m) {
      return { type: 'problemset', key: decodeURIComponent(m[1]) };
    }
    return null;
  }

  function todoHref(item) {
    if (item.contestSlug && item.code) {
      return '/c/' + encodeURIComponent(item.contestSlug) + '/p/' + encodeURIComponent(item.code) + '/';
    }
    return item.url || null;
  }

  function isTaskTodoItem(item) {
    return !!(item && item.id && item.name && todoHref(item));
  }

  let resultObserver = null;

  function markProblemsetResultCells() {
    if (!/^\/problemset\/?$/.test(location.pathname)) return;
    for (const table of document.querySelectorAll('table')) {
      const headers = Array.from(table.querySelectorAll('thead th'));
      const index = headers.findIndex((th) => /^(twój wynik|your score|your result)$/i.test(clean(th.textContent)));
      if (index < 0) continue;
      for (const row of table.querySelectorAll('tbody tr')) {
        if (row.children.length === 1 && row.children[0].hasAttribute('colspan')) continue;
        const cell = row.children[index];
        if (cell) cell.classList.add('szkpp-task-result-cell');
      }
    }
  }

  function markSubmissionReports() {
    for (const article of document.querySelectorAll('article.submission-report')) {
      if (article.dataset.szkppReport) continue;
      const headingEl = article.querySelector('h4, h3, h2');
      const heading = headingEl ? clean(headingEl.textContent).toLowerCase() : '';
      if (!heading) continue;
      const isInitial = /wstępn|initial|preliminary/.test(heading);
      article.classList.add(isInitial ? 'szkpp-report-initial' : 'szkpp-report-final');
      article.dataset.szkppReport = '1';
    }
  }

  function markResultElements() {
    markProblemsetResultCells();
    markSubmissionReports();
  }

  function stopResultObserver() {
    if (resultObserver) {
      resultObserver.disconnect();
      resultObserver = null;
    }
  }

  function applyResultVisibility(settings) {
    const root = document.documentElement;
    if (!root) return;
    const normalized = settings && settings.results ? settings : SPP.normalizeSettings(settings);
    const hideTask = normalized.results.showTaskResults === false;
    const hideSubmission = normalized.results.showSubmissionResults === false;
    const hideInitial = normalized.results.showInitialResults === false;
    root.classList.toggle('szkpp-hide-task-results', hideTask);
    root.classList.toggle('szkpp-hide-submission-results', hideSubmission);
    root.classList.toggle('szkpp-hide-initial-results', hideInitial);
    markResultElements();
    if (hideTask || hideSubmission || hideInitial) {
      if (!resultObserver && typeof MutationObserver !== 'undefined') {
        resultObserver = new MutationObserver(markResultElements);
        resultObserver.observe(root, { childList: true, subtree: true });
      }
    } else {
      stopResultObserver();
    }
  }

  /* =====================================================================
     Opsec mode: mask own username and avatar (streamer mode)
     ===================================================================== */

  const OPSEC_USERNAME = '[username]';
  const OPSEC_TEJTEK_USERNAME = 'tejtex';
  let opsecPlaceholder = OPSEC_USERNAME;
  let opsecEnabled = false;
  let opsecObserver = null;
  let opsecScheduled = false;
  let opsecUsername = '';
  let opsecMaskedTitle = '';

  function readOpsecUsername() {
    const el = document.querySelector('.oioioi-navbar__user .username');
    const name = el ? clean(el.textContent) : '';
    if (
      !name ||
      name === opsecPlaceholder ||
      name === OPSEC_USERNAME ||
      name === OPSEC_TEJTEK_USERNAME ||
      name === 'Zaloguj się' ||
      name === 'Log in'
    ) {
      return '';
    }
    return name;
  }

  function ensureOpsecUsername() {
    if (!opsecUsername) opsecUsername = readOpsecUsername();
    return opsecUsername;
  }

  function maskOpsecTitle(username) {
    const title = document.title || '';
    if (opsecMaskedTitle && title === opsecMaskedTitle) return;
    if (!title.includes(username)) {
      opsecMaskedTitle = '';
      return;
    }
    opsecMaskedTitle = title.split(username).join(opsecPlaceholder);
    document.title = opsecMaskedTitle;
  }

  function maskOpsecText(el, username) {
    if (clean(el.textContent) !== username) return;
    el.textContent = opsecPlaceholder;
    if (el.getAttribute('title') === username) el.setAttribute('title', opsecPlaceholder);
  }

  function remaskOpsecDom(oldValue, newValue) {
    for (const el of document.querySelectorAll('.username, td.user-cell')) {
      if (clean(el.textContent) === oldValue) el.textContent = newValue;
      if (el.getAttribute('title') === oldValue) el.setAttribute('title', newValue);
    }
    for (const el of document.querySelectorAll('[data-username]')) {
      if (el.getAttribute('data-username') === oldValue) el.setAttribute('data-username', newValue);
    }
    if (document.title.includes(oldValue)) {
      document.title = document.title.split(oldValue).join(newValue);
    }
    if (opsecMaskedTitle) opsecMaskedTitle = opsecMaskedTitle.split(oldValue).join(newValue);
  }

  function markOpsecDom() {
    if (!opsecEnabled) return;
    const username = ensureOpsecUsername();
    if (!username) return;

    for (const el of document.querySelectorAll('.username, td.user-cell')) maskOpsecText(el, username);
    for (const el of document.querySelectorAll('[data-username]')) {
      if (el.getAttribute('data-username') === username) el.setAttribute('data-username', opsecPlaceholder);
    }
    for (const img of document.querySelectorAll('.oioioi-navbar__user img.navbar-avatar')) {
      const prev = img.previousElementSibling;
      if (!prev || !prev.classList.contains('szkpp-opsec-default-icon')) {
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-user szkpp-opsec-default-icon';
        icon.setAttribute('aria-hidden', 'true');
        img.before(icon);
      }
    }
    maskOpsecTitle(username);
  }

  function scheduleOpsecMark() {
    if (opsecScheduled || !opsecEnabled) return;
    opsecScheduled = true;
    queueMicrotask(() => {
      opsecScheduled = false;
      markOpsecDom();
    });
  }

  function stopOpsecObserver() {
    if (opsecObserver) {
      opsecObserver.disconnect();
      opsecObserver = null;
    }
  }

  function applyOpsec(settings) {
    const root = document.documentElement;
    if (!root) return;
    const normalized = settings && settings.features ? settings : SPP.normalizeSettings(settings);
    const enabled = normalized.features.opsec === true;
    const placeholder = normalized.features.tejtex === true ? OPSEC_TEJTEK_USERNAME : OPSEC_USERNAME;
    if (placeholder !== opsecPlaceholder) {
      const previous = opsecPlaceholder;
      opsecPlaceholder = placeholder;
      remaskOpsecDom(previous, placeholder);
    }
    opsecEnabled = enabled;
    root.classList.toggle('szkpp-opsec', enabled);
    if (!enabled) {
      stopOpsecObserver();
      return;
    }
    markOpsecDom();
    if (!opsecObserver && typeof MutationObserver !== 'undefined') {
      opsecObserver = new MutationObserver(scheduleOpsecMark);
      opsecObserver.observe(root, { childList: true, subtree: true });
    }
  }

  function applyBlackDark(settings) {
    const root = document.documentElement;
    if (!root) return;
    const normalized = settings && settings.features ? settings : SPP.normalizeSettings(settings);
    root.classList.toggle('szkpp-black-dark', normalized.features.blackDark === true);
  }

  /* =====================================================================
     Virtual contests: task picker icons, corner widget and summary
     ===================================================================== */

  let virtualTicker = 0;
  let summaryComputing = false;
  let restoringVirtualResults = false;
  let summaryErrorKey = '';
  const virtualButtons = [];
  const summaryAttempted = new Set();

  SPP.onChange((name, value) => {
    if (name !== 'virtual') return;
    currentVirtual = SV.normalizeState(value);
    syncVirtualUi();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncVirtualUi();
  });

  function formatVirtualPoints(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '0';
    return value.toLocaleString('pl-PL', { maximumFractionDigits: 2 });
  }

  function getVirtualTargetTasks(state) {
    return state.draft.tasks;
  }

  async function updateVirtualState(mutator) {
    const raw = await SPP.read('virtual', null);
    const state = SV.normalizeState(raw);
    const changed = mutator(state, Date.now());
    if (changed === false) return state;
    await SPP.write('virtual', state);
    currentVirtual = state;
    syncVirtualUi();
    return state;
  }

  function updateVirtualButtons() {
    const selected = new Set(getVirtualTargetTasks(currentVirtual).map((task) => task.id));
    for (let i = virtualButtons.length - 1; i >= 0; i--) {
      const entry = virtualButtons[i];
      if (!entry.btn.isConnected) {
        virtualButtons.splice(i, 1);
        continue;
      }
      const total = entry.tasks.length;
      const added = entry.tasks.filter((task) => selected.has(task.id)).length;
      const allAdded = total > 0 && added === total;
      const someAdded = added > 0 && !allAdded;
      entry.btn.classList.toggle('is-added', allAdded);
      entry.btn.classList.toggle('is-partial', someAdded);
      entry.btn.setAttribute('aria-pressed', String(allAdded));
      entry.btn.innerHTML = CLOCK_ICON;
      const what = entry.group ? 'etap' : 'zadanie';
      const label = allAdded
        ? 'Usuń ' + what + ' z konkursu wirtualnego'
        : 'Dodaj ' + what + ' do konkursu wirtualnego';
      let titleText = label;
      if (someAdded && !entry.group) titleText = 'Usuń zadanie z konkursu wirtualnego';
      else if (someAdded) titleText = 'Dodaj pozostałe zadania etapu do konkursu wirtualnego';
      entry.btn.title = titleText + (entry.name ? ': ' + entry.name : '');
      entry.btn.setAttribute('aria-label', entry.btn.title);
    }
  }

  function makeVirtualToggle(tasks, isGroup, name) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'szkpp-virtual-toggle';
    btn.innerHTML = CLOCK_ICON;
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleVirtualTasks(tasks);
    });
    virtualButtons.push({ btn, tasks, group: !!isGroup, name: name || '' });
    return btn;
  }

  async function toggleVirtualTasks(tasks) {
    const wanted = SV.normalizeTaskList(tasks);
    if (!wanted.length) return;
    try {
      await updateVirtualState((state) => {
        const list = state.draft.tasks;
        const selected = new Set(list.map((task) => task.id));
        const allAdded = wanted.every((task) => selected.has(task.id));
        if (allAdded) {
          const removeIds = new Set(wanted.map((task) => task.id));
          const next = list.filter((task) => !removeIds.has(task.id));
          list.splice(0, list.length, ...next);
        } else {
          const merged = SV.normalizeTaskList([...list, ...wanted]);
          list.splice(0, list.length, ...merged);
        }
      });
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] virtual list update failed', err);
    }
  }

  function injectVirtualIcons() {
    const path = location.pathname;
    if (/^\/problemset\/?$/.test(path)) {
      for (const table of document.querySelectorAll('table')) {
        for (const tr of table.querySelectorAll('tbody tr')) {
          if (tr.querySelector('.szkpp-virtual-toggle')) continue;
          const found = metaFromRow(tr);
          if (!found || !found.link) continue;
          const task = SV.normalizeTask(found.meta);
          if (!task) continue;
          const next = found.link.nextElementSibling;
          const anchor = next && next.classList.contains('szkpp-todo-toggle') ? next : found.link;
          anchor.insertAdjacentElement('afterend', makeVirtualToggle([task], false, task.name));
        }
      }
      updateVirtualButtons();
      return;
    }
    if (/^\/problemset\/problem\/[^/]+/.test(path)) {
      const title = document.querySelector('.problem-title');
      if (!title || title.querySelector('.szkpp-virtual-toggle')) return;
      const match = path.match(/^\/problemset\/problem\/([^/]+)/);
      if (!match) return;
      const key = decodeURIComponent(match[1]);
      const h1 = title.querySelector('h1');
      const raw = h1 ? clean(h1.textContent) : '';
      const task = SV.parseTaskHref(raw, '/problemset/problem/' + encodeURIComponent(key) + '/site/');
      if (!task) return;
      title.classList.add('szkpp-problem-title');
      const btn = makeVirtualToggle([task], false, task.name);
      btn.classList.add('szkpp-problem-virtual-toggle');
      title.append(btn);
      updateVirtualButtons();
      return;
    }
    if (/^\/task_archive\/[^/]+\/?$/.test(path)) {
      const container = document.querySelector('#problemgroups');
      if (!container) return;
      const parsed = SV.parseArchiveContainer(container);
      const visit = (groups) => {
        for (const group of groups) {
          const tasks = SV.collectGroupTasks(group, false);
          if (tasks.length && group.headingEl && !group.headingEl.querySelector('.szkpp-virtual-toggle')) {
            group.headingEl.appendChild(makeVirtualToggle(tasks, true, group.title));
          }
          visit(group.groups);
        }
      };
      visit(parsed.groups);
      for (const anchor of document.querySelectorAll('td.task-archive-problem-name a[href]')) {
        const next = anchor.nextElementSibling;
        if (next && next.classList.contains('szkpp-virtual-toggle')) continue;
        const task = SV.parseTaskHref(anchor.textContent, anchor.getAttribute('href') || '');
        if (!task) continue;
        anchor.insertAdjacentElement('afterend', makeVirtualToggle([task], false, task.name));
      }
      updateVirtualButtons();
    }
  }

  function virtualWidgetTasksHtml(tasks) {
    if (!tasks.length) return '<div class="text-muted small px-1 py-1">Brak zadań</div>';
    return (
      '<ol class="list-group list-group-flush list-group-numbered szkpp-vw-tasks">' +
      tasks
        .map((task) => {
          return `<li class="list-group-item"><a href="${SV.escapeHtml(SV.ORIGIN + task.url)}">${SV.escapeHtml(task.name)}</a></li>`;
        })
        .join('') +
      '</ol>'
    );
  }

  function virtualResultsModalHtml(bodyHtml) {
    return `<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Wyniki konkursu wirtualnego</h5>
          <button type="button" class="szkpp-vresults-x szkpp-vresults-close" title="Zamknij" aria-label="Zamknij">×</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>`;
  }

  function virtualResultsHtml(result) {
    const taskCount = result.tasks.length;
    const stats = `<div class="row text-center g-3 mb-3">
      <div class="col"><div class="fs-3">${SV.escapeHtml(formatVirtualPoints(result.totalScore))} / ${result.maxScore}</div><div class="text-muted">punkty</div></div>
      <div class="col"><div class="fs-3">${result.solved} / ${taskCount}</div><div class="text-muted">rozwiązane</div></div>
      <div class="col"><div class="fs-3">${result.attempts}</div><div class="text-muted">zgłoszenia</div></div>
      <div class="col"><div class="fs-3">${SV.formatElapsed(result.elapsedMs)}</div><div class="text-muted">czas</div></div>
    </div>`;
    const rows = result.tasks.length
      ? result.tasks
          .map((task) => {
            return `<tr>
              <td><a href="${SV.escapeHtml(SV.ORIGIN + task.url)}" class="text-decoration-none">${SV.escapeHtml(task.name)}</a></td>
              <td class="text-end">${task.best === null ? '—' : SV.escapeHtml(formatVirtualPoints(task.best))}</td>
              <td class="text-end">${task.attempts}</td>
              <td class="text-end text-nowrap">${task.firstFullMs === null ? '—' : SV.formatElapsed(task.firstFullMs)}</td>
            </tr>`;
          })
          .join('')
      : '<tr><td colspan="4" class="text-muted">Brak zadań</td></tr>';
    return `${stats}
      <div class="table-responsive">
        <table class="table table-striped mb-0 align-middle">
          <thead><tr><th>Zadanie</th><th class="text-end">Pkt</th><th class="text-end">Próby</th><th class="text-end">Czas</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function renderVirtualResults() {
    const run = currentVirtual.run;
    const finished = !!(run && Date.now() >= run.endsAt);
    let el = document.getElementById('szkpp-vresults');
    if (!finished || run.resultsClosed || !document.body) {
      if (el) el.remove();
      if (document.body) document.body.classList.remove('szkpp-vresults-open');
      return;
    }
    const scrollTop = el ? el.scrollTop : 0;
    if (!el) {
      el = document.createElement('div');
      el.id = 'szkpp-vresults';
      el.className = 'modal szkpp-vresults';
      document.body.appendChild(el);
    }
    document.body.classList.add('szkpp-vresults-open');
    const key = run.id + ':' + run.endsAt + ':' + SV.tasksSignature(run.tasks);
    const result = run.result && SV.resultIsFresh(run) ? run.result : null;
    let bodyHtml;
    if (result) {
      bodyHtml = virtualResultsHtml(result);
    } else if (summaryErrorKey === key) {
      bodyHtml = `<p class="text-muted">Nie udało się wczytać wyników.</p>
        <button type="button" class="btn btn-outline-secondary szkpp-vresults-retry">Ponów</button>`;
    } else {
      bodyHtml = '<p class="text-muted mb-0">Liczę wyniki…</p>';
    }
    el.innerHTML = virtualResultsModalHtml(bodyHtml);
    const modalBody = el.querySelector('.modal-body');
    if (modalBody) modalBody.scrollTop = scrollTop;
    const closeResults = () => {
      updateVirtualState((state) => {
        if (!state.run) return false;
        state.run = null;
        state.draft = { tasks: [], durationMin: SV.DEFAULT_DURATION_MIN };
      }).catch((err) => {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] virtual results close failed', err);
      });
    };
    el.onclick = (event) => {
      if (event.target === el) closeResults();
    };
    const closeBtn = el.querySelector('.szkpp-vresults-close');
    if (closeBtn) closeBtn.addEventListener('click', closeResults);
    const retryBtn = el.querySelector('.szkpp-vresults-retry');
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        summaryAttempted.delete(key);
        summaryErrorKey = '';
        renderVirtualResults();
        maybeComputeVirtualSummary(currentVirtual.run);
      });
    }
  }

  function renderVirtualWidget() {
    const run = currentVirtual.run;
    let el = document.getElementById('szkpp-vwidget');
    const running = !!(run && Date.now() < run.endsAt);
    if (!running || !document.body) {
      if (el) el.remove();
      return;
    }
    const collapsed = run.collapsed === true;
    if (!el) {
      el = document.createElement('aside');
      el.id = 'szkpp-vwidget';
      el.setAttribute('aria-label', 'Konkurs wirtualny');
      document.body.appendChild(el);
    }
    el.className = 'card szkpp-vwidget' + (collapsed ? ' is-collapsed' : '');
    el.innerHTML = `<div class="card-header szkpp-vw-head">
        <span class="fw-semibold">Konkurs wirtualny</span>
        <div class="d-flex align-items-center gap-2">
          <span class="szkpp-vw-timer">${SV.formatClock(run.endsAt - Date.now())}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary szkpp-vw-collapse py-0 px-1" title="${
            collapsed ? 'Rozwiń' : 'Zwiń'
          }" aria-label="${collapsed ? 'Rozwiń' : 'Zwiń'} panel konkursu wirtualnego" aria-expanded="${!collapsed}">
            <i class="fa-solid ${collapsed ? 'fa-chevron-up' : 'fa-chevron-down'}" aria-hidden="true"></i>
          </button>
        </div>
      </div>
      <div class="card-body szkpp-vw-body">${virtualWidgetTasksHtml(run.tasks)}</div>`;
    const collapseBtn = el.querySelector('.szkpp-vw-collapse');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', (event) => {
        event.preventDefault();
        const nowCollapsed = run.collapsed !== true;
        updateVirtualState((state) => {
          if (!state.run) return false;
          state.run.collapsed = nowCollapsed;
        }).catch((err) => {
          if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] virtual widget collapse failed', err);
        });
      });
    }
  }

  function updateVirtualWidgetTimer() {
    const run = currentVirtual.run;
    const el = document.getElementById('szkpp-vwidget');
    if (!run || !el) return;
    const timer = el.querySelector('.szkpp-vw-timer');
    if (!timer) return;
    timer.textContent = Date.now() < run.endsAt ? SV.formatClock(run.endsAt - Date.now()) : '00:00:00';
  }

  async function maybeComputeVirtualSummary(run) {
    if (!run || Date.now() < run.endsAt || SV.resultIsFresh(run)) return;
    const key = run.id + ':' + run.endsAt + ':' + SV.tasksSignature(run.tasks);
    if (summaryComputing || summaryAttempted.has(key)) return;
    summaryAttempted.add(key);
    summaryComputing = true;
    try {
      const submissions = await SV.fetchRunSubmissions(run, SV.ORIGIN);
      if (!SPP.isContextValid()) return;
      await updateVirtualState((state) => {
        const current = state.run;
        if (
          !current ||
          current.id !== run.id ||
          current.endsAt !== run.endsAt ||
          SV.tasksSignature(current.tasks) !== SV.tasksSignature(run.tasks)
        ) {
          return false;
        }
        current.result = SV.buildSummary(current, submissions);
      });
      if (summaryErrorKey === key) summaryErrorKey = '';
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) {
        summaryErrorKey = key;
        renderVirtualResults();
      }
    } finally {
      summaryComputing = false;
    }
  }

  async function restoreVirtualResultsIfNeeded(run) {
    if (!run || !run.restoreResults || restoringVirtualResults || Date.now() < run.endsAt) return;
    restoringVirtualResults = true;
    try {
      const restore = run.restoreResults;
      const settings = await SPP.readSettings();
      settings.results.showTaskResults = restore.showTaskResults !== false;
      settings.results.showSubmissionResults = restore.showSubmissionResults !== false;
      await SPP.writeSettings(settings);
      currentSettings = settings;
      applyResultVisibility(settings);
      if (!SPP.isContextValid()) return;
      await updateVirtualState((state) => {
        if (!state.run || state.run.id !== run.id || !state.run.restoreResults) return false;
        state.run.restoreResults = null;
      });
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] failed to restore results settings', err);
    } finally {
      restoringVirtualResults = false;
    }
  }

  function startVirtualTicker() {
    if (virtualTicker) {
      window.clearInterval(virtualTicker);
      virtualTicker = 0;
    }
    renderVirtualWidget();
    renderVirtualResults();
    updateVirtualWidgetTimer();
    const run = currentVirtual.run;
    if (!run) return;
    if (Date.now() >= run.endsAt) {
      restoreVirtualResultsIfNeeded(run);
      maybeComputeVirtualSummary(run);
      return;
    }
    virtualTicker = window.setInterval(() => {
      const current = currentVirtual.run;
      if (!current || Date.now() >= current.endsAt) {
        window.clearInterval(virtualTicker);
        virtualTicker = 0;
        renderVirtualWidget();
        renderVirtualResults();
        updateVirtualWidgetTimer();
        if (current) {
          restoreVirtualResultsIfNeeded(current);
          maybeComputeVirtualSummary(current);
        }
        return;
      }
      updateVirtualWidgetTimer();
    }, 1000);
  }

  function syncVirtualUi() {
    updateVirtualButtons();
    startVirtualTicker();
  }

  /* =====================================================================
     Home page: three-column start page
     ===================================================================== */

  const HOME_HTML = `
    <div class="szkpp-home">
      <div class="szkpp-grid">
        <aside class="szkpp-contests" aria-label="Konkursy">
          <div class="card szkpp-card">
            <div class="card-header">
              <h2 class="card-title mb-0">Konkursy</h2>
            </div>
            <div class="list-group list-group-flush szkpp-contest-list" id="szkpp-contest-list"></div>
          </div>
        </aside>

        <section class="szkpp-center" aria-label="Przegląd">
          <div class="szkpp-hero">
            <div class="szkpp-brand" aria-label="Szkopuł">
              <img src="/static/szkopul/szkopul-logo-5.svg" alt="Szkopuł" draggable="false">
            </div>
            <div class="szkpp-search" id="szkpp-search">
              <span class="szkpp-search-icon">${SEARCH_ICON}</span>
              <input class="form-control szkpp-search-input" id="szkpp-search-input" type="search"
                     placeholder="Szukaj konkursów, zadań i todo…" aria-label="Szukaj konkursów, zadań i todo"
                     autocomplete="off" spellcheck="false">
              <kbd class="szkpp-search-kbd" aria-hidden="true">Ctrl K</kbd>
              <div class="card szkpp-search-panel" id="szkpp-search-panel" hidden>
                <div class="list-group list-group-flush" id="szkpp-search-results"></div>
              </div>
            </div>
          </div>
          <section class="szkpp-activity" aria-label="Aktywność">
            <div class="szkpp-hm-scroll">
              <div class="szkpp-hm-inner">
                <div class="szkpp-hm-months" id="szkpp-hm-months" aria-hidden="true"></div>
                <div class="szkpp-hm-body">
                  <div class="szkpp-hm-days" aria-hidden="true">
                    <span style="grid-row: 1">Pon</span>
                    <span style="grid-row: 3">Śr</span>
                    <span style="grid-row: 5">Pt</span>
                  </div>
                  <div class="szkpp-hm-grid" id="szkpp-hm-grid" role="img" aria-label="Aktywność z ostatniego roku"></div>
                </div>
                <div class="szkpp-hm-foot">
                  <p class="szkpp-hm-stats" id="szkpp-hm-stats">
                    <span><strong id="szkpp-hm-total">…</strong> <span id="szkpp-hm-total-label">zgłoszeń</span></span>
                    <span><strong id="szkpp-hm-tasks">…</strong> <span id="szkpp-hm-tasks-label">rozwiązanych zadań</span></span>
                    <span><strong id="szkpp-hm-streak">…</strong> <span id="szkpp-hm-streak-label">dni streaku</span></span>
                  </p>
                  <p class="szkpp-hm-stats szkpp-hm-note" id="szkpp-hm-note" hidden>Zaloguj się, aby zobaczyć swoją aktywność</p>
                  <div class="szkpp-hm-legend" aria-hidden="true">
                    <span class="szkpp-hm-less">Mniej</span><i class="szkpp-sw0"></i><i class="szkpp-sw1"></i><i class="szkpp-sw2"></i><i class="szkpp-sw3"></i><i class="szkpp-sw4"></i><span class="szkpp-hm-more">Więcej</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </section>

        <aside class="szkpp-todo" aria-labelledby="szkpp-todo-title">
          <div class="card szkpp-card">
            <div class="card-header">
              <h2 id="szkpp-todo-title" class="card-title mb-0">Do zrobienia</h2>
              <span class="szkpp-todo-count" id="szkpp-todo-count">Pozostało 0</span>
            </div>
            <ul class="list-group list-group-flush szkpp-todo-list" id="szkpp-todo-list"></ul>
            <div class="szkpp-todo-actions">
              <button type="button" class="szkpp-todo-action" id="szkpp-todo-random" title="Otwórz losowe nierozwiązane zadanie z listy do zrobienia">
                ${SHUFFLE_ICON}<span>Losowe zadanie</span>
              </button>
              <button type="button" class="szkpp-todo-action" id="szkpp-todo-clear" title="Usuń rozwiązane zadania z listy do zrobienia">
                ${TRASH_ICON}<span>Usuń ukończone</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
      <canvas class="szkpp-fireworks" id="szkpp-fireworks" aria-hidden="true" hidden></canvas>
      <canvas class="szkpp-snow" id="szkpp-snow" aria-hidden="true" hidden></canvas>
      <canvas class="szkpp-spring" id="szkpp-spring" aria-hidden="true" hidden></canvas>
    </div>`;

  function getUsername() {
    if (opsecEnabled) {
      const masked = ensureOpsecUsername();
      if (masked) return masked;
    }
    const el = document.querySelector('.oioioi-navbar__user strong.username');
    return el ? clean(el.textContent) : '';
  }

  function dateKey(date) {
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + m + '-' + d;
  }

  function previousDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return dateKey(new Date(y, m - 1, d - 1));
  }

  function parseSubmissions(doc) {
    const out = {};
    for (const row of doc.querySelectorAll('table.submission tbody tr[id^="report"]')) {
      const match = row.id.match(/\d+/);
      if (!match) continue;
      const id = match[0];
      const link = row.querySelector('[id="submission' + id + '-link"]');
      const dayMatch = ((link && link.textContent) || '').match(/\d{4}-\d{2}-\d{2}/);
      const linkAnchor = link ? link.querySelector('a[href]') : null;
      let contestSlug = '';
      if (linkAnchor) {
        try {
          const linkPath = new URL(linkAnchor.getAttribute('href') || '', location.origin).pathname;
          const contestMatch = linkPath.match(/^\/c\/([^/]+)\/s\/\d+\/?$/);
          if (contestMatch) contestSlug = decodeURIComponent(contestMatch[1]);
        } catch (err) {
          /* ignore malformed links */
        }
      }
      const taskEl = row.querySelector('[id="submission' + id + '-problem-instance"]');
      const rawTask = clean(taskEl ? taskEl.textContent : '');
      if (!dayMatch || !rawTask) continue;
      const codeMatch = rawTask.match(/\(([^()]+)\)\s*$/);
      const code = codeMatch ? codeMatch[1].trim() : '';
      const statusEl = row.querySelector('[id="submission' + id + '-status"]');
      const cls = (statusEl && statusEl.className) || '';
      const solved = /(?:^|\s)submission--OK100(?:\s|$)/.test(cls);
      const scoreEl = row.querySelector('[id="submission' + id + '-score"]');
      const scoreMatch = clean(scoreEl ? scoreEl.textContent : '').match(/-?\d+(?:[.,]\d+)?/);
      const score = scoreMatch ? Number(scoreMatch[0].replace(',', '.')) : null;
      out[id] = {
        d: dayMatch[0],
        t: cleanTaskTitle(rawTask),
        c: code,
        cs: contestSlug,
        s: solved,
        sc: score,
      };
    }
    return out;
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

  function computeTaskStats() {
    const byName = new Map();
    const byCode = new Map();
    const byContestCode = new Map();
    const psByName = new Map();
    const psByCode = new Map();
    const psByKey = new Map();
    const add = (map, key, entry) => {
      let info = map.get(key);
      if (!info) {
        info = { attempts: 0, solved: false, bestPoints: null };
        map.set(key, info);
      }
      info.attempts++;
      if (typeof entry.sc === 'number') {
        if (info.bestPoints === null || entry.sc > info.bestPoints) info.bestPoints = entry.sc;
      }
      if (entry.s) info.solved = true;
    };
    for (const entry of Object.values(activity.submissions || {})) {
      if (!entry || !entry.d || !entry.t) continue;
      add(byName, entry.t.toLowerCase(), entry);
      if (entry.c) {
        add(byCode, entry.c.toLowerCase(), entry);
        if (entry.cs) add(byContestCode, entry.cs.toLowerCase() + '\u0000' + entry.c.toLowerCase(), entry);
      }
      if (!entry.cs) {
        add(psByName, entry.t.toLowerCase(), entry);
        if (entry.c) add(psByCode, entry.c.toLowerCase(), entry);
        if (entry.k) add(psByKey, entry.k, entry);
      }
    }
    return { byName, byCode, byContestCode, psByName, psByCode, psByKey };
  }

  function getTaskStatus(item, stats) {
    if (!activity.user) {
      return { state: 'unknown', label: 'Zaloguj się, aby śledzić', icon: STATUS_TODO_ICON, pill: null };
    }
    if (!activity.loaded) {
      return { state: 'pending', label: 'Sprawdzanie…', icon: STATUS_TODO_ICON, pill: null };
    }
    const nameKey = cleanTaskTitle(item.name || '').toLowerCase();
    let info = null;
    if (item.contestSlug && item.code) {
      info = stats.byContestCode.get(String(item.contestSlug).toLowerCase() + '\u0000' + String(item.code).toLowerCase()) || null;
    } else if (item.key) {
      info = stats.psByKey.get(String(item.key)) || null;
    } else {
      info = stats.byName.get(nameKey);
      if (!info && item.code) info = stats.byCode.get(String(item.code).toLowerCase()) || null;
    }
    if (!info) return { state: 'new', label: 'Nie rozpoczęte', icon: STATUS_TODO_ICON, pill: null };
    if (info.solved) {
      const pts = info.bestPoints === null ? 100 : info.bestPoints;
      return {
        state: 'solved',
        label: 'Rozwiązane',
        icon: STATUS_SOLVED_ICON,
        pill: { text: formatPoints(pts), cls: 'text-bg-success' },
      };
    }
    const pts = info.bestPoints === null ? 0 : info.bestPoints;
    return {
      state: 'attempted',
      label: 'Podjęta próba',
      icon: STATUS_ATTEMPTED_ICON,
      pill: { text: formatPoints(pts), cls: pts > 0 ? 'text-bg-warning' : 'text-bg-danger' },
    };
  }

  function computeActivity() {
    const byDay = new Map();
    const firstSolved = new Map();
    let totalSubs = 0;

    for (const entry of Object.values(activity.submissions || {})) {
      if (!entry || !entry.d || !entry.t) continue;
      totalSubs++;
      let day = byDay.get(entry.d);
      if (!day) {
        day = { subs: 0, solved: 0 };
        byDay.set(entry.d, day);
      }
      day.subs++;
      if (entry.s) {
        const code = String(entry.c || '').trim().toLowerCase();
        const contest = String(entry.cs || '').trim().toLowerCase();
        const key = contest && code ? 'c:' + contest + ':' + code : 't:' + cleanTaskTitle(entry.t || '').toLowerCase();
        const prev = firstSolved.get(key);
        if (!prev || entry.d < prev) firstSolved.set(key, entry.d);
      }
    }
    for (const day of firstSolved.values()) byDay.get(day).solved++;

    const today = new Date();
    let cursor = dateKey(today);
    const hasToday = (byDay.get(cursor)?.solved || 0) > 0;
    if (!hasToday) cursor = previousDateKey(cursor);
    let streak = 0;
    while ((byDay.get(cursor)?.solved || 0) > 0) {
      streak++;
      cursor = previousDateKey(cursor);
    }

    return { byDay, totalSubs, tasksSolved: firstSolved.size, streak };
  }

  function renderActivity() {
    const stats = document.getElementById('szkpp-hm-stats');
    const note = document.getElementById('szkpp-hm-note');
    const grid = document.getElementById('szkpp-hm-grid');
    if (!stats || !note || !grid) return;

    if (!activity.user) {
      stats.hidden = true;
      note.hidden = false;
      for (const cell of heatCells.values()) {
        cell.classList.remove('l1', 'l2', 'l3', 'l4');
        cell.title = cell.dataset.date + ': zaloguj się, aby zobaczyć aktywność';
      }
      grid.setAttribute('aria-label', 'Aktywność: zaloguj się, aby zobaczyć swoją aktywność');
      if (renderTodoHook) renderTodoHook();
      return;
    }

    stats.hidden = false;
    note.hidden = true;
    const { byDay, totalSubs, tasksSolved, streak } = computeActivity();

    let maxDay = 0;
    for (const key of heatCells.keys()) {
      const value = byDay.get(key)?.solved || 0;
      if (value > maxDay) maxDay = value;
    }
    const t1 = Math.max(1, Math.ceil(maxDay / 4));
    const t2 = Math.max(t1 + 1, Math.ceil(maxDay / 2));
    const t3 = Math.max(t2 + 1, Math.ceil((maxDay * 3) / 4));

    for (const [key, cell] of heatCells) {
      const info = byDay.get(key);
      const value = info ? info.solved : 0;
      cell.classList.remove('l1', 'l2', 'l3', 'l4');
      if (value > 0) {
        const level = value <= t1 ? 1 : value <= t2 ? 2 : value <= t3 ? 3 : 4;
        cell.classList.add('l' + level);
      }
      let tip =
        key + ': ' + value + ' ' + plural(value, 'rozwiązane zadanie', 'rozwiązane zadania', 'rozwiązanych zadań');
      if (info && info.subs) {
        tip += ', ' + info.subs + ' ' + plural(info.subs, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń');
      }
      cell.title = tip;
    }

    document.getElementById('szkpp-hm-total').textContent = totalSubs.toLocaleString('pl-PL');
    document.getElementById('szkpp-hm-total-label').textContent =
      plural(totalSubs, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń');
    document.getElementById('szkpp-hm-tasks').textContent = tasksSolved.toLocaleString('pl-PL');
    document.getElementById('szkpp-hm-tasks-label').textContent =
      plural(tasksSolved, 'rozwiązane zadanie', 'rozwiązane zadania', 'rozwiązanych zadań');
    document.getElementById('szkpp-hm-streak').textContent = String(streak);
    document.getElementById('szkpp-hm-streak-label').textContent = streak === 1 ? 'dzień streaku' : 'dni streaku';
    grid.setAttribute(
      'aria-label',
      'Aktywność: ' + totalSubs + ' ' + plural(totalSubs, 'zgłoszenie', 'zgłoszenia', 'zgłoszeń') + ', ' +
        tasksSolved + ' ' + plural(tasksSolved, 'rozwiązane zadanie', 'rozwiązane zadania', 'rozwiązanych zadań') +
        ', ' + streak + ' ' + (streak === 1 ? 'dzień streaku' : 'dni streaku')
    );
    if (renderTodoHook) renderTodoHook();
  }

  async function syncActivity(user) {
    if (!user || activitySyncing || !SPP.isContextValid()) return;
    activitySyncing = true;
    try {
      const cached = await SPP.read('activity', null);
      let cache;
      const sameVersion = !!cached && cached.v === ACTIVITY_VERSION;
      if (cached && cached.user === user && cached.submissions) {
        if (sameVersion) {
          cache = cached;
        } else {
          cache = { v: ACTIVITY_VERSION, user, submissions: { ...cached.submissions }, complete: false, fullRefreshAt: 0 };
        }
        activity = { ...cache, loaded: true };
        renderActivity();
      } else {
        cache = { v: ACTIVITY_VERSION, user, submissions: {}, complete: false, fullRefreshAt: 0 };
      }
      const onlyNew = sameVersion && !!cache.complete && Date.now() - (cache.fullRefreshAt || 0) < FULL_REFRESH_MS;

      for (let page = 1; page <= 300; page++) {
        const res = await fetch('/submissions/?page=' + page, {
          credentials: 'same-origin',
          headers: { Accept: 'text/html' },
        });
        if (!res.ok) break;
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        if (!doc.querySelector('table.submission')) break;
        if (!SPP.isContextValid()) break;

        const rows = parseSubmissions(doc);
        const reachedKnown = onlyNew && Object.keys(rows).some((id) => id in cache.submissions);
        for (const [id, row] of Object.entries(rows)) {
          const old = cache.submissions[id];
          if (old && old.k !== undefined) row.k = old.k;
        }
        Object.assign(cache.submissions, rows);
        cache.updatedAt = Date.now();

        activity = { ...cache, loaded: true };
        renderActivity();

        const hasNext = !!doc.querySelector('.pagination .page-item:last-child:not(.disabled) a');
        const done = !hasNext || reachedKnown;
        if (done) {
          cache.complete = true;
          if (!onlyNew) cache.fullRefreshAt = Date.now();
        }
        const saved = await SPP.write('activity', cache);
        if (done || !saved) break;
      }
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) {
        console.warn('[szkopul++] failed to load submission history', err);
        if (!activity.loaded && SPP.isContextValid()) {
          activity = { ...activity, loaded: true };
          renderActivity();
        }
      }
    } finally {
      activitySyncing = false;
    }
  }

  function showHomeUpdateNotice() {
    const WhatsNew = globalThis.SzkopulPPWhatsNew;
    const runtime =
      (globalThis.browser && globalThis.browser.runtime) || (globalThis.chrome && globalThis.chrome.runtime);
    const version =
      runtime && typeof runtime.getManifest === 'function' ? runtime.getManifest().version : '';
    if (!WhatsNew || !version) return;
    return Promise.all([
      SPP.read('seenHomeVersion', '').catch(() => ''),
      SPP.hasStoredData().catch(() => false),
    ]).then(([seenVersion, hasData]) => {
        if (seenVersion === version) return;
        if (!seenVersion && !hasData) {
          SPP.write('seenHomeVersion', version).catch(() => {});
          return;
        }
        const releases = WhatsNew.changesSince(seenVersion, version);
        if (!releases.length) {
          SPP.write('seenHomeVersion', version).catch(() => {});
          return;
        }
        if (document.querySelector('.szkpp-whatsnew-backdrop')) return;

        const backdrop = document.createElement('div');
        backdrop.className = 'szkpp-whatsnew-backdrop';
        const card = document.createElement('div');
        card.className = 'szkpp-whatsnew-card';
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        card.setAttribute('aria-labelledby', 'szkpp-whatsnew-title');

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'szkpp-whatsnew-close';
        closeButton.title = 'Zamknij';
        closeButton.setAttribute('aria-label', 'Zamknij');
        closeButton.innerHTML =
          '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/></svg>';
        const close = () => {
          backdrop.remove();
          SPP.write('seenHomeVersion', version).catch(() => {});
        };
        closeButton.addEventListener('click', close);

        const body = document.createElement('div');
        body.className = 'szkpp-whatsnew-body';

        const title = document.createElement('h2');
        title.className = 'szkpp-whatsnew-title';
        title.id = 'szkpp-whatsnew-title';
        title.textContent = 'Szkopuł++ został zaktualizowany do ' + version + '!';

        const subtitle = document.createElement('p');
        subtitle.className = 'szkpp-whatsnew-subtitle';
        subtitle.textContent = 'Co nowego';

        for (const release of releases) {
          if (releases.length > 1) {
            const releaseVersion = document.createElement('p');
            releaseVersion.className = 'szkpp-whatsnew-version';
            releaseVersion.textContent = 'v' + release.version;
            body.appendChild(releaseVersion);
          }
          const list = document.createElement('ul');
          list.className = 'szkpp-whatsnew-list';
          for (const item of release.items) {
            const li = document.createElement('li');
            li.textContent = item;
            list.appendChild(li);
          }
          body.appendChild(list);
        }

        const changelog = document.createElement('a');
        changelog.className = 'szkpp-whatsnew-link';
        changelog.href = WhatsNew.CHANGELOG_URL;
        changelog.target = '_blank';
        changelog.rel = 'noopener';
        changelog.textContent = 'Pełny changelog';

        body.prepend(subtitle);
        body.prepend(title);
        body.appendChild(changelog);
        card.append(closeButton, body);
        backdrop.appendChild(card);
        document.body.appendChild(backdrop);
        const onKeydown = (event) => {
          if (event.key !== 'Escape') return;
          document.removeEventListener('keydown', onKeydown);
          close();
        };
        document.addEventListener('keydown', onKeydown);
      });
  }

  async function initHome(initialSettings) {
    const container = document.querySelector('.szkopul-dashboard__container.body, .container.body');
    if (!container || container.dataset.szkppHome) return;

    document.body.classList.add('szkpp-home-page');
    container.classList.add('szkpp-home-container');
    container.dataset.szkppHome = '1';
    container.innerHTML = HOME_HTML;
    const snowCanvas = document.getElementById('szkpp-snow');
    const snow = snowCanvas && globalThis.SzkopulPPSnow ? globalThis.SzkopulPPSnow.create(snowCanvas) : null;
    const springCanvas = document.getElementById('szkpp-spring');
    const spring = springCanvas && globalThis.SzkopulPPSpring ? globalThis.SzkopulPPSpring.create(springCanvas) : null;
    const fireworksCanvas = document.getElementById('szkpp-fireworks');
    const fireworks = fireworksCanvas && globalThis.SzkopulPPFireworks ? globalThis.SzkopulPPFireworks.create(fireworksCanvas) : null;
    let homeElements = (initialSettings && initialSettings.home && initialSettings.home.elements) || SPP.normalizeSettings(initialSettings).home.elements;
    function syncSeasonEffects(elements = homeElements) {
      const enabled = elements.snow !== false;
      const season = SPP.getEffectSeason();
      const newyear = enabled && season === 'newyear' && !!fireworks;
      if (snow) snow.setEnabled(enabled && season === 'snow');
      if (spring) spring.setEnabled(enabled && season === 'spring');
      if (fireworks) fireworks.setEnabled(newyear);
      document.documentElement.classList.toggle('szkpp-newyear', newyear);
    }
    window.setInterval(() => {
      if (!document.hidden) syncSeasonEffects();
    }, 60 * 1000);
    buildHeatmap();

    function fitHeatmap() {
      const activity = document.querySelector('.szkpp-activity');
      if (!activity) return;
      const width = activity.clientWidth;
      if (!width) return;
      const styles = getComputedStyle(activity);
      const gap = parseFloat(styles.getPropertyValue('--gap')) || 0;
      const daycol = parseFloat(styles.getPropertyValue('--daycol')) || 0;
      const daygap = parseFloat(styles.getPropertyValue('--daygap')) || 0;
      const available = width - daycol - daygap - 52 * gap;
      const cell = Math.max(2, Math.min(11, Math.floor((available / 53) * 100) / 100));
      activity.style.setProperty('--cell', cell + 'px');
    }
    fitHeatmap();
    window.addEventListener('resize', fitHeatmap);
    if (window.ResizeObserver) {
      const activityEl = document.querySelector('.szkpp-activity');
      if (activityEl) {
        const heatmapObserver = new ResizeObserver(fitHeatmap);
        heatmapObserver.observe(activityEl);
      }
    }

    const contestList = document.getElementById('szkpp-contest-list');
    const todoList = document.getElementById('szkpp-todo-list');
    const todoCount = document.getElementById('szkpp-todo-count');
    const randomBtn = document.getElementById('szkpp-todo-random');
    const clearBtn = document.getElementById('szkpp-todo-clear');
    let lastTodoSignature = '';

    const searchRoot = document.getElementById('szkpp-search');
    const searchInput = document.getElementById('szkpp-search-input');
    const searchPanel = document.getElementById('szkpp-search-panel');
    const searchResults = document.getElementById('szkpp-search-results');
    const searchState = { timer: 0, seq: 0, active: -1, items: [], remote: [], remoteQuery: '', loading: false };

    function foldSearch(text) {
      return (text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    }

    function hideSearch() {
      searchPanel.hidden = true;
      searchState.active = -1;
    }

    function applyHomeSettings(elements) {
      homeElements = elements;
      const brand = document.querySelector('.szkpp-brand');
      const activity = document.querySelector('.szkpp-activity');
      const contests = document.querySelector('.szkpp-contests');
      const todo = document.querySelector('.szkpp-todo');
      const center = document.querySelector('.szkpp-center');
      const hero = document.querySelector('.szkpp-hero');
      const grid = document.querySelector('.szkpp-grid');
      if (!grid) return;
      if (brand) brand.hidden = !elements.logo;
      if (searchRoot) searchRoot.hidden = !elements.search;
      if (!elements.search) hideSearch();
      syncSeasonEffects(elements);
      if (activity) activity.hidden = !elements.heatmap;
      if (contests) contests.hidden = !elements.contests;
      if (todo) todo.hidden = !elements.todo;
      const heroHidden = !elements.logo && !elements.search;
      if (hero) hero.hidden = heroHidden;
      const centerHidden = heroHidden && !elements.heatmap;
      if (center) center.hidden = centerHidden;
      grid.classList.toggle('szkpp-hide-contests', !elements.contests);
      grid.classList.toggle('szkpp-hide-todo', !elements.todo);
      grid.classList.toggle('szkpp-hide-center', centerHidden);
    }

    function setSearchActive(index) {
      const links = Array.from(searchResults.querySelectorAll('.szkpp-search-item'));
      if (!links.length) {
        searchState.active = -1;
        return;
      }
      if (index < 0) index = links.length - 1;
      if (index >= links.length) index = 0;
      searchState.active = index;
      links.forEach((el, i) => el.classList.toggle('active', i === index));
      links[index].scrollIntoView({ block: 'nearest' });
    }

    function renderSearch() {
      const query = searchInput.value.trim();
      if (!query) {
        searchResults.textContent = '';
        hideSearch();
        return;
      }
      const q = foldSearch(query);
      const sortPrefix = (items) =>
        items.sort((a, b) => Number(foldSearch(b.name).startsWith(q)) - Number(foldSearch(a.name).startsWith(q)));

      const contestItems = sortPrefix(
        contestRows()
          .filter((c) => foldSearch(c.name).includes(q) || foldSearch(c.slug).includes(q))
          .map((c) => ({ kind: 'Konkurs', name: c.name, href: c.url }))
      ).slice(0, 4);

      const todoItems = sortPrefix(
        state.todo
          .filter((item) => foldSearch(item.name).includes(q))
          .map((item) => ({ kind: 'Do zrobienia', name: item.name, href: todoHref(item) }))
          .filter((item) => item.href)
      ).slice(0, 4);

      const seen = new Set([...contestItems, ...todoItems].map((item) => item.href));
      const problemItems =
        searchState.remoteQuery === query
          ? searchState.remote.filter((item) => !seen.has(item.href)).slice(0, 8)
          : [];
      const items = [...contestItems, ...todoItems, ...problemItems];
      searchState.items = items;
      searchResults.textContent = '';

      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'szkpp-search-empty';
        empty.textContent = searchState.loading ? 'Szukam…' : 'Brak wyników';
        searchResults.append(empty);
        searchPanel.hidden = false;
        searchState.active = -1;
        return;
      }

      items.forEach((item, index) => {
        const link = document.createElement('a');
        link.className = 'list-group-item list-group-item-action szkpp-search-item';
        link.href = item.href;
        link.dataset.searchIndex = String(index);
        const name = document.createElement('span');
        name.className = 'szkpp-search-name';
        name.textContent = item.name;
        const kind = document.createElement('span');
        kind.className = 'szkpp-search-kind';
        kind.textContent = item.kind;
        link.append(name, kind);
        if (index === searchState.active) link.classList.add('active');
        searchResults.append(link);
      });

      if (searchState.loading && searchState.remoteQuery !== query) {
        const loading = document.createElement('div');
        loading.className = 'szkpp-search-empty';
        loading.textContent = 'Szukam zadań…';
        searchResults.append(loading);
      }
      searchPanel.hidden = false;
    }

    function onSearchInput() {
      const query = searchInput.value.trim();
      window.clearTimeout(searchState.timer);
      searchState.seq++;
      searchState.active = -1;
      searchState.remote = [];
      searchState.remoteQuery = '';
      if (!query) {
        searchState.loading = false;
        searchResults.textContent = '';
        hideSearch();
        return;
      }
      const qlen = foldSearch(query).length;
      searchState.loading = qlen >= 2;
      renderSearch();
      if (qlen < 2) return;

      const seq = searchState.seq;
      searchState.timer = window.setTimeout(async () => {
        let hints = [];
        try {
          const res = await fetch('/get_search_hints/public/?q=' + encodeURIComponent(query), {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              hints = data
                .map((item) => ({
                  kind: item && item.trigger === 'problem' ? 'Zadanie' : clean(item && item.category) || 'Zadanie',
                  name: clean(item && item.name),
                  href: clean(item && item.url),
                }))
                .filter((item) => item.name && item.href && item.href.startsWith('/problemset/problem/'));
            }
          }
        } catch (err) {
          hints = [];
        }
        if (seq !== searchState.seq) return;
        searchState.remote = hints;
        searchState.remoteQuery = query;
        searchState.loading = false;
        renderSearch();
      }, 180);
    }

    searchInput.addEventListener('input', onSearchInput);
    searchInput.addEventListener('focus', () => {
      if (searchInput.value.trim()) renderSearch();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!searchState.items.length) return;
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        let next = searchState.active + delta;
        if (searchState.active < 0) next = delta > 0 ? 0 : searchState.items.length - 1;
        setSearchActive(next);
      } else if (e.key === 'Enter') {
        const index = searchState.active >= 0 ? searchState.active : 0;
        const item = searchState.items[index];
        if (item && item.href) {
          e.preventDefault();
          window.location.assign(item.href);
        }
      } else if (e.key === 'Escape') {
        if (!searchPanel.hidden) {
          hideSearch();
        } else {
          searchInput.value = '';
          searchInput.blur();
        }
      }
    });
    document.addEventListener('click', (e) => {
      if (!searchRoot.contains(e.target)) hideSearch();
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInput.focus({ preventScroll: true });
        searchInput.select();
        if (searchInput.value.trim()) renderSearch();
      }
    });

    function persist(name, value) {
      return SPP.write(name, value).catch((err) => {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] storage write failed', err);
      });
    }

    function listMessage(text) {
      const msg = document.createElement('div');
      msg.className = 'list-group-item szkpp-list-msg';
      msg.textContent = text;
      return msg;
    }

    function buildTodoRow(item, status) {
      const li = document.createElement('li');
      li.className = 'list-group-item szkpp-todo-item is-' + status.state + (status.state === 'solved' ? ' is-done' : '');
      li.dataset.id = item.id;

      const icon = document.createElement('span');
      icon.className = 'szkpp-todo-status-icon';
      icon.innerHTML = status.icon;
      icon.title = status.label;
      icon.setAttribute('role', 'img');
      icon.setAttribute('aria-label', status.label);
      li.append(icon);

      const title = document.createElement('span');
      title.className = 'szkpp-todo-title';
      const href = todoHref(item);
      const name = document.createElement(href ? 'a' : 'span');
      name.className = 'szkpp-todo-name';
      name.textContent = item.name;
      if (href) name.href = href;
      if (item.contestName) name.title = item.contestName;
      title.append(name);
      if (status.pill) {
        const pill = document.createElement('span');
        pill.className = 'badge ' + status.pill.cls + ' szkpp-todo-pill';
        pill.textContent = status.pill.text;
        title.append(pill);
      }
      li.append(title);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'szkpp-todo-remove';
      remove.setAttribute('aria-label', 'Usuń ' + item.name + ' z listy do zrobienia');
      remove.title = 'Usuń';
      remove.innerHTML = '&times;';
      li.append(remove);

      return li;
    }

    let submissionKeysResolving = false;

    async function resolveProblemSubmissionKeys() {
      if (submissionKeysResolving || !activity.user || !activity.loaded) return;
      const psItems = state.todo.filter((item) => item.key);
      if (!psItems.length) return;
      const names = new Set(psItems.map((item) => cleanTaskTitle(item.name || '').toLowerCase()));
      const codes = new Set(psItems.filter((item) => item.code).map((item) => String(item.code).toLowerCase()));
      const pending = Object.entries(activity.submissions || {}).filter(([, entry]) => {
        if (!entry || entry.cs || entry.k !== undefined) return false;
        const name = cleanTaskTitle(entry.t || '').toLowerCase();
        const code = String(entry.c || '').toLowerCase();
        return names.has(name) || (code && codes.has(code));
      });
      if (!pending.length) return;
      submissionKeysResolving = true;
      const user = activity.user;
      try {
        let changed = false;
        for (const [id, entry] of pending) {
          if (!SPP.isContextValid() || activity.user !== user) return;
          try {
            const res = await fetch('/s/' + encodeURIComponent(id) + '/', {
              credentials: 'same-origin',
              headers: { Accept: 'text/html' },
            });
            if (!res.ok) continue;
            const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
            const link = doc.querySelector('a[href*="/problemset/problem/"]');
            let key = '';
            if (link) {
              try {
                const match = new URL(link.getAttribute('href') || '', location.origin).pathname.match(
                  /^\/problemset\/problem\/([^/]+)/
                );
                if (match) key = decodeURIComponent(match[1]);
              } catch (err) {
                /* ignore malformed links */
              }
            }
            entry.k = key;
            changed = true;
          } catch (err) {
            /* retry on next render */
          }
        }
        if (changed && SPP.isContextValid() && activity.user === user) {
          const { loaded: _loaded, ...cache } = activity;
          await SPP.write('activity', cache);
          if (renderTodoHook) renderTodoHook();
        }
      } finally {
        submissionKeysResolving = false;
      }
    }

    function renderTodo() {
      if (activity.user && activity.loaded) resolveProblemSubmissionKeys();
      const stats = computeTaskStats();
      let solvedCount = 0;
      const statuses = new Map();
      for (const item of state.todo) {
        const status = getTaskStatus(item, stats);
        statuses.set(item.id, status);
        if (status.state === 'solved') solvedCount++;
      }

      const pending = !!activity.user && !activity.loaded;
      const left = state.todo.length - solvedCount;
      const signature = JSON.stringify([
        pending,
        left,
        activity.user,
        state.todo.map((item) => {
          const status = statuses.get(item.id);
          return [
            item.id,
            item.name,
            item.contestName || '',
            todoHref(item),
            status.state,
            status.label,
            status.pill ? status.pill.text : '',
            status.pill ? status.pill.cls : '',
          ];
        }),
      ]);
      if (signature === lastTodoSignature) return;
      lastTodoSignature = signature;
      todoList.textContent = '';

      if (!state.todo.length) {
        const empty = document.createElement('li');
        empty.className = 'list-group-item szkpp-todo-empty';
        empty.textContent = 'Brak zadań';
        todoList.append(empty);
        todoCount.textContent = 'Pozostało 0';
        randomBtn.disabled = true;
        randomBtn.title = 'Brak zadań na liście';
        clearBtn.disabled = true;
        clearBtn.title = 'Brak ukończonych zadań';
        if (!searchPanel.hidden && searchInput.value.trim()) renderSearch();
        return;
      }

      for (const item of state.todo) todoList.append(buildTodoRow(item, statuses.get(item.id)));
      todoCount.textContent = left === 0 ? 'Wszystko gotowe' : 'Pozostało ' + left;
      randomBtn.disabled = pending || left === 0;
      randomBtn.title = pending
        ? 'Sprawdzanie postępu…'
        : left === 0 && activity.loaded
          ? 'Brak nierozwiązanych zadań'
          : 'Otwórz losowe nierozwiązane zadanie z listy do zrobienia';
      clearBtn.disabled = pending || solvedCount === 0;
      clearBtn.title = solvedCount === 0 ? 'Brak ukończonych zadań' : 'Usuń rozwiązane zadania z listy do zrobienia';
      if (!searchPanel.hidden && searchInput.value.trim()) renderSearch();
    }

    function contestRows() {
      const pinnedSlugs = new Set(state.pins.map((p) => p.slug));
      const bySlug = new Map(state.contests.map((c) => [c.slug, c]));
      const rows = [];
      for (const pin of state.pins) {
        const fresh = bySlug.get(pin.slug);
        rows.push({
          slug: pin.slug,
          name: (fresh && fresh.name) || pin.name || pin.slug,
          url: (fresh && fresh.url) || pin.url || '/c/' + pin.slug + '/',
          pinned: true,
        });
      }
      for (const c of state.contests) {
        if (c.archived || pinnedSlugs.has(c.slug)) continue;
        rows.push({ slug: c.slug, name: c.name, url: c.url, pinned: false });
      }
      return rows;
    }

    function renderContests() {
      const scrollTop = contestList.scrollTop;
      const rows = contestRows();
      contestList.textContent = '';

      if (!state.contestsLoaded && !rows.length) {
        contestList.append(listMessage('Ładowanie konkursów…'));
        return;
      }

      for (const item of rows) {
        const row = document.createElement('div');
        row.className = 'list-group-item list-group-item-action szkpp-contest-item' + (item.pinned ? ' is-pinned' : '');
        row.dataset.slug = item.slug;
        row.dataset.name = item.name;
        row.dataset.url = item.url;

        const link = document.createElement('a');
        link.className = 'szkpp-contest-link';
        link.href = item.url;
        link.textContent = item.name;

        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'szkpp-pin';
        pin.setAttribute('aria-pressed', String(item.pinned));
        pin.setAttribute('aria-label', (item.pinned ? 'Odepnij ' : 'Przypnij ') + item.name);
        pin.title = item.pinned ? 'Odepnij' : 'Przypnij';
        pin.innerHTML = PIN_ICON;

        row.append(link, pin);
        contestList.append(row);
      }

      if (state.contestsLoaded && !state.contests.length) {
        contestList.append(listMessage('Nie udało się wczytać konkursów.'));
      }
      contestList.scrollTop = scrollTop;
    }

    async function togglePin(slug) {
      const idx = state.pins.findIndex((p) => p.slug === slug);
      if (idx >= 0) {
        state.pins.splice(idx, 1);
      } else {
        const row = Array.from(contestList.querySelectorAll('.szkpp-contest-item')).find((el) => el.dataset.slug === slug);
        state.pins.push({
          slug,
          name: row ? row.dataset.name : slug,
          url: row ? row.dataset.url : '/c/' + slug + '/',
        });
      }
      renderContests();
      const freshRow = Array.from(contestList.querySelectorAll('.szkpp-contest-item')).find((el) => el.dataset.slug === slug);
      const btn = freshRow && freshRow.querySelector('.szkpp-pin');
      if (btn) btn.focus({ preventScroll: true });
      await persist('pins', state.pins);
    }

    function addContestRows(doc, list, seen) {
      let added = 0;
      for (const tr of doc.querySelectorAll('table tbody tr')) {
        const a = tr.querySelector('a.fill-clickable[href^="/c/"]') || tr.querySelector('a[href^="/c/"]');
        if (!a) continue;
        const href = (a.getAttribute('href') || '').trim();
        const m = href.match(/^\/c\/([^/]+)\/?$/);
        if (!m) continue;
        const slug = decodeURIComponent(m[1]);
        if (seen.has(slug)) continue;
        const name = clean(a.textContent);
        if (!name) continue;
        seen.add(slug);
        list.push({ slug, name, url: '/c/' + slug + '/', archived: !!tr.querySelector('.badge') });
        added++;
      }
      return added;
    }

    function hasNextContestPage(doc, page) {
      for (const a of doc.querySelectorAll('.pagination a[href]')) {
        const m = (a.getAttribute('href') || '').match(/[?&]page=(\d+)/);
        if (m && Number(m[1]) > page) return true;
      }
      return false;
    }

    async function loadContests() {
      let list = null;
      try {
        list = [];
        const seen = new Set();
        const maxPages = 100;
        for (let page = 1; page <= maxPages; page++) {
          const url = page === 1 ? '/contest/' : '/contest/?page=' + page;
          const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/html' } });
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const html = await res.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const added = addContestRows(doc, list, seen);
          if (page > 1 && added === 0) break;
          if (!hasNextContestPage(doc, page)) break;
        }
      } catch (err) {
        console.warn('[szkopul++] failed to load contest list', err);
        list = null;
      }

      if (list) {
        const changed = JSON.stringify(list) !== JSON.stringify(state.contests);
        state.contests = list;
        state.contestsLoaded = true;
        if (changed) {
          renderContests();
          persist('contests', list);
        }
      } else if (!state.contests.length) {
        state.contestsLoaded = true;
        renderContests();
      }
      if (searchInput.value.trim() && !searchPanel.hidden) renderSearch();
    }

    /* Events */
    contestList.addEventListener('click', (e) => {
      const pin = e.target.closest('.szkpp-pin');
      if (!pin) return;
      const row = pin.closest('.szkpp-contest-item');
      if (row) togglePin(row.dataset.slug);
    });

    todoList.addEventListener('click', (e) => {
      const btn = e.target.closest('.szkpp-todo-remove');
      if (!btn) return;
      const li = btn.closest('.szkpp-todo-item');
      if (!li) return;
      state.todo = state.todo.filter((t) => t.id !== li.dataset.id);
      renderTodo();
      persist('todo', state.todo);
    });

    randomBtn.addEventListener('click', () => {
      const stats = computeTaskStats();
      const candidates = state.todo.filter(
        (item) => todoHref(item) && getTaskStatus(item, stats).state !== 'solved'
      );
      if (!candidates.length) return;
      const item = candidates[Math.floor(Math.random() * candidates.length)];
      const href = todoHref(item);
      if (href) window.location.assign(href);
    });

    clearBtn.addEventListener('click', () => {
      const stats = computeTaskStats();
      const next = state.todo.filter((item) => getTaskStatus(item, stats).state !== 'solved');
      if (next.length === state.todo.length) return;
      state.todo = next;
      renderTodo();
      persist('todo', state.todo);
    });

    SPP.onChange((name, value) => {
      if (name === 'pins') {
        if (JSON.stringify(value) === JSON.stringify(state.pins)) return;
        state.pins = value;
        renderContests();
      } else if (name === 'todo') {
        const next = Array.isArray(value) ? value.filter(isTaskTodoItem) : [];
        if (JSON.stringify(next) === JSON.stringify(state.todo)) return;
        state.todo = next;
        renderTodo();
      } else if (name === 'activity') {
        if (activitySyncing || !value || value.v !== ACTIVITY_VERSION || !value.user || value.user !== activity.user) return;
        if (JSON.stringify(value.submissions) === JSON.stringify(activity.submissions)) return;
        activity = { ...value, loaded: true };
        renderActivity();
      } else if (name === 'contests') {
        if (!Array.isArray(value) || !value.length) return;
        if (JSON.stringify(value) === JSON.stringify(state.contests)) return;
        state.contests = value;
        state.contestsLoaded = true;
        renderContests();
      }
    });

    /* Initial paint: render cached data while the page is still hidden. */
    const homeSettings = (initialSettings && initialSettings.home) || SPP.normalizeSettings(initialSettings).home;
    homeApplyHook = applyHomeSettings;
    applyHomeSettings(homeSettings.elements);
    renderTodoHook = renderTodo;
    const user = getUsername();
    activity = { user, submissions: {}, complete: false, fullRefreshAt: 0, loaded: false };
    let needContestsWait = false;
    let needActivityWait = false;
    try {
      const [pins, todo, contestsCache, activityCache] = await Promise.all([
        SPP.read('pins'),
        SPP.read('todo'),
        SPP.read('contests', []),
        SPP.read('activity', null),
      ]);
      state.pins = pins;
      const valid = todo.filter(isTaskTodoItem);
      state.todo = valid;
      if (valid.length !== todo.length) persist('todo', valid);
      if (Array.isArray(contestsCache) && contestsCache.length) {
        state.contests = contestsCache;
        state.contestsLoaded = true;
      } else {
        needContestsWait = true;
      }
      if (activityCache && activityCache.user === user && activityCache.submissions) {
        activity = { ...activityCache, loaded: true };
        if (activityCache.v !== ACTIVITY_VERSION) needActivityWait = true;
      } else if (user) {
        needActivityWait = true;
      }
    } catch (err) {
      console.warn('[szkopul++] failed to read storage', err);
    }

    renderTodo();
    renderContests();
    if (!user) {
      renderActivity();
    } else if (activity.loaded) {
      renderActivity();
    }

    const contestsPromise = loadContests();
    const activityPromise = user ? syncActivity(user) : Promise.resolve();
    const waits = [];
    if (needContestsWait && contestsPromise) waits.push(contestsPromise);
    if (needActivityWait && activityPromise) waits.push(activityPromise);

    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      window.clearTimeout(pendingFallback);
      const finish = () => {
        document.documentElement.classList.remove('szkpp-home-pending');
        fitHeatmap();
      };
      requestAnimationFrame(() => requestAnimationFrame(finish));
      window.setTimeout(finish, 120);
    };
    if (waits.length) {
      Promise.all(waits).finally(reveal);
    } else {
      reveal();
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      const currentUser = getUsername();
      if (currentUser) syncActivity(currentUser);
    });

  }

  function buildHeatmap() {
    const WEEKS = 53;
    const grid = document.getElementById('szkpp-hm-grid');
    const months = document.getElementById('szkpp-hm-months');
    if (!grid || !months) return;
    heatCells.clear();
    grid.textContent = '';
    months.textContent = '';

    const monthNames = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const dow = (today.getDay() + 6) % 7;
    const start = addDays(today, -dow - (WEEKS - 1) * 7);
    const frag = document.createDocumentFragment();
    let prevMonth = -1;

    for (let w = 0; w < WEEKS; w++) {
      const labelMonth = addDays(start, w * 7 + 3).getMonth();
      if (labelMonth !== prevMonth) {
        if (w > 0) {
          const lab = document.createElement('span');
          lab.textContent = monthNames[labelMonth];
          lab.style.gridColumn = (w + 1) + ' / span 2';
          months.appendChild(lab);
        }
        prevMonth = labelMonth;
      }

      for (let d = 0; d < 7; d++) {
        const date = addDays(start, w * 7 + d);
        const cell = document.createElement('span');
        cell.className = 'szkpp-cell';
        if (date > today) {
          cell.className += ' future';
        } else {
          const key = dateKey(date);
          cell.dataset.date = key;
          cell.title = key;
          heatCells.set(key, cell);
        }
        frag.appendChild(cell);
      }
    }

    grid.appendChild(frag);
  }

  /* =====================================================================
     Other pages: "add to todo" buttons and focusing a task in its contest
     ===================================================================== */

  function contestNameFor(slug) {
    const current = location.pathname.match(/^\/c\/([^/]+)\//);
    if (current && decodeURIComponent(current[1]) === slug) {
      const el = document.querySelector('.oioioi-navbar__contests .contest-name, .contest-picker .contest-name');
      const name = el && clean(el.textContent);
      if (name) return name;
    }
    return slug.replace(/-/g, ' ');
  }

  function metaFromRow(tr) {
    for (const a of tr.querySelectorAll('a[href]')) {
      const href = (a.getAttribute('href') || '').trim();
      if (!href) continue;
      let url;
      try {
        url = new URL(href, location.origin);
      } catch (err) {
        continue;
      }
      if (url.origin !== location.origin) continue;
      const parsed = parseTaskUrl(url.pathname);
      if (!parsed) continue;
      const name = clean(a.textContent);
      if (parsed.type === 'contest') {
        return {
          link: a,
          meta: {
            id: 'c:' + parsed.slug + ':' + parsed.code,
            name: name || parsed.code,
            url: url.pathname,
            contestSlug: parsed.slug,
            contestName: contestNameFor(parsed.slug),
            code: parsed.code,
          },
        };
      }
      const rawName = name || parsed.key;
      const trailing = rawName.match(/\(([^()]+)\)\s*$/);
      let code = trailing ? trailing[1].trim() : '';
      const displayName = trailing ? cleanTaskTitle(rawName) || rawName : rawName;
      if (!code && /^\/problemset\/?$/.test(location.pathname)) {
        const firstCell = tr.querySelector('td');
        if (firstCell) {
          const firstText = clean(firstCell.textContent);
          if (firstText && firstText.length <= 24) code = firstText;
        }
      }
      return {
        link: a,
        meta: {
          id: 'p:' + parsed.key,
          name: displayName,
          url: '/problemset/problem/' + parsed.key + '/site/',
          key: parsed.key,
          code,
        },
      };
    }
    return null;
  }

  function makeToggleButton(meta) {
    taskMeta.set(meta.id, meta);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'szkpp-todo-toggle';
    btn.dataset.szkppTaskId = meta.id;
    btn.dataset.szkppTaskName = meta.name;
    updateTaskButton(btn);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleTask(meta.id);
    });
    return btn;
  }

  function updateTaskButton(btn) {
    const id = btn.dataset.szkppTaskId;
    const inTodo = state.todo.some((t) => t.id === id);
    btn.classList.toggle('is-added', inTodo);
    btn.setAttribute('aria-pressed', String(inTodo));
    btn.innerHTML = inTodo ? CHECK_ICON : PLUS_ICON;
    btn.title = inTodo ? 'Usuń z listy do zrobienia' : 'Dodaj do listy do zrobienia';
    const name = btn.dataset.szkppTaskName || 'task';
    btn.setAttribute('aria-label', inTodo ? 'Usuń ' + name + ' z listy do zrobienia' : 'Dodaj ' + name + ' do listy do zrobienia');
  }

  function updateAllTaskButtons() {
    document.querySelectorAll('.szkpp-todo-toggle').forEach(updateTaskButton);
  }

  async function toggleTask(id) {
    state.todo = state.todo.filter(isTaskTodoItem);
    const idx = state.todo.findIndex((t) => t.id === id);
    if (idx >= 0) {
      state.todo.splice(idx, 1);
    } else {
      const meta = taskMeta.get(id);
      if (!meta) return;
      state.todo.push({ ...meta, createdAt: Date.now() });
    }
    updateAllTaskButtons();
    try {
      await SPP.write('todo', state.todo);
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] storage write failed', err);
    }
  }

  function getContestProblemsId() {
    const match = location.pathname.match(/^\/c\/([^/]+)\/p\/?$/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  async function fetchDocument(url) {
    try {
      const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'text/html' } });
      if (!response.ok) return null;
      return new DOMParser().parseFromString(await response.text(), 'text/html');
    } catch (err) {
      return null;
    }
  }

  function parseScore(raw) {
    const text = clean(raw).replace(',', '.');
    if (!text) return null;
    const score = Number.parseFloat(text);
    return Number.isFinite(score) ? score : null;
  }

  function isFullScore(cell, score) {
    if (cell.querySelector('.submission--OK100') || cell.classList.contains('submission--OK100')) return true;
    return score !== null && score >= 100;
  }

  function parseRankingPage(doc) {
    const table = doc.querySelector('table.table-ranking') || doc.querySelector('.nav-content table');
    if (!table) return null;
    const headers = Array.from(table.querySelectorAll('thead th'));
    const shortNames = headers.slice(3).map((th) => clean(th.textContent));
    if (!shortNames.length) return null;
    const rows = [];
    for (const tr of table.querySelectorAll('tbody tr')) {
      const cells = Array.from(tr.querySelectorAll('td')).slice(3);
      if (!cells.length) continue;
      rows.push(
        cells.map((td) => {
          const score = parseScore(td.textContent);
          return { score, fullScore: isFullScore(td, score) };
        })
      );
    }
    const pageLinks = Array.from(doc.querySelectorAll('ul.pagination .page-link'));
    const lastPage = pageLinks.reduce((max, link) => {
      const page = Number.parseInt(clean(link.textContent), 10);
      return Number.isFinite(page) ? Math.max(max, page) : max;
    }, 1);
    const nextItem = Array.from(doc.querySelectorAll('ul.pagination li.page-item')).pop();
    const hasNext = !!nextItem && !nextItem.classList.contains('disabled');
    return { shortNames, rows, lastPage, hasNext };
  }

  function accumulateRankingPage(stats, page) {
    for (const shortName of page.shortNames) {
      if (!stats[shortName]) stats[shortName] = { solved: 0, attempted: 0 };
    }
    for (const row of page.rows) {
      row.forEach((cell, index) => {
        const shortName = page.shortNames[index];
        if (!shortName || cell.score === null || !stats[shortName]) return;
        stats[shortName].attempted++;
        if (cell.fullScore) stats[shortName].solved++;
      });
    }
  }

  async function mapWithConcurrency(items, limit, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++;
        results[index] = await worker(items[index]);
      }
    });
    await Promise.all(runners);
    return results;
  }

  async function collectRanking(rankingPath, firstDoc, stats) {
    const firstPage = firstDoc ? parseRankingPage(firstDoc) : null;
    if (!firstPage) return { partial: false, ok: false };
    accumulateRankingPage(stats, firstPage);
    let partial = false;
    let fetchedPages = 1;
    let nextPage = 2;
    let lastKnownPage = firstPage.lastPage;
    let hasNext = firstPage.hasNext;

    while (hasNext) {
      if (fetchedPages >= MAX_RANKING_PAGES) {
        partial = true;
        break;
      }
      const batchEnd = Math.min(
        Math.max(lastKnownPage, nextPage),
        nextPage + RANKING_CONCURRENCY - 1,
        nextPage + (MAX_RANKING_PAGES - fetchedPages) - 1
      );
      const pageNumbers = [];
      for (let page = nextPage; page <= batchEnd; page++) pageNumbers.push(page);
      nextPage = batchEnd + 1;
      let pages;
      try {
        pages = await mapWithConcurrency(pageNumbers, RANKING_CONCURRENCY, async (page) => {
          const doc = await fetchDocument(rankingPath + '?page=' + page);
          const parsed = doc && parseRankingPage(doc);
          if (!parsed) throw new Error('Failed to read ranking page ' + page);
          return parsed;
        });
      } catch (err) {
        partial = true;
        break;
      }
      fetchedPages += pages.length;
      hasNext = false;
      for (const page of pages) {
        accumulateRankingPage(stats, page);
        lastKnownPage = Math.max(lastKnownPage, page.lastPage);
        hasNext = page.hasNext;
      }
    }
    return { partial, ok: true };
  }

  function collectRankingKeys(doc, contestId) {
    const prefix = '/c/' + contestId + '/ranking/';
    const keys = [];
    for (const link of doc.querySelectorAll('.nav-pills a.nav-link')) {
      try {
        const path = new URL(link.href, location.origin).pathname;
        if (!path.startsWith(prefix)) continue;
        const key = path.slice(prefix.length).replace(/\/+$/, '');
        if (key && !keys.includes(key)) keys.push(key);
      } catch (err) {
        /* ignore */
      }
    }
    return keys;
  }

  async function fetchContestStats(contestId, wantedShortNames) {
    const rankingRoot = '/c/' + encodeURIComponent(contestId) + '/ranking/';
    const rootDoc = await fetchDocument(rankingRoot);
    if (!rootDoc) return null;
    const stats = {};
    const defaultRanking = await collectRanking(rankingRoot, rootDoc, stats);
    let partial = defaultRanking.partial;
    let missing = wantedShortNames.filter((name) => !(name in stats));
    if (missing.length > 0) {
      for (const key of collectRankingKeys(rootDoc, contestId)) {
        if (missing.length === 0) break;
        const roundPath = rankingRoot + encodeURIComponent(key) + '/';
        const roundDoc = await fetchDocument(roundPath);
        if (!roundDoc) continue;
        const roundStats = {};
        const roundRanking = await collectRanking(roundPath, roundDoc, roundStats);
        partial = partial || roundRanking.partial;
        for (const name of missing) {
          if (name in roundStats) stats[name] = roundStats[name];
        }
        missing = missing.filter((name) => !(name in stats));
      }
    }
    if (!defaultRanking.ok && Object.keys(stats).length === 0) return null;
    return { fetchedAt: Date.now(), partial, stats };
  }

  async function readSolveStatsCache() {
    const cache = await SPP.read('contestStats', {});
    if (!cache || typeof cache !== 'object' || Array.isArray(cache)) return {};
    return cache;
  }

  async function readCachedContestStats(contestId) {
    const cache = await readSolveStatsCache();
    const entry = cache[contestId];
    if (!entry || typeof entry !== 'object') return null;
    if (!entry.stats || typeof entry.stats !== 'object') return null;
    return entry;
  }

  async function writeCachedContestStats(contestId, entry) {
    const cache = await readSolveStatsCache();
    cache[contestId] = entry;
    const contestIds = Object.keys(cache);
    if (contestIds.length > SOLVE_STATS_MAX_CONTESTS) {
      contestIds
        .sort((a, b) => (cache[a]?.fetchedAt || 0) - (cache[b]?.fetchedAt || 0))
        .slice(0, contestIds.length - SOLVE_STATS_MAX_CONTESTS)
        .forEach((id) => delete cache[id]);
    }
    await SPP.write('contestStats', cache);
  }

  function applySolveCounts(table, headerRow, taskRows, entry) {
    if (!entry || !entry.stats) return;
    let header = headerRow.querySelector('th.szkpp-solve-count');
    const headerCells = Array.from(headerRow.querySelectorAll('th'));
    const lastHeader = headerCells[headerCells.length - 1];
    const insertBeforeLast = !!lastHeader && !clean(lastHeader.textContent);
    if (!header) {
      header = document.createElement('th');
      header.className = 'text-end szkpp-solve-count';
      header.textContent = 'Rozwiązane';
      if (insertBeforeLast) headerRow.insertBefore(header, lastHeader);
      else headerRow.appendChild(header);

      for (const row of table.querySelectorAll('tbody tr')) {
        const cell = row.children.length === 1 ? row.children[0] : null;
        if (
          (row.classList.contains('problemlist-subheader') || (cell && cell.hasAttribute('colspan'))) &&
          cell &&
          cell.hasAttribute('colspan')
        ) {
          const span = Number.parseInt(cell.getAttribute('colspan'), 10);
          if (Number.isFinite(span)) cell.setAttribute('colspan', String(span + 1));
        }
      }
    }
    const stamp = entry.fetchedAt ? new Date(entry.fetchedAt).toLocaleTimeString('pl-PL') : '';
    header.title =
      'Ilu uczestników rankingu zdobyło komplet punktów / ilu ma jakikolwiek wynik' +
      (stamp ? ' · dane z ' + stamp : '');

    for (const { row, shortName } of taskRows) {
      let cell = row.querySelector('td.szkpp-solve-count');
      if (!cell) {
        cell = document.createElement('td');
        cell.className = 'text-end szkpp-solve-count';
        const lastCell = row.lastElementChild;
        if (insertBeforeLast && lastCell) row.insertBefore(cell, lastCell);
        else row.appendChild(cell);
      }
      const stat = entry.stats[shortName];
      if (!stat || stat.attempted === 0) {
        cell.textContent = '–';
        cell.title = 'Brak tego zadania w rankingu.' + (stamp ? ' · dane z ' + stamp : '');
      } else {
        cell.textContent = stat.solved + ' / ' + stat.attempted + (entry.partial ? '+' : '');
        cell.title =
          stat.solved +
          ' z kompletem punktów, ' +
          stat.attempted +
          ' z jakimkolwiek wynikiem w rankingu' +
          (entry.partial ? ' (dane częściowe — ranking był za długi, żeby wczytać go w całości)' : '') +
          (stamp ? ' · dane z ' + stamp : '');
      }
    }
  }

  function bindSolveCountsAutoRefresh() {
    if (solveCountsBound) return;
    solveCountsBound = true;
    const refreshIfStale = () => {
      if (document.hidden || !getContestProblemsId()) return;
      if (solveCountsInFlight) return;
      if (Date.now() - solveCountsLastSuccess < SOLVE_STATS_AUTO_REFRESH_MS) return;
      injectSolveCounts().catch((err) => {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] solve counts failed', err);
      });
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshIfStale();
    });
    window.addEventListener('pageshow', refreshIfStale);
  }

  function refreshSolveCounts(contestId, table, headerRow, taskRows) {
    if (solveCountsInFlight && solveCountsInFlight.contestId === contestId) {
      return solveCountsInFlight.promise;
    }
    const record = { contestId, promise: null };
    record.promise = (async () => {
      try {
        const shortNames = [];
        for (const { shortName } of taskRows) {
          if (!shortNames.includes(shortName)) shortNames.push(shortName);
        }
        const entry = await fetchContestStats(contestId, shortNames);
        if (!entry) return;
        await writeCachedContestStats(contestId, entry);
        if (!SPP.isContextValid() || !table.isConnected) return;
        solveCountsLastSuccess = Date.now();
        applySolveCounts(table, headerRow, taskRows, entry);
      } catch (err) {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] failed to read ranking', err);
      } finally {
        if (solveCountsInFlight === record) solveCountsInFlight = null;
      }
    })();
    solveCountsInFlight = record;
    return record.promise;
  }

  async function injectSolveCounts() {
    const contestId = getContestProblemsId();
    if (!contestId) return;
    const table =
      document.querySelector('.table-responsive-md table') ||
      Array.from(document.querySelectorAll('table')).find((t) => t.querySelector('tbody tr[id]'));
    if (!table) return;
    const headerRow = table.querySelector('thead tr');
    if (!headerRow) return;

    const taskRows = [];
    const shortNames = [];
    for (const row of table.querySelectorAll('tbody tr')) {
      if (row.classList.contains('problemlist-subheader')) continue;
      if (row.children.length === 1 && row.querySelector('td[colspan]')) continue;
      const firstCell = row.querySelector('td');
      if (!firstCell) continue;
      const shortName = clean(firstCell.textContent) || row.id.trim();
      if (!shortName) continue;
      taskRows.push({ row, shortName });
      if (!shortNames.includes(shortName)) shortNames.push(shortName);
    }
    if (!taskRows.length) return;

    bindSolveCountsAutoRefresh();

    let cached = null;
    try {
      cached = await readCachedContestStats(contestId);
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] failed to read stats cache', err);
    }
    if (cached && SPP.isContextValid()) {
      applySolveCounts(table, headerRow, taskRows, cached);
    }
    await refreshSolveCounts(contestId, table, headerRow, taskRows);
  }

  function injectTableButtons(features) {
    if (features && features.todoButtons === false) return;
    const onContestProblems = /^\/c\/[^/]+\/p\/?$/.test(location.pathname);
    const onProblemset = /^\/problemset\/?$/.test(location.pathname);
    const onArchive = /^\/task_archive\/[^/]+\/?$/.test(location.pathname);
    if (!onContestProblems && !onProblemset && !onArchive) return;

    for (const table of document.querySelectorAll('table')) {
      const targets = [];
      for (const tr of table.querySelectorAll('tbody tr')) {
        if (tr.querySelector('.szkpp-todo-toggle')) continue;
        const found = metaFromRow(tr);
        if (found && found.link && found.link.parentElement) targets.push({ tr, ...found });
      }
      for (const { link, meta } of targets) {
        link.insertAdjacentElement('afterend', makeToggleButton(meta));
      }
    }
  }

  function injectProblemButton() {
    const m = location.pathname.match(/^\/problemset\/problem\/([^/]+)(?:\/|$)/);
    if (!m) return;
    const title = document.querySelector('.problem-title');
    if (!title || title.querySelector('.szkpp-task-toggle')) return;
    const key = decodeURIComponent(m[1]);
    const h1 = title.querySelector('h1');
    const raw = h1 ? clean(h1.textContent) : '';
    const codeMatch = raw.match(/\(([^()]+)\)\s*$/);
    const meta = {
      id: 'p:' + key,
      name: cleanTaskTitle(raw) || key,
      url: '/problemset/problem/' + key + '/site/',
      key,
      code: codeMatch ? codeMatch[1].trim() : '',
    };
    title.classList.add('szkpp-problem-title');
    const btn = makeToggleButton(meta);
    btn.classList.add('szkpp-task-toggle');
    title.append(btn);
  }

  function focusTaskFromHash() {
    if (!/^\/c\/[^/]+\/p\/?$/.test(location.pathname)) return;
    const raw = location.hash.slice(1);
    if (!raw) return;
    let code = raw;
    try {
      code = decodeURIComponent(raw);
    } catch (err) {
      /* keep raw */
    }
    let row = null;
    for (const r of document.querySelectorAll('table tbody tr[id]')) {
      if (r.id === code) {
        row = r;
        break;
      }
    }
    if (!row) return;

    document.querySelectorAll('tr.szkpp-focused-task').forEach((r) => r.classList.remove('szkpp-focused-task'));
    row.classList.add('szkpp-focused-task');
    row.setAttribute('tabindex', '-1');
    try {
      row.focus({ preventScroll: true });
    } catch (err) {
      /* ignore */
    }
    row.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  function fixContactButton() {
    const footer = document.querySelector('footer.footer');
    const contact = document.getElementById('szkopul-contact-form-open-div');
    if (!footer || !contact || footer.contains(contact)) return;
    contact.classList.add('szkpp-contact-in-footer');
    const button = contact.querySelector('#szkopul-contact-form-open');
    if (button && !button.hasAttribute('aria-label')) {
      button.setAttribute('aria-label', clean(button.textContent) || 'Kontakt');
    }
    const toggle = footer.querySelector('#dark-mode-toggle');
    if (toggle && toggle.parentElement === footer) {
      footer.insertBefore(contact, toggle);
    } else {
      footer.append(contact);
    }
  }

  function initTaskTools(settings) {
    const features = (settings && settings.features) || SPP.DEFAULT_SETTINGS.features;
    const todoButtons = features.todoButtons !== false;

    SPP.read('todo')
      .then((todo) => {
        state.todo = todo.filter(isTaskTodoItem);
        if (todoButtons && !IS_CONTEST_TASK_QUERY) {
          injectTableButtons(features);
          injectProblemButton();
          updateAllTaskButtons();
        }
        if (features.solveCounts !== false && getContestProblemsId() && !IS_CONTEST_TASK_QUERY) {
          injectSolveCounts().catch((err) => {
            if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] solve counts failed', err);
          });
        }
        markProblemsetResultCells();
        if (!IS_CONTEST_TASK_QUERY) focusTaskFromHash();
      })
      .catch((err) => console.warn('[szkopul++] init failed', err));

    window.addEventListener('hashchange', focusTaskFromHash);

    SPP.onChange((name, value) => {
      if (name !== 'todo') return;
      const next = Array.isArray(value) ? value.filter(isTaskTodoItem) : [];
      if (JSON.stringify(next) === JSON.stringify(state.todo)) return;
      state.todo = next;
      if (todoButtons) updateAllTaskButtons();
    });
  }

  document.addEventListener('dragstart', (event) => {
    const target = event.target;
    if (target && typeof target.closest === 'function' && target.closest('.szkpp-brand, .oioioi-navbar__brand')) {
      event.preventDefault();
    }
  });

  async function start() {
    if (document.contentType === 'application/pdf') return;
    const [settings, virtualRaw] = await Promise.all([settingsPromise, virtualPromise]);
    currentSettings = settings;
    currentVirtual = SV.normalizeState(virtualRaw);
    applyResultVisibility(settings);
    applyOpsec(settings);
    applyBlackDark(settings);
    if (!IS_HOME && !IS_CONTEST_TASK_QUERY) injectVirtualIcons();
    syncVirtualUi();
    fixContactButton();
    showHomeUpdateNotice().catch(() => {});
    if (IS_HOME) {
      if (!settings.home.enabled) {
        window.clearTimeout(pendingFallback);
        document.documentElement.classList.remove('szkpp-home-pending');
        return;
      }
      initHome(settings).catch((err) => console.warn('[szkopul++] home init failed', err));
    } else {
      initTaskTools(settings);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();

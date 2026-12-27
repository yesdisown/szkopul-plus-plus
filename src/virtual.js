/* szkopul++ — shared helpers for virtual contests. */
(function () {
  'use strict';

  const ORIGIN = 'https://szkopul.edu.pl';
  const VERSION = 1;
  const DEFAULT_DURATION_MIN = 180;
  const MAX_DURATION_MIN = 7 * 24 * 60;
  const TRIAL_RE = /(?:pr[oó]bn|trial)/i;

  function clean(text) {
    return (text || '').replace(/\s+/g, ' ').trim();
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function normalizeMatchText(text) {
    return clean(text)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^zadanie\s+/i, '')
      .replace(/\s*\([^()]+\)\s*$/, '')
      .trim();
  }

  function parseTaskHref(rawText, href) {
    let url;
    try {
      url = new URL(href, ORIGIN);
    } catch (err) {
      return null;
    }
    if (url.origin !== ORIGIN) return null;

    const raw = clean(rawText);
    const trailing = raw.match(/\(([^()]+)\)\s*$/);
    let code = trailing ? trailing[1].trim() : '';
    let name = trailing ? raw.replace(/\s*\([^()]+\)\s*$/, '').trim() : raw;
    name = name.replace(/^Zadanie\s+/i, '').trim();

    const problemMatch = url.pathname.match(/^\/problemset\/problem\/([^/]+)(?:\/|$)/);
    if (problemMatch) {
      const key = decodeURIComponent(problemMatch[1]);
      if (!code && key.length <= 12) code = key;
      return {
        id: 'p:' + key,
        key,
        code,
        name: name || key,
        url: '/problemset/problem/' + encodeURIComponent(key) + '/site/',
      };
    }

    const contestMatch = url.pathname.match(/^\/c\/([^/]+)\/p\/([^/]+)(?:\/|$)/);
    if (contestMatch) {
      if (!code) {
        try {
          code = decodeURIComponent(contestMatch[2]);
        } catch (err) {
          code = contestMatch[2];
        }
      }
      const path = url.pathname.replace(/\/+$/, '') + '/';
      return {
        id: 'u:' + path,
        code,
        name: name || code,
        url: path,
      };
    }
    return null;
  }

  function normalizeTask(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let href = typeof raw.url === 'string' ? raw.url : '';
    if (!href && typeof raw.key === 'string' && raw.key) {
      href = '/problemset/problem/' + encodeURIComponent(raw.key) + '/site/';
    }
    if (!href) return null;
    const task = parseTaskHref(raw.name || raw.code || raw.key || '', href);
    if (!task) return null;
    if (raw.name) task.name = clean(raw.name) || task.name;
    if (raw.code) task.code = clean(raw.code);
    return task;
  }

  function normalizeTaskList(list) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(list) ? list : []) {
      const task = normalizeTask(raw);
      if (!task || seen.has(task.id)) continue;
      seen.add(task.id);
      out.push(task);
    }
    return out;
  }

  function normalizeDurationMin(value, fallback) {
    const n = Number(value);
    const base = fallback === undefined ? DEFAULT_DURATION_MIN : fallback;
    if (!Number.isFinite(n) || n <= 0) return base;
    return Math.min(MAX_DURATION_MIN, Math.max(1, Math.round(n)));
  }

  function normalizeDraft(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      durationMin: normalizeDurationMin(source.durationMin),
      hideResults: source.hideResults !== false,
      tasks: normalizeTaskList(source.tasks),
    };
  }

  function normalizeResult(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) return null;
    return {
      computedAt: Number(raw.computedAt) || 0,
      startedAt: Number(raw.startedAt) || 0,
      endsAt: Number(raw.endsAt) || 0,
      elapsedMs: Number(raw.elapsedMs) || 0,
      totalScore: Number(raw.totalScore) || 0,
      maxScore: Number(raw.maxScore) || 0,
      solved: Number(raw.solved) || 0,
      attempted: Number(raw.attempted) || 0,
      attempts: Number(raw.attempts) || 0,
      tasks: raw.tasks
        .map((task) => ({
          id: String(task && task.id ? task.id : ''),
          name: clean(task && task.name),
          code: clean(task && task.code),
          url: String((task && task.url) || ''),
          attempts: Number(task && task.attempts) || 0,
          best: task && typeof task.best === 'number' && Number.isFinite(task.best) ? task.best : null,
          solved: !!(task && task.solved),
          firstFullMs:
            task && typeof task.firstFullMs === 'number' && Number.isFinite(task.firstFullMs)
              ? task.firstFullMs
              : null,
        }))
        .filter((task) => task.id),
    };
  }

  function normalizeRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const startedAt = Number(raw.startedAt);
    const endsAt = Number(raw.endsAt);
    if (!Number.isFinite(startedAt) || !Number.isFinite(endsAt) || startedAt <= 0 || endsAt < startedAt) return null;
    const fallbackDuration = Math.max(1, Math.round((endsAt - startedAt) / 60000)) || DEFAULT_DURATION_MIN;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : String(Math.round(startedAt)),
      tasks: normalizeTaskList(raw.tasks),
      startedAt,
      endsAt,
      durationMin: normalizeDurationMin(raw.durationMin, fallbackDuration),
      hideResults: raw.hideResults !== false,
      dismissed: raw.dismissed === true,
      result: normalizeResult(raw.result),
    };
  }

  function normalizeState(raw) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      v: VERSION,
      draft: normalizeDraft(source.draft),
      run: normalizeRun(source.run),
    };
  }

  function isRunning(run, now) {
    return !!(run && now < run.endsAt);
  }

  function shouldHideResults(state, now) {
    const run = state && state.run;
    return !!(run && run.hideResults !== false && now < run.endsAt);
  }

  function effectiveVisibility(settings, state, now) {
    const results = (settings && settings.results) || {};
    const virtualHide = shouldHideResults(state, now);
    return {
      hideTask: results.showTaskResults === false || virtualHide,
      hideSubmission: results.showSubmissionResults === false || virtualHide,
      hideInitial: results.showInitialResults === false,
    };
  }

  function formatClock(ms) {
    const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function formatTime(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function headingTitle(el) {
    const link = el && el.querySelector ? el.querySelector('a.collapse-toggle') : null;
    return clean((link || el || {}).textContent);
  }

  function collectArchiveTasks(table, out) {
    let anchors = table.querySelectorAll('td.task-archive-problem-name a[href]');
    if (!anchors.length) anchors = table.querySelectorAll('tbody a[href]');
    for (const anchor of anchors) {
      const href = anchor.getAttribute('href') || '';
      if (!href.includes('/problemset/problem/') && !/\/p\/[^/]+\/?/.test(href)) continue;
      const task = parseTaskHref(anchor.textContent, href);
      if (task) out.push(task);
    }
  }

  function parseArchiveContainer(container) {
    const result = { tasks: [], groups: [] };
    if (!container) return result;
    const children = Array.from(container.children || []);
    for (let i = 0; i < children.length; i++) {
      const el = children[i];
      if (el.classList && el.classList.contains('problemgroup-heading')) {
        const body = children[i + 1];
        if (body && body.classList && body.classList.contains('problemgroup-body')) {
          const title = headingTitle(el) || 'Grupa';
          const parsed = parseArchiveContainer(body);
          result.groups.push({
            title,
            id: body.id || '',
            isTrial: TRIAL_RE.test(title),
            tasks: parsed.tasks,
            groups: parsed.groups,
            headingEl: el,
            bodyEl: body,
          });
          i++;
          continue;
        }
      }
      if (el.matches && el.matches('table.task-archive-table')) {
        collectArchiveTasks(el, result.tasks);
      } else if (el.querySelectorAll) {
        for (const table of el.querySelectorAll('table.task-archive-table')) collectArchiveTasks(table, result.tasks);
      }
    }
    return result;
  }

  function collectGroupTasks(group, includeTrialChildren) {
    const out = [];
    const seen = new Set();
    const add = (task) => {
      if (!task || !task.id || seen.has(task.id)) return;
      seen.add(task.id);
      out.push(task);
    };
    const visitAll = (node) => {
      for (const task of node.tasks) add(task);
      for (const child of node.groups) visitAll(child);
    };
    const visitRegular = (node) => {
      for (const task of node.tasks) add(task);
      for (const child of node.groups) {
        if (!child.isTrial) visitRegular(child);
      }
    };
    if (!group) return out;
    if (group.isTrial || includeTrialChildren) visitAll(group);
    else visitRegular(group);
    return out;
  }

  function tasksSignature(tasks) {
    return (tasks || []).map((task) => [task.id, task.name, task.code].join(':')).join('|');
  }

  function resultIsFresh(run) {
    const result = run && run.result;
    if (!result) return false;
    if (result.startedAt !== run.startedAt || result.endsAt !== run.endsAt) return false;
    const resultSig = result.tasks.map((task) => [task.id, task.name, task.code].join(':')).join('|');
    return resultSig === tasksSignature(run.tasks);
  }

  function parseSubmissionRow(row) {
    if (!row) return null;
    const idMatch = (row.id || '').match(/\d+/);
    if (!idMatch) return null;
    const id = idMatch[0];
    const link = row.querySelector('[id="submission' + id + '-link"]');
    const dateText = clean(link ? link.textContent : '');
    const match = dateText.match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!match) return null;
    const ts = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4] || 0),
      Number(match[5] || 0),
      Number(match[6] || 0)
    ).getTime();

    const taskEl = row.querySelector('[id="submission' + id + '-problem-instance"]');
    const rawTask = clean(taskEl ? taskEl.textContent : '');
    const trailing = rawTask.match(/\(([^()]+)\)\s*$/);
    const code = trailing ? trailing[1].trim() : '';
    const name = trailing ? clean(rawTask.replace(/\s*\([^()]+\)\s*$/, '')) : rawTask;
    const statusEl = row.querySelector('[id="submission' + id + '-status"]');
    const statusClass = (statusEl && statusEl.className) || '';
    const scoreEl = row.querySelector('[id="submission' + id + '-score"]');
    const scoreText = clean(scoreEl ? scoreEl.textContent : '');
    const scoreMatch = scoreText.match(/-?\d+(?:[.,]\d+)?/);
    const score = scoreMatch ? Number(scoreMatch[0].replace(',', '.')) : null;
    const solved = /(?:^|\s)submission--OK100(?:\s|$)/.test(statusClass) || (score !== null && score >= 100);
    return { id, ts, rawTask, name, code, score, solved };
  }

  function matchTaskScore(task, submission) {
    const taskCode = clean(task && task.code).toLowerCase();
    const subCode = clean(submission && submission.code).toLowerCase();
    const taskName = normalizeMatchText(task && task.name);
    const subName = normalizeMatchText(submission && submission.name);
    if (taskCode && subCode && taskCode === subCode) return 2;
    if (taskName && subName && taskName === subName) return 1;
    if (taskName.length >= 4 && subName.length >= 4 && (taskName.includes(subName) || subName.includes(taskName))) {
      return 0.5;
    }
    return 0;
  }

  function buildSummary(run, submissions) {
    const entries = run.tasks.map((task) => ({
      task,
      attempts: 0,
      best: null,
      solved: false,
      firstFullTs: null,
    }));
    const seen = new Set();
    let attempts = 0;

    for (const submission of Array.isArray(submissions) ? submissions : []) {
      if (!submission || seen.has(submission.id)) continue;
      seen.add(submission.id);
      if (submission.ts < run.startedAt || submission.ts > run.endsAt) continue;
      let matched = null;
      let bestScore = 0;
      for (const entry of entries) {
        const score = matchTaskScore(entry.task, submission);
        if (score > bestScore) {
          bestScore = score;
          matched = entry;
        }
      }
      if (!matched) continue;
      matched.attempts++;
      attempts++;
      if (submission.score !== null && (matched.best === null || submission.score > matched.best)) {
        matched.best = submission.score;
      }
      if (submission.solved) {
        matched.solved = true;
        if (matched.firstFullTs === null || submission.ts < matched.firstFullTs) matched.firstFullTs = submission.ts;
      }
    }

    const tasks = entries.map((entry) => {
      if (entry.solved && (entry.best === null || entry.best < 100)) entry.best = 100;
      return {
        id: entry.task.id,
        name: entry.task.name,
        code: entry.task.code,
        url: entry.task.url,
        attempts: entry.attempts,
        best: entry.best,
        solved: entry.solved,
        firstFullMs: entry.firstFullTs === null ? null : entry.firstFullTs - run.startedAt,
      };
    });

    const totalScore = tasks.reduce((sum, task) => sum + (typeof task.best === 'number' ? task.best : 0), 0);
    return {
      computedAt: Date.now(),
      startedAt: run.startedAt,
      endsAt: run.endsAt,
      elapsedMs: Math.max(0, run.endsAt - run.startedAt),
      totalScore,
      maxScore: tasks.length * 100,
      solved: tasks.filter((task) => task.solved).length,
      attempted: tasks.filter((task) => task.attempts > 0).length,
      attempts,
      tasks,
    };
  }

  async function fetchRunSubmissions(run, baseUrl) {
    const base = baseUrl || ORIGIN;
    const out = [];
    const seen = new Set();
    for (let page = 1; page <= 100; page++) {
      const res = await fetch(base + '/submissions/?page=' + page, {
        credentials: 'include',
        headers: { Accept: 'text/html' },
      });
      if (!res.ok) throw new Error('Szkopuł zwrócił błąd HTTP ' + res.status + '.');
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const table = doc.querySelector('table.submission');
      if (!table) {
        if (page === 1) {
          const userEl = doc.querySelector('#oioioi-navbar strong.username, #username, .oioioi-navbar__user .username');
          const username = userEl ? clean(userEl.textContent) : '';
          const loggedOut = !!doc.querySelector('#navbar-login, #navbar-login-input');
          if (loggedOut || !username || /zaloguj|log in|login/i.test(username)) {
            throw new Error('Zaloguj się na Szkopule, żeby policzyć wyniki.');
          }
          return [];
        }
        break;
      }
      const rows = Array.from(doc.querySelectorAll('table.submission tbody tr[id^="report"]'));
      if (!rows.length) break;
      let pageOlder = false;
      for (const row of rows) {
        const submission = parseSubmissionRow(row);
        if (!submission) continue;
        if (submission.ts < run.startedAt) {
          pageOlder = true;
          continue;
        }
        if (submission.ts > run.endsAt) continue;
        if (!seen.has(submission.id)) {
          seen.add(submission.id);
          out.push(submission);
        }
      }
      if (pageOlder) break;
      const next = doc.querySelector('.pagination .page-item:last-child:not(.disabled) a');
      if (!next) break;
    }
    return out;
  }

  globalThis.SzkopulPPVirtual = {
    VERSION,
    ORIGIN,
    DEFAULT_DURATION_MIN,
    MAX_DURATION_MIN,
    clean,
    escapeHtml,
    normalizeMatchText,
    parseTaskHref,
    normalizeTask,
    normalizeTaskList,
    normalizeDurationMin,
    normalizeDraft,
    normalizeResult,
    normalizeRun,
    normalizeState,
    isRunning,
    shouldHideResults,
    effectiveVisibility,
    formatClock,
    formatElapsed,
    formatTime,
    parseArchiveContainer,
    collectGroupTasks,
    tasksSignature,
    resultIsFresh,
    parseSubmissionRow,
    matchTaskScore,
    buildSummary,
    fetchRunSubmissions,
  };
})();

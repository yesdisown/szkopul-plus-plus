/* szkopul++ — custom task page with statement column and tool panel. */
(function () {
  'use strict';

  const SPP = globalThis.SzkopulPP;
  const SV = globalThis.SzkopulPPVirtual;
  if (!SPP || !SV) return;
  if (document.contentType === 'application/pdf') return;

  const ORIGIN = SV.ORIGIN;
  const MAX_PDF_PAGES = 50;
  const runtime = (globalThis.browser && globalThis.browser.runtime) || (globalThis.chrome && globalThis.chrome.runtime);
  const PDF_WORKER_URL = runtime && typeof runtime.getURL === 'function' ? runtime.getURL('vendor/pdf.worker.min.js') : '';
  const PLUS_ICON =
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 2a.75.75 0 0 1 .75.75v4.5h4.5a.75.75 0 0 1 0 1.5h-4.5v4.5a.75.75 0 0 1-1.5 0v-4.5h-4.5a.75.75 0 0 1 0-1.5h4.5v-4.5A.75.75 0 0 1 8 2z"/></svg>';
  const CHECK_ICON =
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path fill="currentColor" d="M13.78 4.22a.75.75 0 0 1 0 1.06l-6.5 6.5a.75.75 0 0 1-1.06 0l-3-3a.75.75 0 1 1 1.06-1.06L6.75 10.19l5.97-5.97a.75.75 0 0 1 1.06 0z"/></svg>';
  const COPY_ICON =
    '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const CLOCK_ICON = '<i class="fa-solid fa-clock" aria-hidden="true"></i>';

  const state = {
    settings: null,
    panel: null,
    route: null,
    pendingTimer: 0,
  };

  function clean(text) {
    return SV.clean(text);
  }

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch (err) {
      return value;
    }
  }

  function isPotentialTaskPath() {
    const path = location.pathname;
    return (
      /^\/problemset\/problem\/[^/]+\/site\/?$/.test(path) ||
      /^\/c\/[^/]+\/p\/?$/.test(path) ||
      /^\/c\/[^/]+\/p\/[^/]+\/?$/.test(path)
    );
  }

  function getContestQueryRoute() {
    const match = location.pathname.match(/^\/c\/([^/]+)\/p\/?$/);
    if (!match) return null;
    const params = new URLSearchParams(location.search);
    const code = params.get('task');
    if (!code) return null;
    const slug = safeDecode(match[1]);
    const taskUrl = ORIGIN + '/c/' + encodeURIComponent(slug) + '/p/' + encodeURIComponent(code) + '/';
    return {
      type: 'contestQuery',
      slug,
      code,
      taskUrl,
      canonicalUrl: taskUrl,
    };
  }

  function isNativeMarker() {
    return new URLSearchParams(location.search).get('szkpp_native') === '1';
  }

  function earlyRouteIsTask() {
    if (isNativeMarker()) return false;
    const path = location.pathname;
    const params = new URLSearchParams(location.search);
    if (/^\/problemset\/problem\/[^/]+\/site\/?$/.test(path)) {
      const key = params.get('key');
      return !key || key === 'statement';
    }
    if (getContestQueryRoute()) return true;
    if (/^\/c\/[^/]+\/p\/[^/]+\/?$/.test(path) && !params.has('szkpp_native')) return true;
    return false;
  }

  function markPending() {
    if (!earlyRouteIsTask()) return;
    const root = document.documentElement;
    if (!root) return;
    root.classList.add('szkpp-task-pending');
    state.pendingTimer = window.setTimeout(clearPending, 5000);
  }

  function clearPending() {
    if (state.pendingTimer) {
      window.clearTimeout(state.pendingTimer);
      state.pendingTimer = 0;
    }
    document.documentElement.classList.remove('szkpp-task-pending');
  }

  function getRoute() {
    if (isNativeMarker()) return { type: 'native' };
    const path = location.pathname;
    const params = new URLSearchParams(location.search);
    const problemsetMatch = path.match(/^\/problemset\/problem\/([^/]+)\/site\/?$/);
    if (problemsetMatch) {
      const keyParam = params.get('key');
      if (!keyParam || keyParam === 'statement') {
        const key = safeDecode(problemsetMatch[1]);
        const navContent = document.querySelector('.nav-content');
        const title = document.querySelector('.problem-title');
        if (navContent && title) {
          return {
            type: 'problemset',
            key,
            navContent,
            title,
            canonicalUrl: ORIGIN + '/problemset/problem/' + encodeURIComponent(key) + '/site/',
            statementUrl: ORIGIN + '/problemset/problem/' + encodeURIComponent(key) + '/statement/',
          };
        }
      }
      return null;
    }
    const contestQuery = getContestQueryRoute();
    if (contestQuery) return contestQuery;
    const contestMatch = path.match(/^\/c\/([^/]+)\/p\/([^/]+)\/?$/);
    if (contestMatch && document.querySelector('.main-content')) {
      const slug = safeDecode(contestMatch[1]);
      const code = safeDecode(contestMatch[2]);
      const taskUrl = ORIGIN + '/c/' + encodeURIComponent(slug) + '/p/' + encodeURIComponent(code) + '/';
      return { type: 'contestHtml', slug, code, taskUrl, canonicalUrl: taskUrl };
    }
    return null;
  }

  /* =====================================================================
     Text / PDF / HTML sample extraction
     ===================================================================== */

  const MOJIBAKE = { 'ª': 'ł', '¡': 'ą', '¢': 'ć', '¦': 'ę', '«': 'ń', '±': 'ś', '£': 'ź', '»': 'ż' };

  function fixMojibake(text) {
    return String(text || '').replace(/[ª¡¢¦«±£»]/g, (ch) => MOJIBAKE[ch] || ch);
  }

  function normalizeForMatch(text) {
    return fixMojibake(text)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[łŁ]/g, (ch) => (ch === 'Ł' ? 'L' : 'l'))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isInputHeading(text) {
    const t = normalizeForMatch(text).replace(/[:.]+$/, '').trim();
    return /^(?:(?:przyklad\s*)?(?:i\s+|natomiast\s+|oraz\s+|a\s+)?(?:dla\s+)?(?:(?:ponizszych\s+|tych\s+)?danych(?:\s+wejsciowych)?|wejscie|input|sample\s+input|przykladowe\s+wejscie|in)(?:\s+dla\s+testu(?:\s+(.+?))?)?|for\s+(?:the\s+)?input\s+data)$/.test(
      t
    );
  }

  function isOutputHeading(text) {
    const t = normalizeForMatch(text).replace(/[:.]+$/, '').trim();
    return /^(?:(?:(?:jednym|innym)\s+z\s+)?(?:(?:poprawn\w*|mozliw\w*)\s+)?(?:wynikiem|wynikow|wyniki|wynik|wyjsciem|wyjscie|output|sample\s+output|odpowiedz\w*)(?:\s+jest)?|the\s+correct\s+(?:answer|result|output)\s+is|wyjscie\s+dla\s+testu(?:\s+(.+?))?|out)$/.test(
      t
    );
  }

  function isSpecificInputCue(text) {
    const t = normalizeForMatch(text);
    return /(?:dla\s+danych|dla\s+testu|przykladowe\s+wejscie|sample\s+input|for\s+(?:the\s+)?input\s+data|\binput\b|\bin\b)/.test(t);
  }

  function isSpecificOutputCue(text) {
    const t = normalizeForMatch(text);
    return /(?:poprawn\w*|mozliw\w*|wyjscie\s+dla\s+testu|odpowiedz|sample\s+output|the\s+correct\s+(?:answer|result|output)\s+is|\boutput\b|\bout\b)/.test(t);
  }

  function isExampleHeading(text) {
    const t = normalizeForMatch(text).replace(/[:.]+$/, '').trim();
    if (!t || t.length > 45) return false;
    if (/rozwi|solution|wyjasn|przebieg|wykonanie|interakc/.test(t)) return false;
    return (
      /^(?:przyklad|przyklady|examples?|samples?)(?:\s*\d+)?$/.test(t) ||
      /^przyklad\s+(?:do|dla)\b.*$/.test(t)
    );
  }

  function isStopHeading(text) {
    const t = normalizeForMatch(text).replace(/[:.]+$/, '').trim();
    if (!t) return false;
    return /^(?:wyjasnienie|objaśnienie|obja?snienie|ocenianie|podzadanie|ograniczenia|komentarz|uwaga|notes?|scoring|limits?|pozostale\s+testy|testy\s+przykladowe|przykladowe\s+rozwiazanie|raport\b|autor(?:zy)?\b|\d+\s*autor(?:zy)?\b|strona\s+\d+|\d+\s*\/\s*\d+\b)/.test(
      fixMojibake(t)
    );
  }

  function isFootnoteLine(text) {
    return /^\d+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]/.test(text) && text.length > 20;
  }

  function extractExampleName(raw) {
    const text = String(raw || '');
    let m = text.match(/(?:przykład|przyklad|example|sample)\s*(\d+)/i);
    if (m) return 'Przykład ' + m[1];
    m = text.match(/(?:dla\s+testu|test)\s+([^\s:]+)/i);
    if (m) return m[1];
    return '';
  }

  function classifyHeadingRole(text) {
    if (!text) return '';
    if (isOutputHeading(text)) return 'output';
    if (isInputHeading(text)) return 'input';
    return '';
  }

  function pdfHeaderMatch(segA, segB) {
    const a = normalizeForMatch(segA).replace(/[:.]+$/, '').trim();
    const b = normalizeForMatch(segB).replace(/[:.]+$/, '').trim();
    const inRe =
      /^(?:(?:przyklad\s*)?(?:i\s+|natomiast\s+|oraz\s+|a\s+)?(?:dla\s+)?(?:(?:ponizszych\s+|tych\s+)?danych(?:\s+wejsciowych)?|wejscie|input|sample\s+input|przykladowe\s+wejscie|in)(?:\s+dla\s+testu(?:\s+(.+?))?)?|for\s+(?:the\s+)?input\s+data)$/;
    const outRe =
      /^(?:(?:(?:jednym|innym)\s+z\s+)?(?:(?:poprawn\w*|mozliw\w*)\s+)?(?:wynikiem|wynikow|wyniki|wynik|wyjsciem|wyjscie|output|sample\s+output|odpowiedz\w*)(?:\s+jest)?|the\s+correct\s+(?:answer|result|output)\s+is|wyjscie\s+dla\s+testu(?:\s+(.+?))?|out)$/;
    const ma = a.match(inRe);
    const mb = b.match(outRe);
    if (!ma || !mb) return null;
    const rawName = extractExampleName(segA) || extractExampleName(segB) || (ma[1] || mb[1] || '').trim();
    return { name: rawName };
  }

  function pdfLinesFromItems(items) {
    const rows = [];
    for (const item of items) {
      const str = item && item.str;
      if (!str || !str.trim()) continue;
      const x = Number(item.transform && item.transform[4]) || 0;
      const y = Number(item.transform && item.transform[5]) || 0;
      const w = Number(item.width) || 0;
      const h = Number(item.height) || 10;
      let row = rows.find((candidate) => Math.abs(candidate.y - y) <= Math.max(2.2, Math.min(4.5, h * 0.45)));
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ str, x, w, h });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      row.h = Math.max(...row.items.map((item) => item.h)) || 10;
      const segments = [];
      let current = null;
      let prev = null;
      for (const item of row.items) {
        if (current) {
          const gap = item.x - prev.x - prev.w;
          if (gap > 18) {
            segments.push(current);
            current = null;
          } else if (gap > Math.max(1.5, item.h * 0.15) && !/\s$/.test(current.text) && !/^\s/.test(item.str)) {
            current.text += ' ';
          }
        }
        if (!current) current = { x: item.x, x2: item.x + item.w, text: '' };
        current.text += item.str;
        current.x2 = Math.max(current.x2, item.x + item.w);
        prev = item;
      }
      if (current) segments.push(current);
      for (const segment of segments) {
        segment.text = segment.text.replace(/\s+/g, ' ').trim();
      }
      row.segs = segments.filter((segment) => segment.text);
      row.text = row.segs.map((segment) => segment.text).join(' ');
    }
    return rows.filter((row) => row.segs.length);
  }

  function stripTrailingAnnotation(line) {
    const out = line.replace(/\s+\([A-ZĄĆĘŁŃÓŚŹŻ][^()]*\s[^()]*\)\s*$/, '').trimEnd();
    return out || line;
  }

  function cleanPdfBlock(lines) {
    return lines
      .map((line) => stripTrailingAnnotation(line).replace(/\s+$/, '').replace(/^\s+$/, ''))
      .join('\n')
      .replace(/^\n+|\n+$/g, '');
  }

  function pdfSegmentCharWidth(segment) {
    if (!segment || !segment.text || !Number.isFinite(segment.x) || !Number.isFinite(segment.x2)) return 0;
    const width = segment.x2 - segment.x;
    return width > 0 ? width / segment.text.length : 0;
  }

  function formatPdfIndentedLines(entries) {
    const present = entries.filter((entry) => entry && entry.text);
    if (!present.length) return [];
    const xs = present.map((entry) => entry.x).filter((x) => Number.isFinite(x));
    const baseX = xs.length ? Math.min(...xs) : 0;
    return present.map((entry) => {
      let indent = 0;
      if (Number.isFinite(entry.x) && entry.charW > 0) {
        indent = Math.max(0, Math.min(200, Math.round((entry.x - baseX) / entry.charW)));
      }
      return ' '.repeat(indent) + entry.text;
    });
  }

  function extractPdfTwoColumn(rows) {
    const examples = [];
    const consumed = new Set();
    const dualOut = [];
    let i = 0;
    while (i < rows.length) {
      const row = rows[i];
      let header = null;
      let leftSegs = null;
      let rightSegs = null;
      if (row.segs.length >= 2) {
        header = pdfHeaderMatch(row.segs[0].text, row.segs[1].text);
        if (header) {
          leftSegs = [row.segs[0]];
          rightSegs = row.segs.slice(1);
        } else {
          for (let k = 1; k < row.segs.length; k++) {
            const candidate = pdfHeaderMatch(
              row.segs
                .slice(0, k)
                .map((segment) => segment.text)
                .join(' '),
              row.segs
                .slice(k)
                .map((segment) => segment.text)
                .join(' ')
            );
            if (candidate) {
              header = candidate;
              leftSegs = row.segs.slice(0, k);
              rightSegs = row.segs.slice(k);
              break;
            }
          }
        }
      }
      if (!header) {
        if (row.segs.length >= 2 && row.segs.every((segment) => isInputHeading(segment.text))) {
          consumed.add(i);
          const headers = row.segs;
          const columnRows = headers.map((segment) => [{ text: segment.text, y: row.y, page: row.page }]);
          const centers = headers.map((segment) => (segment.x + segment.x2) / 2);
          let j = i + 1;
          let prevY = row.y;
          for (; j < rows.length; j++) {
            const r = rows[j];
            if (r.page !== undefined && r.page !== row.page) break;
            if (prevY - r.y > 48) break;
            if (isStopHeading(r.text)) break;
            if (r.segs.length >= 2 && r.segs.every((segment) => isInputHeading(segment.text))) break;
            if (r.segs.length >= 2 && pdfHeaderMatch(r.segs[0].text, r.segs[1].text)) break;
            const buckets = headers.map(() => []);
            for (const segment of r.segs) {
              const center = (segment.x + segment.x2) / 2;
              let best = 0;
              let bestDistance = Infinity;
              centers.forEach((cx, index) => {
                const distance = Math.abs(center - cx);
                if (distance < bestDistance) {
                  best = index;
                  bestDistance = distance;
                }
              });
              buckets[best].push(segment.text);
            }
            buckets.forEach((texts, index) => {
              const text = texts.join(' ').trim();
              if (text) columnRows[index].push({ text, y: r.y, page: r.page });
            });
            prevY = r.y;
            consumed.add(j);
          }
          for (const streamRows of columnRows) {
            for (const ex of extractSingleColumnRows(streamRows, new Set(), true)) dualOut.push(ex);
          }
          i = Math.max(j, i + 1);
          continue;
        }
        i++;
        continue;
      }
      consumed.add(i);
      const leftHeaderX2 = Math.max(...leftSegs.map((segment) => segment.x2));
      const rightX = rightSegs[0].x;
      const boundary = (leftHeaderX2 + rightX) / 2;
      const block = [];
      let blockLeftX = null;
      let j = i + 1;
      let stopY = null;
      for (; j < rows.length; j++) {
        const r = rows[j];
        if (r.page !== undefined && r.page !== row.page) break;
        if (r.segs.length >= 2 && pdfHeaderMatch(r.segs[0].text, r.segs[1].text)) break;
        if (block.length && block[block.length - 1].y - r.y > 48) break;
        const textAll = r.text;
        const nt = normalizeForMatch(textAll);
        if (isFootnoteLine(textAll)) {
          stopY = r.y;
          break;
        }
        if (
          j > i + 1 &&
          (isStopHeading(textAll) ||
            /^(?:przyklad|przyklady|examples?|pozostale\s+testy|kurs\s+programowania)/.test(nt) ||
            isInputHeading(textAll) ||
            isOutputHeading(textAll))
        ) {
          stopY = r.y;
          break;
        }
        if (/^(?:wejscie|wyjscie|input|output)$/.test(nt.replace(/[:.]+$/, '').trim())) {
          stopY = r.y;
          break;
        }
        const firstLeftSeg = r.segs.find((segment) => segment.x < boundary);
        if (firstLeftSeg && blockLeftX !== null && firstLeftSeg.x < blockLeftX - 1.5) {
          stopY = r.y;
          break;
        }
        const leftSegs = r.segs.filter((segment) => segment.x < boundary);
        const rightSegs = r.segs.filter((segment) => segment.x >= boundary);
        const left = leftSegs
          .map((segment) => segment.text)
          .join(' ')
          .trim();
        const right = rightSegs
          .map((segment) => segment.text)
          .join(' ')
          .trim();
        const leftHead = leftSegs.find((segment) => segment.text) || null;
        const rightHead = rightSegs.find((segment) => segment.text) || null;
        if (firstLeftSeg && blockLeftX === null) blockLeftX = firstLeftSeg.x;
        block.push({
          left,
          right,
          leftX: leftHead ? leftHead.x : null,
          rightX: rightHead ? rightHead.x : null,
          leftCharW: pdfSegmentCharWidth(leftHead),
          rightCharW: pdfSegmentCharWidth(rightHead),
          y: r.y,
        });
      }
      if (stopY !== null) {
        while (block.length && block[block.length - 1].y - stopY < 8 && block[block.length - 1].left === '') {
          block.pop();
        }
      }
      let current = null;
      let prevRow = null;
      let lineGap = null;
      for (const item of block) {
        if (!item.left && !item.right) continue;
        let newExample = false;
        if (item.left && item.right) {
          if (!current) newExample = true;
          else if (prevRow && (!prevRow.left || !prevRow.right)) newExample = true;
          else if (prevRow && lineGap && Math.abs(prevRow.y - item.y) > lineGap * 1.6) newExample = true;
        }
        if (newExample || !current) {
          current = {
            name: header.name || '',
            inputLines: [],
            outputLines: [],
          };
          examples.push(current);
        }
        if (item.left) {
          current.inputLines.push({ text: item.left, x: item.leftX, charW: item.leftCharW });
        }
        if (item.right) {
          current.outputLines.push({ text: item.right, x: item.rightX, charW: item.rightCharW });
        }
        if (prevRow && Math.abs(prevRow.y - item.y) > 1) {
          const gap = Math.abs(prevRow.y - item.y);
          if (gap < 40) lineGap = lineGap ? Math.min(lineGap, gap) : gap;
        }
        prevRow = item;
      }
      for (let k = i + 1; k < j; k++) consumed.add(k);
      i = Math.max(j, i + 1);
    }

    const out = [];
    for (const example of examples) {
      const input = cleanPdfBlock(formatPdfIndentedLines(example.inputLines));
      const output = cleanPdfBlock(formatPdfIndentedLines(example.outputLines));
      if (input && output) out.push({ name: example.name || '', input, output });
    }
    for (const example of dualOut) out.push(example);
    return { examples: out, consumed };
  }

  function extractSingleColumnRows(rows, consumed, forceInExamples) {
    const out = [];
    let inExamples = !!forceInExamples;
    let pendingInput = null;
    let pendingName = '';
    let mode = null;
    let curLines = [];
    let curName = '';
    let prevY = null;
    let prevPage = null;

    function flushMode() {
      if (mode === 'input') {
        const input = cleanPdfBlock(curLines);
        if (input) {
          pendingInput = input;
          pendingName = curName;
        }
      } else if (mode === 'output') {
        const output = cleanPdfBlock(curLines);
        if (pendingInput && output) out.push({ name: pendingName || curName || '', input: pendingInput, output });
        pendingInput = null;
        pendingName = '';
      }
      curLines = [];
      mode = null;
    }

    for (let idx = 0; idx < rows.length; idx++) {
      if (consumed.has(idx)) continue;
      const row = rows[idx];
      const text = row.text.trim();
      if (!text) continue;
      if (mode && prevY !== null && (row.page !== prevPage || prevY - row.y > 48)) flushMode();
      prevY = row.y;
      prevPage = row.page;
      if (mode && isFootnoteLine(text)) {
        flushMode();
        continue;
      }
      if (mode && /^(?:strona\s+\d+|autor:)/.test(normalizeForMatch(text))) {
        flushMode();
        continue;
      }
      const t = normalizeForMatch(text).replace(/[:.]+$/, '').trim();
      if (isExampleHeading(text)) {
        flushMode();
        inExamples = true;
        const name = extractExampleName(text);
        curName = name;
        pendingName = name;
        continue;
      }
      const inLabel = isInputHeading(text);
      const outLabel = isOutputHeading(text);
      if (isStopHeading(text) && !inLabel && !outLabel) {
        flushMode();
        inExamples = false;
        pendingInput = null;
        pendingName = '';
        continue;
      }
      const inHeader =
        inLabel &&
        (inExamples ||
          /dla\s+danych|dla\s+testu|przykladowe|sample input|\binput\b/i.test(text));
      const outHeader =
        outLabel &&
        (inExamples ||
          /poprawn|wynik|wyjscie dla testu|odpowiedz|output/i.test(text));
      const inGeneric = /^(?:wejscie|input)$/.test(t);
      const outGeneric = /^(?:wyjscie|output)$/.test(t);
      if (inHeader && !(inGeneric && !inExamples) && mode !== 'input') {
        flushMode();
        mode = 'input';
        curName = extractExampleName(text) || pendingName || '';
        continue;
      }
      if (outHeader && !(outGeneric && !inExamples) && mode !== 'output') {
        if (mode === 'input') flushMode();
        mode = 'output';
        curName = extractExampleName(text) || pendingName || curName || '';
        continue;
      }
      if (mode) curLines.push(text);
    }
    flushMode();
    return out;
  }

  function extractPdfFooterRows(rows, pageHeight) {
    if (!pageHeight) return rows;
    const out = [];
    let inFooter = false;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const yFrac = (pageHeight - row.y) / pageHeight;
      if (!inFooter && yFrac > 0.85) {
        const norm = normalizeForMatch(row.text).replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
        const hasFractionMarker = row.segs.some((seg) =>
          /^(?:strona\s*)?\d+\s*\/\s*\d+$/.test(normalizeForMatch(seg.text).replace(/[–—]/g, '-').trim())
        );
        const isOiFooter =
          /olimpiada informatyczna|oi\.edu\.pl|ministerstw\w* edukacji|organizacja i przeprowadzenie olimpiad|szkolnych 20\d\d\/20\d\d/.test(
            norm
          );
        const isIsolatedPageNumber =
          isPageNumberLine(row.text) && (!rows[i - 1] || rows[i - 1].y - row.y > 40);
        if (isOiFooter || hasFractionMarker || isIsolatedPageNumber) inFooter = true;
      }
      if (!inFooter) out.push(row);
    }
    return out;
  }

  function extractTestsFromTextContents(textContents) {
    const rows = [];
    textContents.forEach((entry, pageIndex) => {
      const items = Array.isArray(entry) ? entry : entry.items;
      const pageHeight = Array.isArray(entry) ? 0 : Number(entry.pageHeight) || 0;
      const pageRows = extractPdfFooterRows(pdfLinesFromItems(items), pageHeight);
      for (const row of pageRows) row.page = pageIndex;
      rows.push(...pageRows);
    });
    const twoCol = extractPdfTwoColumn(rows);
    const singleCol = extractSingleColumnRows(rows, twoCol.consumed, false);
    const seen = new Set();
    const out = [];
    for (const example of [...twoCol.examples, ...singleCol]) {
      const key = example.input + '\u0000' + example.output;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(example);
    }
    return out;
  }

  let pdfjsConfigured = false;

  function getPdfjs() {
    const pdfjs = globalThis.pdfjsLib;
    if (!pdfjs) throw new Error('pdfjs_missing');
    if (!pdfjsConfigured && PDF_WORKER_URL) {
      pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
      pdfjsConfigured = true;
    }
    return pdfjs;
  }

  async function loadPdfDocument(buffer) {
    const pdfjs = getPdfjs();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: true,
    });
    const doc = await loadingTask.promise;
    return { loadingTask, doc };
  }

  async function extractPdfTestsFromDocument(doc) {
    const textContents = [];
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    for (let page = 1; page <= pages; page++) {
      const pageProxy = await doc.getPage(page);
      const textContent = await pageProxy.getTextContent();
      const viewport = pageProxy.getViewport({ scale: 1 });
      textContents.push({ items: textContent.items, pageHeight: viewport.height });
    }
    return extractTestsFromTextContents(textContents);
  }

  async function fetchPdfBuffer(url) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'application/pdf,*/*' },
    });
    if (!response.ok) throw new Error('http_' + response.status);
    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (!type.includes('pdf')) throw new Error('not_pdf');
    return response.arrayBuffer();
  }

  const pdfViewers = new Set();
  let pdfResizeTimer = 0;

  function cleanupPdfViewersIn(container) {
    for (const viewer of Array.from(pdfViewers)) {
      if (viewer.container !== container) continue;
      viewer.cleanup();
      pdfViewers.delete(viewer);
    }
  }

  function showPdfFallback(container, rawUrl) {
    cleanupPdfViewersIn(container);
    container.replaceChildren();
    container.classList.add('szkpp-task-pdf-view');
    const message = document.createElement('p');
    message.className = 'szkpp-task-muted';
    message.textContent = 'Nie udało się wyświetlić PDF-a.';
    container.appendChild(message);
    if (rawUrl) {
      const link = makeLink(rawUrl, 'Otwórz PDF', { target: '_blank' });
      container.appendChild(link);
    }
  }

  function canvasLuminance(canvas) {
    const sample = document.createElement('canvas');
    sample.width = 24;
    sample.height = 24;
    const ctx = sample.getContext('2d', { alpha: false });
    if (!ctx) return 255;
    ctx.drawImage(canvas, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let total = 0;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return total / (data.length / 4);
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [
      Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      Math.round(hue2rgb(p, q, h) * 255),
      Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    ];
  }

  function darkColor(r, g, b) {
    let [h, s, l] = rgbToHsl(r, g, b);
    let outL = 1 - l;
    if (l < 0.5) {
      for (let i = 0; i < 12 && outL < 0.94; i++) {
        const [rr, gg, bb] = hslToRgb(h, s, outL);
        const y = (0.2126 * rr + 0.7152 * gg + 0.0722 * bb) / 255;
        if (y >= 0.42) break;
        outL += 0.035;
      }
    }
    return hslToRgb(h, s, outL);
  }

  function applyDarkPdfPixels(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const chroma = max - min;
      const saturation = max > 0 ? chroma / max : 0;
      if (saturation > 0.18 && chroma > 26) {
        const [nr, ng, nb] = darkColor(r, g, b);
        data[i] = nr;
        data[i + 1] = ng;
        data[i + 2] = nb;
        continue;
      }
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const out = Math.round(255 - luminance);
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
    ctx.putImageData(image, 0, 0);
  }

  function multiplyMatrix(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
    ];
  }

  function transformTransparentImageCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    try {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let transparent = 0;
      let lightNeutral = 0;
      let colored = 0;
      let opaque = 0;
      const total = canvas.width * canvas.height;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 250) transparent++;
        if (a === 0) continue;
        opaque++;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (min > 220 && max - min < 24) lightNeutral++;
        const chroma = max - min;
        const saturation = max > 0 ? chroma / max : 0;
        if (saturation > 0.18 && chroma > 26) colored++;
      }
      if (opaque > 0 && colored / opaque > 0.01) return canvas;
      if (transparent > total * 0.02 || lightNeutral > total * 0.2) applyDarkPdfPixels(canvas);
    } catch (err) {
      /* keep original image if alpha detection fails */
    }
    return canvas;
  }

  function pdfImageToSource(img) {
    if (!img) return null;
    const width = Number(img.width) || 0;
    const height = Number(img.height) || 0;
    const source = document.createElement('canvas');
    if (!width || !height) return null;
    source.width = width;
    source.height = height;
    const ctx = source.getContext('2d');
    if (!ctx) return null;
    if (img.bitmap) {
      try {
        ctx.drawImage(img.bitmap, 0, 0, width, height);
        return transformTransparentImageCanvas(source);
      } catch (err) {
        return null;
      }
    }
    if (typeof HTMLElement !== 'undefined' && img instanceof HTMLElement) {
      try {
        ctx.drawImage(img, 0, 0, width, height);
        return transformTransparentImageCanvas(source);
      } catch (err) {
        return null;
      }
    }
    if (!img.data) return null;
    if (img.kind === 3) {
      const raw = img.data;
      const data = raw instanceof Uint8ClampedArray ? raw : new Uint8ClampedArray(raw);
      if (data.length < width * height * 4) return null;
      ctx.putImageData(new ImageData(data, width, height), 0, 0);
      return transformTransparentImageCanvas(source);
    }
    if (img.kind === 2) {
      const raw = img.data;
      if (raw.length < width * height * 3) return null;
      const out = new Uint8ClampedArray(width * height * 4);
      for (let i = 0, j = 0; i < raw.length; i += 3, j += 4) {
        out[j] = raw[i];
        out[j + 1] = raw[i + 1];
        out[j + 2] = raw[i + 2];
        out[j + 3] = 255;
      }
      ctx.putImageData(new ImageData(out, width, height), 0, 0);
      return source;
    }
    return null;
  }

  async function renderPdfImageLayer(page, viewport, dpr, width, height) {
    const pdfjs = getPdfjs();
    const ops = await page.getOperatorList();
    const OPS = pdfjs.OPS;
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const ctx = layer.getContext('2d');
    if (!ctx) return null;
    const imageCache = new Map();
    const stack = [];
    let matrix = viewport.transform.slice();
    let drew = false;

    function getSource(objId, img) {
      const key = objId || img;
      if (imageCache.has(key)) return imageCache.get(key);
      const source = pdfImageToSource(img);
      imageCache.set(key, source);
      return source;
    }

    function drawImage(source, imgWidth, imgHeight, transform) {
      if (!source || !imgWidth || !imgHeight) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.transform(...transform);
      ctx.scale(1 / imgWidth, -1 / imgHeight);
      try {
        ctx.drawImage(source, 0, 0, imgWidth, imgHeight, 0, -imgHeight, imgWidth, imgHeight);
        drew = true;
      } catch (err) {
        /* skip images that cannot be drawn */
      }
      ctx.restore();
    }

    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === OPS.save) {
        stack.push(matrix.slice());
      } else if (fn === OPS.restore) {
        if (stack.length) matrix = stack.pop();
      } else if (fn === OPS.transform) {
        matrix = multiplyMatrix(matrix, args);
      } else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(matrix.slice());
        if (Array.isArray(args[0]) && args[0].length === 6) {
          matrix = multiplyMatrix(matrix, args[0]);
        }
      } else if (fn === OPS.paintFormXObjectEnd) {
        if (stack.length) matrix = stack.pop();
      } else if (fn === OPS.paintImageXObject) {
        const objId = args[0];
        let img = null;
        try {
          img = page.objs.get(objId);
        } catch (err) {
          img = null;
        }
        if (img) {
          const source = getSource(objId, img);
          const w = Number(img.width) || Number(args[1]) || 0;
          const h = Number(img.height) || Number(args[2]) || 0;
          drawImage(source, w, h, matrix);
        }
      } else if (fn === OPS.paintInlineImageXObject) {
        const img = args[0];
        if (img) {
          const source = getSource(null, img);
          drawImage(source, Number(img.width) || 0, Number(img.height) || 0, matrix);
        }
      }
    }
    return drew ? layer : null;
  }

  async function darkenPdfCanvas(canvas, page, viewport, dpr) {
    try {
      if (canvasLuminance(canvas) < 55) return false;
    } catch (err) {
      /* proceed with pixel transform */
    }
    let imageLayer = null;
    try {
      imageLayer = await renderPdfImageLayer(page, viewport, dpr, canvas.width, canvas.height);
    } catch (err) {
      console.warn('[szkopul++] PDF image layer failed', err);
    }
    applyDarkPdfPixels(canvas);
    if (imageLayer) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(imageLayer, 0, 0);
    }
    return true;
  }

  function normalizeCropText(text) {
    return normalizeForMatch(text)
      .replace(/\d+/g, '#')
      .replace(/[.,;:!?()[\]{}"'`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function pdfCropLines(textContent, pageHeight) {
    return pdfLinesFromItems(textContent.items).map((row) => {
      const h = row.h || 10;
      const yTop = pageHeight - row.y;
      return {
        text: row.text,
        norm: normalizeCropText(row.text),
        yTop,
        yFrac: yTop / pageHeight,
        top: yTop - h * 0.85,
        bottom: yTop + h * 0.25,
        h,
      };
    });
  }

  function isPageNumberLine(text) {
    const value = normalizeForMatch(text)
      .replace(/[–—]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    if (!value) return false;
    return (
      /^(?:(?:strona|str\.?)\s*)?\d+(?:\s*(?:z|\/)\s*\d+)?$/.test(value) ||
      /^-\s*\d+\s*-$/.test(value) ||
      /^\d+\s*\/\s*\d+$/.test(value)
    );
  }

  async function detectPdfPageCrops(doc) {
    const total = Math.min(doc.numPages, 40);
    const pages = [];
    for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      pages.push({
        height: viewport.height,
        lines: pdfCropLines(textContent, viewport.height),
      });
    }
    const crops = new Map();
    if (!pages.length) return crops;

    function addOccurrence(map, key, entry) {
      if (!key) return;
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(entry);
    }

    function footerKey(text) {
      const norm = normalizeCropText(text);
      return /[a-z]/.test(norm) ? norm : '';
    }

    const headerOcc = new Map();
    const footerOcc = new Map();
    const anyOcc = new Map();
    pages.forEach((page, index) => {
      for (const line of page.lines) {
        if (!line.norm) continue;
        addOccurrence(anyOcc, line.norm, { index, yFrac: line.yFrac });
        if (line.yFrac < 0.35) addOccurrence(headerOcc, line.norm, { index, yFrac: line.yFrac });
        if (line.yFrac > 0.78) addOccurrence(footerOcc, footerKey(line.text), { index, yFrac: line.yFrac });
      }
    });

    function repeatedIn(map, line, index) {
      const occurrences = map.get(line.norm);
      if (!occurrences) return false;
      return occurrences.some(
        (occurrence) => occurrence.index !== index && Math.abs(occurrence.yFrac - line.yFrac) < 0.04
      );
    }

    function existsOnOtherPage(map, line, index) {
      const occurrences = map.get(line.norm);
      if (!occurrences) return false;
      return occurrences.some((occurrence) => occurrence.index !== index);
    }

    function isContentHeadingText(text) {
      return /^(?:wejscie|wyjscie|przyklad|przyklady|ocenianie|wyjasnienie|ograniczenia|zadanie|podzadanie|uwaga|komentarz|rozwiazanie|pozostale testy|testy przykladowe)\b/.test(
        normalizeForMatch(text)
      );
    }

    function looksLikeRunningHeader(line, index) {
      if (!line.norm || line.yFrac >= 0.3 || isContentHeadingText(line.text)) return false;
      const normalized = normalizeForMatch(line.text);
      if (!/[a-z]/.test(normalized) || /^[•*-]/.test(normalized)) return false;
      if (repeatedIn(headerOcc, line, index)) return true;
      if (
        line.yFrac < 0.23 &&
        line.text.length >= 4 &&
        line.text.length <= 140 &&
        repeatedIn(anyOcc, line, index)
      ) {
        return true;
      }
      return (
        line.yFrac < 0.2 &&
        line.text.length <= 110 &&
        /limit\s+(?:czasu|pamieci)|kod\s+zadania|olimpiad|konkurs|runda\b|dzien\b|etap\b|zawody|probny/.test(normalized)
      );
    }

    pages.forEach((page, index) => {
      const crop = { top: 0, bottom: 1 };
      if (index > 0) {
        const headerLines = page.lines.filter(
          (line) => line.yFrac < 0.35 && looksLikeRunningHeader(line, index)
        );
        if (headerLines.length) {
          const headerSet = new Set(headerLines);
          const headerBottom = Math.max(...headerLines.map((line) => line.bottom));
          let nextTop = Infinity;
          for (const line of page.lines) {
            if (headerSet.has(line)) continue;
            if (line.top > headerBottom + 1) nextTop = Math.min(nextTop, line.top);
          }
          let boundary;
          if (Number.isFinite(nextTop)) {
            boundary = Math.max(headerBottom + 1, nextTop - 3);
          } else {
            boundary = headerBottom + 2;
          }
          if (boundary > 6 && boundary / page.height < 0.42) {
            crop.top = boundary / page.height;
          }
        }
      }

      const footerLines = page.lines.filter((line, lineIndex) => {
        if (line.yFrac < 0.78 || !line.text.trim()) return false;
        const fkey = footerKey(line.text);
        const occurrences = fkey ? footerOcc.get(fkey) : null;
        if (
          occurrences &&
          occurrences.some(
            (occurrence) => occurrence.index !== index && Math.abs(occurrence.yFrac - line.yFrac) < 0.04
          )
        ) {
          return true;
        }
        const value = normalizeForMatch(line.text).replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
        if (
          /olimpiada informatyczna|oi\.edu\.pl|ministerstw\w* edukacji|organizacja i przeprowadzenie olimpiad|szkolnych 20\d\d\/20\d\d/.test(
            value
          ) ||
          /\b\d+\s*\/\s*\d+\b/.test(value)
        ) {
          return true;
        }
        if (!isPageNumberLine(line.text)) return false;
        const normalized = normalizeForMatch(line.text);
        const explicit = /strona|str\.|\d\s*(?:z|\/)\s*\d/.test(normalized);
        if (explicit) return true;
        const prev = page.lines[lineIndex - 1];
        return !prev || line.top - prev.bottom > 24;
      });
      if (footerLines.length) {
        const footerTop = Math.min(...footerLines.map((line) => line.top));
        const boundary = Math.max(footerTop - 1, page.height * 0.6);
        if (boundary < page.height - 2) crop.bottom = Math.min(crop.bottom, boundary / page.height);
      }

      if (crop.top > 0.005 || crop.bottom < 0.995) crops.set(index + 1, crop);
    });
    return crops;
  }

  function trimPdfCanvasWhitespace(canvas, dpr) {
    const analysisWidth = Math.max(1, Math.min(240, canvas.width));
    const analysisHeight = Math.max(1, Math.round(canvas.height * (analysisWidth / canvas.width)));
    const small = document.createElement('canvas');
    small.width = analysisWidth;
    small.height = analysisHeight;
    const sctx = small.getContext('2d', { alpha: false });
    if (!sctx) return canvas;
    try {
      sctx.drawImage(canvas, 0, 0, analysisWidth, analysisHeight);
      const data = sctx.getImageData(0, 0, analysisWidth, analysisHeight).data;
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      const corners = [
        [0, 0],
        [analysisWidth - 1, 0],
        [0, analysisHeight - 1],
        [analysisWidth - 1, analysisHeight - 1],
      ];
      for (const [cx, cy] of corners) {
        const idx = (cy * analysisWidth + cx) * 4;
        bgR += data[idx];
        bgG += data[idx + 1];
        bgB += data[idx + 2];
      }
      bgR /= 4;
      bgG /= 4;
      bgB /= 4;
      const pixelHasInk = (x, y) => {
        const idx = (y * analysisWidth + x) * 4;
        return (
          Math.abs(data[idx] - bgR) > 10 ||
          Math.abs(data[idx + 1] - bgG) > 10 ||
          Math.abs(data[idx + 2] - bgB) > 10
        );
      };
      const rowHasInk = new Uint8Array(analysisHeight);
      for (let y = 0; y < analysisHeight; y++) {
        const offset = y * analysisWidth * 4;
        for (let x = 0; x < analysisWidth; x++) {
          const idx = offset + x * 4;
          if (
            Math.abs(data[idx] - bgR) > 10 ||
            Math.abs(data[idx + 1] - bgG) > 10 ||
            Math.abs(data[idx + 2] - bgB) > 10
          ) {
            rowHasInk[y] = 1;
            break;
          }
        }
      }
      const maxRuleHeight = Math.max(2, Math.round(analysisHeight * 0.007));
      const isRuleBand = (start, end, minSpan = 0.85) => {
        if (end - start + 1 > maxRuleHeight) return false;
        const covered = new Uint8Array(analysisWidth);
        for (let y = start; y <= end; y++) {
          for (let x = 0; x < analysisWidth; x++) {
            if (pixelHasInk(x, y)) covered[x] = 1;
          }
        }
        let minX = -1;
        let maxX = -1;
        let count = 0;
        for (let x = 0; x < analysisWidth; x++) {
          if (!covered[x]) continue;
          if (minX < 0) minX = x;
          maxX = x;
          count++;
        }
        if (minX < 0) return false;
        const span = maxX - minX + 1;
        if (span < analysisWidth * minSpan) return false;
        return count / span >= 0.92;
      };
      const headerRuleBands = [];
      for (let y = 0; y < analysisHeight; ) {
        if (!rowHasInk[y]) {
          y++;
          continue;
        }
        let end = y;
        while (end + 1 < analysisHeight && rowHasInk[end + 1]) end++;
        const frac = y / analysisHeight;
        if (frac > 0.03 && frac < 0.22 && isRuleBand(y, end)) headerRuleBands.push([y, end]);
        y = end + 1;
      }
      if (headerRuleBands.length) {
        try {
          const fullCtx = canvas.getContext('2d');
          const corner = fullCtx.getImageData(0, 0, 1, 1).data;
          const fill = 'rgb(' + corner[0] + ',' + corner[1] + ',' + corner[2] + ')';
          const scaleToCanvas = canvas.height / analysisHeight;
          fullCtx.save();
          fullCtx.fillStyle = fill;
          for (const [start, end] of headerRuleBands) {
            const y1 = Math.max(0, Math.floor(start * scaleToCanvas) - 2);
            const y2 = Math.min(canvas.height, Math.ceil((end + 1) * scaleToCanvas) + 2);
            fullCtx.fillRect(0, y1, canvas.width, y2 - y1);
          }
          fullCtx.restore();
        } catch (err) {
          /* ignore rule erase failure */
        }
      }
      const minRuleGap = Math.max(2, Math.round(analysisHeight * 0.02));
      let topRow = 0;
      for (let guard = 0; guard < 4; guard++) {
        while (topRow < analysisHeight && !rowHasInk[topRow]) topRow++;
        if (topRow >= analysisHeight) return canvas;
        let bandEnd = topRow;
        while (bandEnd + 1 < analysisHeight && rowHasInk[bandEnd + 1]) bandEnd++;
        if (!isRuleBand(topRow, bandEnd)) break;
        let nextInk = bandEnd + 1;
        while (nextInk < analysisHeight && !rowHasInk[nextInk]) nextInk++;
        if (nextInk >= analysisHeight || nextInk - bandEnd - 1 < minRuleGap) break;
        topRow = nextInk;
      }
      if (topRow >= analysisHeight) return canvas;
      let bottomRow = analysisHeight - 1;
      for (let guard = 0; guard < 4; guard++) {
        while (bottomRow > topRow && !rowHasInk[bottomRow]) bottomRow--;
        if (bottomRow < topRow) return canvas;
        let bandStart = bottomRow;
        while (bandStart - 1 >= 0 && rowHasInk[bandStart - 1]) bandStart--;
        if (!isRuleBand(bandStart, bottomRow)) break;
        let prevInk = bandStart - 1;
        while (prevInk >= 0 && !rowHasInk[prevInk]) prevInk--;
        if (prevInk < 0 || bandStart - prevInk - 1 < minRuleGap) break;
        bottomRow = prevInk;
      }
      if (topRow === 0 && bottomRow === analysisHeight - 1) return canvas;
      const scaleY = canvas.height / analysisHeight;
      const padding = Math.round(2 * dpr);
      const topPx = Math.max(0, Math.floor(topRow * scaleY) - padding);
      const bottomPx = Math.min(canvas.height, Math.ceil((bottomRow + 1) * scaleY) + padding);
      const newHeight = bottomPx - topPx;
      if (newHeight <= 20 || newHeight >= canvas.height) return canvas;
      const trimmed = document.createElement('canvas');
      trimmed.width = canvas.width;
      trimmed.height = newHeight;
      trimmed.className = 'szkpp-pdf-canvas';
      const tctx = trimmed.getContext('2d', { alpha: false });
      if (!tctx) return canvas;
      tctx.drawImage(canvas, 0, topPx, canvas.width, newHeight, 0, 0, canvas.width, newHeight);
      return trimmed;
    } catch (err) {
      return canvas;
    }
  }

  function createPdfViewer(container, doc, crops) {
    let observer = null;
    let renderTasks = [];
    let mountId = 0;

    function cleanup() {
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      for (const task of renderTasks) {
        try {
          task.cancel();
        } catch (err) {
          /* ignore */
        }
      }
      renderTasks = [];
    }

    async function mount() {
      cleanup();
      const myId = ++mountId;
      const width = Math.max(container.clientWidth || 0, 260);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const total = doc.numPages;
      const entries = [];
      container.replaceChildren();
      for (let pageNumber = 1; pageNumber <= total; pageNumber++) {
        if (myId !== mountId) return;
        const page = await doc.getPage(pageNumber);
        if (myId !== mountId) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const wrapper = document.createElement('div');
        wrapper.className = 'szkpp-pdf-page';
        wrapper.style.aspectRatio = baseViewport.width + ' / ' + baseViewport.height;
        container.appendChild(wrapper);
        entries.push({ page, pageNumber, baseViewport, wrapper, rendered: false, rendering: false });
      }
      if (myId !== mountId) return;

      function renderEntry(entry) {
        if (entry.rendered || entry.rendering) return;
        entry.rendering = true;
        const scale = width / entry.baseViewport.width;
        const viewport = entry.page.getViewport({ scale });
        const useDark = container.classList.contains('szkpp-task-pdf-dark');
        const crop = crops ? crops.get(entry.pageNumber) : null;
        const hasCrop = !!(crop && (crop.top > 0.005 || crop.bottom < 0.995));
        let canvas = document.createElement('canvas');
        canvas.className = 'szkpp-pdf-canvas';
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        if (useDark || hasCrop) canvas.style.visibility = 'hidden';
        entry.wrapper.replaceChildren(canvas);
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) {
          entry.rendering = false;
          return;
        }
        let task;
        try {
          task = entry.page.render({
            canvasContext: context,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
          });
        } catch (err) {
          entry.rendering = false;
          return;
        }
        renderTasks.push(task);
        task.promise
          .then(async () => {
            if (myId !== mountId) return;
            try {
              if (useDark) {
                try {
                  const transformed = await darkenPdfCanvas(canvas, entry.page, viewport, dpr);
                  if (!transformed) entry.wrapper.classList.add('is-dark-source');
                } catch (err) {
                  /* keep the original page if processing fails */
                }
                if (myId !== mountId) return;
              }
              if (hasCrop) {
                try {
                  const topPx = Math.max(0, Math.round(crop.top * canvas.height));
                  const bottomPx = Math.min(canvas.height, Math.round(crop.bottom * canvas.height));
                  const newHeight = bottomPx - topPx;
                  if (newHeight > 20 && newHeight < canvas.height) {
                    const cropped = document.createElement('canvas');
                    cropped.width = canvas.width;
                    cropped.height = newHeight;
                    cropped.className = 'szkpp-pdf-canvas';
                    const croppedCtx = cropped.getContext('2d', { alpha: false });
                    if (croppedCtx) {
                      croppedCtx.drawImage(canvas, 0, topPx, canvas.width, newHeight, 0, 0, canvas.width, newHeight);
                      canvas = cropped;
                    }
                  }
                } catch (err) {
                  console.warn('[szkopul++] PDF crop failed', err);
                }
              }
              if (container.classList.contains('szkpp-task-pdf-continuous')) {
                const trimmed = trimPdfCanvasWhitespace(canvas, dpr);
                if (trimmed !== canvas) {
                  const cropped = canvas;
                  canvas = trimmed;
                  if (!entry.wrapper.contains(cropped)) entry.wrapper.replaceChildren(canvas);
                }
              }
              const scroller = container.closest('.szkpp-task-main');
              const scrollerRect = scroller ? scroller.getBoundingClientRect() : null;
              const beforeRect = entry.wrapper.getBoundingClientRect();
              if (canvas !== entry.wrapper.firstElementChild) entry.wrapper.replaceChildren(canvas);
              entry.wrapper.style.aspectRatio = canvas.width + ' / ' + canvas.height;
              if (scroller && scrollerRect && beforeRect.bottom <= scrollerRect.top + 1) {
                const afterHeight = entry.wrapper.getBoundingClientRect().height;
                const delta = afterHeight - beforeRect.height;
                if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
              }
            } finally {
              if (myId === mountId) {
                canvas.style.visibility = '';
                entry.rendered = true;
                entry.rendering = false;
              }
            }
          })
          .catch((err) => {
            if (myId !== mountId) return;
            entry.rendering = false;
            if (err && err.name !== 'RenderingCancelledException') {
              canvas.style.visibility = '';
              entry.rendered = true;
              console.warn('[szkopul++] PDF page render failed', err);
            }
          });
      }

      const continuous = container.classList.contains('szkpp-task-pdf-continuous');
      if (continuous && total <= 12) {
        entries.forEach((entry) => renderEntry(entry));
      } else {
        if (typeof IntersectionObserver === 'function') {
          observer = new IntersectionObserver(
            (items) => {
              for (const item of items) {
                if (!item.isIntersecting) continue;
                const entry = entries.find((candidate) => candidate.wrapper === item.target);
                if (entry) renderEntry(entry);
              }
            },
            { rootMargin: '600px 0px' }
          );
          entries.forEach((entry) => observer.observe(entry.wrapper));
        } else {
          entries.forEach((entry) => renderEntry(entry));
        }
        if (entries[0]) renderEntry(entries[0]);
      }
    }

    const viewer = { container, doc, mount, cleanup };
    pdfViewers.add(viewer);
    return viewer;
  }

  window.addEventListener('resize', () => {
    if (pdfResizeTimer) window.clearTimeout(pdfResizeTimer);
    pdfResizeTimer = window.setTimeout(() => {
      for (const viewer of Array.from(pdfViewers)) {
        if (!viewer.container.isConnected) {
          viewer.cleanup();
          pdfViewers.delete(viewer);
          continue;
        }
        viewer.mount().catch(() => {});
      }
    }, 180);
  });

  function renderPdfStatement(container, buffer, panel, rawUrl, retry, useNativePdf, darkPdf, trimPdf) {
    cleanupPdfViewersIn(container);
    panel.setTestsLoading();
    if (useNativePdf) {
      container.classList.remove('szkpp-task-pdf-dark', 'szkpp-task-pdf-continuous');
      container.classList.add('szkpp-task-pdf-view', 'szkpp-task-pdf-native');
      const frame = document.createElement('iframe');
      frame.className = 'szkpp-task-native-pdf';
      frame.src = rawUrl;
      frame.title = 'Treść zadania (PDF)';
      container.replaceChildren(frame);
      return loadPdfDocument(buffer)
        .then(({ loadingTask, doc }) =>
          extractPdfTestsFromDocument(doc)
            .then((tests) => {
              panel.setTests(tests);
            })
            .catch((err) => {
              console.warn('[szkopul++] PDF sample extraction failed', err);
              panel.setTestsError('Nie udało się odczytać przykładów z PDF-a.', retry);
            })
            .finally(() => {
              loadingTask.destroy().catch(() => {});
            })
        )
        .catch((err) => {
          console.warn('[szkopul++] PDF sample extraction failed', err);
          panel.setTestsError('Nie udało się odczytać przykładów z PDF-a.', retry);
        });
    }
    container.classList.remove('szkpp-task-pdf-native');
    container.classList.toggle('szkpp-task-pdf-dark', !!darkPdf);
    container.classList.toggle('szkpp-task-pdf-continuous', !!trimPdf);
    return loadPdfDocument(buffer)
      .then(async ({ doc }) => {
        let crops = null;
        if (trimPdf) {
          try {
            crops = await detectPdfPageCrops(doc);
          } catch (err) {
            console.warn('[szkopul++] PDF crop detection failed', err);
          }
        }
        const viewer = createPdfViewer(container, doc, crops);
        return viewer
          .mount()
          .catch((err) => {
            console.warn('[szkopul++] PDF viewer failed', err);
            showPdfFallback(container, rawUrl);
          })
          .then(() => extractPdfTestsFromDocument(doc))
          .then((tests) => panel.setTests(tests))
          .catch((err) => {
            console.warn('[szkopul++] PDF sample extraction failed', err);
            panel.setTestsError('Nie udało się odczytać przykładów z PDF-a.', retry);
          });
      })
      .catch((err) => {
        console.warn('[szkopul++] PDF load failed', err);
        showPdfFallback(container, rawUrl);
        panel.setTestsError('Nie udało się wyświetlić PDF-a.', retry);
      });
  }

  function extractTestsFromHtml(root) {
    const tests = [];
    const seen = new Set();
    let inExamples = false;
    let exampleHasCue = false;
    let pendingInput = null;
    let pendingInputCue = false;
    let pendingName = '';
    let currentName = '';
    let buffer = '';
    let label = '';

    function resetLabel() {
      buffer = '';
      label = '';
    }

    function endRegion() {
      inExamples = false;
      exampleHasCue = false;
      pendingInput = null;
      pendingInputCue = false;
      pendingName = '';
      currentName = '';
      resetLabel();
    }

    function addTest(input, output, name, allowEmptyInput) {
      const inp = String(input == null ? '' : input).replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
      const out = String(output == null ? '' : output).replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
      if (!out.trim()) return;
      if (!inp.trim() && !allowEmptyInput) return;
      const key = inp + '\u0000' + out;
      if (seen.has(key)) return;
      seen.add(key);
      tests.push({ name: name || '', input: inp, output: out });
    }

    function noteCue(role, text) {
      exampleHasCue = true;
      if (role === 'input') {
        if (!pendingInputCue) {
          pendingInput = null;
          pendingName = currentName || extractExampleName(text) || '';
        }
        pendingInputCue = true;
      } else if (role === 'output') {
        if (pendingInputCue && pendingInput === null) pendingInput = '';
      }
      label = text;
      buffer = '';
    }

    function handleCueText(text, isHeading) {
      const value = clean(text);
      if (!value) return false;
      if (isExampleHeading(value)) {
        if (!isHeading && value.length > 45) return false;
        inExamples = true;
        exampleHasCue = false;
        pendingInput = null;
        pendingInputCue = false;
        pendingName = '';
        currentName = extractExampleName(value);
        resetLabel();
        return true;
      }
      const role = classifyHeadingRole(value);
      if (isStopHeading(value) && !role) {
        endRegion();
        return true;
      }
      if (
        role &&
        (inExamples ||
          (role === 'input' && isSpecificInputCue(value)) ||
          (role === 'output' && isSpecificOutputCue(value)))
      ) {
        if (isHeading) {
          noteCue(role, value);
        } else {
          noteCue(role, value);
        }
        return true;
      }
      if (isHeading && inExamples) {
        endRegion();
        return true;
      }
      return false;
    }

    function handlePre(pre) {
      const raw = String(pre.textContent || '')
        .replace(/\r\n?/g, '\n')
        .replace(/^\n+|\n+$/g, '');
      const labelText = clean(label || buffer);
      const role = classifyHeadingRole(labelText);
      if (!raw.trim()) {
        resetLabel();
        return;
      }
      if (role === 'input') {
        pendingInput = raw;
        pendingInputCue = false;
        pendingName = currentName || pendingName || extractExampleName(labelText) || '';
      } else if (role === 'output') {
        if (pendingInput !== null) addTest(pendingInput, raw, pendingName || currentName, pendingInput === '');
        pendingInput = null;
        pendingInputCue = false;
        pendingName = '';
      } else if (!exampleHasCue && inExamples) {
        if (pendingInput === null) {
          pendingInput = raw;
          pendingName = currentName;
        } else {
          addTest(pendingInput, raw, pendingName || currentName, false);
          pendingInput = null;
          pendingName = '';
        }
      }
      resetLabel();
    }

    function handleHeading(el) {
      const text = clean(el.textContent);
      if (!text) {
        resetLabel();
        return;
      }
      handleCueText(text, true);
    }

    function handleTable(table) {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (!rows.length) return;
      const headerCells = Array.from(rows[0].children);
      let inputIndex = -1;
      let outputIndex = -1;
      headerCells.forEach((cell, index) => {
        const text = clean(cell.textContent);
        const role = classifyHeadingRole(text);
        if (role === 'input' && inputIndex < 0) inputIndex = index;
        if (role === 'output' && outputIndex < 0) outputIndex = index;
      });
      if (inputIndex < 0 || outputIndex < 0) return;
      for (const row of rows.slice(1)) {
        const cells = Array.from(row.children);
        if (!cells[inputIndex] || !cells[outputIndex]) continue;
        const readCell = (cell) => {
          const pre = cell.querySelector('pre');
          return pre ? pre.textContent : cell.textContent;
        };
        addTest(readCell(cells[inputIndex]), readCell(cells[outputIndex]), '', false);
      }
    }

    function walk(node) {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          buffer += child.nodeValue;
          if (buffer.length > 700) buffer = buffer.slice(-450);
          continue;
        }
        if (child.nodeType !== 1) continue;
        const el = child;
        const tag = el.tagName.toLowerCase();
        if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'svg') continue;
        if (tag === 'pre') {
          handlePre(el);
          continue;
        }
        if (/^h[1-6]$/.test(tag)) {
          handleHeading(el);
          continue;
        }
        if (tag === 'table') {
          handleTable(el);
          resetLabel();
          continue;
        }
        if (!el.querySelector('pre, table, h1, h2, h3, h4, h5, h6')) {
          const elementText = clean(el.textContent);
          if (elementText && elementText.length <= 260 && handleCueText(elementText, false)) continue;
        }
        walk(el);
      }
    }

    if (root) walk(root);
    return tests;
  }

  /* =====================================================================
     Panel UI
     ===================================================================== */

  function copyToClipboard(text) {
    const write = async () => {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
      return false;
    };
    return write()
      .catch(() => false)
      .then((ok) => {
        if (ok) return true;
        try {
          const area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', '');
          area.style.position = 'fixed';
          area.style.top = '0';
          area.style.left = '-9999px';
          document.body.appendChild(area);
          area.select();
          const copied = document.execCommand('copy');
          area.remove();
          return copied;
        } catch (err) {
          return false;
        }
      });
  }

  function bindCopyButton(button, getText) {
    let timer = 0;
    const baseLabel = button.textContent;
    button.addEventListener('click', async () => {
      const ok = await copyToClipboard(getText());
      button.textContent = ok ? 'Skopiowano' : 'Błąd';
      button.classList.toggle('is-copied', ok);
      button.classList.toggle('is-error', !ok);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = baseLabel;
        button.classList.remove('is-copied', 'is-error');
      }, 1400);
    });
  }

  function bindIconCopyButton(button, getText) {
    let timer = 0;
    const baseTitle = button.title;
    const animateSwap = () => {
      button.classList.remove('is-swapping');
      void button.offsetWidth;
      button.classList.add('is-swapping');
    };
    button.addEventListener('click', async () => {
      const ok = await copyToClipboard(getText());
      button.innerHTML = ok ? CHECK_ICON : COPY_ICON;
      button.title = ok ? 'Skopiowano' : 'Nie udało się skopiować';
      button.classList.toggle('is-copied', ok);
      button.classList.toggle('is-error', !ok);
      animateSwap();
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!button.isConnected) return;
        button.innerHTML = COPY_ICON;
        button.title = baseTitle;
        button.classList.remove('is-copied', 'is-error');
        animateSwap();
      }, 1400);
    });
  }

  function isLoggedIn() {
    const el = document.querySelector('.oioioi-navbar__user .username');
    const text = clean(el ? el.textContent : '');
    if (!text) return false;
    return !/^(zaloguj się|log in)$/i.test(text);
  }

  function loginUrl() {
    return ORIGIN + '/login/';
  }

  function makeLink(href, text, options) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = text;
    link.className = 'szkpp-task-link';
    if (options && options.target) {
      link.target = options.target;
      link.rel = 'noopener';
    }
    return link;
  }

  const DOWNLOAD_ICON =
    '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';

  function configurePdfDownload(button, url, filename) {
    if (!button) return;
    if (!url) {
      button.hidden = true;
      return;
    }
    button.hidden = false;
    button.dataset.pdfUrl = url;
    button.dataset.pdfName = filename || 'zadanie.pdf';
  }

  function makePdfDownloadButton(url, filename) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'szkpp-task-action szkpp-task-download-pdf';
    button.title = 'Pobierz PDF';
    button.setAttribute('aria-label', 'Pobierz PDF');
    button.innerHTML = DOWNLOAD_ICON;
    button.addEventListener('click', async () => {
      const target = button.dataset.pdfUrl;
      if (!target) return;
      button.disabled = true;
      try {
        const buffer = await fetchPdfBuffer(target);
        const blob = new Blob([buffer], { type: 'application/pdf' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = button.dataset.pdfName || 'zadanie.pdf';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
      } catch (err) {
        console.warn('[szkopul++] PDF download failed', err);
      } finally {
        button.disabled = false;
      }
    });
    configurePdfDownload(button, url, filename);
    return button;
  }

  function makeBackLink(href, label) {
    const link = document.createElement('a');
    link.href = href;
    link.className = 'szkpp-task-link szkpp-task-back';
    link.title = label;
    link.setAttribute('aria-label', label);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute(
      'd',
      'M7.78 3.22a.75.75 0 0 1 0 1.06L4.81 7.25h8.44a.75.75 0 0 1 0 1.5H4.81l2.97 2.97a.75.75 0 1 1-1.06 1.06L2.47 8.53a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0z'
    );
    svg.appendChild(path);
    link.appendChild(svg);
    return link;
  }

  function createTaskPanel(ctx, initialSettings) {
    const panel = document.createElement('aside');
    panel.className = 'szkpp-task-panel';
    panel.setAttribute('aria-label', 'Panel zadania');
    panel.innerHTML = `
      <div class="szkpp-task-panel-tabs" role="tablist" aria-label="Funkcje zadania">
        <button type="button" class="szkpp-task-tab is-active" role="tab" aria-selected="true" data-tab="tests">Przykłady</button>
        <button type="button" class="szkpp-task-tab" role="tab" aria-selected="false" data-tab="submit">Wyślij</button>
        <button type="button" class="szkpp-task-tab" role="tab" aria-selected="false" data-tab="submissions">Zgłoszenia</button>
      </div>
      <div class="szkpp-task-panel-body">
        <section class="szkpp-task-pane" data-pane="tests" role="tabpanel"></section>
        <section class="szkpp-task-pane" data-pane="submit" role="tabpanel" hidden></section>
        <section class="szkpp-task-pane" data-pane="submissions" role="tabpanel" hidden></section>
      </div>`;
    const tabs = Array.from(panel.querySelectorAll('.szkpp-task-tab'));
    const panes = Array.from(panel.querySelectorAll('.szkpp-task-pane'));
    const testsPane = panel.querySelector('[data-pane="tests"]');
    const submitPane = panel.querySelector('[data-pane="submit"]');
    const submissionsPane = panel.querySelector('[data-pane="submissions"]');
    let submitSection = null;
    let submissionsSection = null;
    let currentTab = 'tests';

    function showTab(name) {
      currentTab = name;
      for (const tab of tabs) {
        const active = tab.dataset.tab === name;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      for (const pane of panes) {
        pane.hidden = pane.dataset.pane !== name;
      }
      if (name === 'submit' && submitSection) submitSection.ensureLoaded();
      if (submissionsSection) submissionsSection.setActive(name === 'submissions');
    }

    for (const tab of tabs) {
      tab.addEventListener('click', () => showTab(tab.dataset.tab));
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const index = tabs.indexOf(tab);
        const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        showTab(next.dataset.tab);
      });
    }

    function renderTestsMessage(text) {
      const p = document.createElement('p');
      p.className = 'szkpp-task-muted';
      p.textContent = text;
      testsPane.replaceChildren(p);
    }

    function setTestsLoading() {
      renderTestsMessage('Szukam przykładów…');
    }

    function setTestsError(message, onRetry) {
      testsPane.replaceChildren();
      const p = document.createElement('p');
      p.className = 'szkpp-task-muted';
      p.textContent = message;
      testsPane.appendChild(p);
      if (typeof onRetry === 'function') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'szkpp-copy-btn';
        button.textContent = 'Spróbuj ponownie';
        button.addEventListener('click', onRetry);
        testsPane.appendChild(button);
      }
    }

    function setTests(tests) {
      if (!tests || !tests.length) {
        setTestsError('Nie znaleziono przykładów w treści zadania.');
        return;
      }
      testsPane.replaceChildren();
      tests.forEach((example, index) => {
        const block = document.createElement('div');
        block.className = 'szkpp-test';

        const head = document.createElement('div');
        head.className = 'szkpp-test-head';
        const title = document.createElement('span');
        title.className = 'szkpp-test-title';
        let titleText = 'Przykład ' + (index + 1);
        if (example.name && normalizeForMatch(example.name) !== normalizeForMatch(titleText)) {
          titleText += ' (' + example.name + ')';
        }
        title.textContent = titleText;
        head.appendChild(title);
        block.appendChild(head);

        const addPart = (labelText, value) => {
          const part = document.createElement('div');
          part.className = 'szkpp-test-block';
          const labelRow = document.createElement('div');
          labelRow.className = 'szkpp-test-label';
          const label = document.createElement('span');
          label.textContent = labelText;
          labelRow.appendChild(label);
          const codeBlock = document.createElement('div');
          codeBlock.className = 'szkpp-test-code';
          const pre = document.createElement('pre');
          pre.className = 'szkpp-test-pre';
          if (value) {
            pre.textContent = value;
          } else {
            pre.textContent = '(puste)';
            pre.classList.add('is-empty');
          }
          codeBlock.appendChild(pre);
          if (value) {
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'szkpp-test-copy';
            copy.title = 'Kopiuj';
            copy.setAttribute('aria-label', 'Kopiuj ' + labelText.toLowerCase());
            copy.innerHTML = COPY_ICON;
            bindIconCopyButton(copy, () => value);
            codeBlock.appendChild(copy);
          }
          part.appendChild(labelRow);
          part.appendChild(codeBlock);
          block.appendChild(part);
        };
        addPart('Wejście', example.input);
        addPart('Wyjście', example.output);
        testsPane.appendChild(block);
      });
    }

    setTestsLoading();

    submissionsSection = createSubmissionsSection(ctx, submissionsPane);
    submitSection = createSubmitSection(ctx, submitPane, {
      onSubmitted: () => {
        showTab('submissions');
        submissionsSection.reload();
      },
    });
    submitSection.ensureLoaded();

    function showSubmitTab() {
      showTab('submit');
    }

    return {
      el: panel,
      setTests,
      setTestsError,
      setTestsLoading,
      showSubmitTab,
    };
  }

  function findSubmitForm(doc) {
    for (const form of doc.querySelectorAll('form')) {
      const file = form.querySelector('input[type="file"][name], input[type="file"]');
      const code = form.querySelector('textarea[name="code"], textarea');
      if (file || code) return form;
    }
    return null;
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function submitFormConfig(doc, submitUrl, ctx) {
    const form = findSubmitForm(doc);
    if (!form) return null;
    const baseFields = [];
    for (const input of form.querySelectorAll('input[type="hidden"][name]')) {
      if (input.name === 'problem_instance_id') continue;
      if (input.value !== '') baseFields.push([input.name, input.value]);
    }
    let problemInstanceName = '';
    let problemInstanceValue = '';
    const piSelect = form.querySelector('select[name="problem_instance_id"]');
    if (piSelect) {
      const piOptions = Array.from(piSelect.options).filter((opt) => opt.value !== '');
      let option = piOptions.length === 1 ? piOptions[0] : null;
      if (!option && piOptions.length > 1) {
        const code = ctx && ctx.code ? normalizeForMatch(ctx.code) : '';
        const title = ctx && ctx.title ? normalizeForMatch(ctx.title) : '';
        option = piOptions.find((opt) => {
          const label = normalizeForMatch(opt.textContent);
          if (code && new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(code) + '(?:$|[^a-z0-9])').test(label)) return true;
          return !!(title && title.length > 2 && label.includes(title));
        });
        if (!option) return null;
      }
      if (option) {
        problemInstanceName = piSelect.name;
        problemInstanceValue = option.value;
      }
    } else {
      const piHidden = form.querySelector('input[name="problem_instance_id"]');
      if (piHidden) {
        problemInstanceName = piHidden.name;
        problemInstanceValue = piHidden.value;
      }
    }
    const langSelects = Array.from(form.querySelectorAll('select[name^="prog_lang_"]'));
    const langSelect =
      langSelects.find((select) => select.name === 'prog_lang_' + problemInstanceValue) || langSelects[0] || null;
    const langOptions = [];
    let langField = '';
    if (langSelect) {
      langField = langSelect.name;
      for (const option of langSelect.options) {
        if (option.value !== '') langOptions.push({ value: option.value, label: clean(option.textContent) || option.value });
      }
    }
    const fileInput = form.querySelector('input[type="file"]');
    const codeInput = form.querySelector('textarea');
    let action = form.getAttribute('action') || '';
    try {
      action = new URL(action || submitUrl, submitUrl).href;
    } catch (err) {
      action = submitUrl;
    }
    return {
      action,
      baseFields,
      problemInstanceName,
      problemInstanceValue,
      langField,
      langOptions,
      fileField: (fileInput && fileInput.name) || 'file',
      codeField: (codeInput && codeInput.name) || 'code',
      hasFile: !!fileInput,
      hasCode: !!codeInput,
    };
  }

  function collectServerErrors(doc) {
    const errors = [];
    const push = (text) => {
      const value = clean(text);
      if (value && !errors.includes(value)) errors.push(value);
    };
    for (const el of doc.querySelectorAll('ul.errorlist li, .errorlist li, .invalid-feedback, .alert-danger, .error-message')) {
      if (el.classList.contains('d-none')) continue;
      if (el.closest('.d-none')) continue;
      push(el.textContent);
    }
    return errors.slice(0, 4);
  }

  const SUBMISSION_TERMINAL = /^(?:OK(?:\d+)?|INI_(?:OK|ERR)|WA|RE|RV|CE|MLE|TLE|OLE|SE|IGN)$/;

  function submissionTone(token, status) {
    if (/^OK(?:\d+)?$/.test(token) || /^INI_OK$/.test(token)) return 'ok';
    if (/^(?:WA|RE|RV|INI_ERR)$/.test(token)) return 'error';
    if (/^(?:CE|MLE|TLE|OLE)$/.test(token)) return 'warn';
    if (/^SE$/.test(token)) return 'info';
    if (/^IGN$/.test(token)) return 'neutral';
    const norm = normalizeForMatch(status);
    if (/sprawdzanie:\s*ok\b|zaakcept/.test(norm)) return 'ok';
    if (/blad|odrzu|wygas|zla odpowiedz|runtime/.test(norm)) return 'error';
    if (/limit|kompil|przekrocz/.test(norm)) return 'warn';
    return 'neutral';
  }

  function isMaxScoreSubmission(item) {
    if (!item || item.resultPending) return false;
    const token = item.token || '';
    if (/^OK(?:0|25|50|75)$/.test(token)) return false;
    return /^OK(?:100)?$/.test(token) || token === 'INI_OK';
  }

  function scoreBadgeVariant(item) {
    const raw = String(item.score || '').trim();
    if (!raw) return 'secondary';
    const numeric = Number(raw.replace(',', '.'));
    if (!Number.isFinite(numeric)) return 'secondary';
    if (numeric <= 0) return 'danger';
    const token = item.token || '';
    if (/^OK(?:0|25|50|75)$/.test(token)) return 'warning';
    if (/^(?:WA|RE|RV|INI_ERR|CE|MLE|TLE|OLE|SE|IGN)$/.test(token)) return 'warning';
    return 'success';
  }

  function parseServerDate(value) {
    if (!value) return NaN;
    const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!match) return NaN;
    const date = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6] || 0)
    );
    return date.getTime();
  }

  function formatElapsed(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (hours > 0) return hours + ':' + pad(minutes) + ':' + pad(seconds);
    return minutes + ':' + pad(seconds);
  }

  function parseTaskSubmissions(doc, ctx) {
    const rows = Array.from(doc.querySelectorAll('table.submission tbody tr'));
    let items = [];
    for (const row of rows) {
      const statusCell = row.querySelector('[id$="-status"]');
      if (!statusCell) continue;
      const linkCell = row.querySelector('[id$="-link"]');
      const link = (linkCell && linkCell.querySelector('a[href]')) || row.querySelector('[id$="-details-link"] a[href]');
      let href = '';
      if (link) {
        try {
          href = new URL(link.getAttribute('href'), ORIGIN).href;
        } catch (err) {
          href = '';
        }
      }
      const margin = row.querySelector('[id$="-margin"]');
      const cls = (margin ? margin.className : '') + ' ' + statusCell.className;
      const tokenMatch = cls.match(/submission--([A-Za-z0-9_?]+)/);
      const token = tokenMatch ? tokenMatch[1] : '';
      const status = clean(statusCell.textContent);
      const normStatus = normalizeForMatch(status);
      let pending = token ? !SUBMISSION_TERMINAL.test(token) : false;
      if (/^\?$/.test(status.trim()) || /oczekuj|w kolejce|przetwarz|w trakcie|sprawdzane/.test(normStatus)) {
        if (!/sprawdzanie:\s*(ok|blad)/.test(normStatus)) pending = true;
      }
      const scoreCell = row.querySelector('[id$="-score"]');
      const score = clean(scoreCell ? scoreCell.textContent : '');
      const resultPending = pending || token === 'INI_OK' || (token === 'INI_ERR' && !/\d/.test(score));
      const problemCell = row.querySelector('[id$="-problem-instance"], td.col-lg-4');
      const idMatch =
        (row.id && row.id.match(/^report(\d+)row$/)) ||
        (linkCell && linkCell.id && linkCell.id.match(/^submission(\d+)-link$/));
      items.push({
        id: idMatch ? idMatch[1] : href || String(items.length),
        status,
        token,
        tone: pending ? 'neutral' : submissionTone(token, status),
        pending,
        resultPending,
        date: clean(linkCell ? linkCell.textContent : ''),
        href,
        score,
        problem: clean(problemCell ? problemCell.textContent : ''),
      });
    }
    if (ctx.type === 'contest' && ctx.code) {
      const code = normalizeForMatch(ctx.code);
      const title = normalizeForMatch(ctx.title || '');
      items = items.filter((item) => {
        const text = normalizeForMatch(item.problem);
        if (!text) return true;
        if (code && (text.includes('(' + code + ')') || new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(code) + '(?:$|[^a-z0-9])').test(text))) {
          return true;
        }
        if (title && title.length > 3 && text.includes(title.slice(0, 30))) return true;
        return false;
      });
    }
    return items;
  }

  function createSubmissionsSection(ctx, container) {
    container.innerHTML = '<div class="szkpp-subs"></div>';
    const listEl = container.querySelector('.szkpp-subs');
    let loaded = false;
    let loading = false;
    let requestId = 0;
    let loadPromise = null;
    let active = false;
    let pollTimer = 0;
    let tickTimer = 0;
    let lastSignature = '';
    let submissionsRenderedOnce = false;
    const pendingTimers = new Map();
    const seenAt = new Map();
    const lastMaxScore = new Map();

    function renderMessage(text, onRetry) {
      listEl.replaceChildren();
      lastSignature = '';
      pendingTimers.clear();
      const p = document.createElement('p');
      p.className = 'szkpp-task-muted';
      p.textContent = text;
      listEl.appendChild(p);
      if (typeof onRetry === 'function') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'szkpp-copy-btn';
        button.textContent = 'Spróbuj ponownie';
        button.addEventListener('click', onRetry);
        listEl.appendChild(button);
      }
    }

    function itemStartedAt(item) {
      let started = parseServerDate(item.date);
      if (!Number.isFinite(started)) started = seenAt.get(item.id);
      if (!Number.isFinite(started)) started = Date.now();
      if (!seenAt.has(item.id)) seenAt.set(item.id, started);
      return started;
    }

    function updateTimers() {
      const now = Date.now();
      for (const entry of pendingTimers.values()) {
        if (!entry.el.isConnected) continue;
        entry.el.textContent = formatElapsed(now - entry.startedAt);
      }
    }

    function renderItems(items) {
      pendingTimers.clear();
      if (!items.length) {
        renderMessage('Brak zgłoszeń do tego zadania.');
        return;
      }
      const animateIds = new Set();
      for (const item of items) {
        const atMax = isMaxScoreSubmission(item);
        if (submissionsRenderedOnce && atMax && !lastMaxScore.get(item.id)) {
          animateIds.add(item.id);
        }
        lastMaxScore.set(item.id, atMax);
      }
      submissionsRenderedOnce = true;
      listEl.replaceChildren();
      const variants = { ok: 'success', error: 'danger', warn: 'warning', info: 'info', neutral: 'secondary' };
      const makeSpinner = () => {
        const spinner = document.createElement('span');
        spinner.className = 'szkpp-spinner';
        spinner.setAttribute('role', 'status');
        spinner.setAttribute('aria-hidden', 'true');
        return spinner;
      };
      items.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = (index === 0 ? 'pb-2' : 'py-2') + (index < items.length - 1 ? ' border-bottom' : '');

        const when = document.createElement('div');
        when.className = 'd-flex align-items-center justify-content-between gap-2 mb-1';
        const date = document.createElement('span');
        date.className = 'small text-body-secondary';
        date.textContent = item.date;
        when.appendChild(date);
        if (item.resultPending) {
          const startedAt = itemStartedAt(item);
          const timer = document.createElement('span');
          timer.className = 'small text-body-secondary szkpp-sub-timer';
          timer.title = 'Czas oceniania';
          timer.textContent = formatElapsed(Date.now() - startedAt);
          pendingTimers.set(item.id, { el: timer, startedAt });
          when.appendChild(timer);
        }
        row.appendChild(when);

        const line = document.createElement('div');
        line.className = 'd-flex align-items-center justify-content-between gap-2 szkpp-subs-line';

        const status = document.createElement('span');
        status.className =
          'badge text-bg-' + (item.pending ? 'secondary' : variants[item.tone] || 'secondary') +
          ' d-inline-flex align-items-center gap-1';
        if (item.pending) {
          status.appendChild(document.createTextNode('Wstępne sprawdzanie:'));
          status.appendChild(makeSpinner());
        } else {
          status.appendChild(document.createTextNode(item.status || '—'));
        }
        line.appendChild(status);

        const badge = document.createElement('span');
        if (item.resultPending) {
          badge.className = 'badge text-bg-secondary d-inline-flex align-items-center szkpp-score-badge';
          badge.appendChild(makeSpinner());
        } else {
          badge.className = 'badge text-bg-' + scoreBadgeVariant(item) + ' szkpp-score-badge';
          badge.textContent = item.score || '—';
          if (animateIds.has(item.id)) {
            badge.classList.add('szkpp-pill-lift');
            const clearLift = () => badge.classList.remove('szkpp-pill-lift');
            badge.addEventListener('animationend', (event) => {
              if (event.animationName === 'szkpp-pill-lift') clearLift();
            });
            window.setTimeout(clearLift, 1500);
          }
        }
        if (item.href) {
          const link = document.createElement('a');
          link.href = item.href;
          link.target = '_blank';
          link.rel = 'noopener';
          link.className = 'text-decoration-none';
          link.title = 'Zobacz zgłoszenie';
          link.appendChild(badge);
          line.appendChild(link);
        } else {
          line.appendChild(badge);
        }
        row.appendChild(line);
        listEl.appendChild(row);
      });
      updateTimers();
    }

    function fetchSubmissions(supersede) {
      if (loading && !supersede) return loadPromise || Promise.resolve();
      if (!isLoggedIn()) {
        loaded = true;
        renderMessage('Zaloguj się, aby zobaczyć zgłoszenia.');
        listEl.appendChild(makeLink(loginUrl(), 'Zaloguj się', { target: '_blank' }));
        return Promise.resolve();
      }
      const myId = ++requestId;
      loading = true;
      if (!loaded) renderMessage('Wczytuję zgłoszenia…');
      loadPromise = fetch(ctx.submissionsUrl, {
        credentials: 'same-origin',
        headers: { Accept: 'text/html' },
      })
        .then(async (response) => {
          if (myId !== requestId) return;
          const html = await response.text();
          if (myId !== requestId) return;
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const finalPath = (() => {
            try {
              return new URL(response.url).pathname;
            } catch (err) {
              return '';
            }
          })();
          if (/\/login\/?$/.test(finalPath) || /zaloguj/i.test(doc.title || '')) {
            loaded = true;
            renderMessage('Zaloguj się, aby zobaczyć zgłoszenia.');
            listEl.appendChild(makeLink(loginUrl(), 'Zaloguj się', { target: '_blank' }));
            return;
          }
          if (!response.ok) throw new Error('http_' + response.status);
          const items = parseTaskSubmissions(doc, ctx);
          loaded = true;
          if (!items.length) {
            if (lastSignature !== '\u0000empty') {
              renderMessage('Brak zgłoszeń do tego zadania.');
              lastSignature = '\u0000empty';
            }
            return;
          }
          const signature = items
            .map((item) =>
              [item.id, item.status, item.token, item.tone, item.pending ? '1' : '0', item.resultPending ? '1' : '0', item.score, item.date, item.href].join('\u0001')
            )
            .join('\u0002');
          if (signature === lastSignature) {
            updateTimers();
            return;
          }
          lastSignature = signature;
          pendingTimers.clear();
          renderItems(items);
          updateTimers();
        })
        .catch((err) => {
          if (myId !== requestId) return;
          if (!loaded) {
            renderMessage('Nie udało się wczytać zgłoszeń.', () => fetchSubmissions(true));
          }
        })
        .finally(() => {
          if (myId === requestId) {
            loading = false;
            loadPromise = null;
          }
        });
      return loadPromise;
    }

    function poll() {
      if (!active || document.hidden) return;
      if (!loading) fetchSubmissions(false);
    }

    function stopTimers() {
      if (pollTimer) {
        window.clearInterval(pollTimer);
        pollTimer = 0;
      }
      if (tickTimer) {
        window.clearInterval(tickTimer);
        tickTimer = 0;
      }
    }

    function startTimers() {
      if (!active) return;
      if (!pollTimer) pollTimer = window.setInterval(poll, 1000);
      if (!tickTimer) tickTimer = window.setInterval(updateTimers, 500);
    }

    return {
      ensureLoaded: () => (loaded ? Promise.resolve() : fetchSubmissions(false)),
      reload: () => fetchSubmissions(true),
      setActive: (value) => {
        active = !!value;
        if (active) {
          if (!loaded) fetchSubmissions(false);
          else if (!loading) fetchSubmissions(false);
          startTimers();
          updateTimers();
        } else {
          stopTimers();
        }
      },
    };
  }

  const CODE_KEYWORDS = new Set(
    (
      'if else elif for while do switch case default break continue return function def class struct enum union ' +
      'typedef const constexpr static public private protected namespace using import from as new delete try catch ' +
      'except finally raise throw yield lambda with pass in is not and or true false True False null nullptr None ' +
      'void int long short float double char bool string auto begin end program procedure var array of record type ' +
      'then repeat until uses interface implementation integer real boolean'
    ).split(' ')
  );

  function escapeCodeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => {
      if (ch === '&') return '&amp;';
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '"') return '&quot;';
      return '&#39;';
    });
  }

  function codeLanguageFamily(label) {
    const value = normalizeForMatch(label || '');
    if (/python/.test(value)) return 'python';
    if (/pascal/.test(value)) return 'pascal';
    return 'c';
  }

  function highlightCodeHtml(code, family) {
    if (!code) return '';
    const patterns = [];
    const add = (cls, src) => patterns.push([cls, src]);
    if (family === 'python') {
      add('comment', '#[^\\n]*');
      add('string', '"""[\\s\\S]*?"""');
      add('string', "'{3}[\\s\\S]*?'{3}");
    } else if (family === 'pascal') {
      add('comment', '//[^\\n]*');
      add('comment', '\\{[\\s\\S]*?\\}');
      add('comment', '\\(\\*[\\s\\S]*?\\*\\)');
    } else {
      add('comment', '//[^\\n]*');
      add('comment', '/\\*[\\s\\S]*?\\*/');
      add('keyword', '#\\s*[a-z]+');
    }
    add('string', '"(?:\\\\.|[^"\\\\])*"');
    add('string', "'(?:\\\\.|[^'\\\\])*'");
    add('number', '\\b\\d+(?:\\.\\d+)?\\b');
    add('keyword', '\\b(?:' + Array.from(CODE_KEYWORDS).sort((a, b) => b.length - a.length).join('|') + ')\\b');
    let re;
    try {
      re = new RegExp(patterns.map(([, src]) => '(' + src + ')').join('|'), 'g');
    } catch (err) {
      return escapeCodeHtml(code);
    }
    let html = '';
    let last = 0;
    let match;
    while ((match = re.exec(code))) {
      if (!match[0]) {
        re.lastIndex++;
        continue;
      }
      html += escapeCodeHtml(code.slice(last, match.index));
      const groupIndex = match.slice(1).findIndex((value) => value !== undefined);
      const cls = patterns[groupIndex] ? patterns[groupIndex][0] : 'plain';
      html += '<span class="szkpp-tok-' + cls + '">' + escapeCodeHtml(match[0]) + '</span>';
      last = re.lastIndex;
    }
    html += escapeCodeHtml(code.slice(last));
    return html;
  }

  function createSubmitSection(ctx, container, options) {
    const onSubmitted = options && typeof options.onSubmitted === 'function' ? options.onSubmitted : null;
    container.innerHTML = `
      <div class="szkpp-submit">
        <div class="szkpp-submit-notice" hidden></div>
        <form class="szkpp-submit-form" novalidate>
          <div class="szkpp-submit-field" data-file-field>
            <label class="szkpp-submit-label">Plik z rozwiązaniem</label>
            <input type="file" class="form-control form-control-sm szkpp-submit-file" accept=".c,.cc,.cpp,.pas,.py,.rs">
          </div>
          <div class="szkpp-submit-sep">lub wklej kod</div>
          <div class="szkpp-submit-field" data-code-field>
            <div class="szkpp-code-editor">
              <pre class="szkpp-code-highlight" aria-hidden="true"><code class="szkpp-code-highlight-code"></code></pre>
              <textarea class="form-control form-control-sm szkpp-submit-code" rows="7" spellcheck="false" wrap="off" placeholder="Kod źródłowy…" aria-label="Kod źródłowy"></textarea>
            </div>
          </div>
          <div class="szkpp-submit-field szkpp-submit-lang" hidden>
            <label class="szkpp-submit-label">Język programowania</label>
            <select class="form-select form-select-sm szkpp-submit-lang-select"></select>
          </div>
          <button type="submit" class="btn btn-primary btn-sm w-100 szkpp-submit-btn">Wyślij</button>
          <div class="szkpp-submit-status" role="status" aria-live="polite"></div>
        </form>
      </div>`;
    const notice = container.querySelector('.szkpp-submit-notice');
    const form = container.querySelector('.szkpp-submit-form');
    const fileField = container.querySelector('[data-file-field]');
    const codeField = container.querySelector('[data-code-field]');
    const fileInput = container.querySelector('.szkpp-submit-file');
    const codeInput = container.querySelector('.szkpp-submit-code');
    const highlightEl = container.querySelector('.szkpp-code-highlight');
    const highlightCodeEl = container.querySelector('.szkpp-code-highlight-code');
    const langWrap = container.querySelector('.szkpp-submit-lang');
    const langSelect = container.querySelector('.szkpp-submit-lang-select');
    const submitBtn = container.querySelector('.szkpp-submit-btn');
    const statusEl = container.querySelector('.szkpp-submit-status');

    let loaded = false;
    let loading = false;
    let config = null;
    let loggedOut = !isLoggedIn();
    let submitting = false;
    let loadPromise = null;
    let draftTimer = 0;
    let lastHighlightedCode = null;
    let lastHighlightedFamily = null;
    const draftKey = 'szkpp.draft:' + ctx.draftKey;
    const langKey = 'szkpp.lang';
    const bracketPairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
    const closingChars = new Set([')', ']', '}', '"', "'"]);

    try {
      const saved = localStorage.getItem(draftKey) || sessionStorage.getItem(draftKey);
      if (saved) {
        codeInput.value = saved;
        if (!localStorage.getItem(draftKey)) localStorage.setItem(draftKey, saved);
      }
    } catch (err) {
      /* storage can be unavailable */
    }

    function flushDraft() {
      if (draftTimer) {
        window.clearTimeout(draftTimer);
        draftTimer = 0;
      }
      try {
        if (codeInput.value && codeInput.value.length <= 500000) localStorage.setItem(draftKey, codeInput.value);
        else if (!codeInput.value) localStorage.removeItem(draftKey);
        sessionStorage.removeItem(draftKey);
      } catch (err) {
        /* ignore */
      }
    }

    function saveDraft() {
      if (draftTimer) window.clearTimeout(draftTimer);
      draftTimer = window.setTimeout(flushDraft, 250);
    }

    function clearDraft() {
      if (draftTimer) {
        window.clearTimeout(draftTimer);
        draftTimer = 0;
      }
      try {
        localStorage.removeItem(draftKey);
        sessionStorage.removeItem(draftKey);
      } catch (err) {
        /* ignore */
      }
    }

    function selectedLangLabel() {
      const option = langSelect.options[langSelect.selectedIndex];
      return option ? option.textContent || '' : '';
    }

    function loadSavedLang() {
      try {
        const raw = localStorage.getItem(langKey);
        if (!raw || !langSelect.options.length) return;
        const saved = JSON.parse(raw);
        if (!saved || typeof saved !== 'object') return;
        let option = Array.from(langSelect.options).find((opt) => opt.value === saved.value && opt.value !== '');
        if (!option && saved.label) {
          option = Array.from(langSelect.options).find(
            (opt) => opt.value !== '' && normalizeForMatch(opt.textContent) === normalizeForMatch(saved.label)
          );
        }
        if (option) langSelect.value = option.value;
      } catch (err) {
        /* ignore */
      }
    }

    function saveLang() {
      if (!langSelect.value) return;
      try {
        localStorage.setItem(
          langKey,
          JSON.stringify({ value: langSelect.value, label: clean(selectedLangLabel()) })
        );
      } catch (err) {
        /* ignore */
      }
    }

    function updateHighlight(force) {
      const code = codeInput.value;
      const family = codeLanguageFamily(selectedLangLabel());
      if (!force && code === lastHighlightedCode && family === lastHighlightedFamily) return;
      lastHighlightedCode = code;
      lastHighlightedFamily = family;
      highlightCodeEl.innerHTML = highlightCodeHtml(code, family);
      syncHighlightScroll();
    }

    function syncHighlightScroll() {
      highlightEl.scrollTop = codeInput.scrollTop;
      highlightEl.scrollLeft = codeInput.scrollLeft;
    }

    function replaceCodeRange(start, end, text, selStart, selEnd) {
      codeInput.setRangeText(text, start, end, 'end');
      const nextStart = selStart === undefined ? start + text.length : selStart;
      const nextEnd = selEnd === undefined ? nextStart : selEnd;
      codeInput.setSelectionRange(nextStart, nextEnd);
      updateHighlight();
      saveDraft();
    }

    function indentCodeLines(outdent) {
      const value = codeInput.value;
      const start = codeInput.selectionStart;
      const end = codeInput.selectionEnd;
      if (start === end && outdent) {
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const lineEnd = value.indexOf('\n', start) === -1 ? value.length : value.indexOf('\n', start);
        const line = value.slice(lineStart, lineEnd);
        const match = line.match(/^( {1,4}|\t)/);
        if (!match) return;
        replaceCodeRange(lineStart, lineStart + match[0].length, '', lineStart, lineStart);
        return;
      }
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      let lineEnd = value.indexOf('\n', end);
      if (lineEnd === -1) lineEnd = value.length;
      const block = value.slice(lineStart, lineEnd);
      const nextBlock = block
        .split('\n')
        .map((line) => (outdent ? line.replace(/^( {1,4}|\t)/, '') : '    ' + line))
        .join('\n');
      replaceCodeRange(lineStart, lineEnd, nextBlock, lineStart, lineStart + nextBlock.length);
    }

    codeInput.addEventListener('input', () => {
      updateHighlight();
      saveDraft();
    });
    codeInput.addEventListener('scroll', syncHighlightScroll);
    codeInput.addEventListener('keydown', (event) => {
      const mod = event.ctrlKey || event.metaKey;
      if (event.key === 'Tab') {
        event.preventDefault();
        if (event.shiftKey) {
          indentCodeLines(true);
        } else if (codeInput.selectionStart === codeInput.selectionEnd) {
          const start = codeInput.selectionStart;
          replaceCodeRange(start, codeInput.selectionEnd, '    ');
        } else {
          indentCodeLines(false);
        }
        return;
      }
      if (mod && !event.altKey && event.key.toLowerCase() === 's' && !event.shiftKey) {
        event.preventDefault();
        flushDraft();
        return;
      }
      if (mod && event.key === 'Enter') {
        event.preventDefault();
        form.requestSubmit();
        return;
      }
      if (mod || event.altKey) return;
      const start = codeInput.selectionStart;
      const end = codeInput.selectionEnd;
      const value = codeInput.value;
      if (event.key === 'Backspace' && start === end && start > 0 && end < value.length) {
        const before = value[start - 1];
        const after = value[start];
        if (bracketPairs[before] === after) {
          event.preventDefault();
          replaceCodeRange(start - 1, start + 1, '', start - 1, start - 1);
          return;
        }
      }
      if (closingChars.has(event.key) && start === end && value[start] === event.key) {
        event.preventDefault();
        codeInput.setSelectionRange(start + 1, start + 1);
        return;
      }
      if (Object.prototype.hasOwnProperty.call(bracketPairs, event.key)) {
        event.preventDefault();
        const close = bracketPairs[event.key];
        if (start !== end) {
          const selected = value.slice(start, end);
          replaceCodeRange(start, end, event.key + selected + close, start + 1, end + 1);
        } else {
          replaceCodeRange(start, end, event.key + close, start + 1, start + 1);
        }
        return;
      }
      if (event.key === 'Enter' && start === end) {
        event.preventDefault();
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const lineBefore = value.slice(lineStart, start);
        const baseIndent = (lineBefore.match(/^[ \t]*/) || [''])[0];
        const trimmed = lineBefore.replace(/\s+$/, '');
        const nextChar = value[start];
        const opensBlock = /[{(\[]$/.test(trimmed);
        const indent = baseIndent + (opensBlock ? '    ' : '');
        if (opensBlock && nextChar === '}') {
          const text = '\n' + indent + '\n' + baseIndent;
          replaceCodeRange(start, end, text, start + 1 + indent.length, start + 1 + indent.length);
        } else {
          const text = '\n' + indent;
          replaceCodeRange(start, end, text, start + text.length, start + text.length);
        }
      }
    });
    window.addEventListener('pagehide', flushDraft);

    function setStatus(text, kind, linkHref, linkText) {
      statusEl.replaceChildren();
      statusEl.className = 'szkpp-submit-status' + (kind ? ' is-' + kind : '');
      if (text) {
        const span = document.createElement('span');
        span.textContent = text;
        statusEl.appendChild(span);
      }
      if (linkHref) {
        const link = document.createElement('a');
        link.href = linkHref;
        link.textContent = linkText || 'Otwórz stronę';
        link.target = '_blank';
        link.rel = 'noopener';
        link.className = 'szkpp-submit-link';
        if (text) statusEl.appendChild(document.createTextNode(' '));
        statusEl.appendChild(link);
      }
    }

    function showNotice(text, href, linkText) {
      notice.hidden = false;
      notice.replaceChildren();
      const span = document.createElement('span');
      span.textContent = text;
      notice.appendChild(span);
      if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = linkText || 'Zaloguj się';
        link.target = '_blank';
        link.rel = 'noopener';
        if (text) notice.appendChild(document.createTextNode(' '));
        notice.appendChild(link);
      }
    }

    function hideNotice() {
      notice.hidden = true;
      notice.replaceChildren();
    }

    function applyConfig(nextConfig) {
      config = nextConfig;
      fileField.hidden = !config.hasFile;
      codeField.hidden = !config.hasCode;
      if (config.langOptions.length) {
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Wybierz język…';
        placeholder.selected = true;
        langSelect.replaceChildren(placeholder);
        for (const option of config.langOptions) {
          const el = document.createElement('option');
          el.value = option.value;
          el.textContent = option.label;
          langSelect.appendChild(el);
        }
        langWrap.hidden = false;
        loadSavedLang();
      } else {
        langWrap.hidden = true;
      }
      updateHighlight(true);
      submitBtn.disabled = submitting;
    }

    function resetFormForUnavailable(message, href, linkText) {
      loaded = true;
      submitBtn.disabled = true;
      showNotice(message, href, linkText);
      setStatus('', '');
    }

    function ensureLoaded() {
      if (loaded || loading) return loadPromise || Promise.resolve();
      if (loggedOut) {
        resetFormForUnavailable('Aby wysłać rozwiązanie, musisz się zalogować.', loginUrl(), 'Zaloguj się');
        return Promise.resolve();
      }
      loading = true;
      codeInput.readOnly = false;
      setStatus('Wczytywanie formularza…', '');
      submitBtn.disabled = true;
      loadPromise = (async () => {
        try {
          const response = await fetch(ctx.submitUrl, {
            credentials: 'same-origin',
            headers: { Accept: 'text/html' },
          });
          const html = await response.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const finalPath = (() => {
            try {
              return new URL(response.url).pathname;
            } catch (err) {
              return '';
            }
          })();
          const title = clean(doc.title || '');
          const isLogin =
            /\/login\/?$/.test(finalPath) ||
            (!findSubmitForm(doc) && (/zaloguj/i.test(title) || !!doc.querySelector('form[action*="/login/"]')));
          if (isLogin) {
            loggedOut = true;
            resetFormForUnavailable('Aby wysłać rozwiązanie, musisz się zalogować.', loginUrl(), 'Zaloguj się');
            return;
          }
          if (!response.ok) {
            resetFormForUnavailable('Nie udało się wczytać formularza wysyłania.', ctx.nativeSubmitUrl, 'Otwórz stronę wysyłania');
            return;
          }
          const nextConfig = submitFormConfig(doc, ctx.submitUrl, ctx);
          if (!nextConfig) {
            resetFormForUnavailable('Wysyłanie nie jest dostępne dla tego zadania.', ctx.nativeSubmitUrl, 'Otwórz stronę wysyłania');
            return;
          }
          loaded = true;
          hideNotice();
          applyConfig(nextConfig);
          setStatus('', '');
        } catch (err) {
          loaded = false;
          submitBtn.disabled = false;
          setStatus('Nie udało się wczytać formularza wysyłania.', 'error', ctx.nativeSubmitUrl, 'Otwórz stronę wysyłania');
        } finally {
          loading = false;
          loadPromise = null;
        }
      })();
      return loadPromise;
    }

    function appendStatusLink(href, text) {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = text;
      link.target = '_blank';
      link.rel = 'noopener';
      link.className = 'szkpp-submit-link';
      return link;
    }

    async function handleSubmit(event) {
      event.preventDefault();
      if (submitting) return;
      if (loggedOut) {
        setStatus('Nie jesteś zalogowany.', 'error', loginUrl(), 'Zaloguj się');
        return;
      }
      await ensureLoaded();
      if (!config) {
        if (!loggedOut) setStatus('Wysyłanie nie jest dostępne dla tego zadania.', 'error', ctx.nativeSubmitUrl, 'Otwórz stronę wysyłania');
        return;
      }
      const file = fileInput.files && fileInput.files[0];
      const code = codeInput.value;
      if (!file && !code.trim()) {
        setStatus('Wybierz plik lub wklej kod.', 'error');
        return;
      }
      if (!file && config.langField && config.langOptions.length && !langSelect.value) {
        setStatus('Wybierz język programowania.', 'error');
        langSelect.focus();
        return;
      }
      const data = new FormData();
      for (const [name, value] of config.baseFields) data.append(name, value);
      if (config.problemInstanceName && config.problemInstanceValue) {
        data.append(config.problemInstanceName, config.problemInstanceValue);
      }
      if (file) {
        data.append(config.fileField, file, file.name);
      } else {
        if (config.langField && config.langOptions.length && langSelect.value) {
          data.append(config.langField, langSelect.value);
        }
        data.append(config.codeField, code);
      }
      submitting = true;
      submitBtn.disabled = true;
      setStatus('Wysyłanie…', '');
      let finalUrl = '';
      try {
        const response = await fetch(config.action, {
          method: 'POST',
          body: data,
          credentials: 'same-origin',
          redirect: 'follow',
          headers: { Accept: 'text/html' },
        });
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        finalUrl = response.url || config.action;
        const finalPath = (() => {
          try {
            return new URL(finalUrl).pathname;
          } catch (err) {
            return '';
          }
        })();
        const errors = collectServerErrors(doc);
        const formStillThere = !!findSubmitForm(doc);
        const isLogin =
          /\/login\/?$/.test(finalPath) ||
          (!formStillThere && /zaloguj/i.test(doc.title || '') && !errors.length);
        if (isLogin) {
          loggedOut = true;
          setStatus('Sesja wygasła. Zaloguj się ponownie, aby wysłać rozwiązanie.', 'error', loginUrl(), 'Otwórz logowanie');
        } else if (errors.length) {
          setStatus(errors.join(' '), 'error');
        } else if (response.ok && (response.redirected || !formStillThere)) {
          statusEl.replaceChildren();
          statusEl.className = 'szkpp-submit-status is-ok';
          const span = document.createElement('span');
          span.textContent = 'Wysłano rozwiązanie.';
          statusEl.appendChild(span);
          if (!file) clearDraft();
          if (onSubmitted) onSubmitted();
        } else {
          setStatus('Nie udało się wysłać rozwiązania.', 'error', ctx.nativeSubmitUrl, 'Otwórz stronę wysyłania');
        }
      } catch (err) {
        setStatus('Błąd sieci. Spróbuj ponownie.', 'error');
      } finally {
        submitting = false;
        if (loaded) submitBtn.disabled = false;
      }
    }

    langSelect.addEventListener('change', () => {
      saveLang();
      updateHighlight(true);
    });
    form.addEventListener('submit', handleSubmit);
    fileInput.addEventListener('change', () => {
      if (!fileInput.files || !fileInput.files[0] || !config || !config.langOptions.length) return;
      const name = fileInput.files[0].name.toLowerCase();
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
      const map = { c: /^C\b/i, cpp: /C\+\+/i, cc: /C\+\+/i, pas: /Pascal/i, py: /Python/i, rs: /Rust/i };
      if (map[ext]) {
        const option = Array.from(langSelect.options).find((opt) => map[ext].test(opt.textContent));
        if (option) {
          langSelect.value = option.value;
          updateHighlight(true);
        }
      }
    });

    return { ensureLoaded };
  }

  /* =====================================================================
     To-do and virtual contest actions for contest task headers
     ===================================================================== */

  function contestNameFor(slug) {
    const el = document.querySelector('.oioioi-navbar__contests .contest-name, .contest-picker .contest-name');
    const name = el && clean(el.textContent);
    return name || slug.replace(/-/g, ' ');
  }

  function setActionButtonState(button, active, activeLabel, inactiveLabel) {
    button.classList.toggle('is-active', active);
    button.innerHTML = active ? CHECK_ICON : PLUS_ICON;
    button.title = active ? activeLabel : inactiveLabel;
    button.setAttribute('aria-label', active ? activeLabel : inactiveLabel);
    button.setAttribute('aria-pressed', String(active));
  }

  function formatContestTitle(title, code) {
    const base = clean(title) || clean(code) || '';
    const value = clean(code);
    if (!value) return base;
    if (base && new RegExp('\\(\\s*' + escapeRegExp(value) + '\\s*\\)').test(base)) return base;
    if (base && normalizeForMatch(base) === normalizeForMatch(value)) return base;
    return base ? base + ' (' + value + ')' : value;
  }

  function buildContestHeader(ctx, title, settings) {
    const header = document.createElement('header');
    header.className = 'szkpp-task-head';
    const rawTitle = clean(title) || ctx.code;
    const back = makeBackLink('/c/' + encodeURIComponent(ctx.slug) + '/p/', 'Zadania konkursu');
    const heading = document.createElement('h1');
    heading.className = 'szkpp-task-title';
    heading.textContent = formatContestTitle(rawTitle, ctx.code);
    const actions = document.createElement('div');
    actions.className = 'szkpp-task-actions';

    const todoButton = document.createElement('button');
    todoButton.type = 'button';
    todoButton.className = 'szkpp-task-action szkpp-task-todo';
    const virtualButton = document.createElement('button');
    virtualButton.type = 'button';
    virtualButton.className = 'szkpp-task-action szkpp-task-virtual';
    const downloadButton = makePdfDownloadButton(ctx.pdfUrl, (ctx.code || 'zadanie') + '.pdf');
    actions.append(todoButton, virtualButton, downloadButton);
    header.append(back, heading, actions);

    const todoMeta = {
      id: 'c:' + ctx.slug + ':' + ctx.code,
      name: rawTitle,
      url: '/c/' + encodeURIComponent(ctx.slug) + '/p/' + encodeURIComponent(ctx.code) + '/',
      contestSlug: ctx.slug,
      contestName: contestNameFor(ctx.slug),
      code: ctx.code,
    };
    let todoState = [];
    const updateTodo = () => {
      const active = todoState.some((item) => item && item.id === todoMeta.id);
      setActionButtonState(todoButton, active, 'Usuń z listy do zrobienia', 'Dodaj do listy do zrobienia');
    };
    SPP.read('todo', [])
      .then((items) => {
        todoState = Array.isArray(items) ? items : [];
        updateTodo();
      })
      .catch(() => {});
    todoButton.addEventListener('click', async () => {
      try {
        const items = await SPP.read('todo', []);
        const list = Array.isArray(items) ? items : [];
        const idx = list.findIndex((item) => item && item.id === todoMeta.id);
        if (idx >= 0) list.splice(idx, 1);
        else list.push({ ...todoMeta, createdAt: Date.now() });
        await SPP.write('todo', list);
        todoState = list;
        updateTodo();
      } catch (err) {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] todo update failed', err);
      }
    });

    const virtualTask = SV.parseTaskHref(title || ctx.code, ctx.taskUrl || ctx.canonicalUrl);
    let virtualState = SV.normalizeState(null);
    const updateVirtual = () => {
      const active = !!(virtualTask && virtualState.draft.tasks.some((task) => task.id === virtualTask.id));
      virtualButton.classList.toggle('is-active', active);
      virtualButton.innerHTML = CLOCK_ICON;
      const label = active ? 'Usuń zadanie z konkursu wirtualnego' : 'Dodaj zadanie do konkursu wirtualnego';
      virtualButton.title = label;
      virtualButton.setAttribute('aria-label', label);
      virtualButton.setAttribute('aria-pressed', String(active));
    };
    SPP.read('virtual', null)
      .then((raw) => {
        virtualState = SV.normalizeState(raw);
        updateVirtual();
      })
      .catch(() => {});
    virtualButton.addEventListener('click', async () => {
      if (!virtualTask) return;
      try {
        const raw = await SPP.read('virtual', null);
        const next = SV.normalizeState(raw);
        const list = next.draft.tasks;
        const idx = list.findIndex((task) => task.id === virtualTask.id);
        if (idx >= 0) list.splice(idx, 1);
        else list.splice(0, list.length, ...SV.normalizeTaskList([...list, virtualTask]));
        await SPP.write('virtual', next);
        virtualState = next;
        updateVirtual();
      } catch (err) {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] virtual update failed', err);
      }
    });

    // Keep header controls in sync with other tabs.
    SPP.onChange((name, value) => {
      if (name === 'todo') {
        todoState = Array.isArray(value) ? value : [];
        updateTodo();
      } else if (name === 'virtual') {
        virtualState = SV.normalizeState(value);
        updateVirtual();
      }
    });

    updateTodo();
    updateVirtual();
    return { header, heading, todoMeta, code: ctx.code, actions, downloadButton };
  }

  function ensureBodyTaskClasses(isPdf, isContest) {
    document.body.classList.add('szkpp-task-page');
    document.body.classList.toggle('szkpp-task-pdf', !!isPdf);
    document.body.classList.toggle('szkpp-task-contest', !!isContest);
  }

  function setHeadingText(headerInfo, title) {
    if (!headerInfo || !headerInfo.heading || !title) return;
    const displayTitle = formatContestTitle(title, headerInfo.code);
    headerInfo.heading.textContent = displayTitle;
    headerInfo.todoMeta.name = clean(title) || title;
    document.title = displayTitle + ' - Szkopuł';
  }

  /* =====================================================================
     Problemset task page
     ===================================================================== */

  function findStatementPdf(navContent) {
    const candidates = Array.from(navContent.querySelectorAll('object[data], embed[src], iframe[src]'));
    for (const el of candidates) {
      const type = (el.getAttribute('type') || '').toLowerCase();
      const src = el.getAttribute('data') || el.getAttribute('src') || '';
      if (type === 'application/pdf' || /\/statement\/?$/i.test(src) || /\.pdf(?:$|\?)/i.test(src)) {
        return { el, url: new URL(src, location.href).href };
      }
    }
    return null;
  }

  function getProblemsetBackTarget() {
    const fallback = { href: '/problemset/', label: 'Baza zadań' };
    try {
      if (!document.referrer) return fallback;
      const ref = new URL(document.referrer);
      if (ref.origin !== ORIGIN) return fallback;
      if (/^\/task_archive(?:\/|$)/.test(ref.pathname)) {
        return { href: ref.pathname + ref.search + ref.hash, label: 'Archiwum zadań' };
      }
    } catch (err) {
      /* ignore invalid referrer */
    }
    return fallback;
  }

  function setupProblemsetRoute(route, settings) {
    const navContent = route.navContent;
    const titleEl = route.title;
    const parent = navContent.parentElement;
    if (!parent) return;

    const pdf = findStatementPdf(navContent);
    const isPdf = !!pdf;
    ensureBodyTaskClasses(isPdf, false);

    // Hide the redundant problemset menu pills above the problem.
    const pills = document.querySelector('.body .nav-pills');
    if (pills) {
      const pillsContainer = pills.closest('.container');
      if (pillsContainer && !pillsContainer.contains(titleEl)) pillsContainer.classList.add('szkpp-task-hide');
    }

    const nativeTabs = parent.querySelector(':scope > .nav-tabs') || parent.querySelector('.nav-tabs');
    if (nativeTabs) nativeTabs.classList.add('szkpp-task-hide');

    const header = document.createElement('header');
    header.className = 'szkpp-task-head szkpp-task-problemset-head';
    const backTarget = getProblemsetBackTarget();
    const back = makeBackLink(backTarget.href, backTarget.label);
    if (isPdf) {
      const h1 = titleEl.querySelector('h1');
      const titleText = h1 ? clean(h1.textContent) : '';
      const codeMatch = titleText.match(/\(([^()]+)\)\s*$/);
      const filename = (codeMatch ? codeMatch[1].trim() : route.key) + '.pdf';
      titleEl.append(makePdfDownloadButton(pdf.url, filename));
    }
    header.append(back, titleEl);
    parent.insertBefore(header, parent.firstChild);

    const shell = document.createElement('div');
    shell.className = 'szkpp-task-shell';
    const main = document.createElement('main');
    main.className = 'szkpp-task-main';
    const panelCtx = {
      type: 'problemset',
      key: route.key,
      canonicalUrl: route.canonicalUrl,
      rawUrl: route.canonicalUrl,
      submissionsUrl: ORIGIN + '/problemset/problem/' + encodeURIComponent(route.key) + '/site/?key=submissions',
      nativeSubmitUrl: ORIGIN + '/problemset/problem/' + encodeURIComponent(route.key) + '/site/?key=submit',
      submitUrl: ORIGIN + '/problemset/problem/' + encodeURIComponent(route.key) + '/site/?key=submit',
      draftKey: location.pathname + ':' + route.key,
      pdfUrl: isPdf ? pdf.url : '',
    };
    const panel = createTaskPanel(panelCtx, settings);
    state.panel = panel;
    parent.insertBefore(shell, navContent);
    main.appendChild(navContent);
    shell.append(main, panel.el);

    if (isPdf) {
      const pdfContainer = document.createElement('div');
      pdfContainer.className = 'szkpp-task-pdf-view';
      navContent.replaceChildren(pdfContainer);
      const loadPdf = () => {
        panel.setTestsLoading();
        fetchPdfBuffer(pdf.url)
          .then((buffer) => renderPdfStatement(pdfContainer, buffer, panel, pdf.url, loadPdf, settings.features.taskNativePdf === true, settings.features.taskDarkPdf === true, settings.features.taskTrimPdf === true))
          .catch((err) => {
            console.warn('[szkopul++] PDF load failed', err);
            showPdfFallback(pdfContainer, pdf.url);
            panel.setTestsError('Nie udało się wczytać PDF-a.', loadPdf);
          });
      };
      loadPdf();
    } else {
      panel.setTests(extractTestsFromHtml(navContent));
    }
  }

  /* =====================================================================
     Contest task view (rendered on the contest task list page)
     ===================================================================== */

  function findContestRow(code) {
    const rows = document.querySelectorAll('table tbody tr[id]');
    for (const row of rows) {
      if (row.id === code) return row;
    }
    return null;
  }

  function findContestRowTitle(slug, code) {
    const row = findContestRow(code);
    if (!row) return '';
    const link = row.querySelector('a[href]');
    return link ? clean(link.textContent) : '';
  }

  function findContestRowSubmitUrl(slug, code) {
    const row = findContestRow(code);
    if (!row) return '';
    for (const link of row.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') || '';
      try {
        const url = new URL(href, ORIGIN);
        if (
          url.origin === ORIGIN &&
          new RegExp('^/c/' + encodeURIComponent(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/submit/').test(url.pathname)
        ) {
          return url.href;
        }
      } catch (err) {
        /* ignore malformed links */
      }
    }
    return '';
  }

  function rewriteRelativeUrls(root, baseUrl) {
    const attributes = ['src', 'href', 'poster'];
    for (const el of root.querySelectorAll('*')) {
      for (const attr of attributes) {
        const value = el.getAttribute(attr);
        if (!value) continue;
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) continue;
        try {
          el.setAttribute(attr, new URL(value, baseUrl).href);
        } catch (err) {
          /* keep original */
        }
      }
      const srcset = el.getAttribute('srcset');
      if (srcset) {
        try {
          const parts = srcset.split(',').map((part) => {
            const pieces = part.trim().split(/\s+/);
            if (!pieces[0] || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(pieces[0])) return part.trim();
            pieces[0] = new URL(pieces[0], baseUrl).href;
            return pieces.join(' ');
          });
          el.setAttribute('srcset', parts.join(', '));
        } catch (err) {
          /* keep original */
        }
      }
    }
  }

  function scopeStatementStyles(root) {
    for (const style of Array.from(root.querySelectorAll('style'))) {
      const css = style.textContent || '';
      if (!css.trim()) {
        style.remove();
        continue;
      }
      // Scope simple top-level rules to the statement container so statement CSS cannot leak into the panel.
      style.textContent = css.replace(/(^|}\s*)([^@{}]+)\{/g, (match, prefix, selector) => {
        const trimmed = selector.trim();
        if (!trimmed || trimmed.startsWith('@')) return match;
        const scoped = trimmed
          .split(',')
          .map((part) => {
            const value = part.trim();
            if (!value) return value;
            if (/^(?:html|body|:root)\b/i.test(value)) return '.szkpp-task-statement';
            return '.szkpp-task-statement ' + value;
          })
          .join(', ');
        return prefix + scoped + '{';
      });
    }
    for (const el of root.querySelectorAll('script')) el.remove();
  }

  function sanitizeFetchedStatement(container, baseUrl) {
    const clone = container.cloneNode(true);
    // Remove nested navigation/scripts but keep the statement itself.
    for (const bad of clone.querySelectorAll('script, iframe, object, embed')) bad.remove();
    for (const el of clone.querySelectorAll('*')) {
      for (const attr of Array.from(el.attributes)) {
        if (/^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name);
      }
    }
    scopeStatementStyles(clone);
    rewriteRelativeUrls(clone, baseUrl);
    return clone;
  }

  function renderTaskShell(ctx, options) {
    ensureBodyTaskClasses(options.isPdf, true);
    const mainContent = options.mainContent;
    const headerInfo = buildContestHeader(ctx, options.title, options.settings);
    const shell = document.createElement('div');
    shell.className = 'szkpp-task-shell';
    const main = document.createElement('main');
    main.className = 'szkpp-task-main';
    const statement = document.createElement('div');
    statement.className = 'szkpp-task-statement szkpp-task-html';
    main.appendChild(statement);
    shell.appendChild(main);
    const panel = createTaskPanel(ctx, options.settings);
    state.panel = panel;
    shell.appendChild(panel.el);

    const wrapper = document.createElement('div');
    wrapper.className = 'szkpp-task-contest-view';
    wrapper.append(headerInfo.header, shell);
    mainContent.replaceChildren(wrapper);
    if (options.title) document.title = formatContestTitle(options.title, ctx.code) + ' - Szkopuł';
    return { headerInfo, statement, panel, mainContent };
  }

  async function mountContestQuery(route, settings) {
    const mainContent = document.querySelector('.main-content');
    if (!mainContent) return;
    const titleFromList = findContestRowTitle(route.slug, route.code);
    const submitFromRow = findContestRowSubmitUrl(route.slug, route.code);
    const submitUrl = submitFromRow || ORIGIN + '/c/' + encodeURIComponent(route.slug) + '/submit/';
    const ctx = {
      type: 'contest',
      slug: route.slug,
      code: route.code,
      title: titleFromList || route.code,
      canonicalUrl: route.canonicalUrl,
      rawUrl: route.canonicalUrl,
      taskUrl: route.taskUrl,
      submissionsUrl: ORIGIN + '/c/' + encodeURIComponent(route.slug) + '/submissions/',
      nativeSubmitUrl: submitUrl,
      submitUrl,
      draftKey: 'contest:' + route.slug + ':' + route.code,
      pdfUrl: '',
    };
    const view = renderTaskShell(ctx, {
      mainContent,
      title: titleFromList || route.code,
      settings,
      isPdf: false,
    });

    async function loadTask() {
      let response;
      try {
        response = await fetch(route.taskUrl, {
          credentials: 'same-origin',
          headers: { Accept: 'application/pdf,text/html;q=0.9,*/*;q=0.8' },
        });
      } catch (err) {
        view.panel.setTestsError('Nie udało się wczytać zadania.', () => location.reload());
        view.statement.textContent = '';
        const message = document.createElement('p');
        message.className = 'szkpp-task-muted';
        message.textContent = 'Nie udało się wczytać treści zadania.';
        view.statement.appendChild(message);
        return;
      }
      if (!response.ok) {
        throw new Error('http_' + response.status);
      }
      const type = (response.headers.get('content-type') || '').toLowerCase();
      if (type.includes('application/pdf')) {
        ensureBodyTaskClasses(true, true);
        configurePdfDownload(view.headerInfo.downloadButton, route.taskUrl, route.code + '.pdf');
        view.statement.classList.remove('szkpp-task-html');
        view.statement.classList.add('szkpp-task-pdf-view');
        view.statement.replaceChildren();
        const buffer = await response.arrayBuffer();
        const retry = () => {
          loadTask().catch(() => {});
        };
        await renderPdfStatement(view.statement, buffer, view.panel, route.taskUrl + '?szkpp_native=1', retry, settings.features.taskNativePdf === true, settings.features.taskDarkPdf === true, settings.features.taskTrimPdf === true);
        return;
      }

      // HTML contest task: fetch already has the whole page.
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const finalPath = (() => {
        try {
          return new URL(response.url).pathname;
        } catch (err) {
          return '';
        }
      })();
      const pageTitle = clean(doc.title || '');
      const sourceMain = doc.querySelector('.main-content');
      if (
        /\/login\/?$/.test(finalPath) ||
        /^(?:zaloguj|log in)/i.test(pageTitle) ||
        !sourceMain ||
        (!sourceMain.querySelector('h1') && !sourceMain.querySelector('pre') && !sourceMain.textContent.trim())
      ) {
        const messageText = /^(?:zaloguj|log in)/i.test(pageTitle) || /\/login\/?$/.test(finalPath)
          ? 'Zaloguj się, aby zobaczyć treść tego zadania.'
          : 'Nie udało się wczytać treści zadania.';
        view.panel.setTestsError(messageText, () => location.reload());
        view.statement.replaceChildren();
        const message = document.createElement('p');
        message.className = 'szkpp-task-muted';
        message.textContent = messageText;
        view.statement.appendChild(message);
        if (/zaloguj/i.test(messageText)) {
          const link = makeLink(loginUrl(), 'Zaloguj się', { target: '_blank' });
          view.statement.appendChild(link);
        }
        return;
      }
      const h1 = sourceMain.querySelector('h1');
      if (h1) {
        const headingText = clean(h1.textContent);
        if (headingText) setHeadingText(view.headerInfo, headingText);
        h1.remove();
      }
      const tests = extractTestsFromHtml(sourceMain);
      const baseUrl = response.url || route.taskUrl;
      const sanitized = sanitizeFetchedStatement(sourceMain, baseUrl);
      view.statement.replaceChildren(...Array.from(sanitized.childNodes));
      view.panel.setTests(tests);
      // Give MathJax a chance to typeset inserted math if the page already loaded it.
      try {
        if (globalThis.MathJax && typeof globalThis.MathJax.typesetPromise === 'function') {
          globalThis.MathJax.typesetPromise([view.statement]).catch(() => {});
        }
      } catch (err) {
        /* ignore */
      }
    }

    await loadTask().catch((err) => {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] task fetch failed', err);
      view.panel.setTestsError('Nie udało się wczytać zadania.', () => location.reload());
      view.statement.replaceChildren();
      const message = document.createElement('p');
      message.className = 'szkpp-task-muted';
      message.textContent = 'Nie udało się wczytać zadania.';
      view.statement.appendChild(message);
    });

    // Show the clean task URL. Reloads are redirected back to the list view by DNR.
    try {
      history.replaceState(null, '', route.taskUrl);
    } catch (err) {
      /* ignore history errors */
    }
  }

  function mountContestHtml(route, settings) {
    const mainContent = document.querySelector('.main-content');
    if (!mainContent) return;
    const h1 = mainContent.querySelector('h1');
    const headingText = h1 ? clean(h1.textContent) : '';
    if (h1) h1.remove();
    const source = document.createElement('div');
    while (mainContent.firstChild) source.appendChild(mainContent.firstChild);
    const tests = extractTestsFromHtml(source);
    const submitUrl = ORIGIN + '/c/' + encodeURIComponent(route.slug) + '/submit/';
    const ctx = {
      type: 'contest',
      slug: route.slug,
      code: route.code,
      canonicalUrl: route.canonicalUrl,
      rawUrl: route.canonicalUrl,
      taskUrl: route.taskUrl,
      submissionsUrl: ORIGIN + '/c/' + encodeURIComponent(route.slug) + '/submissions/',
      nativeSubmitUrl: submitUrl,
      submitUrl,
      draftKey: 'contest:' + route.slug + ':' + route.code,
      pdfUrl: '',
    };
    const view = renderTaskShell(ctx, {
      mainContent,
      title: headingText || route.code,
      settings,
      isPdf: false,
    });
    view.statement.replaceChildren(...Array.from(source.childNodes));
    view.panel.setTests(tests);
    rewriteRelativeUrls(view.statement, location.href);
  }

  /* =====================================================================
     Settings and startup
     ===================================================================== */

  function handleSettingsChange(name, value) {
    if (name !== 'settings') return;
    const next = SPP.normalizeSettings(value);
    const prev = state.settings;
    state.settings = next;
    if (!prev) return;
    if (prev.features.taskPage !== next.features.taskPage) {
      if (isPotentialTaskPath()) location.reload();
      return;
    }
    if (
      prev.features.taskNativePdf !== next.features.taskNativePdf ||
      prev.features.taskDarkPdf !== next.features.taskDarkPdf ||
      prev.features.taskTrimPdf !== next.features.taskTrimPdf
    ) {
      if (isPotentialTaskPath()) location.reload();
      return;
    }
  }

  async function init() {
    const settings = await SPP.readSettings().catch(() => SPP.normalizeSettings(null));
    state.settings = settings;
    SPP.onChange(handleSettingsChange);
    const route = getRoute();
    if (!route || route.type === 'native') {
      clearPending();
      return;
    }
    if (!settings.features.taskPage) {
      clearPending();
      if (route.type === 'contestQuery') {
        try {
          location.replace(route.taskUrl + '?szkpp_native=1');
        } catch (err) {
          /* ignore */
        }
      }
      return;
    }
    state.route = route;
    try {
      if (route.type === 'problemset') setupProblemsetRoute(route, settings);
      else if (route.type === 'contestQuery') await mountContestQuery(route, settings);
      else if (route.type === 'contestHtml') mountContestHtml(route, settings);
    } catch (err) {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] task page init failed', err);
    } finally {
      clearPending();
    }
  }

  markPending();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      init().catch((err) => {
        if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] task page init failed', err);
      });
    }, { once: true });
  } else {
    init().catch((err) => {
      if (!SPP.isInvalidatedError(err)) console.warn('[szkopul++] task page init failed', err);
    });
  }
})();

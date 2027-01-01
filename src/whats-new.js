/* szkopul++ — wspólne dane i linki dla komunikatu o aktualizacji. */
(function () {
  'use strict';

  const GITHUB_URL = 'https://github.com/yesdisown/szkopul-plus-plus';
  const CHANGELOG_URL = GITHUB_URL + '/blob/main/CHANGELOG.md';
  const RELEASES = [
    {
      version: '0.5.0',
      items: [
        'Edytor kodu z lekkim podświetlaniem składni, automatycznym domykaniem nawiasów i wcięciami.',
        'Zapamiętywanie szkicu kodu per zadanie oraz globalny wybór języka programowania.',
        'Animacja pilla po zdobyciu maksymalnej liczby punktów za zadanie.',
        'Przykłady z PDF zachowują wcięcia, nie wciągają wyjaśnień do danych wejściowych i poprawnie pomijają powtarzane stopki.',
      ],
    },
    {
      version: '0.4.4',
      items: [
        'PDF-y i wyszukiwanie przykładów działają w Firefoksie.',
        'Stopki PDF są przycinane bez ucinania ostatniej linii przykładu i nie trafiają do listy przykładów.',
        'Długie przykłady w panelu zadania pokazują się w całości.',
      ],
    },
    {
      version: '0.4.3',
      items: [
        'Odświeżona strona zadania z panelem przykładów, zgłoszeń i wysyłaniem.',
        'Tryb ciemny i ciągły widok PDF.',
        'Konkurs wirtualny, lista todo, heatmapa i tryb opsecu.',
      ],
    },
  ];

  function normalizeVersion(value) {
    return String(value || '').trim().replace(/^v/i, '');
  }

  function versionParts(value) {
    return normalizeVersion(value)
      .split('.')
      .map((part) => parseInt(part, 10) || 0);
  }

  function compareVersions(a, b) {
    const left = versionParts(a);
    const right = versionParts(b);
    const length = Math.max(left.length, right.length);
    for (let i = 0; i < length; i++) {
      const l = left[i] || 0;
      const r = right[i] || 0;
      if (l !== r) return l < r ? -1 : 1;
    }
    return 0;
  }

  function changesSince(seenVersion, currentVersion) {
    const current = normalizeVersion(currentVersion);
    if (!current) return [];
    const seen = normalizeVersion(seenVersion);
    const candidates = RELEASES.filter((release) => compareVersions(release.version, current) <= 0);
    if (!seen) return candidates.filter((release) => release.version === current);
    return candidates
      .filter((release) => compareVersions(release.version, seen) > 0)
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  globalThis.SzkopulPPWhatsNew = {
    GITHUB_URL,
    CHANGELOG_URL,
    changesSince,
  };
})();

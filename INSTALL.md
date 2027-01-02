# Instalacja ręczna

## Chromium

1. Pobierz `szkopul-plus-plus-<wersja>.zip` z [GitHub Releases](https://github.com/yesdisown/szkopul-plus-plus/releases).
2. Rozpakuj archiwum do stałego folderu (np. `~/Extensions/szkopul-plus-plus`).
3. Otwórz `chrome://extensions`, włącz **Developer mode**.
4. Kliknij **Load unpacked** i wskaż rozpakowany folder zawierający `manifest.json`.

Aktualizacja: podmień pliki w tym folderze na nowe i kliknij ikonę odświeżenia na `chrome://extensions`.

## Firefox

Wymagany Firefox 140+.

### Instalacja tymczasowa

1. Pobierz `szkopul-plus-plus-<wersja>.zip` z [GitHub Releases](https://github.com/yesdisown/szkopul-plus-plus/releases) i rozpakuj.
2. Otwórz `about:debugging#/runtime/this-firefox`.
3. Kliknij **Load Temporary Add-on** i wybierz `manifest.json` z rozpakowanego folderu (albo plik `.xpi`).
4. Dodatek działa do zamknięcia Firefoksa.

Aktualizacja: podmień pliki i użyj **Reload** w `about:debugging` albo załaduj dodatek ponownie.

### Instalacja na stałe

Zainstaluj z [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/szkopul/). Zwykły Firefox instaluje na stałe tylko podpisane rozszerzenia z AMO. Plik `.xpi` z GitHub Releases jest niepodpisany, więc standardowo posłuży do instalacji tymczasowej lub testów. Jeśli używasz wersji Firefoksa, która pozwala na `xpinstall.signatures.required = false`, możesz otworzyć `.xpi` przez `about:addons` → koło zębate → **Install Add-on From File**.

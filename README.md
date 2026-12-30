# szkopuł++

Usprawnienia QoL dla [Szkopuła](https://szkopul.edu.pl):

## Funkcje:

- Odświeżona strona główna
- Nowy widok zadania z panelem: przykłady wyciągane z treści lub PDF-a, wysyłanie rozwiązań i zgłoszenia
- Lista zadań do zrobienia
- Ilość osób które rozwiązały dane zadanie w konkursie (liczone na podstawie rankingu)
- Ukrywanie wyników punktowych zadań
- Jebana heatmapa 🔥🔥🔥🔥🔥
- Tryb opsecu
- Konkursy wirtualne

## Podgląd

### Strona główna

<p align="center">
  <img src="assets/home.png" alt="Odświeżona strona główna — jasny motyw" width="820">
</p>
<p align="center">
  <img src="assets/home-dark.png" alt="Odświeżona strona główna — ciemny motyw" width="820">
</p>

### Ukrywanie wyników

<p align="center">
  <img src="assets/result-hiding.gif" alt="Ukrywanie wyników zadań" width="800">
</p>

### Konkursy wirtualne

<p align="center">
  <img src="assets/adding-tasks.gif" alt="Dodawanie etapu z archiwum do konkursu wirtualnego" width="420">
  <img src="assets/virtual-popup.gif" alt="Konkurs wirtualny w popupie" width="350">
</p>
<p align="center">
  <img src="assets/mini-timer.gif" alt="Mini timer konkursu wirtualnego" width="440">
</p>
<p align="center">
  <img src="assets/results-modal-dark.png" alt="Wyniki konkursu wirtualnego" width="760">
</p>

## Instalacja

### Chromium

1. Otwórz adres `chrome://extensions`
2. Włącz **Developer mode**.
3. Naciśnij **Load unpacked** i wybierz folder zawierający rozszerzenie.

### Firefox

- Wymaga Firefoksa 140+ (Manifest V3 + data collection permissions). Używa `browser.*`, jeśli jest dostępne, w przeciwnym razie `chrome.*`.
- Instalacja tymczasowa: otwórz `about:debugging#/runtime/this-firefox`, kliknij **Load Temporary Add-on** i wybierz `manifest.json`.
- Instalacja na stałe: spakuj katalog jako `.xpi` i zainstaluj.

## Podziękowania

Projekt był inspirowany i częściowo oparty na [Szkopuł Utils](https://github.com/AdamDuda1/szkopul-utils) autorstwa [Adama Dudy](https://github.com/AdamDuda1).

# szkopul++

Usprawnienia QoL dla [Szkopuła](https://szkopul.edu.pl):

## Funkcje:

- Odświeżona strona główna
- Lista zadań do zrobienia
- Ilość osób które rozwiązały dane zadanie w konkursie (liczone na podstawie rankingu)
- Ukrywanie wyników punktowych zadań
- Jebana heatmapa 🔥🔥🔥🔥🔥
- Konkursy wirtualne

<p align="center">
  <img src="assets/home.png" alt="Odświeżona strona główna — jasny motyw" width="430">
  <img src="assets/home-dark.png" alt="Odświeżona strona główna — ciemny motyw" width="430">
</p>

<p align="center">
  <img src="assets/virtual-popup.gif" alt="Konkurs wirtualny w popupie" width="300">
  <img src="assets/mini-timer.gif" alt="Mini timer konkursu wirtualnego" width="400">
</p>

<p align="center">
  <img src="assets/result-hiding.gif" alt="Ukrywanie wyników zadań" width="760">
</p>

<p align="center">
  <img src="assets/results-modal.png" alt="Wyniki konkursu wirtualnego — jasny motyw" width="620">
</p>
<p align="center">
  <img src="assets/results-modal-dark.png" alt="Wyniki konkursu wirtualnego — ciemny motyw" width="620">
</p>

## Instalacja

### Chromium

1. Otwórz adres `chrome://extensions`
2. Włącz **Developer mode**.
3. Naciśnij **Load unpacked** i wybierz folder zawierający rozszerzenie.

### Firefox

- Wymaga Firefoksa 109+ (content scripts w Manifest V3). Używa `browser.*`, jeśli jest dostępne, w przeciwnym razie `chrome.*`.
- Instalacja tymczasowa: otwórz `about:debugging#/runtime/this-firefox`, kliknij **Load Temporary Add-on** i wybierz `manifest.json`.
- Instalacja na stałe: spakuj katalog jako `.xpi` i zainstaluj.

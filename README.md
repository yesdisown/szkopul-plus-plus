# szkopul++

Usprawnienia QoL dla [Szkopuła](https://szkopul.edu.pl):

![Odświeżona strona główna](assets/home.png)

## Funkcje:

- Odświeżona strona główna
- Lista zadań do zrobienia
- Ilość osób które rozwiązały dane zadanie w konkursie (liczone na podstawie rankingu)
- Ukrywanie wyników punktowych zadań
- Jebana heatmapa 🔥🔥🔥🔥🔥
- Konkursy wirtualne

<p align="center">
  <img src="assets/virtual-popup.gif" alt="Popup konkursu wirtualnego" width="320">
  <img src="assets/mini-timer.gif" alt="Mini timer konkursu wirtualnego" width="450">
</p>
<p align="center">
  <img src="assets/results-modal.png" alt="Wyniki konkursu wirtualnego" width="760">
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

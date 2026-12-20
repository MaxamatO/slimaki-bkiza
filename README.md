# Ślimak Race

Aplikacja do organizowania wirtualnych wyścigów ślimaków i obstawiania wyników
w testowym ETH. Kontrakt Solidity przechowuje rundy, zakłady i środki, a GUI
React obsługuje transakcje przez MetaMask.

## Uruchomienie

Wymagania: **Node.js 22.12+**, npm oraz przeglądarka z MetaMask oraz Remix.
Po sklonowaniu repozytorium w jego głównym katalogu:

```bash
npm ci
```

W pierwszym terminalu uruchom lokalny blockchain:

```bash
npm run chain
```

W drugim terminalu zaktualizuj ABI używane przez GUI i uruchom frontend:

```bash
npm run compile
npm run dev
```

`npm run compile` aktualizuje pliki kompilacji dla GUI. Wdrożenie kontraktu
wykonywane jest przyciskiem **Deploy** w Remix.

Otwórz [http://127.0.0.1:5173](http://127.0.0.1:5173).
Wdróż kontrakt przez Remix według instrukcji poniżej i wpisz jego adres
w Ustawieniach połączenia GUI.

## MetaMask i testowe ETH

Dodaj w MetaMask sieć:

| Pole | Wartość |
| --- | --- |
| Nazwa | Local EVM |
| RPC | `http://127.0.0.1:8545` |
| Chain ID | `1337` |
| Symbol | ETH |

Dla połączonej aplikacji Remix wybierz sieć **Local EVM (1337)** w MetaMask.

Stałym organizatorem kontraktu `SnailRaceBetting` jest:

```text
0x25475755c3EA6A4d6bB4B208F7849faD09a9F521
```

Pozostałe konta mogą obstawiać jako gracze. Przed wdrożeniem konto
organizatora powinno zostać zasilone lokalnymi ETH, uruchamiając w osobnym terminalu:

```bash
npm run fund -- 0x25475755c3EA6A4d6bB4B208F7849faD09a9F521 10
```

## Obsługa GUI

1. Połącz portfel organizatora i otwórz zakładkę **Organizator**.
2. Wpisz od 2 do 10 ślimaków i wybierz **Utwórz i otwórz rundę**.
3. Pobierz **kopię sekretów**. Sekret jest też automatycznie zapisany w tej
   przeglądarce, pod adresem strony, z którego utworzono rundę.
4. Z kont graczy wybierz ślimaka na **Arenie**, podaj stawkę i zatwierdź zakład.
5. Jako organizator wybierz **Zamknij zakłady**, a następnie w ciągu 10 minut
   **Ujawnij sekret i rozstrzygnij**. Zapisany sekret zostanie użyty automatycznie.
6. Gracze odbierają wygrane, a organizator osobno odbiera prowizję.

Otwartą rundę zamyka wyłącznie organizator. Jeśli po zamknięciu nie ujawni
sekretu w terminie, każdy może anulować rundę, a gracze odebrać pełne zwroty.

## Wdrożenie przez Remix

Kontrakt wdrażaj przez Remix IDE:

1. Skompiluj `contracts/SnailRaceBetting.sol`: Solidity **0.8.28**, EVM
   **Shanghai**, optymalizacja **200 runs**.
2. Połącz Remix z MetaMask na lokalnej sieci (`http://127.0.0.1:8545`).
   `npm run chain` musi działać.
3. Wybierz kontrakt **SnailRaceBetting** i wdróż go z konta organizatora
   przy `VALUE = 0`. Zatwierdź transakcję w MetaMask.
4. Po potwierdzeniu transakcji skopiuj adres z **Deployed Contracts** w Remix
   i wpisz go w **Ustawieniach połączenia** GUI.

## Testy i kompilacja

Testy w tym commicie zostały dodane do gitignore, ponieważ nie są gotowe.

```bash
npm test            # testy jednostkowe kontraktu
npm run build       # sprawdzenie TypeScript i kompilacja frontendu do frontend/dist
```

## Struktura

| Katalog | Zawartość |
| --- | --- |
| `contracts/` | Kontrakt Solidity |
| `frontend/` | Interfejs React, TypeScript, Vite i ethers |
| `backend/scripts/` | Uruchamianie Ganache, kompilacja i ręczne zasilanie |
| `test/` | Testy jednostkowe kontraktu w JavaScript i helpery |
| `scripts/` | Opcjonalne skrypty do ręcznej pracy w Remix - głównie używane podczas developmentu do weryfikacji |

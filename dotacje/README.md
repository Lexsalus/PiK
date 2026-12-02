# Serwis dotacji (dawniej repozytorium Lexsalus/Grants)

Adres: https://lexsalus.github.io/PiK/dotacje/ · panel: CRM → 💶 Dotacje (`crm/granty.js`).

- `index.html`, `assets/site.js` — strona dla klienta (opis działalności → licznik → wstępny raport Plan A/B/C → zgłoszenie).
- `assets/engine.js` — silnik raportu i słowniki (wspólny ze CRM): dopasowanie źródeł, warunki (spełnia / nie spełnia / do potwierdzenia, z cytatem), drogi ustawowe dla organizacji i grup (art. 19a w brzmieniu od 1.09.2026, 19b–19h, 12, 13), dopasowanie fundatorów.
- `assets/common.js` — tłumaczenia PL/UK/EN, motyw, adres bazy (klucz publiczny).
- `assets/style.css` — style.
- `data/programy.json`, `data/settings.json`, `data/fundatorzy.json` — zapas, gdy w bazie nie ma opublikowanych treści (`grants_content`, migracja 012). Fundatorzy: id, nazwa, typ, dla (formy), cele, url, programy, opis PL/UK/EN, waga.
- Nabory (KE, NIW-CRSO) i stan stron fundatorów: `prawo/nabory.json`, `prawo/fundatorzy-stan.json` (tools/prawo_sync.py) — używa ich CRM.

Zgłoszenia trafiają do tabeli `leads` z kategorią **DOT**. Wersja serwisu: `APP_VERSION` w `assets/common.js`.

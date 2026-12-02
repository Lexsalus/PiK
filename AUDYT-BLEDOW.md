# Audyt błędów — PiK

Data: 2026-12-02  
Przeglądana wersja: gałąź `main`, commit `99e2a0be2f42d83db18a70b381d934cb01500e44` (wersja 1.44.2).  
Zakres: statyczny przegląd wskazanych przepływów aplikacji, migracji Supabase i GitHub Actions. Nie uruchamiałem testów ani nie zmieniałem kodu. Nie weryfikowałem aktywnej konfiguracji Supabase.

## Znalezione problemy

### P2 — Wymuszenie zmiany hasła tymczasowego działa tylko w interfejsie

Konto tworzone przez CRM dostaje flagę `must_change_password=true` (`supabase/migrations/010_prawo_konta_limity.sql:126-131`). Frontend używa tej flagi do pokazania ekranu zmiany hasła (`crm/rdzen.js:908-910`), ale dostęp do danych nie jest przez nią blokowany: `app.session_ok()` w migracji 013 sprawdza aktywność i 2FA, nie flagę hasła (`supabase/migrations/013_przelacznik_2fa.sql:15-18`). Ponadto każdy zalogowany użytkownik może wywołać `password_changed()`, która bez dodatkowej weryfikacji kasuje tę flagę (`supabase/migrations/010_prawo_konta_limity.sql:120-124`). Test schematu wywołuje tę funkcję bez uprzedniej zmiany hasła (`supabase/test/schema.test.mjs:306-307`).

**Do poprawy:** egzekwować flagę po stronie bazy/API przy dostępie do danych i nie pozwalać RPC czyścić jej bez potwierdzenia, że hasło w Supabase Auth zostało rzeczywiście zmienione.

### P2 — Synchronizacja prawa może zostać pominięta przy pushu z wieloma commitami

Workflow sprawdza tylko różnicę między `HEAD~1` i `HEAD` (`.github/workflows/static.yml:37`). Jeśli push zawiera kilka commitów, a plik `prawo/obserwowane.json` lub `tools/prawo_sync.py` zmienił się w commitcie wcześniejszym niż ostatni, synchronizacja nie zostanie uruchomiona.

**Do poprawy:** porównywać zakres od SHA `before` zdarzenia push do nowego SHA, zamiast wyłącznie ostatniego commita.

### P2 — Nieudany zapis synchronizacji może nie oblać workflow

Zapis zmian próbuje wykonać `git pull --rebase` i `git push` trzy razy, ale po ostatniej nieudanej próbie wykonuje `sleep 5` i kończy krok kodem 0 (`.github/workflows/static.yml:54`). GitHub Actions może więc pokazać sukces i wdrożyć Pages, mimo że wygenerowane dane nie trafiły do gałęzi `main`.

**Do poprawy:** po wyczerpaniu prób jawnie zakończyć krok błędem albo użyć sprawdzonej funkcji retry, która zwraca niezerowy kod po porażce.

### P2 — Limity zgłoszeń można przekroczyć równoległymi żądaniami

Trigger `app.lead_rate_limit()` sprawdza liczbę wcześniejszych zgłoszeń, a następnie pozwala na INSERT (`supabase/migrations/010_prawo_konta_limity.sql:14-26`). Przy kilku równoległych żądaniach każde może odczytać ten sam niższy licznik przed zatwierdzeniem pozostałych i przekroczyć limit e-maila, telefonu lub limit globalny.

**Do poprawy:** serializować sprawdzenie i zapis dla danego klucza limitu (np. blokadą doradczą) albo przechowywać liczniki w tabeli aktualizowanej atomowo.

### P2 — Nowe funkcje harmonogramu w schemacie app nie mają własnych ograniczeń EXECUTE

Migracja 021 tworzy funkcje `SECURITY DEFINER` `app.calls_notify`, `app.calls_fetch` i `app.calls_process` (`supabase/migrations/021_nabory.sql:50-92`), ale nie odbiera im jawnie `EXECUTE` rolom klienta. Ogólne odebranie uprawnień z migracji 013 poprzedza utworzenie tych funkcji (`supabase/migrations/013_przelacznik_2fa.sql:39-40`). `calls_notify` przyjmuje dowolny JSON i zapisuje powiadomienia dla użytkowników. Wywołanie przez API zależy od tego, czy schemat `app` jest wystawiony w ustawieniach Supabase — tego nie udało się potwierdzić w przeglądzie statycznym.

**Do poprawy:** jawnie odebrać `EXECUTE` rolom `PUBLIC`, `anon` i `authenticated` dla funkcji cronowych; przyznać dostęp tylko roli wykonującej harmonogram. Potwierdzić aktualną konfigurację wystawionych schematów API.

## Ograniczenia

Nie sprawdzałem aktywnego stanu bazy, polityk i grantów w Supabase. Nie uruchamiałem testów ani workflow.
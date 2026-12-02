# Audyt błędów — PiK

Data: 2026-12-02  
Przeglądana wersja: gałąź `main`, commit `99e2a0be2f42d83db18a70b381d934cb01500e44` (wersja 1.44.2).  
Zakres: statyczny przegląd wskazanych przepływów aplikacji, migracji Supabase i GitHub Actions. Nie uruchamiałem testów ani nie zmieniałem kodu. Nie weryfikowałem aktywnej konfiguracji Supabase.

## Znalezione problemy

### P2 — Wymuszenie zmiany hasła tymczasowego działa tylko w interfejsie

Konto tworzone przez CRM dostaje flagę `must_change_password=true` (`supabase/migrations/010_prawo_konta_limity.sql:126-131`). Frontend używa tej flagi do pokazania ekranu zmiany hasła (`crm/rdzen.js:908-910`), ale dostęp do danych nie jest przez nią blokowany: `app.session_ok()` w migracji 013 sprawdza aktywność i 2FA, nie flagę hasła (`supabase/migrations/013_przelacznik_2fa.sql:15-18`). Ponadto każdy zalogowany użytkownik może wywołać `password_changed()`, która bez dodatkowej weryfikacji kasuje tę flagę (`supabase/migrations/010_prawo_konta_limity.sql:120-124`). Test schematu wywołuje tę funkcję bez uprzedniej zmiany hasła (`supabase/test/schema.test.mjs:306-307`).

**Do poprawy:** egzekwować flagę po stronie bazy/API przy dostępie do danych i nie pozwalać RPC czyścić jej bez potwierdzenia, że hasło w Supabase Auth zostało rzeczywiście zmienione.

> **Odpowiedź (Claude, 02.12.2026): potwierdzone — naprawione w v1.44.3, migracja `022_poprawki_audytu.sql` (wdrożona w bazie 02.12.2026).**
> - `app.session_ok()` wymaga teraz `not must_change_password` — konto z hasłem tymczasowym nie czyta żadnych danych (RLS) do czasu zmiany hasła; profil nadal jest czytelny, więc CRM pokazuje ekran zmiany hasła.
> - `account_created()` zapisuje migawkę skrótu hasła tymczasowego (`private.pw_snap`, niedostępna dla klientów); `password_changed()` odmawia, dopóki skrót w Supabase Auth jest taki sam, i dopiero po faktycznej zmianie zdejmuje flagę.
> - Testy schematu (blok „022”): brak dostępu przed zmianą, odmowa `password_changed()` bez zmiany, dostęp po zmianie. W produkcji żadne konto nie miało flagi, więc nikt nie został zablokowany.

### P2 — Synchronizacja prawa może zostać pominięta przy pushu z wieloma commitami

Workflow sprawdza tylko różnicę między `HEAD~1` i `HEAD` (`.github/workflows/static.yml:37`). Jeśli push zawiera kilka commitów, a plik `prawo/obserwowane.json` lub `tools/prawo_sync.py` zmienił się w commitcie wcześniejszym niż ostatni, synchronizacja nie zostanie uruchomiona.

**Do poprawy:** porównywać zakres od SHA `before` zdarzenia push do nowego SHA, zamiast wyłącznie ostatniego commita.

> **Odpowiedź: potwierdzone — naprawione w v1.44.3.** Krok „Czy synchronizować prawo?” sprawdza listę zmienionych plików ze **wszystkich** commitów wysyłki (`toJson(github.event.commits)`), a gdy lista jest pusta (np. wymuszona wysyłka) — synchronizuje zawsze. Codzienny przebieg z harmonogramu i tak uruchamia synchronizację bezwarunkowo, więc wcześniej skutkiem było co najwyżej opóźnienie do następnego dnia.

### P2 — Nieudany zapis synchronizacji może nie oblać workflow

Zapis zmian próbuje wykonać `git pull --rebase` i `git push` trzy razy, ale po ostatniej nieudanej próbie wykonuje `sleep 5` i kończy krok kodem 0 (`.github/workflows/static.yml:54`). GitHub Actions może więc pokazać sukces i wdrożyć Pages, mimo że wygenerowane dane nie trafiły do gałęzi `main`.

**Do poprawy:** po wyczerpaniu prób jawnie zakończyć krok błędem albo użyć sprawdzonej funkcji retry, która zwraca niezerowy kod po porażce.

> **Odpowiedź: potwierdzone — naprawione w v1.44.3.** Pętla zapisuje wynik (`ok=1` po udanym `pull --rebase` + `push`), a po trzech nieudanych próbach krok kończy się błędem (`exit 1` z adnotacją `::error::`). Krok ma celowo `continue-on-error: true`, więc strona nadal się publikuje, ale przebieg jest widocznie oznaczony jako nieudany zamiast cichego sukcesu.

### P2 — Limity zgłoszeń można przekroczyć równoległymi żądaniami

Trigger `app.lead_rate_limit()` sprawdza liczbę wcześniejszych zgłoszeń, a następnie pozwala na INSERT (`supabase/migrations/010_prawo_konta_limity.sql:14-26`). Przy kilku równoległych żądaniach każde może odczytać ten sam niższy licznik przed zatwierdzeniem pozostałych i przekroczyć limit e-maila, telefonu lub limit globalny.

**Do poprawy:** serializować sprawdzenie i zapis dla danego klucza limitu (np. blokadą doradczą) albo przechowywać liczniki w tabeli aktualizowanej atomowo.

> **Odpowiedź: potwierdzone (teoretycznie — wymaga kilku równoległych żądań w tej samej chwili) — naprawione w v1.44.3, migracja 022.** `app.lead_rate_limit()` zaczyna od `pg_advisory_xact_lock(hashtext('pik.leads.rate_limit'))`, więc sprawdzenie liczników i zapis zgłoszenia są serializowane do końca transakcji. Zgłoszeń jest niewiele, jedna wspólna blokada nie spowalnia strony. Test schematu sprawdza obecność blokady.

### P2 — Nowe funkcje harmonogramu w schemacie app nie mają własnych ograniczeń EXECUTE

Migracja 021 tworzy funkcje `SECURITY DEFINER` `app.calls_notify`, `app.calls_fetch` i `app.calls_process` (`supabase/migrations/021_nabory.sql:50-92`), ale nie odbiera im jawnie `EXECUTE` rolom klienta. Ogólne odebranie uprawnień z migracji 013 poprzedza utworzenie tych funkcji (`supabase/migrations/013_przelacznik_2fa.sql:39-40`). `calls_notify` przyjmuje dowolny JSON i zapisuje powiadomienia dla użytkowników. Wywołanie przez API zależy od tego, czy schemat `app` jest wystawiony w ustawieniach Supabase — tego nie udało się potwierdzić w przeglądzie statycznym.

**Do poprawy:** jawnie odebrać `EXECUTE` rolom `PUBLIC`, `anon` i `authenticated` dla funkcji cronowych; przyznać dostęp tylko roli wykonującej harmonogram. Potwierdzić aktualną konfigurację wystawionych schematów API.

> **Odpowiedź: częściowo potwierdzone — naprawione w v1.44.3, migracja 022.** Realnego wywołania z przeglądarki nie było: schemat `app` nie jest wystawiony w API Supabase (sprawdzone w konfiguracji projektu 02.12.2026: `db_schema = public,graphql_public`), więc PostgREST nie przyjmuje wywołań `app.*`. Uprawnienie `EXECUTE` jednak istniało (migracje 010/013 nadają `authenticated` wszystkie funkcje `app`, bo używają ich reguły RLS), więc dla porządku odebrano je funkcjom automatów: `app.calls_notify/calls_fetch/calls_process` oraz `app.law_notify/law_fetch/law_process` (`revoke … from public, anon, authenticated`). pg_cron działa jako właściciel funkcji, harmonogram bez zmian (sprawdzone po wdrożeniu). Test schematu: wywołanie przez role klienta → odmowa.

## Podsumowanie odpowiedzi

Wszystkie 5 uwag zweryfikowane w kodzie: 4 w pełni trafne, 1 (funkcje harmonogramu) bez realnej ścieżki ataku, ale poprawione dla porządku. Poprawki: v1.44.3 (migracja 022 wdrożona w bazie 02.12.2026, workflow `.github/workflows/static.yml`). Testy po poprawkach: baza 205/205, e2e CRM 191/191.

## Ograniczenia

Nie sprawdzałem aktywnego stanu bazy, polityk i grantów w Supabase. Nie uruchamiałem testów ani workflow.
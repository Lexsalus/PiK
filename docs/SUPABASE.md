# Wdrożenie bazy CRM w Supabase

Projekt: **Porównywarka** (dawniej „Piel”) `eamobnucjsavahpxilrt` (UE, Irlandia) · adres: `https://eamobnucjsavahpxilrt.supabase.co`

> Od 26.10.2026 PiK (strona + CRM kancelarii) ma własną bazę. Poprzedni projekt **CRM Pielęgniarki** (dawniej „CRMKP”, `ixlhfhzgzotukstoezcj`) należy teraz do panelu pielęgniarek (repo `Lexsalus/Pielegniarki`).

Schemat `supabase/schema.sql` zawiera wszystkie tabele ze specyfikacji v1.1, reguły dostępu w bazie (RLS), dziennik audytu z łańcuchem skrótów i zapis zgłoszeń z formularza. Razem z migracjami przechodzi 137 testów reguł na PostgreSQL (`supabase/test/schema.test.mjs`).

## Stan wdrożenia (27.10.2026, projekt `eamobnucjsavahpxilrt`)

- ✅ Krok 1 — schemat + migracje 002–003 (004–005: niżej) (29 tabel z RLS, 60 polityk, 8 kategorii, magazyn `akta`)
- ✅ Krok 2 — rejestracja wyłączona; adres logowania i przekierowań: `https://lexsalus.github.io/PiK/crm.html` (`/PiK/**`); 2FA (TOTP) włączone; hasła: min. 12 znaków, małe i wielkie litery, cyfry, ponowne potwierdzenie przy zmianie hasła (27.10.2026)
- ✅ Krok 3 — Administrator: `biuro@lekarzeiterapeuci.pl` (nazwa „Admin”), aktywny; 2FA konfiguruje się przy pierwszym logowaniu (konto z błędnym adresem usunięte)
- ✅ Krok 4 — pg_cron: zadanie `przypomnienia-terminy` co 15 min
- ✅ Migracja `004_uzupelnienia_specyfikacji.sql` (wdrożona 27.10.2026) — reguły powiadomień, zastępstwa, harmonogram przypomnień per typ, 2FA przy zmianie uprawnień Administratora, raporty aplikanta
- ✅ Krok 5 — formularz na stronie i CRM wskazują nowy projekt (`data.json`, `crm.html`)
- ✅ Migracja `005_tresci_strony.sql` (wdrożona 27.10.2026) — treści strony w bazie (`site_content`), publikacja z CRM tylko przez Administratora z 2FA (`site_publish`). Dopóki nic nie opublikowano, strona korzysta z `data.json`.
- ✅ Migracja `006_zgodnosc_specyfikacji.sql` (wdrożona 27.10.2026) — czas polski w bazie (Europe/Warsaw), przypomnienie w dniu terminu od 8:00, dozwolone typy plików w magazynie `akta`, raport liczony w bazie (`report_summary`).
- ✅ Migracja `007_naprawa_kodowania.sql` (wdrożona 27.10.2026) — naprawa polskich znaków po wdrożeniu 004 i 005 (wysłane w złym kodowaniu; m.in. powiadomienie o success fee nie powstawało). Przy wdrożeniach przez API wysyłać treść jako UTF-8.
- ✅ Migracja `008_audyt_bezpieczenstwa.sql` (wdrożona 27.10.2026) — limit 3 zgłoszeń z jednego e-maila na godzinę, nocne porządki przeczytanych powiadomień (> 90 dni), uwagi doradców Supabase (search_path, reguły RLS, indeksy).
- ✅ Migracja `009_uprawnienia_akcje.sql` (wdrożona 27.10.2026) — uprawnienia: podgląd i zmiana osobno dla danych klienta, dokumentów, czynności, terminów i zgłoszeń; dla obecnych kont bez zmian w dostępie.
- ⏳ Po wdrożeniu: usunąć tokeny API (Supabase → Account → Access Tokens) i pliki z tokenami z pulpitu

- ✅ Migracja `010_prawo_konta_limity.sql` — limity zgłoszeń (telefon, ogólny), powiadomienia o zmianach w prawie (pg_cron `prawo-pobierz` 5:40 UTC i `prawo-powiadom` 5:50 UTC przez pg_net), konta z CRM (`must_change_password`, `account_created`)
- ✅ Migracja `022_poprawki_audytu.sql` — poprawki po audycie (AUDYT-BLEDOW.md): hasło tymczasowe egzekwowane w bazie (`session_ok`, migawka skrótu w `private.pw_snap`, `password_changed` sprawdza faktyczną zmianę), limit zgłoszeń z blokadą transakcyjną, funkcje automatów bez `EXECUTE` dla ról klienta. Wdrożona 02.12.2026.
- ✅ Migracja `021_nabory.sql` — decyzje o naborach (wdrożona 02.12.2026; `grant_calls`, zapis przez `grant_call_set` — Administrator / „Nowe sprawy”), reguła powiadomień `grant.calls`, automat `nabory-pobierz` (6:20 UTC) i `nabory-powiadom` (6:30 UTC) czytający `prawo/nabory-nowe.json`.
- ✅ Migracja `020_wniosek_dotacji.sql` — wniosek o dofinansowanie w sprawie (wdrożona 02.12.2026; `grant_apps`, odczyt: zespół z dostępem do czynności; zapis przez `grant_app_save` z wpisem w historii), punkty [kontrola] i [przeglad] w procesie „dot”.
- ✅ Migracja `019_prawo_odpornosc.sql` — automat zmian w prawie pomija odpowiedź spoza JSON (błąd z 10.11.2026), cykl powiadomień o publikacji z mikrosekundami. Wdrożona 12.11.2026.
- ✅ Migracja `018_powiadomienie_opublikowano.sql` — „Opublikowano: …” dla pozostałych Administratorów (z `log_event('publikacja.zmiany')`). Wdrożona 12.11.2026.
- ✅ Migracja `017_powiadomienie_cykl.sql` — powiadomienie „Do opublikowania” raz na cykl publikacji. Wdrożona 12.11.2026.
- ✅ Migracje `015_powiadomienie_publikacja.sql` (powiadomienie z opisem) i `016_log_publikacji.sql` (log zmian przy publikacji, `log_event('publikacja.zmiany')`). Wdrożone 12.11.2026.
- ✅ Migracja `014_procesy_spraw.sql` — procesy spraw (`process_templates`), proces „dot”, listy kontrolne etapów (`stage_check`, `stage_edit`, `stage_add`), powiadomienie o publikacji (`publish_notice`). Wdrożona 12.11.2026.
- ✅ Migracja `013_przelacznik_2fa.sql` — awaryjny przełącznik 2FA (`private.flags`, `mfa_required`, `mfa_set` — Administrator, audyt). Wdrożona 12.11.2026; **2FA tymczasowo wyłączone 12.11.2026** — włączyć ponownie w CRM → Ustawienia → System.
- ✅ Migracja `012_dotacje.sql` — kategoria DOT, treści serwisu dotacji (`grants_content`, odczyt publiczny, publikacja `grants_publish` — Administrator). Wdrożona 11.11.2026.
- ✅ Migracja `011_pisma.sql` — dane kancelarii i szablony pism (`office_settings`, zapis tylko przez `office_setting_save`, Administrator). Wdrożona 11.11.2026.
- ✅ Funkcja serwera **`konta`** (`supabase/functions/konta`) — zakładanie kont z CRM; klucz serwisowy tylko w środowisku Supabase

Kroki poniżej opisują świeżą instalację (np. nowy projekt albo odtworzenie).

## Migracje

Nowe zmiany bazy: plik `supabase/migrations/00N_opis.sql` (uruchamiany raz w SQL Editor). Świeża instalacja: `schema.sql`, potem wszystkie migracje po kolei.

## Krok 1 — uruchom schemat (raz)

1. Otwórz **SQL Editor**: https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/sql/new
2. Wklej całą zawartość pliku `supabase/schema.sql` → **Run**.
3. Na końcu powinno pojawić się „Success. No rows returned”.

> Uruchom tylko raz. Ponowne uruchomienie zgłosi błąd „already exists” — to nic nie psuje.

## Krok 2 — zablokuj samodzielną rejestrację

Konta zakłada wyłącznie Administrator.
**Authentication → Sign In / Providers → Email** → wyłącz **Allow new users to sign up** → Save.

(Nawet gdyby ktoś założył konto, baza tworzy je jako *nieaktywne* — bez dostępu do czegokolwiek.)

## Krok 3 — pierwszy Administrator

1. **Authentication → Users → Add user → Create new user**: https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/auth/users
   Wpisz swój e-mail i hasło, zaznacz *Auto Confirm User*.
2. W SQL Editor uruchom (podmień e-mail i imię):

```sql
update public.profiles set role='admin', active=true, full_name='Imię Nazwisko'
where email='twoj@email.pl';
```

Kolejnych pracowników dodajesz tak samo (Add user), a rolę ustawiasz w CRM → Ustawienia → Użytkownicy albo poleceniem `update` jak wyżej (`role` = `att` pełnomocnik, `app` aplikant, `office` biuro, `tech` obsługa techniczna).

## Krok 4 — przypomnienia o terminach co 15 minut

1. **Database → Extensions** → wyszukaj **pg_cron** → włącz: https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/database/extensions
2. W SQL Editor:

```sql
select cron.schedule('przypomnienia-terminy','*/15 * * * *','select public.run_deadline_reminders()');
```

## Krok 5 — formularz na stronie zapisuje zgłoszenia w bazie

CRM → **🌐 Treści strony → Ustawienia → Formularz zgłoszenia sprawy** → *Gdzie trafia zgłoszenie*: **Baza CRM (Supabase)** (ustawione domyślnie) + adres projektu i klucz publiczny. Po zmianie: **🚀 Opublikuj**.
Przy nowym projekcie Supabase podmień też adres i klucz publiczny w `index.html` (stałe `SITE_DB`, `SITE_KEY` — odczyt opublikowanych treści).
Przy nowym projekcie Supabase podmień też adres i klucz publiczny w `crm.html` (stałe na początku skryptu).

Sprawdzenie: wyślij zgłoszenie testowe ze strony → **Table Editor → leads** — powinien pojawić się wiersz.

## Klucze — co jest bezpieczne

| Klucz | Gdzie | Uwagi |
|-------|-------|-------|
| `sb_publishable_…` | strona, CRM, `data.json` | może być jawny — dostęp ogranicza RLS (anonimowy może tylko dodać zgłoszenie) |
| `sb_secret_…` | **nigdzie w kodzie strony** | omija wszystkie reguły; panel odrzuca próbę wpisania |
| hasło do bazy | tylko u Ciebie | niepotrzebne do działania strony |

## Co zabezpiecza baza (a nie przeglądarka)

- dostęp do sprawy: Administrator + członkowie zespołu; reszta nie widzi nawet, że sprawa istnieje,
- finanse w osobnych tabelach: aplikant nie dostaje ich w ogóle, pełnomocnik tylko swoje pozycje,
- PESEL szyfrowany (pgcrypto), odsłonięcie tylko z uprawnieniem i zawsze w audycie,
- zatwierdzony etap blokuje wpisy; usuwanie tylko przez Administratora z uzasadnieniem (soft delete),
- terminy ustawowe wymagają drugiej osoby; zmiana daty tylko z uzasadnieniem (wersje),
- podział wpłat: suma = kwota wpływu, inaczej nie można zatwierdzić,
- dziennik audytu: tylko dopisywanie (także dla Administratora), łańcuch skrótów SHA-256, funkcja `verify_audit_chain()`.

## CRM

`crm.html` jest podłączony do bazy (logowanie z 2FA, dane i operacje przez Supabase, dokumenty w magazynie `akta`). Opis: CRM.md.

## Test schematu lokalnie

```
cd supabase/test
npm i @electric-sql/pglite@0.4.6
node schema.test.mjs
```

# Google Kalender: dauerhaft verbunden, ohne erneutes Anmelden

Ohne diese Anleitung funktioniert alles wie bisher: Google gibt einer reinen
Browser-App nur einen Zugang für **etwa eine Stunde**. Danach öffnet sich
wieder das Google-Fenster.

Mit dieser Anleitung verwahrt ein kleiner Server in **deinem eigenen
Supabase-Projekt** einen Dauer-Zugang und gibt der App bei Bedarf einen
frischen Stunden-Zugang. Die App meldet sich dann nie wieder bei Google an —
auch nicht auf dem iPad, auch nicht nach Wochen.

Der Server sieht **keine Termine**. Er macht nur eines: aus dem Dauer-Zugang
ein Stunden-Token machen. Termine lesen und schreiben tut die App weiter
selbst, direkt mit Google.

**Was es kostet:** nichts. Der kostenlose Supabase-Tarif enthält 500.000
Funktionsaufrufe im Monat, die App braucht ein paar Dutzend am Tag. Die
Kalender-Schnittstelle von Google ist kostenlos. Ein Haken des kostenlosen
Tarifs: Supabase pausiert Projekte, die sieben Tage lang gar nicht benutzt
wurden. Du bekommst vorher eine Mail; das Projekt lässt sich im Dashboard mit
einem Klick wieder einschalten.

**Wie lange es dauert:** etwa 30 bis 60 Minuten.

---

## Vorher

- Der **Sync mit Supabase** ist eingerichtet, und du bist in der App
  angemeldet (Einstellungen → Sync). Der Server erkennt dich an dieser
  Anmeldung.
- Die **Google-Verbindung** hast du schon einmal nach
  [google-kalender.md](google-kalender.md) eingerichtet: Projekt, Client-ID,
  Testnutzer.

---

## Schritt 1 — Die Tabelle anlegen

Dort liegt der Dauer-Zugang. Sie ist für Browser gesperrt; nur die Funktion aus
Schritt 2 kommt heran.

1. Supabase-Dashboard → dein Projekt → **SQL Editor** → **New query**.
2. Den **ganzen** Inhalt von [`supabase/schema.sql`](../supabase/schema.sql)
   einfügen und **Run** drücken.

Das Skript lässt sich beliebig oft ausführen. Was schon da ist, bleibt, wie es
ist. Es legt dabei auch gleich die Tabellen für Aufgaben und Termine an, falls
die noch fehlen — ohne die synchronisieren Termine und Aufgaben nicht zwischen
iPad und iMac.

Danach unter **Table Editor** nachsehen: Es muss eine Tabelle `google_tokens`
geben. Sie ist leer.

---

## Schritt 2 — Die Funktion einspielen

### Variante A: im Dashboard (kein Programm nötig)

1. Supabase-Dashboard → **Edge Functions** → **Deploy a new function** →
   **Via Editor**.
2. Name: **`google-token`** — genau so, klein, mit Bindestrich.
3. Den Beispielcode im Editor löschen und den **ganzen** Inhalt von
   [`supabase/functions/google-token/index.ts`](../supabase/functions/google-token/index.ts)
   einfügen.
4. **Deploy**.

Die Einstellung zur **JWT-Prüfung** (*Verify JWT*) bleibt **an**. Die Funktion
prüft zusätzlich selbst, wer fragt.

### Variante B: mit der Kommandozeile

```bash
brew install supabase/tap/supabase
supabase login
supabase functions deploy google-token --project-ref DEINE-PROJEKT-REF
```

Die Projekt-Referenz steht in der Dashboard-Adresse
(`supabase.com/dashboard/project/<REF>`) und unter *Project Settings → General*.
Meldet der Befehl, dass es kein Projekt gibt, einmal `supabase init` im
Projektordner ausführen und es noch einmal versuchen.

---

## Schritt 3 — Die zwei Geheimnisse hinterlegen

Die Funktion braucht die Client-ID und den **Clientschlüssel** deines
Google-Projekts. Der Schlüssel gehört **nur hierher**: nicht in die App, nicht
ins Repository, nicht in einen Chat — auch nicht zu mir.

1. Google Cloud Console → **Google Auth Platform → Clients** → deinen Client
   *Lern-Tracker Web* öffnen. Dort stehen **Client-ID** und **Clientschlüssel**
   (eventuell musst du „Schlüssel anzeigen“ drücken oder einen neuen
   erstellen).
2. Supabase-Dashboard → **Edge Functions → Secrets** (je nach Version auch
   *Project Settings → Edge Functions*) → **Add new secret**. Zwei Stück:

   | Name                   | Wert                    |
   | ---------------------- | ----------------------- |
   | `GOOGLE_CLIENT_ID`     | die Client-ID           |
   | `GOOGLE_CLIENT_SECRET` | der Clientschlüssel     |

   Auf der Kommandozeile geht es auch:
   `supabase secrets set GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… --project-ref …`
   (dann steht der Schlüssel allerdings in deiner Shell-Historie).

`SUPABASE_URL`, `SUPABASE_ANON_KEY` und `SUPABASE_SERVICE_ROLE_KEY` stellt
Supabase der Funktion selbst zur Verfügung. Die musst du nirgends eintragen.

---

## Schritt 4 — Google auf „In Produktion“ stellen

Das ist der Schritt, den man gern vergisst, und er ist wichtig: Solange die App
bei Google im Status **Testing** steht, **läuft der Dauer-Zugang nach 7 Tagen
ab**, und du müsstest dich wöchentlich neu anmelden.

1. Google Cloud Console → **Google Auth Platform → Zielgruppe** (*Audience*).
2. **App veröffentlichen** (*Publish app*) → bestätigen. Der Status wechselt auf
   **In Produktion**.

Was sich dadurch ändert: Beim Verbinden zeigt Google eine Warnseite
*„Google hat diese App nicht bestätigt“*. Das ist bei Apps, die nur du benutzt,
normal: **Erweitert → Weiter zu Lern-Tracker (unsicher)**. Eine Prüfung durch
Google brauchst du nicht; unbestätigte Apps dürfen bis zu 100 Nutzer haben.

**Autorisierte Weiterleitungs-URIs bleiben leer.** Die App holt den Code in
einem Fenster, nicht über eine Rückleitung. Die JavaScript-Quellen
(`https://leo280128.github.io` und `http://localhost:5173`) stehen schon da.

---

## Schritt 5 — In der App verbinden

1. App neu laden (auf dem iPad: schließen und neu öffnen, damit sie die neue
   Fassung holt).
2. **Einstellungen → Google Kalender.** Unter dem Einleitungstext muss jetzt
   stehen: *„Der Server ist bereit: Beim nächsten Verbinden bleibt die
   Verbindung dauerhaft.“*
   Steht dort stattdessen *„Ohne Server meldet Google dich etwa stündlich ab“*,
   sieh unten bei „Wenn etwas hakt“ nach.
3. Hast du die App früher schon einmal mit Google verbunden, entziehe ihr
   **einmal** den Zugriff: <https://myaccount.google.com/permissions> →
   *Lern-Tracker* → **Zugriff entziehen**. Sonst gibt Google dem Server
   womöglich keinen Dauer-Zugang heraus, weil du schon zugestimmt hattest.
4. **Mit Google verbinden**, Konto wählen, die Warnseite wegklicken, **beide
   Haken** setzen (Kalender ansehen und Termine bearbeiten), bestätigen.
5. Es erscheint: *„Dauerhaft verbunden. Jetzt die Kalender wählen und holen.“*

Das war's. Kalender wählen, Zielkalender wählen, **Termine holen**.

### Das zweite Gerät

Der Dauer-Zugang gehört deinem Supabase-Konto, nicht dem Gerät. Auf dem iPad
brauchst du nur:

- dort im Sync angemeldet sein, und
- die Google-Client-ID eingetragen haben (oder als GitHub-Secret
  `VITE_GOOGLE_CLIENT_ID` in den Build gelegt, dann steht sie überall schon da).

Ein Google-Fenster braucht das iPad nicht. Die Karte zeigt dort gleich
*„Dauerhaft verbunden“*, und der Abgleich läuft beim Öffnen.

---

## So prüfst du, dass es klappt

Die eigentliche Probe ist die Stunde:

1. Verbinden (Schritt 5), Termine holen.
2. App schließen und **mehr als eine Stunde warten**, am besten bis zum
   nächsten Tag.
3. App öffnen. Im Kalender sollte neben dem Knopf *„Zuletzt …“* mit der
   aktuellen Uhrzeit stehen — **ohne dass ein Google-Fenster aufging**.
4. Trag einen Termin ein (mit gewähltem Zielkalender). Er sollte kurz darauf
   in Google stehen.

Nach sieben Tagen ist die zweite Probe: Läuft es weiter, ist die App wirklich
auf „In Produktion“.

---

## Wenn etwas hakt

| Meldung / Beobachtung | Ursache und Abhilfe |
| --- | --- |
| Karte sagt „Ohne Server …“ | Du bist in der App nicht bei Supabase angemeldet, die Funktion heißt nicht genau `google-token`, oder sie ist nicht eingespielt (Schritt 2). Im Dashboard unter *Edge Functions → google-token → Logs* siehst du, ob Aufrufe ankommen. |
| „Die Tabelle google_tokens fehlt …“ | Schritt 1 ist nicht gelaufen. |
| „Google hat keinen Dauer-Zugang herausgegeben …“ | Google gibt ihn nur bei der ersten Zustimmung. Zugriff unter <https://myaccount.google.com/permissions> entziehen und neu verbinden (Schritt 5.3). |
| „Google lehnt ab: invalid_client“ | `GOOGLE_CLIENT_ID` oder `GOOGLE_CLIENT_SECRET` stimmen nicht mit dem Client in der Cloud Console überein (Schritt 3). Beim Einfügen kein Leerzeichen mitnehmen. |
| „Google lehnt ab: redirect_uri_mismatch“ | Das sollte es nicht geben. Prüfe, dass der Client-Typ **Webanwendung** ist. |
| Nach einer Woche wieder Anmeldung | Die App steht bei Google noch auf *Testing* (Schritt 4). |
| Das Fenster geht auf, schließt sich sofort, nichts passiert | Pop-ups für `leo280128.github.io` erlauben. |
| Fehler im Browser mit „CORS“ | Die App läuft von einer anderen Adresse als `https://leo280128.github.io` oder `http://localhost:5173`. Die erlaubten Adressen stehen oben in `index.ts`. |

---

## Sicherheit — was dahinter steckt

- Der **Dauer-Zugang** liegt in `google_tokens` in deinem Supabase-Projekt, als
  Klartext-Spalte (die Platte selbst ist bei Supabase verschlüsselt). Die Tabelle
  hat Row-Level-Security **ohne Policy** und keine Rechte für angemeldete
  Browser: Nicht einmal du, in der App angemeldet, kommst per Browser heran.
  Nur die Funktion mit dem Dienstschlüssel.
- Der **Clientschlüssel** liegt nur in den Secrets der Funktion.
- Die Funktion arbeitet **nur für angemeldete Nutzer** und nur mit dem eigenen
  Dauer-Zugang. Sie gibt den Dauer-Zugang nie heraus, nur Stunden-Tokens.
- Der Zugang reicht nur für das, was du bei Google erlaubt hast: Kalender
  ansehen und Termine bearbeiten. Nicht für Mails, nicht für Dateien.

**Widerrufen** kannst du jederzeit: In der App **Trennen** (löscht den Eintrag
und widerruft bei Google), oder bei Google unter
<https://myaccount.google.com/permissions>. Im zweiten Fall merkt die Funktion
es beim nächsten Mal von selbst und räumt auf.

**Alles wieder abschalten:** Funktion im Dashboard löschen, Secrets löschen,
Tabelle `google_tokens` löschen. Die App fällt dann auf den Stunden-Zugang
zurück, ohne dass du etwas ändern musst.

---

## Was sich nicht prüfen ließ

Die Funktion ist gegen nachgebautes Supabase und Google geprüft
(`src/data/google/token-function.test.ts`): Anmeldung, Tausch, Erneuerung,
Widerruf, Fehlerfälle. Dass Google den echten Code annimmt und ob Safari auf dem
iPad das Fenster zulässt, zeigt erst der erste echte Versuch bei dir. Wenn dabei
etwas schiefgeht: Meldung und die Logs der Funktion (siehe oben) genügen, um den
Fehler zu finden.

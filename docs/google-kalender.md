# Google Kalender anbinden

Die App kann Termine aus deinem Google-Kalender **lesen** und im Kalender der
App anzeigen. Geschrieben wird nie etwas zurück: Was in Google steht, gehört
Google.

Der Code steht schon bereit. Was fehlt, ist eine **OAuth-Client-ID** — ein
Ausweis, mit dem sich die App bei Google vorstellt. Den musst du selbst
anlegen, weil er an dein Google-Konto gebunden ist. Das dauert etwa zehn
Minuten, kostet nichts, und du brauchst keine Kreditkarte.

---

## Teil 1 — In der Google Cloud Console

### 1. Projekt anlegen

1. Öffne <https://console.cloud.google.com/>.
2. Melde dich mit **dem Google-Konto an, dessen Kalender du lesen willst**.
3. Oben links auf die Projekt-Auswahl klicken → **Neues Projekt**.
4. Name: `Lern-Tracker`. Ort: „Keine Organisation“. → **Erstellen**.
5. Warte, bis oben rechts die Meldung kommt, und wähle das neue Projekt aus.

### 2. Die Kalender-API einschalten

1. Oben in die Suchleiste: `Google Calendar API`.
2. Auf das Ergebnis **Google Calendar API** klicken.
3. **Aktivieren** drücken.

Ohne diesen Schritt antwortet Google später mit „403“.

### 3. Den Zustimmungsbildschirm einrichten

Im Menü links: **APIs & Dienste → OAuth-Zustimmungsbildschirm** (neuerdings
heißt der Bereich **Google Auth Platform**).

1. Falls gefragt: **Jetzt starten** / **Get started**.
2. **Branding**
   - App-Name: `Lern-Tracker`
   - Nutzersupport-E-Mail: deine Adresse (aus der Liste wählen)
3. **Zielgruppe / Audience**
   - **Extern** wählen. (Intern gibt es nur mit Google Workspace.)
4. **Kontaktdaten**: dieselbe Adresse.
5. Zustimmen und **Erstellen**.

### 4. Dich selbst als Testnutzer eintragen

Immer noch unter **Google Auth Platform → Zielgruppe / Audience**:

1. Runterscrollen zu **Testnutzer**.
2. **Nutzer hinzufügen** → deine eigene Google-Adresse eintragen → **Speichern**.

> **Wichtig:** Lass die App im Status **Testing**. Veröffentlichen würde eine
> Prüfung durch Google auslösen, die du für dich allein nicht brauchst. Im
> Testbetrieb dürfen bis zu 100 eingetragene Konten die App benutzen —
> deins reicht.

### 5. Die Client-ID anlegen

Im Menü links: **Google Auth Platform → Clients** (früher: *Anmeldedaten*).

1. **Client erstellen** / **CREATE CLIENT**.
2. Anwendungstyp: **Webanwendung**.
3. Name: `Lern-Tracker Web`.
4. Bei **Autorisierte JavaScript-Quellen** mit **URI hinzufügen** diese beiden
   Einträge anlegen — genau so, ohne Schrägstrich am Ende:

   ```
   https://leo280128.github.io
   http://localhost:5173
   ```

   Der erste ist die veröffentlichte App, der zweite die Vorschau auf dem Mac.
5. **Autorisierte Weiterleitungs-URIs** bleiben **leer**. Die App holt das
   Token in einem Fenster, nicht über eine Rückleitung.
6. **Erstellen**.

### 6. Die Client-ID kopieren

Es erscheint ein Fenster mit **Client-ID** und **Clientschlüssel**.

- Die **Client-ID** brauchst du. Sie sieht so aus:
  `1234567890-abcdefg....apps.googleusercontent.com`
- Den **Clientschlüssel** brauchst du **nicht**. Er gehört auf keinen Fall in
  die App und erst recht nicht ins öffentliche Repository.

---

## Teil 2 — In der App

1. Öffne die App → **Einstellungen** → Karte **Google Kalender**.
2. Client-ID einfügen → **Speichern**.
3. **Mit Google verbinden** drücken. Es geht ein Google-Fenster auf.
4. Konto wählen.
5. Es kommt die Warnung **„Google hat diese App nicht bestätigt“**. Das ist
   erwartbar — du bist der Testnutzer deiner eigenen App.
   → **Erweitert** → **Weiter zu Lern-Tracker (unsicher)**.
6. Zustimmen, dass die App deine Termine **ansehen** darf.
7. Zurück in der App: Häkchen bei den Kalendern setzen, die du willst.
8. **Termine holen** drücken.

Darunter steht dann, wie viele Termine neu waren, sich geändert haben oder
verschwunden sind. Die Termine stehen anschließend im Kalender der App.

Das Ganze musst du auf **jedem Gerät einmal** machen — iPad und iMac merken
sich die Verbindung getrennt. Die Client-ID ist dieselbe.

### Falls du das Eintippen auf dem iPad sparen willst

Du kannst die ID fest in den Build legen, dann ist das Feld auf jedem Gerät
schon ausgefüllt:

1. GitHub → Repository **Lern-Tracker** → **Settings** → **Secrets and
   variables** → **Actions** → **New repository secret**.
2. Name: `VITE_GOOGLE_CLIENT_ID`, Wert: die Client-ID.
3. Nächster Push baut sie ein.

Für die Vorschau auf dem Mac dasselbe in einer Datei `.env.local` im
Projektordner (siehe `.env.example`).

---

## Was du wissen solltest

**Es wird nur gelesen.** Die App fragt ausschließlich nach
`calendar.readonly`. Sie kann in Google nichts anlegen, ändern oder löschen.

**Das Holen ist ein Knopfdruck, kein Hintergrunddienst.** Eine reine
Browser-App bekommt von Google nur ein Token für etwa eine Stunde und darf
keins dauerhaft aufbewahren. Nach einer Stunde fragt das Google-Fenster beim
nächsten Holen noch einmal kurz nach — meist nur ein Klick aufs Konto.

**Ein Termin bekommt einen Tag.** Mehrtägige Termine (Ferien) stehen am ersten
Tag. Ein Termin über Mitternacht bekommt keine Endzeit.

**Klausuren werden geraten.** Steht „Klausur“, „Schulaufgabe“, „Prüfung“ oder
„Test“ im Titel, trägt die App die Art *Prüfung* ein, bei „Abgabe“ oder
„Deadline“ die Art *Abgabe*. Änderst du die Art oder ordnest du einem Termin
ein Fach zu, bleibt das beim nächsten Holen erhalten.

**Weggeworfen bleibt weggeworfen.** Löschst du einen geholten Termin in der
App, kommt er beim nächsten Holen nicht zurück.

**Eigene Termine sind sicher.** Selbst eingetragene Termine rührt der Abgleich
nie an.

**Für den Sync zwischen den Geräten** braucht die Tabelle `public.events` in
Supabase noch ihr SQL aus `supabase/schema.sql`. Solange das fehlt, stehen die
geholten Termine nur auf dem Gerät, das sie geholt hat.

---

## Wenn etwas klemmt

| Meldung | Ursache |
| --- | --- |
| `origin_mismatch` oder „Zugriff blockiert“ | Die Adresse, unter der die App läuft, steht nicht unter *Autorisierte JavaScript-Quellen*. Auf Schreibweise und fehlenden Schrägstrich achten. |
| „Google verweigert den Zugriff“ (403) | Die Calendar API ist im Projekt nicht aktiviert, oder dein Konto fehlt bei den Testnutzern. |
| „Die Anmeldung ist abgelaufen“ | Das Token war älter als eine Stunde. Einmal **Termine holen** drücken, das Fenster bestätigen. |
| Das Google-Fenster geht gar nicht auf | Der Browser hat es als Pop-up geblockt. In Safari: *Einstellungen → Websites → Pop-up-Fenster → Erlauben*. |
| „Das Konto hat keine Kalender“ | Du bist im Google-Fenster mit dem falschen Konto angemeldet. **Trennen** drücken und neu verbinden. |

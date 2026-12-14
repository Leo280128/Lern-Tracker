# Lern-Tracker

Persönlicher Tracker für Lernzeiten: täglich pro Fach eintragen (auch
nachträglich), Timer mitlaufen lassen, und daraus ausführliche Statistiken
bekommen. Läuft als installierbare Web-App auf iPad und iMac, funktioniert
offline und hält beide Geräte über Supabase auf demselben Stand.

**App:** https://leo280128.github.io/Lern-Tracker/

---

## Was drin ist

| Bereich | Inhalt |
|---|---|
| **Heute** | Tagesziel-Ring, Schnelleingabe pro Fach (+15/+30/+45), Timer mit Pomodoro, Wochenfortschritt, Serie mit Ausgleichsregel |
| **Eintragen** | Wochengitter zum Nachtragen und Korrigieren, Woche für Woche zurückblätterbar |
| **Statistik** | Verlauf pro Tag/Woche/Monat mit 7-Tage-Schnitt, Vergleich zur Vorperiode, Verteilung auf die Fächer, Soll-Ist, Prognose, Rekorde |
| **Kalender** | Jahres-Heatmap, pro Fach filterbar, Klick auf einen Tag zeigt dessen Einträge |
| **Einstellungen** | Fächer, Tagesziele je Wochentag, Pomodoro-Längen, Farbschema, Sync, Export/Import |

Die Daten liegen zuerst immer lokal im Gerät (IndexedDB). Die App funktioniert
vollständig ohne Internet; der Sync ist eine Schicht darüber — und zugleich das
Backup.

---

## Einrichtung

### 1. Supabase-Projekt anlegen

1. Auf [supabase.com](https://supabase.com) ein kostenloses Konto anlegen und
   ein neues Projekt erstellen (Region Frankfurt ist am nächsten).
2. Im Projekt links auf **SQL Editor → New query** gehen, den kompletten Inhalt
   von [`supabase/schema.sql`](supabase/schema.sql) einfügen und **Run**
   drücken. Das legt die vier Tabellen an und schaltet Row-Level-Security ein.
3. Unter **Project Settings → API** stehen zwei Werte, die du gleich brauchst:
   die **Project URL** und der **anon public** Key.

> Beide Werte sind dafür gemacht, im Browser zu stehen. Geschützt werden die
> Daten durch deinen Login und die Row-Level-Security: ohne Anmeldung liefert
> die Datenbank nichts, und angemeldet siehst du ausschließlich deine eigenen
> Zeilen.

### 2. Konto anlegen und verbinden

1. Die App öffnen → **Mehr** → Abschnitt **Sync zwischen iPad und iMac**.
2. Project URL und anon-Key eintragen, **Verbinden**.
3. E-Mail und ein Passwort eingeben und einmalig auf **Registrieren** tippen.
   Je nach Projekteinstellung kommt eine Bestätigungsmail; danach **Anmelden**.
4. Auf dem zweiten Gerät dasselbe: verbinden, **Anmelden** (nicht registrieren).
   Beim ersten Login holt sich das Gerät alles vom Server.

Alternativ kannst du die beiden Werte fest in den Build legen: lege sie als
Repository-Secrets `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` an (siehe
[`.env.example`](.env.example)). Dann fragt die App nur noch nach dem Login.

### 3. Auf den Geräten installieren

**iPad (Safari):** App-URL öffnen → Teilen-Symbol → *Zum Home-Bildschirm*. Danach
startet sie wie eine echte App im Vollbild und läuft offline.

**iMac (Safari):** App-URL öffnen → Menü *Ablage → Zum Dock hinzufügen*.
In Chrome: Adressleiste → Installieren-Symbol.

### 4. Google Kalender (optional)

Termine aus dem Google-Kalender lassen sich holen, und mit einem gewählten
Zielkalender auch eintragen: Einstellungen → *Google Kalender*. Dafür braucht es
einmalig eine OAuth-Client-ID aus der Google Cloud Console — Schritt für Schritt
in [docs/google-kalender.md](docs/google-kalender.md).

Ein geholter Termin trägt `source: 'google'` und
bekommt eine aus Kalender- und Termin-ID **gerechnete** UUID
(`src/lib/google.ts`), damit iPad und iMac denselben Termin meinen und nicht
zwei daraus werden. Art und Fach, die man einem geholten Termin hier gibt,
überlebt das nächste Holen; ein hier weggeworfener Termin kommt nicht zurück.

Der Weg nach Google läuft über ein Postfach im `localStorage`
(`src/data/google/outbox.ts`): gespeichert wird immer zuerst lokal, geschoben
wird danach. Scheitert das — kein Netz, Token abgelaufen —, bleibt der Auftrag
stehen, bis man ihn in den Einstellungen nachschiebt.

---

## Wie der Sync funktioniert

* Jede Zeile hat eine auf dem Gerät erzeugte UUID, ein `updated_at` und ein
  `deleted_at`. Gelöscht wird nie hart, sondern durch Setzen von `deleted_at` —
  nur so kann eine Löschung überhaupt synchronisiert werden.
* Ablauf: erst alle lokal geänderten Zeilen hochschieben, dann alles holen, was
  seit dem letzten Abgleich neuer ist. Bei Konflikten gewinnt der jüngere
  Zeitstempel; bei Gleichstand die lokale Fassung.
* Ausgelöst wird der Abgleich beim Start, beim Zurückkehren in die App, bei
  neuer Netzverbindung, ein paar Sekunden nach jeder Änderung und sonst
  minütlich.
* Ohne Netz passiert gar nichts Schlimmes: die Änderungen bleiben als „wartet
  auf Upload“ liegen und gehen beim nächsten Mal raus. Die Zahl steht in den
  Einstellungen.

Zusätzliches Netz unter dem Netz: **JSON-Export** in den Einstellungen,
plus **CSV-Export** für Tabellenkalkulationen.

---

## Entwicklung

```bash
npm install
npm run dev        # Entwicklungsserver auf http://localhost:5173/Lern-Tracker/
npm test           # Unit-Tests (Datum, Statistik, Sync-Merge, Palette)
npm run build      # Typprüfung + Produktionsbuild nach dist/
npm run preview    # gebaute App lokal ansehen
```

Ein Push auf `main` baut und veröffentlicht automatisch über GitHub Actions
(siehe [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)).

### Aufbau

```
src/
├─ data/          Datenmodell, IndexedDB, Store, Sync
│  ├─ sync/       Supabase-Client, Konfiguration, Merge-Logik
│  └─ google/     Google-Anmeldung und Kalender-API (nur lesend)
├─ lib/           Datums-, Format-, Statistik- und Palettenfunktionen (rein, getestet)
├─ charts/        eigene SVG-Diagramme: Balken/Trend, Verteilungsbalken, Heatmap, Ring
├─ components/    Dialoge, Timer, Listen, Editoren
└─ views/         die sechs Bildschirme
```

Die Rechenkerne liegen bewusst in `src/lib` als reine Funktionen — deshalb sind
Wochengrenzen, Zeitumstellung, Serien, Prognosen und die Konfliktauflösung des
Syncs direkt testbar, ohne Oberfläche.

**Farben:** Fächer bekommen keinen freien Farbwert, sondern einen Slot aus einer
achtstelligen, auf Farbfehlsichtigkeit geprüften Palette (`src/lib/palette.ts`).
Jeder Slot hat eine eigene Fassung für helles und dunkles Design. Im
Verteilungsbalken werden die Flächen in Palettenreihenfolge angeordnet, damit
kritische Nachbarschaften (Orange neben Gelb) gar nicht erst entstehen.

### Service Worker

Der Service Worker wird beim Build aus `src/sw-template.js` erzeugt und mit der
Liste der tatsächlich gebauten Dateien gefüllt (siehe `vite.config.ts`).
Seitenaufrufe gehen erst ans Netz und fallen offline auf die gespeicherte
Startseite zurück; eigene Dateien kommen aus dem Cache und werden im
Hintergrund erneuert. Fremde Anfragen — also Supabase — fasst er nicht an.

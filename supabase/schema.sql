-- =====================================================================
-- Lern-Tracker — Datenbankschema für Supabase
--
-- Einmal im SQL-Editor des Projekts ausführen (Dashboard → SQL Editor →
-- New query → einfügen → Run). Das Skript ist wiederholbar: ein zweiter
-- Lauf ändert nichts.
--
-- Sicherheitsmodell: Jede Zeile gehört einem Konto (user_id). Row-Level-
-- Security lässt ausschließlich das eigene Konto an die eigenen Zeilen.
-- Der anon-Key darf deshalb öffentlich im Browser stehen — ohne Login
-- kommt man an keine Daten.
-- =====================================================================

-- ---------------------------------------------------------------- Fächer
create table if not exists public.subjects (
  id                  uuid        primary key,
  user_id             uuid        not null references auth.users (id) on delete cascade,
  name                text        not null,
  color_slot          integer     not null default 1,
  weekly_goal_minutes integer     not null default 180,
  sort_order          integer     not null default 0,
  archived            boolean     not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz
);

-- -------------------------------------------------------------- Einträge
create table if not exists public.sessions (
  id          uuid        primary key,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  subject_id  uuid        not null,
  date        date        not null,
  minutes     integer     not null default 0,
  topic       text        not null default '',
  note        text        not null default '',
  focus       integer,
  source      text        not null default 'manual',
  started_at  timestamptz,
  ended_at    timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint sessions_minutes_positive check (minutes >= 0),
  constraint sessions_focus_range check (focus is null or focus between 1 and 5)
);

-- Kein Fremdschlüssel auf subjects: Einträge sollen ein gelöschtes Fach
-- überleben, damit alte Statistiken nicht verschwinden.

-- ----------------------------------------------------------- Einstellungen
-- Genau eine Zeile pro Konto, deshalb ist user_id hier der Primärschlüssel.
create table if not exists public.settings (
  user_id             uuid        primary key references auth.users (id) on delete cascade,
  id                  text        not null default 'singleton',
  display_name        text        not null default '',
  -- Altbestand: wird nicht mehr gelesen, dient nur noch als Quelle für die
  -- Umstellung auf daily_goals weiter unten.
  daily_goal_minutes  integer     not null default 90,
  pomodoro_work       integer     not null default 25,
  pomodoro_break      integer     not null default 5,
  pomodoro_long_break integer     not null default 15,
  pomodoro_cycle      integer     not null default 4,
  theme               text        not null default 'system',
  updated_at          timestamptz not null default now()
);

-- Nachträglich ergänzte Spalten, damit ein erneuter Lauf auch eine ältere
-- Datenbank auf den aktuellen Stand bringt.
alter table public.settings add column if not exists display_name text not null default '';

-- Ein Ziel je Wochentag, Montag zuerst. In zwei Schritten, damit ein bereits
-- gesetztes Tagesziel nicht vom Standardwert überschrieben wird: erst die
-- Spalte ohne Zwang anlegen, dann aus dem alten Einzelwert befüllen, dann
-- festzurren. Ein zweiter Lauf findet keine leeren Zeilen mehr und ändert
-- nichts.
alter table public.settings add column if not exists daily_goals integer[];

update public.settings
   set daily_goals = array_fill(coalesce(daily_goal_minutes, 90), array[7])
 where daily_goals is null;

alter table public.settings alter column daily_goals set default '{90,90,90,90,90,90,90}';
alter table public.settings alter column daily_goals set not null;

-- Der laufende Timer, damit iPad und iMac denselben zeigen. Übertragen werden
-- nur Zeitstempel; die Restzeit rechnet jedes Gerät selbst aus. Null heißt:
-- gerade läuft keiner.
alter table public.settings add column if not exists timer jsonb;

-- ------------------------------------------------------------------ Aufgaben
create table if not exists public.tasks (
  id          uuid        primary key,
  user_id     uuid        not null references auth.users (id) on delete cascade,
  title       text        not null default '',
  subject_id  uuid,
  status      text        not null default 'open',
  priority    text        not null default 'normal',
  due         date,
  note        text        not null default '',
  sort_order  integer     not null default 0,
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint tasks_status_known check (status in ('open', 'doing', 'done')),
  constraint tasks_priority_known check (priority in ('low', 'normal', 'high'))
);

-- ------------------------------------------------------------------- Termine
-- source/external_id sind für einen späteren Abgleich mit einem fremden
-- Kalender da: 'local' gehört dieser App, alles andere wird von dort
-- geholt und hier nur angezeigt.
create table if not exists public.events (
  id                uuid        primary key,
  user_id           uuid        not null references auth.users (id) on delete cascade,
  title             text        not null default '',
  date              date        not null,
  start_time        text,
  end_time          text,
  kind              text        not null default 'other',
  subject_id        uuid,
  location          text        not null default '',
  note              text        not null default '',
  source            text        not null default 'local',
  external_id       text,
  external_calendar text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  constraint events_kind_known check (kind in ('exam', 'deadline', 'lesson', 'other'))
);

-- Derselbe fremde Termin darf nur einmal ankommen, sonst legt jeder Abgleich
-- eine weitere Kopie an.
create unique index if not exists events_external_idx
  on public.events (user_id, source, external_id)
  where external_id is not null;

-- ------------------------------------------------------------------ Indizes
-- Der Sync fragt immer „was ist seit X neu?“ — genau dafür diese Indizes.
create index if not exists subjects_sync_idx on public.subjects (user_id, updated_at);
create index if not exists sessions_sync_idx on public.sessions (user_id, updated_at);
create index if not exists sessions_date_idx on public.sessions (user_id, date);
create index if not exists tasks_sync_idx on public.tasks (user_id, updated_at);
create index if not exists events_sync_idx on public.events (user_id, updated_at);
create index if not exists events_date_idx on public.events (user_id, date);

-- -------------------------------------------------------- Row-Level-Security
alter table public.subjects enable row level security;
alter table public.sessions enable row level security;
alter table public.settings enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['subjects', 'sessions', 'settings', 'tasks', 'events'] loop
    execute format('drop policy if exists own_rows_select on public.%I', t);
    execute format('drop policy if exists own_rows_insert on public.%I', t);
    execute format('drop policy if exists own_rows_update on public.%I', t);
    execute format('drop policy if exists own_rows_delete on public.%I', t);

    execute format(
      'create policy own_rows_select on public.%I for select using (user_id = auth.uid())', t);
    execute format(
      'create policy own_rows_insert on public.%I for insert with check (user_id = auth.uid())', t);
    execute format(
      'create policy own_rows_update on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format(
      'create policy own_rows_delete on public.%I for delete using (user_id = auth.uid())', t);
  end loop;
end
$$;

-- --------------------------------------------------------- Tabellenrechte
-- Row-Level-Security entscheidet, WELCHE Zeilen jemand sieht. Davor liegt
-- aber noch die klassische Postgres-Rechtevergabe, die entscheidet, ob die
-- Tabelle überhaupt angefasst werden darf. Neue Supabase-Projekte vergeben
-- diese Rechte nicht mehr von selbst — ohne den folgenden Block scheitert
-- jeder Zugriff mit "permission denied for table …", auch angemeldet.
--
-- Nur die Rolle "authenticated" bekommt Rechte. "anon" (nicht angemeldet)
-- bleibt außen vor: zwei Schlösser statt einem.
grant usage on schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['subjects', 'sessions', 'settings', 'tasks', 'events'] loop
    execute format(
      'grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end
$$;

-- ------------------------------------------------- Google: Dauer-Zugang
-- Hier liegt der Dauer-Zugang (Refresh-Token) zu Google Kalender, damit die
-- App sich nicht stündlich neu anmelden muss. Er wird von der Edge Function
-- `google-token` geschrieben und gelesen — von sonst niemandem.
--
-- Deshalb steht hier bewusst KEINE Policy und KEIN Recht für "anon" und
-- "authenticated". Kopierte man die Policies der anderen Tabellen, bekäme
-- jeder angemeldete Browser, auch dieser, den Schlüssel zum Kalender in die
-- Hand. So kommt nur die Funktion mit dem Dienstschlüssel heran.
create table if not exists public.google_tokens (
  user_id       uuid        primary key references auth.users (id) on delete cascade,
  refresh_token text        not null,
  scope         text        not null default '',
  updated_at    timestamptz not null default now()
);

alter table public.google_tokens enable row level security;

revoke all on public.google_tokens from anon, authenticated;
grant select, insert, update, delete on public.google_tokens to service_role;

-- ------------------------------------------------- Abgelegte Prüfungstabelle
-- Die Prüfungsfunktion gibt es nicht mehr. Die Tabelle wird hier nicht
-- angelegt; eine aus einer früheren Fassung bleibt aber bestehen, bis sie
-- jemand von Hand entfernt. Das Löschen ist endgültig, deshalb steht es
-- auskommentiert hier und läuft nicht einfach mit:
--
--   drop table if exists public.exams;

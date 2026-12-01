# Live updates: ideas from Supabase Realtime

Ideas, not a plan (2026-11-30). They come from comparing our live-events socket with Supabase
Realtime. None of them is needed for one person on one server today. Each one is worth doing when
the problem it solves starts to show.

## Where we are

- **Events come from app code, not the database.** `publishLiveEvent()`
  (`server/src/services/live-events.ts`) is called from about 30 places, most of them through
  `logActivity` (`server/src/services/activity-log.ts`). A write that skips both emits nothing: a
  direct SQL fix, a migration, or a code path that forgets to log.
- **The bus is an in-memory `EventEmitter`** in one Node process. Event IDs are a counter that
  restarts at 0 on every boot.
- **Events are thin notices.** Most carry only IDs, and the UI refetches over HTTP
  (`invalidateForEvent` in `ui-new/src/lib/live-events.tsx`). Run logs and run events carry
  content.
- **Nothing is replayed.** A reconnect, a return to the tab, or a `live.resync` refetches every
  open query.
- **Every event is checked for every socket** (`visibleEvent` in
  `server/src/realtime/live-events-ws.ts`), and the checks read the database. Supabase's Postgres
  Changes works the same way and moved away from it at scale.
- **About 70 UI queries also poll** (`refetchInterval`), mostly while something is in progress.

Supabase starts from the database's log instead: every committed write becomes an event. Its
recommended pattern today is a trigger that writes to a messages table, which then fans out to
subscribers. It keeps the messages for 3 days, and a reconnecting client can ask for the ones it
missed ("Broadcast Replay", alpha).

## Ideas

### 1. Catch up from where the client left off

Today a reconnect refetches every open query. Instead, the client could keep the position of the
last event it saw and ask for everything after it. It refetches only what changed, and falls back
to a full refresh when the gap is too old.

- `activity_log` is already a stored record of almost every change, but it can't serve as that
  position yet. Its `id` is a random UUID, and two entries can share a `created_at`, which doesn't
  follow commit order either. It needs a monotonic sequence: a `bigserial` column, or a separate
  event table with one.
- The socket would send that sequence as the event ID instead of the in-memory counter. The
  counter's restart on every boot would then stop mattering too.
- An entry can be written but not yet committed when a later one is read, so the catch-up read
  should lag a little behind the newest entry. Supabase gets this for free by reading committed
  changes from the WAL.

### 2. Let the database emit events

This catches writes that skip `logActivity`, and doesn't depend on every code path remembering to
call it. The options, cheapest first:

- **`LISTEN/NOTIFY`:** a trigger on the tables the UI cares about (`issues`, `agents`,
  `heartbeat_runs`, …) calls `pg_notify` with the table, ID and company. One dedicated server
  connection `LISTEN`s and republishes to the `EventEmitter`. NOTIFY is delivered only on commit,
  carries at most 8 KB, and is lost while nobody is listening, so it pairs with idea 1 for gaps.
  The dormant native runtime already uses `pg_notify`
  (`server/src/services/heartbeat-run-events.ts`).
- **An outbox table:** triggers insert rows into an `events` table with a sequence. The server
  reads them in order and fans them out. This gives idea 1's position for free, and survives
  restarts.
- **Logical replication** (what Supabase does): reading the WAL directly. It's the most complete,
  but needs `wal_level=logical`, a replication slot to manage, and a guard against WAL piling up.
  It's too heavy for us.

Whichever is used, events should stay thin (table, ID, company, action), so permission checks and
reads still go through the HTTP routes.

### 3. More than one server process

Ideas 1 and 2 also remove the single-process limit: every process listens to the same channel or
reads the same outbox. This matters only if we ever run more than one server process.

### 4. Cheaper permission checks, if it ever matters

Today the cost of checks grows with sockets × events. Supabase's Broadcast checks once, when a
client joins a channel, then sends to everyone on it. The same idea here: split the socket into
topics (company, task, run) and authorize when a client subscribes, not per event. The run
transcripts already work this way (`live.interests`). This is irrelevant with one user.

### 5. Fewer polls

With ideas 1 and 2, more state changes reach the socket, so some of the conditional polls could
become events: workspace operations, status cards, AI summaries, the run modal. Do this one poll at
a time, wherever a missed update has caused a bug.

## Not worth copying

- **Sending full rows in events:** it would move permission filtering into the socket, and it's
  why Supabase's delete events skip row-level security. Thin notices plus a refetch suit us better.
- **Presence and client-to-client broadcast:** we have no use for them with one user.

## Sources

- [Supabase Realtime architecture](https://supabase.com/docs/guides/realtime/architecture)
- [Postgres Changes: scaling and limits](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/realtime/postgres-changes.mdx)
- [Broadcast from Database](https://supabase.com/blog/realtime-broadcast-from-database)
- [Broadcast Replay](https://supabase.com/blog/realtime-broadcast-replay)

# The simcluster consumer

A small Node program that watches Bluesky's Jetstream for every Bluesky record made by the cluster's accounts and keeps what it sees in Supabase, in a schema of its own called `simcluster`. It is meant to run all the time on a server (a DigitalOcean droplet, say). The site reads the tables with the public key; only the consumer writes.

`docs/consumer.md` says what is stored, how the site can read it, and what the numbers can't tell you. This file is about setting it up and keeping it running.

It needs Node 22.18 or newer, because it runs its TypeScript as it is, and nothing from npm. Ubuntu's own `nodejs` package is older than that; NodeSource's packages or nvm have current versions. It does need the rest of this repository beside it: the saved graph in `static/graph/` and the Map's community code in `src/lib/map/networkCommunities.ts`, which it uses to give each account the community and subgroup the Map draws it in.

```
consumer/
  main.ts            the commands
  lib/
    consumer.ts      the running program: the stream, the clock, the labeler, the daily read
    jetstream.ts     sockets to Jetstream, one per lane of 150 accounts
    parse.ts         Jetstream's messages into rows: what each record is, and whom it is about
    members.ts       who is in the cluster, from the labeler mods.ver.ooo
    seed.ts          communities and subgroups, from the saved graph
    backfill.ts      reading follows, blocks, the last week's records and Crossings opt-outs from each account's PDS
    crossings.ts     Crossings, the game on the Map: calls its clock every minute
    push/            push notifications: encrypting and sending, proofs, what each says (docs/push.md)
    dm/              messages on Bluesky: the account's session, what each says, STOP (docs/messages.md)
    store.ts         Supabase's Data API (PostgREST), over fetch
    net.ts           DID documents, handles, listing a repo's records
    config.ts        settings, from the environment
  sql/
    001_simcluster.sql   the schema: tables, views, the functions the consumer calls
    002_status_where.sql for a schema made before 20 December 2026: see Setting it up, step 1
    003_crossings.sql    Crossings, the game on the Map: optional, see docs/crossings.md
    004_push.sql         push notifications: optional, see docs/push.md
    005_pulse_fresh.sql  for a schema made before 23 December 2026: see Setting it up, step 1
    006_dm.sql           messages on Bluesky: after 004, see docs/messages.md
    007_notice_kinds.sql finer choices for both, rooms with something new, and digests: after 006, see docs/push.md
    008_reports.sql      reports from members, for admins and moderators: after 007, see docs/push.md
    009_seen_there.sql   a message is dropped only for writing in the room it is about: after 008, see docs/messages.md
    010_news_counts.sql  how much is new in a room, and what: after 009, see docs/push.md
    011_dm_pace.sql      how often messages on Bluesky go, by what they are about: after 010, see docs/messages.md
    012_history.sql      who was in which group and when, and what each account did each day: see docs/consumer.md
    013_site_usage.sql   how much the site's rooms are used, as totals: see docs/usage.md
    014_closeness_apart.sql   for a schema made before 1 January 2027: see Setting it up, step 1
    test.sql             checks for it, on a local Postgres
    test_crossings.sql   checks for 003, on a local Postgres
    test_push.sql        checks for 004, on a local Postgres
    test_dm.sql          checks for 006, on a local Postgres
    test_notice_kinds.sql   checks for 007, on a local Postgres
    test_reports.sql     checks for 008, on a local Postgres
    test_seen_there.sql  checks for 009, on a local Postgres
    test_news_counts.sql   checks for 010, on a local Postgres
    test_dm_pace.sql     checks for 011, on a local Postgres
    test_history.sql     checks for 012, on a local Postgres
    test_site_usage.sql  checks for 013, on a local Postgres
    where.ts             finds updates and deletes with no where, for the unit tests
    roles.sql            Supabase's roles, for that local Postgres only
  droplet/
    deploy.sh        puts a commit live on the droplet
    ci-deploy.sh     the only thing GitHub Actions can ask the droplet to run
  simcluster-consumer.service   a systemd unit
  .env.example
```

## Setting it up

### 1. The schema

Run `consumer/sql/001_simcluster.sql` once, as a whole, in the project's SQL editor (or with the Supabase MCP's `apply_migration`). It runs in one transaction and creates everything under `simcluster`: it touches no other schema. It is not written to run twice; to start again, `drop schema simcluster cascade` first, which deletes everything the consumer has stored.

A schema made before 20 December 2026 needs `consumer/sql/002_status_where.sql` as well. Supabase refuses an `update` or `delete` without a `where` from the Data API, inside functions too, and the first version had nine. A plain local Postgres doesn't, so a unit test reads the files for them instead.

A schema made before 23 December 2026 needs `consumer/sql/005_pulse_fresh.sql` too. It changes one function, the pulse, so that its `fresh` is false when the stream, or a lane of it, has stopped and not only when the consumer has.

A schema made before 1 January 2027 needs `consumer/sql/014_closeness_apart.sql` too, before the consumer that comes with it starts. It takes the day's closeness out of `simcluster.tick()`, gives it a function of its own, `simcluster.closeness_tick()`, and makes it quicker (`docs/consumer.md`, "A slow count that stopped the rest", has why). It changes no table and counts nothing itself. If closeness has fallen behind, the consumer goes back for the days it missed, up to six of them, so have both the file and that consumer in within six days of the first one missed.

`consumer/sql/003_crossings.sql` adds Crossings, the game on the Map, and can be run then or any time later. `docs/crossings.md` has what it does and how to run a season.

`consumer/sql/004_push.sql` adds push notifications, and can also be run any time. They need VAPID keys as well: `docs/push.md`, "Setting it up", has the steps.

`consumer/sql/006_dm.sql` adds messages on Bluesky, after 004. They need an account to send from: `docs/messages.md`, "Setting it up", has the steps.

`consumer/sql/007_notice_kinds.sql` lets someone choose each kind of push or message on its own, and ask for everything in a room or for a digest (`docs/push.md`, "What a device can ask for"). It goes in after 006.

`consumer/sql/008_reports.sql` lets the group's admins and moderators be told that something was reported (`docs/push.md`, "Reports"). It goes in after 007.

`consumer/sql/009_seen_there.sql` changes when a message about someone is dropped as already seen: when they write in the room it is about, and not in any room (`docs/messages.md`, "How it works"). It goes in after 008.

`consumer/sql/010_news_counts.sql` counts what is new in each room, for whoever asked for everything in it or for a digest (`docs/push.md`, "Everything in a room"). It goes in after 009.

`consumer/sql/011_dm_pace.sql` has messages on Bluesky about someone, or about the rooms, go three times a day at most, and drops what they have been on the site to see (`docs/messages.md`, "What someone sees"). It also changes what some people have ticked: whoever has exactly what was ticked for them to begin with gets replies and poll comments too (`docs/push.md`, "What a device can ask for"). It goes in after 010.

`consumer/sql/012_history.sql` keeps who was in which group and when, and a row a day for each account (`docs/consumer.md`, "Looking back"). It needs only 001. When it goes in it fills the days `events` still has, about the last six, so each day it waits is a day of accounts' counts lost.

`consumer/sql/013_site_usage.sql` counts how often the site's rooms are opened and how much is written in them, as totals (`docs/usage.md`). It goes in after 010.

Then add `simcluster` to **Exposed schemas** under Project Settings → Data API, and save. Until then the Data API answers every request for the schema with an error, and the consumer stops at start with a message saying so.

What the schema allows:

- Anyone with the project's public (anon) key can read every table and view of 001's and 012's, and call `simcluster.pulse()`. Row level security is on for every table, with one policy each: read, for `anon` and `authenticated`. The tables of 004, 006, 007 and 013 have no such policy and can't be read with it.
- Only the service role can write, and only the service role can call the functions that write (`ingest`, `tick` and the rest).

### 2. The settings

```sh
cp consumer/.env.example consumer/.env
```

Fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API Keys). A secret key (`sb_secret_…`) works in place of the legacy service role key, as `SUPABASE_SECRET_KEY`. Either one bypasses row level security, so it stays on the server and out of the site. The other settings in the file are commented out at their defaults.

`COLLECTIONS` says which records to keep: collection names, or prefixes ending in `.*`, separated by commas. It is `app.bsky.*`, every Bluesky record, unless set. To add an app, add it to the list (`COLLECTIONS=app.bsky.*,fm.teal.*`) and restart. The list has to cover `app.bsky.graph.follow` and `app.bsky.graph.block`; the consumer won't start otherwise. Each new list is logged in `simcluster.coverage` with the time it took effect. `net.simcluster.optout`, the record that opts someone out of Crossings, is always added to the list, whatever it says.

### 3. A first run, by hand

```sh
node --env-file=consumer/.env consumer/main.ts
```

On an empty schema it:

1. writes the 537 accounts in the saved graph, with their communities and subgroups;
2. reads the labeler's labels in full (about 50 pages) and records who has which;
3. opens the stream from 36 hours back, which is about as far as Jetstream keeps;
4. reads every account's follows and blocks from its own PDS, and its posts, reposts and likes from the last 7 days, so the charts have a week behind them from the start;
5. rolls up the days the backfill covered.

In testing, against a local copy of the schema, the 36 hours of stream replayed in about two minutes while the backfill ran beside it, and the backfill took about four minutes. A droplet writing to Supabase over the internet will be slower, since each write is a round trip.

Stop it with Ctrl-C. It writes what it is holding before it exits, and the next start carries on from where it stopped.

### 4. Running it for good

`consumer/simcluster-consumer.service` is a systemd unit. It expects the repository at `/opt/simcluster`, a user called `simcluster` to run as, and Node at `/usr/bin/node`; change those lines if yours differ.

```sh
sudo useradd --system --home /opt/simcluster --shell /usr/sbin/nologin simcluster
sudo git clone https://github.com/dame-is/simcluster /opt/simcluster
sudo cp /opt/simcluster/consumer/.env.example /opt/simcluster/consumer/.env   # and fill it in
sudo chown -R simcluster: /opt/simcluster
sudo chmod 600 /opt/simcluster/consumer/.env
sudo cp /opt/simcluster/consumer/simcluster-consumer.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now simcluster-consumer
journalctl -u simcluster-consumer -f
```

While it ran in testing, the process used 170 to 180 MB of memory during the backfill and under a quarter of one CPU. A droplet with 1 GB of memory should be enough. It writes nothing to disk; its log goes to the journal.

## Keeping it running

**Where is it?** `node --env-file=consumer/.env consumer/main.ts status` prints the status row (the cursor, the heartbeat, when the graph was last read) and the current pulse. The same row is `simcluster.status` in the table editor. If `heartbeat_at` is more than a few minutes old, the consumer is not running or can't reach Supabase. If `sampled_through` is more than ten minutes behind, or `rolled_through` or `closeness_through` more than a day, calls to the clock are failing, and the log says with what. If the heartbeat is fresh but `seen_us` (microseconds since 1970) is more than an hour old, the consumer is running and at least one of its lanes isn't bringing anything, and the pulse's `fresh` is false: `journalctl -u simcluster-consumer` says what the lanes are doing. A restart picks the stream up again from the cursor, on the first host in `JETSTREAM_HOSTS`, so it doesn't help by itself if that host is the trouble.

**Updating.** A push to `main` that touches the consumer goes live by itself: see Deploying. Without that set up, `git pull`, then `sudo systemctl restart simcluster-consumer`. If a new version changes the schema, the change comes as a new numbered file in `consumer/sql/`, to run before restarting.

**When the saved graph is rebuilt**, a deploy writes the accounts' new communities and subgroups. By hand, run `node --env-file=consumer/.env consumer/main.ts seed`. Accounts no longer in the file keep their row but lose their community.

**Away for a while.** Jetstream keeps about 36 hours. Back within that, the consumer replays what it missed and nothing is lost. Away for longer, it starts from as far back as Jetstream goes and records the stretch it could not replay in `simcluster.outages`; no activity samples are taken across it. Follows and blocks made or undone in the gap are caught by the next daily read. One made in the gap is stored at the time its record says it was made; one undone in the gap is stored at the time the read noticed it was gone, since a deleted record leaves no date behind.

**Other commands:**

```sh
node --env-file=consumer/.env consumer/main.ts backfill   # read every account's follows, blocks and last week's records now
node --env-file=consumer/.env consumer/main.ts reconcile  # read every account's follows and blocks now (the daily read)
node --env-file=consumer/.env consumer/main.ts labels     # read the labeler in full now
node --env-file=consumer/.env consumer/main.ts tick       # take samples, roll up days, prune and take a day of closeness, once
```

`backfill`, `reconcile` and `labels` can run while the service runs: what they write is keyed so that writing it twice stores it once. `tick` is for testing; the service already runs it every minute.

## Deploying

`.github/workflows/consumer.yml` runs the consumer's tests on every branch that touches it. On `main`, once they pass, it asks the droplet to deploy the commit. The droplet then:

1. fetches the commit from GitHub itself, and moves `/opt/simcluster` to it;
2. restarts the service if `main.ts` or `lib/` changed (tests don't count), and leaves it alone if not;
3. waits up to three minutes for the new process to start, write to Supabase and move its cursor, and goes back to the commit before if it doesn't;
4. runs `seed` if the saved graph, or the code that works out the communities, changed.

A restart loses nothing: the consumer carries on from its cursor.

Two things are never done for you, and a deploy that needs one stops before changing anything, with a red run that says what to do:

- **A new migration.** Apply the file in Supabase. Then open Actions → Consumer → Run workflow, and give its name (`003_x.sql`) under `migration`. That notes it as applied and deploys. Until then later pushes wait too, so nothing runs against a schema it doesn't fit.
- **A changed systemd unit.** Read it, copy it to `/etc/systemd/system/` on the droplet, run `systemctl daemon-reload`, and run the workflow again.

**To roll back**, run the workflow with an older commit's full SHA. To stop the consumer, `systemctl stop simcluster-consumer` on the droplet: deploys then update its code and leave it stopped.

On the droplet, `/opt/simcluster-deploy/deploy.sh [commit]` does the same by hand, for any branch, and `/opt/simcluster-deploy/deploys.log` has a line for each deploy.

### What a push to main can do

The service role key in `.env` reads and writes the whole Supabase project, and the consumer runs with it. So anyone who can change the consumer on `main` can use that key.

That is as far as it goes on the droplet. The GitHub key is pinned to `ci-deploy.sh`, which takes only a commit on `main`. What comes from the repository runs as the user `simcluster`. The two scripts run as root, so the droplet has its own copies in `/opt/simcluster-deploy`, owned by root. A push doesn't change those: after editing them here, read the change and copy them over.

### Setting it up

On the droplet, as root, with the consumer already running from `/opt/simcluster`:

```sh
install -d -m 755 /opt/simcluster-deploy
install -m 755 /opt/simcluster/consumer/droplet/*.sh /opt/simcluster-deploy/
ls /opt/simcluster/consumer/sql | grep '^[0-9]' > /opt/simcluster-deploy/applied   # if they all have been
ssh-keygen -t ed25519 -N '' -C 'github-actions-deploy dame-is/simcluster' -f /root/simcluster-actions-key
echo "restrict,command=\"/opt/simcluster-deploy/ci-deploy.sh\" $(cat /root/simcluster-actions-key.pub)" >> /root/.ssh/authorized_keys
```

Then save the private half, `/root/simcluster-actions-key`, as the repository secret `DROPLET_DEPLOY_KEY` (Settings → Secrets and variables → Actions) and delete the file. Without the secret the workflow only runs the tests.

## What it does while running

| Every      | What                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| second     | writes what came in on the stream, in batches of up to 500 rows, and moves the cursor                   |
| 30 seconds | looks up handles and hosts again for accounts the stream said changed identity                          |
| minute     | the clock (`simcluster.tick()`): activity samples, day roll-ups, pruning                                |
| minute     | closeness (`simcluster.closeness_tick()`): a day of it, when one is due                                 |
| minute     | Crossings (`simcluster.crossings_tick()`), once 003 is in: new crossings and opt-outs                   |
| 3 seconds  | push, once 004 and the keys are in: relays from the rooms, checked, sent and (with 013) counted         |
| 5 seconds  | push: proofs that a device is someone's, checked                                                        |
| 15 seconds | push: Bluesky replies, quotes, mentions and follows by the cluster, for devices that want them          |
| minute     | push: new announcements, for every device that wants them                                               |
| minute     | push, once 007 is in: rooms with something new and digests, for devices that asked for them             |
| 2 minutes  | asks the labeler for labels newer than the last it saw                                                  |
| 6 hours    | reads the labeler in full, in case a label was taken off without a negation to say so                   |
| day        | from 04:00 UTC, reads every account's follows and blocks from its PDS (`RECONCILE_HOUR_UTC` changes it) |

When someone gains or loses a label, the consumer closes its sockets and opens new ones with the new list of accounts, from the stored cursor; Jetstream v2 has no way to change the accounts on an open socket. A new account's follows and blocks are read from its PDS soon after.

A lane whose socket closes or fails tries the same host again, then the other. One that hears nothing for ten minutes lets go of its socket and goes to the other host, without waiting for the socket to say it has closed: when the other end has died, Node never says so. One that is more than ten minutes behind waits only half a minute, since it should be hearing its replay, and goes back to waiting ten if the other host stops at the same place.

If writes fall behind and 100,000 rows are waiting, it closes the stream until they are written, then opens it again from the cursor. Old records sent again in bulk (an account importing an archive, say) are dropped before they wait, apart from follows and blocks, so in testing a burst of at least 30,000 old likes from one account no longer filled the queue.

Other servers are read within limits (`consumer/lib/net.ts`). A DID document is read only over https from a public host name, without following a redirect, and up to 256 KB; an account's own server has to be https on a public host name too, its redirects aren't followed either, and a page of its records is read up to 8 MB. A handle's own file is read up to 2 KB and any other answer up to 16 MB, and a server that asks the consumer to wait is waited for five minutes at most. Reading one account may take half an hour in all, 500,000 records of each kind, and 16 million characters of follows and blocks. An account that goes past any of these, or whose list can't be read to its end, counts as a failed read by itself, and what was stored for it stays as it was.

## Testing

```sh
npx vitest run consumer
```

runs the unit tests: parsing, lanes and reconnecting, labels, reading other servers (which addresses, how long and how much), the daily read when one account can't be read to its end, a check that the subgroups come out the same as the Map's, and two on the migrations: that none has an `update` or `delete` without a `where`, and that each revokes the functions it creates.

The SQL has its own checks, for a local Postgres (not Supabase):

```sh
dropdb --if-exists sc_test; createdb sc_test
psql -q -d sc_test -f consumer/sql/roles.sql   # complains harmlessly if the roles exist
psql -q -v ON_ERROR_STOP=1 -d sc_test -f consumer/sql/001_simcluster.sql -f consumer/sql/test.sql
```

It ends with `simcluster schema: all checks passed`, or stops at the first check that fails. The checks for 001 and for everything after it pass with 014 in too. Crossings has its own, run on 001 and 003 together; `docs/crossings.md` has the commands. Push has its own too, on 001 and 004:

```sh
dropdb --if-exists sc_push; createdb sc_push
psql -q -d sc_push -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_push -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/test_push.sql
```

It ends with `push: all checks passed`. Messages have theirs, on 001, 004 and 006:

```sh
dropdb --if-exists sc_dm; createdb sc_dm
psql -q -d sc_dm -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_dm -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/test_dm.sql
```

It ends with `messages: all checks passed`. The finer choices have theirs, on 007 as well:

```sh
dropdb --if-exists sc_kinds; createdb sc_kinds
psql -q -d sc_kinds -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_kinds -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/007_notice_kinds.sql -f consumer/sql/test_notice_kinds.sql
```

It ends with `kinds: all checks passed`. The checks for push and for messages pass with 007 in too. Reports have theirs, on 008 as well:

```sh
dropdb --if-exists sc_reports; createdb sc_reports
psql -q -d sc_reports -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_reports -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql -f consumer/sql/test_reports.sql
```

It ends with `reports: all checks passed`. The other three pass with 008 in too. What is dropped as already seen has its own, on 009 as well:

```sh
dropdb --if-exists sc_seen; createdb sc_seen
psql -q -d sc_seen -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_seen -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql -f consumer/sql/009_seen_there.sql -f consumer/sql/test_seen_there.sql
```

It ends with `seen there: all checks passed`. The other four pass with 009 in too. How much is new in a room has its own, on 010 as well:

```sh
dropdb --if-exists sc_counts; createdb sc_counts
psql -q -d sc_counts -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_counts -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql -f consumer/sql/009_seen_there.sql -f consumer/sql/010_news_counts.sql -f consumer/sql/test_news_counts.sql
```

It ends with `counts: all checks passed`. The other five pass with 010 in too. How often messages go has its own, on 011 as well:

```sh
dropdb --if-exists sc_pace; createdb sc_pace
psql -q -d sc_pace -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_pace -f consumer/sql/001_simcluster.sql -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql -f consumer/sql/009_seen_there.sql -f consumer/sql/010_news_counts.sql -f consumer/sql/011_dm_pace.sql -f consumer/sql/test_dm_pace.sql
```

It ends with `pace: all checks passed`. Push's pass with 011 in too. The other five don't, since they check that a message goes at the pace before it, so run those without it.

The history has its own, which load 012 themselves:

```sh
dropdb --if-exists sc_history; createdb sc_history
psql -q -d sc_history -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_history -f consumer/sql/001_simcluster.sql -f consumer/sql/test_history.sql
```

It ends with `history: all checks passed`. The site's use has its own, on 001 and 013:

```sh
dropdb --if-exists sc_usage; createdb sc_usage
psql -q -d sc_usage -f consumer/sql/roles.sql
psql -q -v ON_ERROR_STOP=1 -d sc_usage -f consumer/sql/001_simcluster.sql -f consumer/sql/013_site_usage.sql -f consumer/sql/test_site_usage.sql
```

It ends with `usage: all checks passed`. The checks for 001, 003, 004, 010 and 011 pass with both in too.

To run the whole consumer against a local database, put [PostgREST](https://postgrest.org) in front of it with `db-schemas = "simcluster"` and `db-anon-role = "anon"`, and set `SUPABASE_REST_URL` (for example `http://localhost:3000`) in place of `SUPABASE_URL`, with a JWT for the role `service_role` signed with PostgREST's `jwt-secret` as the key.

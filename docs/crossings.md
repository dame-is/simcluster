# Crossings

A game played across the borders between the Map's three communities. Written 20 December 2026, before any season has run, so nothing here has been tried with real activity yet. The page is at `/map/crossings`, linked from the Map's header.

## How it plays

The teams are the Map's three communities, A, B and C, as the saved graph in `static/graph/` draws them. Between each pair of teams is a bridge: AB, AC and BC. The whole cluster builds the three bridges together, and each week the teams also race each other on turnout.

A **crossing** is one of these, between two accounts on different teams:

- **A reply exchange.** One replies to the other, and the other replies back, within seven days of each other. It counts in the week of the later reply.
- **A new mutual follow.** One follows the other while the other already follows them, and they weren't mutuals when the season started.

Likes, reposts, quotes and one-way follows don't count, and nor does anything between two people on the same team.

**Bridges.** Each pair of people counts once a season on their bridge, in the first week they cross. A pair who weren't mutuals when the season started lays two planks; a pair who were lays one. So a new mutual follow is always two planks, and an exchange between old mutuals is one. A season can set a target for each bridge.

**Turnout.** For each week, the share of each team that made at least one crossing that week, whether or not the pair had crossed before. The highest share wins the week. Shares rather than counts, because the teams are different sizes: 191, 253 and 93 accounts in the saved graph.

**The Lab.** An upvote on a Lab entry posted during the season, from someone on another team than the entry's maker, is one plank on the border between them. Only members can read the Lab, and the consumer can't, so each member's browser counts these from what it already holds and shows them under the bridges, apart from the totals. Votes carry no time, so what counts is when the entry was posted, not when it was voted on.

**Weeks** are seven-day blocks from the season's start, not calendar weeks. The last one can be short.

## Who plays

When a season is made, its roster is frozen from `simcluster.accounts`: every member (an account with either label) that has a community. Members who joined after the graph was saved have no community until the graph is rebuilt and `seed` is run, so they're free agents for that season: nothing they do counts, and the page tells them so. Re-seeding during a season doesn't change its roster.

### Opting out

Anyone can opt out from the Crossings page. The button writes a record to their own repo, `net.simcluster.optout` (`lexicons/net/simcluster/optout.json`). The first time, their server asks them to let the site make and delete records of that kind; signing in doesn't ask for it.

Each opt-out is a new record with its own key, and opting back in deletes all of them. A fixed key would not work: `events` keeps a record's making and deleting once per key, so a second opt-out under the same key within the week `events` holds would be dropped, and only the daily read would notice.

While they have one of those records:

- their crossings are deleted, so planks they laid come off the bridges, and the pairs they made go too;
- nothing they do is counted, and they're left out of their team's size;
- the Lab count in their own browser leaves them out. Other members' browsers can't see who opted out, so the Lab count there still includes them.

Deleting the records (the same button) opts them back in. Only what they do from then on counts; what happened while they were out stays uncounted, even for the other person in the pair.

The records are public, like everything in a repo, and the page says so. The consumer sees a new one or a deletion on the stream within seconds and acts on it at the next minute's tick. It also checks every account for them in the daily read, for anything the stream missed. An admin can opt someone out by hand too, with `simcluster.set_optout(did, true)`.

## What is kept and who can read it

`consumer/sql/003_crossings.sql` adds these to the `simcluster` schema:

| Table             | One row for                                               | Public read |
| ----------------- | --------------------------------------------------------- | ----------- |
| `seasons`         | each season: dates, targets, whether the site shows it    | yes         |
| `season_roster`   | each account on a season's teams                          | no          |
| `season_ties`     | each cross-team pair who were mutuals when a season began | no          |
| `crossings`       | each pair who crossed, per week                           | no          |
| `optouts`         | each account that opted out, and when it came back        | no          |
| `crossings_state` | how far the clock has read opt-out records                | no          |

The site reads `simcluster.crossings_board()`, which anyone can call. It returns team totals only: each team's size, each bridge's planks, pairs and new pairs per week, and each week's turnout per team. It names no account.

That keeps the game's own tables from adding to what the public key can read, but no more than that. The `events` table they're worked out from is readable with the public key under 001, so anyone can work out who replied to whom across a border for themselves. `docs/consumer.md` has ways to narrow what `events` shows, under privacy.

## Running it

### Once

1. Run `consumer/sql/003_crossings.sql` in the Supabase SQL editor, after 001 (and 002 where that applies). It runs in one transaction and only adds.
2. Put the new consumer on the droplet. A push to main deploys it (consumer/README.md, Deploying), but the first run after 003 lands stops with "Migration needed", because the droplet hasn't been told the migration is in. Once step 1 is done, open Actions → Consumer → Run workflow, leave the commit blank, and put `003_crossings.sql` under `migration`. That notes it as applied, deploys, and restarts the consumer. From then on it calls `simcluster.crossings_tick()` every minute. If the migration isn't in yet, it logs that once, asks again every hour, and starts counting when the function appears, without another restart. `COLLECTIONS` always includes `net.simcluster.optout` from now on, whatever it is set to.
3. Give the site the project's address and public key, at build time: `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the older anon key as `PUBLIC_SUPABASE_ANON_KEY`). On Vercel these are environment variables, and a new deployment picks them up. The build stops if it's given a secret or service-role key. Without them, the page says it isn't connected and shows the rules.

### A season

Make a season ahead of its start, in the SQL editor. Its teams are frozen when it's made; the pairs who are already mutuals are noted at the first tick after it starts.

```sql
-- A preseason, counted but not shown, to see what a week looks like.
select simcluster.start_season(
  'preseason-1', 'Preseason',
  '2026-12-22 17:00+00', '2027-01-05 17:00+00'
);

-- The first season, shown, with no targets yet.
select simcluster.start_season(
  'season-1', 'Season 1',
  '2027-01-05 17:00+00', '2027-02-02 17:00+00',
  p_shown => true
);

-- Targets once the preseason has given an idea of the pace. A null leaves a value as it is.
select simcluster.update_season('season-1', p_targets => '{"AB": 400, "AC": 200, "BC": 300}');
```

The page shows the season that is on, else the next one, else the last, among those marked shown. A hidden season still counts, so a preseason can run quietly and be shown later with `update_season(id, p_shown => true)`.

`crossings_board()` only shows seasons marked shown. For a hidden one, read the tables in the SQL editor, for example `select border, count(*) from simcluster.crossings where season = 'preseason-1' group by 1;`.

## What it can't do yet, and where it is rough

- **Deleted replies and unfollows** don't take planks back. Once a pair has crossed, it stays crossed for the season.
- **Ties at the start** come from `graph_records`, which keeps follows that are gone for 30 days. A season made, or started, long after its start date notes them less exactly.
- **The clock** reads what `events` gained since its last call, plus the last 10,000 rows again, so that rows a backfill wrote out of order aren't missed. A crossing written twice is stored once.
- **Opt-outs missed** while the consumer was down for longer than Jetstream keeps (about 36 hours) are caught at the next daily read, from 04:00 UTC.
- **Co-made Lab entries**, and Lab votes as a server-side count, aren't in this version. Votes in the rooms space are visible to members only, so the consumer would need to read the space as a member to count them.
- **Outsiders.** Only the 537 accounts are followed, so a reply from someone outside the cluster isn't seen at all. A reply from a member to someone outside is stored in `events`, but Crossings doesn't use it.
- Nothing has run against real data yet: the SQL has its own checks (below), and the page was looked at against a stand-in for the board.

## Testing

```sh
dropdb --if-exists sc_crossings; createdb sc_crossings
psql -q -d sc_crossings -f consumer/sql/roles.sql   # complains harmlessly if the roles exist
psql -q -v ON_ERROR_STOP=1 -d sc_crossings \
  -f consumer/sql/001_simcluster.sql -f consumer/sql/003_crossings.sql -f consumer/sql/test_crossings.sql
```

It ends with `crossings: all checks passed`. The site's side is in `src/lib/crossings/*.test.ts`, and the consumer's in `consumer/lib/crossings.test.ts`, both run by `npm test`.

## Taking it out

To remove it from the database, drop what 003 made:

```sql
drop function simcluster.crossings_board(text), simcluster.crossings_tick(integer, timestamptz),
  simcluster.snapshot_ties(text), simcluster.reconcile_optout(text, boolean, timestamptz, timestamptz),
  simcluster.set_optout(text, boolean), simcluster.update_season(text, text, timestamptz, boolean, jsonb),
  simcluster.start_season(text, text, timestamptz, timestamptz, boolean, jsonb),
  simcluster.season_weeks(timestamptz, timestamptz), simcluster.season_week(timestamptz, timestamptz),
  simcluster.border_of(text, text), simcluster.left_out(text, timestamptz);
drop table simcluster.crossings, simcluster.season_ties, simcluster.season_roster,
  simcluster.optouts, simcluster.crossings_state, simcluster.seasons;
```

The consumer then logs once that `crossings_tick` is missing, asks again hourly, and goes on with everything else.

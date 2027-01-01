# The consumer and the simcluster schema

What the consumer in `consumer/` keeps about the cluster, how the site can read it, and what the numbers can and can't tell you. Written December 2026, before any room read it; Crossings and the Map's day, live and replay layers read it now. The numbers below come from test runs against a local copy of the schema on 20 December 2026, mostly from one day's data, and will drift. `consumer/README.md` has the setup.

## In short

- A program on a server listens to Bluesky's Jetstream for every Bluesky record made, changed or deleted by the cluster's accounts, and writes them to Supabase, in a schema called `simcluster`. Other apps' records are left out unless they are added to its list.
- Who counts as the cluster comes from the labeler mods.ver.ooo: everyone it labels simcluster or simcluster-friends (536 accounts on 20 December 2026), plus anyone in the Map's saved graph (537). When the labeler adds or removes someone, the consumer records the join or the leave and starts or stops following them.
- Raw records are kept for 7 days, enough to replay a week on the Map. Follows, unfollows, blocks and unblocks between cluster accounts are kept for good, and so is everything rolled up: activity every five minutes, daily flows between groups, daily records per app, what each account did each day, how close each account sits to the cluster, which group it was in and when, and which outside accounts many members follow.
- Every table on this page is readable with the project's public key. Only the consumer, with the service role key, can write.
- Four parts of the site read it. Crossings (`/map/crossings`), a game across the Map's borders, calls one function that returns team totals only; `docs/crossings.md` has it. The Map's day layer reads the daily counts between communities. Its live layer, which the Map opens on, asks the pulse how many members are active; the lines that layer draws come from Jetstream in the browser, not from here. Its replay reads `activity`, `outages` and, an hour at a time, `flows` without blocks. And a member's lists of who is around, and the buttons they open from, ask the same pulse while they are on the screen, and read the past day of `activity` to draw it as a line. Home asks the same pulse while it is open, to draw the cluster as circles walking between its rooms. A community dashboard is what the rest was built for.

## Who is tracked

`simcluster.accounts` has one row per account the consumer follows. `labels` is what the labeler says now; `member` is true when it has either label. `community` and `subgroup` are where the Map draws the account (A, B or C, and A1 to C4), worked out from the saved graph with the Map's own code, so a subgroup called B2 here is the B2 on the Map. An account that joined after the graph was saved has a label but no community until the graph is rebuilt and `seed` is run again; the views call its group `?`.

`simcluster.membership` is the history of joins and leaves: one row each time a label goes on or comes off, at the label's own time where the labeler gives one. On the first run every current member gets a join at the time their label was made. The labeler put its labels on in batches between 18 and 20 December 2026, so those first joins say when the labeler caught up, not when anyone became part of the cluster. The one account in the saved graph with no label gets a leave at the time the consumer first ran.

The consumer asks the labeler for new labels every two minutes and reads all of them again every six hours, in case one was taken off without a negation to say so.

## What is kept

| Table            | One row for                                                                      | Kept                                                         |
| ---------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `events`         | each record a tracked account made, changed or deleted, in a tracked collection  | 7 days; follows and blocks between tracked accounts for good |
| `graph_records`  | each follow or block between tracked accounts, as it stands and as it was        | current, and gone ones for 30 days                           |
| `activity`       | each five minutes: members active in the 30 minutes before, overall and by group | for good                                                     |
| `daily_flows`    | each UTC day, kind of interaction and pair of groups                             | for good                                                     |
| `daily_records`  | each UTC day, group and collection                                               | for good                                                     |
| `daily_accounts` | each UTC day and tracked account: what it did                                    | for good                                                     |
| `closeness`      | each day and tracked account: how tied to the cluster it is                      | for good                                                     |
| `group_history`  | each community and subgroup an account has been in, from when until when         | for good                                                     |
| `orbit`          | each day and outside account that at least 50 members follow                     | for good                                                     |
| `membership`     | each label put on or taken off                                                   | for good                                                     |
| `outages`        | each stretch the stream could not replay                                         | for good                                                     |
| `coverage`       | each change to the list of collections kept                                      | for good                                                     |
| `status`         | one row: the consumer's cursor and heartbeat                                     |                                                              |

Every table and column has a comment in the database saying what it holds; the table editor shows them.

**Events.** `kind` says what a record is: post, reply, quote, repost, like, follow, block, listitem, or other for any other collection in the list (another app's, once one is added). Deletes are unpost, unlike, unfollow and the like; changes are update. `subject` is the account it is about, read from the record itself: whose post was replied to, quoted, reposted or liked, who was followed or blocked. A reply that also quotes a post has the quoted author in `quoted`, and a post's mentions are in `mentions`. A deleted record carries nothing but its key, so a delete's subject comes from what the consumer already knew: the graph for follows and blocks, the stored create for anything from the last 7 days. An unlike of a like older than that has no subject.

**Activity.** Every five minutes, `activity` counts the members who made at least one record of any kind in the 30 minutes before, and `groups` has the same count for each label, community and subgroup, beside how many members are in it. Membership is counted as it is at the moment of the sample.

**Closeness.** Once a day, for every tracked account: how many members it follows, how many follow it, how many of those are mutual, how many it blocks and how many block it, the replies, quotes, mentions, reposts and likes it gave members and got from them in the 7 days before, and how many records it made. Charted over time, this is how far into the cluster or out of it someone is drifting, and it keeps going for accounts that have lost their label. A day the consumer couldn't count is counted later, up to six days back: its follows and blocks are read as they stood when that day began, and `events` keeps the week it needs until then, a week longer at most. Who is a member is always as it is when the count is made.

**Orbit.** Once a day, after reading every member's follows, the outside accounts that at least 50 members follow, with how many do and how many interactions members gave them in the 7 days before. These are the people drawing near. In the test reads on 20 December 2026, about 1,400 outside accounts had 50 or more member followers. A lower threshold keeps far more rows a day: 4,487 accounts at 25, 14,678 at 10. `ORBIT_MIN` sets it.

**Rolled up by group.** `daily_flows` counts interactions between groups per UTC day, where an account's group is its subgroup (A1), its community where it has none, `?` for a member not on the saved graph, and `outside` for an account the consumer doesn't follow. `daily_records` counts records per group and collection per day: what the cluster posts and which apps it uses. These two, `activity`, and the views made from them (`daily_community_flows`, `daily_cluster_flows`, `activity_groups`) never name an account: a public dashboard can show them without singling anyone out.

**By account and day.** `daily_accounts` has a row a day for every tracked account: its records in all, its posts, replies, quotes, reposts, likes and follows, and the replies, quotes, mentions, reposts and likes it gave members and got from them. A day with zeros is one it did nothing on, and a day with no row is one it wasn't tracked. Blocks aren't counted apart. It names accounts, as `closeness` does, and holds no more than anyone could count from their public records.

## Looking back

Everything in the table above marked "for good" can be charted as far back as it goes: `activity` from 19 December 2026, the daily counts from 14 December, `closeness` and `orbit` from 20 December. `daily_accounts` came with `012_history.sql`, which fills the last six whole days when it goes in and nothing before them. It went into the site's project on 24 December 2026, so there it starts on the 18th.

**Groups move, and their names don't say so.** The counts by group are kept under the names the groups had that day. When the saved graph is rebuilt an account can go to another group, and a subgroup's number is only its place by size, so B2 before and after may be different people. `group_history` has who was in what and when: a new row each time an account's place changes, written by a trigger on `accounts`. The dates in `since` are when that happened, so a chart by group can break its line there:

```sql
select since, count(*) as accounts from simcluster.group_history group by since order by since;
```

Counts by account don't have the trouble. To follow today's groups back through days counted under other ones, add up the accounts instead:

```sql
select d.day, a.community, sum(d.posts) as posts, count(*) filter (where d.records > 0) as active
from simcluster.daily_accounts d join simcluster.accounts a using (did)
group by 1, 2 order by 1, 2;
```

or put `group_history` in place of `accounts`, with the `since` and `until` around any date, for the groups as they were then.

**What is let go.** After 7 days nothing says who replied to, quoted, reposted or liked whom, only how many each account gave and got. That was left out on purpose. The records are public, but a lasting table of who talks to whom, readable with a public key, is more than the sum of them. Follows and blocks between tracked accounts are the exception, and are kept.

**Tried** on a local Postgres 16 with `consumer/sql/test_history.sql`, on 24 December 2026: filling the days already there, a day's counts, a rebuilt graph that moves, drops and adds accounts, and who can read and write. It was put on the real database the same day. The rows for 21 to 23 December came to the same number of records as `daily_records` has, and both tables could be read with the public key. Still to be seen: a night's roll-up there, and a rebuilt graph moving anyone.

## Which records

The consumer keeps the collections named in its `COLLECTIONS` setting, which is `app.bsky.*`, every Bluesky record, unless it is changed. A name ending in `.*` covers every collection under it, so adding an app is a matter of adding it to the list, for example `app.bsky.*,fm.teal.*,sh.tangled.repo`, and restarting. Jetstream is asked for those collections only, so other records never reach the server. The list has to include Bluesky's follows and blocks, which the graph is built from.

Each time the list changes, `coverage` gets a row with the new list and the time. Counts on either side of a change aren't comparable: adding an app adds its records to `events` and `daily_records`, and to what counts as being active. A chart can mark the change from `coverage`.

For a sense of what is being left out: in a test with every app kept, the cluster's accounts made 76,110 records in a day, 58,754 of them Bluesky's. Most of the rest were teal.fm's (11,871, a record for each song someone played, 7,905 of them from one account), then Popfeed, Rocksky, Streamplace, Tangled and smaller apps. It made little difference to the pulse: 147 members were active in the half hour to 16:55 UTC counting every app, and 143 counting Bluesky's records alone.

## Views

- `interactions`: every reply, quote, mention, repost, like, follow and block by a tracked account, one row per account it touches, with both sides' label, community and group.
- `flows`: the same, between tracked accounts only. The Map's replay draws it, without the blocks.
- `graph_changes`: follows, unfollows, blocks and unblocks between tracked accounts, newest first.
- `daily_community_flows` and `daily_cluster_flows`: `daily_flows` summed to communities, and to the two labels.
- `activity_groups`: `activity` with its groups spread out, one row per sample and group.

## Reading it from the site

The site needs the project URL and its public (anon or publishable) key, which are safe in the browser. Every request names the schema in a header: `Accept-Profile: simcluster` for reads, `Content-Profile: simcluster` for calling a function. Supabase returns at most 1,000 rows per request by default, so longer reads go in pages with `limit` and `offset`, or narrower filters.

**The Map's reader.** `src/lib/simcluster/client.ts` does the Map's reading. It uses the URL and key a build was given in `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY`, the same ones Crossings uses, and the cluster's own project and publishable key when a build has none. It sends `apikey` and `Accept-Profile: simcluster` and no `Authorization` header, so every request goes as `anon`. It lists the relations and columns the site may read, with a type for each; asking for any other column fails before a request is made. It reads in pages of 1,000 until a page comes back short, checks every row against those types, and throws a `ReadError` that names the relation and says what went wrong: the database couldn't be reached, it refused (with PostgREST's message and code), a row had the wrong shape, or more rows came back than the caller allowed. A request that hasn't answered in 20 seconds is given up, and counts as the database not being reached. Besides the views it calls one function, `rpc/pulse`, which only reads; that call is a POST with `Content-Profile: simcluster`, and its answer is checked the same way. It has no way to write.

It reads two views for the Map's day layer (`docs/map.md`, "One day, from the cluster's database"), the pulse for its live layer, and three relations for its replay (`docs/map.md`, "The past week, replayed"):

- `daily_cluster_flows`, once a visit, for the days there are counts for: every row of the kinds the layer shows, which leaves out list additions. That was 74 of its 76 rows on 20 December 2026.
- `daily_community_flows` for one day, without the rows whose `to_community` is `outside`: 55 rows for 18 December.
- `activity` from the start of the week shown, once when the replay opens: `at`, `active` and `members`. That was 449 rows at 19:50 UTC on 20 December 2026, from the first sample at 06:30 UTC on 19 December.
- `outages` that ended after the start of that week, once when the replay opens. There were none on 20 December 2026.
- `flows` an hour at a time, of the kinds reply, quote, mention, repost, like and follow: `id`, `at`, `actor`, `subject` and `kind`. The hour from 15:00 UTC on 20 December 2026 had 976 rows of those kinds; the one from 19:00 had 1,504, so it took two requests.

Only whole UTC days are in the two daily views, and a day is added once the consumer's stream has passed midnight UTC. Neither names an account, and the Map asks the pulse for no sample. `flows` does name accounts, by DID: the replay draws a line from one account to another, as the live layer does, so it reads `actor` and `subject` rather than their groups. It never asks `flows` for blocks or list additions, so the Map shows a block only as a count between communities.

The last week of activity:

```
GET https://<project>.supabase.co/rest/v1/activity?select=at,active,members&at=gte.2026-12-13&order=at
apikey: <public key>
Accept-Profile: simcluster
```

**The pulse.** `simcluster.pulse()` answers "how many members were active in the last 30 minutes", with up to 50 of them in random order for the site to show. It is a POST because it changes every call:

```
POST https://<project>.supabase.co/rest/v1/rpc/pulse
apikey: <public key>
Content-Profile: simcluster
Content-Type: application/json

{"p_minutes": 30, "p_sample": 12}
```

As it answered in testing (with the sample shortened):

```json
{
	"at": "2026-12-20T17:10:47.524941+00:00",
	"minutes": 30,
	"active": 147,
	"members": 536,
	"fresh": true,
	"communities": { "A": 47, "B": 73, "C": 27 },
	"sample": [{ "did": "did:plc:…", "handle": "…", "community": "B", "subgroup": "B2" }]
}
```

`fresh` is false, and the site should then say the number is stale rather than show a quiet cluster, when any of these is so:

- the consumer's heartbeat is more than three minutes old;
- its stream has brought no record from anyone for five minutes. Between 19 and 22 December 2026 the longest the whole cluster went without one was 2 minutes 35 seconds;
- one of its lanes is more than an hour behind (`seen_us`), so the accounts on it aren't counted. A lane with nothing new looks the same as one that has stopped until its next record, and in the same four days the longest a lane went without one was 48 minutes. So a lane that stops can leave the count low for up to an hour before it is called stale.

The chart of the pulse over time is `activity`.

The Map's live layer sends `{"p_minutes": 30, "p_sample": 0}` when it opens and once a minute while it is open and the page is in view. The Map opens on the live layer, so every visit to `/map` makes this call, from the browser, with the publishable key; until then only a visitor who chose the layer did. Leaving the layer, or hiding the page, stops the calls. It shows `active` of `members` and the count for each community, greys the number and says "stale" when `fresh` is false, and keeps the last answer if a later call fails. During testing on 20 December 2026 it read between 181 and 189 active of 536.

A member's lists of who is around (`src/lib/simcluster/pulse.svelte.ts`) send the same call, with the same body, while one of them is on the screen in a tab that is being looked at: when the first opens, unless the last answer is less than a minute old, and once a minute while any stays open. One reading serves every list on the page, and on the Map the live layer hands its readings over, so a page with both open still makes one call a minute. Closing the lists or hiding the page stops the calls. They show `active` of `members`, not the communities, and say "may be behind" when `fresh` is false. On 21 December 2026 it read 95 to 98 active of 568.

Since 22 December 2026 the buttons those lists open from show the count too, as a second line (`src/lib/floor/ActiveLine.svelte`): Home's who is around, and the minimap's corner while it is folded, in a wide window. A button is on the screen for as long as its page is, so for a member in a wide window every page is now a call a minute while its tab is being looked at, where before it was only Home, the Map and a page with a list open. It is still one reading for everything on the page.

Home sends the same call, with the same body, once a minute while it is open in a tab that is being looked at, to anyone, signed in or not (`src/lib/floor/Roamers.svelte`). It shares the one reading with any list open on the page, and reads no `activity`. So every open Home is now a call a minute, as every open Map is.

Beside that number they draw the past 24 hours as a line, from `activity`: `at` and `active` from 24 hours before, by the browser's clock, oldest first. They read it when the first list opens and again every five minutes while one stays open, the whole day each time, and keep the last day they had when a read fails. A button draws the same day 40 to 60px wide, where a pixel is about half an hour, so a button with no list open over it reads the day when it is first drawn and then every half hour. At 08:30 UTC on 21 December 2026 that was 288 rows and about 15 KB uncompressed, between 38 and 208 active. The pulse's own reading is added at the end when it is newer than the last sample.

**The live Map layer.** The motion comes from Jetstream in the visitor's browser, the way the Feed reads it (`docs/feed.md`); `docs/map.md`, "As it happens, from Jetstream", has the details. It asks for the posts, likes, reposts and follows collections. An earlier draft of this paragraph listed blocks too; the Map leaves them out, so the live layer never shows a block between two accounts, and blocks stay a count between communities on the blocks and day layers. It turns records into interactions by the same rules as the `interactions` view, in the browser. That shows an interaction within a second or so of it happening and costs nothing per visitor. The database is for everything before the page was opened, which is the replay's part: `flows` an hour at a time, as listed above.

Supabase Realtime could push each event from the database instead, but Supabase counts a broadcast as one message sent plus one per person receiving it, and the Pro plan includes 5 million messages a month (as its documentation read in December 2026). At about 24,000 interactions a day between members, ten people watching at any moment would come to about 8 million a month. Jetstream does the same job at no cost to the project.

## How big it gets

From the test runs on 20 December 2026, counting the 24 hours to 16:52 UTC:

- The tracked accounts made 58,754 Bluesky records (76,110 counting every app).
- 23,650 of those were interactions between tracked accounts: 18,437 likes, 1,813 follows, 1,523 replies, 870 reposts, 587 list additions, 289 quotes, and a few dozen mentions, blocks and deletes. That is a little above the Map's 90-day snapshot, which averaged about 18,600 likes, replies, reposts and quotes a day.
- An `events` row took about 600 bytes with its indexes, so the 7 days kept come to about 250 MB with Bluesky's records alone, and about 320 MB with every app.
- `graph_records` held about 93,000 follows and blocks between tracked accounts: 24 MB.
- Follows, unfollows, blocks and unblocks between tracked accounts, which are kept for good, came to 2,388 on 19 December and 1,639 on 20 December (to 16:52 UTC), the days after the labeler put its labels on. On 13 to 18 December the backfill found 20 to 86 a day; that undercounts, since a follow undone since then leaves nothing to find, but it suggests the two labelling days were unusual.
- The rest of what is kept for good adds about 650 KB a day at the defaults: `activity` (288 rows of about 900 bytes, since each carries every group's count), `orbit` (about 1,400 rows), `closeness` (537 rows) and the two daily roll-ups by group (about 560 rows). With follows back near 100 a day, that is roughly 250 MB a year, estimated from row sizes on a fresh table.
- `daily_accounts` adds about 150 KB a day with its indexes, or 55 MB a year, measured with 568 accounts on a local Postgres. `group_history` grows only when the graph is rebuilt.

All of it lives in the same Supabase project as the site's other tables, so it shares that project's disk.

## What it can't tell you

**Active means any record in a tracked collection.** With the default list that is any Bluesky record: a post or a like, but also a profile edit or a list change, and list tools add and remove list items in bulk. Adding an app that writes records on its own changes what active means. teal.fm, for one, writes a record for each song played, so with it in the list someone listening to music counts as active.

**A week behind it at the start, and partly.** The first run reads the last 7 days of posts, reposts, likes, follows and blocks from each account's own server. Other Bluesky collections, and other apps' if any are in the list, aren't read back, so `daily_records` for those days has posts, reposts, likes, follows and blocks only. `activity` starts 36 hours before the first run, from what Jetstream still has, and there is nothing before that.

**Gaps.** Jetstream keeps about 36 hours. If the consumer is down for longer, the stretch it couldn't replay goes in `outages`, once for each of the consumer's lanes, and has no activity samples. Follows and blocks made or undone during it are found by the next daily read of every account's follows and blocks (from 04:00 UTC): one made in the gap is stored at its own time, one undone in the gap at the time the read noticed.

**A stream that stops while the consumer runs.** From 22:46 UTC on 22 December 2026 the consumer stored nothing from the stream, though it was running and its heartbeat was fresh, and the Map said 0 members were active while its own lines, which come from Jetstream in the browser, went on being drawn. Bluesky's us-east Jetstream had stopped for about four minutes. When it came back, a replay from before the stop ended at 22:51 with the socket still open, and it was still doing so 11 hours later, while us-west replayed the whole stretch in under a minute. The consumer reopened a silent lane on the same host, each try brought one record it already had, and that counted as the host working, so it never went to us-west. A lane now leaves a silent host for the other at once: after half a minute if it is well behind, since a replay doesn't pause, and after ten minutes if it had caught up. It also no longer waits for a dead socket to say it has closed. Tried against the two real hosts from that same cursor on 23 December: all four lanes left us-east and had caught up in 85 seconds. The site didn't call that 0 stale, because `fresh` in the pulse looked only at the heartbeat; it now looks at the stream as well. `fresh` in Crossings' `crossings_board()` still looks only at the heartbeat.

**A slow count that stopped the rest.** From 00:00 UTC on 28 December 2026 nothing on the consumer's clock was kept: no `activity`, no daily roll-ups, no `closeness`, and nothing old let go. The stream went on being stored. All of those were one call, `simcluster.tick()`, and the one at midnight, which takes closeness as well, had gone from 5 or 6 seconds past the 8 that Supabase's Data API gives a call. Being stopped undid the whole call, a minute later the next one did the same, and each held up the writing of new records while it ran. Finding the mutual follows was most of it: Postgres had compared each of 63,000 with every member. `014_closeness_apart.sql` counts them without that, and gives closeness a call of its own with 50 seconds, so if it is ever slow again it stops nothing else. The heartbeat was stored with the stream, so it stayed fresh all along, and nothing said so but the log. `consumer/README.md`, "Keeping it running", says what to look at.

Tried on 31 December 2026 on a local Postgres 16 behind PostgREST with the same 8 seconds, with 571 accounts, 104,000 follows and blocks, 740,000 events and four days behind: it caught up in four calls to each, the longest 1.2 seconds. On the real database the reading was tried first. It took 2.2 seconds where it had taken 17.8, and it gave the same follows, mutuals and blocks for all 571 accounts as the closeness stored for 27 December, and the same interactions as the old way of counting them. The file went in there at 23:41 UTC that day, and the consumer already running had its next call answered in 2.4 seconds, and began to catch up on `activity` and the daily counts. Still to be seen there: a day of `closeness`, which waits for the consumer that calls for it.

**Accounts Bluesky's Jetstream leaves out.** The consumer hears only what Bluesky's two hosts send, and on 21 December 2026 they sent nothing from two of the 537 accounts, though both were active (`docs/feed.md` has what was found). What the consumer has of their posts, likes and reposts ends with the first run, on 20 December, and so do the counts made from them. Their follows and blocks still come with the daily read. Nothing here notices when an account goes missing like this.

**New members' incoming follows.** The stream keeps a follow only if the account followed is already tracked. When someone joins, the follows members made of them earlier are in those members' repos and turn up at the next daily read. If a member unfollows the newcomer before then, the unfollow is stored without a subject and nobody sees it as an unfollow of them.

**Old records sent again.** When an account imports an archive or moves to a new server, Jetstream can send thousands of its old records at once. In testing, at least 30,000 of one account's old likes came through in one burst. A record dated more than a day before Jetstream saw it isn't stored as news, so it doesn't fill the activity counts or the Map's replay. One dated outside the years 1 to 9999 is stored with no date of its own. Old follows and blocks still update the graph.

**Servers that don't answer.** The daily read goes to each account's own PDS. From the test container, 3 of 537 couldn't be reached (one connection failed, two answered 503), which may have been the container's network rather than those servers. One Bluesky-hosted PDS kept answering 500 to every listing of one account's blocks while listing its follows fine; that account's follows are still read. Accounts that can't be read keep the follows and blocks they had, and are tried again the next day. The same goes for any account whose list can't be read to its end within the limits in `consumer/README.md`. Closeness and orbit wait unless at least 90% of accounts were read.

**Joins are the labeler's.** The cluster is whoever mods.ver.ooo labels. A join or leave here is a label going on or off, at the time the labeler gives; the consumer doesn't decide who belongs.

## What anyone can read

Everything here was public on the network already: Jetstream and each account's repo serve the same records to anyone who asks. Gathered in one place it is easier to query, though. `events` and `graph_records` name accounts, including who blocks whom, `closeness` has how many members each account blocks and is blocked by, and `daily_accounts` has how much each did each day. The Map's blocks layer has so far shown blocks only by community. To keep the database to the same rule, the read policies on those two tables can leave out blocks for the public key, for example:

```sql
drop policy "public read" on simcluster.graph_records;
create policy "public read, no blocks" on simcluster.graph_records
	for select to anon, authenticated using (kind = 'follow');
```

and the same on `events` with `using (kind not in ('block', 'unblock'))`. The views follow the tables' policies, since they run as the reader. The rolled-up tables would still count blocks by group.

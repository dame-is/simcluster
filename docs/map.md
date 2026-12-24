# The Map room

The Map room (`/map`) draws the simcluster as a social graph: every account a dot, placed so that accounts with the same mutuals sit together, on the ground its community holds. You can pan and zoom it, find an account, pick one to see its links, pick a second to see what joins the two, split the communities into finer ones, and switch layers: one shows how often each community blocks each other community, five more show who replies to, quotes, reposts and likes whom, one kind at a time or all four weighed together, one shows one day's interactions between communities, read from the cluster's database, and the live layer draws interactions between the map's accounts as they happen, heard from Bluesky's Jetstream in the browser. The map opens on the live layer, at its broadest communities.

## Where it came from

The map, its data and its analysis were built for the Social graph explorer on aturi.to and ported from there:

- Source: `github.com/atpota-to/aturi`, branch `testing`, commit `ef585dd`.
- Licence of the ported code: MIT in this repository (see `LICENSE`), copyright dame. In aturi the same code is GPL-3.0-or-later. Each ported file says so in a header comment, with the path it came from.

The library code is the original's with only formatting changed, apart from the blocks, which this repository counts by community rather than by account (see "Blocks, by community" below). The interface was rewritten from React to Svelte 5 with the same behaviour and wording, and restyled with this site's tokens and shared classes.

## What is where

| Path                                                                | What it is                                                                                                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/routes/map/+page.svelte`                                       | The room: reads the address, loads the graph, shows the explorer                                                                                                                 |
| `src/lib/map/networkGraph.ts`                                       | The graph file's format and everything worked out from it: views, links, territories, labels, search                                                                             |
| `src/lib/map/networkBlocks.ts`                                      | The blocks layer: blocks counted by community, the format they take in the graph file, and rates from them                                                                       |
| `src/lib/map/networkCommunities.ts`                                 | Finer communities, found from the graph file (Louvain)                                                                                                                           |
| `src/lib/map/found.ts`                                              | The shipped graph's finer communities as the build finds them, and the stamp that says which graph they are for                                                                  |
| `src/lib/map/built.ts`                                              | What the build found, and how the Map and the Directory ask for a view's communities                                                                                             |
| `src/lib/map/networkInteractions.ts`                                | The interactions file's format, and the interaction layers worked out from it: ties, weights, lines, counts                                                                      |
| `src/lib/map/networkPortraits.ts`                                   | The portraits file's format                                                                                                                                                      |
| `src/lib/map/networkDays.ts`                                        | The day layer: a day's counts summed by community, their shares, and the arrows drawn from them                                                                                  |
| `src/lib/map/stored.ts`                                             | What the map reads from the cluster's database: the day layer's two reads, kept for the visit, and the replay's activity line, outages and hours of interactions                 |
| `src/lib/simcluster/client.ts`                                      | A read-only client for the consumer's `simcluster` schema in Supabase: what may be read, paging, and a check of every row                                                        |
| `src/lib/map/live.ts`                                               | The live layer: which records are interactions between the map's accounts, the marks drawn now, the counts and the words                                                         |
| `src/lib/map/live.svelte.ts`                                        | The live layer's listener: Jetstream in lanes, what is kept, the pulse asked each minute, the pause, and the stop while the page is hidden                                       |
| `src/lib/map/MapLiveButton.svelte`                                  | The live layer's button in the header, and the box it opens: where the listening stands, the pulse, pause, the replay and leave                                                  |
| `src/lib/map/MapLedger.svelte`                                      | The live layer's ledger in the map's corner: the latest interactions told by community, never by account                                                                         |
| `src/lib/map/MapDayButton.svelte`                                   | The day layer's button in the header, and the box it opens: the day's totals, the sample its communities come from, the days either side, and leave                              |
| `src/lib/map/pop.ts`                                                | Where the header buttons' boxes hang, under the button and inside the window                                                                                                     |
| `src/lib/map/phonePanel.ts`                                         | On a phone, whether the panel under the map is up: shut at first, up for a pick or the Panel button                                                                              |
| `src/lib/map/replay.ts`                                             | The replay layer: the week, the hours read, the activity line and its gaps, the marks behind the playhead, the keys and the words                                                |
| `src/lib/map/replay.svelte.ts`                                      | The replay's player: what it reads and keeps, the playhead, playing at a speed, and the steps taken with reduced motion                                                          |
| `src/lib/map/MapTimeline.svelte`                                    | The replay's bar under the map: the activity line, where there is none, the outages, and the controls                                                                            |
| `src/lib/map/*.test.ts`, `src/lib/simcluster/*.test.ts`             | Their tests, run by `npm test`                                                                                                                                                   |
| `src/lib/map/MapExplorer.svelte`                                    | The header, key, toolbar, and the state that ties the map to the panel                                                                                                           |
| `src/lib/map/colors.ts`                                             | The colours the map gives the communities and their parts, which the Directory's cards use too                                                                                   |
| `src/lib/map/MapCanvas.svelte`                                      | The map itself (SVG, d3-zoom), with the arrows between communities on the blocks and day layers and the live and replay layers' marks                                            |
| `src/lib/map/side/`                                                 | The panel beside the map: overview, account and pair; the blocks overview and community; the same three for interactions; the day layer's panel; and the live and replay layers' |
| `src/lib/map/MapAbout.svelte`                                       | "About this map": what the sample shows and how it was gathered                                                                                                                  |
| `src/lib/map/open.ts`                                               | The address: what is being looked at, and the full screen                                                                                                                        |
| `src/lib/map/map.css`                                               | Every style the map has, under `nx-`                                                                                                                                             |
| `static/graph/simcluster.json`                                      | The graph, with its blocks counted by community                                                                                                                                  |
| `static/graph/simcluster-portraits.json`                            | A portrait of each community                                                                                                                                                     |
| `static/graph/simcluster-interactions.json`                         | Who replied to, quoted, reposted and liked whom, and how often                                                                                                                   |
| `scripts/build-graph-sample.mjs`, `scripts/gather-graph-blocks.mjs` | Build the graph file                                                                                                                                                             |
| `scripts/gather-graph-interactions.mjs`                             | Build the interactions file                                                                                                                                                      |
| `scripts/graph-analysis/`                                           | Build the portraits file                                                                                                                                                         |

## The address

What is being looked at is in the query string, so a link reopens it:

| Parameter | Meaning                                                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `view`    | Which accounts are drawn: empty for all of them, `core` for the simcluster label only                                                                                                                               |
| `layer`   | Empty for live, the layer the map opens on; `links` for mutuals, `blocks`, `replies`, `quotes`, `reposts`, `likes`, `interactions` (all four weighed together), `day` or `replay`. `live` still works               |
| `split`   | How many times the communities are split again: empty, `1` or `2`                                                                                                                                                   |
| `account` | The handle or DID of the account picked (not used on the blocks and day layers, which pick communities). On the live and replay layers it narrows the marks, the list and the counts to that account's interactions |
| `with`    | The account it is compared with (not on the live or replay layers)                                                                                                                                                  |
| `day`     | On the day layer, the UTC day shown, as `2026-12-18`. Empty for the latest day with counts                                                                                                                          |
| `kind`    | On the day layer, `replies`, `quotes`, `mentions`, `reposts`, `likes`, `follows` or `blocks`. Empty for every kind but blocks. The live and replay layers take the same words but `blocks`                          |
| `at`      | On the replay layer, the minute of the playhead in UTC, as `2026-12-19T14:05Z`. Empty for an hour before the end of the week                                                                                        |

`/map?account=<handle>` opens the live layer zoomed in on that account, with its interactions alone. Choosing live takes `layer` out of the address, so the map opened afresh and the map put back on live have the same address. Until the map opened on live, an empty `layer` meant mutuals, so an older link without one (a member page's "Find on the map", for one) now opens live; with `view` it draws every account until the layer is changed. The member pages now link without `split=2`, so they open at the broadest communities. "Leave live", "Leave the day" and About's "Back to mutuals on the map" go to `layer=links`. Leaving the day layer drops `day`, and `kind` too unless the next layer is the live or replay one and the kind is one it shows. Leaving the replay drops `at`. `view` and `split` are kept but not used while the day, live or replay layer is shown. Picking on the map replaces the address instead of adding to the history, so Back leaves the room in one step. The map takes the whole window while the address ends in `#graph`, so Back closes that too.

How the map is drawn (colour by, which links or ties, the two switches, and how much each kind of interaction counts) is not in the address and starts from the defaults on each visit. Changing the layer, how much each kind counts or how finely the communities are split keeps the zoom and the community picked, where the new layer still shows it. Changing which accounts are shown fits the map again.

## The data

`static/graph/simcluster.json` holds 537 accounts: those the labeler `mods.ver.ooo` labels simcluster or simcluster-friends. For each it has the DID, the handle, the PDS host, some hosting history, a position, a community and the accounts it is mutuals with. It also has the blocks among them, counted by community only (below). All of it was read from public endpoints, signed out, on 19 December 2026. The file's own `notes`, shown under "About this map", say how each part was gathered.

It is a snapshot. Handles, follows and blocks change, and the file does not follow them until someone gathers it again.

#### Finer communities

The file gives each account one community (A, B or C). The Map's Communities menu and the Directory's cards split those again, into A4 and then A4b, and those finer ones are not in the file: `networkCommunities.ts` finds them from the mutuals, and the same links always give the same groups. Finding them takes a browser about a tenth of a second on a fast computer and several times that on a slow phone, and until 24 December 2026 every visit did it, each time the Feed, the Directory or someone's own card first asked for the list of accounts, and each time the menu asked for a finer level.

Now the build does it once. `vite.config.ts` runs `findAll` from `src/lib/map/found.ts` over the graph file with the Map's own code and fixes the answer into the site, about 8 KB for the two views, and `built.ts` hands it to the Map and the Directory. What is kept carries a stamp of the links and communities it was found from. A page works out the stamp of the view it holds, which takes under a millisecond, and takes the build's communities only where the two match. Where they do not, as with a graph file newer or older than the code beside it, the page finds its own as before. Nothing in `static/graph/` changed and there is no step to run: a new graph file gets its communities found the next time the site is built, and the dev server and the tests find them as they start. `src/lib/map/found.test.ts` checks that what the build kept is what a page would find for each view, at every depth, and that a graph differing by one link, one order or one name is not given the build's.

#### The small maps

The Map is drawn in small over the Directory's list, on an account's card and on the Crossings board, and the picture of how close someone is takes its places from it. Each is drawn on the Map's own ground, every account's place and each community's territory, so a small map is the map and not a sketch of it. `src/lib/directory/ground.ts` works the ground out with `buildView` and `territories` from `networkGraph.ts`, which lays all 537 accounts out again and takes a quarter of a second on a fast computer and a second or more on a slow phone.

Since 24 December 2026 a worker does that (`ground.worker.ts`), so the page can answer a press or a scroll meanwhile. `loadGround` in `src/lib/directory/load.ts` starts the worker as soon as the ground is asked for and hands it the graph and the communities the moment the graph has been read, ahead of the list being drawn, so the two go on side by side. The Directory's two pages ask as they open for that reason. `groundwork.ts` is the asking, and it hands the work back to the page wherever a worker is no help: where there is none, where it fails or cannot be handed the job, and where it has not answered twenty seconds after it was. The page then works the ground out itself once it has painted, as it always did. The Map room still lays its own map out on the page. `src/lib/directory/groundwork.test.ts` checks each of those with something standing in for the worker, that the job is handed over before the list is drawn, and that the ground survives being copied to a worker and back.

#### Blocks, by community

The blocks layer is about groups, not people. Blocks are read account by account (`scripts/gather-graph-blocks.mjs`), but that list stays in `.graph-cache/`, which git ignores. The graph file holds only a summary: for each view, and for each level of communities in it, how many blocks each community's accounts made on each community's accounts (their own included), how many of the accounts on each side those blocks involve, and the same for blocks through a block list. There are totals for the whole file too, and the blocks counted by the year they were made. No DID, handle or per-account count is in it.

A level is summarised only if every community in it has at least 10 accounts, so no figure is about a handful of people. In the sample that is the file's own communities and the first split ("finer", 12 groups of 14 to 70 accounts with simfriends, 6 groups of 14 to 55 without). The finest split has groups of 4, so the blocks layer goes no finer than "finer". The finer communities are not in the file, so the summary names each level's communities and their sizes, and the map uses a level only where its own split finds the same ones.

On the layer the map names no account and draws every dot one size. Arrows run from one community's middle to another's where the first blocks the second more often than the map does overall: each community's two strongest, and only where there are at least 5 blocks. An arrow takes the colour of the community making the blocks, so none reads as belonging to the community whose colour happens to be nearest. When the dots are coloured by a facet instead, the arrows are a neutral ink. The grid of who blocks whom is shaded in a neutral ink for the same reason, so on this layer a colour always stands for a community. A click, the key or a list picks a community, which then shows every arrow to and from it. The panel compares each pair with the average rate: how many blocks were made out of every block the one community's accounts could have made on the other's. Those ratios rest on few blocks for the smaller groups. Pairs with fewer than 5 are striped in the grid and marked "few blocks" in the lists, and should be read with care.

`static/graph/simcluster-interactions.json` holds, for the same accounts, how many times each one replied to, quoted, reposted and liked another one's posts in the 90 days to 20 December 2026, as one count per pair and kind. It was read from each account's own repo. It keeps no post, no link to a post and nothing about accounts outside the sample, and actions on one's own posts are left out. It names accounts by DID, so it still lines up if the graph file is rebuilt in another order. It is several times the size of the graph file, so the map reads it only when one of the interaction layers is picked, or "About this map" is opened; the Directory room never reads it. Its `note`, shown under "About this map", says how it was read, how many accounts could not be read, and how many made so many records that only the latest 50,000 of a kind were counted.

These counts come from public records that anyone can read from the network, but gathered into one file they are easier to read than they were. They say how often, never what was said. Unlike the blocks, they are kept pair by pair.

#### How "all interactions" weighs the kinds

Likes outnumber replies many times over, so a plain sum of the four would be the likes layer again. Instead each kind is first given the same share of the total, whatever its count, so that one reply counts for as many likes as there are likes to every reply, and so on for quotes and reposts. Sliders in the panel scale those shares (0 leaves a kind out). On every interaction layer a dot's width counts the accounts that interacted with it, not how often, so one keen follower doesn't make anyone large, and the lines come in three bands: the faint half of all ties, the middle, and the strongest tenth.

`static/graph/simcluster-portraits.json` holds figures for groups only. It names no account in the sample and quotes no post (see `scripts/graph-analysis/README.md`, "Privacy").

#### One day, from the cluster's database

The day layer reads the tables the consumer keeps in Supabase (`docs/consumer.md`), not a file in `static/`. It makes two requests through `src/lib/simcluster/client.ts`, with the project's publishable key, which is public by design and can only read: `daily_cluster_flows` once a visit, for the days there are counts for, and `daily_community_flows` for the day shown, without the rows for accounts outside the cluster. Both are summed by community before they leave the database. Neither has a row for an account, and the layer never names one.

A day is a whole UTC day. The consumer adds it once its stream has passed midnight UTC, so today is never offered, and a visitor who keeps the page open past midnight sees the new day only after reloading. The menu offers only days with at least one count, inside the cluster, of a kind the layer shows; on 20 December 2026 that was 14 to 19 December. The first of those came from the consumer's backfill, which read each account's records from its repo a week back, so a like or follow undone before the backfill ran is missing from them. Undoing records (unlike, unfollow and the like) are counted apart by the consumer and are not taken off.

The communities are the consumer's: A, B and C of the view with every account, which it works out from the saved graph with the Map's own code. So the layer always draws that view at its broadest. The view menu and the finer splits are turned off while it is shown. A member who joined after the graph was saved is in a group called `?`, which the map has no place for; the panel gives their count on its own line. If the graph is rebuilt and the communities move, days rolled up before then still count the old ones.

One kind is shown at a time (replies, quotes, mentions, reposts, likes, follows or blocks), or every kind but blocks together. Together, each kind's count is first turned into its share of that kind's total inside the cluster that day, and the shares are averaged, so the likes (15,827 to 19,342 a day inside the cluster from 14 to 19 December) don't hide the replies. A kind with no count that day is left out of the average.

An arrow runs from one community to another, wider the larger the pair's share of the day; the width grows with the square root of the share and stops growing at 30%. The arrows are drawn and coloured as on the blocks layer, and a picked community shows only its own. Blocks keep that layer's rule of no arrow under 5 in a day. From 14 to 19 December no pair of communities made more than 3 blocks on the other in a day, so the blocks choice has drawn no arrow yet; its counts are in the panel.

On the day layer the line after the room's name gives way to a short button, "Day" and the day shown ("Sat, Dec 19"), as the live layer's does. The full line, with the sample's name and date, was about 550px wide and hid up to 234px of the community key at widths from 1100 to 1440px; the button is about 110px and hides none. It opens a box with the kind and the day, the day's total inside the cluster and the share between communities, the sample whose communities the arrows are drawn between and when it was read, the day before and the day after that have counts, and Leave the day. While the counts are read the button says "…"; if they fail it says "didn't load" in the danger colour, and the box gives the error and Try again.

#### As it happens, from Jetstream

The live layer opens Jetstream in the browser with the Feed room's code (`src/lib/feed/jetstream.ts`, `docs/feed.md`): the 537 accounts of the view with every account, in lanes of at most 150 (four, of about 135 each), to Bluesky's Jetstream, moving a lane to another host when its own fails, microcosm's included ("When a host can't be reached" in `docs/feed.md`). A socket opened again repeats its last few seconds, so each record is counted once, by its address. It asks only for posts, likes, reposts and follows. It never asks for blocks, so it cannot show one. It starts 5 seconds before the moment it opens, so a record made as the page loads is not lost, and reads only new records: an edit or a deletion is passed over, and so is a record dated more than a day before it arrives.

A record becomes an interaction by the rules of the consumer's `interactions` view (`docs/consumer.md`): a reply is to the author of the post replied to, a quote to the quoted post's author, a mention to each account mentioned (at most 50 a post), a repost or like to the post's author, and a follow to the account followed. An account acting on itself is left out. The layer keeps an interaction only if the other account is on the map too. The rest are counted by kind in the panel ("N more with accounts not on the map") and dropped. It keeps the latest 20,000 in memory and nothing anywhere else; leaving the layer or the page drops them.

Each interaction is a line from one dot to the other in the actor's community colour, with a ring at the end it reaches. It draws itself in under half a second, stays for 6 seconds, and fades in the last 45% of that. At most 60 are drawn at once. With reduced motion asked for, a line appears whole and goes after the same 6 seconds without fading. The panel lists the latest 12 with who did what to whom and how long ago, and counts what was heard since the layer opened, by kind and by community. Picking an account (on the map or in the list) narrows the lines, the list and the counts to its own; it compares with no second account.

A ledger in the map's bottom-left corner tells the same interactions by community, never by account: "B liked A", "C replied to B". It always names the broadest communities (A, B and C), whatever split the map is drawn at, so a line never narrows to one of a finer split's small groups, some of which have only 4 accounts. Interactions in a row of the same kind between the same two communities share a line that says how many ("A liked A ×4"), and each line says how long ago the latest of them was heard. It holds the latest 6 lines, 4 on a phone, newest at the foot and the older ones fainter above it, and follows the kind chosen and the account picked as the lines on the map do. Where the dots are coloured by a facet it leaves out the communities' colours, so a colour still means what the key says. The pointer goes through it to the dots underneath. It is drawn for the eye only and a screen reader skips it: the panel's list says the same, with names. It keeps nothing of its own and goes with the layer.

On the live layer the line after the room's name gives way to a short button, "Live" and the number active now, with a mark that is a beating dot while it listens, a grey ring while it connects, a ring in the danger colour when Jetstream can't be reached, and two grey bars while paused or out of sight. The shapes are there because the site's status colours are close to communities A and B in the default palette. A stale number is greyed. The button opens a box with where the listening stands, how many interactions were heard, the pulse, and two buttons: Pause and Leave live. A pause closes the stream and holds the lines on the map whole as they were, until Resume opens it again from that moment; the clock and the pulse go on. While the page is out of sight the stream and the pulse both stop, and start again from that moment when it is shown. After either, the panel says what was heard "while listening", and the time listened leaves out the gaps. The layer always draws the view with every account at its broadest communities; the view menu is off and the links are not drawn while it is shown.

"Active now" is the consumer's `pulse` (`rpc/pulse`, a POST that only reads): how many members made a record of any kind in the last 30 minutes, overall and by community, asked when the layer opens and once a minute after, without the sample of DIDs the function can return. When `fresh` is false (the consumer's last heartbeat is more than 3 minutes old, its stream has brought nothing for 5, or a part of the stream is more than an hour behind) the number turns grey, the header adds "stale" and the panel says the count may be lower than it should be. If a later call fails the last number stays, with the time it was read. The two parts are separate: the lines are what this browser heard, the number is what the consumer counted. Each number read is also handed to the one a member's lists of who is around show (`src/lib/simcluster/pulse.svelte.ts`), so while the layer is open they don't ask for it too.

#### The past week, replayed

The replay layer plays back the week before it was opened, from the cluster's database, with a bar under the map to drag or play. The week ends at the minute the layer opens and starts seven days earlier. It stays put while the layer is open, so interactions made since then are seen by leaving the layer and coming back.

The bar is drawn from `activity`: how many members made a record in the 30 minutes to each five-minute sample, read once when the layer opens with the outages (a full week is 2,016 samples, three requests). The line breaks where samples are more than 10 minutes apart, and its top is the week's highest count plus a tenth. `activity` starts at 06:30 UTC on 19 December 2026, so the part of the week before that is hatched and labelled "No activity line yet"; its interactions can still be played. Each outage that overlaps the week is hatched in the danger colour, with its note, if it has one, as the band's title. Outages that touch or overlap are drawn as one, since the consumer notes one for each stream it listens on. `outages` was empty on 20 December 2026, so that band has been seen only in tests and in a browser with stand-in data. A line marks each midnight UTC, with the day under it.

The interactions come from `flows`, an hour at a time: the hour the playhead is in, the hour before when the trail reaches back into it, and, while playing, the next hour, read ahead. `flows` names accounts, so the replay asks it only for replies, quotes, mentions, reposts, likes and follows, by kind in the request, and never for blocks. Like the `interactions` view it comes from, it has a row for each account an interaction touches, so a post that mentions three members is three rows. A busy hour had 1,290 rows on 20 December 2026 and a request returns at most 1,000, so an hour is read in pages, ordered by time, id, kind and subject so that no row is skipped or read twice. An hour with more than 20,000 rows is refused as an error. The player keeps 8 hours at most and lets go of those furthest from the playhead. While playing it waits at an hour still being read and stops at one that failed. The bar says why, the panel offers Try again, and Play asks for the hour again too. While the playhead is dragged it reads only where the playhead has stayed for 150 milliseconds, so a drag across the week reads the hour it ends in, not every hour it passes. `flows` keeps 7 days and is cleared at most once an hour, so a page left open for hours can find the first hours of its week empty.

Each interaction is drawn as on the live layer, a line in the actor's community colour with a ring at the end it reaches, but held still. The map shows what happened in the stretch behind the playhead that 2 seconds of playing covers: 2, 10 or 30 minutes at the three speeds, which play a minute, 5 minutes or 15 minutes of the week each second. A line stays whole for the first half of that stretch and fades over the second. At most 60 are drawn, the latest. With reduced motion asked for, the playhead moves once a second by a second's worth instead of every frame, and every line in the stretch is drawn whole. Only interactions between two accounts on the map are drawn; the panel counts the rest. Like the live layer, the replay draws the view with every account at its broadest communities.

The panel gives the moment in UTC; how many members were active, from the latest sample in the 10 minutes before it; whether it falls in an outage; the hour's counts by kind and between communities; and the 12 latest interactions before the playhead. Picking an account narrows the lines, the counts and the list to its own, and the kind menu narrows them to one kind.

The playhead goes in the address as `at` 0.3 seconds after it stops, never while playing, replacing the address rather than adding to the history, so a link opens the replay at that moment. The bar is a slider: an arrow key moves the playhead five minutes, Shift with an arrow or Page Up and Page Down an hour, and Home and End go to the ends of the week. Playing stops when the page is out of sight. "Back to live" on the bar opens the live layer, and the Live button's box has "Replay the past week". On a phone the bar sits under the map and the panel under the bar, at most 28% of the screen's height, and the time and notes beside the bar's controls are left out; the header has the time. When an hour can't be read, a line of its own under the controls says so.

The map makes live requests in these places: the day layer's reads above, the live layer's Jetstream lanes and its pulse, the replay's reads, and, when an account is picked, its display name and avatar from Bluesky's public AppView (`public.api.bsky.app`, `app.bsky.actor.getProfiles`). Nothing else leaves the browser, and nothing is sent anywhere about who is looking.

In the panel, "Their page here" opens the account in the Directory room and "Their repo" goes to aturi.to. The original also linked to a live graph tab and a relationships tool on aturi; those are on its `testing` branch but not on `main`, so the links are left out until the pages are released.

## Rebuilding the data

None of this runs as part of the site's build. The files in `static/graph/` are committed, and change only when someone runs these by hand. Node 22.6 or later, and 22.18 or later for the blocks, whose script runs the map's own TypeScript to find the finer communities.

### The graph

```sh
# From the snapshot the gathering scripts wrote ({ rows, meta }); that
# snapshot is not in this repository.
node scripts/build-graph-sample.mjs path/to/simcluster-members.json

# Add the blocks layer. Reads the network: about ten minutes for 537 accounts.
# Keeps every block in .graph-cache/simcluster/blocks.json and writes only
# the counts by community into the graph file.
node scripts/gather-graph-blocks.mjs static/graph/simcluster.json

# Count the blocks already read again, as after the communities change.
node scripts/gather-graph-blocks.mjs static/graph/simcluster.json --cached
```

The snapshot comes from a set of Python scripts (named in the snapshot's own `meta`) that are not in this repository or in aturi's. Without a new snapshot the first command has nothing to read; the second can be rerun on the existing file. Rebuilding the graph keeps its blocks only while the accounts, their links and their communities are unchanged, since those decide the groups the blocks are counted for. Otherwise it drops them and says to run the blocks script again.

`.graph-cache/simcluster/blocks.json` holds who blocks whom and must stay out of the repository.

### The interactions

```sh
# Each account's posts, reposts and likes of the last 90 days, from its own
# PDS. About ten minutes for 537 accounts. Writes
# static/graph/simcluster-interactions.json and leaves the graph file alone.
node scripts/gather-graph-interactions.mjs static/graph/simcluster.json [--days 90]
```

Each account's counts are kept in `.graph-cache/simcluster/interactions/` as they come in, so a stopped run carries on where it stopped, and a second run retries only the accounts that failed. The window ends when the first run started; delete that folder to read a new one.

### The portraits

```sh
SAMPLE=static/graph/simcluster.json
NODE="node --experimental-strip-types --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"

# 1. Read each account's recent posts, likes and follows into .graph-cache/.
#    About an hour for 537 accounts. A rerun fetches only what is missing or failed.
node scripts/graph-analysis/gather.mjs $SAMPLE

# 2. Draw posts for the tone ratings, in batches.
node scripts/graph-analysis/tone-sample.mjs $SAMPLE

# 3. Rate them (scripts/graph-analysis/README.md says how), then write the
#    portraits and the long report.
$NODE scripts/graph-analysis/portraits.mjs $SAMPLE
$NODE scripts/graph-analysis/report.mjs $SAMPLE
```

Steps 1 and 2 need the network. What they read goes into `.graph-cache/<id>/`, which is ignored by git and must stay out of the repository: it holds individual accounts' posts and likes. Only the portraits file, which has group figures, is committed.

`scripts/graph-analysis/README.md` has the detail: how tone is rated, what is compared with what, and what the privacy rules are.

## Tests

```sh
npm test
```

runs the map's test files with the rest of the site's. Most check the library against the shipped data: that the graph file parses, that every view builds, that the finer communities are stable, that the blocks in the graph file are counts by community with no account in them and fit the communities the map finds, that every portrait in the portraits file belongs to a community the map finds, and that the interactions file names only accounts in the graph and gives every view ties of each kind. If the graph is rebuilt and the communities move, the blocks and portraits tests fail until those are counted again. `networkDays.test.ts` checks the day layer's sums, shares, arrows and the days either side on made-up rows, `pop.test.ts` where the header buttons' boxes hang, `open.test.ts` how the address names the layer (an empty one is live, and choosing live takes it out), `phonePanel.test.ts` when the phone's panel comes up and goes, and `src/lib/simcluster/client.test.ts` checks the client's addresses, headers, paging, the pulse, errors and the limit on how long an answer is waited for against a fake `fetch`, so neither reads the database. `sample.test.ts` checks that the portraits are asked for again after an error, and that a missing file is remembered. `live.test.ts` checks which records become interactions (blocks included, which never do), the marks, the ledger's lines, counts and words on made-up messages, and `listener.test.ts` runs the listener against a fake WebSocket, a fake `fetch` and fake timers: the lanes it asks for, what it keeps, the pulse each minute, the pause, and the stop while the page is hidden. None of them opens Jetstream. `replay.test.ts` checks the replay's arithmetic on made-up rows: the week, the hours it reads, `at` in the address, the activity line and its gaps, the outages, the marks behind the playhead and the keys. `player.test.ts` runs the replay's player against a fake `fetch`, fake frames and fake timers: the requests it makes (never for blocks), the pages of a busy hour, the wait for a drag to stop, playing at a speed, the end of the week, reduced motion, a failed read and Try again, and the 8 hours kept.

## What changed in the port

- The tool's page sections ("What the sample shows", "Blocks in the sample", "How it was gathered") are in a dialog, "About this map", because the room is the map and has no page under it.
- The blocks layer counts communities, not accounts. The original drew every block as a line, sized each dot by how many accounts blocked it, and listed the most blocked accounts and the pairs that block each other. This one has none of that, and its file doesn't hold the blocks account by account.
- One map instead of two: the original drew a second copy for full screen. Here the same one grows to the whole window, so the zoom and the search survive the change. It opens with the original's animation and closes without one.
- The toolbar is one row at every width. The search box narrows first, then the menus and switches scroll sideways; the key in the header does the same. The counts of accounts and links are in the side panel, under the description, and no longer in the toolbar.
- At 760px and narrower the panel goes under the map and the key is left out (the panel names each community in its colour). The header is the room's name and the line saying what is drawn. The buttons that were in it (zoom, fit, Panel, About, full screen) are in the strip on the site's dock, by the thumb, with two more: Find, which opens the search as a sheet under the header, where the keyboard leaves it in view, and Options, which brings the menus and switches up from the dock. With the whole window the map is over the dock, so the same buttons are in a bar at its own foot. Under 360px wide the eight buttons narrow from 36px to 31px so they fit a 320px screen.
- On a phone the panel starts shut on every visit, and the map has the height it took (on an iPhone 13, 493px of map in place of 254px). Picking an account, a pair or a community brings it up, 36% of the screen's height or 42% for an account or a pair, and dropping the pick puts it away again. The Panel button brings it up or puts it away, and a panel brought up that way stays when a pick is dropped. None of this is kept between visits. A wide window's panel starts open and remembers being closed, as before (`src/lib/ui/panel.svelte.ts`).
- The wheel zooms and a drag pans everywhere, as the original's full screen did, since the room has nothing to scroll.
- Colours, type, corners and edges are this site's tokens, so the map follows the site in light and dark.
- The icons are drawn in `Icon.svelte`; the original used an icon package.
- The tests ran on Node's test runner; they run on vitest through a small shim (`testAssert.ts`) with their bodies unchanged.

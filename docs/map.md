# The Map room

The Map room (`/map`) draws the simcluster as a social graph: every account a dot, placed so that accounts with the same mutuals sit together, on the ground its community holds. You can pan and zoom it, find an account, pick one to see its links, pick a second to see what joins the two, split the communities into finer ones, and switch layers: one shows who blocks whom, and five more show who replies to, quotes, reposts and likes whom, one kind at a time or all four weighed together.

## Where it came from

The map, its data and its analysis were built for the Social graph explorer on aturi.to and ported from there:

- Source: `github.com/atpota-to/aturi`, branch `testing`, commit `ef585dd`.
- Licence of the ported code: MIT in this repository (see `LICENSE`), copyright dame. In aturi the same code is GPL-3.0-or-later. Each ported file says so in a header comment, with the path it came from.

The library code is the original's with only formatting changed. The interface was rewritten from React to Svelte 5 with the same behaviour and wording, and restyled with this site's tokens and shared classes.

## What is where

| Path                                                                | What it is                                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/routes/map/+page.svelte`                                       | The room: reads the address, loads the graph, shows the explorer                                             |
| `src/lib/map/networkGraph.ts`                                       | The graph file's format and everything worked out from it: views, links, blocks, territories, labels, search |
| `src/lib/map/networkCommunities.ts`                                 | Finer communities, found in the browser (Louvain)                                                            |
| `src/lib/map/networkInteractions.ts`                                | The interactions file's format, and the interaction layers worked out from it: ties, weights, lines, counts  |
| `src/lib/map/networkPortraits.ts`                                   | The portraits file's format                                                                                  |
| `src/lib/map/*.test.ts`                                             | Their tests, run by `npm test`                                                                               |
| `src/lib/map/MapExplorer.svelte`                                    | The header, key, toolbar, and the state that ties the map to the panel                                       |
| `src/lib/map/MapCanvas.svelte`                                      | The map itself (SVG, d3-zoom)                                                                                |
| `src/lib/map/side/`                                                 | The panel beside the map: overview, account, pair, and the same three for blocks and for interactions        |
| `src/lib/map/MapAbout.svelte`                                       | "About this map": what the sample shows and how it was gathered                                              |
| `src/lib/map/open.ts`                                               | The address: what is being looked at, and the full screen                                                    |
| `src/lib/map/map.css`                                               | Every style the map has, under `nx-`                                                                         |
| `static/graph/simcluster.json`                                      | The graph                                                                                                    |
| `static/graph/simcluster-portraits.json`                            | A portrait of each community                                                                                 |
| `static/graph/simcluster-interactions.json`                         | Who replied to, quoted, reposted and liked whom, and how often                                               |
| `scripts/build-graph-sample.mjs`, `scripts/gather-graph-blocks.mjs` | Build the graph file                                                                                         |
| `scripts/gather-graph-interactions.mjs`                             | Build the interactions file                                                                                  |
| `scripts/graph-analysis/`                                           | Build the portraits file                                                                                     |

## The address

What is being looked at is in the query string, so a link reopens it:

| Parameter | Meaning                                                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| `view`    | Which accounts are drawn: empty for all of them, `core` for the simcluster label only                                 |
| `layer`   | Empty for mutuals, `blocks`, or `replies`, `quotes`, `reposts`, `likes` or `interactions` (all four weighed together) |
| `split`   | How many times the communities are split again: empty, `1` or `2`                                                     |
| `account` | The handle or DID of the account picked                                                                               |
| `with`    | The account it is compared with                                                                                       |

`/map?account=<handle>` opens zoomed in on that account. Picking on the map replaces the address instead of adding to the history, so Back leaves the room in one step. The map takes the whole window while the address ends in `#graph`, so Back closes that too.

How the map is drawn (colour by, which links or ties, the two switches, and how much each kind of interaction counts) is not in the address and starts from the defaults on each visit.

## The data

`static/graph/simcluster.json` holds 537 accounts: those the labeler `mods.ver.ooo` labels simcluster or simcluster-friends. For each it has the DID, the handle, the PDS host, some hosting history, a position, a community, the accounts it is mutuals with, and the blocks between accounts in the file. All of it was read from public endpoints, signed out, on 19 December 2026. The file's own `notes`, shown under "About this map", say how each part was gathered.

It is a snapshot. Handles, follows and blocks change, and the file does not follow them until someone gathers it again.

`static/graph/simcluster-interactions.json` holds, for the same accounts, how many times each one replied to, quoted, reposted and liked another one's posts in the 90 days to 20 December 2026, as one count per pair and kind. It was read from each account's own repo. It keeps no post, no link to a post and nothing about accounts outside the sample, and actions on one's own posts are left out. It names accounts by DID, so it still lines up if the graph file is rebuilt in another order. It is several times the size of the graph file, so the map reads it only when one of the interaction layers is picked, or "About this map" is opened; the Directory room never reads it. Its `note`, shown under "About this map", says how it was read, how many accounts could not be read, and how many made so many records that only the latest 50,000 of a kind were counted.

Like the blocks, these counts come from public records that anyone can read from the network, but gathered into one file they are easier to read than they were. They say how often, never what was said.

#### How "all interactions" weighs the kinds

Likes outnumber replies many times over, so a plain sum of the four would be the likes layer again. Instead each kind is first given the same share of the total, whatever its count, so that one reply counts for as many likes as there are likes to every reply, and so on for quotes and reposts. Sliders in the panel scale those shares (0 leaves a kind out). On every interaction layer a dot's width counts the accounts that interacted with it, not how often, so one keen follower doesn't make anyone large, and the lines come in three bands: the faint half of all ties, the middle, and the strongest tenth.

`static/graph/simcluster-portraits.json` holds figures for groups only. It names no account in the sample and quotes no post (see `scripts/graph-analysis/README.md`, "Privacy").

The map makes one live request: when an account is picked, its display name and avatar are read from Bluesky's public AppView (`public.api.bsky.app`, `app.bsky.actor.getProfiles`). Nothing else leaves the browser, and nothing is sent anywhere about who is looking.

In the panel, "Their page here" opens the account in the Directory room and "Their repo" goes to aturi.to. The original also linked to a live graph tab and a relationships tool on aturi; those are on its `testing` branch but not on `main`, so the links are left out until the pages are released.

## Rebuilding the data

None of this runs as part of the site's build. The files in `static/graph/` are committed, and change only when someone runs these by hand. Node 22.6 or later.

### The graph

```sh
# From the snapshot the gathering scripts wrote ({ rows, meta }); that
# snapshot is not in this repository.
node scripts/build-graph-sample.mjs path/to/simcluster-members.json

# Add the blocks layer. Reads the network: about ten minutes for 537 accounts.
node scripts/gather-graph-blocks.mjs static/graph/simcluster.json
```

The snapshot comes from a set of Python scripts (named in the snapshot's own `meta`) that are not in this repository or in aturi's. Without a new snapshot the first command has nothing to read; the second can be rerun on the existing file.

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
#    About an hour for 537 accounts. A rerun fetches only what is missing.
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

runs the four map test files with the rest of the site's. They check the library against the shipped data: that the graph file parses, that every view builds, that the finer communities are stable, that every portrait in the portraits file belongs to a community the map finds, and that the interactions file names only accounts in the graph and gives every view ties of each kind. If the graph is rebuilt and the communities move, the portraits test fails until the portraits are rebuilt too.

## What changed in the port

- The tool's page sections ("What the sample shows", "Blocks in the sample", "How it was gathered") are in a dialog, "About this map", because the room is the map and has no page under it.
- One map instead of two: the original drew a second copy for full screen. Here the same one grows to the whole window, so the zoom and the search survive the change. It opens with the original's animation and closes without one.
- The toolbar is one row at every width. The search box narrows first, then the menus and switches scroll sideways; the key in the header does the same. The counts of accounts and links are in the side panel, under the description, and no longer in the toolbar.
- At 760px and narrower the panel goes under the map, the key is left out (the panel names each community in its colour), and the toolbar is behind a "Search and options" button in the header, where it drops down as a sheet.
- The wheel zooms and a drag pans everywhere, as the original's full screen did, since the room has nothing to scroll.
- Colours, type, corners and edges are this site's tokens, so the map follows the site in light and dark.
- The icons are drawn in `Icon.svelte`; the original used an icon package.
- The tests ran on Node's test runner; they run on vitest through a small shim (`testAssert.ts`) with their bodies unchanged.

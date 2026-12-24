# Landmarks

Landmarks is a room with rooms inside it. Each one is a project the simcluster has made its own, run by somebody in it. These rooms read what each project publishes on atproto and show it, and say whose it is. Nothing here belongs to the group's space, so the rooms are open to visitors.

| Room        | Whose                                                                                                         | What it reads                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Top Chicken | The ranking and its bot by dave (dave.9000ish.uk), after Grace (gracekind.net); the labeler by thebadcode.com | The bot's announcement posts, and before 6 June 2026 dave's; the labeler's labels    |
| Museum      | Norvid (norvid-studies.bsky.social)                                                                           | Norvid's replies in his two art threads, and the posts they quote                    |
| BiskBot     | rob (bisks.net)                                                                                               | The records @buildthis.bisks.net keeps of its builds (`net.bisks.buildthis.request`) |

The rooms inside are listed in `SUBROOMS` in `src/lib/rooms.ts`, with Create's Whiteboard and Music, which are the same kind of thing (`LANDMARKS` there is these three). Each has its own page under `src/routes/landmarks/` and its own colour, one of the palette's inks for drawings (`--data-1` to `--data-3`). People in them count as being in Landmarks. Home draws them as doors inside the Landmarks tile, and the list of places and the overview list them under it.

## Where the data comes from

Each room starts from a snapshot in `static/landmarks/` and tops it up in the visitor's browser with what the project has published since (`src/lib/landmarks/live.ts`). The room opens on the snapshot as soon as it is read, and the topped-up one takes its place when it comes, leaving a search, a sort, a list or a preview as it was. Where the address names something the snapshot doesn't have, the room waits for the top-up before it says there is no such thing. If the top-up fails, or takes more than eight seconds, the snapshot stays and the room says how old it is.

| File               | Gathered from                                                                                              | Topped up from                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `top-chicken.json` | Both accounts' posts, from their own PDSes (`listRecords`); each winner's label from the labeler           | The bot's latest posts (`getAuthorFeed`, public AppView)                          |
| `museum.json`      | Constellation's backlinks to each thread's first post, then Norvid's replies from the AppView (`getPosts`) | The thread below the last piece (`getPostThread`), following Norvid's own replies |
| `bisk.json`        | Every record in the bot's repository, from its PDS                                                         | The newest records (`listRecords` on its PDS), until one the snapshot already has |
| `people.json`      | The two files above, for the accounts in `static/graph/simcluster.json`                                    | Not topped up                                                                     |

The labeler does not answer browsers from other sites (it sends no CORS headers), so labels are read only when the snapshot is gathered. It gives each account one label, the highest it holds: `top-chicken` (reigning), `tiptop-chicken` (holds the record) or `top-chicken-alumni`.

To gather the snapshots again:

```sh
node scripts/gather-landmarks.ts                    # all of them, about 30 seconds
node scripts/gather-landmarks.ts --only museum      # or top-chicken, or bisk
```

Node 22.18 or later runs the script as it is. It reads only public endpoints, signed out. dave's account is read once: after that the script keeps the crowns it already has from before the bot took over.

## What is kept, and what is not

- **Top Chicken**: for each crown, when it was announced, the winner's DID and handle as written, the likes on the winning post, which post won, and the window's numbers when the announcement gives them. A crown is read from the post's mention of the winner, not the handle in its text, because handles change. The very first announcement linked nobody, so its winner is the author of the post it quotes.
- **Museum**: the shape of the threads only. For each piece, Norvid's reply's rkey, when he posted it, which record it quotes and Norvid's note on it, if he wrote one. What a piece shows is read from Bluesky when someone looks at it, so a post its author deletes is gone here too. Replies with words only hang nothing; a reply with a link out hangs the link; one with pictures hangs itself.
- **BiskBot**: what was built, for whom, when, and the bot's note on it, cut to 280 characters. Never the brief the bot works from: it quotes whole threads, other people's posts among them. The browser's top-up reads whole records (the PDS has no other way to give them) and drops the brief at once.
- **People who ask not to be shown.** Bluesky's `!no-unauthenticated` label asks apps not to show an account to signed-out visitors, and nobody signs in to read these rooms. The museum keeps only the DID of an artist with that label: their pieces hang as blank frames with a link to Bluesky, they are not in the list of artists, and their page in the Directory does not count their pieces. Posts are checked again when they are read, and pictures Bluesky labels for adults stay behind a link, as bsky.app hides them from signed-out visitors. Both hold for a post quoted inside another: its picture is left out, on the plinth and on the wall. A link card is shown only when its link is a web address.

## The rooms

**The front** (`/landmarks`) has a door to each room with a line or two of what is going on in it, read live.

**Top Chicken** (`/landmarks/top-chicken`) shows the reigning chicken and the winning post, the numbers (crowns, chickens, the record, the middle value, the longest run of days), the likes on every winning post as a chart, the most crowned, the biggest crowns, the record each time it was broken, how it works, and every crown day by day as a table, which holds the chart's numbers too. The Directory's cards and pages show each account's crowns.

**The museum** (`/landmarks/museum`) is laid out as a plan: each thread a wing, each month a gallery, each as wide as it is full. What is open is in the address: `?gallery=1-2026-03` is a month's wall, `?piece=<rkey>` one piece on its plinth, `?artist=<did>` everything by one person. From a piece, Previous and Next (or the arrow keys) walk through the whole museum in the order Norvid hung it, crossing from one wing to the next; "Walk on by itself" moves on every nine seconds; "Wander" goes anywhere.

**BiskBot** (`/landmarks/bisk`) shows the numbers, the latest builds (one per site), builds by week, every site with a search and three orders, and who asks. `?site=<name>` opens one site: every change made to it with the bot's note and a link to the ask, and a preview in a sandboxed frame that can run the site's scripts but cannot reach this page. `?who=<did>` keeps the list to one person's asks.

## Adding a landmark

Add it to `SubroomId` and `SUBROOMS` in `src/lib/rooms.ts` (a free ink, a line about it, its name for its own front page and the query keys that open something inside it), give it a page under `src/routes/landmarks/`, and say whose it is in the room and here. If it needs a snapshot, add a part to `scripts/gather-landmarks.ts` and a loader to `live.ts`, and set out above what it keeps. Only `--data-1` to `--data-3` are free for rooms inside Landmarks: Landmarks itself wears the fourth.

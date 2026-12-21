# simcluster

The simcluster’s own site: thirteen rooms laid out on one grid. Home is a canvas that fills the window and can be dragged and zoomed. Each room is a rectangle on it, the site's mark stands in the square in the middle, and each person who is around is a disc in the room they are in, with their picture when they have one. Tapping a disc brings up their ID card, and the card opens their full profile.

| Room           | What it is                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Chat           | One live room.                                                                                                    |
| Feed           | What the cluster posts on Bluesky, live. Signed in, like, repost, reply and quote from it.                        |
| Listening room | What the cluster plays on teal.fm and Rocksky: now, today and this week. And a shelf of music made here, to play. |
| Forum          | Threads, for things that do not need an answer today. Replies nest and fold away, and can @mention members.       |
| Map            | The social graph of the cluster, as an explorer you can pan and zoom.                                             |
| Lab            | Projects, prototypes and experiments by members, with upvotes.                                                    |
| Arcade         | Small games with scoreboards: draw a circle, test your reactions, count ten seconds, and more.                    |
| Icebreakers    | One question a day, answered by whoever feels like it. Members add questions to the rotation.                     |
| Polls          | Questions put to the group, with a vote and comments on each.                                                     |
| Directory      | Every account in the cluster, searchable, with a page each.                                                       |
| Whiteboard     | One big board to draw on, put sticky notes up and rub things out.                                                 |
| Rainshare      | What members want made or need a hand with. Point your agent at one and send a PR.                                |
| Landmarks      | The cluster's own institutions, with a room each inside it.                                                       |

Landmarks is a room with rooms inside it, one for each project the cluster has made its own: Top Chicken (the daily crown, every crown since it began), Norvid's museum (his art threads, hung as galleries you can walk through) and BiskBot (every site the bot has built, and who asked). Each is somebody else's project: the rooms read what it publishes and say whose it is. `docs/landmarks.md` has the details.

Rainshare is the group's board on [Rainshare](https://rainshare.dev), kept in a space of its own so only members see it. A member asks for something they'd like made or need help with, and another member copies the prompt for their agent, says they're on it, and turns in the pull request. The same asks show on rainshare.dev to members signed in there with their groups, and the room links out to it for anything it doesn't do itself. `docs/atproto.md` has the details.

There is also an About page, which says what the simcluster is, where the name came from, and how people become part of it, and a Settings page. The About page is an essay in a card over a canvas like Home's, and on the canvas is a timeline of every date the essay gives. The two keep step: reading the essay moves the timeline and draws its line as far as you have read, and pressing a moment on the timeline brings the essay to where that moment is told.

## Status

The site is connected to atproto. The rooms that keep what people write (chat, forum, polls, lab, arcade, icebreakers, whiteboard) are for members of the group, and keep it in the group's rooms space, which was made on 20 December 2026. Rainshare is for members too, and keeps its asks in the group's Rainshare board space, made the same day. The Feed, the listening room, the Map, the Directory and Landmarks are open to anyone. `docs/atproto.md` has the details.

- **Sign-in** is atproto OAuth, in the browser, with any atproto account. The site never sees a password.
- **Posting to Bluesky.** Signed in, the Post button among the site's tools opens a composer that counts, links, mentions and tags the way Bluesky does. A post can have up to four pictures with descriptions and content warnings, and a link card or an embedded post, feed, list or starter pack; several posts go out together as a thread. The composer can also reply, quote, edit a post within Bluesky's five-minute window, and delete; the Feed's Reply and Quote buttons and its "…" menu open it for those. Posts go into the person's own account. The sign-in screen has a box for the posting permission, which replying, quoting, editing and deleting from the Feed need too. It can be unticked, and then the site asks the first time someone posts or replies. Not yet tried with a real account, and Bluesky's handling of edits was read from its reference code, not confirmed in production. See [docs/atproto.md](docs/atproto.md#posting-to-bluesky).
- **The group** is the Atmosphere Group `simcluster.net`, whose address on Canopy is `simcluster.canopy.site`. The Group page shows its profile and rules, and lets a signed-in person accept an invitation, confirm their membership or leave. For someone who isn't invited it says where invitations go (the labelled accounts) and how the label is come by, rather than telling them to ask a member, since only admins can invite. Roles, rules and invitations are still run in Canopy's console.
- **Moderation.** A member can report a line in the chat, a thread or reply in the forum, a poll or a comment on one, or an icebreaker answer, from the "…" beside it. The report goes to the group's host. Admins and moderators get a back room (`/backroom`, in the account menu) with the reports, what the group has hidden in the rooms, and the member list. Hiding something, resolving a report and putting a member out are done as the group: the admin or moderator signs in to the group's own account at canopy.site, which checks their roles, and they stay signed in as themselves in the rooms. Hiding writes a `!hide` label into the rooms space, and every member's browser leaves the labelled record out. Moderators can read and resolve reports and put members out; on 20 December 2026 their role was also given labels in the rooms space, for Hide, which hasn't been seen working yet because nobody holds the role. Not yet tried with real accounts or against canopy.site. See [docs/atproto.md](docs/atproto.md#moderation).
- **Who gets in.** For now the group takes members by invitation, and the first invitations go to every account with the simcluster or simfriends label in the Directory. Signing in ends on a screen that says where you stand: an invitation to accept, which writes your confirmation into your own account and ends with your badge handed to you and the way in; no invitation yet, for a labelled account; or how to get one, for anyone else. A member who has confirmed goes straight in. `docs/atproto.md` maps every case.
- **Rainshare**: for a member, asks, the notes that someone is on one, pull requests turned in, and comments are Rainshare's own records (`dev.rainshare.*`) in the group's Rainshare board space, in each member's own account. The room uses Rainshare's code for them, copied into `src/lib/rainshare/kit.js` by `scripts/vendor-rainshare-kit.mjs`. Asking starts with what it is: something for this site, which points the ask at the site's own repository on GitHub (the default, and how members suggest what they'd like added or fixed; `/rainshare?suggest` opens the form for one), one of your projects, picked from the repos and open issues the form finds for you on Tangled, knotless and GitHub, or an idea. Members who signed in before the room was added are asked to sign in again, for the board's permission. Not yet tried with real accounts. See [docs/atproto.md](docs/atproto.md#asking).
- **Members only, except the Feed, listening room, Map, Directory and Landmarks.** Signed out, Home shows the members' rooms locked and opens the sign-in box once in a tab (on a phone, the dock has a Sign in button), and each of those rooms' pages says it is for members. Signed in but not a member, they point to the Group page. Who is around shows only to members, even in the open rooms, and a member can hide where they are. There is no demo mode and no sample content.
- **Work in progress.** Home says so on the mark's tile, in a line under the site's name set the way a room's line is ("Members only", "Open to all"), so members and visitors both see it. Signed out, the note in Home's corner (the sheet, on a phone) ends with a line that says it again and links to the group's account on Bluesky, @simcluster.net, and to the code on GitHub and Tangled. The About page's "This site" section says the same in a paragraph. The Bluesky link opens in the app the visitor picked, like the site's other Bluesky links. The addresses are in `src/lib/site.ts`. `TANGLED_URL` there is the repository on Tangled, [tangled.org/simcluster.net/simcluster](https://tangled.org/simcluster.net/simcluster), under the group's account; setting it to `null` takes the Tangled links away. That repository is a copy of main, pushed from GitHub by `.github/workflows/mirror-tangled.yml` whenever main changes. The workflow needs the `TANGLED_SSH_KEY` secret, and its comments say where the key's public half goes; without the secret it skips. The Bluesky account is the group's own, the one the Group page shows: simcluster.net became the group's handle on 20 December 2026, and Bluesky shows its profile.
- **Settings.** The Settings page holds whether other members see where you are, light or dark, the palette, and where Bluesky links open. Signed out they are kept in the browser. Signed in they are also kept in a personal space in your own account (`net.simcluster.settings`), so every device you sign in on shares them. Nothing is written there until you change something. Hiding where you are stops your tabs writing presence and deletes the record already there; it doesn't hide what you write. Not yet tried with a real account. See [docs/atproto.md](docs/atproto.md#settings).
- **The rooms**: for a member, chat lines, threads, Lab entries, votes, scores, icebreaker answers and questions, polls with their votes and comments, whiteboard drawings and notes, and presence are records in the group's rooms space (`net.simcluster.rooms`), kept in each member's own account. Only members can read the space; the group's host enforces that. An admin has to create the space once.
- **The arcade** has six games: Perfect circle, Reaction time, Ten seconds (stop a clock you can't see at ten seconds), Number memory (type back a number that grows a digit each time), Target practice (twenty targets, hit each as fast as you can) and Typing speed (thirty seconds of common words, scored in words a minute at five characters a word, counting only what was typed right). Each finished game writes one `net.simcluster.score` record into the rooms space, in the player's own account. Each game's scoreboard shows every player's best, and the Arcade's front page has standings across all six: the top three on each board come first, second and third there, and players are ranked by how many of each they hold. Boards and standings count all time or the last 7 days. Scores are taken on trust. The boards only check that a score is within its game's range (`GAME_RANGE` in `src/lib/atproto/records.ts`), so a member who writes a record by hand can put any score in range on a board. Ten seconds, Number memory and Target practice have been tried in a browser against a stand-in for the space, not with real accounts. Typing speed has been tried the same way, with a script pressing the keys, in a desktop window and a phone-sized one. It has not been tried with a real account, or on a real phone's keyboard, where autocorrect and word suggestions are the likeliest things to get in the way.
- **Notifications.** A bell among the site's tools opens the latest, and the Notifications page has them all. Members hear about replies, comments and votes on what they wrote, upvotes, answers to their icebreaker questions, someone beating their arcade score and their handle in the chat or the forum, all worked out in the browser from the rooms it already reads, and see new threads, polls and Lab projects. Announcers listed in `src/lib/atproto/config.ts` (for now @dame.is) can post an announcement from the page, which everyone sees, signed in or not; it is a public record in the announcer's own account. Anyone signed in can also allow the site to read their Bluesky notifications: it shows all of them, marks those from accounts in the cluster, and counts only those on the bell. It never marks anything as read in Bluesky. Filters narrow the list to the simcluster's, Bluesky's or announcements. Both permissions are asked for when first wanted, not at sign-in. What has been read is kept in the settings space, so the bell agrees across devices. Not yet tried with real accounts. See [docs/notifications.md](docs/notifications.md).
- **Polls.** A member puts a question to the group with two to ten answers, and chooses whether it runs with no end or until a set time. Under "Advanced" they can let people pick several answers, or rank them (counted by instant runoff), and show how the votes stand to everyone rather than only to people who have voted (the default). Votes can be changed or taken back while a poll is open. Each poll has its own comments, and whoever asked it can delete it. Votes are not secret: any member's app can read who voted for what, and the page says so. Closing goes by the dates members' apps write, so it holds only as far as those apps are honest. Tried in a browser against a stand-in for the space, not yet with real accounts. See [docs/atproto.md](docs/atproto.md#polls).
- **Icebreaker questions from members.** Anyone in the group can add a question. New ones come up in the order they were added, one a day, then go round with the rest. The page shows what is coming up, and you can take your own question back until its day. Each person can have three waiting at once. See [docs/atproto.md](docs/atproto.md#icebreaker-questions).
- **Signing in again.** Polls and members' questions are three new kinds of record, and the sign-in names every kind the site writes, so anyone who signed in before them is asked to sign in again.
- **Sign-in** follows Anisota's: a handle (with matching accounts listed as you type), then "Is this you?" with the server you are about to sign in at, then that server's own page. Someone without an account can make one at a host from the same box.
- The Map and Directory rooms read a saved snapshot of the graph from `static/graph/`: 537 accounts, as labelled on 19 December 2026. It does not update itself. That is public data, not anything in the group's space, so these two rooms are open to visitors (`OPEN_ROOMS` in `src/lib/rooms.ts`).
- Above its list, the Directory links to the [starter pack](https://bsky.app/starter-pack/mods.ver.ooo/3simcluster22) that @mods.ver.ooo makes from the simcluster label, for following those accounts on Bluesky in one go. By its own description the pack follows the label, so it can differ from the saved snapshot (228 accounts on 20 December 2026, against 229 in the snapshot), and it has nobody labelled simfriends.
- The Map's blocks layer counts blocks by community, never by account: the graph file holds how many blocks each community's accounts made on each community's, for groups of at least 10 accounts, and not who blocks whom.
- The Map's interaction layers (replies, quotes, reposts, likes, and all four weighed together) read a second snapshot beside it: how often each of those accounts replied to, quoted, reposted or liked another's posts in the 90 days to 20 December 2026, one count per pair. It names no post and nobody outside the sample, and it does not update itself either.
- The Feed reads every post and repost by those 537 accounts from Bluesky's Jetstream, in the visitor's browser, and the posts themselves from Bluesky's public AppView. Nothing is stored here, and it reaches back about a day and a half at most. Signed in, anyone can like, repost, reply and quote, and edit or delete their own posts, and those go into their own Bluesky account. `docs/feed.md` has how it works and what it can't do yet.
- The listening room reads the plays and scrobbles those accounts' scrobblers write to their own accounts (teal.fm and Rocksky), today's and the last seven days', from each account's host, and hears new ones on Jetstream. It merges the listens that arrive twice, charts tracks, artists and albums, and shows who is playing what right now. Spotify and Apple Music links come from the records or from BridgeBeats, or are a search. It also shelves the tracks members have put on plyr.fm, and a small player at the foot of the page plays them and keeps playing from room to room. It writes nothing and scrobbles nothing. `docs/listening.md` has the details, and what was and wasn't tried.
- Landmarks start from snapshots in `static/landmarks/`, gathered on 20 December 2026 by `scripts/gather-landmarks.ts`, and top themselves up from each project's own posts and records in the visitor's browser, so a new crown, piece or build shows without a new snapshot. A person's page in the Directory shows their Top Chicken crowns, their pieces in the museum and their BiskBot builds.
- Each account in the Directory has a card, on its own page and in small in the list: its picture, name and handle, a number, the label it carries, and the communities the Map finds it in, from the file's own (A, B, C) down to the finest. The mark on the card is lit where its community is, and the page's card has a small map with the account's place on it. The number is the account's place in the saved list: the simcluster label first, then simfriends, each in order of identifier. It is a serial, not a rank, and it can change when the list is read again. The labeler put its labels on in batches within a few minutes, so its records give no order of joining to number by.
- **Three ways to lay out the Directory.** Buttons just over the list switch between the small cards in a grid, a list of fuller cards (each with its bio, pronouns, follower and post counts, and where the account is hosted), and a ledger: one line to an account, in columns, whose headings for the number, the handle and the mutuals put it in that order. The browser remembers the choice (`src/lib/directory/view.svelte.ts`). An account's page still shows its mutuals as cards.
- **Who has joined, for members.** A member of the group sees a small seal beside the number of each account on the group's member list, in all three layouts, and can narrow the Directory to the accounts that have joined or to those that haven't. Nobody else sees either, since the group's host gives its member list to members only (`docs/atproto.md`).
- **Following and blocking.** Signed in, anyone can follow, unfollow, block and unblock accounts on Bluesky from a Directory card (follow only), an account's page or the Map's panel for an account, and sees whether the account follows them, any block either way, and who they follow that follows it too. The Directory can be narrowed to the people they follow, the people who follow them, both, or neither. The follows and blocks are records in their own repo, as with any Bluesky app. `docs/atproto.md` has the details.
- **Where Bluesky links open.** A link to a Bluesky profile or post (the button on an account's page, the link in the Map's panel, a known follower's name, the About page's sources, the posts and accounts in the Feed and the Landmarks) opens in the app the visitor picks. Until they pick one, pressing such a link opens a short list of apps beside it to choose from, with a box to remember the choice; for someone signed in whose [Aturi client declaration](docs/atproto.md#the-aturi-declaration) names an app, links open there instead. Bluesky, Blacksky, Impro, Anisota, Mu and Lea are listed first, and the rest under "More apps"; Parfait joins the first six once Aturi's catalog lists it. The list of apps, their marks and how each one spells a profile's or a post's address come from Aturi's catalog, [`@aturi.to/waypoints`](https://www.npmjs.com/package/@aturi.to/waypoints). The choice is kept in the browser's local storage, and for someone signed in also in their settings space. The Settings page shows a signed-in person's declaration and can publish the app picked here as it, only when they press Publish (their server asks first). The declaration's lexicon is so far only on a testing branch of Aturi, so its helpers are copied into `src/lib/clients/` until the package exports them, and publishing has not been tried with a real account. Starter packs and feeds still open on bsky.app: the catalog has no address for a starter pack in another app, and reads a feed's address as its maker's profile.
- **The consumer** in `consumer/` is a separate program, for a server, that keeps a record of what the cluster does on the network in Supabase: every Bluesky record its accounts make (for 7 days; other apps can be added), the follows and blocks between them, how many members were active in each half hour, joins and leaves by label, and daily roll-ups by community and subgroup. It is built and tested against a local database but not yet running. `docs/consumer.md` has what it keeps and how the site can read it.
- **Crossings** (`/map/crossings`, linked from the Map) is a game across the borders between the Map's three communities, counted by the consumer from ordinary Bluesky activity. A reply exchange or a new mutual follow between people on different teams lays planks on the bridge between their communities, and each week the team with the highest share of its people crossing wins. Upvotes in the Lab from other teams count too, counted in members' browsers. The page shows team totals only, and anyone can opt out from it, which writes a public `net.simcluster.optout` record to their own account. It needs `consumer/sql/003_crossings.sql` in Supabase and the project's public key at build time, and no season has run yet. `docs/crossings.md` has the rules and how to run a season.
- Names, pictures and bios in the Directory are not stored here. They are read from Bluesky's public API in the visitor's browser each visit. An account that asks apps not to show it to signed-out visitors (Bluesky's `!no-unauthenticated` label) is listed by handle only.

## Run it

You need Node 22.17 or newer.

```sh
npm install
npm run dev
```

The dev server is at `http://127.0.0.1:5173`. Signing in works there as a loopback client; `docs/atproto.md` explains the production setup (`PUBLIC_SITE_ORIGIN`, and what to know about Vercel previews).

Other commands:

```sh
npm run check    # types, and Svelte's own checks
npm test         # unit tests (Vitest)
npm run lint     # formatting check (Prettier)
npm run format   # fix formatting
npm run build    # static site into build/
npm run palettes # rewrite src/palettes.css after changing a palette
npm run preview  # serve build/ locally
npm run lexicons # regenerate src/lib/lexicons from lexicons/
```

The site builds to static files with `@sveltejs/adapter-static`, so any static host can serve it. Pages are rendered in the browser, since everything they show is in the browser. The build writes one small HTML file per account in the directory, so `/directory/<handle>` works without a server.

The build also draws a share card for every page: the picture, title and line a link to it shows when it is posted somewhere. `docs/share-cards.md` has what they look like and how they are made.

It is deployed on Vercel, which the adapter recognises: there is no Vercel configuration in the repository.

## How the code is laid out

```
src/
  app.css               sizes, fonts, and what each colour token is for
  palettes.css          every colour, for each palette in light and dark (generated)
  routes/
    +page.svelte        Home: the canvas of rooms
    chat/ feed/ forum/ lab/ icebreakers/ listening/ map/ polls/ whiteboard/
    arcade/             the arcade, one folder per game
    directory/          the list, and [account]/ for each account's page
    landmarks/          the front, and top-chicken/ museum/ bisk/ inside it
    rainshare/          the group's Rainshare board: the asks, one ask, asking
    about/              what the simcluster is
    group/              the group: profile, rules, your membership, members
    backroom/           for admins and moderators: reports, what is hidden, members
    settings/           your settings, and where they are kept
    notifications/      every notification, and posting an announcement
    oauth/callback/     where signing in comes back to
    og/                 the share cards' pictures, drawn when the site is built
  hooks.server.ts       writes each page's share card tags into its head
  lib/
    rooms.ts            the rooms, and which grid cells each one takes
    place.ts            where an address sits, and what is one level up from it
    floor/              Home's canvas: the room tiles, the mark in the middle, the card for what is picked, a person's ID card,
                        and the minimap of who is where
    about/              the About page's sources, and its timeline: the moments, how they are laid out, the canvas
    atproto/            sign-in, the group, the shared rooms, moderation, the settings space, members' faces (docs/atproto.md)
    settings/           your choices, kept in the browser and in your account
    notifications/      the bell's notifications: from the rooms, announcements, Bluesky (docs/notifications.md)
    bluesky/            the composer for posting to Bluesky
    lexicons/           generated from lexicons/ by npm run lexicons
    data/               the store, presence, text helpers, the icebreaker rotation, poll tallies
    arcade/             scoring for each game, the scoreboards and the standings
    board/              the whiteboard: its geometry, drawing on a canvas, the board itself
    polls/              a poll's card: its answers, voting and the results
    moderation/         the "…" menu on what members write, the report form, the back room's queue
    map/                the graph explorer
    directory/          the list built from the graph, the cards, and live Bluesky profiles
    feed/               the Feed: Jetstream, the timeline, posts, taking part (docs/feed.md)
    listening/          the listening room: plays, charts, links, the plyr.fm shelf and the player (docs/listening.md)
    landmarks/          reading each landmark's posts and records, and their rooms
    rainshare/          the Rainshare board's space, the board built from it, and Rainshare's kit
    relations/          following and blocking: how you and an account stand, and the buttons
    clients/            where Bluesky links open: the apps from Aturi's catalog, the chooser, the list beside a link, the Aturi declaration
    og/                 share cards: what each page's says, and how it is drawn (docs/share-cards.md)
    ui/                 the site's tools, the overview, logo, room page frame, compose box, sign-in box,
                        locked view, discs,
                        and what shows while something is on its way
    theme.svelte.ts     light or dark, and which palette
lexicons/               the shared rooms' record types, as lexicon JSON
consumer/               a program for a server: everything the cluster's accounts do, from Jetstream
                        into Supabase, for the Map's replay and a dashboard (consumer/README.md)
static/graph/           the saved graph the Map and Directory rooms read
static/landmarks/       the snapshots the Landmarks rooms start from
scripts/                the scripts that gathered and analysed that graph,
                        gather-landmarks.ts, which writes static/landmarks/,
                        build-palettes.mjs, which writes the palettes,
                        and vendor-rainshare-kit.mjs, which copies in Rainshare's kit
```

Svelte 5 with runes, SvelteKit 3, TypeScript, d3 for pan and zoom. Imports from `src/lib` are written `#lib/…` with the file extension.

### Getting about

The site has three levels: Home, a room or page, and something inside a room (a thread, a game, an account's page, an ask). Landmarks has rooms inside it, and each counts as a room of its own: the way up from Top Chicken is Landmarks, and from a piece in the museum it is the museum's front. `src/lib/place.ts` works out where an address sits and what is one level up from it.

One control does the way-finding, in `src/lib/ui/Header.svelte`. Its first half goes up one level and says where that is ("Home", "All threads"). Its second half names where you are and opens the list of every place. The rooms are not listed anywhere else in the frame: Home is the picture of them, and a card beside the room you pick describes it.

A room's name at the head of its page leads up one level too, with an arrow before it (`src/lib/ui/RoomShell.svelte`). In a thread, pressing "Forum" goes back to all the threads, and the same goes for a game, a poll, a post, an ask or an account's page; on a room's own front page it goes Home. At the front of a room inside a room (the museum, say) the name would lead nowhere new, so the room it is in is named before it with the arrow ("← Landmarks"). The name stays at the top of the window as the page scrolls: under the tools in a wide window, and at the very top on a phone, where the dock at the foot of the screen has room for the arrow but not for where it goes. Once the page has moved, paper is laid behind the name so that what passes under it is hidden. What a room keeps in view as it scrolls (the column beside a thread, the Directory's ledger headings) stands below it, at `--room-top` in `src/app.css`. The header and the name both read where you are from `src/lib/ui/here.svelte.ts`, so they always agree.

There is no bar. In a wide window the site's tools float in the top corners of the page: the way-finding on the left, and on the right an ⓘ for the About page, then Post, appearance and your account. On a phone the ⓘ is in the dock on Home; in a room the dock needs its width for the room's name, and About is second in the list of places, under Home, there and in the overview. The strip they stand in is `--bar-h` tall, shows nothing of its own, and takes no presses between the two corners. Home's canvas and the rooms' paper pull themselves up to run under it. Once a page has been scrolled, its paper is laid over that strip, so the tools are not read against the lines passing under them. Home has tools of its own in its bottom corners: zoom on the left, and on the right who is around, for a member, or which rooms are open, for anyone else. Your disc, last among the tools, opens who you are, and the first thing in it is your profile: your page in the Directory, or your profile in the app you read Bluesky with when you are not in the Directory's list.

The site's mark opens the overview (`src/lib/ui/Overview.svelte`), a sheet with a search box at its head. With nothing typed it is the site at a glance: every place and how many are there, who is around, your account, and appearance. Typed into, it finds rooms, people and things to do (post, sign in or out, change the shade or the palette). The arrow keys move through the list and Enter takes the one that is lit. On Home the mark is the square in the middle of the rooms; on every other page it is a small button beside the way-finding. Ctrl+K, or ⌘K on a Mac, opens it from anywhere. What answers what is typed is decided in `src/lib/ui/overview.ts`.

Members also have a minimap: the rooms drawn small, each with its name along its top (the palettes have four inks for thirteen rooms, so colour alone cannot tell them apart), with a dot for each person under the name of the room they are in, and anyone between rooms in the halls above and below the mark. A room whose name is too long for its tile there has a short one in `src/lib/rooms.ts` (the Listening room is "Listening"), and a test measures every name in the site's own type so that a new room's cannot run over its edge. In a wide window it sits in the bottom right corner of every page but Home and About, which have tools of their own there. It starts folded into a small button that says how many are around. Opened, it is a card with the map and a face for everyone else. Pressing a room on it goes to the room, and pressing a dot or a face goes to where that person is: into their room, where their disc is ringed for a moment, or to Home, where their ID card opens if they are between rooms. The same map is in the overview under Around now, and it lights whoever the arrow keys are on; picking a person there takes you to them too. Settings has a card for the corner (open, folded or off), kept in the browser only, and the overview can hide or show it. A phone has no corner to spare, so there the map heads the list of places that the dock's name of where you are opens, with everyone else as discs under it. On Home a phone also has who is around in the bottom right corner, across from Fit all, and its list opens with the map too. In a room, the discs at the head of the page open who is there by name, each a link to their profile, with the map under them and who sees where you are at the foot (`src/lib/floor/HereNow.svelte`). Where the dots go is worked out in `src/lib/floor/minimap.ts`; the map is `Minimap.svelte` beside it, and the corner is `MinimapCorner.svelte`.

At 760px and under, the tools become a dock along the bottom of the screen, within reach of a thumb, and what it opens comes up from it as a sheet. A sheet can cover the button that opened it, so each has a close button in its top right corner (`src/lib/ui/SheetClose.svelte`), drawn on a phone only. The way up is an arrow there, with the mark beside it. A sheet with a field to type in (signing in, starting a thread, the overview) opens at the top instead, clear of the keyboard. Pages leave room for the dock with `--dock-space`; the sizes are in `src/app.css`. The little player, while it is out, adds its own height (`--player-space`) to that, in a wide window as well as on a phone.

How much of the floor a window opens on depends on the window (`src/lib/floor/Floor.svelte`, with the arithmetic in `src/lib/floor/geometry.ts`). One that can show the whole floor at half size or more does. A smaller one, which is to say a phone, opens on the floor's heart instead: the mark with the rooms above and below it whole, at a size that can be read and pressed, and the rooms either side running off the edges of the screen. The rest is a drag away, and two fingers zoom. Once the floor has been moved a Fit all button draws back to the whole of it, and from there Zoom in goes back. Coming out of a room, or putting down a room that was picked, leaves a window like that beside the room.

The floor is not left where it is let go (`src/lib/floor/glide.ts` for how it moves, `geometry.ts` for where it stops). In a window that shows part of it, it carries on the way it was thrown and comes to rest on a room or the mark, in the middle of the window where the floor reaches that far. Which one that is depends on how far the floor would have to move and how near the middle the thing would then be, so a room the floor's edge keeps out of the middle can still be come to rest on. The one the window is facing stands a little forward, and changes as the floor is dragged. Pulled past its edge the floor gives and goes back; a way the window already sees the whole floor, it does not move. Arrow keys go from one thing to the next, and a room reached with Tab is brought to the window. In a window that shows the whole floor there is nothing to come to rest on: a drag glides a little and stops. Everywhere, the wheel zooms smoothly, not a notch at a time, and the zoom buttons ease. With reduced motion asked for, the floor stops where it is left, inside its edges.

The page is called Home, and in the code its canvas is still the floor: `src/lib/floor/`, `FLOOR` in `src/lib/rooms.ts`, and the place `floor` in the presence record of someone who is between rooms.

A page with tools of its own puts them on the dock too. Whatever a page wraps in `src/lib/ui/DockTools.svelte` stays where it was written in a wide window, and on a phone is drawn in a strip above the way-finding: the Map's zoom, search and options, the Directory's search and filters, what the Feed shows, the listening room's Today and This week, the Lab's order and its button for adding one. A tool with more to it than a button opens upward from the strip as a sheet (the class `rise` in `src/app.css`).

### The grid

One cell is 40px (`--cell`). Each room's place on the floor is four numbers in `src/lib/rooms.ts`: column, row, width and height in cells. There is one floor for every window. The square in the middle where the mark stands, the halls above and below it where people between rooms stand, and the floor's heart are in `FLOOR` in the same file. `src/lib/rooms.test.ts` fails if two rooms overlap, if one leaves the floor, if a room covers a hall, or if one comes within a cell of the mark. Room pages sit on the same grid, on a sheet up to 28 cells wide.

In a wide window a room uses the whole sheet: the room itself, and beside it a narrower column for what goes with it, such as who is here, the form for adding something, or the other threads next to an open one. On a phone that column goes underneath, or opens as a sheet, or is left out. The About page has the whole window, as Home does: the timeline is drawn on the grid, and the essay is a card down the left side, or on a phone a sheet over the foot of the screen with the timeline above it.

### Palettes, light and dark

There are seven palettes, each tuned for light and for dark: riso (the default: blue, fluorescent pink and mustard on warm paper), triadic, complementary, analogous, monochrome, grayscale and high contrast. The half-circle button among the site's tools (on a phone, Appearance in the account sheet) chooses a palette and system, light or dark, and remembers both in your browser, and in your account once you sign in. The overview and the Settings page have the same choices. Until you choose, the shade follows the system, and the palette is high contrast where the system asks for more contrast.

A palette is a tint for the paper and four inks. The rooms, people's discs and the Map's communities all take their colour from those four, and components use the tokens and nothing else, so a page never shows a colour from outside its palette.

The palettes are written down in `scripts/build-palettes.mjs` as hues, chroma, and the contrast each ink must have with the paper. `npm run palettes` works the colours out in OKLCH and writes `src/palettes.css`. Don't edit that file by hand. `src/lib/palettes.test.ts` fails if the file is not what the script writes, or if text, a room's name or what is written on an ink falls below 4.5:1 (7:1 for text in high contrast), or an ink below 3:1 against the paper.

Sizes, fonts and a note on what each token is for are in `src/app.css`.

The type is Atkinson Hyperlegible Next, in its heaviest weight for names, and Atkinson Hyperlegible Mono for labels, counts and times. It is the same in every palette.

### The mark

The mark is the Map in small: eleven accounts in three outlines. Its follows carry the site's initials. Four accounts of the first community are joined in a row that reads as an S, and four of the second as a C. The other follows inside those two are cut more lightly, so the letters lead, and the third community is three accounts in two places, which keeps the whole in balance. A small mark would lose its follows if they only shrank with it, so each is cut a second time at a width in pixels that does not shrink: 1.2px for most, 0.6px for the lighter ones. `src/lib/ui/Logo.svelte` draws it in the three inks the Map gives those communities, so it changes with the palette. Given `lit`, it draws one community's outline in full and the other two faintly, which is how a card in the Directory shows where an account sits.

A browser tab cannot see the page's palette, so `src/lib/assets/favicon.svg` is a simpler copy with the default palette's colours written into it, light or dark with the system. It leaves the lighter follows out and draws the rest heavier, so the letters read where a tab gets 32 pixels. At 16 they do not. `src/lib/ui/logo.test.ts` fails if its shapes or colours drift from the mark or from `src/palettes.css`.

The mark moves. `Logo.svelte` holds it standing still, and `src/lib/ui/mark.ts` takes that drawing over once it is on the page: every frame it works the three outlines out again from where the eleven accounts are, so they flex, part and join as the accounts move. It draws lots for what happens. One of four arrivals plays when the site opens (`gather`, `dock`, `bud`, `pop`). At rest it does one thing at a time with quiet between (`drift`, `breathe`, `signal`, `visit`), and it works nothing out while it is quiet. A pointer gets one of three answers (`lean`, `shy`, `spread`) and a press one of three (`ripple`, `squeeze`, `signal`). The pace, the order and the directions are drawn from a seed as well, so no two visits are quite alike. To leave something out, take its name off the list in `Logo.svelte`. It works nothing out while it is not shown either, as when Home has been dragged until its middle is out of the window, and it arrives again when it comes back. The one on Home is drawn large, so it asks for finer outlines (`detail`), and its accounts arrive from every side but the one its name is on (`away`). Where a device asks for less motion, the mark stays as drawn. `src/lib/ui/mark.test.ts` checks that every arrival ends with the mark as the logo draws it.

### Waiting

The pages are drawn in the browser, and most of what they show arrives after they do: who you are, whether you are a member, the rooms' records, the saved graph, people's Bluesky profiles. While something is on its way the page shows its own layout with bones where the words and pictures will be, and what arrives fades in where the bones stood.

A bone is the class `bone` in `src/app.css`. By itself it is a line of words, as wide as `--bone-w` says. `data-shape="disc"` makes it a picture or a person, and `data-shape="block"` a button or a field. It takes the ink of the room it is in. One pale band crosses the whole window, so a page of bones is swept together and not bone by bone.

`src/lib/ui/Skeleton.svelte` changes the two over. Give it `ready`, or a promise as `of`, and a `bones` snippet. Bones hold back for 140ms, so something that arrives at once is simply there, with no bones before it and no fading in. Later than that, the two cross over in 220ms. A promise that has come back once is not waited for again, so going back to a page shows it as it was. `label` is what a screen reader is told in the meantime.

A component that knows its own layout exports its bones from its module script, so whatever waits for it can show them: `import DirectoryList, { bones } from '#lib/directory/DirectoryList.svelte'`. The room frame (`src/lib/ui/RoomShell.svelte`) takes a room's `bones` and shows them while the site finds out who you are and opens the rooms. A room that gives it none gets a few lines.

The mark waits as well. `mark.ts` has a waiting loop: the communities step out in turn, and when the wait is over every account lights once. The site's mark does this while a `Skeleton` is showing its bones or a `Loader` is on the page, and while a page is on its way. Nothing has to tell it, because both hold a count in `src/lib/ui/busy.svelte.ts`.

`src/lib/ui/Loader.svelte` is the mark doing only that, at whatever size, with a line under it saying what is being waited for. It is for a wait with no layout to stand in for: the Map's canvas while the graph is read, the page a sign-in comes back to. With `cover` it stands over the whole screen, as a splash.

The splash a visitor may see first is not Svelte's to draw, because it is for the moment before the site's code has arrived. It is written into `src/app.html`: the same drawing, with each community stepping out by CSS alone, in the palette once the stylesheet is in and in the default palette's colours until then. It holds back for 320ms, so a visit that loads quickly never sees it, and the layout takes it away as soon as there is a page (`src/lib/ui/splash.ts`). If the code has not come after ten seconds, it says so and offers to load the page again. `logo.test.ts` fails if its shapes, its directions or its colours drift from the mark.

Where a device asks for less motion, bones stand still, the two change over without fading, and the mark and the splash stay as drawn.

## Contributing

Pull requests and forks are welcome. Open pull requests and issues on GitHub: the repository on Tangled is a copy of main, and a change pushed there directly would stop the copying until it was sorted out. Some small ways in:

- **A game.** Add a folder under `src/routes/arcade/`, put its scoring in `src/lib/arcade/` with a test, add its id to `GameId` in `src/lib/data/types.ts`, and list it in `GAMES` in `src/lib/arcade/board.ts`, with its picture, so it gets a card on the front page, a scoreboard and a place in the standings. Put `GameSide` beside the game, as the other games do, for your best and the board. For its scores to be kept in the shared rooms, give it a range in `GAME_RANGE` in `src/lib/atproto/records.ts` and add it to `knownValues` in `lexicons/net/simcluster/score.json` (then `npm run lexicons`). Its share card needs a drawing in `SCENES` in `src/lib/og/scenes.ts`; the tests fail until it has one. Since the game is a field of the one score record, a new game asks no one to sign in again.
- **An icebreaker question.** Members can add one on the Icebreakers page. The site's own questions are `PROMPTS` in `src/lib/data/prompts.ts`, but changing that list changes which question comes up on which day from then on, so adding from the page is the gentler way.
- **A date on the About page.** Add its source to `src/lib/about/sources.ts`, cite it in the essay, and add a moment to `MOMENTS` in `src/lib/about/timeline.ts`. The line is laid out from that list. `src/lib/about/timeline.test.ts` fails if a moment cites a source that is not listed, if it cannot be found in the section it names, or if two tiles would overlap.
- **A room.** Add it to `ROOMS` in `src/lib/rooms.ts` and add its route. Then give it an ink: add its id to `ROOMS` in `scripts/build-palettes.mjs` and a number to each palette's `rooms`, and run `npm run palettes`. Home, the list of places and the overview read from the list in `rooms.ts`. If the room is for members, hand `RoomShell` a `bones` snippet in the shape of its page, to stand in while the rooms open.
- **An announcer.** Add their DID to `ANNOUNCERS` in `src/lib/atproto/config.ts`. A group admin who isn't listed finds their DID on the Notifications page.
- **A palette.** Add an entry to `PALETTES` in `scripts/build-palettes.mjs`, its id and name to `PALETTES` in `src/lib/theme.svelte.ts`, and its id to the list in `src/app.html`. Run `npm run palettes`, then `npm test` to see whether it holds its contrast.

Before you open a pull request, run `npm run check`, `npm test` and `npm run lint`.

## What inspired it

The site was inspired in part by old-school websites and hangouts such as Neopets, RuneScape and Club Penguin, and by newer takes on them. Among the newer ones are [Plot](https://plot.place), a living room for creative inquiry in Chinatown, Los Angeles, and [playhtml](https://playhtml.fun), a library that makes the parts of a web page live and shared, so that what one visitor changes stays changed for the next.

## Where the Map came from

The Map room is a port of the social graph explorer from [aturi](https://github.com/atpota-to/aturi) (the `testing` branch), rewritten from React to Svelte. The layout, community detection and labelling code are the same TypeScript, and the graph in `static/graph/` is the snapshot gathered there. `docs/map.md` describes what was carried over and how to rebuild the data.

## Licence

MIT. See [LICENSE](LICENSE).

The files under `src/lib/map/` and `scripts/` were ported from aturi, where the same code is published under GPL-3.0-or-later. Its author has released the copies in this repository under the MIT licence, and each of those files says so at the top.

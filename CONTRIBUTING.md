# Contributing

Pull requests and forks are welcome. Open pull requests on GitHub: the repository on Tangled is a copy of main, and a change pushed there directly would stop the copying until it was sorted out. Issues can go on either: the site's Tangled room files them on Tangled, and GitHub takes them too.

Before you open a pull request, run `npm run check`, `npm test` and `npm run lint`. GitHub runs them too, with a build, on every pull request, on the oldest Node the site allows and the newest (`.github/workflows/site.yml`), and main takes a change only through a pull request whose checks have passed. [AGENTS.md](AGENTS.md) has the rest of what a change needs, for people and for the coding agents they bring.

## Small ways in

- **A game.** Add a folder under `src/routes/arcade/`, put its scoring in `src/lib/arcade/` with a test, add its id to `GameId` in `src/lib/data/types.ts`, and list it in `GAMES` in `src/lib/arcade/board.ts`, with its picture, so it gets a cabinet on the front page, a scoreboard and a place in the standings. The cabinets stand six across in a wide window (`.cabinets` in `src/routes/arcade/+page.svelte`), so a seventh starts a second row. Put `GameSide` beside the game, as the other games do, for your best and the board. For its scores to be kept in the shared rooms, give it a range in `GAME_RANGE` in `src/lib/atproto/records.ts` and add it to `knownValues` in `lexicons/net/simcluster/score.json` (then `npm run lexicons`). Its share card needs a drawing in `SCENES` in `src/lib/og/scenes.ts`; the tests fail until it has one. Since the game is a field of the one score record, a new game asks no one to sign in again.
- **A game made elsewhere.** If it saves its scores as public records in the player's own account, the Arcade can link out to it and show members' scores on a board. Add it to `ELSEWHERE` in `src/lib/arcade/elsewhere.ts` with its name, who made it, its address, the kind of record it writes, its boards (one for each way of playing that is ranked apart) and what a record says (`read`), and give `read` a test: anyone can write such a record by hand, so leave out what doesn't fit. It gets a wide cabinet at the head of the front page with the high score on each board, and the boards unfold from its foot. Each board counts in the standings, and the game needs no page, share card or lexicon here. Ask whoever made it first.
- **Something to type.** Typing speed's sentences and passages are in `src/lib/arcade/texts.ts`, under the page each is from. They are from the docs and blog at [atproto.com](https://atproto.com), word for word, and can be checked against [the site's repository](https://github.com/bluesky-social/atproto-website). Give the title, the writer and the address of any page you add: the game lists them, as the text's licence asks. Text from anywhere else has to be under a licence that allows it, or used with the writer's permission. `src/lib/arcade/texts.test.ts` fails if one has a character an ordinary keyboard doesn't, such as a curly quote or a long dash.
- **An icebreaker question.** Members can add one on the Icebreakers page. The site's own questions are `PROMPTS` in `src/lib/data/prompts.ts`, but changing that list changes which question comes up on which day from then on, so adding from the page is the gentler way.
- **A date on the About page.** Add its source to `src/lib/about/sources.ts`, cite it in the essay, and add a moment to `MOMENTS` in `src/lib/about/timeline.ts`. The line is laid out from that list. `src/lib/about/timeline.test.ts` fails if a moment cites a source that is not listed, if it cannot be found in the section it names, or if two tiles would overlap.
- **A room.** Add it to `ROOMS` in `src/lib/rooms.ts` and add its route. Then give it an ink: add its id to `ROOMS` in `scripts/build-palettes.mjs` and a number to each palette's `rooms`, and run `npm run palettes`. Home, the list of places and the overview read from the list in `rooms.ts`. The database has a list of the rooms it counts visits to as well: add the id to `site_places()` in a new file in `consumer/sql/` (`docs/usage.md`, "Setting it up"). (To close a room and keep its page for old links, move it to `CLOSED_ROOMS` there, as the forum was.) Something to go inside a room is a page of that room, which shares its chat and its count of who is in: add it to `SUBROOMS`, as the Whiteboard and Music are in Create, and Home draws it as a door in the room's tile. If the room is for members, hand `RoomShell` a `bones` snippet in the shape of its page, to stand in while the rooms open.
- **A keyboard shortcut.** Add it to `ACTIONS` in `src/lib/keys/actions.ts`, and what it does to `run` in `src/lib/keys/KeyHost.svelte` (and to `can`, if it only works some of the time). `src/lib/keys/keys.test.ts` fails if its keys don't read or clash with another shortcut's. A page that uses keys of its own should list them in `PAGE_KEYS` and call `keys.claim()` with their id while it is open.
- **An announcer.** Add their DID to `ANNOUNCERS` in `src/lib/atproto/config.ts`. A group admin who isn't listed finds their DID on the Notifications page.
- **A word for an emoji.** The emoji pickers find an emoji by its name and by Unicode's words for it. If people call it something else, add that to `ALSO` in `scripts/build-emoji.ts` (a search for it then puts that emoji first) or to `WORDS` (it finds it among others), and run `npm run emoji`.
- **A palette.** Add an entry to `PALETTES` in `scripts/build-palettes.mjs`, its id and name to `PALETTES` in `src/lib/theme.svelte.ts`, and its id to the list in `src/app.html`. Run `npm run palettes`, then `npm test` to see whether it holds its contrast.

## How the code is laid out

```
src/
  app.css               sizes, fonts, and what each colour token is for
  palettes.css          every colour, for each palette in light and dark (generated)
  routes/
    +page.svelte        Home: the canvas of rooms
    chat/ feed/ forum/ icebreakers/ listening/ map/ polls/
    create/             the front, and music/ and whiteboard/ inside it
    whiteboard/         where the Whiteboard was, which sends people on to /create/whiteboard
    arcade/             the arcade, one folder per game
    directory/          the list, hosts/ for the servers they are on, and [account]/ for each account's page
    landmarks/          the front, and top-chicken/ museum/ bisk/ inside it
    redthat/            the group's redth.at community: the posts, one post and its comments, posting
    rainshare/          the group's Rainshare board: the asks, one ask, asking
    grain/              the group's albums of photos: every album, one album, sharing one
    photos/             where that room was, which sends people on to /grain
    pairwise/           introductions between members, by Pairwise
    tangled/            the site's code from Tangled: files, changes, issues, and filing one
    forge/              where that room was, which sends people on to /tangled
    about/              what the simcluster is
    group/              the group: profile, rules, your membership, members
    backroom/           for admins and moderators: reports, what is hidden and pinned, members
    settings/           where your settings are kept, and a page for each area of them: presence/, blocks/, warnings/, notifications/, rooms/, appearance/, shortcuts/, links/
    notifications/      every notification, and posting an announcement
    oauth/callback/     where signing in comes back to
    og/                 the share cards' pictures, drawn when the site is built
    manifest.webmanifest/ icons/   what installing the site as an app needs, made when the site is built
  service-worker/       keeps pages for offline, shows push notifications (docs/push.md)
  hooks.server.ts       writes each page's share card tags into its head, has it ask for the site's fonts from the start, and moves its stylesheets under the splash
  lib/
    rooms.ts            the rooms, and which grid cells each one takes
    place.ts            where an address sits, and what is one level up from it
    floor/              Home's canvas: the room tiles, the mark in the middle, the card for what is picked, a person's ID card,
                        the minimap of who is where, how many in the cluster are active now and over the day, the cluster walking between the rooms, and the pulls at the window's edge
                        towards rooms with something new
    about/              the About page's sources, and its timeline: the moments, how they are laid out, the canvas
    atproto/            sign-in, the group, the shared rooms and the copy the browser keeps of them, moderation, the settings space, members' faces (docs/atproto.md)
    settings/           your choices, kept in the browser and in your account
    keys/               keyboard shortcuts: what each does and its keys, listening for them, the hints, the list of them
    notifications/      the bell's notifications: from the rooms, and announcements (docs/notifications.md)
    news/               what is new in each room since you last looked in it, and when that was (kept in the browser)
    tour/               the tour: the rooms in order, the things to try, and how far you have got (kept in the browser and your account)
    away/               what happened while you were away, and when you were last here (kept in the browser)
    push/               push notifications on this device, and passing on mentions and what is new from the rooms (docs/push.md)
    dm/                 asking for messages on Bluesky (docs/messages.md)
    pwa/                the web app manifest and the icons
    install/            suggesting the site go on a phone's home screen, and the steps for each phone and browser
    bluesky/            the composer for posting to Bluesky
    lexicons/           generated from lexicons/ by npm run lexicons
    data/               the store, presence and statuses, text helpers, the icebreaker rotation, poll tallies
    arcade/             scoring for each game, the scoreboards and the standings, games made elsewhere, and what Typing speed gives to type
    board/              the whiteboard: its geometry, drawing on a canvas, the board itself
    create/             the Create room: its front, and Music in it (the group's shelf of tapes as
                        a gallery, which Music opens on, and the board a level down: the tape, its
                        link, the sound engine, the deck, the modules and their instruments). The
                        Whiteboard, Create's other page, is in board/
                        (docs/create.md)
    polls/              a poll's card: its answers, voting and the results
    talk/               shared by the rooms people write in: each room's channel and the chat over a room, replies to
                        a line, the pictures that go with one, links and @mentions in what people write, emoji
                        reactions and their picker, calls (@@handle), links to places on the site and the # list
                        that writes them, and pins
    moderation/         the "…" menu on what members write, the report form, the back room's parts
    map/                the graph explorer
    directory/          the list built from the graph, the summary and small map at its top, the cards
                        (and the one a name opens anywhere on the site),
                        live Bluesky profiles, and the servers the accounts are on, asked whether they take new ones
    feed/               the Feed: Jetstream, the timeline, posts, taking part (docs/feed.md)
    listening/          the listening room: plays, charts, links, the plyr.fm shelf and the player (docs/listening.md)
    landmarks/          reading each landmark's posts and records, and their rooms
    redthat/            the redth.at community's space, the posts and comments built from it, votes, the room's parts
    rainshare/          the Rainshare board's space, the board built from it, and Rainshare's kit
    photos/             the Grain pool's space, the albums built from it, the pictures fetched from it,
                        the records an album is written as, the album form, and the viewer, which the chat's
                        pictures open in too
    pairwise/           the Pairwise room: asking Pairwise as the member, what it answers and the words
                        for it, and the drawing of the two (docs/pairwise.md)
    forge/              the Tangled room: reading the repository, and filing an issue (docs/tangled.md)
    relations/          following and blocking: how you and an account stand, and the buttons
    clients/            where Bluesky links open: the apps from Aturi's catalog, the chooser, the list beside a link, the Aturi declaration
    og/                 share cards: what each page's says, and how it is drawn (docs/share-cards.md)
    ui/                 the site's tools, the overview, logo, room page frame, compose box, sign-in box,
                        locked view, discs, the trail of places that going back follows,
                        and what shows while something is on its way
    update/             bringing a new version of the site into a tab that is already open (docs/interface.md, "New versions")
    usage/              counting how often each room is opened, as daily totals (docs/usage.md)
    theme.svelte.ts     light or dark, and which palette
lexicons/               the shared rooms' record types, as lexicon JSON
consumer/               a program for a server: everything the cluster's accounts do, from Jetstream
                        into Supabase, for the Map's replay and a dashboard (consumer/README.md)
static/graph/           the saved graph the Map and Directory rooms read
static/landmarks/       the snapshots the Landmarks rooms start from
scripts/                the scripts that gathered and analysed that graph,
                        gather-landmarks.ts, which writes static/landmarks/,
                        build-palettes.mjs, which writes the palettes,
                        build-emoji.ts, which writes the list the emoji pickers offer,
                        and vendor-rainshare-kit.mjs, which copies in Rainshare's kit
```

Svelte 5 with runes, SvelteKit 3, TypeScript, d3 for pan and zoom. Imports from `src/lib` are written `#lib/…` with the file extension.

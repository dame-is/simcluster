# simcluster

The simcluster's own site: seven rooms laid out on one grid. The home page is the floor, a canvas you can drag and zoom, where each room is a rectangle and each person who is around is a disc in the room they are in.

| Room        | What it is                                                            |
| ----------- | --------------------------------------------------------------------- |
| Chat        | One live room.                                                        |
| Forum       | Threads and replies, for things that do not need an answer today.     |
| Map         | The social graph of the cluster, as an explorer you can pan and zoom. |
| Lab         | Projects, prototypes and experiments by members, with upvotes.        |
| Arcade      | Small games with a scoreboard: draw a circle, test your reactions.    |
| Icebreakers | One question a day, answered by whoever feels like it.                |
| Directory   | Every account in the cluster, searchable, with a page each.           |

There is also an About page, which says what the simcluster is and where the name came from.

## Status

The site is connected to atproto, and every room is for members of the group. The rooms that keep what people write are not switched on yet: they wait for an admin to make the group's rooms space. `docs/atproto.md` has the details.

- **Sign-in** is atproto OAuth, in the browser, with any atproto account. The site never sees a password.
- **The group** is the Atmosphere Group `simcluster.canopy.site`. The Group page shows its profile and rules, and lets a signed-in person accept an invitation, confirm their membership or leave. Admins still run the group in Canopy's console.
- **Members only.** Signed out, the floor shows every room locked, with a sign-in box beside it, and each room's page says it is for members. Signed in but not a member, the rooms point to the Group page. There is no demo mode and no sample content.
- **The rooms**: for a member, chat lines, threads, Lab entries, votes, scores, answers and presence are records in the group's rooms space (`net.simcluster.rooms`), kept in each member's own account. Only members can read the space; the group's host enforces that. An admin has to create the space once.
- **Sign-in** follows Anisota's: a handle (with matching accounts listed as you type), then "Is this you?" with the server you are about to sign in at, then that server's own page. Someone without an account can make one at a host from the same box.
- The Map and Directory rooms read a saved snapshot of the graph from `static/graph/`: 537 accounts, as labelled on 19 December 2026. It does not update itself. Those files are public, so locking these two rooms only hides them from the page; `OPEN_ROOMS` in `src/lib/rooms.ts` opens them to visitors.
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
npm run preview  # serve build/ locally
npm run lexicons # regenerate src/lib/lexicons from lexicons/
```

The site builds to static files with `@sveltejs/adapter-static`, so any static host can serve it. Pages are rendered in the browser, since everything they show is in the browser. The build writes one small HTML file per account in the directory, so `/directory/<handle>` works without a server.

It is deployed on Vercel, which the adapter recognises: there is no Vercel configuration in the repository.

## How the code is laid out

```
src/
  app.css               every colour, size and font, as tokens
  routes/
    +page.svelte        the floor
    chat/ forum/ lab/ icebreakers/ map/
    arcade/             the arcade, one folder per game
    directory/          the list, and [account]/ for each account's page
    about/              what the simcluster is
    group/              the group: profile, rules, your membership, members
    oauth/callback/     where signing in comes back to
  lib/
    rooms.ts            the rooms, and which grid cells each one takes
    floor/              the canvas, the room tiles, the side panel
    atproto/            sign-in, the group, the shared rooms (docs/atproto.md)
    lexicons/           generated from lexicons/ by npm run lexicons
    data/               the store, presence, text helpers
    arcade/             scoring for each game, and the scoreboard
    map/                the graph explorer
    directory/          the list built from the graph, and live Bluesky profiles
    ui/                 header, room page frame, sign-in box, locked view, discs
    theme.svelte.ts     light or dark
lexicons/               the shared rooms' record types, as lexicon JSON
static/graph/           the saved graph the Map and Directory rooms read
scripts/                the scripts that gathered and analysed that graph
```

Svelte 5 with runes, SvelteKit 3, TypeScript, d3 for pan and zoom. Imports from `src/lib` are written `#lib/…` with the file extension.

### The grid

One cell is 40px (`--cell`). Each room's place on the floor is four numbers in `src/lib/rooms.ts`: column, row, width and height in cells, once for wide windows and once for tall ones. `src/lib/rooms.test.ts` fails if two rooms overlap, if one leaves the floor, or if a room covers a hall. Room pages sit on the same grid.

### Light and dark

Every colour, size and font is a token in `src/app.css`. `:root` holds the light values and `[data-theme='dark']` the dark ones. The site follows the system setting until you press the theme button in the header, which steps through system, light and dark and remembers the choice in your browser. Components use the tokens and nothing else, so a colour is changed in one place.

The type is Archivo, with a wide heavy cut for names, and Martian Mono for labels, counts and times.

## Contributing

Pull requests and forks are welcome. Some small ways in:

- **A game.** Add a folder under `src/routes/arcade/`, put its scoring in `src/lib/arcade/` with a test, add its id to `GameId` in `src/lib/data/types.ts`, and list it in `GAMES` in `src/lib/arcade/board.ts` so it gets a scoreboard. For its scores to be kept in the shared rooms, give it a range in `GAME_RANGE` in `src/lib/atproto/records.ts` and add it to `knownValues` in `lexicons/is/dame/simcluster/score.json`.
- **An icebreaker question.** Add a line to `src/lib/data/prompts.ts`.
- **A room.** Add it to `ROOMS` in `src/lib/rooms.ts`, give it a `--room-…` colour for light and for dark in `src/app.css`, and add its route. The floor, the header and the side panel read from that list.

Before you open a pull request, run `npm run check`, `npm test` and `npm run lint`.

## Where the Map came from

The Map room is a port of the social graph explorer from [aturi](https://github.com/atpota-to/aturi) (the `testing` branch), rewritten from React to Svelte. The layout, community detection and labelling code are the same TypeScript, and the graph in `static/graph/` is the snapshot gathered there. `docs/map.md` describes what was carried over and how to rebuild the data.

## Licence

No licence has been chosen for this repository yet. aturi's source is GPL-3.0-or-later, so the files ported from it under `src/lib/map/` and `scripts/` carry that notice at the top.

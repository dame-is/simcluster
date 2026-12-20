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

This is an early build, and the header says so on every page.

- There is no sign-in. You pick a display name, and it is kept in your browser.
- Chat lines, threads, Lab entries, votes, scores and answers are stored in your browser's `localStorage`. Nobody else can read them. Two tabs of the same browser stay in step, which is the only sense in which the chat is live today.
- Presence shows your own tabs. Six invented members (marked "sample") wander the rooms so the floor is not empty. They never write anything, and you can switch them off under "Early build" in the header.
- The Map and Directory rooms read a saved snapshot of the graph from `static/graph/`: 537 accounts, as labelled on 19 December 2026. It does not update itself.
- Names, pictures and bios in the Directory are not stored here. They are read from Bluesky's public API in the visitor's browser each visit. An account that asks apps not to show it to signed-out visitors (Bluesky's `!no-unauthenticated` label) is listed by handle only.

The group itself lives on the Atmosphere as `simcluster.canopy.site`. Connecting the site to real accounts and shared data has not been designed yet.

## Run it

You need Node 22.17 or newer.

```sh
npm install
npm run dev
```

Other commands:

```sh
npm run check    # types, and Svelte's own checks
npm test         # unit tests (Vitest)
npm run lint     # formatting check (Prettier)
npm run format   # fix formatting
npm run build    # static site into build/
npm run preview  # serve build/ locally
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
  lib/
    rooms.ts            the rooms, and which grid cells each one takes
    floor/              the canvas, the room tiles, the side panel
    data/               the local store, presence, seed content, text helpers
    arcade/             scoring for each game, and the scoreboard
    map/                the graph explorer
    directory/          the list built from the graph, and live Bluesky profiles
    ui/                 header, room page frame, discs, name form
    theme.svelte.ts     light or dark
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

- **A game.** Add a folder under `src/routes/arcade/`, put its scoring in `src/lib/arcade/` with a test, add its id to `GameId` in `src/lib/data/types.ts`, and list it in `GAMES` in `src/lib/arcade/board.ts` so it gets a scoreboard.
- **An icebreaker question.** Add a line to `src/lib/data/prompts.ts`.
- **A room.** Add it to `ROOMS` in `src/lib/rooms.ts`, give it a `--room-…` colour for light and for dark in `src/app.css`, and add its route. The floor, the header and the side panel read from that list.

Before you open a pull request, run `npm run check`, `npm test` and `npm run lint`.

## Where the Map came from

The Map room is a port of the social graph explorer from [aturi](https://github.com/atpota-to/aturi) (the `testing` branch), rewritten from React to Svelte. The layout, community detection and labelling code are the same TypeScript, and the graph in `static/graph/` is the snapshot gathered there. `docs/map.md` describes what was carried over and how to rebuild the data.

## Licence

MIT. See [LICENSE](LICENSE).

The files under `src/lib/map/` and `scripts/` were ported from aturi, where the same code is published under GPL-3.0-or-later. Its author has released the copies in this repository under the MIT licence, and each of those files says so at the top.

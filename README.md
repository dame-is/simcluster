# simcluster

The simcluster's own site: six rooms laid out on one grid. The home page is the floor, a canvas you can drag and zoom, where each room is a rectangle and each person who is around is a disc in the room they are in.

| Room        | What it is                                                            |
| ----------- | --------------------------------------------------------------------- |
| Chat        | One live room.                                                        |
| Forum       | Threads and replies, for things that do not need an answer today.     |
| Map         | The social graph of the cluster, as an explorer you can pan and zoom. |
| Lab         | Projects, prototypes and experiments by members, with upvotes.        |
| Arcade      | Small games with a scoreboard: draw a circle, test your reactions.    |
| Icebreakers | One question a day, answered by whoever feels like it.                |

## Status

This is an early build, and the header says so on every page.

- There is no sign-in. You pick a display name, and it is kept in your browser.
- Chat lines, threads, Lab entries, votes, scores and answers are stored in your browser's `localStorage`. Nobody else can read them. Two tabs of the same browser stay in step, which is the only sense in which the chat is live today.
- Presence shows your own tabs. Six invented members (marked "sample") wander the rooms so the floor is not empty. They never write anything, and you can switch them off under "Early build" in the header.
- The Map room is empty for now.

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

The site builds to static files with `@sveltejs/adapter-static`, so any static host can serve it. Pages are rendered in the browser, since everything they show is in the browser.

## How the code is laid out

```
src/
  app.css               every colour, size and font, as tokens
  routes/
    +page.svelte        the floor
    chat/ forum/ lab/ icebreakers/ map/
    arcade/             the arcade, one folder per game
  lib/
    rooms.ts            the rooms, and which grid cells each one takes
    floor/              the canvas, the room tiles, the side panel
    data/               the local store, presence, seed content, text helpers
    arcade/             scoring for each game, and the scoreboard
    ui/                 header, room page frame, discs, name form
```

Svelte 5 with runes, SvelteKit 3, TypeScript, d3 for pan and zoom. Imports from `src/lib` are written `#lib/…` with the file extension.

### The grid

One cell is 40px (`--cell`). Each room's place on the floor is four numbers in `src/lib/rooms.ts`: column, row, width and height in cells, once for wide windows and once for tall ones. `src/lib/rooms.test.ts` fails if two rooms overlap, if one leaves the floor, or if a room covers a hall. Room pages sit on the same grid.

### Looks

A look is a set of tokens in `src/app.css`, chosen with `data-look` on `<html>`. There are three, and "Early build" in the header switches between them. `?look=ink` in the address does the same.

- **Plot**: cool paper, blue grid lines, Archivo and Martian Mono.
- **Ink**: white, black lines, rooms as flat blocks of colour, Recursive throughout.
- **Night**: dark ground, Doto for names, Instrument Sans and JetBrains Mono.

Components use the tokens and nothing else, so a new look is one more block in that file.

## Contributing

Pull requests and forks are welcome. Some small ways in:

- **A game.** Add a folder under `src/routes/arcade/`, put its scoring in `src/lib/arcade/` with a test, add its id to `GameId` in `src/lib/data/types.ts`, and list it in `GAMES` in `src/lib/arcade/board.ts` so it gets a scoreboard.
- **An icebreaker question.** Add a line to `src/lib/data/prompts.ts`.
- **A room.** Add it to `ROOMS` in `src/lib/rooms.ts`, give it a `--room-…` colour in each look, and add its route. The floor, the header and the side panel read from that list.

Before you open a pull request, run `npm run check`, `npm test` and `npm run lint`.

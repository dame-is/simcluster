# Working on simcluster.net

Notes for anyone changing this repository, and for the coding agents they bring with them, including an agent sent here from an ask on the Rainshare board. The [README](README.md) says what the site is and how to run it, `CONTRIBUTING.md` has the map of the code under "How the code is laid out", and `docs/` goes deeper on each part. This file covers the rest: the commands, the rules the code keeps, and the mistakes that cost the most to undo.

## Setting up and checking your work

You need Node 22.19 or newer. npm refuses an older one (`engines` in `package.json`, with `engine-strict` in `.npmrc`). SvelteKit asks for 22.17, but `@atproto/lex`, which `npm run lexicons` runs, needs 22.19 through what it depends on, and running a TypeScript script in `scripts/` as it is needs 22.18. If you raise the floor, change the oldest Node in `.github/workflows/site.yml` to match.

```sh
npm install
npm run dev     # http://127.0.0.1:5173
```

Open the site at `127.0.0.1`, not `localhost`. Signing in works there only, as an atproto loopback client (`vite.config.ts`).

Before you call a change done, run all three of these. On 24 December 2026 all three passed with no errors and no warnings, so a warning is something you added:

```sh
npm run check   # types and Svelte's checks, about 15 seconds
npm test        # Vitest, 269 files and 3,459 tests, about 25 seconds
npm run lint    # Prettier, about 10 seconds; npm run format fixes what it finds
```

GitHub runs the same three on every pull request and on main (`.github/workflows/site.yml`), twice: on 22.19.0, the oldest Node allowed, and on the newest LTS, which is what Vercel builds the site with. There `npm run check` fails on a warning as well as an error, and two more steps check that `src/palettes.css` and `src/lib/lexicons/` match what they are made from and that the site builds. Main takes a change only through a pull request whose two checks have passed: the ruleset in `.github/rulesets/main.json`, set on the repository under Settings → Rules, requires both by name. Run the commands yourself first anyway: it is quicker than waiting for GitHub. Vercel's build is `vite build`, which runs none of them.

`npm run build` (about 25 seconds) writes the static site to `build/` and draws a share card for every page. Run it when you add a page or touch `src/lib/og/`.

`npm test` includes the consumer's tests. Its SQL has its own checks, which need a local Postgres; `consumer/README.md` has the commands.

## Files you don't edit by hand

| File                        | Made by                                                           |
| --------------------------- | ----------------------------------------------------------------- |
| `src/palettes.css`          | `npm run palettes`, from `scripts/build-palettes.mjs`             |
| `src/lib/lexicons/`         | `npm run lexicons`, from the JSON in `lexicons/`                  |
| `src/lib/rainshare/kit.js`  | `scripts/vendor-rainshare-kit.mjs`, from Rainshare's repository   |
| `src/lib/talk/emojiList.ts` | `npm run emoji`, from `scripts/build-emoji.ts` and Unicode's data |
| `static/graph/`             | the scripts in `scripts/` (`docs/map.md` says which and how)      |
| `static/landmarks/`         | `scripts/gather-landmarks.ts`                                     |
| `static/films/`             | `scripts/gather-film-titles.ts`                                   |

Change the source and run the command. Both `npm run palettes` and `npm run lexicons` leave a clean checkout unchanged, so whatever they change after your edit is your change. `src/lib/palettes.test.ts` fails if `palettes.css` is not what the script writes. `npm run emoji` fetches its data from npm, so GitHub doesn't run it, and nothing says so if the list is edited by hand. The types for Rainshare's kit, `kit.d.ts`, are written by hand.

`.graph-cache/` holds individual accounts' posts and likes, gathered when the Map's data is rebuilt. It is ignored by git and is never committed.

## How the code is written

**Svelte 5 with runes**, forced on for every file outside `node_modules` (`vite.config.ts`). There is no `export let`, `$:`, `on:click`, `<slot>` or `svelte/store` anywhere in `src/`, and new code shouldn't bring them back. State that changes lives in `.svelte.ts` files.

**Imports from `src/lib` are written `#lib/…`, with the file's extension**: `import { placeFor } from '#lib/place.ts'`. Not `$lib`, and not without the extension. Files close by are imported with `./name.ts`.

**Logic goes in a plain `.ts` file and is tested beside it.** Where something also needs state or requests, a `.svelte.ts` file next to it holds those and calls the plain one: `trail.ts` and `trail.svelte.ts`, `faces.ts` and `faces.svelte.ts`, and sixteen more pairs like them. Many headers say it outright: "Pure, so it can be tested." A function that depends on the time takes it as an argument (`placeFor(path, search, now, …)`), so a test can fix the date.

**Tests** are `name.test.ts` beside the file, run by Vitest in Node with no DOM. `*.svelte.test.ts` files are left out of the run. To check a component's markup, render it with `render` from `svelte/server` and look at the HTML, as `src/lib/ui/Byline.render.test.ts` does. Every test has to make at least one assertion (`requireAssertions` in `vite.config.ts`).

**Every file opens with a comment** saying in plain words what it is, where it fits and which files it works with. Keep that comment true when you change the file, and write one for a new file.

**Colours come from the tokens** in `src/app.css` and `src/palettes.css`, never written out in a component. Each palette is a paper and four inks, and the rooms, discs and the Map's communities all take theirs from those. `palettes.test.ts` holds every palette to 4.5:1 for text (7:1 in high contrast) and 3:1 for an ink against the paper.

**Mono is spaced as words.** A rule that sets `--font-mono` adds `letter-spacing: var(--mono-tracking)` and `word-spacing: var(--mono-word)`, or `word-spacing: normal` for code and anything that lines up by the character. The face gives a space the width of an m, so without them a time like "3 h ago" reads as separate letters. `.mono`, `h3`, `h4` and `.pill` already have them. `docs/interface.md`, "Mono is spaced as words", has why.

**Anything that moves has a still version** for people who ask for less motion. 49 files in `src/` already handle it, with `prefersReducedMotion` from `svelte/motion` or the `prefers-reduced-motion` media query.

**Phones are a layout of their own.** At 760px and under, the tools become a dock at the foot of the screen and what they open comes up as a sheet (`docs/interface.md`, "Getting about"). Look at a change at a phone's width and in a wide window, in light and in dark.

**Something as tall as the window takes `--window-h`**, not `100dvh`. On an iPhone `100dvh` is no taller than the page, so a page made exactly that tall lost height to the keyboard and got it back a pixel at a time. `max-height` can still say `100dvh`. When the keys go an iPhone can also leave a page scrolled past its own foot, and `src/lib/ui/settle.ts` puts it back. `docs/interface.md`, "Getting about", has the rest.

**No rule asks whether the root has something in it.** `:root:has(…)`, and the same on `html` or `body`, has the browser look through the whole page each time anything on it changes, which on the Directory was 5 milliseconds a change. The thing says it is there on the root instead, with `present` or `tell` from `src/lib/ui/root.ts`, and the rule reads the attribute. A `:has()` further in, such as a card's, is fine.

**Waiting shows the page's own layout** in bones (`src/lib/ui/Skeleton.svelte`), not a spinner. `docs/interface.md`, "Waiting", has how.

**A box that scrolls fades at its edges** (`{@attach fades}`, from `src/lib/ui/fades.ts`), and a panel that can outgrow its window scrolls an inner box, with its heading and its close button above it. `docs/interface.md`, "Boxes that scroll", has how and which panels are left out.

Prettier settles the rest: tabs, single quotes, no trailing commas, 100 columns. TypeScript is strict.

Files ported from aturi (`src/lib/map/`, and some in `scripts/`) open with a note on where they came from and the licence they are under here. Keep it.

## Words the code uses

Some things have one name on the site and another in the code.

| Word              | What it is                                                                                                                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a hangout         | What the site calls itself, and "a third space" in its one line and under the mark on Home. Always with "a": it is not the simcluster's official site.                                                                             |
| simcluster.net    | The site's name (`SITE_NAME`) and the group's handle. The group's own name is simcluster (`GROUP_NAME`), and the simcluster is the scene.                                                                                          |
| Home, the floor   | The canvas of rooms. The page is Home; the code says floor (`src/lib/floor/`, `FLOOR`).                                                                                                                                            |
| room              | One of the fourteen on Home, listed in `ROOMS` in `src/lib/rooms.ts`. `OPEN_ROOMS` are for anyone, and `CLOSED_ROOMS` keep a page but are listed nowhere. Create is the room the Whiteboard was, and its id is still `whiteboard`. |
| subroom           | A page of a room that reads as a room inside it: the three in Landmarks, and the Whiteboard and Music in Create (`Subroom` in `rooms.ts`). It has no chat of its own.                                                              |
| redth.at          | The room for the group's community on redth.at. Its id, its address and the code say `redthat`.                                                                                                                                    |
| Tangled           | The room for the site's code, read from Tangled. It was called the Forge, and its id and the code say `forge`.                                                                                                                     |
| Grain             | The room for the group's albums of photos, kept on grain.social. It was called Photos, and its id and the code say `photos`.                                                                                                       |
| the mark          | The site's logo, which moves (`src/lib/ui/Logo.svelte`, `mark.ts`).                                                                                                                                                                |
| paper, ink        | A palette's background and its four colours.                                                                                                                                                                                       |
| bones             | What stands in for words and pictures while they arrive.                                                                                                                                                                           |
| the dock, a sheet | The phone's strip of tools, and a panel that comes up from it.                                                                                                                                                                     |
| the overview      | The sheet ⌘K or Ctrl+K opens (`src/lib/ui/Overview.svelte`).                                                                                                                                                                       |
| the trail         | A tab's list of places, which going back follows (`src/lib/ui/trail.ts`).                                                                                                                                                          |
| the group         | The Atmosphere Group simcluster.net, hosted at canopy.site.                                                                                                                                                                        |
| rooms space       | The group's space where members' records live (`net.simcluster.rooms`).                                                                                                                                                            |
| settings space    | A person's own space for their settings (`net.simcluster.settings`).                                                                                                                                                               |
| presence          | The record saying which room someone is in.                                                                                                                                                                                        |
| members, visitors | People in the group, and people who aren't. The docs say people, not users.                                                                                                                                                        |
| a guest           | A member the group asked in by hand, who holds the role `guest` beside `member` and has a guest pass in place of a badge.                                                                                                          |
| the consumer      | A separate program for a server, in `consumer/`.                                                                                                                                                                                   |

## atproto: the rules that are easiest to break

`docs/atproto.md` has the whole of it. These are the parts a change can break without any test noticing.

**There is no server.** The site is static (`adapter-static`, with `prerender = true` and `ssr = false` in `src/routes/+layout.ts`). Signing in and every read and write happen in the visitor's browser. `src/hooks.server.ts` only changes each page as it is built: it adds the share card tags and what has the page ask for the site's fonts from the start, and moves the stylesheets under the splash. Don't add server routes or endpoints.

**A new kind of record can send members back to sign in.** Signing in asks for all of the group's spaces at once (`GROUP_SPACES` in `src/lib/atproto/config.ts`), which covers any collection in them. Sign-ins from before 22 December 2026 named each collection instead, so adding one to `NEEDED_SPACES` there asks those people to sign in again, and adding anything else to `SCOPES` asks everyone. Reuse what is there where it fits: emoji reactions are `vote` records with an `emoji`, and replies to icebreaker answers are `reply` records whose `thread` is the answer's URI. If you do need a new collection, add its lexicon in `lexicons/net/simcluster/`, list it in the space type (`rooms.json` there), run `npm run lexicons`, add it to `COLLECTIONS`, which `NEEDED_SPACES` reads, and say in the pull request who will have to sign in again. Optional permissions (posting to Bluesky, liking, following, filing on Tangled) stay out of `SCOPES`, so adding one sends nobody back. Each is asked for the first time it is wanted, or at sign-in where there is a box for it, and all are listed in `ALL_SCOPE`, since a server refuses a sign-in that asks for anything the client metadata doesn't name. Five are asked for at every sign-in and still stay out of `SCOPES`, because the site works without them: `WHOLE_SCOPES`, for opening a first visit from the group's host, `SCORE_SCOPES`, for the person's own simcluster score, `PUSH_SCOPES`, for notifications, and `MUTE_SCOPES` and `LABEL_PREFS_SCOPES`, for reading whom they mute on Bluesky and what they chose there about content warnings.

**What is written stays written.** Records keep the collection names, field names and stored ids they were written with. Rename none of them; add optional fields instead. When the tour's last thing to try changed from Rainshare to the Forge, its stored id stayed `suggest`, so members who had already done it stayed ticked off. When the Forge was renamed Tangled, its room id stayed `forge`.

**A record holds no fractions.** atproto's data model has whole numbers and no floats, so a lexicon cannot ask for one and a record with one in it is not valid. Keep a fraction as a whole number of something smaller, as a tape does: its times are in quarter steps and its shares are out of 100 (`src/lib/create/record.ts`). Where whole numbers will not do, atproto's own notes say to write the number as a string.

**Treat every record you read as untrusted.** Any member can write a record by hand. What is read from a space goes through `src/lib/atproto/records.ts`, which checks it against its lexicon, drops arcade scores outside `GAME_RANGE`, and shows dates later than now as now. A new field needs the same care there, with a test. A link in what someone wrote goes through `safeUrl` (`src/lib/data/text.ts`), so a `javascript:` one can't get in.

**Don't let the members-only rooms give away who the members are.** The rooms read names and pictures from each member's own server, not from Bluesky's AppView, because asking the AppView would tell Bluesky's public API who is in the group (`docs/atproto.md`, "Reading"). Who is around shows to members only. The Map counts blocks by community, never by account. Crossings shows team totals only.

**The site's Supabase key is the publishable one.** `vite.config.ts` stops the build if it is given a secret key. Never commit a key or a `.env` file.

**The members-only rooms can't be seen locally** without signing in with an account that is a member of the group. There is no demo mode and no sample data, by choice. Earlier changes were tried in a browser with the member and the rooms stood in for, and the commit and the docs said so. Do the same, or say plainly what you couldn't try.

## Adding something

`CONTRIBUTING.md`, "Small ways in", has the steps for a game, a room, a keyboard shortcut, a palette, a date on the About page, an announcer and an icebreaker question. Follow them. Several steps are held by tests, so a test that starts failing after you add something is usually naming a list you missed:

- a page under `src/routes` with no share card fails `src/lib/og/cards.test.ts`;
- a room that overlaps another, leaves the floor or covers a hall fails `src/lib/rooms.test.ts`;
- a shortcut whose keys don't read or clash with another's fails `src/lib/keys/keys.test.ts`;
- a palette that falls below its contrast fails `src/lib/palettes.test.ts`;
- a moment on the About timeline citing a source that isn't listed fails `src/lib/about/timeline.test.ts`;
- a rule that sets the mono face without saying how its words are spaced fails `src/lib/type.test.ts`;
- a height written as `100dvh` fails `src/lib/window.test.ts`;
- a rule such as `:root:has(…)` fails `src/lib/ui/root.test.ts`;
- an em dash, or an American spelling in a Markdown file's prose, fails `src/lib/writing.test.ts`, which names the file, the line and what to write instead.

## Docs are part of the change

When what the site does changes, update its entry in `docs/status.md` (most parts have a bullet under "Status") and the page in `docs/` that covers it, in the same pull request. Keep the README short: it changes only when a room, a command or a page in `docs/` is added, removed or renamed, or when something it says stops being true. The docs say what was tried and what wasn't ("Tried in a browser against stand-in data, not yet with real accounts"). Keep that honest: if you didn't try something with a real account, a phone or another browser, say so.

The README, the docs, the comments and the commit messages share one way of writing. `src/lib/writing.test.ts` holds the files to the em dash and the spelling rules (it leaves out tests, whose inputs are real titles and posts, and the consumer's SQL migrations); the rest is for you to keep:

- The site is a hangout for the simcluster, and in its one line a third space, always with "a". Its name is its address, simcluster.net: "simcluster" by itself is the group's name or one of the two labels, and "the simcluster" is the scene. Nobody runs the simcluster, so the site is not its official site and is never "the website of the simcluster". Being in the group is not being in the simcluster either: write "members of the group". "Space" by itself still means an atproto space.
- Plain words for what a person sees and does: "the page shows bones while the rooms open", not "renders skeleton loaders while data is fetched".
- People, members and visitors, not users.
- British spelling: colour, licence.
- No em dashes, in the Markdown, the comments or the words on the site. A divider in a comment is drawn with ── instead.
- Dates written out ("on 20 December 2026"), never "recently" or "now".

A commit's first line names the part of the site, then what changed: "Icebreakers: replies and emoji reactions on answers". The body says in paragraphs what changed and why, and ends with what was and wasn't tried.

## Pull requests

Open them on GitHub, at dame-is/simcluster, against main. Main refuses a push straight to it, a force push and being deleted, so every change, a maintainer's or an agent's included, goes in through a pull request, and that pull request merges only once both of the Site checks have passed. The repository on Tangled is a copy of main, pushed by `.github/workflows/mirror-tangled.yml`, and a change pushed there directly stops the copying until someone sorts it out. Issues can go on either.

Fill in the template GitHub opens with a new pull request (`.github/pull_request_template.md`): what changed, what was tried and what wasn't, and a short list to tick. An agent opening the pull request through the API should copy its headings.

Keep a pull request to one thing. If you came from an ask on the Rainshare board, the ask says what is wanted and where on the site; turn the pull request in on the ask when it is open.

A change to `consumer/`, `static/graph/simcluster.json` or `src/lib/map/networkCommunities.ts` runs the consumer's tests, and once it is merged into main it deploys the consumer to its server (`.github/workflows/consumer.yml`). The consumer gives each account its community using the Map's own code, so changing how the Map finds communities changes what the consumer counts.

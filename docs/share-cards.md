# Share cards

A share card is what a link to the site shows when it is posted somewhere: a picture 1200 by 630, a title and a line. Every page has its own. Home's is also the one a page without a card would get.

| Page                                 | Its card says                                                                           | Picture                        |
| ------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------ |
| Home                                 | The site's name and its line (`src/lib/site.ts`)                                        | `/og/home.png`                 |
| Each room                            | The room's name and blurb (`ROOMS` in `src/lib/rooms.ts`)                               | `/og/<room>.png`               |
| Each landmark                        | Its name and blurb (`SUBROOMS`), under "Landmarks"                                      | `/og/landmarks-<landmark>.png` |
| Each game                            | Its name and what it is (`GAMES` in `src/lib/arcade/board.ts`)                          | `/og/arcade-<game>.png`        |
| About, The group, Settings           | The page's heading and a line about it                                                  | `/og/about.png` and so on      |
| Each area of Settings                | Its name and a line about it (`AREAS` in `src/lib/settings/areas.ts`), under "Settings" | `/og/settings-<area>.png`      |
| Each account's page in the Directory | The account's handle and what the saved list says about it                              | `/og/directory/<account>.png`  |
| Hosts and Guests, in the Directory   | Its name and a line about it, under "Directory". Guests names nobody                    | `/og/directory-hosts.png`      |
| `/oauth/callback`                    | Nothing. Signing in comes back there and nobody should be sent to it                    | None                           |

A room for members says "Members only" with the padlock, as its tile on Home does. A page anyone can open says nothing about who it is for.

## What a card looks like

A card is the page's tile from Home, drawn large (`src/lib/og/tile.ts`). The tile wears the room's tint and its edge on the site's grid paper. The page's name and its line are on the left, with the mark and the site's name at the foot. On the right is a sketch of what is in the room.

- A room for members is hatched, as its tile on Home is for someone who has not signed in.
- A landmark or a game says which room it is in above its name, and a landmark wears its own ink.
- Home, About, The group and Settings are not rooms. They stand on a white tile edged in ink, which is the square the mark has in the middle of the floor.
- Home's card has the mark over the site's name, and the floor itself on the right with every room named. The name is not written a second time at the foot. It is the site's address, simcluster.net, and is kept on one line at a smaller size, where another page's long name would be broken at its dot (`oneLine` in `src/lib/og/parts.ts`).
- An account's tile wears its community's ink, and the sketch is the account's place on the map.

The sketches are in `src/lib/og/scenes.ts`. They are bars and discs where a room's lines and people would be, like the bones a room shows while it loads. None holds a made-up name, post or number, because the site has no sample content anywhere else. What is real in them is what the site itself holds: the Map is the saved graph, Home's floor is drawn from the rooms' cells, Landmarks names its three landmarks, and The group shows the group's handle.

## How a card is made

Everything happens when the site is built. Nothing is drawn while someone waits, and no pictures are kept in the repository.

1. `src/lib/og/cards.ts` says what each page's card holds. It reads the rooms, the landmarks and the games from the lists the site already keeps, so a new room gets a card without anything being added here.
2. `src/lib/og/render.ts` draws a card as SVG and turns it into a PNG. The type is the site's own: `src/lib/og/type.ts` lays out Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono with fontkit, the mono spaced as words as it is on the page, and writes each line as outlines, so the picture does not depend on which fonts the machine has. `@resvg/resvg-js` turns the SVG into a PNG. No browser is involved.
3. `src/routes/og/[image].png/+server.ts` and `src/routes/og/directory/[account].png/+server.ts` are prerendered, one picture for each card.
4. `src/hooks.server.ts` writes the tags into each page's head (`src/lib/og/tags.ts`). It has to be done there. The pages are drawn in the browser, so a `<svelte:head>` in a page never reaches the HTML that is served, and whatever reads a link reads that HTML without running it.

The colours come from `src/palettes.css` (the default palette), the mark from `src/lib/ui/Logo.svelte`, the floor from the cells in `src/lib/rooms.ts`, and the map from `static/graph/simcluster.json` through the Directory's own code. A card changes when any of those does.

## The tags

Each page gets `og:site_name`, `og:type`, `og:title`, `og:description`, `og:url`, `og:image` with its type, width, height and alt text, and for X `twitter:card` set to `summary_large_image` and `twitter:image:alt`. X's documentation says it falls back to the Open Graph title, description and picture, so those are not repeated for it.

The picture's address is a whole one (`https://…/og/chat.png`) when the build knows the site's origin, which is the same `__SITE_ORIGIN__` that signing in uses: `PUBLIC_SITE_ORIGIN`, or what Vercel provides. A build without one writes addresses from the site's root and leaves `og:url` out. Some readers of these tags do not follow an address that is not whole, so a production build should have an origin.

## An account's card

An account's card shows what the saved list holds and nothing else: its handle, its number, its label (Simcluster or Simfriends), the communities it sits in, how many mutuals it has here, and its place on the map. The site does not keep names, pictures or bios (`src/lib/directory/profiles.svelte.ts` reads them live), so a card has none.

The card is headed by the handle without an @. The title beside the picture is `@handle · simcluster.net`, which is the page's own title. To drop the @ there as well, change `accountTitle` in `src/lib/og/cards.ts`.

A handle too long for one line breaks before a dot, and one too long for the lines it has is cut short with an ellipsis. An account with no handle is headed by its DID. There are four in the list today.

## Light or dark

A link has one picture, whoever is looking at it, so a card cannot follow the reader's light or dark setting. The shade is chosen once, in `src/lib/og/render.ts`:

```ts
export const SHADE: Shade = 'light';
```

Change it to `'dark'` and build. With `npm run dev` running, either shade can be seen by adding `?shade=dark` or `?shade=light` to a picture's address, for example `http://127.0.0.1:5173/og/chat.png?shade=dark`. A build ignores `?shade=`.

## Adding a page

A new room, landmark or game gets a card from its entry in the site's lists, and a room shows up on Home's card as soon as it has cells. It needs a sketch, which is a function in `src/lib/og/scenes.ts` added to `SCENES`. TypeScript reports the one that is missing.

A page that is none of those needs an entry in `PAGE_CARDS` in `src/lib/og/cards.ts` and a sketch. `src/lib/og/cards.test.ts` fails while a page under `src/routes` has no card and is not in `NO_CARD`.

## What it costs

Measured on one machine on 20 December 2026:

- `npm run build` took about 21 seconds. With the pictures' routes and the hook taken out it took about 6. It draws 558 pictures: 21 for Home, the rooms and the other pages, and 537 for the accounts.
- The pictures come to about 57 MB in `build/og/`. A room's is 40 to 95 KB and an account's is 100 to 115 KB, most of which is the map.

If that is more than the accounts' pages are worth, remove `src/routes/og/directory/` and have `accountCard` in `cards.ts` give `image: 'directory'`. Every account's link then shows the Directory's picture with its own title and line.

## Not yet tried

The tags and pictures have been checked in the built files. They have not been tried against a live site: no link has been posted to Bluesky, Mastodon, Discord, Slack, iMessage or X to see what each one shows. Most of them keep the first picture they fetch for a while, so a change to a card may take time to show on links that were already posted.

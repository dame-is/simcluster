# simcluster.net

A hangout for the simcluster, a social scene on Bluesky. It is a set of fifteen rooms laid out on one canvas that you can drag and zoom: some are open to anyone, and the rest are for members of the group `simcluster.net`.

Nobody runs the simcluster, so this is not its official site and does not speak for it. One of the people in the simcluster started it.

The site is static and has no server of its own. People sign in with an atproto account, and what members write in the rooms is kept in their own accounts, in spaces only members can read.

It is a work in progress. Much of it has been tried only against stand-in data, not yet with real accounts; [docs/status.md](docs/status.md) says what has been tried, part by part.

## The rooms

| Room           | What it is                                                                                    | Open to |
| -------------- | --------------------------------------------------------------------------------------------- | ------- |
| Chat           | A channel for every room, with replies, reactions and mentions                                | Members |
| redth.at       | The group's community on [redth.at](https://redth.at)                                         | Members |
| Arcade         | Six small games with scoreboards, and one made elsewhere                                      | Members |
| Icebreakers    | One question a day                                                                            | Members |
| Polls          | Questions put to the group, with votes and comments                                           | Members |
| Create         | Things to make with: the Whiteboard, and Music, with the group's shelf of tapes               | Members |
| Rainshare      | Requests for things to be made, on [Rainshare](https://rainshare.dev)                         | Members |
| Grain          | Albums of photos shared by members, kept as galleries on [grain.social](https://grain.social) | Members |
| Pairwise       | One introduction a week to another member, by [Pairwise](https://pairwise.social)             | Members |
| Feed           | What the cluster posts on Bluesky, live                                                       | Anyone  |
| Listening room | What the cluster plays on teal.fm and Rocksky, and music made here                            | Anyone  |
| Map            | The cluster's social graph, to explore                                                        | Anyone  |
| Directory      | Every account in the cluster, and the servers they are on                                     | Anyone  |
| Tangled        | This site's code and issues, read from Tangled                                                | Anyone  |
| Landmarks      | Projects the cluster has made its own: Top Chicken, a museum, BiskBot                         | Anyone  |

## Running it locally

You need Node 22.19 or newer.

```sh
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Use that address, not `localhost`, or signing in won't work. The members' rooms need an account that is in the group.

| Command            | What it does                                           |
| ------------------ | ------------------------------------------------------ |
| `npm run check`    | Checks types and Svelte components                     |
| `npm test`         | Runs the unit tests                                    |
| `npm run lint`     | Checks formatting (`npm run format` fixes it)          |
| `npm run build`    | Builds the static site and its share cards in `build/` |
| `npm run preview`  | Serves `build/` locally                                |
| `npm run palettes` | Regenerates `src/palettes.css`                         |
| `npm run lexicons` | Regenerates `src/lib/lexicons/` from `lexicons/`       |
| `npm run emoji`    | Regenerates the emoji pickers' list from Unicode's     |

## Deployment

Any static host can serve the build. The live site is on Vercel, with no Vercel configuration in the repository. Page views are counted with Vercel Web Analytics, on builds made there only, and the live site keeps daily totals of how much each room is used ([docs/usage.md](docs/usage.md)). [docs/atproto.md](docs/atproto.md) covers `PUBLIC_SITE_ORIGIN`, sign-in in production and Vercel previews.

## How the code is laid out

The site is written in TypeScript with Svelte 5 and SvelteKit.

| Folder      | What is in it                                                      |
| ----------- | ------------------------------------------------------------------ |
| `src/`      | The site: pages in `routes/`, everything they use in `lib/`        |
| `lexicons/` | The record types the site writes                                   |
| `consumer/` | A separate program that records the cluster's activity in Supabase |
| `static/`   | The saved graph and landmark snapshots the rooms start from        |
| `scripts/`  | The scripts that gather that data and generate the palettes        |
| `docs/`     | The documentation                                                  |

[CONTRIBUTING.md](CONTRIBUTING.md#how-the-code-is-laid-out) lists the folders inside `src/`.

## Documentation

- [Status](docs/status.md): what each part does, and what has been tried
- [Interface](docs/interface.md): navigation, keyboard shortcuts, the grid, palettes, the mark and loading
- [atproto](docs/atproto.md): signing in, the group, records, moderation and settings
- Rooms: [Create](docs/create.md), [Feed](docs/feed.md), [Landmarks](docs/landmarks.md), [Listening room](docs/listening.md), [Map](docs/map.md), [Pairwise](docs/pairwise.md), [Tangled](docs/tangled.md)
- [Crossings](docs/crossings.md): the game played across the Map
- [Notifications](docs/notifications.md), [installing the site and push notifications](docs/push.md), [messages on Bluesky](docs/messages.md), and [share cards](docs/share-cards.md)
- The consumer: [what it keeps](docs/consumer.md) and [how to run it](consumer/README.md)
- [Usage](docs/usage.md): what the site counts of its own use

## Contributing

Pull requests are welcome on GitHub, and issues on GitHub or [Tangled](https://tangled.org/simcluster.net/simcluster). [CONTRIBUTING.md](CONTRIBUTING.md) has steps for adding a game, a room, a palette and more. [AGENTS.md](AGENTS.md) has the code's conventions, for people and coding agents.

## Credits

The Map is a port of the social graph explorer from [aturi](https://github.com/atpota-to/aturi), rewritten from React to Svelte. The site was inspired in part by Neopets, RuneScape and Club Penguin, and by [Plot](https://plot.place) and [playhtml](https://playhtml.fun).

## Licence

MIT. See [LICENSE](LICENSE). The files ported from aturi, in `src/lib/map/` and `scripts/`, are published there under GPL-3.0-or-later; their author has released the copies here under MIT, and each says so at the top. The text Typing speed gives to type, in `src/lib/arcade/texts.ts`, is from the docs and blog at atproto.com: © Bluesky Social PBC and contributors, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with links and formatting taken off.

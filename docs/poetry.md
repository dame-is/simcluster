# Post Poetry

Post Poetry is the second room inside Create, beside the Whiteboard (`/create/poetry`). A member is dealt a heap of word tiles cut from Bluesky posts, arranges some of them on a field, and hangs the result on a wall the whole group can see. It follows Anisota's Post Poetry (anisota.net, `/lab/poetry`), and its kits and layout are ported from Anisota's code so that a poem made here can be copied there and look the same.

The code is in `src/lib/poetry/`, the room's front in `src/lib/create/`, and the pages in `src/routes/create/`.

## Where the words come from

Three choices above the studio:

- **Today's post.** One post a day, the same for every member, from the Top Chicken archive (below). It is the default.
- **Your posts.** The member's own newest posts.
- **A member's.** Any other member's posts, picked from a list of the group.

Posts are read signed out from Bluesky's public AppView (`src/lib/poetry/sources.ts`), so the studio sees what a visitor to bsky.app would. For someone's posts it reads up to 200 of their own posts, skipping replies and reposts. An account that asks apps not to show it to signed-out visitors (`!no-unauthenticated`) is not cut up, not even by its owner, because a poem made from it would put its words on the wall for the whole group.

The address keeps the choice: `?words=me` for your own posts and `?words=<handle>` for a member's. A poem's own address is `?poem=<id>`.

## The day's post

The posts are Top Chicken's winners: each day's most-liked post in the cluster, as read from `static/landmarks/top-chicken.json` (see `docs/landmarks.md`). The schedule is `src/lib/poetry/daily.json`, written by `scripts/gather-daily-posts.ts`:

```sh
node scripts/gather-daily-posts.ts
```

The script reads every winning post and keeps one only if:

- it can still be read,
- it has at least `MIN_WORDS` words that can go on a tile (15, in `src/lib/poetry/daily.ts`),
- its author does not carry `!no-unauthenticated`, and
- neither it nor its author has a label for adult or graphic content, or one of the moderation labels that hide or warn (`isUnfitLabel`).

A word that can go on a tile is a run of two to fourteen letters, after links, @handles and #hashtags are dropped (`usableWords` in `src/lib/poetry/words.ts`). The 15-word floor is there so that a day's kit has enough of the post's own words to make something other than the post again.

The first run, on 21 December 2026, read 227 winning posts and kept 96, crowned between 8 May and 19 December 2026. Of the rest, 118 had fewer than 15 usable words, 11 were from accounts that ask not to be shown signed out, and 2 were gone. The kept posts have between 15 and 55 usable words, 29 in the middle.

The schedule starts on 21 December 2026 (`DAILY_START`) and gives one post per date. Dates are counted by the visitor's own clock, as the icebreakers count them, so a member in Sydney gets the next post hours before one in Los Angeles. Past the last post it starts again from the first, so with 96 posts the first repeat comes on 27 March 2027 unless the script is run again before then.

Running the script again only adds to the end: posts already in the schedule keep their places, and new winners are shuffled (with a seed made from their addresses, so the same run gives the same order) and appended. A post that no longer qualifies is left in place and passed over on its day. So a day's post never changes once it has come up.

The file keeps each post's address, its crown date and its word count, never its text. The room reads the post on the day. If it has been deleted or labelled since, or no longer has 15 usable words, the room tries the next post in the schedule, and every member tries them in the same order, so everyone lands on the same one.

The filter goes by labels, not by language. A day's post can contain swearing or anything else a post with no label can.

## Kits

A kit is the heap of tiles a member is dealt (`src/lib/poetry/words.ts`).

The day's kit has every usable word in the post, at most two tiles of any one word, so the post can be made again or taken apart. To that it adds staple words the post doesn't use (the, and, of, you, and so on) and word endings (s, ed, ing, ly, er, est). It is shuffled with a seed made from the date and the post's address, so every member is dealt the same tiles in the same order.

A kit from someone's posts is built as Anisota builds one: up to 40 of their words, favouring words they use more than once, then staples and endings, which make up about a fifth of the kit at most. New words deals another kit from the same posts. These kits are shuffled at random, so two members cut from the same account get different heaps.

Each tile cut from a post remembers which post (one of them, when several used the word), and a hung poem lists those posts as its sources. Staples and endings have none.

## The studio

The studio is a field, 4 wide by 3 high, with the heap beside it (below it on a phone). Placing a tile:

- Press a tile in the heap, and it goes after the last tile on the field, or starts a new row when the row is full. Focus stays in the heap, so a poem can be built from the keyboard by tabbing and pressing Enter.
- Drag a tile from the heap to a spot on the field. Dragging a tile off the field sends it back to the heap.
- With a placed tile focused, the arrow keys move it (Shift moves it five times as far), and Delete or Backspace sends it back.

Each placed tile gets a small fixed tilt, worked out from its id so it stays the same on every device. A line under the field reads the poem out as it stands: the tiles in rows from the top, each row from the left, with endings joined onto the word before them (`readingOrder` and `poemText` in `src/lib/poetry/layout.ts`). Tiles within 35 thousandths of the field's height of each other count as one row.

The tools are Shuffle (the heap), New words (for someone's posts) and Clear the field. The work in progress is kept in the browser's local storage, per member and per source of words, every 300 milliseconds of quiet (`src/lib/poetry/kept.ts`). A draft from the day's post is kept for that date only, and older days' drafts are dropped when a new one is saved. Nothing leaves the browser until the poem is hung.

Hang it on the wall takes an optional name (up to 100 characters) and writes the poem. A poem holds up to 100 tiles.

## The wall

Every hung poem, newest first, with a filter for all of them, the ones from today's post, and your own. A card shows the poem laid out as it was made, its name, who made it and when, where its words came from (a link to the day's post on Bluesky, or whose posts they were), emoji reactions, and an "…" menu to report it.

The layout keeps the poet's spacing at any card size. When a poem is hung, the box its tiles took up and their type size against that box are saved with it (`board`), and the card fits that box to its own width (`layOut`). Anisota stores the same two numbers, which is why a copy looks the same there.

The poet's own card has three more actions.

### Put it on Anisota too

This copies the poem into the poet's public repo as Anisota's poem record, `net.anisota.lab.poetry`, under the same record key as the poem here (`src/lib/poetry/anisota.ts`). The rooms' record then notes the copy's address, and the card links to it at `anisota.net/profile/<did>/net.anisota.lab.poetry/<rkey>`. Anisota gives each poem record a page at that address and can list it in its feed of poems from across the network (`/atmosphere/poetry`).

The copy is public, unlike the wall, which only members can read, so the card asks before making it and says so.

Writing Anisota's record needs a permission the sign-in does not ask for, `repo:net.anisota.lab.poetry?action=create&action=update` (`ANISOTA_SCOPES` in `src/lib/atproto/config.ts`). Until it is allowed, the card says the copy needs one more permission. The first time, the member is sent to their server to allow it, and the copy is made when they come back, if that is within 15 minutes. If they decline there, pressing the button again asks again.

Our record's fields are a subset of Anisota's lexicon: name, text, tiles (word, fragment, x, y, rot, src), board, sources and createdAt. I read the lexicon in Anisota's repository; I have not checked a copy made from here in Anisota's own app.

### Post to Bluesky

This draws the poem as a 1600-pixel-wide PNG on a canvas, in the colours of the card on screen, and opens the post composer with the picture attached (with the poem's words as its description) and some starting text: the name in quotes, the poem's words if the whole post fits in 300 characters, and a credit line such as "Cut from a Top Chicken post, in Post Poetry" (`shareText` in `src/lib/poetry/share.ts`). The member can change anything before posting. It uses the same posting permission as the rest of the composer.

When the post goes out, its address is noted on the poem and the card links to it. Deleting the post from the composer's panel takes the note off again.

### Take it down

This deletes the poem from the rooms space. A copy on Anisota and a Bluesky post stay where they are; the confirmation says so when there are any.

## Records

A poem is a `net.simcluster.poem` record in the rooms space (`lexicons/net/simcluster/poem.json`), with a TID key:

| Field       | What it holds                                                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `name`      | Its title, if it has one. Up to 100 characters.                                                                                  |
| `text`      | The tiles read in order, a line to each row.                                                                                     |
| `tiles`     | Each tile: its word, whether it is an ending, its centre in thousandths of the field, its tilt, and the post its word came from. |
| `board`     | The box the tiles took up, and their type size against it.                                                                       |
| `sources`   | The posts its words were cut from.                                                                                               |
| `day`       | When its words are a day's post, that date as YYYY-MM-DD.                                                                        |
| `anisota`   | The address of its copy on Anisota, if the poet made one.                                                                        |
| `bluesky`   | The address of the Bluesky post it was shared in, if the poet made one.                                                          |
| `createdAt` | When it was hung.                                                                                                                |
| `updatedAt` | When it was last written again: when its copy on Anisota was made, or its Bluesky post was made or deleted.                      |

Reactions are `vote` records with an emoji, as everywhere else in the rooms. A label from the group hides a poem as it hides anything else in the rooms.

## What it doesn't do

- A hung poem cannot be edited, only taken down and made again.
- The Feed is not a source of words.
- The Whiteboard and Post Poetry share Create's count of what is new, so looking in either one counts as looking in both.
- Nothing was tried against real accounts. The studio, the wall, the picture and the composer were tried in Chromium against a stand-in for the rooms space and with a fake sign-in, wide and phone-sized, light and dark. Hanging, copying to Anisota and posting to Bluesky have not been run against a real server.

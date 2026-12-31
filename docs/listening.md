# The listening room

How the listening room finds out what the cluster is playing, how it counts it, where its links and covers come from, and how the little player works. Written December 2026. The numbers below were measured on 20 December 2026, from one place, and will drift.

## In short

- The room shows what the accounts in the Directory listen to, from the plays and scrobbles their scrobblers write to their own atproto accounts: teal.fm's `fm.teal.feed.play` and Rocksky's `app.rocksky.scrobble`.
- It has two windows: **Today**, from local midnight, and **This week**, the last seven days.
- **Playing now** comes from the "now playing" record each of those apps keeps for a person: `fm.teal.actor.status` and `app.rocksky.actor.status`.
- Everything is read in the visitor's browser. The site has no server and keeps nothing: the week is read again on each visit.
- The room also shelves the music people here have put up on [plyr.fm](https://plyr.fm), and plays it in a small player that keeps going from room to room.
- Below the music is a shelf of the [films](#films) people here have watched, from their diaries on Cinebluster.
- It is open to anyone (`OPEN_ROOMS` in `src/lib/rooms.ts`). It reads only public records.

The code is in `src/lib/listening/`. The pure parts (reading records, counting, links) have tests beside them. So do the player, the lookups on BridgeBeats and part of the reading, with the network and the audio stood in for. The music's state, in `listening.svelte.ts`, has none; the films' does.

## Who listens

The relay keeps a list of every account on the network that has written to a collection, and serves it with `com.atproto.sync.listReposByCollection`. The room asks `bsky.network` for six lists (plays, scrobbles, both kinds of "now playing", plyr.fm tracks and plyr.fm likes), falling back to `relay1.us-east.bsky.network`, and keeps the accounts that are in the Directory. One page of 2,000 holds the whole list for each of these collections at the moment; teal.fm's plays had 808 accounts across the network. On 20 December 2026 the room counted 57 accounts in the cluster with plays, scrobbles or a "now playing" record.

Asking the relay means there is no saved list of listeners to go stale, and someone who starts scrobbling shows up the next time the room is opened.

## Reading the week

Plays are read from each account's own host with `com.atproto.repo.listRecords`, 100 to a page, newest first. The host comes from microcosm's [Slingshot](https://slingshot.microcosm.blue) (`com.bad-example.identity.resolveMiniDoc`), and from the account's DID document if Slingshot can't say. Slingshot doesn't serve `listRecords`, so the reading itself goes to each host.

Six requests run at once. Every account's first page is read before anyone's second, so the room has today after one round and the rest of the week fills in behind it; the numbers grow while it reads, about four times a second, and the side column shows how far it has got. An account stops being read when a page reaches back past the week (plus an hour, for clocks that disagree), or after 40 pages. A request with no answer in 20 seconds is given up, and the room says how many lists of plays it couldn't read. Record keys are timestamps (TIDs), so a page says how far back it reaches without parsing every record.

A script doing the same reading on 20 December found 8,583 plays and scrobbles in the week, from 35 accounts, in 141 requests and about three seconds. In the browser it takes longer, mostly because a few hosts are slow.

A play counts at the time it says it was played (teal.fm's `playedTime`, Rocksky's `createdAt`), not when the record was written. Someone who imports years of history writes thousands of records at once; those land at their own dates and stay out of the week.

## Live

Once the lists are in, the room opens Jetstream for the listening accounts' plays, scrobbles and "now playing" records, starting two minutes before the reading began so nothing written in between falls through. It uses the same connection code as the Feed (`Slice` in `src/lib/feed/jetstream.ts`), which splits a long list of accounts into lanes of at most 150 and moves to another host, microcosm's included, when one can't be reached. A play Jetstream sees more than eight days after it says it was played is an import and is skipped.

As with the Feed, the room lives for the visit: walking to another room and back keeps what was read. The socket lets go a minute after the room or the tab is out of sight and picks up from its cursor when it is back.

## Playing now

Each "now playing" record is read once through Slingshot's `com.atproto.repo.getRecord` (from the account's host if Slingshot fails), then kept current from Jetstream. A teal.fm record says when it expires. A Rocksky record says when the track started and how long it is, and sometimes when it expires. Either way, a record that started more than an hour ago is taken as stale. One that says it starts more than a minute ahead of the visitor's clock is left out.

Not every scrobbler writes one. On 20 December, 50 of these records read in 1.3 seconds, and three were live. Someone whose scrobbler only writes a play once the track is over shows up under **As it happens** and not here.

## The same listen twice

Rocksky writes a teal.fm play for every scrobble it makes, so many listens arrive twice. In the week measured, 1,056 of 1,057 Rocksky scrobbles had a matching teal.fm play. Two records are one listen when they are by the same person, for the same track (same first artist and title, compared without case or accents), and close in time: within three minutes across the two apps, or within a minute (or half the track, if that is shorter) from the same app. The teal.fm record is kept and the Rocksky one fills in what it lacks, usually the cover and a Spotify link. The rules are `sameListen` and `merge` in `src/lib/listening/plays.ts`.

## Counting

- **Tracks** are grouped by first artist and title, with the edition words taken off the title: "2004 Remaster", "Deluxe Edition", "feat. …", "Mono" and the like. Live recordings and remixes stay tracks of their own.
- **Artists** are grouped by the first artist credited, so a feature doesn't count for the guest.
- **Albums** are grouped by album and album artist.
- A row ranks by plays, then by how many people played it, then by how recently. With small numbers that keeps a chart of ones and twos in a sensible order.
- **Time listened** adds up the lengths the records give. Some plays have none, and then the tile says "at least".

Each row shows the listen that knows most about it (cover, links, IDs) and up to three of the people who played it.

## Links out

Every track has a Spotify link and an Apple Music link. In order of preference:

1. The record's own link. On 20 December, 54% of teal.fm plays carried a Spotify or Apple Music address, and Rocksky had a Spotify link on 67% of scrobbles.
2. [BridgeBeats](https://bridgebeats.link), which publishes its lookups as public records: `link.bridgebeats.lookup` in `did:plc:3fmh4hxoqtmlcho4h2j3gmq2`, with the key `track:<ISRC>`. The room reads one by ISRC for each track it shows that is missing a link. It found 44 of the week's 100 most played ISRCs. A missing lookup is a 400 from Slingshot, which the browser's console shows as an error; that is expected. A lookup that fails isn't asked for again on that visit, and the track keeps its search links.
3. A search on the service, drawn with a dashed border and a magnifier so it reads differently from a direct link.

Albums and artists are always searches, since no record says where their pages are. Apple Music's search address (`music.apple.com/search`) redirects to the visitor's own storefront; from here it went to the US one, and other countries were not tried.

Links open in a new tab, so the player keeps playing.

## Covers

The record's own art, then BridgeBeats' art, then the Cover Art Archive's 250px front cover for the record's MusicBrainz release. Where none of those loads, the cover is a square in the room's ink with a note on it.

## plyr.fm

plyr.fm keeps each track as an `fm.plyr.track` record in its artist's account, and each like as an `fm.plyr.like` in the liker's. The room reads every member's tracks and likes, and shows the tracks newest first or by how many people in the cluster like them. On 20 December it showed 173 tracks by 22 people.

A track's audio is its `audioUrl` where it has one (`audio.plyr.fm`, which answers range requests and allows any origin), and otherwise its audio blob from the artist's host. Some hosts answer a blob request with a link that expires after a minute, which is why the address is preferred. Tracks with a `supportGate` (for the artist's supporters) or an `audioSpace` are left off the shelf. A gated track's audio didn't load when tried; `audioSpace` tracks were left off without looking further. A track labelled for adults keeps its cover hidden and says so.

The links go to the track's page on plyr.fm, `https://plyr.fm/at/<did>/fm.plyr.track/<rkey>`, which redirects to its usual address.

## Films

Below the music is a shelf of the films people in the cluster have watched, from the diaries they keep on [Cinebluster](https://cinebluster.com). Added on 30 December 2026. That day 21 of the Directory's 537 accounts had one, with 216 films between them, and only one viewing was from the last week, so it is a shelf, the latest watched first, and not a chart of the week.

**What is read.** Cinebluster writes two kinds of public record to a person's own account: `com.cinebluster.film`, how they stand with a film now (watched, liked, stars), and `com.cinebluster.log`, one viewing or review. The room finds who has them as it finds who listens, and reads them from each account's host, thirty pages of 100 of each kind at most, and none after a minute. It does so once a visit, when the shelf comes near the screen after the music has taken its place, and each person's films show once they are in. There is no live connection for films. If a host doesn't answer or a list doesn't end, the shelf says that some couldn't be read and offers to try again, which reads only what was missed, and the music is as it was. If the music couldn't start, the room shows only that, and no films. The code is `films.ts` (the rules, tested), `films.svelte.ts` and `Films.svelte`.

**What counts.**

- A film is on the shelf if its record says it was watched, or a log has a day or calls itself a rewatch. A log with neither may be a review and no more. A film only on a watchlist isn't there.
- A person is in a film's row once, by their latest viewing. Their stars and whether they like it are what the film's record says now, and a log's only where there is no such record: on 30 December five films were liked in one and not in the other. If someone's film records couldn't be read, a row made from a log alone has no stars or heart, since they may have changed.
- A day can be a year or a month alone, and then it comes after the full days in it. A day that hasn't come yet anywhere in the world is left out.
- One person heads at most three of the first eight rows, unless nobody else has enough to fill them.
- Records that aren't the shape Cinebluster publishes are dropped. That keeps out broken ones. It can't tell whether somebody watched what they say they did.

**Reviews** aren't shown. A row says that there is one and links to the film's page on Cinebluster, where anyone can read it. The room leaves nobody out for a block or a mute, which is one thing for a song's name and another for a page of someone's writing.

**Who is shown** is as for the music (below), but for one thing: someone whose Bluesky profile is gone (deleted, deactivated or taken down) is left out for everyone.

**Titles.** Cinebluster's records name a film by its number at TMDB and nothing else. TMDB's own service needs a key, and there is no server here to keep one on. So titles come from Wikidata, which has most films' numbers and needs none. `static/films/titles.json` holds the ones found so far, and has nothing in it about people. `node scripts/gather-film-titles.ts` adds what is new. A film that isn't in it is looked up from the visitor's browser, eight at a time, and the first refusal ends that for the visit, since Wikidata turns away whoever asks too often. On 30 December it had a title for 206 of the 216. Where there is none, or two entries claim the same number, the row says "A film on Cinebluster" and still links to it. There are no posters: TMDB has them, and its terms limit passing them on.

If films come to have public records of their own on atproto, as books do on BookHive, `titles.ts` and `titles.svelte.ts` are what they would replace.

**What was tried.** On 30 December 2026, in headless Chromium on a Mac, signed out: with real records, in a wide window in light, as an iPhone 13 in dark and at 320px wide in light. And with the network stood in for: Wikidata refusing, a host that hangs, the relay failing for films and then answering, profiles that can't be read, someone who asks not to be shown, and one person logging twelve films in an evening. Not tried: signed in, a real phone, Safari, Firefox or a screen reader.

## The player

There is one player for the visit (`src/lib/listening/player.svelte.ts`), drawn at the foot of every page while it has a track (`src/lib/listening/MiniPlayer.svelte`, mounted in `src/routes/+layout.svelte`). Walking between rooms doesn't stop it; reloading the page does. It plays the list the track was pressed from, in the order shown, and stops after the last one.

A phone's lock screen and a keyboard's media keys work it through the Media Session API, where the browser has one. They show it paused when the page's own button pauses it and when the last track ends. While it is out, `--player-space` in `src/app.css` says how tall it is, and it counts in `--dock-space`, so pages, sheets and Home's own tools keep clear of it. The player says on the page's root that it is out, from when it comes up until it has gone down (`src/lib/ui/root.ts`), and the rule reads that.

Playing here doesn't scrobble anything and writes nothing anywhere.

Since 24 December 2026 the player also plays a tape from the board in Music, in the Create room (`docs/create.md`). Send there draws the tape into sound in the browser and hands it to the player as a track marked `here` (`PlyrTrack` in `src/lib/listening/plyr.ts`): it is named by the tape's name and "A tape from Create", and its cover links to that board where a plyr.fm track's links to plyr.fm. The sound is kept for as long as the tab is open. It is not put up anywhere, so it is not on the room's shelf and nobody else hears it. Tried the same day in headless Chromium, where the player took the tape and counted through it; not heard by a person, and not tried on a phone.

## Who is shown

Someone who asks apps not to show them to people who aren't signed in (Bluesky's `!no-unauthenticated` label) is left out for a visitor who isn't signed in, as in the Feed. Until their profile has been read it is not known whether they ask, so their listening waits for it.

## Not yet

- **Other scrobblers.** Only teal.fm and Rocksky are read. A scrobbler that writes its own collection would need a reader in `plays.ts` and its collection added to the lists.
- **Listening on people's pages.** The Directory's account pages don't show what someone has been playing.
- **Films in the Directory, and posters.** Neither is there. [Films](#films) says what posters would need.
- **Longer windows.** A month would mean about four times the reading on every visit. It would want a saved snapshot, as the Landmarks have, before it is worth adding.
- **Tried in a real browser, partly.** The room, the charts and the player were run in headless Chromium against live data on 20 December, and a plyr.fm track played and kept playing on the way to Home. The lock screen controls, Safari, and a long pause on a blob track whose link has expired were not tried. In the last case the player should say the track can't be played. On 22 December 2026 what the player tells the system was checked in headless Chromium with a short test sound, not on a phone's lock screen.

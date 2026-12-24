# The Feed

How the Feed room gets its posts, which ones it shows, what someone signed in can do from it, and what it can't do yet. Written December 2026. The numbers below were measured then, from one place, and will drift.

## In short

- The Feed is every post and repost by the 537 accounts in the Directory, newest first, as they happen.
- It is read from Bluesky's Jetstream, in the visitor's browser, or from microcosm's when neither of Bluesky's hosts can be reached. The site has no server and keeps nothing: close the tab and the timeline is gone.
- What a post says, its pictures, counts and labels come from Bluesky's AppView, at most 25 posts per call, and only for the posts about to be drawn.
- It reaches back about a day and a half at most, because that is what Jetstream keeps.
- Anyone signed in can like, repost, reply and quote, and edit or delete their own posts. Those are records in their own Bluesky account, as if they had done it in Bluesky's app.
- The room is open to anyone (`OPEN_ROOMS` in `src/lib/rooms.ts`). It reads only public data.

## Where the posts come from

Jetstream turns the network's firehose into JSON over a WebSocket and lets a client filter it by account and by collection. The room uses version 2:

```
wss://jetstream.us-east.bsky.network/xrpc/network.bsky.jetstream.subscribeEvents
  ?dids=…&dids=…&collections=app.bsky.feed.post&collections=app.bsky.feed.repost
  &kinds=commit&cursor=<unix time in microseconds>
```

with `jetstream.us-west.bsky.network` as the other host, and microcosm's two behind them ("When a host can't be reached", below). Each message is a commit (a post or repost made or deleted) or an info message.

**Lanes.** Jetstream's documentation allows up to 10,000 accounts in one filter, but the accounts go in the address, and long addresses are refused before Jetstream sees them. In testing, an address with 180 accounts (about 7.7 KB) opened and one with 300 (about 12.7 KB) did not. So the room splits the 537 accounts into lanes of at most 150 and opens one socket for each: four, at the moment. Each lane keeps its own cursor. The split is `lanesOf` in `src/lib/feed/jetstream.ts`.

**Catching up.** On entering, the room asks each lane for the last half hour, then stays connected for what comes next. Jetstream sends nothing at all for a quiet set of accounts, and nothing to say how far a replay has got: there is no heartbeat. So a lane's progress can only be read from the events it does send. A lane counts as caught up when one of its events is within 3 seconds of now, or when it falls quiet for 1.2 seconds having already reached within 5 minutes of now, or falls quiet after another lane has caught up (then its own accounts have just been quiet lately). The rules are in `src/lib/feed/jetstream.ts`.

Quiet alone is not enough. Measured on 21 December 2026, from one place, Jetstream went silent for up to 8 seconds at a time in the first minutes of an hour's replay, and for over a second in a half hour's. Until then a lane counted as caught up after 1.2 seconds of quiet, so the room usually showed the list after replaying only the first few minutes of the hour, and the rest poured in above the reader, fifty or so posts in a few seconds. The same rule closed the lanes of a stretch read further back, so a lane that paused could be closed before it had replayed its stretch. A live lane that still hasn't caught up 20 seconds after the first lane connected is taken as caught up anyway; anything it brings from the past after that waits behind the "new posts" button (see below). A stretch further back may take as long as it needs while something keeps coming, and is given up after 60 seconds of nothing.

**How long it takes.** The same day, replaying 15 minutes took under a second, 30 minutes 3 to 5 seconds, 45 minutes 5 to 9, and an hour 10 to 25, with a slow start of 7 to 13 seconds. So the room starts half an hour back: the list showed after about 6 seconds, against about 11 for an hour. The rest comes in below as the reader scrolls. When the Feed was first built the hour took one to three seconds, so these numbers change with Jetstream, and will drift.

**Further back.** At the end of the list the room reads the two hours before, on separate sockets that close once they reach the start of what is already loaded. It keeps doing that while the end stays in view, until Jetstream has nothing older or three stretches in a row have brought nothing that fits what is chosen; then a button reads on. An end reached while Jetstream can't be reached is read past once the connection is back. Version 1 kept about 36 and a half hours when measured; version 2 says it keeps about 36. Asking for older than that gets an `OutdatedCursor` info message, and the room says it has reached the end. If the stretch can't be read, the room says so and offers to try again. Until 21 December 2026 it counted the stretch as read and went on to the one before, which left a hole.

**Coming and going.** Leaving the room keeps the stream open for a minute, so opening a thread and coming back doesn't start over. A hidden tab lets go of its sockets after a minute and picks up from its cursors when it is shown again. So does a tab that was opened out of sight.

**When a host can't be reached.** There are four, listed in order in `src/lib/feed/hosts.ts`:

| Host                             | Whose     | Jetstream | Goes back |
| -------------------------------- | --------- | --------- | --------- |
| `jetstream.us-east.bsky.network` | Bluesky   | version 2 | 36 hours  |
| `jetstream.us-west.bsky.network` | Bluesky   | version 2 | 36 hours  |
| `jetstream.fire.hose.cam`        | microcosm | version 1 | 24 hours  |
| `jetstream2.fr.hose.cam`         | microcosm | version 1 | 6 hours   |

The last column was measured on 21 December 2026. [microcosm](https://www.microcosm.blue) is run by one person and kept up by donations, so its hosts are a backup and not a third and fourth choice to spread visitors over.

- A lane moves to the next host after two failures in a row, or after one try that nobody answers within 10 seconds. A failure is a socket refused or dropped, and it is forgotten once a socket has stayed open for 10 seconds, so a host that opens and drops at once is left too.
- The four are each tried within about 8 seconds if they refuse, and 40 if they never answer. After that the waits grow to 30 seconds.
- While the browser says it has no network, a lane stays where it is, since no host is to blame.
- A lane that has heard nothing for 10 minutes is opened again on Bluesky's other host, in case its own has stopped sending without closing. If both of Bluesky's go silent without closing, the lane goes back and forth between them and never tries microcosm's: silence alone can't be told from accounts that are quiet.
- A lane on one of microcosm's hosts goes back to try Bluesky's after half an hour. The host that last worked is remembered for as long, so the next stretch, or the next room, starts there.
- On a different host a lane goes by time and not by sequence number, from 2 seconds before what it last saw, because each host's times are its own. They differed by up to 0.8 seconds when measured. A post that comes twice shows once.
- The room says "Can't reach Jetstream" while any lane has no host, and "Live" only when none is in trouble. If the list of accounts itself didn't load, the room says so and to reload the page, and its state reads "Not loaded".

microcosm's hosts run version 1, which has another address, other names for what is asked, no sequence numbers and messages of another shape. `hosts.ts` asks in its words and turns its messages into version 2's, so the rest of the code reads one kind. Version 1 also doesn't say when it is asked for more than it keeps: it starts at the oldest it has. So a lane isn't sent there for anything older than the host keeps.

For the same half hour on 21 December 2026, microcosm's hosts sent all 253 posts and reposts that any host had, and Bluesky's sent 250. The other three were one account's (see "Accounts Bluesky's Jetstream leaves out", below). microcosm's are slower to replay: half an hour took 14 seconds against 2, and two hours about 75 against 8.

Tried in Chromium that day, against the real hosts, with Bluesky's cut off in the browser: refused, the Feed was live from Montreal 23 seconds after it started and the Map after 8; never answering, the Feed took 41. With all four cut off it went on saying it couldn't reach Jetstream. A real outage hasn't been seen yet, the Listening room has only been tested with stand-in sockets, and none of it has been tried on a real phone or in another browser. The room's "Try again" at the end of the list was tried at a phone's width and in a wide window.

The consumer (`docs/consumer.md`) stays on Bluesky's two. It keeps its place and replays up to 36 hours when they are back, so an outage costs it nothing but time.

**Old posts sent again.** A post or repost dated more than a day before Jetstream saw it is left out. While building this, one account's 3,779 posts, going back to January 2023, came through again in a single second (an imported archive or a moved repo, most likely; the stream doesn't say which), and they filled the counts beside the feed. A post that is a few hours late, made offline say, still shows, at its own date. The rule is `OLD_MS` in `src/lib/feed/timeline.ts`.

**Accounts Bluesky's Jetstream leaves out.** On 21 December 2026 Bluesky's two hosts sent nothing at all from two of the 537 accounts, of any kind of record, live or replayed. Both accounts were active, Bluesky's relay had their newest records, and microcosm's hosts sent them. So their posts are missing from the Feed unless a visitor's browser is on one of microcosm's hosts: 23 posts in the 12 hours compared. The other 481 accounts that had written anything in the 34 hours before were all there. The cause is inside Bluesky's Jetstream and isn't known. Someone else has reported it [missing records after a repo is imported](https://github.com/bluesky-social/jetstream/issues/389), which is part of moving to another server, and both accounts have moved more than once, but that these are the same fault is a guess. The site does nothing about it yet.

**Edits.** An edit is read as the post being made, at the post's own date, and a post whose making came too still shows once. It has to be, because when Bluesky's Jetstream replays, it often sends only the edit of a post that has been edited since. Until 22 December 2026 the room read only the making of a post, so those were missing whenever it caught up. Over the 12 hours before the change, the Directory's accounts had 35 such posts among 4,794, each edited within five minutes of being posted. The Map's live layer still leaves edits out: it listens from the moment it opens, so it hears the post being made. Tried in Chromium that day, in a wide window and at a phone's width, with Jetstream stood in for by its own messages: four posts that came only as edits showed, and the same four were missing from the site as it was. It hasn't been tried on a real phone or in another browser.

**Deletes.** A post or repost deleted while the room is open disappears from it, and stays gone if a later replay brings the original back.

The code that keeps the posts, reposts and deletes in order, and decides what is shown, is pure and tested: `src/lib/feed/timeline.ts`.

## Which posts show

- **Whose.** Everyone in the Directory, or only one label (Simcluster or Simfriends), or one community (A, B or C, as the Map draws them).
- **Replies.** By default a reply shows only when it answers someone in the Directory, with the post it answers above it. The other choices are all replies, or none.
- **Reposts.** A post reposted by several people shows once, with who reposted it, on one line over the post: a name too long for the line is cut short. It sits at its latest repost. When the post itself is in the timeline too (its author is in the Directory), it still shows once, wherever the later of the two puts it.
- **New posts** wait behind an "N new posts" button, so nothing moves while someone is reading. At the top of the page up to three at a time come straight in, once the AppView has them, so each arrives whole rather than as a grey placeholder that grows; the list moves down to make room and they fade in above it. More than three at once wait behind the button even at the top, and so does any post made more than 30 seconds before the list last took posts in, which is one the replay brought late. The rules are in `FeedList.svelte` and `feed.svelte.ts`.
- A post shown above a newer reply is not shown again as itself further down. A repost of it still is, since that says something the reply doesn't.

## Labels, mutes and blocks

The AppView puts each account's and each post's labels in what it returns, and the room acts on a few of them (`src/lib/feed/moderation.ts`):

- `!hide`: not shown.
- `!no-unauthenticated`: the account asks apps not to show it to people who aren't signed in. Its posts and reposts are left out for visitors who are signed out. 46 of the 537 accounts had it when checked.
- `!warn`: the post is covered, with a button to show it.
- `porn`, `sexual`, `nudity` and `graphic-media` (and `gore`, its older name): the pictures or video are covered, shown, or the post is left out of the timeline and of replies, as the person has chosen on Bluesky, which every sign-in since 23 December 2026 asks to read. For a sign-in without that they are covered, with a button to show them. Signed out, the adult ones can't be uncovered here at all. The rules are the ones every room shares ([Content warnings](atproto.md#content-warnings)).

Signed in, posts are read through the person's own server, so the AppView answers as it would in Bluesky's app: a muted account's posts are covered and a block either way hides the post. If their server won't pass the question on (a refusal, or a 501 from one that can't), posts and threads are read as anyone sees them, and liking and reposting are off. If it only fails to answer, or says nothing for 15 seconds, a thread offers to try again, and a post the list has nothing of yet is shown as anyone sees it. Liking and reposting are off while any such post, or one read before they signed in, is waiting for their server: what anyone sees doesn't say what the person has already liked or whom they block. Posts that got no answer, from their server or from the AppView, are asked for again after a second and a half, then less often, up to once a minute, one call at a time. As soon as any call is answered, or the browser is back online, all of them are asked for at once.

This is not all of Bluesky's moderation. Labelers the person subscribes to are not asked, and neither are the words they mute. Someone who relies on those should know that the Feed falls short of the app there.

## Taking part

- **Like and repost** write an `app.bsky.feed.like` or `app.bsky.feed.repost` record to the person's own repo. The button changes at once and changes back if their server says no. Pressing it again deletes the record.
- **Reply** and **Quote** open the site's composer on that post (`composer.reply`, `composer.quote`, see "Posting to Bluesky" in `docs/atproto.md`), so what is written can have pictures, a link card or an embedded post, can go on as a thread, and is kept as a draft until it is sent. Signed out, they bring up the sign-in box instead. Quote is greyed out on a post whose author has turned quoting off, and Reply on one whose replies are closed.
- On the person's own posts the "…" menu also has **Edit**, for as long as Bluesky would show the edit (one edit, within five minutes of the post going up), which opens the composer on it, and **Delete…**, which asks first and then deletes the record from their repo.
- What the person sends shows here before Jetstream or the AppView has it (`src/lib/feed/sent.ts`). A new post, reply or quote goes into the timeline straight away, but only where the Feed would show it anyway: the person has to be in the Directory, and a reply has to pass the reply choice. So someone who isn't in the Directory sees their reply on the thread page and not in the timeline. If they are reading further down, it waits above with the other new posts. The post it answers or quotes counts it at once (from the record, so a quote made by pasting a link counts too), and then everything is read again from the AppView, which brings pictures and cards, since a record only points at them. An edit changes the words in place, and they stay while the AppView still has the old version, for about 20 seconds; after that its answer is taken. A delete, from the menu or from the composer's panel, takes the post out of the timeline and the counts back down, and a thread page left open on a deleted post says it has gone.
- The scopes this needs are listed in `docs/atproto.md`. Adding them means everyone who signed in before the Feed existed is asked to sign in again the next time they come. Liking and reposting need their own permission, a box on the sign-in screen that the person can untick. Without it, the Feed reads posts as anyone sees them, and pressing like or repost opens a box that offers to allow it at their host. Replying, quoting, editing and deleting all need posting allowed, another box on the sign-in screen. Without it, the composer says so and offers to allow it at their host, and so does Delete.
- None of this has been tried with a real account yet. The calls follow the documented record types and the same OAuth session the rooms use, but the first real like, repost, reply, quote, edit and delete are still to come.

## What it costs a visitor

- Four WebSockets while the room is open (and for a minute after), fewer when the tab is hidden.
- One AppView call for every 25 posts drawn (fewer to a call when their addresses are long), and one for each thread opened.
- Profiles for the "Reposted by" lines and the "Posting most" list, read the way the Directory reads them.

## Not yet

- **Everything else people post.** The same Jetstream connection can carry any collection. In an hour of testing these accounts wrote records in about 45 collections besides Bluesky's: music scrobbles, livestreams, code, photos and more. Adding a collection to the filter is a one-line change. Drawing each kind of record well is the real work. The listening room now reads two of the scrobblers (`docs/listening.md`), on its own socket.
- Video, and notifications.
- Seeing your own posts in the timeline when you are not in the Directory. The timeline is the Directory's, so that is by design for now.
- History older than Jetstream's day and a half would need something that keeps posts, such as a feed generator, and that means a server.

## Files

```
src/routes/feed/+page.svelte       the room: the timeline, or a thread when the address names a post
src/lib/feed/
  hosts.ts                         the Jetstream hosts, what differs between them, which is next, and opening a message (tested)
  jetstream.ts                     the sockets: lanes, catching up, reading back, moving between hosts (tested)
  timeline.ts                      posts, reposts and deletes in order, and what is shown (tested)
  further.ts                       what the list does as its end comes near (tested)
  feed.svelte.ts                   the room's state: the stream, the choices, new posts (tested)
  appview.ts, posts.svelte.ts      reading posts and threads from the AppView (posts.svelte.ts tested)
  moderation.ts                    which labels hide or cover what (tested)
  richtext.ts                      facets, drawn as links, mentions and tags (tested)
  actions.svelte.ts                like, repost, and deleting your own posts
  sent.ts                          what was sent from the site, shown before the AppView has it (tested)
  links.ts                         addresses for posts, here and on Bluesky
  FeedRoom.svelte                  starting and stopping the stream, and the layout
  FeedList.svelte, FeedSide.svelte the timeline and the column beside it
  FeedChoose.svelte                the choices, beside the feed or on the phone's sheet
  PostCard.svelte, PostText.svelte, PostEmbed.svelte, PostActions.svelte
  Thread.svelte                    one post, what it answers, and its replies
  Overlays.svelte, overlay.svelte.ts   pictures at full size, and the sign-in box
```

# The Feed

How the Feed room gets its posts, which ones it shows, what someone signed in can do from it, and what it can't do yet. Written December 2026. The numbers below were measured then, from one place, and will drift.

## In short

- The Feed is every post and repost by the 537 accounts in the Directory, newest first, as they happen.
- It is read from Bluesky's Jetstream, in the visitor's browser. The site has no server and keeps nothing: close the tab and the timeline is gone.
- What a post says, its pictures, counts and labels come from Bluesky's AppView, 25 posts per call, and only for the posts about to be drawn.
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

with `jetstream.us-west.bsky.network` as the other host. Each message is a commit (a post or repost made or deleted) or an info message.

**Lanes.** Jetstream's documentation allows up to 10,000 accounts in one filter, but the accounts go in the address, and long addresses are refused before Jetstream sees them. In testing, an address with 180 accounts (about 7.7 KB) opened and one with 300 (about 12.7 KB) did not. So the room splits the 537 accounts into lanes of at most 150 and opens one socket for each: four, at the moment. Each lane keeps its own cursor. The split is `lanesOf` in `src/lib/feed/jetstream.ts`.

**Catching up.** On entering, the room asks each lane for the last half hour, then stays connected for what comes next. Jetstream sends nothing at all for a quiet set of accounts, and nothing to say how far a replay has got: there is no heartbeat. So a lane's progress can only be read from the events it does send. A lane counts as caught up when one of its events is within 3 seconds of now, or when it falls quiet for 1.2 seconds having already reached within 5 minutes of now, or falls quiet after another lane has caught up (then its own accounts have just been quiet lately). The rules are in `src/lib/feed/jetstream.ts`.

Quiet alone is not enough. Measured on 21 December 2026, from one place, Jetstream went silent for up to 8 seconds at a time in the first minutes of an hour's replay, and for over a second in a half hour's. Until then a lane counted as caught up after 1.2 seconds of quiet, so the room usually showed the list after replaying only the first few minutes of the hour, and the rest poured in above the reader, fifty or so posts in a few seconds. The same rule closed the lanes of a stretch read further back, so a lane that paused could be closed before it had replayed its stretch. A live lane that still hasn't caught up after 20 seconds (60 for a stretch further back) is taken as caught up anyway; anything it brings from the past after that waits behind the "new posts" button (see below).

**How long it takes.** The same day, replaying 15 minutes took under a second, 30 minutes 3 to 5 seconds, 45 minutes 5 to 9, and an hour 10 to 25, with a slow start of 7 to 13 seconds. So the room starts half an hour back: the list showed after about 6 seconds, against about 11 for an hour. The rest comes in below as the reader scrolls. When the Feed was first built the hour took one to three seconds, so these numbers change with Jetstream, and will drift.

**Further back.** At the end of the list the room reads the two hours before, on separate sockets that close once they reach the start of what is already loaded. It can keep doing that until Jetstream has nothing older. Version 1 kept about 36 and a half hours when measured; version 2 says it keeps about 36. Asking for older than that gets an `OutdatedCursor` info message, and the room says it has reached the end.

**Coming and going.** Leaving the room keeps the stream open for a minute, so opening a thread and coming back doesn't start over. A hidden tab lets go of its sockets after a minute and picks up from its cursors when it is shown again. A dropped socket reconnects with a growing wait, and every second failure in a row it tries the other host.

**Old posts sent again.** A post or repost dated more than a day before Jetstream saw it is left out. While building this, one account's 3,779 posts, going back to January 2023, came through again in a single second (an imported archive or a moved repo, most likely; the stream doesn't say which), and they filled the counts beside the feed. A post that is a few hours late, made offline say, still shows, at its own date. The rule is `OLD_MS` in `src/lib/feed/timeline.ts`.

**Deletes.** A post or repost deleted while the room is open disappears from it, and stays gone if a later replay brings the original back.

The code that keeps the posts, reposts and deletes in order, and decides what is shown, is pure and tested: `src/lib/feed/timeline.ts`.

## Which posts show

- **Whose.** Everyone in the Directory, or only one label (Simcluster or Simfriends), or one community (A, B or C, as the Map draws them).
- **Replies.** By default a reply shows only when it answers someone in the Directory, with the post it answers above it. The other choices are all replies, or none.
- **Reposts.** A post reposted by several people shows once, with who reposted it, on one line over the post: a name too long for the line is cut short. It sits at its latest repost. When the post itself is in the timeline too (its author is in the Directory), it still shows once, wherever the later of the two puts it.
- **New posts** wait behind an "N new posts" button, so nothing moves while someone is reading. At the top of the page up to three at a time come straight in, once the AppView has them, so each arrives whole rather than as a grey placeholder that grows; the list moves down to make room and they fade in above it. More than three at once wait behind the button even at the top, and so does any post made more than 30 seconds before the list last took posts in, which is one the replay brought late. The rules are in `FeedList.svelte` and `feed.svelte.ts`.
- A post shown above a newer reply is not shown again as itself further down.

## Labels, mutes and blocks

The AppView puts each account's and each post's labels in what it returns, and the room acts on a few of them (`src/lib/feed/moderation.ts`):

- `!hide`: not shown.
- `!no-unauthenticated`: the account asks apps not to show it to people who aren't signed in. Its posts and reposts are left out for visitors who are signed out. 46 of the 537 accounts had it when checked.
- `!warn`: the post is covered, with a button to show it.
- `porn`, `sexual`, `nudity` and `graphic-media` (and `gore`, its older name): the pictures or video are covered, shown, or the post is left out of the timeline and of replies, as the person has chosen on Bluesky, once they let the site read that. Until then they are covered, with a button to show them. Signed out, the adult ones can't be uncovered here at all. The rules are the ones every room shares ([Content warnings](atproto.md#content-warnings)).

Signed in, posts are read through the person's own server, so the AppView answers as it would in Bluesky's app: a muted account's posts are covered and a block either way hides the post.

This is not all of Bluesky's moderation. Labelers the person subscribes to are not asked, and neither are the words they mute. Someone who relies on those should know that the Feed falls short of the app there.

## Taking part

- **Like and repost** write an `app.bsky.feed.like` or `app.bsky.feed.repost` record to the person's own repo. The button changes at once and changes back if their server says no. Pressing it again deletes the record.
- **Reply** and **Quote** open the site's composer on that post (`composer.reply`, `composer.quote`, see "Posting to Bluesky" in `docs/atproto.md`), so what is written can have pictures, a link card or an embedded post, can go on as a thread, and is kept as a draft until it is sent. Signed out, they bring up the sign-in box instead. Quote is greyed out on a post whose author has turned quoting off, and Reply on one whose replies are closed.
- On the person's own posts the "…" menu also has **Edit**, for as long as Bluesky would show the edit (one edit, within five minutes of the post going up), which opens the composer on it, and **Delete…**, which asks first and then deletes the record from their repo.
- What the person sends shows here before Jetstream or the AppView has it (`src/lib/feed/sent.ts`). A new post, reply or quote goes into the timeline straight away, but only where the Feed would show it anyway: the person has to be in the Directory, and a reply has to pass the reply choice. So someone who isn't in the Directory sees their reply on the thread page and not in the timeline. If they are reading further down, it waits above with the other new posts. The post it answers or quotes counts it at once (from the record, so a quote made by pasting a link counts too), and then everything is read again from the AppView, which brings pictures and cards, since a record only points at them. An edit changes the words in place. A delete, from the menu or from the composer's panel, takes the post out of the timeline and the counts back down, and a thread page left open on a deleted post says it has gone.
- The scopes this needs are listed in `docs/atproto.md`. Adding them means everyone who signed in before the Feed existed is asked to sign in again the next time they come. Liking and reposting need their own permission, a box on the sign-in screen that the person can untick. Without it, the Feed reads posts as anyone sees them, and pressing like or repost opens a box that offers to allow it at their host. Replying, quoting, editing and deleting all need posting allowed, another box on the sign-in screen. Without it, the composer says so and offers to allow it at their host, and so does Delete.
- None of this has been tried with a real account yet. The calls follow the documented record types and the same OAuth session the rooms use, but the first real like, repost, reply, quote, edit and delete are still to come.

## What it costs a visitor

- Four WebSockets while the room is open (and for a minute after), fewer when the tab is hidden.
- One AppView call for every 25 posts drawn, and one for each thread opened.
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
  jetstream.ts                     the sockets: lanes, catching up, reading back, reconnecting
  timeline.ts                      posts, reposts and deletes in order, and what is shown (tested)
  feed.svelte.ts                   the room's state: the stream, the choices, new posts
  appview.ts, posts.svelte.ts      reading posts and threads from the AppView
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

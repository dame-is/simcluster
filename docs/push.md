# Push notifications and installing the site

The site can be added to a phone's home screen or a computer's dock as an app, and a device can ask to be sent notifications while the site is closed. Each device chooses for itself, on the Notifications page in Settings (`/settings/notifications`). Written December 2026. It is live, and little of it has been watched on a real phone: see [What was and wasn't tried](#what-was-and-wasnt-tried).

Someone can also be told by direct message on Bluesky, which has a page of its own ([messages.md](messages.md)).

## In short

- **Installing.** The site has a web app manifest, icons drawn from the favicon, and a service worker. Chrome, Edge and Android offer to install it; Safari on an iPhone or iPad adds it from Share, then Add to Home Screen. Once opened, a page that was visited before opens without a network.
- **Turning notifications on.** A member is offered them once, by [a card](#the-card-that-offers-them) after the welcome, and anyone can turn them on with one button on that page. The browser asks permission, and the device is kept in the consumer's Supabase project. On an iPhone or iPad this works only in the copy of the site added to the Home Screen (iOS and iPadOS 16.4 or later), so Safari itself shows the steps instead.
- **What is sent.** Each is a tick on that page ([all of them](#what-a-device-can-ask-for)):
  - **About you in the rooms**: mentions and calls to the chat, replies to you, and comments on your polls, each on its own. For a member, all three are on by default. The push says who and where, never what they wrote.
  - **Everything in a room**, picked room by room: "6 new messages in the chat", once an hour at most, and not if you have been on the site since. Off until chosen, and for members only.
  - **A digest** of what you missed, once a day or once a week, and only if you haven't been back. Weekly by default, and for members only.
  - **Announcements**: what the announcers post, for everyone. On by default.
  - **Bluesky, from the cluster**: replies, mentions and quotes of your posts, and new follows, by accounts in the cluster. Off until chosen.
- **Who sends them.** The consumer, the Node program on the droplet that already watches Jetstream (`consumer/`). It encrypts each push to the device and hands it to the browser's own push service: Google's for Chrome, Edge and most of Android, Mozilla's for Firefox, Apple's for Safari, Microsoft's for some Windows browsers.
- **Whose device it is.** The rooms and Bluesky are about one person, so a device gets them only once it is tied to that person's account. Their own server signs a short-lived proof, and the consumer checks it. Signing out lets the device go.

## Installing the site

`src/routes/manifest.webmanifest` serves the manifest (`src/lib/pwa/manifest.ts`): the name, the paper colour for the splash and title bar, the icons, and shortcuts to the chat, redth.at, the feed and the notifications. `src/app.html` links it, with the icon iOS uses and two `theme-color` tags (the default palette's paper, light and dark). Once the page is running, `src/lib/theme.svelte.ts` sets both tags to the paper of whatever palette and shade the page wears, so the bar matches.

On an iPhone, a page opened from the Home Screen is laid out to the very foot of the screen, under the home indicator and into the screen's round corners, where Safari would have its own bar. iOS tells a page how much of that to keep clear (`env(safe-area-inset-bottom)`) only when its viewport tag says `viewport-fit=cover`; without it the inset reads as nothing, and the dock stood 8px from the foot of the screen with its corners cut off. So a short script at the head of `src/app.html` adds those words when `navigator.standalone` is true, which is how Safari says a page was opened from the Home Screen. The dock then stands as far up as iOS asks (`--dock-bottom` in `src/app.css`, 34px on an iPhone without a home button), and the sheets, the cards over the foot of the page and the room each page leaves, all sized from `--dock-space`, go up with it. In Safari itself and on Android the tag is left as it is written, and nothing changes.

It asks only while the phone is held upright. On its side the parts to keep clear of are at the left and the right, and the pages do not allow for those, so the script takes the words out again and iOS goes back to fitting the page between them, as it did before. `src/lib/pwa/pwa.test.ts` runs the script with stand-ins for the browser.

The icons are drawn when the site is built (`src/routes/icons/[file]/+server.ts`, with resvg, as the share cards are) from `src/lib/assets/favicon.svg`, in its light colours only, since an icon can't follow the system's dark mode:

| Files under `/icons/`                  | Pixels   | For                                                                         |
| -------------------------------------- | -------- | --------------------------------------------------------------------------- |
| `icon-192.png`, `icon-512.png`         | 192, 512 | browsers that show the icon as it is                                        |
| `maskable-192.png`, `maskable-512.png` | 192, 512 | Android, which cuts its own shape: the mark sits inside the middle 80%      |
| `apple-touch-icon.png`                 | 180      | iOS, which rounds the corners itself and fills transparency with black      |
| `badge-96.png`                         | 96       | the small one-colour icon Android shows in the status bar, white on nothing |

The service worker (`src/service-worker/index.ts`) keeps a copy of the page shell and of every built file it has fetched, under a cache named for the build, and drops older builds' caches when a new one takes over. Pages are fetched from the network first, and checked with the server even where the browser would have used its own copy, as it does going back; a copy is kept of each page visited that has no query string, and used when the network can't be reached. If the browser can't keep a copy (its storage is full, say), pages and files still open from the network, and none of them waits for its copy to be made. It never keeps sign-in pages (`/oauth`), anything from another site, or anything but a GET.

### Suggesting it

On a phone or tablet the site suggests, once, that it go on the home screen: a small card over the foot of the window (`src/lib/install/InstallHint.svelte`), above the dock on a phone (beside the mark, when the dock is folded into it) and in the bottom left corner in a wider window. It doesn't block the page or take the focus. When it comes up is in `src/lib/install/timing.ts`:

- **Not on a first look.** From the third visit, once the site has been in view for 20 seconds of it, or on any visit once it has been in view for four minutes. A visit is the site coming into view after half an hour or more away.
- **Not in the way.** Not over a dialog (someone's welcome, say), on the sign-in pages, in an arcade game, or on Home on a phone, where Home's own sheet holds the foot of the screen. It waits for the next count, every five seconds, and one that is up steps aside on those pages and comes back on the next.
- **Not where it can't help.** Not in a copy opened from the home screen, not on a computer, and not in a browser inside another app that says so in its user agent (Instagram, Facebook, LinkedIn, Snapchat, TikTok, Line, an Android web view). The in-app browsers of Bluesky and X can't be told from Safari or Chrome, so the steps end with what to do when Add to Home Screen isn't there.
- **Put away.** "Not now" puts it away for a fortnight, and the second time for good. "Got it", once the steps are showing, puts it away for good, and so does installing.

Where Chrome, Edge or Samsung Internet offer to install the site (`beforeinstallprompt`, which Chrome fires only for a site whose service worker answers fetches, as this one's does), their own banner is held back and the card's button is Install, which makes the offer. Anywhere else the button shows the steps for the device and browser (`src/lib/install/HowTo.svelte`): Safari or Chrome on an iPhone or iPad, Chrome or Samsung Internet on Android, and a looser version for any other browser. The menu names are worded loosely on purpose ("Install app or Add to home screen"), since browsers rename them between versions. On an iPhone or iPad, once `PUBLIC_VAPID_KEY` is set, the card also says the Home Screen is how the site can send notifications. Someone signed in on an iPhone is told they may need to sign in again, since the Home Screen copy keeps its own storage.

The same steps stay on the Notifications page in Settings under "On your home screen", just below "On this device", whose iPhone text points to them rather than repeating them. That card shows on a phone or tablet, or wherever the browser offers to install the site.

What it remembers is one entry in the browser's localStorage, `simcluster:home-screen`: the number of visits, when the site was last in view, how many times the card was put away and until when, and whether it is done with. None of it leaves the browser. Removing that entry starts it over, which is also how to see the card again while working on it.

## Turning them on

`src/lib/push/PushSettings.svelte` is the "On this device" card on the Notifications page in Settings; `src/lib/push/push.svelte.ts` does the work. What it shows depends on the device (`src/lib/push/device.ts`):

- **iPhone or iPad, in Safari.** That the site has to be on the Home Screen first, pointing to the steps in "On your home screen" just above, and that each Home Screen copy is its own. An iPad asking for desktop sites says it is a Mac, so a Mac that has touch points counts as an iPad.
- **A browser with no push at all.** Says so.
- **Notifications blocked for the site.** Where to allow them again. The site can't ask a second time; only the browser's settings can undo a block.
- **Off.** One button. For a member it turns on what is about them (mentions, replies and poll comments), announcements and a weekly digest; for anyone else, announcements.
- **On.** A tick for each kind ([below](#what-a-device-can-ask-for)), how the device is tied, and a button to turn them off here.

Turning on asks the browser's permission, subscribes the browser's push service against the site's public VAPID key, and calls `push_register` with the subscription. For the rooms or Bluesky it then ties the device (below). A sign-in from before 23 December 2026 is sent to the person's own server first, to allow the push permission, and back to the Notifications page, where it finishes by itself. It finishes once the device has been looked at and the sign-in picked up, whichever is later, and only for the person who chose. If they said no at their server, they are not sent there again until they press for it.

Every visit, the page reads the browser's subscription and the server's record of it, and puts right what has drifted: a subscription made against an older key is made again, keeping its kinds, and one the server has dropped is kept again for announcements.

A device is named by its subscription's endpoint, the address its push service gave it. Every call after the first carries the subscription's secret too (`auth`, which only the browser and the consumer know), so knowing where a device gets its pushes isn't enough to change or read back its choices. When a browser replaces a subscription by itself, the service worker hands the new one in with the old one's secret (`push_move`), keeping its kinds and its account.

### What a device can ask for

The same choices are offered for messages on Bluesky, apart from the last, and drawn by the same component (`src/lib/push/KindPicker.svelte`). How often differs: a device is told of what is about someone as it happens, and of everything in a room once an hour at most, while messages about either come three times a day at most ([messages.md](messages.md#what-someone-sees)).

| Kind            | What it is                                                                | To begin with |
| --------------- | ------------------------------------------------------------------------- | ------------- |
| `mentions`      | mentions, and calls to the chat                                           | on            |
| `replies`       | replies to your line, or to your answer or your reply in Icebreakers      | on            |
| `comments`      | comments on your polls                                                    | on            |
| `reports`       | [something was reported](#reports), for the group's admins and moderators | off           |
| `announcements` | what the announcers post                                                  | on            |
| `room:<room>`   | [everything in that room](#everything-in-a-room)                          | off           |
| `digest:weekly` | [a digest](#a-digest) on Fridays, for someone who hasn't been back        | on            |
| `digest:daily`  | the same each day, in place of the weekly one                             | off           |
| `bluesky`       | replies, mentions, quotes and follows on Bluesky, from the cluster        | off           |

The rooms are the chat, the polls, Icebreakers, the Whiteboard, the Arcade, Grain and Rainshare. Only a member is offered those, the first three and a digest. Replies and comments weren't on to begin with for a day, from 23 to 24 December 2026. That was a mistake, so `011_dm_pace.sql` gives them to whoever has exactly what was ticked for them then (mentions, announcements and the weekly digest, with or without reports), by message or on a device. It can't tell someone who left those ticks alone from someone who chose just those. Anyone with any other choice keeps it. Until 23 December 2026 there was no digest, and whoever had turned notifications on by then keeps what they had.

`reports` came in on 24 December 2026, with `008_reports.sql`. It is offered only to someone the group's host says may read them, and nobody has it without ticking it, on the card or under Settings.

There is one more, `rooms`, which means the first three together. A report isn't about the person told of it, so `rooms` doesn't take it in. It is from before each could be chosen on its own (23 December 2026). It is still what is kept for someone who has all three, so a device from before then and a tab left open are as they were (`gathered` and `spread` in `src/lib/push/config.ts`). The database holds the list as `notice_kinds()`, the consumer has its own copy, and a test checks that the site's and the consumer's agree.

### The card that offers them

A member is asked once, by a card in the middle of the window (`src/lib/push/Offer.svelte`): "Turn on notifications?", or "New: notifications" for someone who joined before 24 December 2026, with three ticks filled in ("Mentions, replies and poll comments", announcements and a weekly digest), and for an admin or moderator a tick for reports from members that starts empty, "Turn on" and "No thanks". Where both can be had there is a tick for each of "Bluesky DM" and "This device". The DM is ticked to begin with, since it reaches them wherever they have Bluesky, and someone who ticks both gets everything twice, once each way. Nothing is sent until they press "Turn on": a browser asks its own permission for this device, and Bluesky lets @simcluster.net message only people who follow it. For someone who doesn't, the card then says so and links to the account, and it looks again when they come back to the tab.

- **When.** For someone who has just joined, after the welcome and before the tour. For everyone else, the next time they are here with none on, once nothing else is open and they aren't typing. Not while signing in, in a game, or on the Notifications page itself.
- **Once.** Any answer is kept as `notices` beside how far they have got with the tour ([atproto.md](atproto.md#the-tour)), so no other device of theirs asks. With both ticked it is answered once both are on, or once the messages are and the browser has said no. Having some on already counts as an answer, and so does having replied STOP. Being sent to their server to allow it doesn't, until they are back and it is done. One trip does for both ways: what they chose is kept in the tab for each.
- **When there is nothing to offer** (a browser that takes no notifications, while no messages are being sent), it doesn't come up, and they are asked later.
- **What it asks of the server.** For a member who hasn't answered, each visit asks how their messages stand, with a proof, as the Notifications page does. Their own server is asked when they joined, for the heading. When it can't say, the heading is the plain question.

### The permission

The proofs need one more permission, `PUSH_SCOPES` in `src/lib/atproto/config.ts`:

```
rpc:net.simcluster.push.register?aud=did:web:simcluster.net%23simcluster_push
rpc:net.simcluster.push.relay?aud=did:web:simcluster.net%23simcluster_push
```

That lets the site ask the person's server for a token naming that audience and one of those two methods, and nothing else. Neither method exists anywhere: the names only scope the tokens, and the consumer accepts a token only for its own audience and the method it expects. Every sign-in has asked for both since 23 December 2026, and none needs them: they are in `SIGN_IN_SCOPES`, not in `SCOPES`, the list a sign-in is checked against, so nobody already signed in was sent back. Until then they were asked for only by the buttons under Settings, and that is the likeliest reason nobody had been told of anything in the rooms. Between 21 December, when the consumer started, and 23 December the database's logs show no browser asking it to pass a single line on, while the consumer looked for some every three seconds. A relay needs the writer's permission, and only someone who had been through Settings had given it. The logs can't say how many lines there were to pass on, so this isn't certain.

A sign-in from before then can still allow them, in three places: by turning on the rooms for a device, with "Turn on" at the foot of the "On this device" card, and under the box in the chat or a poll, once that person has written something about someone who wasn't told (`src/lib/push/AskToTell.svelte`). That last one asks "Notify people when you mention them?", with "Turn on" and "No thanks". It leaves the page to do it, so it doesn't show while there is something half written in the box, and "No thanks" puts it away for good in that browser. Whoever wasn't told is kept in the tab meanwhile (`simcluster:push-untold` in `sessionStorage`: DIDs and paths, no words), and is told once the person is back, if that is within ten minutes.

### Tying a device to an account

1. The browser asks the person's server for service auth (`com.atproto.server.getServiceAuth`), with the audience above, `lxm` set to `net.simcluster.push.register`, and ten minutes to run.
2. It hands the token in with `push_register`, which keeps it beside the subscription as waiting.
3. Every five seconds the consumer checks waiting proofs (`consumer/lib/push/proof.ts`): the token's issuer is a DID, its audience and method are these, it hasn't run out (a minute's leeway for servers' clocks), and it is signed by the `#atproto` key in the issuer's DID document. When the document can't be asked for just then (its server doesn't answer, or the directory is busy), the proof is left waiting and tried again 15 seconds later, and refused if it still can't be asked for, while the page is still looking. Both of atproto's curves are checked with `node:crypto` (P-256 and secp256k1).
4. `push_checked` ties the device to the DID, or keeps the reason it was refused, which the Notifications page shows.

The page waits up to 30 seconds for that, asking every two. Signing out calls `push_register` with `untie`, which lets the device go and keeps only announcements, so someone using the browser after them isn't sent what is theirs. If the database can't be reached just then, the browser keeps a note of whose device it was (`simcluster:push-owed` in `localStorage`) and lets it go the next time the site is opened there. The note goes once that is done, or when someone ties the device again. Someone who signs out while the device is still being tied to them doesn't leave it tied: the proof isn't sent, or if it was already on its way, the device is let go again. A sign-in that has run out leaves the device tied, so that signing in again carries on, and it is let go when someone else signs in here.

## The rooms

The rooms are members-only: the group's host lets only members read the space (docs/atproto.md, "The rooms"), and the consumer is not a member. So the consumer can't see a mention. The browser of the member who wrote it can.

When a member's server keeps a chat line, a poll comment or a reply in Icebreakers, the rooms tell `push.svelte.ts`, which works out who it is about (`src/lib/push/relay.ts`) with the same tests the bell uses (`mentions` in `src/lib/notifications/group.ts`, `calls` in `src/lib/talk/summons.ts`):

| Write                  | Who is told                                                                                                        | Why                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| a chat line            | each member it calls with `@@handle`, then each it mentions with `@handle`, then the author of the line it answers | call, mention, reply         |
| a poll comment         | each it mentions, then the poll's author                                                                           | mention, comment             |
| a reply in Icebreakers | each it mentions, then the author of the reply it answers, then the author of the answer                           | mention, reply, answer-reply |
| a report               | each admin and moderator of the group ([Reports](#reports))                                                        | report                       |

The forum has closed ([atproto.md](atproto.md#the-forum-which-has-closed)), so nothing is sent for its threads and replies. The consumer still takes them, and so passes on one from a tab left open since before then.

Each person is told once a write, for the first reason that fits, and the writer is never told. A handle counts only if it belongs to someone on the group's member list now, as with marking a mention in the rooms. At most 20 people a write.

The browser sends those items to `push_relay` with a proof from the writer's server (`lxm` `net.simcluster.push.relay`), which it keeps and uses again while it has more than a minute left, so a busy chat doesn't ask the server for one each line. Each item is the write's id, the DID to tell, why, which room, and the path on the site to open. No words. It is sent with `keepalive`, so closing the tab straight after a line doesn't stop it, and one that fails because of the network, or a server in trouble, is tried twice more, after 2 and 15 seconds. The consumer claims each write and person once, so one that got through after all isn't sent twice. A member whose sign-in doesn't have the permission sends nothing, and their lines still reach the bell as before.

Every three seconds the consumer takes what is waiting (`push_relays_take`, which deletes as it takes), checks each proof the way it checks a device's, and asks `push_relay_claim` which items to send. That leaves out:

- a write that isn't the prover's (its id names another repo)
- the writer themselves
- anyone with no device that is tied to them and wants that kind, and no messages on that want it
- anyone who blocks the writer, or whom the writer blocks, as far as the cluster's graph knows (`graph_records` keeps blocks between tracked accounts only)
- anything already passed on for that write and person
- more than 10 a person from one writer in an hour, or 120 from one writer in all
- a relay more than ten minutes old, as after the consumer was down

A relay whose writer's key can't be asked for just then is held in the consumer's memory and tried again every 15 seconds until it is ten minutes old or its proof runs out.

The push reads "@ada.example.com mentioned you in the chat", "called you to the chat", "replied to you in the chat", "commented on your poll", "mentioned you in a poll", or "replied to your answer". Pressing it opens the place: the line in the channel it was said in, or the poll. Like the bell, it says "the chat" whichever room's channel the line is in, and the link opens that channel. In the chat, a new push replaces the one before rather than piling up, and is heard again: browsers swap one for another in silence unless told otherwise (`renotify`), which until 23 December 2026 they weren't.

The handle is the writer's own: the one the consumer already has for a cluster account, or else the one their DID document claims, taken only if the handle names the DID back by DNS (`_atproto.<handle>`) or HTTPS (`/.well-known/atproto-did`), checked by the consumer itself (`consumer/lib/push/handles.ts`). It doesn't ask Bluesky's AppView, which would tell Bluesky who is writing in a members-only group. If neither works, or the answer takes more than three seconds, the push says "Someone in the group". A handle that arrives later than that is there for the next push.

### Reports

When a member reports something ([atproto.md](atproto.md#reporting)), the group's admins and moderators can be told that there is a report. The report itself goes to the group's host, which the consumer can't read, so this goes the way a mention does: once the host has taken the report, the browser of whoever made it relays one item for each admin and moderator on the member list (`reportItems` in `src/lib/push/relay.ts`).

- **What it says.** "Something was reported in the chat", or on Grain, on redth.at and so on, and it opens the back room. A Bluesky DM says the same with a link to the back room, and counts them when there are several. Neither says what was reported, whose it was, who reported it or why. That is in the back room, for someone signed in as the group.
- **Who is told.** Those with an admin or moderator role who have ticked `reports`. It is off until they do, whatever else they have on. Whoever reported it isn't told, and nor is whoever the report is about. So if the only moderator is the one reported, nobody is told, and the report waits in the back room.
- **How soon.** A device within seconds. A DM goes ten minutes after the first, with any others by then, and isn't one of the three a day ([messages.md](messages.md#what-someone-sees)). A moderator who is on the site meanwhile still gets it, though what was waiting about themselves is dropped. It is in no digest.
- **Blocks don't stop it.** A moderator who blocks whoever reported something, or is blocked by them, is told all the same, since it names neither of them.
- **When the reporter's sign-in has no permission to relay**, the report still goes to the host. The form says that the moderators will see it when they next look, and offers "Notify them now", which goes to the person's server to allow it and tells them on the way back, if that is within ten minutes. Everyone who signed in since 23 December 2026 has it already.

The list of notifications has a line of its own, "2 things have been reported", for a moderator who is signed in as the group (`src/lib/moderation/waiting.svelte.ts`). It comes from the queue itself, read every five minutes, or every fifteen while the tab is out of view, so it has reports from anywhere and goes once they are resolved. It adds nothing to the bell's count and an open tab doesn't tell of it, so what alerts a moderator is only what they ticked.

What it can't do:

- **It misses reports made anywhere else**, in Canopy's console or another app, and those from a sign-in without the permission. The line in the list doesn't.
- **Anyone with an atproto account could send a false one**, as they could a false mention ([below](#what-this-way-cant-do-and-what-it-gives-away)): "Something was reported", with nothing in the back room. At most ten an hour from one account.
- **What the server sees.** Supabase and the consumer see who relayed it, which is whoever reported something, whom it was for and in which room, until it is taken, seconds later. What stops it being sent twice stays two days in `push_sent`: whoever relayed it, whom it was for and an id. That is the same as for a mention, and nothing in it says that it was a report.

### Everything in a room

Someone can ask to be told whenever there is something new in a room, whoever wrote it and whoever it was for. It would be too much one by one, so it is gathered up.

- **What counts.** A line in the chat, in any channel. A new poll or a comment on one. An answer or a reply in Icebreakers. A drawing or a new note on the Whiteboard. A score in the Arcade. A new album on Grain, and a new ask on Rainshare. Votes, reactions, edits and photos added to an album don't, and nor does the day's new icebreaker question, which nobody writes.
- **How it is passed on.** The writer's browser adds one item to the relay, `{ why: 'news', room, what }`, or sends it alone when the write is about nobody. `what` is what sort of thing it was: a poll or a comment on one, say (`NEWS_THINGS` in `src/lib/push/config.ts`), and for a line in the chat the channel it is in (`newsOf` in `src/lib/push/relay.ts`; `AskForm.svelte` and `AlbumForm.svelte` for the two rooms with spaces of their own).
- **What is kept.** For each person who asked, a row of `room_news` holds which rooms have something new, how many of each thing, and since when. Not who wrote it, or what.
- **When it is sent.** To a device, a quarter of an hour after the first new thing, so that a conversation is one push, and an hour at least after the last. For one room it reads "6 new messages in the chat and 2 in the Polls chat", or "1 new poll and 3 new comments on polls", and opens the room. For several its title is "New in the chat and the polls", with what is new in each under it, and it opens Home. A DM has a line and a link for each room instead, and goes [at its own pace](messages.md#what-someone-sees). The consumer writes a room's address from its id, so news of the Whiteboard opens `/whiteboard`, where it was until 24 December 2026, and that page goes on to `/create/whiteboard`. The room is Create now, under the same id, and its news is still what is new on the Whiteboard: a tape put on the shelf there tells nobody (`docs/create.md`, "Not yet"). New lines in its chat are counted as in the Create chat. Not tried on a phone. On a device a new one takes the place of the last. What nobody could be told of within six hours is let go, or within three days by DM.
- **Who isn't told.** The writer, anyone blocked either way as far as the graph knows, and anyone the same write already told by name.
- **When someone has seen it.** It is dropped when that person writes something in the rooms, or when their browser says they are here (`{ why: 'here' }`). `src/lib/push/here.svelte.ts` says so as they come to the site, as they leave the tab, and every nine minutes in between, and only for someone who asked for everything in a room, has [a digest](#a-digest), or has Bluesky messages about themselves, which are [dropped the same way](messages.md#what-someone-sees). It may be a phone that is told and a laptop they read on, so whether they asked is kept in their settings, as `roomMessages` and `roomPushes` ([atproto.md](atproto.md#where-they-are-kept)), and any browser they are signed in with says it. It is said even by someone who hides where they are, since it goes to the consumer and to nobody else, but it is one more thing the server hears: that this person had the site open just then. If the last device that asked is lost rather than turned off, `roomPushes` stays, and their browsers go on saying it.

The numbers came in on 24 December 2026, with `010_news_counts.sql`. Until then it said only that there was something new, and it still does for what a page left open since before then passes on, which names only the room. Drawings and scores have no number ("New scores in the arcade"): every few strokes are a drawing and every go is a score, so a number would make those rooms look busier than they were, as on Home.

It can't know everything, so a number can be less than there is:

- Only writers whose sign-in has [the permission](#the-permission) are passed on, so it misses what others write.
- An ask made on Rainshare's own site, or an album made on Grain, isn't passed on.
- Anyone with an atproto account could say there is something new in a room when there isn't, or more than there is. It would cost whoever asked one false push an hour at most.

### A digest

What someone missed, once a day or once a week. It is for a member who hasn't been back, and it is not sent to one who has. Someone who stays away gets another while there is something to say, about what is new since the last.

- **What is in it.** What is new in the rooms, counted as [above](#everything-in-a-room), and how many mentions, replies and comments they had of the kinds they aren't told of as they happen. "2 replies to you. 40 new messages in the chat. 1 new album on Grain." Rooms they are told of anyway are left out, and announcements too, which have their own tick. When there is nothing, nothing is sent.
- **When.** At 16:00 UTC, which is the day in Europe and the Americas both: each day, or on Fridays (`digest_time` in `007_notice_kinds.sql`). The first of what is in it has to be half a day old by then for a daily one, and a day for a weekly, so someone who was here that morning isn't sent one. If the consumer is down for the three hours after that, it waits for the next.
- **What is kept.** A row of `room_news` for each person and way, with the rooms, those counts, and since when. It goes when it is sent, when the person has been on the site or written something, or after 35 days.
- **Whether they have been here** is heard as for everything in a room, so someone with a digest has their browser say so too (`anyWaits` in `src/lib/push/config.ts`). Since a digest is on to begin with, that is most people who turn notifications on.

It misses what everything in a room misses, for the same reasons.

### What this way can't do, and what it gives away

- **It covers writes made on this site.** Another app writing to the rooms space would tell nobody. Today the site is the only app that writes these records.
- **It needs the writer's permission, not just the reader's.** Everyone who has signed in since 23 December 2026 was asked for it. Until someone signed in from before then signs in again, or allows it ([above](#the-permission)), they can be told about mentions but tell nobody: their mentions reach only the bell. The same goes for anyone whose server lets them turn it down.
- **It doesn't cover redth.at.** Comments there are in neither the bell nor a push.
- **Anyone can ask about a room.** The consumer can't tell who is a member, so someone outside the group who went round the page could ask for everything in the chat, and learn that there is something new in it, and how much. Not who from, or what. That is also why it names nobody: a name there would tell anyone who asked who is in the group.
- **The consumer can't check membership.** The group's member list is members-only too. Anyone with an atproto account could get the permission and send a relay naming a member. What limits that: the member has to have turned the rooms on, the push names the sender by a handle that is really theirs, blocks count where the graph knows them, and the hourly limits above. It would be a nuisance, not a leak: a relay carries no words, so there is nothing in it to read.
- **What the server sees.** Supabase and the consumer see who told whom, why, in which room and when, and the ids of the line or poll (they are in the path). Not the words. That is so for every write in the rooms listed [above](#everything-in-a-room), not only those about someone: who wrote, in which room, and when, for as long as the relay waits. What is kept of it is only which rooms are new to whom, how much is new there, and for a digest how many replies and the like they had. A relay is deleted within seconds of being taken; the claim that stops it being sent twice (`relay:<write id>:<DID>` in `push_sent`) is kept two days. The push services see that a device was sent something, when, and how big, and nothing of what it says, which is encrypted to the device.

The other way to do this would be an account of the group's own, a member, that the consumer signs in as to read the rooms and work out everyone's notifications itself. That covers every app and needs nothing from writers, but the consumer would hold a copy of everything said in the rooms, and the group's admins would have to let that account in. Reading a space also means pulling and checking repos, which needs `@atproto/lex-space`, and the consumer uses nothing from npm. That was not built.

## Bluesky and announcements

**Bluesky**: every 15 seconds, `push_events` finds replies, quotes, mentions and follows by tracked accounts in the last 15 minutes, of anyone whose device wants them, from the `events` table the consumer already fills from Jetstream. Only what came in live counts: a backfill, the daily read, or anything Jetstream replayed from longer ago is history. Each is claimed as it is returned, so nobody is told twice. The words of a post come from Bluesky's AppView, since posts are public. Likes and reposts are not sent.

**Announcements**: every minute the consumer reads each announcer's latest 20 from their own server, as the site does, and sends any posted in the last six hours and not sent before to every device that wants them, with the words. Its title is the site's name, simcluster.net.

## Sending

`consumer/lib/push/webpush.ts`, with `node:crypto` only:

- Each push is encrypted to the device as RFC 8291 says (`aes128gcm`, one record), and the consumer identifies itself to the push service with a VAPID token (RFC 8292), signed with the site's private key and good for 12 hours.
- Only the push services above are sent to. The same list is checked in the browser (`src/lib/push/config.ts`), in the database (`push_endpoint_ok`) and before each send, so a subscription can't make the consumer call an address of someone's choosing. Redirects are refused.
- A push service that answers 404 or 410 has the subscription dropped at once. No answer, a 429 or a 5xx is tried once more after two seconds. A failure after that counts, and 20 in a row drop the subscription.
- Pushes last a day at the push service if the device is off. Announcements and what is about someone in the rooms are sent as urgent, and everything in a room isn't.

The message is JSON: a title, words where there are any, the path to open, a tag, and a time. The service worker shows it with the site's icon and badge, and opens the path when it is pressed, in a window the site already has open if there is one. A path that isn't on the site opens the Notifications page instead. The site, its service worker and the consumer hold a path to the same rule (`sitePath` in `src/lib/push/config.ts`, with a copy in `consumer/lib/push/messages.ts`): it starts with a slash, has no space in it, and has no doubled slash and no backslash before the ? or the #. Where the browser has app badges (`navigator.setAppBadge`), the app's icon shows the bell's count while the site is open, and a dot when a push arrives while it is closed.

### Apple's devices

A push to Apple's push service is written in another form (`declared` in `consumer/lib/push/messages.ts`), the declarative one in the Push API's draft:

```json
{
	"web_push": 8030,
	"notification": {
		"title": "@ada.example.com mentioned you in the chat",
		"navigate": "https://simcluster.net/chat#line-…",
		"tag": "rooms:chat"
	}
}
```

iOS and iPadOS 18.4 and later, and Safari 18.5 on a Mac, show it by themselves, without starting the site's service worker. Before that they hand it to the service worker as any push, and it reads this form too. Every other push service gets the form above.

- **Why.** The other way, the system starts the service worker in the background and waits for it to show something. If the worker is slow or fails, nothing shows, and Safari takes a subscription away from a site whose pushes keep showing nothing. This way neither can happen. It doesn't make Apple's push service itself any quicker.
- **What it gives up.** Pressing one always loads the page it names, even in a copy of the site that is already open, so music playing there stops. A new mention in the chat may sit beside the last rather than take its place, since as far as WebKit's source shows the tag isn't used for these. The dot on the app's icon doesn't come with it: the form can carry a count, but the consumer doesn't know what the bell's is. And open tabs aren't told of it, so notices from a tab leave these kinds out ([notifications.md](notifications.md#from-an-open-tab)).
- **Where this comes from.** The W3C's draft of 21 November 2026 and WebKit's source, both read on 23 December 2026. It has not been seen on a device. If it does worse than what it replaced, having `#send` in `consumer/lib/push/clock.ts` send every device `message` puts it back.

## Setting it up

In this order, since the site turning notifications on before the database has the tables only gives people an error.

1. **Make the keys.** Anywhere with Node 22.18 or newer, `node consumer/main.ts vapid` prints a new pair, as lines for `consumer/.env` and for the site's build. Keep the private half to the droplet. A new pair later stops every device getting pushes until each opens the site again, which makes a new subscription by itself.
2. **The database.** Run `consumer/sql/004_push.sql` in the Supabase SQL editor. It only adds tables and functions. `007_notice_kinds.sql` adds [the finer choices](#what-a-device-can-ask-for). It goes in after `006_dm.sql`, whether or not messages on Bluesky are wanted, and before a site that offers them: without it the ticks for them don't keep, and that site's relays are refused, mentions included. A site and a consumer from before it work with it in. `008_reports.sql` adds [reports](#reports), after 007 and before a site that offers them: without it the tick for them doesn't keep, and nobody is told of a report. Everything else goes on as before, and a site and a consumer from before it work with it in.
3. **The consumer.** On the droplet, add `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` to `/opt/simcluster/consumer/.env`. `VAPID_SUBJECT` is optional (a `mailto:` or `https:` address push services can reach the sender at; by default the repository's address), and so is `ANNOUNCERS`, which must name the same DIDs as `ANNOUNCERS` in `src/lib/atproto/config.ts`. Then, once this is on `main`, open Actions, then Consumer, then Run workflow, and give `004_push.sql` under `migration`. That notes it as applied and deploys (consumer/README.md, "Deploying").
4. **The site.** Add `PUBLIC_VAPID_KEY`, the public half, to the Vercel project's environment variables, and build again. Without it the Notifications page says notifications aren't set up yet.

Without the keys the consumer says so once and sends nothing. Without 004 it says so once and asks again hourly.

## What was and wasn't tried

Seen working, from the consumer's database and logs on 23 December 2026:

- **A real account and a real device, on Apple's push service.** A device was tied to an account on 22 December, so that person's server granted the permission and signed a proof for `did:web:simcluster.net`, which serves no DID document, and the consumer took it. An announcement posted that day was sent 38 seconds later, and Apple's push service accepted it. Whether the phone showed it can't be told from there.

Not tried at all:

- **The other push services.** Nothing has been sent to Google's, Mozilla's or Microsoft's. The encryption gives RFC 8291's worked example byte for byte, a push encrypted by the consumer decrypts with the receiving side's keys, and the VAPID token verifies with the public key, all in unit tests. That is the part most likely to be wrong in a way only a real push service shows.
- **A real phone.** In particular, iOS: whether the form Apple's devices are sent since 23 December 2026 shows, and what pressing one does with the site open and closed (there are reports of WebKit opening the wrong page from the Home Screen copy), whether the Home Screen copy offers the permission as expected, whether `setAppBadge` shows, and whether the maskable icon looks right on Android launchers.
- **Other people's servers.** Whether every server grants the `rpc:` permission for this audience, whether it mints service auth for an audience whose DID document doesn't exist, how its screen words the two permissions at sign-in, and what its refusal looks like. The consumer never resolves the audience, but a server might. If one refuses, the fix may be a DID document at `https://simcluster.net/.well-known/did.json` naming a `#simcluster_push` service. That is unconfirmed.
- **The member view of the Notifications page, with notifications on.** It needs a member's sign-in, which wasn't possible where this was built. On 22 December 2026 the page was looked at in Chromium with a member stood in for from the browser, but with no VAPID key, so all it showed was that notifications aren't set up yet, and the line that asks to let mentions be passed on.
- **The suggestion on a real phone.** Whether the steps match the menus on today's iPhones and Android phones (the wording comes from current guides, and Safari's Share button moved into the ··· menu in iOS 26), whether Chrome makes its install offer for this site on a real phone, and whether signing in works from the Home Screen copy on an iPhone. Signing in goes to the person's own server and comes back to `/oauth/callback`, which is inside the app's scope; since iOS 12.2 that is meant to come back into the Home Screen copy, but it hasn't been tried here.
- **The relays end to end.** Each part is tested on its own; a real line in the real chat has not reached a real phone. Between 21 and 23 December no browser sent one ([The permission](#the-permission)).
- **The dock on a real iPhone.** The dock standing clear of the home indicator in the Home Screen copy was added on 22 December 2026 from a screenshot of an iPhone that showed it too low, and has not been looked at on one since. What iOS does with `viewport-fit=cover` was read from WebKit's source and MDN, not seen. Two things to look for: that the dock is clear of the home indicator held upright, and that the top of the page is where it was. If iOS lays that copy out under the status bar once it asks for the whole screen, the pages keep clear of it with `--inset-top`, but Home's floor would run under the clock.

Tried:

- Unit tests: `consumer/lib/push/push.test.ts` (encryption, VAPID, sending, the endpoint list agreeing across the site, the database and the sender, proofs on both curves and the ways they are refused, relays' proofs checked at the same time, proofs and handles whose servers are slow or can't be asked, handles checked both ways, what each push says, the form for Apple's devices, trying again, the clock with a stand-in store, and that the consumer imports nothing from outside `consumer/`), `consumer/lib/net.test.ts` (which addresses a DID document is read from, how long a server is waited for, how long an answer can be, redirects, DNS that says nothing, and lists that don't end or aren't there), `src/lib/push/relay.test.ts` (who each kind of write tells, and that a chat line, a reply to a line included, tells exactly the people the bell tells, with the same link), `src/lib/push/push.test.ts` (turning on as a member and as anyone else, being sent to allow the permission and coming back to finish with just the kinds chosen, coming back before the sign-in is picked up, after saying no and as someone else, a browser that won't say whether it is subscribed, signing out before the device has been looked at, with the database out of reach, while the proof is being signed or sent and while it is being checked, one relay proof used for several lines, a relay tried again or let go, and whoever wasn't told kept until the permission is there), `src/service-worker/index.test.ts` (keeping copies, and what a push shows and opens), `src/lib/push/device.test.ts`, `src/lib/push/registry.test.ts`, `src/lib/pwa/pwa.test.ts` (each icon drawn and its pixels checked where platforms are particular, and the manifest), and `src/lib/atproto/scope.test.ts`.
- The SQL, on a local Postgres 16 (`consumer/sql/test_push.sql`): what the public key can and can't do, proofs, untying, Bluesky events, claims, results, moving, forgetting, and relays (their shape, taking them once, who is left out, blocks, and the hourly limit).
- The suggestion, in Chromium against the built site, with phone, tablet and computer profiles and the clock run forward: not on a first visit at 30 seconds but at four minutes, on a third visit at 20 seconds, "Not now" resting it 14 days, "Got it" ending it, the focus moving to the steps, Install making a stand-in for Chrome's offer and the card going once it was accepted, the dark palette's paper on the bar, the card beside the mark with the dock folded into it on either side, and none of it on a computer, in an arcade game or on Home on a phone. Not tried with the chat open over a room or with the tour out, which need a member's sign-in. Unit tests: `src/lib/install/install.test.ts` (which phone and browser from real user agents, and every rule of when).
- The dock in the Home Screen copy, on 22 December 2026, in Chromium at an iPhone's size with `navigator.standalone` stood in for and the safe area's insets set over the DevTools protocol only when the viewport tag asked for the whole screen, as iOS does: 34px at the foot held upright, the dock 34px up on Home, the Feed, the Map, Settings and About, with the list of places open above it on Home; Home and Settings in dark as well as light; the tag back as written on its side, and asking again upright; nothing changed without `navigator.standalone`; the mark alone 34px up with the dock folded into it; and Home with a 59px inset at the top as well. Not looked at signed in.
- In Chromium, against the built site: the service worker registering and controlling the page, a visited page opening offline, the manifest and icons served, the Settings section signed out (off, then on with a stand-in subscription, since headless Chromium has no push service), the iPhone steps with an iPhone's user agent, and the service worker's push handler given three messages over the DevTools protocol (a normal one, one that isn't JSON, and one whose link leads off the site).
- Coming back from allowing the permission, and signing out with the database out of reach, on 22 December 2026, in Chromium in a wide window and at a phone's width, with the sign-in, the service worker and the database stood in for. Signing out while the person's server is still signing the proof, and a sign-in that had run out when the page opened, followed by the same person or someone else signing in, were tried the same way that day, in a wide window only.
- The offer under the chat's box, on 23 December 2026, in Chromium in a wide window in light and at a phone's width in dark, with the member and the rooms stood in for. "Turn on" was not followed to a real server.
- The finer choices, on 23 December 2026. Unit tests: that the three about you are kept as one, which device gets which kind, which room each write is new in, an answer's reply telling the people the bell tells, and when a browser says someone is here (`src/lib/push/here.test.ts`). The SQL, on a local Postgres 16 (`consumer/sql/test_notice_kinds.sql`), with 004's checks and 006's again on top of 007. The whole way round on a real Postgres and PostgREST, with the proofs, the push service and Bluesky stood in for: a kind not asked for left out, rooms gathered for a quarter of an hour, dropped once the person was here, and not sent twice in an hour. The ticks on both cards, in Chromium in a wide window in light and at a phone's width in dark, with the member, the device and the database stood in for. Not tried: a real write in the real rooms, or a real device or message.
- Reports, the same day. Unit tests: who is told and in which room, that neither the reported nor the reporter is, what each says, that `rooms` doesn't take them in, and the bell's line. The SQL, on a local Postgres 16 (`consumer/sql/test_reports.sql`), with the checks for 004, 006 and 007 again on top of 008. In Chromium, in a wide window in light and at a phone's width in dark, with the member, the group's host and the database stood in for: what the browser relays after a report, "Notify them now", the tick in Settings for an admin and not for a member, the card, and the line in the list. The card was tried again on 24 December 2026, once reports started unticked. No report has been announced to anyone for real, by push or by DM.
- A digest, the same day and in the same ways. The SQL checks have when each is due (to the minute, on dates in December 2026), what counts and what doesn't, that it is sent once, and that it goes once someone has been here. The whole way round on the local Postgres had a daily one go by message and a weekly one to a device, with the hours stood in for. None has been sent to anyone.
- How much is new in a room, on 24 December 2026. Unit tests: what each write says is new, that the site, the consumer and the database have the same list, and the words for each. The SQL, on a local Postgres 16 (`consumer/sql/test_news_counts.sql`), with the checks for push, messages, the finer choices, reports and 009 again on top of 010, and what it handed over put into words by the consumer's own code. Not tried from a browser to a real phone.
- The card that offers them, the same day as the finer choices. Unit tests: `src/lib/push/offer.test.ts` (what it can offer from where, who isn't asked, each answer, both ways at once with one of them failing or refused, and coming back from the person's server). In Chromium in a wide window in light and at a phone's width in dark, with the member and the database stood in for: it coming up by itself, turning on by message, turning on both at once with the device's own part stood in for too, having to follow the account first, "No thanks", not being asked again, each of its headings, and its place between the welcome and the tour. Not tried: "This device" with a browser's own permission, a trip to a real server, or following the account for real.

## Files

```
consumer/sql/004_push.sql            tables and functions
consumer/sql/007_notice_kinds.sql    the finer kinds, rooms with something new, and digests
consumer/sql/008_reports.sql         reports from members, for admins and moderators
consumer/sql/010_news_counts.sql     how much is new in a room
consumer/sql/014_pairwise_room.sql   the Pairwise room's chat, among what is counted
consumer/sql/test_push.sql           checks for 004, on a local Postgres
consumer/sql/test_notice_kinds.sql   checks for 007
consumer/sql/test_reports.sql        checks for 008
consumer/lib/push/
  names.ts        what the consumer agrees with the site on (its own copy; tests check they match)
  webpush.ts      encrypting and sending one push; VAPID
  proof.ts        checking service auth
  handles.ts      a writer's handle, checked both ways
  messages.ts     what each push says
  clock.ts        proofs, Bluesky, announcements and relays, on the consumer's clock
src/lib/push/
  config.ts       kinds, method names, the push services, the message
  device.ts       whether this device can get them
  registry.ts     the browser's calls to the database
  relay.ts        who a write in the rooms or a report tells, and which room it is new in
  push.svelte.ts  turning on and off, tying, relaying
  here.svelte.ts  saying that someone who asked about a room, or has a digest, is on the site
  offer.ts        what the card that offers them can offer, and to whom it doesn't
  offer.svelte.ts whether it is time for that card, and doing what it is told
  Offer.svelte    the card
  KindPicker.svelte     a tick for each kind and how often a digest, here and for messages on Bluesky
  AskToTell.svelte      the offer under a line about someone who wasn't told
  PushSettings.svelte   the Settings section
src/lib/pwa/      the manifest and icons
src/lib/install/
  device.ts       which phone or tablet and browser, and whether the site was opened from the home screen
  timing.ts       when the suggestion comes up, and when it stays away
  install.svelte.ts   counting visits, the browser's own offer, and what was said to the suggestion
  HowTo.svelte    the steps
  InstallHint.svelte  the suggestion
src/routes/manifest.webmanifest/, src/routes/icons/[file]/   serving them
src/service-worker/index.ts          caching, showing pushes, opening them
```

## Taking it out

To remove it from the database, take messages on Bluesky out first if they are in ([messages.md](messages.md#taking-it-out)), then drop what 004 and 007 made (008 only replaces functions of theirs):

```sql
drop function simcluster.room_news_take(text, integer, timestamptz), simcluster.room_news_seen(text),
  simcluster.notice_wanted(text[], text), simcluster.notice_about(text),
  simcluster.digest_every(text[]), simcluster.digest_time(text, timestamptz);
drop function simcluster.push_relay_claim(text, jsonb), simcluster.push_relays_take(integer),
  simcluster.push_relay(text, jsonb), simcluster.push_events(integer), simcluster.push_claim(text[]),
  simcluster.push_results(jsonb), simcluster.push_checked(jsonb),
  simcluster.push_move(text, text, text, text, text), simcluster.push_unregister(text, text),
  simcluster.push_status(text, text), simcluster.push_register(text, text, text, text[], text, boolean),
  simcluster.push_standing(simcluster.push_subscriptions), simcluster.push_endpoint_ok(text);
drop table simcluster.room_news, simcluster.push_relays, simcluster.push_sent, simcluster.push_subscriptions;
drop function simcluster.notice_kinds();
```

Removing `PUBLIC_VAPID_KEY` from Vercel hides the Settings section's button; removing the VAPID keys from `consumer/.env` stops the sending.

# Notifications

A bell among the site's tools, beside the theme button, opens a panel of the latest notifications, and the Notifications page (`/notifications`) has all of them. There are three kinds, and a fourth for members who choose it:

- **Announcements**, written on the site by its announcers, for everyone, signed in or not.
- **The rooms**, for members: what happened in the group's rooms that is about them, and what is new.
- **Bluesky**, for anyone signed in, unless they disconnect them: all their Bluesky notifications, with those from accounts in the cluster marked.
- **While you were away**, for a member who has chosen in Settings to have it here rather than as a card: back after a while away, one notification saying who added how much and in how many rooms. Pressing it opens the summary of the time away instead of going anywhere. See [When you come back](atproto.md#when-you-come-back).

The same things about you in the rooms, announcements, and some of Bluesky can also reach a phone or computer while the site is closed, as push notifications turned on per device in Settings, under Notifications ([docs/push.md](push.md)). And someone can ask to be told of the first two by direct message on Bluesky ([docs/messages.md](messages.md)). Both can also say when there is anything new in the rooms a member picks, about them or not ([docs/push.md](push.md#everything-in-a-room)).

The bell shows for anyone signed in, and for a visitor only while there is an announcement. A number on it counts what is new since the list was last opened, of what is the simcluster's: announcements, what is about you in the rooms, Bluesky notifications from the cluster and the time away. Bluesky notifications from anyone else, and news from around the group, are listed without adding to it.

### Filters

Above the list, in the panel and on the page, four buttons narrow it:

- **All**: everything.
- **simcluster**: the rooms, announcements, and Bluesky notifications from people in the cluster.
- **Bluesky**: every Bluesky notification, from the cluster or not.
- **Announcements**: only those, with any the person has dismissed from the others.

The panel and the page share the choice, and the browser remembers it (`simcluster:notifications-filter` in `localStorage`). Someone signed out has only announcements, so the buttons aren't shown to them.

## Announcements

### Who can post one

An announcer is an account listed in `ANNOUNCERS` in `src/lib/atproto/config.ts`, by DID. For now it has one, @dame.is. Adding someone is an edit to that list and a new build.

The list is needed because a signed-out visitor has no way to ask the group host who the group's admins are, and announcements are meant for visitors too. A group admin who isn't on the list sees, on the Notifications page, that they aren't, with their DID ready to copy into the list.

### The record

An announcement is a public record in the announcer's own repo, collection `net.simcluster.announcement`, keyed by TID (`lexicons/net/simcluster/announcement.json`):

| Field       | What it holds                                                     |
| ----------- | ----------------------------------------------------------------- |
| `text`      | up to 600 characters (graphemes) and 3000 bytes                   |
| `link`      | optional: an `https` address, or a path on the site like `/polls` |
| `until`     | optional: when it stops showing                                   |
| `createdAt` | when it was written                                               |

It is not in a space, so anyone can read it. Each visitor's browser finds each announcer's server from their DID document and reads their latest 20 with `com.atproto.repo.listRecords`, when the site opens, every five minutes while the tab is in front, and every 15 while it is out of view. An announcement past its `until` is left out, and so is a link that isn't `https` or a site path. A date in the future is read as now. If an announcer's server can't be reached, what was read from it last time stays up.

Announcements stay pinned above everything else. In the bell's panel, those older than 14 days give way to the rest unless they are new to the person.

### Dismissing one

Someone signed in can dismiss an announcement, with the button at its foot, in the panel or on the page. It then leaves All and simcluster and stops counting on the bell, for them only. It stays in the list under Announcements, which has no button to dismiss, so nothing is lost by pressing it. There is no way to put one back among the rest. Someone signed out has no button either, since announcements are all their list holds. The summary of the time away still names an announcement posted while the person was gone, dismissed or not.

What has been dismissed is a list of the records' addresses, kept in the browser for each account (`simcluster:announcements-dismissed:<DID>` in `localStorage`) and in their settings space, as `announcementsDismissed` on the `net.simcluster.preferences` record ([docs/atproto.md](atproto.md#settings)). So one dismissed on a phone is gone on a laptop at its next read of the settings, and in the same browser's other tabs at once. The list only grows: two devices' lists are put together, and neither brings back what the other dismissed. It holds the latest 100, five times what the site reads of one announcer. The settings record was there already, so nobody has to sign in again for it.

### Posting and taking down

An announcer gets a form at the top of the Notifications page: the words, with a count, an optional link, and how long to show it (until they take it down, a day, a week or a month). The draft is kept in the tab's `sessionStorage` until it is posted.

Posting needs one more permission, `ANNOUNCE_SCOPES`: `repo:net.simcluster.announcement?action=create&action=delete`. It is never asked for at sign-in. The first time an announcer posts, the button reads "Allow at <their server>", and pressing it sends them to their server to allow it and back to the page, with the draft still there. Like posting to Bluesky and the Aturi declaration, asking for it keeps every permission already granted.

Under each of their own announcements an announcer has "Take down", which asks once more and then deletes the record. Someone who isn't its author can't take one down, since it is in its author's repo.

## The rooms

Nothing is fetched or written for these, but for the line about reports. Every member's browser already reads the rooms' records (src/lib/data/store.svelte.ts), so each works out its own notifications from them (`src/lib/notifications/group.ts`).

About you, and counted on the bell:

- replies in your threads, replies to your replies, and later replies in threads you replied in
- comments on your polls, and later comments where you commented
- votes in your polls, and your poll, or one you voted in, closing, with how it came out
- reactions to your chat lines, threads, replies, icebreaker answers and replies to answers, one notification for each emoji ("Ada and Bo reacted 🎉 to your thread")
- answers to your icebreaker questions, and the day your question comes up
- replies to your icebreaker answers, replies to your replies under an answer, and later replies under an answer you replied to
- replies to your lines in any room's chat ("replied to you in the Arcade chat"), gathered by the line they answer, so two people answering one line on one day is one notification. A line's id starts with its writer's DID, so a reply to one of your lines counts even when that line is older than the 400 the chat keeps
- someone beating your best score in an arcade game (at Typing speed, your best at the same way of playing)
- your handle in a room's chat, in a thread or a reply in the forum (which has closed, so only an old one), or in a reply to an icebreaker answer ("mentioned you in the Polls chat", say, which opens that channel in the Chat room at the line)
- someone calling you to a room's chat with @@ and your handle, which reads "called you to the Arcade chat" (or "to the chat", for the Chat room's own) rather than "mentioned you"

A forum reply that could be more than one of these counts as the one most about you: a mention, then a reply to your reply, then a reply in your thread. A line of chat that replies to you and mentions or calls you counts as the mention or the call. Each mention is a notification of its own, as in the chat. A notification about a reply opens the thread at that reply, opening whatever it is folded under. A reply under an icebreaker answer is ranked the same way: a mention (even under your own answer), then a reply to your reply, then a reply to your answer. A notification about an answer opens its question at that answer, and one about a reply under an answer opens it at that reply, opening whatever it is folded under.

For an admin or moderator signed in as the group, one more line: "Something has been reported", or how many things, which opens the back room. It has the reports nobody has resolved, read from the group's host every five minutes while the tab is in front and every fifteen while it isn't (`src/lib/moderation/waiting.svelte.ts`), and it goes once they are dealt with. It counts as new again when another comes in. Someone not signed in as the group doesn't have it, since only the group can read the queue: a push or a Bluesky DM is for them ([push.md](push.md#reports)).

From around the group, listed but not counted: new threads and new polls by other people. A new thread that mentions you is about you instead.

Only the last 30 days are looked at, and at most 100 are kept. What several people did to one thing on one local day is one notification ("Ada and Bo voted in your poll"), as Bluesky does with likes.

Votes needed a time for this, so the records code keeps when each vote was written (`at` on a poll vote). That changes nothing in the records themselves.

## Bluesky

### What it shows

Every kind of notification Bluesky's lexicon names: likes, reposts, follows, replies, mentions, quotes, likes and reposts of the person's reposts, posts from accounts they subscribed to, people joining through their starter pack, verification given or taken back, and contact matches. A kind Bluesky adds later is left out until the site learns it.

Each is marked by whether whoever did it is in the cluster: an account in the Directory (the saved list of 537 accounts) or in the group's member list. Those from the cluster wear the Feed's ink and a small "simcluster" tag, and count on the bell. The rest are drawn quieter, with no ink, and when they are new they get the dot without the tint.

Likes and reposts of one post on one day are gathered into one, as Bluesky does, and so are the day's follows. Those from the cluster and those from elsewhere are gathered apart, so a post liked by two people in the cluster and ten others shows as two lines, one of each. A reply, mention, quote or subscribed post shows on its own, with its words, and opens in the Feed, which can show any post. A follow and the other kinds about an account open the account's Directory page, or its Bluesky profile if it isn't in the Directory. Several follows from outside the cluster on one day open nothing, since there is no one page for them.

### The permission

Reading them needs `NOTIFY_SCOPES`: `rpc:app.bsky.notification.listNotifications?aud=did:web:api.bsky.app%23bsky_appview`. That is a permission to call one method on Bluesky's AppView through the person's own server, and nothing else. Every sign-in since 23 December 2026 asks for it ([docs/atproto.md](atproto.md#three-reads-on-bluesky)), so someone who signs in sees their Bluesky notifications here from the start, until they disconnect them. It isn't one of `SCOPES`, so nobody already signed in is sent back to sign in again. Before then it was asked for only by the offer below, and allowing it was what turned the list on.

Someone whose sign-in is from before is offered "Allow at <their server>". The offer sits at the top of the list, under any pinned announcements, so someone with many notifications sees it without scrolling past them all. Beside it is "Not now", remembered in the browser and shared by the panel and the page. Once put away, it leaves the panel and moves to the foot of the Notifications page. With the list narrowed to Bluesky, the offer is always shown at the top, without "Not now", since there is nothing else to see there until it is allowed. "Not now" puts away the offer and nothing more: when that person next signs in, their Bluesky notifications show like anyone's.

### Disconnecting them

"Your Bluesky notifications", on the Notifications page in Settings, says whether they are connected, and has the button to disconnect them or connect them again (`src/lib/notifications/BlueskyConnection.svelte`). The Notifications page links to it.

Disconnecting takes effect at once, with no trip to the person's server: the site stops asking Bluesky, and what it had read leaves the list and the bell. A request already on its way can't be called back, but its answer is let go and none follows it (`src/lib/notifications/reading.ts`). Nothing is offered in their place, except with the list narrowed to Bluesky, where there is a button to connect them again.

The choice is the person's, not the device's. It is kept in their settings space, as `blueskyNotifications` on the `net.simcluster.preferences` record ([docs/atproto.md](atproto.md#settings)), and in the browser for each account (`simcluster:bluesky-notes-disconnected:<DID>` in `localStorage`), shared by its tabs (`src/lib/notifications/disconnected.svelte.ts`). So disconnecting them on a phone holds on a laptop from its next read of the settings. A browser that has never heard which it is waits for that read before it asks Bluesky for anything, for ten seconds at most, so they don't come and go on each new device. Where the account can't keep settings, the choice holds in this browser. Where the browser won't keep it either, it holds until the page is closed, and the card says so.

The sign-in still has the permission after that, and the card says that too. A sign-in's permissions are fixed when it is made, and every new one asks for this, so there is no button to take it back: signing in again would only bring it back.

Someone with a sign-in from before who has disconnected them on another device goes to their server to connect them here. If they turn back there, they stay disconnected: they are connected once they come back with the permission, not when they set off.

What is sent to a device while the site is closed is a separate choice, and doesn't use this permission ([docs/push.md](push.md)). Where a device is still sent some from Bluesky, the card says so.

### Reading

The browser calls `app.bsky.notification.listNotifications` through the person's server with the `atproto-proxy` header, asking for the kinds above. The first read takes up to four pages of 100; after that it reads one page every minute while the tab is in front, and every five while it is out of view. Coming back to the tab reads at once only if the last read began more than half a minute ago; otherwise the next one keeps its time. It keeps up to 400, from the last 30 days. For someone with many notifications that can be less than 30 days. For likes and reposts it reads the posts they are about (`app.bsky.feed.getPosts`, 25 at a time), to show a line of each.

### Nothing is marked as read on Bluesky

The site never calls `app.bsky.notification.updateSeen`, the method that moves what Bluesky counts as read, and the permission it asks for wouldn't let it: that covers `listNotifications` and nothing else. So reading notifications here, from the cluster or not, leaves the unread count in the person's Bluesky app as it was.

It goes the other way, read only. Each answer says how far the person has read in their Bluesky app (`seenAt`), and a Bluesky notification from before that isn't new here and doesn't count on the bell. Something already seen in the Bluesky app isn't counted twice.

If the server answers that the sign-in lacks the permission, or with 401 or 403, the site counts it as not allowed and offers it again.

## What has been read

How far the list has been read is one time: the newest notification shown when the panel or the page was last open. Anything dated after it is new, except a Bluesky notification from before the person's `seenAt` in their Bluesky app (above). Opening the panel or the page moves it on, and so does anything that arrives while either is open and the tab is in view. What was new when it opened keeps its dot until it is opened again.

It is kept in the browser's `localStorage` (`simcluster:notifications-seen`, and one key per account), and for someone signed in also in their settings space, as `notificationsSeen` on the `net.simcluster.preferences` record ([docs/atproto.md](atproto.md#settings)). So reading on one device clears the bell on the others at their next read of the settings. Tabs of the same browser share it, so reading in one clears the bell in the others at once. It only moves forward: when two devices disagree, the later time wins.

## In the browser's tab

### The count in the title

The bell's count goes before the page's title: "(3) Chat · simcluster.net" (`src/lib/notifications/title.ts`). It is there whether or not the tab is in view, for anyone, with nothing to turn on. A tab out of view goes on reading for it, more slowly: the rooms once a minute, Bluesky every five and announcements every fifteen. Pages set their titles as before, and the layout watches the title and puts the count back in front of each. `pageTitle()` gives the page's own.

### From an open tab

Someone at a computer can have each new thing pop up while the site is open but no tab of it is in view, with "Turn on" under "From an open tab" on the Notifications page in Settings (`src/lib/notifications/tell.svelte.ts`). It is off until then, and kept for the browser (`simcluster:tab-notices` in `localStorage`). Turning it on shows one, since a computer can silence its browser without the site knowing.

- **What pops up is what the bell counts**, less the time away, and only what is new since the tab was last looked at. Each mention, reply, comment and answer does. Of a day's votes on one poll, or one emoji on one line, only the first does. More than three at once come as one line.
- **It has the words**, where a push has none from the rooms. A push goes through the consumer and a push service; this goes from the page to the computer it is on, and nowhere else.
- **Once each.** Tabs take turns, with a lock (`navigator.locks`), and keep a list of what has been told (`simcluster:told`), which goes when someone else signs in. A tab in view holds a lock of its own, which is how the others know somebody is looking.
- **Beside push.** The two can both be on. The service worker says to open tabs what it has shown, and they leave it out. One the tab showed first is replaced by the push without a sound. Apple's devices show pushes without telling the page ([push.md](push.md#apples-devices)), so there a tab leaves out every kind the device gets as a push.

It comes within a minute or two, since browsers slow the timers of tabs out of view. It needs the browser running and the tab still there. Chrome puts tabs that have been left alone for a while to sleep, or lets go of them, but its source says it does neither on its own account to a tab whose site may show notifications (`discard_eligibility_policy.cc` and `cannot_freeze_reason.h` in Chromium, read on 23 December 2026). Under real pressure for memory it still can. What Safari and Firefox do hasn't been looked into. Phones put tabs to sleep almost at once, so the card isn't shown on one: push is for those.

## What was and wasn't tried

None of this has been tried with a real account. In particular, these have not been seen against a real server:

- whether a server grants the announcing and Bluesky permissions when asked partway through a session, and what its refusal looks like (the site takes a missing-scope answer, or any 401 or 403, as one)
- whether Bluesky's AppView honours the `reasons` filter as the lexicon describes; since the site now asks for every kind the lexicon names, the filter only keeps out kinds added later, which the site drops itself anyway
- what the newer kinds (likes and reposts of reposts, subscribed posts, starter pack joins, verification, contact matches) look like in a real answer; they were read from the lexicon and written to match it, and the wording for contact matches in particular is a guess at what Bluesky means by it
- what an announcer's server answers for `listRecords` on a collection it hasn't seen before

What was tried: unit tests for building notifications from the rooms (`group.test.ts`), for reading announcements and Bluesky's answer (`sources.test.ts`), for the new permissions (`src/lib/atproto/scope.test.ts`), for how far the list has been read, across tabs and accounts (`seen.test.ts`), for keeping `notificationsSeen` (`src/lib/settings/prefs.test.ts`), and for what has been dismissed, in the browser and in the account (`dismissed.test.ts`, `prefs.test.ts` and `settings.test.ts`). The bell, the panel and the page were looked at in Chromium, wide and as a phone, light and dark, signed out, with an announcer's DID document and server stood in for. That covered an announcement showing, one past its `until` left out, the count clearing once the panel had been opened and staying clear after a reload, and no bell when nothing is announced.

The Bluesky list and the filters were looked at with a stand-in session planted in the page, whose server answered with made-up notifications from two Directory accounts and two strangers. That covered the cluster's marked and the rest quieter, the bell counting only the two new ones from the cluster (and not one from before the stand-in's `seenAt`), the simcluster filter leaving out the strangers, and the Bluesky filter on the page. Coming back to the tab, a graph slow to load and two tabs open at once were tried the same way on 22 December 2026. So was dismissing announcements that day, with two made-up ones and a stand-in for the person's server that kept the settings record: at a phone's width in light and in a wide window in dark, by touch and from the keyboard, and on the page with one already dismissed in the account. It has not been tried with a real account, on a real phone or with a screen reader. Disconnecting Bluesky and connecting it again were tried in Chromium the same way on 22 December 2026, in a wide window in light and at a phone's width in dark. How the choice is kept has unit tests (`disconnected.test.ts` for the browser, `settings.test.ts` for the account), and so do what the card says (`BlueskyConnection.render.test.ts`) and stopping between one request and the next (`reading.test.ts`). Turning them off and on many times over, disconnecting while an answer was on its way, a second tab, a second account, storage that is full and minutes going by either way were tried in the same browser. The whole trip was made the same day against a local copy of Bluesky's own server software (`@atproto/dev-env`), with an account made there and Bluesky's answers stood in for: allowing it, disconnecting, turning back at the server, taking the permission back, and allowing it again, turning back there first. The new sign-in had everything but that permission, and the server refused it the notifications. The button that took the permission back went on 23 December 2026, when every sign-in began to ask for it.

Keeping the choice in the account was tried that day in Chromium, with the person's server stood in for by one that kept the settings record, and two browsers signed in to the one account: a wide window in light and a phone's width in dark. Signing in asked for the permission and the list came with nothing to press. Disconnecting in the first went to the account, and the second, whose settings were made slow to arrive, asked Bluesky for nothing and showed nothing. Connecting again there brought them back in the first. So were a sign-in from before, with and without them disconnected elsewhere, turning back at the server, and a server that keeps no settings, where the choice held in the browser. None of it has been tried with a real person's account and server, on a real phone or in another browser.

The member view and the announcement form have not been seen with real data, since nobody could sign in from where this was built.

The count in the title and the notices were tried on 23 December 2026 in Chromium, in a wide window, with the member and the rooms stood in for and two tabs open: nothing popping up while one was in view, one notice for the two of them once neither was, a call taking the place of the mention before it, the lines still counting as unread until the tab was back in view, and the count following from page to page. The tabs were told they were out of view rather than put behind another window. Unit tests: `tell.test.ts`, `title.test.ts`, `src/service-worker/index.test.ts`, and reading once a minute in `src/lib/atproto/rooms.test.ts`. Not tried: a real computer's own notifications, Safari, Firefox, a tab left alone for hours, or pressing one.

## Files

```
lexicons/net/simcluster/announcement.json   the announcement record
src/lib/notifications/
  notes.ts                     what a notification is; counting what is new (pure)
  group.ts                     notifications from the rooms (pure, tested)
  announcements.ts             what an announcement is, as a notification, and why one can't be posted as written (pure, tested)
  announce.ts                  reading and making announcements, checked against their lexicon; fetched when needed (pure, tested)
  bluesky.ts                   reading Bluesky's notifications, marking the cluster's (pure, tested)
  seen.svelte.ts               how far the list has been read, in this browser (tested)
  dismissed.ts                 which announcements have been dismissed: reading the list, putting two together (pure, tested)
  dismissed.svelte.ts          the same, kept in this browser for each account (tested)
  reading.ts                   asking Bluesky a request at a time, and stopping once it is not wanted (pure, tested)
  disconnected.svelte.ts       whether the person has disconnected their Bluesky notifications, kept here and in their account (tested)
  BlueskyConnection.svelte     disconnecting them and connecting them again, in Settings
  title.ts                     the count in the tab's title (tested)
  tell.ts                      what an open tab tells of, and what each says (pure, tested)
  tell.svelte.ts               telling it, once between all the tabs
  TabSettings.svelte           the card under Settings that turns it on
  notifications.svelte.ts      everything together: reading, polling, posting, marking read
  NoteRow.svelte               one notification
  NoteList.svelte              the list, as the panel and the page show it
  NoteFilter.svelte            All, simcluster, Bluesky, Announcements
src/lib/moderation/waiting.ts  reports waiting in the back room, as a notification (waitingNote)
src/lib/away/away.ts           the time away as a notification, for a member who chose that (awayNote)
src/lib/ui/Header.svelte       the bell and its panel
src/routes/notifications/      the page, and the announcement form
```

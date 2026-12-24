# Notifications

A bell among the site's tools, beside the theme button, opens a panel of the latest notifications, and the Notifications page (`/notifications`) has all of them. There are two kinds, and a third for members who choose it:

- **Announcements**, written on the site by its announcers, for everyone, signed in or not.
- **The rooms**, for members: what happened in the group's rooms that is about them, and what is new.
- **While you were away**, for a member who has chosen in Settings to have it here rather than as a card: back after a while away, one notification saying who added how much and in how many rooms. Pressing it opens the summary of the time away instead of going anywhere. See [When you come back](atproto.md#when-you-come-back).

The list is only what happens on the site. Until 24 December 2026 it had the person's Bluesky notifications too ([below](#bluesky-notifications-until-24-december-2026)).

The same things about you in the rooms, and announcements, can also reach a phone or computer while the site is closed, as push notifications turned on per device in Settings, under Notifications ([docs/push.md](push.md)). A device can ask to be sent some from Bluesky as well, and those are not in this list. And someone can ask to be told of the first two by direct message on Bluesky ([docs/messages.md](messages.md)). Both can also say when there is anything new in the rooms a member picks, about them or not ([docs/push.md](push.md#everything-in-a-room)).

The bell shows for anyone signed in, and for a visitor only while there is an announcement. A number on it counts what is new since the list was last opened, of announcements, what is about you in the rooms and the time away. News from around the group is listed without adding to it.

### Filters

Above the list, in the panel and on the page, two buttons narrow it:

- **All**: everything, but for announcements the person has dismissed.
- **Announcements**: only those, with any the person has dismissed.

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

Someone signed in can dismiss an announcement, with the button at its foot, in the panel or on the page. It then leaves All and stops counting on the bell, for them only. It stays in the list under Announcements, which has no button to dismiss, so nothing is lost by pressing it. There is no way to put one back among the rest. Someone signed out has no button either, since announcements are all their list holds. The summary of the time away still names an announcement posted while the person was gone, dismissed or not.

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

For an admin or moderator signed in as the group, one more line, listed but not counted: "Something has been reported", or how many things, which opens the back room. It has the reports nobody has resolved, read from the group's host every five minutes while the tab is in front and every fifteen while it isn't (`src/lib/moderation/waiting.svelte.ts`), and it goes once they are dealt with. Being alerted to them is for each moderator to choose. Someone not signed in as the group doesn't have it, since only the group can read the queue: a push or a Bluesky DM can tell them, if they tick it ([push.md](push.md#reports)).

From around the group, listed but not counted: new threads and new polls by other people. A new thread that mentions you is about you instead.

Only the last 30 days are looked at, and at most 100 are kept. What several people did to one thing on one local day is one notification ("Ada and Bo voted in your poll"), as Bluesky does with likes.

Votes needed a time for this, so the records code keeps when each vote was written (`at` on a poll vote). That changes nothing in the records themselves.

## Bluesky notifications, until 24 December 2026

From 20 to 24 December 2026 the list had the person's Bluesky notifications in it too, those from the cluster marked and counted on the bell. They were taken out so that the list holds only what happens on the site, and the site no longer reads them at all:

- **Signing in** doesn't ask for `rpc:app.bsky.notification.listNotifications` any more, and the client metadata doesn't name it. Nobody is sent back to sign in again. A sign-in that was granted it keeps it until it ends, and the site does nothing with it.
- **The choice to disconnect them** is still in the settings record of anyone who made it, as `blueskyNotifications`. The site doesn't read it and leaves it as it was. The lexicon still lists it, marked as no longer used.
- **The filters** for the simcluster's and for Bluesky's went with them. A browser that remembers either shows everything.

What a device is sent from Bluesky while the site is closed never came from this list or that permission, and goes on as it was ([docs/push.md](push.md#bluesky-and-announcements)).

## What has been read

How far the list has been read is one time: the newest notification shown when the panel or the page was last open. Anything dated after it is new. Opening the panel or the page moves it on, and so does anything that arrives while either is open and the tab is in view. What was new when it opened keeps its dot until it is opened again.

It is kept in the browser's `localStorage` (`simcluster:notifications-seen`, and one key per account), and for someone signed in also in their settings space, as `notificationsSeen` on the `net.simcluster.preferences` record ([docs/atproto.md](atproto.md#settings)). So reading on one device clears the bell on the others at their next read of the settings. Tabs of the same browser share it, so reading in one clears the bell in the others at once. It only moves forward: when two devices disagree, the later time wins.

## In the browser's tab

### The count in the title

The bell's count goes before the page's title: "(3) Chat · simcluster.net" (`src/lib/notifications/title.ts`). It is there whether or not the tab is in view, for anyone, with nothing to turn on. A tab out of view goes on reading for it, more slowly: the rooms once a minute and announcements every fifteen. Pages set their titles as before, and the layout watches the title and puts the count back in front of each. `pageTitle()` gives the page's own.

### From an open tab

Someone at a computer can have each new thing pop up while the site is open but no tab of it is in view, with "Turn on" under "From an open tab" on the Notifications page in Settings (`src/lib/notifications/tell.svelte.ts`). It is off until then, and kept for the browser (`simcluster:tab-notices` in `localStorage`). Turning it on shows one, since a computer can silence its browser without the site knowing.

- **What pops up is what the bell counts**, less the time away, and only what is new since the tab was last looked at. Each mention, reply, comment and answer does. Of a day's votes on one poll, or one emoji on one line, only the first does. More than three at once come as one line.
- **It has the words**, where a push has none from the rooms. A push goes through the consumer and a push service; this goes from the page to the computer it is on, and nowhere else.
- **Once each.** Tabs take turns, with a lock (`navigator.locks`), and keep a list of what has been told (`simcluster:told`), which goes when someone else signs in. A tab in view holds a lock of its own, which is how the others know somebody is looking.
- **Beside push.** The two can both be on. The service worker says to open tabs what it has shown, and they leave it out. One the tab showed first is replaced by the push without a sound. Apple's devices show pushes without telling the page ([push.md](push.md#apples-devices)), so there a tab leaves out every kind the device gets as a push.

It comes within a minute or two, since browsers slow the timers of tabs out of view. It needs the browser running and the tab still there. Chrome puts tabs that have been left alone for a while to sleep, or lets go of them, but its source says it does neither on its own account to a tab whose site may show notifications (`discard_eligibility_policy.cc` and `cannot_freeze_reason.h` in Chromium, read on 23 December 2026). Under real pressure for memory it still can. What Safari and Firefox do hasn't been looked into. Phones put tabs to sleep almost at once, so the card isn't shown on one: push is for those.

## What was and wasn't tried

None of this has been tried with a real account. In particular, these have not been seen against a real server:

- whether a server grants the announcing permission when asked partway through a session, and what its refusal looks like (the site takes a missing-scope answer, or any 403, as one)
- what an announcer's server answers for `listRecords` on a collection it hasn't seen before

What was tried: unit tests for building notifications from the rooms (`group.test.ts`), for reading announcements (`sources.test.ts`), for the announcing permission (`src/lib/atproto/scope.test.ts`), for how far the list has been read, across tabs and accounts (`seen.test.ts`), for keeping `notificationsSeen` (`src/lib/settings/prefs.test.ts`), and for what has been dismissed, in the browser and in the account (`dismissed.test.ts`, `prefs.test.ts` and `settings.test.ts`). The bell, the panel and the page were looked at in Chromium, wide and as a phone, light and dark, signed out, with an announcer's DID document and server stood in for. That covered an announcement showing, one past its `until` left out, the count clearing once the panel had been opened and staying clear after a reload, and no bell when nothing is announced.

Two tabs open at once were tried on 22 December 2026 with a stand-in session planted in the page. So was dismissing announcements that day, with two made-up ones and a stand-in for the person's server that kept the settings record: at a phone's width in light and in a wide window in dark, by touch and from the keyboard, and on the page with one already dismissed in the account. It has not been tried with a real account, on a real phone or with a screen reader.

The list without Bluesky's was tried on 24 December 2026 in Chromium, in a wide window in light and at a phone's width in dark, with the member and the rooms stood in for: the panel, the page and the Notifications page in Settings, both filters, and a browser that still remembered the Bluesky filter and had them disconnected. Nothing asked Bluesky for notifications. Signing in with the shorter list of permissions, and a sign-in from before going on working, have not been tried with a real account.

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
  seen.svelte.ts               how far the list has been read, in this browser (tested)
  dismissed.ts                 which announcements have been dismissed: reading the list, putting two together (pure, tested)
  dismissed.svelte.ts          the same, kept in this browser for each account (tested)
  title.ts                     the count in the tab's title (tested)
  tell.ts                      what an open tab tells of, and what each says (pure, tested)
  tell.svelte.ts               telling it, once between all the tabs
  TabSettings.svelte           the card under Settings that turns it on
  notifications.svelte.ts      everything together: reading, polling, posting, marking read
  NoteRow.svelte               one notification
  NoteList.svelte              the list, as the panel and the page show it
  NoteFilter.svelte            All, Announcements
src/lib/moderation/waiting.ts  reports waiting in the back room, as a notification (waitingNote)
src/lib/away/away.ts           the time away as a notification, for a member who chose that (awayNote)
src/lib/ui/Header.svelte       the bell and its panel
src/routes/notifications/      the page, and the announcement form
```

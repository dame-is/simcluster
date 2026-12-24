# Messages on Bluesky

Someone can ask to be told by direct message on Bluesky about mentions and replies in the group's rooms, about everything in the rooms they pick, and about announcements, and can have a digest of what they missed. It is off until they turn it on, from [the card that offers a member notifications](push.md#the-card-that-offers-them) or under Notifications in Settings (`/settings/notifications`). Written on 23 December 2026, after the messages Rainshare sends. They are sent by @simcluster.net. Little of it has been seen with real accounts: see [What was and wasn't tried](#what-was-and-wasnt-tried).

They are there to keep someone up to date with what is going on, and not to tell them the moment it happens. About themselves and the rooms, nobody gets more than three a day. For the moment itself there are push notifications.

Push notifications ([push.md](push.md)) need a browser that takes them, and on an iPhone the site on the Home Screen. A Bluesky message needs neither: it arrives in an app many members have open already, with the notifications they have set there.

## What someone sees

- **Turning them on.** The card, "Bluesky DMs" on the Notifications page, names the account the messages come from, asks them to follow it first, and has one button. Bluesky lets an account message only people who follow it, unless they have chosen to hear from everyone, and one from an account they don't follow goes among their message requests. A first message arrives to show that it works. If Bluesky refuses it, the card says why and has "Check again".
- **What comes.** Each is a tick, and they are the same as for a device ([push.md](push.md#what-a-device-can-ask-for)). For a member: mentions and calls to the chat, replies to them, comments on their polls, announcements, everything in a room, picked room by room, and a digest, daily or weekly. An admin or moderator of the group can have [reports from members](push.md#reports) as well. Mentions, replies, comments on their polls, announcements and a weekly digest are on to begin with, and reports are not. For anyone else signed in, announcements only. Like push, the rooms' go only as far as writers' sign-ins allow ([push.md](push.md#the-permission)).
- **What one says.** What happened and in which room, with a link: "You were mentioned in the chat: simcluster.net/chat". A report is "Something was reported in the chat", with a link to the back room. Whatever is waiting is one message, with a line for each thing. A mention in one of the chat's other channels names it: "You were mentioned in the Polls chat". Everything in a room is a line for each room at the end, with how much is new and a link to it: "6 new messages in the chat and 2 in the Polls chat: simcluster.net/chat", "1 new comment on a poll: simcluster.net/polls". [How that is counted](push.md#everything-in-a-room) is the same as for a device. [A digest](push.md#a-digest) is a short list under its name: "2 replies to you", "40 new messages in the chat", and a link to Home. Every one ends the same way: "Change what you get: simcluster.net/settings/notifications", and under it "Reply STOP to stop."
- **How often.** It goes by what there is to say:

  | What it is about                                               | When it goes                                                                                     | Counts towards three a day |
  | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------- |
  | Them: mentions, calls to the chat, replies, comments on a poll | half an hour after the first of it, and three hours at least after the last message that counted | yes                        |
  | Everything in a room                                           | along with any other message, or in one of its own once a day                                    | only one of its own        |
  | Announcements                                                  | at once                                                                                          | no                         |
  | A digest                                                       | when it is time for one                                                                          | no                         |
  | Reports, for an admin or moderator                             | ten minutes after the first                                                                      | no                         |

  A day is any 24 hours, since the consumer doesn't know anybody's time zone. What is over the three isn't lost: it goes in the next message there is, for up to two days. Every message takes everything that is waiting with it, so a mention can arrive early, along with an announcement, and that message still doesn't count. What is new in the rooms has a message of its own only when the first of it is half a day old and they have been told of nothing in the rooms for a day.

- **What they have seen already.** Nothing is sent that someone has been on the site to see: once they have been here, what was waiting is dropped, whether it was about them or a room, since the bell has shown it. A report isn't dropped, and nor is anything from the minute before, which the page may not have read yet. A tab left open and in view counts as being here.
- **Stopping.** Replying STOP to any message stops them, and START starts them again. Both are answered within a minute, and the answer to STOP links to the choices too, for someone who only wanted fewer. The card's "Turn off" stops them as well, and the consumer forgets that person.

## What they give away

Bluesky can read direct messages. So a message says how much and where, and never who wrote or what they wrote, and its link stops at the room: a link to a line in the chat holds its writer's DID, and one to a poll its author's. An announcement is public already, so its words are in the message.

What Bluesky can tell is that this person asked simcluster.net for messages. From one about the rooms it can tell that they are in the group, and from one about a report, that they are an admin or moderator of it. That is theirs to give away by turning them on, and the card says that Bluesky can read them.

The consumer's database keeps who asked, for what, their conversation's id, and for whoever asked about rooms or a digest, which rooms have something new and how much, and how many replies and the like a digest will say. The public key can't read it, and nothing answers whether someone else has messages on.

## How it works

1. **Asking.** The browser gets a proof from the person's own server, service auth for `net.simcluster.push.register`, which is what ties a device to an account for push. So there is no new permission. It hands the proof and what they want to `dm_ask`, which gives back a ticket.
2. **Answering.** The consumer looks every 3 seconds, checks the proof ([push.md](push.md#tying-a-device-to-an-account)), keeps what they chose, and sends the first message. How that went is the answer, which `dm_answer` gives to whoever holds the ticket. It goes ten minutes later.
3. **From the rooms.** The writer's browser relays who a line is about, as for push ([push.md](push.md#the-rooms)). `push_relay_claim` counts people with messages on as well as people with devices, under the same limits and blocks, and puts what is for them in `dm_queue`, where it waits its turn. When that person's browser says they are here, or passes on something they wrote, `room_news_seen` drops what is older than a minute, but for a report. Their browsers say so as for [everything in a room](push.md#everything-in-a-room), for anyone with messages about themselves (`messageWaits` in `src/lib/dm/dm.ts`). Writing in a room also drops what was waiting from that room, however new (`009_seen_there.sql`). So to try a mention out, stay off the site until its message has come, which is half an hour at the soonest. Rooms with something new wait in `room_news` instead, and are counted up to the moment the message goes.
4. **Announcements.** The push clock hands each new one over as it sends it.
5. **Sending.** Every 5 seconds the consumer asks `dm_take` who is due a message, and sends each of them one with everything they have waiting, after looking for a STOP. The numbers are at the top of that function, in `011_dm_pace.sql`, and when the messages that count went is kept for a day in `dm_people.counted`. If `most` changes, so do the words "three a day" in the card and in the first message. When Bluesky can't take one just then it is tried again each minute for half an hour. What is about someone is let go after two days, and an announcement or a digest after six hours.
6. **Hearing a STOP.** Bluesky's chat can't be listened to, so the consumer reads the account's latest 100 conversations once a minute.

The site offers messages only while the consumer can send them. It says so (`dm_sender`) after each look at the conversations that works, and when it hasn't for two hours the card goes away.

The account signs in with an app password. Its session is kept and renewed, and a sign-in that is refused isn't tried again for half an hour: Bluesky allows an account 300 a day, and past that its owner can't sign in either.

## Setting it up

Push has to be set up first ([push.md](push.md#setting-it-up)).

1. **An account to send from.** One people will follow, since its name is on every message. Any account whose server makes app passwords and passes chat on to Bluesky will do. The site's is the group's own, @simcluster.net, on canopy.site, which does both.
2. **An app password for it**, with "Allow access to your direct messages" ticked. In Bluesky's app it is under Settings, Privacy and security, App passwords. canopy.site makes its own, and doesn't answer the calls Bluesky's app makes for them.
3. **The database.** Run `consumer/sql/006_dm.sql` in the Supabase SQL editor, then `007_notice_kinds.sql`, for choosing each kind, for everything in a room and for a digest, then `008_reports.sql`, for reports, `009_seen_there.sql`, for what is dropped as seen, `010_news_counts.sql`, for how much is new, and `011_dm_pace.sql`, for how often they go. Without the last there can be one every ten minutes. It also gives replies and comments to whoever has just what used to be ticked for them ([push.md](push.md#what-a-device-can-ask-for)).
4. **The consumer.** On the droplet, add `DM_DID` (the account's DID, not its handle) and `DM_APP_PASSWORD` to `/opt/simcluster/consumer/.env`. Then, once this is on `main`, open Actions, then Consumer, then Run workflow, and give the name of each file run under `migration`, one run for each. The consumer isn't deployed again until that has been done, whether or not messages are wanted.

Its log then says `messages: sending as @…` within a minute, and the card appears. If the app password can't send direct messages, the log says why instead and the card stays away. Without the two settings nothing is sent and nothing is asked of Bluesky.

## What was and wasn't tried

Seen working, from the consumer's log and database on 23 December 2026: it signed in as @simcluster.net, whose server passed its calls on to Bluesky's chat, and Bluesky took the first message to one person who had turned them on. On 24 December 2026 the same person had one about what was new in the chat, and it showed in Bluesky's app on their iPhone as it was written, with its link.

Not tried:

- **Most of it with Bluesky itself.** No mention, announcement or digest is known to have been sent, and nobody is known to have replied STOP. How much is new in a room, which came in later that day, has not been seen in Bluesky's app. The calls follow Bluesky's published lexicons, read on 23 December 2026, and Rainshare's announcer, which makes the same ones. How its refusals are worded comes from the lexicons.
- **Three a day.** Written later on 24 December 2026, after a screenshot from an iPhone showed five in one night. No message has gone at that pace, or with the settings link at its foot, to a real account, and nobody's own browser has been seen to drop one by being on the site.
- **Its limits.** Bluesky publishes no limit for sending messages that could be found. A refusal for too many is waited out.
- **A real sign-in.** The proof is the one push uses, which one person's server has signed.

Tried:

- Unit tests: `consumer/lib/dm/dm.test.ts` (what each message says and that none names anyone, links counted in bytes, the length, what STOP and START do, refusals, the session, sign-ins that fail, trying again) and `src/lib/dm/dm.test.ts` (asking, coming back from the person's server, someone else signing in).
- Three a day, on a local Postgres 16: `consumer/sql/test_dm_pace.sql`, which fails without 011 and passes with it. It has three days of a mention every quarter of an hour come to nine messages, and three days of something new in a room to three. It checks the half hour and the three hours, that announcements, digests and reports go whatever else has gone and don't count, what being on the site drops, what is let go, and that devices are told as before. Who is given replies and comments was checked there by hand, with six people who had different ticks. The new words on the card, and on the one that offers notifications, were looked at in Chromium in a wide window in light and at a phone's width in dark, with the member and the consumer's answer stood in for.
- The SQL, on a local Postgres 16: `consumer/sql/test_dm.sql`, and 004's checks again with 006 on top. And on 24 December 2026 `consumer/sql/test_seen_there.sql`, which fails without 009 and passes with it, and the checks for push, messages, the finer choices and reports with 009 on top.
- The whole way round on 23 December 2026, with the consumer's own clocks on a real Postgres and PostgREST and Bluesky stood in for: turning them on, a mention and a call in one message, an announcement held for its ten minutes, STOP, on again, and off.
- The card, in Chromium in a wide window in light and at a phone's width in dark, with the member and the database stood in for: off, waiting to be followed, on, and one kind unticked. And with the finer choices, the same day: each tick, what was asked for after it, and the browser saying someone is here once they had asked about a room.
- Choosing by kind and by room, and reports, with the rest: [push.md](push.md#what-was-and-wasnt-tried) has it.

## Files

```
consumer/sql/006_dm.sql       tables and functions, and push_relay_claim again
consumer/sql/007_notice_kinds.sql   the finer kinds, rooms with something new, and digests
consumer/sql/008_reports.sql  reports from members
consumer/sql/009_seen_there.sql  what is dropped, by the room it happened in
consumer/sql/010_news_counts.sql  how much is new in a room
consumer/sql/011_dm_pace.sql  how often, by what it is about, and what is dropped as seen
consumer/sql/014_pairwise_room.sql  the Pairwise room's chat, among what is counted as new
consumer/sql/test_dm.sql      checks for 006, on a local Postgres
consumer/sql/test_dm_pace.sql checks for 011
consumer/lib/dm/
  chat.ts      signed in to the account, and calls to Bluesky's chat
  words.ts     what each message says, and what a reply means
  clock.ts     asks, sending, and hearing a STOP, on the consumer's clock
src/lib/dm/
  dm.ts                    the kinds, and reading the consumer's answer
  dm.svelte.ts             asking
  Sender.svelte            who they come from, as a link
  InTheWay.svelte          what stops one reaching someone
  MessageSettings.svelte   the card, with src/lib/push/KindPicker.svelte for its ticks
```

## Taking it out

Removing `DM_DID` and `DM_APP_PASSWORD` from `consumer/.env` stops them, and the card goes within two hours. That is enough to stop them for good, and `delete from simcluster.dm_people where true` forgets who asked.

Since `007_notice_kinds.sql`, push and messages go by the same choices in the database, so its part comes out only along with push. Run this, and then what [push.md](push.md#taking-it-out) has:

```sql
drop function simcluster.dm_take(integer), simcluster.dm_announce(jsonb),
  simcluster.dm_stands(text, text, text, timestamptz), simcluster.dm_choose(text, text[]),
  simcluster.dm_answered(jsonb), simcluster.dm_sending(text), simcluster.dm_answer(uuid),
  simcluster.dm_ask(text, text[]), simcluster.dm_from();
drop table simcluster.dm_queue, simcluster.dm_people, simcluster.dm_asks, simcluster.dm_sender;
```

# Messages on Bluesky

Someone can ask to be told by direct message on Bluesky about mentions and replies in the group's rooms, and about announcements. It is off until they turn it on, under Notifications in Settings (`/settings/notifications`). Written on 23 December 2026, after the messages Rainshare sends. No real account has sent or been sent one yet: see [What was and wasn't tried](#what-was-and-wasnt-tried).

Push notifications ([push.md](push.md)) need a browser that takes them, and on an iPhone the site on the Home Screen. A Bluesky message needs neither: it arrives in an app many members have open already, with the notifications they have set there.

## What someone sees

- **Turning them on.** The card names the account the messages come from, asks them to follow it first, and has one button. Bluesky lets an account message only people who follow it, unless they have chosen to hear from everyone, and one from an account they don't follow goes among their message requests. A first message arrives to show that it works. If Bluesky refuses it, the card says why and has "Check again".
- **What comes.** For a member, mentions, calls to the chat, replies and comments on their polls, and announcements, each a tick. For anyone else signed in, announcements only. Like push, the rooms' go only as far as writers' sign-ins allow ([push.md](push.md#the-permission)).
- **What one says.** What happened and in which room, with a link: "You were mentioned in the chat: simcluster.net/chat". Several things are one message.
- **How often.** Nobody gets more than one message in ten minutes. What happens meanwhile waits and goes together. A call to the chat with `@@` doesn't wait, and takes the rest with it.
- **Stopping.** Replying STOP to any message stops them, and START starts them again. Both are answered within a minute. The card's "Turn off" stops them as well, and the consumer forgets that person.

## What they give away

Bluesky can read direct messages. So a message never says who wrote or what they wrote, and its link stops at the room: a link to a line in the chat holds its writer's DID, and one to a poll its author's. An announcement is public already, so its words are in the message.

What Bluesky can tell is that this person asked simcluster.net for messages, and, from one about the rooms, that they are in the group. That is theirs to give away by turning them on, and the card says that Bluesky can read them.

The consumer's database keeps who asked, for what, and their conversation's id. The public key can't read it, and nothing answers whether someone else has messages on.

## How it works

1. **Asking.** The browser gets a proof from the person's own server, service auth for `net.simcluster.push.register`, which is what ties a device to an account for push. So there is no new permission. It hands the proof and what they want to `dm_ask`, which gives back a ticket.
2. **Answering.** The consumer looks every 3 seconds, checks the proof ([push.md](push.md#tying-a-device-to-an-account)), keeps what they chose, and sends the first message. How that went is the answer, which `dm_answer` gives to whoever holds the ticket. It goes ten minutes later.
3. **From the rooms.** The writer's browser relays who a line is about, as for push ([push.md](push.md#the-rooms)). `push_relay_claim` counts people with messages on as well as people with devices, under the same limits and blocks, and puts what is for them in `dm_queue`. It waits a minute there. Someone who writes something of their own to anyone in that time is there already, and what was waiting for them is dropped.
4. **Announcements.** The push clock hands each new one over as it sends it.
5. **Sending.** Every 5 seconds the consumer takes what is ready and sends each person one message, after looking for a STOP. When Bluesky can't take one just then it is tried again each minute for half an hour. News older than six hours is let go.
6. **Hearing a STOP.** Bluesky's chat can't be listened to, so the consumer reads the account's latest 100 conversations once a minute.

The site offers messages only while the consumer can send them. It says so (`dm_sender`) after each look at the conversations that works, and when it hasn't for two hours the card goes away.

The account signs in with an app password. Its session is kept and renewed, and a sign-in that is refused isn't tried again for half an hour: Bluesky allows an account 300 a day, and past that its owner can't sign in either.

## Setting it up

Push has to be set up first ([push.md](push.md#setting-it-up)).

1. **An account to send from.** One people will follow, since its name is on every message. Any account whose server makes app passwords and passes chat on to Bluesky will do. Whether the group's own account can, on canopy.site, isn't known.
2. **An app password for it**, with "Allow access to your direct messages" ticked. In Bluesky's app it is under Settings, Privacy and security, App passwords.
3. **The database.** Run `consumer/sql/006_dm.sql` in the Supabase SQL editor.
4. **The consumer.** On the droplet, add `DM_DID` (the account's DID, not its handle) and `DM_APP_PASSWORD` to `/opt/simcluster/consumer/.env`. Then, once this is on `main`, open Actions, then Consumer, then Run workflow, and give `006_dm.sql` under `migration`. The consumer isn't deployed again until that has been done, whether or not messages are wanted.

Its log then says `messages: sending as @…` within a minute, and the card appears. If the app password can't send direct messages, the log says why instead and the card stays away. Without the two settings nothing is sent and nothing is asked of Bluesky.

## What was and wasn't tried

Not tried:

- **Bluesky itself.** No message has been sent. The calls follow Bluesky's published lexicons, read on 23 December 2026, and Rainshare's announcer, which makes the same ones. How its refusals are worded comes from the lexicons.
- **Its limits.** Bluesky publishes no limit for sending messages that could be found. A refusal for too many is waited out.
- **A real sign-in.** The proof is the one push uses, which one person's server has signed.

Tried:

- Unit tests: `consumer/lib/dm/dm.test.ts` (what each message says and that none names anyone, links counted in bytes, the length, what STOP and START do, refusals, the session, sign-ins that fail, trying again) and `src/lib/dm/dm.test.ts` (asking, coming back from the person's server, someone else signing in).
- The SQL, on a local Postgres 16: `consumer/sql/test_dm.sql`, and 004's checks again with 006 on top.
- The whole way round on 23 December 2026, with the consumer's own clocks on a real Postgres and PostgREST and Bluesky stood in for: turning them on, a mention and a call in one message, an announcement held for its ten minutes, STOP, on again, and off.
- The card, in Chromium in a wide window in light and at a phone's width in dark, with the member and the database stood in for: off, waiting to be followed, on, and one kind unticked.

## Files

```
consumer/sql/006_dm.sql       tables and functions, and push_relay_claim again
consumer/sql/test_dm.sql      checks for it, on a local Postgres
consumer/lib/dm/
  chat.ts      signed in to the account, and calls to Bluesky's chat
  words.ts     what each message says, and what a reply means
  clock.ts     asks, sending, and hearing a STOP, on the consumer's clock
src/lib/dm/
  dm.ts                    the kinds, and reading the consumer's answer
  dm.svelte.ts             asking
  MessageSettings.svelte   the card
```

## Taking it out

Removing `DM_DID` and `DM_APP_PASSWORD` from `consumer/.env` stops them, and the card goes within two hours. To take it out of the database as well, run `push_relay_claim` from `consumer/sql/004_push.sql` again with `create or replace`, and then:

```sql
drop function simcluster.dm_take(integer), simcluster.dm_announce(jsonb),
  simcluster.dm_stands(text, text, text, timestamptz), simcluster.dm_choose(text, text[]),
  simcluster.dm_answered(jsonb), simcluster.dm_sending(text), simcluster.dm_answer(uuid),
  simcluster.dm_ask(text, text[]), simcluster.dm_from();
drop table simcluster.dm_queue, simcluster.dm_people, simcluster.dm_asks, simcluster.dm_sender;
```

# A channel from Colibri

[Colibri](https://colibri.social) is a chat app on atproto. Its servers are called Spaces, each made of channels, and each belongs to an atproto account. The Chat room can show one channel of a Colibri Space beside the rooms' own, so that what is written in either place shows in both. It was built on 24 December 2026 to find out whether the group's chat could move there and still work on this site.

It is a trial, and the live site doesn't show it. A build has it only if it is given a channel. None of it has been tried with Colibri itself yet: [what was tried](#what-was-tried) says what stood in.

In these docs "space" by itself is an atproto space, so Colibri's are written "Colibri Space". What this page says about how Colibri works comes from reading its [app](https://github.com/colibri-social/colibri.social) and [server](https://github.com/colibri-social/api) code that day, not from using it.

## Trying it

Use a group made for the trial, not simcluster.net. Making a Colibri Space of an account writes Colibri's records into that account.

1. Make a group on canopy.site.
2. On Colibri, choose to create a Space, then "Use an account I own", and sign in as that group.
3. In the Colibri Space's settings turn on "Require join approval". Without it, anyone who asks to join is let in and can read every channel that is open to members.
4. Join it with the account you sign in to this site with.
5. Open a text channel there and copy the address of its page. It should look like `https://colibri.social/app/c/did:plc:…/social.colibri.beta.channel.text/…`. The channel's address in atproto, `at:space/did:plc:…/social.colibri.beta.channel.text/…`, does as well.
6. Run the site with it, and open `http://127.0.0.1:5173/chat?channel=colibri`:

```sh
PUBLIC_COLIBRI_CHANNEL='https://colibri.social/app/c/did:plc:…/social.colibri.beta.channel.text/…' npm run dev
```

On Vercel, set `PUBLIC_COLIBRI_CHANNEL` for previews only, and build the branch again. Signing in on a preview has [limits of its own](atproto.md#signing-in). An address that isn't a text channel's stops the build and says so (`vite.config.ts`).

You need to be a member of simcluster.net as well, because the Chat room is for members.

## What it does

The channel comes last in the list of channels, with a hollow square where the others have a filled one. Its name is the one it has on Colibri. The first time a member opens it, the site asks their server to allow it. That covers the one channel, and a build with no channel never asks ([the permission](#the-permission)).

Open, it shows the latest 150 messages: their words as they were styled, links and mentions, replies, reactions, pictures, spoilers (covered until pressed), messages passed on from another channel, and the names of other files. A member can write, reply, react with an emoji and delete what they wrote. A line under the box says that what is written there goes to Colibri and that everyone in the Space there can read it.

What a member has blocked, or who has blocked them, is hidden there as it is in the rest of the chat. A message that Colibri's moderators have hidden is left out.

These are left out of the trial:

- joining the Colibri Space from here. Someone who isn't in it is told so, with a link to it;
- sending pictures, editing a message, and threads;
- counts of what is new, notifications, pins and `@@` calls;
- hiding someone else's message from here;
- the pictures of a Colibri Space's own emoji, which show by name (`:blobcat:`);
- messages before the latest 150, and messages moved in from another channel.

New messages come by looking every two seconds while the channel is open, as the site's own channels do.

## How it works

The site doesn't call Colibri. A text channel is an atproto space of the type `social.colibri.beta.channel.text`, held by the account the Colibri Space is. Each person's messages are records in their own repo in that space, which is also how [the group's rooms](atproto.md) are kept, so the same code reads both (`src/lib/atproto/pool.svelte.ts`).

- **Reading.** The site asks the space's host for a credential, then reads each writer's repo from their own server. The host decides whether to give one, and it does that by asking Colibri.
- **Writing.** A message or a reaction is written to the member's own repo through their own server. The space's host then tells Colibri's server that something changed, and Colibri should fetch it. This is the step most in need of a real try.
- **What counts.** The channel's name, what is hidden and who is named on a message brought in from Discord are taken only from the account the Colibri Space is. Anyone can write such a record in their own repo, and theirs are ignored (`src/lib/colibri/lines.ts`).

### The permission

`COLIBRI_SCOPES` in `src/lib/atproto/config.ts` is empty on a build with no channel. For a channel of another account it is `space:social.colibri.beta.channel.text?authority=<the account>&skey=<the channel>&collection=*`. For one of the group's own it is `GROUP_SPACES`, which signing in asks for already. It is kept out of `SCOPES`, so adding it sends nobody back to sign in.

## Before moving the chat there

- **Two lists of members.** Colibri doesn't know about Atmosphere Groups. It has its own members and roles, so being in the group doesn't let someone into the Colibri Space, and leaving the group doesn't take them out.
- **Who can read it.** Colibri's server keeps its own copy of the messages, and it isn't encrypted. Today the chat is kept by members' own servers, their browsers and the group's host, which has an index of each of its spaces, so Colibri would be one more. It is also asked about each member who opens the channel, so it learns who they are.
- **What the chat would lose.** Colibri has no record for a pin. A `@@` call, or a link to a place on this site, would be plain words there. Each room's chat would need a channel of its own in the Colibri Space.
- **What is already written.** The lines in the group's rooms space would stay where they are. Nothing here copies them.

## What was tried

On 24 December 2026, in Chromium, in a wide window and as a phone, in light and in dark. The member, the group, the channel and its messages were stand-ins, and so were the sign-in library and the code that reads a space. The rest of the site was the real thing, up to the requests it sends to write a record, which were checked against Colibri's lexicons with a validator. Reading, writing, replying, reacting, deleting, a refused write, not being let in, and being asked for the permission all worked.

Not tried: Colibri, canopy.site, a real account, a server's own permission page, a real phone, or any browser but Chromium. So it isn't known yet whether the host lets a member in through Colibri, or whether a message written here reaches people there.

## Files

```
src/lib/colibri/
  address.ts                     a channel's address, as its page or in atproto (pure, tested)
  words.ts                       a message's words with their styles, links, mentions and spoilers (pure, tested)
  lines.ts                       a channel's records to its messages, and a message or reaction to its record (pure, tested)
  space.svelte.ts                the channel's space: reading it, and writing, reacting and deleting
  colibri.svelte.ts              the Chat room's hold on it, and what is half written
  ColibriChannel.svelte          the channel in the Chat room
  Said.svelte                    what one message says
```

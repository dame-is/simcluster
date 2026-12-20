# The site on atproto

How signing in, the group and the shared rooms work, and what an admin has to set up before the rooms are shared. Written December 2026, against the Spaces public beta and the Atmosphere Groups draft, both of which may still change.

## In short

- **Sign-in** is atproto OAuth, run entirely in the browser. People sign in with their own handle at their own server. The site has no server of its own and never sees a password.
- **The group** is `simcluster.canopy.site` (`did:plc:abqp36iodrdpajuied3h3spq`), an [Atmosphere Group](https://atmospheregroups.org/spec/) hosted by canopy.site. The `/group` page shows its profile and rules, and lets a signed-in person accept an invitation, ask to join (if the group allows it), confirm their membership, or leave.
- **The rooms** (chat, forum, Lab, arcade scores, icebreaker answers, the whiteboard, and presence) are records in one space of the group: `at:space/did:plc:abqp36iodrdpajuied3h3spq/net.simcluster.rooms/self`. Each member's records live in their own repo, on their own server; the group's host decides who can read the space and who is in its writer set.
- **Only members get into the rooms that keep things.** Signed out, the chat, forum, Lab, arcade, icebreakers and whiteboard show as locked: on the floor, in the header, and on each room's own page, each with a way to sign in. Signed in but not a member, they point to the group page to join or accept an invitation. A member gets into them once the rooms space exists. The lock is real: the group's host refuses to let anyone but members read the space. There is no demo or practice mode.
- **The Feed, the Map, the Directory and Landmarks are open to anyone.** They are drawn from public data (`static/graph/`, `static/landmarks/`, the posts the Directory's accounts are making (`docs/feed.md`), and what Bluesky and the landmarks' own bots publish), not from the group's space, so there is nothing in them to keep from visitors. They are listed in `OPEN_ROOMS` in `src/lib/rooms.ts`. Who is around (presence) is kept in the space, so visitors don't see it, even in these rooms.
- **Following and blocking.** Anyone signed in, member or not, can follow, unfollow, block and unblock accounts on Bluesky from the Directory, from each account's page, and from the Map's panel for an account, and sees how they and that account stand: who follows whom, any block, and who they follow that follows the account too. See [Following and blocking](#following-and-blocking).
- **Bluesky links open in the app the visitor picks**, bsky.app until they pick another. See [Where Bluesky links open](#where-bluesky-links-open).

## Setting up the shared rooms

This is the one step the code cannot do for you. An admin of the group creates the rooms space once, as the group, with this policy. For simcluster it was made on 20 December 2026 (`at:space/did:plc:abqp36iodrdpajuied3h3spq/net.simcluster.rooms/self`), so this section is for anyone running the site for another group, or making the space again.

| Role     | Read | Write |
| -------- | ---- | ----- |
| `member` | yes  | yes   |
| `admin`  | yes  | yes   |

- Space type: `net.simcluster.rooms`
- Space key: `self`
- `publicRead`: false (members only). The site treats the rooms as members-only and never reads them for anyone else, so making the space public would only make the records readable by other tools.

As a `com.atproto.space.createSpace` policy for the group host, that is:

```json
{
	"grants": [
		{ "role": "member", "read": true, "write": true },
		{ "role": "admin", "read": true, "write": true }
	],
	"publicRead": false
}
```

Canopy's console, or any tool that can create a space in a group as an admin, will do it. Nothing in the site needs to change afterwards: the next time a member opens it, the rooms open for them.

Things worth checking after it is made, which I could not test here:

- That a member can read and write: sign in as one, write a chat line, and see it from a second account.
- That admins can label records in the new space. The `admin` role in this group holds `space:*?collection=com.atproto.label.record`, which should cover it, but the host's own view of where admins may label (`labelSpaces` in `org.atgrp.internal.getGroup`) only listed the meta and members spaces before the rooms space existed.

## Signing in

`src/lib/atproto/account.svelte.ts` uses `@atproto/oauth-client-browser`. The session is kept in the browser's IndexedDB, bound to a key that cannot be read out of it. The library is loaded only when it is needed (to sign in, to come back from signing in, or to pick up a session the browser already has), so visitors who never sign in do not download it.

The site is a public OAuth client. Its client id is the address of its metadata document, `/oauth-client-metadata.json`, which is generated at build time for the site's own address:

- `PUBLIC_SITE_ORIGIN`, if it is set when building (for example `https://simcluster.example`).
- On Vercel otherwise: the production address for a production build, and the deployment's own address for a preview.

Sign-in only works on that address. A Vercel branch alias such as `simcluster-git-branch-….vercel.app` is a different address, so it shows a link to the right one instead. Two more things about previews:

- If Vercel's Deployment Protection is on for previews, people's servers cannot read the metadata document, and signing in fails there. Production is not affected.
- Each preview has its own client id, so a sign-in made on one preview does not carry over to another.

**Locally**, `npm run dev` serves the site on `http://127.0.0.1:5173`, and it signs in as a loopback client, which needs no metadata document. It has to be `127.0.0.1`, not `localhost`; going to `localhost` and pressing sign in sends you to `127.0.0.1` first.

### The sign-in box

`src/lib/ui/SignIn.svelte` takes a person through it a step at a time. The wording and the steps follow Anisota's sign-in (anisota.net), which the group pointed to as the model.

1. **Your handle.** As they type, after a short pause and from two letters on, the box lists up to five matching accounts from Bluesky's public search (`app.bsky.actor.searchActorsTypeahead` at `public.api.bsky.app`). So Bluesky sees what is typed there, a little at a time. Accounts that have never used Bluesky can still sign in; they just are not listed.
2. **Finding you…** On "Sign in", the site does the lookup that signing in itself does, with the OAuth library's own resolver: the handle to a DID (through `public.api.bsky.app`, because a browser cannot look up DNS), the DID document (from `plc.directory`, or from the account's domain for `did:web`), then the person's server's OAuth metadata, which names the server that will ask for their password.
3. **Is this you?** Their name, picture and handle, with a button that says where they are going: "Continue at bsky.social", or their own server's name. "Not you?" goes back. Only then does the page leave for their server.

"Make an account" lists a few hosts that let someone make an account on their own sign-in page and come straight back signed in (OAuth's `prompt=create`). The list is in `src/lib/atproto/hosts.ts`; each host's metadata was checked for this in December 2026, and hosts change their rules, so it is worth checking again now and then. A new account is not a member, so it lands on the "how to join" side of the lock.

The info button opens "How signing in works", which says what the site can and cannot do with a sign-in. That list is written by hand from the scopes below, so it has to change when they do.

The person's own profile is read from Bluesky's public API too, to show their name once they are signed in.

### What signing in asks for

Each of these is shown to the person by their own server before they agree. The list is `SCOPES` in `src/lib/atproto/config.ts`.

- `atproto`: who they are.
- `include:org.atgrp.authParticipate`: the Atmosphere Groups permission set for taking part in a group. It covers reading groups' public info, writing and deleting their own confirmation of membership, receiving invites, and asking to join, cancelling, leaving, and the spec's `org.atgrp.mod.*` methods, as themselves. Their server has to be able to look up that permission set's lexicon to grant it.
- Four `rpc:` permissions for the group host's own methods, at canopy.site only: `getGroup`, `listMembers`, `getActorInvites` and `declineInvite` (all `org.atgrp.internal.*`).
- One `space:` permission for the rooms space only, with the rooms' collections listed by name, so their server does not need to look up the site's lexicons to grant it.
- `repo:app.bsky.feed.like` and `repo:app.bsky.feed.repost`, to create and delete: liking and reposting from the Feed, and taking either back. These go to the person's own Bluesky repo, not to the group's space.
- `repo:app.bsky.feed.post`, to create only: replying from the Feed. The permission itself would allow any post, not only replies; the site only writes replies. It can't delete a post, so a reply sent from here is deleted in Bluesky's app.
- Two `rpc:` permissions at Bluesky's AppView (`did:web:api.bsky.app#bsky_appview`) only: `app.bsky.feed.getPosts` and `app.bsky.feed.getPostThread`. The Feed reads posts through the person's own server with these, so it knows what they have liked and reposted, and whom they mute or block. If their server won't pass the calls on, the Feed reads the public API instead and asks them to sign in again before they like anything.
- Two `repo:` permissions, `repo:app.bsky.graph.follow?action=create&action=delete` and the same for `app.bsky.graph.block`: making and deleting their own follows and blocks, not updating them.
- One more `rpc:` permission, `app.bsky.actor.getProfile` at Bluesky's AppView only (`did:web:api.bsky.app#bsky_appview`), for who they know in common with an account.

Bluesky publishes permission sets that cover follows and blocks (`app.bsky.authFullApp`, and `app.bsky.authManageModeration` for blocks), but each also grants things the site has no use for, such as rewriting Bluesky preferences, so the site asks for these two and the profile read one by one.

If the list changes in a later version, people who signed in before are asked to sign in again. Adding the whiteboard's two collections was such a change.

## The group

`src/lib/atproto/group.svelte.ts` talks to the group host in two ways:

- Signed out: `org.atgrp.internal.getGroup` with no credentials, for the group's name, description, join policy and rules.
- Signed in: the same method and the others above with **service auth**. The person's own server signs a token that lasts five minutes, for one method and for the host's `did:web:canopy.site#atgrp` service, and the browser sends it to the host. Tokens are kept in memory per method until they are close to expiring.

Joining, cancelling and leaving use the spec's own methods (`org.atgrp.requestJoin`, `cancelJoinRequest`, `leaveGroup`). The `org.atgrp.internal.*` methods are the reference group host's, not part of the spec; they are what canopy.site answers today, checked against group host 0.14.0, and another host may not have them.

Membership has two sides. The group writes a membership record, which is what grants roles. The member writes a confirmation (`org.atgrp.confirmation`, key `self`) into their own repo in the group's members space. The site writes the confirmation when someone is admitted, offers a button to write it if the group added them without one, and deletes it when they leave.

Running the group (admitting, inviting, roles, rules, moderation) is not in the site. It stays in Canopy's console.

### Who gets in first

For now the group takes members by invitation, and its admins invite every account with the simcluster or simfriends label in the saved list the Directory reads (`INVITED_TIERS` in `src/lib/site.ts`). They do that in Canopy's console; the site sends no invitations. Anyone else needs someone in the group to invite them.

### What someone sees when they sign in

Coming back from signing in, the site asks the group host where the person stands and tells them once, in a screen over the page they started from. The screen is `src/lib/ui/Arrival.svelte`; which one it shows, and when, is `src/lib/atproto/arrival.ts`, which has tests.

| Where they stand                                  | Screen                             | What they can do                                 | What it writes                                                                 |
| ------------------------------------------------- | ---------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| A member who has confirmed                        | None: the rooms are open           |                                                  |                                                                                |
| Invited                                           | You’re invited, with the note sent | Accept and join, or not now                      | `requestJoin`, which the host answers by admitting them; then the confirmation |
| Just joined from that screen                      | You’re in                          | Come in, or go to the chat                       |                                                                                |
| A member without a confirmation                   | One more step                      | Confirm, or later                                | The confirmation                                                               |
| Asked to join, waiting                            | Your request is waiting            | OK, or the group page                            |                                                                                |
| Not invited, with a label in `INVITED_TIERS`      | Your invitation hasn’t arrived yet | Look around, see their card, sign out            |                                                                                |
| Not invited, without one                          | You’re not a member yet            | Look around, read how membership works, sign out |                                                                                |
| Not invited, in a group open to all, or that asks | You’re not a member yet            | Join (open), or ask to join on the group page    | For open: `requestJoin`, then the confirmation                                 |
| The host could not be asked                       | We couldn’t check your membership  | Try again                                        |                                                                                |

The two rows about a label are for an invite-only group, as this one is now; the row after them is for a group open to all, or one that approves who joins, as its profile gives the policy. Only in an invite-only group does the screen need to know whether the person carries a label, and only then does it read the saved list, in the browser.

Someone already signed in when they open the site (the session this browser keeps) sees the screen only for what waits on them: an invitation, or a membership to confirm. Putting it away is remembered in this browser (`simcluster:seen` in localStorage), so it comes back for a new invitation, or the next time they sign in, and not on every visit. The invitation stays on offer elsewhere: a locked room shows it with Accept and join, the floor's panel and the account menu point to it, and the Group page has it with Turn it down.

Two things about the host that this relies on, read in the reference group host's code (`group_join.rs` and `group_invites.rs`, as of 9 December 2026; canopy.site may run a later version):

- `getActorInvites` gives no invite URI, so the site calls `requestJoin` without one. The host then redeems the invitation waiting for the caller, whatever the join policy.
- An invitation is written into the invitee's inbox space, but the host keeps its own list, which is what `getActorInvites` reads and `requestJoin` redeems. So someone whose server has no inbox space yet can still be invited and accept here.

## The rooms

### Records

The lexicons are JSON files in `lexicons/net/simcluster/`, and `npm run lexicons` turns them into the schemas in `src/lib/lexicons/` (generated, not edited by hand).

| Collection   | Key           | What it holds                                                                    |
| ------------ | ------------- | -------------------------------------------------------------------------------- |
| `message`    | TID           | A chat line.                                                                     |
| `thread`     | TID           | A forum thread.                                                                  |
| `reply`      | TID           | A reply; `thread` is the thread's space record URI.                              |
| `experiment` | TID           | A Lab entry with a link.                                                         |
| `vote`       | TID           | An upvote; `subject` is the experiment's space record URI.                       |
| `score`      | TID           | An arcade score. Circle scores are stored in tenths of a percent, as an integer. |
| `answer`     | the prompt id | An icebreaker answer. One a question: answering again replaces it.               |
| `presence`   | `self`        | Which room someone is in, and when they last said so.                            |
| `drawing`    | TID           | Up to 64 whiteboard strokes, sent together.                                      |
| `note`       | TID           | A sticky note on the whiteboard: its words, where it is, its colour.             |

The space type `net.simcluster.rooms` lists all ten.

The namespace, `net.simcluster`, is the group's domain, simcluster.net, reversed. Records keep the name they were written under, so it should stay put once members have written to the rooms. (Changing it means renaming the files and ids in `lexicons/`, changing `NS` in `src/lib/atproto/config.ts`, running `npm run lexicons`, and making a new rooms space of the new type.)

Publishing the lexicons is optional, since the sign-in scopes name the collections. To publish them, the account that should own the namespace writes each schema as a `com.atproto.lexicon.schema` record (record key: the NSID), and a DNS TXT record at `_lexicon.simcluster.net` with the value `did=<that account's DID>` points to it.

### Reading

There is no live stream of a space to a browser yet. `src/lib/atproto/rooms.svelte.ts` polls instead, with `@atproto/lex-space`:

1. Ask the group's host for the writer set, from a cursor, which lists only the repos that changed since the last time.
2. Pull each changed repo from its owner's server: the whole repo the first time (checked against its latest commit), and only the changes after that.

It asks every 5 seconds while someone is in the chat or at the whiteboard, every 20 seconds elsewhere, and not at all while the tab is hidden. One member's server being down does not hold up anyone else's records; that repo is tried again next time.

Every record read is checked against its lexicon before it is shown. Lab links are checked again the way the Lab checks a link typed into it, so a member cannot add a `javascript:` link. Dates later than now are shown as now. Scores outside a game's range are dropped. All of this lives in `src/lib/atproto/records.ts`, which makes no requests and has tests.

Names come from the group host's member list (handles). The rooms do not look members up on Bluesky, because that would tell Bluesky's public API who is in a members-only group. If the browser already has someone's public Bluesky profile from the Directory, their display name is used.

### Writing

What a member writes shows straight away and is sent to their own server, which writes it into their repo in the space. If the server refuses, it is taken back and the room says why. Presence is rewritten when someone moves room and every 90 seconds while the tab is visible; anyone whose presence is more than four minutes old counts as gone.

For a sense of cost, the reference PDS allows 5,000 points of space writes an hour (a create costs 3, an update 2, a delete 1). Presence uses about 80 of those an hour per open tab.

### The whiteboard

The board is 6,000 units across and 4,000 down, and everything on it is one of two records.

A `drawing` holds strokes. Each stroke is a tool (marker or eraser), a colour, a width, and its points as whole numbers. Lines are thinned before they are sent, and a very long one is split into several strokes. The board does not write a record per stroke: it keeps what someone draws and sends it as one `drawing` once they have stopped for a second and a half, when the batch reaches 64 strokes or 6,000 numbers, or when they hide the tab or leave the page. A record costs 3 points of the write allowance above, so drawing costs 3 points for each pause rather than for each stroke.

The eraser is a stroke too. It is painted with the paper instead of ink, and rubs out ink that was drawn before it, whoever drew it, going by each drawing's `createdAt`. Ink drawn after it goes over the patch. A member cannot change or delete anyone else's records, so this is how one person's eraser reaches another's drawing: the drawing stays in its owner's repo as it was, and only the picture changes. Because of that, a drawing dated more than a minute ahead is held back until its time comes. Otherwise someone could date an eraser stroke years ahead and rub out everything drawn until then, with nothing able to cover it.

Undo takes back the last stroke you drew: from the batch not yet sent if there is one, otherwise by rewriting your latest `drawing` without its last stroke, or deleting it when that was the only one. Pressed again, it keeps going back through your drawings. A long line that was split takes one undo for each piece.

A `note` is up to 200 characters, a place on the board and a colour. Only the person who put a note up can change it, move it or take it down. Moving or changing one writes `updatedAt` (one update, when the drag ends), and a note moved or changed later sits over one moved or changed earlier.

The checks in `records.ts` apply here as well: a stroke's points are held to the board, its width to the range the board offers, and an unknown colour is drawn in the plain ink.

### Moderation

The group can label a record in the rooms space with a `com.atproto.label.record` of its own. A record labelled `!takedown` or `!hide` by the group is left out of the rooms. For the whiteboard, that takes the drawing's eraser strokes away with its ink. Labels from anyone else are ignored. There is no standard yet for taking a space label back, so a label stands until the group deletes it. Removing a member's access altogether happens at the group host.

## Following and blocking

`src/lib/relations/` holds it: `read.ts` reads Bluesky's answers and makes the records (no requests, with tests), `relations.svelte.ts` makes the requests, and the components are the buttons and the line that says how two accounts stand.

### Reading

- **Who follows and blocks whom** is public on Bluesky, so it is read signed out, from Bluesky's public AppView, the same place the Directory reads profiles: `app.bsky.graph.getRelationships`, for the signed-in person and up to 30 other accounts a call. The Directory asks about everyone in it, which is 18 calls for 537 accounts. The answer has the URI of each follow and block record, which is what undoing one needs.
- **The Directory's filter by follows** reads those same answers: "You follow", "Follow you", "You follow each other" and "You don't follow", each with how many it keeps. An account with a block either way is kept by none of them, since a block hides follows; and while answers are still coming in, the counts show "…" and the line above the list says how many are left.
- **Who they know in common** (Bluesky's "known followers") is not public. The site asks the person's own server to pass `app.bsky.actor.getProfile` on to Bluesky's AppView, signed as them (the `atproto-proxy` header), and reads `viewer.knownFollowers`: how many people they follow follow the account, and the first five. It does this for one account at a time, on that account's page and in the Map's panel, not for every card in the Directory. That request tells Bluesky which profile the person looked at here, the way opening it on bsky.app would.
- Bluesky's public answers are cached for up to 30 seconds (`cache-control: public, max-age=30` in December 2026). So once someone follows, unfollows, blocks or unblocks an account here, the page keeps what it knows about that account for the rest of the visit and does not let a later read overwrite it.

### Writing

- **Follow**: `com.atproto.repo.createRecord` in the person's own repo, collection `app.bsky.graph.follow`, with the account's DID as `subject`. **Unfollow** deletes that record (`com.atproto.repo.deleteRecord`). Pressing "Following" unfollows straight away, without asking again.
- **Block** and **unblock** are the same with `app.bsky.graph.block`. Blocking takes two presses, with what a block does said between them. A block that comes from a moderation list the person subscribes to is left alone: it is undone on the list, in a Bluesky app.
- Blocking someone they follow leaves the follow record where it is; the site does not delete it. While a block stands, the site shows the block and not the follows.
- What is written shows at once. If their server refuses, it is taken back and the reason shows beside the button for a few seconds.
- Someone who signed in before these permissions were added is asked to sign in again (the Directory and each account's page say so), and until then the buttons are off.

## Where Bluesky links open

A link to a Bluesky profile or post opens in the app the visitor picks, from the arrow beside "Open in…" (on an account's page and in the Map's panel for an account) or the "Change" link above the About page's sources. The links to posts and accounts in the Feed and the Landmarks follow it too, except the Feed's "Copy the link", which copies the bsky.app address, since it is usually for passing to someone else. Until they pick one it is bsky.app. The choice is kept in the browser's local storage (`simcluster:client`) and is not sent anywhere.

- **The list** is Aturi's catalog of Atmosphere apps, [`@aturi.to/waypoints`](https://www.npmjs.com/package/@aturi.to/waypoints) (MIT, no dependencies), version 0.1.4. The site lists the apps the catalog puts in its `bluesky-social` family and that can show both a profile and a post: in that version, six Bluesky clients (Anisota, Bluesky, Bluepy, Red Dwarf, Impro, Lea), five forks (Blacksky, Witchsky, Mu, Deer, Northsky) and Aturi's own page for a record, which, in the package's README, gives "a preview plus every client that can open it", for a visitor who would rather pick each time. Updating the package updates the list.
- **The order.** Six apps are listed first, in the order chosen for this site: Bluesky, Blacksky, Impro, Anisota, Mu, Lea (`FEATURED` in `src/lib/clients/clients.ts`). The rest are folded under "More apps", which opens by itself when the app chosen is one of them. Parfait (parfait.social) has its place in that order already, between Mu and Lea, but the catalog does not list it yet, so it does not show. Once a version of the package that lists it is out, updating the package is all it takes, as long as the catalog calls it `parfait`.
- **The links** are made by the catalog too. A profile is linked by DID, so the link outlasts a change of handle. A bsky.app link (the About page's sources) is read with the catalog's `matchSupportedUrl`, then written back out for bsky.app; only if that gives the same address is it moved to the chosen app. Starter packs fail that check because the catalog does not recognise them, and feeds fail it because the catalog reads a feed's address as its maker's profile. Those stay on bsky.app.
- **The marks** are the catalog's SVGs (`@aturi.to/waypoints/icons`), drawn in the text's colour. They are fetched the first time the list opens, not with the page: Anisota's alone is 34KB.

## Limits worth knowing

- The first load reads every record in the space, from every member's server. That is fine for a group of tens or a few hundred people with a modest history; a big, busy group would want a sync service (`jetstream-spaces`) in front, which needs a server.
- Scores are whatever members' browsers report. There is no cheating check.
- Following, blocking and known followers were not tried with a real account either. The public reads were checked against Bluesky's AppView in December 2026, and the buttons were checked in a browser against a stand-in session that answered the writes and the known-followers read itself. A server other than Bluesky's own PDS has to support passing requests on (`atproto-proxy`) for known followers to show; where it doesn't, that line is left out and the rest works.
- Any member can rub out any part of the whiteboard, as the eraser above describes. Taking that back means the group hiding the eraser's drawing, or its author undoing it.
- The whiteboard repaints every stroke in view on each frame of a pan or zoom. I have only tried it with a handful of strokes; a board with many thousands might want its ink drawn once into tiles.
- I could not test sign-in, joining or the shared rooms end to end while building this: that needs a real account and the rooms space. Reading a space in the browser with the same library calls (writer set, full pull, incremental pull) was tested against the group's public meta space. The sign-in box was tested up to "Is this you?" with public accounts, without going on to sign in. Who sees which locked state, and which screen after signing in, has unit tests (`src/lib/atproto/access.test.ts`, `src/lib/atproto/arrival.test.ts`). The screens were looked at with the group's answers stood in for, but the member and not-a-member views have not been seen with a real account. The whiteboard was tried in a browser against a stand-in for the space that used the same record code (`records.ts`), not against a real server.
- `npm audit` reports advisories in `zod` 3 and `minimatch`, which come in through the atproto packages and their build tooling. They cannot be updated without those packages moving first.

## Files

```
lexicons/net/simcluster/         the rooms' lexicons (JSON)
src/lib/lexicons/                generated from them
src/lib/atproto/
  config.ts                      the group, its host, the rooms space, the sign-in scopes
  client-metadata.ts             the OAuth client metadata
  account.svelte.ts              signing in and out, finding an account, making one
  typeahead.ts                   the accounts listed as a handle is typed
  hosts.ts                       where "Make an account" can send someone
  access.svelte.ts               who gets into which room, and why not
  arrival.ts                     which screen someone sees after signing in (pure, tested)
  xrpc.ts, host.ts               calls to a person's own server, and to the group host
  group.svelte.ts                the group: profile, standing, join, confirm, leave, members
  records.ts                     records to and from the rooms' data (pure, tested)
  rooms.svelte.ts                the shared rooms: polling, pulling, writing, presence
  names.svelte.ts                what to call an account
src/lib/relations/
  read.ts                        Bluesky's answers about two accounts, and follow and block records (pure, tested)
  relations.svelte.ts            reading them, and following, unfollowing, blocking, unblocking
  FollowButton, BlockButton,     the controls; Relation puts them together for the Map's panel
  RelationLine, Relation
src/lib/clients/
  clients.ts                     the apps a Bluesky link can open in, and the links (pure, tested)
  client.svelte.ts               the visitor's choice, kept in the browser
  ClientChooser, OpenIn,         the list of apps; the profile button with it beside;
  OpenInLink, ClientLink         the same as a line of text, for the Map's panel;
                                 a link that follows the choice
src/lib/data/store.svelte.ts     the one place rooms read and write
src/lib/ui/SignIn.svelte         the sign-in box
src/lib/feed/                    the Feed room, which reads Bluesky (docs/feed.md)
src/lib/ui/Locked.svelte         what a room shows to someone it does not let in
src/lib/ui/Arrival.svelte        where someone stands, told after signing in
src/routes/group/                the group page
src/routes/oauth/callback/       where sign-in comes back to
src/routes/oauth-client-metadata.json/   the metadata document, built per address
```

# The site on atproto

How signing in, the group and the shared rooms work, and what an admin has to set up before the rooms are shared. Written December 2026, against the Spaces public beta and the Atmosphere Groups draft, both of which may still change.

## In short

- **Sign-in** is atproto OAuth, run entirely in the browser. People sign in with their own handle at their own server. The site has no server of its own and never sees a password.
- **The group** is `simcluster.net` (`did:plc:abqp36iodrdpajuied3h3spq`), an [Atmosphere Group](https://atmospheregroups.org/spec/) hosted by canopy.site, where its address is `simcluster.canopy.site`. That address was its handle until 20 December 2026. The site names the group by its DID in the scopes, the calls to the host and the spaces' addresses, so the change touched nothing about signing in; the handle is only shown, and used in links to rainshare.dev. The `/group` page shows its profile and rules, and lets a signed-in person accept an invitation, ask to join (if the group allows it), confirm their membership, or leave.
- **The rooms** (chat, polls, arcade scores, icebreaker answers and questions, the whiteboard, the shelf of tapes in Create, and presence) are records in one space of the group: `at:space/did:plc:abqp36iodrdpajuied3h3spq/net.simcluster.rooms/self`. Each member's records live in their own repo, on their own server; the group's host decides who can read the space and who is in its writer set.
- **Only members get into the rooms that keep things.** Signed out, the chat, polls, arcade, icebreakers and Create (which holds the whiteboard) show as locked: on Home, in the list of places, and on each room's own page, each with a way to sign in. Signed in but not a member, they point to the group page to join or accept an invitation. A member gets into them once the rooms space exists. The lock is real: the group's host refuses to let anyone but members read the space. There is no demo or practice mode.
- **Posting to Bluesky.** A signed-in person can write a Bluesky post or thread from the Post button among the site's tools, with pictures, a link card or an embedded post, feed, list or starter pack. The site can also open the composer to reply to a post, quote one, or edit one of the person's own, and it can delete posts. Everything goes into their own account, like a post written in any other app. The permission is a box on the sign-in screen that they can untick; if they do, the composer asks the first time they post. See [Posting to Bluesky](#posting-to-bluesky).
- **Rainshare** is the group's board on [Rainshare](https://rainshare.dev), in a second space of the group: `at:space/did:plc:abqp36iodrdpajuied3h3spq/dev.rainshare.board/self`. It holds Rainshare's own records, so the same asks show on rainshare.dev to members signed in there with their groups. Only members can read it. See [The Rainshare room](#the-rainshare-room).
- **redth.at** is the group's community on [redth.at](https://redth.at), in another space of the group: `at:space/did:plc:abqp36iodrdpajuied3h3spq/at.redth.forum/self`. It holds redth.at's own records, so the same posts show on redth.at to members signed in there. Only members can read it. See [The redth.at room](#the-redthat-room).
- **Grain**, the room for photos, keeps albums in the group's pool on [grain.social](https://grain.social), `at:space/did:plc:abqp36iodrdpajuied3h3spq/social.grain.group.pool/self`, made on 21 December 2026 with the group tools, with the policy grain.social gives a pool it makes itself ([Making the pool](#making-the-pool)). Its records are grain.social's own, so an album is a gallery there too, for members signed in there. See [The Grain room](#the-grain-room).
- **The Feed, the Map, the Directory and Landmarks are open to anyone.** They are drawn from public data (`static/graph/`, `static/landmarks/`, the posts the Directory's accounts are making (`docs/feed.md`), and what Bluesky and the landmarks' own bots publish), not from the group's space, so there is nothing in them to keep from visitors. They are listed in `OPEN_ROOMS` in `src/lib/rooms.ts`. The Directory's Hosts tab (`/directory/hosts`) also asks each server its accounts are on whether it takes new accounts, with `com.atproto.server.describeServer` from the visitor's browser, which needs no sign-in. Who is around (presence) is kept in the space, so visitors don't see it, even in these rooms. A member can hide where they are from the other members, under Presence in Settings.
- **Settings** (whether other members see where you are, light or dark, the palette, and where Bluesky links open) are kept in the browser, and for someone signed in also in a personal space in their own account, so every device they sign in on shares them. See [Settings](#settings).
- **Following and blocking.** Anyone signed in, member or not, can follow, unfollow, block and unblock accounts on Bluesky from the Directory, from each account's page, and from the Map's panel for an account, and sees how they and that account stand: who follows whom, any block, and who they follow that follows the account too. See [Following and blocking](#following-and-blocking).
- **Bluesky links open in the app the visitor picks.** Until they pick one, pressing a link to a Bluesky profile or post opens a short list of apps beside it, unless they are signed in and their Aturi client declaration names an app. The Links page in Settings can publish the app picked here as that declaration. See [Where Bluesky links open](#where-bluesky-links-open).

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

The document gives the site's name as simcluster.net (`client_name`, which is `SITE_NAME`). Whether a person sees it is up to their server: the atproto OAuth specification says a server should not show a client's own name on its sign-in page unless it has reason to trust that client, so many will show the address the document was read from, which says the same.

Sign-in only works on that address. A Vercel branch alias such as `simcluster-git-branch-….vercel.app` is a different address, so it shows a link to the right one instead. Two more things about previews:

- If Vercel's Deployment Protection is on for previews, people's servers cannot read the metadata document, and signing in fails there. Production is not affected.
- Each preview has its own client id, so a sign-in made on one preview does not carry over to another.

**Locally**, `npm run dev` serves the site on `http://127.0.0.1:5173`, and it signs in as a loopback client, which needs no metadata document. It has to be `127.0.0.1`, not `localhost`; going to `localhost` and pressing sign in sends you to `127.0.0.1` first.

### How long a sign-in lasts

Mostly the person's server decides. I read `@atproto/oauth-provider` 0.30.1, the OAuth code in the reference PDS, on 21 December 2026. For a public client like this site (`token_endpoint_auth_method: none`) that the server's operator hasn't marked as trusted, it does four things:

- A sign-in lasts two weeks at most from when it was made, and its refresh token stops working after two weeks unused. A confidential client gets two years and three months.
- Every trip to the server shows the permission screen, including for permissions granted before: it forces `prompt=consent` on public clients and refuses `prompt=none`, so the site can't sign anyone in again silently.
- It asks for the password again when more than seven days have passed since the person last typed it there in that browser.
- Access tokens last an hour. The library refreshes them on its own, so nobody sees that.

bsky.social and most self-hosted PDSes run this code, but I don't know which version any given server runs, and other server software may differ. Safari can also end a sign-in sooner: WebKit's tracking prevention deletes a site's IndexedDB and local storage after seven days of Safari use in which the person hasn't interacted with the site (WebKit blog, March 2020).

What the site can do is not lose a sign-in before its server ends it. `account.svelte.ts` picks up the kept sign-in by the person's DID, not by whichever account the library used last, which can be the group. It lets go of it only when the library says it is over (`isExpectedSessionError`: refused at refresh, revoked, gone from IndexedDB, or unreadable), and then says "Your sign-in has run out", as the page opens or in the middle of a visit. Anything else, such as their server not answering, a request timing out or the library not loading, leaves it kept and tries again after 2, 5, 15, 30, 60 and 120 seconds, then every 5 minutes, and at once when the browser comes back online or the tab is shown. For the first three tries the header shows the face it expects. After that it shows "Sign in", and the sign-in box says the site is still trying. A trip to their server for something more (posting, notifications, acting as the group) that comes back with nothing, because they pressed Deny or took too long, leaves them signed in as before. Before 21 December 2026 each of these signed the person out. A sign-in as the group follows the same rule. Signing out takes the session out of this browser at once, in every tab, and a sign-in as the group with it (`src/lib/atproto/sign-out.ts`). The person's server and the group's host are told after that, and a slow one holds nothing up. This was tried on 22 December 2026 in Chromium, in a wide window, with both servers stood in for and slow to answer, and with a token being renewed in the same tab and in another; not yet with a real account.

Since 24 December 2026 the page doesn't wait for a kept sign-in to be picked up before it takes the person as signed in (`src/lib/atproto/kept-sign-in.ts`). Picking one up is the library being fetched, the session read from IndexedDB, its sign-in server asked what it is, which the library remembers for a minute, and the access token renewed when it is an hour old. So on most visits it is at least one request to their server, and more when the token is renewed. I haven't measured it against a real server. Whose sign-in it is was written in this browser all along, so the header shows them at once, the rooms open from what the browser kept ([Opening](#opening-and-what-the-browser-keeps)), and whatever is asked of their server waits for the session and goes through it when it comes. Something written in that moment is sent then. If the library says the sign-in is over, they show as signed out a moment after the page opened, and what was kept of the rooms is deleted as it always was. If their server can't be reached they stay as they were for the first three tries, about seven seconds, and then show as signed out with the sign-in and the copy kept; what waited fails, as it would with no connection. Someone coming back from their own server after signing in is waited for as before: that sign-in is new.

Two things on the site's side still send people back to their server. Adding a scope to `SCOPES` asks everyone who signed in before to sign in again (below). Each Bluesky part left unticked at sign-in, and each permission asked for later, is its own trip, with the permission screen.

Longer sign-ins would need the site to become a confidential client: a server of ours holding a private key would sign the site's token requests (`private_key_jwt`, with the public key at a `jwks_uri`). The reference PDS would then also stop forcing the permission screen, and skip it for permissions granted before. That puts a server of ours into signing in, which the site has avoided so far, so it hasn't been done.

### The sign-in box

`src/lib/ui/SignIn.svelte` takes a person through it a step at a time. The wording and the steps follow Anisota's sign-in (anisota.net), which the group pointed to as the model.

1. **Your handle.** As they type, after a short pause and from two letters on, the box lists up to five matching accounts from Bluesky's public search (`app.bsky.actor.searchActorsTypeahead` at `public.api.bsky.app`). So Bluesky sees what is typed there, a little at a time. Accounts that have never used Bluesky can still sign in; they just are not listed.
2. **Finding you…** On "Sign in", the site does the lookup that signing in itself does, with the OAuth library's own resolver: the handle to a DID (through `public.api.bsky.app`, because a browser cannot look up DNS), the DID document (from `plc.directory`, or from the account's domain for `did:web`), then the person's server's OAuth metadata, which names the server that will ask for their password.
3. **Is this you?** Their name, picture and handle, then "What you're allowing", in two folds that start closed. Each fold's heading says in a line what is inside it, so nothing is hidden by folding it:
   - **Taking part here**, marked Required: the rooms, the Rainshare board and the redth.at community (with uploading pictures for it), a private space for their settings, groups, reports to moderators, their own simcluster score, notifications, and reading whom they mute and what they have chosen about content warnings on Bluesky. Opened, it lists them with a tick each; none can be turned off.
   - **Taking part on Bluesky**, marked Optional: three boxes they can untick, for liking and reposting from the Feed, following and blocking, and posting (which takes in replies, quotes, edits and deletes from the Feed). Folded, the heading names what is ticked ("Liking, following and posting", or "Nothing for now" with all three off). Each box has a line under it that says what ticking it means, or what happens if it is left off.

   Then a button that says where they are going: "Continue at bsky.social", or their own server's name. "Not you?" goes back. Only then does the page leave for their server. The sign-in asks for `SIGN_IN_SCOPES` and, on top, `REACT_SCOPES`, `FOLLOW_SCOPES` and `POST_SCOPES` for whichever boxes are ticked (all below). Each box starts ticked unless the person unticked it the last time they signed in from this browser (`simcluster:ask-reacting`, `simcluster:ask-following` and `simcluster:ask-posting` in `localStorage`).

"Make an account" lists a few hosts that let someone make an account on their own sign-in page and come straight back signed in (OAuth's `prompt=create`). The list is in `src/lib/atproto/hosts.ts`; each host's metadata was checked for this in December 2026, and hosts change their rules, so it is worth checking again now and then. A new account is not a member, so it lands on the "how to join" side of the lock.

The info button opens "How signing in works", which says what the site can and cannot do with a sign-in: what it can always do, then what it can do if the person allows it. That list is written by hand from the scopes below, so it has to change when they do.

The person's own profile is read from Bluesky's public API too, to show their name once they are signed in.

### What signing in asks for

Each of these is shown to the person by their own server before they agree. What every sign-in needs is `SCOPES` in `src/lib/atproto/config.ts`, and it has nothing on Bluesky in it (two reads there are asked for beside it, [below](#two-reads-on-bluesky)):

- `atproto`: who they are.
- `include:org.atgrp.authParticipate`: the Atmosphere Groups permission set for taking part in a group. It covers reading groups' public info, writing and deleting their own confirmation of membership, receiving invites, and asking to join, cancelling, leaving, and the spec's `org.atgrp.mod.*` methods, as themselves. Their server has to be able to look up that permission set's lexicon to grant it.
- Four `rpc:` permissions for the group host's own methods, at canopy.site only: `getGroup`, `listMembers`, `getActorInvites` and `declineInvite` (all `org.atgrp.internal.*`).
- One `space:` permission for all of the group's spaces, `GROUP_SPACES`: `space:*?authority=did:plc:abqp36iodrdpajuied3h3spq&collection=*`. It covers the rooms, the Rainshare board, the redth.at community, the photo pool and whatever space the group adds next, for reading and for the person's own records. [One permission for the group's spaces](#one-permission-for-the-groups-spaces) has why.
- One `space:` permission for their own settings space: `space:net.simcluster.settings?skey=self&manage=create&collection=net.simcluster.preferences`. With no `authority` it means a space of their own, `manage=create` lets the site make it the first time something is saved, and the one collection is named so their server does not need to look up the site's lexicons to grant it. See [Settings](#settings).
- `blob:image/*`, for the pictures in a redth.at post or comment, in an album and with a line of chat, which are uploaded to the member's own server like any other. It is also one of `POST_SCOPES` (below); the site asks for it once.

Every sign-in also asks for five things it can do without. With `SCOPES` they make up `SIGN_IN_SCOPES`.

The first is `WHOLE_SCOPES`: an `rpc:` permission for one more of the group host's own methods, `org.atgrp.internal.listSpaceRecords`, at canopy.site only. It lists what is in one of the group's spaces, to someone who may read that space anyway, and a first visit opens on it ([Opening](#opening-and-what-the-browser-keeps)). It is kept out of `SCOPES`, so nobody who signed in before 22 December 2026 is asked to sign in again for it; their rooms open the way they did.

The second, since 23 December 2026, is `SCORE_SCOPES`: an `rpc:` permission for `ooo.ver.mods.temp.getScores`, at the labeler's own service (`did:plc:oz2totnf4oo4sj3n7yxvot57#atproto_labeler`), which tells someone how close they are to its labels ([How close someone is to the labels](#how-close-someone-is-to-the-labels)). It is kept out of `SCOPES` for the same reason. `account.readingScores` reads it from the granted scope (`grantsReadingScores`), and someone whose sign-in is from before can allow it on the Group page. For a few hours that day it was a box of its own as people signed in, shown only to those not on the Directory's saved list.

The third, since the same day, is `PUSH_SCOPES`: two `rpc:` permissions, `net.simcluster.push.register` and `net.simcluster.push.relay`, for the site's own notifications and nothing else ([docs/push.md](push.md#the-permission)). Before then they were asked for only under Settings, by someone turning notifications on. But the second one is needed from whoever writes, for the person they mention to be told, and a writer had no reason to go looking for it. A sign-in through a browser lasts two weeks at most, so members have it within a fortnight of that day without being asked for anything.

The last two, also since that day, are `MUTE_SCOPES` and `LABEL_PREFS_SCOPES`: reading whom they mute on Bluesky, and what they have chosen there about content warnings.

#### Two reads on Bluesky

Both are for something the person has settled on Bluesky already and would expect to hold here. Until 23 December 2026 each was asked for on its own page in Settings and nowhere else, so someone who never went there saw everyone they mute in the rooms, though hiding them is how the rooms start out, and had every picture with a warning covered whatever they had chosen.

- **`MUTE_SCOPES`** is two `rpc:` permissions at Bluesky's AppView only, `app.bsky.graph.getMutes` (the accounts they mute) and `app.bsky.graph.getListMutes` (the lists they mute). Both are about the person alone, so asking them tells Bluesky nothing about who is in the rooms. `account.readingMutes` reads it from the granted scope (`grantsReadingMutes`, needing both). Having it is not using it: mutes are read for a member, and only while they want muted people hidden ([Blocks and mutes](#blocks-and-mutes)). Blocks need no permission: they are public records, read signed out.
- **`LABEL_PREFS_SCOPES`** is one `rpc:` permission at the same AppView, `app.bsky.actor.getPreferences` ([Content warnings](#content-warnings)). `account.readingLabelPrefs` reads it from the granted scope (`grantsReadingLabelPrefs`). It is wider than what it is for: the answer has all of someone's Bluesky settings, and there is no way to ask for less. The sign-in screen says so, and that the site drops the rest. The reference PDS keeps the date of birth back from a site signed in this way, and says instead whether they are over 13, 16 and 18 (`getPreferences` in `@atproto/pds` 0.7.3, read on 23 December 2026). Another server may do otherwise.

Neither can write anything. Like the other three they are kept out of `SCOPES`, so nobody who signed in before is sent back. The Blocks and mutes and Content warnings pages in Settings offer "Allow at" their server to someone whose sign-in doesn't have them, and pressing either asks for both, since every trip asks for `SIGN_IN_SCOPES`. Everyone else has them the next time they sign in.

On 23 and 24 December 2026 there was a third, for reading the person's Bluesky notifications. It went when the site stopped showing them ([docs/notifications.md](notifications.md#bluesky-notifications-until-24-december-2026)). A sign-in from those days still has it. Taking it out of the client metadata doesn't end one: the reference server checks what is asked for against the metadata when someone signs in, and not when it renews a sign-in (`@atproto/oauth-provider` 0.31.0, read on 24 December 2026). Another server may do otherwise.

What a person's server shows for these, from the reference PDS's own screen (`@atproto/oauth-provider-ui` 0.11.7, read the same day, not seen with a real account): a line headed "Bluesky" that says "Read your private preferences", or "Access specific parts of your Bluesky account and read your private preferences" with any of the boxes ticked. It says that for either of the two, so asking for both adds no more to it than one would, beside their rows in the table of methods.

Tried on 23 December 2026 in Chromium with the person's server stood in for, in a wide window in light and at a phone's width in dark: the sign-in screen, what the request asks for with the boxes ticked and with none, and the Content warnings page straight after, with made-up choices holding. A sign-in without the two wasn't sent back to sign in again, and "Allow at" on that page put it right. Not tried: a real account or a real server's screen, and mutes in the rooms after signing in this way, since the stand-in wasn't a member.

#### Growing the list

If the list in `SCOPES` grows in a later version, people who signed in before are asked to sign in again. Adding the whiteboard's two collections was such a change, and so were adding the settings space and adding `poll`, `ballot` and `question` for the polls and members' icebreaker questions, adding the Rainshare board, and adding the redth.at community with `blob:image/*`. A new space of the group's, or a new collection in one, is no longer such a change for anyone who signed in with `GROUP_SPACES`. The first collection added since is `tape`, on 24 December 2026: a sign-in from 22 December 2026 or later covers it, and one from before that day, which named each collection, is asked to sign in again. Being asked is said in the account menu, which proved too quiet that same day: the first tape was written from such a sign-in, or one a server treated as such, and refused. So the asking is also said where the new kind of record is written (the card Save brings up in Music, before anything is tried), and the line under a room's name, which says a write did not save, has a Sign in again button when the server's reason was a missing permission (`again` in `rooms.svelte.ts`, shown by `src/lib/ui/RoomNotice.svelte`). A later collection should say so where it is written, in the same way. A sign-in that asked for more than the list holds now is fine: what is checked (`coversSignIn` in `scope.ts`) is that it asked for every other scope in `SCOPES` and for the group's spaces one way or the other, not that it asked for exactly them. "Sign in again" (`account.signInAgain()`) asks for `SIGN_IN_SCOPES` and each optional part the sign-in already had, so it takes nothing away.

#### One permission for the group's spaces

Until 22 December 2026 signing in asked for the rooms, the Rainshare board and the redth.at community one by one, with every collection in each listed by name, and the Grain room asked for the pool later. A server's screen showed a line for each, and every new space or kind of record sent everyone back to sign in again. Now it asks once, for every space whose authority is the group, as people who work on atproto suggested.

- **It has to say `collection=*`.** Left out, a permission takes its collections from the space type's lexicon, and a permission for every type (`space:*`) has none, so a server running the reference code grants reading and no writing (`SpacePermission` in `@atproto/oauth-scopes` 0.6.0, tried on its own).
- **It is wider in one way.** It covers any kind of record in any of the group's spaces, its meta and members spaces included, where the old list named each. The group's own policies still say who may read and write in each space, it reaches no other group's spaces and none of the person's own, and it has no `manage`, so it can't make, change or delete a space.
- **Nobody was sent back to sign in again for it.** A sign-in from before that named the spaces the site needs (`NEEDED_SPACES` in `config.ts`) still counts. It gets the one permission the next time it signs in for any reason. A new space or collection the site can't do without goes in `NEEDED_SPACES`, and then only those older sign-ins are asked again.
- **What was tried:** on 22 December 2026 eurosky.social's server took the request for it, up to the page where an account is made. Not tried yet: agreeing to it with a real account, reading and writing in the spaces with what a server then grants, and how each server's screen words it.

`MODERATE_SCOPES`, for acting as the group, still names its spaces and the one collection it writes there.

#### The Bluesky parts

Each is asked for only if its box is left ticked at sign-in, or later, the first time the person wants it. Until then the site does nothing on Bluesky as them but [the two reads above](#two-reads-on-bluesky). The client metadata lists them all (`ALL_SCOPE`).

Liking and reposting, `REACT_SCOPES`:

- `repo:app.bsky.feed.like` and `repo:app.bsky.feed.repost`, to create and delete: liking and reposting from the Feed, and taking either back. These go to the person's own Bluesky repo, not to the group's space.
- Two `rpc:` permissions at Bluesky's AppView (`did:web:api.bsky.app#bsky_appview`) only: `app.bsky.feed.getPosts` and `app.bsky.feed.getPostThread`. The Feed reads posts through the person's own server with these, so it knows what they have liked and reposted, and whom they mute or block. They come with liking because liking without them could like a post twice. Without them, the Feed reads the public API, as it does for someone signed out, so posts from accounts they mute or block are not hidden.

Following and blocking, `FOLLOW_SCOPES`:

- Two `repo:` permissions, `repo:app.bsky.graph.follow?action=create&action=delete` and the same for `app.bsky.graph.block`: making and deleting their own follows and blocks, not updating them.
- One more `rpc:` permission, `app.bsky.actor.getProfile` at Bluesky's AppView only (`did:web:api.bsky.app#bsky_appview`), for who they know in common with an account.

Bluesky publishes permission sets that cover follows and blocks (`app.bsky.authFullApp`, and `app.bsky.authManageModeration` for blocks), but each also grants things the site has no use for, such as rewriting Bluesky preferences, so the site asks for these two and the profile read one by one.

`account.reacting` and `account.following` are `yes`, `no` or `unknown`, read from the granted scope like `account.posting` (`grantsReacting` and `grantsFollowing` in `scope.ts`, each needing every scope in its set). A sign-in from before these were optional asked for them all, so it reads as `yes` for both and nobody was sent back to sign in. When `reacting` is `no`, pressing like or repost opens a box over the Feed with "Allow at bsky.social", and the side column says liking is off, with the same button. When `following` is `no`, the Follow and Block buttons are off, and an account's page, the Map's panel and the top of the Directory say so with an "Allow at bsky.social" button. Either button signs in again asking for the part and everything the sign-in already has. A like, repost, follow or block refused for want of the scope (`ScopeMissing` and the like) turns the part to `no`, so the button appears.

Posting to Bluesky needs two more, `POST_SCOPES` in the same file:

- `repo:app.bsky.feed.post`, with no `action`, which [the permission spec](https://atproto.com/specs/permission) reads as create, update and delete. So it covers editing and deleting all of the person's posts, not only those made from this site. The Feed's Reply, Quote, Edit and Delete need it too. Likes and reposts are in `REACT_SCOPES`, follows and blocks in `FOLLOW_SCOPES`, and the profile isn't asked for.
- `blob:image/*`: upload pictures, for a post's pictures and a link card's.

Signing in asks for them only when the posting box is left ticked. Otherwise the composer asks the first time someone posts (below), so a person who never posts need never grant them, and adding them did not send everyone who had signed in back to sign in again. The client metadata names all of them (`ALL_SCOPE`), because a server refuses a sign-in that asks for a scope the metadata does not list. A sign-in granted only `repo:app.bsky.feed.post?action=create`, as an earlier version of this branch asked, counts as not allowed to post, so the composer asks again.

Publishing an Aturi client declaration needs one more, `DECLARE_SCOPES`: `repo:to.aturi.client.declaration?action=create&action=update`. It is never asked for at sign-in, only when someone presses Publish on the Links page in Settings ([below](#the-aturi-declaration)). Deleting the record is left out; that is done on Aturi. Asking for it keeps what was granted already, so allowing it doesn't take posting away, and allowing posting afterwards doesn't take it away either. `ALL_SCOPE` lists it too. Like the posting scopes, adding it sent no one back to sign in again.

One more is asked for the same way, when first wanted, and `ALL_SCOPE` lists it ([docs/notifications.md](notifications.md)). `ANNOUNCE_SCOPES`, `repo:net.simcluster.announcement?action=create&action=delete`, is asked of an announcer the first time they post an announcement. It keeps whatever else was granted.

Filing an issue from the Tangled room asks for `FILE_SCOPES`, the first time someone files one ([docs/tangled.md](tangled.md)): `rpc:com.atproto.repo.createRecord?aud=*`, so the person's server will give the site a token for writing the issue on the knot that keeps the site's repository, and `repo:org.tangled.graph.attestation?action=create`, for the note in their own account that the issue is theirs. The first is wider than it looks: `aud=*` lets the site ask the person's server for a token to create a record at any service, not only Tangled's knot. The permission spec allows an exact audience only as a DID with a service fragment (the repository's would be `did:plc:6gj2qshlv56npwpdjeeg5d7k#atproto_pds`), while the knot takes tokens addressed to the repository's bare DID, which is what Tangled's own site asks for, under `aud=*`. Whether a server would issue a bare-DID token under a permission that names the fragment wasn't tried, so the site asks for what Tangled's site does. It only ever asks for a token addressed to the one repository's DID. Like the others, it keeps what was granted already, and `ALL_SCOPE` lists both.

Acting for the group asks for `MODERATE_SCOPES`, in a second sign-in, to the group's own account ([Moderation](#acting-as-the-group)). They are never part of a person's own sign-in. `ALL_SCOPE` lists them all the same, because the client metadata has to name every scope the site asks any server for.

The Grain room needs `PHOTO_SCOPES`: `GROUP_SPACES`, which covers the group's Grain pool, and `blob:image/*` for uploading pictures ([The permission](#the-permission)). Signing in asks for both, so only someone who signed in before `GROUP_SPACES` is asked, the first time they open the room. It keeps what was granted already. Posting asks for the same `blob:` scope, so `ALL_SCOPE` holds each scope once.

## The group

`src/lib/atproto/group.svelte.ts` talks to the group host in two ways:

- Signed out: `org.atgrp.internal.getGroup` with no credentials, for the group's name, description, join policy and rules.
- Signed in: the same method and the others above with **service auth**. The person's own server signs a token that lasts five minutes, for one method and for the host's `did:web:canopy.site#atgrp` service, and the browser sends it to the host. Tokens are kept in memory per method until they are close to expiring.

Joining, cancelling and leaving use the spec's own methods (`org.atgrp.requestJoin`, `cancelJoinRequest`, `leaveGroup`). The `org.atgrp.internal.*` methods are the reference group host's, not part of the spec; they are what canopy.site answers today, checked against group host 0.14.0, and another host may not have them.

Membership has two sides. The group writes a membership record, which is what grants roles. The member writes a confirmation (`org.atgrp.confirmation`, key `self`) into their own repo in the group's members space. The site writes the confirmation when someone is admitted, offers a button to write it if the group added them without one, and deletes it when they leave.

A member's browser reads the member list once a visit (`group.loadMembers`, with `listMembers`), for the names in the rooms. If that fails it is tried again after 5 seconds, then after twice as long each time, up to a minute. The Directory uses the same list to put a seal on the accounts that have joined and to filter by it, so only a member sees those. Whether the host lists someone who was admitted but hasn't written their confirmation yet is the host's to decide; the site shows whoever `listMembers` returns.

Admitting, inviting, roles and rules are not in the site. They stay in Canopy's console. Reports, hiding things in the rooms and putting a member out are in the site's back room, for admins and moderators ([Moderation](#moderation)).

### Who gets in first

For now the group takes members by invitation, and its admins invite every account with the simcluster or simfriends label in the saved list the Directory reads (`INVITED_TIERS` in `src/lib/site.ts`). They do that in Canopy's console; the site sends no invitations. Only the admin role can invite (as of 20 December 2026 the member and moderator roles have no `invite` action), so the site doesn't tell anyone to ask a member for one. Invitations follow the label, so for anyone without one, the Group page, the sign-in screen and the About page say how the label is come by: being part of the scene, following people in it and talking with them. Since 22 December 2026 those three, and the note on a locked room, say that the label comes from how deep an account sits in the web of mutual follows, and that no number of followers earns it. Since 23 December 2026 none of them says who invitations go to. They say that the private rooms are for people in the simcluster or simfriends, so that being inside is what opens them, and an invitation is only how it reaches someone. Until 22 December the three short ones said the labels came from who follows whom, and on the About page the 20 labelled followers that put an account in the pool could be read as what the label takes.

The Group page tells the same cases apart for someone who isn't invited: with a label in `INVITED_TIERS`, that their invitation hasn't arrived, with a link to their card; without one, how the label is worked out, with links to the About page's section on it and to the Directory. Under the group's own line the page also says what the group is not, to everyone: "The group is this hangout's own. Nobody has to be in it to be part of the simcluster." (`GROUP_STANDING` in `src/lib/site.ts`). The screen that offers an invitation after signing in says the same.

### How close someone is to the labels

Since 23 December 2026 the Group page has a card for anyone signed in, "How close you are to the simcluster". The labeler @mods.ver.ooo scores accounts for each of its labels, from -1 to 1, and at 0 or above the account has the label. The card shows the person their own for simcluster and simfriends, as one picture with the numbers beside it.

- **Where it shows.** It is mostly for someone who signs in, isn't invited, and wants to know how far off they are. So the screen that greets them ("Hey, glad you're here", [above](#what-someone-sees-when-they-sign-in)) has the picture and a few words under it, as they come back from signing in and not again after. Someone with a label isn't shown it there, since an invitation is meant for them: neither someone in the saved list nor someone whose scores give them a label they came by since. Both are told "Your invitation hasn't arrived yet". The Group page's card is for anyone who wants to look later, members too, and has the numbers.
- **Asking.** The method is `ooo.ver.mods.temp.getScores`, whose lexicon the labeler publishes in its own repo. It answers a person about themselves only, so the question goes through their own server with `atproto-proxy`, signed as them, and names their DID alone. It needs a permission, so to be ready on that first screen every sign-in asks for it, with what the group needs and with no box of its own ([What signing in asks for](#what-signing-in-asks-for)). Having it is not using it: the labeler is asked when the Group page is open, or when the greeting is up for someone who isn't on the saved list. Someone who signed in before it was asked for, or whose server left it out, has "Allow at" their server on the Group page's card, and coming back from that doesn't bring the greeting up again.
- **The picture.** The two labels are two lines across one depth, so they are drawn as two rings, simcluster's inside simfriends', with the person's disc as far in as their scores put it. Inside simcluster's line and outside simfriends', one score is the way in; between the two lines, both are (`distanceOf` in `rings.ts`). The disc keeps clear of the lines, so which side it is on can be seen however near the score is to 0. For someone outside both, a padlock stands on the outer line beside them, since the members' rooms are for people inside it. The lines' names stand at the top, or at the foot when the person is up there.
- **The Map in it.** The dots are the accounts on the Map, in its colours, on the side they have there: solid inside simcluster's line, hollow between the two. The Map isn't used as it is because it doesn't show depth. In the list of 19 December 2026 both labels are found in all three communities, and of a simcluster and a simfriends account taken at random, the simcluster one is nearer the Map's middle 69% of the time, where 50% would be chance. How deep a dot sits inside its ring means nothing, since the site has nobody's score but the person's own, and the dots name nobody.
- **Which side they are on.** Someone on the Map keeps their side of it. Anyone else is on the side their mutuals there lean to, or with none, the accounts there they follow or are followed by. That is read as the Directory reads it (`src/lib/relations/`): from Bluesky's public AppView, signed out, 18 calls for the 537 accounts, and only when they are to be put in the picture. Tried on the 537 themselves, each placed by its mutuals alone, half came within 25 degrees of their own place in the picture and nine in ten within 50. If it can't be read, the disc comes in from the lower right.
- **Keeping.** The answer is held while the page is open. It isn't kept in the browser, written to a record or shown to anyone else.
- **What is shown.** Someone over simcluster's line sees that score alone, since the labeler gives an account one of the two labels, by its depth. The scores for its other labels (the neighbourhoods and `phd`) come in the same answer and are left alone. The method's lexicon says it scores the accounts in the simcluster's follow graph, so someone further out can have no score. They are outside both labels all the same, so they are shown at the edge of the picture, and told that is why. Someone on the saved list without a score had a label then, so they aren't put anywhere: the rings are drawn without them, and they are told there is no score yet. If the labeler can't be asked, the greeting has the rings without the person, and the card a button to try again. An answer in a shape the site doesn't know reads as a failure with "Try again", not as having no score: `temp` in the method's name means its shape may change.
- **What the group's account could do.** The labeler also lets the group's own account ask about anyone, and list every score (`ooo.ver.mods.temp.listScores`). The site uses neither.

`src/lib/closeness/` has it: `closeness.ts` reads the answer (pure, tested), `closeness.svelte.ts` asks (tested against a stand-in server), `rings.ts` works out the picture (pure, tested), `Rings.svelte` draws it, `picture.svelte.ts` reads what it is made from, `Closeness.svelte` is the card and `Newcomer.svelte` the greeting. Someone can be over a line and not in the Directory, whose saved list is from 19 December 2026. Then the greeting and the "You" card on the Group page go by the scores (`scores.tier`), and tell them an invitation is meant for them. Whoever sends the invitations has to know of them, which the saved list doesn't tell.

Tried in Chromium on 23 December 2026 with the account, its server and who it follows stood in for: each way the scores can fall, no score, a failure, and without the permission, on the Group page and on the greeting, some in a wide window and some at a phone's width, in light and in dark. The reference code for scopes (`@atproto/oauth-scopes` 0.6.0) reads the permission as asking for that one method at that one service. The same day a real account signed in on the live site: its server allowed the permission and passed the question on, and the labeler answered with no score for it. That is one account, so how many newcomers have none isn't known. Not tried: a real account with a score, or every kind of server.

### Guests

The group can also ask in someone who carries neither label. They hold two roles: `member`, which is what every space's policy names and so what opens the rooms, and `guest`, which grants nothing and tells the site how they came. The site reads the role from the host's answers, as it does the others: `getGroup` for the person signed in and `listMembers` for everyone else (`src/lib/atproto/guests.ts`, which has tests). Someone on the saved list can be a guest too, if they are given the role.

What a guest gets that differs:

- a guest pass in place of a badge, on the welcome screen;
- their card in small in the account menu, the overview and the Group page (`src/lib/ui/YourCard.svelte`) made out as a guest's: "Guest pass" on its band, "Guest" on the seal where a member's says Member;
- words of their own on the Group page and in Crossings;
- "Guest" on the card their name opens, and on the one their disc opens on Home.

The rooms themselves are the same for them as for any member. The Directory's list, the Map, the Feed, the Listening room and Crossings' teams are all drawn from the labelled accounts, so a guest without a label is in none of them.

The Directory doesn't show guests. A guest has no page of their own at `/directory/<handle>`, because those pages are written when the site is built and anyone can read them, and who is in the group is for members to know. Where a name or a disc would lead to a page in the Directory, a guest without one is treated as any other member without one: the link goes to their profile in the app the visitor reads Bluesky with. Guests' names and pictures come from their own servers, as every member's do in the rooms.

From 22 to 24 December 2026 the Directory had a third tab for members, Guests (`/directory/guests`), with every guest's pass on it, and those links went there. It was taken out for the time being. The commit that did it, "Directory: no Guests tab", has all of it, for whoever puts it back.

The role itself was made on 22 December 2026, with the group tools' `role_set`: id `guest`, no permissions, and not the default. To make someone a guest, in Canopy's console:

1. Invite them. An invitation can't name a role (`org.atgrp.invite` holds two dates and a note), so accepting it makes them a plain member.
2. Once they have joined, give them `guest` as well, and keep `member`: without it the rooms shut to them.

Between the two the site has only the saved list to go by. So while the group is invite-only, someone invited who isn't on the list is invited "as a guest", and is handed a guest pass when they join. After that only the role counts, and until they have it they show as a member. A list that didn't load makes nobody a guest.

Whether the host lets a role be given to someone who hasn't accepted yet isn't known: it hasn't been tried.

### What someone sees when they sign in

Coming back from signing in, the site asks the group host where the person stands and tells them once, in a screen over the page they started from. The screen is `src/lib/ui/Arrival.svelte`; which one it shows, and when, is `src/lib/atproto/arrival.ts`, which has tests.

| Where they stand                                                                   | Screen                                                                                | What they can do                              | What it writes                                                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------ |
| A member who has confirmed                                                         | None: the rooms are open                                                              |                                               |                                                                                |
| Invited                                                                            | You’re invited, with the note sent                                                    | Accept and join, or not now                   | `requestJoin`, which the host answers by admitting them; then the confirmation |
| Just joined, wherever they joined from                                             | You’re in, with their badge or pass                                                   | Enter, or go to the chat                      |                                                                                |
| A member without a confirmation                                                    | One more step                                                                         | Confirm, or later                             | The confirmation                                                               |
| Asked to join, waiting                                                             | Your request is waiting                                                               | OK, or the group page                         |                                                                                |
| Not invited, with a label in `INVITED_TIERS`, in the saved list or by their scores | Your invitation hasn’t arrived yet                                                    | Look around, see their card                   |                                                                                |
| Not invited, without one                                                           | Hey, glad you’re here, with [how close they are](#how-close-someone-is-to-the-labels) | Look around, read how it works                |                                                                                |
| Not invited, in a group open to all, or that asks                                  | Come on in / Want to join?                                                            | Join (open), or ask to join on the group page | For open: `requestJoin`, then the confirmation                                 |
| The host could not be asked                                                        | We couldn’t check your membership                                                     | Try again                                     |                                                                                |

The two rows about a label are for an invite-only group, as this one is now; the row after them is for a group open to all, or one that approves who joins, as its profile gives the policy. Only in an invite-only group does the screen need to know whether the person carries a label, and only then does it read the saved list, in the browser. An invitation waits for that list too, since it is worded for a [guest](#guests) when they aren't on it.

Someone who has just joined, or confirmed, is handed their badge on a screen of its own (`src/lib/ui/Welcome.svelte`), which fills the window. It opens out of the box the invitation was in. A slot feeds the badge out a push at a time, the badge drops and hangs, a light passes across it, and the words and Enter come up under it. Enter sends the badge to their disc among the site's tools while the paper parts down the middle onto the page they were on. On a phone, whose dock has no disc since 24 December 2026, it goes to the site's mark at the dock's end, which opens who they are there. The whole thing takes about three seconds and keeps nobody waiting: Enter has the focus from the start, a press anywhere else jumps to the badge handed over, and Escape goes in. Where a device asks for less motion nothing moves, and the badge is there with Enter under it. They see it wherever they joined from (this screen, a locked room, the Group page), which is what `group.welcome` is for.

The badge (`src/lib/directory/Badge.svelte`) is their card from the Directory in small. The number, the label and the colour along the top are from the saved list, the picture and the name are Bluesky's, and the day is the day they joined. Someone the saved list does not hold gets a badge with no number and no label, edged in ink. A [guest](#guests) gets a guest pass, which is the same card with "Guest pass" where the number would be, "Good for: Every room" where the label would be, and a band of the palette's four inks along the top. The bars along its foot are worked out from their DID (`src/lib/directory/bars.ts`, which has tests); they are for show, and nothing reads them. In a window with little room the badge is smaller, and in a very short one it goes without the bars. If the words still reach past the foot of the window, Enter stays at the foot and the rest scrolls under it.

Someone who confirmed before there was a welcome is handed their badge the next time they are on the site, signed in. When a member who has confirmed opens the site in a browser where they have not had the welcome, the site reads their confirmation from their own account (`com.atproto.space.getRecord`, which the participation set allows for that one collection) to see when it was written. If that was before `WELCOME_SINCE` in `src/lib/atproto/arrival.ts`, they get the welcome, with words that say why it is late ("Here’s your badge") and the day they did join on the badge. If the confirmation cannot be read they get it as well, with no day on the badge. Having had it is remembered in that browser (`simcluster:seen` in localStorage, the same list the other screens use), so it shows once in each browser they use. Someone who joined after the welcome went live had it then, and is not shown it again on another device. All of this stops on `WELCOME_OWED_UNTIL` (1 March 2027), after which the two dates and what reads them can come out.

The welcome was looked at in a browser with the group's answers stood in for: at desktop and phone sizes, light and dark, with a mouse, a keyboard and less motion asked for. It has not been seen with a real account joining, and reading a confirmation back has not been tried against a real server; who is owed the late welcome has tests (`arrival.test.ts`).

Guests were looked at the same way on 22 December 2026, in Chromium with the group's answers stood in for: the invitation, the confirmation, the welcome with its pass, the account menu, the Group page, Crossings and a guest's name card, wide in light, and the welcome at a phone's size in dark. The card on Home was drawn on its own, not opened from the floor. The group's first guest was given the role that same day, and the site has shown them to a member as a guest. What it looks like signed in as one hasn't been seen with a real account. On 24 December 2026, after the Guests tab was taken out, the Directory's tabs and a guest's name card were looked at again with a guest stood in for, wide in light and at a phone's size in dark.

Someone already signed in when they open the site (the session this browser keeps) sees the screen only for what waits on them: an invitation, or a membership to confirm. Putting it away is remembered in this browser (`simcluster:seen` in localStorage), so it comes back for a new invitation, or the next time they sign in, and not on every visit. The invitation stays on offer elsewhere: a locked room shows it with Accept and join, the note in the corner of Home and the account menu point to it, and the Group page has it with Turn it down.

A member who has confirmed, and was one the last time this browser asked, is taken as one as soon as the page opens, while the host is asked again ([Opening](#opening-and-what-the-browser-keeps)). So the rooms don't wait for the host's answer, and "We couldn't check your membership" is for someone this browser doesn't remember.

Two things about the host that this relies on, read in the reference group host's code (`group_join.rs` and `group_invites.rs`, as of 9 December 2026; canopy.site may run a later version):

- `getActorInvites` gives no invite URI, so the site calls `requestJoin` without one. The host then redeems the invitation waiting for the caller, whatever the join policy.
- An invitation is written into the invitee's inbox space, but the host keeps its own list, which is what `getActorInvites` reads and `requestJoin` redeems. So someone whose server has no inbox space yet can still be invited and accept here.

## The rooms

### Records

The lexicons are JSON files in `lexicons/net/simcluster/`, and `npm run lexicons` turns them into the schemas in `src/lib/lexicons/` (generated, not edited by hand).

| Collection   | Key             | What it holds                                                                                                                                                                                                                                  |
| ------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `message`    | TID             | A chat line. `channel` names the room whose channel it is in, and is left out for the Chat room's own. `parent` is the URI of a line it replies to. `images` is up to four pictures that go with it, and `labels` any content warning on them. |
| `thread`     | TID             | A forum thread. No longer written.                                                                                                                                                                                                             |
| `reply`      | TID             | A forum reply, a comment on a poll or a reply to an icebreaker answer: `thread` is the thread's, poll's or answer's URI, `parent` any reply it answers.                                                                                        |
| `experiment` | TID             | A project in the Lab. No longer used.                                                                                                                                                                                                          |
| `vote`       | TID             | With `emoji`, a reaction to a chat line, thread, reply or icebreaker answer, which `subject` names. Without one, an upvote in the Lab.                                                                                                         |
| `score`      | TID             | An arcade score, an integer: circle in tenths of a percent, numbers in digits, typing in words a minute (`mode` says how it was played), else in ms.                                                                                           |
| `answer`     | the question id | An icebreaker answer. One a question: answering again replaces it. For a member's question, `question` is its URI.                                                                                                                             |
| `question`   | TID             | An icebreaker question a member has added to the rotation.                                                                                                                                                                                     |
| `poll`       | TID             | A poll: its question, two to ten answers, how people vote, who sees the results while it is open, and when it closes.                                                                                                                          |
| `ballot`     | TID             | A vote in a poll: `poll` is the poll's URI, `choice` an answer's place in the list, and `more` any further answers.                                                                                                                            |
| `presence`   | `self`          | Which room someone is in, when they last said so, and their status if they have set one.                                                                                                                                                       |
| `drawing`    | TID             | Up to 64 whiteboard strokes, sent together.                                                                                                                                                                                                    |
| `note`       | TID             | A sticky note on the whiteboard: its words, where it is, its colour.                                                                                                                                                                           |
| `tape`       | TID             | A tape on the group's shelf in Create: a loop's tempo, key, scale and length, and up to eight tracks of notes. `from` is the URI of the tape it was made from. Added on 24 December 2026.                                                      |

The space type `net.simcluster.rooms` lists all fourteen.

The namespace, `net.simcluster`, is the group's domain, simcluster.net, reversed. Records keep the name they were written under, so it should stay put once members have written to the rooms. (Changing it means renaming the files and ids in `lexicons/`, changing `NS` in `src/lib/atproto/config.ts`, running `npm run lexicons`, and making a new rooms space of the new type.)

Publishing the lexicons is optional, since the sign-in scopes name the collections. To publish them, the account that should own the namespace writes each schema as a `com.atproto.lexicon.schema` record (record key: the NSID), and a DNS TXT record at `_lexicon.simcluster.net` with the value `did=<that account's DID>` points to it.

### Reading

There is no live stream of a space to a browser yet. `src/lib/atproto/rooms.svelte.ts` polls instead, with `@atproto/lex-space`:

1. Ask the group's host for the writer set, from a cursor, which lists only the repos that changed since the last time.
2. Pull each changed repo from its owner's server: the whole repo the first time (checked against its latest commit), and only the changes after that.

It asks every 2 seconds while a channel of chat is on the screen (the Chat room, or a room's chat open over it) or someone is at the whiteboard, every 20 seconds elsewhere, and once a minute in a tab that is out of view, so that its title and its notices can say what is new ([notifications.md](notifications.md#in-the-browsers-tab)). Until 22 December 2026 it was every 5 seconds in the chat, and until 23 December a tab out of view didn't ask at all. Nothing is said of where a member is from a tab out of view, and nothing in one counts as read. When the host doesn't answer, the wait goes up to 10 seconds and then doubles, to a minute at most. The host takes 3,000 requests in five minutes from one internet address (`limits.rs` in its source, version 0.15.0), and a chat left open makes about 150 of them, so some 20 people with the chat open on one connection could reach it, at a meetup say. Their rooms would then say they can't be read just now, and try again. One member's server being down does not hold up anyone else's records (below).

A round reads the members' servers sixteen at a time (`src/lib/atproto/lanes.ts`), those written to last first. It was eight until 23 December 2026: each member's server is somewhere of its own, so none of them is asked for much, and on a first visit most of the wait was servers waiting their turn. The group's host has 20 seconds to answer. A member's server that hasn't answered in 5 seconds is no longer waited for: the round goes on without it, and what it sends shows if it comes. After 45 seconds it counts as having failed. One that failed is tried again at the next round, and if it fails again, after 30 seconds, then twice as long each time, up to ten minutes. The rooms and the spaces that open in a room of their own (redthat, Grain, Rainshare) all read this way, through `src/lib/atproto/copy.ts`, and share one lookup of where each member's server is (`resolver.ts`, `servers.ts`), so a DID document is fetched once a visit. Faces and blocks go through the same lookup. Until 23 December 2026 they had one of their own, which asked `plc.directory` at a slightly different address, so a first visit fetched most members' documents twice. As soon as the host has said who has written, all of their servers are looked up together, 24 at a time, and not one by one as each is read.

If the code for the rooms doesn't load, it is fetched again after 5 seconds, then after twice as long each time, up to a minute, and the rooms show bones until it comes (`src/lib/atproto/until-loaded.ts`). The spaces that open in a room of their own do the same, and so does the settings space: what someone chooses in Settings meanwhile is kept, and saved once its code is there.

Every record read is checked against its lexicon before it is shown. Dates later than now are shown as now. Scores outside a game's range are dropped, and so are Typing speed scores with a `mode` the site doesn't know; one with no `mode` is from before there were any, and counts as `words`. All of this lives in `src/lib/atproto/records.ts`, which makes no requests and has tests.

Names and pictures come from each member's own profile record, read from their own server (`src/lib/atproto/faces.ts` and `faces.svelte.ts`). The rooms do not look members up on Bluesky's AppView, because that would tell Bluesky's public API who is in a members-only group. For each member the page is showing, the browser reads their DID document (from `plc.directory`, or from their domain for `did:web`), then `app.bsky.actor.profile` with key `self` from their server with `com.atproto.repo.getRecord`, and shows the picture straight from their server with `com.atproto.sync.getBlob`. So `plc.directory` sees which accounts' documents a member's browser asks for, and each member's server sees that their profile was read, but no one server sees the whole member list being looked up. If the browser already has someone's public Bluesky profile from the Directory or the Map, that is used instead and nothing more is asked.

A few things about this:

- A profile that carries the `!no-unauthenticated` self-label asks apps not to show the account to anyone signed out. Everyone in the rooms is signed in, so its name and picture are shown there, as the Feed's side does for signed-in members. Anywhere a face could reach someone signed out (an announcement's sender, say), it shows the handle from the group host's member list and initials instead. The Directory still lists such an account by handle only.
- The picture is the original the member uploaded, not a thumbnail, since thumbnails come from Bluesky's CDN. The one I tried was 1023 pixels square and 256 KB, for a disc 44 pixels across. Fine for a group of tens; a large group would want something smaller.
- Bluesky's own servers answer `getBlob` with a redirect to a storage address. I loaded one in Chromium in an `<img>` and it showed; servers run by others answer with the picture itself. `getRecord` and `plc.directory` both answer any origin (`access-control-allow-origin: *`), checked in December 2026.
- A member with no profile record, or whose server cannot be reached, is shown by handle and initials. Each member is read once a visit, six at a time. Until then the name and picture they had on the last visit stand in ([below](#opening-and-what-the-browser-keeps)).

The name shown is the display name from that profile, then the handle from the member list, then a shortened DID (`src/lib/atproto/names.svelte.ts`). The chat is the exception: a line, a pin and a reply there are signed with the handle (`handleName` in the same file), from the Bluesky profile when the browser has one and otherwise from the member list, and only fall back to the display name while neither has been read.

#### Scores at games made elsewhere

The Arcade also has games made and played on other sites, which it links out to. The first is @cee.wtf's I Love My Mysterious Fleshy Cube. Each saves its scores itself, as public records in the player's own account (`wtf.cee.cube.score` for the cube), not in the rooms space, so the site writes nothing for them and signing in asks for nothing more. `src/lib/arcade/elsewhere.ts` lists the games and says what their records mean, and `elsewhere.svelte.ts` reads them, only while the Arcade's front page is open or, in a wide window, the Arcade is the room picked on Home, whose card says who is top of the standings:

1. Ask a relay which accounts hold any records of that kind (`com.atproto.sync.listReposByCollection` at `bsky.network`, then `relay1.us-east.bsky.network`). It is asked only about the kind of record, so it learns nothing of who is in the group.
2. Read the records of the members among them, each from their own server, signed out. `plc.directory` and each server see what they see when the rooms read someone's face, and nobody is told the whole list. The member looking is always read, since a relay may not have heard of their first score yet.

They are read again when the member comes back to the tab, at most every ten seconds, since playing means leaving it. A record that doesn't fit is left out: another ending than the three the game has, or a time under a millisecond or over a day. So is anyone a block or a mute hides ([Blocks and mutes](#blocks-and-mutes)), and until their blocks are read a player isn't shown. The cube has a slime version too, and by its code (read on 23 December 2026) a finish in either is saved as the same kind of record, with nothing to say which it was. The game ranks desktop and mobile apart, and so there is a board for each. It didn't note which a finish was on until it could save scores, and a time from before then is saved with the device as `unknown`: that one is on neither board, and the game's cabinet tells whoever's it is.

The standings count both boards as they count every other, and the game as one game played. They are worked out from the rooms first, and these scores join them when they have been read, so Home's card says it is adding them up until then. If a relay can't be reached, the standings say that some may be missing, and Home's card leaves the standings out. What was read before stays, and still counts. If the relays have never answered, only the member's own scores have been read, since those are read whatever a relay says, so the game is left out of the standings and its cabinet names no leader and gives the member no place (`sure` in `elsewhere.svelte.ts`): one score read alone would otherwise come first on every board. The scores don't count in what is new in each room or in the notifications, since those are worked out from the rooms alone, on every page.

### Opening, and what the browser keeps

Each member's records are on that member's own server, so a first visit asks as many servers as there are people who have written. They answer in no particular order. Before 21 December 2026 the page showed each answer as it came, so lines turned up out of order, a room could say nothing had been said in it while it was still being read, and people's names went from a DID to a handle to a name. Three things changed.

**The rooms open whole.** `src/lib/atproto/opening.svelte.ts` keeps a space shut, with the page showing its bones, until it has been read through, it is known of everyone who has written in it whether a block hides them, and there are names to call people by. The last two are waited for 5 seconds at most, counted from when the host says who has written, since everyone's blocks are read from then on; when reading the space took longer than that, they get one more second. If nobody's server could be read, the room says so and tries again. After about two seconds of bones a note says how many members have been read, and of how many ([docs/interface.md](interface.md#waiting)).

**It does not open with most people missing.** Those 5 seconds are for a few slow servers. While more than half of the people who have written are missing, because their records haven't been read or it isn't known yet whether a block hides them, the space stays shut, for 15 seconds at most. Before 22 December 2026 it opened after 5 whoever was missing. A member who blocks with a moderation list could then find only what they had written themselves, with nothing to say that the rest was on its way: nobody's blocks were settled until everyone the member follows had been read, 100 at a time. Now only the people on such a list wait for that ([below](#blocks-and-mutes)). Once a space is open, a line under the room's name says how many members' things are still to come. It counts those the space opened without, until each has come, has turned out to be hidden, or has a server that failed. A visit that ended with most people unread is not kept as something to open the next one on.

**The browser keeps a copy between visits.** `src/lib/atproto/saved.ts` keeps, in IndexedDB (`simcluster-saved`):

- every member's records in the rooms space and, once they have been opened, in the redth.at, Grain and Rainshare spaces, as last read, with how far each repo had been read;
- what was read of the members' blocks, their lists and the member's own follows and mutes, so it is known from the start who is hidden;
- the members' handles, and the names and picture addresses of those the pages have shown;
- that the group had the person as a member who has confirmed, with their roles, as its host last said.

On the next visit the rooms open from that copy as soon as the page has their code, on the group's word from the last visit that the person is a member (`src/lib/atproto/standing.ts`, kept with the copy). Since 24 December 2026 they don't wait for the sign-in to be picked up either ([How long a sign-in lasts](#how-long-a-sign-in-lasts)). The host is asked again as soon as it has been, as it is on every visit, and its answer is the one that counts when it comes. Until 23 December 2026 the rooms waited for that answer, which was about a second of bones with everything to show already in the browser. Meanwhile the host is asked for the whole list of writers, which is one request and no longer waits for the copy to be brought back, and only the repos that have changed since are asked for what is new. What changed is gathered for a second and a half at most, so that it shows together. Nothing counts as new until that is done.

What going by the last visit means:

- Someone the group has removed since their last visit sees the rooms as their browser kept them until the host answers, about a second with the servers stood in for. Then the rooms lock and the copy is deleted, with the names and faces that were kept beside it. Nothing they see in that second is new to them: it was in their browser already. The host gives a removed member no credential, so nothing written since can reach them, and what they write is refused.
- Someone whose sign-in has run out since their last visit sees the rooms as their browser kept them until the library finds that out, which takes as long as picking the sign-in up would have. Then they show as signed out and the copy is deleted. As with someone removed, nothing they see in that moment is new to them, and without a session nothing more can be read or written.
- If the host can't be reached, a member it remembers keeps the rooms open on the copy, and the host is asked again after 5 seconds, then twice as long each time, up to a minute. Before, they got "We couldn't check your membership" over rooms their browser held. Only a host that can't be reached, or answers with a failure of its own (500 and up), is passed over like this. An answer that refuses the person shuts the rooms as it always did.
- Only a member who has confirmed is remembered. An invitation, a request that is waiting and a membership still to confirm are asked for each time, so those screens never show from memory.
- A first visit on a device has nothing to go by and waits for the host, as before.

The rooms' code and the address of the group's host are both fetched as soon as the page knows a sign-in is kept, before the sign-in has been picked up (`expect` in `src/lib/data/store.svelte.ts`), so neither is waited for afterwards.

Whose copy it is, is written in `localStorage` (`simcluster:saved`), and it is used for nobody else. It is deleted when they sign out, when their sign-in runs out, and when the group's host says they are no longer a member. If the tab closes before that is finished, the next visit finishes it. A copy not used for 30 days is thrown away and read again. The credential a space is read with is never kept. Records from the copy go through the same checks in `records.ts` as records from a server. Where IndexedDB or `localStorage` can't be used, nothing is kept and every visit is a first one. The Settings page tells members that the copy is there, under "Only in this browser".

**A first visit asks the group's host for all of it.** With no copy to open from, `src/lib/atproto/whole.ts` asks the host for what it has of the space while the members' own servers are being read. The host keeps an index of each of its spaces for its own pages, and `org.atgrp.internal.listSpaceRecords` lists it, 100 records at a time. The rooms take 15 requests at once, one for each kind of record and one for the group's labels, and more where a kind has over 100.

**The newest comes first.** Before each page the host looks for anything new on the writers' servers, one after another, for up to 5 seconds, and a page can be asked for only once the one before it has come. So with a member's server that never answers, a list costs up to 5 seconds for every hundred records, and a thousand lines of chat could take most of a minute. Until this changed, the rooms waited for the end of every list, and often opened the old way instead. Now the newest page of every kind is asked for at once, which is one wait for all of them, and each older page is put in as it comes:

- The Chat room opens on the newest lines. Older ones go in above without moving what is being read, and don't count as new.
- A room that ranks, counts or lists things stays shut until the lists it needs are complete (`NEEDS` in `whole.ts`), or every member's own server has been read or tried, or 15 seconds have gone by: the Arcade for scores, Polls for polls, votes and replies, the whiteboard for drawings and notes, and so on. If it opens without all of them, the line under its name counts the people it may have only part of as well as those it has nothing of.
- The group's labels are read to the end before anything shows, so nothing the group has hidden turns up for a moment.
- Reactions are waited for by no room, so an older line can show fewer than it has until the rest come.
- What comes after the rooms have opened is gathered and shown every second and a half, and a room that was waiting opens with the end of its list in it.
- If a member's own server hasn't answered by the time the others have, the host is still listened to, so what they wrote shows. If the host fails part of the way, what it had sent stays, and the members' servers give the rest. What the host said doesn't count towards a copy worth keeping: a visit that ended with most servers unread asks the host again the next time.

- The members' own servers are read all the same. What each one sends takes the place of what the host said, and only that is kept in the browser. The host's word can't be checked against a member's own signature, and doesn't say how far into a repo it goes, so the next visit couldn't start from it.
- The host checks on every call that the person may read the space. It learns that they opened it, which it already did from being asked who has written. Records it lists go through the same checks as any others.
- It leaves out what the group has taken down, and a member whose server is down is still in it, as the host last read them.
- The host's wait is not something the site can shorten. With one server that never answers, a first visit still takes about 5 seconds for the first page. That could be mended only in the host's software, by not looking again before the second page and those after it, and by reading the writers' servers side by side.
- The method belongs to the group host's software ([group-host](https://github.com/bluesky-social/group-host), read at version 0.15.0) and not to the Atmosphere Groups spec, so it could change or go, and a group hosted elsewhere may not have it.
- The browser's console says how long each part took: "Rooms: newest 306 records from the group's host, after 550 ms", "Rooms: all 1556 records from the group's host", and "Rooms: read from 46 of 47 members' own servers", each with its own time.

**The console says when each step was reached**, on every visit, counted from when the page began (`src/lib/atproto/timing.ts`): "Sign-in: taken as this browser kept it", "Sign-in: picked up", "Group: a member, as this browser remembers from the last visit", "Rooms: shown, as this browser kept them from the last visit" (or "with the newest of what the group's host has", or "as the group's host has them", or "once every member's own server had been read"), "Group: the host says they are a member", and "Rooms: caught up with what has been written since". They are there so that a slow visit on a real connection can be read step by step, which the stand-ins can only guess at.

The redth.at, Grain and Rainshare spaces ask the host in the same way, but open only once all of it has come, since each is one page that shows the whole of its space.

What the copy means for a member:

- Something deleted, or hidden by the group, since their last visit can show for a moment, until the first round of the visit is done. So can the rooms themselves, to someone the group has removed since (above). The same goes for the writing of someone who has blocked them since: it shows until that person's blocks are read again, which is as the page opens if the last read was more than three minutes ago.
- The copy is on the device, unencrypted, in the site's own storage. Anyone who can use that browser profile could already open the rooms while the member is signed in. On a shared computer, signing out is what removes both.

### Writing

What a member writes shows straight away and is sent to their own server, which writes it into their repo in the space. If the server refuses, it is taken back and the room says why, and the words go back where they were written, unless something else has been written there since. When the answer to a write or a deletion doesn't come, the server is asked what it has, and if it went through, that counts. A read that was asked for before something was saved doesn't undo it. The polls, the icebreakers and the whiteboard keep refused words in `src/lib/forum/unsent.svelte.ts`, in memory only, so they are there on coming back to the room after leaving it, and are forgotten on signing out. A refused reply opens its box again without moving the caret, and a refused note waits while another note is being written. Writes to the same record go one after another: each waits up to five seconds for the one before it, and one that a newer one has replaced by then is not sent. Presence is rewritten when someone moves room, when they set, change or clear their status, and every 90 seconds while the tab is visible; anyone whose presence is more than four minutes old counts as gone. Before each presence write the tab asks whether it may still say where they are ([below](#hiding-where-you-are)), and while that is being asked a later move or status change doesn't start another write: the one being asked about says whatever is current once it may.

For a sense of cost, the reference PDS allows 5,000 points of space writes an hour (a create costs 3, an update 2, a delete 1). Presence uses about 80 of those an hour per open tab.

### Hiding where you are

A member can hide where they are for an hour, a day, a week, or until they show themselves again ("Always"), and show themselves again at any time. The same small control (`src/lib/settings/PresenceChoice.svelte`) is in every place they see themselves: the account menu among the site's tools, their own disc in a room's list of who is here, their row in the chat's "Here now", under the list of who is around on Home, their own ID card in the halls, and "Who sees where you are" on the Presence page in Settings. It says how things stand ("Hidden until 4:12 PM", say). The four lengths of time are joined edge to edge into one control, with "Hide" beside it where there is room and above it where not, so they read as one choice and not as four buttons like any others near them. Choosing a time while already hidden starts it over from then, and the words beside the control are then "Change how long". Under the list of who is around on Home, and at the foot of a room's list of who is here, it is folded into one row with the member's disc, their status and a tag saying Shown or Hidden (`src/lib/settings/Seen.svelte`), and unfolds when the row is pressed (`src/lib/settings/PresenceFold.svelte`). Since 22 December 2026 it is folded in the account menu too, into a row named Presence that wears the same tag and then the status, or when the hiding ends. Unfolded in any of these, it leaves out the line saying they are shown, since the row says so already, and keeps the line while they are hidden, for its Show me button.

The choice is `presence: "hidden"` in their preferences, with `presenceUntil` set to when it runs out, or left out for Always ([Settings](#settings)). When the time is up, each tab that is open sees it within half a minute (the site's clock ticks every 30 seconds) and says where they are again. Nothing is written for that: the record keeps the date that has gone by, and reads as shown. A tab that wasn't open when the time ran out shows them from the moment it opens.

While hidden:

- The tab writes no `presence` record, and deletes the one already there, from this visit or an earlier one. Other members stop seeing their disc at their next poll.
- Until the tab knows the choice, it writes nothing at all: not when the page opens, and not after signing in. It knows once it has read their settings space (below), or if this browser remembers the answer for that account from an earlier visit (`simcluster:presence:<did>` in `localStorage`).
- Before each presence write, the tab reads the settings space again if it last read it more than 30 seconds ago, so hiding on one device stops the others. A tab elsewhere that read the settings just before the change can write once more in that half minute. Each tab that knows the choice deletes the record on its next 90-second beat if it finds one, so a stray write does not last.
- They still see who else is around. Hiding is not traded for anything.
- It hides which room they are in, and their status ([below](#statuses)), which goes in the same record. Nothing else: their chat lines, threads, strokes and notes still carry their name, and the group's member list still lists them.

On their own screen, their disc stays on Home with a dashed outline and reads "you, hidden", so they can tell.

### Blocks and mutes

Members' Bluesky blocks hold in the rooms, both ways, as they do on Bluesky. If one member blocks another, or is blocked by them, directly or with a moderation list, neither sees the other in the rooms: where one wrote, the other sees a stub that says only that something is hidden because of a block, and neither one's disc is shown to the other, on Home, in a room, in the minimap or in "Here now". Mutes hold one way, if the member chooses (`mutes` in their preferences, [below](#where-they-are-kept)): what someone they mute wrote sits behind a stub with a Show button, and the muted person isn't told and still sees them. Hide is the default. Every sign-in since 23 December 2026 asks to see whom they mute; for one from before, nothing is hidden for a mute until the member allows it in Settings.

`src/lib/blocks/hidden.ts` decides who is hidden and what of the rooms goes with them (no requests, with tests), and `hidden.svelte.ts` reads what it decides from (tested against stand-in servers in `hidden.store.test.ts`). `rooms.svelte.ts` takes a `sight` function, which says of each author whether they are shown, stand behind a stub (`'block'` or `'mute'`), or aren't known yet (`'wait'`). It applies that with `screen` before anything else reads the rooms, so the chat, the forum, the whiteboard, polls, notifications and presence all see the same thing.

**Stubs.** A chat line (in any room's channel), thread, reply, poll, comment, or reply to an icebreaker answer by a hidden person keeps its place as a stub (`src/lib/blocks/Veiled.svelte`):

- Under a block it reads "A message hidden because of a block", or a thread, reply, poll or comment. It reads the same whoever blocked whom, so it doesn't tell either person which way the block goes. It does tell each of them that the other is writing in the rooms. The words and the author's name are taken out by `screen`, before any page reads the rooms, so neither is on the page or in the page's memory. Consecutive stubbed chat lines fold into one: "3 messages hidden because of a block".
- Under a mute it reads "A message from someone you mute", with a Show button. Showing lasts until the page is reloaded or closed. The words are kept, so nothing has to be read again.
- A thread or poll of theirs stays as a stub with everyone else's replies or comments under it, and the forum's list and the polls' list show it by its stub. Behind a block stub the member can't reply in the thread or comment on the poll, as on Bluesky, where a block stops replies both ways. Behind a mute stub they show it first.
- Notifications skip stubs. A reply in a thread that is a stub is told as a reply in "a hidden thread", and a comment likewise names "a hidden poll". The facts on Home's tiles never name a stub as the newest thread or poll.
- Stubs don't count as new, in a room's count on Home or a channel's unread count, and a `@@` call in a hidden person's line calls nobody.
- A link to a stub, drawn as a tile in the chat or the forum, is named only as "A hidden line", "A hidden thread", "A hidden reply in …" or "A hidden poll", and typing `#` doesn't offer a poll that is a stub.
- A line pinned in a channel that is a stub shows as a stub in the pinned strip too. One older than the log is read past the rooms' screening (`peek`), so `Channel.svelte` screens it itself. A stub has no "…" menu: admins and moderators reach reported things from the back room, which reads past the screening.

Scores, icebreaker answers, strokes and notes by a hidden person are left out, with no stub: a stub on the whiteboard would still show where they drew, and a stub in a list of scores would say nothing. Their tapes on the shelf in Create are left out the same way, and a tape someone else made from one of theirs stays, reading as made from a tape that is not on the shelf. The replies under an answer that is left out go with it. Two things stay, so the rooms add up the same for everyone:

- Their votes in polls still count, as a like from a blocked account still counts on Bluesky. The names come off what the notifications read, so nobody is told a hidden person voted.
- Their emoji reactions still count the same way. A reaction names its author only by DID, so `screen` marks it with `veil` instead: the tally's tooltip leaves their name out ("Ada and one other"), and the notifications skip it.
- A question they added to the icebreakers keeps its place in the rotation, without their name. Taking it out would move every question after it by a day for that one member, who would then be answering a different question from everyone else.

The mention suggestions, in the chat and the forum, leave hidden people out too.

**How it reads blocks and mutes without telling Bluesky who is in the group.** The rooms don't look members up on Bluesky's AppView ([Reading](#reading)), and this doesn't either:

- A block is an `app.bsky.graph.block` record in the blocker's own repo, and public. The member's own blocks are read from their own server, and each other member's from that member's server, signed out, with `com.atproto.repo.listRecords`, the same servers their faces come from. For someone else's blocks it stops at the first page that names the member.
- A block with a moderation list is an `app.bsky.graph.listblock` record naming the list, read the same way. Who is on a list is read from Bluesky's public AppView with `app.bsky.graph.getList`, signed out. That tells Bluesky a list is being read, not by which account or why. For someone else's list it stops once it finds the member; for the member's own it reads them all.
- Mutes are private, so they are read as the member, through their own server ([What signing in asks for](#two-reads-on-bluesky)): `getMutes` and `getListMutes`, then who is on each muted list as above. Only while they want muted people hidden.

A block made here, from an account's page in the Directory, holds at once (`relations.blockedHere`). For the rest:

- **First load.** Until both sides' blocks have been read, a member's writing and disc are held back, with no stub, so a stub doesn't appear and then go when the read finds no block. The rooms stay shut meanwhile, for 5 seconds at most ([Opening](#opening-and-what-the-browser-keeps)), so people don't turn up in them one by one, or for 15 seconds while that leaves out most people. On a first visit 24 servers are read at once, since the rooms wait for them all, and sixteen at the rounds after that, whoever wrote last first. One account's blocks and list blocks are read side by side. Whom the member follows is waited for only by the people on a list the member blocks with, since a list doesn't count against someone they follow. If a member's server doesn't answer, they are shown, and asked again at the next round: a server that is down shouldn't hide someone for good. A mute not read yet hides nobody.
- **On later visits** what was read last time is kept in the browser and holds from the start. The member's own blocks are read again as the page opens, and everyone else's when the next read below is due, counted from the last visit.
- **Afterwards**, while the page is visible: every three minutes the first page of each account's blocks is read again, and their list blocks, and the member's mutes. Bluesky's servers list the newest records first (checked against `bsky.social` in December 2026), so a new block shows up there. Every twenty minutes every page is read again, and every list, which is how an unblock is heard of: the first page alone can't tell an unblock from a block further on.
- **Limits.** Up to 100 pages of 100 are read for each account's blocks and for each list, so a block beyond the ten-thousandth record, or a list member beyond the ten-thousandth, is missed. A server that lists records oldest first gets new blocks noticed at the twenty-minute read.

**Only the rooms.** The group page still lists every member, as the group host gives it. The Directory, the Map and the listening room show public Bluesky records and leave nobody out for this. Nor does the Rainshare board: everyone's asks show on it, and Home counts them all as new. The Feed leaves out blocked and muted accounts its own way, when it reads as the member ([The Bluesky parts](#the-bluesky-parts)).

**It is cooperative.** The rooms are one space that every member can read in full. Each member's copy of the site hides people for them; nothing stops a member using another app from reading everything in the space, a blocked person's writing and presence included. The Blocks and mutes page in Settings says so. Hiding where you are ([above](#hiding-where-you-are)) is the only way to keep your presence from everyone, since then no record is written.

**Blocks have no switch.** The side that protects is enforced by the other person's copy: if Ada blocks Bo, it is Bo's copy of the site that keeps Ada's writing from Bo, and Ada's that keeps Bo's from Ada. Bo's copy can't know a setting Ada made in private. A published opt-out would be possible, but a block on Bluesky already means both ways, so the site doesn't offer one.

### Content warnings

Pictures can carry a content warning, and the Feed, Grain, redth.at and the chat treat one the same way. The warnings are atproto's self-labels, `com.atproto.label.defs#selfLabels` in a record's `labels`, with the four values Bluesky's composer offers: `sexual`, `nudity`, `porn` and `graphic-media`. Bluesky's posts and Grain's galleries have that field in their lexicons. redth.at's `post` and `comment` don't (read on 21 December 2026). A record may hold a field its lexicon doesn't name, so the site writes the same one there, on posts and comments with pictures only, and reads it back. redth.at can't be expected to cover those pictures until it reads the field, and the form says so. In the redth.at space the group's own labels count too: one of the four that the group puts on a post or comment covers its pictures like the author's. A line of chat has the field in its own lexicon ([Pictures in the chat](#pictures-in-the-chat)).

`src/lib/labels/labels.ts` has the rules (pure, with tests). They follow `moderatePost` in Bluesky's own code (`@atproto/api` 0.34.2, read in December 2026):

| What they have chosen on Bluesky                  | `porn`, `sexual`, `graphic-media`                                        | `nudity`                    |
| ------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------- |
| Adult content off, which is how an account starts | Left out of lists. From a link, covered with no Show button              | Their choice, usually shown |
| Adult content on                                  | Their choice for each. Usually `porn` left out and the other two covered | Their choice, usually shown |
| Not known: the sign-in doesn't let the site read  | Covered, with a Show button                                              | Covered, with a Show button |
| Signed out                                        | Covered. Only `graphic-media` has a Show button                          | Covered, no Show button     |

What someone posted themselves is never left out for them, and they can always uncover it. A list that is short because of this says how many it left out and links to Settings. Covered pictures are not fetched until Show is pressed. A self-label the site doesn't know covers an album, a redth.at post or a line's pictures as well, since whoever wrote it meant something by it; in the Feed, where labels also come from moderation services, only the four count. The chat leaves no line out of its log: where a list would leave something out, a line keeps its words and its pictures stay covered, with no Show button if adult content is off.

The choices are private, so `choices.svelte.ts` reads them as the person, through their own server, with a permission every sign-in since 23 December 2026 asks for ([Two reads on Bluesky](#two-reads-on-bluesky)). So someone's choices hold here from their first visit, with nothing to turn on: a kind they have Bluesky show is shown here with no cover, and one they have it hide is left out. `getPreferences` answers with all of someone's Bluesky settings, since there is no way to ask for less. `choicesFrom` takes whether adult content is on and the choice for each of the four, and the rest is dropped. They are held while the page is open, never written to the browser or to the settings space, and read again when the page is looked at after more than 30 seconds away. The site can't change them: Settings links to Bluesky for that. A choice made for one moderation service alone is not read.

Not tried: a real account. The rules and the reading have unit tests, the latter against a stand-in server, and the covers, the lists, the form and the Settings card were looked at in Chromium in light and dark, wide and phone-sized, with the choices stood in for. In the chat, on 23 December 2026, only the cover for someone whose choices aren't known was looked at, with its Show button. How a server's own screen words the permission has been read in the reference code and not seen, nor whether redth.at takes a record with the extra field without complaint.

### Statuses

A member can set a status: one emoji and up to 60 characters, such as "🎧 Listening to records". The words can be left out, for a status that is the emoji alone. Characters are counted as graphemes, as Bluesky counts a post, so a flag or an emoji with a skin tone counts once. The status can be cleared after 30 minutes, an hour, four hours or a week, at the end of the day where the browser is, or never. Changing a status that has a time keeps that time unless another is picked.

The control (`src/lib/settings/StatusChoice.svelte`) sits above the one for hiding, in each place that one is, and has a card of its own on the Presence page in Settings. To keep those menus short it is a single row drawn like a field: the emoji, the words on one line, and when it clears, with a cross at the end that clears it. Pressing the row opens a small form in its place. The form's emoji button opens [the reaction picker's list](#reactions), where any emoji can also be typed or pasted into the box. That picker (`src/lib/talk/EmojiPicker.svelte`) is drawn inside the control, not once for the site as the reactions' is, because the control is often inside a popover (the account menu, the list of who is around, the chat's own row) and a popover opened from outside it would shut it. Nested this way, Escape shuts the picker and leaves the control open.

**Where it is kept.** The status is `status` in the member's preferences in their settings space ([below](#where-they-are-kept)), so every device they sign in on has the same one. Each of their tabs copies it into the `presence` record it writes in the rooms space, also as `status`, so other members read it where they read where someone is, and nobody outside the group can. Both use one lexicon object, `net.simcluster.presence#status`: `emoji`, and `text` and `until` when there are any. A change is written to presence at once rather than at the next 90-second beat. A tab on another device takes the change up the next time it reads the settings, which it does before each presence write once its last read is 30 seconds old.

**When its time is up**, every reader drops it: `until` is in the presence record, and `presenceOf` in `src/lib/atproto/records.ts` leaves out a status whose `until` has passed. The member's own tabs stop writing it within half a minute, when the site's clock next ticks. Nothing is written to the settings record for that; like a time to be hidden until, the date that has gone by stays there and reads as no status.

**Where it shows.** The emoji sits on the edge of the person's disc on Home, on the room tiles, at the head of a room's page, among the faces under the minimap and in the overview, and their disc's title has the words. In the lists of who is around, who is in a room, the chat's "Here now" and a room's card on Home, the status is written out under the name and the disc leaves the emoji off. Someone's ID card has a Status field that says when it clears.

Some consequences of carrying it in presence:

- Someone who hides where they are hides their status with it, and someone who doesn't have the site open shows no status. Showing a status while hidden would need a record of its own in the rooms space, a new collection, and every member signing in again, since the sign-in names each collection the site writes (as [Reactions](#reactions) explains).
- Unlike Hidden, a status isn't kept in the browser. A copy there would bring back a status cleared on another device the next time that browser opened, as can happen with the app picked for Bluesky links. The cost is that if the settings space can't be used (the sign-in predates its permission, or the host doesn't keep spaces), a status lasts only as long as the tab.
- A presence record whose status doesn't fit the lexicon, which only another app or a record made by hand could write, is read without the status. Where someone is still shows.
- Each change costs one presence write, 2 points of the 5,000 an hour (3 if there was no record), beside the 80 an hour presence already uses.

### The forum, which has closed

The forum was the room for longer talk: threads, with replies that nest. It closed on 21 December 2026, when the redth.at room took its place on Home. It is in `CLOSED_ROOMS` in `src/lib/rooms.ts`, so Home, the lists of places, the tour, the shortcuts, the `#` list and the tags for what is new leave it out, and it has no channel in the chat.

Its page is still there, at `/forum`, so that a link to a thread still opens it: in an old line of chat, a notification or a bookmark. The threads can be read, reacted to, reported, pinned, and deleted by whoever wrote them, as before. Nobody can start one or reply to one, and a note on the page says where to go instead. The redth.at room has a small link to it at its foot, for as long as there is a thread in it. Nothing was moved to redth.at: a post there is another kind of record, and moving a thread would mean writing in its author's name.

`thread` stays in the sign-in and in the lexicons, since the old threads are read and deleted by that name, and taking it out would gain nobody anything. `reply` is used by the polls and the icebreakers too.

What follows is how the threads are read, which the icebreakers and the redth.at room share.

A reply can answer another reply in the same thread. Its `reply` record then has `parent`, the URI of the reply it answers, beside `thread`, which still names the thread. Replies written before there was a `parent` answer the thread, as they always did. An app that doesn't know the field would show every reply in one list, in the order they were written, which is how the forum looked before. Adding the field changed no sign-in scope, since the collection is the same.

When the rooms are read (`src/lib/atproto/records.ts`), a `parent` that names a reply in another thread, a comment on a poll, or the reply itself is dropped, and the reply answers the thread instead. A `parent` that names a reply the rooms don't have (deleted, or taken down by the group) is kept: the forum shows a stand-in where that reply was, with the replies to it under it. Replies that name each other in a ring, which only a record made by hand could do, are cut at the oldest. The tree goes 50 levels down at most, and replies past that are listed under the last level. `src/lib/forum/tree.ts` builds the tree.

Every reply can be folded away with the replies under it, by the arrow on its card or the line down the side of its replies, and opened again by pressing anywhere on the line it folds to. "Collapse all" folds every reply to the thread. Past five steps in, replies stop moving right and say who they answer. What is folded, and what has been written and not sent, is kept for the visit only, and forgotten on signing out.

Links and mentions are not stored apart from the words. The rooms find them each time they show a line or a reply, the way the Bluesky composer finds them (`src/lib/talk/richtext.ts`), so `example.com` is a link and `e.g.` is not. Only `http` and `https` links are made. A mention is marked, and opens the member's card ([below](#a-names-card)), only when its handle belongs to someone on the group's member list now. That keeps the records simple, but a mention of a member who later changes their handle reads as plain text from then on, and they are no longer told about it. Bluesky's facets, which tie a mention to a DID, would avoid that, at the cost of storing more with every line. A link to another site opens in a new tab; a link to this site opens in the same one.

Typing @ lists members to mention, people already in the conversation first (`src/lib/talk/mentions.ts`). In the chat, the people in the chat come first, then whoever spoke last. The list comes from the group's member list, which a member's browser reads anyway. Bluesky's public typeahead, which the Bluesky composer uses, is not asked, for the same reason faces are not read from Bluesky's AppView: it would see who is being looked for in a members-only group.

### A name's card

Pressing a name in the rooms opens a small card beside it (`src/lib/directory/Peek.svelte`). That covers the name in a byline and the disc beside it, a mention, and a row in the chat's Here now, a thread's In this thread or an ask's On it. In a wide window the card hangs under the name and follows it as the page scrolls; on a phone it is a sheet over the dock. A byline inside a link to what was written (the forum's list of threads, Rainshare's list of asks) is left to the link. A mention is still a link to the member's profile in the app the visitor reads Bluesky with, so opening it in a new tab works as it did.

For an account in the Directory's saved list, the card is the one the Directory shows for it, with a button for its page there and one for its profile in that app. Its name and picture are read from Bluesky's public AppView, as the Directory reads them: the account is listed publicly already. Someone not in the list gets a card that says so, with their face from their own server, their handle from the group's member list, and no follow button. If they are a [guest](#guests) it says that instead. Nothing about them is asked of the AppView, which would learn from it who is in a members-only group. The list is read the first time a card opens, once a visit.

### Reactions

A reaction is a `vote` record with an `emoji` field, and its `subject` names a chat line, a thread, a reply or an icebreaker answer. A vote without `emoji` is an upvote from the Lab, which has closed (see [The Lab, which has closed](#the-lab-which-has-closed)), and the rooms leave it out. Reactions went into `vote` rather than a collection of their own because the sign-in names every collection the site writes: a new one would have asked every member to sign in again. The cost is that another app reading `vote` records without knowing the field would take a reaction for an upvote of a chat line or a thread.

`emoji` holds one emoji, checked against Unicode's list of recommended emoji (`\p{RGI_Emoji}`) when it is written and when it is read (`toEmoji` in `src/lib/talk/reactions.ts`). A record with anything else in the field is left out. A heart written without its variation selector (U+2764 on its own) reads as ❤️, so the two count as one.

Each member counts once for each emoji on each thing. Two of their records with the same emoji on the same line, written from two tabs say, read as one, and taking the reaction back deletes both. Reactions to something that is no longer there (deleted, hidden by the group, or a chat line older than the 400 the rooms keep) are left out.

The picker has every emoji Unicode recommends, 1,923 of them in nine groups, but for the ones with a skin tone, which can be typed or pasted into its box. Until 23 December 2026 it had about 370, written out by hand. The list is `src/lib/talk/emojiList.ts`, which `npm run emoji` writes from [Emojibase](https://emojibase.dev)'s copy of Unicode's list and of the names and words in its CLDR. The names are the British ones, and the American ones still find an emoji, as do the words the older list had that CLDR doesn't (`scripts/build-emoji.ts`). It is 93 KB, 34 KB compressed, so it is fetched the first time a picker opens (`src/lib/talk/emojiLoad.ts`), with the emoji used last above it to press meanwhile.

Not every device can draw every emoji, so a picker leaves out what the browser it is in can't (`offered` in `src/lib/talk/emoji.ts`): one that its `\p{RGI_Emoji}` doesn't know yet, which `toEmoji` would refuse; every emoji of a version its font has none of, found by drawing the first of that version; and one joined out of others that its font would set side by side. The list goes up to Emoji 18, so the newest turn up by themselves as devices learn them. Someone whose device is older than whoever reacted still gets the reaction as before: a box in its place, or nothing if their browser doesn't know it for an emoji. Flags of places are left in everywhere, though Chrome and Edge on Windows draw them as two letters, because everyone else sees the flag.

A member's last-used emoji are kept in the browser (`simcluster:emoji` in `localStorage`), not in their account, so each device has its own.

The chat's box has the same picker, from a button beside it (`src/lib/talk/EmojiButton.svelte`), to put emoji in a message. Nothing new is stored: they are part of the line's words. An emoji goes in where the caret is, or in place of what is selected, and the picker stays open for another until Escape, a press outside it or the button again. On a phone the reactions' picker comes up from the foot of the screen. This one hangs by the box at any width, so as not to cover the message, and over the keyboard while a tablet's is up (`src/lib/talk/hang.ts`). Where that leaves it under 230px, it goes without the strip of groups, so that there is room for a few rows of emoji. With a pointer the browser puts the emoji in itself, so undo takes it back; on a touch screen that would bring the keyboard up, so there undo passes it by. The emoji used in messages and in reactions are remembered together. The box shares its row with this button, the one for pictures and Send. Since 24 December 2026 a phone goes without this button, in the Chat room and in the chat over a room: a phone's own keyboard has emoji, and the box needs the width. What stands in an empty box there is "Say something" and no more, since with a room's name after it the words broke over two lines.

On a phone the box shares that row only while it is empty and nothing is being written in it. Pressed, or with anything in it, it has a row of its own as wide as the card, and the button for pictures and Send are under it, in the places they had. Between the two buttons the box was about 24 letters wide, so a long message was a tall narrow column. The row changes as the box is pressed and not as the words get longer, so nothing moves under what is being typed. A phone narrower than 375px has the box on its own row all the time. The box grows with what is written in it and then scrolls: to six lines in a wide window, five on a phone, three on a phone held on its side, and four in the chat over a room. The most it can be is a whole number of lines, and while the end of a message is being written the box is kept at its foot, so what shows is whole lines with the space under the last one.

The stylesheet asks the browser to make the box as tall as its words (`field-sizing`). A browser that doesn't know the property leaves the box one line tall whatever is in it. A screenshot from an iPhone on 24 December 2026 showed that: the words standing in the empty box had broken over two lines, and the box was one line tall with the second cut off. So where the browser doesn't know it, `Channel.svelte` measures the box and makes it that tall, as its words change and as its width does. Tried in Chromium with the member and the rooms stood in for, with the property and with it taken away, at 393, 375 and 320 pixels wide, on its side, in the chat over a room, light and dark. Not yet on a phone, so how it sits over a phone's keyboard has not been seen.

### Channels

Every room has a channel of chat (`src/lib/talk/channels.ts`). A `message` record names its room in `channel`, one of the room ids (`polls`, `arcade` and so on). A line that names none is in the Chat room's own channel, so the lines written before channels existed stayed where they were and no record had to change. A line that names a room this site does not have, from a later version say, or one that has closed, is left out rather than shown in the wrong channel. Adding the field changed no collection, so the sign-in asks for nothing new.

Each channel keeps its newest 400 lines, so a busy channel does not push a quiet one's lines out. Reactions, pins and the "…" menu work on a line in any channel as they did in the chat.

A channel draws its latest 60 lines when it opens, and the older ones only as the reader goes back towards them, 20 at a time (`src/lib/talk/drawn.ts`, which `src/lib/talk/Channel.svelte` uses). Each line carries its tools, so 400 of them are about 14,000 elements, and drawing them in one go kept the page from answering for about half a second in Chromium, measured on 23 December 2026. That was most of what was left of the wait for the chat to open, and it held up what the servers had sent meanwhile. From then until 24 December 2026 the older lines were drawn straight after the latest, 80 at a time, whether or not anyone went back to read them. Now more are drawn whenever less than two windows of lines stand above the log's window, so someone scrolling back seldom reaches the top of what is drawn, and the line they are reading stays where it was as each batch goes in above it. Over the oldest line drawn is a "Show earlier lines" button, for someone reading with a screen reader or going by the keys, who may not scroll at all. Pressed, it stays where it is and the earlier lines go in under it, and while it has the keys nothing more is drawn by scrolling, so it is not pushed out of sight. A link to a line that is not drawn yet has the log drawn back to that line first, and a batch past it.

This changes what is drawn and not what is fetched. All 400 lines are still read and kept, since a member's lines come from their own server with the rest of their records and can't be asked for a few at a time.

While the log is on its way to a line it is left alone. Until 24 December 2026 a log at its foot was put back there by every record read while the rooms caught up, which stopped the move to the line where it began: a link followed as the page opened did not land, unless less motion was asked for.

A room's heading has a Chat button (`src/lib/ui/RoomShell.svelte`) that opens the room's channel in a card over the room (`src/lib/talk/ChannelPanel.svelte`): in the bottom corner of a wide window, where the minimap steps aside for it, and as a sheet over the dock on a phone. Once opened it stays open from room to room, showing each room's channel, until it is put away with its ×, the button, or Escape in its box. It is not drawn in the Chat room, on Home or on the pages that are not rooms. A room inside Landmarks talks in Landmarks' channel, as the people in it are counted in Landmarks.

The Chat room shows one channel at a time (`src/lib/talk/Channel.svelte`, which the card over a room uses too), with every channel listed beside it (`src/lib/talk/ChannelList.svelte`). The channel open is in the address, `/chat?channel=polls`, so notifications and the back room link to a line's channel. A channel other than its own has a head naming the room and a link to go there.

On a phone the way to the channels is a button beside the room's name, on the one line with it (`src/lib/talk/ChannelPicker.svelte`). In the room's own channel it says "Channels". In another room's it names that room and is lit in its colour, so the heading reads "Chat" and then "Directory", and the name by itself is never taken for the room's own page. On its corner is how many lines are new in all the other channels. Pressed, it opens every channel in two columns under the heading, each with its own count, and at the foot the link to go to the room. Two faces stand past it, not six, so that the button has room. A phone under 380px wide leaves out the swatch before "Chat" for the same reason, and one under 340px leaves out the faces, which the dock's count of who is around still opens. Until 24 December 2026 the list was a strip over the log that slid sideways, with the open channel's name and the link to its room in a bar under it. The two took about 100px from the log, and only the first few channels showed without sliding. Tried in Chromium with the member and the rooms stood in for, not yet on a phone.

What has been read is kept in the browser (`simcluster:channels` in `localStorage`): the time of the last line seen in each channel, marked while the log is scrolled to its foot. The list and each room's Chat button count lines from others after that. A channel never opened in this browser counts from the first time the browser kept anything, so the first visit does not call every old line new. Another device keeps its own count. What is half written in a channel's box is kept until the tab is closed or the member signs out, so switching channels or putting the card away loses nothing.

Older versions of the site, still open in someone's tab, know nothing of `channel` and show every line in the one chat until the tab is reloaded.

### Replies in the chat

A line can reply to another line in the same channel. Its `message` record then has `parent`, the URI of the line it answers, as a forum reply names the reply it answers. The reply goes at the foot of the log like any other line, with a small line over it naming who wrote the line it answers (by handle, with their disc) and how that line starts. Pressing that brings the line it answers to the middle of the log and lights it, the way a link to a line does. A reply always starts with its writer's name and face, even straight after another line of theirs, so what it answers sits over a name.

Each line has a Reply arrow among its tools, beside React. Pressing it puts the line being answered over the box, with × to take it away, and Escape in the box does the same. The line being answered stays with the channel, as what is half written does, until the reply is sent or the member signs out. If the member's server refuses the reply, its words and the line it answered both come back to the box. Several refused lines come back together, in the order they were said, even if the member had gone to another room by then.

When the rooms are read (`src/lib/atproto/records.ts`), a `parent` that names a line in another channel, the line itself, or anything but a chat line is dropped, and the line is shown without it. A `parent` that names a line the rooms don't have is kept, and the small line says "Line not found" (deleted, or hidden by the group). A line older than the 400 the channel keeps is looked up in the rooms, as an old pinned line is, and named without the link up, since the log doesn't hold it. A line from someone hidden from the member is named only as hidden, in the same words as its stub.

Adding the field changed no collection, so the sign-in asks for nothing new. Older versions of the site, and other apps reading the records, show a reply as an ordinary line.

### Pictures in the chat

A line in any room's chat can have up to four pictures with it, and can be pictures alone. They are chosen with the button beside the box, pasted into the box, or dropped onto the chat. Each waits in a tray over the box (`src/lib/talk/PictureTray.svelte` and `tray.svelte.ts`) until the line is sent. There a picture can be given a description, after pressing ALT, or taken out, and the pictures together can be given a content warning ([Content warnings](#content-warnings)). The tray stays with its channel, as what is half written does, until the line is sent or the member signs out. Pictures waiting in a tray count as words written and not sent, so a new version of the site isn't loaded over them ([docs/interface.md](interface.md#new-versions)).

A picture is made ready as it is chosen, the way a Bluesky post's is (`src/lib/bluesky/images.ts`): drawn again, which leaves behind whatever the file carried besides the picture, such as where it was taken, and made at most 2000 pixels on its longer side and under 1,000,000 bytes. Nothing is uploaded until the line is sent. Then the box empties, the tray says the pictures are being sent, each is uploaded to the member's own server with `com.atproto.repo.uploadBlob`, and the line is written naming them (`sayWith` in `src/lib/atproto/rooms.svelte.ts`). If a picture won't upload, nothing is written: the pictures stay in the tray with the reason, and the words go back into the box, ahead of anything typed since. If the server takes the pictures and refuses the line, its words come back as any refused line's do and its pictures go back into the tray.

The `message` record has two optional fields for this. `images` holds up to four pictures, each with the blob (`image`, of any `image/*` type, up to 2,000,000 bytes), its size in pixels (`aspectRatio`, so that room is kept for it before it is fetched) and what it shows (`alt`). `labels` holds the content warning. No collection was added and the sign-in already asked for `blob:image/*`, so nobody is sent back to sign in. Someone whose sign-in is older than that permission is told to sign out and in again when their server refuses the upload.

`labels` is declared `unknown` in the lexicon, not as a reference to `com.atproto.label.defs#selfLabels`. `npm run lexicons` builds from the site's own lexicons, and it couldn't follow a reference to one that isn't among them. The site writes an object of that type all the same (`selfLabels` in `src/lib/labels/labels.ts`) and reads nothing else from the field (`warningsOf`), so it holds what a Bluesky post's `labels` does.

When the rooms are read (`picturesOf` in `src/lib/atproto/records.ts`), a line's pictures are first held to the lexicon like the rest of the record, so a line with five, or with one that isn't a picture, is left out whole. Then a picture whose blob has no CID that reads as one is dropped, a width or height over 100,000 is cut to that, and a warning on a line with no pictures is ignored. The size a blob says it is comes from whoever wrote the record, so it is not trusted for anything.

A picture in the rooms is a blob that only members may read, as a photo in the pool is ([Reading, and the pictures](#reading-and-the-pictures)), and it is fetched the same way: from its writer's own server with `getBlob` and the space's credential, when it comes within half a screen of view, checked against its CID and shown from memory. The holding is shared (`Pictures` in `src/lib/atproto/pictures.svelte.ts`): three fetched at once, 40 kept after they go off screen. Nothing is asked of Bluesky or of any server but the writer's, so who is in the group is given away no more than by reading their lines. A member's own pictures are shown from the copies they just sent.

In the log (`src/lib/talk/LinePictures.svelte`) one picture is a print: the picture on a border of paper, turned a little, less than a degree either way. It is cropped to a shape between half as wide as it is tall and 2.4 times as wide, and drawn up to 300 pixels across and 240 down in the Chat room, 220 and 170 in the chat over a room (`src/lib/talk/pictures.ts`). Several are a pile, as the Grain room draws an album in its list (`pileFor` in `src/lib/photos/stack.ts`): the first on top, up to two more under it with their edges showing, and how many there are on its corner. How far each turns comes from the line's id, so a line looks the same each time. Pointing at a print or a pile, or moving to it with the keyboard, lifts the top print and fans out the ones under it; with less motion asked for, only the shadow changes. The rules for the prints are written out again in the chat's own component, since the Grain room's are in its page.

Pictures with a content warning are covered as the member has chosen on Bluesky and aren't fetched until they press Show. Their writer always can.

Pressing a print or a pile opens the pictures in the viewer the Grain room uses (`src/lib/photos/Viewer.svelte`), a modal dialog: one picture at a time with its description, the arrow keys or the buttons to step through, and Escape, Close or a press on the dark to put it away. From the chat it opens out of the print. The picture starts exactly over its print and grows to full size in about a third of a second while the dark comes up behind it, and on closing it shrinks back onto the print as the dark goes (`src/lib/photos/flight.ts` has the sums, pure, with tests). The print is empty for as long as its picture is out of it. A pile's top print stands for all of its pictures: one that isn't the first goes back to the pile and fades as it lands. If the print has scrolled out of the log's window meanwhile, or less motion is asked for, the viewer fades in and out as any dialog on the site does. The flight uses the browser's Web Animations API. The Grain room's own viewer is the same component without the flight, since its photos are told nothing of where they stand on the page.

Where only the start of a line is shown (a pin, what a reply answers, a notification, a report in the back room), a line with no words reads "A picture" or "3 pictures" (`lineGist` in `src/lib/talk/pictures.ts`).

A member's own lines have Delete in the "…" menu, which asks first and then deletes the record. This came with the pictures, so that one sent by mistake can be taken back. The pictures stop showing, since nothing names them any more; whether the member's server then clears the files away is the server's to decide. A reply to a deleted line says "Line not found", as it does for one the group has hidden.

Blocks and mutes cover a line's pictures with its words: the stub stands in for both, and the pictures of a line hidden by a block aren't in the page's memory or fetched. Reporting and hiding work on the line, as before, and take the pictures with it. The group has no way to put a content warning on someone else's line.

An older version of the site, still open in someone's tab, shows a line with pictures as its words alone, and a line that is only pictures as an empty line, until the tab is reloaded. Another app reading the records would do the same.

Tried on 23 December 2026 in Chromium, with the member, the rooms and the pictures stood in for: choosing, pasting and dropping pictures, describing one, a full tray, sending with and without words, an upload that fails, the prints and piles in the log, the cover and its Show button, the viewer's flight out and back (measured: the picture starts and ends on its print), stepping through a pile, closing mid-flight, the keyboard, deleting a line, in a wide window, as an iPhone 13 and in the chat over a room, in light and dark, and with less motion asked for. Not tried:

- Any of it with a real account or the real rooms: whether members' servers take the upload under this sign-in, keep a blob that only a record in a space names, and hand it back through `getBlob` with the space's credential. The Grain room and redth.at rest on the same things, and those haven't been seen either.
- Safari, Firefox, or a real phone. The flight in particular has been seen in Chromium only.
- Real photographs, and how a busy channel with many pictures does on a slow connection.
- The Grain room after its viewer and its pictures' holder were changed for this. They pass the type checks and the holder has tests, but the room can't be opened without a member's account.

### Calls to a channel

`@@handle` in a line calls that member to the channel the line is in. Nothing is stored for a call but the line. Each member's browser looks through the lines it already reads for its own handle after `@@` (`src/lib/talk/summons.ts`), in lines someone else wrote in the last ten minutes, and while it finds one it shows a card at the top of whatever page is open (`src/lib/talk/Summons.svelte`). The card is for one channel at a time; calls to another channel wait behind it. Its button opens the Chat room for the Chat room's own channel, and for any other channel goes to the room with its chat open over it, or only opens the chat when the member is in that room already. Reading the channel, wherever it is read, answers the calls in it, and so does "Not now". Which calls were answered is kept in the browser (`simcluster:summons` in `localStorage`), so another device still shows the card until it is answered there or the ten minutes are up.

Without a channel on the screen a tab reads the rooms every 20 seconds, and not at all while it is hidden, so a call can take up to 20 seconds to arrive, or arrive when the tab is shown again. A handle that isn't on the group's member list is left as plain text in the line, as a mention would be. The @@ list says where each member is on the site, from presence; members who hide where they are are listed without a place, and are called all the same.

### Links to places

A link to another part of the site is stored as nothing more than its address, written out whole in the line's or the reply's text, as any other link is. There is no new field or record for it, so the sign-in did not change, and another app reading the record sees an ordinary link that opens the page. The site works out what an address names when it draws the text (`spotOf` in `src/lib/talk/spots.ts`), and only for addresses on the origin the page is open on or on `__SITE_ORIGIN__`.

A chat line's address is `/chat#line-…`, or `/chat?channel=polls#line-…` for a line in another room's channel (see [Channels](#channels)), and a reply's is `/forum?thread=…#reply-…`, where `…` is the record's author DID and record key with `:` written as `_` and `/` as `~`. A thread's is `/forum?thread=did:plc:…/rkey` and a poll's `/polls?poll=…`. The name on the tile comes from the records the browser already holds: who wrote the line and up to its first 80 characters, the thread's title, the poll's question. While the rooms are first being read, something not read yet is named only by kind ("A line", "A thread"). Once they have been read through, what they still do not hold is drawn as an empty tile, with a dashed edge and no tint, the way the Feed draws a deleted quoted post. A chat line older than the oldest of the 400 its channel keeps (`CHAT_LINES` in `src/lib/data/types.ts`) says "Line too old to show"; its record key is a TID, which carries when it was written, so this is told apart from a deleted line only while that channel is full. A line in another room's channel names that chat before the line ("Polls chat"), and a link to a channel without a line, `/chat?channel=polls`, is drawn as a tile named for it. Anything else says it is not found ("Thread not found", "Reply not found in …"), which covers deleted, hidden by the group, and addresses that never named anything. A gone tile is still a link: to a line it opens the chat with nothing lit, and to a thread it opens the forum's "That thread is not here".

The # list (`src/lib/talk/places.ts`) offers rooms, the rooms inside Landmarks and Create, games and polls, matched on the start of a name, the start of a word in it, or, from three letters, anywhere in it. With nothing typed after the # it lists the three newest polls, then the rooms. The # opens it only at the start of the text or after a space or an opening bracket, so `issue#4` and `C#` leave it shut. In the chat Enter sends, so while the list is open Enter picks from it instead; Escape puts it away.

### The whiteboard

Until 24 December 2026 the Whiteboard was a room on Home, at `/whiteboard`. That day its room became Create, with the board as one of two pages in it, at `/create/whiteboard`, and Music as the other. The room kept its id, `whiteboard`, as Tangled kept `forge`, so nothing about its records changed and nothing was written or moved: the drawings and notes are the same records, the chat's channel is still `whiteboard` with every line said in it, now as Create's chat, and a member's place in a presence record, their settings for the room's news and their place on the tour go by the same id. The board is listed in `SUBROOMS` in `src/lib/rooms.ts` as a page of that room. The old address goes on to the new one (`src/routes/whiteboard/+page.ts`), which is also where a notification about the Whiteboard opens, since the consumer writes a room's address from its id (`docs/create.md`, "The Whiteboard").

The board is 6,000 units across and 4,000 down, and everything on it is one of two records.

A `drawing` holds strokes. Each stroke is a tool (marker or eraser), a colour, a width, and its points as whole numbers. Lines are thinned before they are sent, and a very long one is split into several strokes. The board does not write a record per stroke: it keeps what someone draws and sends it as one `drawing` once they have stopped for a second and a half, when the batch reaches 64 strokes or 6,000 numbers, or when they hide the tab or leave the page. A record costs 3 points of the write allowance above, so drawing costs 3 points for each pause rather than for each stroke.

The eraser is a stroke too. It is painted with the paper instead of ink, and rubs out ink that was drawn before it, whoever drew it, going by each drawing's `createdAt`. Ink drawn after it goes over the patch. A member cannot change or delete anyone else's records, so this is how one person's eraser reaches another's drawing: the drawing stays in its owner's repo as it was, and only the picture changes. Because of that, a drawing dated more than a minute ahead is held back until its time comes. Otherwise someone could date an eraser stroke years ahead and rub out everything drawn until then, with nothing able to cover it.

Undo takes back the last stroke you drew: from the batch not yet sent if there is one, otherwise by rewriting your latest `drawing` without its last stroke, or deleting it when that was the only one. Pressed again, it keeps going back through your drawings. A long line that was split takes one undo for each piece.

A `note` is up to 200 characters, a place on the board and a colour. Only the person who put a note up can change it, move it or take it down. Moving or changing one writes `updatedAt` (one update, when the drag ends), and a note moved or changed later sits over one moved or changed earlier.

With the Move tool, a press on something of someone else's says whose it is, in a small bar beside it with the "…" to report it ([Reporting](#reporting)). A press on ink finds the drawing on top there, and none where an eraser has been over it since (`drawingAt` in `src/lib/board/board.ts`). From the keyboard, Tab reaches each note and Enter opens its bar, but a drawing can only be pressed.

The checks in `records.ts` apply here as well: a stroke's points are held to the board, its width to the range the board offers, and an unknown colour is drawn in the plain ink.

### The shelf of tapes

Music, the other page of Create, has a shelf of tapes the group shares (`docs/create.md`, "The group's shelf" and "The tape record"). A tape there is one `tape` record in the repo of whoever saved it: the loop's tempo, swing, key, scale and length, and up to eight tracks, each with its module, its place in the mix and its notes as whole numbers. A voice's take is not in it and stays in the browser it was recorded in.

Whoever saved a tape can change it, which rewrites the record under the same key with `updatedAt` set, or delete it. Nobody can change another member's tape. What they make from it is a record of their own, whose `from` names the first by its URI, and the shelf shows that as "Made from", in both directions. `from` is believed only when it names a `tape` record in this space, and the shelf says a tape was made from one that is not there when the first has been deleted or hidden.

The record is checked twice when it is read: against its lexicon, as every record is, and then by the board's own reader (`tapeFrom` in `src/lib/create/tape.ts`, through `src/lib/create/record.ts`), which holds every number to the board's limits. The shelf shows the newest 24 tapes of any one member. Saving a tape tells nobody and counts in no room's news yet (`docs/create.md`, "Not yet").

Saving a tape on the board is writing this record: there is no other saving, and the browser only holds what is not saved yet. A sign-in that does not allow the record is asked to sign in again on the card Save brings up, before the write (`docs/create.md`, "When the sign-in falls short").

It was tried on 24 December 2026 against stand-ins: the reading and writing in tests, and the shelf in Chromium with the rooms space stood in for. The first tape put up with a real account that day was refused for want of permission. Its maker signed in again and put one up later the same day, and that record is in the rooms space, so a member's server and the group's host are known to take a tape. Changing one in place and deleting one have not been seen with a real account.

### Polls

A `poll` has a `method`, which says how people vote:

- `single`: one answer each. This is the default, and a poll without `method`, or with a value the site does not know, is read this way.
- `multiple`: as many answers as each member likes. Each answer's share is of the members who voted, so the shares can add up to more than 100%.
- `ranked`: each member ranks some or all of the answers, and the votes are counted by instant runoff (below).

It also says who can see how the votes stand while it is open. With `voters`, the default, a member sees them once they have voted. With `everyone`, they show before voting too. Once a poll has closed they show to everyone either way. A value the site does not know is read as `voters`. `closesAt` is when voting stops; a poll without it stays open. A poll can't be changed once it is up, since the ballots point at its answers by their place in the list. The site's form keeps the method and who sees the results under "Advanced".

A `ballot` is one member's vote. `choice` is an answer by its place in the list, and `more` lists any further answers: in order of preference after `choice` in a ranked poll, in any order where several may be picked. A single-answer poll counts `choice` only. That layout means an app that only knows about `choice` still reads every ballot, and counts a ranked vote as its first preference. Voting again rewrites the same record, with a new `createdAt`, and taking the vote back deletes it. If a member's repo has more than one ballot for a poll (from another app, or two tabs at once), the one with the latest `createdAt` before the poll closed counts. Ballots dated after it closed are ignored, as is any whose `choice` is past the end of the list. Further answers that are past the end, or that come twice, are dropped.

A ranked poll is counted like this (`runoff` in `src/lib/data/polls.ts`, with tests):

1. Each vote counts for its highest-ranked answer that is still in.
2. If an answer has more than half of the votes still counting, it wins. A vote whose answers are all out no longer counts, so this is half of the votes still in play, not of every vote cast.
3. Otherwise the answer with the fewest goes out, and the count runs again. Answers with no votes all go out together.
4. When answers tie for fewest, the one with fewer in the latest earlier round where they differed goes out. If they tied in every round, a draw decides. The draw is seeded from the poll's id, so every member's app draws the same answer.
5. If the last two answers tie, the poll is a tie, and both are shown as level.

The group can pin a poll to the top of the polls from its "…" menu, as it pins a thread to the top of the forum ([Pinning](#pinning)).

The card shows the last round's shares and says which round each other answer went out in. On the poll's own page, "How it was counted" lists every round. There are other ways to count ranked votes (Borda counts, Condorcet methods), and they can pick a different winner from the same ballots. Instant runoff is what "ranked-choice voting" usually means in public elections that use a ranked ballot to pick one winner.

Two things worth being clear about:

- **Votes are not secret.** Every member can read the space, so anyone with a member's sign-in and a little code can see who voted for what, and how they ranked the answers. The site says so under each poll. Hiding the results until you vote is there so people answer before they see where everyone else landed, not to keep votes private.
- **Closing goes by dates the voters' own apps write.** `createdAt` is whatever the app put there, so someone writing with another app could vote after a poll closed and date the ballot before it, and it would count. The site's own buttons stop working when a poll closes.

Comments are `reply` records whose `thread` is the poll's URI, so they are read and checked the same way as forum replies.

Whoever asked a poll can delete it from its page. That deletes the `poll` record and their own ballot in it. Other members' ballots and comments stay in their own repos, since nobody can delete another member's records, but with the poll gone the rooms leave them out. (If the same member ever wrote a new poll under the same record key, which this site never does, those old ballots and comments would attach to it.) There is still no way to end a poll early.

`method` and `more` were added after the first polls, as optional fields. They are not new collections, so the sign-in did not change and nobody had to sign in again for them.

### Icebreaker questions

The site has twelve questions of its own (`PROMPTS` in `src/lib/data/prompts.ts`), and members add more as `question` records. Which question is up on a date is worked out in each browser from all of them, the same way for everyone:

- a question that has not come up yet, if one is waiting: the one added first;
- otherwise, whichever has gone longest since it was last up.

Dates turn over at each person's local midnight. A new question waits for the first date that had not yet begun anywhere in the world when it was added (going by UTC+14, the earliest time zone), so a date's question does not change once that date has begun somewhere. So a new question comes up the next day at the soonest, and more often the day after, or later if others are waiting. Before 20 December 2026 the site's questions went round in a fixed order, and the rotation carries on from that order, so the questions already shown for earlier dates stayed as they were.

An answer to a member's question is keyed by that question's record key and has `question` set to its URI, so it can't be mistaken for an answer to one of the site's own.

What can still move a date's question:

- A question's place in line comes from its `createdAt`, which its author's app wrote. One dated in the past goes ahead of questions added before it.
- If a question that has already come up is deleted (by its author with another app, or hidden by the group), every date after it moves along by one.
- Changing `PROMPTS` in the code changes the order from then on.

The page lets a member take a question back only until it comes up, and keeps each member to three waiting at a time, so that one long list can't fill the coming weeks. Another app could write more, and the rotation would still take them in turn. The rules live in `src/lib/data/prompts.ts`, which has tests.

The form for adding a question is under "Coming up", beside the day's question in a wide window and below the answers on a phone. A "Suggest a question" link under the question shown goes to it: it puts the room's chat away if that is open, since the chat would cover the form, and puts the caret in the box. The chat's box in this room says "Chat with the group" rather than "Say something in Icebreakers". Both date from 22 December 2026, so that a question meant for the form doesn't end up in the chat. They were tried in Chromium, in a wide window in light and as an iPhone 13 in dark, with the member and the rooms stood in for, not yet with a real account or on a phone.

### Replies and reactions on answers

A reply to an icebreaker answer is a `reply` record whose `thread` is the answer's URI, the way a comment on a poll names the poll. A reaction to an answer is a `vote` with an `emoji` whose `subject` is the answer's URI, as in the chat and the forum ([Reactions](#reactions)). Both collections were already in the sign-in, so nobody had to sign in again for them.

The replies under an answer nest as the forum's do, and are drawn by the forum's own code (`src/lib/forum/ReplyTree.svelte` and `tree.ts`). A reply can answer another reply under the same answer: its record then has `parent`, the URI of that reply, as a forum reply's does ([The forum](#the-forum-which-has-closed)). Reply on the answer writes one without `parent`, and Reply on a reply opens a box under that reply. Each reply folds away with what is under it, by its arrow or the line down the side. Past five steps in, replies stay in line and say who they answer, and a reply whose parent is gone keeps its place under a stand-in. They sit inside the answer's card, so they have no cards of their own (the tree's `compact` look), and they can't be pinned. There is no "Collapse all" under an answer. They can @mention members and link to places on the site, and take reactions of their own. The site holds a reply to 600 characters, the length of an answer; the record would take the forum's 4000. One that is longer stays whole in its box, which says by how many characters it is over (`src/lib/talk/length.ts`), and can't be sent until it fits. A line of chat is held to its 2,000 characters the same way.

When the rooms are read, a `parent` that names a reply under another answer, a forum reply, a comment on a poll, or the reply itself is dropped, and the reply answers the answer. A forum reply whose `parent` names a reply to an answer answers its thread instead.

Until 21 December 2026 the replies to an answer were one list, and only the answer had a Reply button, so a member who had been replied to found nothing beside the reply to answer it with. Readers then ignored `parent` on these, so a version of the site from before then shows nested replies as one list, oldest first. Replies written before then have no `parent` and answer the answer. Tried in Chromium, wide and phone-sized, with the member and the rooms stood in for; not yet with real accounts.

An answer is kept under its question's id, so changing it rewrites the same record at the same URI. Its replies and reactions stay with it, which means a reply written to the first version sits under the new words. When the answer is gone (hidden by the group, or deleted with another app), its replies, and the reactions on them, are left out.

Each answer has an address of its own, `/icebreakers?q=<question>#answer-…`, which the "…" menu's Copy link gives and the notifications use. The page lands on it as the chat lands on a line, and coming back to the page by going back does not land on it again. Put in the chat or the forum, the address shows as "Ada's answer to …". The question is always in it, even for today's, so the link still reaches the answer once another question is up. A reply under an answer has one too, `/icebreakers?q=<question>#reply-…`, with the same `reply-` anchor as a forum reply. The page opens whatever it is folded under and lands on it, the notifications about a reply use it, and in the chat or the forum it shows as "Bo's reply under Ada's answer to …".

### The Lab, which has closed

The Lab was a room where members listed projects they had made and upvoted each other's. It closed on 21 December 2026, once the redth.at room was there to post them in. `/lab` goes to that room now, and the Map has the Lab's place on Home.

Nothing members wrote was taken away. Its records (`experiment` for a project, `vote` without an `emoji` for an upvote) stay in their accounts, in the rooms space, and the site neither shows them nor writes any more. There were two projects in it on the day it closed, and no lines in its channel of chat. The two collections keep their lexicons, and signing in still asks for `experiment`: taking it out would change what the site asks each server for, and nobody signed in would gain anything. `src/lib/atproto/records.ts` still checks both, so the back room can say what a reported one is.

### Moderation

The group can label a record in the rooms space with a `com.atproto.label.record` of its own. A record labelled `!takedown` or `!hide` by the group is left out of the rooms. For the whiteboard, that takes the drawing's eraser strokes away with its ink. A record labelled `pin` is pinned to the top of its room (see [Pinning](#pinning)). Labels from anyone else are ignored, and so is a label whose `exp` has passed. There is no standard yet for taking a space label back, so a label stands until the group deletes it. `src/lib/atproto/labels.ts` reads them.

Members report things, and admins and moderators act on them as the group, from a room's "…" menu or from the back room (`/backroom`).

#### Reporting

The "…" beside what someone wrote (`src/lib/moderation/ModMenu.svelte`) has Report for any member except whoever wrote it:

- a line in the chat, a thread or reply in the old forum, a poll or a comment on one, an icebreaker answer or a reply to one;
- a post or comment on redth.at;
- since 23 December 2026, an icebreaker question a member added, an album or a comment on one on Grain, an ask on the Rainshare board with the work turned in and the comments under it, and a note or drawing on the whiteboard, where the Move tool finds it ([The whiteboard](#the-whiteboard));
- since 24 December 2026, a tape on the shelf in Create ([The shelf of tapes](#the-shelf-of-tapes)).

There is no Report on one photo of an album (the album has it, and the note can say which photo), on "I'm on it" on the board, or on a person. The form asks for one of the spec's reason types (rude, spam, misleading, sexual or graphic, breaks a rule, something else) and takes an optional note of up to 2,000 characters. It sends `org.atgrp.mod.submitReport` to the group's host with service auth from the member's own server. That method is in `org.atgrp.authParticipate`, which every sign-in already asks for, so reporting needed no new permission and sent nobody back to sign in.

"Breaks a rule" is offered only when the group has rules. The rule's title goes at the top of the note, and the rule's record goes in `rule` when `getGroup` gives one; the group had no rules on 20 December 2026, so I haven't seen what it gives.

The report names the record by its address in the space it is in (`at:space/…/<repo>/<collection>/<rkey>`), which is how the group's labels name it too. The method's published lexicon says a subject is a record's URI or an account's DID, and that whoever reports it must be able to read its space, so the redth.at, Grain and Rainshare spaces need nothing more than the rooms do. The group's queue, read on 23 December 2026, has entries under addresses of this form, made by the group's own labels. No report had reached it by then, so I still haven't seen canopy.site take one. If it doesn't take the subject, it answers `InvalidSubject`, and the form says "That isn't in this group."

Since 24 December 2026 a report tells the group's admins and moderators that there is one, by Bluesky DM or on a device for those who ticked it. Those signed in as the group also have a line among their notifications, which doesn't count on the bell. None of these say what was reported, whose it was or who reported it: [push.md](push.md#reports) has how it goes and what it misses. A report made in another app isn't announced by this site. I don't know whether canopy.site tells anyone itself.

#### Acting as the group

Everything else is done by the group's own account, as the Atmosphere Groups spec has it for group actions. The site starts an OAuth sign-in for the group's account; the group's host has the person prove who they are through their own server, checks their roles, and asks them to agree. The session it gives is held to what that person's roles allow.

The site keeps that session beside the person's own (`account.groupSession` in `account.svelte.ts`). The OAuth library remembers one current account per browser, so when the group's sign-in comes back the site points the library at the person again, and notes which person the group session belongs to (`simcluster:as-group` in local storage). A group session that belongs to someone else, or that turns up with nobody signed in, is signed out. Signing out of the site signs out of both. Someone who signs in to the site with the group's own handle is signed out of it again and told to use their own account.

The group sign-in asks for `MODERATE_SCOPES`:

- `atproto`.
- `include:org.atgrp.authModerate`, the spec's moderation set: labels in the group's meta and members spaces, deleting memberships, and the queue methods (`querySubjects`, `querySubjectHistory`, `updateSubject`).
- `space:net.simcluster.rooms?authority=<the group>&skey=self&collection=com.atproto.label.record`, for labels in the rooms, which the set leaves out.
- The same for `at.redth.forum`, `social.grain.group.pool` and `dev.rainshare.board`, so that Hide works on redth.at, on Grain and on the Rainshare board. The last two were added on 24 December 2026. Someone who signed in as the group before one of them was added stays signed in, and is asked to sign in as it again the first time they hide something there (`readyFor` in `moderation.svelte.ts`).

canopy.site's authorization server metadata lists only `atproto` under `scopes_supported`, so I can't tell from it whether it grants the rest. Everyone is asked for all of them, whatever their roles, so a moderator's sign-in asks to label on redth.at, which their role doesn't have. I don't know whether the host turns such a sign-in away or grants what the role allows.

#### Hiding and showing

Hide writes a label with `val: "!hide"` into the group's repo in the space the record is in (`com.atproto.space.createRecord`), naming the record's URI and the time. The moderator's own browser leaves the record out at once and put it back if the host refuses; other members' browsers leave it out when they next pull. Undo, and Show again in the back room, delete every label that hides it.

That is the rooms for most things, and the community's, the pool's or the board's own space for something on redth.at, on Grain or on the Rainshare board (`hidesIn` in `src/lib/atproto/moderation.ts`). An album, a comment on one, an ask, the work turned in for it and a comment under it can each be hidden since 24 December 2026. Hiding an album takes all of it out, and there is no hiding one photo of it. Hide is offered only where the host says the person may label in that space (`viewer.labelSpaces`), so someone may have it in the rooms and not on redth.at.

Pressing Hide while not signed in as the group says so in the menu first. "Sign in as the group" goes to canopy.site, and on coming back the site hides the record, if that is within 15 minutes and its space still has it (`simcluster:as-group-after` in session storage, which Pin and Unpin use the same way). For something in a space of its own, that waits until its room has opened the space.

#### Pinning

Whoever may hide things in the rooms may pin them too: a line in the chat, a forum thread, a reply to a thread, or a poll. A reply to a reply can't be pinned, since it stays under what it answers. The "…" menu has Pin…, which asks how long for: an hour, a day, a week, until it is unpinned, or until a date and time. On something already pinned the menu has Unpin and Change how long instead.

A pin is a label like Hide's, written as the group into its own repo in the rooms space, with `val: "pin"`. A pin for a set time carries the label's `exp`. Every member's browser stops showing it once that time has passed, within 30 seconds, since that is how often the site's clock ticks. The label record stays in the group's repo after it lapses; nothing deletes it. Unpin deletes every pin label on the record, and its Undo pins it again until the same time. Changing how long writes a new label, then deletes the old ones. If two labels pin one record (two admins pinned it at once, say), they count as one pin that lasts as long as the longer of them. `src/lib/talk/pins.ts` reads them, and has tests.

Where pins show:

- **The chat.** Each channel has a strip over its log for the lines pinned in it. It holds the latest pinned line, with the rest behind "2 pinned" (or however many). Pressing a pinned line in the strip scrolls the log to it and lights it for a moment. Pinned lines in the log have a bar down their left side. A pinned line older than the 400 the log keeps is still in the strip, read from the rooms, but has nowhere to go to. Whoever may pin, once signed in as the group, also gets Unpin (×) in the strip.
- **The forum's list.** Pinned threads come first, latest pinned first, then the rest by latest activity, each pinned one with "Pinned" or "Pinned until …" over its title. "Other threads", beside an open thread, keeps the same order and marks them with a pin.
- **A thread's replies.** Pinned replies come first, with the replies under them, and say so over who wrote them.
- **The polls.** Pinned polls come first, latest pinned first, then the rest newest first, each pinned one edged in the room's colour with "Pinned" or "Pinned until …" over its question. "Still open" leaves out a pinned poll once it has closed, as it does any other, so a pinned poll that has ended stays at the top of "All" until it is unpinned or its pin runs out. A poll's own page says it is pinned over the question, and "Other polls" beside it keeps the same order and marks the pinned ones with a pin. A comment on a poll can't be pinned.
- **The back room.** Everything pinned, when, and until when, with Unpin.

Pinning asked for no new permission. The group sign-in already asks for label records in the rooms space (`MODERATE_SCOPES`), and a pin is one.

The host keeps a history of label writes, and makes an entry in the queue for whatever the group labels, reported or not. So something pinned or hidden from its "…" menu is in the back room's queue with no reports. Since 24 December 2026 those are folded away under what members reported, behind a row that says how many there are and why they are there. In its history a pin reads "Pinned" and "Unpinned" (`eventLine`). The group's own queue has both kinds of entry (read on 23 December 2026), so canopy.site takes a `pin` label.

What I don't know yet:

- The spec doesn't mention `exp` at all. If canopy.site keeps the record as written, timed pins work as above. If it drops fields it doesn't know, a timed pin would stay up for everyone, once their browsers read the stored record, until someone unpins it.

#### The back room

The account menu has Back room for anyone whose roles let them read reports, resolve them, put members out or label in the rooms. `powersOf` in `src/lib/atproto/moderation.ts` works that out from the host's answer about the person (`viewer.actions` and `viewer.labelSpaces`). Anyone else who opens the page is told it isn't for their roles. The page decides only what to offer; the host decides what is allowed.

Since 24 December 2026 the page shows one part at a time: Reports, Hidden, Pinned and Members. `partsFor` in `src/lib/moderation/backroom.ts` gives someone the parts their roles let them use, so Reports is there only for whoever may read them and Members only for whoever may put someone out. The parts are a row of tiles under the heading, each with its count, and on a phone they are on the dock (`DockTools.svelte`), in reach from the foot of a long list. The address names the part that is open (`/backroom?show=members`), so a reload comes back to it. The Reports tile counts what members reported and nobody has resolved, with a plus after it when the host has more than it has given, and shows a lock without the sign-in as the group. Before that the page was all four lists one under the other, and at a phone's width it ran off the right edge of the screen: a member's name, handle and roles were kept on one line, and the page's grid grew as wide as the longest of them. Every column in the page is now `minmax(0, 1fr)`, a long name or handle is cut short with an ellipsis, and a long word in what someone wrote breaks.

Signed in as the group, the page says so in one line with a way to stop. Otherwise a card says what the sign-in is for and offers it. What was done, with Undo, and what went wrong are said at the foot of the window (`ModNote.svelte`), as they are in the rooms.

Its parts:

- **Reports**, once signed in as the group, open or resolved (`querySubjects`, read by `Queue.svelte`). Each is a card (`QueueItem.svelte`): whose it is and what it is, which is a link to where it is when it has a place of its own, then what it says as far as the space it is in still has it. A drawing is drawn small (`Sketch.svelte`). Under that a strip says how it stands, "3 reports · came in 44 min ago · last change 12 min ago" (`queueFacts`), and pressing the strip unfolds its history (`querySubjectHistory`), with who did what where the host says, and a box for a note to the other moderators. Resolve and Open again send the note with them when one is typed (`updateSubject`), and Hide for everyone or Show again is beside them where the person may label. In the open list, what nobody reported is folded away under the rest (`sortQueue`), and the tile counts only what members reported. A line under the list says they can be told of new reports, with a link to Notifications in Settings.
- **Hidden**: what the group has hidden in the rooms, from the labels every member already reads, with Show again. This list shows without the group sign-in; Show again needs it. Something hidden on redth.at, on Grain or on the Rainshare board isn't in it: its Show again is on its entry among the reports, which hiding makes if nobody had reported it, and the part says so.
- **Pinned**: what the group has pinned in the rooms, from the same labels, each a link to where it is, with Unpin, which needs the group sign-in too.
- **Members** (`MemberList.svelte`), with their handles and roles, and a box to find one by name or handle once there are eight or more (`findMembers`). Put out, for someone signed in as the group, asks first: the question opens in the member's own row, and the button that does it is not where the first one was. Before 24 December 2026 the same button asked "Press again to put them out" where it stood, so two quick presses in one place could put someone out. It deletes the group's membership record for that member in the members space, and the host then takes them out of the spaces' writer sets. Only an invitation brings them back.

Under whichever part is open is a link to Canopy's console for roles, rules, invitations and the group's profile.

#### Who can do what

As the group's roles stood when I read its configuration on 20 December 2026:

- **admin** can label in every space, so admins get all of it.
- **moderator** has `eject`, `mod.read` and `mod.resolve`, through `include:org.atgrp.authModerate`. That set covers labels in the meta and members spaces only, so on its own a moderator could read and resolve reports and put members out, but not hide things in the rooms.
- On 20 December 2026 the moderator role was given `space:net.simcluster.rooms?skey=self&collection=com.atproto.label.record` as well, so that moderators can hide things in the rooms. Since 24 December 2026 it has the same for `social.grain.group.pool` and `dev.rainshare.board`, for Grain and the Rainshare board. It has nothing for `at.redth.forum`, so a moderator who isn't an admin can't hide things on redth.at. Canopy's summary of the role doesn't list a `label` action for it, as it does for the admin's `space:*` grant, so I don't know yet whether the host counts it. Whether a moderator sees Hide depends on the host listing the space in their `viewer.labelSpaces`, and whether it works depends on the host granting that space's label scope at the group sign-in. Nobody held the role on 20 December, so neither has been seen. If it doesn't take, the menu offers moderators Report and nothing else, and the back room says why.
- The moderator role's `canAssign` is empty. I don't know whether the host takes that to mean a moderator can't put out a plain member.

Before 23 December 2026 a report from redth.at read "Something outside the rooms", with its address and no Hide. The back room opens redth.at's space, the Grain pool or the Rainshare board when something in it is in the list, as the moderator and not as the group, and says so when it can't be read. Those records haven't been checked the way the rooms' have, so what it shows of one is taken from it a field at a time and cut short (`poolGist` in `moderation.ts`).

Labels on a whole account go in the members space, which the rooms don't read, so the back room offers Put out rather than an account label. Labels the group defines for itself (warnings, say, rather than hiding) are not in the site.

#### What was and wasn't tried

The group's queue on canopy.site, read on 23 December 2026, has a `!hide` and a `pin` label on records in the rooms, so the host takes the labels that Hide and Pin write, though the queue doesn't say whether this site wrote those. The rest hasn't been tried with real accounts or against canopy.site. It has unit tests (`moderation.test.ts` for powers, the queue, history and what a record says; `records.test.ts` for reading and writing labels) and was looked at in Chromium with the account, the group's answers, the rooms and the queue stood in for: the menu in the chat and the forum as an admin and as a moderator, the report form, and the back room signed in as the group and not, in a desktop window and a phone-sized one, and as a plain member. Pinned polls were looked at the same way: the list's order and marks, a poll's own page and "Other polls", and the menu as an admin and as a plain member, in a desktop window and a phone-sized one. The menu's Pin was not pressed through to a write.

The places Report was added on 23 December 2026, and the back room's reading of the other spaces, were tried in Chromium the same day, with a made-up member, made-up records and the host's answers standing in for real ones, in a wide window in light and at a phone's width in dark. Report was opened and sent from the chat, redth.at, an album and its comment, an ask with its work and its comment, an icebreaker question, and a note and a drawing on the whiteboard, and each named the right record. The menus were opened as an admin too, for where Hide shows. In the back room, a reported line, post, album, ask, note and drawing were read, along with an album that was not there, and a redth.at post was hidden and shown again, with both writes going to redth.at's space.

Hiding on Grain and on the Rainshare board, and what tells a moderator of a report, were tried in Chromium the same day in the same way. An album, a comment on it, an ask, its work and a comment under it were each hidden, with the label going to the right space, the thing going from the page at once, and Undo bringing it back. Someone whose roles don't label there had no Hide. Someone signed in as the group from before was sent to sign in again, and the album or the ask was hidden once they were back. With an older sign-in still in place after that, they weren't sent round again.

The back room as it has been since 24 December 2026, one part at a time, was looked at in Chromium that day with a made-up admin, eight made-up members (one with a very long name and handle), the rooms, the queue and the host's answers stood in for. Before the change the page measured 466px across in a window 393px wide; after it, every part measured the window's width at 393px, 360px and 320px, and nothing in it reached past the right edge. Each part was looked at at a phone's width and in a wide window, in light and in dark: the reports open, resolved, empty, being read and failing to be; a report's history unfolded with a note typed; what nobody reported, unfolded; Hidden and Pinned; the members, the box that finds one, and the question Put out asks. So were the page without the sign-in as the group, as a moderator who can't hide things, as a plain member and signed out, and going from one part to another from the dock with the page scrolled down. Resolve and Put them out were pressed, and went to stand-ins, never to canopy.site: the report left the list, the member left theirs, and both counts went down by one. Hide for everyone, Show again and Unpin were not pressed. None of it has been tried with a real admin's account, on a real phone or in Safari.

Not yet seen:

- a report reaching canopy.site, from any room;
- whether canopy.site grants `MODERATE_SCOPES` as written, or only some of them;
- whether the queue methods work sent straight to the group's own server (canopy.site, which holds the group's account) with the group session and no `atproto-proxy` header;
- a label written into redth.at's space, Grain's or the Rainshare board's, which the group sign-in asks for but which I haven't seen used;
- whether grain.social and rainshare.dev honour the group's `!hide` in those spaces. If one doesn't, something hidden here still shows there.

## The Rainshare room

[Rainshare](https://rainshare.dev) is a board where people ask for things they'd like made, and others point their agents at them and send pull requests. It has boards for groups: a space of the type `dev.rainshare.board`, key `self`, that the group makes and whose members read and write. The Rainshare room is this group's board, inside the site.

### The space

It was made on 20 December 2026, with the same policy as the rooms space: members and admins read and write, and `publicRead` is false. To make it again, or for another group, an admin creates a space of the type `dev.rainshare.board` with the key `self` and that policy. Until it exists, or if a member can't read it, the room says the group has no board to open.

Rainshare's repo has the space type's lexicon (`dev.rainshare.board`), which lists its collections, and publishes it when Rainshare is deployed. The site's sign-in names the collections anyway, as it does for the rooms, so a member's server need not look the lexicon up.

### Records

They are Rainshare's, not the site's, and the room makes them with Rainshare's own code: `src/lib/rainshare/kit.js`, a bundle Rainshare builds (`npm run build:kit` in Rainshare's repo) that `node scripts/vendor-rainshare-kit.mjs` copies in from a checkout beside this one. Its types are written by hand in `kit.d.ts`. So an ask made here is the same record an ask made on rainshare.dev would be, and the prompt the room gives an agent is the one Rainshare gives.

| Collection               | What it holds                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `dev.rainshare.seed`     | An ask: a title, what's wanted, where the work is, its size, and that it's the group's.                   |
| `dev.rainshare.take`     | That someone's agent is on an ask, until a day they give.                                                 |
| `dev.rainshare.delivery` | Work turned in: the link to a pull request.                                                               |
| `dev.rainshare.comment`  | A comment on an ask.                                                                                      |
| `dev.rainshare.profile`  | Rainshare's profile record. The room doesn't write it; it's in the scope because the space type lists it. |

### What the room does

`src/lib/rainshare/space.svelte.ts` reads the space the way `rooms.svelte.ts` reads the rooms: the writer set from the group's host, then each changed repo from its owner's server, every 20 seconds while the tab is visible. It is loaded only when a member first opens the room, and closed when they sign out. `board.ts` puts the board together from what was read (pure, with tests): each ask with its takes, turn-ins and comments, where it stands, and nothing the group has taken out. A record in which a field the room reads is of the wrong kind is left out whole, and so is an ask whose words are over Rainshare's 10,000 characters, or whose notes or link are over 2,048. Fields it doesn't know are let be.

The room lists the asks in sections, by where each stands (`sectionsOf` in `board.ts`), newest first in each:

- **Wanted**: nobody is on it. Always there, even with nothing in it.
- **On it**: someone has said they're on it, and their day hasn't run out. Once it has, the ask is back under Wanted.
- **Turned in**: there is a turn-in, whether or not someone else is still on it. It stays here until whoever asked says which one did it, or closes the ask.
- **Done or closed**: folded away.

On it, Turned in, and Done or closed show only when there is something in them.

A member can:

- ask, for something on this site, for one of their projects, or for an idea (see [Asking](#asking) below);
- copy the prompt for their agent, or read it first. If Rainshare's checks flag the ask (words aimed at agents rather than people), the room says so, and copying it takes a second press, as on rainshare.dev;
- say they're on it, for Rainshare's default of a day, and take that back;
- turn in a pull request, and comment;
- for their own ask: close it, reopen it, delete it, and say which turn-in did it.

For anything else (sending an ask straight to an agent, Rainshare's settings), the room links to the ask, the group's board, or the asking form on rainshare.dev.

### Asking

The form (`src/lib/rainshare/AskForm.svelte`) starts by asking what it is, and writes the same record rainshare.dev's form would (`draft.ts` turns what was typed into the input for Rainshare's `records.seed`, with tests):

- **Something for this site.** The ask points at the site's own repository, `REPO_URL` in `src/lib/site.ts` (dame-is/simcluster on GitHub), as a project that works and is still changing, so a helper's agent sends its pull request there. It can say which part of the site it's about (Home, a room, About, Group, Notifications or Settings), which is added to the end of what was written as a line like "Where on the site: the Polls room, at /polls." This is the default, and how members say what they'd like added to the site or fixed. Above the list, a card says how many suggestions there are and has a button that opens the form for one; in the list, an ask about the site's repository or one of its issues is marked "For this site". A link to `/rainshare?suggest` opens the form the same way, and the About page has one.
- **A project of yours.** The form looks for the member's repos the first time it's picked: on Tangled and knotless by their DID, and on GitHub by a username (`finder.svelte.ts`). The username is the one they gave rainshare.dev in its settings (a public record in their own account, `dev.rainshare.preferences`), or one they type here, which is kept in this browser's `localStorage` (`simcluster:rainshare-github`). Only their own public GitHub repos are listed, without forks or archived ones; a repo in an organization can be pasted. Picking a repo lists its open issues, and picking an issue starts the title and what's wanted from the issue's own (cut at a paragraph, with a note, if it's over Rainshare's 10,000 characters). Picking another issue replaces what was started, and picking none takes it out, but neither touches what the member wrote. A pasted link to an issue is looked up the same way. Then how far along the project is.
- **An idea.** No repository, and whose it will be: whoever builds it keeps it (more than one helper can try at once, unless that's unticked), or it's started for whoever asked.

All three have a size, and under "More options" whether tests are wanted, which model families and how capable a model, tags, anything else, a link to a longer spec, and whether more than one helper can try at once, as rainshare.dev asks them. An idea someone else can run with leaves out tests and models, as rainshare.dev does.

The lists come from Rainshare's kit, through each forge's public API from the member's browser: `api.tangled.org`, `knotless.dev`, `api.github.com`, and their own server and `plc.directory` for their Rainshare settings. Nothing is signed in to and nothing is written there. GitHub answers about 60 requests an hour for each address without a sign-in; listing repos, a repo's issues and an issue's words take one each.

A suggestion for the site is a members-only ask, like any other on the board, and its pull request goes to a public repository. Rainshare's prompt tells the helper's agent so: describe the change itself in commits and the pull request, and don't quote the ask, name who asked, or mention the group, unless the helper says that's fine.

### Moderation

As in the rooms: the group labels a record in the board's space with a `com.atproto.label.record` of its own, `!takedown` or `!hide`, or labels a member's DID to take out everything they wrote. Labels from anyone else are ignored. `labelSpaces` in `org.atgrp.internal.getGroup` lists the board's space for the group's admins, so they can label there.

Since 23 December 2026 an ask, the work turned in for it and the comments under it have Report in their "…" menu ([Reporting](#reporting)). Since 24 December 2026 they have Hide for everyone too, for whoever may label in this space ([Hiding and showing](#hiding-and-showing)).

### Not tried yet

- None of it has been tried with real accounts: reading the board, writing an ask, a take, a turn-in or a comment, or whether members' servers grant the board's `space:` permission. The views were looked at in a browser with the space stood in for, and `board.ts` has unit tests.
- The asking form was tried in a browser with the board and the forges stood in for (GitHub's, Tangled's and knotless's answers, and a member's Rainshare settings, written by hand to the shapes Rainshare's code reads). It hasn't been tried against the real forges from the site, so a change in one of their APIs would show only there. The room's list, with its sections, its suggestion card and "For this site" marks, was looked at in a browser on 21 December 2026 with the member and the board stood in for, not with a real board.
- Whether rainshare.dev shows asks made here, and the reverse, depends on both reading the same space with the same records, which they should, but that hasn't been seen.
- The room reads the group's labels without asking for the label collection in its scope, as the rooms do. If a server ever refuses that, labels would stop being read and nothing would be taken out.
- The kit is a copy. When Rainshare changes its records or its prompt, the copy has to be taken again.

## Rooms under construction

A room listed in `UNDER_CONSTRUCTION` in `src/lib/rooms.ts` is still being built, and only members whose roles in the group include `admin` can go in, to try it. Nothing is listed now. Music, in Create, was for the first part of 24 December 2026, and opened to members later that day (`docs/create.md`). redth.at was, until it opened to members on 21 December 2026, and Grain was, under the name Photos, until it opened on 22 December 2026. The site reads the roles from the host's answer about the signed-in member (`group.standing.roles`, `isAdmin` in `src/lib/atproto/access.svelte.ts`). To any other member, `gate` answers `building`: Home, the menu of places, the overview and the card of a picked room mark the room "Under construction" instead of "Members only", the page says it isn't open yet (`src/lib/ui/Locked.svelte`), and the tour leaves it out (`progressOf` in `src/lib/tour/steps.ts`). Their browser doesn't open the room's space either: each room's page connects only when `gate` lets them in, and the layout closes the space if that stops being so. An admin in the room sees a line under its name saying members can't come in yet.

This is what the site shows, not what keeps a space private. The photo pool's space lets every member read and write, so a member can read it from Grain or any other app. Someone who isn't a member is shut out as from any members' room, with no mention of the building work. Taking a room out of `UNDER_CONSTRUCTION` opens it to members.

A page of a room (`SUBROOMS` in `rooms.ts`) can be listed by its own id, which shuts that page and leaves the room that holds it open. Music is listed that way, so that Create stays open for the Whiteboard, its other page: `gate(room, sub)` answers `building` for Music's page and `open` for Create's front, the door to Music is marked "Under construction" on Create's front and in the lists of places, and going to Music's page does not tick Create off the tour.

Only members' rooms can be listed there, or a page of one: `gate` lets anyone into an open room before it asks who they are, and `src/lib/rooms.test.ts` checks that the two lists don't overlap.

## The redth.at room

[redth.at](https://redth.at) is a forum built on Atmosphere Groups and spaces, launched in alpha on 20 December 2026. A group's community on it is a space of the type `at.redth.forum`, key `self`, which the group makes and whose members read and write. The redth.at room is this group's community, inside the site. It has the forum's place on Home ([The forum, which has closed](#the-forum-which-has-closed)).

The room opened to members on 21 December 2026. Before that, only the group's admins could go in, to try it.

The space was made on redth.at on 21 December 2026. Its policy: members read and write, admins too, and admins may also write the group's topics and labels; `publicRead` is false. Until a group has one, or if a member can't read it, the room says there is no community to open.

### redth.at's records

redth.at's code isn't public, so the room's code (`src/lib/redthat/`) is written from the lexicons it publishes from its own account (`redth.at`, `did:plc:zxafuu73y227xvsr3ubkmfko`), and checked against the first records in the group's space.

| Collection               | What it is                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `at.redth.forum.post`    | A post: a title, and any of some words (with links and mentions), a topic, and one thing shared: up to eight pictures, a link, or an article on standard.site. |
| `at.redth.forum.comment` | A comment, on the post (`reply.root`) and answering the post or another comment (`reply.parent`). Words, and up to four pictures.                              |
| `at.redth.forum.vote`    | Up or down, on a post or comment. Its key is the subject's author's DID and the subject's key (`did:plc:…:3n57…`), so each member has one vote on each thing.  |
| `at.redth.forum.topics`  | The group's topics, in the group's own repo under `self`, and a reading list. The room shows them; it doesn't change them. Admins set them on redth.at.        |

Records point at each other by their address in the space (`at:space/<group>/at.redth.forum/self/<repo>/<collection>/<key>`), as redth.at writes them. The room also reads a plain `at://` address in case another app writes one.

### What the room does

`src/lib/redthat/space.svelte.ts` reads the space the way the Rainshare room reads its board: the writer set from the group's host, then each changed repo from its owner's server, every 20 seconds while the tab is visible. It is loaded only when a member first opens the room, and closed when they sign out. `community.ts` puts the community together from what was read (pure, with tests): the posts with their votes and comments, each member's latest vote on each thing, and nothing the group has taken out.

A member can:

- read the posts by Hot, New or Top, and narrow them to a topic. Top is by score. Hot is the room's own sum, the score plus one worn down by the post's age in hours to the power 1.5, as Hacker News ranks; redth.at's own Hot may differ, since its code isn't public;
- post: a title with a link, some words or both, and a topic and pictures if they like. The form asks for the link or the words, since a title alone looks bare in the list; the rule is the site's own, so a post made on redth.at may have neither. A link gets the title and description of the page it goes to, from Cardyb as a Bluesky post's link card does, and the page's title fills the post's if it is empty. A post shares one thing, so with pictures the link goes at the top of the words;
- put a content warning on the pictures in a post or comment ([Content warnings](#content-warnings));
- vote a post or comment up or down, change the vote, or take it back;
- comment on a post, with pictures, or answer a comment. Comments nest and fold away as the forum's replies do, the best-liked first at every level;
- delete their own post or comment, from its "…" menu, which asks once more first.

The posts are laid out one of two ways, by a switch over them, and the browser remembers which (`view.svelte.ts`). `layout.ts` works out what each view draws (pure, with tests), and both read the same posts in the same order.

- **The floor** (`Floor.svelte`) is the default. Each post is a tile on the sheet's grid. A tile's size is its place in the order picked, so changing from Hot to New changes which posts are large. Its tint is how hot the post is among all the posts listed, whatever the order, and is a multiple of the tint a palette gives a room's tile on Home, so the words on it stay readable in every palette. A tile is signed at its foot with the disc of whoever posted it, and with their handle beside the disc where the tile is wide enough. The people who have commented have smaller discs, after the count of comments on the line under the title: the latest first, as many as the line has room for, without anyone hidden from the member. The two are kept apart because a lone disc on a post reads as its author's. Until 22 December 2026 the only discs on a tile were the commenters', at its foot, and a post with one comment looked as if the commenter had written it. A dashed plot at the end opens the form for a new post. Every tile has the arrows to vote with at the other end of its foot from its author, in a box on the card's paper so they read on any tint, with the score between them. A post is voted on there without being opened, and the line under the title says the comments and leaves the points to the arrows. Where the sheet has room (24 cells or more, so not on a phone), pressing a tile picks the post and its card stands beside the floor (`Picked.svelte`): who wrote it, the start of what it says, the arrows again, and the best-liked answer so far. Pressing the tile again opens the post, and so does the way in, an arrow that is a link of its own after the arrows to vote with. A tile five cells wide or more has it, which is every tile where the floor is at its widest; on a narrower floor the small tiles go without, and are opened by the second press or from the card. Where there is no room for the card, a tile is a link and one press opens the post. The arrows leave less of the foot for the author, so their handle needs a wider tile, and a wider one still beside the way in. The narrowest tiles, three cells wide, go unsigned: only the smallest phones have them, and a window only just wide enough for the card. The second and third posts' tiles are three rows tall, and their titles are set with the lines close, so two lines of title and the line under them stand clear of the arrows. A stub has nothing to vote on and nobody to name, and has only its way in. Until 22 December 2026 the tiles had the arrows only where there was no room for the card, and in a wide window a post was voted on from its card.
- **The ledger** (`Ledger.svelte`) is a table in a wide window, a line to a post: its place in the order on the same tint, the arrows, the title with who posted it, the topic, a bar of ups against downs, who is talking, and when the last word was and whose. It drops the bar and then the last word as the window narrows. On a phone it is a list, and every line has the arrows down its left side, so a post is voted on from the list without being opened.

The posts take the sheet's whole width in both, so the form for a new post is a box the room opens rather than a card beside the list (`aside={false}` on `src/lib/ui/Compose.svelte`; Rainshare, Polls and Grain keep the card).

In the ledger, on the card for a picked post and at the foot of a tile on the floor, posts are signed with handles, as lines in the chat are, rather than the names people go by. A tile too narrow for the handle has the disc alone. An open post and its comments have both, the name and then the handle. The handles come from the group's member list, or from a Bluesky profile the browser already has, so Bluesky isn't asked about anyone.

A new post or comment is voted up by its author as it is written, since redth.at does that: the first post and the first comment in the space each had one from its author, written the same second.

Pictures are uploaded to the member's own server, and the record in the space points at them. They are read back through the space (`com.atproto.space.getBlob`), since only members may see them, and checked against their CID. Only the usual types of picture are shown (`src/lib/atproto/pictures.ts`); for any other the room says the picture couldn't be loaded. The list of posts says how many pictures a post has rather than loading them; an open post loads its own.

### Moderation

As in the rooms and Rainshare: the group labels a record in the space with a `com.atproto.label.record` of its own, `!takedown` or `!hide`, or labels a member's DID to take out everything they wrote. Labels from anyone else are ignored. The "…" menu, in the corner of an open post or comment, has Report and, for whoever may hide things, Hide for everyone, which writes the label into the group's repo in this space rather than the rooms. Pinning is for the rooms only. Blocks and mutes work as they do in the forum: a post or comment from someone hidden from the member is a stub.

### Not tried yet

- None of it has been tried with real accounts: reading the space, posting, commenting, voting, uploading pictures, or whether members' servers grant the new permission. The room's model was tested against the shapes of the first records in the space, read through the group's host, and the type checker and the build passed. The pages were looked at in a browser with the space stood in for.
- The arrows on the floor's tiles were added on 22 December 2026 and tried in Chromium with a made-up member and community standing in for real ones: at a phone's width from 320 to 430 pixels and in a window too narrow for the card, light and dark, with presses made as touches. They haven't been tried on a real phone, where a thumb covers more than Chromium's touch does, or with a real account. Under Hot a vote can change the order, so the tile just voted on may move, as a line in the ledger does. The author at a tile's foot and the talkers beside its count of comments were added the same day and tried the same way, with made-up people, some with drawn pictures and some with initials: how real photographs read at the talkers' smaller size hasn't been seen. The arrows on the tiles of a wide window, where the card stands beside the floor, were added the same day and tried the same way with a pointer, in windows from 1,010 to 1,600 pixels wide, light and dark, with titles long enough for two lines and scores of one to four figures. A vote on a tile neither picked it nor opened it, the card's score kept up with its tile's, and the way in still opened the post.
- Whether redth.at shows a post made here as it shows its own depends on it reading what the lexicons say and nothing more. I couldn't load redth.at from where this was written, so the room links to the group's page there, not to each post, since I don't know redth.at's address for one.
- Whether redth.at honours the group's `!hide` labels the same way, I don't know. If it doesn't, something hidden here would still show there.
- In the group's settings, the moderator role is given label records in the rooms, Grain and the Rainshare board, and not here, and the redth.at space's policy gives label records to admins. So a moderator who isn't an admin may find Hide fails in the redth.at room until the role is given the same for `at.redth.forum`. I don't know whether canopy.site turns away the group sign-in for asking for more than a role allows, or quietly grants less.
- The pictures assume that a blob uploaded to a member's own server can be read back through the space, as the spaces documentation says. That hasn't been seen.
- The room doesn't count what is new, as the rooms with news do: it is read only on its own page, like Rainshare's board, and counting it would mean keeping the community open in the background. For the same reason neither view marks which posts have comments the member hasn't read: nothing keeps when they last looked.
- The floor and the ledger were added on 22 December 2026 and tried that day in Chromium, with a made-up member and a made-up community of thirteen posts standing in for real ones: both views in a window 1360 pixels wide, at four widths between 800 and 1100 pixels, and at phone widths from 320 to 390 pixels; the widest and the 390 pixel phone in light and in dark, the rest in light; picking a tile, voting from the card and from a ledger line, changing the order, narrowing to a topic, opening the form from the plot, opening a post with a second press and with the keyboard, changing the order with less motion asked for, the switch being remembered, the bones while the community is read, and a community with no posts. What the tiles and lines say was measured against what they are on in all eight palettes, light and dark, and passed 4.5:1 (7:1 in high contrast). Not tried: real accounts and a real community, a real phone, a browser other than Chromium, a screen reader, or a community of hundreds of posts, where every post is still a tile or a line since the list isn't cut into pages.

## The Grain room

[Grain](https://grain.social) is a photo-sharing app on atproto. Its galleries can be kept for a group: a space of the type `social.grain.group.pool`, key `self`, that the group owns and whose members read and write. The Grain room is a view of this group's pool inside the site. An album in the room is a Grain gallery, written with Grain's own record types, so the same records are meant to show on grain.social to members signed in there.

The room is named after the app. Until 24 December 2026 it was called Photos, and its id, its folder in `src/lib/` and the names in the code are still `photos`, as what members have written says (a line in its chat, who is in it, how far along the tour they are). Its old address, `/photos`, goes on to `/grain` (`src/routes/photos/+page.ts`), so a link in an old chat line or notification still opens the album it named. In this section Grain by itself is the app, and the room is the Grain room.

The room opened to members on 22 December 2026. Before that, only the group's admins could go in, to try it ([Rooms under construction](#rooms-under-construction)).

### Making the pool

It was made on 21 December 2026 with the group tools' `space_create`, as the group, rather than from Grain. Its policy is the one Grain's own code gives a pool (`make_pool` in `crates/grain-serve/src/groups/space.rs`, read the same day): the `member` role reads and writes, and it isn't public. It gives the `admin` role the same, as the group's rooms and Rainshare spaces do, so an admin without the `member` role can still get in. It is in the group's index of spaces, where Grain looks for a pool, and admins can label in it. When it was made it held nothing but the policy record the host writes into every space.

Grain's notes on groups ([`docs/groups.md`](https://github.com/grainsocial/grain/blob/main/docs/groups.md) in Grain's repository, read on 21 December 2026) describe the way Grain makes one itself: an admin connects Grain to the group from Grain, approving a read-only session as the group at the group's host, and then picks "Make galleries members-only", which asks the host for a session that can also make the pool and makes it. Being connected is also what lets Grain show the group's galleries; a group nobody has connected shows only its profile there. Whether this group has been connected wasn't checked. `make_pool`'s comment says a pool the host already has is the one it wants, so choosing members-only on Grain should take up this pool rather than make another. The code that does that is in a library Grain uses, which wasn't read, and none of it was tried, nor whether canopy.site, which hosts this group, answers Grain's connect flow as Grain's own host does.

The room reads `at:space/did:plc:abqp36iodrdpajuied3h3spq/social.grain.group.pool/self` (`GRAIN` in `src/lib/atproto/config.ts`). If that space were gone, or a member can't read it, the room says the group has no photo pool and links to the group's page on Grain. An admin sees a line more, naming the space's type and key.

### Records

All six are Grain's, in each member's own account inside the pool. Records in the pool name each other with plain `at://` URIs.

| Collection                  | What it holds                                                                          | The room writes it |
| --------------------------- | -------------------------------------------------------------------------------------- | ------------------ |
| `social.grain.gallery`      | An album: a title (up to 100 bytes), a description, and content warnings.              | Yes                |
| `social.grain.photo`        | One picture: the blob (up to 1,000,000 bytes), what it shows, its width and height.    | Yes                |
| `social.grain.gallery.item` | Puts a photo in an album, at a position.                                               | Yes                |
| `social.grain.photo.exif`   | Camera details for a photo, with numbers multiplied by 1,000,000 as Grain writes them. | No, only reads     |
| `social.grain.favorite`     | A member's favourite, naming an album.                                                 | Yes                |
| `social.grain.comment`      | A comment on an album, which can name one photo in it and the comment it answers.      | Yes                |

An album is written in one `com.atproto.space.applyWrites`, in the order Grain uses: the photos, then the gallery, then an item for each photo (`albumWrites` in `src/lib/photos/draft.ts`, with tests). The record keys are made before anything is written, so each record can name the others. No EXIF record is written: `src/lib/bluesky/images.ts` redraws every picture before upload, which drops what the file carried, location included.

Photos added to an album later go in one `applyWrites` too: the photos, then an item for each at the positions after the album's last (`addWrites` in `draft.ts`, and `next` on each album in `album.ts`). The gallery record isn't touched.

`src/lib/photos/album.ts` builds the albums from what was read (pure, with tests). A few rules there are the room's own choices:

- An item or EXIF record counts only from the gallery author's own repo, so nobody can add a photo to someone else's album. Grain reads an album in a pool the same way (`crates/grain-serve/src/read/group.rs` in Grain's repository, read on 21 December 2026).
- Photos are in item position order, then by date, then by key.
- One favourite counts per member, however many records they have on an album.
- A comment naming a photo that isn't in the album keeps its place but loses the photo.
- Dates in the future are read as now.
- An album with no photos shows only to its author, who can add photos to it or delete it.
- Records in the group's own repo are ignored, apart from its labels.

### What a member can do

Share an album of 1 to 20 photos (Grain's guide gives 20 as its own limit, and 2,000 pixels on the longer side, which is what `images.ts` scales to), each with a description, ordered by moving a photo earlier in the tray. A content warning can be put on the album: one of Bluesky's adult-content labels (sexual, nudity, porn) and graphic media, written as the gallery's self-labels. An album with a warning is covered, shown or left out of the list by the same rules as in the Feed ([Content warnings](#content-warnings)). In the list its cover is a hatched panel naming the warning; opened, the same panel stands in for the photos, with a "Show" button, and none of its pictures are fetched until that is pressed.

Add photos to their own album later, with Add photos beside it: the same tray, with a description for each, as many as keep the album to 20, going after the photos already there. Only the album's creator can. There is no setting to let other members add to an album: Grain counts only its creator's photos, so an album that took other people's would look different here and on Grain. None of Grain's own apps was seen adding photos to a gallery after it was made, so whether Grain shows the added ones in order, as its lexicon and the code that reads a pool suggest, hasn't been seen.

Open a photo full size, step through with the arrow keys, read its description and any camera details, and comment on that one photo from there.

Favourite an album, and take it back. Comment on an album or one of its photos, answer a comment, and delete their own comments. Comments are 300 characters (3,000 bytes), as Grain's lexicon has them.

Delete their own album. That deletes, in one write: their own comments and favourite on it, the items, the EXIF records, the photos and the gallery. Other members' favourites and comments on it stay in those members' accounts, naming an album that is gone, and nothing shows them.

Changing an album's title, description or warning, taking a photo out of one or moving it, and favouriting single photos are not in the room.

### How the albums look

The list shows each album as a small pile of prints on the room's paper (`stack.ts`). The cover is on top, whole and at its own shape, on a border of paper. Up to two of the album's next photos lie under it, turned 2 to 5.5 degrees and pushed a little the way they lean, so their edges show. How far each print turns comes from the album's id, so a pile looks the same each time and the piles in a list don't all lean alike. Pointing at an album, or moving to it with the keyboard, lifts its cover and fans out the prints under it; with less motion asked for, only the cover's shadow and the title's underline change. An album behind a content warning has the hatched panel on its cover and blank prints under it. So the list fetches up to three pictures for each album, where a single cover would need one.

An opened album starts with a line saying it is an album and how many photos it holds, then its title, large, on the room's paper, then what its creator wrote about it, who shared it and the favourite. Under that its photos run the full width of the room in rows (`rows.ts`). Each photo is whole, at its own shape, and each row is as tall as its photos need to fill the width. A row aims at a height that grows with the window, from 220 to 340 pixels, and ends with a photo or before it, whichever leaves it nearer that height. The last row stays at that height rather than being stretched, unless the whole album fits in one row: then the row grows as large as the width allows, up to 1.8 times the aim, so an album of one or two photos fills the page. The comments come after the photos, beside what can be done about the album.

### Reading, and the pictures

`src/lib/photos/space.svelte.ts` reads the pool the way the Rainshare board's space is read: the writer set from the group's host, then each changed repo from its owner's server, sixteen at a time, every 20 seconds while the tab is visible. After a failed read it waits longer each time, up to 90 seconds. It opens only when a member first goes to the room, and closes when they sign out.

A picture in the pool is a blob that only members may read, so it can't be shown by address the way a public picture is. `Picture.svelte` asks for one when it comes within half a screen of view; the space fetches it from the author's server with `getBlob` and the space's credential, checks it against its CID, and shows it from memory. Three are fetched at once, and 40 are kept after they go off screen so that going back to an album doesn't fetch them again. One that couldn't be fetched is asked for again the next time the album or photo is opened. Only the usual types of picture are shown (`src/lib/atproto/pictures.ts`). Pictures a member has just uploaded are shown from their own copy. The fetching and the keeping are `Pictures` in `src/lib/atproto/pictures.svelte.ts`, which the rooms use as well, for the pictures in the chat ([Pictures in the chat](#pictures-in-the-chat)).

### The permission

`PHOTO_SCOPES` holds the permission for all of the group's spaces (`GROUP_SPACES`), the pool among them, and `blob:image/*` for uploading. Since 22 December 2026 signing in asks for both, so the room opens without asking. For someone who signed in before that and hasn't allowed the photos, the room asks the first time they open it, with "Allow at" their server, which signs in again with these and everything the sign-in already had ([What signing in asks for](#what-signing-in-asks-for)). A write or read refused for want of the scope brings the same card back.

If the pool refuses the site itself (`AppNotAuthorized`), the room says an admin can let it in from the group's settings for its spaces, and that Grain still shows the albums.

### Blocks, mutes and labels

Blocks and mutes hold as in the rooms ([Blocks and mutes](#blocks-and-mutes)): an album or comment by someone hidden keeps its place as a stub, which reads "An album hidden because of a block" or, under a mute, has a Show button. A stubbed album's pictures aren't fetched. Hidden people are left out of "Favourited by", though their favourites still count. Unlike the rooms, the pool isn't screened before the page reads it, so behind a block stub the album's title is in the page's memory, though not on the page.

The group's labels work as they do on the Rainshare board: a `com.atproto.label.record` in the group's own repo in the pool, `!takedown` or `!hide`, on one record or on a member's DID. Grain reads them a little differently, going by its code (`crates/grain-serve/src/spaces/member.rs`):

- Grain hides on `!takedown` only. The room hides on both, as the rooms do.
- Grain also reads labels written in the pool by Grain's own moderation account. The room reads only the group's.
- Grain keeps, of each subject and value, only the label made last, until it expires, so a later label with an expiry ends an earlier one without. The room drops only labels that have themselves expired.

Since 23 December 2026 an album and a comment on one have Report in their "…" menu, and the back room shows what was reported ([Reporting](#reporting)). Since 24 December 2026 both can be hidden for everyone as well, by whoever may label in the pool's space ([Hiding and showing](#hiding-and-showing)).

### Not tried yet

- None of it with real accounts or the real pool, which was empty when it was made on 21 December 2026: reading, uploading, writing an album, adding photos to one, favourites, comments, deleting. The room was looked at in Chromium against a stand-in pool, wide and phone-sized, in light and dark, and `album.ts`, `draft.ts`, `rows.ts` and `stack.ts` have unit tests.
- The piles and rows with real photographs. The stand-in pool's photos are drawn landscapes of three or four shapes, so very tall or very wide photos, and a list fetching three full-size pictures an album from members' servers, haven't been seen.
- Whether the pool lets the site in. The group's other spaces do, but the pool hasn't been opened from the site yet.
- Whether members' servers grant the `space:` permission that covers the pool, and whether `getBlob` with the space's credential works against every member's server.
- Whether Grain shows an album made here as it shows its own, and the reverse. Both write the same record types to the same space, following Grain's lexicons and the order Grain's code writes them in, but that hasn't been seen.
- How the room copes with a large pool. Every album's records are read at the start, as the board's are, and pictures are fetched only when near the screen.

## Following and blocking

`src/lib/relations/` holds it: `read.ts` reads Bluesky's answers and makes the records (no requests, with tests), `relations.svelte.ts` makes the requests, and the components are the buttons and the line that says how two accounts stand.

### Reading

- **Who follows and blocks whom** is public on Bluesky, so it is read signed out, from Bluesky's public AppView, the same place the Directory reads profiles: `app.bsky.graph.getRelationships`, for the signed-in person and up to 30 other accounts a call. The Directory asks about everyone in it, which is 18 calls for 537 accounts. The answer has the URI of each follow and block record, which is what undoing one needs.
- **The Directory's filter by follows** reads those same answers: "You follow", "Follow you", "You follow each other" and "You don't follow", each with how many it keeps. An account with a block either way is kept by none of them, since a block hides follows; and while answers are still coming in, the counts show "…" and the line above the list says how many are left.
- **Who they know in common** (Bluesky's "known followers") is not public. The site asks the person's own server to pass `app.bsky.actor.getProfile` on to Bluesky's AppView, signed as them (the `atproto-proxy` header), and reads `viewer.knownFollowers`: how many people they follow follow the account, and the first five. It does this for one account at a time, on that account's page and in the Map's panel, not for every card in the Directory. That request tells Bluesky which profile the person looked at here, the way opening it on bsky.app would.
- **"Blocks you"** comes from the public answer, which names the other account's block record (`blockedBy`, or `blockedByList` for a list). Read as the person, `getProfile` says only that the account blocks them (`viewer.blockedBy` is `true` or `false`, with no record), so the known-followers read keeps what the public answer said, or marks it `unnamed` when there was nothing to keep (`mergeViewer` in `read.ts`). Before, reading known followers wiped "Blocks you" off the page.
- Bluesky's public answers are cached for up to 30 seconds (`cache-control: public, max-age=30` in December 2026). So once someone follows, unfollows, blocks or unblocks an account here, the page keeps what it knows about that account for the rest of the visit and does not let a later read overwrite it.

### Writing

- **Follow**: `com.atproto.repo.createRecord` in the person's own repo, collection `app.bsky.graph.follow`, with the account's DID as `subject`. **Unfollow** deletes that record (`com.atproto.repo.deleteRecord`). Pressing "Following" unfollows straight away, without asking again.
- **Block** and **unblock** are the same with `app.bsky.graph.block`. Blocking takes two presses, with what a block does said between them. Either holds in the rooms at once ([Blocks and mutes](#blocks-and-mutes)). A block that comes from a moderation list the person subscribes to is left alone: it is undone on the list, in a Bluesky app.
- Blocking someone they follow leaves the follow record where it is; the site does not delete it. While a block stands, the site shows the block and not the follows.
- What is written shows at once. If their server refuses, it is taken back and the reason shows beside the button for a few seconds.
- Someone who signed in before these permissions were added is asked to sign in again (the Directory and each account's page say so), and until then the buttons are off.
- Someone who left following and blocking unticked at sign-in sees the buttons off too, with a line beside them (on an account's page and in the Map's panel) or above the cards (in the Directory) that says so and offers "Allow at bsky.social". Who they know in common isn't read for them, since their server would refuse it. Who follows and blocks whom is still read signed out, so the pills and the Directory's filter by follows work as before.

## Where Bluesky links open

A link to a Bluesky profile or post opens in an app the visitor chooses. The About page's sources, the Feed, the Landmarks, an account's page and the Map's panel for an account all follow the choice. The Feed's "Copy the link" doesn't: it copies the bsky.app address, since it is usually for passing to someone else.

Which app is decided in this order (`src/lib/clients/client.svelte.ts`):

1. **An app picked on this site**, from the arrow beside "Open in…", the "Change" link above the About page's sources, the Links page in Settings, or the list beside a link (below) with "Always use the app I pick" ticked. "Ask each time" can be picked the same ways. The pick is kept in the browser's local storage (`simcluster:client`) and, for someone signed in, in their settings space ([Settings](#settings)). It is not sent anywhere else.
2. **Their Aturi client declaration**, for someone signed in who hasn't picked an app here: the app their public `to.aturi.client.declaration` record names for Bluesky links. Where it names one app for phones and tablets and another for computers, the browser's user agent decides which. See [The Aturi declaration](#the-aturi-declaration).
3. **Asking.** With neither, links are written as bsky.app addresses, and a plain press on one opens a short list of apps beside it.

### The list beside a link

`src/lib/clients/LinkPicker.svelte` is one copy for the whole page, in the layout. While the site is asking, it hears every press on the page and takes a plain left press on a link that `targetOf` (in `clients.ts`) reads as a bsky.app profile or post. The link itself is unchanged, so a press with a modifier key or the middle button, opening it in a new tab, and copying its address all still go to bsky.app. Links to feeds, starter packs and hashtags are not taken.

The list shows the six featured apps, with the rest under "More apps". Each is a link to the same post or profile in that app, opening in a new tab if the original link would have. Under them is a box, "Always use the app I pick", unticked each time the list opens. Ticked, the app pressed becomes the choice for every link and is saved like any other setting. In a wide window the list grows out of the link, above it if there is more room there; on a phone it comes up from the dock as a sheet. Escape or a press outside closes it and puts the focus back on the link.

### The apps

- **The list** is Aturi's catalog of Atmosphere apps, [`@aturi.to/waypoints`](https://www.npmjs.com/package/@aturi.to/waypoints) (MIT, no dependencies), version 0.1.4. The site lists the apps the catalog puts in its `bluesky-social` family and that can show both a profile and a post: in that version, six Bluesky clients (Anisota, Bluesky, Bluepy, Red Dwarf, Impro, Lea), five forks (Blacksky, Witchsky, Mu, Deer, Northsky) and Aturi's own page for a record, which, in the package's README, gives "a preview plus every client that can open it". The choosers list that one under "On Aturi's page". Updating the package updates the list.
- **The order.** Six apps are listed first, in the order chosen for this site: Bluesky, Blacksky, Impro, Anisota, Mu, Lea (`FEATURED` in `src/lib/clients/clients.ts`). The rest are folded under "More apps", which opens by itself when the app chosen is one of them. Parfait (parfait.social) has its place in that order already, between Mu and Lea, but the catalog does not list it yet, so it does not show. Once a version of the package that lists it is out, updating the package is all it takes, as long as the catalog calls it `parfait`.
- **The links** are made by the catalog too. A profile is linked by DID, so the link outlasts a change of handle. A bsky.app link (the About page's sources) is read with the catalog's `matchSupportedUrl`, then written back out for bsky.app; only if that gives the same address is it moved to the chosen app. Starter packs fail that check because the catalog does not recognise them, and feeds fail it because the catalog reads a feed's address as its maker's profile. Those stay on bsky.app.
- **The marks** are the catalog's SVGs (`@aturi.to/waypoints/icons`), drawn in the text's colour. They are fetched the first time the list opens, not with the page: Anisota's alone is 34KB.

### The Aturi declaration

Aturi has a lexicon for saying which app a person opens links in: `to.aturi.client.declaration`, one public record with the key `self` in the person's own repo. It holds a list of preferences, one per category (`bluesky-social` or `atproto-explorer`), each naming one app, or one for phones and tablets and another for computers. Any app may read it, and Aturi's own rule is to read it without asking but write it only when the person presses Publish. This site follows the same rule and reads only the `bluesky-social` preference.

As of December 2026 the lexicon is only on the `testing` branch of [atpota-to/aturi](https://github.com/atpota-to/aturi) (read at commit `8b498bf`). It is not on that repository's main branch, and `@aturi.to/waypoints` 0.1.4, the latest on npm, doesn't export the helpers for it. Aturi's lexicon activity figures, read through its MCP server in December 2026, showed none of this type written in the previous 30 days. Those figures may come from a sample, but few people, if any, seem to have one yet. The helpers are copied in for now: `src/lib/clients/preferred-clients.ts` is that commit's `packages/waypoints/src/preferredClients.ts` (MIT, copyright atpotato, LLC) with only its imports changed, and its tests came with it (`preferred-clients.test.ts`). Once a published version of the package exports them, the copy can go.

**Reading.** `src/lib/clients/declaration.svelte.ts` reads the record from the person's own server (`com.atproto.repo.getRecord`) when they sign in or open the site signed in, and again when they come back to the tab more than 15 seconds after the last read. No record is not an error; it just means links ask, unless an app was picked here.

**What Settings shows.** On the Links page, under "Your Aturi declaration", a signed-in person sees what their declaration says, if anything, and a line saying it is public. When the app picked here isn't the one it names, there is a button: "Publish Blacksky as your declaration", say. Nothing is written until it is pressed. "Ask each time" can't be published. When something picked here overrides the declaration, "Follow my declaration here" removes the pick (`blueskyClient` leaves the settings record), so the declaration decides again. A link goes to Aturi's Clients tab (`https://aturi.to/account#clients`) for picking apps for phones and computers apart, or taking the record down. That tab is on the `testing` branch; I don't know whether aturi.to has it in production yet.

**Publishing** (`publishBlueskyClient` in `src/lib/clients/declaration.ts`, with tests against a stand-in server) reads the record again, replaces only the `bluesky-social` preference, in the same place in the list, with one app for every device, and keeps every other preference and field as they were. It writes with `com.atproto.repo.putRecord` and `swapRecord` set to the CID it read. If another app wrote in between and the server answers `InvalidSwap`, it reads and tries once more. A phone and computer split for Bluesky links is replaced by the one app; the page says so beside the button when the record has one.

**The permission.** `account.declaring` is `yes`, `no` or `unknown`, like `account.posting`, and starts as `no` for everyone, since sign-in never asks for it. Then the button reads "Allow at bsky.social and publish Blacksky" (or the person's own server). Pressing it keeps the app in `sessionStorage` (`simcluster:publish-declaration`, for 15 minutes) and signs in again asking for the permission. Once they are back and the record has been read, the publish finishes on its own. If a write is refused for want of the scope anyway, `declaring` becomes `no` and the button asks again.

## Settings

Settings is sorted into eight areas, each a page of its own under `/settings` (`AREAS` in `src/lib/settings/areas.ts`). `/settings` is third in the list of places and in the overview, after Home and About, and linked from the appearance popover ("All settings") and from the account menu.

In a wide window the list of areas stays down the left of every settings page, each with a few words on how it stands ("Hidden until 4:12 PM", "2 muted", "Riso · dark"), so the page beside it holds one area and nothing else. On a phone `/settings` is that list, and each area is a page with a link back up to it. The words beside each area are worked out in `areas.ts` (pure, tested) from what `areas.svelte.ts` reads. The areas:

- **Presence** (`/settings/presence`), for members. Their status: an emoji and up to 60 characters, for a while or until cleared ([above](#statuses)). And who sees where they are: shown, or hidden for an hour, a day, a week or always ([above](#hiding-where-you-are)), which can't be changed until the tab knows the current choice.
- **Blocks and mutes** (`/settings/blocks`), for members: what blocks do in the rooms, Hide them or Show them for people they mute, with "Allow at …" when their sign-in doesn't let the site see their mutes, and who is hidden from them now: by name for those they block or mute, a count for those who block them ([Blocks and mutes](#blocks-and-mutes)).
- **Content warnings** (`/settings/warnings`): how pictures with a content warning are shown. Signed in, it lists what the person's choices on Bluesky come to. For a sign-in that doesn't let the site read them it has a button that asks, saying what is read and what is dropped ([Content warnings](#content-warnings)).
- **Notifications** (`/settings/notifications`): what reaches this device while the site is closed, what a tab left open tells a computer, and the steps for adding the site to a home screen ([docs/push.md](push.md)), all kept in the browser only. Also messages on Bluesky, when they are being sent ([docs/messages.md](messages.md)), which are for the person wherever they sign in and kept by the consumer.
- **Rooms** (`/settings/rooms`), for members: whether Home's pulls are on, and which rooms they watch, count only or have muted ([below](#which-rooms-say-whats-new)). Also whether what happened while they were away is offered as a card, as a notification, or not at all, and after 8 hours away or a day ([below](#when-you-come-back)), and whether the tour is out and how far round it they are ([below](#the-tour)).
- **Appearance** (`/settings/appearance`): system, light or dark, and the palette, with the same controls as the Appearance button among the site's tools. For members, the minimap: the small map of Home in the corner, open, folded or off. On a phone, the dock: full or folded, and which corner it folds into. The minimap and the dock are kept in the browser only.
- **Keyboard shortcuts** (`/settings/shortcuts`): which shortcuts are on, whether their hints show, and the keys for each ([docs/interface.md](interface.md)). Kept in the browser only.
- **Links** (`/settings/links`): the app Bluesky links open in, with the same list as elsewhere, plus "Ask each time" and, when they have one, their Aturi declaration. Signed in, it also shows what that declaration says, with a button to publish the app picked here ([The Aturi declaration](#the-aturi-declaration)).

`/settings` itself says where the settings are kept: which of the cases below applies, and which settings stay in the browser whatever the case. Each of those wears a "This browser" tag on its own page. It also tells a member that the browser keeps a copy of what it last read in the rooms.

On a page for members, someone who isn't one sees a single card saying what members do there, with a button to sign in or a link to the group. The pages are kept short: each setting is a card with its name, the control beside it, and a line or two on what it does. The longer telling (how a block shows, who can read the settings space) is folded under a line that names it. What a setting can't do stays in view, such as that blocks are kept by each member's copy of the site and so don't bind a member using another app.

### Where they are kept

Signed out, in the browser, as before: `simcluster:theme`, `simcluster:palette` and `simcluster:client` in `localStorage`.

Signed in, also in a personal space in the person's own account, `at:space/<their DID>/net.simcluster.settings/self`. It holds one record, collection `net.simcluster.preferences`, key `self`:

| Field                    | What it holds                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `presence`               | `shown` or `hidden`                                                                                                                                                                         |
| `presenceUntil`          | with `presence` hidden, when that runs out; left out for hidden until they choose otherwise                                                                                                 |
| `status`                 | their status: `emoji`, and `text` and `until` when it has them ([Statuses](#statuses))                                                                                                      |
| `theme`                  | `system`, `light` or `dark`                                                                                                                                                                 |
| `palette`                | the id of one of the eight palettes                                                                                                                                                         |
| `blueskyClient`          | the id of the app Bluesky links open in, from Aturi's catalog, or `ask`                                                                                                                     |
| `mutes`                  | `hide` or `show`: whether people they mute on Bluesky are hidden from them in the rooms; left out means hide                                                                                |
| `notificationsSeen`      | how far the notifications have been read ([docs/notifications.md](notifications.md#what-has-been-read))                                                                                     |
| `announcementsDismissed` | the announcements they have dismissed, by address ([docs/notifications.md](notifications.md#dismissing-one))                                                                                |
| `blueskyNotifications`   | no longer used: whether Bluesky notifications showed here too until 24 December 2026 ([docs/notifications.md](notifications.md#bluesky-notifications-until-24-december-2026))               |
| `roomsLooked`            | when each room was last looked at, and when keeping track began ([below](#what-is-new-in-each-room))                                                                                        |
| `roomNews`               | which rooms aren't watched, and whether Home's pulls are off ([below](#which-rooms-say-whats-new))                                                                                          |
| `tour`                   | how far round the tour they are, and whether it is out ([below](#the-tour))                                                                                                                 |
| `awaySummary`            | how the summary of time away is offered: `card`, `notification` or `off` ([below](#when-you-come-back))                                                                                     |
| `awayAfter`              | after how long away it is offered: `8h` or `24h`                                                                                                                                            |
| `roomMessages`           | true when they asked for what is about them, everything in a room, or a digest, by Bluesky message, so their browsers say when they are here ([docs/push.md](push.md#everything-in-a-room)) |
| `roomPushes`             | the same for everything in a room, or a digest, on one of their devices                                                                                                                     |
| `updatedAt`              | when it was last written                                                                                                                                                                    |

Every field but `updatedAt` is optional, and a field left out means the person hasn't chosen. Without `blueskyClient`, links follow their Aturi declaration or ask ([above](#where-bluesky-links-open)). The lexicons are `lexicons/net/simcluster/settings.json` (the space type) and `preferences.json` (the record).

A personal space can be read by its owner and by the apps they let in, and by no one else ([Spaces data](https://atproto.com/guides/spaces-data)). Their host keeps it like the rest of their data and can read it: it is private, not encrypted. Every request goes to the person's own server with their session (`src/lib/atproto/settings-space.ts`), so the site never needs a space credential for it.

Nothing is written for someone who doesn't change anything, with four exceptions: opening the notifications saves how far they have been read, looking in a room saves when (see [What is new in each room](#what-is-new-in-each-room)), and for a member, going into a room or doing a thing on the tour's list for the first time saves how far round the tour they are (see [The tour](#the-tour)). The fourth is `roomPushes`, saved again on a visit from a device that asked for everything in a room or a digest when another device has cleared it. The space is made the first time something is saved, so for most members it will be made the first time they look in a room. The other save nobody pressed for is described below: choices made in this browser before signing in.

### Keeping devices in step

`src/lib/settings/settings.svelte.ts` does this, and `src/lib/settings/prefs.ts` reads and builds the record (no requests, with tests).

- **Reading.** When someone signs in or opens the site signed in, when they come back to the tab more than 15 seconds after the last read, and before each presence write if the last read is more than 30 seconds old. What the account holds wins over what the browser had.
- **The first read of a visit** adds to the account what was chosen in this browser and never in the account: a theme other than the system's, a palette, an app or "Ask each time", how and when the summary of time away is offered, or Hidden (with its time, if it has one and it hasn't run out), how far the notifications were read here when that is further than the account has, any room looked at here later than the account says, anything on the tour ticked off here that the account doesn't have, and any announcement dismissed here that it doesn't have. So signing in never undoes a choice. For presence it only goes that way: Hidden chosen while the account couldn't be reached stays Hidden.
- **A time to be hidden until** is taken away the same way when someone chooses Always or shows themselves again: a save sends `presenceUntil: null`, and another device that reads a record without it drops its own.
- **A status** is only ever taken from the account, never added to it from the browser, since it isn't kept in the browser. Clearing it saves `status: null`, and another device that reads a record without it clears its own.
- **`roomMessages` and `roomPushes`** are only ever taken from the account too, and cleared the same way. Neither is a setting anyone sees: they follow the ticks under Notifications.
- **The app for Bluesky links** is the other setting that can be removed rather than changed ("Follow my declaration here"). A save sends it as `null`, which drops the field, and another tab or device drops its own pick at its next read. A device that hasn't read since, opening a new visit, adds its pick back on that first read, as above.
- **Saving.** A change holds on the page at once and goes to the account 600 milliseconds later, so a run of presses is one write. Each save reads the record first and changes only the fields changed here. Fields it doesn't know are kept, so an older tab won't drop a setting a later version adds.
- **Two devices saving at the same moment** (one's write landing between the other's read and write) can undo the other's change, even to a different setting; the later write wins. The save doesn't use `swapRecord`. The worst case is a setting flipping back where the person can see it, which seemed better than a save that can fail. `notificationsSeen`, `roomsLooked`, `tour` and `announcementsDismissed` are the exceptions: a save keeps whichever time is later, the record's or this browser's (for `roomsLooked`, room by room), for `tour` every room and thing ticked off in either, and for `announcementsDismissed` every announcement dismissed in either, so none of them moves back.
- **When it can't.** If the sign-in predates the permission, the page says so and offers to sign in again. If their host answers that it doesn't keep spaces, the page says that. Either way the choices stay in this browser. If a read or save fails for another reason, it is tried again every 30 seconds while the page is open, and nothing chosen meanwhile is lost.

### What is new in each room

Home marks each room with how many things others have added since the member last looked in it, and so do the map of the rooms and the room's card (`src/lib/news/`). When each room was last looked at is kept in the browser (`simcluster:rooms-looked:<DID>` in `localStorage`), and also in the settings record as `roomsLooked`, so a phone and a laptop agree:

```json
"roomsLooked": {
  "since": "2026-12-01T09:12:00.000Z",
  "rooms": [
    { "room": "chat", "at": "2026-12-21T07:40:12.000Z" },
    { "room": "polls", "at": "2026-12-20T22:03:55.000Z" }
  ]
}
```

`since` is when the site began keeping track for the person, the earliest of any of their devices. A room with no look of its own counts from then. The chat's count is of lines in every room's channel, since the Chat room holds them all, less any line already read in its own channel (see [Channels](#channels)), so a line read in the chat over the Polls does not come back as new on the Chat room's tile. Only the rooms that can have something new are kept: the chat, Polls, the Arcade, Icebreakers, the whiteboard, Rainshare and Grain. Rainshare and Grain are read only from their own pages, so their counts start once the member has opened them that visit; on Grain the count is of albums, not favourites or comments.

In the Arcade and on the whiteboard the count is of people: all that one person added there since the member last looked counts as one new thing, whether it was one game or thirty, or a drawing and three notes (`ONE_EACH` in `src/lib/news/news.ts`). Every finished game is a score and a sketch is often several drawings, so until 23 December 2026, when each was counted, one person at either made the room look far busier than it was. Once the member has looked in the room, that person's next game or drawing counts again.

- **When it is written.** Not every time a room is marked, which happens whenever something comes in and as the clock ticks. What has changed is sent when the member leaves a room, when the tab is put away (straight off, since the tab may be closing), and every three minutes or so while a room stays open. Each send is a settings save like any other: read, then write.
- **When another device sees it.** At that device's next read of the settings: when its tab is looked at again more than 15 seconds after the last read, or before it next says where the person is, if its last read is more than 30 seconds old. So a room read on the phone can still show as new on the laptop for a few seconds after the laptop is picked up.
- **Nothing is lost if a write doesn't happen.** A tab closed before its last looks were sent, or a save that failed, leaves them in that browser, and the first read of the next visit there sends any room looked at later than the account says.
- **It only moves forward.** Of two looks at a room, from wherever, the later is kept, and a save keeps the record's look where it is later than this browser's. A room this copy of the site doesn't know (one a later version adds) is kept as it is.
- **A clock set wrong.** A look dated more than a minute ahead of the reading device's clock is left out when the record is read, and dropped the next time a device with a right clock writes its looks, so a device whose clock says next year can't keep a room quiet on every device until then. That device can still keep writing such dates, and the others keep dropping them.

The lexicon is `#roomsLooked` and `#roomLook` in `lexicons/net/simcluster/preferences.json`. Tests are in `src/lib/news/news.test.ts`, `src/lib/settings/prefs.test.ts` and `src/lib/settings/settings.test.ts`.

### Which rooms say what's new

A member chooses, room by room, how much each room that can have something new says about it, on the Rooms page (`/settings/rooms`, `src/lib/news/watch.ts`):

- **Watch**: the tag on its tile, the line in its card and the count on the map of the rooms, and while its tag is off the screen, a pull at the edge of Home (the page calls it a pointer, since it points the way). Every room is watched until the member chooses otherwise.
- **Count only**: the same, without the pull.
- **Mute**: nothing. It is left out of the counts altogether (`news.byRoom`), so the folded minimap's total leaves it out too. It is still marked looked at while it is open, so unmuting it counts only what came in since it was last looked in.

Over all of them, the pulls can be turned off ("Pointers on Home"), which leaves the counts as they are. In the settings record it is `roomNews`, and only what differs from the default is written:

```json
"roomNews": {
  "pulls": false,
  "rooms": [
    { "room": "arcade", "mode": "mute" },
    { "room": "polls", "mode": "count" }
  ]
}
```

It is a choice, like the theme, so the last one made wins, whole, and a save sends all of it. It is also kept in the browser for each account (`simcluster:room-news:<DID>` in `localStorage`), so a reload knows it before the account is read, and the first read of a visit adds it to an account that has none. Starting again writes `{ "rooms": [] }` rather than taking the field away, so a browser that still has the old choices doesn't add them back on its next first read. A room this copy of the site doesn't know is kept as it is; a `mode` it doesn't know reads as followed, and is dropped the next time this copy writes.

The lexicon is `#roomNews` and `#roomNewsMode` in `lexicons/net/simcluster/preferences.json`. Tests are in `src/lib/news/watch.test.ts`, `src/lib/settings/prefs.test.ts` and `src/lib/settings/settings.test.ts`. The page and Home's pulls were looked at in Chromium with a member and their rooms stood in for, in a wide window and as an iPhone 13; not yet with a real account or a real settings space.

### The tour

The tour (`src/lib/tour/`) shows a member a room to go into next and a few things to try, and ticks each off as they do it. Nothing of it is written to the rooms space. How far a member has got is kept in the browser (`simcluster:tour:<DID>` in `localStorage`) and in the settings record as `tour`:

```json
"tour": {
  "rooms": ["chat", "polls", "icebreakers"],
  "tasks": ["chat", "status"],
  "greeted": "2026-12-21T08:30:50.000Z",
  "putAway": "2026-12-21T09:02:11.000Z",
  "broughtBack": "2026-12-21T10:15:40.000Z",
  "notices": "2026-12-21T08:30:44.000Z"
}
```

- **`rooms`** are the rooms they have gone into, by their ids in `src/lib/rooms.ts`. A room counts once its page has opened for a member. A room already counted as looked at for [what is new](#what-is-new-in-each-room) shows as gone into as well, and is written here the next time its page opens.
- **`tasks`** are the things on the list they have done: `chat` (a line in the chat), `vote` (a vote on a poll), `score` (a finished game in the arcade), `whiteboard` (a drawing or a note on the whiteboard) and `status` (a status set). Each is found in what the browser reads anyway: the rooms space for the first four and the settings for `status`. The list used to ask for an answer to the day's icebreaker (`icebreaker`) and for a problem reported or something suggested (`suggest`). Now the tour only takes people into the Icebreakers and Tangled, and answering or filing is up to them. A record that has those two ids keeps them, as it keeps any id it doesn't know, but they no longer count towards the tour.
- **`greeted`** is when the tour was first shown to them. Until then its button has a dot on it, and the tour opens by itself once: when the welcome closes and the card that offers notifications has been answered, for someone who has just joined, or the first time they come to Home in a wide window, for someone who joined before.
- **`putAway`** and **`broughtBack`**: the tour is out unless `putAway` is there and `broughtBack` is missing or earlier. The card's "Put the tour away" and Settings set one, and Settings sets the other. The tour also sets `putAway` itself when everything on it is done ([below](#when-the-tour-is-done)).
- **`notices`** is when they first answered [the card that offers notifications](push.md#the-card-that-offers-them), which comes between the welcome and the tour, or were found to have some on already. It is kept here because it is part of being shown round, and is asked once in the same way.

Both lists only grow. Reading the record adds its rooms and things to the browser's, and a save adds the browser's to the record's, so a room ticked off on the phone stays ticked off on the laptop. Of two `greeted` or two `notices` dates the earlier is kept, and of two `putAway` or two `broughtBack` dates the later. An id this copy of the site doesn't know (a room or thing a later version adds) is kept as it is, up to 64 in each list. A date more than a minute ahead of the reading device's clock is left out, as with `roomsLooked`, so a tour put away "next year" by a wrong clock can still be brought back.

It is saved the first time a member goes into each room and does each thing, when they first see the tour, when they answer about notifications, and each time they put it away or bring it back, with the settings' usual 600 milliseconds' wait, so a run of ticks is one write. Rooms and things are still ticked off while the tour is put away, so bringing it back shows where they are. For a member who joined before there was a tour, what they had already done is ticked off without a notice on the first read of the rooms, and saved in one write.

#### When the tour is done

When the last room or thing is ticked off, `putAway` is written at once, so the tour is away on every device even if the tab closes there and then. On the screen it stays a moment longer: the notice says that's the whole tour for seven seconds, and once it has gone the tour's button folds up and the ticks go from Home. If the member opens the card in that time, the tour goes when they close it. A tour that was already all done when the page opened is put away without a notice, unless `broughtBack` is there, since then the member brought it back and wants it out. `goesNow` in `src/lib/tour/steps.ts` decides, and `src/lib/tour/TourNote.svelte` does it.

None of it has been tried with real accounts. `src/lib/tour/steps.test.ts` tests the order, what counts as done, what to suggest next, and reading and joining records, and `src/lib/settings/prefs.test.ts` tests `tour` in the settings record. The views were looked at in Chromium with the account, the group's answers and the rooms stood in for: someone who has just joined, after the welcome, and a member who joined before, in a wide window and a phone-sized one, light and dark. The end of the tour was tried the same way on 21 December 2026, with the last room gone into: the notice, the card opened from it and closed, a tour finished before the page opened, one brought back, and less motion asked for. Not yet seen: two devices at once, and the rest of the tour with less motion.

### When you come back

A member back on the site after a while away is offered what happened meanwhile (`src/lib/away/`), as a card or a notification, as they choose. A card at the top of the window has Home's floor drawn the size of a stamp, with the rooms where something was added lit in their ink, and says how long they were away, how many things others added and in how many rooms, and how many notifications are for them, with "See what happened" and "Not now". The first opens the summary, which is Home's floor as it was while they were gone:

- **The floor.** Every room where it stands on Home. A room where something was added is in its ink, deeper the busier it was, with how many things on its top edge (where Home puts what is new), how many people and, where there is room, their faces. A room the summary counts where nothing was added is drawn in outline and says Quiet. The rooms it doesn't count (the Feed, the listening room, the Map, the Directory, Tangled, Landmarks, Rainshare, redth.at and Grain) are hatched and faint, so the floor is the one the member knows. The middle square is **For you**.
- **When.** Under the floor, the time away as a strip of columns from when they left to now, each an hour or a longer stretch when the time away was long, as tall as how much was added in it. With a room picked, its part of each column is in its ink and the rest grey, with a key. A pointer over a column says when it was and how much. A line under it says which stretch was busiest and where most of it was.
- **Beside the floor**, one place at a time, picked by pressing it on the floor or with Next, which goes round them in Home's order. **For you** has announcements and what the notifications have about them (replies, mentions, votes in their polls, a poll of theirs closing and the rest), one line each, the newest four, with a link to the others, and everyone who added something, the busiest first. **A room** has a line on how much and from how many people, up to three things picked out as cards (polls that closed and how they came out; new polls; a new top score on an arcade board; the day's question once a new day has begun), who took part there and the way in.

As it opens, the time away plays back over about three seconds: a line crosses the strip, the rooms fill as things were added to them and faces come in with the first thing each person added. "Play it back" plays it again and Skip ends it. It doesn't play by itself where less motion is asked for. Whatever is drawn, the words (and what a screen reader is told) say how it ended.

It counts what Home's tiles count ([What is new in each room](#what-is-new-in-each-room)), but from when the member was last on the site rather than from when they last looked in each room, so a room can have fewer here than on its tile. Votes, upvotes and reactions are left out, as they are there, and all that one person did in the Arcade or on the whiteboard counts as one thing, dated when they first did something there while the member was away. The line on the room still says how much it was ("27 games played by 4 people."). How an open poll stands is never said, since the member may not have voted. The chat's count is of lines in every room's channel, and says how many channels when there are several. Each channel keeps its last 400 lines, and when the time away goes back further than that in a channel the count says "at least". Nobody hidden from the member by a Bluesky block or mute ([Blocks and mutes](#blocks-and-mutes)) is counted, named among who took part or picked out: their stubs are left out, as on Home's tiles. The Rainshare board, the redth.at community and the photos are read only from their own rooms, so they aren't in the summary. Nothing more is fetched: it is all worked out from what the rooms and the notifications already hold.

**Being away.** While a tab is being looked at, it notes the time every minute and as it is put away (`simcluster:last-here:<DID>` in `localStorage`, shared by the browser's tabs). A tab opened or looked at again eight hours or more after that is a return, and so is one whose minute comes round that late, as when a laptop wakes. The settings record is then read again, and the latest `roomsLooked` time from before the return moves the start of the time away up to it, or cancels the return when that leaves less than eight hours. So someone who read the chat on their phone an hour ago isn't told on their laptop that they have been gone three days. `notificationsSeen` doesn't count, since it is the date of the newest notification read, not when it was read. A visit on another device that went no further than Home looked in no room, so it doesn't count either. A member never noted in this browser counts from their last look in a room here, so the first visit after this was added can be a return too. Nothing new is written to the account for any of this.

The return is kept in the browser (`simcluster:came-back:<DID>`), so a reload or another tab finds it and the card isn't offered twice. Answering the card in one tab answers it in all of them. Left up and unanswered for ten minutes, it answers itself. Either way, "What happened while you were away" stays in the overview for twelve hours after the return.

**One thing at a time.** The card waits until the rooms have been read, so its counts don't climb as they open, and until the settings record has been read since the return (unless the settings aren't kept in the account). It waits while notifications are being offered ([docs/push.md](push.md#the-card-that-offers-them)). It waits while the welcome is up, which a member who joined before there was a welcome has the first time they come back, while the tour's card is open, and while a call to the chat stands where it goes. It isn't offered when nobody added anything and nothing is for them.

**The choice.** How it is offered is a setting, on the Rooms page in Settings ("When you come back") and at the foot of the summary:

- **A card** (the default), as above.
- **A notification**: no card. Instead one notification, dated when they came back, says who added how much and in how many rooms ("Ada, Bo and 6 others added 201 things in 7 rooms while you were away"), and the bell counts it. Pressing it opens the summary where the list is, rather than going anywhere. It waits as the card does for the rooms and the account, and isn't made when nobody added anything, since what is for them is in the list already. It stays in the list as long as the summary stays in the overview, twelve hours after the return, and then goes (`src/lib/notifications/notes.ts` has it as the source `away`).
- **Off**: nothing at all. No card, no notification, and nothing in the overview. The browser still notes when the person was last here, for itself, so turning it on again works at once.

After how long away it is offered is a second choice, on the same page: 8 hours (the default) or a day. Away for less than the choice but more than eight hours, the summary is still in the overview. Both are kept in the browser (`simcluster:away-summary` and `simcluster:away-after`) and in the settings record as `awaySummary` and `awayAfter`.

Tried in Chromium against stand-in data (an account, the group's answers and the rooms planted in the page), in a wide window and a phone-sized one, light and dark: the card and the summary after two days away, the playback, picking rooms with the pointer and with the keyboard, going round with Next, the strip's pointer labels, the card waiting behind the welcome and coming up after it, the notification instead of the card (counted on the bell, opening the summary from the bell's panel), off (no card, no notification, nothing in the overview), the Settings card for each, Not now holding through a reload, the summary opened from the overview, following a link out of it, five hours away not counting, a return with nothing added, and Chromium's emulation of less motion (no playback). `src/lib/away/away.test.ts` tests the counting, the wording, the stretches and the busiest one, coming back and the account's say on it, in several time zones, and `src/lib/settings/prefs.test.ts` tests `awaySummary`. Not yet tried with real accounts, with two devices at once, with a laptop really waking from sleep, on a real phone or with a screen reader.

## Posting to Bluesky

The Post button among the site's tools (signed in only; on a phone, the pencil in the dock) opens `src/lib/bluesky/Composer.svelte` in a dialog. Its code is loaded the first time it opens. If it can't be, a line at the foot of the window says so and offers to load the page again (`src/lib/ui/Unloaded.svelte`). The rest of the site can open it for something in particular, by a post's AT URI (`src/lib/bluesky/composer.svelte.ts`):

```ts
composer.reply(uri); // a reply to that post
composer.quote(uri); // a new post quoting it
composer.edit(uri); // an edit of one of the signed-in person's own posts
```

The Feed's Reply and Quote buttons call `composer.reply` and `composer.quote`, and Edit in a post's "…" menu calls `composer.edit`. Deleting is `deletePosts(session, repo, uris)` in `src/lib/bluesky/post.ts`, which the composer calls after posting; the Feed's Delete deletes the record itself (`actions.deletePost` in `src/lib/feed/actions.svelte.ts`).

A page that shows posts can hear what the composer sends, so it can show a post before the AppView has it:

```ts
const stop = composer.listen((sent) => {
	// sent.kind is 'posted' (with the intent and each post's uri, cid and record),
	// 'edited' (the new version) or 'deleted' (the URIs).
});
```

The Feed does this in `src/lib/feed/sent.ts`, and puts what was posted into its timeline straight away.

### How it is laid out

The heading has the person's picture beside it and their handle under it, so it says whose account the post goes to. Each post is one box (`src/lib/bluesky/PostEditor.svelte`): the words, then the pictures and the card or embedded record under them, as they will sit in the post, then a strip of tools at the foot. The strip has the picture button, which is a drawing with a name for screen readers, and the count, and in a thread "Take out". A press on the strip beside its buttons puts the caret in the words. What the composer has to say about a post, such as a handle that belongs to nobody or a link no card could be made for, goes under its box. One row under the posts has "Thread", the language where the browser offers more than one, Discard, and the button that posts.

Tried in Chromium with the account stood in for and a server that takes whatever it is sent, at a phone's width and in a wide window, light and dark: an empty post, one with words, a thread, pictures with a description open, a reply, a quote, an edit, the ask to allow posting, and the panel after posting. A link card was not seen, because the service that makes them could not be reached from there. `src/lib/bluesky/PostEditor.render.test.ts` holds what the tools tell a screen reader. Not tried with a real account, on a real phone or with a screen reader.

### What it does with the text

The rules are in `src/lib/bluesky/richtext.ts` and follow `@atproto/api` 0.34 (`RichText` and `detectFacets`) and the Bluesky app's composer:

- **Counting.** The limit is 300 graphemes (what a reader sees as one character, so 🦋 or é counts once), counted with `Intl.Segmenter`, and 3000 bytes of UTF-8. The count is of the text as it will be sent: blank lines at the top and space at the end are cut, three or more line breaks in a row become two, and each link counts as its short form.
- **Links** are found by the same patterns as `detectFacets`, including bare domains such as `example.com`, checked against the list of real top-level domains (the `tlds` package). In the posted text a long link is shortened to its host and the first 13 characters of its path, then `...`, as the Bluesky app does; the link facet keeps the full address.
- **Mentions** (`@handle`) are looked up to a DID with `com.atproto.identity.resolveHandle` at `public.api.bsky.app`. A handle that belongs to nobody is marked in the composer with a wavy underline and posted as plain text, with no facet. If a handle can't be looked up because nothing answers, pressing Post says so and sends nothing until it can be. Typing `@` and two letters lists accounts, from the same search the sign-in box uses.
- **Tags** (`#word`, up to 64 characters) and cashtags (`$TICKER`) become tag facets.
- **Facet offsets** are UTF-8 byte offsets, as the lexicon requires, not JavaScript string positions.

The text is shown with its mentions, links and tags marked as it is typed. The textarea sits over a copy of its own text in which those are drawn, so what is written is never rewritten under the caret.

Two choices differ from `detectFacets`: the top-level domain check ignores case (`detectFacets` misses `WWW.EXAMPLE.COM`), and when two spans overlap the later one is dropped.

`src/lib/bluesky/richtext.test.ts` holds the cases. While building this, the detection was also run side by side with `detectFacetsWithoutResolution` from `@atproto/api` 0.34.2 on 17 strings (emoji, a Japanese hashtag, links with trailing punctuation and brackets, cashtags, mentions in brackets, internationalised domains, a 65-character tag). 16 gave the same facets byte for byte; the 17th was the uppercase domain above.

### Pictures

Up to four pictures a post, which is what `app.bsky.embed.images` holds. They come from the picture button at the foot of a post's box, or are pasted or dropped onto a post. Each is drawn again on a canvas and saved anew (`src/lib/bluesky/images.ts`). That turns it the right way up and leaves behind what the file carried besides the picture, such as a phone photo's location. It also makes the picture at most 2000 pixels on its longer side and at most 1,000,000 bytes: PNG first for kinds that can be see-through, if that fits, then JPEG at falling quality and size. The lexicon now allows 2,000,000 bytes ("formerly limited to 1 MB", it says), but a server still checking against the older lexicon would refuse more than 1,000,000. HEIC pictures open only in browsers that can decode them; elsewhere the composer says so.

Each picture has a description (alt text), written under the tray after pressing ALT. A picture without one can still be posted, and the composer notes how many have none. A post with pictures can carry content warnings, which are self-labels on the record: one of `sexual`, `nudity` or `porn` (shown as Suggestive, Nudity and Adult content), and `graphic-media`. They are offered only with pictures, as the Bluesky app does. Each picture's `aspectRatio` is sent with it.

Pictures are uploaded with `com.atproto.repo.uploadBlob` when the person presses Post, not before. A post with pictures gets no link card: the link stays in the text.

### Embeds

What goes under a post is made from its first link, or from the post it was opened to quote (`src/lib/bluesky/embed.ts`):

- A link to a post, feed, list or starter pack on `bsky.app` embeds that record (`app.bsky.embed.record`). Its `uri` and `cid` come from the public AppView at `public.api.bsky.app`: `app.bsky.feed.getPosts`, `getFeedGenerator`, `app.bsky.graph.getList` or `getStarterPack`.
- Any other link gets a link card (`app.bsky.embed.external`). The title, description and picture come from Bluesky's card service, `cardyb.bsky.app`, which the Bluesky app uses too. The picture is fetched through Cardyb's image proxy, made smaller in the browser if it is over 950,000 bytes, and uploaded when they post. If any of that fails, the card goes without a picture.
- A record and pictures together, or a record and a card, become `app.bsky.embed.recordWithMedia`.
- When the composer was opened to quote a post, links to other records in the text are left as links.

The × on a card or embed takes it away, and the composer then tries the next link. If nothing can be made for a link, the composer says so and the link is posted as it is.

So, while someone writes, Bluesky's public API sees what they type after an `@` (a little at a time, for the list of accounts), the handles they mention, the records their links point to, and the post they reply to or quote. Cardyb sees the other links they write. Pictures stay in the browser until they press Post, and then go only to their own server.

### Replies and threads

A reply names the thread's first post and the post it answers (`reply.root` and `reply.parent`); the root comes from the parent's own record. Above the editor the composer shows the post being answered. If the thread limits who can reply (a threadgate on its first post), it says who may: people the first post mentions, people its author follows, people who follow its author, or people on lists its author chose. The public AppView can't say whether the person is one of them, so the composer only warns. When replies are off altogether it does not offer to post. The thread's author is never warned about their own thread.

"Thread", in the row under the posts, adds another post under the last, up to 25 (a number this site chose). The whole thread goes in one `com.atproto.repo.applyWrites` call, which the server writes as a single commit: all the posts or none. Each post after the first replies to the one before, so it has to name that post's CID before anything is sent. The browser works the CIDs out itself, by encoding each record as DAG-CBOR and hashing it (`src/lib/bluesky/cid.ts`, with `@atproto/lex-cbor` and `@atproto/lex-json`). `src/lib/bluesky/cid.test.ts` checks that against four real posts fetched from their servers, with pictures, a link card, a quote with pictures, and facets (`src/lib/bluesky/fixtures/records.json`); all four came out the same. If a server ever answers with a different CID, the console says so, and the replies in that thread would name a version of their parent that does not exist.

### Editing

Bluesky added edits in late 2026: `app.bsky.feed.defs#postView` has an `editedAt` field, "present if the post has been edited". The rules here come from Bluesky's reference AppView, `packages/bsky/src/data-plane/server/indexing/post-edit.ts` in `bluesky-social/atproto`, read in December 2026. It shows an edit only when it is the post's first, comes within five minutes of when the AppView took the post in, and changes nothing but the text, its languages, the pictures' descriptions and content warnings, which may be added but not taken off. The mentions, links and tags have to stay the same, in the same order, though they may move with the words around them. An edit outside the rules is still written to the person's repo, but the AppView goes on showing the old version.

I could not confirm that Bluesky's production AppView applies edits this way. Neither atproto.com nor docs.bsky.app said anything about edits when I looked, so this rests on the reference code and the lexicon.

`src/lib/bluesky/edit.ts` holds a copy of the AppView's check (`editProblem`) and refuses, in words, an edit it would ignore, before anything is written. Opening a post for editing reads it from the person's repo and from the AppView (to see whether it was edited already, and when it was taken in). Its text is rebuilt as it would have been typed, with shortened links written out in full again; a post with a link on words other than its address can't be edited here. The composer offers an edit for four and a half minutes, counted from when the AppView took the post in, or from when it was written if the AppView doesn't have it yet. That leaves half a minute for a slow network or clock. The new version is written with `com.atproto.repo.putRecord` and `swapRecord`, so an edit made somewhere else in the meantime is not overwritten. If a try fails without a clear answer, the post is read back, and an edit that did go through counts as made.

After posting a single post, the composer offers Edit while the time lasts.

### Deleting

After posting, the composer offers Delete, which asks once and then deletes the post, or every post of the thread, with `com.atproto.repo.deleteRecord`, last post first so that a thread stopped halfway keeps its beginning. A post that is already gone is not an error: Bluesky's PDS answers a delete of a missing record as done (checked in its source).

### Asking for the permission

`account.posting` (in `account.svelte.ts`) is `yes`, `no`, or `unknown`, read from the scope the person's server granted (`session.getTokenInfo()`, parsed by `src/lib/atproto/scope.ts`). It is `yes` only when the sign-in may create, update and delete posts. When it is `no`, the composer's button says "Allow at bsky.social" (or the person's own server). Pressing it saves the draft, marks the tab in `sessionStorage` with what the composer was open for, and signs in again asking for `POST_SCOPE`. The person agrees at their server, comes back, and the composer opens again on the same reply, quote or post, with the draft in it.

If a post, edit or delete is refused for want of the scope anyway (`ScopeMissingError` from the OAuth library), `posting` becomes `no` and the same button appears.

### Sending

`src/lib/bluesky/post.ts` builds the records and sends them. Pictures are uploaded first, those of one post together, then the posts in one `applyWrites`. The record keys are TIDs made in the browser before the first try. If a try fails without a clear answer (a timeout, say), the composer reads the first post back with `com.atproto.repo.getRecord` before saying it failed, and the keys stay with the draft (`src/lib/bluesky/sending.ts`), whatever is changed in it and across a reload. The next try first asks the person's repo for the post under the first key. If it is there, it is shown as sent and nothing is written; if the words have been changed since, the composer says so and keeps them as a draft. If the server can't say, nothing is sent and the draft stays. If it isn't there, the thread goes out under the same keys, dated then. A repo holds one post under a key, so even a first try that lands late leaves one copy. Discarding such a draft asks the same question first. Pictures are uploaded again on a retry. `langs` is the browser's first language, or one chosen from the browser's list when it has more than one.

### Drafts

What is being written is kept in this browser's IndexedDB (`src/lib/bluesky/drafts.ts`, database `simcluster-drafts`), pictures included and with the record keys it may have gone out under, for each account and each thing being written: a new post or thread, a reply to a given post, a quote of one, an edit of one. Closing the composer, reloading, or going to the server to allow posting loses nothing. A draft goes when it is posted or discarded, an edit that changes nothing leaves none, and past 20 drafts for an account the oldest is dropped. Where IndexedDB can't be used (some private windows), drafts last only as long as the page.

### Not in it

Video, GIFs, the newer `app.bsky.embed.gallery` (up to 20 pictures; it is new, and apps that don't know it yet would show nothing), choosing who can reply or quote (threadgates and postgates), and adding content warnings in an edit, which the AppView would allow. The composer doesn't check whether a post's author has turned quoting off; the Feed's Quote button does, from the AppView's `viewer.embeddingDisabled`, so it is only a pasted link that can try to quote such a post.

## Limits worth knowing

- The first load on a device reads every record in the space, from every member's server, though it can open before that is done, on what the group's host has. That is fine for a group of tens or a few hundred people with a modest history; a big, busy group would want a sync service in front, which needs a server ([below](#a-sync-service)).
- Opening on what the group's host has was tried on 22 December 2026 in Chromium, with the host and 47 members' servers stood in for, and it has unit tests (`whole.test.ts`, `copy.test.ts`, `rooms.test.ts`). Servers that took about 0.7 seconds each had the Chat room open 7.4 seconds after the page was asked for, against 10.9 without this; servers that took about 4 seconds, 7.1 seconds against more than 22; and one server that never answered, 11.4 against 14.1. About 3.5 seconds of each is the development build starting and finding out that the person is a member. Most of the rest is reading everyone's blocks, which the rooms wait for either way. The redth.at, Grain and Rainshare rooms opened from it as well. Not yet tried with a real account, so not known: whether a member's server grants the permission as it is written, how quickly canopy.site answers, and whether it answers a browser as it answers other programs. canopy.site did answer the method on 21 December 2026, to a program signed in for one of the group's admins.
- Opening on the newest of it was timed on 24 December 2026 in Chromium against the built site, the version before beside this one, with canopy.site and 47 members' servers stood in for and 1,000 lines of chat, 250 scores and 300 reactions. Times are from asking for the page, each the average of two, so they are a guide and not a promise:

  | Members' servers             | The host's wait before a page | Page   | Before | After  |
  | ---------------------------- | ----------------------------- | ------ | ------ | ------ |
  | 0.7 seconds each             | none                          | Chat   | 4.2 s  | 4.0 s  |
  | 0.7 seconds each             | 1 second                      | Arcade | 4.0 s  | 4.0 s  |
  | 3 seconds each               | none                          | Chat   | 8.1 s  | 6.7 s  |
  | 3 seconds each               | 1 second                      | Chat   | 10.8 s | 6.6 s  |
  | 0.7 seconds each, one silent | 5 seconds                     | Chat   | 7.7 s  | 8.1 s  |
  | 0.7 seconds each, one silent | 5 seconds                     | Arcade | 7.2 s  | 7.6 s  |
  | 4 seconds each, one silent   | 5 seconds                     | Chat   | 13.8 s | 8.0 s  |
  | 4 seconds each, one silent   | 5 seconds                     | Arcade | 13.7 s | 13.5 s |

  So it helps the Chat room where members' servers are slow, and does next to nothing where they are quick. With one silent server and the rest quick it is about 0.4 seconds slower: the host's first page has that member's lines in it, so the rooms give the second they always give to finding out whether a block hides someone. With slow servers the Chat room can open while it is still finding that out about up to half of the people, and the line under its name says so. The Chat room was looked at in a wide window in light and at a phone's size in dark, and a link to a line that came five seconds after the room had opened landed on it in both. On 22 December 2026 the Arcade was looked at in the same two ways, and its card on Home. Not tried with a real account, with canopy.site itself, on a real phone, or in Safari or Firefox. `whole.test.ts`, `copy.test.ts`, `rooms.test.ts`, `opening.test.ts` and `pool.opening.test.ts` test it.

- Opening the rooms whole, and the copy the browser keeps, were tried in Chromium with the member, the group's host and up to 47 members' servers stood in for, on 21 December 2026, in a wide window and at a phone's size, light, dark and with less motion: a first visit, a second one (3 repos read again, not 47), a server that never answers, someone who blocks the member, a line written between visits, and signing out, which emptied the copy. They have unit tests (`copy.test.ts`, `saved.test.ts`, `opening.test.ts`, `rooms.test.ts`, `hidden.store.test.ts`). Not yet tried with a real account or real servers, on a real phone, or in Safari or Firefox, so how long a real first visit takes is not known.
- What changed on 23 December 2026 in how the rooms open (going by the last visit's membership, asking the host at once who has written, sixteen servers at a time, one lookup of each server, the chat drawn from its foot) was tried that day in Chromium, with the member, the group's host, the directory and 48 members' servers stood in for, about 2,500 records, and delays that are guesses: 100 ms for a directory lookup, 250 ms for a member's server and 300 ms for the host, with a preflight before each first call. With those, the Chat room opened a first visit 4.5 to 4.8 seconds after the page was asked for, where it had been 6.5 to 6.9, and a later visit after 1.1 to 1.2 seconds, where it had been 2.0 to 2.1, with what had been written since showing at 2.7 to 2.9 seconds, where it had been 3.9 to 4.1. Home showed who was around after 0.8 to 1.0 seconds, where it had been 1.6. With every delay four times as long, a first visit went from 13.4 seconds to 9.0 and a later one from 3.4 to 1.4, in one run each. With the processor slowed four times, as a rough stand-in for a phone, a first visit went from between 11.3 and 12.1 seconds to between 7.8 and 8.2, and a later one from between 4.8 and 5.5 to between 3.0 and 3.4, over four runs each; there, drawing the chat was the larger part of the gain. The longest the page went without answering while the chat opened fell from between 550 and 740 ms to between 140 and 310. Also tried there: someone the group had removed since their last visit, who saw the kept rooms for about three quarters of a second before they locked and the copy was emptied; the log staying at its foot while the older lines went in; a reader who had scrolled up keeping their line; and a link to the oldest line landing on it, with less motion asked for. They have unit tests (`standing.test.ts`, `group.remembered.test.ts`, `known.test.ts`, `servers.test.ts`, `copy.test.ts`, `opening.test.ts`). None of it has been tried with a real account, the real host or members' real servers, on a phone, or in Safari or Firefox, and real delays may be nothing like the ones chosen: the console's lines ([above](#opening-and-what-the-browser-keeps)) are there to find out. With motion allowed, a link to an old line did not move the log there, before these changes or after them. That was the page, and was put right the next day (below).
- What changed on 24 December 2026 (taking a kept sign-in as signed in before it is picked up, and drawing the chat's older lines only as the reader goes back to them) was tried that day in the same way: in Chromium, with the member, the sign-in library, the group's host, the directory and 48 members' servers stood in for, and the same guessed delays. A later visit opened the Chat room 0.7 to 0.9 seconds after the page was asked for, where the day before's code took 1.2 to 1.3 in the same runs, with what had been written since showing at 2.3 to 2.6 seconds, where it had been 3.0 to 3.1. Home showed who was around after 0.7 to 0.8 seconds, where it had been 1.1 to 1.2. A first visit was not changed, at 4.6 to 4.9 seconds. With the sign-in made to take a second and a half longer to pick up, as a token being renewed might, a later visit opened after 0.7 seconds where it had been 3.0, in one run each. With the processor slowed four times, a later visit opened after 2.5 to 3.4 seconds where it had been 3.9 to 4.2, and had caught up after 5.1 to 6.4 where it had been 8.0 to 8.8, over three runs each. The stand-in for the sign-in library makes one request and no more, so how long a real sign-in takes to pick up, which is what this saves, is not known. Also tried there: a sign-in that had run out since the last visit, where the kept lines showed for about 70 ms, or 1.6 seconds with the slower pick-up, before the page showed "Sign in" and the copy was emptied; someone the group had removed, as before; the log opening with 60 lines drawn and staying at 60 while nobody scrolled; a wheel scrolled back to the oldest of 400 lines, with 20 more drawn each time and the line at the top of the window never moving by itself; a reader left further up keeping their line while a new one was counted; the button over the oldest line pressed with the keyboard until every line was drawn, staying in view each time with the earlier lines under it, looked at in a wide window and at a phone's width, in light and in dark; and links to the oldest line and to one in the middle, which landed with motion and with less of it. They have unit tests (`kept-sign-in.test.ts`, `account.test.ts`, `drawn.test.ts`). Not tried: a real account, where the real library picks the sign-in up; a phone, where putting the log's place right as a batch is drawn may stop a flick short each time; Safari and Firefox; a browser that doesn't say when a scroll has ended, where the log is left to a move for 1.2 seconds; and the button with a screen reader.
- Scores are whatever members' browsers report. There is no cheating check.
- Following, blocking and known followers were not tried with a real account either. The public reads were checked against Bluesky's AppView in December 2026, and the buttons were checked in a browser against a stand-in session that answered the writes and the known-followers read itself. A server other than Bluesky's own PDS has to support passing requests on (`atproto-proxy`) for known followers to show; where it doesn't, that line is left out and the rest works.
- Polls and members' icebreaker questions were tried in a browser against a stand-in for the space, as the whiteboard was, and have unit tests for reading the records, counting votes and working out the rotation. A refused write was tried the same way, in Chromium on 22 December 2026, with the words going back where they were written, on the page and on coming back to it. They have not been tried with real accounts or the real space.
- Statuses were tried in Chromium, in a wide window and as an iPhone 13, with the member and the rooms stood in for from the browser: setting one with an emoji from the picker, the count going past 60 (Save turns off), 60 flags fitting, changing one and keeping its time, clearing it, and the picker opened from the popovers that hold the control, where it stays nested and Escape shuts only the picker. The lists, discs and ID card were looked at with other members' statuses stood in for. Reading and writing the records, the settings and the presence writes have unit tests (`src/lib/data/status.test.ts`, `records.test.ts`, `prefs.test.ts`, `settings.test.ts`, `rooms.test.ts`). Not yet tried with real accounts or the real space, and not with a screen reader.
- Reactions, mentions in the chat and calls to the chat were tried in Chromium, in a wide window and as a phone, with the member and the rooms stood in for from the browser: reacting from the picker by pointer, keys and touch, taking a reaction back, completing @ and @@, a call's card on another page, "Not now", a second call bringing it back, and going to the chat. Reading and writing the records has unit tests (`records.test.ts`), as do the emoji check, the counting and finding calls in a line. Not yet tried with real accounts or the real space, and not with a screen reader.
- Putting emoji in a message was tried in Chromium on 22 December 2026, in a wide window, light, and as an iPhone 13 and at 320px wide, dark, with the member and the rooms stood in for from the browser: several in a row, in the middle of a message, over a selection and into an empty box, by pointer, keys and touch, sending with the picker open, and putting it away each way there is. In a room's own chat, over the room, it was tried in a wide window, dark, and as a phone, light. Undoing an emoji and one put in place of a selection, a message gone over its limit, 200 picked at once, Escape from the button and the box in a room's own chat, typing straight after a pick, windows as short as 300px, a long link in the box, on the phone as well, and leaving and coming back to a message half written were tried in the wide window, and a keyboard's figures were stood in for on the phone. Picking several in a row was also tried in a Mac's own WebKit, by script: each goes in where the caret was, and the focus stays in the picker. Where it hangs has unit tests (`hang.test.ts`). On 23 December 2026, once lines could carry pictures, it was tried again in Chromium with a picture waiting to go, and the box's own row at 320, 360 and 374px wide, light and dark, in the Chat room, and at 320px in the chat over a room. Not tried: a real phone and its keyboard, Safari itself, Firefox, a screen reader, or a real account.
- The emoji pickers with the whole list were tried on 23 December 2026 in Chromium on Linux, in windows from 320px to 1,000px wide, in light and in dark: a reaction put on and taken off and a status's emoji picked with the member and the rooms stood in for, the keyboard, a list slow to come and one that never came. The chat's picker was tried the same day with a box for a message on a page by itself: several in a row by pointer, touch and keys, typing straight after a pick and on the strip, a phone at 320px and 390px wide with a keyboard's height taken off the window, and a window 330px tall. That Chromium's font stops at Emoji 16, and what came later was left out as it should be. Not tried with a real account, on a real phone, in Safari or Firefox, or on Windows, where the flags are letters and more is likely to be left out.
- Replies and reactions on icebreaker answers were tried in Chromium, in a wide window, dark, and as an iPhone 13, with the member and the rooms stood in for from the browser and writing through the same record code (`records.ts`): replying under an answer, reacting from the picker and from a tally, and a link to an answer landing on it. Reading and writing the records, the notifications, what is new and the links have unit tests. Not yet tried with real accounts or the real space, and not with a screen reader.
- The card a name opens was tried in Chromium on a page of stand-in names, in a wide window and as a phone, light and dark: opening it from a name, a disc and a mention, a second press putting it away, Escape, opening it by keys, hanging over a name near the foot of the window, following a scroll, the list of apps opening over it, and that the card of someone outside the Directory sent no request naming them to the AppView. The pressing has unit tests (`src/lib/directory/peek.test.ts`). It has not been tried in the rooms with real accounts, or with a screen reader.
- Any member can rub out any part of the whiteboard, as the eraser above describes. Taking that back means the group hiding the eraser's drawing, or its author undoing it.
- The whiteboard repaints every stroke in view on each frame of a pan or zoom. I have only tried it with a handful of strokes; a board with many thousands might want its ink drawn once into tiles.
- I could not test sign-in, joining or the shared rooms end to end while building this: that needs a real account and the rooms space. Reading a space in the browser with the same library calls (writer set, full pull, incremental pull) was tested against the group's public meta space. The sign-in box was tested up to "Is this you?" with public accounts, without going on to sign in. Who sees which locked state, and which screen after signing in, has unit tests (`src/lib/atproto/access.test.ts`, `src/lib/atproto/arrival.test.ts`). The screens were looked at with the group's answers stood in for, but the member and not-a-member views have not been seen with a real account. The whiteboard was tried in a browser against a stand-in for the space that used the same record code (`records.ts`), not against a real server.
- Posting, editing and deleting have not been tried with a real account. They were tested with unit tests (`post.test.ts`, `sending.test.ts`, `drafts.test.ts`, `edit.test.ts`, `cid.test.ts` in `src/lib/bluesky/`, against a pretend server and real records) and in a browser with the account and its server faked. The faked server kept the records and worked out their CIDs the same way. In the browser: a two-post thread with three pictures (one 13 MB, saved at 814 KB), a description, two content warnings and an embedded post; a draft with pictures surviving a reload; a reply in a thread limited to followers; a quote with a picture on a phone; an edit, with an added link refused and a changed description saved; a delete; a failed post tried again under the same keys; a post whose answer was lost, tried again with its link card loading only the second time, with a word changed, after a reply had been opened and the page loaded again, and discarded, each of which left one post on the account; an edit refused because the post had changed elsewhere, opened again and saved; a mention that couldn't be looked up; and an edit closed unchanged. The sign-in screen was tested up to the request sent to the server, with and without the posting box ticked. A real server's answers, and whether Bluesky's AppView shows the edits, have not been seen.
- Settings have not been tried with a real account either. They were tested with unit tests (`src/lib/settings/`, and `settings-space.test.ts` against a stand-in for the space library) and type-checked against `@atproto/lex-space` 0.1.3. Not yet seen against a real server: whether it grants the settings scope as written, whether `createSpace` with an empty personal-space policy is accepted, and what a server without spaces actually answers (the site reads `MethodNotImplemented`, 404 and 501 as "no spaces"). Hiding presence has tests in `rooms.test.ts`, against the same stand-in as the rest of the rooms. The settings pages as they were sorted into areas on 22 December 2026 were looked at in Chromium, in a wide window and at a phone's width, in light and in dark, signed out and with a member stood in for from the browser: the list of areas and what each says of itself, every area's page, a status set and presence hidden, and going between them by the list and by the link back up. The Content warnings page was seen signed out and asking for permission, not with choices read from Bluesky. There was no real account, so nothing was written to one, and no real phone or other browser was used.
- The Aturi declaration has not been tried with a real account or server. It was tested with unit tests (`src/lib/clients/declaration.test.ts` against a stand-in server, and the copied helpers' own tests against the published catalog) and the Settings page was looked at in a browser with the account and the record stood in for. Not yet seen: whether a server grants `repo:to.aturi.client.declaration` when asked partway through a session, what a real refusal for want of it looks like (the site takes a `ScopeMissingError`, `ScopeMissing` or `InsufficientScope` answer, or any 403, as one), and whether Aturi reads a record this site wrote the way it reads its own. The lexicon may also change before Aturi ships it, which would mean copying the helpers again.
- No report has been seen to reach canopy.site. Admins and moderators are told of one made on this site by someone whose sign-in lets the site pass it on, and not of any other ([push.md](push.md#reports)): those they see when they open the back room. The rest of the back room hasn't been tried with real accounts either, except that canopy.site is known to take the labels that Hide and Pin write. [Moderation](#what-was-and-wasnt-tried) has what was tried and what is still unknown.
- Notifications and announcements have not been tried with a real account or server. [docs/notifications.md](notifications.md#what-was-and-wasnt-tried) has what was tried and what is still unknown.
- The list beside a link was tried in Chromium, in a wide window and as a phone, signed out: it opens from the About page's sources, picks and remembers an app, and gives the focus back on Escape. Screen readers have not been tried with it.
- Blocks and mutes have not been tried with real accounts or the real space. They have unit tests (`src/lib/blocks/`, against stand-in servers for the reads), and the answers they read were checked against Bluesky's servers signed out in December 2026: `listRecords` order on `bsky.social`, and `getList`, including what a deleted list answers. Not yet seen: `getMutes` and `getListMutes` passed on by a real server with the permission granted, and how long the reads take with a few hundred members.
- Members' faces were checked against one real account's server, Bluesky's own (above). Servers run by others may answer differently, and a member whose server refuses a browser's request shows initials.
- Rainshare's records here can be read by rainshare.dev and any other tool a member signs in to with the board's permission, since that's what the space is for. Only members can sign in to it.
- The same goes for the Grain room's pool: once the group connects Grain, Grain reads it as the group, and any app a member allows into it can read every album there.
- `npm audit` reports advisories in `zod` 3 and `minimatch`, which come in through the atproto packages and their build tooling. They cannot be updated without those packages moving first.

## A sync service

[jetstream-spaces](https://github.com/bluesky-social/jetstream-spaces) is Bluesky's program for keeping one up-to-date copy of many spaces. The notes here are from reading its documentation as it was on 1 December 2026. I haven't run it.

It would help with one thing the browser can't do: new lines could arrive as they are written, where the site now asks every 2 or 20 seconds. The other, a first visit read from one server and not from each member's, the group's host offers already ([Opening](#opening-and-what-the-browser-keeps)). It would not replace the copy the browser keeps, which is still the quickest way to open for someone coming back.

It can't be used from the site as it is:

- **It is for an app's backend, not for browsers.** Its stream and archive hold every space it follows and check nobody. Its documentation says never to put them on the internet, and that the app has to check who may read before passing anything on. So the site would need a server of its own between the two, which signs members in or checks who they are, and asks the group's host whether they are still members.
- **It reads as a member.** For each space it needs someone's sign-in, kept on that server, that may read the whole space: an admin's, most likely.
- **It needs a public HTTPS address** for the group's host to tell it of changes. The host has to take that address when it gives out a credential (`notify`, in `com.atproto.space.authorizeSpaceSync`) and then call it. The site already gets its own credential for the rooms with that method, but without an address, so whether canopy.site takes one and calls it has not been checked. The interfaces it uses are still drafts.

The larger cost is what it changes for members. What they write in the rooms would also be kept on a server the group runs, where now it is only on their own servers and in each other's browsers, and "The site has no server of its own" would stop being true. The consumer already runs on a server and could have it beside it, but the consumer holds only public records.

## Files

```
lexicons/net/simcluster/         the rooms' and the settings' lexicons (JSON)
src/lib/lexicons/                generated from them
src/lib/atproto/
  config.ts                      the group, its host, the rooms and settings spaces, the sign-in scopes, the Bluesky parts (liking, following, posting), the declaring, announcing and notification scopes, the announcers
  client-metadata.ts             the OAuth client metadata
  account.svelte.ts              signing in and out, finding an account, making one, allowing liking, following, posting, declaring, announcing and reading notifications, and signing in as the group
  sign-out.ts                    taking a session out of the browser, then telling its server (tested)
  scope.ts                       whether a granted scope allows liking, following, posting, declaring, announcing, or reading notifications, and whether a sign-in asked for all it needs
  typeahead.ts                   the accounts listed as a handle is typed
  hosts.ts                       where "Make an account" can send someone
  access.svelte.ts               who gets into which room, and why not
  arrival.ts                     which screen someone sees after signing in (pure, tested)
  xrpc.ts, host.ts               calls to a person's own server, and to the group host
  group.svelte.ts                the group: profile, standing, join, confirm, leave, members
  records.ts                     records to and from the rooms' data (pure, tested)
  addresses.ts                   where a record is in the rooms: its key in memory, its id, its URI
  labels.ts                      the group's labels in the rooms: reading them, what they hide, the pin label, writing one with or without an expiry (pure, tested in records.test.ts)
  moderation.ts                  what someone may do for the group, reasons for a report, the queue and its history, which space a thing is in and whether it can be hidden, what a record says, what is hidden (pure, tested)
  moderation.svelte.ts           acting for the group (hiding, showing, putting out, the queue) and reporting as a member
  tid.ts                         record keys
  rooms.svelte.ts                the shared rooms: polling, pulling, writing, presence
  pool.svelte.ts                 what the redth.at, Grain and Rainshare spaces have in common: opening, polling, pulling (tested)
  copy.ts                        a copy of one space: who has written, pulling what changed, slow servers (tested)
  whole.ts                       all of a space as the group's host has it, the newest first, for a first visit to open on (tested)
  saved.ts                       what this browser keeps between visits, whose it is, and clearing it (tested)
  opening.svelte.ts              when a space can be shown, so that it opens whole (tested)
  known.svelte.ts                the members' handles, names and pictures as of the last visit
  lanes.ts                       doing a list of things a few at a time
  until-loaded.ts                fetching code that is loaded on demand, again until it arrives (tested)
  account-changes.svelte.ts      forgetting what was kept in memory for whoever was signed in
  room-space.svelte.ts           a room's hold on a space of its own: opening it for a member, closing it on signing out (tested)
  resolver.ts, servers.ts        where a member's server is, looked up once a visit for everything that asks
  names.svelte.ts                what to call an account
  faces.ts                       where a member's server is, and their name and picture from its profile (pure, tested)
  faces.svelte.ts                reading members' faces from their own servers, a few at a time
  pictures.ts                    which types of picture from a member's repo are shown (pure, tested)
  pictures.svelte.ts             fetching a space's pictures and keeping them in memory, for Grain and the chat (tested)
  settings-space.ts              the settings space in a person's own account: reading, writing, making it
src/lib/closeness/
  closeness.ts                   how close someone is to the two labels, from the labeler's answer (pure, tested)
  closeness.svelte.ts            asking the labeler through their own server, once it is allowed (tested against a stand-in server)
  rings.ts                       the picture as numbers: how far in, which side, where the dots go (pure, tested)
  Rings.svelte                   the picture: the Map's accounts in two rings, and the person's own disc
  picture.svelte.ts              what the picture is made from: the Map's accounts, and which of them the person knows
  Closeness.svelte               the card on the Group page
  Newcomer.svelte                what someone with neither label is told as they come back from signing in
src/lib/labels/
  labels.ts                      content warnings: the labels, someone's choices on Bluesky, and what covers a picture (pure, tested)
  choices.svelte.ts              reading those choices, once it is allowed (tested against a stand-in server)
  Cover.svelte                   what stands over covered pictures; LeftOut.svelte says how many things a list left out
  WarningPicker.svelte           putting a warning on pictures before they are posted
src/lib/forum/
  tree.ts                        a thread's replies as a tree, and links to one reply (pure, tested)
  ui.svelte.ts                   what is folded, being answered and not sent yet (tested)
  unsent.svelte.ts               what is written and not sent in the polls, the icebreakers and on the whiteboard (tested)
  ReplyTree.svelte               replies under the replies they answer, folding, answering in place
src/lib/talk/                    shared by the chat and the other rooms people write in
  channels.ts                    each room's channel: reading a line's, linking to one, counting what is new (pure, tested)
  channels.svelte.ts             whether the chat over a room is open, the channel on the screen, drafts, what was read
  Channel.svelte                 one channel: its log, its pins and its box
  pictures.ts                    a line's pictures: how big a print is, how a line of pictures alone is named (pure, tested)
  tray.svelte.ts                 the pictures chosen for the line being written, and sending them (tested)
  PictureTray.svelte             the tray over the box: describing a picture, taking it out, a content warning
  LinePictures.svelte            a line's pictures in the log: a print, or a pile of them
  ChannelList.svelte             every channel, for the Chat room: a list beside the log, or two columns on a phone
  ChannelPicker.svelte           the button by the Chat room's name on a phone, which opens the channels (tested)
  ChannelPanel.svelte            a room's channel, open over the room
  richtext.ts                    words as text, links and mentions of members, and calls in the chat (pure, tested)
  mentions.ts                    members to mention, or call, as a name is typed (pure, tested)
  handle.ts                      which handles can be written after an @
  people.svelte.ts               who can be mentioned: the group's members by handle
  RichText.svelte                words with their links and mentions
  MentionField.svelte            a box to write in that lists members to mention after @, and in the chat to call after @@
  length.ts                      how far over its limit what is being written is (pure, tested)
  reactions.ts                   reading an emoji, counting reactions, saying who put one on (pure, tested)
  emoji.ts                       the picker's groups, which emoji this browser can show, finding one by its words (pure, tested)
  emojiList.ts                   every emoji, with its names and words, made by npm run emoji
  emojiLoad.ts                   fetching that list when a picker opens, and finding out what this browser can draw
  reacting.svelte.ts             the reactions as counted, the emoji used last
  picker.svelte.ts               what the reaction picker is open for
  Reactions.svelte               the row of reactions under a line, thread, reply or answer
  ReactButton.svelte             the button that opens the picker
  EmojiButton.svelte             the button beside the chat's box, and its picker, to put emoji in a message
  hang.ts                        where an emoji picker hangs: under its button or over it, clear of the box and a phone's keyboard (pure, tested)
  EmojiPicker.svelte             an emoji picker: a search box, a strip of the groups and the emoji, on a phone in a sheet or over the chat's box
  ReactionPicker.svelte          the reactions' picker, one for the whole site
  pins.ts                        what the group has pinned, the pinned first, how long a pin lasts, in words (pure, tested)
  refused.ts                     lines a member's server refused, put back in the box they were said in (pure, tested)
  PinIcon.svelte                 the pushpin beside anything pinned
  summons.ts                     which lines call whom to a channel (pure, tested)
  summons.svelte.ts              the calls waiting for this member, and which were answered
  Summons.svelte                 the card that says someone is calling you to a channel
src/lib/settings/
  prefs.ts                       reading and building the settings record (pure, tested)
  settings.svelte.ts             the choices, and keeping the browser and the account in step
  areas.ts                       the areas Settings is sorted into, and what each says of itself (pure, tested)
  areas.svelte.ts                how each area stands now, for the list of them
  Setting.svelte, AreaHead.svelte, Members.svelte, More.svelte
                                 a settings page's parts: one setting's card, the page's head,
                                 what a visitor sees on a page for members, and a fold for the longer telling
  StatusChoice.svelte            setting, changing and clearing a status
src/lib/rainshare/
  kit.js, kit.d.ts               Rainshare's code for its records and its prompt, copied in, and its types
  board.ts                       the board from what was read; changing an ask (pure, tested)
  space.svelte.ts                the Rainshare board's space: polling, pulling, writing
  rainshare.svelte.ts            opening it for a member, closing it on signing out
  AskForm.svelte                 the asking form: for the site, a project of yours, or an idea
  draft.ts                       an ask being written, and the record input it becomes (pure, tested)
  markdown.ts                    an ask's words as HTML, in the tags Rainshare's renderer writes and no others (pure, tested)
  finder.svelte.ts               a member's repos on Tangled, knotless and GitHub, for the form
src/routes/rainshare/            the Rainshare room
scripts/vendor-rainshare-kit.mjs copies kit.js in from a Rainshare checkout
src/lib/photos/
  album.ts                       the albums from what was read; what deleting one takes with it (pure, tested)
  draft.ts                       the records an album, a favourite and a comment are written as (pure, tested)
  rows.ts                        an opened album's photos in rows that fill the width (pure, tested)
  stack.ts                       an album in the list as a pile of prints (pure, tested)
  space.svelte.ts                the group's Grain pool: polling, pulling, writing, fetching pictures
  photos.svelte.ts               opening it for a member, closing it on signing out
  Picture.svelte                 one picture, fetched when it comes near the screen
  AlbumForm.svelte               the form for sharing an album, or adding to one
  flight.ts                      the way from a print to full size and back (pure, tested)
  Viewer.svelte                  pictures at full size, with the next and previous; the chat's open out of their prints
src/routes/grain/                the Grain room
src/routes/photos/               where it was when it was called Photos, which sends people on to /grain
src/lib/bluesky/
  richtext.ts                    counting, finding mentions, links and tags, facets (pure, tested)
  embed.ts                       which link gets the card or embed, and the embed records (tested)
  images.ts                      making pictures ready to upload
  cid.ts                         a record's CID, worked out in the browser (tested)
  remote.ts                      handles, posts, feeds, lists, starter packs and link cards, from Bluesky
  previews.ts                    what each link becomes, fetched once
  post.ts                        building records and sending threads; reading, editing, deleting (tested)
  edit.ts                        the AppView's rules for edits, and opening a post to edit (tested)
  sending.ts                     sending a draft once however often it is tried, and what a failure leaves open (tested)
  drafts.ts                      drafts in IndexedDB (tested)
  composer.svelte.ts             whether the composer is open, for what, and what it sent
  post-state.svelte.ts           one post being written
  Composer.svelte                the composer: a thread of posts, replies, edits, after posting
  PostEditor.svelte              one post's editor
  Pictures.svelte                a post's pictures, descriptions and content warnings
  Embedded.svelte                a card or embedded record, as the composer shows it
src/lib/relations/
  read.ts                        Bluesky's answers about two accounts, and follow and block records (pure, tested)
  relations.svelte.ts            reading them, and following, unfollowing, blocking, unblocking
  FollowButton, BlockButton,     the controls; Relation puts them together for the Map's panel
  RelationLine, Relation
src/lib/clients/
  clients.ts                     the apps a Bluesky link can open in, and the links (pure, tested)
  client.svelte.ts               which app a link opens in: a pick here, the declaration, or asking
  preferred-clients.ts           Aturi's declaration helpers, copied in until the package exports them (tested)
  declaration.ts                 reading the declaration and publishing an app in it (tested)
  declaration.svelte.ts          the signed-in person's declaration, read and published
  LinkPicker.svelte              the list that opens beside a link while the site asks
  ClientChooser, OpenIn,         the list of apps; the profile button with it beside;
  OpenInLink, ClientLink         the same as a line of text, for the Map's panel;
                                 a link that follows the choice
src/lib/data/store.svelte.ts     the one place rooms read and write
src/lib/data/status.ts           a status: reading and checking one, its 60 characters, when it runs out (pure, tested)
src/lib/data/polls.ts            counting a poll's votes (instant runoff for ranked ones), who sees them, how long it has left (pure, tested)
src/lib/data/prompts.ts          the icebreaker questions, and which is up on which date (pure, tested)
src/lib/data/json.ts             whether something read from outside is an object at all (pure, tested)
src/lib/ui/SignIn.svelte         the sign-in box
src/lib/feed/                    the Feed room, which reads Bluesky (docs/feed.md)
src/lib/ui/Locked.svelte         what a room shows to someone it does not let in
src/lib/ui/Arrival.svelte        where someone stands, told after signing in
src/lib/ui/Welcome.svelte        the welcome for someone who has just joined: their badge handed over, and the way in
src/lib/directory/Badge.svelte   the badge, a member's card in small
src/lib/directory/bars.ts        the bars along a badge's foot, worked out from a DID (pure, tested)
src/lib/directory/peek.svelte.ts the card a name opens: who it is open for, and what makes a name open it (tested)
src/lib/directory/Peek.svelte    that card, one for the whole site, drawn by the layout; PeekButton.svelte opens it from a name
src/lib/moderation/
  ModMenu.svelte                 the "…" beside what someone wrote: Report, and Hide and Pin for whoever may
  ReportDialog.svelte            the report form
  ModNote.svelte                 what was just done, with Undo, or what went wrong
  backroom.ts                    the back room's parts, what a report's strip says, finding a member (pure, tested)
  Queue.svelte                   the back room's reports, open or resolved
  QueueItem.svelte               one reported thing in the back room
  Labelled.svelte                one thing the group has hidden or pinned, in the back room
  Whose.svelte                   whose something is and what it is, at the head of each of those
  MemberList.svelte              the back room's members, with Put out
  Sketch.svelte                  a reported drawing, drawn small
  waiting.ts                     reports nobody has dealt with, as one line among the notifications (pure, tested)
  waiting.svelte.ts              reading them now and then, for someone signed in as the group
src/routes/group/                the group page
src/routes/backroom/             the back room, for admins and moderators, one part at a time
src/routes/settings/             where settings are kept, the list of areas beside every page, and a page for each area
src/routes/oauth/callback/       where sign-in comes back to
src/routes/oauth-client-metadata.json/   the metadata document, built per address
```

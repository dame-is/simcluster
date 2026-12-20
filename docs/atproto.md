# The site on atproto

How signing in, the group and the shared rooms work, and what an admin has to set up before the rooms are shared. Written December 2026, against the Spaces public beta and the Atmosphere Groups draft, both of which may still change.

## In short

- **Sign-in** is atproto OAuth, run entirely in the browser. People sign in with their own handle at their own server. The site has no server of its own and never sees a password.
- **The group** is `simcluster.canopy.site` (`did:plc:abqp36iodrdpajuied3h3spq`), an [Atmosphere Group](https://atmospheregroups.org/spec/) hosted by canopy.site. The `/group` page shows its profile and rules, and lets a signed-in person accept an invitation, ask to join (if the group allows it), confirm their membership, or leave.
- **The rooms** (chat, forum, Lab, arcade scores, icebreaker answers, and presence) are records in one space of the group: `at:space/did:plc:abqp36iodrdpajuied3h3spq/net.simcluster.rooms/self`. Each member's records live in their own repo, on their own server; the group's host decides who can read the space and who is in its writer set.
- **Only members get into the rooms that keep things.** Signed out, the chat, forum, Lab, arcade and icebreakers show as locked: on the floor, in the header, and on each room's own page, each with a way to sign in. Signed in but not a member, they point to the group page to join or accept an invitation. A member gets into them once the rooms space exists. The lock is real: the group's host refuses to let anyone but members read the space. There is no demo or practice mode.
- **Posting to Bluesky.** A signed-in person can write a Bluesky post or thread from the bar's Post button, with pictures, a link card or an embedded post, feed, list or starter pack. The site can also open the composer to reply to a post, quote one, or edit one of the person's own, and it can delete posts. Everything goes into their own account, like a post written in any other app. The permission is a box on the sign-in screen that they can untick; if they do, the composer asks the first time they post. See [Posting to Bluesky](#posting-to-bluesky).
- **The Map and the Directory are open to anyone.** They are drawn from public Bluesky data in `static/graph/`, not from the group's space, so there is nothing in them to keep from visitors. They are listed in `OPEN_ROOMS` in `src/lib/rooms.ts`. Who is around (presence) is kept in the space, so visitors don't see it, even in these two rooms.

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
3. **Is this you?** Their name, picture and handle, then "What you're allowing": three ticked boxes that can't be unticked (the rooms, groups, and reports to moderators, which the site needs) and one that can, posting to Bluesky. Then a button that says where they are going: "Continue at bsky.social", or their own server's name. "Not you?" goes back. Only then does the page leave for their server. With the posting box ticked the sign-in asks for `POST_SCOPE`, and without it for `SCOPE` (both below). The box starts ticked unless the person unticked it the last time they signed in from this browser (`simcluster:ask-posting` in `localStorage`).

"Make an account" lists a few hosts that let someone make an account on their own sign-in page and come straight back signed in (OAuth's `prompt=create`). The list is in `src/lib/atproto/hosts.ts`; each host's metadata was checked for this in December 2026, and hosts change their rules, so it is worth checking again now and then. A new account is not a member, so it lands on the "how to join" side of the lock.

The info button opens "How signing in works", which says what the site can and cannot do with a sign-in. That list is written by hand from the scopes below, so it has to change when they do.

The person's own profile is read from Bluesky's public API too, to show their name once they are signed in.

### What signing in asks for

Each of these is shown to the person by their own server before they agree. The list is `SCOPES` in `src/lib/atproto/config.ts`.

- `atproto`: who they are.
- `include:org.atgrp.authParticipate`: the Atmosphere Groups permission set for taking part in a group. It covers reading groups' public info, writing and deleting their own confirmation of membership, receiving invites, and asking to join, cancelling, leaving, and the spec's `org.atgrp.mod.*` methods, as themselves. Their server has to be able to look up that permission set's lexicon to grant it.
- Four `rpc:` permissions for the group host's own methods, at canopy.site only: `getGroup`, `listMembers`, `getActorInvites` and `declineInvite` (all `org.atgrp.internal.*`).
- One `space:` permission for the rooms space only, with the rooms' collections listed by name, so their server does not need to look up the site's lexicons to grant it.

If the list changes in a later version, people who signed in before are asked to sign in again.

Posting to Bluesky needs two more, `POST_SCOPES` in the same file:

- `repo:app.bsky.feed.post`, with no `action`, which [the permission spec](https://atproto.com/specs/permission) reads as create, update and delete. So it covers editing and deleting all of the person's posts, not only those made from this site. It covers nothing else on Bluesky: not likes, reposts, follows or the profile.
- `blob:image/*`: upload pictures, for a post's pictures and a link card's.

Signing in asks for them only when the posting box is left ticked. Otherwise the composer asks the first time someone posts (below), so a person who never posts need never grant them, and adding them did not send everyone who had signed in back to sign in again. The client metadata names all of them (`ALL_SCOPE`), because a server refuses a sign-in that asks for a scope the metadata does not list. A sign-in granted only `repo:app.bsky.feed.post?action=create`, as an earlier version of this branch asked, counts as not allowed to post, so the composer asks again.

## The group

`src/lib/atproto/group.svelte.ts` talks to the group host in two ways:

- Signed out: `org.atgrp.internal.getGroup` with no credentials, for the group's name, description, join policy and rules.
- Signed in: the same method and the others above with **service auth**. The person's own server signs a token that lasts five minutes, for one method and for the host's `did:web:canopy.site#atgrp` service, and the browser sends it to the host. Tokens are kept in memory per method until they are close to expiring.

Joining, cancelling and leaving use the spec's own methods (`org.atgrp.requestJoin`, `cancelJoinRequest`, `leaveGroup`). The `org.atgrp.internal.*` methods are the reference group host's, not part of the spec; they are what canopy.site answers today, checked against group host 0.14.0, and another host may not have them.

Membership has two sides. The group writes a membership record, which is what grants roles. The member writes a confirmation (`org.atgrp.confirmation`, key `self`) into their own repo in the group's members space. The site writes the confirmation when someone is admitted, offers a button to write it if the group added them without one, and deletes it when they leave.

Running the group (admitting, inviting, roles, rules, moderation) is not in the site. It stays in Canopy's console.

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

The space type `net.simcluster.rooms` lists all eight.

The namespace, `net.simcluster`, is the group's domain, simcluster.net, reversed. Records keep the name they were written under, so it should stay put once members have written to the rooms. (Changing it means renaming the files and ids in `lexicons/`, changing `NS` in `src/lib/atproto/config.ts`, running `npm run lexicons`, and making a new rooms space of the new type.)

Publishing the lexicons is optional, since the sign-in scopes name the collections. To publish them, the account that should own the namespace writes each schema as a `com.atproto.lexicon.schema` record (record key: the NSID), and a DNS TXT record at `_lexicon.simcluster.net` with the value `did=<that account's DID>` points to it.

### Reading

There is no live stream of a space to a browser yet. `src/lib/atproto/rooms.svelte.ts` polls instead, with `@atproto/lex-space`:

1. Ask the group's host for the writer set, from a cursor, which lists only the repos that changed since the last time.
2. Pull each changed repo from its owner's server: the whole repo the first time (checked against its latest commit), and only the changes after that.

It asks every 5 seconds while someone is in the chat, every 20 seconds elsewhere, and not at all while the tab is hidden. One member's server being down does not hold up anyone else's records; that repo is tried again next time.

Every record read is checked against its lexicon before it is shown. Lab links are checked again the way the Lab checks a link typed into it, so a member cannot add a `javascript:` link. Dates later than now are shown as now. Scores outside a game's range are dropped. All of this lives in `src/lib/atproto/records.ts`, which makes no requests and has tests.

Names come from the group host's member list (handles). The rooms do not look members up on Bluesky, because that would tell Bluesky's public API who is in a members-only group. If the browser already has someone's public Bluesky profile from the Directory, their display name is used.

### Writing

What a member writes shows straight away and is sent to their own server, which writes it into their repo in the space. If the server refuses, it is taken back and the room says why. Presence is rewritten when someone moves room and every 90 seconds while the tab is visible; anyone whose presence is more than four minutes old counts as gone.

For a sense of cost, the reference PDS allows 5,000 points of space writes an hour (a create costs 3, an update 2, a delete 1). Presence uses about 80 of those an hour per open tab.

### Moderation

The group can label a record in the rooms space with a `com.atproto.label.record` of its own. A record labelled `!takedown` or `!hide` by the group is left out of the rooms. Labels from anyone else are ignored. There is no standard yet for taking a space label back, so a label stands until the group deletes it. Removing a member's access altogether happens at the group host.

## Posting to Bluesky

The Post button in the bar (signed in only; on a phone, the pencil in the dock) opens `src/lib/bluesky/Composer.svelte` in a dialog. Its code is loaded the first time it opens. The rest of the site can open it for something in particular, by a post's AT URI (`src/lib/bluesky/composer.svelte.ts`):

```ts
composer.reply(uri); // a reply to that post
composer.quote(uri); // a new post quoting it
composer.edit(uri); // an edit of one of the signed-in person's own posts
```

Nothing calls those three yet. They are there for the feeds and profile pages to come. Deleting is `deletePosts(session, repo, uris)` in `src/lib/bluesky/post.ts`; for now only the composer calls it, after posting.

### What it does with the text

The rules are in `src/lib/bluesky/richtext.ts` and follow `@atproto/api` 0.34 (`RichText` and `detectFacets`) and the Bluesky app's composer:

- **Counting.** The limit is 300 graphemes (what a reader sees as one character, so 🦋 or é counts once), counted with `Intl.Segmenter`, and 3000 bytes of UTF-8. The count is of the text as it will be sent: blank lines at the top and space at the end are cut, three or more line breaks in a row become two, and each link counts as its short form.
- **Links** are found by the same patterns as `detectFacets`, including bare domains such as `example.com`, checked against the list of real top-level domains (the `tlds` package). In the posted text a long link is shortened to its host and the first 13 characters of its path, then `...`, as the Bluesky app does; the link facet keeps the full address.
- **Mentions** (`@handle`) are looked up to a DID with `com.atproto.identity.resolveHandle` at `public.api.bsky.app`. A handle that belongs to nobody is marked in the composer with a wavy underline and posted as plain text, with no facet. Typing `@` and two letters lists accounts, from the same search the sign-in box uses.
- **Tags** (`#word`, up to 64 characters) and cashtags (`$TICKER`) become tag facets.
- **Facet offsets** are UTF-8 byte offsets, as the lexicon requires, not JavaScript string positions.

The text is shown with its mentions, links and tags marked as it is typed. The textarea sits over a copy of its own text in which those are drawn, so what is written is never rewritten under the caret.

Two choices differ from `detectFacets`: the top-level domain check ignores case (`detectFacets` misses `WWW.EXAMPLE.COM`), and when two spans overlap the later one is dropped.

`src/lib/bluesky/richtext.test.ts` holds the cases. While building this, the detection was also run side by side with `detectFacetsWithoutResolution` from `@atproto/api` 0.34.2 on 17 strings (emoji, a Japanese hashtag, links with trailing punctuation and brackets, cashtags, mentions in brackets, internationalised domains, a 65-character tag). 16 gave the same facets byte for byte; the 17th was the uppercase domain above.

### Pictures

Up to four pictures a post, which is what `app.bsky.embed.images` holds. They come from the Pictures button, or are pasted or dropped onto a post. Each is drawn again on a canvas and saved anew (`src/lib/bluesky/images.ts`). That turns it the right way up and leaves behind what the file carried besides the picture, such as a phone photo's location. It also makes the picture at most 2000 pixels on its longer side and at most 1,000,000 bytes: PNG first for kinds that can be see-through, if that fits, then JPEG at falling quality and size. The lexicon now allows 2,000,000 bytes ("formerly limited to 1 MB", it says), but a server still checking against the older lexicon would refuse more than 1,000,000. HEIC pictures open only in browsers that can decode them; elsewhere the composer says so.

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

"Add to thread" adds another post under the last, up to 25 (a number this site chose). The whole thread goes in one `com.atproto.repo.applyWrites` call, which the server writes as a single commit: all the posts or none. Each post after the first replies to the one before, so it has to name that post's CID before anything is sent. The browser works the CIDs out itself, by encoding each record as DAG-CBOR and hashing it (`src/lib/bluesky/cid.ts`, with `@atproto/lex-cbor` and `@atproto/lex-json`). `src/lib/bluesky/cid.test.ts` checks that against four real posts fetched from their servers, with pictures, a link card, a quote with pictures, and facets (`src/lib/bluesky/fixtures/records.json`); all four came out the same. If a server ever answers with a different CID, the console says so, and the replies in that thread would name a version of their parent that does not exist.

### Editing

Bluesky added edits in late 2026: `app.bsky.feed.defs#postView` has an `editedAt` field, "present if the post has been edited". The rules here come from Bluesky's reference AppView, `packages/bsky/src/data-plane/server/indexing/post-edit.ts` in `bluesky-social/atproto`, read in December 2026. It shows an edit only when it is the post's first, comes within five minutes of when the AppView took the post in, and changes nothing but the text, its languages, the pictures' descriptions and content warnings, which may be added but not taken off. The mentions, links and tags have to stay the same, in the same order, though they may move with the words around them. An edit outside the rules is still written to the person's repo, but the AppView goes on showing the old version.

I could not confirm that Bluesky's production AppView applies edits this way. Neither atproto.com nor docs.bsky.app said anything about edits when I looked, so this rests on the reference code and the lexicon.

`src/lib/bluesky/edit.ts` holds a copy of the AppView's check (`editProblem`) and refuses, in words, an edit it would ignore, before anything is written. Opening a post for editing reads it from the person's repo and from the AppView (to see whether it was edited already, and when it was taken in). Its text is rebuilt as it would have been typed, with shortened links written out in full again; a post with a link on words other than its address can't be edited here. The composer offers an edit for four and a half minutes, counted from when the AppView took the post in, or from when it was written if the AppView doesn't have it yet. That leaves half a minute for a slow network or clock. The new version is written with `com.atproto.repo.putRecord` and `swapRecord`, so an edit made somewhere else in the meantime is not overwritten.

After posting a single post, the composer offers Edit while the time lasts.

### Deleting

After posting, the composer offers Delete, which asks once and then deletes the post, or every post of the thread, with `com.atproto.repo.deleteRecord`, last post first so that a thread stopped halfway keeps its beginning. A post that is already gone is not an error: Bluesky's PDS answers a delete of a missing record as done (checked in its source).

### Asking for the permission

`account.posting` (in `account.svelte.ts`) is `yes`, `no`, or `unknown`, read from the scope the person's server granted (`session.getTokenInfo()`, parsed by `src/lib/atproto/scope.ts`). It is `yes` only when the sign-in may create, update and delete posts. When it is `no`, the composer's button says "Allow at bsky.social" (or the person's own server). Pressing it saves the draft, marks the tab in `sessionStorage` with what the composer was open for, and signs in again asking for `POST_SCOPE`. The person agrees at their server, comes back, and the composer opens again on the same reply, quote or post, with the draft in it.

If a post, edit or delete is refused for want of the scope anyway (`ScopeMissingError` from the OAuth library), `posting` becomes `no` and the same button appears.

### Sending

`src/lib/bluesky/post.ts` builds the records and sends them. Pictures are uploaded first, then the posts in one `applyWrites`. The record keys are TIDs made in the browser before the first try, and the time each post was written is fixed then too. If a try fails without a clear answer (a timeout, say), the composer reads the first post back with `com.atproto.repo.getRecord` before saying it failed, and trying again unchanged uses the same keys and times, so a thread cannot go out twice. Pictures are uploaded again on a retry. Each picture is prepared once, so the retry sends the same bytes and gets the same CID back. `langs` is the browser's first language, or one chosen from the browser's list when it has more than one.

### Drafts

What is being written is kept in this browser's IndexedDB (`src/lib/bluesky/drafts.ts`, database `simcluster-drafts`), pictures included, for each account and each thing being written: a new post or thread, a reply to a given post, a quote of one, an edit of one. Closing the composer, reloading, or going to the server to allow posting loses nothing. A draft goes when it is posted or discarded, and past 20 drafts for an account the oldest is dropped. Where IndexedDB can't be used (some private windows), drafts last only as long as the page.

### Not in it

Video, GIFs, the newer `app.bsky.embed.gallery` (up to 20 pictures; it is new, and apps that don't know it yet would show nothing), choosing who can reply or quote (threadgates and postgates), checking whether a post's author has turned quoting off, and adding content warnings in an edit, which the AppView would allow. There are no feeds or profiles to reply, quote, edit or delete from yet.

## Limits worth knowing

- The first load reads every record in the space, from every member's server. That is fine for a group of tens or a few hundred people with a modest history; a big, busy group would want a sync service (`jetstream-spaces`) in front, which needs a server.
- Scores are whatever members' browsers report. There is no cheating check.
- I could not test sign-in, joining or the shared rooms end to end while building this: that needs a real account and the rooms space. Reading a space in the browser with the same library calls (writer set, full pull, incremental pull) was tested against the group's public meta space. The sign-in box was tested up to "Is this you?" with public accounts, without going on to sign in. Who sees which locked state has unit tests (`src/lib/atproto/access.test.ts`), but the member and not-a-member views have not been seen with a real account.
- Posting, editing and deleting have not been tried with a real account. They were tested with unit tests (`post.test.ts`, `edit.test.ts`, `cid.test.ts` in `src/lib/bluesky/`, against a pretend server and real records) and in a browser with the account and its server faked. The faked server kept the records and worked out their CIDs the same way. In the browser: a two-post thread with three pictures (one 13 MB, saved at 814 KB), a description, two content warnings and an embedded post; a draft with pictures surviving a reload; a reply in a thread limited to followers; a quote with a picture on a phone; an edit, with an added link refused and a changed description saved; a delete; and a failed post tried again under the same keys. The sign-in screen was tested up to the request sent to the server, with and without the posting box ticked. A real server's answers, and whether Bluesky's AppView shows the edits, have not been seen.
- `npm audit` reports advisories in `zod` 3 and `minimatch`, which come in through the atproto packages and their build tooling. They cannot be updated without those packages moving first.

## Files

```
lexicons/net/simcluster/         the rooms' lexicons (JSON)
src/lib/lexicons/                generated from them
src/lib/atproto/
  config.ts                      the group, its host, the rooms space, the sign-in and posting scopes
  client-metadata.ts             the OAuth client metadata
  account.svelte.ts              signing in and out, finding an account, making one, allowing posting
  scope.ts                       whether a granted scope allows posting, editing and deleting
  typeahead.ts                   the accounts listed as a handle is typed
  hosts.ts                       where "Make an account" can send someone
  access.svelte.ts               who gets into which room, and why not
  xrpc.ts, host.ts               calls to a person's own server, and to the group host
  group.svelte.ts                the group: profile, standing, join, confirm, leave, members
  records.ts                     records to and from the rooms' data (pure, tested)
  tid.ts                         record keys
  rooms.svelte.ts                the shared rooms: polling, pulling, writing, presence
  names.svelte.ts                what to call an account
src/lib/bluesky/
  richtext.ts                    counting, finding mentions, links and tags, facets (pure, tested)
  embed.ts                       which link gets the card or embed, and the embed records (tested)
  images.ts                      making pictures ready to upload
  cid.ts                         a record's CID, worked out in the browser (tested)
  remote.ts                      handles, posts, feeds, lists, starter packs and link cards, from Bluesky
  previews.ts                    what each link becomes, fetched once
  post.ts                        building records and sending threads; reading, editing, deleting (tested)
  edit.ts                        the AppView's rules for edits, and opening a post to edit (tested)
  drafts.ts                      drafts in IndexedDB
  composer.svelte.ts             whether the composer is open, and for what
  post-state.svelte.ts           one post being written
  Composer.svelte                the composer: a thread of posts, replies, edits, after posting
  PostEditor.svelte              one post's editor
  Pictures.svelte                a post's pictures, descriptions and content warnings
  Embedded.svelte                a card or embedded record, as the composer shows it
src/lib/data/store.svelte.ts     the one place rooms read and write
src/lib/ui/SignIn.svelte         the sign-in box
src/lib/ui/Locked.svelte         what a room shows to someone it does not let in
src/routes/group/                the group page
src/routes/oauth/callback/       where sign-in comes back to
src/routes/oauth-client-metadata.json/   the metadata document, built per address
```

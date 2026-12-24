# The Pairwise room

Pairwise, on Home under the Directory, introduces members of the group to each other, two at a time. About once a week it picks someone for each person who has joined, from what they both like and post on Bluesky, and shows each of them what they have in common and the other's note, but not who it is. If both say yes, each sees who the other is. If either passes, or doesn't answer in time, it closes, and neither is told which.

The introducing is done by [Pairwise](https://pairwise.social), a site of its own with its own server. This room is the group's circle there, used from here. The code is in `src/lib/pairwise/`, and the page is `src/routes/pairwise/`.

## Who can use it

It is a members' room, so the site shows it only to members of the group. Pairwise checks for itself as well: its circle for the group takes only accounts the group's host lists as members, and someone who leaves the group is taken out of it.

Being in the room and being in the circle are different things. Everyone in the group can see who is in a room at the moment, this one included, but nobody is told who has joined the circle, only how many have.

## How the page asks

There is no server between the two sites. The page calls Pairwise straight from the member's browser, with a token their own server signs (`com.atproto.server.getServiceAuth`), as it does for the group's host. A token is for Pairwise's room (`did:web:pairwise.social#pairwise_room`) and one method, and lasts about a minute: the member’s server sets the end by its own clock. None is kept (`src/lib/pairwise/call.ts`).

| Method                             | What it does                                                      |
| ---------------------------------- | ----------------------------------------------------------------- |
| `social.pairwise.room.getRoom`     | The circle, the member's own place in it, and their introductions |
| `social.pairwise.room.join`        | Joins, with a note and the ways they would meet                   |
| `social.pairwise.room.updateMe`    | Changes the note or the ways to meet, or sits out and comes back  |
| `social.pairwise.room.leave`       | Leaves                                                            |
| `social.pairwise.room.answerIntro` | Says yes to an introduction, or passes                            |

Each answers with the whole room as it now is, so the page draws one thing. The answer comes from another server, so `readView` in `room.ts` takes it field by field and leaves out what isn't what it should be. It also drops any name that comes with an introduction both haven't said yes to, though Pairwise doesn't send one. Pairwise's side of this is in its own repository, under "Room API" in `docs/api.md`.

The page reads the room when it is opened, then once a minute while it is on the screen, and when someone comes back to the tab.

## The permission

Signing in doesn't ask for this. The room asks for `PAIRWISE_SCOPES`, an `rpc:` permission for each of the five methods at Pairwise's room and nowhere else, the first time someone joins or says they are in it already. It keeps whatever else was granted, and adding it sent nobody back to sign in again.

What they had written goes with them: the note is kept in the tab as it is typed (`sessionStorage`), and if they left from Join, they are joined when they come back. If their server says no, or they come back a quarter of an hour later, nothing is sent and the note is still in the box.

## What leaves the site, and where it is kept

- Opening the room tells Pairwise which account is asking, once the member has allowed it. Before that it is told nothing.
- The note, the ways to meet and the answers are kept by Pairwise in its own database, not in the group's rooms space. So the group's admins can't read or hide them. Pairwise screens notes before anyone sees them, and an introduction can be reported on its site.
- Pairwise reads the public likes, posts, follows and blocks of whoever joins, and keeps what it works out from them. It writes nothing to anyone's account.
- Someone's place in the circle is the same here and on pairwise.social. Calls, reports, and what they are told about are there.

## What the page doesn't do

- **Say that a pass was a pass.** Pairwise gives an introduction that was passed on and one that ran out the same state, `ended`, and the room says "Closed" for both.
- **Tell anyone there is something new.** An introduction isn't counted on Home's tiles, in the bell or in push notifications. Pairwise tells people itself, if they have asked it to on its site.

## What was and wasn't tried

On 24 December 2026 the room was used in Chromium against a real copy of Pairwise's server, on a network of its own on one computer, with servers, a group and accounts made for testing. The accounts signed in, were asked for the room's permission by their own server, and came back.

- Two members Pairwise had introduced each said yes in the room. Neither was sent the other's name or handle until both had, and the second wasn't told that the first had said yes. Then each saw who it was.
- A third changed their note, sat out, came back and left. Then, signed in afresh, they wrote a note, pressed Join, allowed the room at their own server, and were joined with that note when they came back.
- Each thing the room can show was looked at with answers made up for it, in a wide window and at a phone's width (390 pixels), some in light, some in dark and some in both.
- Pairwise's own test of what the room asks of it also passed: tokens meant for something else, a site it doesn't know, and someone outside the group are all refused.

The test network's group host doesn't send the headers a browser needs before another site may read it, so those were added in the browser. That copy of the site had other addresses in it, and didn't ask for the group's spaces when signing in.

Not yet tried: simcluster.net with pairwise.social itself, the real group on Canopy, real accounts or servers other than Bluesky's own software, Safari, Firefox, a real phone, or a screen reader. Passing was not pressed in the browser.

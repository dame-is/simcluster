# Create

Create is the room for things to make with. It is the room the Whiteboard was, grown: on 24 December 2026 the Whiteboard's room took the name Create and a second thing to make with, Music, and the board became one of two pages in it.

| Page       | What it is                                                                                       | Address              | Who goes in                           |
| ---------- | ------------------------------------------------------------------------------------------------ | -------------------- | ------------------------------------- |
| Whiteboard | One big board to draw on and stick notes to                                                      | `/create/whiteboard` | Members                               |
| Music      | A board for making music: a tape deck over a rack of instruments, and the group's shelf of tapes | `/create/music`      | The group's admins, while it is tried |

Most of this page is about Music. [The Whiteboard](#the-whiteboard) says what the change meant for the board, and [The group's shelf](#the-groups-shelf) is where members share tapes.

## The room

Home has one Create tile, where the Whiteboard's tile was, with a door to the Whiteboard and a door to Music, the way Landmarks has a door to each landmark. The list of places and the overview put both under Create. `/create` is a front page with the two doors (`src/lib/create/CreateFront.svelte`): each says what is behind it, the Whiteboard's with how much is on the board, and Music's, for whoever can go in, with how many tapes are on the group's shelf and how many this browser keeps.

Create is one room, and the Whiteboard and Music are pages of it (`SUBROOMS` in `src/lib/rooms.ts`), as the landmarks are pages of Landmarks. So:

- **There is one chat.** The Chat button on Create's front, on the Whiteboard and in Music opens the same channel, and someone on any of the three is in Create.
- **The room's id is still `whiteboard`.** Create is the same room under a new name, as Tangled is the Forge under one, so everything that goes by the id came with it: the chat's channel and every line said in it, the place in a presence record, a member's choices about its news and its notifications, and its stop on the tour. The note at the head of `rooms.ts` says so.
- **The pages have ids of their own**, `board` for the Whiteboard and `music` for Music. Nothing a member writes holds either.

Create is listed with `keeps: true`, as the Whiteboard was: both pages show records from the rooms space, so the room opens once that space has been read.

Create is open to members. Music is listed in `UNDER_CONSTRUCTION` by itself, so only the group's admins can go into it, to try it, and other members see "Under construction" on its door and on its page ([Rooms under construction](atproto.md#rooms-under-construction)). Taking `music` out of that list opens it. Listing Create instead would shut the Whiteboard with it, which is why a page of a room can be listed alone.

`G` then `B` goes to Create (every letter of its name was taken; B is for the two boards in it), and `G` then `W` goes to the Whiteboard, as it did. The shortcut to Create is the one the room always had (`go-whiteboard` in `src/lib/keys/actions.ts`), and the Whiteboard's page has one of its own (`go-board`). A member who had given the room's shortcut keys of their own will find that those go to Create's front. Music has no keys until someone gives it some.

## The Whiteboard

The board did not change. Its drawings and notes, and how they are kept, are as [the atproto notes](atproto.md#the-whiteboard) describe, and the code is still in `src/lib/board/`. No record was written, changed or moved.

What changed around it:

- **Its address** is `/create/whiteboard`. `/whiteboard` goes on to it (`src/routes/whiteboard/+page.ts`), and a link to the old address said in a chat reads as the Whiteboard and opens at the new one.
- **Its chat is Create's.** It is the same channel, `whiteboard`, so every line said in the Whiteboard's chat before 24 December 2026 is there. What is different is who else talks in it: people in Music and on Create's front. In the Chat room the channel is listed as Create.
- **Who is on it.** Someone drawing is in Create, and is counted with anyone in Music or on the front, on Home's tile and by the room's name. There is no count for the board alone.
- **Its place on Home.** Create's tile stands where the Whiteboard's stood, with the Whiteboard as a door in it. The tile's tag still counts what is new on the board, since drawings and notes are what the room's news is ([Not yet](#not-yet) says why tapes are not in it).
- **The way up** from it is to Create, then to Home.
- **The tour** stops at Create where it stopped at the Whiteboard, and its thing to try, leaving a mark on the whiteboard, opens the board's page.

A notification that something is new on the Whiteboard opens `/whiteboard`, which goes on to the board. The consumer writes a room's address from its id, and that was left alone: its test says that the address is the room's own or the one it had. One word in the consumer did change. Since 24 December 2026 a notification says which channel new lines of chat are in, and the consumer has its own list of the channels' names (`CHANNELS` in `consumer/lib/push/names.ts`), where this room's now reads Create, so that a push says "2 new messages in the Create chat" as the site does. A change under `consumer/` deploys the consumer when it is merged, so this one will.

## Music, in short

- A **tape** is a loop of one, two or four bars. It has a tempo, a key and a scale, and up to eight tracks.
- Each track is played by a **module** in the rack: a drum machine, a synth, a bass, strings, a theremin, pads or a voice.
- A module folds down to a strip that still shows what is on it, so the board can be a list of eight strips or one instrument at a time.
- **Save**, on the bar, puts the tape on **the group's shelf**, under the rack. A tape on the shelf is a record in the group's rooms space, in its maker's own account, and every member can play it and save what they make from it. There is no other saving. Until a tape is saved, the browser it is being made in holds it, so closing the page loses nothing.
- **Share**, beside it, copies a link to the tape, hands it to the site's little player, which goes on playing it from room to room, or downloads it as a sound file.

Playing together at the same moment is not built. [Not yet](#not-yet) says what it would take.

From here on, "the board" is Music's.

## The board

The board is drawn flat in the palette's inks, like the rest of the site, and made to feel like something with keys on it. A cap stands up from its plate on a hard edge and goes down under a finger. A knob turns from seven o'clock round to five, with an arc behind it filled as far as it is set. A light is a disc that fills with ink. `src/lib/create/board.css` holds what the parts share, and names no colour of its own.

**The deck** is at the head. Two reels turn while the tape plays, and the tape winds from one to the other as the loop goes by. Between them a display has the tape's name, which is a box to type in, and a line that says the board's last word, the count before recording, or the tape in short ("0:05 loop, 96 bpm, C soft, 2 tracks"). A counter says the bar and the beat. Under the display a drawer holds the tape's settings: its key and scale, its length, where notes played by hand land (on the step, the half step, or a quarter step), and its swing. The drawer is out in a wide window and folded on a phone.

**The bar** under the deck has the transport: Play, Record, the click, Undo and Save, then the tempo, a meter for the whole board, and the ways to the member's own tapes (Tapes) and to sharing (Share). In a wide window it stays under Music's name while the rack scrolls, so the tape can be started and stopped from any module. On a phone the transport is on the dock at the foot of the screen (`src/lib/ui/DockTools.svelte`), under the thumb whichever module is open.

**Save** puts the tape on the group's shelf, and its cap reads Saved while the shelf holds the tape as it is on the board. The first time a tape is saved a card comes up with the tape as a cassette, a box for its name and one line on who will see it. Pressing Save there writes it, and the cassette flies from the card to its place on the shelf. After that, Save changes the same tape in place and asks nothing. [The group's shelf](#the-groups-shelf) has the rest, and how saving came to be one step.

**The rack** is the modules, one under another. A module's heading has a light, its name, a strip that draws what is on its track with a line where the tape is, a meter, a knob for its level, and two caps: M silences it and S plays it alone. Pressing the heading unfolds the instrument under it. Inside, each part folds too (the keys, the grid for placing notes, the sound, the mix), and the last row rolls a part, clears the track or takes the module off the board. A module wears one of the palette's four inks, and what is pressed inside it wears the same ink.

The light is lit on the module the computer's keyboard plays: the one last opened or touched.

**Add a module** is the row at the foot, with a cap for each kind. The board holds eight.

## The instruments

| Module       | What it is                                                                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drum machine | Six sounds down and the tape's steps across, in one of four kits (Paper, Boom, Chip, Desk). A sound's name is a cap that plays it.                                                                      |
| Synth        | A row of keys, a grid to place notes on, and nine knobs that shape the sound, each named for what it does (Open, Bite, Thick, Bell, Low, Fade in, Ring, Hold, Wobble), with eight sounds to start from. |
| Bass         | The synth with its sound two octaves down.                                                                                                                                                              |
| Strings      | Six strings tuned to a chord of the scale. A sweep across them plucks each one it crosses, so a fast sweep is a strum.                                                                                  |
| Theremin     | A pad: across is the pitch, over two octaves, and up is the loudness. Kept to the scale it steps from note to note; let off it, the pitch goes where the finger does.                                   |
| Pads         | Twelve to play by hand: six of the site's own noises (a knock, a cluck, a pop), tuned to the tape, and a drum kit.                                                                                      |
| Voice        | One take from the microphone, as long as the tape goes round once.                                                                                                                                      |

Every key, string and note is a note of the tape's scale, so nothing played is out of tune with the rest. Four of the six scales have five notes, where no two notes clash. Changing the tape's key or scale moves every tuned module with it.

The dice (Roll a part) write a part for a module: one of five beats for a drum machine, a tune, a run, held chords or a bass line for a synth by how its sound is set, a strum for the strings, sweeps for the theremin. Each press gives a different one (`src/lib/create/patterns.ts`). It is there so that an empty tape is never a blank page.

## Playing and recording

Play starts the tape and Stop stops it. A square on a grid is pressed to put a note there or take it off, and dragging across a row with a mouse does the same to each square it crosses. A grid shows a bar at a time, or half a bar where it is too narrow for sixteen squares a finger can press, and follows the tape as it plays until someone turns to a part themselves.

Record writes down what is played by hand on any module while the tape goes round: a key with the length it was held for, a slide on the theremin as one sweep. Started from silence it counts a bar in first. What is played lands on the step, the half or the quarter that the deck's setting says. Undo takes back the last change, up to eighty of them.

A voice's take asks the browser for the microphone, counts a bar in, plays the tape and records one pass over it. The take's ends are faded so that it does not click as it comes round. A microphone hears a little late, so the take is played a moment early, and the Earlier knob sets by how much.

## The keyboard

On the board:

| Key          | What it does                        |
| ------------ | ----------------------------------- |
| Space        | Plays the tape, or stops it         |
| R            | Records, or stops recording         |
| 1 to 0       | Play the module whose light is on   |
| ⌘Z or Ctrl+Z | Undoes the last change to the tape  |
| ⌘S or Ctrl+S | Saves the tape to the group's shelf |

The figures play whatever the open module has: the six drums, the first ten pads, the first ten keys in view (held for as long as the key is), the six strings, or ten places across the theremin's pad. The page keeps these keys for itself while it is open (`PAGE_KEYS` in `src/lib/keys/actions.ts`). R and the figures are single keys, so they are off where single keys are turned off in Settings; Space, ⌘Z and ⌘S are not. ⌘S saves from the box for the tape's name too, where a browser would otherwise offer to save the page.

Space is the tape's unless someone is getting about the board with Tab, where it presses whatever has the focus, as it does anywhere. The board keeps its own note of that (Tab turns it on, a press with a mouse or a finger turns it off), since a browser's own sign of it turns on at any key, a figure played included.

Everything on the board can be reached and worked with the keyboard. A knob is a slider: the arrow keys turn it, Page Up and Page Down turn it further, Home and End go to its ends. A key, a string and a pad are buttons. The theremin's pad is a slider whose arrow keys move the mark and whose Space sounds it.

## The tape

`src/lib/create/tape.ts` is the tape as plain data, with a test beside it. A tape has an id, a name, a tempo (60 to 180), a swing, a key, a scale, a length in bars, and its tracks. A track has a kind, a name, an ink, its place in the mix (level, pan, and how much goes to the reverb and the echo), and its part: notes (where, which, how long, how loud), or sweeps for a theremin, or the id and outline of a take for a voice. A synth's track carries its sound as a wave and ten numbers.

The limits are in `LIMITS` there: eight tracks, 400 notes on a track, twelve sweeps of 64 points each, names of 60 characters. Times are kept to a quarter of a step.

`tapeFrom` reads a tape from anything (what the browser kept, what a link held) and answers a whole, valid tape or nothing. It checks every field, holds every number inside its limits, drops what it does not know, and reads a date later than now as now.

A tape in a browser can remember two things about the group's shelf, each as the id of a record there: `shelved`, the tape it was saved as, and `source`, the tape it was made from. `tapeFrom` keeps either only when it has the shape of such an id.

## Where tapes are kept

A saved tape is on the group's shelf. That is a record, and the next two sections are about it. There is nowhere else a tape is saved.

The browser holds the rest (`src/lib/create/shelf.ts`). Under `simcluster-create-v1` in its local storage are up to forty tapes, the one changed last first, with which one was open, whether the click is on and where played notes land, written a moment after each change. That is what keeps a tape that has not been saved yet, or one changed since it was saved, from being lost when the page is closed. Nothing on the board calls it saving: the Tapes sheet marks such a tape "Not saved" or "Changed", and says once that what is not saved is in this browser only. A voice's take is kept in the browser's database (`simcluster-create`, in `src/lib/create/takes.ts`) and is at most twenty seconds long. A take no tape uses any more is dropped. Another browser, or one whose data was cleared, starts with the member's saved tapes and no others.

## The group's shelf

Under the rack is the shelf: every tape a member has saved, the newest first, each drawn as a cassette (`src/lib/create/GroupShelf.svelte` and `Cassette.svelte`). A cassette's label has the tape's name, and its window shows what is on each module, in that module's ink, between two reels. Under it are who saved it and when, and a line for what it was made from or how many tapes were made from it.

**Playing one.** Pressing a cassette puts that tape on the board, as a visitor: a short card over the deck says whose it is, with Put it away. The cassette is marked "On the board", and its reels turn while the tape plays. Changing anything on it makes a copy in the browser that is the member's own, made from theirs, and theirs stays as it was. A member's own tape is not visited: pressing it opens it as theirs, to change and save.

**Saving one.** Save, on the bar or the dock, or ⌘S, is how a tape gets here (`save` in `src/lib/create/group.svelte.ts`). The first save of a tape brings up a card (`SaveCard.svelte`) with the tape as a cassette, its name in a box to settle, and one line: everyone in the group can play it and make their own from it, and it says it is by the member. The card is there because a save shows the tape to the whole group under the member's name, and because on a phone Save is on the dock, where the deck's display is often out of sight. A voice module is left behind, since its take stays in the browser, and the card says so when the tape has one. Not now puts the card away with nothing written.

**The flight.** On a first save the cassette leaves the card and flies to its place on the shelf (`Flight.svelte`), where the one that takes over from it lands with a small bounce and a ring in the tape's ink for a moment. With the shelf out of sight, as it mostly is on a phone, the cassette grows small past the foot of the window, towards where the shelf is. For someone who asks for less motion nothing flies and nothing bounces: the tape is on the shelf at once.

**Saving it again.** A tape remembers the record it was saved as, so Save after a change rewrites that record in place, asks nothing and adds no second tape. The cap reads Saved until something changes.

**Your tapes.** Tapes, on the bar, opens a sheet of the member's own (`Shelf.svelte`): each a small cassette, the one on the board marked, with a word under it for how it is kept. Saved has a tick. Changed is a saved tape changed in this browser since. Not saved has never been saved. Pressing a cassette opens it, and New tape is at the sheet's head. The sheet holds what this browser has together with what the member has saved from anywhere (`yours` in `group.ts`), so a tape saved on a phone is in the sheet on a laptop.

The "…" beside each (`TapeMenu.svelte`) has Make a copy, Copy link, Back to the saved one where the tape was changed since, which asks and then drops the changes, and Delete, which asks and then takes the tape off the shelf and out of the browser. A tape cannot be taken off the shelf and kept: with one kind of saving, a tape that is off the shelf is a tape that is not saved, and Make a copy is how to keep its notes first. Whoever saved a tape can also delete it from the "…" beside it on the shelf. Anyone else's "…" has Report.

**When a tape cannot be saved.** Save brings up the same card with the reason and OK (`cannotSave` in `group.ts`): a tape with no module on it; someone else's tape with nothing changed on it, so the shelf does not fill with the same tape under other names; or 24 tapes on the shelf already, which asks the member to delete one.

**When the sign-in falls short.** A sign-in from before the site kept tapes does not allow one to be written ([The tape record](#the-tape-record) has which). The site knows such a sign-in (`account.stale`), so Save brings up the card with Sign in again where saving would be, and writes nothing the member's server would refuse (`short` in `group.svelte.ts`). Signing in again comes back to the board, and the tape is still on it. If a server refuses a tape for want of permission all the same, from a sign-in the site took to be enough, the tape comes back off the shelf, the card says the server would not keep it and has the same button, and the line under the room's name has Sign in again beside OK (`src/lib/ui/RoomNotice.svelte`, and `again` and `short` in `src/lib/atproto/rooms.svelte.ts`). That line is every room's, so a write refused for want of permission anywhere in the rooms has the button.

This is here because of what happened on 24 December 2026, the day the shelf went in. The first tape put up with a real account was refused, and the line under the room's name told its maker to sign out and in again, with only OK to press. Nothing on the board had said beforehand that the sign-in fell short: the account menu did, and nobody looks there on the way to a button. Whether that sign-in was one the site already knew to fall short, or one a server refused all the same, was not found out. Both now end at the button. Later that day the same member put a tape on the shelf, and it is in the group's rooms space.

**How saving came to be one step.** The shelf had three arrangements on its first day. A plate at the head of the shelf put the open tape up. Then Save went on the bar, because the first person to use the board had looked for a way to save, found only Put it up on the shelf, and taken that for it. That Save kept a tape in the browser, and the Tapes sheet put a saved tape on the shelf from its row, with words under each row for where it stood. The same person found two kinds of saving confusing, the sheet wordy and its buttons unlike buttons, and asked whether saving could simply be saving to the room. So it is.

**Making something from one.** A copy of a tape on the shelf remembers where it came from. Saved, it says "Made from “Night bus” by Ada", and that name opens their tape. The card says so before the save. Ada's cassette says how many were made from it. If the tape something was made from is deleted, the line reads "Made from a tape that is not on the shelf now".

**Its address.** `/create/music?shelf=` and the tape's id opens it on the board, which is what Copy link in a tape's "…" gives. Said in a chat, the link reads as the tape's name and who it is by (`src/lib/talk/spots.ts`). If the tape has gone, the board says so. The address goes back to `/create/music` once the tape is on the board.

The shelf shows the newest 24 tapes of any one member (`SHELF_EACH` in `src/lib/create/group.ts`). `group.ts` holds these rules as plain functions, with a test beside it: `standing` is where a tape stands with the shelf, `putting` is what saving it does, `cannotSave` is the words when it cannot be saved, and `yours` is the list in the Tapes sheet. `group.svelte.ts` is where the board asks them.

Tapes by someone hidden from a member, by a block either way or by a mute the member has chosen to count, are left out for that member, as that person's scores and drawings are (`src/lib/blocks/hidden.ts`). A tape made from one of theirs stays, and reads as made from a tape that is not on the shelf. A tape the group hides is left out for everyone.

## The tape record

A tape on the shelf is a `net.simcluster.tape` record in the group's rooms space, in the repo of whoever saved it, with a TID for its key (`lexicons/net/simcluster/tape.json`). It was added on 24 December 2026, as the fourteenth kind of record in that space.

The record is the tape written out so that another program could read it, not packed text: its name, tempo, swing, key, scale and length, and up to eight tracks. A track has its kind, name, ink, level, pan, sends and mute, then its part. Notes are a flat list of whole numbers, four a note: when it starts in quarter steps, which note or drum it is, how long it lasts in quarter steps, and how loud out of 100. A synth's sound is its wave and its knobs, each out of 100. A theremin's sweeps are lists of points, three numbers a point. Every number is whole because an atproto record holds no fractions.

Three more fields: `createdAt`; `updatedAt`, set when its maker changes it; and `from`, the address of the tape on the shelf it was made from.

What is left out: voice modules, since a take stays in the browser it was recorded in, and which module was soloed, which is how someone was listening and not part of the tape.

`src/lib/create/record.ts` turns a tape into the record's body (`bodyOf`) and a record back into a tape (`tapeOf`), and has a test beside it that sends tapes of every length there and back. Reading one is done with the same care as every other record ([atproto.md](atproto.md#reading)): `src/lib/atproto/records.ts` checks it against its lexicon, and what passes goes through `tapeFrom`, which holds every number to the board's limits and drops what it does not know. A tape with no module on it is left out. `from` counts only when it names a tape in this space. A date later than now reads as now.

Who made a tape is whose repo it is in, which the member's own server vouches for. A tape in a link cannot say that.

**Signing in again.** A sign-in from 22 December 2026 or later asked for all of the group's spaces at once, and covers the new collection. A sign-in from before that day named each collection, so it does not cover tapes ([Growing the list](atproto.md#growing-the-list)). The site marks such a sign-in: the account menu says so, with Sign in again, and so does the card Save brings up ([The group's shelf](#the-groups-shelf), "When the sign-in falls short").

## Sharing a tape

Share, on the bar, opens a short sheet of three ways (`src/lib/create/Share.svelte`). Until 24 December 2026 it was called Send and drawn as a paper dart, and the first person to use it could not tell what it did.

**Copy link.** For a tape that is on the shelf as it is on the board, the link is its address on the shelf, which opens it for a member under its maker's name. For any other tape the whole tape is written into the link's address (`src/lib/create/link.ts`): as lean JSON with short names and whole numbers, squeezed with the browser's own deflate, and written in letters that are safe in an address. The link is `/create/music?tape=` and that text. In the trials on 24 December 2026 a two-bar tape with a part on each of seven modules came to between about 850 and 970 characters as a whole link, so it fits in one line of a room's chat, which holds 2,000. In the chat the link reads as a spot named "A tape", under Music's name and in its ink (`src/lib/talk/spots.ts`).

A link that holds the tape carries the notes and the settings and no name of who made it. Anyone can write a link by hand, so a link cannot say whose a tape is, and the board does not pretend it can. It is the way to hand a tape to someone outside the group, or one that is not saved. A voice's take is far too big for an address, so a link leaves voice modules behind, and the sheet says so when the tape has one.

**Play it around the site.** The tape is drawn into sound in the browser, going round four times, and handed to the one player the site has (`src/lib/listening/player.svelte.ts`). It goes on playing from room to room and in the Listening room, named by the tape's name and "A tape from Create", and its cover is a link back to the board. The sound is kept for as long as the tab is open. Nothing is put up on plyr.fm or anywhere else, and nobody else hears it.

**Download the sound.** The same four rounds, saved as a WAV file.

One thing plays at a time: starting the tape pauses the player, and starting the player stops the tape. Leaving Music stops the tape too.

## A tape that arrives in a link

Opening `/create/music?tape=…` puts the tape on the board as a visitor, as a tape from the shelf is: a card over the deck says it came in a link, with Put it away. Saving it puts it on the shelf as the member's own, and changing anything makes it theirs in the browser. The address goes back to `/create/music` once the tape is on the board, so that a reload does not open the link again over whatever was made since.

The tape in a link is somebody else's writing and is treated that way. The text is refused if it is longer than 16,000 characters or opens out to more than 160,000 bytes, and what it opens out to goes through `tapeFrom`, the same as what the browser kept. Its tracks get new ids. A tape is numbers and short names: there is no markup in it and nothing in it is run.

Make a copy, in a tape's "…" in the Tapes sheet, makes a remix: a copy named "Remix of …" that can be changed without changing the one it came from. A copy of a tape that is on the shelf remembers that tape as what it was made from.

## The sound

Every sound is made in the browser with the Web Audio API (`src/lib/create/sounds.ts`). Nothing is downloaded: the drums, the synth, the strings and the site's own noises are all built from oscillators, noise and filters. Each track has its own strip (level, pan, sends), and the board has one reverb, one echo three steps long, and a compressor at the end.

The tape is kept in time by the sound's own clock, not by the page's timers. Every 25 milliseconds the board sends the sound whatever is due in the next 120 (`src/lib/create/clock.ts`), which is how a browser plays in time while its page is busy. Changing the tempo while the tape plays carries on from where it is.

A sound file is drawn with the same engine running ahead of time (`src/lib/create/render.ts`), so what the player plays is what the board played.

## On a phone

At 760px and under, the transport is on the dock, the deck's drawer starts folded, a module's heading goes onto two lines with its strip under its name, grids show half a bar at a time, the keys are as many as fit a finger, caps are at least 40px tall, and the Tapes sheet has two cassettes across. Keys, strings and the theremin's pad are played by touch without moving the page.

## Less motion

For someone who asks for less motion the reels stand still, the meters stay unlit, a plucked string is lit for a moment and does not shake, the dice do not tumble, a saved cassette does not fly to the shelf and nothing eases. The step that is sounding is still lit, the counter still counts, and the line on each strip moves a step at a time.

## The files

All in `src/lib/create/`:

| File                                                     | What it is                                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `tape.ts`                                                | The tape: its shape, its limits, the scales, kits and sounds, and reading one safely                             |
| `patterns.ts`                                            | The parts the dice write                                                                                         |
| `clock.ts`                                               | Where the tape is, and what is due                                                                               |
| `link.ts`                                                | A tape into a link and out of one                                                                                |
| `shelf.ts`, `takes.ts`                                   | What the browser keeps                                                                                           |
| `record.ts`                                              | A tape as the record on the group's shelf, and a record back into a tape                                         |
| `group.ts`, `group.svelte.ts`                            | The shelf's rules, and saving: where a tape stands with the shelf, a member's own tapes, the card and the flight |
| `wav.ts`, `render.ts`                                    | A tape as a sound file                                                                                           |
| `sounds.ts`                                              | The engine                                                                                                       |
| `studio.svelte.ts`                                       | The board's state: the open tape and everything that changes it, playing or recording                            |
| `Studio.svelte`                                          | The board, the keyboard, a tape or a shelf tape in the address                                                   |
| `Deck.svelte`, `Module.svelte`, `AddRow.svelte`          | The deck and its bar, a module, the row that adds one                                                            |
| `Steps`, `Synth`, `Strings`, `Theremin`, `Pads`, `Voice` | The instruments                                                                                                  |
| `Keys`, `Notes`, `Grid`, `Pager`, `Sound`, `Channel`     | Their parts: a row of keys, a grid of steps and its pages, a sound's knobs, the mix                              |
| `Knob`, `Meter`, `Lane`, `Section`, `Glyph`              | A knob, a meter, a track's strip, a part that folds, the small drawings                                          |
| `Shelf.svelte`, `TapeMenu.svelte`, `Share.svelte`        | The two sheets: a member's own tapes, with the "…" beside each, and sharing                                      |
| `SaveCard.svelte`, `Flight.svelte`                       | The card Save brings up, and the cassette's flight to the shelf                                                  |
| `GroupShelf.svelte`, `Cassette.svelte`                   | The group's shelf under the rack, and a tape on it                                                               |
| `board.css`                                              | The look the parts share                                                                                         |

`CreateFront.svelte`, in the same folder, is Create's front page. The pages are `src/routes/create/+page.svelte` (the front), `src/routes/create/music/+page.svelte` and `src/routes/create/whiteboard/+page.svelte`. The record's lexicon is `lexicons/net/simcluster/tape.json`, and it is read and written in `src/lib/atproto/records.ts`. The share cards' drawings are in `src/lib/og/scenes.ts`: `create` is the two doors, and `music` is the board.

## Not yet

- **Opening Music to members.** It is for the group's admins while it is tried. Taking `music` out of `UNDER_CONSTRUCTION` opens it.
- **News of a tape.** A new tape on the shelf does not count on Create's tile, in the summary of what happened while someone was away, or towards a notification, and nobody is told when something is made from their tape. While only admins can go into Music, a count would point most members at a page that is shut to them. The room's news is what is new on the Whiteboard, as it was.
- **A tape kept to oneself.** Every saved tape is on the shelf, for the whole group. A tape that is not saved stays in the browser it was made in, and a link hands one to someone without saving it.
- **A voice on the shelf.** A take is sound, not numbers, and stays in the browser it was recorded in. Sharing one would mean putting the sound up on the member's server as a blob, which the site has no permission for in this space and which was not looked into.
- **Playing together.** Two members on one tape at the same moment needs something that passes changes between browsers as they happen. The site has no server, and records in a space are read on a visit, not pushed. The nearer thing is taking turns, which the shelf already allows in a plain way: one member saves a tape, another makes something from it and saves that, and each says what it came from. One tape that several members can change in place is not built: a member can write only to their own account, so it would have to be a tape whose parts are separate records by different people, put together when read. Playing in time with each other over a network is further off than that, and was not looked into.
- **Putting a tape up on plyr.fm**, so that it shows in the Listening room for everyone. It would need a permission to write there, and was not looked into.
- **Longer tapes, and more than one part.** A tape is one loop of at most four bars.
- **Sounds from a file.** Every sound is made by the engine.

## What was tried

All of it on 24 December 2026 in headless Chromium on Linux, signed out, with a member and the rooms space stood in for from the browser. The gate was made to answer as it would for an admin of the group, or for a member who is not one. The rooms space was a list kept in the page, written and read with the site's own code for making and reading records, so the checks on a tape record ran as they would on a real one, and nothing reached a real account. Nothing here can be seen without an account in the group, and none was used.

**The room**, in a window 1440 wide and at a phone's width:

- Home, with fourteen tiles, and Create's tile where the Whiteboard's was, holding a door to the Whiteboard and one to Music;
- Create's front as an admin and as a member, with Music's door marked "Under construction" for both, and the count of tapes on the shelf shown to the admin only;
- Music's page shut to the member ("Still being built") and open to the admin;
- the Whiteboard at `/create/whiteboard`, with its tools and an empty board, and "Create" as the way up from it;
- `/whiteboard` going on to `/create/whiteboard`, with what followed the address kept;
- the chat over the front, over the Whiteboard and over Music: the same card each time, headed "Create chat", with two lines stood in as said in the Whiteboard's chat the day before. The card is drawn only for someone signed in, so the site's own component was put on the page by hand to see it;
- the same channel in the Chat room, listed as Create, with the same two lines;
- the list of places and the overview, with the Whiteboard and Music under Create;
- `G` then `W` to the Whiteboard, `G` then `B` to Create, and `U` from Create to Home.

**The group's shelf**, in a window 1280 wide and at a phone's width (390), in light and in dark, with five tapes by four made-up members stood in. Some of this was tried in the shelf's first arrangement, where a tape went up from a row in the Tapes sheet. What is listed here is what still holds, and what was tried again after saving became one step is under the next heading:

- the shelf in order, with each cassette's name, strips, length, tempo and key, who saved it, and the lines for what a tape was made from;
- the reels of the cassette on the board turning while the tape played, and no other's;
- someone else's tape opened as a visitor, with the page moving up to the deck;
- the name in "Made from …" opening that tape;
- the "…" beside a tape, with Copy link and Report on someone else's and Copy link and Delete on the member's own, and a tape deleted from there;
- an address with a tape's id opening it, and one for a tape that is gone saying so;
- less motion asked for: reels still while the tape played.

**Saving, Your tapes and Share**, later the same day and the same way, in a window 1280 wide and at a phone's width (390, by touch), in light and in dark:

- Save on the bar and on a phone's dock bringing up the card for a first save; the name changed there; Save, and Enter in the name box, writing the tape as a record; Not now and Escape writing nothing;
- the cap reading Saved and the display saying so, the cap reading Save again after a change, and Save and Ctrl+S then changing the same record, with a later `updatedAt` and no card;
- the cassette flying from the card: onto its place with the shelf in view, ending within a pixel or two of the cassette that takes over from it, and off the foot of the window with the shelf out of view; the ring gone a little after;
- less motion asked for: nothing flying and nothing bouncing, with the tape on the shelf at once;
- the Tapes sheet with Saved, Changed and Not saved under its cassettes, the line about this browser there only with an unsaved tape in the sheet, and two cassettes across on a phone with nothing wider than the screen;
- a member's own tape with no copy in the browser: in the sheet, opened as theirs with no card over the deck, changed, and put back as it was saved from its "…";
- the "…" under a cassette: Make a copy opening a "Remix of …" that reads Not saved; Copy link copying the shelf's address; Delete asking, then taking a saved tape off the shelf and out of the sheet, with different words for a tape never saved;
- Save on a tape with no module, and on someone else's unchanged tape, each bringing up the reason with OK and writing nothing;
- someone else's tape changed and saved, with the card saying what it was made from, the record naming it, and their cassette saying two tapes were made from it;
- a tape opened from a link in a second browser, visited, and saved as it came;
- Share: a link holding the whole tape copied for an unsaved one, the shelf's address copied for a saved one, and a saved tape handed to the site's player;
- a sign-in marked as falling short (`account.stale` set by hand): Save bringing up Sign in again, the button asking the account to, and nothing written;
- a server refusing a tape for want of permission, stood in for by the page: the tape on the shelf and off it a moment later, the card saying the server would not keep it with Sign in again, the cap back to Save, and the line under the room's name with Sign in again beside OK.

**Music's board**, the same day and the same way, before the shelf was added:

- every kind of module added, unfolded, given a part by the dice and folded again;
- the tape played, with the step lit, the reels turning, the line moving on each strip and the meters showing sound in the engine;
- squares pressed and dragged across with a mouse, and tapped by touch; undo with Ctrl+Z;
- Space, R and the figures, with a cap that had been clicked still holding the focus;
- recording by keyboard after the count, with the notes written and kept;
- keys held and slid along with a mouse; a knob dragged, turned with the arrow keys and pressed twice;
- pads, a sweep across the strings (six notes for six strings) and a slide on the theremin by touch, while recording;
- a take from Chromium's stand-in microphone, kept and drawn;
- a link made, opened in a second browser as a visiting tape, and the address going back to `/create/music`;
- the tape handed to the site's player, and a new tape started from the Tapes sheet;
- less motion asked for: reels still, meters unlit, the tape moving a step at a time;
- the bar staying in view while the rack scrolled.

No errors were logged in any of these.

Not tried:

- **The new saving with a real account.** One tape is on the shelf: on 24 December 2026 the member who had been refused that morning ([The group's shelf](#the-groups-shelf), "When the sign-in falls short") put "First tape" up from a phone, in the arrangement before this one, and the record is in the group's rooms space, with four modules and 77 notes. So a member's server and the group's host do take a tape. Nothing since has been tried with a real account: the card, the flight, saving a change in place, deleting, and a member's own tape opening as theirs in a browser that has no copy of it have been seen against stand-ins only. Whether a full tape is taken, eight tracks of 400 notes each, which is larger than most records the rooms write, is not known. A refusal is run against a stand-in server in `src/lib/atproto/rooms.test.ts`, and in a browser with the refusal stood in for.
- **Signing in again** from the card: the button was pressed with the account stood in for. The member who was refused did sign in again and then put a tape up, from the button the Tapes sheet had that day, but coming back to the board from the card with the tape still on it has not been seen.
- **The Whiteboard with its drawings, its notes and its real chat** at the new address, and Create's tile counting people and what is new. Those go by the room's id, which did not change, and the tests cover the lists they are read from, but nobody has looked.
- **Reporting a tape, and the group hiding one**, with a real report. The tests cover a hidden tape being left out.
- **A notification about the Whiteboard**, pressed on a phone, to see it land on the board.
- **How Music sounds to a person.** The browser had no speakers, and the trial could only measure that sound was passing through the engine.
- A real phone, Safari or Firefox (the engine uses nothing Chromium-only that is known of, but Safari's audio has its own rules about starting on a press), a real microphone and how late one hears, a screen reader, the other seven palettes and high contrast, and a link to a tape said in a real chat.

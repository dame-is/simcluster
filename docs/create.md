# Create

Create is the room for things to make with. It was added on 24 December 2026 and holds two:

| Inside     | What it is                                                       | Address              | Who goes in                           |
| ---------- | ---------------------------------------------------------------- | -------------------- | ------------------------------------- |
| Music      | A board for making music: a tape deck over a rack of instruments | `/create/music`      | The group's admins, while it is tried |
| Whiteboard | One big board to draw on and stick notes to                      | `/create/whiteboard` | Members                               |

The Whiteboard was a room on Home until that day. Music is new. Most of this page is about Music; [The Whiteboard](#the-whiteboard) says what moving it changed and what it did not.

## The room

Home has one Create tile, where the Whiteboard's tile was, with a door to Music and a door to the Whiteboard, the way Landmarks has a door to each landmark. The list of places and the overview put both under Create. `/create` is a front page with the two doors (`src/lib/create/CreateFront.svelte`): each says what is behind it, the Whiteboard's with how much is on the board once the rooms have been read, and Music's with how many tapes this browser keeps.

The two are inside Create in different ways, and `src/lib/rooms.ts` says so:

- **Music is a page of Create** (`SUBROOMS`), as the landmarks are pages of Landmarks. Someone in it is in Create, and it talks in Create's chat.
- **The Whiteboard is a room of its own that stands inside Create** (`INNER_ROOMS`, with Create as its `parent`). It has its own chat and its own count of who is in it, its own news and its own stop on the tour, as it had on the floor. What it does not have is a tile: on Home, the people on the Whiteboard and what is new there show on Create's tile.

`doorsOf` gives a room's doors, whichever kind each is, and Home, the lists and the share cards draw from that.

Create is open to members. Music is listed in `UNDER_CONSTRUCTION` by itself, so only the group's admins can go into it, to try it, and other members see "Under construction" on its door and on its page ([Rooms under construction](atproto.md#rooms-under-construction)). Taking `music` out of that list opens it. Listing Create instead would have shut the Whiteboard's door with it, which is why a page of a room can be listed alone.

`G` then `B` goes to Create (every letter of its name was taken; B is for the two boards in it), and `G` then `W` still goes to the Whiteboard. Music has no keys until someone gives it some.

## The Whiteboard

It moved; nothing in it did. The board, its drawings and notes, and how they are kept are as [the atproto notes](atproto.md#the-whiteboard) describe, and the code is still in `src/lib/board/`.

What stayed the same, because it is written in members' records and settings: the room's id, `whiteboard`; its chat, which is still the channel `whiteboard` with every line that was in it; the place `whiteboard` in a presence record; a member's choice about its news, and about notifications of it; the tour's stop and its thing to try; `G` then `W`; reports about what is on it. No record was written, changed or moved, and nobody is asked to sign in again.

What changed:

- **Its address** is `/create/whiteboard`. `/whiteboard` goes on to it (`src/routes/whiteboard/+page.ts`), and a link to the old address said in a chat reads as the Whiteboard and opens at the new one.
- **Its place on Home.** It has no tile. Create's tile stands where it stood, with the Whiteboard as a door in it.
- **The way up** from it is to Create, then to Home.
- **The tour** goes into Create and then the Whiteboard, where it went to the Whiteboard alone.
- **The summary of what happened while someone was away** draws the Whiteboard where Create's tile is, which is where it always was on that small floor, since the Whiteboard is what the summary counts there.

A notification that something is new on the Whiteboard still opens `/whiteboard`, which goes on. The consumer writes a room's address from its id and was left alone; only its test changed, to say that the address is the room's own or the one it had. A change under `consumer/` deploys the consumer when it is merged, so this one will, with the same code.

## Music, in short

- A **tape** is a loop of one, two or four bars. It has a tempo, a key and a scale, and up to eight tracks.
- Each track is played by a **module** in the rack: a drum machine, a synth, a bass, strings, a theremin, pads or a voice.
- A module folds down to a strip that still shows what is on it, so the board can be a list of eight strips or one instrument at a time.
- Tapes are kept in the browser they were made in. Nothing is written to the rooms space or to anyone's account.
- A tape is sent as a link that holds the whole of it. Whoever opens the link gets a copy on their own board, to play, change and send on.
- A tape can be handed to the site's little player, which goes on playing it from room to room, or saved as a sound file.

Playing together at the same moment and a shelf the whole group shares are not built. [Not yet](#not-yet) says what each would take.

From here on, "the board" is Music's.

## The board

The board is drawn flat in the palette's inks, like the rest of the site, and made to feel like something with keys on it. A cap stands up from its plate on a hard edge and goes down under a finger. A knob turns from seven o'clock round to five, with an arc behind it filled as far as it is set. A light is a disc that fills with ink. `src/lib/create/board.css` holds what the parts share, and names no colour of its own.

**The deck** is at the head. Two reels turn while the tape plays, and the tape winds from one to the other as the loop goes by. Between them a display has the tape's name, which is a box to type in, and a line that says the board's last word, the count before recording, or the tape in short ("0:05 loop, 96 bpm, C soft, 2 tracks"). A counter says the bar and the beat. Under the display a drawer holds the tape's settings: its key and scale, its length, where notes played by hand land (on the step, the half step, or a quarter step), and its swing. The drawer is out in a wide window and folded on a phone.

**The bar** under the deck has the transport: Play, Record, the click and Undo, then the tempo, a meter for the whole board, and the ways to the shelf (Tapes) and to sending (Send). In a wide window it stays under Music's name while the rack scrolls, so the tape can be started and stopped from any module. On a phone the transport is on the dock at the foot of the screen (`src/lib/ui/DockTools.svelte`), under the thumb whichever module is open.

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

| Key          | What it does                       |
| ------------ | ---------------------------------- |
| Space        | Plays the tape, or stops it        |
| R            | Records, or stops recording        |
| 1 to 0       | Play the module whose light is on  |
| ⌘Z or Ctrl+Z | Undoes the last change to the tape |

The figures play whatever the open module has: the six drums, the first ten pads, the first ten keys in view (held for as long as the key is), the six strings, or ten places across the theremin's pad. The page keeps these keys for itself while it is open (`PAGE_KEYS` in `src/lib/keys/actions.ts`). R and the figures are single keys, so they are off where single keys are turned off in Settings; Space and ⌘Z are not.

Space is the tape's unless someone is getting about the board with Tab, where it presses whatever has the focus, as it does anywhere. The board keeps its own note of that (Tab turns it on, a press with a mouse or a finger turns it off), since a browser's own sign of it turns on at any key, a figure played included.

Everything on the board can be reached and worked with the keyboard. A knob is a slider: the arrow keys turn it, Page Up and Page Down turn it further, Home and End go to its ends. A key, a string and a pad are buttons. The theremin's pad is a slider whose arrow keys move the mark and whose Space sounds it.

## The tape

`src/lib/create/tape.ts` is the tape as plain data, with a test beside it. A tape has an id, a name, a tempo (60 to 180), a swing, a key, a scale, a length in bars, and its tracks. A track has a kind, a name, an ink, its place in the mix (level, pan, and how much goes to the reverb and the echo), and its part: notes (where, which, how long, how loud), or sweeps for a theremin, or the id and outline of a take for a voice. A synth's track carries its sound as a wave and ten numbers.

The limits are in `LIMITS` there: eight tracks, 400 notes on a track, twelve sweeps of 64 points each, names of 60 characters. Times are kept to a quarter of a step.

`tapeFrom` reads a tape from anything (what the browser kept, what a link held) and answers a whole, valid tape or nothing. It checks every field, holds every number inside its limits, drops what it does not know, and reads a date later than now as now.

## Where tapes are kept

In the browser, and nowhere else. The shelf is in the browser's local storage under `simcluster-create-v1` (`src/lib/create/shelf.ts`): up to forty tapes, the one changed last first, with which one was open, whether the click is on and where played notes land. It is written a moment after each change. A voice's take is kept in the browser's database (`simcluster-create`, in `src/lib/create/takes.ts`) and is at most twenty seconds long. A take no tape on the shelf uses any more is dropped.

So another browser, or one whose data was cleared, starts with an empty shelf, and the Tapes sheet says so. Create is listed with `keeps: false` in `rooms.ts`: its front and Music have no records in the rooms space, and they open for a member without waiting for that space to be read.

## Sending a tape

Send, on the bar, opens a sheet with three ways.

**As a link.** The whole tape is written into the link's address (`src/lib/create/link.ts`): as lean JSON with short names and whole numbers, squeezed with the browser's own deflate, and written in letters that are safe in an address. The link is `/create/music?tape=` and that text. In the trials on 24 December 2026 a two-bar tape with a part on each of seven modules came to between about 850 and 970 characters as a whole link, so it fits in one line of a room's chat, which holds 2,000. In the chat the link reads as a spot named "A tape", under Music's name and in its ink (`src/lib/talk/spots.ts`).

A link carries the notes and the settings and no name of who made it. Anyone can write a link by hand, so a link cannot say whose a tape is, and the board does not pretend it can. A voice's take is far too big for an address, so a link leaves voice modules behind, and the sheet says so when the tape has one.

**To the site's player.** The tape is drawn into sound in the browser, going round four times, and handed to the one player the site has (`src/lib/listening/player.svelte.ts`). It goes on playing from room to room and in the Listening room, named by the tape's name and "A tape from Create", and its cover is a link back to the board. The sound is kept for as long as the tab is open. Nothing is put up on plyr.fm or anywhere else, and nobody else hears it.

**As a sound file.** The same four rounds, saved as a WAV file.

One thing plays at a time: starting the tape pauses the player, and starting the player stops the tape. Leaving Music stops the tape too.

## A tape that arrives in a link

Opening `/create/music?tape=…` puts the tape on the board as a visitor: a card over the deck says it came in a link and is not on the shelf yet, with Keep it and Put it away. Changing anything keeps it too. The address goes back to `/create` once the tape is on the board, so that a reload does not open the link again over whatever was made since.

The tape in a link is somebody else's writing and is treated that way. The text is refused if it is longer than 16,000 characters or opens out to more than 160,000 bytes, and what it opens out to goes through `tapeFrom`, the same as what the browser kept. Its tracks get new ids. A tape is numbers and short names: there is no markup in it and nothing in it is run.

Copy the open one, in the Tapes sheet, makes a remix: a copy named "Remix of …" that can be changed without changing the one it came from.

## The sound

Every sound is made in the browser with the Web Audio API (`src/lib/create/sounds.ts`). Nothing is downloaded: the drums, the synth, the strings and the site's own noises are all built from oscillators, noise and filters. Each track has its own strip (level, pan, sends), and the board has one reverb, one echo three steps long, and a compressor at the end.

The tape is kept in time by the sound's own clock, not by the page's timers. Every 25 milliseconds the board sends the sound whatever is due in the next 120 (`src/lib/create/clock.ts`), which is how a browser plays in time while its page is busy. Changing the tempo while the tape plays carries on from where it is.

A sound file is drawn with the same engine running ahead of time (`src/lib/create/render.ts`), so what the player plays is what the board played.

## On a phone

At 760px and under, the transport is on the dock, the deck's drawer starts folded, a module's heading goes onto two lines with its strip under its name, grids show half a bar at a time, the keys are as many as fit a finger, and caps are at least 40px tall. Keys, strings and the theremin's pad are played by touch without moving the page.

## Less motion

For someone who asks for less motion the reels stand still, the meters stay unlit, a plucked string is lit for a moment and does not shake, the dice do not tumble and nothing eases. The step that is sounding is still lit, the counter still counts, and the line on each strip moves a step at a time.

## The files

All in `src/lib/create/`:

| File                                                     | What it is                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `tape.ts`                                                | The tape: its shape, its limits, the scales, kits and sounds, and reading one safely  |
| `patterns.ts`                                            | The parts the dice write                                                              |
| `clock.ts`                                               | Where the tape is, and what is due                                                    |
| `link.ts`                                                | A tape into a link and out of one                                                     |
| `shelf.ts`, `takes.ts`                                   | What the browser keeps                                                                |
| `wav.ts`, `render.ts`                                    | A tape as a sound file                                                                |
| `sounds.ts`                                              | The engine                                                                            |
| `studio.svelte.ts`                                       | The board's state: the open tape and everything that changes it, playing or recording |
| `Studio.svelte`                                          | The board, the keyboard, a tape in the address                                        |
| `Deck.svelte`, `Module.svelte`, `AddRow.svelte`          | The deck and its bar, a module, the row that adds one                                 |
| `Steps`, `Synth`, `Strings`, `Theremin`, `Pads`, `Voice` | The instruments                                                                       |
| `Keys`, `Notes`, `Grid`, `Pager`, `Sound`, `Channel`     | Their parts: a row of keys, a grid of steps and its pages, a sound's knobs, the mix   |
| `Knob`, `Meter`, `Lane`, `Section`, `Glyph`              | A knob, a meter, a track's strip, a part that folds, the small drawings               |
| `Shelf.svelte`, `Send.svelte`                            | The two sheets                                                                        |
| `board.css`                                              | The look the parts share                                                              |

`CreateFront.svelte`, in the same folder, is Create's front page. The pages are `src/routes/create/+page.svelte` (the front), `src/routes/create/music/+page.svelte` and `src/routes/create/whiteboard/+page.svelte`. The share cards' drawings are in `src/lib/og/scenes.ts`: `create` is the two doors, and `music` is the board.

## Not yet

- **A shelf the group shares.** Today a tape reaches other members as a link said in a chat. A shelf in Music that lists members' tapes, with who made each and what it was remixed from, needs a tape to be a record in the rooms space: a new collection (`net.simcluster.tape`, say), listed in the space type and in `COLLECTIONS`. A record is a commitment that a link is not. What is written stays written, so its shape has to be right the first time, and members whose sign-in is from before 22 December 2026 would be asked to sign in again. A record would also carry who made it, which a link cannot. This is a decision for whoever runs the site, and nothing here was added to the lexicons.
- **Playing together.** Two members on one tape at the same moment needs something that passes changes between browsers as they happen. The site has no server, and records in a space are read on a visit, not pushed. The nearer thing is taking turns: with tapes as records, a tape could be open to the members its maker names, each adding to it in turn, with the newest read when the room is opened. Playing in time with each other over a network is further off than that, and was not looked into.
- **Putting a tape up on plyr.fm**, so that it shows in the Listening room for everyone. It would need a permission to write there, and was not looked into.
- **Longer tapes, and more than one part.** A tape is one loop of at most four bars.
- **Sounds from a file.** Every sound is made by the engine.

## What was tried

All of it on 24 December 2026 in headless Chromium on Linux, signed out, with a member stood in for from the browser: the gate was made to answer as it would for an admin of the group, or for a member who is not one. Nothing here can be seen without an account in the group, and none was used.

**The room, and the Whiteboard inside it**, in a window 1440 wide and at a phone's width:

- Home, with fourteen tiles, no Whiteboard tile, and Create's tile where it was, holding a door to Music and one to the Whiteboard;
- Create's front as an admin and as a member, with Music's door marked "Under construction" for both and saying which they are;
- Music's page shut to the member ("Still being built") and open to the admin, with a line saying only admins can come in;
- the Whiteboard at `/create/whiteboard`, with its tools and an empty board, and "Create" as the way up from it;
- `/whiteboard` going on to `/create/whiteboard`;
- the list of places and the overview, with Music and the Whiteboard under Create, and the Whiteboard marked as where the tab was;
- `G` then `W` to the Whiteboard, `G` then `B` to Create, and `U` from Create to Home.

**Music's board**, in a window 1280 wide and at a phone's width (390), in light and in dark, in the palette a first visit gets:

- every kind of module added, unfolded, given a part by the dice and folded again;
- the tape played, with the step lit, the reels turning, the line moving on each strip and the meters showing sound in the engine;
- squares pressed and dragged across with a mouse, and tapped by touch; undo with Ctrl+Z;
- Space, R and the figures, with a cap that had been clicked still holding the focus;
- recording by keyboard after the count, with the notes written and kept;
- keys held and slid along with a mouse; a knob dragged, turned with the arrow keys and pressed twice;
- pads, a sweep across the strings (six notes for six strings) and a slide on the theremin by touch, while recording;
- a take from Chromium's stand-in microphone, kept and drawn;
- a link made, opened in a second browser as a visiting tape, and the address going back to `/create/music`;
- the tape handed to the site's player, and a new tape started from the shelf;
- less motion asked for: reels still, meters unlit, the tape moving a step at a time;
- the bar staying in view while the rack scrolled.

No errors were logged in any of these.

Not tried:

- **Anything with a real account.** So the Whiteboard was not seen at its new address with its drawings, its notes, who is on it or its chat, and the tile on Home was not seen counting people on the Whiteboard or what is new there. Those go by the room's id, which did not change, and the tests cover the lists they are read from, but nobody has looked.
- **A notification about the Whiteboard**, pressed on a phone, to see it land on the new page.
- **How Music sounds to a person.** The browser had no speakers, and the trial could only measure that sound was passing through the engine.
- A real phone, Safari or Firefox (the engine uses nothing Chromium-only that is known of, but Safari's audio has its own rules about starting on a press), a real microphone and how late one hears, a screen reader, the other seven palettes and high contrast, and a tape link said in a real chat.

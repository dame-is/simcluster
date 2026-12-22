# The Tangled room

Tangled, on Home, is the room for the site's own code. It reads the repository from [Tangled](https://tangled.org/simcluster.net/simcluster), where the group keeps a copy of it, and shows its folders and files, the changes on main, and the issues. Anyone signed in with an atproto account can report a problem or suggest something from it, and the issue goes on the repository on Tangled. The room is open to anyone, signed in or not. The code is in `src/lib/forge/`, and the page is `src/routes/tangled/+page.svelte`.

The room was called the Forge, at `/forge`, until 22 December 2026. Its id is still `forge`, in the code and in what members have written: the lines in its chat channel, who is in it, and how far along the tour they are. A link to `/forge` goes to the same folder, file, line, issue or form at `/tangled` (`src/routes/forge/+page.ts`), and one written in the chat goes there directly (`src/lib/talk/spots.ts`).

In the room, "Tangled" is the service, and a link that leaves for its site says tangled.org.

## Where the repository is

Tangled gives each repository an atproto account of its own, with its own DID, kept on a knot: a server that holds the git repository and the records about it. The site's repository is `did:plc:6gj2qshlv56npwpdjeeg5d7k`, on `knot1.tangled.sh`, owned by the group's account (`did:plc:abqp36iodrdpajuied3h3spq`, simcluster.net).

The room finds it from `TANGLED_URL` in `src/lib/site.ts`: the last part of that address is the repository's name, and the owner is the group's DID (`GROUP` in `src/lib/atproto/config.ts`). It asks Tangled's index for the repository by those two (`org.tangled.repo.getRepoByName` at `api.tangled.org`), which answers with the DID, the knot and the default branch. Setting `TANGLED_URL` to `null` leaves the room with nothing to read, and it says so.

## What it reads

Everything is read in the browser, with no sign-in. Both hosts answer any site (`Access-Control-Allow-Origin: *`).

| What                                         | Where           | Method                                                 |
| -------------------------------------------- | --------------- | ------------------------------------------------------ |
| A folder, with the last change to each entry | the knot        | `org.tangled.git.getTree`                              |
| A file's size and last change                | the knot        | `org.tangled.git.getEntry`                             |
| A file's bytes                               | the knot        | `org.tangled.git.getBlob`                              |
| Changes, newest first, a page at a time      | the knot        | `org.tangled.git.listCommits` (the cursor is a hash)   |
| How many changes main has                    | the knot        | `org.tangled.git.getBranch`                            |
| Languages                                    | the knot        | `org.tangled.git.listLanguages`                        |
| Issues, open or closed, and how many         | Tangled's index | `org.tangled.repo.listIssues`, `countIssues`           |
| One issue and its comments                   | Tangled's index | `org.tangled.track.getTicketView`, `feed.listComments` |
| Stars                                        | Tangled's index | `org.tangled.feed.countStars`                          |

`src/lib/forge/tangled.ts` makes these calls, and `forge.svelte.ts` keeps what came back for the rest of the page load, so going back to a folder shows it at once. Each read gives up after 20 seconds (`WAIT` in `tangled.ts`). A knot that is down can hold a request open for a minute or more, and without the limit the room would wait that long with no way to try again. Anything that fails has a "Try again" button.

The index lists a pull request as a ticket with a target branch. The room leaves those out of the issues; pull requests go to GitHub (below).

## The pages

The address says what is open, so any of it can be linked to (`src/lib/forge/where.ts`):

| Address                           | What it shows                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/tangled`                        | The top folder, the ways to help, and beside them the open issues, the latest changes and the repository's figures |
| `/tangled?tree=src/lib`           | A folder                                                                                                           |
| `/tangled?blob=src/lib/rooms.ts`  | A file, with numbered lines; a link to a line (`#L12`) opens there                                                 |
| `/tangled?commits`                | Every change on main                                                                                               |
| `/tangled?issues`                 | The open issues (`&state=closed` for the closed ones)                                                              |
| `/tangled?issue=<key>`            | One issue and its comments, by its record key on Tangled                                                           |
| `/tangled?new=problem` or `=idea` | The form, with `&about=<path>` for a file or `&from=<page>` for a page                                             |

On a phone, two tabs at the head of the room, Code and Changes, go between the top folder and the list of every change (`src/lib/forge/Tabs.svelte`). What stands beside the page in a wide window comes after it on a phone, so the link to every change used to be near the foot of the front, about 3,700 pixels down at a width of 390. The tabs are links to the first and fourth addresses above, so going back works between them. Code stays lit in a folder or a file, and pressing it there goes to the top folder. The issues and the form are under neither tab and don't show them; the dock has buttons for those, and one back to the code. A phone's list of every change leaves out the panel of the latest few under it.

Paths in the address can't climb out of the repository (`..` and `.` are dropped), and `from` takes only a path on this site. Each folder links to the same place on tangled.org and GitHub, and each file to those and its raw bytes. The front's two links are at the head of the files, and again in the panel about the repository.

A file shows as text when its bytes are UTF-8 with no NUL in them, up to 400 KB and 5,000 lines; past that, or for anything else, the room says so and links to it. Pictures (PNG, JPEG, GIF, WebP, AVIF, ICO, BMP) are shown as pictures. SVG shows as its text.

An issue's words are shown as plain text with their links, not as rendered markdown, the way the chat shows what people write. Answering an issue is done on Tangled: the room has no comment box.

## Filing an issue

The form has two kinds, a problem and an idea or a request. They differ only in what the boxes suggest; Tangled gets a title and the words under it, with no label. A form opened from a file starts with a markdown link to that file on Tangled, and one opened from another page of the site starts with that page's address.

Tangled keeps a repository's issues in the repository's own account, not in the account of whoever wrote them. So the site doesn't write the issue to the person's server. It does what Tangled's own site does (`web/src/lib/api/cob.ts` in Tangled's code):

1. It asks the person's server for a token that says, for a minute, that a request comes from them: `com.atproto.server.getServiceAuth`, with `aud` the repository's DID and `lxm` `com.atproto.repo.createRecord`.
2. It sends the issue to the knot with that token: `com.atproto.repo.createRecord` on `knot1.tangled.sh`, for the repository's DID, collection `org.tangled.track.ticket`. The record has the title (`org.tangled.markup.markdown#inline`, up to 256 characters), the words under it (`org.tangled.markup.markdown`, left out when there are none, since the knot refuses an empty one), `state: open` and when. The knot checks that the repository takes issues from them (its `contributionPolicy` is `anyone`), writes it under a record key of its own, and answers with its address.
3. It writes a small record into the person's own account, `org.tangled.graph.attestation`, naming the issue, as Tangled's site does. If that fails, the issue still stands.

The issue shows at the top of the list at once. Tangled's index takes a moment to hear of it, so the room reads the list again five seconds later.

### The permission

Neither write is covered by the sign-in, so the site asks for `FILE_SCOPES` (`src/lib/atproto/config.ts`) the first time someone files:

- `rpc:com.atproto.repo.createRecord?aud=*`, for the token. It lets the site ask the person's server for a token to create a record at any service, not only the knot. [docs/atproto.md](atproto.md#what-signing-in-asks-for) says why it isn't narrower.
- `repo:org.tangled.graph.attestation?action=create`, for the note in their own account.

The button says "Allow at" and the person's server, and pressing it signs in again asking for both, keeping everything granted before. The title and the words are kept in the tab (`sessionStorage`) while the person is away, and the issue is filed when they come back. A server that refuses the token, or says the permission is missing, sends the form back to asking.

## Ways to help

The front lists them, from the least work to the most: filing an issue here; for members, asking on the Rainshare board, where another member can pick it up with their agent; picking up an open issue or an ask; and changing the code. That last one gives the clone command, `npm install` and `npm run dev`, the checks to run, and the README's small ways in, each with a link to the file it starts in.

Pull requests go to GitHub. The repository on Tangled is a copy of main, pushed there by `.github/workflows/mirror-tangled.yml`, so a change pushed to Tangled directly would stop the copying until someone sorted it out. Issues don't touch git, so filing them on Tangled doesn't get in its way.

## Getting there from anywhere

- Tangled is a room on Home and in the list of places, like the others.
- The site's own links to its code come here, not to GitHub or tangled.org; this room links out to both. Links to a page of the docs, such as "More on the spaces" in the members' rooms, still go to GitHub, which sets the Markdown out as a page.
- The list of places has "Report or suggest", which opens the form saying which page it was opened from, and "The site's code", which opens the room.
- The overview finds "Report a problem or suggest something" for words such as bug, broken, idea, request and feedback, and "The site's code" for words such as source, repo and GitHub. "Forge" still finds both.
- Home's note to a visitor links to the room, and the About page's "This site" paragraph points to it. Someone listed on the site who wants their page taken down is sent to its form.
- For a member, Tangled is one of the rooms on the tour. Going into it ticks it off; the tour doesn't ask them to file anything ([docs/atproto.md](atproto.md#the-tour)).

## What was and wasn't tried

- The index calls (the repository, issues and their count, stars) were tried in a browser against `api.tangled.org` on 21 December 2026. The repository had no issues then, so a list with issues in it, an issue's page and its comments have not been seen with real data.
- The knot calls were tried by hand earlier the same day, and answered. While the room was being checked in a browser, the knot stopped answering from the test machine (the proxy there gave up after a minute with a 504), so the folders, files, changes and languages were checked against a stand-in that answered from a local copy of the repository in the knot's shapes. That also showed the room giving up after 20 seconds and offering to try again.
- Filing has not been tried with a real account. Each step follows Tangled's own web client and its lexicons, but no server has been asked for the permission or the token, and no knot has been sent an issue from here.
- `rpc:…?aud=*` is what Tangled's client asks for. A server that refuses it would leave filing from here unavailable. The form always has links for filing on Tangled or GitHub instead, signed in there.
- The move from `/forge` was tried in Chromium on 22 December 2026 against the built site, signed out, with Tangled stood in for from a local copy of the repository: a folder, a file with a line, the form and the closed issues each opened at `/tangled` with what they named. A link to a line opened the file at that line and marked it, though the file arrives after the page does, from both addresses and with motion on and off; going back to a file returned to where it was left. It hasn't been tried signed in, or on a real phone.
- The phone's two tabs were tried in Chromium on 22 December 2026 against the development build, signed out, with Tangled stood in for from a local copy of the repository: at 390 and 320 pixels wide, in light and in dark, from the front, a folder, a file and the list of changes, and going back between them. They haven't been tried on a real phone or in another browser.

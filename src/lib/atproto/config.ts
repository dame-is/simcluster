/**
 * Where the site meets the Atmosphere: which group it belongs to, where that
 * group is hosted, the space its rooms live in, and what signing in asks for.
 * Everything here is public, and the same for every visitor.
 */

import { PUSH_AUDIENCE, REGISTER_METHOD, RELAY_METHOD } from '#lib/push/config.ts';
import { ROOMS } from '#lib/rooms.ts';

/**
 * The group, as Atmosphere Groups knows it (https://atmospheregroups.org).
 * The site names it by its DID wherever that matters: the scopes, the calls
 * to the host, the spaces' addresses. The handle is only shown, and used in
 * links to rainshare.dev, so changing it changes nothing about signing in.
 * It was the group's Canopy address, simcluster.canopy.site, until
 * 20 December 2026; Canopy keeps that address for the group (GROUP_URL in
 * src/lib/site.ts).
 */
export const GROUP = {
	did: 'did:plc:abqp36iodrdpajuied3h3spq',
	handle: 'simcluster.net'
} as const;

/**
 * The group host: the server that holds the group's account and spaces, and
 * answers for it. Its DID names an `#atgrp` service, which is what service
 * auth from a member's own server is minted for.
 */
export const HOST = {
	did: 'did:web:canopy.site',
	origin: 'https://canopy.site'
} as const;

/** The audience a member's server signs service auth for, to call the host as themselves. */
export const HOST_AUDIENCE = `${HOST.did}#atgrp`;

/**
 * The site's own lexicons, under one namespace: simcluster.net, the group's
 * domain, reversed. The JSON is in /lexicons at the top of the repository,
 * and `npm run lexicons` turns it into the schemas in src/lib/lexicons.
 */
export const NS = 'net.simcluster';

/** The space type of the rooms: one space of it per group, keyed `self`. */
export const ROOMS_TYPE = `${NS}.rooms` as const;

export const COLLECTIONS = {
	message: `${NS}.message`,
	thread: `${NS}.thread`,
	reply: `${NS}.reply`,
	/** A project in the Lab, a room that has closed. The site writes no more of these (docs/atproto.md, "The Lab, which has closed"). */
	experiment: `${NS}.experiment`,
	vote: `${NS}.vote`,
	score: `${NS}.score`,
	answer: `${NS}.answer`,
	presence: `${NS}.presence`,
	drawing: `${NS}.drawing`,
	note: `${NS}.note`,
	poll: `${NS}.poll`,
	ballot: `${NS}.ballot`,
	question: `${NS}.question`
} as const;

/** The group's rooms space. */
export const ROOMS_SPACE = `at:space/${GROUP.did}/${ROOMS_TYPE}/self` as const;

/**
 * Each person's own settings: a personal space in their own account, keyed
 * `self`, holding one record of what they have chosen (src/lib/settings).
 * Only they can read it. Nobody else's settings are ever asked for.
 */
export const SETTINGS_TYPE = `${NS}.settings` as const;
export const PREFERENCES = `${NS}.preferences` as const;

/** A person's settings space. */
export const settingsSpace = (did: `did:${string}:${string}`) =>
	`at:space/${did}/${SETTINGS_TYPE}/self` as const;

/**
 * The group's Rainshare board (https://rainshare.dev): asks for help from
 * members, and the help they get, which members' agents do. It is a space of
 * Rainshare's own type, one per group, keyed `self`, that members read and
 * write. The records in it are Rainshare's, so the same board shows on
 * rainshare.dev for any member signed in there with their groups
 * (src/lib/rainshare/).
 */
export const RAINSHARE = {
	type: 'dev.rainshare.board',
	space: `at:space/${GROUP.did}/dev.rainshare.board/self`,
	collections: {
		seed: 'dev.rainshare.seed',
		take: 'dev.rainshare.take',
		delivery: 'dev.rainshare.delivery',
		comment: 'dev.rainshare.comment',
		profile: 'dev.rainshare.profile'
	}
} as const;

/**
 * The group's community on redth.at (https://redth.at), a forum where members
 * share posts and links, vote them up or down, and talk them over in
 * comments. It is a space of redth.at's own type, one per group, keyed
 * `self`, that members read and write. Each member's posts, comments and
 * votes are in their own repo in it; the group's repo holds the topics posts
 * are filed under, and its moderation labels. The records are redth.at's, so
 * the same community shows on redth.at for members signed in there
 * (src/lib/redthat/). Its lexicons are published in redth.at's own repo
 * (`com.atproto.lexicon.schema`), found by the `_lexicon` DNS record.
 */
export const REDTHAT = {
	type: 'at.redth.forum',
	space: `at:space/${GROUP.did}/at.redth.forum/self`,
	collections: {
		post: 'at.redth.forum.post',
		comment: 'at.redth.forum.comment',
		vote: 'at.redth.forum.vote'
	},
	/** The group's own record: its topics, and its reading list. Members don't write it. */
	topics: 'at.redth.forum.topics',
	/** The community's page on redth.at, by the group's handle. */
	page: `https://redth.at/c/${GROUP.handle}`
} as const;

/**
 * The group's photos: albums of pictures members put up for each other, kept
 * the way Grain (https://grain.social) keeps a group's members-only
 * galleries. It is a space of Grain's own type, one per group, keyed `self`,
 * that members read and write, and Grain calls it the group's pool. Each
 * album is a Grain gallery, with a photo record for each picture and an item
 * placing it in the album; favourites and comments are Grain's too. So an
 * album made here is the same records Grain's own "Post to" writes, and the
 * same albums show on grain.social to members, once an admin has connected
 * the group to Grain there (src/lib/photos/).
 *
 * Grain's lexicons, which these records follow, are in its repository
 * (github.com/grainsocial/grain, lexicons/social/grain), and docs/groups.md
 * there says how it reads a group.
 */
export const GRAIN = {
	type: 'social.grain.group.pool',
	space: `at:space/${GROUP.did}/social.grain.group.pool/self`,
	collections: {
		gallery: 'social.grain.gallery',
		item: 'social.grain.gallery.item',
		photo: 'social.grain.photo',
		exif: 'social.grain.photo.exif',
		favorite: 'social.grain.favorite',
		comment: 'social.grain.comment'
	},
	/** Grain's own page for the group, where its galleries show to members signed in there. */
	page: `https://grain.social/profile/${GROUP.handle}`
} as const;

/** The group's two spaces that every group has (Atmosphere Groups §4). */
export const META_SPACE = `at:space/${GROUP.did}/org.atgrp.meta/self` as const;
export const MEMBERS_SPACE = `at:space/${GROUP.did}/org.atgrp.members/self` as const;

/** Methods of the group host that answer a member about themselves. */
export const HOST_METHODS = {
	getGroup: 'org.atgrp.internal.getGroup',
	listMembers: 'org.atgrp.internal.listMembers',
	getActorInvites: 'org.atgrp.internal.getActorInvites',
	declineInvite: 'org.atgrp.internal.declineInvite'
} as const;

/**
 * Bluesky's AppView, which a person's server passes questions on to for
 * them, signed as them (service proxying, the `atproto-proxy` header): so
 * the Feed room can see which posts they have liked or reposted, and so an
 * account's page can say who they follow that follows it (src/lib/relations).
 */
export const APPVIEW_AUDIENCE = 'did:web:api.bsky.app#bsky_appview';

/** The AppView's methods the Feed room asks through the person's server. */
export const APPVIEW_METHODS = ['app.bsky.feed.getPosts', 'app.bsky.feed.getPostThread'] as const;

/**
 * The Bluesky records the Feed room writes for a person: likes and reposts.
 * Its replies, quotes and edits are written by the composer, and its deletes
 * by the Feed, both under posting (POST_SCOPES).
 */
export const BLUESKY = {
	like: 'app.bsky.feed.like',
	repost: 'app.bsky.feed.repost'
} as const;

/** The spec's methods a person calls as themselves, with service auth. */
export const GROUP_METHODS = {
	requestJoin: 'org.atgrp.requestJoin',
	cancelJoinRequest: 'org.atgrp.cancelJoinRequest',
	leaveGroup: 'org.atgrp.leaveGroup'
} as const;

/**
 * Moderation in the group (Atmosphere Groups, "Moderation"). A member
 * reports something as themselves, with service auth, under the
 * participation set every sign-in asks for. The other three are the group's
 * own: the queue of what has been reported, one subject's history, and
 * changing a subject's status, tags or notes. They need a session for the
 * group's account (MODERATE_SCOPES), and the host allows them only as far as
 * the roles of whoever signed in as the group allow.
 */
export const MOD_METHODS = {
	submitReport: 'org.atgrp.mod.submitReport',
	querySubjects: 'org.atgrp.mod.querySubjects',
	querySubjectHistory: 'org.atgrp.mod.querySubjectHistory',
	updateSubject: 'org.atgrp.mod.updateSubject'
} as const;

/**
 * A label: a record the group writes in its own repo, in the same space as
 * what it labels. Deleting it takes the label back. The rooms leave out what
 * the group labels `!hide` or `!takedown` (src/lib/atproto/records.ts).
 */
export const LABEL = 'com.atproto.label.record';

/** The group's side of a membership, keyed by the member's DID. Deleting it puts the member out. */
export const MEMBERSHIP = 'org.atgrp.membership';

/**
 * What signing in as the group asks for, for an admin or moderator acting
 * for it from the back room (src/routes/backroom) or a room's menu. This is
 * a sign-in to the group's own account, at the group's host, which checks
 * who is asking against their roles before it agrees, and keeps every
 * request within what those roles allow from then on. It is never part of
 * a person's own sign-in.
 *
 * - `atproto`: every sign-in asks for it.
 * - The Atmosphere Groups moderation set: labels in the group's meta and
 *   members spaces, putting a member out (deleting their membership), and
 *   the queue of reports.
 * - Labels in the rooms space and in the group's redth.at community, by
 *   name, so that a role with no more than that need not hold labels
 *   everywhere. The moderation set alone covers only the meta and members
 *   spaces.
 */
export const MODERATE_SCOPES: string[] = [
	'atproto',
	'include:org.atgrp.authModerate',
	`space:${ROOMS_TYPE}?authority=${GROUP.did}&skey=self&collection=${LABEL}`,
	`space:${REDTHAT.type}?authority=${GROUP.did}&skey=self&collection=${LABEL}`
];

/** Bluesky's follow and block records, which the site writes and deletes in a person's own repo. */
export const GRAPH = {
	follow: 'app.bsky.graph.follow',
	block: 'app.bsky.graph.block'
} as const;

/** The AppView method src/lib/relations reads as the person, through their server: a profile as they see it. */
export const BSKY_METHODS = {
	getProfile: 'app.bsky.actor.getProfile'
} as const;

/**
 * What signing in always asks a person's server to let this site do, as
 * OAuth scopes (https://atproto.com/specs/permission): what taking part in
 * the group needs, and nothing on Bluesky. Each one is shown to them before
 * they agree:
 *
 * - `atproto`: who they are. Every atproto sign-in asks for it.
 * - The Atmosphere Groups participation set: read a group's public info,
 *   write and delete their own confirmation of membership, receive invites,
 *   and ask to join, cancel that, or leave, as themselves.
 * - Four of the group host's methods, at this group's host only: the
 *   group as they may see it (are they a member, what may they do), its
 *   member list, invites waiting for them, and turning one down.
 * - The rooms: read this group's rooms space, and write their own lines,
 *   threads, votes, scores, answers, whiteboard strokes and notes, polls,
 *   ballots, icebreaker questions and presence in it. The collections are
 *   listed rather than left to the space type, so their server need not
 *   look the site's lexicons up to know what it is granting.
 * - The Rainshare room: read this group's Rainshare board, and write their
 *   own asks, the notes that they are on one, the work they turn in, and
 *   comments, as Rainshare's records (RAINSHARE).
 * - The redth.at room: read this group's redth.at community, and write their
 *   own posts, comments and votes in it, as redth.at's records (REDTHAT).
 *   The same three collections redth.at's own sign-in asks for
 *   (`at.redth.authParticipate`), for this group only.
 * - `blob:image/*`: upload pictures, for the pictures in a redth.at post or
 *   comment. A picture is uploaded to their own server, as for any post,
 *   and the record in the space points at it; only members of the space
 *   can fetch it from there (`com.atproto.space.getBlob`).
 * - Their settings: make a personal space of the site's settings type in
 *   their own account (`manage=create`, which making any space needs),
 *   and read and write the one collection it holds. With no `authority`
 *   this is their own spaces only, never anyone else's.
 *
 * What the site does on Bluesky is asked for on top of these, each part only
 * if the person leaves it ticked on the sign-in screen, or later, the first
 * time they use it: REACT_SCOPES, FOLLOW_SCOPES and POST_SCOPES, below.
 */
export const SCOPES: string[] = [
	'atproto',
	'include:org.atgrp.authParticipate',
	...Object.values(HOST_METHODS).map(
		(nsid) => `rpc:${nsid}?aud=${encodeURIComponent(HOST_AUDIENCE)}`
	),
	`space:${ROOMS_TYPE}?authority=${GROUP.did}&skey=self&${Object.values(COLLECTIONS)
		.map((c) => `collection=${c}`)
		.join('&')}`,
	`space:${RAINSHARE.type}?authority=${GROUP.did}&skey=self&${Object.values(RAINSHARE.collections)
		.map((c) => `collection=${c}`)
		.join('&')}`,
	`space:${REDTHAT.type}?authority=${GROUP.did}&skey=self&${Object.values(REDTHAT.collections)
		.map((c) => `collection=${c}`)
		.join('&')}`,
	'blob:image/*',
	`space:${SETTINGS_TYPE}?skey=self&manage=create&collection=${PREFERENCES}`
];

/**
 * Reading one of the group's spaces from the group's host alone, which a
 * first visit opens on (./whole.ts): the host's own list of what is in it.
 * Every sign-in asks for this and none needs it. A sign-in from before it
 * was asked for still opens the rooms, from each member's own server, so
 * adding it sent nobody back to sign in again: it is not in SCOPES, which a
 * sign-in is checked against.
 */
export const WHOLE_METHOD = 'org.atgrp.internal.listSpaceRecords';
/**
 * The same for a picture in one of the spaces, for a member whose own
 * server keeps no spaces, who reads them from the host alone (./by-host.ts).
 */
export const HOST_BLOB_METHOD = 'org.atgrp.internal.getSpaceBlob';
export const WHOLE_SCOPES: string[] = [WHOLE_METHOD, HOST_BLOB_METHOD].map(
	(nsid) => `rpc:${nsid}?aud=${encodeURIComponent(HOST_AUDIENCE)}`
);

/** What every sign-in asks for. */
export const SCOPE = [...SCOPES, ...WHOLE_SCOPES].join(' ');

/** A Bluesky AppView method, asked through the person's server, at Bluesky's AppView only. */
const appview = (nsid: string) => `rpc:${nsid}?aud=${encodeURIComponent(APPVIEW_AUDIENCE)}`;

/**
 * Liking and reposting from the Feed, which signing in asks for only when
 * the person leaves it ticked on the sign-in screen. Otherwise the Feed asks
 * the first time they like or repost from it. Either way it is:
 *
 * - Likes and reposts: create and delete their own, in their own Bluesky
 *   account. Replies are posts, so they come under posting, below.
 * - Two of Bluesky's AppView methods, asked through their server, so the
 *   Feed sees posts as they do: what they have already liked or reposted,
 *   and whom they mute or block. Without them the Feed reads posts as
 *   anyone would, and has no use for liking.
 */
export const REACT_SCOPES: string[] = [
	`repo:${BLUESKY.like}?action=create&action=delete`,
	`repo:${BLUESKY.repost}?action=create&action=delete`,
	...APPVIEW_METHODS.map(appview)
];

/**
 * Following and blocking on Bluesky, asked for the same way: at sign-in if
 * left ticked, otherwise when the person first wants it (an account's page,
 * the Map's panel, or the Directory says so and offers it).
 *
 * - Create and delete their own follow and block records (no updates).
 * - One more Bluesky method, at Bluesky's AppView only: a profile as they
 *   see it, which is where Bluesky says who they follow that follows someone.
 */
export const FOLLOW_SCOPES: string[] = [
	...Object.values(GRAPH).map((nsid) => `repo:${nsid}?action=create&action=delete`),
	...Object.values(BSKY_METHODS).map(appview)
];

/**
 * The AppView methods src/lib/blocks reads as the person, through their
 * server: the accounts they mute, and the lists they mute everyone on. Both
 * are about the person alone, so asking them tells Bluesky nothing about
 * who is in the rooms.
 */
export const MUTE_METHODS = {
	accounts: 'app.bsky.graph.getMutes',
	lists: 'app.bsky.graph.getListMutes'
} as const;

/**
 * Hiding the people someone mutes on Bluesky from them in the rooms
 * (src/lib/blocks). Blocks are public records, so the site reads those
 * signed out and needs nothing for them; mutes are private, so they can
 * only be read by asking Bluesky as the person. Never part of signing in:
 * Blocks and mutes, under Settings, asks for it, when someone wants people they mute hidden
 * and the site can't yet see whom that is. It is two reads at Bluesky's
 * AppView: whom they mute, and which lists. It can't mute, unmute or change
 * anything.
 */
export const MUTE_SCOPES: string[] = Object.values(MUTE_METHODS).map(appview);

/** Where someone's Bluesky settings are read, for their choices about content warnings (src/lib/labels). */
export const LABEL_PREFS_METHOD = 'app.bsky.actor.getPreferences';

/**
 * Doing the same here with adult content and other pictures under a warning
 * as the person has chosen on Bluesky (src/lib/labels). Those choices are
 * private, so this too is never part of signing in: the Content warnings
 * page in Settings asks for it. It is one read, of all their Bluesky settings at once, since
 * Bluesky has no way to ask for less; the site keeps the choices about
 * warnings and drops the rest. It can't change a setting.
 */
export const LABEL_PREFS_SCOPES: string[] = [appview(LABEL_PREFS_METHOD)];

/**
 * Posting to Bluesky, which signing in asks for only when the person leaves
 * it ticked on the sign-in screen. Otherwise, the first time they post or
 * reply from the site they are sent to their server once more to allow it
 * (src/lib/bluesky/). Either way it is:
 *
 * - `repo:app.bsky.feed.post`: make posts and replies, and edit or delete
 *   the person's posts (any of them, not only those made here). Likes and
 *   reposts are REACT_SCOPES, follows and blocks FOLLOW_SCOPES; the profile
 *   isn't asked for.
 * - `blob:image/*`: upload pictures, for a post's pictures and a link card's.
 */
export const POST_SCOPES: string[] = ['repo:app.bsky.feed.post', 'blob:image/*'];

/** What signing in asks for with posting: everything signing in does, and posting. */
export const POST_SCOPE = [...new Set([...SCOPES, ...POST_SCOPES])].join(' ');

/**
 * Aturi's client declaration: a public record in a person's own repo, key
 * `self`, saying which app they open each kind of atproto link in, for any
 * app to read (src/lib/clients/declaration.svelte.ts). The same NSID as
 * PREFERRED_CLIENTS_NSID in src/lib/clients/preferred-clients.ts.
 */
export const DECLARATION = 'to.aturi.client.declaration';

/**
 * Publishing which app the person opens Bluesky links in, as their Aturi
 * declaration: making the record, or replacing it. Never part of signing
 * in. The site asks for it the first time they press Publish on the
 * Links page under Settings, sending them to their server once more, with whatever
 * else this sign-in already has.
 */
export const DECLARE_SCOPES: string[] = [`repo:${DECLARATION}?action=create&action=update`];

/**
 * Opting out of Crossings, the game on the Map (src/lib/crossings,
 * docs/crossings.md): a public record in a person's own repo that the
 * consumer watches for. Making one opts them out; deleting every one opts
 * them back in.
 */
export const OPTOUT = `${NS}.optout`;

/**
 * Making and deleting those records. Never part of signing in. The site
 * asks for it the first time someone presses the button on the Crossings
 * page, sending them to their server once more, with whatever else this
 * sign-in already has.
 */
export const OPTOUT_SCOPES: string[] = [`repo:${OPTOUT}?action=create&action=delete`];

/**
 * Announcements: things the site's announcers want everyone who visits to
 * see, signed in or not (src/lib/notifications). Each is a public record
 * in its author's own repo, outside any space, so a visitor's browser can
 * read it from the author's server. The site reads only the accounts listed
 * here, which is what makes someone an announcer: the group host does not
 * tell a signed-out visitor who the group's admins are, so the list has to
 * be written down. Adding someone is a change to this list and a new build.
 */
export const ANNOUNCEMENT = `${NS}.announcement` as const;

/** The accounts whose announcements the site shows, by DID. */
export const ANNOUNCERS: readonly `did:${string}:${string}`[] = [
	'did:plc:gq4fo3u6tqzzdkjlwzpb23tj' // dame.is
];

/**
 * Posting and taking down an announcement, for an announcer. Never part of
 * signing in: the site asks for it the first time they post one, as it
 * does for declaring. No updates: a correction is a new announcement.
 */
export const ANNOUNCE_SCOPES: string[] = [`repo:${ANNOUNCEMENT}?action=create&action=delete`];

/**
 * Reading the person's Bluesky notifications, through their server, from
 * Bluesky's AppView only. Never part of signing in either: the
 * notifications panel asks for it the first time someone opens its Bluesky
 * part. The site only reads: it never marks their notifications as seen on
 * Bluesky (`updateSeen`), so the Bluesky app's own count is untouched.
 */
export const NOTIFY_METHOD = 'app.bsky.notification.listNotifications';
export const NOTIFY_SCOPES: string[] = [
	`rpc:${NOTIFY_METHOD}?aud=${encodeURIComponent(APPVIEW_AUDIENCE)}`
];

/**
 * Push notifications (src/lib/push, docs/push.md). Their server signs a
 * short-lived token for the push service, which the consumer checks, for
 * one of two things: showing that a device is theirs, so it can be sent
 * what is about them, and asking for the people a line, thread or reply of
 * theirs mentions or answers to be told. It lets the site ask for those
 * tokens and nothing else. Never part of signing in, which would send
 * everyone signed in now back to sign in again: Notifications, under
 * Settings, asks for it when someone turns notifications on.
 */
export const PUSH_SCOPES: string[] = [REGISTER_METHOD, RELAY_METHOD].map(
	(method) => `rpc:${method}?aud=${encodeURIComponent(PUSH_AUDIENCE)}`
);

/**
 * Filing an issue on the site's repository on Tangled, from the room of that name
 * (src/lib/forge/file.ts). Tangled keeps a repository's issues in the
 * repository's own account, on its knot, which writes one for whoever
 * proves who they are with a token from their own server. Never part of
 * signing in: the room asks for it the first time someone files an issue.
 *
 * - `rpc:com.atproto.repo.createRecord?aud=*`: ask their server for that
 *   token, for making a record. The permission isn't pinned to the one
 *   repository: a permission's audience has to be a service (a DID with a
 *   `#fragment`) or any, and a knot takes tokens addressed to the bare
 *   repository DID. Whether a server would issue one under a permission
 *   naming the repository's `#atproto_pds` wasn't tried, so it is any, as
 *   on Tangled's own site. The site only ever asks for a token addressed to
 *   the site's repository.
 * - `repo:org.tangled.graph.attestation?action=create`: a small public record
 *   in their own account saying the issue is theirs, which Tangled's site
 *   writes too, since the issue itself is kept in the repository's account.
 */
export const TANGLED_ATTESTATION = 'org.tangled.graph.attestation';
export const TANGLED_WRITE = 'com.atproto.repo.createRecord';
export const FILE_SCOPES: string[] = [
	`rpc:${TANGLED_WRITE}?aud=*`,
	`repo:${TANGLED_ATTESTATION}?action=create`
];

/**
 * The Photos room: reading the group's pool of photos (GRAIN) and putting
 * albums, favourites and comments in it. Never part of signing in, so adding
 * the room sent nobody back to sign in again: the room asks for it the first
 * time a member opens it, sending them to their server once more, with
 * whatever else this sign-in already has.
 *
 * - The pool: read this group's pool, and write and delete their own records
 *   in it, of Grain's six collections, listed by name as the rooms' are, so
 *   their server need not look Grain's lexicons up to know what it grants.
 * - `blob:image/*`: upload pictures, for the photos in an album. Signing in
 *   asks for the same now, for redth.at's pictures (SCOPES), and so does
 *   posting (POST_SCOPES); it is asked for here too for a sign-in from
 *   before that.
 */
export const PHOTO_SCOPES: string[] = [
	`space:${GRAIN.type}?authority=${GROUP.did}&skey=self&${Object.values(GRAIN.collections)
		.map((c) => `collection=${c}`)
		.join('&')}`,
	'blob:image/*'
];

/**
 * Everything the site may ask for, as its client metadata declares it. A
 * sign-in may ask for less than this, never for more. Each scope once:
 * posting and photos both upload pictures.
 */
export const ALL_SCOPE = [
	...new Set([
		...SCOPES,
		...WHOLE_SCOPES,
		...REACT_SCOPES,
		...FOLLOW_SCOPES,
		...POST_SCOPES,
		...DECLARE_SCOPES,
		...ANNOUNCE_SCOPES,
		...NOTIFY_SCOPES,
		...OPTOUT_SCOPES,
		...PUSH_SCOPES,
		...FILE_SCOPES,
		...MODERATE_SCOPES.filter((scope) => scope !== 'atproto'),
		...MUTE_SCOPES,
		...LABEL_PREFS_SCOPES,
		...PHOTO_SCOPES
	])
].join(' ');

/** The places a person can be, as presence records name them. */
export const PLACES = ['floor', ...ROOMS.map((room) => room.id)] as const;

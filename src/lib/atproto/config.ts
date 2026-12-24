/**
 * Where the site meets the Atmosphere: which group it belongs to, where that
 * group is hosted, the space its rooms live in, and what signing in asks for.
 * Everything here is public, and the same for every visitor.
 */

import { CHANNEL_TYPE, readChannel, type ColibriChannel } from '#lib/colibri/address.ts';
import { PUSH_AUDIENCE, REGISTER_METHOD, RELAY_METHOD } from '#lib/push/config.ts';
import { ROOMS } from '#lib/rooms.ts';

/**
 * The group, as Atmosphere Groups knows it (https://atmospheregroups.org).
 * Scopes, calls to the host and the spaces' addresses all name it by its DID;
 * the handle is only shown and linked to, so it can change.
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
const NS = 'net.simcluster';

/** The space type of the rooms: one space of it per group, keyed `self`. */
export const ROOMS_TYPE = `${NS}.rooms` as const;

export const COLLECTIONS = {
	message: `${NS}.message`,
	thread: `${NS}.thread`,
	reply: `${NS}.reply`,
	/** A project in the Lab, which has closed. No more of these are written. */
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
const SETTINGS_TYPE = `${NS}.settings` as const;
export const PREFERENCES = `${NS}.preferences` as const;

export const settingsSpace = (did: `did:${string}:${string}`) =>
	`at:space/${did}/${SETTINGS_TYPE}/self` as const;

/**
 * The group's Rainshare board (https://rainshare.dev): a space of Rainshare's
 * own type, one per group, keyed `self`, that members read and write. The
 * records are Rainshare's, so the same board shows there too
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
 * The group's community on redth.at (https://redth.at): a space of redth.at's
 * own type, one per group, keyed `self`. Members' posts, comments and votes
 * are in their own repos in it; the group's repo holds the topics and the
 * moderation labels. The records are redth.at's, so the same community shows
 * there too (src/lib/redthat/).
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
 * The group's photos, kept the way Grain (https://grain.social) keeps a
 * group's members-only galleries: a space of Grain's own type, one per group,
 * keyed `self`, that members read and write. The records are Grain's, so the
 * same albums show there once an admin has connected the group to it
 * (src/lib/photos/). Its lexicons are in github.com/grainsocial/grain, under
 * lexicons/social/grain, and docs/groups.md there says how it reads a group.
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

/**
 * A channel of Colibri's (https://colibri.social) for the Chat room to show
 * beside its own, on a build that was given one (PUBLIC_COLIBRI_CHANNEL,
 * vite.config.ts); null on any other, the live site's included. It is being
 * tried out (docs/colibri.md). The channel need not be the group's: a test
 * one belongs to whichever account its Colibri Space is.
 */
export const COLIBRI: ColibriChannel | null = readChannel(
	typeof __COLIBRI_CHANNEL__ === 'undefined' ? null : __COLIBRI_CHANNEL__
);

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
 * them, signed as them (service proxying, the `atproto-proxy` header).
 */
export const APPVIEW_AUDIENCE = 'did:web:api.bsky.app#bsky_appview';

/** Bluesky's public AppView, which answers anyone, signed out. */
export const PUBLIC_APPVIEW = 'https://public.api.bsky.app';

/** The AppView's methods the Feed room asks through the person's server. */
export const APPVIEW_METHODS = ['app.bsky.feed.getPosts', 'app.bsky.feed.getPostThread'] as const;

/**
 * The Bluesky records the Feed writes for a person. Its replies, quotes,
 * edits and deletes come under posting (POST_SCOPES).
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
 * reports as themselves, under the participation set every sign-in asks for.
 * The other three need a session for the group's account (MODERATE_SCOPES),
 * and the host allows them only as far as the roles of whoever signed in go.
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
 * for it (src/routes/backroom, and a room's menu). It is a sign-in to the
 * group's own account, at the group's host, which holds every request to what
 * that person's roles allow. It is never part of a person's own sign-in.
 *
 * The moderation set covers labels in the meta and members spaces, putting a
 * member out, and the queue of reports. Labels in the rooms space, the
 * redth.at community, the Grain pool and the Rainshare board are asked for by
 * name, since it doesn't cover those. Someone signed in as the group from
 * before one of them was asked for signs in as it again the first time they
 * hide something there (`readyFor` in ./moderation.svelte.ts).
 */
export const MODERATE_SCOPES: string[] = [
	'atproto',
	'include:org.atgrp.authModerate',
	...[ROOMS_TYPE, REDTHAT.type, GRAIN.type, RAINSHARE.type].map(
		(type) => `space:${type}?authority=${GROUP.did}&skey=self&collection=${LABEL}`
	)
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
 * All of the group's spaces in one permission: reading any of them, and
 * writing the person's own records there. It names the group, so it covers
 * nobody else's spaces, and with no `manage` it can't make, change or delete
 * a space. What someone may do in each is still the group's to say.
 *
 * `collection=*` has to be there. A permission for one type of space takes
 * its collections from that type's lexicon when it names none, but one for
 * every type has no lexicon to take them from, and would only read.
 */
export const GROUP_SPACES = `space:*?authority=${GROUP.did}&collection=*`;

/**
 * The group's spaces the site can't do without, and what it writes in each.
 * A sign-in from before GROUP_SPACES named these one by one, and is good for
 * as long as it covers them all (`coversSignIn` in ./scope.ts). Adding to
 * this list, or to the collections in it, sends only those people back to
 * sign in again.
 */
export const NEEDED_SPACES: { type: string; collections: string[] }[] = [
	{ type: ROOMS_TYPE, collections: Object.values(COLLECTIONS) },
	{ type: RAINSHARE.type, collections: Object.values(RAINSHARE.collections) },
	{ type: REDTHAT.type, collections: Object.values(REDTHAT.collections) }
];

/**
 * What signing in always asks a person's server for, as OAuth scopes
 * (https://atproto.com/specs/permission): what taking part in the group
 * needs, and nothing on Bluesky. A sign-in from before one of these was added
 * is sent back to sign in again, so anything the site can do without stays
 * out of this list. docs/atproto.md, "What signing in asks for", goes through
 * them.
 *
 * - The group's spaces are one permission, so the person's server shows one
 *   line for them, and a space the group adds later is covered already.
 * - The settings space names its collection, so that a person's server need
 *   not look the lexicon up to know what it is granting.
 * - Making any space needs `manage=create`, which the settings space has.
 *   With no `authority` it means their own spaces only.
 * - `blob:image/*` is for the pictures in a redth.at post or comment, in an
 *   album, and with a line of chat.
 *
 * The optional permissions below are never in it. Liking, following and
 * posting have a box on the sign-in screen; the rest, and any left unticked,
 * are asked for the first time they are wanted, with whatever the sign-in
 * already has.
 */
export const SCOPES: string[] = [
	'atproto',
	'include:org.atgrp.authParticipate',
	...Object.values(HOST_METHODS).map(
		(nsid) => `rpc:${nsid}?aud=${encodeURIComponent(HOST_AUDIENCE)}`
	),
	GROUP_SPACES,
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
export const WHOLE_SCOPES: string[] = [
	`rpc:${WHOLE_METHOD}?aud=${encodeURIComponent(HOST_AUDIENCE)}`
];

/**
 * The labeler that gives out the simcluster and simfriends labels, and its
 * method for how far an account is from each (src/lib/closeness). The
 * labeler tells a person about themselves only, so the question goes through
 * their own server, signed as them.
 */
export const LABELER = {
	did: 'did:plc:oz2totnf4oo4sj3n7yxvot57',
	handle: 'mods.ver.ooo'
} as const;
export const LABELER_AUDIENCE = `${LABELER.did}#atproto_labeler`;
export const SCORES_METHOD = 'ooo.ver.mods.temp.getScores';

/**
 * Asking the labeler for the person's own scores. Like WHOLE_SCOPES, every
 * sign-in asks for this and none needs it, so it is not in SCOPES and adding
 * it sent nobody back to sign in again. Someone who signed in before it was
 * asked for can allow it on the Group page.
 */
export const SCORE_SCOPES: string[] = [
	`rpc:${SCORES_METHOD}?aud=${encodeURIComponent(LABELER_AUDIENCE)}`
];

/**
 * Push notifications (src/lib/push, docs/push.md): short-lived tokens from
 * their server for the push service, for two things only. One shows that a
 * device, or a request for Bluesky messages, is theirs; the other asks for
 * the people a line of theirs mentions or answers to be told.
 *
 * Every sign-in asks for these too, and none needs them. The second is only
 * any use when the person writing has allowed it, and it is the person they
 * mention who misses out, so waiting for each writer to find the button
 * under Settings meant that nobody was told.
 */
export const PUSH_SCOPES: string[] = [REGISTER_METHOD, RELAY_METHOD].map(
	(method) => `rpc:${method}?aud=${encodeURIComponent(PUSH_AUDIENCE)}`
);

/** A Bluesky AppView method, asked through the person's server, at Bluesky's AppView only. */
const appview = (nsid: string) => `rpc:${nsid}?aud=${encodeURIComponent(APPVIEW_AUDIENCE)}`;

/**
 * The accounts someone mutes, and the lists they mute everyone on, read as
 * them through their server. Both are about the person alone, so asking tells
 * Bluesky nothing about who is in the rooms.
 */
export const MUTE_METHODS = {
	accounts: 'app.bsky.graph.getMutes',
	lists: 'app.bsky.graph.getListMutes'
} as const;

/**
 * Hiding the people someone mutes on Bluesky from them in the rooms
 * (src/lib/blocks). Mutes are private, so they can only be read as the
 * person; blocks are public records and need nothing.
 *
 * Hiding them is how the rooms start out, so every sign-in asks for this,
 * and none needs it. Someone who signed in before it was asked for can allow
 * it on Blocks and mutes, under Settings.
 */
export const MUTE_SCOPES: string[] = Object.values(MUTE_METHODS).map(appview);

/** Where someone's Bluesky settings are read, for their choices about content warnings (src/lib/labels). */
export const LABEL_PREFS_METHOD = 'app.bsky.actor.getPreferences';

/**
 * Doing the same here with pictures under a warning as the person has chosen
 * on Bluesky (src/lib/labels). Bluesky has no way to ask for less than all
 * their settings, so the site keeps the choices about warnings and drops the
 * rest.
 *
 * Every sign-in asks for this too, and none needs it: without it, everything
 * with a warning is covered. Someone who signed in before it was asked for
 * can allow it on Content warnings, under Settings.
 */
export const LABEL_PREFS_SCOPES: string[] = [appview(LABEL_PREFS_METHOD)];

/** What every sign-in asks for. */
export const SIGN_IN_SCOPES: string[] = [
	...SCOPES,
	...WHOLE_SCOPES,
	...SCORE_SCOPES,
	...PUSH_SCOPES,
	...MUTE_SCOPES,
	...LABEL_PREFS_SCOPES
];
export const SCOPE = SIGN_IN_SCOPES.join(' ');

/**
 * Liking and reposting from the Feed. The two AppView methods come with it so
 * that the Feed sees what they have already liked or reposted: without them,
 * the same post could be liked twice.
 */
export const REACT_SCOPES: string[] = [
	`repo:${BLUESKY.like}?action=create&action=delete`,
	`repo:${BLUESKY.repost}?action=create&action=delete`,
	...APPVIEW_METHODS.map(appview)
];

/**
 * Following and blocking on Bluesky, and a profile as the person sees it,
 * which is where Bluesky says who they follow that follows someone.
 */
export const FOLLOW_SCOPES: string[] = [
	...Object.values(GRAPH).map((nsid) => `repo:${nsid}?action=create&action=delete`),
	...Object.values(BSKY_METHODS).map(appview)
];

/**
 * Posting to Bluesky (src/lib/bluesky/): making posts and replies, editing
 * and deleting any of the person's posts, not only those made here, and
 * uploading pictures.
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
 * declaration. Asked for by Publish, on the Links page under Settings.
 */
export const DECLARE_SCOPES: string[] = [`repo:${DECLARATION}?action=create&action=update`];

/**
 * Opting out of Crossings, the game on the Map (src/lib/crossings,
 * docs/crossings.md): a public record in a person's own repo that the
 * consumer watches for. Making one opts them out; deleting every one opts
 * them back in.
 */
export const OPTOUT = `${NS}.optout`;

/** Making and deleting those records. Asked for by the Crossings page. */
export const OPTOUT_SCOPES: string[] = [`repo:${OPTOUT}?action=create&action=delete`];

/**
 * Announcements: things the site's announcers want everyone who visits to
 * see, signed in or not (src/lib/notifications). Each is a public record
 * in its author's own repo, outside any space, so a signed-out visitor's
 * browser can read it. The announcers are listed here because the group host
 * doesn't tell a signed-out visitor who the group's admins are.
 */
export const ANNOUNCEMENT = `${NS}.announcement` as const;

/** The accounts whose announcements the site shows, by DID. */
export const ANNOUNCERS: readonly `did:${string}:${string}`[] = [
	'did:plc:gq4fo3u6tqzzdkjlwzpb23tj' // dame.is
];

/**
 * Posting and taking down an announcement, for an announcer. No updates: a
 * correction is a new announcement.
 */
export const ANNOUNCE_SCOPES: string[] = [`repo:${ANNOUNCEMENT}?action=create&action=delete`];

/**
 * Filing an issue on the site's repository on Tangled
 * (src/lib/forge/file.ts). Asked for the first time someone files one.
 *
 * - The `rpc:` one is for a token to write the issue on the repository's
 *   knot. It is `aud=*` because a permission's audience has to be a service
 *   (a DID with a `#fragment`) or any, and a knot takes tokens addressed to
 *   the bare repository DID. The site only ever asks for a token addressed to
 *   that.
 * - The attestation is a small public record in their own account saying the
 *   issue is theirs, since the issue itself is kept in the repository's.
 */
export const TANGLED_ATTESTATION = 'org.tangled.graph.attestation';
export const TANGLED_WRITE = 'com.atproto.repo.createRecord';
export const FILE_SCOPES: string[] = [
	`rpc:${TANGLED_WRITE}?aud=*`,
	`repo:${TANGLED_ATTESTATION}?action=create`
];

/**
 * The Photos room: reading the group's pool of photos (GRAIN), putting
 * albums, favourites and comments in it, and uploading pictures. Signing in
 * asks for both, so this is for a sign-in from before GROUP_SPACES, which is
 * asked the first time its member opens the room.
 */
export const PHOTO_SCOPES: string[] = [GROUP_SPACES, 'blob:image/*'];

/**
 * Reading and writing in one channel of Colibri's: everything in its space,
 * and nothing in the account's other channels. A channel of the group's own
 * account is in GROUP_SPACES already.
 */
export const colibriScopes = (channel: ColibriChannel | null): string[] =>
	!channel
		? []
		: channel.community === GROUP.did
			? [GROUP_SPACES]
			: [`space:${CHANNEL_TYPE}?authority=${channel.community}&skey=${channel.key}&collection=*`];

/**
 * The channel of Colibri's in the Chat room (COLIBRI), asked for the first
 * time someone opens it. Empty on a build that has none, so no sign-in there
 * asks for it or could.
 */
export const COLIBRI_SCOPES = colibriScopes(COLIBRI);

/**
 * Everything the site may ask for, as its client metadata declares it: a
 * server refuses a sign-in that asks for anything not named there.
 */
export const ALL_SCOPE = [
	...new Set([
		...SIGN_IN_SCOPES,
		...REACT_SCOPES,
		...FOLLOW_SCOPES,
		...POST_SCOPES,
		...DECLARE_SCOPES,
		...ANNOUNCE_SCOPES,
		...OPTOUT_SCOPES,
		...FILE_SCOPES,
		...MODERATE_SCOPES.filter((scope) => scope !== 'atproto'),
		...PHOTO_SCOPES,
		...COLIBRI_SCOPES
	])
].join(' ');

/** The places a person can be, as presence records name them. */
export const PLACES = ['floor', ...ROOMS.map((room) => room.id)] as const;

/**
 * The group behind the site, as Atmosphere Groups describes it
 * (https://atmospheregroups.org/spec/): an account with spaces under it, a
 * public face in its meta space, and members with roles in its members
 * space. This file reads the group as the person sees it and lets them join,
 * confirm, and leave. Running the group (admitting, inviting, roles) happens
 * at the group host, in its console.
 *
 * Membership has two sides. The group writes a membership record, which is
 * what grants roles; the member writes a confirmation, which is what puts
 * them on the roster. Both live in the members space. The confirmation is
 * kept on the member's own server, so someone whose server keeps no spaces
 * (./spaceless.svelte.ts) can't write one. They are a member all the same,
 * with the roles the group gave them, and aren't on the roster.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { obj } from '#lib/data/json.ts';
import { account } from './account.svelte.ts';
import { confirmedAtOf } from './arrival.ts';
import { GROUP, GROUP_METHODS, HOST_METHODS, MEMBERS_SPACE } from './config.ts';
import { asAnyone, asPerson, forgetTokens } from './host.ts';
import { known } from './known.svelte.ts';
import { rolesWorn } from './roles.ts';
import { emptySaved } from './saved.ts';
import { spaceless } from './spaceless.svelte.ts';
import { missingScope, notAllowed, own, XrpcError } from './xrpc.ts';

export type JoinPolicy = 'open' | 'approval' | 'invite';

export type GroupFace = {
	did: string;
	handle: string;
	displayName?: string;
	description?: string;
	joinPolicy?: JoinPolicy;
	memberCount?: number;
	/** The group's rules. `uri` is the rule's own record, if the host gave it: a report cites a rule by it. */
	rules: { title: string; text?: string; uri?: string }[];
};

export type Standing = {
	member: boolean;
	/** Whether they have written their side of the membership. */
	confirmed: boolean;
	roles: string[];
	/** What their roles let them do as the group, in the host's words (admit, invite, space.create…). */
	actions: string[];
	/** The group's spaces their roles let them label in, by URI (the rooms, say): empty for most members. */
	labelSpaces: string[];
	/** Their waiting request to join, if they made one. */
	request: { createdAt: string; message?: string } | null;
};

export type Member = { did: string; handle?: string; roles: string[] };

export type Invite = { createdAt: string; message?: string; uri?: string };

const str = (v: unknown, max = 20_000) =>
	typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined;
const roleList = (v: unknown) =>
	(Array.isArray(v) ? v : [])
		.map((r) => (typeof r === 'string' ? r : obj(r)?.role))
		.filter((r): r is string => typeof r === 'string');

/** The group's face from the host's answer, checked: what is wrong is left out. */
function readFace(answer: unknown): GroupFace | null {
	const g = obj(obj(answer)?.group);
	if (!g || g.did !== GROUP.did || typeof g.handle !== 'string') return null;
	const policy = g.joinPolicy;
	return {
		did: g.did,
		handle: g.handle,
		displayName: str(g.displayName, 640),
		description: str(g.description),
		joinPolicy:
			policy === 'open' || policy === 'approval' || policy === 'invite' ? policy : undefined,
		memberCount:
			typeof g.memberCount === 'number' && Number.isSafeInteger(g.memberCount)
				? g.memberCount
				: undefined,
		rules: (Array.isArray(g.rules) ? g.rules : []).flatMap((r) => {
			const title = str(obj(r)?.title, 640);
			const uri = str(obj(r)?.uri, 8192);
			return title
				? [{ title, text: str(obj(r)?.text), ...(uri?.startsWith('at://') ? { uri } : {}) }]
				: [];
		})
	};
}

function readStanding(answer: unknown): Standing {
	const viewer = obj(obj(obj(answer)?.group)?.viewer);
	const request = obj(viewer?.request);
	return {
		member: viewer?.member === true,
		confirmed: viewer?.accepted === true,
		roles: roleList(viewer?.roles),
		actions: (Array.isArray(viewer?.actions) ? viewer.actions : []).filter(
			(a): a is string => typeof a === 'string'
		),
		labelSpaces: (Array.isArray(viewer?.labelSpaces) ? viewer.labelSpaces : []).flatMap((s) => {
			const space = typeof s === 'string' ? s : obj(s)?.space;
			return typeof space === 'string' ? [space] : [];
		}),
		request:
			request && typeof request.createdAt === 'string'
				? { createdAt: request.createdAt, message: str(request.message) }
				: null
	};
}

function readMembers(answer: unknown): Member[] {
	return (Array.isArray(obj(answer)?.members) ? (obj(answer)!.members as unknown[]) : []).flatMap(
		(m) => {
			const actor = obj(obj(m)?.actor);
			if (!actor || typeof actor.did !== 'string') return [];
			return [
				{
					did: actor.did,
					handle: typeof actor.handle === 'string' ? actor.handle : undefined,
					roles: roleList(obj(m)?.roles)
				}
			];
		}
	);
}

function readInvites(answer: unknown): Invite[] {
	return (Array.isArray(obj(answer)?.invites) ? (obj(answer)!.invites as unknown[]) : []).flatMap(
		(i) => {
			const invite = obj(i);
			if (!invite || obj(invite.group)?.did !== GROUP.did) return [];
			if (typeof invite.createdAt !== 'string') return [];
			return [
				{
					createdAt: invite.createdAt,
					message: str(invite.message),
					uri: typeof invite.uri === 'string' ? invite.uri : undefined
				}
			];
		}
	);
}

/** How long after a failure the member list is read again. The wait doubles from there, up to MOST_MS. */
const FIRST_MS = 5_000;
const MOST_MS = 60_000;

/**
 * Ask the host something as the signed-in person. It throws when they have
 * signed out by the time the answer comes, so what the host said to them
 * isn't shown to whoever is there next.
 */
async function ask<T>(
	session: OAuthSession,
	nsid: string,
	options: Parameters<typeof asPerson>[2]
): Promise<T> {
	const answer = await asPerson<T>(session, nsid, options);
	if (account.did !== session.did) throw new Error('Signed out before the host answered');
	return answer;
}

/** Words for a refusal from the host or the person's server. */
function say(e: unknown): string {
	if (e instanceof XrpcError) {
		if (e.error === 'JoinClosed') return 'This group takes members by invitation only.';
		if (e.error === 'InvalidInvite' || e.error === 'InviteNotFound')
			return 'That invitation is no longer good.';
		if (e.error === 'LastConfigurer')
			return 'You are the only one who can run the group, so you cannot leave it. Give someone else the admin role first.';
		if (e.error === 'NotAMember') return 'You are not a member of this group.';
		if (e.error === 'JoinRequestNotFound') return 'There is no request to join waiting.';
		if (missingScope(e.error) || e.status === 401)
			return 'Your sign-in does not allow this yet. Sign out and in again to grant it.';
		if (notAllowed(e.error) || e.status === 403) return 'The group does not let you do that.';
		if (e.status >= 500) return 'The group’s host did not answer. Try again in a moment.';
		return e.message;
	}
	return 'Something went wrong. Try again in a moment.';
}

class Group {
	/** The group as anyone sees it. */
	face = $state<GroupFace | null>(null);
	/** The signed-in person's place in it. */
	standing = $state<Standing | null>(null);
	/** The members, for a member who may see them. */
	members = $state<Member[] | null>(null);
	/** The same, by DID, for telling at a glance whether someone is in: null until the list is read. */
	roster = $derived(this.members ? new Set(this.members.map((m) => m.did)) : null);
	/** Invitations waiting for the signed-in person. */
	invites = $state<Invite[]>([]);
	/** The members' handles, by DID, for what to call each (./names.svelte.ts): null until the list is read. */
	handles = $derived(this.members ? new Map(this.members.map((m) => [m.did, m.handle])) : null);
	/** True while an action is under way. */
	busy = $state(false);
	/** What went wrong last. */
	error = $state<string | null>(null);
	/** Whether the person's standing has been read for who is signed in now. */
	loadedFor = $state<string | null>(null);
	/**
	 * Set while the person is owed the handing over of their badge, until
	 * they have gone in (src/lib/ui/Arrival.svelte): 'new' once they have
	 * joined or confirmed here, 'late' for someone who confirmed before there
	 * was a welcome (owedWelcome in arrival.ts).
	 */
	welcome = $state<'new' | 'late' | null>(null);
	/**
	 * When they wrote their side of the membership: undefined until it has been
	 * asked for, null when it could not be read.
	 */
	confirmedAt = $state<string | null | undefined>(undefined);
	/** Waiting to read the member list again, after a failure, and how long the next wait is. */
	#again: ReturnType<typeof setTimeout> | undefined;
	#wait = FIRST_MS;

	get isMember() {
		return !!this.standing?.member;
	}

	/** What a member is told they are to the group: "You are a member of simcluster (admin)." */
	get memberLine(): string {
		const roles = rolesWorn(this.standing?.roles);
		const name = this.face?.displayName ?? 'the group';
		return `You are a member of ${name}${roles.length ? ` (${roles.join(', ')})` : ''}.`;
	}

	/** Read the group's public face. Works signed out. */
	async loadFace() {
		try {
			const face = readFace(await asAnyone(HOST_METHODS.getGroup, { group: GROUP.did }));
			if (face) this.face = face;
		} catch (e) {
			console.warn('Group', e);
		}
	}

	/** Read the group as the signed-in person sees it, with their invites. */
	async loadStanding() {
		const session = account.session;
		if (!session) {
			this.standing = null;
			this.members = null;
			this.invites = [];
			this.loadedFor = null;
			return;
		}
		try {
			const answer = await ask(session, HOST_METHODS.getGroup, {
				query: { group: GROUP.did }
			});
			const standing = readStanding(answer);
			// Whether there is anything they could do about it: nobody is asked to confirm who can't.
			if (standing.member && !standing.confirmed) await spaceless.ask(session);
			if (account.did !== session.did) return;
			this.face = readFace(answer) ?? this.face;
			this.standing = standing;
			this.error = null;
			// Someone the group no longer has as a member keeps nothing of its rooms here.
			if (this.standing && !this.standing.member) emptySaved(session.did);
		} catch (e) {
			if (account.did !== session.did) return;
			console.warn('Group standing', e);
			this.standing = null;
			this.error = say(e);
		}
		if (!this.standing?.member) {
			try {
				this.invites = readInvites(
					await ask(session, HOST_METHODS.getActorInvites, { query: { group: GROUP.did } })
				);
			} catch (e) {
				if (account.did !== session.did) return;
				console.warn('Group invites', e);
				this.invites = [];
			}
		} else {
			this.invites = [];
		}
		this.loadedFor = session.did;
	}

	/** Read the member list, a page of up to 100 at a time, up to 1,000. The first time, until it is read. */
	async loadMembers() {
		const session = account.session;
		if (!session || !this.standing?.member) return;
		const all: Member[] = [];
		let cursor: string | undefined;
		try {
			for (let page = 0; page < 10; page++) {
				const answer = await ask<{ cursor?: string }>(session, HOST_METHODS.listMembers, {
					query: { group: GROUP.did, limit: 100, cursor }
				});
				all.push(...readMembers(answer));
				cursor = typeof answer?.cursor === 'string' && answer.cursor ? answer.cursor : undefined;
				if (!cursor) break;
			}
			this.members = all;
			known.learnHandles(all);
			this.#stopWaiting();
		} catch (e) {
			if (account.did !== session.did) return;
			// A list read before stands. With none, nothing else would ask for it again, and
			// asking again changes nothing when they are refused it.
			const refused = e instanceof XrpcError && (e.status === 401 || e.status === 403);
			if (!this.members && !refused) this.#readAgain();
			console.warn('Group members', e);
		}
	}

	#readAgain() {
		clearTimeout(this.#again);
		this.#again = setTimeout(() => void this.loadMembers(), this.#wait);
		this.#wait = Math.min(this.#wait * 2, MOST_MS);
	}

	#stopWaiting() {
		clearTimeout(this.#again);
		this.#wait = FIRST_MS;
	}

	async #act(work: () => Promise<void>) {
		if (this.busy) return;
		this.busy = true;
		this.error = null;
		try {
			await work();
		} catch (e) {
			console.warn('Group', e);
			this.error = say(e);
		} finally {
			this.busy = false;
		}
		await this.loadStanding();
	}

	/** Write the person's side of the membership. With a server that can't keep it, they are in without. */
	async #confirm() {
		const session = account.session!;
		const createdAt = new Date().toISOString();
		try {
			await own(session, 'com.atproto.space.putRecord', {
				body: {
					space: MEMBERS_SPACE,
					repo: session.did,
					collection: 'org.atgrp.confirmation',
					rkey: 'self',
					record: { $type: 'org.atgrp.confirmation', createdAt }
				}
			});
			this.confirmedAt = createdAt;
		} catch (e) {
			if (!spaceless.learn(session.did, e)) throw e;
			this.confirmedAt = null;
		}
		this.welcome = 'new';
	}

	/**
	 * Read when the person's confirmation was written, from their own account.
	 * The participation set covers reading that one collection. Null when it
	 * cannot be read.
	 */
	async loadConfirmedAt(): Promise<string | null> {
		const session = account.session;
		if (!session) return null;
		let at: string | null = null;
		try {
			at = confirmedAtOf(
				await own(session, 'com.atproto.space.getRecord', {
					query: {
						space: MEMBERS_SPACE,
						repo: session.did,
						collection: 'org.atgrp.confirmation',
						rkey: 'self'
					}
				})
			);
		} catch (e) {
			console.warn('Confirmation', e);
		}
		if (account.did === session.did) this.confirmedAt = at;
		return at;
	}

	/**
	 * Ask to join, or accept an invitation: the host admits them at once when
	 * the group is open or they were invited, and queues the request otherwise.
	 */
	join(options: { message?: string; invite?: string } = {}) {
		return this.#act(async () => {
			const session = account.session;
			if (!session) return;
			const message = options.message?.trim();
			const answer = await asPerson<{ status?: string }>(session, GROUP_METHODS.requestJoin, {
				body: {
					group: GROUP.did,
					...(message ? { message } : {}),
					...(options.invite ? { invite: options.invite } : {})
				}
			});
			if (answer?.status === 'admitted') await this.#confirm();
		});
	}

	confirm() {
		return this.#act(() => this.#confirm());
	}

	declineInvite() {
		return this.#act(async () => {
			const session = account.session;
			if (!session) return;
			await asPerson(session, HOST_METHODS.declineInvite, { body: { group: GROUP.did } });
		});
	}

	cancelRequest() {
		return this.#act(async () => {
			const session = account.session;
			if (!session) return;
			await asPerson(session, GROUP_METHODS.cancelJoinRequest, { body: { group: GROUP.did } });
		});
	}

	/** Leave the group: the host removes the membership, and the confirmation is deleted after it. */
	leave() {
		return this.#act(async () => {
			const session = account.session;
			if (!session) return;
			await asPerson(session, GROUP_METHODS.leaveGroup, { body: { group: GROUP.did } });
			await own(session, 'com.atproto.space.deleteRecord', {
				body: {
					space: MEMBERS_SPACE,
					repo: session.did,
					collection: 'org.atgrp.confirmation',
					rkey: 'self'
				}
			}).catch((e) => console.warn('Confirmation', e));
			this.members = null;
			this.welcome = null;
			this.confirmedAt = undefined;
		});
	}

	forget(did: string) {
		forgetTokens(did);
		this.#stopWaiting();
		this.standing = null;
		this.members = null;
		this.invites = [];
		this.loadedFor = null;
		this.welcome = null;
		this.confirmedAt = undefined;
	}
}

export const group = new Group();

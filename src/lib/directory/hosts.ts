import { isObject } from '#lib/data/json.ts';
import { safeUrl } from '#lib/data/text.ts';
import type { Directory, Member } from './members.ts';

/**
 * The servers the Directory's accounts live on, off Bluesky's own: each
 * one's name and who from the list is on it, as the graph file has them
 * (static/graph/simcluster.json, read on the day it was gathered). Whether
 * a server takes new accounts is not in the file. The page asks each one
 * itself (hosts.svelte.ts), and `readDescription` makes sense of the answer.
 *
 * The file knows who is on a server, not who runs it, so nothing here says
 * whose a server is.
 */

export type Host = {
	/** The server's name, from the accounts' DID documents: eurosky.social. */
	name: string;
	/** The accounts in the Directory on it, by handle. */
	members: Member[];
	/** How many accounts it held in all on the day the file was read, where the file says. */
	total?: number;
};

const HOST_NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/;

const factOf = (member: Member, label: string) =>
	member.facts.find(([name]) => name === label)?.[1];

/**
 * Every server an account in the Directory was on, the ones with the most
 * of them first, then by name. Accounts on Bluesky's own servers have no
 * server named in the file, so they are left out.
 */
export function hostsOf(directory: Directory): Host[] {
	const hosts = new Map<string, Host>();
	for (const member of directory.members) {
		const name = factOf(member, 'PDS')?.trim().toLowerCase();
		// A plain host name and nothing else, since the page asks it at https://<name>/.
		if (!name || !HOST_NAME.test(name)) continue;
		let host = hosts.get(name);
		if (!host) {
			host = { name, members: [] };
			hosts.set(name, host);
		}
		host.members.push(member);
		const total = Number(factOf(member, 'Accounts on that host')?.replace(/[^\d]/g, ''));
		if (total > 0) host.total = Math.max(host.total ?? 0, total);
	}
	for (const host of hosts.values()) {
		host.members.sort((a, b) => a.handle.localeCompare(b.handle));
	}
	return [...hosts.values()].sort(
		(a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name)
	);
}

/**
 * What a server says about making an account on it, from its
 * com.atproto.server.describeServer.
 *
 * - `open`: it needs no invite code and offers handles of its own to sign up with;
 * - `invite`: it needs an invite code;
 * - `handles`: it offers no handles of its own, so there is nothing to sign up as;
 * - `unsaid`: it offers handles but doesn't say whether it needs an invite.
 */
export type Signup = 'open' | 'invite' | 'handles' | 'unsaid';

export type Description = {
	signup: Signup;
	/** The endings its handles can have, each with its dot: .eurosky.social. */
	domains: string[];
	/** Whether it asks for a phone number to sign up. */
	phone: boolean;
	terms?: string;
	privacy?: string;
};

/** A server's description, or null when what came back isn't one. */
export function readDescription(body: unknown): Description | null {
	if (!isObject(body)) return null;
	const domains = Array.isArray(body.availableUserDomains)
		? [
				...new Set(
					body.availableUserDomains
						.filter((d): d is string => typeof d === 'string')
						.map((d) => d.trim().toLowerCase().replace(/^\.+/, ''))
						.filter((d) => /^[a-z0-9.-]+$/.test(d) && d.includes('.'))
						.map((d) => `.${d}`)
				)
			]
		: [];
	const invite = body.inviteCodeRequired;
	const signup: Signup = !domains.length
		? 'handles'
		: invite === false
			? 'open'
			: invite === true
				? 'invite'
				: 'unsaid';
	const links = isObject(body.links) ? body.links : {};
	// Only a whole address: a path alone would open a page of this site.
	const link = (value: unknown) => {
		const url = typeof value === 'string' ? safeUrl(value) : null;
		return url && !url.startsWith('/') ? url : undefined;
	};
	return {
		signup,
		domains,
		phone: body.phoneVerificationRequired === true,
		terms: link(links.termsOfService),
		privacy: link(links.privacyPolicy)
	};
}

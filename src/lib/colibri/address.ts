/**
 * Which of Colibri's channels the Chat room shows (./space.svelte.ts), read
 * from the PUBLIC_COLIBRI_CHANNEL a build is given (vite.config.ts). It can
 * be the channel's own address in atproto, or the address of its page on
 * colibri.social, which is what a browser has to copy.
 *
 * A Colibri Space is an account, and each of its text channels is an atproto
 * space of that account's, named by a key. Colibri's page for a channel
 * names both, in the same order (`channelPath` in its app).
 *
 * Pure, and imports nothing: vite.config.ts reads it too, and what a sign-in
 * asks for (src/lib/atproto/config.ts) is on every page.
 */

/** What the Chat room's address calls the channel, among the rooms' ids, and the address itself. */
export const COLIBRI_ID = 'colibri';
export const COLIBRI_HREF = `/chat?channel=${COLIBRI_ID}` as const;

/** The kind of space a text channel of Colibri's is. */
export const CHANNEL_TYPE = 'social.colibri.beta.channel.text';

/** The records in one that this site reads (./lines.ts). It writes the first two. */
export const COLLECTIONS = {
	message: 'social.colibri.beta.message',
	reaction: 'social.colibri.beta.reaction',
	/** The community's own: the channel's name, its moderators' labels, and where each message goes. */
	channel: 'social.colibri.beta.channel',
	label: 'social.colibri.beta.label',
	placement: 'social.colibri.beta.channel.placement'
} as const;

export type ColibriChannel = {
	/** The channel's space: where its messages are. */
	space: `at:space/did:${string}:${string}/${typeof CHANNEL_TYPE}/${string}`;
	/** The account the Colibri Space is, which owns the channel and moderates it. */
	community: `did:${string}:${string}`;
	/** The channel's key among that account's channels. */
	key: string;
	/** The channel's page on Colibri. */
	page: string;
};

const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]*[A-Za-z0-9._-]$/;
const KEY = /^[A-Za-z0-9._~-]{1,512}$/;

/** The channel `raw` names, or null when it names none this can read. */
export function readChannel(raw: string | null | undefined): ColibriChannel | null {
	const text = raw?.trim();
	if (!text) return null;
	const rest = /^(?:at:space\/|https:\/\/colibri\.social\/app\/c\/)([^?#]+)/.exec(text)?.[1];
	if (!rest) return null;
	// A page's address can go on to one message or thread in the channel (`/m/…`), which is left off.
	const [community, type, key] = rest.split('/').map((part) => {
		try {
			return decodeURIComponent(part);
		} catch {
			return '';
		}
	});
	if (type !== CHANNEL_TYPE || !DID.test(community ?? '') || !KEY.test(key ?? '')) return null;
	const did = community as `did:${string}:${string}`;
	return {
		space: `at:space/${did}/${CHANNEL_TYPE}/${key}`,
		community: did,
		key,
		page: `https://colibri.social/app/c/${did}/${CHANNEL_TYPE}/${key}`
	};
}

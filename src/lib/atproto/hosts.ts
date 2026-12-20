/**
 * Where someone without an account can make one, for "Make an account" in
 * the sign-in box. Each of these lets a new account be made on its own
 * sign-in page and sends the person straight back here signed in (OAuth's
 * `prompt=create`). That was checked against each host's published OAuth
 * metadata in December 2026, along with the fact that none of them asked for
 * an invite code then. Hosts change their rules: check again before adding
 * one, and take out any that stop working.
 */

export type Host = {
	name: string;
	/** Its address, which is where signing up starts. */
	url: `https://${string}`;
	note?: string;
};

export const HOSTS: Host[] = [
	{ name: 'Bluesky', url: 'https://bsky.social', note: 'where most people start' },
	{ name: 'Blacksky', url: 'https://blacksky.app' },
	{ name: 'Eurosky', url: 'https://eurosky.social' },
	{ name: 'self-hosted.social', url: 'https://selfhosted.social' }
];

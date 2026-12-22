/**
 * Where someone without an account can make one, for "Make an account" in
 * the sign-in box. Each lets a new account be made on its own sign-in page
 * and sends the person straight back here signed in (OAuth's
 * `prompt=create`), and none asked for an invite code in December 2026. Hosts
 * change their rules: check again before adding one, and take out any that
 * stop working.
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

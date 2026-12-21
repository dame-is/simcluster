/**
 * Whether a server address someone typed to sign in at may be fetched from
 * the site's server. Server only.
 *
 * Signing in with an address (https://example.com) makes the library fetch
 * that server's OAuth metadata, from our server. An address on our own
 * network, or a bare IP, has no business there. This checks the name as
 * written; it doesn't look it up, so a public name that points somewhere
 * private still gets through to the library, whose handle lookups have
 * their own protection.
 */

export function isPublicHttpsAddress(input: string): boolean {
	let url: URL;
	try {
		url = new URL(input);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
	const host = url.hostname.toLowerCase().replace(/\.$/, '');
	if (!host.includes('.')) return false;
	// Any IP literal: IPv6 has brackets, and the parser rewrites every IPv4 spelling to dotted digits.
	if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) return false;
	return !/(^|\.)(localhost|local|internal|lan|home|arpa|test|invalid|example)$/.test(host);
}

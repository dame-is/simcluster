/**
 * Which handles can be written after an @. Apart from ./mentions.ts, which
 * brings the list of every top-level domain with it, because the layout needs
 * this on every page (src/lib/push/relay.ts).
 */

/** A handle that can be written after an @: one the member list has, and not Bluesky's stand-in for a broken one. */
export const usableHandle = (handle: string | undefined): handle is string =>
	!!handle && handle !== 'handle.invalid' && /^[a-z0-9.-]+\.[a-z0-9-]+$/i.test(handle);

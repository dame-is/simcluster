/*
 * Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd:
 * helpers from src/components/explore/graph/shared.tsx and the network panels).
 * Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
 */

export const fmt = (n: number) => n.toLocaleString('en-US');
export const pct = (n: number) => `${n.toFixed(1)}%`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "14 December 2026" from YYYY-MM-DD. */
export const day = (iso: string) =>
	new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});

/** "Sat, Dec 19" from YYYY-MM-DD, in UTC. */
export const shortDay = (iso: string) =>
	new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});

/** "Sep 2026" from YYYY-MM. */
export const month = (ym: string) =>
	ym
		? new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-US', {
				month: 'short',
				year: 'numeric',
				timeZone: 'UTC'
			})
		: '';

/** Whether the visitor has asked their system for less motion. */
export const reduceMotion = () =>
	typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Where aturi.to keeps an account's repo: the map came from there. The
 * original also linked to a live graph tab and a relationships tool, which
 * are on aturi's `testing` branch but not yet on its `main`, so those two
 * links are left out here until they have somewhere to go.
 */
const ATURI = 'https://aturi.to';
/** A repo identifier in a path: a DID or handle, with the two characters a URL would cut it at escaped. */
const encodeRepo = (input: string) => input.replace(/[?#]/g, encodeURIComponent);
export const repoUrl = (did: string) => `${ATURI}/explore/${encodeRepo(did)}`;

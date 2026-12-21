/**
 * An ask as it's being written in the Rainshare room, and the record input
 * it becomes. Pure, so it can be tested; the form is AskForm.svelte, and the
 * repos it offers come from ./finder.svelte.ts.
 *
 * Three kinds, as the form offers them:
 *
 * - `site`: something for this site. It points at the site's own repository
 *   (REPO_URL), so a helper's agent sends its pull request there. Asks like
 *   this are how members say what they'd like added to the site or fixed.
 * - `project`: one of the member's own repos, or an issue on one, picked from
 *   what the finder found on Tangled, knotless and GitHub, or pasted.
 * - `idea`: nothing built yet, with who keeps what's built (Rainshare's
 *   `owner`), as rainshare.dev asks it.
 *
 * Everything else is what rainshare.dev's form asks under "More options":
 * size, tests, which models, tags, a longer spec, anything else, and whether
 * more than one helper can try at once.
 */

import { roomByStoredId, ROOMS } from '#lib/rooms.ts';
import { REPO_URL } from '#lib/site.ts';
import { describeSubject, parseSubject, type SeedInput, type Subject } from './kit.js';

export type AskKind = 'site' | 'project' | 'idea';
export type Owner = 'helper' | 'requester';

export type Draft = {
	kind: AskKind;
	title: string;
	spec: string;
	/** For a project: the repo or issue it's about. */
	subject: Subject | null;
	/** For a project: how far along it is (Rainshare's STAGES, past 'seed'). */
	stage: string;
	/** For an idea: whoever builds it keeps it, or it's started for whoever asked. */
	owner: Owner;
	/** For the site: which part of it, by SITE_PLACES id, or '' for the whole of it. */
	place: string;
	size: string;
	tests: string;
	families: string[];
	level: string;
	tags: string;
	notes: string;
	specUrl: string;
	parallel: boolean;
};

export const freshDraft = (kind: AskKind = 'site'): Draft => ({
	kind,
	title: '',
	spec: '',
	subject: null,
	stage: 'young',
	owner: 'helper',
	place: '',
	size: '',
	tests: 'welcome',
	families: [],
	level: '',
	tags: '',
	notes: '',
	specUrl: '',
	// An idea given away can be built by more than one person, as on rainshare.dev.
	parallel: kind === 'idea'
});

/** The site's repository as an ask's subject: "dame-is/simcluster" on GitHub. */
export const SITE_SUBJECT: Subject = parseSubject(REPO_URL)!;
/** "owner/name" of the site's repository, as Rainshare describes it. */
export const SITE_REPO: string = describeSubject(SITE_SUBJECT)?.repo ?? '';
/** How far along the site is, for Rainshare: it works, and it's still changing. */
export const SITE_STAGE = 'young';

/** Whether an ask is about the site's own code: its repository, or an issue on it. */
export function isForSite(subject: Subject | null | undefined): boolean {
	const said = describeSubject(subject);
	return (
		said?.forge === 'github' && !!said.repo && said.repo.toLowerCase() === SITE_REPO.toLowerCase()
	);
}

/** The parts of the site a suggestion can be about, by name, with where each is. */
export const SITE_PLACES: readonly { id: string; name: string; said: string; path: string }[] = [
	{ id: 'home', name: 'Home', said: 'Home', path: '/' },
	...ROOMS.map((room) => ({
		id: room.id,
		name: room.name,
		said: `the ${room.name} room`,
		path: room.path
	})),
	{ id: 'about', name: 'About', said: 'the About page', path: '/about' },
	{ id: 'group', name: 'Group', said: 'the Group page', path: '/group' },
	{ id: 'notifications', name: 'Notifications', said: 'Notifications', path: '/notifications' },
	{ id: 'settings', name: 'Settings', said: 'the Settings page', path: '/settings' }
];

/** The line a suggestion ends with when it's about one part of the site. */
export function placeLine(place: string): string {
	// A room that has moved since the draft was made is named as it is now.
	const id = roomByStoredId(place)?.id ?? place;
	const at = SITE_PLACES.find((p) => p.id === id);
	return at ? `Where on the site: ${at.said}, at ${at.path}.` : '';
}

/**
 * What Rainshare's `records.seed` is given for a draft, for the group's
 * members. It checks and trims it, and throws a plain sentence if something
 * it needs is missing.
 */
export function seedInput(draft: Draft, group: string): SeedInput {
	const site = draft.kind === 'site';
	const idea = draft.kind === 'idea';
	// An idea given away is the builder's to build their way: only what helps find it and size it up.
	const givenAway = idea && draft.owner === 'helper';
	const spec = [draft.spec.trim(), site ? placeLine(draft.place) : ''].filter(Boolean).join('\n\n');
	return {
		title: draft.title,
		spec,
		specUrl: draft.specUrl.trim() || undefined,
		subject: site ? SITE_SUBJECT : idea ? null : draft.subject,
		stage: site ? SITE_STAGE : idea ? undefined : draft.stage || undefined,
		owner: idea ? draft.owner : undefined,
		size: draft.size || undefined,
		parallel: draft.parallel || undefined,
		tags: draft.tags,
		wants: givenAway
			? { notes: draft.notes.trim() }
			: {
					families: draft.families,
					level: draft.level || undefined,
					tests: draft.tests || undefined,
					notes: draft.notes.trim()
				},
		group
	};
}

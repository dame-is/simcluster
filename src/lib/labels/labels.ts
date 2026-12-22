/**
 * Content warnings on pictures: the labels someone puts on what they post,
 * and what each person sees of it, by the choices they have made on Bluesky.
 * One set of rules, used by the Feed (src/lib/feed/moderation.ts), Photos
 * and redth.at, so a warning means the same in every room.
 *
 * The labels are atproto's own: four that Bluesky lets a writer choose from,
 * kept on the record as `com.atproto.label.defs#selfLabels`. Bluesky posts,
 * Grain's albums and the site's redth.at posts all keep them that way.
 *
 * The choices are the ones in Bluesky's moderation settings: whether adult
 * content is on at all, and whether each kind is shown, covered or hidden.
 * What they do here follows Bluesky's own code (`moderatePost` in
 * `@atproto/api` 0.34.2, read in December 2026):
 *
 * - With adult content off, which is how an account starts, the three adult
 *   kinds are hidden and can't be uncovered. Nudity isn't one of them.
 * - Otherwise the person's choice for that kind holds, or Bluesky's usual
 *   one where they have made none.
 * - Hidden means left out of lists. Opened from a link it is there, with its
 *   pictures covered.
 * - What someone posted themselves is never left out, and they can always
 *   uncover it.
 *
 * Someone's choices are private, so the site knows them only if they let it
 * read them (./choices.svelte.ts). Until then everything labelled is
 * covered, and a person who is signed in can uncover it.
 *
 * Pure, so it can be tested.
 */

/** Content warnings a writer can put on their own post, as Bluesky names them. */
export const SELF_LABELS = [
	{ val: 'sexual', name: 'Suggestive' },
	{ val: 'nudity', name: 'Nudity' },
	{ val: 'porn', name: 'Adult content' },
	{ val: 'graphic-media', name: 'Graphic media' }
] as const;

export type SelfLabel = (typeof SELF_LABELS)[number]['val'];

export type SelfLabels = {
	$type: 'com.atproto.label.defs#selfLabels';
	values: { val: string }[];
};

/** Warnings as a record keeps them. */
export const selfLabels = (vals: readonly string[]): SelfLabels => ({
	$type: 'com.atproto.label.defs#selfLabels',
	values: vals.map((val) => ({ val }))
});

/** The most labels the lexicon lets a record carry. */
const MOST = 10;

/** The warnings on a record someone wrote, from its `labels`; anything that isn't one is left out. */
export function warningsOf(v: unknown): string[] {
	if (!v || typeof v !== 'object') return [];
	const { $type, values } = v as Record<string, unknown>;
	if ($type !== 'com.atproto.label.defs#selfLabels' || !Array.isArray(values)) return [];
	return values.slice(0, MOST).flatMap((one: unknown) => {
		const val = one && typeof one === 'object' ? (one as Record<string, unknown>).val : null;
		return typeof val === 'string' && val && val.length <= 128 ? [val] : [];
	});
}

/** Names Bluesky used before for three of the labels, which old records and settings still have. */
const RENAMED: Readonly<Record<string, SelfLabel>> = {
	gore: 'graphic-media',
	nsfw: 'porn',
	suggestive: 'sexual'
};

const current = (val: string) => (Object.hasOwn(RENAMED, val) ? RENAMED[val] : val);

/** What a warning is called: Bluesky's name for one the site knows, else the label itself. */
export const warningName = (val: string) =>
	SELF_LABELS.find((label) => label.val === current(val))?.name ?? val.replace(/^!/, '');

/** Several warnings, as a person reads them. */
export const warningNames = (vals: readonly string[]) =>
	[...new Set(vals.map(warningName))].join(', ');

/** What someone has chosen for a kind of picture. */
export type Choice = 'show' | 'warn' | 'hide';

/** Someone's choices on Bluesky, as far as pictures here go. */
export type Choices = {
	/** Whether they have turned adult content on. */
	adult: boolean;
	/** What they chose for each kind, where they chose anything. */
	labels: Readonly<Partial<Record<SelfLabel, Choice>>>;
};

/** Each kind: whether it needs adult content turned on, and what Bluesky does with it by default. */
const KINDS: Readonly<Record<SelfLabel, { adult: boolean; usual: Choice }>> = {
	porn: { adult: true, usual: 'hide' },
	sexual: { adult: true, usual: 'warn' },
	'graphic-media': { adult: true, usual: 'warn' },
	nudity: { adult: false, usual: 'show' }
};

const isKind = (val: string): val is SelfLabel => Object.hasOwn(KINDS, val);

/** Whether a label is one of the four, by its name now or before. */
export const isContentLabel = (val: string) => isKind(current(val));

/** What someone's choices come to for one kind. */
export function choiceFor(kind: SelfLabel, choices: Choices): Choice {
	const { adult, usual } = KINDS[kind];
	if (adult && !choices.adult) return 'hide';
	return choices.labels[kind] ?? usual;
}

const CHOICE: Readonly<Record<string, Choice>> = {
	ignore: 'show',
	show: 'show',
	warn: 'warn',
	hide: 'hide'
};

/**
 * Someone's choices, from what `app.bsky.actor.getPreferences` answers. The
 * answer holds all their Bluesky settings; only these two kinds are looked
 * at, and nothing else is kept. A choice made for one moderation service
 * alone is left out, since it isn't about what writers say themselves.
 */
export function choicesFrom(answer: unknown): Choices {
	const list = (answer as { preferences?: unknown } | null)?.preferences;
	let adult = false;
	const now: Partial<Record<SelfLabel, Choice>> = {};
	const before: Partial<Record<SelfLabel, Choice>> = {};
	for (const one of Array.isArray(list) ? list : []) {
		if (!one || typeof one !== 'object') continue;
		const pref = one as Record<string, unknown>;
		if (pref.$type === 'app.bsky.actor.defs#adultContentPref') adult = pref.enabled === true;
		if (pref.$type !== 'app.bsky.actor.defs#contentLabelPref' || pref.labelerDid) continue;
		const { label, visibility } = pref;
		if (typeof label !== 'string' || typeof visibility !== 'string') continue;
		const kind = current(label);
		if (!isKind(kind) || !Object.hasOwn(CHOICE, visibility)) continue;
		(kind === label ? now : before)[kind] = CHOICE[visibility];
	}
	// Bluesky writes a choice under both names, and reads the older one last.
	return { adult, labels: { ...now, ...before } };
}

/** Who is looking: their DID, or null signed out, and their choices once they are known. */
export type Viewer = { did: string | null; choices: Choices | null };

/** What stands over pictures with a warning, for whoever is looking. */
export type Cover = {
	/** The warnings, as a person reads them. */
	says: string;
	/**
	 * Why it can't be lifted here, or null when it can: they are signed out,
	 * or have adult content turned off on Bluesky.
	 */
	shut: 'signed-out' | 'adult-off' | null;
	/** Whether they chose to have such things left out of lists. */
	leaveOut: boolean;
};

/**
 * What covers something with these labels for whoever is looking, or null
 * when nothing does. `by` is who posted it. A label the site doesn't know
 * covers too, since whoever wrote it meant something by it.
 */
export function coverFor(
	labels: readonly string[],
	viewer: Viewer,
	by: string | null = null
): Cover | null {
	const mine = by !== null && by === viewer.did;
	const over: string[] = [];
	let shut: Cover['shut'] = null;
	let leaveOut = false;
	for (const val of new Set(labels.map(current))) {
		if (!isKind(val)) {
			over.push(val);
			continue;
		}
		if (viewer.did === null) {
			// Signed out, only graphic pictures can be uncovered.
			over.push(val);
			if (val !== 'graphic-media') shut = 'signed-out';
			continue;
		}
		if (!viewer.choices) {
			over.push(val);
			continue;
		}
		const choice = choiceFor(val, viewer.choices);
		if (choice === 'show') continue;
		over.push(val);
		if (mine || choice !== 'hide') continue;
		leaveOut = true;
		if (KINDS[val].adult && !viewer.choices.adult) shut = 'adult-off';
	}
	return over.length ? { says: warningNames(over), shut, leaveOut } : null;
}

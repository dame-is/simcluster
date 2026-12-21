import { describe, expect, it } from 'vitest';
import {
	choiceFor,
	choicesFrom,
	coverFor,
	isContentLabel,
	SELF_LABELS,
	selfLabels,
	warningNames,
	warningsOf,
	type Choices,
	type Viewer
} from './labels.ts';

const ME = 'did:plc:me';
const KAI = 'did:plc:kai';
const signedOut: Viewer = { did: null, choices: null };
const notAsked: Viewer = { did: ME, choices: null };
const chose = (adult: boolean, labels: Choices['labels'] = {}): Viewer => ({
	did: ME,
	choices: { adult, labels }
});

const adultPref = (enabled: unknown) => ({
	$type: 'app.bsky.actor.defs#adultContentPref',
	enabled
});
const labelPref = (label: string, visibility: string, labelerDid?: string) => ({
	$type: 'app.bsky.actor.defs#contentLabelPref',
	label,
	visibility,
	...(labelerDid ? { labelerDid } : {})
});

describe('warnings on a record', () => {
	it('reads back what it writes', () => {
		expect(warningsOf(selfLabels(['sexual', 'graphic-media']))).toEqual([
			'sexual',
			'graphic-media'
		]);
	});

	it('takes nothing from anything else', () => {
		for (const bad of [
			null,
			'porn',
			['porn'],
			{ values: [{ val: 'porn' }] },
			{ $type: 'com.atproto.label.defs#selfLabels', values: 'porn' },
			{
				$type: 'com.atproto.label.defs#selfLabels',
				values: [null, 'porn', { val: 3 }, { val: '' }]
			},
			{ $type: 'com.atproto.label.defs#selfLabels', values: [{ val: 'x'.repeat(129) }] }
		])
			expect(warningsOf(bad)).toEqual([]);
	});

	it('takes ten at most, as the lexicon does', () => {
		const many = selfLabels(Array.from({ length: 30 }, (_, i) => `label-${i}`));
		expect(warningsOf(many)).toHaveLength(10);
	});

	it('names them as Bluesky does, each once, and by their older names too', () => {
		expect(warningNames(['porn', 'nsfw', 'gore'])).toBe('Adult content, Graphic media');
		expect(warningNames(['spoiler'])).toBe('spoiler');
		// A label can be called anything, so nothing an object has by itself counts as one.
		expect(warningNames(['constructor'])).toBe('constructor');
		expect(isContentLabel('constructor')).toBe(false);
		expect(isContentLabel('gore')).toBe(true);
	});
});

describe('someone’s choices on Bluesky', () => {
	it('are Bluesky’s own where they have made none: adult content is off', () => {
		for (const nothing of [null, {}, { preferences: [] }, { preferences: 'x' }])
			expect(choicesFrom(nothing)).toEqual({ adult: false, labels: {} });
	});

	it('are read from their settings, and nothing else is', () => {
		const choices = choicesFrom({
			preferences: [
				adultPref(true),
				labelPref('porn', 'warn'),
				labelPref('nudity', 'hide'),
				labelPref('graphic-media', 'ignore'),
				// Made for one moderation service, about its own labels.
				labelPref('sexual', 'hide', 'did:plc:labeler'),
				labelPref('spider', 'hide'),
				labelPref('sexual', 'sideways'),
				{ $type: 'app.bsky.actor.defs#mutedWordsPref', items: [{ value: 'secret' }] },
				null
			]
		});
		expect(choices).toEqual({
			adult: true,
			labels: { porn: 'warn', nudity: 'hide', 'graphic-media': 'show' }
		});
	});

	it('are read under the older names too, which Bluesky reads last', () => {
		const choices = choicesFrom({
			preferences: [adultPref(true), labelPref('gore', 'hide'), labelPref('graphic-media', 'warn')]
		});
		expect(choices.labels).toEqual({ 'graphic-media': 'hide' });
	});

	it('count adult content as on only when it says so', () => {
		expect(choicesFrom({ preferences: [adultPref('yes')] }).adult).toBe(false);
	});

	it('come to Bluesky’s usual ones for a kind left alone', () => {
		const on: Choices = { adult: true, labels: {} };
		expect(SELF_LABELS.map(({ val }) => [val, choiceFor(val, on)])).toEqual([
			['sexual', 'warn'],
			['nudity', 'show'],
			['porn', 'hide'],
			['graphic-media', 'warn']
		]);
	});

	it('don’t matter for the adult kinds while adult content is off', () => {
		const off: Choices = { adult: false, labels: { sexual: 'show', nudity: 'warn' } };
		expect(choiceFor('sexual', off)).toBe('hide');
		expect(choiceFor('graphic-media', off)).toBe('hide');
		// Nudity isn't one of the adult kinds, on Bluesky.
		expect(choiceFor('nudity', off)).toBe('warn');
	});
});

describe('what covers pictures', () => {
	it('is nothing, without a warning', () => {
		for (const viewer of [signedOut, notAsked, chose(false)])
			expect(coverFor([], viewer, KAI)).toBeNull();
	});

	it('is a cover to lift, for someone signed in whose choices aren’t known', () => {
		for (const { val, name } of SELF_LABELS)
			expect(coverFor([val], notAsked, KAI)).toEqual({ says: name, shut: null, leaveOut: false });
	});

	it('can’t be lifted signed out, but for graphic pictures', () => {
		expect(coverFor(['nudity'], signedOut, KAI)?.shut).toBe('signed-out');
		expect(coverFor(['graphic-media'], signedOut, KAI)?.shut).toBeNull();
		expect(coverFor(['graphic-media', 'sexual'], signedOut, KAI)?.shut).toBe('signed-out');
	});

	it('is what they chose: shown, covered, or left out of lists', () => {
		const viewer = chose(true, { sexual: 'show', nudity: 'warn', 'graphic-media': 'hide' });
		expect(coverFor(['sexual'], viewer, KAI)).toBeNull();
		expect(coverFor(['nudity'], viewer, KAI)).toMatchObject({ shut: null, leaveOut: false });
		// Left out of lists, and there to uncover from a link: they turned adult content on.
		expect(coverFor(['graphic-media'], viewer, KAI)).toMatchObject({ shut: null, leaveOut: true });
	});

	it('names only what covers it, when some of its warnings are ones they chose to see', () => {
		const viewer = chose(true, { sexual: 'show', 'graphic-media': 'warn' });
		expect(coverFor(['sexual', 'graphic-media'], viewer, KAI)?.says).toBe('Graphic media');
	});

	it('is left out and can’t be lifted while adult content is off, whatever else they chose', () => {
		const viewer = chose(false, { sexual: 'show' });
		expect(coverFor(['sexual'], viewer, KAI)).toEqual({
			says: 'Suggestive',
			shut: 'adult-off',
			leaveOut: true
		});
	});

	it('never leaves out what they posted, or keeps it from them', () => {
		expect(coverFor(['porn'], chose(false), ME)).toEqual({
			says: 'Adult content',
			shut: null,
			leaveOut: false
		});
	});

	it('covers a label the site doesn’t know, whatever they chose', () => {
		expect(coverFor(['spoiler'], chose(true), KAI)).toEqual({
			says: 'spoiler',
			shut: null,
			leaveOut: false
		});
	});
});

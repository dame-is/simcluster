import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	dismissedAhead,
	dismissedOf,
	joinDismissed,
	MOST_DISMISSED,
	readDismissed
} from './dismissed.ts';
import { counts, FILTERS, shows, unread, type Note } from './notes.ts';

/** Announcements someone has dismissed: the list of them (./dismissed.ts), and how the browser keeps it (./dismissed.svelte.ts). */

const uri = (rkey: string, did = 'did:plc:announcer') =>
	`at://${did}/net.simcluster.announcement/${rkey}`;

describe('what a dismissed announcement still shows in', () => {
	const note: Note = {
		id: `announcement ${uri('3a')}`,
		source: 'announcement',
		kind: 'announcement',
		at: 100,
		who: [],
		count: 1,
		verb: 'announced',
		personal: true
	};
	const gone: Note = { ...note, dismissed: true };

	it('is the list of announcements, and no other', () => {
		expect(FILTERS.filter((filter) => shows(filter, note))).toEqual([
			'all',
			'simcluster',
			'announcements'
		]);
		expect(FILTERS.filter((filter) => shows(filter, gone))).toEqual(['announcements']);
	});

	it('is not the number on the bell', () => {
		expect(counts(note)).toBe(true);
		expect(counts(gone)).toBe(false);
		expect(unread([note], 0)).toBe(1);
		expect(unread([gone], 0)).toBe(0);
	});
});

describe('the list', () => {
	it('is read when it is one, without what is not an announcement', () => {
		expect(
			dismissedOf([
				uri('3a'),
				uri('3b'),
				uri('3a'),
				7,
				null,
				'3a',
				'at://did:plc:announcer/app.bsky.feed.post/3a',
				`${uri('3a')}/more`,
				uri('3c', 'did:web:mods.example')
			])
		).toEqual([uri('3c', 'did:web:mods.example'), uri('3b'), uri('3a')]);
		expect(dismissedOf('3a')).toBeUndefined();
		expect(dismissedOf({ 0: uri('3a') })).toBeUndefined();
		expect(readDismissed(null)).toEqual([]);
		expect(readDismissed('not json')).toEqual([]);
		expect(readDismissed(JSON.stringify([uri('3a')]))).toEqual([uri('3a')]);
	});

	it('is put together with another, and says when it has more', () => {
		expect(joinDismissed([uri('3a')], [uri('3b'), uri('3a')])).toEqual([uri('3b'), uri('3a')]);
		expect(joinDismissed(undefined, [uri('3a')])).toEqual([uri('3a')]);
		expect(joinDismissed([uri('3a')], undefined)).toEqual([uri('3a')]);
		expect(dismissedAhead([uri('3a')], undefined)).toBe(true);
		expect(dismissedAhead([uri('3a')], [uri('3b')])).toBe(true);
		expect(dismissedAhead([uri('3a')], [uri('3b'), uri('3a')])).toBe(false);
		expect(dismissedAhead([], [uri('3b')])).toBe(false);
	});

	it('lets the oldest go once it is full, and does not ask for them again', () => {
		const many = Array.from({ length: MOST_DISMISSED + 5 }, (_, i) =>
			uri(`3${String(i).padStart(4, '0')}`)
		);
		const kept = dismissedOf(many)!;
		expect(kept).toHaveLength(MOST_DISMISSED);
		expect(kept[0]).toBe(many.at(-1));
		expect(kept).not.toContain(many[0]);
		expect(dismissedAhead([many[0]], kept)).toBe(false);
	});
});

describe('kept in the browser', () => {
	const KEY = 'simcluster:announcements-dismissed:did:plc:me';
	const kept = new Map<string, string>();
	let listeners: ((event: { key: string }) => void)[] = [];

	beforeEach(() => {
		vi.resetModules();
		kept.clear();
		listeners = [];
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => kept.get(key) ?? null,
			setItem: (key: string, value: string) => void kept.set(key, value)
		});
		vi.stubGlobal('window', {
			addEventListener: (_: string, tell: (event: { key: string }) => void) => listeners.push(tell)
		});
	});
	afterEach(() => void vi.unstubAllGlobals());

	it('is each account’s own, and nobody’s signed out', async () => {
		const { dismissed } = await import('./dismissed.svelte.ts');
		dismissed.add(uri('3a'));
		expect(dismissed.uris).toEqual([]);
		dismissed.use('did:plc:me');
		dismissed.add(uri('3a'));
		expect(dismissed.uris).toEqual([uri('3a')]);
		dismissed.use('did:plc:other');
		expect(dismissed.uris).toEqual([]);
		dismissed.use('did:plc:me');
		expect(dismissed.uris).toEqual([uri('3a')]);
		dismissed.use(null);
		expect(dismissed.uris).toEqual([]);
	});

	it('is sent to the account when something is dismissed, and not when it is heard from there', async () => {
		const { dismissed } = await import('./dismissed.svelte.ts');
		const sent: string[][] = [];
		dismissed.keepWith((uris) => sent.push(uris));
		dismissed.use('did:plc:me');
		dismissed.add(uri('3a'));
		dismissed.add(uri('3a'));
		dismissed.take([uri('3b')]);
		expect(dismissed.uris).toEqual([uri('3b'), uri('3a')]);
		expect(sent).toEqual([[uri('3a')]]);
		expect(readDismissed(kept.get(KEY)!)).toEqual([uri('3b'), uri('3a')]);
	});

	it('is shared by the browser’s tabs, and neither undoes the other', async () => {
		const { dismissed } = await import('./dismissed.svelte.ts');
		dismissed.use('did:plc:me');
		dismissed.add(uri('3a'));
		kept.set(KEY, JSON.stringify([uri('3b')]));
		for (const tell of listeners) tell({ key: KEY });
		expect(dismissed.uris).toEqual([uri('3b'), uri('3a')]);
		kept.set(KEY, JSON.stringify([uri('3c')]));
		dismissed.add(uri('3d'));
		expect(readDismissed(kept.get(KEY)!)).toEqual([uri('3d'), uri('3c'), uri('3b'), uri('3a')]);
	});
});

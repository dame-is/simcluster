import { describe, expect, it } from 'vitest';
import { GROUP } from '#lib/atproto/config.ts';
import { REPO_URL } from '#lib/site.ts';
import { freshDraft, isForSite, placeLine, seedInput, SITE_REPO, SITE_SUBJECT } from './draft.ts';
import { parseSubject, records, SEED } from './kit.js';

const ask = (draft: Parameters<typeof seedInput>[0]) => records.seed(seedInput(draft, GROUP.did));

describe('a suggestion for the site', () => {
	it('points at the site’s own repository, as a project that works and is still changing', () => {
		const rec = ask({ ...freshDraft('site'), title: 'Pin a thread in the Forum' });
		expect(rec.subject).toEqual(parseSubject(REPO_URL));
		expect(rec.subject).toEqual({
			$type: `${SEED}#repo`,
			url: 'https://github.com/dame-is/simcluster',
			forge: 'github',
			name: 'dame-is/simcluster'
		});
		expect(rec.stage).toBe('young');
		expect(rec.audience).toEqual({ $type: `${SEED}#group`, group: GROUP.did });
		expect(rec.owner).toBeUndefined();
	});

	it('says which part of the site it’s about, after what was written', () => {
		const rec = ask({
			...freshDraft('site'),
			title: 'Ranked polls on phones',
			spec: 'The handles are hard to grab.',
			place: 'polls'
		});
		expect(rec.spec).toBe(
			'The handles are hard to grab.\n\nWhere on the site: the Polls room, at /polls.'
		);
		expect(ask({ ...freshDraft('site'), title: 'Hi', place: 'home' }).spec).toBe(
			'Where on the site: Home, at /.'
		);
		expect(placeLine('')).toBe('');
		expect(placeLine('nowhere')).toBe('');
	});

	it('ignores a subject left over from a project', () => {
		const rec = ask({
			...freshDraft('site'),
			title: 'Hi',
			subject: parseSubject('https://github.com/kai/garden')
		});
		expect(rec.subject).toEqual(SITE_SUBJECT);
	});
});

describe('isForSite', () => {
	it('knows the site’s repository and its issues, whatever the case', () => {
		expect(SITE_REPO).toBe('dame-is/simcluster');
		expect(isForSite(SITE_SUBJECT)).toBe(true);
		expect(isForSite(parseSubject('https://github.com/dame-is/simcluster/issues/12'))).toBe(true);
		expect(isForSite(parseSubject('https://github.com/Dame-Is/SimCluster'))).toBe(true);
	});

	it('leaves everything else out', () => {
		expect(isForSite(parseSubject('https://github.com/dame-is/simcluster-fork'))).toBe(false);
		expect(isForSite(parseSubject('https://tangled.org/dame.is/simcluster'))).toBe(false);
		expect(isForSite(null)).toBe(false);
		expect(isForSite(undefined)).toBe(false);
	});
});

describe('a project', () => {
	it('keeps the repo or issue picked, and how far along it is', () => {
		const subject = parseSubject('https://github.com/kai/garden/issues/3');
		const rec = ask({
			...freshDraft('project'),
			title: 'Dark mode',
			subject,
			stage: 'established',
			size: 'small',
			tests: 'required',
			families: ['claude'],
			level: 'frontier',
			tags: 'css, themes',
			notes: 'No new dependencies.'
		});
		expect(rec.subject).toEqual(subject);
		expect(rec.stage).toBe('established');
		expect(rec.size).toBe('small');
		expect(rec.tags).toEqual(['css', 'themes']);
		expect(rec.wants).toEqual({
			families: ['claude'],
			level: 'frontier',
			tests: 'required',
			notes: 'No new dependencies.'
		});
	});
});

describe('an idea', () => {
	it('has no repo, and says whose it will be', () => {
		const rec = ask({
			...freshDraft('idea'),
			title: 'A seating chart that shuffles itself',
			subject: parseSubject('https://github.com/kai/garden'),
			owner: 'requester'
		});
		expect(rec.subject).toBeUndefined();
		expect(rec.stage).toBeUndefined();
		expect(rec.owner).toBe('requester');
	});

	it('given away, can go to several helpers and asks nothing about how it’s done', () => {
		const draft = freshDraft('idea');
		expect(draft.parallel).toBe(true);
		const rec = ask({
			...draft,
			title: 'A seating chart',
			families: ['gpt'],
			tests: 'required',
			notes: 'Works on a phone.'
		});
		expect(rec.owner).toBe('helper');
		expect(rec.parallel).toBe(true);
		expect(rec.wants).toEqual({ notes: 'Works on a phone.' });
	});
});

it('a draft with no title is refused in Rainshare’s words', () => {
	expect(() => ask(freshDraft('site'))).toThrow(/Give it a title/);
});

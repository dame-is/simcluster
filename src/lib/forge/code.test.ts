import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	cloneCommand,
	crumbs,
	decodeText,
	githubPages,
	isPicture,
	join,
	linesOf,
	messageOf,
	parentOf,
	shortHash,
	sizeName,
	sortEntries,
	tangledPages
} from './code.ts';
import { issueOf, partsOf, textOf } from './tangled.ts';

describe('the files', () => {
	it('puts folders first, then files, in order of name', () => {
		const sorted = sortEntries([
			{ name: 'README.md', mode: '0100644' },
			{ name: 'src', mode: '0040000' },
			{ name: '.github', mode: '0040000' },
			{ name: 'file10.ts', mode: '0100644' },
			{ name: 'file2.ts', mode: '0100644' },
			{ name: 'LICENSE', mode: '0100644' }
		]);
		expect(sorted.map((e) => e.name)).toEqual([
			'.github',
			'src',
			'file2.ts',
			'file10.ts',
			'LICENSE',
			'README.md'
		]);
	});

	it('finds its way along a path', () => {
		expect(join('', 'src')).toBe('src');
		expect(join('src', 'lib')).toBe('src/lib');
		expect(parentOf('src/lib/rooms.ts')).toBe('src/lib');
		expect(parentOf('README.md')).toBe('');
		expect(crumbs('src/lib/rooms.ts')).toEqual([
			{ name: 'src', path: 'src' },
			{ name: 'lib', path: 'src/lib' },
			{ name: 'rooms.ts', path: 'src/lib/rooms.ts' }
		]);
	});

	it('says how big a file is in a few characters', () => {
		expect(sizeName(1)).toBe('1 byte');
		expect(sizeName(334)).toBe('334 bytes');
		expect(sizeName(1061)).toBe('1.1 KB');
		expect(sizeName(51922)).toBe('52 KB');
		expect(sizeName(3_400_000)).toBe('3.4 MB');
	});

	it('tells text from what is not', () => {
		expect(decodeText(new TextEncoder().encode('héllo\n'))).toBe('héllo\n');
		expect(decodeText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1]))).toBeNull();
		expect(decodeText(new Uint8Array([0xff, 0xfe, 0x41]))).toBeNull();
		expect(isPicture('static/mark.PNG')).toBe(true);
		expect(isPicture('favicon.svg')).toBe(false);
	});

	it('splits text into lines without an empty last one', () => {
		expect(linesOf('a\nb\n')).toEqual(['a', 'b']);
		expect(linesOf('a\r\nb')).toEqual(['a', 'b']);
		expect(linesOf('')).toEqual(['']);
	});
});

describe('a change', () => {
	it('splits its message, leaving the trailers aside', () => {
		const m = messageOf(
			'Pins: lines in the chat\n\nA pin is a label.\n\nCo-Authored-By: Someone <a@b.c>\nClaude-Session: https://example.com/s\n'
		);
		expect(m.title).toBe('Pins: lines in the chat');
		expect(m.body).toBe('A pin is a label.');
		expect(m.trailers).toEqual([
			'Co-Authored-By: Someone <a@b.c>',
			'Claude-Session: https://example.com/s'
		]);
	});

	it('keeps a last paragraph that only looks like a trailer when it is part of the text', () => {
		const m = messageOf('Fix it\n\nThe floor:\nNote: the map moved');
		expect(m.body).toBe('The floor:\nNote: the map moved');
		expect(m.trailers).toEqual([]);
	});

	it('has a short name', () => {
		expect(shortHash('9fbf85d028fbc26665f672b2ee7f3caef1a71f67')).toBe('9fbf85d');
	});
});

describe('the pages elsewhere', () => {
	const page = 'https://tangled.org/simcluster.net/simcluster';
	const at = tangledPages(page, 'main');

	it('points at the same thing on Tangled', () => {
		expect(at.tree('')).toBe(page);
		expect(at.tree('src/lib')).toBe(`${page}/tree/main/src/lib`);
		expect(at.blob('src/routes/+page.svelte')).toBe(`${page}/blob/main/src/routes/%2Bpage.svelte`);
		expect(at.issue('3mabc')).toBe(`${page}/issues/3mabc`);
		expect(cloneCommand(page)).toBe(`git clone ${page}`);
	});

	it('points at the same folder and file on GitHub', () => {
		const github = 'https://github.com/dame-is/simcluster';
		const there = githubPages(github, 'main');
		expect(there.tree('')).toBe(github);
		expect(there.tree('src/lib')).toBe(`${github}/tree/main/src/lib`);
		expect(there.blob('src/app.css')).toBe(`${github}/blob/main/src/app.css`);
	});
});

describe('what Tangled answers', () => {
	it('reads an address', () => {
		expect(partsOf('at://did:plc:6gj2qshlv56npwpdjeeg5d7k/org.tangled.track.ticket/3mx')).toEqual({
			did: 'did:plc:6gj2qshlv56npwpdjeeg5d7k',
			collection: 'org.tangled.track.ticket',
			key: '3mx'
		});
		expect(partsOf('https://example.com')).toBeNull();
	});

	it('reads markdown fields, old and new', () => {
		expect(textOf({ $type: 'org.tangled.markup.markdown#inline', text: 'Hi' })).toBe('Hi');
		expect(textOf('plain')).toBe('plain');
		expect(textOf(undefined)).toBe('');
	});

	it('reads an issue as the index lists it, and leaves out pull requests', () => {
		const item = {
			uri: 'at://did:plc:repo/org.tangled.track.ticket/3mx',
			cid: 'bafy',
			author: 'did:plc:someone',
			state: 'open',
			commentCount: 2,
			value: {
				$type: 'org.tangled.track.ticket',
				title: { $type: 'org.tangled.markup.markdown#inline', text: 'The chat jumps' },
				body: { $type: 'org.tangled.markup.markdown', text: 'On a phone.' },
				state: 'open',
				createdAt: '2026-12-21T08:00:00Z'
			}
		};
		expect(issueOf(item)).toEqual({
			uri: item.uri,
			cid: 'bafy',
			key: '3mx',
			title: 'The chat jumps',
			body: 'On a phone.',
			state: 'open',
			author: 'did:plc:someone',
			createdAt: '2026-12-21T08:00:00Z',
			comments: 2
		});
		expect(issueOf({ ...item, value: { ...item.value, targetBranch: 'main' } })).toBeNull();
		expect(issueOf({ ...item, state: 'closed' })?.state).toBe('closed');
		expect(issueOf(null)).toBeNull();
	});
});

describe('starting the site on your own computer', () => {
	it('asks for the Node that package.json does, in the room and in the README', () => {
		const { engines } = JSON.parse(readFileSync('package.json', 'utf8')) as {
			engines: { node: string };
		};
		const says = `You need Node ${engines.node.replace('>=', '')} or newer.`;
		for (const file of ['src/lib/forge/WaysIn.svelte', 'README.md']) {
			expect(readFileSync(file, 'utf8'), file).toContain(says);
		}
	});
});

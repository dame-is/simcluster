import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { british, checked, problems } from './writing.ts';

describe('problems', () => {
	it('finds an em dash in prose, and says what to use', () => {
		expect(problems('docs/feed.md', 'The Feed — live.')).toEqual([
			{
				line: 1,
				column: 10,
				found: '\u2014',
				fix: 'an em dash: use a comma, a colon, a full stop or brackets instead'
			}
		]);
	});

	it('finds one in a comment, and says how to draw a divider', () => {
		const [first] = problems(
			'src/lib/x.ts',
			'const a = 1;\n// \u2014\u2014\u2014 The plinth \u2014\u2014\u2014'
		);
		expect(first.line).toBe(2);
		expect(first.fix).toContain('──');
	});

	it('finds one written as an entity or an escape', () => {
		expect(problems('src/app.html', '<p>a &mdash; b</p>')).toHaveLength(1);
		expect(problems('src/lib/x.ts', "const gap = '\\u2014';")).toHaveLength(1);
	});

	it('finds American spellings in Markdown prose, with the British ones', () => {
		const found = problems('README.md', 'Colors, the behavior of a centered gray disc.');
		expect(found.map((p) => p.found)).toEqual(['Colors', 'behavior', 'centered', 'gray']);
		expect(found[0].fix).toBe('American spelling: write "Colours"');
		expect(found.map((p) => p.column)).toEqual([1, 13, 27, 36]);
	});

	it('leaves code, addresses and fenced blocks in Markdown alone', () => {
		const text = [
			'The `color` token, and [the docs](https://example.com/color).',
			'```css',
			'a { color: gray; text-align: center }',
			'```',
			'See https://example.com/favorite or <https://example.com/gray>.'
		].join('\n');
		expect(problems('docs/x.md', text)).toEqual([]);
	});

	it('leaves names that only start like an American word', () => {
		expect(problems('README.md', 'The grayscale palette, and colourful centres.')).toEqual([]);
	});

	it('checks spelling in Markdown only, where CSS words are not prose', () => {
		expect(problems('src/lib/x.svelte', 'a { color: gray; text-align: center }')).toEqual([]);
	});
});

describe('british', () => {
	it('keeps the case and the ending', () => {
		expect(british('Colors')).toBe('Colours');
		expect(british('behavioral')).toBe('behavioural');
		expect(british('favorites')).toBe('favourites');
		expect(british('Gray')).toBe('Grey');
	});

	it('drops the e of centre before -ed and -ing', () => {
		expect(british('centered')).toBe('centred');
		expect(british('centering')).toBe('centring');
		expect(british('centers')).toBe('centres');
	});
});

describe('checked', () => {
	it('holds what people here write to the rules', () => {
		for (const path of [
			'README.md',
			'docs/atproto.md',
			'src/lib/place.ts',
			'src/routes/about/+page.svelte',
			'src/app.html',
			'scripts/gather-landmarks.ts',
			'consumer/lib/parse.ts',
			'lexicons/net/simcluster/vote.json',
			'.github/workflows/site.yml'
		]) {
			expect(checked(path), path).toBe(true);
		}
	});

	it('leaves out tests, migrations, and what is generated, copied in or gathered', () => {
		for (const path of [
			'src/lib/listening/plays.test.ts',
			'consumer/sql/001_simcluster.sql',
			'src/lib/lexicons/net/simcluster/vote.ts',
			'src/palettes.css',
			'src/lib/rainshare/kit.js',
			'src/lib/bluesky/fixtures/records.json',
			'static/graph/simcluster.json',
			'package-lock.json',
			'node_modules/svelte/README.md',
			'src/lib/assets/favicon.svg'
		]) {
			expect(checked(path), path).toBe(false);
		}
	});
});

/**
 * The repository's files, by their paths from its root: those git knows of
 * and those it would take, or, without git, every file under the root.
 */
function files(): string[] {
	try {
		const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
			encoding: 'utf8',
			maxBuffer: 16 * 1024 * 1024
		});
		return out.split('\n').filter((path) => path && existsSync(path));
	} catch {
		const all: string[] = [];
		const walk = (dir: string) => {
			for (const name of readdirSync(dir || '.')) {
				if (name === '.git' || name === 'node_modules') continue;
				const path = dir ? join(dir, name) : name;
				if (statSync(path).isDirectory()) walk(path);
				else all.push(path);
			}
		};
		walk('');
		return all;
	}
}

describe('the repository', () => {
	it('keeps to the rules for how its words are written', () => {
		const broken: string[] = [];
		for (const path of files().filter(checked)) {
			for (const p of problems(path, readFileSync(path, 'utf8'))) {
				broken.push(`${path}:${p.line}:${p.column} ${p.fix} (found "${p.found}")`);
			}
		}
		expect(broken, `\n${broken.join('\n')}\n`).toEqual([]);
	});
});

import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './kit.js';
import { markdown, ownTags } from './markdown.ts';

const ASK = `# What is wanted

A **bold** word, an _easy_ one, \`code\` & "quotes", 1 < 2,
https://example.com/a?b=1&c='2' and [a link](https://example.com/).

- [ ] to do
- [x] done

1. first

> said before

\`\`\`html
<p class="x">as it is</p>
\`\`\``;

describe('markdown', () => {
	it('is what Rainshare’s renderer writes', () => {
		expect(markdown(ASK)).toBe(renderMarkdown(ASK));
		expect(markdown(ASK).match(/<\w+/g)).toEqual(
			expect.arrayContaining(['<h3', '<p', '<br', '<strong', '<em', '<code', '<a', '<ul', '<li'])
		);
		expect(markdown(ASK)).toMatch(/<span class="rs-box".*<ol>.*<blockquote>.*<pre><code>&lt;p/s);
	});

	it('links an address with code right after it', () => {
		const link = (to: string, words: string) =>
			`<a href="${to}" target="_blank" rel="noopener nofollow ugc">${words}</a>`;
		expect(markdown('https://example.com/`id`, [x](https://example.com/`a b`)')).toBe(
			`<p>${link('https://example.com/id', 'https://example.com/<code>id</code>')}, ${link('https://example.com/a%20b', 'x')}</p>`
		);
	});

	it('shows any other tag as text', () => {
		expect(ownTags('<p>a <b>b</b></p>')).toBe('<p>a &lt;b>b&lt;/b></p>');
		expect(ownTags('<p class="x">a</p>')).toBe('&lt;p class="x">a</p>');
		expect(ownTags('<a href="/polls">a</a>')).toBe('&lt;a href="/polls">a</a>');
		expect(ownTags('a <')).toBe('a &lt;');
	});
});

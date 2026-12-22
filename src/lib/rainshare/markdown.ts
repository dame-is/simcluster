/**
 * An ask's Markdown as HTML for the Rainshare room (src/routes/rainshare).
 * Rainshare's own renderer (./kit.js) writes it, and only the tags it writes
 * are set as tags: anything else shows as the text it is.
 */

import { renderMarkdown } from './kit.js';

const LINK = 'a href="https?:\\/\\/[^\\s"<>]*" target="_blank" rel="noopener nofollow ugc"';
const BOX = 'span class="rs-box" role="img" aria-label="(?:To do|Done)"';
const PLAIN = 'p|ul|ol|li|h[3-6]|pre|code|blockquote|strong|em';

/** A < that doesn't begin one of those tags, whole. */
const STRAY = new RegExp(`<(?!(?:${PLAIN}|br|${LINK}|${BOX}|\\/(?:${PLAIN}|a|span))>)`, 'g');

/** Leave only the renderer's own tags as tags. */
export const ownTags = (html: string) => html.replace(STRAY, '&lt;');

/**
 * A link's address. Where `code` was written right after it, the renderer
 * leaves the code's own tags inside, and the link would show as text.
 */
const ADDRESS = /<a href="((?:[^"<]|<\/?code>)*)"/g;
const plain = (_: string, to: string) =>
	`<a href="${to.replace(/<\/?code>/g, '').replace(/\s/g, '%20')}"`;

export const markdown = (text: string) => ownTags(renderMarkdown(text).replace(ADDRESS, plain));

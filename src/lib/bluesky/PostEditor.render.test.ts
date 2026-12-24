import { render } from 'svelte/server';
import { SvelteMap } from 'svelte/reactivity';
import { describe, expect, it } from 'vitest';
import PostEditor from './PostEditor.svelte';
import { PostState } from './post-state.svelte.ts';

/**
 * One post's box as drawn. Its picture button is a drawing with no words to
 * see, so what a screen reader is told of it, and of which post in a thread
 * each tool belongs to, is held here.
 */

const written = (text = '') => new PostState({ text, pictures: [], labels: [], dismissed: [] });

const drawn = (props: Record<string, unknown> = {}) =>
	render(PostEditor, {
		props: {
			post: written(),
			dids: new SvelteMap<string, string | null>(),
			lang: 'en',
			onsend: () => {},
			...props
		}
	}).body;

/** The words in the markup, without the tags and the comments Svelte leaves between them. */
const words = (body: string) =>
	body
		.replace(/<!--.*?-->/gs, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');

describe('a post by itself', () => {
	it('names its picture button, which shows only a drawing', () => {
		const body = drawn();
		expect(body).toMatch(/<button[^>]*title="Add pictures"/);
		expect(words(body)).toContain(' Add pictures ');
		expect(words(body)).not.toContain('Add pictures to');
	});

	it('has nothing to take it out with', () => {
		expect(words(drawn())).not.toContain('Take out');
	});

	it('ties the count to the field it counts', () => {
		const body = drawn({ post: written('hello') });
		const [, id] = body.match(/aria-describedby="([^"]+)"/) ?? [];
		expect(id).toBeTruthy();
		expect(body).toContain(`id="${id}"`);
		expect(words(body)).toContain('5/300 characters');
	});
});

describe('a post in a thread', () => {
	const body = drawn({ index: 1, count: 3, onremove: () => {} });

	it('says which post the pictures are for', () => {
		expect(words(body)).toContain('Add pictures to post 2 of 3');
	});

	it('says which post Take out takes out', () => {
		expect(words(body)).toContain('Take out post 2 of 3');
	});

	it('labels its field by its place', () => {
		expect(words(body)).toContain('Post 2 of 3');
	});
});

it('has no picture button in an edit, where pictures can’t change', () => {
	const body = drawn({ editing: true });
	expect(body).not.toContain('type="file"');
	expect(words(body)).not.toContain('Add pictures');
});

it('puts what it has to say about a mention under the box, after the tools', () => {
	const dids = new SvelteMap<string, string | null>([['nobody.test', null]]);
	const body = words(drawn({ post: written('hello @nobody.test'), dids }));
	expect(body).toContain('No account was found for @nobody.test');
	expect(body.indexOf('characters')).toBeLessThan(body.indexOf('No account was found'));
});

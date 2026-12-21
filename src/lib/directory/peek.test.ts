import { afterEach, describe, expect, it } from 'vitest';
import { opens, peek } from './peek.svelte.ts';

/** Just enough of an element for the attachment: it hears presses and says what it is. */
function element(localName: 'a' | 'button' | 'span'): HTMLElement {
	return Object.assign(new EventTarget(), { localName }) as unknown as HTMLElement;
}

type Keys = Partial<Record<'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey', boolean>>;

/** A press as a browser makes one: the pointer goes down, then the click. */
function press(node: HTMLElement, keys: Keys = {}): Event {
	node.dispatchEvent(new Event('pointerdown'));
	const click = Object.assign(new Event('click', { cancelable: true }), {
		button: 0,
		metaKey: false,
		ctrlKey: false,
		shiftKey: false,
		altKey: false,
		...keys
	});
	node.dispatchEvent(click);
	return click;
}

describe('opens', () => {
	afterEach(() => peek.close());

	it('opens the card for the person, hung from what was pressed', () => {
		const name = element('button');
		opens('did:plc:ada', 'Ada')(name);
		const click = press(name);
		expect(peek.for).toEqual({ did: 'did:plc:ada', name: 'Ada', anchor: name });
		expect(peek.openFrom(name)).toBe(true);
		expect(click.defaultPrevented).toBe(true);
	});

	it('puts the card away when what opened it is pressed again', () => {
		const name = element('button');
		opens('did:plc:ada', 'Ada')(name);
		press(name);
		press(name);
		expect(peek.for).toBeNull();
	});

	it('still puts it away when the press outside it shut it first', () => {
		const name = element('button');
		opens('did:plc:ada', 'Ada')(name);
		press(name);
		// The browser shuts a popover between the pointer going down and the click.
		name.dispatchEvent(new Event('pointerdown'));
		peek.close();
		name.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { button: 0 }));
		expect(peek.for).toBeNull();
	});

	it('moves to whoever else is pressed', () => {
		const ada = element('button');
		const grace = element('a');
		opens('did:plc:ada', 'Ada')(ada);
		opens('did:plc:grace', 'Grace')(grace);
		press(ada);
		press(grace);
		expect(peek.for?.did).toBe('did:plc:grace');
		expect(peek.openFrom(ada)).toBe(false);
	});

	it('leaves a link to the browser for a press with a modifier key', () => {
		const mention = element('a');
		opens('did:plc:ada', 'Ada')(mention);
		for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) {
			const click = press(mention, { [key]: true });
			expect(click.defaultPrevented).toBe(false);
			expect(peek.for).toBeNull();
		}
	});

	it('opens from a button whatever keys are held, since a button goes nowhere else', () => {
		const name = element('button');
		opens('did:plc:ada', 'Ada')(name);
		press(name, { shiftKey: true });
		expect(peek.for?.did).toBe('did:plc:ada');
	});

	it('leaves alone a press something else has already taken', () => {
		const name = element('button');
		// Heard first, as the list of apps for a Bluesky link would be (src/lib/clients/LinkPicker.svelte).
		name.addEventListener('click', (event) => event.preventDefault());
		opens('did:plc:ada', 'Ada')(name);
		press(name);
		expect(peek.for).toBeNull();
	});

	it('stops hearing presses once it is taken off', () => {
		const name = element('button');
		const off = opens('did:plc:ada', 'Ada')(name);
		if (typeof off === 'function') off();
		press(name);
		expect(peek.for).toBeNull();
	});
});

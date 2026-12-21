import type { Attachment } from 'svelte/attachments';

/**
 * The small card that opens from someone's name: their card from the
 * Directory, with the way to their page there and to their profile in the
 * app the visitor reads Bluesky with (./Peek.svelte). There is one for the
 * whole site, drawn by the layout, and whatever names someone opens it
 * beside itself, as the reactions' picker is opened (src/lib/talk).
 */

/** Who the card is open for, what they were called where they were pressed, and what it hangs from. */
export type PeekFor = { did: string; name: string; anchor: HTMLElement };

class Peek {
	for = $state.raw<PeekFor | null>(null);

	/** Open the card for someone, or move it to them from whoever it was open for. */
	open(target: PeekFor) {
		this.for = target;
	}

	close() {
		this.for = null;
	}

	/** Whether it is open from this element. */
	openFrom(anchor: Element | null | undefined): boolean {
		return !!anchor && this.for?.anchor === anchor;
	}
}

export const peek = new Peek();

/**
 * What makes an element open the card for someone: a press on it opens the
 * card beside it, and a press on it while the card is open from it puts the
 * card away. A link stays a link to anything but a plain press, so a press
 * with a modifier key or the middle button still opens it in a new tab.
 *
 * The card shuts itself on any press outside it, this element included,
 * before the press arrives here; so whether it was open is noted as the
 * press starts, and the press does not open it again (as ReactButton does).
 */
export function opens(did: string, name: string): Attachment<HTMLElement> {
	return (node) => {
		let wasOpen = false;
		const down = () => {
			wasOpen = peek.openFrom(node);
		};
		const click = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0) return;
			const link = node.localName === 'a';
			if (link && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
			event.preventDefault();
			const was = wasOpen || peek.openFrom(node);
			wasOpen = false;
			if (was) peek.close();
			else peek.open({ did, name, anchor: node });
		};
		node.addEventListener('pointerdown', down);
		node.addEventListener('click', click);
		return () => {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('click', click);
		};
	};
}

/**
 * A box that scrolls says so at its edges. Where there is more past an
 * edge, what is near that edge fades out, and the fade is as deep as what
 * is hidden there, up to --fade-size (a cell, unless the box says
 * otherwise): it deepens over the first stretch of a scroll and thins
 * again near the end, and is gone at an end that has been reached. The
 * box's own scrollbar is hidden, since the fades stand in for it.
 *
 * The fades are a mask, so they work over any paper, the drawn grid
 * included, but a mask fades everything the box draws: its background, its
 * border and its shadow too. A panel that has those keeps them on an outer
 * box and scrolls an inner one, and the inner one has the fades. The rule
 * that draws them is in src/app.css, under [data-fades].
 *
 * The depths are written to the box as --fade-top, --fade-right,
 * --fade-bottom and --fade-left. They change only within --fade-size of an
 * end, so down the long middle of a list nothing is written at all.
 */
export function fades(node: HTMLElement): () => void {
	const shown: Record<Side, number> = { top: -1, right: -1, bottom: -1, left: -1 };
	let size = 0;
	let rtl = false;
	let frame = 0;

	const measure = () => {
		const style = getComputedStyle(node);
		size = parseFloat(style.getPropertyValue('--fade-size')) || 40;
		rtl = style.direction === 'rtl';
		// Some boxes scroll in one layout and not in another (a side column
		// that sits under the page on a phone). The mask would cut off what
		// such a box lets show past its edges, so it is only marked while it
		// scrolls.
		node.toggleAttribute('data-fades', scrolls(style.overflowY) || scrolls(style.overflowX));
	};

	const put = (side: Side, hidden: number) => {
		// Less than a pixel is the rounding of a box that has been scrolled to its end.
		const depth = Math.min(size, Math.max(0, Math.floor(hidden)));
		if (depth === shown[side]) return;
		shown[side] = depth;
		node.style.setProperty(`--fade-${side}`, `${depth}px`);
	};

	const look = () => {
		frame = 0;
		const down = node.scrollTop;
		// Sideways, a right-to-left box starts at its right edge and counts the other way.
		const across = Math.abs(node.scrollLeft);
		put('top', down);
		put('bottom', node.scrollHeight - node.clientHeight - down);
		put(rtl ? 'right' : 'left', across);
		put(rtl ? 'left' : 'right', node.scrollWidth - node.clientWidth - across);
	};

	const soon = () => {
		if (!frame) frame = requestAnimationFrame(look);
	};

	// What is in the box changes how far it scrolls without a scroll: a line
	// arrives, a picture loads, a list unfolds. Each thing directly in it is
	// watched for its size, and so is the box, which also sees it come into
	// view when a popover or a sheet opens.
	const sized = new ResizeObserver(() => {
		measure();
		soon();
	});
	sized.observe(node);
	for (const child of node.children) sized.observe(child);

	const changed = new MutationObserver((records) => {
		for (const record of records) {
			for (const gone of record.removedNodes) if (gone instanceof Element) sized.unobserve(gone);
			for (const come of record.addedNodes) if (come instanceof Element) sized.observe(come);
		}
		soon();
	});
	changed.observe(node, { childList: true });

	node.addEventListener('scroll', soon, { passive: true });
	measure();
	look();

	return () => {
		cancelAnimationFrame(frame);
		node.removeEventListener('scroll', soon);
		sized.disconnect();
		changed.disconnect();
		node.removeAttribute('data-fades');
		for (const side of SIDES) node.style.removeProperty(`--fade-${side}`);
	};
}

/**
 * A strip that scrolls sideways has no scrollbar to drag once the fades
 * stand in for it, and a mouse wheel only turns up and down. So over the
 * strip the wheel moves it along, until it reaches the end it is going
 * towards; from there the wheel is the page's again. A trackpad that moves
 * sideways by itself, or a pinch, is left alone.
 *
 * Only for a strip in a place that does not scroll up and down itself, such
 * as the map's toolbar. In a page that scrolls, a strip that took the wheel
 * would catch anyone scrolling past it.
 */
export function wheelSideways(node: HTMLElement): () => void {
	const wheel = (event: WheelEvent) => {
		if (event.ctrlKey || event.deltaX !== 0 || event.deltaY === 0) return;
		if (node.scrollHeight > node.clientHeight) return;
		const room = node.scrollWidth - node.clientWidth;
		if (room < 1) return;
		const step =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE
				? event.deltaY * 16
				: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
					? event.deltaY * node.clientWidth
					: event.deltaY;
		const rtl = getComputedStyle(node).direction === 'rtl';
		const across = Math.abs(node.scrollLeft);
		if ((step < 0 && across < 1) || (step > 0 && across > room - 1)) return;
		event.preventDefault();
		node.scrollLeft += rtl ? -step : step;
	};
	node.addEventListener('wheel', wheel, { passive: false });
	return () => node.removeEventListener('wheel', wheel);
}

type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';

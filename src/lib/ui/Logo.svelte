<!--
  The site's mark: the Map in small, nine accounts in three communities.

  Three accounts stand for community A, four for B and two for C, roughly the
  shares those communities have of the saved graph (191, 253 and 93 of its 537
  accounts). Each group sits inside a soft outline. A line inside an outline
  joins two accounts that follow each other, and the short strokes between
  outlines are the same thing across two communities.

  It wears the palette. The outlines are the inks the Map gives its first
  three communities, the strokes between them are the colour of the text the
  mark sits in, and the graph is cut out of the outlines, so whatever is
  behind the mark shows through.

  It is 28px square unless whatever places it sets --logo-size. One drawn
  much larger than that, as the one in the middle of the home page is, asks
  for its outlines to be worked out finer (`detail`).

  It moves. What is written here is the mark standing still. Once it is on the
  page, src/lib/ui/mark.ts takes the drawing over and works the outlines out
  again from where the accounts are, so they flex as the accounts move. It
  draws lots for how the mark arrives, what it does now and then at rest, and
  how it answers a pointer or a press, so no two visits are quite alike. It
  stops while it is not shown, and arrives again when it is. For anyone whose
  device asks for less motion it stays as written.

  It waits, too. While `waiting` is set the communities take turns stepping
  out, round and round, and when it is unset every account lights once: the
  site's tools set it while a page is on its way. With `loader` the mark does
  nothing else: it is on the page only to wait (src/lib/ui/Loader.svelte).

  With `lit`, it says where someone is: that community's outline keeps its
  ink and the other two fade, so the mark reads as "this part of the map".
  A mark like that stands still. The Directory has one on every card, several
  hundred to a page.

  src/lib/assets/favicon.svg is the same drawing for a browser tab, and
  src/lib/ui/logo.test.ts fails if the two drift apart.
-->
<script module lang="ts">
	import { HOME, LINKS } from '#lib/ui/mark.ts';

	// The follows inside one community as a single stroke, which is all a mark that stands still needs cut out.
	const WITHIN = LINKS.filter(([u, v]) => HOME[u][2] === HOME[v][2])
		.map(([u, v]) => `M${HOME[u][0]} ${HOME[u][1]}L${HOME[v][0]} ${HOME[v][1]}`)
		.join('');
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import type { Attachment } from 'svelte/attachments';
	import { Mark, run } from '#lib/ui/mark.ts';

	let {
		lit,
		waiting = false,
		loader = false,
		detail = 2.5,
		away = null
	}: {
		/**
		 * The community to light, by its place among the three: 0 for A, 1 for B,
		 * 2 for C. Left out, all three are lit and the mark moves.
		 */
		lit?: number;
		/** The page is waiting for something: the mark says so until it comes. */
		waiting?: boolean;
		/** A mark that only waits: no arrival, nothing at rest, no answer to a pointer. */
		loader?: boolean;
		/** How finely the outlines are worked out, in the drawing's own units: smaller for a mark drawn large. */
		detail?: number;
		/**
		 * The side its accounts do not arrive from, as the direction it lies in
		 * (0 is to the right, a quarter turn is below), for a mark with its name
		 * on that side. Left out, they come from anywhere.
		 */
		away?: number | null;
	} = $props();

	// The cut-out is a mask, and a mask is found by its id: one for each mark on the page.
	const id = $props.id();

	// Settled once, as the mark is made: one that says where someone is does not move,
	// and one that is there only to wait does nothing else.
	const still = untrack(() => lit !== undefined);
	const only = untrack(() => loader);
	const step = untrack(() => detail);
	const off = (community: number) => lit !== undefined && lit !== community;

	// Everything the mark knows how to do. One of each is drawn when its moment comes.
	const mark = still
		? undefined
		: new Mark(
				only
					? {}
					: {
							arrive: ['gather', 'dock', 'bud', 'pop'],
							rest: ['drift', 'breathe', 'signal', 'visit'],
							point: ['lean', 'shy', 'spread'],
							press: ['ripple', 'squeeze', 'signal'],
							turns: true,
							slow: 3,
							away: untrack(() => away)
						}
			);
	if (only) mark?.wait(true, true);

	/**
	 * Hands the drawing to the mark, where there is one to hand it to. It
	 * arrives when it first shows, and keeps going while it can be seen,
	 * unless less motion is asked for.
	 */
	const alive: Attachment<SVGSVGElement> | undefined =
		mark &&
		((svg) => {
			const calm = matchMedia('(prefers-reduced-motion: reduce)');
			// A loader is drawn larger than a small mark, so its outlines are worked out finer.
			const letGo = mark.attach(svg, only ? 1.6 : step);
			// The whole button the mark is in is what people point at, not the mark alone.
			const hit = svg.closest('a, button') ?? svg;
			// A mark can be on the page and not drawn: one that is put away while a menu is shut, say.
			const drawn = () => svg.getClientRects().length > 0;
			let seen = drawn();
			// Whether it is due an arrival: at first, and again each time it comes back from not being
			// drawn. A mark that only waits never is, and answers nobody.
			let due = !only;
			let stop: (() => void) | undefined;
			const set = () => {
				const go = seen && !calm.matches;
				if (go && !stop) {
					const deaf = only ? undefined : mark.listen(hit, svg);
					const halt = run(mark);
					if (due) {
						mark.visit();
						mark.draw();
						due = false;
					}
					stop = () => {
						halt();
						deaf?.();
					};
				} else if (!go && stop) {
					stop();
					stop = undefined;
					// Asked for less motion while it was moving: back to how it stands.
					if (calm.matches) {
						mark.rest();
						mark.draw();
					}
				}
			};
			set();
			const watch = new IntersectionObserver((entries) => {
				seen = entries[entries.length - 1].isIntersecting;
				if (!drawn()) due = !only;
				set();
			});
			watch.observe(svg);
			calm.addEventListener('change', set);
			return () => {
				watch.disconnect();
				calm.removeEventListener('change', set);
				stop?.();
				letGo();
			};
		});

	if (mark && !only) {
		// Going to another room is a moment too: the mark does one of its things soon after.
		afterNavigate(({ type }) => {
			if (type !== 'enter') mark.nudge();
		});
		// Whatever the page is waiting for, the mark waits with it.
		$effect(() => mark.wait(waiting));
	}
</script>

<svg
	class={['logo', lit !== undefined && 'one']}
	viewBox="5 5 88 88"
	width="28"
	height="28"
	aria-hidden="true"
	{@attach alive}
>
	<!-- The mask reaches well past the mark, because an arriving account starts outside it. -->
	<mask id="{id}-graph" maskUnits="userSpaceOnUse" x="-80" y="-80" width="258" height="258">
		<rect x="-80" y="-80" width="258" height="258" fill="white" />
		<!-- A follow is cut out of an outline only where both its accounts are in one community. -->
		<g class="cuts" fill="none" stroke="black" stroke-linecap="round">
			{#if still}
				<path d={WITHIN} stroke-width="3.2" />
			{:else}
				{#each LINKS as [u, v], l (l)}
					<path
						d="M{HOME[u][0]} {HOME[u][1]}L{HOME[v][0]} {HOME[v][1]}"
						stroke-width={HOME[u][2] === HOME[v][2] ? 3.2 : 0}
					/>
				{/each}
			{/if}
		</g>
		<circle cx="18" cy="26" r="5.2" />
		<circle cx="39" cy="20" r="5.2" />
		<circle cx="26" cy="46" r="5.2" />
		<circle cx="64" cy="18" r="5.2" />
		<circle cx="80" cy="36" r="5.2" />
		<circle cx="60" cy="44" r="5.2" />
		<circle cx="74" cy="62" r="5.2" />
		<circle cx="34" cy="70" r="5.2" />
		<circle cx="52" cy="80" r="5.2" />
	</mask>
	<!-- What shows through an account's hole when something reaches it, and what travels between two. -->
	{#if !still}
		<g class="pulse" fill="currentColor">
			{#each HOME as account, i (i)}<circle r="0" />{/each}
			<circle class="bead" r="0" />
		</g>
	{/if}
	<g mask="url(#{id}-graph)">
		<path
			class="ties"
			d="M48.1 19.3L54.7 18.7M29 54.9L31 61.1M60.3 73.2L65.6 68.9M40.1 45.2L46.7 44.8M43.2 60.8L51 53"
			fill="none"
			stroke="currentColor"
			stroke-width="2.6"
		/>
		<path
			class="hull"
			d="M36.9 8.2C38.2 8 39.5 8 40.8 8.1C42.1 8.3 43.4 8.6 44.6 9.1C45.9 9.6 47.3 10 48.1 10.9C48.8 11.9 48.9 13.4 49.1 14.7C49.3 16 49.3 17.3 49.4 18.6C49.5 19.9 49.6 21.2 49.6 22.5C49.6 23.9 49.7 25.2 49.4 26.5C49 27.7 48.3 28.9 47.6 30C46.9 31.1 45.9 32 45.1 33C44.4 34.1 43.6 35.2 43 36.4C42.4 37.5 42 38.8 41.7 40.1C41.4 41.3 41.5 42.7 41.4 44C41.2 45.3 41.2 46.6 40.9 47.9C40.5 49.1 40.2 50.6 39.4 51.5C38.6 52.5 37.4 53.1 36.2 53.7C35.1 54.3 33.7 54.5 32.5 55C31.2 55.4 30 55.9 28.8 56.3C27.5 56.7 26.3 57.2 25 57.5C23.7 57.8 22.3 58.4 21.2 58.1C20.1 57.8 19.1 56.5 18.2 55.5C17.3 54.6 16.5 53.5 15.8 52.4C15.1 51.3 14.6 50 14.2 48.8C13.8 47.6 13.6 46.2 13.4 44.9C13.2 43.6 13.2 42.3 12.9 41C12.5 39.8 12 38.6 11.3 37.4C10.7 36.3 9.7 35.3 9 34.2C8.3 33.1 7.6 32 7.1 30.8C6.7 29.6 6.3 28.2 6.2 26.9C6.1 25.7 6.3 24.3 6.7 23.1C7.1 21.8 7.6 20.6 8.4 19.5C9.1 18.4 10 17.4 11 16.6C12.1 15.8 13.3 15.2 14.5 14.7C15.7 14.3 17 14 18.3 13.9C19.6 13.7 21 13.9 22.3 13.8C23.6 13.7 25 13.6 26.2 13.2C27.4 12.8 28.5 12.1 29.7 11.4C30.8 10.8 31.9 9.9 33.1 9.4C34.3 8.9 35.6 8.5 36.9 8.2Z"
			fill="var(--data-1)"
			data-off={off(0) ? '' : undefined}
		/>
		<path
			class="hull"
			d="M62.4 6.2C63.7 6.1 65 6.2 66.3 6.5C67.6 6.8 68.8 7.3 70 7.9C71.1 8.6 72.1 9.5 73 10.4C73.9 11.4 74.7 12.5 75.3 13.7C75.9 14.8 76.2 16.1 76.7 17.4C77.3 18.6 77.7 19.9 78.5 20.9C79.3 21.8 80.6 22.5 81.7 23.2C82.8 23.9 84.1 24.3 85.2 25.1C86.3 25.8 87.3 26.7 88.2 27.6C89.1 28.6 90 29.6 90.6 30.8C91.1 31.9 91.5 33.3 91.7 34.6C91.8 35.9 91.8 37.2 91.5 38.5C91.3 39.8 90.8 41 90.2 42.2C89.6 43.4 88.7 44.4 87.9 45.4C87.1 46.5 86 47.3 85.4 48.5C84.8 49.6 84.4 51 84.4 52.2C84.3 53.5 84.8 54.8 85 56.1C85.3 57.4 85.8 58.7 85.9 60C86 61.3 85.9 62.6 85.7 63.9C85.4 65.2 84.9 66.5 84.3 67.6C83.6 68.7 82.7 69.7 81.7 70.6C80.8 71.5 79.7 72.3 78.5 72.9C77.4 73.5 76.1 73.8 74.8 74.1C73.5 74.3 72.1 74.6 70.8 74.4C69.6 74.2 68.4 73.7 67.4 73C66.4 72.3 65.7 71 64.8 70C64 69 63.2 67.9 62.3 66.9C61.4 65.9 60.5 64.9 59.6 64C58.7 63.1 57.5 62.3 56.7 61.3C55.9 60.3 55.6 58.9 54.8 57.9C53.9 56.9 52.7 56.2 51.8 55.3C50.8 54.4 49.9 53.4 49.1 52.4C48.2 51.4 47.4 50.3 46.8 49.2C46.2 48 45.6 46.8 45.4 45.5C45.1 44.3 45.2 42.8 45.4 41.6C45.7 40.3 46.2 39 46.8 37.9C47.4 36.7 48.4 35.8 49.2 34.7C50 33.7 51 32.7 51.6 31.6C52.3 30.5 52.8 29.2 53.2 28C53.5 26.7 53.6 25.4 53.6 24C53.7 22.7 53.6 21.4 53.5 20.1C53.4 18.8 53.3 17.5 53.2 16.2C53.1 14.8 52.6 13.4 52.9 12.2C53.2 11 54.1 9.9 55 9.1C56 8.2 57.3 7.7 58.6 7.3C59.8 6.8 61.1 6.4 62.4 6.2Z"
			fill="var(--data-2)"
			data-off={off(1) ? '' : undefined}
		/>
		<path
			class="hull"
			d="M38.6 57.2C39.9 57.2 41.1 57.7 42.2 58.3C43.3 58.9 44.1 60.1 45.1 61C46.1 61.8 47.1 62.7 48.3 63.3C49.4 63.9 50.8 64.1 52 64.5C53.2 65 54.5 65.4 55.5 66.1C56.6 66.9 57.4 68 58.3 68.9C59.2 69.9 60.1 70.9 60.9 71.9C61.8 72.9 62.8 73.9 63.4 75C64.1 76.1 64.9 77.3 64.9 78.5C65 79.7 64.4 81.1 63.9 82.3C63.5 83.6 62.9 84.8 62.2 85.9C61.5 87 60.5 88 59.5 88.8C58.5 89.7 57.4 90.4 56.2 90.9C55 91.4 53.6 91.6 52.3 91.7C51 91.7 49.7 91.5 48.4 91.2C47.2 90.8 46 90.2 44.8 89.5C43.7 88.8 42.7 87.9 41.7 87.1C40.7 86.3 39.8 85.3 38.7 84.6C37.6 83.9 36.3 83.4 35 83C33.8 82.5 32.4 82.4 31.2 81.9C30 81.4 28.8 80.8 27.7 80C26.7 79.3 25.7 78.3 24.8 77.3C24 76.3 23.3 75.1 22.8 73.9C22.4 72.7 22 71.4 21.9 70.1C21.8 68.8 21.8 67.4 22.1 66.1C22.4 64.9 22.9 63.5 23.7 62.6C24.6 61.8 26.1 61.6 27.3 61.1C28.6 60.6 29.9 60.3 31.1 59.8C32.4 59.4 33.6 58.9 34.9 58.5C36.1 58.1 37.4 57.3 38.6 57.2Z"
			fill="var(--data-3)"
			data-off={off(2) ? '' : undefined}
		/>
	</g>
</svg>

<style>
	.logo {
		display: block;
		flex: none;
		width: var(--logo-size, 28px);
		height: var(--logo-size, 28px);
		/* An arriving account starts outside the mark's own square. */
		overflow: visible;
	}

	/* The communities someone is not in, and the ties that lead to them. */
	.hull[data-off] {
		opacity: 0.22;
	}

	.one .ties {
		opacity: 0.3;
	}
</style>

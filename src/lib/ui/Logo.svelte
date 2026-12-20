<!--
  The site's mark: the Map in small, eleven accounts in three communities.

  Each group sits inside a soft outline. A line inside an outline joins two
  accounts that follow each other, and the short strokes between outlines are
  the same thing across two communities.

  The follows carry the site's initials. Four accounts of the first community
  are joined in a row that reads as an S, and four of the second as a C. The
  other follows inside those two are cut more lightly, so the letters lead.
  The third community is three accounts in two places, one at the top right
  and two at the bottom, which is what keeps the whole in balance.

  A small mark would lose its follows if they only shrank with it, so each is
  cut a second time at the least it may be on the page, a width in pixels
  that does not shrink. src/lib/ui/mark.ts has both widths for every follow.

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
	import { CUT, HOME, LINKS } from '#lib/ui/mark.ts';

	// The follows inside a community as one stroke for each weight they are cut at,
	// which is all a mark that stands still needs cut out.
	const WITHIN = [...new Set(CUT)].map((cut) => ({
		cut,
		d: LINKS.filter(([u, v], l) => CUT[l] === cut && HOME[u][2] === HOME[v][2])
			.map(([u, v]) => `M${HOME[u][0]} ${HOME[u][1]}L${HOME[v][0]} ${HOME[v][1]}`)
			.join('')
	}));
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
		<!--
			A follow is cut out of an outline only where both its accounts are in one
			community. It is cut twice: at a width that grows and shrinks with the
			mark, and at the least it may be on the page, which stays as it is. The
			wider of the two is what shows.
		-->
		{#each ['cuts', 'least'] as kind, at (kind)}
			<g class={kind} fill="none" stroke="black" stroke-linecap="round">
				{#if still}
					{#each WITHIN as { cut, d } (d)}
						<path
							{d}
							stroke-width={cut[at]}
							vector-effect={at ? 'non-scaling-stroke' : undefined}
						/>
					{/each}
				{:else}
					{#each LINKS as [u, v], l (l)}
						<path
							d="M{HOME[u][0]} {HOME[u][1]}L{HOME[v][0]} {HOME[v][1]}"
							stroke-width={HOME[u][2] === HOME[v][2] ? CUT[l][at] : 0}
							vector-effect={at ? 'non-scaling-stroke' : undefined}
						/>
					{/each}
				{/if}
			</g>
		{/each}
		<circle cx="40" cy="18" r="5.2" />
		<circle cx="19" cy="22" r="5.2" />
		<circle cx="39" cy="45" r="5.2" />
		<circle cx="18" cy="50" r="5.2" />
		<circle cx="80" cy="35" r="5.2" />
		<circle cx="60" cy="38" r="5.2" />
		<circle cx="59" cy="61" r="5.2" />
		<circle cx="78" cy="69" r="5.2" />
		<circle cx="66" cy="18" r="5.2" />
		<circle cx="26" cy="75" r="5.2" />
		<circle cx="48" cy="80" r="5.2" />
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
			d="M49.8 18L56.4 18M70.8 23.8L75 28.9M46.3 42.6L52.6 40.5M21 59.4L23 65.7M55.1 67.7L51.8 73.4"
			fill="none"
			stroke="currentColor"
			stroke-width="2.6"
		/>
		<path
			class="hull"
			d="M38.1 6.1C37.2 6.3 36.2 6.5 35.2 6.8C34.3 7.1 33.4 7.6 32.5 8C31.6 8.3 30.7 8.8 29.8 9.2C28.8 9.5 27.9 9.8 26.9 10C25.9 10.1 24.9 10.1 23.9 10C22.9 10 21.9 9.9 20.9 9.9C20 9.9 19 9.9 18 10.1C17 10.3 16 10.5 15.1 10.9C14.2 11.3 13.3 11.7 12.5 12.3C11.7 12.9 10.9 13.5 10.3 14.3C9.6 15 9.1 15.9 8.6 16.7C8.2 17.6 7.8 18.6 7.6 19.5C7.3 20.5 7.2 21.5 7.2 22.5C7.2 23.5 7.4 24.5 7.6 25.4C7.9 26.4 8.2 27.3 8.7 28.2C9.1 29.1 9.6 30 10.1 30.8C10.5 31.7 11.1 32.6 11.4 33.5C11.7 34.4 11.9 35.5 11.8 36.4C11.6 37.3 11.1 38.3 10.6 39.1C10.1 40 9.5 40.8 9 41.6C8.4 42.5 7.9 43.3 7.5 44.2C7.1 45.1 6.7 46.1 6.5 47C6.3 48 6.2 49 6.2 50C6.2 50.9 6.3 52 6.6 52.9C6.8 53.9 7.2 54.8 7.6 55.7C8 56.6 8.6 57.4 9.2 58.2C9.8 59 10.4 59.8 11.2 60.4C11.9 61.1 12.7 61.8 13.6 62.1C14.5 62.4 15.5 62.4 16.5 62.2C17.5 62.1 18.4 61.6 19.3 61.3C20.3 61 21.2 60.7 22.2 60.5C23.2 60.2 24.1 59.9 25.1 59.7C26 59.5 27 59.2 28 59.1C29 59 30 58.9 31 59C32 59 33 59.1 33.9 59.3C34.9 59.4 35.9 59.6 36.9 59.8C37.9 59.9 38.9 60.3 39.8 60C40.7 59.8 41.5 59 42.2 58.3C42.9 57.6 43.4 56.7 44 55.9C44.6 55.1 45.2 54.4 45.8 53.6C46.4 52.8 47 52 47.5 51.1C48 50.3 48.4 49.3 48.6 48.4C48.8 47.4 48.6 46.4 48.5 45.4C48.3 44.4 48 43.5 47.7 42.5C47.4 41.6 47.1 40.6 46.8 39.7C46.6 38.7 46.2 37.8 46.1 36.8C45.9 35.8 45.7 34.8 45.8 33.9C45.8 32.9 45.9 31.8 46.3 30.9C46.6 30 47.1 29.1 47.7 28.3C48.2 27.5 49 26.8 49.6 26C50.1 25.2 50.8 24.4 51.1 23.5C51.3 22.6 51.1 21.5 51.1 20.5C51.1 19.5 51.1 18.5 51.1 17.5C51.1 16.5 51.1 15.6 51.1 14.6C51.1 13.6 51.2 12.5 50.9 11.6C50.7 10.7 50.1 9.8 49.4 9.1C48.7 8.5 47.7 8.1 46.8 7.7C45.9 7.2 45 6.9 44 6.6C43.1 6.3 42.1 6.1 41.1 6.1C40.1 6 39.1 6 38.1 6.1Z"
			fill="var(--data-1)"
			data-off={off(0) ? '' : undefined}
		/>
		<path
			class="hull"
			d="M81.9 22.3C81 22.4 80.1 23.2 79.3 23.7C78.5 24.2 77.8 25 77 25.6C76.2 26.2 75.5 26.9 74.7 27.5C73.9 28.1 73.1 28.7 72.2 29.2C71.4 29.7 70.4 30.1 69.5 30.3C68.5 30.5 67.5 30.6 66.5 30.6C65.5 30.5 64.5 30.3 63.6 30.1C62.6 29.9 61.7 29.6 60.7 29.3C59.7 29 58.8 28.7 57.8 28.4C56.9 28.1 55.9 27.5 55 27.5C54.1 27.5 53.2 28 52.5 28.5C51.8 29.1 51.2 30.1 50.7 30.9C50.3 31.8 49.9 32.8 49.8 33.7C49.7 34.7 49.9 35.7 50.1 36.7C50.3 37.7 50.7 38.6 50.9 39.6C51.2 40.5 51.5 41.5 51.8 42.4C52.1 43.4 52.4 44.3 52.5 45.3C52.7 46.3 52.7 47.3 52.6 48.3C52.5 49.3 52.3 50.3 51.9 51.2C51.6 52.1 51 52.9 50.5 53.8C50 54.6 49.4 55.4 48.8 56.2C48.2 57 47.6 57.8 46.9 58.6C46.3 59.3 45.2 60.1 45.1 60.9C44.9 61.7 45.3 62.7 45.9 63.4C46.4 64.1 47.5 64.5 48.3 65.1C49.1 65.6 50 66.1 50.8 66.7C51.7 67.2 52.6 67.7 53.4 68.2C54.3 68.7 55.1 69.2 56 69.7C56.8 70.2 57.7 70.7 58.5 71.3C59.3 71.8 60.1 72.4 60.9 73.1C61.7 73.7 62.3 74.4 63 75.1C63.7 75.8 64.3 76.7 65.1 77.3C65.9 77.8 66.9 78.1 67.9 78.4C68.8 78.8 69.7 79.1 70.7 79.4C71.6 79.8 72.6 80.1 73.5 80.4C74.5 80.6 75.5 80.8 76.5 80.9C77.4 80.9 78.5 80.9 79.4 80.7C80.4 80.6 81.4 80.3 82.3 79.9C83.2 79.5 84.1 79 84.9 78.4C85.7 77.8 86.4 77.1 87 76.3C87.6 75.6 88.2 74.7 88.6 73.8C89 72.9 89.3 71.9 89.5 71C89.7 70 89.8 69 89.7 68C89.6 67 89.4 66 89.1 65.1C88.8 64.1 88.4 63.2 87.9 62.4C87.4 61.5 86.8 60.7 86.1 60C85.5 59.2 84.7 58.6 84 57.9C83.2 57.3 82.4 56.7 81.6 56C80.9 55.4 79.9 54.7 79.5 53.9C79.1 53.1 79 52.1 79.2 51.3C79.5 50.4 80.4 49.7 81.2 49C81.9 48.4 82.8 47.9 83.7 47.4C84.5 46.8 85.4 46.3 86.1 45.7C86.9 45.1 87.7 44.4 88.3 43.7C89 42.9 89.6 42.1 90.1 41.3C90.6 40.4 91 39.5 91.3 38.5C91.6 37.6 91.7 36.6 91.8 35.6C91.8 34.6 91.7 33.6 91.5 32.6C91.3 31.7 91 30.7 90.6 29.8C90.2 28.9 89.6 28.1 89 27.3C88.5 26.5 87.7 25.8 87 25.1C86.3 24.4 85.5 23.7 84.6 23.3C83.8 22.8 82.8 22.3 81.9 22.3Z"
			fill="var(--data-2)"
			data-off={off(1) ? '' : undefined}
		/>
		<path
			class="hull"
			d="M65.6 6.1C64.7 6.1 63.7 6.3 62.7 6.5C61.8 6.7 60.8 7 59.9 7.4C59 7.7 58 8.1 57.3 8.7C56.5 9.3 55.8 10 55.5 10.9C55.1 11.8 55.1 12.8 55.1 13.8C55 14.8 55.1 15.8 55.1 16.7C55.1 17.7 55 18.7 55 19.7C55.1 20.6 54.8 21.8 55.2 22.6C55.6 23.3 56.7 23.8 57.5 24.2C58.4 24.6 59.4 24.8 60.4 25C61.3 25.3 62.2 25.6 63.2 25.9C64.1 26.1 65.1 26.4 66 26.5C67 26.6 68 26.6 69 26.3C69.9 26 70.7 25.4 71.5 24.9C72.3 24.3 73.1 23.7 73.8 23.1C74.6 22.5 75.4 21.9 76.1 21.2C76.8 20.5 77.7 19.9 78.1 19.1C78.6 18.3 78.7 17.2 78.6 16.3C78.5 15.4 77.9 14.5 77.4 13.6C76.9 12.8 76.4 11.9 75.8 11.2C75.2 10.4 74.5 9.7 73.7 9.1C73 8.5 72.2 7.9 71.3 7.5C70.4 7 69.5 6.7 68.5 6.5C67.6 6.2 66.6 6.1 65.6 6.1ZM26.9 63.4C25.9 63.6 24.9 63.8 24 64.1C23 64.4 22 64.7 21.1 65C20.1 65.3 19.1 65.5 18.2 65.9C17.3 66.3 16.3 66.8 15.7 67.5C15.1 68.2 14.8 69.3 14.5 70.2C14.2 71.2 14.1 72.2 14.1 73.2C14 74.2 14.1 75.2 14.2 76.2C14.4 77.2 14.6 78.2 15 79.1C15.4 80 15.9 80.9 16.5 81.7C17 82.5 17.7 83.3 18.5 84C19.2 84.6 20.1 85.2 21 85.6C21.9 86.1 22.9 86.4 23.8 86.6C24.8 86.9 25.8 87 26.8 87C27.8 87.1 28.8 87 29.8 86.9C30.8 86.9 31.8 86.7 32.8 86.8C33.8 86.8 34.8 87 35.8 87.3C36.7 87.6 37.6 88.2 38.5 88.6C39.4 89.1 40.2 89.6 41.1 90.1C42 90.5 43 90.9 43.9 91.2C44.9 91.5 45.9 91.7 46.9 91.8C47.9 91.9 48.9 91.8 49.9 91.7C50.8 91.5 51.8 91.2 52.7 90.8C53.7 90.4 54.6 89.9 55.4 89.3C56.2 88.7 56.9 88 57.6 87.3C58.2 86.5 58.8 85.7 59.4 84.8C59.9 84 60.5 83.1 60.7 82.2C61 81.2 61.1 80.1 60.8 79.2C60.6 78.3 59.8 77.5 59.1 76.8C58.4 76.1 57.5 75.5 56.7 74.9C55.9 74.3 55 73.8 54.2 73.3C53.3 72.8 52.5 72.2 51.6 71.7C50.7 71.2 49.9 70.7 49 70.2C48.2 69.7 47.3 69.2 46.4 68.6C45.6 68.1 44.8 67.5 44 66.9C43.2 66.3 42.5 65.4 41.7 65C40.8 64.5 39.8 64.3 38.8 64C37.9 63.8 36.8 63.8 35.8 63.6C34.8 63.5 33.9 63.3 32.9 63.1C31.9 63 30.9 62.9 29.9 63C28.9 63 27.9 63.2 26.9 63.4Z"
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

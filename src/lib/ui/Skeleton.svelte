<!--
  Something that takes a moment to arrive, and what stands in for it until
  it does.

  `bones` is the stand-in: the page's own layout, with a bone wherever words
  or a picture will be (the class `bone`, in src/app.css). It shows while
  `ready` is false, or until the promise `of` comes back. Then what was
  waited for fades in where the bones stood, as they fade out. A promise's
  value is handed to the content, and `failed` is what shows if it is broken.

  Three things keep a wait from being more trouble than it is worth. Bones
  hold back for a moment before they show, so something that arrives at once
  is never preceded by a flash of them, and it is simply there, with no
  fading in. A promise that has come back once is not waited for again, so
  going back to a page shows it as it was. And the real thing is never held
  back to give the bones their time.

  While bones are showing, `label` is what a screen reader is told, and the
  mark in the site's bar waits too (src/lib/ui/busy.svelte.ts).

  With `fill` it takes all the room it is given, for a page that fills the
  window and scrolls inside itself, as the Map does.
-->
<script lang="ts" module>
	/** Promises that have come back, and what they brought. */
	const kept = new WeakMap<Promise<unknown>, { value: unknown }>();

	/** How long bones hold back before they show, and how long the change of places takes. */
	const UNSEEN = 140;
	const SWAP = 220;
</script>

<script lang="ts" generics="T = void">
	import type { Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { busy } from './busy.svelte.ts';

	let {
		ready = false,
		of,
		label,
		fill = false,
		bones,
		children,
		failed
	}: {
		/** Whether what is waited for is here. */
		ready?: boolean;
		/** Or a promise of it. */
		of?: Promise<T> | null;
		/** What is being waited for, in words: "Reading the list…". */
		label: string;
		/** Take all the room there is, rather than only as much as the content needs. */
		fill?: boolean;
		/** What stands in until it arrives. */
		bones: Snippet;
		/** The real thing. Given the promise's value, if there was a promise. */
		children: Snippet<[T]>;
		/** What to show if the promise is broken. */
		failed?: Snippet<[unknown]>;
	} = $props();

	type Back = { of: Promise<T> } & ({ ok: true; value: T } | { ok: false; error: unknown });

	/** How the promise last asked about came back, once it has. */
	let back = $state.raw<Back | null>(null);

	$effect(() => {
		const asked = of;
		if (!asked || kept.has(asked)) return;
		let wanted = true;
		asked.then(
			(value) => {
				kept.set(asked, { value });
				if (wanted) back = { of: asked, ok: true, value };
			},
			(error: unknown) => {
				if (wanted) back = { of: asked, ok: false, error };
			}
		);
		return () => {
			wanted = false;
		};
	});

	/** What the promise brought, if it is back: this visit, or on an earlier one. */
	const got = $derived.by((): Back | null => {
		if (!of) return null;
		if (back?.of === of) return back;
		const before = kept.get(of);
		return before ? { of, ok: true, value: before.value as T } : null;
	});
	const waiting = $derived(of ? !got : !ready);

	// The bar's mark waits for as long as the bones show.
	$effect(() => {
		if (waiting) return busy.hold();
	});

	// When the wait began, to tell one that was over at once from one that was seen.
	let since = performance.now();
	$effect.pre(() => {
		if (waiting) since = performance.now();
	});

	/**
	 * How long the two take to change places: no time at all where less motion
	 * is asked for, or where the bones had not yet shown.
	 */
	const swap = () =>
		prefersReducedMotion.current || performance.now() - since < UNSEEN ? 0 : SWAP;

	/** Bones on their way out give up their place, so what comes in is not pushed about by them. */
	function leave(event: Event) {
		(event.currentTarget as HTMLElement).classList.add('leaving');
	}
</script>

<div class="skeleton" data-fill={fill ? '' : undefined} aria-busy={waiting}>
	{#if waiting}
		<div class="bones" aria-hidden="true" out:fade={{ duration: swap() }} onoutrostart={leave}>
			{@render bones()}
		</div>
	{:else if got && !got.ok}
		<div class="here" in:fade={{ duration: swap() }}>{@render failed?.(got.error)}</div>
	{:else}
		<div class="here" in:fade={{ duration: swap() }}>
			{@render children(got?.ok ? got.value : (undefined as T))}
		</div>
	{/if}
	<p class="sr-only" role="status">{waiting ? label : ''}</p>
</div>

<style>
	/* Both stand in the one place, so that for a moment one shows through the other. */
	.skeleton {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
	}

	.bones,
	.here {
		grid-area: 1 / 1;
		min-width: 0;
	}

	.bones {
		align-self: start;
		/* The wait before it shows is UNSEEN, above. */
		animation: appear var(--motion-panel) 140ms both var(--ease-soft);
	}

	.bones:global(.leaving) {
		pointer-events: none;
	}

	.skeleton:not([data-fill]) > .bones:global(.leaving) {
		height: 0;
	}

	.skeleton[data-fill] {
		flex: 1;
		grid-template-rows: minmax(0, 1fr);
		min-height: 0;
		height: 100%;
	}

	.skeleton[data-fill] > .bones,
	.skeleton[data-fill] > .here {
		align-self: stretch;
		min-height: 0;
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}
</style>

<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import { rise } from '#lib/ui/motion.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import { actions } from './actions.svelte.ts';
	import { overlay } from './overlay.svelte.ts';

	/**
	 * What opens over the Feed room: a post's pictures at full size, with their
	 * descriptions, and the sign-in box for someone who pressed like, repost or
	 * reply while signed out. Also the line that says when Bluesky turned down
	 * something the person tried.
	 */

	let pictures = $state<HTMLDialogElement>();
	let signing = $state<HTMLDialogElement>();

	/** The pictures being looked at, and what the sign-in box asks: each kept while its dialog goes. */
	const looking = kept(() => overlay.pictures);
	const asking = kept(() => overlay.signIn);
	/** Why they can't, kept as long: it is over as soon as they can. */
	const standing = kept(() => (actions.standing === 'ok' ? null : actions.standing));
	const again = kept(() => actions.again);

	const picture = $derived(looking.current ? looking.current.images[looking.current.index] : null);
	const many = $derived((looking.current?.images.length ?? 0) > 1);

	$effect(() => {
		if (!pictures) return;
		if (overlay.pictures && !pictures.open) pictures.showModal();
		if (!overlay.pictures && pictures.open) pictures.close();
	});

	$effect(() => {
		if (!signing) return;
		if (overlay.signIn && !signing.open) signing.showModal();
		if (!overlay.signIn && signing.open) signing.close();
	});

	// None of it belongs to the next page, or to this one on a later visit.
	beforeNavigate(() => {
		overlay.pictures = null;
		overlay.signIn = null;
		actions.problem = null;
	});

	// Once signed in (and allowed to like and so on), there is nothing left to ask.
	$effect(() => {
		if (actions.standing === 'ok') overlay.signIn = null;
	});

	function step(by: number) {
		if (!overlay.pictures) return;
		const { images, index } = overlay.pictures;
		overlay.pictures = { images, index: (index + by + images.length) % images.length };
	}

	function keys(event: KeyboardEvent) {
		if (!many) return;
		if (event.key === 'ArrowRight') step(1);
		if (event.key === 'ArrowLeft') step(-1);
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="pictures drop"
	aria-label="Picture"
	bind:this={pictures}
	onclose={() => (overlay.pictures = null)}
	onkeydown={keys}
	onclick={(event) => {
		if (event.target === event.currentTarget || (event.target as HTMLElement).matches('figure'))
			pictures?.close();
	}}
>
	{#if picture && looking.current}
		<figure>
			<img src={picture.fullsize} alt={picture.alt} />
			{#if picture.alt || many}
				<figcaption {@attach fades}>
					{#if many}
						<span class="mono n">
							{looking.current.index + 1} of {looking.current.images.length}
						</span>
					{/if}
					{#if picture.alt}<span class="alt">{picture.alt}</span>{/if}
				</figcaption>
			{/if}
		</figure>
		<div class="bar">
			{#if many}
				<button class="btn" data-size="small" type="button" onclick={() => step(-1)}>
					<span aria-hidden="true">←</span> Previous
				</button>
				<button class="btn" data-size="small" type="button" onclick={() => step(1)}>
					Next <span aria-hidden="true">→</span>
				</button>
			{/if}
			<button class="btn" data-size="small" type="button" onclick={() => pictures?.close()}>
				Close
			</button>
		</div>
	{/if}
</dialog>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="signing drop"
	aria-label={standing.current === 'silent' ? 'Your server isn’t answering' : 'Sign in'}
	bind:this={signing}
	onclose={() => (overlay.signIn = null)}
	onclick={(event) => {
		if (event.target === event.currentTarget) signing?.close();
	}}
>
	{#if asking.current}
		{#if standing.current === 'out'}
			<SignIn
				framed={false}
				line="Sign in to {asking.current} from here. It is done in your own Bluesky account, as if you did it on Bluesky."
			/>
		{:else if standing.current === 'unallowed'}
			<h2>Allow liking and reposting</h2>
			<p>{again.current}</p>
			<button
				class="btn"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={() => account.allowReacting()}
			>
				{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
			</button>
		{:else if standing.current === 'silent'}
			<h2>Your server isn’t answering</h2>
			<p>{again.current}</p>
		{:else}
			<h2>Sign in again</h2>
			<p>{again.current}</p>
			<button
				class="btn"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={() => account.signInAgain()}
			>
				Sign in again
			</button>
		{/if}
		<button
			class="btn later"
			data-kind="quiet"
			data-size="small"
			type="button"
			onclick={() => signing?.close()}
		>
			Not now
		</button>
	{/if}
</dialog>

{#if actions.problem}
	<div class="problem" role="alert" transition:rise>
		<p>{actions.problem}</p>
		<button
			class="btn"
			data-kind="quiet"
			data-size="small"
			type="button"
			onclick={() => (actions.problem = null)}
		>
			OK
		</button>
	</div>
{/if}

<style>
	dialog {
		color: var(--text-primary);
	}

	.pictures {
		width: 100vw;
		max-width: none;
		height: var(--window-h);
		max-height: none;
		margin: 0;
		padding: 0;
		background: transparent;
		border: 0;
	}

	.pictures[open] {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}

	.pictures::backdrop {
		background: rgb(0 0 0 / 0.86);
	}

	/* The pictures do not drop in: they come up out of the dark where they are, and grow a little as they come. */
	.pictures,
	.pictures[open] {
		translate: none;
	}

	figure {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 10px;
		place-items: center;
		min-height: 0;
		padding: max(16px, var(--inset-top)) 16px 0;
		margin: 0;
	}

	img {
		max-width: 100%;
		max-height: 100%;
		object-fit: contain;
		border-radius: var(--radius-card);
		scale: 0.97;
		transition: scale var(--motion-quick) var(--ease-exit);
	}

	.pictures[open] img {
		scale: 1;
		transition: scale var(--motion-panel) var(--ease-soft);
	}

	@starting-style {
		.pictures[open] img {
			scale: 0.94;
		}
	}

	figcaption {
		display: grid;
		gap: 4px;
		max-width: 70ch;
		max-height: 30vh;
		overflow-y: auto;
		font-size: 0.92rem;
		color: rgb(255 255 255 / 0.88);
		text-align: center;
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		color: rgb(255 255 255 / 0.6);
	}

	.bar {
		display: flex;
		gap: 8px;
		justify-content: center;
		padding: 12px 16px calc(16px + env(safe-area-inset-bottom));
	}

	.signing {
		width: min(440px, calc(100vw - 2 * var(--dock-gap)));
		max-height: calc(100dvh - 2 * var(--dock-gap));
		padding: 16px 18px 18px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
	}

	.signing[open] {
		display: grid;
		gap: 12px;
	}

	.signing::backdrop {
		background: var(--veil);
	}

	/*
	 * While the handle's suggestions are up, they hang past the foot of the
	 * box, over the veil: kept inside it, they are cut off at its edge.
	 */
	.signing:has(:global([role='listbox']:not([hidden]))) {
		overflow: visible;
	}

	/* A phone: a sheet from the top of the screen, clear of the keyboard, as the site's own sign-in sheet is. */
	@media (max-width: 760px) {
		.signing {
			position: fixed;
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			width: auto;
			max-width: none;
			max-height: calc(100dvh - var(--inset-top) - 2 * var(--dock-gap));
			margin: 0;
		}
	}

	.later {
		justify-self: end;
	}

	h2 {
		font-size: 1.14rem;
	}

	/* With the dock folded into the mark, it comes down beside the mark, its foot level with the mark's (src/app.css, --dock-drop). */
	.problem {
		position: fixed;
		right: calc(var(--page-edge) + var(--dock-aside-right));
		bottom: calc(var(--dock-space) + 8px * (1 - var(--dock-folded)) - var(--dock-drop));
		left: calc(var(--page-edge) + var(--dock-aside-left));
		z-index: 30;
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		max-width: 520px;
		padding: 10px 12px 10px 16px;
		margin: 0 auto;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--danger-border);
		border-radius: var(--radius-dock);
		box-shadow: var(--shadow-pop);
		transition:
			bottom var(--dock-move),
			left var(--dock-step),
			right var(--dock-step);
	}

	@media (min-width: 761px) {
		.problem {
			bottom: 20px;
		}
	}
</style>

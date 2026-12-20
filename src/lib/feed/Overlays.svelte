<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import SignIn from '#lib/ui/SignIn.svelte';
	import { actions } from './actions.svelte.ts';
	import { overlay } from './overlay.svelte.ts';

	/**
	 * What opens over the Feed room: a post's pictures at full size, with
	 * their descriptions, and the sign-in box for someone who pressed like,
	 * repost or reply while signed out. Each is a modal dialog, so Escape or
	 * a press on the veil puts it away. Also the line that says when Bluesky
	 * turned down something the person tried.
	 */

	let pictures = $state<HTMLDialogElement>();
	let signing = $state<HTMLDialogElement>();

	const picture = $derived(
		overlay.pictures ? overlay.pictures.images[overlay.pictures.index] : null
	);
	const many = $derived((overlay.pictures?.images.length ?? 0) > 1);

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
	class="pictures"
	aria-label="Picture"
	bind:this={pictures}
	onclose={() => (overlay.pictures = null)}
	onkeydown={keys}
	onclick={(event) => {
		if (event.target === event.currentTarget || (event.target as HTMLElement).matches('figure'))
			pictures?.close();
	}}
>
	{#if picture && overlay.pictures}
		<figure>
			<img src={picture.fullsize} alt={picture.alt} />
			{#if picture.alt || many}
				<figcaption {@attach fades}>
					{#if many}
						<span class="mono n">
							{overlay.pictures.index + 1} of {overlay.pictures.images.length}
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
	class="signing"
	aria-label="Sign in"
	bind:this={signing}
	onclose={() => (overlay.signIn = null)}
	onclick={(event) => {
		if (event.target === event.currentTarget) signing?.close();
	}}
>
	{#if overlay.signIn}
		{#if actions.standing === 'out'}
			<SignIn
				framed={false}
				line="Sign in to {overlay.signIn} from here. It is done in your own Bluesky account, as if you did it on Bluesky."
			/>
		{:else if actions.standing === 'unallowed'}
			<h2>Allow liking and reposting</h2>
			<p>{actions.again}</p>
			<button
				class="btn"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={() => account.allowReacting()}
			>
				{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
			</button>
		{:else}
			<h2>Sign in again</h2>
			<p>{actions.again}</p>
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
	<div class="problem" role="alert">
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
		height: 100dvh;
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

	.later {
		justify-self: end;
	}

	h2 {
		font-size: 1.14rem;
	}

	.problem {
		position: fixed;
		right: var(--page-edge);
		bottom: calc(var(--dock-space) + 8px);
		left: var(--page-edge);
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
	}

	@media (min-width: 761px) {
		.problem {
			bottom: 20px;
		}
	}
</style>

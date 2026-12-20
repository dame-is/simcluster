<script lang="ts">
	import { client } from './client.svelte.ts';
	import ClientChooser from './ClientChooser.svelte';

	/**
	 * A button that opens an account in the app the visitor reads Bluesky
	 * with, and beside it a smaller one to change which app that is. The two
	 * sit together as one control; the choice holds for every Bluesky link on
	 * the site (./client.svelte.ts).
	 */
	let {
		did,
		primary = false,
		small = false
	}: {
		did: string;
		/** Filled, for a page where this is the main thing to do. */
		primary?: boolean;
		small?: boolean;
	} = $props();

	const uid = $props.id();
	const id = `open-in-${uid}`;
</script>

<span class="open-in">
	<a
		class="btn go"
		data-kind={primary ? 'primary' : undefined}
		data-size={small ? 'small' : undefined}
		href={client.profile(did)}
		rel="noopener noreferrer"
	>
		Open in {client.current.name}
		<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
			<path d="M6 3h7v7M13 3 4 12" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</a>
	<button
		class="btn pick"
		type="button"
		data-kind={primary ? 'primary' : undefined}
		data-size={small ? 'small' : undefined}
		popovertarget={id}
		aria-label="Choose the app Bluesky links open in"
		title="Choose the app Bluesky links open in"
	>
		<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
			<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</button>
</span>
<ClientChooser {id} />

<style>
	.open-in {
		display: inline-flex;
		align-items: stretch;
	}

	.go {
		border-start-end-radius: 0;
		border-end-end-radius: 0;
	}

	/* The two share an edge; the line between them is the second one's. */
	.pick {
		min-width: 0;
		padding-inline: 10px;
		margin-inline-start: calc(-1 * var(--edge));
		border-start-start-radius: 0;
		border-end-start-radius: 0;
	}

	.pick[data-kind='primary'] {
		border-inline-start-color: color-mix(in srgb, var(--text-on-accent) 35%, transparent);
	}

	.btn:focus-visible {
		position: relative;
		z-index: 1;
	}
</style>

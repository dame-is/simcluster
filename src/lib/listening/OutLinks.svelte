<script lang="ts">
	import type { Out } from './links.ts';

	/**
	 * Where to listen to something: Spotify and Apple Music. A link that is a
	 * search, not the track itself, says so when pointed at and to a screen
	 * reader. They open in a new tab, so whatever the little player is
	 * playing carries on here.
	 */
	let {
		spotify,
		apple,
		what
	}: {
		spotify: Out;
		apple: Out;
		/** What is being linked to, in words, for the links' names: "Kilby Girl by The Backseat Lovers". */
		what: string;
	} = $props();
</script>

<span class="out">
	{#each [{ name: 'Spotify', link: spotify }, { name: 'Apple Music', link: apple }] as { name, link } (name)}
		<a
			class="pill"
			href={link.url}
			target="_blank"
			rel="noopener noreferrer"
			data-search={link.exact ? undefined : ''}
			title={link.exact ? `Open ${what} on ${name}` : `Search ${name} for ${what}`}
			aria-label={link.exact ? `${what} on ${name}` : `Search ${name} for ${what}`}
		>
			{name}
			<svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true">
				{#if link.exact}
					<path d="M4 2h6v6M10 2 3 9" fill="none" stroke="currentColor" stroke-width="1.6" />
				{:else}
					<circle cx="5" cy="5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path d="m7.4 7.4 3 3" stroke="currentColor" stroke-width="1.6" />
				{/if}
			</svg>
		</a>
	{/each}
</span>

<style>
	.out {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.pill {
		color: var(--text-secondary);
		text-decoration: none;
		white-space: nowrap;
		transition:
			color var(--motion-press) var(--ease-soft),
			border-color var(--motion-press) var(--ease-soft);
	}

	.pill:hover {
		color: var(--text-primary);
		border-color: var(--border-strong);
	}

	.pill[data-search] {
		border-style: dashed;
	}

	@media (max-width: 760px) {
		.pill {
			min-height: 32px;
		}
	}
</style>

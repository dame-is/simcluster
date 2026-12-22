<script lang="ts">
	import type { Seen } from './device.ts';

	/**
	 * The steps for putting the site on the home screen, for the phone or
	 * tablet and browser it is open in. The menus are worded as loosely as
	 * they can be and still be found, since browsers rename them from one
	 * version to the next: "Install app" in one Chrome is "Add to home
	 * screen" in another.
	 *
	 * Used by the suggestion (InstallHint.svelte) and by Notifications, under
	 * Settings (src/routes/settings/notifications).
	 */
	let {
		seen,
		signedIn = false
	}: {
		seen: Seen;
		/** Whether someone is signed in, who on an iPhone will have to sign in again from the home screen. */
		signedIn?: boolean;
	} = $props();
</script>

{#snippet share()}
	<svg class="glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path
			d="M5.5 6.5H4v8h8v-8h-1.5M8 1.5v8M5.5 4 8 1.5 10.5 4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.4"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

{#snippet dots()}
	<svg class="glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<circle cx="8" cy="3.5" r="1.4" fill="currentColor" />
		<circle cx="8" cy="8" r="1.4" fill="currentColor" />
		<circle cx="8" cy="12.5" r="1.4" fill="currentColor" />
	</svg>
{/snippet}

{#snippet lines()}
	<svg class="glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path
			d="M3 4.5h10M3 8h10M3 11.5h10"
			fill="none"
			stroke="currentColor"
			stroke-width="1.4"
			stroke-linecap="round"
		/>
	</svg>
{/snippet}

<div class="how">
	{#if seen.device === 'ios'}
		<ol>
			<li>
				Tap <b>Share</b>
				{@render share()}.
				{#if seen.browser === 'safari'}
					In Safari it may be in the <b>···</b> menu beside the address.
				{:else if seen.browser === 'chrome'}
					In Chrome it’s at the end of the address bar.
				{:else}
					It’s in the browser’s toolbar or its menu.
				{/if}
			</li>
			<li>Scroll down the list and tap <b>Add to Home Screen</b>.</li>
			<li>If there’s an <b>Open as Web App</b> switch, leave it on. Tap <b>Add</b>.</li>
		</ol>
		<p class="small muted">
			Not in the list? Open this page in Safari and try from there. Apps that open links inside
			themselves often can’t add to the home screen.
		</p>
		{#if signedIn}
			<p class="small muted">
				The copy on your home screen keeps its own sign-in, apart from the browser’s, so you may
				need to sign in once more there.
			</p>
		{/if}
	{:else if seen.device === 'android'}
		<ol>
			{#if seen.browser === 'samsung'}
				<li>Tap the menu {@render lines()} at the foot of the screen.</li>
				<li>Tap <b>Add page to</b>, then <b>Home screen</b>.</li>
			{:else if seen.browser === 'chrome'}
				<li>Tap the menu {@render dots()} by the address bar.</li>
				<li>Tap <b>Install app</b> or <b>Add to home screen</b>.</li>
				<li>If it asks, choose <b>Install</b>.</li>
			{:else}
				<li>Open the browser’s menu.</li>
				<li>Look for <b>Install app</b> or <b>Add to home screen</b>, and tap it.</li>
			{/if}
		</ol>
		<p class="small muted">
			Not in the menu? Open this page in Chrome and try from there. Apps that open links inside
			themselves often can’t add to the home screen.
		</p>
	{/if}
</div>

<style>
	.how {
		display: grid;
		gap: 8px;
	}

	ol {
		display: grid;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
		counter-reset: step;
	}

	li {
		position: relative;
		padding-left: 28px;
		counter-increment: step;
	}

	/* Each step's number, in a small ring, beside it. */
	li::before {
		content: counter(step);
		position: absolute;
		top: 0.1em;
		left: 0;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		font: 600 0.75rem / 1 var(--font-sans);
		color: var(--text-secondary);
		border: 1px solid var(--border-medium);
		border-radius: 50%;
	}

	b {
		font-weight: 650;
	}

	.glyph {
		display: inline-block;
		vertical-align: -0.2em;
		color: var(--text-secondary);
	}
</style>

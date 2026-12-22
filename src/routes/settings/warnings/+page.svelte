<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { choiceFor, SELF_LABELS } from '#lib/labels/labels.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';

	/**
	 * Content warnings, an area of Settings (src/lib/settings/areas.ts): how
	 * pictures under a warning are shown in the Feed and in the rooms where
	 * members share pictures (src/lib/labels). The warnings are Bluesky's, and
	 * so are the choices: the site only reads what someone chose there, once
	 * they allow it, and says here what those choices come to. Changing them
	 * is done on Bluesky.
	 *
	 * Those choices are private and come with the rest of the person's
	 * Bluesky settings, so the page says what is read and what is dropped
	 * before the button that asks for it.
	 */

	/** What they chose on Bluesky for each kind of picture under a warning, in a word. */
	const CHOSEN = { show: 'Shown', warn: 'Covered', hide: 'Left out' } as const;
</script>

<AreaHead id="warnings" />

<Setting name="Pictures with a warning">
	{#if account.status !== 'in'}
		<p>
			Covered, in the Feed and in the rooms where members share pictures. Signed out, only graphic
			media can be uncovered. Sign in to uncover the rest, and to have the site follow what you’ve
			chosen on Bluesky.
		</p>
		<div class="row">
			<button class="btn" data-size="small" type="button" popovertarget="site-who">Sign in</button>
		</div>
	{:else if account.readingLabelPrefs === 'no'}
		<p>
			Covered, with a Show button, in the Feed and in the rooms where members share pictures. The
			site can follow what you’ve chosen on Bluesky instead, and show, cover or leave out each kind
			as Bluesky does.
		</p>
		<div class="row">
			<button
				class="btn"
				data-size="small"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={() => account.allowReadingLabelPrefs()}
			>
				Allow at {account.server ?? 'your server'}
			</button>
		</div>
		<p class="small muted">
			Those choices are private, so the site asks first. Your server hands over all of your Bluesky
			settings at once: the site keeps the ones about warnings while the page is open, drops the
			rest, and can’t change any of them.
		</p>
	{:else if labelChoices.choices}
		{const choices = $derived(labelChoices.choices)}
		<p>
			Your choices on Bluesky hold here, in the Feed and in the rooms where members share pictures.
		</p>
		<dl class="chosen">
			{#each SELF_LABELS as label (label.val)}
				<div>
					<dt>{label.name}</dt>
					<dd>{CHOSEN[choiceFor(label.val, choices)]}</dd>
				</div>
			{/each}
		</dl>
		{#if !choices.adult}
			<p>
				Adult content is off in your Bluesky settings, so what has a warning for it stays out of the
				lists here, and a link to it opens covered, with no Show button.
			</p>
		{/if}
		<p class="small muted">
			Change them in <a
				href="https://bsky.app/moderation"
				target="_blank"
				rel="noopener noreferrer"
			>
				Bluesky’s moderation settings
			</a>. The site reads them again when you come back. You always see what you posted yourself.
		</p>
	{:else if labelChoices.status === 'error'}
		<p role="alert">
			Your choices couldn’t be read just now, so everything with a warning is covered. The site
			tries again when you come back to this page.
		</p>
	{:else}
		<p class="small muted" role="status">Reading your choices from Bluesky…</p>
	{/if}
</Setting>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.chosen {
		display: grid;
		gap: 2px;
		max-width: 320px;
		margin: 0;
	}

	.chosen > div {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 6px 0;
		border-bottom: 1px solid var(--border-subtle);
	}

	.chosen > div:last-child {
		border-bottom: 0;
	}

	.chosen dt {
		font-weight: 600;
	}

	.chosen dd {
		margin: 0;
		color: var(--text-secondary);
	}
</style>

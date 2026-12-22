<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Members from '#lib/settings/Members.svelte';
	import More from '#lib/settings/More.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import Switch from '#lib/ui/Switch.svelte';

	/**
	 * Blocks and mutes, an area of Settings (src/lib/settings/areas.ts): what
	 * a member's Bluesky blocks do in the rooms, whether people they mute
	 * there are hidden from them here, and who is hidden from them now
	 * (src/lib/blocks). The page also says what a block can't do: each
	 * member's copy of the site does the hiding, so it holds only for people
	 * using the site (docs/atproto.md, "Blocks and mutes").
	 */

	const MUTES = [
		{ id: 'hide', name: 'Hide them' },
		{ id: 'show', name: 'Show them' }
	] as const;

	/** Who is hidden from them in the rooms: by name for those they block or mute, a count for those who block them. */
	const names = (why: 'blocking' | 'muted') =>
		hidden.list
			.filter((one) => one.why === why)
			.map((one) => nameOf(one.did))
			.sort((a, b) => a.localeCompare(b));
	const youBlock = $derived(names('blocking'));
	const youMute = $derived(names('muted'));
	const blockYou = $derived(hidden.list.filter((one) => one.why === 'blockedBy').length);
	const and = new Intl.ListFormat('en', { type: 'conjunction' });
</script>

<AreaHead id="blocks" />

<Members
	about="A member’s Bluesky blocks hold in the rooms too, and each member chooses whether people they mute on Bluesky are hidden from them here."
>
	<Setting name="Blocks">
		<p>
			Your Bluesky blocks hold here, both ways, moderation lists included. Neither of you sees what
			the other writes or where they are. Votes still count, without a name.
		</p>
		<p class="small muted">
			Each member’s copy of the site does the hiding, so a member using another app could still read
			what you write in the rooms, and where you are. To keep where you are from everyone,
			<a href={resolve('/settings/presence')}>hide it</a>.
		</p>
		<More name="How a block shows">
			<p>
				Where one of you wrote, the other sees “hidden because of a block”, with no name or words.
				It reads the same whoever blocked.
			</p>
			<p>
				A block made in another app holds here within a few minutes, and an unblock within about
				twenty.
			</p>
		</More>
	</Setting>

	<Setting name="People you mute on Bluesky">
		{#snippet control(by)}
			<Switch
				options={MUTES}
				value={settings.mutes}
				pick={(mutes) => settings.set({ mutes })}
				labelledby={by}
			/>
		{/snippet}
		{#if settings.mutes === 'show'}
			<p>Muting someone on Bluesky changes nothing in the rooms.</p>
		{:else if account.readingMutes === 'no'}
			<p>
				To hide them, the site has to read whom you mute, which Bluesky keeps private. It reads your
				mutes and nothing else, and can’t mute or unmute anyone.
			</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.allowReadingMutes()}
				>
					Allow at {account.server ?? 'your server'}
				</button>
			</div>
		{:else if hidden.mutes === 'error'}
			<p role="alert">
				Your mutes couldn’t be read just now. The site tries again in a few minutes.
			</p>
		{:else}
			<p>
				Where they wrote, you see a note with a Show button. They still see you, and aren’t told.
			</p>
		{/if}
	</Setting>

	<Setting name="Hidden from you now">
		{#if hidden.pending}
			<p class="small muted" role="status">
				Checking blocks with {hidden.pending}
				{hidden.pending === 1 ? 'person' : 'people'} in the rooms…
			</p>
		{/if}
		{#if youBlock.length || youMute.length || blockYou}
			<dl class="hidden-now">
				{#if youBlock.length}
					<dt>You block</dt>
					<dd>{and.format(youBlock)}</dd>
				{/if}
				{#if youMute.length}
					<dt>You mute</dt>
					<dd>{and.format(youMute)}</dd>
				{/if}
				{#if blockYou}
					<dt>Block you</dt>
					<dd>{blockYou === 1 ? 'One person' : `${blockYou} people`}</dd>
				{/if}
			</dl>
		{:else if !hidden.pending}
			<p class="muted">Nobody in the rooms.</p>
		{/if}
	</Setting>
</Members>

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.hidden-now {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 4px 16px;
		margin: 0;
	}

	.hidden-now dt {
		color: var(--text-secondary);
	}

	.hidden-now dd {
		margin: 0;
	}
</style>

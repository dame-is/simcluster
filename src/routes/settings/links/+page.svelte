<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import { isClient } from '#lib/clients/clients.ts';
	import { declaration } from '#lib/clients/declaration.svelte.ts';
	import { declares, describeEntry, splits } from '#lib/clients/declaration.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';

	/**
	 * Links, an area of Settings (src/lib/settings/areas.ts): the app that
	 * links to Bluesky profiles and posts open in (src/lib/clients), and, for
	 * someone signed in, their Aturi declaration: the public record in their
	 * account that names that app, which this page can publish
	 * (docs/atproto.md, "Where Bluesky links open").
	 *
	 * The app picked here is kept with the rest of the settings, in the
	 * browser and in the person's account once they sign in.
	 */

	/** An app picked here that their declaration doesn't name yet: what Publish would publish. */
	const toPublish = $derived(
		client.picked && isClient(client.picked) && !declares(declaration.record, client.picked)
			? client.picked
			: null
	);

	/** Whether something picked here (an app, or asking) overrides what their declaration says. */
	const differs = $derived(
		client.picked !== null && client.declared !== null && client.picked !== client.declared.waypoint
	);
</script>

<AreaHead id="links" />

<Setting name="Bluesky links">
	{#snippet control()}
		<button class="btn" data-size="small" type="button" popovertarget="settings-client">
			{client.asking ? 'Choose an app' : 'Choose another app'}
		</button>
	{/snippet}
	{#if client.asking}
		<p>A link to a Bluesky profile or post asks which app to open it in, from a short list.</p>
	{:else}
		<p>
			Links to Bluesky profiles and posts open in <strong>{client.name}</strong>{client.following
				? ', as your Aturi declaration says'
				: ''}.
		</p>
	{/if}
	<ClientChooser id="settings-client" />
</Setting>

{#if account.status === 'in'}
	<Setting name="Your Aturi declaration">
		{#if declaration.status === 'reading'}
			<p class="muted" role="status">Reading it from your account…</p>
		{:else if declaration.status === 'error'}
			<p class="muted">It couldn’t be read just now.</p>
		{:else if declaration.entry}
			<p>
				You’ve declared <strong>{describeEntry(declaration.entry)}</strong> for Bluesky links.
			</p>
		{:else}
			<p>You haven’t declared an app for Bluesky links.</p>
		{/if}
		<p class="small muted">
			A public record in your account that names the app you open links in. Aturi and other apps
			read it, and this site follows it when you haven’t picked an app here.
		</p>

		{#if (declaration.status === 'read' && toPublish) || differs}
			<div class="row">
				{#if declaration.status === 'read' && toPublish}
					<button
						class="btn"
						data-kind="primary"
						data-size="small"
						type="button"
						disabled={declaration.publishing === 'publishing' || account.busy}
						onclick={() => declaration.publish(toPublish)}
					>
						{#if declaration.publishing === 'publishing'}
							Publishing…
						{:else if account.declaring === 'no'}
							Allow at {account.server ?? 'your server'} and publish {client.name}
						{:else}
							Publish {client.name} as your declaration
						{/if}
					</button>
				{/if}
				{#if differs}
					<button
						class="btn"
						data-size="small"
						type="button"
						onclick={() => settings.set({ blueskyClient: null })}
					>
						Follow my declaration here
					</button>
				{/if}
			</div>
		{/if}
		{#if declaration.status === 'read' && toPublish}
			<p class="small muted">
				{#if declaration.record}
					Publishing rewrites that record. It replaces what it says for Bluesky links{splits(
						declaration.entry
					)
						? ', including your separate choices for phones and computers'
						: ''}, and leaves the rest as it is.
				{:else}
					Publishing creates that record in your account.
				{/if}
				{#if account.declaring === 'no'}
					Your server asks you first to let this site write that one record.
				{/if}
			</p>
		{/if}

		{#if declaration.publishing === 'published'}
			<p class="small" role="status">
				Published. Apps that read declarations will open your links there.
			</p>
		{:else if declaration.publishing === 'failed'}
			<p class="small" role="alert">It couldn’t be published just now. Try again in a moment.</p>
		{/if}

		<p class="small">
			{#if declaration.record}
				<a href="https://aturi.to/account#clients" rel="noopener noreferrer">Change it on Aturi</a>,
				where you can also pick apps for phones and computers apart, or take it down.
			{:else}
				You can also make one on
				<a href="https://aturi.to/account#clients" rel="noopener noreferrer">Aturi</a>, where you
				can pick apps for phones and computers apart.
			{/if}
		</p>
	</Setting>
{/if}

<style>
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>

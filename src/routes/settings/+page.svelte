<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Appearance from '#lib/ui/Appearance.svelte';
	import { thumb } from '#lib/ui/motion.ts';

	/**
	 * Everything a person can choose on the site, in one place: whether other
	 * members see where they are, how the site looks, and where Bluesky links
	 * open. And where all of that is kept: in this browser, and, once they
	 * sign in, in a private space in their own account, so that every device
	 * they sign in on shares it (src/lib/settings).
	 */

	const now = $derived(access());
	const member = $derived(now.kind === 'member');

	const PRESENCE = [
		{ id: 'shown', name: 'Shown' },
		{ id: 'hidden', name: 'Hidden' }
	] as const;
</script>

<svelte:head>
	<title>Settings · {SITE_NAME}</title>
</svelte:head>

<div class="page">
	<section class="intro">
		<p class="kicker mono">Yours</p>
		<h1 class="display">Settings</h1>
		<p class="lede">
			{#if settings.inAccount}
				Kept in your own account, so every device you sign in on shares them.
			{:else if account.status === 'in'}
				Kept in this browser for now.
			{:else}
				Kept in this browser. Sign in and they follow you to every device you sign in on.
			{/if}
		</p>
	</section>

	<section class="card" aria-labelledby="presence-title">
		<h2 id="presence-title">Who sees where you are</h2>
		{#if member}
			<div
				class="presence switch"
				role="group"
				aria-label="Where you are, to other members"
				{@attach thumb}
			>
				{#each PRESENCE as p (p.id)}
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={settings.presence === p.id}
						disabled={!settings.known}
						onclick={() => settings.set({ presence: p.id })}
					>
						{p.name}
					</button>
				{/each}
			</div>
			{#if !settings.known}
				<p class="small muted">Reading your settings…</p>
			{:else if settings.presence === 'shown'}
				<p>
					Other members see your disc in the room you’re in, or in the halls between rooms, while
					you have the site open.
				</p>
			{:else}
				<p>
					Nobody sees where you are. The site stops saying which room you’re in, and takes back what
					it last said. You still see yourself on the floor, faded, with a dashed edge.
				</p>
			{/if}
			<p class="small muted">
				Hiding where you are doesn’t hide what you do: a line in the chat or a stroke on the
				whiteboard still shows who made it, and when.
			</p>
		{:else}
			<p>
				Only members of the group see who is around, and each member chooses whether they are seen.
				Once you’re a member, this is where you choose.
			</p>
		{/if}
	</section>

	<section class="card" aria-labelledby="look-title">
		<h2 id="look-title">Appearance</h2>
		<Appearance />
	</section>

	<section class="card" aria-labelledby="links-title">
		<h2 id="links-title">Bluesky links</h2>
		<p>Links to Bluesky profiles and posts open in <strong>{client.current.name}</strong>.</p>
		<div class="row">
			<button class="btn" data-size="small" type="button" popovertarget="settings-client">
				Choose another app
			</button>
		</div>
		<ClientChooser id="settings-client" />
	</section>

	<section class="card" aria-labelledby="kept-title">
		<h2 id="kept-title">Where these are kept</h2>
		{#if account.status !== 'in'}
			<p>
				In this browser only. Signed in, they’re kept in a private space in your own account as
				well, and every device you sign in on shares them.
			</p>
			<div class="row">
				<button class="btn" data-size="small" type="button" popovertarget="site-who">
					Sign in
				</button>
			</div>
		{:else if settings.sync === 'reading'}
			<p class="muted">Reading them from your account…</p>
		{:else if settings.inAccount}
			<p>
				In a private space in your own account, at your host, and in this browser. Change something
				here and your other devices take it up the next time you look at them.
			</p>
			<p class="small muted">
				Only you, and apps you let in, can read that space. Your host keeps it as it keeps the rest
				of your account: private, but not encrypted. Choices you haven’t made aren’t written down,
				and nothing is written until you change something.
			</p>
		{:else if settings.sync === 'denied'}
			<p>
				In this browser for now. You signed in before the site could keep settings in your account.
				Sign in again to let it.
			</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={account.busy}
					onclick={() => account.signIn(account.handle ?? account.did ?? '')}
				>
					Sign in again
				</button>
			</div>
		{:else if settings.sync === 'unsupported'}
			<p>
				In this browser. Your host doesn’t keep private spaces yet, so they can’t go in your
				account.
			</p>
		{:else}
			<p>
				In this browser for now: your account couldn’t be reached just now. What you change holds
				here, and goes to your account once it can be reached.
			</p>
		{/if}
	</section>
</div>

<style>
	.page {
		display: grid;
		gap: 20px;
		width: min(720px, calc(100% - 2 * var(--page-edge)));
		margin: 0 auto;
		padding: calc(40px + var(--inset-top)) 0 calc(64px + var(--dock-space));
	}

	.intro {
		display: grid;
		gap: 6px;
	}

	.kicker {
		font-size: calc(0.8rem * var(--mono-scale));
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-tertiary);
	}

	h1 {
		font-size: 2.4rem;
	}

	.lede {
		font-size: 1.1rem;
	}

	.card {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	h2 {
		font-size: 1.15rem;
	}

	.presence {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 4px;
		max-width: 280px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>

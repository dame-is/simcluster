<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { knownParts, relationWords, type KnownFollower } from './read.ts';
	import { relations } from './relations.svelte.ts';

	/**
	 * How the signed-in person and an account stand with each other: who
	 * follows whom, any block, and who they follow that follows the account
	 * too (Bluesky's "known followers"). Nothing for someone signed out.
	 *
	 * `hrefFor` gives a page on this site for one of those people, when they
	 * have one; anyone else links to their profile in the app the visitor
	 * reads Bluesky with (#lib/clients).
	 */
	let {
		did,
		hrefFor = () => undefined
	}: { did: string; hrefFor?: (did: string) => string | undefined } = $props();

	const signedIn = $derived(account.status === 'in' && !!account.did);
	const self = $derived(account.did === did);

	$effect(() => {
		if (!signedIn || self) return;
		relations.want([did]);
		if (!account.stale) relations.wantKnown(did);
	});

	const relation = $derived(relations.get(did));
	const words = $derived(relationWords(relation));
	const known = $derived(relations.known(did));
	const parts = $derived(known ? knownParts(known) : null);
	const error = $derived(relations.error(did));

	const nameOf = (p: KnownFollower) => p.displayName || `@${p.handle}`;

	/**
	 * "Followed by Ada, Bo and 3 others you follow", in pieces, each name a
	 * link: to their page here if they have one, else to them in the app
	 * the visitor reads Bluesky with.
	 */
	const sentence = $derived.by(() => {
		if (!parts) return [];
		const { named, others } = parts;
		const pieces: { text: string; href?: string; away?: boolean }[] = [{ text: 'Followed by ' }];
		named.forEach((person, i) => {
			if (i > 0) pieces.push({ text: others || i < named.length - 1 ? ', ' : ' and ' });
			const here = hrefFor(person.did);
			pieces.push({
				text: nameOf(person),
				href: here ?? client.profile(person.did),
				away: !here
			});
		});
		const plural = others === 1 ? '' : 's';
		if (!named.length)
			pieces.push({ text: `${others} ${others === 1 ? 'person' : 'people'} you follow` });
		else if (others) pieces.push({ text: ` and ${others} other${plural} you follow` });
		else pieces.push({ text: ', who you follow' });
		return pieces;
	});
</script>

{#if signedIn}
	<div class="relation">
		{#if self}
			<p class="tags"><span class="pill">This is you</span></p>
		{:else}
			{#if words.length}
				<p class="tags">
					{#each words as text (text)}<span class="pill">{text}</span>{/each}
				</p>
			{:else if !relation && relations.failed(did)}
				<p class="small muted">
					How you two are connected couldn’t be checked.
					<button class="link" type="button" onclick={() => relations.retry(did)}>Try again</button>
				</p>
			{/if}

			{#if parts && known && known.count > 0}
				<p class="known small">
					{#if parts.named.length}
						<span class="faces" aria-hidden="true">
							{#each known.followers.slice(0, 3) as face (face.did)}
								<Avatar did={face.did} name={nameOf(face)} src={face.avatar} size={22} />
							{/each}
						</span>
					{/if}
					<span>
						{#each sentence as piece, i (i)}{#if piece.href}<a
									href={piece.href}
									rel={piece.away ? 'noopener noreferrer' : undefined}
								>
									{piece.text}
								</a>{:else}{piece.text}{/if}{/each}
					</span>
				</p>
			{:else if known && known.count === 0 && !relation?.blockedBy}
				<p class="small muted">Nobody you follow follows them.</p>
			{/if}

			{#if account.stale}
				<p class="small stale">
					To follow, block and see who you know in common from here, sign in again.
					<button
						class="btn"
						type="button"
						data-size="small"
						disabled={account.busy}
						onclick={() => account.signInAgain()}
					>
						Sign in again
					</button>
				</p>
			{:else if account.following === 'no'}
				<p class="small stale">
					Following, blocking and seeing who you know in common are off for this sign-in.
					<button
						class="btn"
						type="button"
						data-size="small"
						disabled={account.busy}
						onclick={() => account.allowFollowing()}
					>
						{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
					</button>
				</p>
			{/if}

			{#if error}
				<p class="small error" role="status">{error}</p>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.relation {
		display: grid;
		gap: 8px;
		justify-items: start;
	}

	.relation:empty {
		display: none;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.known {
		display: flex;
		gap: 8px;
		align-items: center;
		color: var(--text-secondary);
	}

	.faces {
		display: inline-flex;
		flex: none;
	}

	/* The faces overlap, each ringed in the paper so the edge between them shows. */
	.faces > :global(*) {
		box-shadow: 0 0 0 2px var(--bg-elevated);
	}

	.faces > :global(* + *) {
		margin-left: -6px;
	}

	.stale {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		color: var(--text-secondary);
	}

	.error {
		color: var(--danger);
	}

	.link {
		padding: 0;
		font: inherit;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>

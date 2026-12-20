<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { blocked } from './read.ts';
	import { relations } from './relations.svelte.ts';

	/**
	 * Follow an account on Bluesky, or stop. Shown only to someone signed in,
	 * and not on their own account. A press on "Following" unfollows, without
	 * asking again.
	 *
	 * `compact` is the form a card takes: an outlined button that drops its
	 * word for an icon when the card it sits in (a container named `card`) is
	 * narrow. Otherwise "Follow" is the filled button. `small` is the button's
	 * size: small unless a page sets it beside full-size ones.
	 */
	let {
		did,
		handle,
		compact = false,
		small = true
	}: { did: string; handle: string; compact?: boolean; small?: boolean } = $props();

	const signedIn = $derived(account.status === 'in' && !!account.did);
	const self = $derived(account.did === did);

	$effect(() => {
		if (signedIn && !self) relations.want([did]);
	});

	const relation = $derived(relations.get(did));
	const busy = $derived(relations.busy(did));
	const failed = $derived(!relation && relations.failed(did));
	const following = $derived(!!relation?.following);
	const blocking = $derived(!!(relation?.blocking || relation?.blockingByList));
	const stopped = $derived(blocked(relation));

	const word = $derived(
		failed ? 'Try again' : blocking ? 'Blocked' : following ? 'Following' : 'Follow'
	);
	/** Signed in, but not allowed to follow from here: the page around it offers to allow it. */
	const unallowed = $derived(account.stale || account.following === 'no');

	const title = $derived(
		account.stale
			? 'Sign in again to follow people from here'
			: account.following === 'no'
				? `Allow following at ${account.server ?? 'your host'} to follow people from here`
				: failed
					? 'Whether you follow them could not be checked. Press to check again.'
					: blocking
						? 'You block them'
						: stopped
							? 'They block you, so you can’t follow them'
							: following
								? `Unfollow @${handle}`
								: `Follow @${handle}`
	);

	function press() {
		if (failed) relations.retry(did);
		else if (following) void relations.unfollow(did);
		else void relations.follow(did);
	}
</script>

<!-- Beside a block button, a block of theirs is undone there, so this one steps aside. -->
{#if signedIn && !self && !(blocking && !compact)}
	<button
		class="btn follow"
		type="button"
		data-size={small ? 'small' : undefined}
		data-kind={compact || following || stopped || failed ? undefined : 'primary'}
		data-compact={compact ? '' : undefined}
		data-on={following && !stopped ? '' : undefined}
		disabled={unallowed || (!relation && !failed) || busy || stopped}
		aria-busy={busy || (!relation && !failed) ? 'true' : undefined}
		{title}
		onclick={press}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			{#if blocking}
				<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5" />
				<path d="m4.2 11.8 7.6-7.6" stroke="currentColor" stroke-width="1.5" />
			{:else if following && !stopped}
				<path
					d="m3 8.5 3 3 7-7"
					fill="none"
					stroke="currentColor"
					stroke-width="1.7"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			{:else if failed}
				<path
					d="M12.5 6A5 5 0 1 0 13 9.5M12.8 2.5v3.6H9.2"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			{:else}
				<circle cx="6" cy="5" r="2.6" fill="none" stroke="currentColor" stroke-width="1.5" />
				<path
					d="M1.5 13.5c.5-2.6 2.2-4 4.5-4s4 1.4 4.5 4M12.5 3.5v5M10 6h5"
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
			{/if}
		</svg>
		<span class="word">{word}</span><span class="sr-only"> @{handle}</span>
	</button>
{/if}

<style>
	.follow {
		flex: none;
	}

	/* Following: switched on, in the colours of a pressed toggle. */
	.follow[data-on] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.follow[aria-busy='true'] {
		cursor: progress;
	}

	/* In a narrow card the word gives way, and the icon says it alone. */
	@container card (max-width: 380px) {
		.follow[data-compact] {
			width: 32px;
			padding: 0;
		}

		.follow[data-compact] .word {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
			white-space: nowrap;
		}
	}

	@media (max-width: 760px) {
		@container card (max-width: 380px) {
			.follow[data-compact] {
				width: 40px;
			}
		}
	}
</style>

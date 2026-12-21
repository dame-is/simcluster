<script lang="ts">
	import { access } from '#lib/atproto/access.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { summons } from '#lib/talk/summons.svelte.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { awayFor, headline, OFFER_MS, offers, summaryOf, worthTelling } from './away.ts';
	import { away } from './away.svelte.ts';

	/**
	 * A member back after a while away is offered what happened meanwhile:
	 * a card at the top of the window, wherever they came back to, saying how
	 * long they were away and how much there is, with a way to see it
	 * (./AwaySummary.svelte) and Not now. Either answers it, for this time
	 * away, in every tab. Left up unanswered for OFFER_MS it answers itself,
	 * and the summary can still be opened from the overview for a while
	 * after.
	 *
	 * It waits until the rooms have been read, so the counts do not climb
	 * as they open, and until the account has said whether the person was
	 * on another device meanwhile (./away.svelte.ts). One thing at a time:
	 * it waits while the welcome is up (src/lib/ui/Arrival.svelte), which a
	 * member who joined before there was one has the first time they come
	 * back, while the tour's card is open, and while a call to the chat
	 * stands where it would (src/lib/talk/Summons.svelte). It is not
	 * offered when nothing was added and nothing is for them, nor when they
	 * have chosen never to be offered it (Settings).
	 *
	 * Drawn by the layout, for whoever is signed in. It comes down from the
	 * top of the window, unless less motion is asked for, and a screen
	 * reader is told politely.
	 */

	const back = $derived(away.back);
	const me = $derived(store.me);
	const settled = $derived(store.shared?.status === 'live' || store.shared?.status === 'error');
	/** The account has had its say on this return, or the choices are not kept there. */
	const vouched = $derived(
		!!back && (away.heardAt >= back.at || (settings.sync !== 'reading' && !settings.inAccount))
	);
	/** Whether the card would come up now, if there turns out to be enough to tell. */
	const due = $derived(
		!!back &&
			offers(away.choice, back, clock.now) &&
			vouched &&
			settled &&
			access().kind === 'member' &&
			!away.open &&
			!summons.waiting.length &&
			!group.welcome &&
			// About to open (src/lib/ui/Header.svelte opens it only while it is out, and only then stops asking), or open.
			!(tour.asked && guide.on) &&
			!tour.open
	);
	// Worked out only while the card could be up, not for every tick of the hours after.
	const summary = $derived(
		due && back && me
			? summaryOf(store.db, me.id, back.since, clock.now, notifications.notes)
			: null
	);
	const offered = $derived(!!summary && worthTelling(summary));
	const faces = $derived(summary?.people.slice(0, 3) ?? []);

	// Up and unanswered for long enough, it answers itself: the overview still has the summary.
	$effect(() => {
		if (!offered) return;
		const timer = setTimeout(() => away.answer(), OFFER_MS);
		return () => clearTimeout(timer);
	});
</script>

<div class="away-anchor" aria-live="polite">
	{#if offered && summary && back}
		<section class="away-note" aria-labelledby="away-note-title">
			{#if faces.length}
				<div class="faces" aria-hidden="true">
					{#each faces as by (by.id)}
						<Disc author={by} size={30} />
					{/each}
				</div>
			{/if}
			<div class="words">
				<p class="title" id="away-note-title"><strong>Welcome back</strong></p>
				<p class="said small">
					You were away for {awayFor(back.since, back.at)}. {headline(summary)}
					{#if summary.forYou.length}
						{count(summary.forYou.length, 'notification')} for you.
					{/if}
				</p>
				<div class="acts">
					<button
						class="btn"
						data-kind="primary"
						data-size="small"
						type="button"
						onclick={() => away.show()}
					>
						See what happened
					</button>
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => away.answer()}
					>
						Not now
					</button>
				</div>
			</div>
		</section>
	{/if}
</div>

<style>
	.away-anchor {
		position: fixed;
		top: calc(var(--bar-h) + var(--inset-top) + 8px);
		left: 50%;
		z-index: 44;
		width: min(420px, calc(100vw - 24px));
		translate: -50% 0;
		pointer-events: none;
	}

	/*
	 * No room's ink, since it is about all of them: the stripe down its side
	 * is the mark's three, a third each.
	 */
	.away-note {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 14px;
		padding: 14px 16px 14px 22px;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		pointer-events: auto;
		animation: away-in var(--motion-panel) var(--ease-soft);
	}

	.away-note::before {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 6px;
		background: linear-gradient(
			var(--data-1) 0 33.3%,
			var(--data-2) 33.3% 66.6%,
			var(--data-3) 66.6% 100%
		);
	}

	.away-note:not(:has(.faces)) {
		grid-template-columns: minmax(0, 1fr);
	}

	@keyframes away-in {
		from {
			opacity: 0;
			transform: translateY(-16px);
		}
	}

	.faces {
		display: flex;
		align-self: start;
	}

	.faces > :global(*:not(:first-child)) {
		margin-left: -10px;
	}

	.words {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.title {
		margin: 0;
		line-height: 1.3;
	}

	.said {
		margin: 0;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 6px;
	}

	@media (prefers-reduced-motion: reduce) {
		.away-note {
			animation: none;
		}
	}

	@media (max-width: 760px) {
		.away-anchor {
			top: calc(var(--inset-top) + 8px);
		}
	}
</style>

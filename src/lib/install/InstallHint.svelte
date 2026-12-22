<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import { fold, rise } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import HowTo from './HowTo.svelte';
	import { homeScreen } from './install.svelte.ts';

	/**
	 * The suggestion to put the site on the home screen, on a phone or a
	 * tablet, when src/lib/install/timing.ts says it is time: a card over the
	 * foot of the window, above the dock on a phone and in the corner the
	 * minimap leaves in a wider one. It asks nothing of anyone and stops
	 * nothing: the page goes on under it, and it does not take the focus.
	 *
	 * Where the browser has offered to install the site, it offers that, in
	 * one press. Everywhere else it shows the steps for the phone and
	 * browser it is in (HowTo.svelte). On an iPhone or iPad, where the
	 * Home Screen is the only place a site can send notifications from, it
	 * says so, once this build of the site can send them (docs/push.md). "Not now" puts it away for a
	 * fortnight, and the second time for good; "Got it", once the steps have
	 * been read, puts it away for good. Notifications, under Settings, keeps the steps.
	 *
	 * It waits while there is a dialog up (someone's welcome, say), and
	 * stays away from signing in and from the arcade's games, where a card
	 * over the foot of the window would be in the way of play. On a phone it
	 * stays away from Home too, whose own sheet over the floor's foot (what
	 * is picked, or the note to a visitor) has that place.
	 */

	const uid = $props.id();

	/** Whether it has come up in this visit. */
	let up = $state(false);
	/** Whether the steps are showing. */
	let open = $state(false);
	let steps = $state<HTMLElement>();

	const busy = (path: string) =>
		path.startsWith('/oauth') || /^\/arcade\/[^/]+/.test(path) || (path === '/' && display.phone);
	const path = $derived(page.url.pathname);
	const shown = $derived(up && homeScreen.due && !busy(path));

	// Once it is time, it comes up at the next count with nothing else asking for attention.
	$effect(() => {
		if (up || !homeScreen.due || busy(path)) return;
		void homeScreen.inView;
		untrack(() => {
			if (!document.querySelector('dialog[open]')) up = true;
		});
	});

	async function primary() {
		if (homeScreen.offered) return homeScreen.install();
		if (open) return homeScreen.finish();
		open = true;
		// The steps come in above the buttons: reading on from here would miss them.
		await tick();
		steps?.focus({ preventScroll: true });
	}
</script>

{#if shown}
	<aside class="hint" aria-labelledby="{uid}-title" transition:rise={{ y: 16 }}>
		<div class="head">
			<span class="mark" aria-hidden="true"><Logo /></span>
			<div class="words">
				<h2 id="{uid}-title">Put {SITE_NAME} on your home screen</h2>
				<p class="small muted">
					Then it opens from its own icon, full screen, without the browser around it.
					{#if push.reach === 'install'}
						On an iPhone or iPad, it’s also how {SITE_NAME} can send you notifications.
					{/if}
				</p>
			</div>
		</div>

		{#if open && !homeScreen.offered}
			<div class="steps small" tabindex="-1" bind:this={steps} transition:fold>
				<HowTo seen={homeScreen.seen} signedIn={!!account.did} />
			</div>
		{/if}

		<div class="row">
			<button class="btn" data-kind="primary" data-size="small" type="button" onclick={primary}>
				{homeScreen.offered ? 'Install' : open ? 'Got it' : 'Show me how'}
			</button>
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				onclick={() => homeScreen.decline()}
			>
				Not now
			</button>
		</div>
	</aside>
{/if}

<style>
	.hint {
		position: fixed;
		bottom: calc(var(--tool-edge) + var(--dock-space));
		left: var(--tool-edge);
		z-index: 35;
		display: grid;
		gap: 12px;
		width: min(360px, calc(100vw - 2 * var(--tool-edge)));
		max-height: calc(100dvh - var(--chrome-h) - 2 * var(--tool-edge));
		padding: 14px 16px 16px;
		overflow-y: auto;
		overscroll-behavior: contain;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	/* From one page to the next it stays where it is, as the site's tools do (src/motion.css). */
	:global(html[data-travel]) .hint {
		view-transition-name: home-screen-hint;
	}

	.head {
		display: flex;
		gap: 12px;
		align-items: flex-start;
	}

	.mark {
		display: grid;
		flex: none;
		--logo-size: 36px;
	}

	.words {
		display: grid;
		gap: 2px;
	}

	h2 {
		font-size: 1rem;
		line-height: 1.25;
	}

	.steps {
		outline: none;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	/*
	 * On a phone it is as wide as the dock, just above it. With the dock
	 * folded into the mark, it comes down beside the mark, its foot level
	 * with the mark's, as the other notes over the dock do (src/app.css,
	 * --dock-drop).
	 */
	@media (max-width: 760px) {
		.hint {
			right: calc(var(--dock-gap) + var(--dock-aside-right));
			bottom: calc(var(--dock-space) + 8px * (1 - var(--dock-folded)) - var(--dock-drop));
			left: calc(var(--dock-gap) + var(--dock-aside-left));
			width: auto;
			max-height: calc(100dvh - var(--dock-space) + var(--dock-drop) - var(--inset-top) - 16px);
			border-radius: var(--radius-dock);
			transition:
				bottom var(--dock-move),
				left var(--dock-step),
				right var(--dock-step);
		}
	}
</style>

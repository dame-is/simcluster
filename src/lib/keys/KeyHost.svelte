<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { corner } from '#lib/floor/corner.svelte.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { PALETTES, theme } from '#lib/theme.svelte.ts';
	import { here } from '#lib/ui/here.svelte.ts';
	import { overview } from '#lib/ui/overview.svelte.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import { trail } from '#lib/ui/trail.svelte.ts';
	import Unloaded from '#lib/ui/Unloaded.svelte';
	import { actionById } from './actions.ts';
	import Kbd from './Kbd.svelte';
	import { chordOf, chordsOf, held, spokenOf, stepOf, type Bound, type Chord } from './keys.ts';
	import { keys } from './keys.svelte.ts';

	/**
	 * Where the site's keyboard shortcuts are heard and done
	 * (src/lib/keys/actions.ts lists them). It listens on the window, after
	 * whatever the page does with a key: a key the page has used is left
	 * alone, and so is one the page keeps for itself.
	 *
	 * Going somewhere is two keys. After the first (G), the site waits a
	 * moment for the second, and if it does not come straight away it shows
	 * what each key would do next, in a strip at the foot of the window. The
	 * strip goes with the second key, with Escape, or after a few seconds.
	 *
	 * Nothing happens while something is being typed, unless the shortcut is
	 * held with ⌘, Ctrl or Alt, and nothing over a dialog except the shortcut
	 * that opened it, which closes it again.
	 */

	/** How long a first key waits for the second. */
	const WAIT_MS = 1500;
	/** How long before the strip shows what comes next: someone who knows the keys never sees it. */
	const SHOW_MS = 450;
	/** How long it waits once the strip is showing, for someone to read it. */
	const READ_MS = 6000;

	const place = $derived(here());

	let waiting = $state<{ chord: Chord; next: Bound[] } | null>(null);
	let showing = $state(false);
	let said = $state('');
	let waitTimer: ReturnType<typeof setTimeout> | undefined;
	let showTimer: ReturnType<typeof setTimeout> | undefined;

	/** The site's own popovers: going somewhere or opening something puts them away. */
	const TOOLS = ['site-go', 'site-who', 'site-look', 'site-notes'];
	function shutTools() {
		for (const id of TOOLS) {
			const pop = document.getElementById(id);
			if (pop?.matches(':popover-open')) pop.hidePopover();
		}
	}

	const shown = (el: Element | null): el is HTMLElement =>
		el instanceof HTMLElement && el.getClientRects().length > 0;

	const first = <T extends Element>(selector: string) =>
		[...document.querySelectorAll<T>(selector)].find(shown) ?? null;

	/** The page's own search box, if it has one on the screen. */
	const findBox = () => first<HTMLInputElement>('main input[type="search"]:not([disabled])');

	/** The page's box for writing in: one marked as the one, or else the first there is. */
	const writeBox = () =>
		first<HTMLElement>('main [data-write]') ??
		first<HTMLTextAreaElement>('main textarea:not([disabled]):not([readonly])');

	const bell = () => first<HTMLButtonElement>('.site .bell');

	/** Whether a shortcut can do anything here and now. One that cannot leaves its key to the page. */
	function can(id: string): boolean {
		switch (id) {
			case 'up':
				return place.up !== null;
			case 'back':
				// Where there is nowhere to go back to, the keys are left to the browser.
				return trail.any;
			case 'post':
				return account.status === 'in';
			case 'notifications':
				return !!bell();
			case 'write':
				return !!writeBox();
			case 'minimap':
				return access().kind === 'member' && !display.phone;
			default:
				return true;
		}
	}

	function run(id: string) {
		const action = actionById(id);
		if (!action) return;
		if (action.path) {
			shutTools();
			// Every path in the list is a page (./actions.ts), but there are more of them than
			// TypeScript will check against resolve's routes one by one, so it is told one.
			void goto(resolve(action.path as '/'));
			return;
		}
		switch (id) {
			case 'overview':
				shutTools();
				overview.toggle();
				break;
			case 'shortcuts':
				keys.toggleSheet();
				break;
			case 'back':
				shutTools();
				overview.hide();
				trail.jump();
				break;
			case 'find': {
				const box = findBox();
				if (box) {
					box.focus();
					box.select();
				} else {
					shutTools();
					overview.show();
				}
				break;
			}
			case 'up':
				if (place.up) void goto(resolve(place.up.href));
				break;
			case 'write':
				writeBox()?.focus();
				break;
			case 'post':
				shutTools();
				composer.show();
				break;
			case 'notifications':
				bell()?.click();
				break;
			case 'shade':
				settings.set({ theme: theme.shade === 'dark' ? 'light' : 'dark' });
				break;
			case 'palette': {
				const at = PALETTES.findIndex((p) => p.id === theme.palette);
				settings.set({ palette: PALETTES[(at + 1) % PALETTES.length].id });
				break;
			}
			case 'minimap':
				corner.set(corner.mode === 'open' ? 'folded' : 'open');
				break;
		}
	}

	/** A box being typed in, where a letter is a letter. */
	function typing(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
		if (target instanceof HTMLSelectElement) return true;
		if (!(target instanceof HTMLInputElement)) return false;
		return !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(target.type);
	}

	function stop() {
		clearTimeout(waitTimer);
		clearTimeout(showTimer);
		waiting = null;
		showing = false;
		said = '';
	}

	function wait(chord: Chord, next: Bound[]) {
		waiting = { chord, next };
		said = `${spokenOf(chord, keys.platform)}: waiting for the next key.`;
		waitTimer = setTimeout(stop, WAIT_MS);
		showTimer = setTimeout(() => {
			showing = true;
			clearTimeout(waitTimer);
			waitTimer = setTimeout(stop, READ_MS - SHOW_MS);
		}, SHOW_MS);
	}

	function onkeydown(event: KeyboardEvent) {
		if (keys.recording || event.isComposing) return;
		const chord = chordOf(event, keys.platform);
		// A held key by itself, on the way to the key it is held for: keep waiting.
		if (!chord) return;
		// The page used the key: it was not for a shortcut, and nothing waits any more.
		if (event.defaultPrevented) {
			if (waiting) stop();
			return;
		}
		const before = waiting;
		if (before && chord === 'Escape') {
			event.preventDefault();
			stop();
			return;
		}
		if (event.repeat && !before) return;
		const inBox = typing(event.target);
		const modal = document.querySelector('dialog:modal');
		const usable = keys.live.filter((b) => {
			const action = actionById(b.id);
			if (!action) return false;
			if (inBox && !held(chordsOf(b.binding)[0])) return false;
			if (modal && !(action.over && modal.classList.contains(action.over))) return false;
			if (keys.keptBy(b.binding)) return false;
			return can(b.id);
		});
		const step = stepOf(usable, before?.chord ?? null, chord);
		stop();
		if (!step) return;
		event.preventDefault();
		if ('run' in step) run(step.run);
		else wait(chord, step.wait);
	}

	/** Up to four columns of five or so, read down each column, so the strip is wide and low. */
	const columns = $derived(Math.min(4, Math.ceil((waiting?.next.length ?? 0) / 5)));
	const rows = $derived(Math.ceil((waiting?.next.length ?? 0) / Math.max(1, columns)));

	/** The name of what waits: "Go to" when every key after it goes somewhere. */
	const heading = $derived(
		waiting?.next.every((b) => actionById(b.id)?.group === 'go') ? 'Go to' : 'Then'
	);
</script>

<svelte:window {onkeydown} onblur={stop} onpointerdown={() => waiting && stop()} />

<p class="sr-only" aria-live="polite">{said}</p>

{#if waiting && showing}
	<div class="waiting" aria-hidden="true">
		<p class="head">
			<Kbd binding={waiting.chord} />
			<span>{heading}</span>
		</p>
		<ul style:--columns={columns} style:--rows={rows}>
			{#each waiting.next as b (b.binding)}
				<li>
					<Kbd binding={chordsOf(b.binding)[1]} />
					<span class="name">{actionById(b.id)?.name}</span>
				</li>
			{/each}
		</ul>
		<p class="foot mono">esc to stop</p>
	</div>
{/if}

{#if keys.sheetWanted}
	{#await import('./KeySheet.svelte') then loaded}
		<loaded.default />
	{:catch}
		<Unloaded
			onclose={() => {
				keys.hideSheet();
				keys.sheetWanted = false;
			}}
		/>
	{/await}
{/if}

<style>
	/*
	 * The strip of what the next key does, at the foot of the window and in
	 * the middle, clear of Home's tools and the minimap in the corners. On a
	 * phone, with a keyboard plugged in, it stands over the dock.
	 */
	.waiting {
		position: fixed;
		left: 50%;
		bottom: calc(20px + var(--dock-space) + var(--dock-h));
		z-index: 60;
		display: grid;
		gap: 10px;
		width: max-content;
		max-width: min(640px, calc(100vw - 32px));
		padding: 12px 16px 10px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		translate: -50% 0;
		animation: rise var(--motion-quick) var(--ease-soft);
		pointer-events: none;
	}

	@keyframes rise {
		from {
			opacity: 0;
			translate: -50% 8px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.waiting {
			animation: none;
		}
	}

	.head {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 700;
	}

	ul {
		display: grid;
		grid-template-columns: repeat(var(--columns), minmax(0, auto));
		grid-template-rows: repeat(var(--rows), auto);
		grid-auto-flow: column;
		gap: 7px 28px;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 0.88rem;
		font-weight: 600;
	}

	.name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.foot {
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}
</style>

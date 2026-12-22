<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { faceFor, wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { handleOf } from '#lib/atproto/names.svelte.ts';
	import OpenIn from '#lib/clients/OpenIn.svelte';
	import { SITE_NAME } from '#lib/site.ts';
	import { fades } from '#lib/ui/fades.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import Avatar from './Avatar.svelte';
	import { loadDirectory, shortDate } from './load.ts';
	import MemberCard, { bones } from './MemberCard.svelte';
	import type { Directory } from './members.ts';
	import { passHref } from './passes.ts';
	import { peek } from './peek.svelte.ts';
	import { profiles, wantProfiles } from './profiles.svelte.ts';

	/**
	 * The card that opens from someone's name in the chat, the forum and the
	 * other rooms (./peek.svelte.ts): one for the whole site, drawn by the
	 * layout. In a wide window it hangs from the name and follows it as the
	 * page scrolls; on a phone it comes up from the dock as a sheet.
	 *
	 * For an account in the Directory it is the small card the Directory lists
	 * (./MemberCard.svelte), with the way to their page there and to their
	 * profile in the app the visitor reads Bluesky with (src/lib/clients).
	 *
	 * Someone not in the Directory has no card there, so theirs says so, and
	 * shows only what the rooms already know of them: the face read from
	 * their own server and the handle on the group's member list. Their
	 * profile is not asked of Bluesky, which would tell Bluesky's public API
	 * who is in a members-only group (src/lib/atproto/names.svelte.ts). For
	 * the same reason it has no follow button. A guest's says they are one,
	 * and leads to their pass (./GuestsList.svelte). An account in the Directory
	 * is public already, and its card reads Bluesky as the Directory does.
	 *
	 * A press outside it, Escape, or going to another page puts it away. In a
	 * window too short for it, the card scrolls inside the box and fades where
	 * there is more (src/lib/ui/fades.ts).
	 */

	const id = 'peek';

	let node = $state<HTMLElement>();
	/** The Directory's list: undefined while it is being read, null when it could not be. */
	let directory = $state.raw<Directory | null | undefined>(undefined);

	const target = $derived(peek.for);
	const member = $derived(
		target && directory ? directory.members.find((m) => m.did === target.did) : undefined
	);
	/** For someone not in the Directory: only what this browser has already. */
	const face = $derived(target ? faceFor(target.did) : undefined);
	const name = $derived(face?.name || target?.name || '');
	const guest = $derived(!!target && !!group.guests?.has(target.did));
	const handle = $derived(
		target ? (profiles.get(target.did)?.handle ?? handleOf(target.did)) : null
	);

	// The list, the first time a card opens; after a read that failed, the next time one opens.
	$effect(() => {
		if (!peek.for) return;
		untrack(() => {
			if (directory) return;
			directory = undefined;
			loadDirectory().then(
				(found) => (directory = found),
				() => (directory = null)
			);
		});
	});

	// Their picture and name: Bluesky's for an account in the Directory, their own server's otherwise.
	$effect(() => {
		const did = peek.for?.did;
		if (!did || directory === undefined) return;
		const listed = !!member;
		untrack(() => (listed ? wantProfiles([did]) : wantFaces([did])));
	});

	// Opened for someone: show it, hang it by their name, and put the focus in it.
	$effect(() => {
		const t = peek.for;
		const el = node;
		if (!el) return;
		if (!t) {
			if (el.matches(':popover-open')) el.hidePopover();
			return;
		}
		untrack(() => {
			// From inside another popover, it opens over that one rather than putting it away.
			if (!el.matches(':popover-open')) el.showPopover({ source: t.anchor });
			void tick().then(() => {
				if (peek.for !== t) return;
				place();
				el.focus({ preventScroll: true });
			});
		});
	});

	// While it is open it follows the name as the page scrolls, and as it changes size itself.
	$effect(() => {
		if (!peek.for || !node) return;
		let frame = 0;
		const again = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(place);
		};
		const sizes = new ResizeObserver(again);
		sizes.observe(node);
		addEventListener('scroll', again, { capture: true, passive: true });
		addEventListener('resize', again);
		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			removeEventListener('scroll', again, { capture: true });
			removeEventListener('resize', again);
		};
	});

	beforeNavigate(() => peek.close());

	/**
	 * Under the name, or over it where there is no room under it, held then by
	 * its foot. A name scrolled out of the window takes its card with it. On a
	 * phone the sheet stays where the stylesheet puts it.
	 */
	function place() {
		const t = peek.for;
		const el = node;
		if (!t || !el || display.phone || !el.matches(':popover-open')) return;
		if (!t.anchor.isConnected) return;
		el.style.removeProperty('--space');
		const r = t.anchor.getBoundingClientRect();
		const view = window.visualViewport;
		const width = view?.width ?? innerWidth;
		const height = view?.height ?? innerHeight;
		if (r.bottom < 0 || r.top > height) {
			peek.close();
			return;
		}
		const w = el.offsetWidth;
		const h = el.offsetHeight;
		const x = Math.max(8, Math.min(r.left - 8, width - w - 8));
		const under = height - 8 - (r.bottom + 6);
		const over = r.top - 6 - 8;
		const down = h <= under || under >= over;
		el.style.setProperty('--x', `${Math.round(x)}px`);
		el.style.setProperty('--top', down ? `${Math.round(r.bottom + 6)}px` : 'auto');
		el.style.setProperty('--bottom', down ? 'auto' : `${Math.round(height - r.top + 6)}px`);
		el.style.setProperty('--space', `${Math.round(Math.max(down ? under : over, 200))}px`);
	}

	function toggled(event: ToggleEvent) {
		// Shut and opened again at once (a press on another name): it is open, for them.
		if (event.newState !== 'closed' || node?.matches(':popover-open')) return;
		const t = peek.for;
		if (!t) return;
		peek.close();
		// Put away by Escape: the focus goes back to the name it came from (not to a disc beside it,
		// which is out of the keys' way).
		const lost = document.activeElement === document.body || node?.contains(document.activeElement);
		if (lost && t.anchor.isConnected && t.anchor.tabIndex >= 0)
			t.anchor.focus({ preventScroll: true });
	}
</script>

<div
	{id}
	class="peek"
	popover
	role="dialog"
	aria-labelledby="{id}-title"
	tabindex="-1"
	bind:this={node}
	ontoggle={toggled}
>
	{#if target}
		<div class="head">
			<h2 id="{id}-title" class="title">{name}</h2>
			<SheetClose target={id} />
		</div>

		<!-- What scrolls, in a window too short for the card: the box keeps its edge, and this fades (fades.ts). -->
		<div class="scroll" {@attach fades}>
			{#if directory === undefined}
				<div class="card">{@render bones()}</div>
			{:else if directory && member}
				<div class="card"><MemberCard {directory} {member} /></div>
			{:else}
				<div class="card outside">
					<span class="strip">
						<Logo />
						<span class="display">{SITE_NAME}</span>
						{#if guest}<span class="pass mono">Guest</span>{/if}
					</span>
					<span class="face">
						<Avatar did={target.did} {name} src={face?.photo} size={48} shape="photo" />
						<span class="who">
							<strong>{name}</strong>
							{#if handle}<span class="handle mono">@{handle}</span>{/if}
							<span class="where mono">
								{guest
									? 'Asked in by the group'
									: directory
										? `Not in the Directory’s list of ${shortDate(directory.gathered).replaceAll(' ', '\u00a0')}`
										: 'The Directory’s list didn’t load'}
							</span>
						</span>
					</span>
				</div>
			{/if}

			<div class="actions">
				{#if directory === undefined}
					<i class="bone" data-shape="block" style:--bone-w="8.5em" style:--bone-h="32px"></i>
				{:else if member}
					<a
						class="btn"
						data-size="small"
						href={resolve('/directory/[account]', { account: member.slug })}
					>
						Directory page
					</a>
				{:else if guest}
					<a class="btn" data-size="small" href={passHref(target.did)}>Guest pass</a>
				{/if}
				<OpenIn did={target.did} small />
			</div>
		</div>
	{/if}
</div>

<style>
	/* Hung from the name: where, place() works out. */
	.peek {
		position: fixed;
		inset: auto;
		top: var(--top, 50%);
		bottom: var(--bottom, auto);
		left: var(--x, 50%);
		width: min(calc(var(--cell) * 8.5), calc(100vw - 16px));
		max-height: var(--space, calc(100dvh - 16px));
		margin: 0;
		padding: 0;
		/* Its own type, and the Directory's ink for the card's edge, whatever room it opened in. */
		font-size: 1rem;
		line-height: 1.5;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		--room: var(--room-directory);
		outline: none;
	}

	.peek:popover-open {
		display: flex;
		flex-direction: column;
		animation: peek-open var(--motion-panel) var(--ease-soft);
	}

	/* The card and what can be done from it: the padding is theirs, so they can scroll under the box's edge. */
	.scroll {
		display: grid;
		gap: 8px;
		min-height: 0;
		padding: 8px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	@keyframes peek-open {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
	}

	/* In a wide window the card says who it is; the heading is for a screen reader, and for a phone's sheet. */
	.head {
		display: contents;
	}

	.title {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.card {
		display: grid;
		min-height: 92px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}

	/* Someone not in the Directory: a card in the same form, with nothing the list would have given. */
	.outside {
		grid-template-rows: auto 1fr;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.outside .strip {
		display: flex;
		gap: 8px;
		align-items: center;
		height: 30px;
		padding: 0 12px 0 10px;
		font-size: 0.86rem;
		background: var(--bg-secondary);
		border-bottom: var(--edge) solid var(--border-subtle);
		--logo-size: 22px;
	}

	.outside .pass {
		margin-left: auto;
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-secondary);
	}

	.outside .face {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		padding: 10px 12px;
	}

	.outside .who {
		display: grid;
		min-width: 0;
		line-height: 1.25;
	}

	.outside .who > :not(.where) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.outside strong {
		font-size: 0.98rem;
		font-weight: 650;
	}

	.outside .handle {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.outside .where {
		margin-top: 4px;
		line-height: 1.35;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	@media (prefers-reduced-motion: reduce) {
		.peek:popover-open {
			animation: none;
		}
	}

	/* On a phone, a sheet from the dock, like the other lists the page opens, with its heading and a way to shut it. */
	@media (max-width: 760px) {
		.peek {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			border-radius: var(--radius-dock);
		}

		.peek::backdrop {
			background: var(--veil);
		}

		/* The heading stays put, and the card scrolls under it. */
		.head {
			display: flex;
			flex: none;
			gap: 12px;
			align-items: center;
			justify-content: space-between;
			min-width: 0;
			padding: 12px 12px 0;
		}

		.scroll {
			padding: 8px 12px 12px;
		}

		.title {
			position: static;
			width: auto;
			height: auto;
			overflow: hidden;
			clip: auto;
			font-size: 1rem;
			text-overflow: ellipsis;
		}
	}
</style>

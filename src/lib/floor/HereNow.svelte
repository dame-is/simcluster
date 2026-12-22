<script lang="ts">
	import { resolve } from '$app/paths';
	import { client } from '#lib/clients/client.svelte.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import PokeButton from '#lib/poke/PokeButton.svelte';
	import PresenceFold from '#lib/settings/PresenceFold.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { moved, pop } from '#lib/ui/motion.ts';
	import PersonName from '#lib/ui/PersonName.svelte';
	import Roll from '#lib/ui/Roll.svelte';
	import SheetClose from '#lib/ui/SheetClose.svelte';
	import ActiveNow from './ActiveNow.svelte';
	import Minimap from './Minimap.svelte';
	import { seek } from './seek.svelte.ts';

	/**
	 * Who is in a room, at the head of its page: their discs, the first six,
	 * and how many more. Pressed, they open who is here by name, with their
	 * statuses, each a way to their profile, and beside each the button that
	 * pokes them (src/lib/poke); the minimap, for who is
	 * everywhere else and a way there; under it, how many in the cluster are
	 * active on Bluesky now, and the way to the Map (ActiveNow.svelte); and,
	 * at the foot, your status and who sees where you are, folded into one
	 * row that unfolds into the way to change them
	 * (src/lib/settings/PresenceFold.svelte).
	 *
	 * A profile is a page in the Directory for someone in the list it reads,
	 * and otherwise their profile in the app this visitor reads Bluesky with.
	 * The list is read the first time this opens (the Directory's code with
	 * it, not with every room), and until then the names are not links.
	 *
	 * Until it is known who is around, a bone stands after the discs for
	 * whoever else may be here, so being shown alone is not taken for being
	 * alone.
	 */
	let { here, name }: { here: Person[]; name: string } = $props();

	const id = $props.id();
	const people = $derived(presence.people);
	let button = $state<HTMLButtonElement>();
	let sheet = $state<HTMLElement>();
	/** Whoever a name in the list is pointing out on the map. */
	let lit = $state<string | null>(null);
	/** Each account's name in the Directory's addresses, by DID, once the list has been read. */
	let slugs = $state<Map<string, string> | null>(null);

	function profileOf(did: string) {
		if (!slugs) return undefined;
		const slug = slugs.get(did);
		return slug
			? { href: resolve('/directory/[account]', { account: slug }), outside: false }
			: { href: client.profile(did), outside: true };
	}

	/**
	 * Under the discs, its right edge on theirs, as far as the window lets it,
	 * and no taller than what is left above a phone's dock. The list of
	 * accounts is asked for as it opens.
	 */
	function place(event: ToggleEvent) {
		if (event.newState !== 'open' || !button || !sheet) return;
		const at = button.getBoundingClientRect();
		const edge = 8;
		const width = Math.min(340, innerWidth - 2 * edge);
		const left = Math.max(edge, Math.min(at.right - width, innerWidth - width - edge));
		sheet.style.setProperty('--x', `${Math.round(left)}px`);
		sheet.style.setProperty('--y', `${Math.round(at.bottom + 8)}px`);
		sheet.style.setProperty('--w', `${Math.round(width)}px`);
		// An empty list is one that couldn't be read, so it is asked for again.
		if (slugs?.size) return;
		import('#lib/directory/load.ts')
			.then(({ loadDirectory }) => loadDirectory())
			.then(
				(directory) => (slugs = new Map(directory.members.map((m) => [m.did, m.slug]))),
				() => (slugs = new Map())
			);
	}

	const hide = () => sheet?.hidePopover();
	/** Whether you are unfolded at the foot: folded again when the sheet is put away. */
	let mine = $state(false);
</script>

<button
	class="discs"
	type="button"
	popovertarget="{id}-pop"
	title={presence.known
		? `${count(here.length, 'person', 'people')} here now`
		: 'Looking for who is here'}
	bind:this={button}
>
	<!-- The discs part for someone who comes in, and close up behind someone who leaves. -->
	{#each here.slice(0, 6) as person (person.key)}
		<span
			class="one"
			data-sought={seek.did === person.did || undefined}
			animate:moved
			in:pop={{ delay: 60 }}
			out:pop
		>
			<Disc {person} size={26} />
		</span>
	{/each}
	{#if here.length > 6}
		<span class="more">+<Roll value={here.length - 6} /></span>
	{/if}
	{#if !presence.known}
		<span class="one"><i class="bone" data-shape="disc" style:--bone-s="26px"></i></span>
	{/if}
	<span class="sr-only">
		{presence.known
			? `${count(here.length, 'person', 'people')} here now.`
			: 'Looking for who is here.'}
		See who, and who is in the other rooms
	</span>
</button>

<div
	id="{id}-pop"
	class="sheet"
	popover
	bind:this={sheet}
	onbeforetoggle={place}
	ontoggle={(event) => {
		if (event.newState === 'closed') mine = false;
	}}
>
	<div class="head">
		<h3 id="{id}-here">In {name} now</h3>
		<SheetClose target="{id}-pop" />
	</div>
	<div class="scroll" {@attach fades}>
		<section aria-labelledby="{id}-here">
			<ul class="list">
				{#each here as person (person.key)}
					{const profile = $derived(profileOf(person.did))}
					{#snippet row()}
						<Disc {person} size={28} badge={false} />
						<PersonName {person} />
						{#if person.you}<span class="pill">you</span>{/if}
						{#if profile}
							<svg class="go" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
								{#if profile.outside}
									<path
										d="M6 3.5h6.5V10M12.25 3.75 4 12"
										fill="none"
										stroke="currentColor"
										stroke-width="1.5"
									/>
								{:else}
									<path
										d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
										fill="none"
										stroke="currentColor"
										stroke-width="1.5"
									/>
								{/if}
							</svg>
						{/if}
					{/snippet}
					<li
						onpointerenter={() => (lit = person.key)}
						onpointerleave={() => (lit = null)}
						onfocusin={() => (lit = person.key)}
						onfocusout={() => (lit = null)}
					>
						{#if profile && !profile.outside}
							<a
								class="row"
								href={profile.href}
								aria-label="{person.you ? 'Your' : `${nameOf(person)}’s`} profile"
								onclick={hide}
							>
								{@render row()}
							</a>
						{:else if profile}
							<a
								class="row"
								href={profile.href}
								rel="noopener noreferrer"
								aria-label="{person.you ? 'Your' : `${nameOf(person)}’s`} profile {client.inApp}"
								onclick={hide}
							>
								{@render row()}
							</a>
						{:else}
							<div class="row">{@render row()}</div>
						{/if}
						<PokeButton {person} small />
					</li>
				{/each}
			</ul>
		</section>

		<section aria-labelledby="{id}-around">
			<h3 id="{id}-around">Around now</h3>
			<div class="map"><Minimap {people} here={presence.place} {lit} onjump={hide} /></div>
			<div class="cluster"><ActiveNow onjump={hide} /></div>
		</section>
	</div>

	<div class="mine">
		<PresenceFold where={false} bind:open={mine} />
	</div>
</div>

<style>
	.discs {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: -4px;
		padding: 4px;
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		border-radius: 999px;
		cursor: pointer;
		transition: background var(--motion-quick) var(--ease-soft);
	}

	.discs:hover,
	.discs:has(+ .sheet:popover-open) {
		background: color-mix(in srgb, var(--room, var(--text-primary)) 12%, transparent);
	}

	.one {
		display: inline-flex;
		border-radius: 50%;
	}

	/* The one who was looked for: ringed in the room's ink, with a ripple going out from it a few times. */
	.one[data-sought] {
		box-shadow:
			0 0 0 2px var(--bg-primary),
			0 0 0 4px var(--room);
		animation: sought 1s var(--ease-soft) 3;
	}

	@keyframes sought {
		from {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 4px var(--room),
				0 0 0 4px color-mix(in srgb, var(--room) 60%, transparent);
		}

		to {
			box-shadow:
				0 0 0 2px var(--bg-primary),
				0 0 0 4px var(--room),
				0 0 0 14px transparent;
		}
	}

	.more {
		margin-left: 2px;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--text-secondary);
	}

	/* It unrolls downward out of the discs. */
	.sheet {
		position: fixed;
		inset: var(--y, 64px) auto auto var(--x, 8px);
		width: var(--w, 340px);
		max-height: calc(100dvh - var(--y, 64px) - var(--dock-space) - 12px);
		margin: 0;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: here-shut var(--motion-quick) var(--ease-exit) both;
	}

	.sheet:popover-open {
		display: flex;
		flex-direction: column;
		animation: here-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes here-open {
		from {
			clip-path: inset(-24px -24px 100% -24px);
		}

		to {
			clip-path: inset(-24px);
		}
	}

	@keyframes here-shut {
		from {
			clip-path: inset(-24px);
		}

		to {
			clip-path: inset(-24px -24px 100% -24px);
		}
	}

	/* The heading stays put, with the way to put the sheet away on a phone, and the rest scrolls under it. */
	.head {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 14px 16px 6px;
	}

	.head h3 {
		margin: 0;
	}

	.scroll {
		display: grid;
		gap: 14px;
		min-height: 0;
		padding: 0 8px 12px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	h3 {
		margin: 0 8px 6px;
	}

	.map {
		padding: 0 8px;
	}

	.cluster {
		margin-top: 8px;
	}

	.list {
		display: grid;
		gap: 1px;
		list-style: none;
	}

	/* A name, and beside it the button that pokes them, where there is one. */
	.list li {
		display: flex;
		align-items: center;
		gap: 6px;
		padding-right: 4px;
	}

	.list li:has(:global(.poke)) {
		padding-right: 8px;
	}

	.row {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 10px;
		min-width: 0;
		min-height: 44px;
		padding: 4px 8px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	a.row:hover {
		background: var(--bg-secondary);
	}

	.go {
		flex: none;
		margin-left: auto;
		color: var(--text-tertiary);
	}

	a.row:hover .go {
		color: var(--text-primary);
	}

	.mine {
		flex: none;
		padding: 4px 8px 8px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	@media (prefers-reduced-motion: reduce) {
		.one[data-sought] {
			animation: none;
		}
	}
</style>

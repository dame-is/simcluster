<script lang="ts">
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold, moved, rise } from '#lib/ui/motion.ts';
	import PersonName from '#lib/ui/PersonName.svelte';

	/**
	 * Everyone else who is around, a row each: their disc, their name and where
	 * they are. It is the list in Home's who is around (Around.svelte) and in
	 * the sheet a phone's dock opens (Whereabouts.svelte). What pressing a row
	 * does is for whatever holds the list to say (`onperson`), and a row that
	 * is pointed at can point its person out on a map beside the list (`lit`).
	 *
	 * The list is kept short. Past six others it shows five, and the rest as a
	 * pile of small discs with how many more, which unfolds (`all`). Someone
	 * arriving rises into the list, and the others make room.
	 *
	 * Until it is known who is around (`presence.known`), a row of bones stands
	 * where the others will be, so someone arriving is not told they are alone
	 * just because the others have not been read yet.
	 */
	let {
		people,
		onperson,
		lit = $bindable(null),
		all = $bindable(false)
	}: {
		people: Person[];
		onperson: (person: Person) => void;
		/** Whoever a row is pointing out, by their key. */
		lit?: string | null;
		/** Whether the rest of the list is unfolded. Whatever holds the list folds it again as it is put away. */
		all?: boolean;
	} = $props();

	/** How many others the list shows before it folds the rest away. */
	const SOME = 5;

	const uid = $props.id();

	const others = $derived(people.filter((person) => !person.you));
	/** Folding away just one more would save nothing. */
	const folds = $derived(others.length > SOME + 1);
	const first = $derived(folds ? others.slice(0, SOME) : others);
	const rest = $derived(folds ? others.slice(SOME) : []);
</script>

{#snippet row(person: Person)}
	{const room = $derived(roomById(person.place))}
	<button
		class="row"
		type="button"
		style:--room={room?.color}
		onclick={() => onperson(person)}
		onpointerenter={() => (lit = person.key)}
		onpointerleave={() => (lit = null)}
		onfocus={() => (lit = person.key)}
		onblur={() => (lit = null)}
	>
		<Disc {person} size={26} badge={false} />
		<PersonName {person} />
		<span class="where mono">
			{#if room}<i class="swatch" aria-hidden="true"></i>{/if}
			{room ? room.name : 'between rooms'}
		</span>
	</button>
{/snippet}

<ul>
	{#each first as person, i (person.key)}
		<li animate:moved={{ i }} transition:rise>{@render row(person)}</li>
	{/each}
	{#if !presence.known}
		<li class="waiting">
			<i class="bone" data-shape="disc" style:--bone-s="26px" aria-hidden="true"></i>
			<i class="bone" style:--bone-w="7.5em" aria-hidden="true"></i>
			<span class="sr-only">Looking for who else is around</span>
		</li>
	{/if}
</ul>
{#if all && rest.length}
	<ul id="{uid}-rest" transition:fold>
		{#each rest as person, i (person.key)}
			<li animate:moved={{ i }} transition:rise>{@render row(person)}</li>
		{/each}
	</ul>
{/if}
{#if rest.length}
	<button
		class="more"
		type="button"
		aria-expanded={all}
		aria-controls="{uid}-rest"
		onclick={() => (all = !all)}
	>
		{#if !all}
			<span class="pile" aria-hidden="true" transition:fold={{ axis: 'x' }}>
				{#each rest.slice(0, 4) as person (person.key)}
					<Disc {person} size={20} badge={false} />
				{/each}
			</span>
		{/if}
		<span>{all ? 'Show fewer' : `${rest.length} more`}</span>
		<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
			<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</button>
{/if}
{#if presence.known && !others.length}
	<p class="alone small muted">Nobody else is around right now.</p>
{/if}

<style>
	ul {
		display: grid;
		gap: 1px;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 36px;
		padding: 3px 8px;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.row:hover {
		background: var(--bg-secondary);
	}

	/* Where whoever else is around will be, once it is known. */
	.waiting {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 36px;
		padding: 4px 8px;
	}

	.where {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 5px;
		margin-left: auto;
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	.swatch {
		width: 8px;
		height: 8px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}

	/* The rest of the list, folded: a pile of their discs and how many, level with the rows. */
	.more {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 34px;
		padding: 3px 8px;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.more:hover {
			background: var(--bg-secondary);
		}
	}

	.chevron {
		margin: 0 -2px;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.more[aria-expanded='true'] .chevron {
		rotate: 180deg;
	}

	.pile {
		display: flex;
		padding-left: 6px;
	}

	.pile > :global(*) {
		margin-left: -6px;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--bg-elevated);
	}

	.alone {
		margin: 0;
		padding: 8px 8px 4px;
	}

	/* For a thumb. */
	@media (max-width: 760px) {
		.row,
		.waiting {
			min-height: 46px;
		}

		.more {
			min-height: 44px;
		}
	}
</style>

<script lang="ts">
	import { nameOf, type Person } from '#lib/data/presence.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import Disc from '#lib/ui/Disc.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import Roll from '#lib/ui/Roll.svelte';

	/**
	 * Who is around, as a tool in the corner of Home: how many, and a list of
	 * them that opens upward out of it. Each name in the list says where its
	 * person is, and pressing one points them out among the rooms. Under the
	 * list, who sees where you are.
	 *
	 * Only a member is shown who is around, so only a member has this.
	 */
	let { people, onperson }: { people: Person[]; onperson: (person: Person) => void } = $props();

	const uid = $props.id();
	let list = $state<HTMLElement>();
</script>

<button class="btn around" data-size="small" type="button" popovertarget="{uid}-list">
	<i class="live" aria-hidden="true"></i>
	<span><Roll value={people.length} /> around</span>
	<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d="m4 9.5 4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
</button>

<div id="{uid}-list" class="who rise" popover bind:this={list}>
	<h3>Around now</h3>
	<ul class="rise-body" {@attach fades}>
		{#each people as person (person.key)}
			{const room = $derived(roomById(person.place))}
			<li>
				<button
					class="row"
					type="button"
					style:--room={room?.color}
					onclick={() => {
						list?.hidePopover();
						onperson(person);
					}}
				>
					<Disc {person} size={26} />
					<span class="row-name">{nameOf(person)}</span>
					{#if person.you}<span class="pill">you</span>{/if}
					<span class="where mono">
						{#if room}<i class="swatch" aria-hidden="true"></i>{/if}
						{room ? room.name : 'between rooms'}
					</span>
				</button>
			</li>
		{/each}
	</ul>
	<div class="mine">
		<PresenceChoice />
	</div>
</div>

<style>
	.around {
		gap: 7px;
		min-height: 34px;
		box-shadow: var(--shadow-tool);
	}

	.live {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.chevron {
		margin: 0 -2px;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.around:has(+ .who:popover-open) .chevron {
		rotate: 180deg;
	}

	/* The list stands over the corner it came out of (the unrolling is `.rise`, in src/app.css). */
	.who {
		inset: auto var(--tool-edge) calc(var(--tool-edge) + 40px) auto;
		width: min(300px, calc(100vw - 2 * var(--tool-edge)));
		max-height: min(60dvh, 480px);
		padding: 10px 0 0;
		border-radius: var(--radius-card);
	}

	h3 {
		margin: 0 16px 6px;
	}

	ul {
		display: grid;
		gap: 1px;
		padding: 0 8px 8px;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 40px;
		padding: 4px 8px;
		text-align: left;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	.row:hover {
		background: var(--bg-secondary);
	}

	.row-name {
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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

	.mine {
		flex: none;
		padding: 12px 16px 16px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.swatch {
		width: 8px;
		height: 8px;
		background: var(--room);
		border-radius: min(2px, var(--radius-control));
	}
</style>

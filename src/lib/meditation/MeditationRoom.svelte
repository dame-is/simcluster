<script lang="ts" module>
	/** The room's layout with nothing in it yet: the circle, the way to begin, and the column beside. */
	export { bones };
</script>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import { presence, type Person } from '#lib/data/presence.svelte.ts';
	import { names } from '#lib/floor/minimap.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import {
		BREATH_MS,
		breathAt,
		clockText,
		LEAD,
		leftText,
		LENGTHS,
		lengthText,
		lengthWord,
		sameSit,
		sitEnd,
		sitsOf,
		timeText,
		type Circle,
		type Sit
	} from './sits.ts';
	import { sitting } from './sitting.svelte.ts';

	/*
	 * A clock of the room's own, a second at a time, for the count down to a
	 * sit and the time left in one. The site's clock ticks twice a minute.
	 */
	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// Leaving the room is leaving the sit.
	onDestroy(() => sitting.away());

	const here = $derived(presence.in('meditation'));
	const circles = $derived(sitsOf(here, now));
	const mine = $derived(sitting.sit);
	/** The sit the circle shows: the one this tab is in, or else the one that leads. */
	const shown = $derived<Circle<Person> | null>(
		circles.find((circle) => sameSit(circle.sit, mine)) ?? circles[0] ?? null
	);
	/** Any other sit going on at the same time, which the circle does not show. */
	const also = $derived(circles.filter((circle) => circle !== shown));
	const phase = $derived(shown?.phase ?? 'idle');
	const inIt = $derived(!!shown && sameSit(shown.sit, mine));

	/**
	 * Who sits round the circle: the people in the sit it shows, or with no
	 * sit, everyone in the room. You sit at the foot of it, nearest you, and
	 * the others go round from there.
	 */
	const round = $derived.by(() => {
		const people = shown ? shown.people : here;
		return [...people].sort((a, b) => Number(b.you) - Number(a.you));
	});
	/** Who else is in the room but not in the sit the circle shows. */
	const besides = $derived(
		shown ? here.filter((person) => !person.you && !shown.people.includes(person)) : []
	);
	const others = $derived(round.filter((person) => !person.you));

	/** How far through the sit it is, 0 to 1. */
	const through = $derived(
		shown && phase === 'sitting'
			? Math.min(1, (now - shown.sit.start) / (sitEnd(shown.sit) - shown.sit.start))
			: 0
	);

	/** Where on the circle each person sits, as a fraction of its width from the middle. */
	function seat(i: number, n: number) {
		const angle = Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n);
		return { x: Math.cos(angle) * RING, y: Math.sin(angle) * RING };
	}
	/** The circle the people sit on, as a fraction of the stage's width from its middle. */
	const RING = 0.42;
	const discSize = $derived(round.length > 14 ? 28 : round.length > 8 ? 34 : 40);

	/*
	 * The breath the room keeps, the same for everyone because it goes by the
	 * clock (src/lib/meditation/sits.ts). The circle grows and shrinks with
	 * it by CSS, set going at the right point in the breath; the words change
	 * by a timer, so they still change where motion is turned down and the
	 * circle stays still.
	 */
	const offset = -(Date.now() % BREATH_MS);
	let way = $state(breathAt(Date.now()).way);
	$effect(() => {
		let timer: ReturnType<typeof setTimeout>;
		const next = () => {
			const breath = breathAt(Date.now());
			way = breath.way;
			timer = setTimeout(next, breath.turns + 20);
		};
		next();
		return () => clearTimeout(timer);
	});

	/** Several names said as a list: "Ana", "Ana and Bo", "Ana, Bo and 3 more". */
	const nameList = (people: readonly Person[]) =>
		names(
			people.map((p) => p.name || 'Someone'),
			4
		);
	const withWhom = (people: readonly Person[]) => {
		const list = people.filter((person) => !person.you);
		return list.length ? `, with ${nameList(list)}` : '';
	};

	const begin = () => sitting.begin(sitting.length);
	const join = (sit: Sit) => sitting.join(sit);
</script>

{#snippet bones()}
	<div class="medi">
		<section class="main">
			<div class="stage" aria-hidden="true">
				<i class="bone breath-bone" data-shape="disc"></i>
			</div>
			<div class="panel card act">
				<i class="bone" style:--bone-w="9em"></i>
				<div class="lengths">
					{#each [1, 2, 3, 4, 5, 6] as i (i)}
						<i class="bone" data-shape="block" style:--bone-w="4.2em"></i>
					{/each}
				</div>
				<i class="bone" data-shape="block" style:--bone-w="8em"></i>
			</div>
		</section>
		<aside>
			<div class="panel card">
				<i class="bone" style:--bone-w="5em"></i>
				<i class="bone" data-shape="block" style:--bone-w="10em"></i>
				<i class="bone" style:--bone-w="7em"></i>
				<i class="bone" data-shape="block" style:--bone-w="10em"></i>
			</div>
			<div class="how">
				{#each [92, 84, 96, 70] as w (w)}
					<i class="bone" style:--bone-w="{w}%"></i>
				{/each}
			</div>
		</aside>
	</div>
{/snippet}

<div class="medi" data-sitting={inIt && phase === 'sitting' ? '' : undefined}>
	<section class="main">
		<div class="stage" data-phase={phase}>
			<div
				class="breath"
				role="img"
				aria-label="A circle that grows as you breathe in, for four seconds, and shrinks as you breathe out, for six."
				style:animation-delay="{offset}ms"
			></div>

			<svg class="ring" viewBox="-50 -50 100 100" aria-hidden="true">
				<circle class="track" r={RING * 100} />
				{#if phase === 'sitting'}
					<circle
						class="gone"
						r={RING * 100}
						pathLength="1"
						stroke-dasharray="1"
						stroke-dashoffset={1 - through}
					/>
				{/if}
			</svg>

			<div class="middle" aria-hidden="true">
				{#if phase === 'gathering' && shown}
					<span class="over small">Begins in</span>
					<span class="big mono">{clockText(shown.sit.start - now)}</span>
				{:else if phase === 'sitting' && shown && (!inIt || sitting.time)}
					<span class="big mono">{clockText(sitEnd(shown.sit) - now)}</span>
					<span class="under small">left</span>
				{:else}
					<span class="word">{way === 'in' ? 'Breathe in' : 'Breathe out'}</span>
				{/if}
			</div>

			{#each round as person, i (person.key)}
				{const at = $derived(seat(i, round.length))}
				<div class="seat" style:--x={at.x} style:--y={at.y}>
					<Disc {person} size={discSize} />
				</div>
			{/each}
		</div>

		<div class="panel card act" aria-live="polite">
			{#if shown && inIt && phase === 'gathering'}
				<p>
					<strong>Settle in.</strong> The bell rings at {timeText(shown.sit.start)} to begin {lengthText(
						shown.sit.minutes
					)}{withWhom(shown.people)}.
				</p>
				<div class="row">
					<button class="btn" type="button" onclick={() => sitting.leave()}>Leave</button>
				</div>
			{:else if shown && inIt}
				<p class="quiet">
					Sitting{withWhom(shown.people)}.
					{#if !sitting.time}The bell rings when it is over.{/if}
				</p>
				<div class="row">
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => sitting.leave()}
					>
						Leave quietly
					</button>
				</div>
			{:else if shown && phase === 'gathering'}
				<p>
					A {lengthWord(shown.sit.minutes)} sit begins at {timeText(shown.sit.start)}{withWhom(
						shown.people
					)}.
				</p>
				<div class="row">
					<button class="btn" data-kind="primary" type="button" onclick={() => join(shown.sit)}>
						Join
					</button>
				</div>
			{:else if shown}
				<p>
					A {lengthWord(shown.sit.minutes)} sit is under way, {leftText(
						sitEnd(shown.sit) - now
					)}{withWhom(shown.people)}. You can join it now and sit what is left.
				</p>
				<div class="row">
					<button class="btn" data-kind="primary" type="button" onclick={() => join(shown.sit)}>
						Join
					</button>
				</div>
			{:else}
				{#if sitting.done}
					{const { sit, sat, with: them } = $derived(sitting.done)}
					<p>
						<strong>
							{sat < sit.minutes
								? `That was the last ${sat === 1 ? 'minute' : lengthText(sat)} of a ${lengthWord(sit.minutes)} sit`
								: `That was ${lengthText(sit.minutes)}`}
						</strong>{them.length ? `, sat with ${names(them, 4)}` : ''}.
					</p>
				{/if}
				<div class="begin">
					<span class="label" id="medi-length">
						{sitting.done ? 'Sit again' : 'Begin a sit'}{others.length
							? `, and ${others.length === 1 ? 'whoever is here' : 'the others here'} can join`
							: ''}
					</span>
					<div class="lengths" role="group" aria-labelledby="medi-length">
						{#each LENGTHS as minutes (minutes)}
							<button
								class="btn"
								data-size="small"
								type="button"
								aria-pressed={sitting.length === minutes}
								aria-label={lengthText(minutes)}
								onclick={() => (sitting.length = minutes)}
							>
								{minutes} min
							</button>
						{/each}
					</div>
					<div class="row">
						<button class="btn" data-kind="primary" type="button" onclick={begin}>
							Begin {lengthText(sitting.length)}
						</button>
					</div>
					<p class="small muted">
						It begins on the minute, at least {Math.round(LEAD / 1000)} seconds from now, so whoever is
						around has time to come in.
					</p>
				</div>
			{/if}

			{#if sitting.bell && sitting.muted && mine}
				<p class="note small">
					Your browser is holding the bell back until the page is pressed.
					<button class="link" type="button" onclick={() => sitting.setBell(true)}>
						Let it ring
					</button>
				</p>
			{/if}
			{#if settings.hidden && (mine || !shown)}
				<p class="note small muted">
					You hide where you are, so the others will not see you sitting. You can still sit with
					them.
				</p>
			{/if}
		</div>

		{#each also as circle (circle.key)}
			<div class="also card">
				<p class="small">
					Another sit: {lengthText(circle.sit.minutes)},
					{circle.phase === 'gathering'
						? `begins at ${timeText(circle.sit.start)}`
						: leftText(sitEnd(circle.sit) - now)}, with {nameList(circle.people)}.
				</p>
				{#if !sameSit(circle.sit, mine)}
					<button class="btn" data-size="small" type="button" onclick={() => join(circle.sit)}>
						Join that one
					</button>
				{/if}
			</div>
		{/each}

		{#if besides.length}
			<p class="besides small muted">
				Here too, not sitting: {nameList(besides)}.
			</p>
		{/if}
	</section>

	<aside>
		<div class="panel card prefs">
			<div class="pref">
				<span class="label" id="medi-bell">The bell</span>
				<div class="lengths" role="group" aria-labelledby="medi-bell">
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={sitting.bell}
						onclick={() => sitting.setBell(true)}
					>
						On
					</button>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={!sitting.bell}
						onclick={() => sitting.setBell(false)}
					>
						Off
					</button>
					<button
						class="btn"
						data-kind="quiet"
						data-size="small"
						type="button"
						onclick={() => sitting.hear()}
					>
						Hear it
					</button>
				</div>
				<p class="small muted">Once to begin, twice at the end. Only you hear yours.</p>
			</div>
			<div class="pref">
				<span class="label" id="medi-time">Time left, while you sit</span>
				<div class="lengths" role="group" aria-labelledby="medi-time">
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={sitting.time}
						onclick={() => sitting.setTime(true)}
					>
						Shown
					</button>
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={!sitting.time}
						onclick={() => sitting.setTime(false)}
					>
						Hidden
					</button>
				</div>
			</div>
			<p class="small muted">Kept in this browser.</p>
		</div>

		<div class="how small">
			<p>
				Anyone here can begin a sit, and anyone can join it, before it begins or while it is under
				way. Everyone in it hears the bell at the same moment.
			</p>
			<p>
				Between sits, the circle breathes: in for four seconds, out for six. It goes by the clock,
				so everyone in the room breathes with the same circle.
			</p>
			<p>
				While you sit, the site keeps your screen on where your browser lets it. Going to another
				room leaves the sit. Nothing is kept once it is over.
			</p>
		</div>
	</aside>
</div>

<style>
	.medi {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.main,
	aside {
		display: grid;
		gap: 16px;
	}

	/* ─── The circle ─── */

	.stage {
		position: relative;
		width: min(100%, calc(var(--cell) * 12));
		aspect-ratio: 1;
		justify-self: center;
		container-type: inline-size;
	}

	.breath,
	.breath-bone {
		position: absolute;
		inset: 21%;
		border-radius: 50%;
	}

	.breath {
		background: radial-gradient(
			circle,
			color-mix(in srgb, var(--room) 30%, var(--bg-elevated)) 0 38%,
			color-mix(in srgb, var(--room) 14%, var(--bg-elevated)) 72%
		);
		box-shadow: 0 0 0 1px color-mix(in srgb, var(--room) 28%, transparent);
		scale: 0.66;
		animation: breathe 10s infinite;
	}

	/* In for four seconds of the ten, out for six (BREATH in src/lib/meditation/sits.ts). */
	@keyframes breathe {
		0% {
			scale: 0.66;
			animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1);
		}
		40% {
			scale: 1;
			animation-timing-function: cubic-bezier(0.45, 0, 0.55, 1);
		}
		100% {
			scale: 0.66;
		}
	}

	.ring {
		position: absolute;
		inset: 0;
		overflow: visible;
		fill: none;
	}

	.track {
		stroke: color-mix(in srgb, var(--room) 26%, transparent);
		stroke-width: 0.6;
	}

	.gone {
		stroke: var(--room);
		stroke-width: 1.4;
		stroke-linecap: round;
		/* From the top, going round the way a clock does. */
		rotate: -90deg;
		transition: stroke-dashoffset 1s linear;
	}

	.middle {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 2px;
		text-align: center;
		pointer-events: none;
	}

	.big {
		font-size: clamp(1.6rem, 9cqi, 2.6rem);
		font-weight: 600;
		letter-spacing: 0.02em;
		color: var(--text-primary);
	}

	.word {
		font-family: var(--font-display);
		font-weight: var(--display-weight);
		font-size: clamp(1.1rem, 6cqi, 1.6rem);
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
	}

	.over,
	.under {
		color: var(--text-secondary);
	}

	.seat {
		position: absolute;
		left: calc(50% + var(--x) * 100%);
		top: calc(50% + var(--y) * 100%);
		translate: -50% -50%;
		display: grid;
		padding: 3px;
		border-radius: 50%;
		background: var(--bg-primary);
		transition:
			left var(--motion-panel) var(--ease-soft),
			top var(--motion-panel) var(--ease-soft);
	}

	/* ─── Beginning, joining, leaving ─── */

	.act {
		display: grid;
		gap: 12px;
	}

	.act p {
		max-width: 60ch;
	}

	.begin {
		display: grid;
		gap: 10px;
	}

	.begin .label,
	.pref .label {
		margin: 0;
	}

	.lengths {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.quiet {
		color: var(--text-secondary);
	}

	.note {
		padding-top: 10px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.link {
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	.also {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 16px;
	}

	.besides {
		margin-left: 4px;
	}

	/* ─── Beside ─── */

	.prefs {
		display: grid;
		gap: 16px;
	}

	.pref {
		display: grid;
		gap: 8px;
	}

	.how {
		display: grid;
		gap: 10px;
		margin: 0 4px;
		color: var(--text-secondary);
	}

	/* While sitting, all but the circle steps back. */
	aside,
	.act,
	.also,
	.besides {
		transition: opacity var(--motion-travel) var(--ease-soft);
	}

	[data-sitting] aside,
	[data-sitting] .also,
	[data-sitting] .besides {
		opacity: 0.35;
	}

	[data-sitting] aside:hover,
	[data-sitting] aside:focus-within {
		opacity: 1;
	}

	@media (max-width: 760px) {
		.medi {
			grid-template-columns: minmax(0, 1fr);
			gap: 24px;
		}
	}
</style>

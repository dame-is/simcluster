<script lang="ts" module>
	/** How far in from each edge of the window something stands, in pixels. */
	export type Inset = { top: number; right: number; bottom: number; left: number };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { innerHeight, innerWidth } from 'svelte/reactivity/window';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { handedPass } from '#lib/atproto/guests.ts';
	import Badge from '#lib/directory/Badge.svelte';
	import { cardNumber, dayOf, loadDirectory } from '#lib/directory/load.ts';
	import type { Directory, Member } from '#lib/directory/members.ts';
	import { profiles, unread } from '#lib/directory/profiles.svelte.ts';
	import { EASE, QUICK, still } from './motion.ts';

	/**
	 * What someone sees the moment they have joined the group: their badge is
	 * made out in front of them and handed over, and then they are asked in.
	 * src/lib/ui/Arrival.svelte shows it, in its dialog, which this fills.
	 *
	 * It goes in three parts.
	 *
	 *   It opens out of the box that held the invitation (`from` is where
	 *   that box stood), the way a room opens out of its tile.
	 *   A slot comes down and feeds the badge out, foot first, a push at a
	 *   time. Let go, the badge drops, swings once and hangs, and a light
	 *   passes across it. Then the words and the way in come up under it.
	 *   Enter, and the badge goes to their disc among the site's tools, which
	 *   is where their account is from then on, while the paper parts down
	 *   the middle like two doors and the site is there behind it.
	 *
	 * This is the one place on the site that takes its time: about three
	 * seconds, once, for something that happens to a person once. It is made
	 * of the same lengths and curves as everything else (src/app.css), and it
	 * keeps nobody waiting. The way in can be pressed from the first moment,
	 * before it can be seen, by anyone who has it in focus; a press anywhere
	 * else jumps to the badge handed over; a second press while the doors
	 * part puts the screen away at once. Everything rests where it ends, so
	 * where less motion is asked for the badge is simply there, with the way
	 * in under it, and Enter closes the screen in one go.
	 *
	 * Once handed over, the badge leans towards a mouse and catches the light
	 * where the pointer is.
	 *
	 * Someone who joined before there was any of this has it the next time
	 * they are here (`late`), with words that say so and the day they did
	 * join on the badge.
	 *
	 * A guest is handed a guest pass, with words of their own: someone with
	 * the group's guest role, or someone who has just joined and is not on
	 * the saved list while the group is invite-only, since then only an admin's
	 * asking gets them in and the role may not have been given yet (handedPass in src/lib/atproto/guests.ts).
	 */
	let {
		titleId,
		groupName,
		late = false,
		since = null,
		from = null,
		onenter
	}: {
		/** The id its heading takes, which names the dialog. */
		titleId: string;
		groupName: string;
		/** Whether they joined a while ago, and are only now being handed their badge. */
		late?: boolean;
		/** When they joined, as their confirmation has it: null when that is not known. */
		since?: string | null;
		/** Where the box it takes over from stood. Left out, it fades in. */
		from?: Inset | null;
		/** Called when they have gone in, for the screen to be put away. */
		onenter: () => void;
	} = $props();

	/** How long the doors take to part, and so how long going in takes, in milliseconds. */
	const PART = 480;
	/** The moment the doors hold before they part, while the badge sets off. */
	const HOLD = 60;
	/** In case the last thing to arrive never says it has: the whole handing over, and a little more. */
	const LONGEST = 4000;

	let root = $state<HTMLElement>();
	let scene = $state<HTMLElement>();
	let words = $state<HTMLElement>();
	let hang = $state<HTMLElement>();
	let tilt = $state<HTMLElement>();
	let way = $state<HTMLButtonElement>();

	/** The saved list, for their number, label and colour. */
	let directory = $state.raw<Directory>();
	/** Their entry in it: null when they are not on it, undefined until it has been read. */
	let member = $state.raw<Member | null>();
	/** True once the badge has been handed over and the way in is showing. */
	let handed = $state(false);
	let leaving = $state(false);
	/** True while the words reach past the foot of the window, where the way in is kept in sight. */
	let tall = $state(false);

	const did = $derived(account.did ?? '');
	// Their own picture and name, whatever their profile asks of signed-out apps: this is them, signed in.
	const me = $derived(did ? profiles.get(did) : undefined);
	const called = $derived(me?.displayName?.trim() || me?.handle || '');
	/** A window with little room gets the smaller badge. */
	const small = $derived((innerHeight.current ?? 800) < 720 || (innerWidth.current ?? 400) < 340);
	/** One with very little, a small phone or a phone on its side, gets it without the strip along its foot. */
	const short = $derived((innerHeight.current ?? 800) < 600);

	/** The day they joined, where they are, as the saved list writes a day: null when it is not known. */
	const day = $derived(dayOf(since));

	/** Whether what they are handed is a guest pass. A list that did not load leaves it to the role. */
	const guest = $derived(
		handedPass({
			roles: group.standing?.roles,
			justJoined: !late,
			inviteOnly: group.face?.joinPolicy === 'invite',
			onList: directory && member !== undefined ? member !== null : undefined
		})
	);

	let timer: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		// The way in has the focus from the start, so Enter is all it takes.
		way?.focus({ preventScroll: true });
		const whose = did;
		loadDirectory().then(
			(read) => {
				directory = read;
				member = read.members.find((m) => m.did === whose) ?? null;
			},
			() => (member = null)
		);
		if (still()) handed = true;
		else timer = setTimeout(() => (handed = true), LONGEST);

		// Whether the words fit above the foot of the window, looked at again whenever anything changes size.
		const fit = new ResizeObserver(() => {
			if (!scene || !words) return;
			const foot = parseFloat(getComputedStyle(scene).paddingBottom) || 0;
			tall = words.offsetTop + words.offsetHeight + foot > scene.clientHeight + 1;
		});
		for (const part of [scene, hang, words]) if (part) fit.observe(part);

		return () => {
			clearTimeout(timer);
			fit.disconnect();
		};
	});

	/** Jump to the badge handed over: everything that was on its way is where it ends. */
	function skip() {
		if (handed) return;
		for (const motion of root?.getAnimations({ subtree: true }) ?? []) {
			try {
				motion.finish();
			} catch {
				// One that goes round and round (a bone, while their picture is read) has no end to jump to.
			}
		}
		handed = true;
	}

	/** Put the screen away, and go on to `to` if there is somewhere to go. */
	function gone(to?: string) {
		clearTimeout(timer);
		onenter();
		if (to) void goto(to);
	}

	/** Their disc among the site's tools, if it is on the page and showing. */
	function disc(): DOMRect | null {
		const box = document.querySelector('.site .who .disc')?.getBoundingClientRect();
		return box && box.width > 0 && box.height > 0 ? box : null;
	}

	/**
	 * Go in. The badge goes to their disc while the doors part, and the screen
	 * is put away when they have. Asked a second time, it is put away at once.
	 */
	export function enter(to?: string) {
		if (leaving || still()) return gone(to);
		skip();
		leaving = true;

		const card = hang?.getBoundingClientRect();
		const home = disc();
		if (card && home && card.width > 0) {
			const dx = home.left + home.width / 2 - (card.left + card.width / 2);
			const dy = home.top + home.height / 2 - (card.top + card.height / 2);
			tilt?.animate(
				[
					{ transform: 'translate(0, 0) scale(1)', opacity: 1 },
					{ opacity: 1, offset: 0.72 },
					{
						transform: `translate(${dx}px, ${dy}px) scale(${home.width / card.width})`,
						opacity: 0
					}
				],
				{ duration: PART + HOLD, easing: EASE.move, fill: 'forwards' }
			);
		} else {
			// Nowhere to go to: it lifts off the paper and is gone.
			tilt?.animate(
				[
					{ transform: 'translate(0, 0) scale(1)', opacity: 1 },
					{ transform: 'translate(0, -18px) scale(1.04)', opacity: 0 }
				],
				{ duration: QUICK, easing: EASE.exit, fill: 'forwards' }
			);
		}
		clearTimeout(timer);
		timer = setTimeout(() => gone(to), PART + HOLD);
	}

	/** A press that is not on a button: it hurries the handing over, or the going in. */
	function pressed(event: MouseEvent) {
		if ((event.target as Element | null)?.closest('a, button')) return;
		if (leaving) gone();
		else skip();
	}

	/** Lean the badge towards a mouse, and put the light where the pointer is. */
	function lean(event: PointerEvent) {
		if (!handed || leaving || event.pointerType !== 'mouse' || still() || !hang || !tilt) return;
		const card = hang.getBoundingClientRect();
		const across = Math.max(-1, Math.min(1, (event.clientX - card.left) / card.width - 0.5));
		const down = Math.max(-1, Math.min(1, (event.clientY - card.top) / card.height - 0.5));
		tilt.style.setProperty('--lean-y', `${(across * 16).toFixed(2)}deg`);
		tilt.style.setProperty('--lean-x', `${(down * -12).toFixed(2)}deg`);
		tilt.style.setProperty('--glare-x', `${((across + 0.5) * 100).toFixed(1)}%`);
		tilt.style.setProperty('--glare-y', `${((down + 0.5) * 100).toFixed(1)}%`);
		tilt.style.setProperty('--glare', '1');
	}

	function level() {
		for (const name of ['--lean-x', '--lean-y', '--glare']) tilt?.style.removeProperty(name);
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the way in is a button, and has the focus) -->
<div
	class="welcome"
	bind:this={root}
	data-from={from ? '' : undefined}
	data-handed={handed ? '' : undefined}
	data-leaving={leaving ? '' : undefined}
	data-size={small ? 'small' : 'full'}
	data-tall={tall ? '' : undefined}
	style:--from-top={from ? `${from.top}px` : undefined}
	style:--from-right={from ? `${from.right}px` : undefined}
	style:--from-bottom={from ? `${from.bottom}px` : undefined}
	style:--from-left={from ? `${from.left}px` : undefined}
	style:--part="{PART}ms"
	style:--hold="{HOLD}ms"
	onclick={pressed}
	onpointermove={lean}
	onpointerleave={level}
>
	<div class="doors" aria-hidden="true">
		<i class="door" data-side="left"></i>
		<i class="door" data-side="right"></i>
	</div>

	<div class="scene" bind:this={scene}>
		<div class="issue">
			<div class="slot mono" aria-hidden="true">
				<span>{groupName} · {guest ? 'guests' : 'members'}</span>
				<i class="lamp"></i>
			</div>
			<div class="feed">
				<div class="out">
					<div class="hang" bind:this={hang}>
						<div class="tilt" bind:this={tilt}>
							<Badge
								{did}
								name={account.name}
								handle={account.handle}
								pronouns={me?.pronouns}
								avatar={me?.avatar}
								pending={!!did && unread(did)}
								{directory}
								{member}
								joined={day}
								{guest}
								size={small ? 'small' : 'full'}
								foot={!short}
								fresh
							/>
						</div>
					</div>
				</div>
			</div>
		</div>

		<div class="words" bind:this={words}>
			{#if guest}
				<h2 id={titleId} class="display" style:--i="0">
					{late ? 'Here’s your guest pass' : 'You’re in'}
				</h2>
				<p id="{titleId}-line" style:--i="1">
					Welcome to {groupName}{called ? `, ${called}` : ''}. {late
						? 'Your guest pass opens'
						: 'This is your guest pass, and it opens'} every members’ room. What you write in them is
					kept in your own account, and only members can read it.
				</p>
			{:else if late}
				<h2 id={titleId} class="display" style:--i="0">Here’s your badge</h2>
				<p id="{titleId}-line" style:--i="1">
					You joined {groupName} before badges were handed out{called ? `, ${called}` : ''}. This
					one is yours{#if member}, No. {cardNumber(member.number)}{/if}.
				</p>
			{:else}
				<h2 id={titleId} class="display" style:--i="0">You’re in</h2>
				<p id="{titleId}-line" style:--i="1">
					Welcome to {groupName}{called ? `, ${called}` : ''}. This is your badge{#if member}, No. {cardNumber(
							member.number
						)}{/if}. What you write in the rooms is kept in your own account, and only members can
					read it.
				</p>
			{/if}
			<div
				class="row"
				style:--i="2"
				onanimationend={(event) => {
					if (event.target === event.currentTarget) handed = true;
				}}
			>
				<button
					class="btn"
					data-kind="primary"
					type="button"
					bind:this={way}
					aria-describedby="{titleId}-line"
					onclick={() => enter()}
				>
					Enter
				</button>
				<a
					class="btn"
					data-kind="quiet"
					href={resolve('/chat')}
					onclick={(event) => {
						// A plain press goes in first and on to the chat after; any other kind is the browser's.
						if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
							return;
						event.preventDefault();
						enter(resolve('/chat'));
					}}
				>
					Say hello in the chat
				</a>
			</div>
		</div>
	</div>
</div>

<style>
	.welcome {
		/*
		 * When each thing happens, counted from when the screen opens: the
		 * slot comes down, the badge is fed out, it is let go, the light
		 * passes while it settles, the words come up. The badge reads the
		 * light from here.
		 */
		--at-slot: 200ms;
		--at-feed: 480ms;
		--feed: 1500ms;
		--at-go: calc(var(--at-feed) + var(--feed));
		--sheen-at: calc(var(--at-go) + 360ms);
		--at-words: calc(var(--at-go) + 560ms);

		position: absolute;
		inset: 0;
		overflow: hidden;
		color: var(--text-primary);
		animation: welcome-fade var(--motion-panel) var(--ease-soft) backwards;
	}

	/* Out of the box the invitation was in, as a room opens out of its tile. */
	.welcome[data-from] {
		animation: welcome-open var(--motion-travel) var(--ease-move) backwards;
	}

	@keyframes welcome-fade {
		from {
			opacity: 0;
		}
	}

	@keyframes welcome-open {
		from {
			clip-path: inset(
				var(--from-top) var(--from-right) var(--from-bottom) var(--from-left) round
					var(--radius-card)
			);
		}

		to {
			clip-path: inset(0 round 0px);
		}
	}

	/* ─── The paper, which is two doors ─── */

	.doors {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: 1fr 1fr;
	}

	/*
	 * Each half is the site's paper with its grid drawn, set out from the
	 * middle of the window, so the two halves' lines meet and the paper reads
	 * as one sheet until it parts.
	 */
	.door {
		position: relative;
		background-color: var(--bg-primary);
		background-image:
			linear-gradient(var(--grid-line) 1px, transparent 1px),
			linear-gradient(90deg, var(--grid-line) 1px, transparent 1px);
		background-size: var(--cell) var(--cell);
		transition:
			translate var(--part) var(--ease-move) var(--hold),
			box-shadow var(--motion-quick) var(--ease-soft);
	}

	.door[data-side='left'] {
		background-position: right top;
	}

	.door[data-side='right'] {
		background-position: left top;
	}

	/* The edge each door has where the two meet: not drawn while the paper is one sheet. */
	.door::after {
		position: absolute;
		top: 0;
		bottom: 0;
		width: var(--edge);
		content: '';
		background: var(--border-strong);
		opacity: 0;
		transition: opacity var(--motion-press) linear;
	}

	.door[data-side='left']::after {
		right: 0;
	}

	.door[data-side='right']::after {
		left: 0;
	}

	/* Going in: the edges show where they meet, and then they part, each a little past its side of the window. */
	[data-leaving] .door {
		box-shadow: var(--shadow-pop);
	}

	[data-leaving] .door::after {
		opacity: 1;
	}

	[data-leaving] .door[data-side='left'] {
		translate: -102% 0;
	}

	[data-leaving] .door[data-side='right'] {
		translate: 102% 0;
	}

	/* ─── What stands on it ─── */

	.scene {
		/* The room under the way in. */
		--foot: calc(24px + env(safe-area-inset-bottom, 0px));

		position: relative;
		display: grid;
		gap: 22px;
		align-content: safe center;
		justify-items: center;
		height: 100%;
		padding: calc(24px + var(--inset-top)) var(--page-edge) var(--foot);
		overflow: hidden auto;
		overscroll-behavior: contain;
	}

	.issue {
		display: grid;
		justify-items: center;
	}

	/*
	 * The slot the badge comes out of: a bar of ink a little wider than the
	 * badge, with a lamp that blinks while it works. Once the badge is out it
	 * goes back up, and is not seen again.
	 */
	.slot {
		position: relative;
		z-index: 1;
		display: flex;
		gap: 12px;
		align-items: center;
		justify-content: space-between;
		width: 320px;
		max-width: calc(100vw - 2 * var(--page-edge));
		height: 26px;
		padding: 0 10px;
		font-size: calc(0.7rem * var(--mono-scale));
		font-weight: 600;
		color: var(--text-on-accent);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		white-space: nowrap;
		background: var(--fill-primary);
		border-radius: var(--radius-card);
		/* The mouth: a darker line along its foot, which the badge comes out from under. */
		box-shadow: inset 0 -3px 0 rgb(0 0 0 / 0.28);
		opacity: 0;
		animation:
			slot-down var(--motion-panel) var(--ease-soft) var(--at-slot) both,
			slot-up var(--motion-quick) var(--ease-exit) calc(var(--at-go) + 260ms) forwards;
	}

	[data-size='small'] .slot {
		width: 268px;
	}

	.slot > span {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.lamp {
		flex: none;
		width: 6px;
		height: 6px;
		background: currentColor;
		border-radius: 50%;
		animation: slot-lamp var(--feed) linear var(--at-feed) backwards;
	}

	@keyframes slot-down {
		from {
			opacity: 0;
			translate: 0 -10px;
		}

		to {
			opacity: 1;
			translate: 0 0;
		}
	}

	@keyframes slot-up {
		from {
			opacity: 1;
			translate: 0 0;
		}

		to {
			opacity: 0;
			translate: 0 -10px;
		}
	}

	/* On for each push, off between them. */
	@keyframes slot-lamp {
		0%,
		24%,
		27%,
		51%,
		54%,
		78% {
			opacity: 1;
		}

		25%,
		26%,
		52%,
		53%,
		79%,
		80% {
			opacity: 0.25;
		}

		81% {
			opacity: 1;
		}
	}

	/*
	 * Where the badge comes out. While it is being fed, nothing shows above
	 * the slot's foot: the badge is there, higher up, and cut away. Its
	 * shadow and its swing are let past the other three sides.
	 */
	.feed {
		/* Tucked a little under the slot, and with room at its foot for the drop the badge hangs at. */
		margin: -2px 0 10px;
		animation: feed-mouth var(--at-go) linear backwards;
	}

	@keyframes feed-mouth {
		from,
		to {
			clip-path: inset(0 -80px -120px -80px);
		}
	}

	/* Fed out foot first, in four pushes with a breath between. */
	.out {
		animation: feed-out var(--feed) linear var(--at-feed) backwards;
	}

	@keyframes feed-out {
		0% {
			translate: 0 -101%;
			animation-timing-function: var(--ease-move);
		}

		22% {
			translate: 0 -76%;
		}

		27% {
			translate: 0 -76%;
			animation-timing-function: var(--ease-move);
		}

		49% {
			translate: 0 -51%;
		}

		54% {
			translate: 0 -51%;
			animation-timing-function: var(--ease-move);
		}

		76% {
			translate: 0 -26%;
		}

		81% {
			translate: 0 -26%;
			animation-timing-function: var(--ease-move);
		}

		100% {
			translate: 0 0;
		}
	}

	/* Let go, it drops a little, swings once from where a lanyard would hold it, and hangs. */
	.hang {
		translate: 0 10px;
		transform-origin: 50% 0;
		animation: feed-drop 620ms var(--ease-soft) var(--at-go) backwards;
	}

	@keyframes feed-drop {
		from {
			translate: 0 0;
			rotate: 0deg;
		}

		30% {
			translate: 0 15px;
			rotate: -1.8deg;
		}

		62% {
			rotate: 1deg;
		}

		to {
			translate: 0 10px;
			rotate: 0deg;
		}
	}

	/*
	 * The badge itself, off the paper once it is let go: it leans towards a
	 * mouse (--lean-x and --lean-y, which `lean` sets), and goes to their disc
	 * when they go in.
	 */
	.tilt {
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		transform: perspective(900px) rotateX(var(--lean-x, 0deg)) rotateY(var(--lean-y, 0deg));
		transition: transform var(--motion-quick) var(--ease-soft);
		animation: feed-lift var(--motion-panel) var(--ease-soft) var(--at-go) backwards;
	}

	@keyframes feed-lift {
		from {
			box-shadow: 0 0 0 rgb(0 0 0 / 0);
		}
	}

	/* ─── The words, and the way in ─── */

	.words {
		display: grid;
		gap: 10px;
		justify-items: center;
		max-width: 30em;
		text-align: center;
		transition: opacity var(--motion-quick) var(--ease-exit);
	}

	.words > * {
		animation: words-up var(--motion-panel) var(--ease-soft) calc(var(--at-words) + var(--i) * 70ms)
			backwards;
	}

	@keyframes words-up {
		from {
			opacity: 0;
			translate: 0 10px;
		}
	}

	h2 {
		font-size: clamp(1.9rem, 6vw, 2.6rem);
		line-height: 1.05;
	}

	p {
		color: var(--text-secondary);
		text-wrap: pretty;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: center;
		margin-top: 8px;
	}

	.row > .btn[data-kind='primary'] {
		min-width: 9em;
	}

	[data-leaving] .words {
		opacity: 0;
	}

	/*
	 * Where the words reach past the foot of the window (a small phone, a
	 * long name, large type), the way in does not go down with them. It stays
	 * at the foot on a strip of paper, and the rest moves under it.
	 */
	[data-tall] .row {
		position: sticky;
		/* Measured from inside the room the scene keeps under it, so this is where it would rest anyway. */
		bottom: 0;
		z-index: 2;
	}

	/* The strip: paper, let in softly along its top, and drawn out to both edges of the window, which takes no room. */
	[data-tall] .row::before {
		position: absolute;
		inset: -20px 0 calc(-1 * var(--foot));
		z-index: -1;
		content: '';
		border-image: linear-gradient(transparent, var(--bg-primary) 20px) fill 0 / 0 / 0 100vw;
	}

	/* A window with little room: everything sits closer. */
	[data-size='small'] .scene {
		--foot: calc(14px + env(safe-area-inset-bottom, 0px));

		gap: 16px;
		padding-top: calc(14px + var(--inset-top));
	}

	[data-size='small'] .words {
		gap: 6px;
	}

	[data-size='small'] h2 {
		font-size: 1.7rem;
	}

	[data-size='small'] p {
		font-size: 0.94rem;
	}

	/* A phone on its side: the badge on the left, the words beside it. */
	@media (max-height: 520px) and (min-width: 600px) {
		.scene {
			grid-template-columns: auto minmax(0, 26em);
			gap: 32px;
			align-items: center;
			justify-content: center;
		}

		.words {
			justify-items: start;
			text-align: left;
		}

		.row {
			justify-content: flex-start;
		}
	}

	/*
	 * Where less motion is asked for, nothing here moves: the badge is there,
	 * and the way in under it. The slot only ever has work to show,
	 * so it is left out. A delay is not shortened by the rule at the end of
	 * src/app.css, so what would have waited its turn is told not to.
	 */
	@media (prefers-reduced-motion: reduce) {
		.welcome,
		.welcome * {
			animation: none !important;
		}

		.slot {
			visibility: hidden;
		}

		.door {
			transition: none;
		}
	}

	/* Where the system picks the colours, the paper is the system's and its grid is not drawn. */
	@media (forced-colors: active) {
		.door {
			background-image: none;
		}

		[data-tall] .row::before {
			border-image: none;
			box-shadow: 0 0 0 100vmax Canvas;
			clip-path: inset(0 -100vmax);
		}
	}
</style>

<script lang="ts">
	import { onDestroy } from 'svelte';
	import { actionById, PAGE_KEYS, type Action } from './actions.ts';
	import Kbd from './Kbd.svelte';
	import {
		chordOf,
		chordsOf,
		clashes,
		held,
		MOST,
		refusal,
		spokenOf,
		textOf,
		withoutShift,
		type Binding,
		type Chord
	} from './keys.ts';
	import { keys } from './keys.svelte.ts';

	/**
	 * One shortcut on the Keyboard shortcuts page: its name, its keys, and the
	 * way to change them. Each binding can be taken away, and new keys added
	 * by pressing them: press Add keys, then the keys. A second key pressed
	 * within a second makes it two keys, one after the other (G then H), and
	 * Enter keeps it as one. Escape stops, as does pressing anywhere else.
	 *
	 * Keys that another shortcut has are not taken from it without asking.
	 * Keys a page keeps for itself can be had, with a word on where they will
	 * not work.
	 */

	let { action }: { action: Action } = $props();

	/** How long after the first key a second can still come, to make two. */
	const SECOND_MS = 1000;

	const bindings = $derived(keys.keysOf(action.id));
	const name = $derived(action.name);

	let recording = $state(false);
	let caught = $state<Chord[]>([]);
	/** What is being held down while keys are recorded, before the key it is held for. */
	let holding = $state<string[]>([]);
	let message = $state('');
	let said = $state('');
	let asking = $state<{ binding: Binding; from: { id: string; name: string }[] } | null>(null);
	let button = $state<HTMLButtonElement>();
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Keys pressed to record go no further than here, and the key let go after them neither. */
	let swallowUp = false;

	const text = (binding: Binding) => textOf(binding, keys.platform);

	/** Where a page keeps the first key of a binding for itself, and what that key does there. */
	function keptOn(binding: Binding) {
		const first = withoutShift(chordsOf(binding)[0]);
		return PAGE_KEYS.flatMap((page) => {
			if (!page.claims.includes(first)) return [];
			const line = page.keys.find((l) => l.keys.some((k) => withoutShift(k) === first));
			return [{ where: page.where, does: line?.does }];
		});
	}

	function start() {
		if (recording) return;
		message = '';
		asking = null;
		caught = [];
		holding = [];
		recording = true;
		keys.recording = true;
		said = `Recording keys for ${name}. Press them now, or Escape to stop.`;
		button?.focus();
	}

	function end() {
		clearTimeout(timer);
		recording = false;
		keys.recording = false;
		holding = [];
	}

	function stop() {
		end();
		caught = [];
		said = 'Stopped.';
	}

	function finish() {
		const binding = caught.join(' ');
		end();
		caught = [];
		if (!binding) return;
		const refused = refusal(binding);
		if (refused) {
			message = refused;
			said = refused;
			return;
		}
		if (bindings.includes(binding)) {
			message = `${name} already has ${text(binding)}.`;
			said = message;
			return;
		}
		const from = keys.bound
			.filter((b) => b.id !== action.id && clashes(b.binding, binding))
			.map((b) => ({ id: b.id, name: actionById(b.id)?.name ?? b.id }))
			.filter((one, i, all) => all.findIndex((o) => o.id === one.id) === i);
		if (from.length) {
			asking = { binding, from };
			said = `${text(binding)} is already used for ${from.map((f) => f.name).join(' and ')}.`;
			return;
		}
		add(binding);
	}

	/** Give this shortcut the keys, in place of any of its own they would get in the way of. */
	function add(binding: Binding) {
		keys.bind(action.id, [...bindings.filter((b) => !clashes(b, binding)), binding]);
		message = '';
		said = `${name}: ${spokenOf(binding, keys.platform)}.`;
	}

	/** Take the keys from the shortcuts that have them, and give them to this one. */
	function take() {
		if (!asking) return;
		const { binding, from } = asking;
		for (const other of from) {
			keys.bind(
				other.id,
				keys.keysOf(other.id).filter((b) => !clashes(b, binding))
			);
		}
		asking = null;
		add(binding);
	}

	function remove(binding: Binding) {
		keys.bind(
			action.id,
			bindings.filter((b) => b !== binding)
		);
		said = `${text(binding)} taken off ${name}.`;
		button?.focus();
	}

	const HELD_NAMES: Record<string, [string, string]> = {
		Meta: ['⌘', 'Win'],
		Control: ['⌃', 'Ctrl'],
		Alt: ['⌥', 'Alt'],
		Shift: ['⇧', 'Shift']
	};

	function heldNow(event: KeyboardEvent): string[] {
		const mac = keys.platform === 'mac' ? 0 : 1;
		const out: string[] = [];
		if (event.metaKey) out.push(HELD_NAMES.Meta[mac]);
		if (event.ctrlKey) out.push(HELD_NAMES.Control[mac]);
		if (event.altKey) out.push(HELD_NAMES.Alt[mac]);
		if (event.shiftKey) out.push(HELD_NAMES.Shift[mac]);
		return out;
	}

	/** Every key while recording comes here first, before the page or the site's shortcuts. */
	function onkey(event: KeyboardEvent) {
		if (!recording) return;
		if (event.key === 'Tab') {
			// Tab still moves on, and stops the recording on the way.
			if (caught.length) finish();
			else stop();
			return;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		swallowUp = true;
		if (event.isComposing) return;
		if (event.key === 'Escape') return stop();
		const chord = chordOf(event, keys.platform);
		if (!chord) {
			holding = heldNow(event);
			return;
		}
		if (event.repeat) return;
		holding = [];
		if (caught.length && chord === 'Enter') return finish();
		caught = [...caught, chord];
		clearTimeout(timer);
		if (caught.length === 2) return finish();
		said = `${spokenOf(chord, keys.platform)}. Press a second key to make it two, or Enter to keep it.`;
		timer = setTimeout(() => {
			// A second has gone by: the key has long been let go.
			swallowUp = false;
			finish();
		}, SECOND_MS);
	}

	function onkeyup(event: KeyboardEvent) {
		if (recording) holding = heldNow(event);
		if (!swallowUp) return;
		// A space let go would press the button again: it was for the recording.
		event.preventDefault();
		event.stopImmediatePropagation();
		if (!recording) swallowUp = false;
	}

	function onpointer(event: PointerEvent) {
		if (recording && !button?.contains(event.target as Node)) stop();
	}

	onDestroy(() => {
		clearTimeout(timer);
		if (recording) keys.recording = false;
	});

	/** Whether a binding works as shortcuts are set now: in Only held, a key by itself does not. */
	const offNow = (binding: Binding) =>
		keys.prefs.mode === 'off' || (keys.prefs.mode === 'held' && !held(chordsOf(binding)[0]));
</script>

<svelte:window onkeydowncapture={onkey} onkeyupcapture={onkeyup} onpointerdowncapture={onpointer} />

<div class="row" data-recording={recording || undefined}>
	<div class="what">
		<p class="name">{name}</p>
		{#if action.about}<p class="small muted">{action.about}</p>{/if}
	</div>

	<div class="keys">
		{#each bindings as binding (binding)}
			<span
				class="chip"
				data-off={offNow(binding) || undefined}
				title={offNow(binding) ? 'Off while only held shortcuts are on' : undefined}
			>
				<Kbd {binding} spoken />
				<button
					class="x"
					type="button"
					aria-label="Take {text(binding)} off {name}"
					onclick={() => remove(binding)}
				>
					<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
						<path d="m4.5 4.5 7 7m0-7-7 7" fill="none" stroke="currentColor" stroke-width="1.6" />
					</svg>
				</button>
			</span>
		{/each}

		{#if recording || bindings.length < MOST}
			<button
				class="btn add"
				data-size="small"
				data-kind={recording ? undefined : 'quiet'}
				type="button"
				aria-pressed={recording}
				bind:this={button}
				onclick={start}
			>
				{#if recording}
					{#if caught.length}
						<Kbd binding={caught.join(' ')} />
						<span class="then mono">…</span>
					{:else if holding.length}
						<span class="mono">{holding.join(keys.platform === 'mac' ? '' : '+')}…</span>
					{:else}
						Press keys…
					{/if}
				{:else}
					{bindings.length ? 'Add keys' : 'Give it keys'}
				{/if}
			</button>
		{/if}

		{#if keys.changed(action.id) && !recording}
			<button
				class="btn reset"
				data-size="small"
				data-kind="quiet"
				type="button"
				onclick={() => {
					keys.reset(action.id);
					message = '';
					asking = null;
					said = `${name} has the site’s keys again.`;
				}}
			>
				Reset
			</button>
		{/if}
	</div>

	{#if recording}
		<p class="note small muted">
			{caught.length
				? 'A second key makes it two, one after the other. Enter keeps it as it is.'
				: 'Press the keys you want. Escape stops.'}
		</p>
	{/if}

	{#if asking}
		<div class="note ask small" role="group" aria-label="Keys already in use">
			<p>
				<strong>{text(asking.binding)}</strong> is already used for {asking.from
					.map((f) => f.name)
					.join(' and ')}.
			</p>
			<div class="ask-row">
				<button class="btn" data-size="small" data-kind="primary" type="button" onclick={take}>
					Use it here instead
				</button>
				<button
					class="btn"
					data-size="small"
					type="button"
					onclick={() => {
						asking = null;
						said = 'Left as it was.';
						button?.focus();
					}}
				>
					Leave it there
				</button>
			</div>
		</div>
	{/if}

	{#if message}
		<p class="note small warn">{message}</p>
	{/if}

	{#each bindings as binding (binding)}
		{#each keptOn(binding) as kept (kept.where)}
			<p class="note small muted">
				{kept.where}, {text(binding)} is the page’s own{kept.does
					? ` (${kept.does.toLowerCase()})`
					: ''}, so this doesn’t work there.
			</p>
		{/each}
	{/each}

	<p class="sr-only" aria-live="polite">{said}</p>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 4px 16px;
		padding: 10px 0;
		border-bottom: 1px solid var(--border-subtle);
	}

	.row:last-child {
		border-bottom: 0;
	}

	.what {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.name {
		font-weight: 650;
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 6px;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px 2px 2px 6px;
		background: var(--bg-secondary);
		border: 1px solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	.chip[data-off] {
		opacity: 0.5;
	}

	.x {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		color: var(--text-tertiary);
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.x:hover {
			color: var(--text-primary);
			background: var(--bg-elevated);
		}
	}

	.add {
		min-width: 7.5em;
	}

	.add[aria-pressed='true'] {
		outline: 2px solid var(--focus-ring, var(--accent-soft-border));
		outline-offset: 1px;
	}

	.then {
		color: var(--text-tertiary);
	}

	.note {
		grid-column: 1 / -1;
	}

	.warn {
		color: var(--text-secondary);
	}

	.ask {
		display: grid;
		gap: 8px;
		padding: 10px 12px;
		background: var(--accent-soft);
		border: 1px solid var(--accent-soft-border);
		border-radius: var(--radius-control);
	}

	.ask-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	@media (max-width: 760px) {
		.row {
			grid-template-columns: minmax(0, 1fr);
		}

		.keys {
			justify-content: flex-start;
		}
	}
</style>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SELF_LABELS, warningNames } from './labels.ts';

	/**
	 * Putting a content warning on pictures before they are posted: a line to
	 * press, and under it one kind of adult content or none, and whether they
	 * are graphic, as Bluesky's own composer has them. The Bluesky composer,
	 * a new album and the forms on redth.at all use it.
	 */
	let {
		labels = $bindable([]),
		what,
		disabled = false,
		children
	}: {
		/** The warnings chosen, as `SELF_LABELS` names them. */
		labels?: string[];
		/** What they are for: "these pictures", "this album". */
		what: string;
		disabled?: boolean;
		/** A line under the choices once there is a warning. */
		children?: Snippet;
	} = $props();

	const uid = $props.id();
	let open = $state(false);

	const ADULT = SELF_LABELS.filter((l) => l.val !== 'graphic-media');
	const adult = $derived(labels.find((l) => ADULT.some((a) => a.val === l)) ?? '');
	const graphic = $derived(labels.includes('graphic-media'));

	const choose = (kind: string, isGraphic: boolean) =>
		(labels = [...(kind ? [kind] : []), ...(isGraphic ? ['graphic-media'] : [])]);
</script>

<div class="warn">
	<button
		class="link-btn small"
		type="button"
		aria-expanded={open}
		aria-controls="{uid}-warning"
		{disabled}
		onclick={() => (open = !open)}
	>
		{labels.length ? `Content warning: ${warningNames(labels)}` : 'Add a content warning'}
	</button>
	{#if open}
		<fieldset class="warn-set" id="{uid}-warning" {disabled}>
			<legend class="sr-only">Content warnings for {what}</legend>
			<label class="small" for="{uid}-adult">Adult content</label>
			<select
				id="{uid}-adult"
				class="field"
				value={adult}
				onchange={(event) => choose(event.currentTarget.value, graphic)}
			>
				<option value="">None</option>
				{#each ADULT as label (label.val)}
					<option value={label.val}>{label.name}</option>
				{/each}
			</select>
			<label class="check small">
				<input
					type="checkbox"
					checked={graphic}
					onchange={(event) => choose(adult, event.currentTarget.checked)}
				/>
				Graphic media
			</label>
		</fieldset>
	{/if}
	{#if labels.length}{@render children?.()}{/if}
</div>

<style>
	.warn {
		display: grid;
		gap: 8px;
	}

	.link-btn {
		justify-self: start;
		padding: 0;
		font-weight: 600;
		color: var(--text-accent);
		background: none;
		border: 0;
		cursor: pointer;
		text-align: left;
	}

	.link-btn:hover {
		text-decoration: underline;
	}

	.warn-set {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.warn-set select {
		width: auto;
		min-height: 32px;
		padding-block: 4px;
		font-size: 0.9rem;
	}

	.check {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		cursor: pointer;
	}

	.check input {
		width: 16px;
		height: 16px;
		margin: 0;
		accent-color: var(--text-accent);
	}
</style>

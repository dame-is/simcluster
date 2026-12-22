<!--
  One setting on a settings page (src/routes/settings): a card with its
  name, the control that changes it beside the name where there is room,
  and under them a line or two on what it does.

  `device` marks a setting that is kept in this browser only, not in the
  person's account: the Settings page says why once, so each of these only
  wears the tag. `id` is for a link elsewhere on the page to land on. The
  control is handed the id of the heading, to be named by it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		name,
		id,
		device = false,
		control,
		children
	}: {
		name: string;
		id?: string;
		device?: boolean;
		control?: Snippet<[string]>;
		children?: Snippet;
	} = $props();

	const uid = $props.id();
</script>

<section class="card setting" {id} aria-labelledby="{uid}-name">
	<div class="head">
		<div class="name">
			<h2 id="{uid}-name">{name}</h2>
			{#if device}<span class="pill">This browser</span>{/if}
		</div>
		{#if control}
			<div class="control">{@render control(`${uid}-name`)}</div>
		{/if}
	</div>
	{@render children?.()}
</section>

<style>
	.setting {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
		padding: 18px 20px;
		/* Clear of the site's bar when a link lands on it. */
		scroll-margin-top: calc(var(--bar-h) + var(--inset-top) + 16px);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		min-height: 32px;
	}

	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
	}

	h2 {
		font-size: 1.08rem;
	}

	.control {
		flex: none;
		max-width: 100%;
	}

	@media (max-width: 760px) {
		.setting {
			padding: 16px;
		}

		/* The control takes a line of its own, so its buttons are wide enough to press. */
		.control {
			flex: 1 1 100%;
		}
	}
</style>

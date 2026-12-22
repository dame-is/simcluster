<script lang="ts">
	import AwayNote from '#lib/away/AwayNote.svelte';
	import AwaySummary from '#lib/away/AwaySummary.svelte';
	import ModNote from '#lib/moderation/ModNote.svelte';
	import ReportDialog from '#lib/moderation/ReportDialog.svelte';
	import Poked from '#lib/poke/Poked.svelte';
	import ChannelPanel from '#lib/talk/ChannelPanel.svelte';
	import ReactionPicker from '#lib/talk/ReactionPicker.svelte';
	import Summons from '#lib/talk/Summons.svelte';

	/**
	 * What the layout draws over every page for whoever is signed in. It is
	 * one file so that the layout can fetch it only then: nobody else sees
	 * any of it.
	 *
	 * A call to a channel and a poke are both cards that knock at the top of
	 * the window, so they stand there together, one under the other.
	 */
</script>

<ReportDialog />
<ModNote />
<ReactionPicker />
<ChannelPanel />
<div class="knocks">
	<Summons />
	<Poked />
</div>
<AwayNote />
<AwaySummary />

<style>
	.knocks {
		position: fixed;
		top: calc(var(--bar-h) + var(--inset-top) + 8px);
		left: 50%;
		z-index: 45;
		display: grid;
		gap: 8px;
		width: min(420px, calc(100vw - 24px));
		translate: -50% 0;
		pointer-events: none;
	}

	@media (max-width: 760px) {
		.knocks {
			top: calc(var(--inset-top) + 8px);
		}
	}
</style>

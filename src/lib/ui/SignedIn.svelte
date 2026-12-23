<script lang="ts">
	import AwayNote from '#lib/away/AwayNote.svelte';
	import AwaySummary from '#lib/away/AwaySummary.svelte';
	import ModNote from '#lib/moderation/ModNote.svelte';
	import ReportDialog from '#lib/moderation/ReportDialog.svelte';
	import Offer from '#lib/push/Offer.svelte';
	import ChannelPanel from '#lib/talk/ChannelPanel.svelte';
	import ReactionPicker from '#lib/talk/ReactionPicker.svelte';
	import Summons from '#lib/talk/Summons.svelte';

	/**
	 * What the layout draws over every page for whoever is signed in. It is
	 * one file so that the layout can fetch it only then: nobody else sees
	 * any of it.
	 */
</script>

<ReportDialog />
<ModNote />
<ReactionPicker />
<ChannelPanel />
<Summons />
<Offer />
<AwayNote />
<AwaySummary />

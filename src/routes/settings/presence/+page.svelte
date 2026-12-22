<script lang="ts">
	import { STATUS_MAX } from '#lib/data/status.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Members from '#lib/settings/Members.svelte';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import StatusChoice from '#lib/settings/StatusChoice.svelte';

	/**
	 * Presence, an area of Settings (src/lib/settings/areas.ts): a member's
	 * status, and whether the other members see where they are. Both are
	 * also in the menu under their picture and wherever they are shown; this
	 * is the page that says what each does. Kept in their account with the
	 * rest of their settings (src/lib/settings/settings.svelte.ts).
	 */
</script>

<AreaHead id="presence" />

<Members
	about="Members set a status, an emoji and a few words beside their name, and choose whether the other members see which room they’re in."
>
	{#if store.readOnly}
		<!-- Their server has nowhere to keep either (src/lib/atproto/spaceless.svelte.ts), and the choice says so. -->
		<Setting name="Who sees where you are">
			<PresenceChoice />
		</Setting>
	{:else}
		<Setting name="Your status">
			<div class="choice">
				<StatusChoice named={false} />
			</div>
			<p class="small muted">
				An emoji and up to {STATUS_MAX} characters, beside your name while you’re around.
				<!-- With a status set and the member hidden, the choice above says this itself. -->
				{#if !(settings.liveStatus && settings.hidden)}
					Nobody sees it while you hide where you are.
				{/if}
			</p>
		</Setting>

		<Setting name="Who sees where you are">
			<div class="choice">
				<PresenceChoice status={false} />
			</div>
			{#if !settings.known}
				<!-- The choice itself says it is still reading. -->
			{:else if !settings.hidden}
				<p>
					Members see your disc in the room you’re in while you have the site open. People you
					block, or who block you, don’t.
				</p>
			{:else}
				<p>
					Nobody sees where you are. You still see yourself on Home, faded, with a dashed edge.
					{#if settings.presenceUntil !== null}
						When the time is up you’re shown again, on every device you’re signed in on.
					{/if}
				</p>
			{/if}
			<p class="small muted">
				Hiding where you are doesn’t hide what you do: what you write or draw still shows your name
				and the time.
			</p>
		</Setting>
	{/if}
</Members>

<style>
	.choice {
		max-width: 380px;
	}
</style>

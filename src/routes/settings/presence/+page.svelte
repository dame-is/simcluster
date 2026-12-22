<script lang="ts">
	import { STATUS_MAX } from '#lib/data/status.ts';
	import AreaHead from '#lib/settings/AreaHead.svelte';
	import Members from '#lib/settings/Members.svelte';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import Setting from '#lib/settings/Setting.svelte';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import StatusChoice from '#lib/settings/StatusChoice.svelte';
	import Switch from '#lib/ui/Switch.svelte';

	/**
	 * Presence, an area of Settings: a member's status, whether the other
	 * members see where they are, and whether they can poke them
	 * (src/lib/poke). The first two are also in the menu under their picture
	 * and wherever they are shown; this is the page that says what each does.
	 */

	const POKES = [
		{ id: 'on', name: 'They can' },
		{ id: 'off', name: 'They can’t' }
	] as const;
</script>

<AreaHead id="presence" />

<Members
	about="Members set a status, an emoji and a few words beside their name, and choose whether the other members see which room they’re in, and whether they can poke them."
>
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
				Members see your disc in the room you’re in while you have the site open. People you block,
				or who block you, don’t.
			</p>
			<p class="small muted">
				If you leave the site open and look at something else, your disc stays for up to an hour,
				faded, and says you’re looking elsewhere. Closing the tab takes it away within a few
				minutes.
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

	<Setting name="Whether members can poke you">
		{#snippet control(by)}
			<Switch
				options={POKES}
				value={settings.poked}
				pick={(pokes) => settings.set({ pokes })}
				labelledby={by}
			/>
		{/snippet}
		{#if settings.pokes}
			<p>
				A member who sees you around can poke you to get your attention. A card says who it was, and
				if you’re looking elsewhere the tab’s title says so too, with a notification where you’ve
				allowed them on this device.
			</p>
			<p class="small muted">
				Nobody can poke you while you hide where you are, or more than once in five minutes. People
				you block, or who block you, can’t at all.
			</p>
		{:else}
			<p>Nobody is offered the button, and you’re told of no poke.</p>
		{/if}
	</Setting>
</Members>

<style>
	.choice {
		max-width: 380px;
	}
</style>

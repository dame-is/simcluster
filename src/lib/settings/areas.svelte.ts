/**
 * How each area of Settings stands at the moment, in a few words, for the
 * list of them on the Settings page and beside every settings page
 * (src/routes/settings/+layout.svelte). areas.ts decides what to say; this
 * reads what it says it of: who is signed in, what they have chosen
 * (./settings.svelte.ts), and what this browser keeps for itself.
 */

import { access } from '#lib/atproto/access.svelte.ts';
import { account } from '#lib/atproto/account.svelte.ts';
import { client } from '#lib/clients/client.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { timeAhead } from '#lib/data/text.ts';
import { keys } from '#lib/keys/keys.svelte.ts';
import { labelChoices } from '#lib/labels/choices.svelte.ts';
import { watching } from '#lib/news/watch.svelte.ts';
import { notWatched } from '#lib/news/watch.ts';
import { push } from '#lib/push/push.svelte.ts';
import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
import {
	appearanceSaid,
	blocksSaid,
	FOR_MEMBERS,
	keptSaid,
	linksSaid,
	notificationsSaid,
	presenceSaid,
	roomsSaid,
	shortcutsSaid,
	warningsSaid,
	type Area
} from './areas.ts';
import { settings } from './settings.svelte.ts';

/** What an area says of itself now, or null while that isn't known yet: the list shows a bone. */
export function saidOf(area: Area): string | null {
	if (area.members) {
		const now = access();
		if (now.kind === 'checking') return null;
		if (now.kind !== 'member') return FOR_MEMBERS;
	}
	switch (area.id) {
		case 'presence': {
			if (!settings.known) return null;
			const status = settings.liveStatus;
			return presenceSaid({
				hidden: settings.hidden || store.readOnly,
				until:
					store.readOnly || settings.presenceUntil === null
						? null
						: timeAhead(settings.presenceUntil, clock.now),
				status: status ? [status.emoji, status.text].filter(Boolean).join(' ') : null
			});
		}
		case 'blocks':
			return blocksSaid(settings.mutes);
		case 'warnings':
			return warningsSaid(
				account.status === 'in',
				account.readingLabelPrefs,
				labelChoices.choices !== null,
				labelChoices.status === 'error'
			);
		case 'notifications':
			return notificationsSaid(push.state, push.reach);
		case 'rooms': {
			const { count, mute } = notWatched(watching.chosen);
			return roomsSaid(count.length, mute.length, watching.pulls);
		}
		case 'appearance':
			return appearanceSaid(
				PALETTES.find((p) => p.id === theme.palette)?.name ?? theme.palette,
				THEMES.find((t) => t.id === theme.choice)?.name ?? theme.choice
			);
		case 'shortcuts':
			return shortcutsSaid(
				keys.prefs.mode,
				Object.keys(keys.prefs.bound).length,
				keys.platform === 'mac' ? '⌘' : 'Ctrl'
			);
		case 'links':
			return linksSaid(client.name);
	}
}

/** Where the settings are kept, in a few words, or null while the account is being read. */
export const keptNow = (): string | null => keptSaid(account.status === 'in', settings.sync);

import { settings } from '#lib/settings/settings.svelte.ts';
import { away } from './away.svelte.ts';

/**
 * Whether the account has had its say on the latest return: whether the
 * person looked in a room on another device while they were away from this
 * one (./away.svelte.ts). Until it has, neither the card (./AwayNote.svelte)
 * nor the notification (src/lib/notifications) is offered, so neither comes
 * and then goes. Someone whose settings are not kept in the account has
 * nothing more to hear.
 */
export function vouched(): boolean {
	const back = away.back;
	return (
		!!back && (away.heardAt >= back.at || (settings.sync !== 'reading' && !settings.inAccount))
	);
}

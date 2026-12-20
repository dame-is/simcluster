/** The time, ticking twice a minute, so "5 min ago" keeps itself true without each line running a timer. */
class Clock {
	now = $state(Date.now());

	constructor() {
		if (typeof window !== 'undefined') setInterval(() => (this.now = Date.now()), 30_000);
	}
}

export const clock = new Clock();

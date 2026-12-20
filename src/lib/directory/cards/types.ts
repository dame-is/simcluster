import type { Directory, Member } from '../members.ts';

/** What every drawing of the small card is given. */
export type CardProps = {
	directory: Directory;
	member: Member;
	/** The name they go by on Bluesky, or their handle. */
	name: string;
	/** Their picture, where Bluesky gives one. */
	avatar?: string;
	/** Their page here. */
	href: string;
};

/** "mutual" or "mutuals", to follow a count. */
export const mutualWord = (n: number) => (n === 1 ? 'mutual' : 'mutuals');

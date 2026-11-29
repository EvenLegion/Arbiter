import { resolveMeritBadgePromotion } from './meritBadge';
import {
	buildMeritBadgeEarnedDm,
	buildMeritTotalLine,
	buildNextMeritBadgeLine,
	resolveMeritBadgeCopy,
	type MeritBadgeCopy,
	type MeritBadgeCopyEmojis,
	type MeritBadgeCopyRoles
} from './meritBadgeMessages';
import { resolveMeritRankLevel, resolveMeritRankProgress } from './meritRank';

export type MeritRankUpDm = Readonly<{
	content: string;
	/** Log fields that describe the promotion, for a failed send. */
	logFields: Record<string, number | null>;
	logMessage: string;
}>;

/**
 * The rank-up message for a merit change, or null when the change is not a promotion.
 *
 * Once the current badge tier's role is configured, there is a message for every new badge (D14);
 * before that, it keeps the legacy rank-level copy. A drop never has a message. Pure, so the
 * manual-merit DM can fold it into its own message instead of sending a second DM.
 */
export function buildMeritRankUpDm({
	previousTotalMerits,
	currentTotalMerits,
	badgeRoles,
	badgeEmojis
}: {
	previousTotalMerits: number;
	currentTotalMerits: number;
	badgeRoles: MeritBadgeCopyRoles;
	badgeEmojis?: MeritBadgeCopyEmojis;
}): MeritRankUpDm | null {
	const badgeCopy = resolveMeritBadgeCopy({ totalMerits: currentTotalMerits, badgeRoles });
	if (badgeCopy) {
		const promotion = resolveMeritBadgePromotion({ previousTotalMerits, currentTotalMerits });
		if (!promotion) {
			return null;
		}

		return {
			content: buildMeritBadgeEarnedDm({
				earnedTier: promotion.currentTier,
				currentTotalMerits,
				nextLine: buildMeritProgressLine({ currentTotalMerits, badgeCopy, badgeEmojis }),
				badgeEmojis
			}),
			logFields: {
				previousTotalMerits,
				currentTotalMerits,
				previousTier: promotion.previousTier?.tier ?? null,
				currentTier: promotion.currentTier.tier
			},
			logMessage: 'Failed to DM merit badge notification'
		};
	}

	const previousLevel = resolveMeritRankLevel(previousTotalMerits);
	const currentLevel = resolveMeritRankLevel(currentTotalMerits);
	if (!currentLevel || (previousLevel !== null && currentLevel <= previousLevel)) {
		return null;
	}

	return {
		content: [
			`Congratulations, Legionnaire! You've ranked up to **Level ${currentLevel}**!`,
			buildMeritTotalLine(currentTotalMerits),
			buildLegacyNextRankLine(currentTotalMerits)
		].join('\n'),
		logFields: {
			previousTotalMerits,
			currentTotalMerits,
			previousLevel,
			currentLevel
		},
		logMessage: 'Failed to DM merit rank-up notification'
	};
}

/**
 * The member's next step: the next badge once it has a role, otherwise the legacy next rank level.
 * No trailing period.
 */
export function buildMeritProgressLine({
	currentTotalMerits,
	badgeCopy,
	badgeEmojis
}: {
	currentTotalMerits: number;
	badgeCopy: MeritBadgeCopy | null;
	badgeEmojis?: MeritBadgeCopyEmojis;
}) {
	return (badgeCopy ? buildNextMeritBadgeLine(badgeCopy, badgeEmojis) : null) ?? buildLegacyNextRankLine(currentTotalMerits);
}

function buildLegacyNextRankLine(currentTotalMerits: number) {
	const rankProgress = resolveMeritRankProgress(currentTotalMerits);
	return rankProgress.nextLevel
		? `Next rank level in **${rankProgress.meritsRemainingToNextLevel} merit${rankProgress.meritsRemainingToNextLevel === 1 ? '' : 's'}**`
		: 'You are at the maximum merit rank level';
}

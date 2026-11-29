import { GuildMember } from 'discord.js';

import { ENV_MERIT_BADGE_EMOJIS, ENV_MERIT_BADGE_ROLES } from '../../../config/env/discord';
import type { ContextLogger } from '../../logging/executionContext';
import type { MeritBadgeCopyEmojis, MeritBadgeCopyRoles } from './meritBadgeMessages';
import { buildMeritRankUpDm } from './meritRankUpDm';

type NotifyMeritRankUpParams = {
	member: GuildMember;
	previousTotalMerits: number;
	currentTotalMerits: number;
	logger: ContextLogger;
	/** Defaults to the configured badge roles. */
	badgeRoles?: MeritBadgeCopyRoles;
	/** Defaults to the configured badge emojis. A tier without an emoji shows its name alone. */
	badgeEmojis?: MeritBadgeCopyEmojis;
};

/**
 * DMs a member after a promotion (see `buildMeritRankUpDm` for the copy). A drop never sends a DM.
 * The send is best effort and only logs a warning on failure. Manual merit awards do not call this:
 * they fold the same message into their own DM, so the member gets one message.
 */
export async function notifyMeritRankUp({
	member,
	previousTotalMerits,
	currentTotalMerits,
	logger,
	badgeRoles = ENV_MERIT_BADGE_ROLES,
	badgeEmojis = ENV_MERIT_BADGE_EMOJIS
}: NotifyMeritRankUpParams) {
	const dm = buildMeritRankUpDm({ previousTotalMerits, currentTotalMerits, badgeRoles, badgeEmojis });
	if (!dm) {
		return false;
	}

	await member.user.send(dm.content).catch((error: unknown) => {
		logger.warn(
			{
				err: error,
				discordUserId: member.id,
				...dm.logFields
			},
			dm.logMessage
		);
	});

	return true;
}

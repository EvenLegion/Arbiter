import type { Guild } from 'discord.js';

import { ENV_DISCORD } from '../../../../config/env';
import type { ExecutionContext } from '../../../logging/executionContext';
import { resolveEventGuildChannel } from './resolveEventChannels';

/**
 * Logs an added host in the event thread. Nobody is pinged by the log line. When `flagSecurity` is true a
 * second message pings the Security role (and only that role) so a long host list gets a human look.
 */
export async function postEventHostAddedTimelineMessages({
	guild,
	threadId,
	eventName,
	actorDiscordUserId,
	hostDiscordUserId,
	totalHosts,
	flagSecurity,
	logger
}: {
	guild: Guild;
	threadId: string;
	eventName: string;
	actorDiscordUserId: string;
	hostDiscordUserId: string;
	totalHosts: number;
	flagSecurity: boolean;
	logger: ExecutionContext['logger'];
}): Promise<{ logPosted: boolean; securityFlagPosted: boolean | null }> {
	const threadChannel = await resolveEventGuildChannel(guild, threadId);
	if (!threadChannel || !threadChannel.isTextBased()) {
		logger.warn(
			{
				threadId,
				hostDiscordUserId
			},
			'Could not resolve event thread while logging an added host'
		);
		return { logPosted: false, securityFlagPosted: flagSecurity ? false : null };
	}

	const logPosted = await threadChannel
		.send({
			content: `<@${actorDiscordUserId}> added <@${hostDiscordUserId}> as a host of **${eventName}**. This event now has ${totalHosts} host${
				totalHosts === 1 ? '' : 's'
			}.`,
			allowedMentions: { parse: [] }
		})
		.then(() => true)
		.catch((error: unknown) => {
			logger.warn(
				{
					err: error,
					threadId,
					hostDiscordUserId
				},
				'Failed to post added-host log to event thread'
			);
			return false;
		});

	if (!flagSecurity) {
		return { logPosted, securityFlagPosted: null };
	}

	const securityRoleId = ENV_DISCORD.SEC_ROLE_ID;
	const securityFlagPosted = await threadChannel
		.send({
			content: `<@&${securityRoleId}> **${eventName}** now has ${totalHosts} hosts. The newest, <@${hostDiscordUserId}>, was added by <@${actorDiscordUserId}>. Please review.`,
			allowedMentions: { roles: [securityRoleId] }
		})
		.then(() => true)
		.catch((error: unknown) => {
			logger.error(
				{
					err: error,
					threadId,
					totalHosts
				},
				'Failed to ping Security for an event with many hosts'
			);
			return false;
		});

	return { logPosted, securityFlagPosted };
}

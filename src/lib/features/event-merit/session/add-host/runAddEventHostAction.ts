import type { Guild } from 'discord.js';

import { eventRepository } from '../../../../../integrations/prisma/repositories';
import type { ExecutionContext } from '../../../../logging/executionContext';
import { EVENT_LIFECYCLE_SESSION_INCLUDE, addEventHost } from '../../../../services/event-lifecycle';
import { postEventHostAddedTimelineMessages } from '../../gateways/postEventHostAddedTimelineMessages';
import { presentEventAddHostResult } from './eventAddHostResultPresenter';

export async function runAddEventHostAction({
	guild,
	logger,
	input
}: {
	guild: Guild;
	logger: ExecutionContext['logger'];
	input: Parameters<typeof addEventHost>[1];
}) {
	logger.info(
		{
			eventSessionId: input.eventSessionId,
			actorDiscordUserId: input.actor.discordUserId,
			hostDiscordUserId: input.target.discordUserId,
			targetEligibility: input.target.eligibility
		},
		'event.session.add_host.lifecycle.started'
	);

	const result = await addEventHost(
		{
			findEventSession: (eventSessionId: number) =>
				eventRepository.getSession({
					eventSessionId,
					include: EVENT_LIFECYCLE_SESSION_INCLUDE
				}),
			addHost: (params) => eventRepository.addSessionHost(params),
			postEventThreadLog: (params) =>
				postEventHostAddedTimelineMessages({
					guild,
					logger,
					...params
				})
		},
		input
	);

	logger.info(
		{
			eventSessionId: input.eventSessionId,
			hostDiscordUserId: input.target.discordUserId,
			resultKind: result.kind,
			...(result.kind === 'host_added'
				? {
						totalHosts: result.totalHosts,
						securityFlagged: result.securityFlagged,
						logPosted: result.logPosted,
						securityFlagPosted: result.securityFlagPosted
					}
				: {})
		},
		'event.session.add_host.lifecycle.completed'
	);

	if (result.kind === 'host_added' && result.securityFlagged && result.securityFlagPosted !== true) {
		logger.error(
			{
				eventSessionId: input.eventSessionId,
				totalHosts: result.totalHosts
			},
			'event.session.add_host.security_flag_not_delivered'
		);
	}

	return presentEventAddHostResult(result);
}

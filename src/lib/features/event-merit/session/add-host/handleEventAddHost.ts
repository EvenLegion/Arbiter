import { z } from 'zod';

import { createInteractionResponder } from '../../../../discord/interactions/interactionResponder';
import { resolveConfiguredGuild, resolveInteractionActor } from '../../../../discord/interactions/interactionPreflight';
import { getGuildMemberOrThrow } from '../../../../discord/guild/guildMembers';
import { getDbUser } from '../../../../discord/guild/users';
import type { ExecutionContext } from '../../../../logging/executionContext';
import { resolveEventHostEligibility } from './resolveEventHostEligibility';
import { runAddEventHostAction } from './runAddEventHostAction';

type HandleEventAddHostParams = {
	interaction: import('@sapphire/plugin-subcommands').Subcommand.ChatInputCommandInteraction;
	context: ExecutionContext;
};

const EVENT_SESSION_ID_SCHEMA = z.coerce.number().int().positive();

export async function handleEventAddHost({ interaction, context }: HandleEventAddHostParams) {
	const caller = 'handleEventAddHost';
	const logger = context.logger.child({ caller });
	const responder = createInteractionResponder({
		interaction,
		context,
		logger,
		caller
	});

	await responder.deferEphemeralReply();

	const targetUser = interaction.options.getUser('host', true);
	const rawEventSessionId = interaction.options.getString('event_selection') ?? null;
	logger.info(
		{
			actorDiscordUserId: interaction.user.id,
			hostDiscordUserId: targetUser.id,
			rawEventSessionId
		},
		'event.session.add_host.started'
	);

	const guild = await resolveConfiguredGuild({
		interaction,
		responder,
		logger,
		logMessage: 'Failed to resolve configured guild while handling event add-host',
		failureMessage: 'This command can only be used in a server.'
	});
	if (!guild) {
		return;
	}

	const actor = await resolveInteractionActor({
		guild,
		discordUserId: interaction.user.id,
		responder,
		logger,
		logMessage: 'Failed to resolve actor while handling event add-host',
		failureMessage: 'Could not resolve your member record in this server.',
		resolveDbUser: true,
		dbUserFailureMessage: 'Could not resolve your database user.',
		discordTag: interaction.user.tag
	});
	if (!actor) {
		return;
	}

	const parsedEventSessionId = EVENT_SESSION_ID_SCHEMA.safeParse(rawEventSessionId);
	if (!parsedEventSessionId.success) {
		logger.warn(
			{
				actorDiscordUserId: interaction.user.id,
				rawEventSessionId
			},
			'event.session.add_host.invalid_event_selection'
		);
		await responder.safeEditReply({
			content: 'Invalid event selection.'
		});
		return;
	}

	const targetMember = await getGuildMemberOrThrow({
		guild,
		discordUserId: targetUser.id
	}).catch((error: unknown) => {
		logger.info(
			{
				err: error,
				hostDiscordUserId: targetUser.id
			},
			'event.session.add_host.rejected_target_not_in_guild'
		);
		return null;
	});
	if (!targetMember) {
		await responder.safeEditReply({
			content: 'That user is not a member of this server.'
		});
		return;
	}

	const targetDbUser = await getDbUser({
		discordUserId: targetUser.id
	}).catch((error: unknown) => {
		logger.error(
			{
				err: error,
				hostDiscordUserId: targetUser.id
			},
			'Failed to resolve target database user while handling event add-host'
		);
		return null;
	});

	const eligibility = await resolveEventHostEligibility({ member: targetMember });
	const response = await runAddEventHostAction({
		guild,
		logger,
		input: {
			actor: actor.actor,
			eventSessionId: parsedEventSessionId.data,
			target: {
				discordUserId: targetUser.id,
				dbUserId: targetDbUser?.id ?? null,
				eligibility
			}
		}
	});

	logger.info(
		{
			eventSessionId: parsedEventSessionId.data,
			hostDiscordUserId: targetUser.id
		},
		'event.session.add_host.responded'
	);
	await responder.safeEditReply({
		content: response.content
	});
}

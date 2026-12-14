import { EventSessionState } from '@prisma/client';

import type { ActorContext } from '../_shared/actor';
import type { EventLifecycleEventSession } from './eventLifecycleTypes';

/** Total hosts (original plus additional) at which Security is pinged. There is no cap on hosts. */
export const EVENT_HOST_SECURITY_FLAG_THRESHOLD = 4;

/** Roles that let a member host. Resolved from the target's Discord roles by the caller. */
export type EventHostEligibility = {
	isStaff: boolean;
	isLancearius: boolean;
	isCenturion: boolean;
	isOptio: boolean;
};

export type EventHostTarget = {
	discordUserId: string;
	dbUserId: string | null;
	eligibility: EventHostEligibility;
};

export type AddEventHostPersistResult =
	| { kind: 'added'; totalHosts: number }
	| { kind: 'already_host' }
	| { kind: 'event_not_found' }
	| { kind: 'invalid_state'; currentState: EventSessionState };

export type AddEventHostDeps = {
	findEventSession: (eventSessionId: number) => Promise<EventLifecycleEventSession | null>;
	addHost: (params: { eventSessionId: number; hostDbUserId: string; addedByDbUserId: string }) => Promise<AddEventHostPersistResult>;
	/**
	 * Logs the new host in the event thread. When `flagSecurity` is true it also pings Security there, and
	 * `securityFlagPosted` says whether that ping went out; otherwise `securityFlagPosted` is null.
	 */
	postEventThreadLog: (params: {
		threadId: string;
		eventName: string;
		actorDiscordUserId: string;
		hostDiscordUserId: string;
		totalHosts: number;
		flagSecurity: boolean;
	}) => Promise<{ logPosted: boolean; securityFlagPosted: boolean | null }>;
};

export type AddEventHostWorkflowInput = {
	actor: ActorContext;
	eventSessionId: number;
	target: EventHostTarget;
};

export type AddEventHostResult =
	| { kind: 'actor_not_found' }
	| { kind: 'target_not_found' }
	| { kind: 'event_not_found' }
	| { kind: 'invalid_state'; currentState: EventSessionState }
	| { kind: 'target_not_eligible'; hostDiscordUserId: string }
	| { kind: 'already_host'; hostDiscordUserId: string; eventName: string }
	| {
			kind: 'host_added';
			hostDiscordUserId: string;
			eventName: string;
			totalHosts: number;
			securityFlagged: boolean;
			logPosted: boolean;
			securityFlagPosted: boolean | null;
	  };

export function isEligibleEventHost(eligibility: EventHostEligibility) {
	return eligibility.isStaff || eligibility.isLancearius || eligibility.isCenturion || eligibility.isOptio;
}

export async function addEventHost(deps: AddEventHostDeps, input: AddEventHostWorkflowInput): Promise<AddEventHostResult> {
	if (!input.actor.dbUserId) {
		return { kind: 'actor_not_found' };
	}
	const targetDbUserId = input.target.dbUserId;
	if (!targetDbUserId) {
		return { kind: 'target_not_found' };
	}

	const eventSession = await deps.findEventSession(input.eventSessionId);
	if (!eventSession) {
		return { kind: 'event_not_found' };
	}
	if (eventSession.state !== EventSessionState.DRAFT && eventSession.state !== EventSessionState.ACTIVE) {
		return { kind: 'invalid_state', currentState: eventSession.state };
	}

	if (!isEligibleEventHost(input.target.eligibility)) {
		return { kind: 'target_not_eligible', hostDiscordUserId: input.target.discordUserId };
	}
	if (targetDbUserId === eventSession.hostUserId) {
		return { kind: 'already_host', hostDiscordUserId: input.target.discordUserId, eventName: eventSession.name };
	}

	const persisted = await deps.addHost({
		eventSessionId: eventSession.id,
		hostDbUserId: targetDbUserId,
		addedByDbUserId: input.actor.dbUserId
	});
	switch (persisted.kind) {
		case 'event_not_found':
			return { kind: 'event_not_found' };
		case 'invalid_state':
			return { kind: 'invalid_state', currentState: persisted.currentState };
		case 'already_host':
			return { kind: 'already_host', hostDiscordUserId: input.target.discordUserId, eventName: eventSession.name };
		case 'added':
			break;
	}

	const securityFlagged = persisted.totalHosts >= EVENT_HOST_SECURITY_FLAG_THRESHOLD;
	const log = await deps.postEventThreadLog({
		threadId: eventSession.threadId,
		eventName: eventSession.name,
		actorDiscordUserId: input.actor.discordUserId,
		hostDiscordUserId: input.target.discordUserId,
		totalHosts: persisted.totalHosts,
		flagSecurity: securityFlagged
	});

	return {
		kind: 'host_added',
		hostDiscordUserId: input.target.discordUserId,
		eventName: eventSession.name,
		totalHosts: persisted.totalHosts,
		securityFlagged,
		logPosted: log.logPosted,
		securityFlagPosted: log.securityFlagPosted
	};
}

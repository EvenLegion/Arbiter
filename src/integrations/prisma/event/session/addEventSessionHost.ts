import { EventSessionState } from '@prisma/client';
import { z } from 'zod';

import { prisma } from '../../prisma';

type AddEventSessionHostParams = {
	eventSessionId: number;
	hostDbUserId: string;
	addedByDbUserId: string;
};

export type AddEventSessionHostResult =
	| { kind: 'added'; totalHosts: number }
	| { kind: 'already_host' }
	| { kind: 'event_not_found' }
	| { kind: 'invalid_state'; currentState: EventSessionState };

const ADD_EVENT_SESSION_HOST_SCHEMA = z.object({
	eventSessionId: z.number().int().positive(),
	hostDbUserId: z.string().min(1),
	addedByDbUserId: z.string().min(1)
});

const OPEN_EVENT_STATES = [EventSessionState.DRAFT, EventSessionState.ACTIVE];

/**
 * Adds an additional host to a draft or active event.
 *
 * Runs in one transaction. The state-guarded update locks the event row, so the event cannot end or be
 * finalized between the state check and the insert. `totalHosts` counts the original host plus every
 * additional host. Adding the original host or an existing additional host reports `already_host`.
 */
export async function addEventSessionHost({
	eventSessionId,
	hostDbUserId,
	addedByDbUserId
}: AddEventSessionHostParams): Promise<AddEventSessionHostResult> {
	const parsed = ADD_EVENT_SESSION_HOST_SCHEMA.parse({
		eventSessionId,
		hostDbUserId,
		addedByDbUserId
	});

	return prisma.$transaction(async (tx) => {
		const locked = await tx.event.updateMany({
			where: {
				id: parsed.eventSessionId,
				state: {
					in: OPEN_EVENT_STATES
				}
			},
			data: {
				updatedAt: new Date()
			}
		});
		if (locked.count === 0) {
			const event = await tx.event.findUnique({
				where: {
					id: parsed.eventSessionId
				},
				select: {
					state: true
				}
			});

			return event ? ({ kind: 'invalid_state', currentState: event.state } as const) : ({ kind: 'event_not_found' } as const);
		}

		const event = await tx.event.findUniqueOrThrow({
			where: {
				id: parsed.eventSessionId
			},
			select: {
				hostUserId: true
			}
		});
		if (event.hostUserId === parsed.hostDbUserId) {
			return { kind: 'already_host' } as const;
		}

		const created = await tx.eventHost.createMany({
			data: [
				{
					eventSessionId: parsed.eventSessionId,
					userId: parsed.hostDbUserId,
					addedByUserId: parsed.addedByDbUserId
				}
			],
			skipDuplicates: true
		});
		if (created.count === 0) {
			return { kind: 'already_host' } as const;
		}

		const additionalHosts = await tx.eventHost.count({
			where: {
				eventSessionId: parsed.eventSessionId
			}
		});

		return { kind: 'added', totalHosts: additionalHosts + 1 } as const;
	});
}

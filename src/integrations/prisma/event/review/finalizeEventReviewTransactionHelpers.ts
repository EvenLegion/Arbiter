import { EventReviewDecisionKind, EventSessionState, MeritTypeCode, type Prisma } from '@prisma/client';

type FinalizedEventSessionState = Extract<EventSessionState, 'FINALIZED_WITH_MERITS' | 'FINALIZED_NO_MERITS'>;

export type FinalizeEventReviewResult = {
	finalized: boolean;
	toState: FinalizedEventSessionState;
	awardedCount: number;
	awardedUsers: {
		dbUserId: string;
		discordUserId: string;
		awardedMeritAmount: number;
	}[];
};

export function buildUnfinalizedEventReviewResult(toState: FinalizedEventSessionState): FinalizeEventReviewResult {
	return {
		finalized: false,
		toState,
		awardedCount: 0,
		awardedUsers: []
	};
}

export function buildFinalizedWithoutMeritsResult(toState: FinalizedEventSessionState): FinalizeEventReviewResult {
	return {
		finalized: true,
		toState,
		awardedCount: 0,
		awardedUsers: []
	};
}

export async function loadFinalizableEventReviewSession(tx: Prisma.TransactionClient, eventSessionId: number) {
	return tx.event.findUnique({
		where: {
			id: eventSessionId
		},
		select: {
			id: true,
			state: true,
			hostUserId: true,
			hostUser: {
				select: {
					discordUserId: true
				}
			},
			hosts: {
				select: {
					userId: true,
					user: {
						select: {
							discordUserId: true
						}
					}
				},
				orderBy: {
					id: 'asc'
				}
			},
			eventTier: {
				select: {
					meritTypeId: true,
					meritType: {
						select: {
							meritAmount: true
						}
					}
				}
			}
		}
	});
}

export async function loadCenturionHostMeritType(tx: Prisma.TransactionClient) {
	return tx.meritType.findUniqueOrThrow({
		where: {
			code: MeritTypeCode.CENTURION_HOST_MERIT
		},
		select: {
			id: true,
			meritAmount: true
		}
	});
}

export async function finalizeEventReviewState({
	tx,
	eventSessionId,
	toState,
	reviewerDbUserId,
	now
}: {
	tx: Prisma.TransactionClient;
	eventSessionId: number;
	toState: FinalizedEventSessionState;
	reviewerDbUserId: string;
	now: Date;
}) {
	return tx.event.updateMany({
		where: {
			id: eventSessionId,
			state: EventSessionState.ENDED_PENDING_REVIEW
		},
		data: {
			state: toState,
			reviewFinalizedAt: now,
			reviewFinalizedByUserId: reviewerDbUserId
		}
	});
}

export async function findMeritDecisionRows(tx: Prisma.TransactionClient, eventSessionId: number) {
	return tx.eventReviewDecision.findMany({
		where: {
			eventSessionId,
			decision: EventReviewDecisionKind.MERIT
		},
		select: {
			targetUserId: true,
			targetUser: {
				select: {
					discordUserId: true
				}
			}
		},
		distinct: ['targetUserId']
	});
}

export async function createFinalizedEventReviewMerits({
	tx,
	meritDecisionRows,
	reviewerDbUserId,
	eventSessionId,
	attendanceMeritTypeId,
	attendanceMeritAmount,
	hostUserId,
	hostDiscordUserId,
	hostMeritTypeId,
	hostMeritAmount,
	additionalHosts = []
}: {
	tx: Prisma.TransactionClient;
	meritDecisionRows: Awaited<ReturnType<typeof findMeritDecisionRows>>;
	reviewerDbUserId: string;
	eventSessionId: number;
	attendanceMeritTypeId: number;
	attendanceMeritAmount: number;
	hostUserId: string;
	hostDiscordUserId: string;
	hostMeritTypeId: number;
	hostMeritAmount: number;
	/** Hosts added with /event add_host. Each gets the same host merit as the original host. */
	additionalHosts?: { userId: string; discordUserId: string }[];
}) {
	const hosts = collectUniqueHosts([{ userId: hostUserId, discordUserId: hostDiscordUserId }, ...additionalHosts]);
	const meritRows = [
		...meritDecisionRows.map((row) => ({
			userId: row.targetUserId,
			awardedByUserId: reviewerDbUserId,
			meritTypeId: attendanceMeritTypeId,
			reason: 'Awarded for attending',
			eventSessionId
		})),
		...hosts.map((host) => ({
			userId: host.userId,
			awardedByUserId: reviewerDbUserId,
			meritTypeId: hostMeritTypeId,
			reason: 'Awarded for hosting',
			eventSessionId
		}))
	];
	const createManyResult = await tx.merit.createMany({
		data: meritRows,
		skipDuplicates: true
	});
	const awardedUsersByDbUserId = new Map<
		string,
		{
			dbUserId: string;
			discordUserId: string;
			awardedMeritAmount: number;
		}
	>();
	for (const row of meritDecisionRows) {
		awardedUsersByDbUserId.set(row.targetUserId, {
			dbUserId: row.targetUserId,
			discordUserId: row.targetUser.discordUserId,
			awardedMeritAmount: attendanceMeritAmount
		});
	}

	for (const host of hosts) {
		const existingHostAward = awardedUsersByDbUserId.get(host.userId);
		if (existingHostAward) {
			existingHostAward.awardedMeritAmount += hostMeritAmount;
		} else {
			awardedUsersByDbUserId.set(host.userId, {
				dbUserId: host.userId,
				discordUserId: host.discordUserId,
				awardedMeritAmount: hostMeritAmount
			});
		}
	}

	return {
		createManyResult,
		awardedUsers: [...awardedUsersByDbUserId.values()]
	};
}

/** Every host once, original host first, so nobody is awarded the host merit twice for one event. */
function collectUniqueHosts(hosts: { userId: string; discordUserId: string }[]) {
	const hostsByUserId = new Map<string, { userId: string; discordUserId: string }>();
	for (const host of hosts) {
		if (!hostsByUserId.has(host.userId)) {
			hostsByUserId.set(host.userId, host);
		}
	}

	return [...hostsByUserId.values()];
}

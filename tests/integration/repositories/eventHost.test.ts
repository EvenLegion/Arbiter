import { EventSessionState, MeritTypeCode } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStandalonePrisma, pushPrismaSchema, resetDatabase, seedReferenceData, type StandalonePrisma } from '../setup/database';
import { createEventSession, createUser } from '../setup/fixtures';
import { applyDatabaseTestEnv, startPostgresTestContainer, stopPostgresTestContainer } from '../setup/testcontainers';

describe('event host integration', () => {
	let databaseUrl: string;
	let postgresContainer: Awaited<ReturnType<typeof startPostgresTestContainer>>['postgres'];
	let standalone: StandalonePrisma;
	let eventRepository: typeof import('../../../src/integrations/prisma/repositories').eventRepository;
	let finalizeEventReviewTransaction: typeof import('../../../src/integrations/prisma/event/review/finalizeEventReviewTransaction').finalizeEventReviewTransaction;
	let closeDb: typeof import('../../../src/integrations/prisma').closeDb;

	beforeAll(async () => {
		const { postgres, databaseUrl: nextDatabaseUrl } = await startPostgresTestContainer();
		postgresContainer = postgres;
		databaseUrl = nextDatabaseUrl;
		applyDatabaseTestEnv(databaseUrl);
		pushPrismaSchema(databaseUrl);
		standalone = createStandalonePrisma(databaseUrl);
		vi.resetModules();
		({ eventRepository } = await import('../../../src/integrations/prisma/repositories'));
		({ finalizeEventReviewTransaction } = await import('../../../src/integrations/prisma/event/review/finalizeEventReviewTransaction'));
		({ closeDb } = await import('../../../src/integrations/prisma'));
	});

	beforeEach(async () => {
		await resetDatabase(standalone.prisma);
		await seedReferenceData(standalone.prisma);
	});

	afterAll(async () => {
		if (closeDb) {
			await closeDb();
		}
		if (standalone) {
			await standalone.close();
		}
		if (postgresContainer) {
			await stopPostgresTestContainer(postgresContainer);
		}
	});

	it('adds additional hosts, counts every host, and rejects the original host and repeats', async () => {
		const host = await createUser(standalone.prisma, { discordUserId: '4301' });
		const extraA = await createUser(standalone.prisma, { discordUserId: '4302' });
		const extraB = await createUser(standalone.prisma, { discordUserId: '4303' });
		const actor = await createUser(standalone.prisma, { discordUserId: '4304' });
		const event = await createEventSession(standalone.prisma, {
			hostUserId: host.id,
			threadId: 'thread-4301',
			name: 'Many Hands',
			state: EventSessionState.ACTIVE
		});

		await expect(
			eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: extraA.id, addedByDbUserId: actor.id })
		).resolves.toEqual({
			kind: 'added',
			totalHosts: 2
		});
		await expect(
			eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: extraB.id, addedByDbUserId: actor.id })
		).resolves.toEqual({
			kind: 'added',
			totalHosts: 3
		});
		await expect(
			eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: extraA.id, addedByDbUserId: actor.id })
		).resolves.toEqual({
			kind: 'already_host'
		});
		await expect(eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: host.id, addedByDbUserId: actor.id })).resolves.toEqual(
			{
				kind: 'already_host'
			}
		);

		const rows = await standalone.prisma.eventHost.findMany({ where: { eventSessionId: event.id }, orderBy: { id: 'asc' } });
		expect(rows.map((row) => row.userId)).toEqual([extraA.id, extraB.id]);
		expect(rows.every((row) => row.addedByUserId === actor.id)).toBe(true);
	});

	it('does not add a host to an event that is not a draft or active, or that does not exist', async () => {
		const host = await createUser(standalone.prisma, { discordUserId: '4311' });
		const extra = await createUser(standalone.prisma, { discordUserId: '4312' });
		const ended = await createEventSession(standalone.prisma, {
			hostUserId: host.id,
			threadId: 'thread-4311',
			name: 'Already Over',
			state: EventSessionState.ENDED_PENDING_REVIEW
		});

		await expect(eventRepository.addSessionHost({ eventSessionId: ended.id, hostDbUserId: extra.id, addedByDbUserId: host.id })).resolves.toEqual(
			{
				kind: 'invalid_state',
				currentState: EventSessionState.ENDED_PENDING_REVIEW
			}
		);
		await expect(
			eventRepository.addSessionHost({ eventSessionId: ended.id + 1000, hostDbUserId: extra.id, addedByDbUserId: host.id })
		).resolves.toEqual({
			kind: 'event_not_found'
		});
		await expect(standalone.prisma.eventHost.count()).resolves.toBe(0);
	});

	it('awards the host merit to the original host and every additional host when the event is finalized with merits', async () => {
		const host = await createUser(standalone.prisma, { discordUserId: '4321' });
		const extraA = await createUser(standalone.prisma, { discordUserId: '4322' });
		const extraB = await createUser(standalone.prisma, { discordUserId: '4323' });
		const reviewer = await createUser(standalone.prisma, { discordUserId: '4324' });
		const event = await createEventSession(standalone.prisma, {
			hostUserId: host.id,
			threadId: 'thread-4321',
			name: 'Shared Hosting',
			state: EventSessionState.ACTIVE
		});
		await eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: extraA.id, addedByDbUserId: reviewer.id });
		await eventRepository.addSessionHost({ eventSessionId: event.id, hostDbUserId: extraB.id, addedByDbUserId: reviewer.id });
		await eventRepository.updateSessionState({
			eventSessionId: event.id,
			fromState: EventSessionState.ACTIVE,
			toState: EventSessionState.ENDED_PENDING_REVIEW,
			data: { endedAt: new Date('2026-12-01T20:00:00.000Z') }
		});

		const result = await finalizeEventReviewTransaction({ eventSessionId: event.id, reviewerDbUserId: reviewer.id, mode: 'with' });

		const hostMeritType = await standalone.prisma.meritType.findUniqueOrThrow({ where: { code: MeritTypeCode.CENTURION_HOST_MERIT } });
		const hostMerits = await standalone.prisma.merit.findMany({
			where: { eventSessionId: event.id, meritTypeId: hostMeritType.id },
			select: { userId: true }
		});
		expect(result.finalized).toBe(true);
		expect(hostMerits.map((merit) => merit.userId).sort()).toEqual([host.id, extraA.id, extraB.id].sort());
		expect(result.awardedUsers.map((user) => user.dbUserId).sort()).toEqual([host.id, extraA.id, extraB.id].sort());
		expect(result.awardedUsers.every((user) => user.awardedMeritAmount === hostMeritType.meritAmount)).toBe(true);
	});
});

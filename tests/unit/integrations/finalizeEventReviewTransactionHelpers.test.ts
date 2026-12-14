import { describe, expect, it, vi } from 'vitest';

import { createFinalizedEventReviewMerits } from '../../../src/integrations/prisma/event/review/finalizeEventReviewTransactionHelpers';

function buildTx() {
	return {
		merit: {
			createMany: vi.fn().mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }))
		}
	};
}

function buildParams(overrides: Record<string, unknown> = {}) {
	const tx = buildTx();
	return {
		tx,
		params: {
			tx: tx as never,
			meritDecisionRows: [] as { targetUserId: string; targetUser: { discordUserId: string } }[],
			reviewerDbUserId: 'reviewer-db',
			eventSessionId: 55,
			attendanceMeritTypeId: 1,
			attendanceMeritAmount: 1,
			hostUserId: 'host-db',
			hostDiscordUserId: 'host-discord',
			hostMeritTypeId: 9,
			hostMeritAmount: 2,
			...overrides
		}
	};
}

describe('createFinalizedEventReviewMerits host awards', () => {
	it('awards the host merit to the original host only when there are no additional hosts', async () => {
		const { tx, params } = buildParams();

		const result = await createFinalizedEventReviewMerits(params);

		expect(tx.merit.createMany).toHaveBeenCalledWith({
			data: [{ userId: 'host-db', awardedByUserId: 'reviewer-db', meritTypeId: 9, reason: 'Awarded for hosting', eventSessionId: 55 }],
			skipDuplicates: true
		});
		expect(result.awardedUsers).toEqual([{ dbUserId: 'host-db', discordUserId: 'host-discord', awardedMeritAmount: 2 }]);
	});

	it('awards the host merit to every additional host as well, once each', async () => {
		const { tx, params } = buildParams({
			additionalHosts: [
				{ userId: 'extra-a', discordUserId: 'extra-a-discord' },
				{ userId: 'extra-b', discordUserId: 'extra-b-discord' }
			]
		});

		const result = await createFinalizedEventReviewMerits(params);

		const hostRows = (tx.merit.createMany.mock.calls[0][0] as { data: { userId: string; reason: string; meritTypeId: number }[] }).data;
		expect(hostRows.map((row) => row.userId)).toEqual(['host-db', 'extra-a', 'extra-b']);
		expect(hostRows.every((row) => row.reason === 'Awarded for hosting' && row.meritTypeId === 9)).toBe(true);
		expect(result.createManyResult.count).toBe(3);
		expect(result.awardedUsers).toEqual([
			{ dbUserId: 'host-db', discordUserId: 'host-discord', awardedMeritAmount: 2 },
			{ dbUserId: 'extra-a', discordUserId: 'extra-a-discord', awardedMeritAmount: 2 },
			{ dbUserId: 'extra-b', discordUserId: 'extra-b-discord', awardedMeritAmount: 2 }
		]);
	});

	it('never awards the same person the host merit twice, even if they are listed as the host and an additional host', async () => {
		const { tx, params } = buildParams({
			additionalHosts: [
				{ userId: 'host-db', discordUserId: 'host-discord' },
				{ userId: 'extra-a', discordUserId: 'extra-a-discord' },
				{ userId: 'extra-a', discordUserId: 'extra-a-discord' }
			]
		});

		await createFinalizedEventReviewMerits(params);

		const rows = (tx.merit.createMany.mock.calls[0][0] as { data: { userId: string }[] }).data;
		expect(rows.map((row) => row.userId)).toEqual(['host-db', 'extra-a']);
	});

	it('adds the host merit on top of the attendance merit for an additional host who also attended', async () => {
		const { tx, params } = buildParams({
			meritDecisionRows: [
				{ targetUserId: 'extra-a', targetUser: { discordUserId: 'extra-a-discord' } },
				{ targetUserId: 'member-1', targetUser: { discordUserId: 'member-1-discord' } }
			],
			additionalHosts: [{ userId: 'extra-a', discordUserId: 'extra-a-discord' }]
		});

		const result = await createFinalizedEventReviewMerits(params);

		expect((tx.merit.createMany.mock.calls[0][0] as { data: unknown[] }).data).toHaveLength(4);
		expect(result.awardedUsers).toEqual(
			expect.arrayContaining([
				{ dbUserId: 'extra-a', discordUserId: 'extra-a-discord', awardedMeritAmount: 3 },
				{ dbUserId: 'member-1', discordUserId: 'member-1-discord', awardedMeritAmount: 1 },
				{ dbUserId: 'host-db', discordUserId: 'host-discord', awardedMeritAmount: 2 }
			])
		);
	});
});

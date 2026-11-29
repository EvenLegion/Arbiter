import { MeritTypeCode } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { createMeritBadgeEmojiMap } from '../../../../../src/config/meritBadgeEmojis';
import { createMeritBadgeRoleMap } from '../../../../../src/config/meritBadgeRoles';
import { awardManualMeritWorkflow } from '../../../../../src/lib/services/manual-merit/manualMeritService';

describe('manualMeritService', () => {
	it('awards manual merit successfully without warnings', async () => {
		const deps = createDeps();

		const result = await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: 'Hosted training',
			linkedEventSessionId: 55
		});

		expect(result).toEqual({
			kind: 'awarded',
			meritRecordId: 99,
			targetDiscordUserId: 'target-user',
			meritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			meritTypeName: 'Commander Merit',
			meritAmount: 1,
			linkedEventName: 'Training Op',
			reason: 'Hosted training',
			dmSent: true,
			recipientNicknameTooLong: false,
			recipientBadgeSyncFailed: false
		});
		expect(deps.syncRecipientBadge).toHaveBeenCalledWith({
			discordUserId: 'target-user',
			totalMerits: 12
		});
		expect(deps.syncRecipientBadge.mock.invocationCallOrder[0]).toBeGreaterThan(deps.awardManualMerit.mock.invocationCallOrder[0]);
		expect(deps.sendRecipientDm).toHaveBeenCalledWith({
			discordUserId: 'target-user',
			content: [
				'**Staff Display** gave you **Commander Merit**',
				'Your merits were adjusted by: **+1 merit**',
				'Reason: Hosted training',
				'Related event: Training Op',
				'',
				"Congratulations, Legionnaire! You've ranked up to **Level 4**!",
				'You have **12 merits** total',
				'Next rank level in **6 merits**'
			].join('\n')
		});
	});

	it('surfaces a nickname warning without failing the workflow', async () => {
		const deps = createDeps();
		deps.syncRecipientNickname.mockResolvedValueOnce('nickname-too-long');

		const result = await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: 'Hosted training',
			linkedEventSessionId: 55
		});

		expect(result).toEqual({
			kind: 'awarded',
			meritRecordId: 99,
			targetDiscordUserId: 'target-user',
			meritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			meritTypeName: 'Commander Merit',
			meritAmount: 1,
			linkedEventName: 'Training Op',
			reason: 'Hosted training',
			dmSent: true,
			recipientNicknameTooLong: true,
			recipientBadgeSyncFailed: false
		});
	});

	it('surfaces a DM warning without failing the workflow', async () => {
		const deps = createDeps();
		deps.sendRecipientDm.mockResolvedValueOnce(false);

		const result = await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: 'Hosted training',
			linkedEventSessionId: 55
		});

		expect(result).toEqual({
			kind: 'awarded',
			meritRecordId: 99,
			targetDiscordUserId: 'target-user',
			meritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			meritTypeName: 'Commander Merit',
			meritAmount: 1,
			linkedEventName: 'Training Op',
			reason: 'Hosted training',
			dmSent: false,
			recipientNicknameTooLong: false,
			recipientBadgeSyncFailed: false
		});
		expect(deps.sendRecipientDm).toHaveBeenCalledTimes(1);
	});

	it.each([
		['returns failed', (deps: ReturnType<typeof createDeps>) => deps.syncRecipientBadge.mockResolvedValueOnce('failed')],
		['throws', (deps: ReturnType<typeof createDeps>) => deps.syncRecipientBadge.mockRejectedValueOnce(new Error('boom'))]
	])('keeps the award and warns when the badge sync %s', async (_label, failBadgeSync) => {
		const deps = createDeps();
		failBadgeSync(deps);

		const result = await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: 'Hosted training',
			linkedEventSessionId: 55
		});

		expect(result).toEqual(
			expect.objectContaining({
				kind: 'awarded',
				meritRecordId: 99,
				dmSent: true,
				recipientBadgeSyncFailed: true
			})
		);
		expect(deps.sendRecipientDm).toHaveBeenCalled();
	});

	it('fills missing reason and event lines in the recipient DM', async () => {
		const deps = createDeps();

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledWith({
			discordUserId: 'target-user',
			content: [
				'**Staff Display** gave you **Commander Merit**',
				'Your merits were adjusted by: **+1 merit**',
				'Reason: Not provided',
				'',
				"Congratulations, Legionnaire! You've ranked up to **Level 4**!",
				'You have **12 merits** total',
				'Next rank level in **6 merits**'
			].join('\n')
		});
	});

	it('names the next badge in the recipient DM once the badge tier has a role', async () => {
		const deps = createDeps();
		deps.badgeRoles = createMeritBadgeRoleMap(new Map(Array.from({ length: 36 }, (_, index) => [index + 1, `${100000000000000000 + index}`])));

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledWith({
			discordUserId: 'target-user',
			content: [
				'**Staff Display** gave you **Commander Merit**',
				'Your merits were adjusted by: **+1 merit**',
				'Reason: Not provided',
				'You have **12 merits** total',
				'Current badge: **Argentum II**',
				'Next badge: **Argentum III** in **2 merits**'
			].join('\n')
		});
	});

	it('folds the badge DM into the recipient DM when the award earns a new badge, so the member gets one message', async () => {
		const deps = createDeps();
		deps.badgeRoles = createMeritBadgeRoleMap(new Map(Array.from({ length: 36 }, (_, index) => [index + 1, `${100000000000000000 + index}`])));
		deps.badgeEmojis = createMeritBadgeEmojiMap(
			new Map([
				[9, '300000000000000009'],
				[10, '300000000000000010']
			])
		);
		deps.getRecipientTotalMerits.mockResolvedValue(14);

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledTimes(1);
		expect(deps.sendRecipientDm).toHaveBeenCalledWith({
			discordUserId: 'target-user',
			content: [
				'**Staff Display** gave you **Commander Merit**',
				'Your merits were adjusted by: **+1 merit**',
				'Reason: Not provided',
				'',
				"Congratulations, Legionnaire! You've earned the **Argentum III** merit badge!",
				'',
				'Your badge: <:argentum_iii:300000000000000009> **Argentum III**',
				'Next badge: <:aurum_i:300000000000000010> **Aurum I** in **4 merits**',
				'',
				'You have **14 merits** total'
			].join('\n')
		});
	});

	it('shows the current and next badge emojis in the recipient DM without a new badge', async () => {
		const deps = createDeps();
		deps.badgeRoles = createMeritBadgeRoleMap(new Map(Array.from({ length: 36 }, (_, index) => [index + 1, `${100000000000000000 + index}`])));
		deps.badgeEmojis = createMeritBadgeEmojiMap(
			new Map([
				[8, '300000000000000008'],
				[9, '300000000000000009']
			])
		);

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringMatching(
					/You have \*\*12 merits\*\* total\nCurrent badge: <:argentum_ii:300000000000000008> \*\*Argentum II\*\*\nNext badge: <:argentum_iii:300000000000000009> \*\*Argentum III\*\* in \*\*2 merits\*\*$/
				)
			})
		);
	});

	it('names the lower badge in the recipient DM after a demerit', async () => {
		const deps = createDeps();
		deps.badgeRoles = createMeritBadgeRoleMap(new Map(Array.from({ length: 36 }, (_, index) => [index + 1, `${100000000000000000 + index}`])));
		deps.awardManualMerit.mockResolvedValue({
			id: 99,
			meritType: {
				code: MeritTypeCode.DEMERIT,
				name: 'Demerit',
				meritAmount: -1
			}
		});
		deps.getRecipientTotalMerits.mockResolvedValue(3);

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.DEMERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringMatching(
					/Your merits were adjusted by: \*\*-1 merit\*\*[\s\S]*You have \*\*3 merits\*\* total\nCurrent badge: \*\*Ferrum III\*\*\nNext badge: \*\*Aes I\*\* in \*\*1 merit\*\*$/
				)
			})
		);
	});

	it('keeps the legacy next line in the recipient DM while the next badge has no role', async () => {
		const deps = createDeps();
		deps.badgeRoles = createMeritBadgeRoleMap(new Map([1, 2, 3, 4, 5, 6, 7, 8].map((tier) => [tier, `${100000000000000000 + tier}`])));

		await awardManualMeritWorkflow(deps, {
			actor: createActor(),
			actorMember: buildMember('staff-user'),
			playerInput: 'target-user',
			rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
			reason: null,
			linkedEventSessionId: null
		});

		expect(deps.sendRecipientDm).toHaveBeenCalledWith(
			expect.objectContaining({
				content: expect.stringMatching(
					/You have \*\*12 merits\*\* total\nCurrent badge: \*\*Argentum II\*\*\nNext rank level in \*\*6 merits\*\*$/
				)
			})
		);
	});

	it('returns linked_event_not_found when the selected event does not exist', async () => {
		const deps = createDeps({
			findLinkedEventResult: null
		});

		await expect(
			awardManualMeritWorkflow(deps, {
				actor: createActor(),
				actorMember: buildMember('staff-user'),
				playerInput: 'target-user',
				rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
				reason: null,
				linkedEventSessionId: 55
			})
		).resolves.toEqual({
			kind: 'linked_event_not_found'
		});
		expect(deps.awardManualMerit).not.toHaveBeenCalled();
	});

	it('returns linked_event_too_old when the linked event is outside the allowed window', async () => {
		const deps = createDeps({
			findLinkedEventResult: {
				id: 55,
				name: 'Old Op',
				createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1_000)
			}
		});

		await expect(
			awardManualMeritWorkflow(deps, {
				actor: createActor(),
				actorMember: buildMember('staff-user'),
				playerInput: 'target-user',
				rawMeritTypeCode: MeritTypeCode.COMMANDER_MERIT,
				reason: null,
				linkedEventSessionId: 55
			})
		).resolves.toEqual({
			kind: 'linked_event_too_old'
		});
		expect(deps.awardManualMerit).not.toHaveBeenCalled();
	});

	it('returns a typed branch when the merit type is not manual-awardable', async () => {
		const deps = createDeps();
		const error = new Error('not manual-awardable');
		error.name = 'MeritTypeNotManualAwardableError';
		deps.awardManualMerit.mockRejectedValueOnce(error);

		await expect(
			awardManualMeritWorkflow(deps, {
				actor: createActor(),
				actorMember: buildMember('staff-user'),
				playerInput: 'target-user',
				rawMeritTypeCode: MeritTypeCode.TIER_2,
				reason: null,
				linkedEventSessionId: null
			})
		).resolves.toEqual({
			kind: 'merit_type_not_manual_awardable'
		});
	});
});

function createActor() {
	return {
		discordUserId: 'staff-user',
		dbUserId: 'staff-db-user',
		capabilities: {
			isStaff: true,
			isCenturion: false,
			isOptio: false
		}
	};
}

function buildMember(discordUserId: string) {
	return {
		discordUserId,
		discordUsername: `${discordUserId}-name`,
		discordDisplayName: `${discordUserId}-display`,
		discordGlobalName: `${discordUserId}-global`,
		discordAvatarUrl: `https://example.com/${discordUserId}.png`,
		isBot: false
	};
}

function createDeps({
	linkedEventSessionId = 55,
	findLinkedEventResult = {
		id: 55,
		name: 'Training Op',
		createdAt: new Date()
	}
}: {
	linkedEventSessionId?: number;
	findLinkedEventResult?: { id: number; name: string; createdAt: Date } | null;
} = {}) {
	return {
		resolveTargetMember: vi.fn().mockImplementation(async (playerInput: string) => buildMember(playerInput)),
		upsertUser: vi.fn().mockResolvedValue({
			id: 'db-user-id'
		}),
		findLinkedEvent: vi
			.fn()
			.mockImplementation(async (eventSessionId: number) => (eventSessionId === linkedEventSessionId ? findLinkedEventResult : null)),
		awardManualMerit: vi.fn().mockResolvedValue({
			id: 99,
			meritType: {
				code: MeritTypeCode.COMMANDER_MERIT,
				name: 'Commander Merit',
				meritAmount: 1
			}
		}),
		syncRecipientNickname: vi.fn().mockResolvedValue('ok'),
		computeAwarderNickname: vi.fn().mockResolvedValue('Staff Display'),
		getRecipientTotalMerits: vi.fn().mockResolvedValue(12),
		syncRecipientBadge: vi.fn().mockResolvedValue('ok'),
		sendRecipientDm: vi.fn().mockResolvedValue(true),
		badgeRoles: createMeritBadgeRoleMap(new Map()),
		badgeEmojis: createMeritBadgeEmojiMap(new Map())
	};
}

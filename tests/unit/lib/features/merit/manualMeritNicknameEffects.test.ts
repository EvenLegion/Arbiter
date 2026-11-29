import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	createGuildNicknameWorkflow: vi.fn()
}));

vi.mock('../../../../../src/lib/services/nickname/guildNicknameWorkflow', () => ({
	createGuildNicknameWorkflow: mocks.createGuildNicknameWorkflow
}));

import { createManualMeritNicknameEffects } from '../../../../../src/lib/features/merit/manual-award/manualMeritNicknameEffects';

describe('manualMeritNicknameEffects', () => {
	beforeEach(() => {
		mocks.createGuildNicknameWorkflow.mockReset();
	});

	it('maps nickname sync outcomes into workflow-friendly result kinds', async () => {
		mocks.createGuildNicknameWorkflow.mockReturnValue({
			syncNickname: vi.fn().mockResolvedValue({
				kind: 'nickname-too-long'
			}),
			computeNickname: vi.fn()
		});

		const effects = createManualMeritNicknameEffects({
			guild: {
				id: 'guild-1'
			} as never,
			context: {} as never,
			logger: {
				warn: vi.fn()
			} as never,
			resolveMember: vi.fn()
		});

		await expect(
			effects.syncRecipientNickname({
				discordUserId: '42'
			})
		).resolves.toBe('nickname-too-long');
	});

	it('returns null and logs when awarder nickname computation cannot resolve a member', async () => {
		const warn = vi.fn();
		mocks.createGuildNicknameWorkflow.mockReturnValue({
			syncNickname: vi.fn(),
			computeNickname: vi.fn().mockResolvedValue({
				kind: 'member-not-found'
			})
		});

		const effects = createManualMeritNicknameEffects({
			guild: {
				id: 'guild-1'
			} as never,
			context: {} as never,
			logger: {
				warn
			} as never,
			resolveMember: vi.fn()
		});

		await expect(
			effects.computeAwarderNickname({
				discordUserId: '42'
			})
		).resolves.toBeNull();
		expect(warn).toHaveBeenCalled();
	});
});

import { describe, expect, it, vi } from 'vitest';

import { createMeritBadgeEmojiMap, parseMeritBadgeEmojiIds } from '../../../../../src/config/meritBadgeEmojis';
import { runMeritBadgeEmojiStartupCheck } from '../../../../../src/lib/services/merit-badge/runMeritBadgeEmojiCheck';

describe('runMeritBadgeEmojiStartupCheck', () => {
	it('does nothing while no badge emoji is configured', () => {
		const logger = createLogger();

		expect(runMeritBadgeEmojiStartupCheck({ client: createClient([]), logger: logger as never, configIssues: [], configuredEmojis: [] })).toEqual(
			[]
		);
		expect(logger.warn).not.toHaveBeenCalled();
		expect(logger.info).not.toHaveBeenCalled();
	});

	it('warns about bad settings, missing emojis and animated emojis, and passes usable ones', () => {
		const parsed = parseMeritBadgeEmojiIds({
			MERIT_BADGE_FERRUM_I_EMOJI_ID: '<:ferrum_i:300000000000000001>',
			MERIT_BADGE_FERRUM_II_EMOJI_ID: '300000000000000002',
			MERIT_BADGE_FERRUM_III_EMOJI_ID: '300000000000000003',
			MERIT_BADGE_AES_I_EMOJI_ID: '300000000000000004'
		});
		const { configuredEmojis } = createMeritBadgeEmojiMap(parsed.emojiIdsByTier);
		const logger = createLogger();

		const issues = runMeritBadgeEmojiStartupCheck({
			client: createClient([
				['300000000000000002', false],
				['300000000000000004', true]
			]),
			logger: logger as never,
			configIssues: parsed.issues,
			configuredEmojis
		});

		expect(issues).toEqual([
			{ kind: 'invalid-setting', message: 'MERIT_BADGE_FERRUM_I_EMOJI_ID: must be a Discord emoji ID (17 to 20 digits)' },
			{ kind: 'emoji-not-found', tier: 3, label: 'Ferrum III', envName: 'MERIT_BADGE_FERRUM_III_EMOJI_ID', emojiId: '300000000000000003' },
			{ kind: 'emoji-animated', tier: 4, label: 'Aes I', envName: 'MERIT_BADGE_AES_I_EMOJI_ID', emojiId: '300000000000000004' }
		]);
		expect(logger.warn).toHaveBeenCalledTimes(3);
		expect(logger.info).toHaveBeenCalledWith({ configuredTierCount: 3, issueCount: 3 }, 'merit_badge.emoji_check.completed');
	});

	it('logs a failure instead of throwing', () => {
		const logger = createLogger();
		const client = {
			emojis: {
				get cache(): never {
					throw new Error('boom');
				}
			}
		};

		expect(
			runMeritBadgeEmojiStartupCheck({
				client: client as never,
				logger: logger as never,
				configIssues: [],
				configuredEmojis: [{ tier: 1, label: 'Ferrum I', envName: 'MERIT_BADGE_FERRUM_I_EMOJI_ID', emojiId: '300000000000000001' }]
			})
		).toEqual([]);
		expect(logger.warn).toHaveBeenCalledWith({ err: expect.any(Error) }, 'merit_badge.emoji_check.failed');
	});
});

function createClient(emojis: [string, boolean][]) {
	return { emojis: { cache: new Map(emojis.map(([id, animated]) => [id, { animated }])) } } as never;
}

function createLogger() {
	return { warn: vi.fn(), info: vi.fn() };
}

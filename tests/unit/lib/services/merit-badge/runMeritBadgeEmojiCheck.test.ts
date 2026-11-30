import { describe, expect, it, vi } from 'vitest';

import { createMeritBadgeEmojiMap, parseMeritBadgeEmojiIds } from '../../../../../src/config/meritBadgeEmojis';
import { runMeritBadgeEmojiStartupCheck } from '../../../../../src/lib/services/merit-badge/runMeritBadgeEmojiCheck';

describe('runMeritBadgeEmojiStartupCheck', () => {
	it('does nothing while no badge emoji is configured', async () => {
		const logger = createLogger();
		const { client, fetchApplicationEmojis } = createClient({ guildEmojis: [], applicationEmojis: [] });

		await expect(runMeritBadgeEmojiStartupCheck({ client, logger: logger as never, configIssues: [], configuredEmojis: [] })).resolves.toEqual(
			[]
		);
		expect(fetchApplicationEmojis).not.toHaveBeenCalled();
		expect(logger.warn).not.toHaveBeenCalled();
		expect(logger.info).not.toHaveBeenCalled();
	});

	it('warns about bad settings, missing emojis and animated emojis, and passes server and application emojis', async () => {
		const parsed = parseMeritBadgeEmojiIds({
			MERIT_BADGE_FERRUM_I_EMOJI_ID: '<:ferrum_i:300000000000000001>',
			MERIT_BADGE_FERRUM_II_EMOJI_ID: '300000000000000002',
			MERIT_BADGE_FERRUM_III_EMOJI_ID: '300000000000000003',
			MERIT_BADGE_AES_I_EMOJI_ID: '300000000000000004',
			MERIT_BADGE_AES_II_EMOJI_ID: '300000000000000005'
		});
		const { configuredEmojis } = createMeritBadgeEmojiMap(parsed.emojiIdsByTier);
		const logger = createLogger();

		const issues = await runMeritBadgeEmojiStartupCheck({
			client: createClient({
				guildEmojis: [['300000000000000002', false]],
				applicationEmojis: [
					['300000000000000004', true],
					['300000000000000005', false]
				]
			}).client,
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
		expect(logger.info).toHaveBeenCalledWith({ configuredTierCount: 4, issueCount: 3 }, 'merit_badge.emoji_check.completed');
	});

	it('logs a failure instead of throwing when the application emojis cannot be fetched', async () => {
		const logger = createLogger();
		const { client, fetchApplicationEmojis } = createClient({ guildEmojis: [], applicationEmojis: [] });
		fetchApplicationEmojis.mockRejectedValueOnce(new Error('boom'));

		await expect(
			runMeritBadgeEmojiStartupCheck({
				client,
				logger: logger as never,
				configIssues: [],
				configuredEmojis: [{ tier: 1, label: 'Ferrum I', envName: 'MERIT_BADGE_FERRUM_I_EMOJI_ID', emojiId: '300000000000000001' }]
			})
		).resolves.toEqual([]);
		expect(logger.warn).toHaveBeenCalledWith({ err: expect.any(Error) }, 'merit_badge.emoji_check.failed');
	});
});

function createClient({ guildEmojis, applicationEmojis }: { guildEmojis: [string, boolean][]; applicationEmojis: [string, boolean][] }) {
	const toMap = (emojis: [string, boolean][]) => new Map(emojis.map(([id, animated]) => [id, { animated }]));
	const fetchApplicationEmojis = vi.fn().mockResolvedValue(toMap(applicationEmojis));
	const client = {
		emojis: { cache: toMap(guildEmojis) },
		application: { emojis: { fetch: fetchApplicationEmojis } }
	};
	return { client: client as never, fetchApplicationEmojis };
}

function createLogger() {
	return { warn: vi.fn(), info: vi.fn() };
}

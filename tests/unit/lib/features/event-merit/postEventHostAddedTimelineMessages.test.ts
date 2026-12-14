import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	resolveEventGuildChannel: vi.fn()
}));

vi.mock('../../../../../src/lib/features/event-merit/gateways/resolveEventChannels', () => ({
	resolveEventGuildChannel: mocks.resolveEventGuildChannel
}));

import { ENV_DISCORD } from '../../../../../src/config/env';
import { postEventHostAddedTimelineMessages } from '../../../../../src/lib/features/event-merit/gateways/postEventHostAddedTimelineMessages';

function buildLogger() {
	return { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
}

function buildThread(send = vi.fn().mockResolvedValue(undefined)) {
	return { isTextBased: () => true, send };
}

function post(overrides: Partial<Parameters<typeof postEventHostAddedTimelineMessages>[0]> = {}) {
	return postEventHostAddedTimelineMessages({
		guild: {} as never,
		threadId: 'thread-1',
		eventName: 'Weekly Op',
		actorDiscordUserId: 'actor-1',
		hostDiscordUserId: 'host-1',
		totalHosts: 2,
		flagSecurity: false,
		logger: buildLogger() as never,
		...overrides
	});
}

describe('postEventHostAddedTimelineMessages', () => {
	beforeEach(() => {
		mocks.resolveEventGuildChannel.mockReset();
	});

	it('logs the added host without pinging anyone, and sends no Security message below the threshold', async () => {
		const send = vi.fn().mockResolvedValue(undefined);
		mocks.resolveEventGuildChannel.mockResolvedValue(buildThread(send));

		const result = await post();

		expect(result).toEqual({ logPosted: true, securityFlagPosted: null });
		expect(send).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledWith({
			content: '<@actor-1> added <@host-1> as a host of **Weekly Op**. This event now has 2 hosts.',
			allowedMentions: { parse: [] }
		});
	});

	it('pings the Security role, and only that role, when the event is flagged', async () => {
		const send = vi.fn().mockResolvedValue(undefined);
		mocks.resolveEventGuildChannel.mockResolvedValue(buildThread(send));

		const result = await post({ totalHosts: 4, flagSecurity: true });

		expect(result).toEqual({ logPosted: true, securityFlagPosted: true });
		expect(send).toHaveBeenCalledTimes(2);
		expect(send).toHaveBeenLastCalledWith({
			content: `<@&${ENV_DISCORD.SEC_ROLE_ID}> **Weekly Op** now has 4 hosts. The newest, <@host-1>, was added by <@actor-1>. Please review.`,
			allowedMentions: { roles: [ENV_DISCORD.SEC_ROLE_ID] }
		});
	});

	it('still tries the Security ping when the log line fails, and reports each result separately', async () => {
		const send = vi.fn().mockRejectedValueOnce(new Error('missing access')).mockResolvedValueOnce(undefined);
		mocks.resolveEventGuildChannel.mockResolvedValue(buildThread(send));

		const result = await post({ totalHosts: 4, flagSecurity: true });

		expect(result).toEqual({ logPosted: false, securityFlagPosted: true });
	});

	it('reports a Security ping that failed, and logs an error so it is not silently lost', async () => {
		const send = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('missing access'));
		mocks.resolveEventGuildChannel.mockResolvedValue(buildThread(send));
		const logger = buildLogger();

		const result = await post({ totalHosts: 6, flagSecurity: true, logger: logger as never });

		expect(result).toEqual({ logPosted: true, securityFlagPosted: false });
		expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ totalHosts: 6 }), 'Failed to ping Security for an event with many hosts');
	});

	it('reports nothing posted when the event thread cannot be found', async () => {
		mocks.resolveEventGuildChannel.mockResolvedValue(null);

		await expect(post()).resolves.toEqual({ logPosted: false, securityFlagPosted: null });
		await expect(post({ totalHosts: 4, flagSecurity: true })).resolves.toEqual({ logPosted: false, securityFlagPosted: false });
	});
});

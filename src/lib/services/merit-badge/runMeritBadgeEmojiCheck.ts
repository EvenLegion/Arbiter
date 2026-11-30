import type { Client } from 'discord.js';

import { ENV_MERIT_BADGE_EMOJIS, MERIT_BADGE_EMOJI_CONFIG_ISSUES } from '../../../config/env/discord';
import type { ConfiguredMeritBadgeEmoji } from '../../../config/meritBadgeEmojis';
import type { ContextLogger } from '../../logging/executionContext';

export type MeritBadgeEmojiIssue = Readonly<
	| { kind: 'invalid-setting'; message: string }
	| { kind: 'emoji-not-found'; tier: number; label: string; envName: string; emojiId: string }
	| { kind: 'emoji-animated'; tier: number; label: string; envName: string; emojiId: string }
>;

/**
 * Finds badge emoji problems. Bad settings were already dropped by the parser; a configured emoji
 * Arbiter cannot see (deleted, in a server Arbiter is not in, or owned by another application) renders
 * as raw `:name:` text, and an animated one renders as a broken static mention.
 */
export function checkMeritBadgeEmojis({
	configIssues,
	configuredEmojis,
	findEmoji
}: {
	configIssues: readonly string[];
	configuredEmojis: readonly ConfiguredMeritBadgeEmoji[];
	findEmoji: (emojiId: string) => { animated: boolean | null } | null;
}): MeritBadgeEmojiIssue[] {
	const issues: MeritBadgeEmojiIssue[] = configIssues.map((message) => ({ kind: 'invalid-setting', message }));

	for (const { tier, label, envName, emojiId } of configuredEmojis) {
		const emoji = findEmoji(emojiId);
		if (!emoji) {
			issues.push({ kind: 'emoji-not-found', tier, label, envName, emojiId });
		} else if (emoji.animated) {
			issues.push({ kind: 'emoji-animated', tier, label, envName, emojiId });
		}
	}

	return issues;
}

/**
 * Startup entry point: logs each badge emoji issue as a warning. Never throws.
 *
 * An emoji counts as found when it is in a server Arbiter is in or is one of Arbiter's own application
 * emojis (uploaded on the application's Emojis page in the Discord Developer Portal). Arbiter can use both
 * kinds in DMs and in `/merit list`.
 */
export async function runMeritBadgeEmojiStartupCheck({
	client,
	logger,
	configIssues = MERIT_BADGE_EMOJI_CONFIG_ISSUES,
	configuredEmojis = ENV_MERIT_BADGE_EMOJIS.configuredEmojis
}: {
	client: Pick<Client, 'emojis' | 'application'>;
	logger: ContextLogger;
	configIssues?: readonly string[];
	configuredEmojis?: readonly ConfiguredMeritBadgeEmoji[];
}): Promise<MeritBadgeEmojiIssue[]> {
	if (configIssues.length === 0 && configuredEmojis.length === 0) {
		return [];
	}

	try {
		const applicationEmojis = configuredEmojis.length > 0 && client.application ? await client.application.emojis.fetch() : null;
		const issues = checkMeritBadgeEmojis({
			configIssues,
			configuredEmojis,
			findEmoji: (emojiId) => client.emojis.cache.get(emojiId) ?? applicationEmojis?.get(emojiId) ?? null
		});

		for (const issue of issues) {
			logger.warn({ ...issue }, 'merit_badge.emoji_check.issue');
		}
		logger.info({ configuredTierCount: configuredEmojis.length, issueCount: issues.length }, 'merit_badge.emoji_check.completed');

		return issues;
	} catch (error) {
		logger.warn({ err: error }, 'merit_badge.emoji_check.failed');
		return [];
	}
}

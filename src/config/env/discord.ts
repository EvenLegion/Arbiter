import { z } from 'zod';

import { createMeritBadgeEmojiMap, parseMeritBadgeEmojiIds } from '../meritBadgeEmojis';
import { createMeritBadgeRoleMap, parseMeritBadgeRoleIds } from '../meritBadgeRoles';
import { env } from './env';

const DiscordSchema = z.object({
	DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN is required'),
	DISCORD_GUILD_ID: z.string().min(1, 'DISCORD_GUILD_ID is required'),

	WELCOME_CHANNEL_ID: z.string().min(1, 'WELCOME_CHANNEL_ID is required'),
	WELCOME_RULES_CHANNEL_ID: z.string().min(1, 'WELCOME_RULES_CHANNEL_ID is required'),
	WELCOME_RECRUITMENT_CHANNEL_ID: z.string().min(1, 'WELCOME_RECRUITMENT_CHANNEL_ID is required'),
	WELCOME_CHARTER_CHANNEL_ID: z.string().min(1, 'WELCOME_CHARTER_CHANNEL_ID is required'),
	WELCOME_NEW_PLAYERS_CHANNEL_ID: z.string().min(1, 'WELCOME_NEW_PLAYERS_CHANNEL_ID is required'),

	BOT_REQUESTS_CHANNEL_ID: z.string().min(1, 'BOT_REQUESTS_CHANNEL_ID is required'),

	// Staff roles
	EXEC_ROLE_ID: z.string().min(1, 'EXEC_ROLE_ID is required'),
	SEC_ROLE_ID: z.string().min(1, 'SEC_ROLE_ID is required'),
	TECH_ROLE_ID: z.string().min(1, 'TECH_ROLE_ID is required'),
	CMD_ROLE_ID: z.string().min(1, 'CMD_ROLE_ID is required'),
	TIR_ROLE_ID: z.string().min(1, 'TIR_ROLE_ID is required'),

	// Special roles
	ANG_ROLE_ID: z.string().min(1, 'ANG_ROLE_ID is required'),
	CENT_ROLE_ID: z.string().min(1, 'CENT_ROLE_ID is required'),
	OPTIO_ROLE_ID: z.string().min(1, 'OPTIO_ROLE_ID is required'),

	// Lancearius roles
	NVY_L_ROLE_ID: z.string().min(1, 'NVY_L_ROLE_ID is required'),
	MRN_L_ROLE_ID: z.string().min(1, 'MRN_L_ROLE_ID is required'),
	SUP_L_ROLE_ID: z.string().min(1, 'SUP_L_ROLE_ID is required'),

	// Division roles
	NVY_ROLE_ID: z.string().min(1, 'NVY_ROLE_ID is required'),
	MRN_ROLE_ID: z.string().min(1, 'MRN_ROLE_ID is required'),
	SUP_ROLE_ID: z.string().min(1, 'SUP_ROLE_ID is required'),

	// Legionnaire role
	LGN_ROLE_ID: z.string().min(1, 'LGN_ROLE_ID is required'),
	LGN_SALUTE_EMOJI_ID: z.string().min(1, 'LGN_SALUTE_EMOJI_ID is required'),

	// Initiate and reserve roles
	INT_ROLE_ID: z.string().min(1, 'INT_ROLE_ID is required'),
	RES_ROLE_ID: z.string().min(1, 'RES_ROLE_ID is required'),

	// Event and merit tracking config
	EVENT_TRACKING_CHANNEL_ID: z.string().min(1, 'EVENT_TRACKING_CHANNEL_ID is required'),
	EVENT_PING_CHANNEL_ID: z.string().min(1, 'EVENT_PING_CHANNEL_ID is required'),
	EVENT_PING_ROLE_ID: z.string().min(1, 'EVENT_PING_ROLE_ID is required'),
	EVENT_TRACKING_INTERVAL_SECONDS: z.coerce.number().int().min(1),
	EVENT_MERIT_DEFAULT_MIN_ATTENDANCE_PCT: z.coerce.number().int().min(0).max(100)
});

const parsed = DiscordSchema.safeParse(env);

if (!parsed.success) {
	const message = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
	throw new Error(`Invalid environment configuration:\n${message}`);
}

export const ENV_DISCORD = parsed.data as z.infer<typeof DiscordSchema>;

// Optional merit badge role IDs: MERIT_BADGE_FERRUM_I_ROLE_ID … MERIT_BADGE_SUPRA_OMNIA_III_ROLE_ID.
// Unset means that tier is off; all unset means badge sync is off. See src/config/meritBadgeRoles.ts.
// Optional MERIT_BADGE_DIVIDER_ROLE_ID: given to every badge holder and removed from members with no badge.
const meritBadgeRoles = parseMeritBadgeRoleIds(env);

if (meritBadgeRoles.issues.length > 0) {
	throw new Error(`Invalid environment configuration:\n${meritBadgeRoles.issues.join('\n')}`);
}

export const ENV_MERIT_BADGE_ROLES = createMeritBadgeRoleMap(meritBadgeRoles.roleIdsByTier, meritBadgeRoles.dividerRoleId);

// Optional merit badge emoji IDs: MERIT_BADGE_FERRUM_I_EMOJI_ID … MERIT_BADGE_SUPRA_OMNIA_III_EMOJI_ID.
// Unset means that tier's badge DM shows the badge name without an emoji. See src/config/meritBadgeEmojis.ts.
// Emojis only change how messages look, so a bad value never stops startup: the parser drops that tier,
// and the startup emoji check logs each issue as a warning (src/lib/services/merit-badge/runMeritBadgeEmojiCheck.ts).
const meritBadgeEmojis = parseMeritBadgeEmojiIds(env);

export const MERIT_BADGE_EMOJI_CONFIG_ISSUES: readonly string[] = Object.freeze([...meritBadgeEmojis.issues]);

export const ENV_MERIT_BADGE_EMOJIS = createMeritBadgeEmojiMap(meritBadgeEmojis.emojiIdsByTier);

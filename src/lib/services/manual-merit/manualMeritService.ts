import { MeritTypeCode } from '@prisma/client';
import { z } from 'zod';

import type { ActorContext } from '../_shared/actor';
import {
	buildMeritTotalLine,
	formatMeritBadgeName,
	resolveMeritBadgeCopy,
	type MeritBadgeCopyEmojis,
	type MeritBadgeCopyRoles
} from '../merit-rank/meritBadgeMessages';
import { buildMeritProgressLine, buildMeritRankUpDm } from '../merit-rank/meritRankUpDm';

const PLAYER_DISCORD_USER_ID_SCHEMA = z.string().trim().min(1);
const MANUAL_MERIT_TYPE_CODE_SCHEMA = z.enum(MeritTypeCode);

export type ResolvedManualMeritMember = {
	discordUserId: string;
	discordUsername: string;
	discordDisplayName: string;
	discordGlobalName: string | null;
	discordAvatarUrl: string;
	isBot: boolean;
};

export type ManualMeritServiceDeps = {
	resolveTargetMember: (playerInput: string) => Promise<ResolvedManualMeritMember | null>;
	upsertUser: (params: {
		discordUserId: string;
		discordUsername: string;
		discordNickname: string;
		discordAvatarUrl: string;
	}) => Promise<{ id: string }>;
	findLinkedEvent: (eventSessionId: number) => Promise<{
		id: number;
		name: string;
		createdAt: Date;
	} | null>;
	awardManualMerit: (params: {
		recipientDbUserId: string;
		awardedByDbUserId: string;
		meritTypeCode: MeritTypeCode;
		reason?: string | null;
		eventSessionId?: number | null;
	}) => Promise<{
		id: number;
		meritType: {
			code: MeritTypeCode;
			name: string;
			meritAmount: number;
		};
	}>;
	syncRecipientNickname: (params: { discordUserId: string }) => Promise<'ok' | 'nickname-too-long' | 'failed'>;
	computeAwarderNickname: (params: { discordUserId: string }) => Promise<string | null>;
	getRecipientTotalMerits: (params: { userDbUserId: string }) => Promise<number>;
	/** Syncs the recipient's merit badge from the post-commit total. */
	syncRecipientBadge: (params: { discordUserId: string; totalMerits: number }) => Promise<'ok' | 'failed'>;
	sendRecipientDm: (params: { discordUserId: string; content: string }) => Promise<boolean>;
	/** Configured badge roles; the DM's next line names the next badge once both the member's tier and the next tier have a role. */
	badgeRoles: MeritBadgeCopyRoles;
	/** Configured badge emojis; a tier without one shows its name alone. */
	badgeEmojis: MeritBadgeCopyEmojis;
};

export type AwardManualMeritWorkflowResult =
	| { kind: 'forbidden' }
	| { kind: 'invalid_player_selection' }
	| { kind: 'invalid_merit_type' }
	| { kind: 'target_not_found' }
	| { kind: 'awarder_not_found' }
	| { kind: 'linked_event_not_found' }
	| { kind: 'linked_event_too_old' }
	| { kind: 'merit_type_not_manual_awardable' }
	| {
			kind: 'awarded';
			meritRecordId: number;
			targetDiscordUserId: string;
			meritTypeCode: MeritTypeCode;
			meritTypeName: string;
			meritAmount: number;
			linkedEventName: string | null;
			reason: string | null;
			dmSent: boolean;
			recipientNicknameTooLong: boolean;
			recipientBadgeSyncFailed: boolean;
	  };

export type AwardManualMeritWorkflowInput = {
	actor: ActorContext;
	actorMember: ResolvedManualMeritMember | null;
	playerInput: string;
	rawMeritTypeCode: string;
	reason: string | null;
	linkedEventSessionId: number | null;
};

export async function awardManualMeritWorkflow(
	deps: ManualMeritServiceDeps,
	input: AwardManualMeritWorkflowInput
): Promise<AwardManualMeritWorkflowResult> {
	const validationResult = await validateManualMeritRequest({
		resolveTargetMember: deps.resolveTargetMember,
		input
	});
	if ('kind' in validationResult) {
		return validationResult;
	}

	const { targetMember, awarderMember, meritTypeCode } = validationResult;

	const targetDbUser = await deps.upsertUser({
		discordUserId: targetMember.discordUserId,
		discordUsername: targetMember.discordUsername,
		discordNickname: targetMember.discordGlobalName ?? targetMember.discordUsername,
		discordAvatarUrl: targetMember.discordAvatarUrl
	});
	const awarderDbUser = await deps.upsertUser({
		discordUserId: awarderMember.discordUserId,
		discordUsername: awarderMember.discordUsername,
		discordNickname: awarderMember.discordGlobalName ?? awarderMember.discordUsername,
		discordAvatarUrl: awarderMember.discordAvatarUrl
	});

	const linkedEventResult = await resolveLinkedEventForManualMerit({
		findLinkedEvent: deps.findLinkedEvent,
		linkedEventSessionId: input.linkedEventSessionId
	});
	if ('kind' in linkedEventResult) {
		return linkedEventResult;
	}
	const { linkedEvent } = linkedEventResult;

	let award: Awaited<ReturnType<ManualMeritServiceDeps['awardManualMerit']>>;
	try {
		award = await deps.awardManualMerit({
			recipientDbUserId: targetDbUser.id,
			awardedByDbUserId: awarderDbUser.id,
			meritTypeCode,
			reason: input.reason,
			eventSessionId: linkedEvent?.id ?? null
		});
	} catch (error) {
		if (isMeritTypeNotManualAwardableError(error)) {
			return {
				kind: 'merit_type_not_manual_awardable'
			};
		}

		throw error;
	}

	const notifications = await finalizeManualMeritNotifications({
		deps,
		targetMember,
		awarderMember,
		targetDbUserId: targetDbUser.id,
		meritTypeName: award.meritType.name,
		meritAmount: award.meritType.meritAmount,
		linkedEventName: linkedEvent?.name ?? null,
		reason: input.reason
	});

	return {
		kind: 'awarded',
		meritRecordId: award.id,
		targetDiscordUserId: targetMember.discordUserId,
		meritTypeCode: award.meritType.code,
		meritTypeName: award.meritType.name,
		meritAmount: award.meritType.meritAmount,
		linkedEventName: linkedEvent?.name ?? null,
		reason: input.reason,
		dmSent: notifications.dmSent,
		recipientNicknameTooLong: notifications.recipientNicknameTooLong,
		recipientBadgeSyncFailed: notifications.recipientBadgeSyncFailed
	};
}

function isMeritTypeNotManualAwardableError(error: unknown) {
	return error instanceof Error && error.name === 'MeritTypeNotManualAwardableError';
}

async function validateManualMeritRequest({
	resolveTargetMember,
	input
}: {
	resolveTargetMember: (playerInput: string) => Promise<ResolvedManualMeritMember | null>;
	input: AwardManualMeritWorkflowInput;
}): Promise<
	| AwardManualMeritWorkflowResult
	| {
			targetMember: ResolvedManualMeritMember;
			awarderMember: ResolvedManualMeritMember;
			meritTypeCode: MeritTypeCode;
	  }
> {
	if (!input.actor.capabilities.isStaff) {
		return {
			kind: 'forbidden'
		};
	}

	const parsedPlayerInput = PLAYER_DISCORD_USER_ID_SCHEMA.safeParse(input.playerInput);
	if (!parsedPlayerInput.success) {
		return {
			kind: 'invalid_player_selection'
		};
	}

	const parsedMeritTypeCode = MANUAL_MERIT_TYPE_CODE_SCHEMA.safeParse(input.rawMeritTypeCode);
	if (!parsedMeritTypeCode.success) {
		return {
			kind: 'invalid_merit_type'
		};
	}

	const targetMember = await resolveTargetMember(parsedPlayerInput.data);
	if (!targetMember || targetMember.isBot) {
		return {
			kind: 'target_not_found'
		};
	}

	if (!input.actorMember) {
		return {
			kind: 'awarder_not_found'
		};
	}

	return {
		targetMember,
		awarderMember: input.actorMember,
		meritTypeCode: parsedMeritTypeCode.data
	};
}

async function resolveLinkedEventForManualMerit({
	findLinkedEvent,
	linkedEventSessionId
}: {
	findLinkedEvent: (eventSessionId: number) => Promise<{
		id: number;
		name: string;
		createdAt: Date;
	} | null>;
	linkedEventSessionId: number | null;
}): Promise<
	| AwardManualMeritWorkflowResult
	| {
			linkedEvent: {
				id: number;
				name: string;
				createdAt: Date;
			} | null;
	  }
> {
	if (typeof linkedEventSessionId !== 'number') {
		return {
			linkedEvent: null
		};
	}

	const linkedEvent = await findLinkedEvent(linkedEventSessionId);
	if (!linkedEvent) {
		return {
			kind: 'linked_event_not_found'
		};
	}

	const fiveDaysAgo = Date.now() - 5 * 24 * 60 * 60 * 1_000;
	if (linkedEvent.createdAt.getTime() < fiveDaysAgo) {
		return {
			kind: 'linked_event_too_old'
		};
	}

	return {
		linkedEvent
	};
}

async function finalizeManualMeritNotifications({
	deps,
	targetMember,
	awarderMember,
	targetDbUserId,
	meritTypeName,
	meritAmount,
	linkedEventName,
	reason
}: {
	deps: Pick<
		ManualMeritServiceDeps,
		| 'syncRecipientNickname'
		| 'computeAwarderNickname'
		| 'getRecipientTotalMerits'
		| 'syncRecipientBadge'
		| 'sendRecipientDm'
		| 'badgeRoles'
		| 'badgeEmojis'
	>;
	targetMember: ResolvedManualMeritMember;
	awarderMember: ResolvedManualMeritMember;
	targetDbUserId: string;
	meritTypeName: string;
	meritAmount: number;
	linkedEventName: string | null;
	reason: string | null;
}) {
	const syncNicknameResult = await deps.syncRecipientNickname({
		discordUserId: targetMember.discordUserId
	});
	const recipientNicknameTooLong = syncNicknameResult === 'nickname-too-long';

	const awarderNicknameForDm =
		(await deps.computeAwarderNickname({
			discordUserId: awarderMember.discordUserId
		})) ?? awarderMember.discordDisplayName;

	const currentTotalMerits = await deps.getRecipientTotalMerits({
		userDbUserId: targetDbUserId
	});
	const recipientBadgeSyncFailed = await syncRecipientBadgeWithoutThrowing(deps, {
		discordUserId: targetMember.discordUserId,
		totalMerits: currentTotalMerits
	});

	const previousTotalMerits = Math.max(0, currentTotalMerits - meritAmount);

	const dmSent = await deps.sendRecipientDm({
		discordUserId: targetMember.discordUserId,
		content: buildManualMeritDmContent({
			meritTypeName,
			meritAmount,
			currentTotalMerits,
			linkedEventName,
			reason,
			awarderNickname: awarderNicknameForDm,
			previousTotalMerits,
			badgeRoles: deps.badgeRoles,
			badgeEmojis: deps.badgeEmojis
		})
	});

	return {
		dmSent,
		recipientNicknameTooLong,
		recipientBadgeSyncFailed
	};
}

/** The merit is already committed, so a badge failure only adds a warning to the reply. */
async function syncRecipientBadgeWithoutThrowing(
	deps: Pick<ManualMeritServiceDeps, 'syncRecipientBadge'>,
	params: { discordUserId: string; totalMerits: number }
) {
	try {
		return (await deps.syncRecipientBadge(params)) === 'failed';
	} catch {
		return true;
	}
}

/**
 * The one DM a member gets for a manual merit. When the award also earns a new badge (or legacy rank
 * level), the rank-up message replaces the progress lines, so the member is not pinged twice.
 */
function buildManualMeritDmContent({
	meritTypeName,
	meritAmount,
	previousTotalMerits,
	currentTotalMerits,
	linkedEventName,
	reason,
	awarderNickname,
	badgeRoles,
	badgeEmojis
}: {
	meritTypeName: string;
	meritAmount: number;
	previousTotalMerits: number;
	currentTotalMerits: number;
	linkedEventName: string | null;
	reason: string | null;
	awarderNickname: string;
	badgeRoles: MeritBadgeCopyRoles;
	badgeEmojis: MeritBadgeCopyEmojis;
}) {
	const meritChangeLabel = `${formatSignedMeritAmount(meritAmount)} ${Math.abs(meritAmount) === 1 ? 'merit' : 'merits'}`;
	const awardLines = [
		`**${awarderNickname}** gave you **${meritTypeName}**`,
		`Your merits were adjusted by: **${meritChangeLabel}**`,
		`Reason: ${reason ?? 'Not provided'}`,
		linkedEventName !== null ? `Related event: ${linkedEventName}` : null
	];

	const rankUpDm = buildMeritRankUpDm({ previousTotalMerits, currentTotalMerits, badgeRoles, badgeEmojis });
	if (rankUpDm) {
		return [...awardLines, '', rankUpDm.content].filter((line): line is string => line !== null).join('\n');
	}

	const badgeCopy = resolveMeritBadgeCopy({
		totalMerits: currentTotalMerits,
		badgeRoles
	});
	// Names the badge after any change, including a demerit that drops a section.
	const currentBadgeLine = badgeCopy
		? `Current badge: ${badgeCopy.progress.currentTier ? formatMeritBadgeName(badgeCopy.progress.currentTier, badgeEmojis) : '**No badge yet**'}`
		: null;

	return [
		...awardLines,
		buildMeritTotalLine(currentTotalMerits),
		currentBadgeLine,
		buildMeritProgressLine({ currentTotalMerits, badgeCopy, badgeEmojis })
	]
		.filter((line): line is string => line !== null)
		.join('\n');
}

function formatSignedMeritAmount(amount: number) {
	return amount >= 0 ? `+${amount}` : `${amount}`;
}

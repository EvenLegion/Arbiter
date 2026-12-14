import { DivisionKind } from '@prisma/client';
import type { GuildMember } from 'discord.js';

import { ENV_DISCORD } from '../../../../../config/env';
import { memberHasDivision, memberHasDivisionKindRole } from '../../../../discord/guild/divisions';
import type { EventHostEligibility } from '../../../../services/event-lifecycle';

export type EventHostEligibilityDeps = {
	hasDivisionKindRole: (params: { member: GuildMember; requiredRoleKinds: DivisionKind[] }) => Promise<boolean>;
	hasDivision: (params: { member: GuildMember; divisionDiscordRoleId: string }) => Promise<boolean>;
	centurionRoleId: string;
	optioRoleId: string;
};

const DEFAULT_EVENT_HOST_ELIGIBILITY_DEPS: EventHostEligibilityDeps = {
	hasDivisionKindRole: memberHasDivisionKindRole,
	hasDivision: memberHasDivision,
	centurionRoleId: ENV_DISCORD.CENT_ROLE_ID,
	optioRoleId: ENV_DISCORD.OPTIO_ROLE_ID
};

/**
 * Reads which hosting roles a member holds: any staff role, a Lancerius role, Centurion or Optio.
 * A check that throws counts as "does not hold the role", so a lookup failure never makes someone eligible.
 */
export async function resolveEventHostEligibility(
	{ member }: { member: GuildMember },
	deps: EventHostEligibilityDeps = DEFAULT_EVENT_HOST_ELIGIBILITY_DEPS
): Promise<EventHostEligibility> {
	const [isStaff, isLancearius, isCenturion, isOptio] = await Promise.all([
		failClosed(() => deps.hasDivisionKindRole({ member, requiredRoleKinds: [DivisionKind.STAFF] })),
		failClosed(() => deps.hasDivisionKindRole({ member, requiredRoleKinds: [DivisionKind.LANCEARIUS] })),
		failClosed(() => deps.hasDivision({ member, divisionDiscordRoleId: deps.centurionRoleId })),
		failClosed(() => deps.hasDivision({ member, divisionDiscordRoleId: deps.optioRoleId }))
	]);

	return { isStaff, isLancearius, isCenturion, isOptio };
}

async function failClosed(check: () => Promise<boolean>) {
	try {
		return await check();
	} catch {
		return false;
	}
}

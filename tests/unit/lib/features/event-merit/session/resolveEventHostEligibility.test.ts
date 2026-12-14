import { DivisionKind } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { resolveEventHostEligibility } from '../../../../../../src/lib/features/event-merit/session/add-host/resolveEventHostEligibility';

const member = { id: 'member-1' } as never;

function buildDeps({
	staff = false,
	lancearius = false,
	roleIds = [] as string[]
}: { staff?: boolean; lancearius?: boolean; roleIds?: string[] } = {}) {
	return {
		hasDivisionKindRole: vi.fn(async ({ requiredRoleKinds }: { requiredRoleKinds: DivisionKind[] }) => {
			if (requiredRoleKinds.includes(DivisionKind.STAFF)) return staff;
			if (requiredRoleKinds.includes(DivisionKind.LANCEARIUS)) return lancearius;
			return false;
		}),
		hasDivision: vi.fn(async ({ divisionDiscordRoleId }: { divisionDiscordRoleId: string }) => roleIds.includes(divisionDiscordRoleId)),
		centurionRoleId: 'cent-role',
		optioRoleId: 'optio-role'
	};
}

describe('resolveEventHostEligibility', () => {
	it('reports each hosting role separately', async () => {
		await expect(resolveEventHostEligibility({ member }, buildDeps({ staff: true }))).resolves.toEqual({
			isStaff: true,
			isLancearius: false,
			isCenturion: false,
			isOptio: false
		});
		await expect(resolveEventHostEligibility({ member }, buildDeps({ lancearius: true }))).resolves.toEqual({
			isStaff: false,
			isLancearius: true,
			isCenturion: false,
			isOptio: false
		});
		await expect(resolveEventHostEligibility({ member }, buildDeps({ roleIds: ['cent-role'] }))).resolves.toEqual({
			isStaff: false,
			isLancearius: false,
			isCenturion: true,
			isOptio: false
		});
		await expect(resolveEventHostEligibility({ member }, buildDeps({ roleIds: ['optio-role'] }))).resolves.toEqual({
			isStaff: false,
			isLancearius: false,
			isCenturion: false,
			isOptio: true
		});
	});

	it('reports no role for a member with none of them', async () => {
		await expect(resolveEventHostEligibility({ member }, buildDeps())).resolves.toEqual({
			isStaff: false,
			isLancearius: false,
			isCenturion: false,
			isOptio: false
		});
	});

	it('treats a failed role lookup as not holding the role, so a lookup failure never makes someone eligible', async () => {
		const deps = {
			...buildDeps({ roleIds: ['cent-role'] }),
			hasDivisionKindRole: vi.fn().mockRejectedValue(new Error('division cache unavailable'))
		};

		await expect(resolveEventHostEligibility({ member }, deps)).resolves.toEqual({
			isStaff: false,
			isLancearius: false,
			isCenturion: true,
			isOptio: false
		});
	});
});

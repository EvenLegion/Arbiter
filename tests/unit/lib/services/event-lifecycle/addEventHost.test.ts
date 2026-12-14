import { EventSessionState } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import {
	EVENT_HOST_SECURITY_FLAG_THRESHOLD,
	addEventHost,
	isEligibleEventHost,
	type EventHostEligibility
} from '../../../../../src/lib/services/event-lifecycle';

const NOT_ELIGIBLE: EventHostEligibility = { isStaff: false, isLancearius: false, isCenturion: false, isOptio: false };

function buildActor(overrides: { dbUserId?: string | null } = {}) {
	return {
		discordUserId: 'actor-1',
		dbUserId: 'actor-db',
		capabilities: { isStaff: true, isCenturion: false, isOptio: false },
		...overrides
	};
}

function buildTarget(overrides: Partial<{ dbUserId: string | null; eligibility: EventHostEligibility }> = {}) {
	return {
		discordUserId: 'target-1',
		dbUserId: 'target-db' as string | null,
		eligibility: { ...NOT_ELIGIBLE, isStaff: true },
		...overrides
	};
}

function buildEventSession(overrides: Record<string, unknown> = {}) {
	return {
		id: 55,
		name: 'Weekly Op',
		state: EventSessionState.ACTIVE,
		hostUserId: 'host-db',
		threadId: 'thread-1',
		...overrides
	} as never;
}

function buildDeps(overrides: Record<string, unknown> = {}) {
	return {
		findEventSession: vi.fn().mockResolvedValue(buildEventSession()),
		addHost: vi.fn().mockResolvedValue({ kind: 'added', totalHosts: 2 }),
		postEventThreadLog: vi.fn().mockResolvedValue({ logPosted: true, securityFlagPosted: null }),
		...overrides
	};
}

describe('isEligibleEventHost', () => {
	it.each(['isStaff', 'isLancearius', 'isCenturion', 'isOptio'] as const)('accepts a member who holds only %s', (role) => {
		expect(isEligibleEventHost({ ...NOT_ELIGIBLE, [role]: true })).toBe(true);
	});

	it('rejects a member with none of the hosting roles', () => {
		expect(isEligibleEventHost(NOT_ELIGIBLE)).toBe(false);
	});
});

describe('addEventHost', () => {
	it('adds an eligible member, logs it in the event thread, and reports the host count', async () => {
		const deps = buildDeps();

		const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget() });

		expect(deps.addHost).toHaveBeenCalledWith({ eventSessionId: 55, hostDbUserId: 'target-db', addedByDbUserId: 'actor-db' });
		expect(deps.postEventThreadLog).toHaveBeenCalledWith({
			threadId: 'thread-1',
			eventName: 'Weekly Op',
			actorDiscordUserId: 'actor-1',
			hostDiscordUserId: 'target-1',
			totalHosts: 2,
			flagSecurity: false
		});
		expect(result).toEqual({
			kind: 'host_added',
			hostDiscordUserId: 'target-1',
			eventName: 'Weekly Op',
			totalHosts: 2,
			securityFlagged: false,
			logPosted: true,
			securityFlagPosted: null
		});
	});

	it.each([
		['staff', { ...NOT_ELIGIBLE, isStaff: true }],
		['Lancerius', { ...NOT_ELIGIBLE, isLancearius: true }],
		['Centurion', { ...NOT_ELIGIBLE, isCenturion: true }],
		['Optio', { ...NOT_ELIGIBLE, isOptio: true }]
	])('accepts a member who holds the %s role', async (_label, eligibility) => {
		const deps = buildDeps();

		const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget({ eligibility }) });

		expect(result.kind).toBe('host_added');
	});

	it('returns an error, and changes nothing, for a member without a staff, Lancerius, Centurion or Optio role', async () => {
		const deps = buildDeps();

		const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget({ eligibility: NOT_ELIGIBLE }) });

		expect(result).toEqual({ kind: 'target_not_eligible', hostDiscordUserId: 'target-1' });
		expect(deps.addHost).not.toHaveBeenCalled();
		expect(deps.postEventThreadLog).not.toHaveBeenCalled();
	});

	it('does not add the original host a second time', async () => {
		const deps = buildDeps();

		const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget({ dbUserId: 'host-db' }) });

		expect(result).toEqual({ kind: 'already_host', hostDiscordUserId: 'target-1', eventName: 'Weekly Op' });
		expect(deps.addHost).not.toHaveBeenCalled();
	});

	it('reports an existing additional host as already a host without logging again', async () => {
		const deps = buildDeps({ addHost: vi.fn().mockResolvedValue({ kind: 'already_host' }) });

		const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget() });

		expect(result).toEqual({ kind: 'already_host', hostDiscordUserId: 'target-1', eventName: 'Weekly Op' });
		expect(deps.postEventThreadLog).not.toHaveBeenCalled();
	});

	it('rejects a caller without a database user and a target without one', async () => {
		const deps = buildDeps();

		await expect(addEventHost(deps, { actor: buildActor({ dbUserId: null }), eventSessionId: 55, target: buildTarget() })).resolves.toEqual({
			kind: 'actor_not_found'
		});
		await expect(addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget({ dbUserId: null }) })).resolves.toEqual({
			kind: 'target_not_found'
		});
		expect(deps.findEventSession).not.toHaveBeenCalled();
	});

	it('rejects a missing event and an event that is not a draft or active', async () => {
		const missing = buildDeps({ findEventSession: vi.fn().mockResolvedValue(null) });
		await expect(addEventHost(missing, { actor: buildActor(), eventSessionId: 55, target: buildTarget() })).resolves.toEqual({
			kind: 'event_not_found'
		});

		const ended = buildDeps({
			findEventSession: vi.fn().mockResolvedValue(buildEventSession({ state: EventSessionState.ENDED_PENDING_REVIEW }))
		});
		await expect(addEventHost(ended, { actor: buildActor(), eventSessionId: 55, target: buildTarget() })).resolves.toEqual({
			kind: 'invalid_state',
			currentState: EventSessionState.ENDED_PENDING_REVIEW
		});
		expect(ended.addHost).not.toHaveBeenCalled();
	});

	it('maps an event that closed between the check and the insert to the same errors', async () => {
		const closed = buildDeps({
			addHost: vi.fn().mockResolvedValue({ kind: 'invalid_state', currentState: EventSessionState.ENDED_PENDING_REVIEW })
		});
		await expect(addEventHost(closed, { actor: buildActor(), eventSessionId: 55, target: buildTarget() })).resolves.toEqual({
			kind: 'invalid_state',
			currentState: EventSessionState.ENDED_PENDING_REVIEW
		});

		const gone = buildDeps({ addHost: vi.fn().mockResolvedValue({ kind: 'event_not_found' }) });
		await expect(addEventHost(gone, { actor: buildActor(), eventSessionId: 55, target: buildTarget() })).resolves.toEqual({
			kind: 'event_not_found'
		});
	});

	describe('security flag', () => {
		it('flags Security from four total hosts, with no upper limit on hosts', async () => {
			expect(EVENT_HOST_SECURITY_FLAG_THRESHOLD).toBe(4);

			for (const [totalHosts, flagged] of [
				[2, false],
				[3, false],
				[4, true],
				[5, true],
				[12, true]
			] as const) {
				const deps = buildDeps({
					addHost: vi.fn().mockResolvedValue({ kind: 'added', totalHosts }),
					postEventThreadLog: vi.fn().mockResolvedValue({ logPosted: true, securityFlagPosted: flagged ? true : null })
				});

				const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget() });

				expect(deps.postEventThreadLog).toHaveBeenCalledWith(expect.objectContaining({ totalHosts, flagSecurity: flagged }));
				expect(result).toMatchObject({ kind: 'host_added', totalHosts, securityFlagged: flagged });
			}
		});

		it('still adds the host and reports it when the Security ping could not be delivered', async () => {
			const deps = buildDeps({
				addHost: vi.fn().mockResolvedValue({ kind: 'added', totalHosts: 4 }),
				postEventThreadLog: vi.fn().mockResolvedValue({ logPosted: true, securityFlagPosted: false })
			});

			const result = await addEventHost(deps, { actor: buildActor(), eventSessionId: 55, target: buildTarget() });

			expect(result).toMatchObject({ kind: 'host_added', securityFlagged: true, securityFlagPosted: false });
		});
	});
});

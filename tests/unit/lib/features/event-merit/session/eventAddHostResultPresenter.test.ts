import { EventSessionState } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { presentEventAddHostResult } from '../../../../../../src/lib/features/event-merit/session/add-host/eventAddHostResultPresenter';

describe('presentEventAddHostResult', () => {
	it('explains who can be added when the member holds no hosting role', () => {
		expect(presentEventAddHostResult({ kind: 'target_not_eligible', hostDiscordUserId: '42' }).content).toBe(
			'<@42> cannot be added as a host. Hosts must hold a staff, Lancerius, Centurion, or Optio role.'
		);
	});

	it('names an existing host', () => {
		expect(presentEventAddHostResult({ kind: 'already_host', hostDiscordUserId: '42', eventName: 'Weekly Op' }).content).toBe(
			'<@42> is already a host of **Weekly Op**.'
		);
	});

	it('keeps the same wording as add-vc for events that are not open', () => {
		const expected = 'Selected event must be in draft or active state.';

		expect(presentEventAddHostResult({ kind: 'event_not_found' }).content).toBe(expected);
		expect(presentEventAddHostResult({ kind: 'invalid_state', currentState: EventSessionState.CANCELLED }).content).toBe(expected);
	});

	it('explains the user-record failures', () => {
		expect(presentEventAddHostResult({ kind: 'actor_not_found' }).content).toBe('Could not resolve your database user.');
		expect(presentEventAddHostResult({ kind: 'target_not_found' }).content).toBe('Could not find that member in the database.');
	});

	describe('host_added', () => {
		const added = {
			kind: 'host_added',
			hostDiscordUserId: '42',
			eventName: 'Weekly Op',
			totalHosts: 2,
			securityFlagged: false,
			logPosted: true,
			securityFlagPosted: null
		} as const;

		it('confirms the new host and the host count', () => {
			expect(presentEventAddHostResult(added).content).toBe('Added <@42> as a host of **Weekly Op**. This event now has 2 hosts.');
		});

		it('says so when the log message could not be posted', () => {
			expect(presentEventAddHostResult({ ...added, logPosted: false }).content).toContain(
				'I could not post the log message in the event thread.'
			);
		});

		it('says Security was pinged at four or more hosts', () => {
			const content = presentEventAddHostResult({ ...added, totalHosts: 4, securityFlagged: true, securityFlagPosted: true }).content;

			expect(content).toContain('This event now has 4 hosts.');
			expect(content).toContain('Security was pinged in the event thread because the event has 4 or more hosts.');
		});

		it('asks the caller to tell Security when the ping failed', () => {
			const content = presentEventAddHostResult({ ...added, totalHosts: 5, securityFlagged: true, securityFlagPosted: false }).content;

			expect(content).toContain('I could not ping Security in the event thread. Please tell Security that this event has 5 hosts.');
		});
	});
});

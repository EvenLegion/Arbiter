import { EVENT_HOST_SECURITY_FLAG_THRESHOLD, type AddEventHostResult } from '../../../../services/event-lifecycle';

export function presentEventAddHostResult(result: AddEventHostResult): { content: string } {
	switch (result.kind) {
		case 'actor_not_found':
			return { content: 'Could not resolve your database user.' };
		case 'target_not_found':
			return { content: 'Could not find that member in the database.' };
		case 'event_not_found':
		case 'invalid_state':
			return { content: 'Selected event must be in draft or active state.' };
		case 'target_not_eligible':
			return {
				content: `<@${result.hostDiscordUserId}> cannot be added as a host. Hosts must hold a staff, Lancerius, Centurion, or Optio role.`
			};
		case 'already_host':
			return { content: `<@${result.hostDiscordUserId}> is already a host of **${result.eventName}**.` };
		case 'host_added': {
			const parts = [
				`Added <@${result.hostDiscordUserId}> as a host of **${result.eventName}**. This event now has ${result.totalHosts} host${
					result.totalHosts === 1 ? '' : 's'
				}.`
			];
			if (!result.logPosted) {
				parts.push('I could not post the log message in the event thread. Check bot permissions.');
			}
			if (result.securityFlagged) {
				parts.push(
					result.securityFlagPosted
						? `Security was pinged in the event thread because the event has ${EVENT_HOST_SECURITY_FLAG_THRESHOLD} or more hosts.`
						: `I could not ping Security in the event thread. Please tell Security that this event has ${result.totalHosts} hosts.`
				);
			}

			return { content: parts.join(' ') };
		}
	}
}

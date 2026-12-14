---
title: Event And Merit Workflows
sidebar_position: 4
---

# Event And Merit Workflows

The event and merit area is the most stateful part of Arbiter. It combines:

- user-invoked commands
- button-driven state transitions
- scheduled background work
- Redis-backed live tracking
- Postgres-backed review and award state
- Discord presentation that is updated over time rather than posted once and forgotten

If you can follow this area, the rest of the repo becomes much easier.

## Source Of Truth By Phase

This workflow family makes more sense once you stop thinking of "the event system" as one block of state.

| Phase           | Primary source of truth                                        | Why                                                                     |
| --------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Draft creation  | Postgres plus stored message references                        | The event needs durable identity and presentation anchors immediately   |
| Active tracking | Postgres for session truth, Redis for live attendance counters | Live ticks are frequent, but legal session state must survive restarts  |
| Review          | Postgres participant stats and review decisions                | Review must be restart-safe and auditable                               |
| Finalization    | Postgres merits and final session state                        | The outcome needs to survive and feed later workflows such as nicknames |

The important boundary is event end: Arbiter snapshots Redis attendance state into durable Postgres review state before finalization happens.

## The Event Lifecycle At A Glance

An event moves through a clear series of phases:

1. an operator creates a draft event from a voice channel
2. the draft gets a tracking thread and summary presentation
3. staff or centurions start the draft, which activates live attendance tracking
4. operators can add child voice channels to the tracked set
5. a scheduled task records attendance ticks while the event is active
6. ending the event freezes live tracking and initializes review state
7. reviewers inspect attendance, adjust decisions if needed, and finalize with or without merits

That sequence is why the code is split into lifecycle, tracking, review, and presentation concerns instead of one large "event" handler.

## Draft Creation

`/event start` requires `tier_level`, `event_name`, and `expected_event_duration`.
The duration choices are **1 hour**, **1.5 hours**, **2 hours**, **2.5 hours**, and
**3 hours**. Creating the draft does not start attendance tracking; the existing
Start Event button still records the actual start time.

The selected `expectedEventDuration` is stored on the event in whole minutes
(60, 90, 120, 150, or 180), so it survives restarts and remains available during
review. The additive migration must be applied before running the updated bot.
Existing events have no selected duration and keep their previous calculation;
there is no historical backfill or change to awarded merits.

At draft creation time, Arbiter does more than insert a row:

- validates the selected event tier
- resolves the operator's current voice channel
- creates a tracking thread
- persists the draft event session
- stores channel and message references needed for future syncs
- posts the initial tracking summary

Draft creation establishes both durable state and future presentation anchors. That is why the workflow stores message references instead of treating Discord posts as write-only side effects.

## Activation And Mutable Session Work

A draft becomes active through a button-driven transition. That transition:

- validates the current session state
- records the start timestamp
- updates lifecycle presentation
- starts Redis-backed live attendance tracking

Active or draft events can also track more than one voice channel. The add-voice-channel workflow must:

- verify actor permissions
- verify the session is still mutable
- prevent channel collisions across event sessions
- optionally rename the new voice channel
- update the stored tracked-channel set
- synchronize tracking summary presentation
- post timeline or announcement messages where appropriate

### Additional Hosts

`/event add_host` adds another host to a draft or active event. It takes the event and the member to add. The member must hold a staff role, a Lancerius role, or the Centurion or Optio role; anyone else gets an error and nothing is stored. The workflow:

- verifies the session is a draft or active event, and checks that again inside the insert transaction so an event that just ended cannot gain a host
- stores one `EventHost` row per added member; the original host stays on the event row, and adding the original host or the same member twice is reported as already a host
- logs the new host in the event thread without pinging anyone
- counts every host, original plus additional, and from four total hosts also pings the Security role in the event thread

There is no cap on hosts, and the Security ping repeats for each host added after the fourth. If the ping cannot be delivered, the reply tells the caller and an error is logged, so a flag is never lost silently.

### Manual Event Ping

After activation, both stored tracking summaries show **End Event** and **Event
Ping**. Event Ping is deliberately manual: private or not-yet-ready events stay
quiet until a staff member, Centurion, or Optio with the existing
`staff-or-centurion` capability presses it.

One successful use is stored on the Postgres event row, so restarts, Add VC
refreshes, and later presentation synchronization keep both Event Ping buttons
disabled. Redis holds only a short-lived, token-owned per-session operation
lock. Event Ping and End Event use that same lock, preventing an announcement
from crossing an event-end transition.

The announcement goes only to `EVENT_PING_CHANNEL_ID`, mentions only
`EVENT_PING_ROLE_ID`, and links the durable parent voice channel. Explicit
allowed-mention settings suppress notification effects from the event name and
all other user or role mention text. Every authorized attempt is recorded in
the event tracking thread, while the clicker receives private success, retry,
or operator-guidance feedback.

Discord delivery and the Postgres receipt are separate systems. Arbiter uses a
deterministic enforced Discord nonce to reduce immediate duplicates, but there
is still a rare crash or database-failure window after Discord accepts the
announcement and before Postgres records it. In that case Arbiter reports that
delivery succeeded but receipt persistence failed and tells the operator not to
retry without review. The workflow does not claim strict exactly-once delivery.

## Live Attendance Tracking

While an event is active, a scheduled task periodically inspects tracked voice channels and applies attendance ticks.

The tracking loop works roughly like this:

1. load active tracking session IDs from Redis
2. reconcile those IDs against active event sessions in Postgres
3. resolve the configured guild and tracked voice channels
4. gather the current non-bot attendees
5. increment attendance counters in Redis

Two design choices matter:

- Redis is used because live tick updates are transient and frequent
- Postgres still determines which sessions are actually active, so stale Redis state can be cleaned up safely

If you are changing live attendance behavior, think about both the scheduled task and the service that applies the tracking tick.

## Ending An Event And Initializing Review

Ending an event is not the same thing as finalizing its review.

When an active event ends, Arbiter:

- records the end timestamp
- stops live tracking
- snapshots tracked attendance into durable participant stats
- seeds default merit selections at **at least 50% of the shorter of the actual event duration and selected expected duration**; events without a selection retain the configured legacy threshold
- synchronizes the review message

An event expected to last two hours but ending after one hour defaults to merit
at 30 minutes attended. If it runs for three hours, it defaults to merit at 60
minutes attended. Exactly half qualifies; one second below half does not. The
existing whole-second actual-duration calculation and active tracking interval
remain unchanged.

Attendance accumulates across separate visits to the parent and child voice
channels. Each tracking tick counts a member once across those channels, and
only active events receive ticks. Stored attendance remains capped by actual
event duration, rather than the selected expected duration. Review percentages
for new events use the same shorter duration as merit selection and cap at 100%.

That split gives staff a chance to check or uncheck any attendee before
confirming. Default selection never awards merits by itself. Existing saved
review decisions take precedence, including after a review refresh or restart.

## Review And Finalization

The review phase lives on durable data, not live tracking state.

Review presentation is paginated and includes:

- attendee list
- attended time
- attendance percentage
- current merit or no-merit decision
- controls for paging and changing decisions
- controls for finalizing with merits or without merits

Finalization is the point where tracking turns into final business outcomes. Depending on the chosen mode, finalization may:

- award merits to approved participants, and the host merit to every host (the original host and each additional host, once each)
- update event session final state
- synchronize nicknames for awarded users
- synchronize tracking or review presentation
- clean up tracked-channel rows and transient review state
- synchronize each awarded member's merit badge role

The badge sync runs last, after the awards commit and the review messages are posted. It reads each member's total fresh, one member at a time, and logs a summary with the number of members, updates, failures and the time taken. A badge failure is logged; it never changes the award, the final state or the reply. Badge sync does nothing until merit badge role IDs are configured.

If you are changing what "finalization" means, start in the finalization service first. Presentation changes come second.

## Manual Merit Awards And Merit Reads

Not all merits come from event finalization.

Manual merit awards typically:

- resolve the target member
- validate the requested merit type
- optionally link the award to a recent event session
- persist the award
- synchronize the recipient nickname
- synchronize the recipient's merit badge role from the new total
- send rank-up or direct-message notifications when appropriate

Demerits use the same path. If the badge role cannot be updated, the merit still stands and the staff reply gets a warning line.

The merit list flow is the main read-oriented merit workflow. It loads a user's merit summary and paginated entries, then maps that summary into a Discord-friendly view. Staff can inspect other users; non-staff are restricted to their own records.

## Where The Code Usually Lives

Today this area is concentrated in a few predictable places:

| Concern                     | Main feature directories                    | Main service directories                           |
| --------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Event session lifecycle     | `src/lib/features/event-merit/session`      | `src/lib/services/event-lifecycle`                 |
| Live tracking               | `src/lib/features/event-merit/tracking`     | `src/lib/services/event-tracking`                  |
| Review flow                 | `src/lib/features/event-merit/review`       | `src/lib/services/event-review`                    |
| Event presentation and sync | `src/lib/features/event-merit/presentation` | usually driven by the lifecycle or review services |
| Manual merit awards         | `src/lib/features/merit/manual-award`       | `src/lib/services/manual-merit`                    |
| Merit read flow             | `src/lib/features/merit/read`               | `src/lib/services/merit-read`                      |

That path map is meant as a current orientation aid, not a contract that file names will never move.

## Cross-Feature Coupling To Remember

Merit totals are not just reporting data. They decide each member's merit badge role. They no longer change nicknames: the old circled rank number was retired.

That means changes to:

- merit badge thresholds
- merit award amounts
- finalization behavior

can interact across feature boundaries. Check the membership and identity workflow before assuming a merit-only change is isolated.

## Testing Guidance For This Area

Use unit tests for:

- lifecycle branching
- presentation builders
- review decision rules
- merit rank helpers

Use integration tests for:

- event session persistence behavior
- review finalization
- Redis-backed tracking
- manual merit flows that depend on storage behavior

If a change crosses Redis and Postgres boundaries, assume integration coverage is required.

## Search Terms That Work Well

Useful search terms in this area include:

- public command names such as `event` or `merit`
- workflow verbs such as `createEventDraft`, `tickAllActiveEventTrackingSessions`, `initializeEventReview`, `finalizeEventReview`, and `awardManualMerit`
- `buildEventReviewPayload` or `buildEventTrackingSummaryPayload` for presentation issues
- `eventSessionId` when following logs or cross-cutting workflow code

## The Main Takeaway

The event and merit area is not complicated because the repo is over-abstracted. It is complicated because the domain itself is multi-step, long-lived, and stateful.

The repo's split is there to keep that complexity visible and testable.

## Bulk Attendance And Medal Processing

Event-end attendance and default review decisions are persisted atomically using
bulk writes before transient tracking data is cleared. Unknown tracked users
fail closed, leaving the tracking snapshot available for investigation. Existing
review decisions are preserved, and finalized events cannot be rewritten by
initialization. Preserve incident evidence and obtain approval for any targeted
production recovery; do not finalize an incomplete review.

Bulk `/staff medal_give` reads all unique merit recipients after the event is
finalized with merits. It paces role mutations and stops between recipients after
twelve minutes, reporting remaining work. Rerunning skips existing medal roles;
overlapping grants of the same medal are blocked within one bot process.

# Changelog

## v3.8.0 - 2026-11-29

### Features
- Members now see their merit badges as pictures. The message sent when a member reaches a new badge shows the badge they earned and the next one, a staff merit award that earns a badge now sends one message instead of two, and the Badge Progress section of /merit list shows the current badge, a progress bar to the next badge, and how many merits are still needed. by @Zer0Gravity42 in [#145](https://github.com/EvenLegion/Arbiter/pull/145)

## v3.7.0 - 2026-11-16

## v3.6.0 - 2026-11-15

### Features
- Staff can now preview a nickname sync before running it. The new dry run option on /staff sync_nickname lists every nickname a real sync would change, including names someone edited by hand, and every staff member it would skip, without changing anyone's nickname. by @Spacesai1or in [#130](https://github.com/EvenLegion/Arbiter/pull/130)
- Member nicknames no longer end in a circled rank number, because merit standing now shows as a merit badge role. Any old number is removed the next time a member's nickname updates, and names get two more characters of room. by @Spacesai1or in [#133](https://github.com/EvenLegion/Arbiter/pull/133)

## v3.5.1 - 2026-11-14

### Fixes
- Staff can finish large event reviews without attendance saves timing out, and bulk medal grants report unfinished work safely. A temporary staff-only command can restore the IAE event review without awarding merits, while isolated hotfix releases keep unrelated changes out of production. by @Spacesai1or in [#136](https://github.com/EvenLegion/Arbiter/pull/136)

## v3.5.0 - 2026-10-22

### Features
- Arbiter now includes a working member-directory API for approved Even Legion tools. It provides current division memberships, merit totals, and merit ranks for individual members or filtered groups, while read-only access controls and usage limits protect Arbiter from unauthorized or excessive use. by @Spacesai1or in [#109](https://github.com/EvenLegion/Arbiter/pull/109)
- Arbiter now includes a staff website for managing which approved tools can use the member-directory API. Authorized staff can sign in with Discord, register integrations, create or replace access keys, review their status, and revoke access when it is no longer needed. by @Spacesai1or in [#110](https://github.com/EvenLegion/Arbiter/pull/110)
- Integrators can now browse and download a complete reference for Arbiter's supported v1 API, including sign-in and credential requirements, request and response shapes, stable errors, pagination, and rate limits. The published reference stays aligned with supported API behavior as Arbiter adds new capabilities. by @Spacesai1or in [#115](https://github.com/EvenLegion/Arbiter/pull/115)
- Event organizers now choose an expected duration when creating an event, from one to three hours in half-hour steps. Arbiter preselects merit for members who attend at least half of the event's actual duration when less than expected duration, or half of the expected duration when longer than expected. Event runners can still adjust merit selections before submitting. by @Spacesai1or in [#118](https://github.com/EvenLegion/Arbiter/pull/118)

## v3.4.0 - 2026-08-09

### Features
- Added a one-time Event Ping button for staff, Centurions, and Optios. After an event starts, authorized hosts can notify the Event Notifications role, and Arbiter prevents the same event from being pinged more than once. by @Spacesai1or in [#101](https://github.com/EvenLegion/Arbiter/pull/101)
- Began building a new Arbiter API that will provide member division and merit-rank information to future tools. by @Spacesai1or in [#102](https://github.com/EvenLegion/Arbiter/pull/102)

### Fixes
- Updated Arbiter's Discord, database, and background-task components to fix known security issues that could make the bot slow down or crash. by @Spacesai1or in [#96](https://github.com/EvenLegion/Arbiter/pull/96)
- Fixed Arbiter's release tools so automated and documented release commands work consistently. by @Spacesai1or in [#99](https://github.com/EvenLegion/Arbiter/pull/99)
- Arbiter now automatically cleans up old background-task records and gives Redis more memory, reducing the chance that event attendance tracking is interrupted during busy periods. by @Spacesai1or in [#100](https://github.com/EvenLegion/Arbiter/pull/100)

### Maintenance
- Improved the instructions and safety checks used by automated coding assistants, helping future Arbiter updates stay focused, documented, and safer to review. by @Spacesai1or in [#95](https://github.com/EvenLegion/Arbiter/pull/95)
- Improved automated code reviews so they focus on meaningful problems and stop after a reasonable number of review rounds, reducing delays from low-value feedback. by @Spacesai1or in [#97](https://github.com/EvenLegion/Arbiter/pull/97)
- Improved the checks run before Arbiter updates are merged, making it more likely that broken or incomplete changes are caught before release. by @Spacesai1or in [#98](https://github.com/EvenLegion/Arbiter/pull/98)
- Added release checks that catch missing, duplicate, or outdated changelog entries before an Arbiter update is approved, making release notes more reliable. by @Spacesai1or in [#99](https://github.com/EvenLegion/Arbiter/pull/99)

## v3.3.0 - 2026-04-30

### Features
- Added new staff command for listing number of org members per merit rank level, broken down by discord roles by @Spacesai1or in [#79](https://github.com/EvenLegion/Arbiter/pull/79)
- Add /staff medal_give to award Medal: roles for recent events, letting staff give a medal to all merit-approved attendees after an event is submitted with merits or to a specific attendee/user, with automatic recipient DMs and safeguards against awarding all attendees when merits were not granted by @Spacesai1or in [#81](https://github.com/EvenLegion/Arbiter/pull/81)
- Add /staff org_accept to give new org members the INT role, and sync their Star Citizen and Discord nicknames by @Spacesai1or in [#82](https://github.com/EvenLegion/Arbiter/pull/82)
- Add /staff update_nickname cmd to update a user's DB stored nickname and sync it in Discord by @Spacesai1or in [#82](https://github.com/EvenLegion/Arbiter/pull/82)
- Add /staff user_migrate and /staff user_purge to move a member’s Arbiter history to a replacement Discord account, copy their roles, merge overlapping records safely, resync the new nickname, and delete the old account record once all references have been cleared by @Spacesai1or in [#83](https://github.com/EvenLegion/Arbiter/pull/83)

### Fixes
- /event start tier selection so typed numbers map to the intended tier by @Spacesai1or in [#80](https://github.com/EvenLegion/Arbiter/pull/80)

## v3.2.0 - 2026-03-23

### Fixes
- Award the host of events the Centurion Host Merit by @Spacesai1or in [#63](https://github.com/EvenLegion/Arbiter/pull/63)
- Add support for the Optio (Centurion in Testing) role by @Spacesai1or in [#63](https://github.com/EvenLegion/Arbiter/pull/63)
- Backfill Centurion Host Merits for all hosted events, pre and post Arbiter 2.0 by @Spacesai1or in [#63](https://github.com/EvenLegion/Arbiter/pull/63)

## v3.1.0 - 2026-03-20

### Features
- Post event feedback form after event has ended to tracked event voice channels by @Spacesai1or in [#58](https://github.com/EvenLegion/Arbiter/pull/58)

### Refactors
- Event merit review menu now displays a single button per user, increasing the number of users displayed per page from 4 to 10 by @Spacesai1or in [#59](https://github.com/EvenLegion/Arbiter/pull/59)

### Maintenance
- Remove role select section in server Welcome message by @Spacesai1or in [#60](https://github.com/EvenLegion/Arbiter/pull/60)

## v3.0.0 - 2026-03-20

### Refactors

- Complete overhaul of the codebase, optimizing for future contributors by @Spacesai1or in [#53](https://github.com/EvenLegion/Arbiter/pull/53)
- Replace paid-for logging service with opensource self hosted option, allowing for more detailed logging without usage limits by @Spacesai1or in [#53](https://github.com/EvenLegion/Arbiter/pull/53)

### Maintenance

- Init contributor's doc site explaining how the codebase works, how to get started, and how to release new versions of Arbiter by @Spacesai1or in [#53](https://github.com/EvenLegion/Arbiter/pull/53)

## v2.3.2 - 2026-03-15

### Fixes

- release notes so they include commit summary by @Spacesai1or in [#50](https://github.com/EvenLegion/Arbiter/pull/50)

## v2.3.1 - 2026-03-15

### Fixes

- Add helper for staff nickname prefix hierarchy by @Spacesai1or in [#47](https://github.com/EvenLegion/Arbiter/pull/47)

## v2.3.0 - 2026-03-15

### Features

- Enhance staff roles and divisions with membership commands by @Spacesai1or in [#44](https://github.com/EvenLegion/Arbiter/pull/44)

## v2.2.0 - 2026-03-13

### Features

- feat: Github release now post to a discord channel by @Spacesai1or in [#39](https://github.com/EvenLegion/Arbiter/pull/39)

## v2.1.0 - 2026-03-13

### Features

- Init release workflow with automated patch notes by @Spacesai1or in [#23](https://github.com/EvenLegion/Arbiter/pull/23)

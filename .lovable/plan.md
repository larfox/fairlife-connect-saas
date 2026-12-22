# Queue Management event and location selection

## Goal

Let staff choose among open events at multiple locations without leaving Queue Management. One event remains active at a time, every registration belongs to that event, and the active event is prominently identified at the top of the screen.

## Current behavior

- The Dashboard loads open events with their locations and opens Queue Management for one selected event.
- Queue Management passes that event to Registration, Capture Digitally, patient searches, service queues, and queue totals.
- The active event name currently appears in the top bar and sidebar, but there is no event/location selector inside Queue Management.

## Changes

### Event and location selector

- Add a selector at the top of Queue Management containing all open events, including events at different locations.
- Label each choice with the event name, location, and event date so same-named events and locations remain distinguishable.
- Keep the Dashboard's existing Queue buttons as another way to choose the initial event.
- When Queue System is opened without an active event, show the selector instead of sending staff back to the Dashboard.
- Changing the selector immediately switches the active event and refreshes its services, patient search scope, service queues, and totals.
- Keep the selected event available while moving among Registration, Capture Digitally, and service screens.

### Active-event banner

- Place a prominent banner above the queue content with the active event name, location, and formatted event date.
- Show the same active event in the compact top bar and left navigation where space permits.
- Use the existing dark/light purple contrast and compact spacing, with a phone layout that wraps without hiding the event identity.

### Registration safety

- Manual registration and Capture Digitally must both use the active event's ID for the patient visit, queue number, service-queue entries, audit details, and private card attachment.
- Display the active event beside the registration action so staff can confirm it before saving.
- Do not register one patient into several selected locations; only the one active event receives the registration.
- When switching events, clear event-specific patient search results, queue data, service selections, and unfinished registration/card-capture details so information cannot accidentally carry into another event.
- Preserve existing duplicate-patient handling, blank-field protection, offline write replay, and private card-image behavior.

## Technical details

- Keep the open-events list and active event in the signed-in Dashboard shell, and pass the events plus an event-change handler to Queue Management.
- Reuse the existing event/location query; no database table, policy, or migration is needed.
- Use a keyed queue workspace or an explicit event-change reset so event-scoped hooks and child screens reload rather than retaining the previous event's state.
- Keep all existing patient writes scoped to `patient_visits.event_id`; the patient's `patients.event_id` value remains unchanged for existing patients.
- Maintain offline behavior through the existing cached open-event data and queued writes.

## Verification

- Add tests proving that changing the selected event updates the visible event identity and the event passed to Registration, Capture Digitally, and service queues.
- Add registration tests proving new and existing patients receive visits and queue entries for the active event, including after switching events.
- Check that an unfinished form or card draft is cleared on an event switch and that no write uses the previous event ID.
- Exercise opening Queue System directly, switching among multiple locations, manual registration, digital capture, and service-queue refresh on desktop and phone sizes.
- Run the app test suite and confirm the latest build check passes.

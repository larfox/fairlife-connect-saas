# Left Navigation and Compact Screens

## Layout
- Replace the signed-in dashboard’s row of navigation buttons and the horizontal section tabs with one vertical navigation panel on the left.
- Show the main sections: Dashboard, Queue System, Patient Management, Events, Reports, Help, and Foundation Setup where the signed-in user has permission.
- Expand the active section to show its existing subsections vertically:
  - Queue: Registration, each available service, and Service Queues after an event is selected.
  - Patients: Patient Registry and Patient History.
  - Reports: Location, Service, Parish, Demographics, Location Summary, Registration, Import/Export, Analytics, and Audit Trail.
  - Foundation Setup: Locations, Services, Doctors, Nurses, Registration, Admin, and Security.
- Highlight the current section and subsection. Keep the existing permission rules and event-selection workflow.
- Let desktop users collapse the navigation to give more room to patient lists, queues, and reports. On phones and tablets, open the same vertical navigation from a menu button and close it after a selection.
- Keep a slim top bar for the navigation toggle, current page or event, and sign-out. Leave the public welcome page unchanged.
- Remove redundant Back to Dashboard buttons where the new navigation provides the same action.

## Compact presentation
- Use the full width remaining beside the navigation instead of a narrow centered content column.
- Reduce page margins, heading sizes, gaps between sections, and card padding on signed-in screens.
- Make dashboard statistics, report filters, management panels, and forms denser while preserving clear labels and readable text.
- Reduce table header and row spacing so more patients, events, queue entries, and report rows fit on screen; retain horizontal scrolling for wide tables on small screens.
- Keep comfortable tap targets on phones and do not hide information or actions to achieve the tighter layout.
- Keep patient-record tabs and clinical workflows in their current context; only their spacing may inherit the compact treatment.

## Technical details
- Add a shared authenticated app shell and navigation component using the existing sidebar and mobile drawer primitives.
- Refactor `Dashboard.tsx` so the shell remains visible while Dashboard, Queue, Patients, Events, Reports, Help, and Foundation content changes.
- Lift the active subsection state into the shell and pass controlled tab state into Queue, Patient Management, Reports, and Foundation Management; supply queue service submenu items from the selected event’s existing service data.
- Apply compact spacing through the authenticated shell, the main management screens, and shared card/table presentation without changing data queries, record logic, printing, exports, offline behavior, or authentication.

## Verification
- Check every main menu and submenu selection, active highlighting, permission-based visibility, event-to-queue navigation, and collapse/reopen behavior.
- Check dashboard, patient lists, queue, reports, and setup screens at desktop, tablet, and phone widths for overflow and readable, reachable controls.
- Confirm report generation, print/export controls, patient editing, and queue updates still render and run as before.
- Run the project checks and relevant existing tests, then review the running app’s navigation and density in a browser.

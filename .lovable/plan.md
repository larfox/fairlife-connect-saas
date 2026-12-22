# Document signing

## User experience

- Add a **Document Signing** option to the signed-in left menu, available to active staff alongside the existing workspace sections.
- Provide one compact form containing:
  - **Person’s name:** search patients and active staff, select a matching person, or choose an explicit option to use the typed name when it is not listed.
  - **Document name:** choose from names used on previous signing records or enter a new name.
  - **Date signed:** default to today, with the option to change the date.
  - **Signature space:** a clearly bordered drawing area that works with mouse, touch, and stylus input.
- Add **Retry** to clear only the current signature so the person can sign again.
- Add **Accept Signature** to validate and save the complete record. Keep it unavailable until a signature has actually been drawn, and require the person, document name, and date.
- After acceptance, show a success message, clear the form for the next receipt, and add the saved item to a compact recent-signatures list showing the person, document, date, and signature preview.
- Preserve the purple contrast, compact spacing, keyboard focus indicators, and mobile drawer behavior already used by the workspace. Stack the form and recent records on phones.

## Data and access

- Create a `document_signatures` table containing:
  - `signer_name` and `document_name`
  - `signed_for_date`
  - `signature_data` for the accepted signature image
  - Optional `patient_id` or `staff_id` references when an existing person was selected; both remain empty for a typed name
  - `recorded_by` for the signed-in user who accepted the record
  - Standard creation and update timestamps
- Store the signature as a PNG data value in the protected table rather than a public file URL, so signatures are not publicly accessible and can use the existing offline write queue.
- Allow active staff to view and create signing records. Restrict creation to the signed-in user recorded on the row.
- Do not provide editing or deletion of accepted signatures in this feature; Retry affects only the unsigned draft.
- Record a `document_signature_accepted` audit entry with the person, document, and signing date. Do not copy the signature image into audit metadata.
- Reuse previously saved document names for the document picker; no separate document-management screen is needed.

## Implementation steps

1. Add the table, grants, row-level security policies, and timestamp trigger through a database migration.
2. Build `DocumentSigning` with the person picker, saved-or-new document picker, date field, signature canvas, Retry and Accept actions, validation, saving, and recent-records list.
3. Add the new view and menu item to `AppSidebar` and `Dashboard`, without changing existing patient, queue, event, or report screens.
4. Connect acceptance to the existing audit helper. Leave the new table available to the existing offline outbox so accepted records sync when connectivity returns; make clear when a record is awaiting sync through the existing offline banner.
5. Add focused tests for required fields, empty-signature rejection, Retry clearing the draft, Accept saving and resetting the form, typed names and document names, and the new navigation item. Add an offline queue/replay case for signing records.
6. Run the project tests and database checks, then check desktop and phone layout wherever the project’s sign-in restrictions allow. Record any signed-in visual verification that remains blocked.

## Technical notes

- Implement the signature area with the browser canvas API and pointer events; no new signature library is required.
- Scale the canvas for device pixel density while keeping exported signature images reasonably sized.
- Keep drawing state separate from saved records so Retry cannot alter an already accepted signature.
- Use the existing shadcn-style inputs, buttons, cards, popover/command primitives, and semantic color tokens.
- The existing offline layer handles Supabase REST inserts for tables not listed as online-only; `document_signatures` will remain eligible for that ordered replay flow.

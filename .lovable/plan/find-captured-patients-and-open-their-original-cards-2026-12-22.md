# Find captured patients and open their original cards

## Confirmed current state

- The digitally captured patient exists: John Brown, patient number P001327, queue #1 for Test Location.
- The original JPEG is present in the private `patient-cards` storage bucket and is linked to the visit through `patient_visits.card_image_path`.
- Searching the complete name “John Brown” currently returns no match because the searches compare the whole typed phrase separately against `first_name` and `last_name`. Matching the combined full name returns the patient.
- The registration autocomplete also hides its dropdown when there are no results, so its “No patients found” message cannot appear.
- Capture Digitally currently finishes with only a queue number and navigation buttons; it does not provide a direct link to the new patient or image.

## Changes

### Make patient name search work naturally

- Update Queue System → Registration’s Search & Recall Patient autocomplete to match:
  - A complete name such as “John Brown”.
  - First name or last name alone.
  - Patient number, phone, or email as it does today.
- Show matching patients in the existing suggestion dropdown and retain selection of the patient record.
- Show a clear “No patients found” result when a completed search has no matches.
- Apply the same full-name matching to Patient Management → Patient Registry and Patient History so those searches do not retain the same defect.
- Keep existing staff permissions and event-scoped registration behavior unchanged.

### Make a saved capture immediately accessible

- Return the saved patient’s identity and private card path in the capture result.
- On the Capture Digitally confirmation screen, display the patient’s name, patient number, queue number, and active event.
- Add **View patient record** to open the saved patient in the existing patient-details dialog.
- When the image upload succeeded, add **View original card** using the existing private, short-lived signed-link viewer.
- Keep **Back to Registration** and **Capture another patient** unchanged.

### Original image storage and access

- Continue storing originals only in the private `patient-cards` bucket, organized by event and visit, with the path recorded on the patient visit.
- Continue requiring active staff authorization and a short-lived signed URL; do not make images public or place them in audit metadata.
- No database or storage migration is needed.

## Technical notes

- Add a small shared patient-search helper for normalized full-name and field matching, using it in the autocomplete and client-filtered registry/history views.
- Extend `CaptureSaveResult` with the saved patient details and card path rather than reconstructing them from the registration form after it resets.
- Reuse `PatientDetailsModalWithPermissions` and `OriginalCardDialog` rather than creating another record viewer or image store.

## Verification

- Add tests proving that “John Brown” finds a patient whose first and last names are stored separately, while partial names and patient numbers still work.
- Add a test that an empty search result visibly reports “No patients found”.
- Extend Capture Digitally tests to verify the saved identity, patient-record action, and original-card action.
- Run all app tests and the build check.
- In the running app with simulated staff data, verify full-name search, patient selection, saved-capture record viewing, and private card viewing at desktop and phone sizes without changing live patient records.

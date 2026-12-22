# Capture Digitally

## What staff will be able to do

Add **Capture Digitally** beneath **Queue System → Registration** for the selected event. Staff can take a photo with a phone/tablet camera or upload a scanned image of the patient information card.

The screen will:
1. Show the selected image with **Retake/Replace** and **Read Card** controls.
2. Read the card into a structured draft without saving anything.
3. Ask whether this is a **New patient** or an **Existing patient**.
4. Present an editable review containing the image, patient details, screening measurements, conditions/medications, and services.
5. Save only after staff select **Review & Save**.

Reading a card and uploading its image require an internet connection. A failed read or upload will preserve the draft and show a retry message; it will not report that the patient was saved.

## New and existing patients

- **New patient:** prefill Registration from the card and run duplicate checks before creating the patient, current-event visit, screening record, and service queue entries.
- **Existing patient:** suggest matches using the extracted name, date of birth, phone, and patient number where available, but require staff to select the correct person.
- Load the selected patient's current details for comparison. Nonblank reviewed card values update the record; an unreadable or blank card field must not erase an existing value.
- If that patient already has a visit for the selected event, update that visit's screening/services rather than creating another visit.
- Merge selected services without duplicating queue entries. Unchecked or unreadable boxes do not remove services already assigned.

## Sample-card mapping

The supplied sample supports these fields:

- Name, sex, date of birth, contact number, email, address/town/parish, next-of-kin name and phone, and current medications.
- Checked HIV, TB, sickle cell, hypertension, and diabetes entries become text in the patient's medical-conditions field; unchecked boxes are not diagnoses.
- Height, weight, blood pressure, pulse, blood sugar, cholesterol, BMI, and urine become the visit's basic-screening values.
- Convert feet/inches to centimetres and pounds to kilograms using the existing screening conventions. Split blood pressure into systolic and diastolic values. Recalculate BMI from the reviewed height and weight instead of trusting an inconsistent handwritten BMI.
- Match parish and town names case-insensitively to existing lists. Leave uncertain or unmatched location values for staff correction rather than automatically creating a new town.
- Age is not stored separately because Registration derives it from date of birth.

Map checked priority services to the existing active service list:

| Card label | App service |
| --- | --- |
| Vitals Check | Know Your Numbers |
| Doctors Visit / General Medical Review | General Consultation, without duplication |
| Dental | Dental |
| Optical | Optical |
| Back to School | Back to School |
| HIV | HIV Screening |
| PAP Smear/Prostate | Staff must confirm Paps Smears or Prostate Screening |

**Know Your Numbers remains required.** A card label with no matching active service, including Emergency, remains visible as an unmatched item for manual handling; no new service is invented.

Uncertain handwriting, unclear checkboxes, invalid dates, and implausible measurements will be flagged and left editable. The AI result is a draft, not a clinical decision.

## Original card picture

- Keep the original picture privately against the patient's selected-event visit.
- Store it in a new private Supabase Storage bucket, never as a public image.
- Allow active staff to view it through a **View original card** action using a short-lived signed URL.
- Save a storage-path reference on the visit; do not put the image itself in patient table fields or audit entries.
- Restrict image reads/uploads with active-staff policies, and validate file type and size before processing.

## Saving and audit

Reuse and extend the current Registration save path rather than creating a second, divergent patient workflow. The final save will coordinate the patient, visit, screening, service selections, and private card reference while preventing duplicate visits/services on retry.

Show a clear success message with the patient's queue number and a link back to Registration. Record a `patient_card_captured` audit entry identifying the staff login, patient/visit, event, and whether it was a new or existing patient; exclude the card image and unnecessary clinical details.

## Technical work

- Add the capture screen and menu/tab wiring in `CaptureDigitally.tsx`, `QueueManagement.tsx`, `AppSidebar.tsx`, and `Dashboard.tsx`.
- Extend `usePatientRegistration.ts` with an import/review path and screening payload support, reusing its existing new/update registration behavior where safe.
- Add a small shared card-mapping module for normalization, unit conversion, service matching, and merge rules.
- Add an authenticated `capture-patient-card` edge function that validates active staff and image input, then uses `@lovable.dev/ai-gateway` with the workspace-default vision-capable Responses model and strict structured output. Install/update the SDK, discover available models, and generate its Deno declarations before implementation; configure `LOVABLE_API_KEY` if it is not already present.
- Keep AI calls and image processing on the server. The browser invokes the function through the Supabase client and receives only the structured draft.
- Add the private bucket, active-staff storage policies, and the visit image-path reference through the migration tools. No public bucket or anonymous access.

## Checks

- Unit tests for field mapping, blank-field preservation, unit conversion, checked-condition handling, service mapping, ambiguous PAP/prostate selection, and duplicate prevention.
- Component tests for photo selection, new/existing choice, required review corrections, retry after a failed read, and successful save/reset.
- Edge-function checks for unauthenticated or invalid requests and malformed AI output.
- Run the full test suite and typecheck; verify desktop and phone layouts, camera/upload controls, review editing, private image access, and the resulting Registration/screening/service records with a staff account. If signed-in automation remains unavailable, use simulated-data tests and call out the remaining staff walkthrough.

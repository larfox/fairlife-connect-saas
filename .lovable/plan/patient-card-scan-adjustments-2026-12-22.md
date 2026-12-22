# Patient card scan adjustments

## Requested outcome

Capture Digitally will distinguish the card's registration date from date of birth, read crossed-out gender options as excluded, and choose the appropriate requested PAP smear/prostate service using the reviewed gender.

## Changes

1. Update the card reader's instructions:
   - Read the registration date from the top-right corner.
   - Read date of birth only from beside D.O.B.; never substitute the registration date.
   - Read Male/Female below the registration date. The crossed-out option is excluded; the remaining option is the patient's gender.
   - Flag unreadable dates or both/neither gender options being crossed out for staff review rather than guessing.
   - Recognize the crossed-out choice within the PAP smear/prostate entry, while requiring the service checkbox to be selected before treating it as a request. Crossed-out text alone must not request a service.

2. Add a separate, editable Registration date field to the capture review:
   - Populate it from the card's top-right date.
   - Keep D.O.B. in the existing patient details field.
   - For a blank or unreadable card date, show a review warning and retain the existing visit date, or use today's date for a new visit, until staff correct it.
   - Save the reviewed registration date with the selected event's visit, without changing the event date, audit timestamps, or patient creation timestamp.

3. Revise PAP smear/prostate selection:
   - When requested, choose Prostate Screening for a male patient and Paps Smears for a female patient.
   - Use the reviewed gender, including staff corrections, before saving.
   - If gender is unknown, marks conflict, or the appropriate service is unavailable, require staff to resolve the choice instead of selecting both or guessing.
   - Preserve unrelated service selections and avoid duplicates or removal of existing visit services.

4. Keep the existing review-before-save flow and private original-card access unchanged.

## Technical details

- Extend the extraction contracts in the card-reading function and the app with a separate registration date and any explicit PAP/prostate mark information needed to identify conflicting choices.
- Update `capture-patient-card` instructions and structured response validation. Consult the AI Gateway SDK guide before modifying model calls; keep the authenticated staff-only handler.
- Update the capture review, service-mapping helper, and save input together.
- The generated visit types and migration define `patient_visits.visit_date` as the visit date; use this field for the reviewed registration date after verifying the live column definition during implementation. No schema change is planned.
- Save dates as validated YYYY-MM-DD calendar dates without timezone conversion. Ambiguous day/month order must be reviewed, not silently interpreted.
- Update both new-visit insertion and existing-visit reuse to save a confirmed registration date. Do not modify past records automatically.

## Verification

- Add regression tests distinguishing registration date from D.O.B., including missing and invalid dates.
- Test that crossed-out Male produces Female and crossed-out Female produces Male; ambiguous marks remain flagged.
- Test requested male → Prostate and requested female → PAP smear, plus unchecked, unknown-gender, conflicting-mark, and corrected-gender cases.
- Test that new and existing visits save the reviewed date under the selected event and preserve audit timestamps and unrelated services.
- Run the app tests and card-reader tests, check the latest build result, and exercise review/correction/save on desktop and phone using simulated records.
- If the previously supplied sample image remains available, run the revised reader against it without saving live patient data. Clearly distinguish that result from simulated browser checks.
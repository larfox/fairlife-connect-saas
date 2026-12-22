# Make existing-patient selection scrollable

## Goal
In Queue System → Registration → Capture Digitally, staff must be able to search for John Brown, see the returned patient details, and select the correct record without the list becoming trapped below the screen.

## What the code shows
- Capture Digitally uses the shared Search & Recall Patient control when Existing patient is selected.
- Search results are positioned below the search field as an absolute overlay with a fixed maximum height. They do not add space to the page layout.
- Each result has a clickable row plus Details, Edit, and sometimes Add actions. The row uses a wide horizontal arrangement.
- Keyboard arrows change the highlighted result, but there is no code to scroll that result into view.

These are layout risks; they do not establish how many John Brown records the live search returned. The first step is to reproduce the reported selection problem before confirming its cause.

## Changes
1. Reproduce the existing-patient flow with a card image and the John Brown search at a short desktop viewport and on a phone. Check the returned results and identify whether the page or results list is preventing scrolling.
2. Place results in a bounded, vertically scrollable area within the page layout so they create usable space rather than extending below the card as an overlay. Keep the search field and results reachable by normal page scrolling and touch gestures.
3. Make result details and action buttons wrap on narrow screens. Add an explicit Select patient action, retaining the existing Details, Edit, and Add actions and patient identifiers so same-name patients can be distinguished.
4. Keep keyboard selection usable: move the highlighted result into view, allow Enter to select it, and preserve Escape dismissal. Preserve full-name search and the visible no-results message.
5. Apply the fix to the shared search control so ordinary Registration benefits too. Leave card reading, saved patient data, selected-event handling, and update rules unchanged.

## Verification
- Add focused checks for selection by the explicit action and keyboard, including several matching patients.
- Verify scrolling down and back up through multiple results and selecting John Brown in the running Capture Digitally screen at desktop, short desktop, and phone sizes.
- Verify ordinary Registration still searches and selects patients correctly.
- Use simulated patients for save-related checks; do not modify real patient records.
- Run the relevant existing tests and check the latest build results.

## Technical details
The primary change is in `src/components/queue/AutocompletePatientSearch.tsx`, with focused tests in its existing test file and Capture Digitally tests as needed. Use an in-flow scroll container and stable result references for keyboard visibility. No database, access-policy, or card-reader changes are planned.

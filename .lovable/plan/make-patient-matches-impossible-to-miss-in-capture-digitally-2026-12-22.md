# Make patient matches impossible to miss in Capture Digitally

## What I found
I repeated your steps on a screen the same size as yours (961 x 719), with the card picture loaded and three John Browns, as in your records (P000015, P000024 and P001327).

- After typing "John Brown", the list of matches opens completely below the bottom of the screen. The card picture and the new/existing question fill the screen, so the matches are only reachable by scrolling the whole page down.
- My previous check moved the page for me before looking at the list, so it passed without catching this. That was a gap in my check.
- The list also disappears when anything outside it is pressed, including the page's own scroll bar. Dragging the scroll bar to reach the matches therefore closes them.
- In my test browser the page itself did scroll with the mouse wheel, so I could not reproduce a completely frozen page. The change below does not depend on page scrolling at all.

## What will change
1. Capture Digitally: patient matches open in a "Choose patient" window
   - As soon as matches are found, a window opens in the middle of the screen, on top of the page.
   - It shows how many patients were found, for example "3 patients found for John Brown".
   - Each patient is one row with name, patient number, date of birth, phone and number of visits, and a large "Select patient" button.
   - The window never grows taller than the screen. Its list scrolls inside the window with wheel, touch, scroll bar or arrow keys, on desktop, tablet and phone.
   - Selecting a patient closes the window and shows "Updating John Brown (P00....)" as today.
   - Closing the window without choosing keeps the typed name and offers a "Show matches" button to open it again.
   - "No patients found" stays visible next to the search box.

2. Search box brought into view
   - When "Existing patient" is chosen, the page moves so the search box sits at the top of the screen, below the top bar, instead of under the card picture.

3. Matches no longer vanish
   - In Registration, where the list stays on the page, pressing the page scroll bar or empty space no longer closes the matches. They close only after a patient is selected, the search is cleared, or Escape is pressed.

4. Checks
   - Automated tests: three same-name patients are all listed, the correct one can be selected by patient number, and pressing outside does not hide the list.
   - A real browser check at your screen size, a large desktop and a phone, this time without moving the page by script: the test passes only if all three John Browns can be reached and the last one selected using the mouse wheel and touch alone.

## Not changing
- How patients are searched, what is read from the card, and what is saved.
- No changes to stored data or access rules.

## Technical details
- `src/components/queue/AutocompletePatientSearch.tsx`: add a `resultsPresentation` prop (`"inline"` default, `"dialog"`). Dialog mode renders results in the existing `Dialog` (`max-h-[85dvh]`, flex column, `overflow-y-auto` list, `DialogTitle` and `DialogDescription`); result rows extracted into one shared row renderer. Replace the document `mousedown` outside-close with Escape, selection and cleared-search closing. Keep highlighted-row `scrollIntoView` inside the list.
- `src/components/queue/CaptureDigitally.tsx`: pass `resultsPresentation="dialog"`; on switching to "existing", `scrollIntoView({ block: "start" })` on the search wrapper with `scroll-mt-16` for the sticky top bar.
- Tests in `AutocompletePatientSearch.test.tsx` and `CaptureDigitally.test.tsx`; Playwright script under `/tmp/browser` using wheel and touch input only, asserting `to_be_in_viewport` with no `scroll_into_view_if_needed`.

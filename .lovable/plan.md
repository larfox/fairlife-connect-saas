# Camera or scan choice for Capture Digitally

## Requested change
Give staff two separate choices before selecting a patient card: **Use camera** and **Import scan**. Do not default to importing a file.

## Current screen
Capture Digitally currently has one combined **Take photo / choose image** control attached to a file input with a camera hint. The browser determines whether that opens a camera or a file picker, so it is not an explicit choice.

## Plan
1. Replace the combined control with two clearly labelled buttons, visible on desktop and phones.
2. **Use camera** opens a live camera preview, requests camera permission, and lets staff take a picture, retake it, or accept it. Prefer the rear camera where available. Stop the camera when the preview closes or the user leaves the screen.
3. **Import scan** opens a file picker without a camera hint, accepting the existing JPEG, PNG, and WebP formats and 10 MB limit. This imports a picture already saved by a scanner; it does not directly control scanner hardware.
4. If camera access is denied or unavailable, show a clear explanation and keep **Import scan** available. Do not silently switch to importing.
5. After accepting a camera picture or importing a scan, continue through the existing card preview, Read Card, patient selection, review, and save flow. Keep both source choices available for replacing the image. Do not change patient matching, extraction rules, or private image storage.

## Technical details
- Use browser camera access for the live preview rather than relying on the file input's `capture` hint.
- Feed the accepted picture into the existing image-selection handler so validation and review remain shared.
- Keep permission and camera errors separate from card-reading errors.
- No changes to stored records, tables, or the card reader are required.

## Verification
- Add automated checks covering both source choices, permission failure, accepting a picture, and camera cleanup.
- Check the two choices, importing, and the camera preview with a simulated camera on desktop and phone-sized screens, including the user's 961×719 screen size.
- Run the existing checks and confirm there are no new build errors. Physical camera behaviour still needs a check on the user's device.

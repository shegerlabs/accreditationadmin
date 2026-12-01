# Checking documents against participant details

**Date:** 2026-12-01

## Problem

On the validator's request page, opening the photo, ID/passport or invitation
letter covered the participant's details. Validators could not move the dialog
out of the way, so they compared the document with the details from memory.

## Decision

Keep the dialog, and bring the details into it. `DocumentCheckDialog`
(`app/components/document-check-dialog.tsx`) shows the document on the left and
the fields to check on the right.

- One dialog for all of a participant's documents, with buttons in the header to
  switch between them.
- The fields the open document is evidence for come first and larger: identity
  for the photo and ID/passport, organisation details for the letter. The other
  group follows, smaller.
- With the ID/passport open, the submitted photo sits above the fields, to
  compare faces.
- An expired passport is flagged in red.
- Dates are written day first with the month spelled out (`13 Jan 1972`), the
  way passports print them.
- Below the `md` width the details move under the document.

Used wherever a participant's documents are opened: the validator's request
page, the printer's request page and the admin/tenant participant page. The
badge template editor still uses `DocumentPreview`, since it shows a template
and has no participant to check against.

## Rejected

Four layouts were tried side by side on the real page.

- **Floating window** (drag and resize, page usable behind). Always covers
  something, so each participant needs a little window arranging.
- **Side by side** (document docked to one side, page narrowed). Nothing is
  hidden, but the page's columns follow the screen width, so they had to be
  forced into one column and need more scrolling; poor on small laptops.
- **The existing modal**, unchanged. The original complaint.

## Cost accepted

The dialog repeats details instead of showing the page. A field that is not in
its list means closing the dialog to look.

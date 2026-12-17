# Cunard Queens Grill Tracker

A static, offline-capable PWA for manually recording and comparing Cunard Queens Grill cruises. Cruise data stays in browser storage unless you export it.

## Run locally

Serve this folder over `localhost` (for example, `python -m http.server 8000`) and open `http://localhost:8000`. A local HTTP server is needed for service workers; opening `index.html` directly does not enable PWA or offline support.

## Add and manage cruises

Choose **Add a cruise** and enter the voyage details. New cruises default to Southampton for both departure and arrival ports and to **Upcoming** status. Mark each voyage as **Completed**, **Upcoming**, or **Potential**, then filter the collection by status. Record a deposit paid in GBP; the remaining balance is calculated as the total stateroom cost (two guests) minus the deposit. The balance due date is calculated as 120 days before departure. A CruiseGlobe map URL is optional.

Choose one of the four Cunard ships from the ship selector. Saved voyage cards show the matching ship image; the ship name remains available as descriptive alt text and in the editor.

Enter one itinerary stop per night. Day 1 is the day after departure; the final day is automatically set to the arrival port. Each day starts as **Day at Sea**; choose a saved destination or add a new one. In **Settings**, destinations can be added, renamed, or removed. Saved destinations are alphabetized and included in JSON backups. Removing a destination does not alter existing cruise records.

## Deploy to GitHub Pages

1. Add these files to a GitHub repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, select the branch and repository root (or the folder containing these files), then save.
3. Open the published HTTPS site and install it from your browser's install option.

## Back up or move your data

Use **Export JSON** to download `cunard-cruises-backup.json`. **Import JSON** accepts that file (or a JSON array of cruise records) and can merge it with or replace the current collection. Merging updates matching cruise numbers and departure dates instead of creating duplicates.

Use **Print voyages** to print or save a paper/PDF copy of the currently filtered and sorted cruise list. Each cruise also has **Email PDF** and **WhatsApp PDF** actions that download a PDF for that cruise and open a prefilled message; attach the downloaded PDF in the email or WhatsApp conversation. The **Map** action opens the saved CruiseGlobe URL; add the per-cruise URL in the cruise editor if one has not been saved yet.

The **Calendar** tab lists every saved cruise across all years, with status, cabin details, and the destination for each date from embarkation through return. Use **Print / save PDF** to print it or save it as a legible, paginated A4 landscape PDF.

The **Help** tab provides a quick guide to cruise entry, statuses and payments, itineraries, calendar, map and sharing actions, and backups.

The app stores cruise data in this browser's `localStorage`; it is not automatically synchronized to GitHub. Review exported files before committing them, especially if they contain personal information.

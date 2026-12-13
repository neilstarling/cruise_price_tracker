# Cunard Queens Grill Tracker

A static, offline-capable PWA for manually recording and comparing Cunard Queens Grill cruises. Cruise data stays in browser storage unless you export it.

## Run locally

Serve this folder over `localhost` (for example, `python -m http.server 8000`) and open `http://localhost:8000`. A local HTTP server is needed for service workers; opening `index.html` directly does not enable PWA or offline support.

## Add and manage cruises

Choose **Add a cruise** and enter the voyage details. New cruises default to Southampton for both departure and arrival ports. Fare prices are recorded in GBP and onboard spend in USD. Cabin number, cabin location, cabin position, onboard spend, and promotions or notes are optional.

Enter one itinerary stop per night. Day 1 is the day after departure; the final day is automatically set to the arrival port. Each day starts as **Day at Sea**; choose a saved destination or add a new one. Destinations are saved in this browser, alphabetized in the list, and included in JSON backups.

## Deploy to GitHub Pages

1. Add these files to a GitHub repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, select the branch and repository root (or the folder containing these files), then save.
3. Open the published HTTPS site and install it from your browser's install option.

## Back up or move your data

Use **Export JSON** to download `cunard-cruises-backup.json`. **Import JSON** accepts that file (or a JSON array of cruise records) and can merge it with or replace the current collection. Merging updates matching cruise numbers and departure dates instead of creating duplicates.

Use **Print voyages** to print or save a paper/PDF copy of the currently filtered and sorted cruise list.

The app stores cruise data in this browser's `localStorage`; it is not automatically synchronized to GitHub. Review exported files before committing them, especially if they contain personal information.

# Cunard Queens Grill Tracker

A static, offline-capable PWA for manually recording and comparing Cunard Queens Grill cruises. Cruise data stays in browser storage unless you export it.

## Run locally

Serve this folder over `localhost` (for example, `python -m http.server 8000`) and open `http://localhost:8000`. A local HTTP server is needed for service workers; opening `index.html` directly does not enable PWA or offline support.

## Add and manage cruises

Choose **Add a cruise** and enter the voyage details. New cruises default to Southampton for both departure and arrival ports and to **Booked** status. Mark each voyage as **Completed**, **Booked**, or **Potential**, then filter the collection by status (the list opens filtered to Booked). Record a deposit paid in GBP; it cannot exceed the total stateroom cost for two guests, and the remaining balance is calculated from that fare minus the deposit. The balance due date is calculated as 120 days before departure. Return date is calculated from departure date plus the number of nights. Cruise timing updates daily, showing days until departure or time since departure/return for past booked sailings. Completed and booked cruise cards show a chronological cruise number, cumulative nights onboard, and cumulative average suite cost per night; potential cruises are excluded. A CruiseGlobe map URL is optional.

A booked voyage whose return date has passed remains Booked until you choose **Mark completed** on its card. If it has an unpaid balance, that balance remains on the due strip after completion until paid.

Each voyage tracks its per-person fare whenever the price changes and shows a compact history chart with the difference from the first recorded fare. Older records begin with their saved date; prices from before tracking was added are not available.

Choose one of the four Cunard ships from the ship selector. Saved voyage cards show the matching ship image; the ship name remains available as descriptive alt text and in the editor. Select the stateroom category from Q6 Queens Suite, Q5 Queens Suite, Q4 Penthouse, or Q3 Penthouse.

Day 1 is embarkation: it uses the departure date and departure port. Enter one itinerary stop per night starting on Day 2; the final day is the cruise duration plus one, and is automatically set to the return date and arrival port. Each day starts as **Day at Sea**; choose a saved destination or add a new one. In **Settings**, destinations can be added, renamed, or removed. Saved destinations are alphabetized and included in JSON backups. Removing a destination does not alter existing cruise records; the confirmation warns when a saved itinerary still uses it, and that destination will return to the list on reload until no saved voyage references it.

## Deploy to GitHub Pages

1. Add these files to a GitHub repository.
2. In **Settings → Pages**, choose **Deploy from a branch**, select the branch and repository root (or the folder containing these files), then save.
3. Open the published HTTPS site and install it from your browser's install option.

## Back up or move your data

Use **Export JSON** to download `cunard-cruises-backup.json`, a schema v2 envelope containing the app identifier, export timestamp, cruises, destinations, and custom destination coordinates. Each cruise retains its existing fields along with its ID, balance-payment fields, optional `priceHistory`, and `updatedAt` timestamp. **Import JSON** accepts v2 backups, legacy v1 backups, `{ "cruises": [...] }` objects, or a JSON array of cruise records. It validates rows and previews additions, updates, skipped duplicates, invalid rows, and any newer local timestamps before you choose to merge or replace. Invalid rows are ignored; the import is disabled if no valid cruises remain. Replace mode reports how many saved voyages it will overwrite. Destinations and custom coordinates are validated and merged without removing saved destination names.

The header shows the last export date and flags backups that are at least 30 days old. **Share backup** uses the device's file share sheet when supported, so you can choose a cloud-storage destination; if sharing is unavailable or permission is denied, it downloads the JSON file instead. Sharing does not automatically upload or sync data. The last-exported reminder timestamp is stored locally in this browser.

If a saved cruise record cannot be loaded, valid voyages remain visible but changes are paused to protect the original data. The recovery notice lets you download the untouched saved cruise data; when only individual records are invalid, you can explicitly remove those records while keeping the valid voyages. If the saved data cannot be parsed at all, recover by importing a valid backup with **Replace saved voyages**; the original data is downloaded first.

Use **Print voyages** to print or save a paper/PDF copy of the currently filtered and sorted cruise list. Each cruise also has a **Save as PDF** action to download a PDF summary. The **Map** action opens the saved CruiseGlobe URL; add the per-cruise URL in the cruise editor if one has not been saved yet.

The **Calendar** tab lists every saved cruise across all years, with status, cabin details, stateroom category, booked cruise timing, and the destination for each date from embarkation through return. Use **Print / save PDF** to print it or save it as a legible, paginated A4 landscape PDF.

On the **Cruises** tab, the balance due strip highlights the earliest outstanding balance for a booked or completed voyage. It updates with the 120-day balance due date and provides a shortcut to the voyage, a downloadable `.ics` reminder with 14-day and 3-day alerts, and a way to record the balance as paid. Mark an outstanding balance paid on its strip or card, undo a card entry if needed, or edit the voyage to record or correct its paid status and date. The deposit record is kept separately. JSON backups include the optional `balancePaid` and `balancePaidDate` fields; older backups import with unpaid status and a null paid date.

The **Help** tab provides a quick guide to cruise entry, statuses and payments, stateroom categories, itineraries, calendar, maps, PDF downloads, and backups.

## Map and offline use

The **Map** tab plots departure, itinerary, and arrival ports for cruises matching the status and ship filters. Common Cunard ports are included in `js/ports.js`. For custom ports, open **Settings → Destinations → Edit** and add both latitude and longitude. Coordinates and destinations stay in browser storage and are included in JSON exports; older backups without coordinates continue to import.

Leaflet 1.9.4 is vendored in `vendor/leaflet/` (MIT license included), and the bundled Natural Earth 1:110m country outlines at `data/countries-110m.geojson` provide the offline basemap. The map uses OpenStreetMap tiles online with attribution; if offline or tiles fail, it switches to the bundled country map. The app shell, Leaflet, map code, and GeoJSON are precached by the service worker. Open the updated app once while online before testing offline.

To test offline, open the Map tab once while online, then use browser DevTools **Network → Offline** and reload the app. Map routes and country outlines are local; online street-map tiles will not be available offline.

The app stores cruise data in this browser's `localStorage`; it is not automatically synchronized to GitHub. Review exported files before committing them, especially if they contain personal information.

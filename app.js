const STORAGE_KEY = "cunard-queens-grill-cruises";
const DESTINATIONS_STORAGE_KEY = "cunard-queens-grill-destinations";
const DAY_AT_SEA = "Day at Sea";
const ADD_DESTINATION_VALUE = "__add_new_destination__";
const CRUISE_FIELDS = [
  "cruise_number",
  "ship",
  "destination",
  "nights",
  "departure_date",
  "return_date",
  "departure_port",
  "arrival_port",
  "cabin_number",
  "cabin_location",
  "cabin_position",
  "itinerary",
  "price_per_person",
  "total_onboard_spend",
  "promo_notes"
];

const elements = {
  manualAddButton: document.querySelector("#manual-add-button"),
  emptyManualButton: document.querySelector("#empty-manual-button"),
  status: document.querySelector("#status-message"),
  list: document.querySelector("#cruise-list"),
  empty: document.querySelector("#empty-state"),
  count: document.querySelector("#cruise-count"),
  printButton: document.querySelector("#print-button"),
  shipFilter: document.querySelector("#ship-filter"),
  sortOrder: document.querySelector("#sort-order"),
  editDialog: document.querySelector("#edit-dialog"),
  editForm: document.querySelector("#edit-form"),
  editError: document.querySelector("#edit-error"),
  itineraryFields: document.querySelector("#itinerary-fields"),
  destinationDialog: document.querySelector("#destination-dialog"),
  destinationForm: document.querySelector("#destination-form"),
  newDestination: document.querySelector("#new-destination"),
  destinationError: document.querySelector("#destination-error"),
  importDialog: document.querySelector("#import-dialog"),
  importForm: document.querySelector("#import-form"),
  importFile: document.querySelector("#import-file"),
  importError: document.querySelector("#import-error")
};

let destinations = loadDestinations();
let cruises = loadCruises();
const knownCruiseDestinations = collectDestinations(destinations, cruises);
if (knownCruiseDestinations.length !== destinations.length ||
  knownCruiseDestinations.some((destination, index) => destination !== destinations[index])) {
  try {
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(knownCruiseDestinations));
    destinations = knownCruiseDestinations;
  } catch (error) {
    queueMicrotask(() => showStatus(`Could not save your destination list: ${error.message}`, "error"));
  }
}
let pendingDestinationSelect = null;

try {
  localStorage.removeItem("cunard-gemini-api-key");
} catch (error) {
  queueMicrotask(() => showStatus(`Could not remove the unused screenshot API key: ${error.message}`, "error"));
}

function showStatus(message, kind = "info") {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
  elements.status.hidden = !message;
}

function loadCruises() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved cruise data is not a list.");
    return parsed.map((item) => normalizeCruise(item));
  } catch (error) {
    queueMicrotask(() => showStatus(`Could not load saved cruises: ${error.message}`, "error"));
    return [];
  }
}

function loadDestinations() {
  try {
    const saved = localStorage.getItem(DESTINATIONS_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
      throw new Error("Saved destinations are not a list of names.");
    }
    return collectDestinations(parsed, []);
  } catch (error) {
    queueMicrotask(() => showStatus(`Could not load saved destinations: ${error.message}`, "error"));
    return [];
  }
}

function collectDestinations(savedDestinations, cruiseList) {
  const unique = new Map();
  for (const value of [
    ...savedDestinations,
    ...cruiseList.flatMap((cruise) => [...(cruise.itinerary ?? []), cruise.arrival_port])
  ]) {
    if (typeof value !== "string") continue;
    const name = value.trim();
    if (!name || name === DAY_AT_SEA || unique.has(name.toLocaleLowerCase())) continue;
    unique.set(name.toLocaleLowerCase(), name);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b));
}

function saveCruises(nextCruises, importedDestinations = []) {
  try {
    const nextDestinations = collectDestinations([...destinations, ...importedDestinations], nextCruises);
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(nextDestinations));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCruises));
    destinations = nextDestinations;
    cruises = nextCruises;
    renderCruises();
    return true;
  } catch (error) {
    showStatus(`Could not save your cruises in this browser: ${error.message}`, "error");
    return false;
  }
}

function normalizeCruise(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("A cruise entry must be an object.");
  }

  const cruise = {};
  for (const field of CRUISE_FIELDS) {
    const value = source[field];
    if (field === "nights" || field === "price_per_person") {
      cruise[field] = Number(value);
    } else if (field === "itinerary") {
      if (value !== undefined && !Array.isArray(value)) {
        throw new Error("Cruise itinerary must be a list of daily destinations.");
      }
      cruise[field] = value ?? [];
    } else if (field === "total_onboard_spend") {
      cruise[field] = value === "" || value == null ? "" : Number(value);
    } else {
      cruise[field] = typeof value === "string" ? value.trim() : "";
    }
  }

  const optionalFields = ["cabin_number", "cabin_location", "cabin_position", "itinerary", "total_onboard_spend", "promo_notes"];
  const requiredFields = CRUISE_FIELDS.filter((field) => !optionalFields.includes(field));
  if (requiredFields.some((field) => cruise[field] === "" || cruise[field] === null || Number.isNaN(cruise[field]))) {
    throw new Error("Every required cruise field must be provided.");
  }
  if (!Number.isInteger(cruise.nights) || cruise.nights < 1) {
    throw new Error("Nights must be a positive whole number.");
  }
  if (!Number.isFinite(cruise.price_per_person) || cruise.price_per_person <= 0) {
    throw new Error("Price per person must be a positive number.");
  }
  if (cruise.total_onboard_spend !== "" &&
    (!Number.isFinite(cruise.total_onboard_spend) || cruise.total_onboard_spend < 0)) {
    throw new Error("Total onboard spend must be zero or a positive number.");
  }
  cruise.itinerary = Array.from({ length: cruise.nights }, (_, index) => {
    const entry = cruise.itinerary[index];
    return typeof entry === "string" && entry.trim() ? entry.trim() : DAY_AT_SEA;
  });
  cruise.itinerary[cruise.nights - 1] = cruise.arrival_port;
  const cabinPositionAliases = {
    "Front midships": "Midship Front",
    Midships: "Midship",
    "Aft midships": "Midship Aft"
  };
  cruise.cabin_position = cabinPositionAliases[cruise.cabin_position] ?? cruise.cabin_position;
  if (cruise.cabin_location && !["Port", "Starboard"].includes(cruise.cabin_location)) {
    throw new Error("Cabin location must be Port or Starboard.");
  }
  if (cruise.cabin_position &&
    !["Front", "Midship Front", "Midship", "Midship Aft", "Aft"].includes(cruise.cabin_position)) {
    throw new Error("Cabin position is not valid.");
  }
  if (!isValidDate(cruise.departure_date) || !isValidDate(cruise.return_date)) {
    throw new Error("Departure and return dates must use YYYY-MM-DD.");
  }
  if (cruise.return_date < cruise.departure_date) {
    throw new Error("Return date cannot be before departure date.");
  }
  const totalRoomCost = cruise.price_per_person * 2;
  return {
    ...cruise,
    currency: "GBP",
    id: typeof source.id === "string" && source.id ? source.id : createId(),
    date_added: isValidTimestamp(source.date_added) ? source.date_added : new Date().toISOString(),
    total_room_cost: totalRoomCost,
    cost_per_night_total: totalRoomCost / cruise.nights,
    cost_per_night_pp: cruise.price_per_person / cruise.nights
  };
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isValidTimestamp(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `cruise-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function renderItineraryFields(values = getItineraryValues()) {
  const nights = Number(elements.editForm.elements.namedItem("nights").value);
  const count = Number.isSafeInteger(nights) && nights > 0 ? nights : 0;
  elements.itineraryFields.replaceChildren();

  for (let index = 0; index < count; index += 1) {
    const label = document.createElement("label");
    label.className = "itinerary-entry";
    const day = document.createElement("span");
    day.textContent = getItineraryDayLabel(index);
    const select = document.createElement("select");
    select.className = "text-input";
    select.name = "itinerary";
    select.setAttribute("aria-label", `Day ${index + 1} destination`);
    const isFinalDay = index === count - 1;
    setDestinationOptions(
      select,
      isFinalDay ? elements.editForm.elements.namedItem("arrival_port").value.trim() : values[index] ?? DAY_AT_SEA
    );
    select.disabled = isFinalDay;
    select.addEventListener("change", () => {
      if (select.value === ADD_DESTINATION_VALUE) {
        select.value = select.dataset.previousValue || DAY_AT_SEA;
        pendingDestinationSelect = select;
        elements.destinationError.hidden = true;
        elements.destinationForm.reset();
        elements.destinationDialog.showModal();
        elements.newDestination.focus();
        return;
      }
      select.dataset.previousValue = select.value;
    });
    label.append(day, select);
    elements.itineraryFields.append(label);
  }
}

function getItineraryValues() {
  return [...elements.itineraryFields.querySelectorAll('select[name="itinerary"]')]
    .map((select) => select.value);
}

function getItineraryDayLabel(index) {
  const departureDate = elements.editForm.elements.namedItem("departure_date").value;
  const returnDate = elements.editForm.elements.namedItem("return_date").value;
  const nights = Number(elements.editForm.elements.namedItem("nights").value);
  return formatItineraryDayLabel(departureDate, returnDate, nights, index);
}

function formatItineraryDayLabel(departureDate, returnDate, nights, index) {
  const day = `Day ${index + 1}`;
  let date = index === nights - 1 && isValidDate(returnDate) ? returnDate : "";
  if (!date && isValidDate(departureDate)) {
    const dateValue = new Date(`${departureDate}T12:00:00Z`);
    dateValue.setUTCDate(dateValue.getUTCDate() + index + 1);
    date = dateValue.toISOString().slice(0, 10);
  }
  return date ? `${day} · ${formatDate(date)}` : day;
}

function setDestinationOptions(select, selectedValue) {
  select.replaceChildren();
  const arrivalPort = elements.editForm.elements.namedItem("arrival_port").value.trim();
  const sortedDestinations = collectDestinations([...destinations, arrivalPort], []);
  const choices = [
    { value: DAY_AT_SEA, label: DAY_AT_SEA },
    ...sortedDestinations.map((destination) => ({ value: destination, label: destination })),
    { value: ADD_DESTINATION_VALUE, label: "Add a new destination" }
  ];
  for (const choice of choices) {
    const option = document.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label;
    select.append(option);
  }
  const normalizedValue = selectedValue?.toLocaleLowerCase();
  const destination = sortedDestinations.find((item) => item.toLocaleLowerCase() === normalizedValue);
  select.value = selectedValue === DAY_AT_SEA ? DAY_AT_SEA : destination ?? DAY_AT_SEA;
  select.dataset.previousValue = select.value;
}

function renderCruises() {
  const filtered = cruises.filter((cruise) => elements.shipFilter.value === "all" || cruise.ship === elements.shipFilter.value);
  const sorters = {
    nightly: (a, b) => a.cost_per_night_total - b.cost_per_night_total,
    total: (a, b) => a.total_room_cost - b.total_room_cost,
    departure: (a, b) => a.departure_date.localeCompare(b.departure_date),
    duration: (a, b) => a.nights - b.nights,
    added: (a, b) => b.date_added.localeCompare(a.date_added)
  };
  filtered.sort(sorters[elements.sortOrder.value] ?? sorters.nightly);

  elements.count.textContent = String(cruises.length);
  elements.printButton.disabled = filtered.length === 0;
  elements.list.replaceChildren(...filtered.map(createCruiseCard));
  elements.empty.hidden = cruises.length > 0;
  elements.list.hidden = filtered.length === 0;
  if (cruises.length > 0 && filtered.length === 0) {
    elements.empty.hidden = false;
    elements.empty.querySelector("h3").textContent = "No voyages for this ship";
    elements.empty.querySelector("p").textContent = "Choose another ship filter to see your saved cruises.";
    elements.empty.querySelector("#empty-manual-button").hidden = true;
  } else {
    elements.empty.querySelector("h3").textContent = "A voyage worth keeping";
    elements.empty.querySelector("p").textContent = "Enter the details of a Queens Grill voyage and compare your saved fares here.";
    elements.empty.querySelector("#empty-manual-button").hidden = false;
  }
}

function createCruiseCard(cruise) {
  const card = document.createElement("article");
  card.className = "cruise-card";
  card.innerHTML = `
    <div class="card-top">
      <div>
        <span class="ship-label"></span>
        <p class="cruise-number"></p>
      </div>
      <div class="card-actions">
        <button type="button" class="edit-button">Edit</button>
        <button type="button" class="delete-button">Delete</button>
      </div>
    </div>
    <div class="card-body">
      <h3 class="card-destination"></h3>
      <div class="itinerary">
        <div><span class="itinerary-label">Departs</span><strong class="departure-date"></strong><small class="departure-port"></small></div>
        <div><span class="itinerary-label">Returns</span><strong class="return-date"></strong><small class="arrival-port"></small></div>
      </div>
      <div class="itinerary-summary">
        <span class="metric-label">Itinerary</span>
        <ol class="itinerary-days"></ol>
      </div>
      <div class="cabin-details">
        <div><span class="metric-label">Cabin number</span><strong class="cabin-number"></strong></div>
        <div><span class="metric-label">Cabin location</span><strong class="cabin-location"></strong></div>
        <div><span class="metric-label">Cabin position</span><strong class="cabin-position"></strong></div>
      </div>
      <div class="card-metrics">
        <div><span class="metric-label">Duration</span><span class="metric-value nights"></span></div>
        <div><span class="metric-label">Price per person</span><span class="metric-value price-pp"></span></div>
        <div><span class="metric-label">Total suite</span><span class="metric-value total-price"></span></div>
        <div><span class="metric-label">Total onboard spend</span><span class="metric-value onboard-spend"></span></div>
        <div class="metric-highlight"><span class="metric-label">Per night · suite</span><span class="metric-value nightly-total"></span></div>
      </div>
      <p class="promo-notes" hidden></p>
    </div>
    <div class="card-foot"><span class="price-basis">Queens Grill · 2 guests</span><span class="added-date"></span></div>
  `;

  const putText = (selector, value) => { card.querySelector(selector).textContent = value; };
  putText(".ship-label", cruise.ship);
  putText(".cruise-number", cruise.cruise_number);
  putText(".card-destination", cruise.destination);
  putText(".departure-date", formatDate(cruise.departure_date));
  putText(".departure-port", cruise.departure_port);
  putText(".return-date", formatDate(cruise.return_date));
  putText(".arrival-port", cruise.arrival_port);
  putText(".cabin-number", cruise.cabin_number || "Not recorded");
  putText(".cabin-location", cruise.cabin_location || "Not recorded");
  putText(".cabin-position", cruise.cabin_position || "Not recorded");
  const itinerary = card.querySelector(".itinerary-days");
  cruise.itinerary.forEach((destination, index) => {
    const item = document.createElement("li");
    const day = document.createElement("span");
    day.textContent = formatItineraryDayLabel(cruise.departure_date, cruise.return_date, cruise.nights, index);
    const stop = document.createElement("strong");
    stop.textContent = destination;
    item.append(day, stop);
    itinerary.append(item);
  });
  putText(".nights", `${cruise.nights} nights`);
  putText(".price-pp", formatMoney(cruise.price_per_person, cruise.currency));
  putText(".total-price", formatMoney(cruise.total_room_cost, cruise.currency));
  putText(".onboard-spend", cruise.total_onboard_spend === ""
    ? "Not recorded"
    : formatMoney(cruise.total_onboard_spend, "USD"));
  putText(".nightly-total", formatMoney(cruise.cost_per_night_total, cruise.currency));
  putText(".added-date", `Added ${formatDate(cruise.date_added.slice(0, 10))}`);

  const promo = card.querySelector(".promo-notes");
  if (cruise.promo_notes) {
    promo.textContent = cruise.promo_notes;
    promo.hidden = false;
  }

  card.querySelector(".edit-button").addEventListener("click", () => openEditor(cruise));
  card.querySelector(".delete-button").addEventListener("click", () => {
    if (window.confirm(`Delete ${cruise.cruise_number} from your saved voyages?`)) {
      saveCruises(cruises.filter((item) => item.id !== cruise.id));
      showStatus(`${cruise.cruise_number} was deleted.`, "success");
    }
  });
  return card;
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatMoney(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${Number(value).toFixed(2)}`;
  }
}

function openEditor(cruise) {
  elements.editError.hidden = true;
  document.querySelector("#edit-id").value = cruise?.id ?? "";
  document.querySelector("#edit-title").textContent = cruise ? "Edit cruise" : "Add cruise";
  const defaults = { departure_port: "Southampton", arrival_port: "Southampton" };
  for (const field of CRUISE_FIELDS) {
    if (field === "itinerary") continue;
    const input = elements.editForm.elements.namedItem(field);
    input.value = cruise?.[field] ?? defaults[field] ?? "";
  }
  renderItineraryFields(cruise?.itinerary ?? []);
  elements.editDialog.showModal();
}

elements.manualAddButton.addEventListener("click", () => openEditor(null));
elements.emptyManualButton.addEventListener("click", () => openEditor(null));
elements.shipFilter.addEventListener("change", renderCruises);
elements.sortOrder.addEventListener("change", renderCruises);
elements.printButton.addEventListener("click", () => window.print());

elements.editForm.addEventListener("submit", (event) => {
  event.preventDefault();
  elements.editError.hidden = true;
  const formData = new FormData(elements.editForm);
  const source = Object.fromEntries(CRUISE_FIELDS
    .filter((field) => field !== "itinerary")
    .map((field) => [field, formData.get(field)]));
  source.itinerary = getItineraryValues();
  const existingId = document.querySelector("#edit-id").value;
  const existing = cruises.find((cruise) => cruise.id === existingId);
  try {
    const updated = normalizeCruise({ ...source, id: existing?.id, date_added: existing?.date_added });
    const next = existing
      ? cruises.map((cruise) => cruise.id === existing.id ? updated : cruise)
      : [updated, ...cruises];
    if (!saveCruises(next)) return;
    elements.editDialog.close();
  } catch (error) {
    elements.editError.textContent = error.message;
    elements.editError.hidden = false;
  }
});
elements.editForm.elements.namedItem("nights").addEventListener("input", () => renderItineraryFields());
elements.editForm.elements.namedItem("departure_date").addEventListener("change", () => renderItineraryFields());
elements.editForm.elements.namedItem("return_date").addEventListener("change", () => renderItineraryFields());
elements.editForm.elements.namedItem("arrival_port").addEventListener("input", () => renderItineraryFields());
document.querySelector("#cancel-edit-button").addEventListener("click", () => elements.editDialog.close());
document.querySelector("#close-edit-button").addEventListener("click", () => elements.editDialog.close());

elements.destinationForm.addEventListener("submit", (event) => {
  event.preventDefault();
  elements.destinationError.hidden = true;
  const enteredName = elements.newDestination.value.trim();
  if (!enteredName) {
    elements.destinationError.textContent = "Enter a destination name.";
    elements.destinationError.hidden = false;
    return;
  }

  const destination = destinations.find((item) => item.toLocaleLowerCase() === enteredName.toLocaleLowerCase()) ?? enteredName;
  const nextDestinations = collectDestinations([...destinations, destination], []);
  try {
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(nextDestinations));
    destinations = nextDestinations;
  } catch (error) {
    elements.destinationError.textContent = `Could not save your destination: ${error.message}`;
    elements.destinationError.hidden = false;
    return;
  }

  const selectedSelect = pendingDestinationSelect;
  pendingDestinationSelect = null;
  for (const select of elements.itineraryFields.querySelectorAll('select[name="itinerary"]')) {
    setDestinationOptions(select, select === selectedSelect ? destination : select.value);
  }
  elements.destinationDialog.close();
});
const closeDestinationDialog = () => {
  pendingDestinationSelect = null;
  elements.destinationDialog.close();
};
document.querySelector("#cancel-destination-button").addEventListener("click", closeDestinationDialog);
document.querySelector("#close-destination-button").addEventListener("click", closeDestinationDialog);

document.querySelector("#export-button").addEventListener("click", () => {
  const contents = JSON.stringify({
    version: 1,
    exported_at: new Date().toISOString(),
    destinations,
    cruises
  }, null, 2);
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "cunard-cruises-backup.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showStatus(`Exported ${cruises.length} cruise${cruises.length === 1 ? "" : "s"}.`, "success");
});
document.querySelector("#import-button").addEventListener("click", () => {
  elements.importForm.reset();
  elements.importError.hidden = true;
  elements.importDialog.showModal();
});
document.querySelector("#cancel-import-button").addEventListener("click", () => elements.importDialog.close());
document.querySelector("#close-import-button").addEventListener("click", () => elements.importDialog.close());
elements.importForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  elements.importError.hidden = true;
  const file = elements.importFile.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const entries = Array.isArray(parsed) ? parsed : parsed?.cruises;
    if (!Array.isArray(entries)) throw new Error("The JSON file must contain a cruises array.");
    if (parsed.destinations !== undefined &&
      (!Array.isArray(parsed.destinations) || parsed.destinations.some((item) => typeof item !== "string"))) {
      throw new Error("The JSON destinations field must be a list of names.");
    }
    const imported = entries.map((entry) => normalizeCruise(entry));
    if (!imported.length) throw new Error("No cruises were found in this file.");
    const mode = new FormData(elements.importForm).get("import-mode");
    const next = mode === "replace" ? imported : mergeCruises(cruises, imported);
    if (!saveCruises(next, Array.isArray(parsed.destinations) ? parsed.destinations : [])) return;
    elements.importDialog.close();
    showStatus(`${imported.length} cruise${imported.length === 1 ? "" : "s"} imported (${mode === "replace" ? "replaced" : "merged"}).`, "success");
  } catch (error) {
    elements.importError.textContent = `Import failed: ${error.message}`;
    elements.importError.hidden = false;
  }
});

function mergeCruises(current, imported) {
  const merged = [...current];
  for (const cruise of imported) {
    const index = merged.findIndex((item) => item.id === cruise.id ||
      (item.cruise_number === cruise.cruise_number && item.departure_date === cruise.departure_date));
    if (index >= 0) merged[index] = { ...cruise, id: merged[index].id, date_added: merged[index].date_added };
    else merged.unshift(cruise);
  }
  return merged;
}

if ("serviceWorker" in navigator && isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      showStatus(`Offline support could not be enabled: ${error.message}`, "error");
    });
  });
}

renderCruises();

import { createCruiseMap } from "./js/map.js";
import {
  computeImportDiff,
  detectAndMigrateBackup,
  normalizePriceHistory,
  validateCruiseRecord
} from "./js/backupSchema.js";

const STORAGE_KEY = "cunard-queens-grill-cruises";
const DESTINATIONS_STORAGE_KEY = "cunard-queens-grill-destinations";
const DESTINATION_COORDINATES_STORAGE_KEY = "cunard-queens-grill-destination-coordinates";
const LAST_EXPORT_STORAGE_KEY = "cunard-queens-grill-last-exported";
const CRUISE_RECOVERY_FILENAME = "cunard-cruises-recovery.json";
const BACKUP_REMINDER_DAYS = 30;
const BACKUP_FILENAME = "cunard-cruises-backup.json";
const DAY_AT_SEA = "Day at Sea";
const ADD_DESTINATION_VALUE = "__add_new_destination__";
const SHIP_IMAGES = {
  "Queen Mary 2": "./queen_mary_2.jpg",
  "Queen Victoria": "./queen_victoria.jpg",
  "Queen Elizabeth": "./queen_elizabeth.jpg",
  "Queen Anne": "./queen_anne.jpg"
};
const CRUISE_FIELDS = [
  "cruise_number",
  "ship",
  "destination",
  "nights",
  "departure_date",
  "return_date",
  "status",
  "deposit_paid",
  "remaining_balance",
  "balancePaid",
  "balancePaidDate",
  "map_url",
  "departure_port",
  "arrival_port",
  "cabin_number",
  "stateroom_category",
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
  cruiseRecoveryNotice: document.querySelector("#cruise-recovery-notice"),
  cruiseRecoveryMessage: document.querySelector("#cruise-recovery-message"),
  downloadCruiseRecovery: document.querySelector("#download-cruise-recovery"),
  removeInvalidCruises: document.querySelector("#remove-invalid-cruises"),
  list: document.querySelector("#cruise-list"),
  balanceDueStrip: document.querySelector("#balance-due-strip"),
  balanceDueMessage: document.querySelector("#balance-due-message"),
  balanceDueView: document.querySelector("#balance-due-view"),
  balanceDueReminder: document.querySelector("#balance-due-reminder"),
  balanceDueMarkPaid: document.querySelector("#balance-due-mark-paid"),
  backupStatus: document.querySelector("#backup-status"),
  shareBackupButton: document.querySelector("#share-backup-button"),
  empty: document.querySelector("#empty-state"),
  count: document.querySelector("#cruise-count"),
  printButton: document.querySelector("#print-button"),
  shipFilter: document.querySelector("#ship-filter"),
  statusFilter: document.querySelector("#status-filter"),
  sortOrder: document.querySelector("#sort-order"),
  cruisesTab: document.querySelector("#cruises-tab"),
  calendarTab: document.querySelector("#calendar-tab"),
  mapTab: document.querySelector("#map-tab"),
  settingsTab: document.querySelector("#settings-tab"),
  helpTab: document.querySelector("#help-tab"),
  cruisesPanel: document.querySelector("#cruises-panel"),
  calendarPanel: document.querySelector("#calendar-panel"),
  mapPanel: document.querySelector("#map-panel"),
  mapStatusFilter: document.querySelector("#map-status-filter"),
  mapShipFilter: document.querySelector("#map-ship-filter"),
  mapContainer: document.querySelector("#cruise-map"),
  mapBasemapStatus: document.querySelector("#map-basemap-status"),
  mapUnknownPorts: document.querySelector("#map-unknown-ports"),
  calendarCruises: document.querySelector("#calendar-cruises"),
  calendarEmpty: document.querySelector("#calendar-empty"),
  calendarPrintButton: document.querySelector("#calendar-print-button"),
  settingsPanel: document.querySelector("#settings-panel"),
  helpPanel: document.querySelector("#help-panel"),
  settingsDestinationForm: document.querySelector("#settings-destination-form"),
  settingsNewDestination: document.querySelector("#settings-new-destination"),
  settingsDestinations: document.querySelector("#settings-destinations"),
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
  importError: document.querySelector("#import-error"),
  importPreview: document.querySelector("#import-preview"),
  importPreviewSummary: document.querySelector("#import-preview-summary"),
  importInvalidSummary: document.querySelector("#import-invalid-summary"),
  importInvalidDetails: document.querySelector("#import-invalid-details"),
  importConflictWarning: document.querySelector("#import-conflict-warning"),
  importConflictDetails: document.querySelector("#import-conflict-details"),
  importReplaceSummary: document.querySelector("#import-replace-summary"),
  importConfirmButton: document.querySelector("#confirm-import-button"),
  importMergeOption: document.querySelector("#import-merge-option")
};

let cruiseStorageIssue = null;
let rawSavedCruiseData = null;
let lastBackupExportedAt = null;
let backupMetadataError = null;
let backupMetadataLoaded = false;
let cruises = loadCruises();
let destinationCoordinates = loadDestinationCoordinates();
let balanceDueCruise = null;
let importPreviewSequence = 0;
let pendingImport = null;
let destinations = collectDestinations([
  ...loadDestinations(cruises),
  ...Object.keys(destinationCoordinates)
], cruises);
let pendingDestinationSelect = null;
const cruiseMap = createCruiseMap({
  container: elements.mapContainer,
  statusMessage: elements.mapBasemapStatus,
  notice: elements.mapUnknownPorts
});

try {
  localStorage.removeItem("cunard-gemini-api-key");
} catch (error) {
  queueMicrotask(() => showStatus(`Could not remove the unused screenshot API key: ${error.message}`, "error"));
}

function formatDaysToGo(days) {
  return `${days} ${Math.abs(days) === 1 ? "day" : "days"}`;
}

function formatCruiseTiming(cruise) {
  if (cruise.days_to_go >= 0) return formatDaysToGo(cruise.days_to_go);
  if (cruise.return_date < getTodayIsoDate()) {
    const daysSinceReturn = Math.abs(getDaysUntilDate(cruise.return_date));
    return `Returned ${daysSinceReturn} ${daysSinceReturn === 1 ? "day" : "days"} ago`;
  }
  const daysSinceDeparture = Math.abs(cruise.days_to_go);
  return `Departed ${daysSinceDeparture} ${daysSinceDeparture === 1 ? "day" : "days"} ago`;
}

function showStatus(message, kind = "info") {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
  elements.status.hidden = !message;
}

function loadBackupMetadata() {
  if (backupMetadataLoaded) return;
  backupMetadataLoaded = true;
  try {
    const saved = localStorage.getItem(LAST_EXPORT_STORAGE_KEY);
    if (saved !== null) {
      if (!isValidTimestamp(saved)) throw new Error("The saved export date is invalid.");
      lastBackupExportedAt = saved;
    }
  } catch (error) {
    backupMetadataError = error.message;
  }
}

function formatBackupTimestamp(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function renderBackupStatus() {
  loadBackupMetadata();
  if (backupMetadataError) {
    elements.backupStatus.textContent = "Backup reminder unavailable";
    elements.backupStatus.title = backupMetadataError;
    elements.backupStatus.dataset.state = "error";
    return;
  }
  if (!lastBackupExportedAt) {
    elements.backupStatus.textContent = "No backup exported yet";
    elements.backupStatus.removeAttribute("title");
    elements.backupStatus.dataset.state = "due";
    return;
  }
  const ageDays = Math.floor((Date.now() - Date.parse(lastBackupExportedAt)) / 86_400_000);
  const lastExport = formatBackupTimestamp(lastBackupExportedAt);
  elements.backupStatus.textContent = ageDays >= BACKUP_REMINDER_DAYS
    ? `Backup due · last exported ${lastExport}`
    : `Last exported ${lastExport}`;
  elements.backupStatus.removeAttribute("title");
  elements.backupStatus.dataset.state = ageDays >= BACKUP_REMINDER_DAYS ? "due" : "current";
}

function recordBackupExport() {
  const exportedAt = new Date().toISOString();
  try {
    localStorage.setItem(LAST_EXPORT_STORAGE_KEY, exportedAt);
    lastBackupExportedAt = exportedAt;
    backupMetadataError = null;
    backupMetadataLoaded = true;
    renderBackupStatus();
    return true;
  } catch (error) {
    backupMetadataError = error.message;
    renderBackupStatus();
    showStatus(`The backup was created, but its reminder date could not be saved: ${error.message}`, "error");
    return false;
  }
}

function loadCruises() {
  let saved;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return [];
  } catch (error) {
    cruiseStorageIssue = { kind: "unreadable", raw: null, error: error.message };
    queueMicrotask(() => showStatus(`Could not read saved cruises: ${error.message}`, "error"));
    return [];
  }

  rawSavedCruiseData = saved;
  let parsed;
  try {
    parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved cruise data is not a list.");
  } catch (error) {
    cruiseStorageIssue = { kind: "unreadable", raw: saved, error: error.message };
    queueMicrotask(() => showStatus(`Could not load saved cruises: ${error.message}`, "error"));
    return [];
  }

  const loaded = [];
  const invalidRecords = [];
  parsed.forEach((record, index) => {
    try {
      loaded.push(normalizeCruise(record));
    } catch (error) {
      invalidRecords.push({ index, record, error: error.message });
    }
  });
  if (invalidRecords.length) {
    cruiseStorageIssue = { kind: "invalid-records", raw: saved, invalidRecords };
    queueMicrotask(() => showStatus(
      `${invalidRecords.length} saved cruise record${invalidRecords.length === 1 ? "" : "s"} could not be loaded. Saving is disabled until you resolve them.`,
      "error"
    ));
  }
  return loaded;
}

function loadDestinations(cruiseList) {
  try {
    const saved = localStorage.getItem(DESTINATIONS_STORAGE_KEY);
    if (!saved) return collectDestinations([], cruiseList);
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
      throw new Error("Saved destinations are not a list of names.");
    }
    return collectDestinations(parsed, cruiseList);
  } catch (error) {
    queueMicrotask(() => showStatus(`Could not load saved destinations: ${error.message}`, "error"));
    return [];
  }
}

function loadDestinationCoordinates() {
  try {
    const saved = localStorage.getItem(DESTINATION_COORDINATES_STORAGE_KEY);
    if (!saved) return {};
    return normalizeDestinationCoordinates(JSON.parse(saved));
  } catch (error) {
    queueMicrotask(() => showStatus(`Could not load saved destination coordinates: ${error.message}`, "error"));
    return {};
  }
}

function normalizeDestinationCoordinates(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("Destination coordinates must be an object keyed by destination name.");
  }
  const normalized = Object.create(null);
  for (const [name, value] of Object.entries(source)) {
    const destination = name.trim();
    if (!destination || !value || value.lat === null || value.lat === undefined ||
      value.lon === null || value.lon === undefined || value.lat === "" || value.lon === "") {
      throw new Error(`Coordinates for "${name}" must include a valid latitude and longitude.`);
    }
    const lat = Number(value.lat);
    const lon = Number(value.lon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new Error(`Coordinates for "${name}" must include a valid latitude and longitude.`);
    }
    normalized[destination] = { lat, lon };
  }
  return normalized;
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

function saveCruises(nextCruises, importedDestinations = [], importedCoordinates = {}, allowRecovery = false) {
  if (cruiseStorageIssue && !allowRecovery) {
    showStatus("Cruise data could not be fully loaded. Resolve the recovery warning before saving changes.", "error");
    return false;
  }
  try {
    const nextCoordinates = normalizeDestinationCoordinates({
      ...destinationCoordinates,
      ...importedCoordinates
    });
    const nextDestinations = collectDestinations([
      ...destinations,
      ...importedDestinations,
      ...Object.keys(nextCoordinates)
    ], nextCruises);
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(nextDestinations));
    localStorage.setItem(DESTINATION_COORDINATES_STORAGE_KEY, JSON.stringify(nextCoordinates));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCruises));
    destinations = nextDestinations;
    destinationCoordinates = nextCoordinates;
    cruises = nextCruises;
    renderCruises();
    return true;
  } catch (error) {
    showStatus(`Could not save your cruises in this browser: ${error.message}`, "error");
    return false;
  }
}

function renderCruiseRecoveryNotice() {
  const issue = cruiseStorageIssue;
  elements.cruiseRecoveryNotice.hidden = !issue;
  if (!issue) return;

  if (issue.kind === "invalid-records") {
    const invalidCount = issue.invalidRecords.length;
    elements.cruiseRecoveryMessage.textContent =
      `${invalidCount} saved cruise record${invalidCount === 1 ? "" : "s"} could not be loaded. ` +
      `${cruises.length} valid voyage${cruises.length === 1 ? " remains" : "s remain"} available. ` +
      "Saving is paused to protect the original data. Download a recovery copy, then remove the invalid records or replace the collection with an import.";
    elements.removeInvalidCruises.hidden = false;
  } else {
    elements.cruiseRecoveryMessage.textContent =
      `Saved cruise data could not be read${issue.error ? `: ${issue.error}` : ""}. ` +
      "Saving is paused to protect it. Download the original data, then use Replace saved voyages with a valid backup to recover.";
    elements.removeInvalidCruises.hidden = true;
  }
  elements.downloadCruiseRecovery.hidden = issue.raw === null;
}

function downloadRawCruiseData() {
  if (rawSavedCruiseData === null) {
    showStatus("The original saved cruise data could not be read, so a recovery download is unavailable.", "error");
    return false;
  }
  const url = URL.createObjectURL(new Blob([rawSavedCruiseData], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = CRUISE_RECOVERY_FILENAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function saveAfterResolvingCruiseData(nextCruises, importedDestinations = [], importedCoordinates = {}) {
  if (!cruiseStorageIssue) {
    return saveCruises(nextCruises, importedDestinations, importedCoordinates);
  }
  if (!downloadRawCruiseData()) return false;
  if (!window.confirm(
    "The original saved cruise data has been downloaded. Replace the collection with this validated data?"
  )) return false;

  const saved = saveCruises(nextCruises, importedDestinations, importedCoordinates, true);
  if (saved) {
    cruiseStorageIssue = null;
    rawSavedCruiseData = null;
    renderCruises();
  }
  return saved;
}

function normalizeCruise(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("A cruise entry must be an object.");
  }

  const cruise = {};
  for (const field of CRUISE_FIELDS) {
    const value = source[field];
    if (field === "balancePaid") {
      cruise[field] = value == null ? false : value;
    } else if (field === "balancePaidDate") {
      cruise[field] = value == null || value === "" ? null : value;
    } else if (["nights", "price_per_person"].includes(field)) {
      cruise[field] = Number(value);
    } else if (field === "deposit_paid") {
      cruise[field] = value === "" || value == null ? "" : Number(value);
    } else if (field === "remaining_balance") {
      cruise[field] = "";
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

  const optionalFields = [
    "status", "balancePaid", "balancePaidDate", "cabin_number", "stateroom_category",
    "cabin_location", "cabin_position", "itinerary", "total_onboard_spend",
    "promo_notes", "deposit_paid", "remaining_balance", "map_url", "return_date"
  ];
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
  if (cruise.deposit_paid !== "" && (!Number.isFinite(cruise.deposit_paid) || cruise.deposit_paid < 0)) {
    throw new Error("Deposit paid must be zero or a positive number.");
  }
  if (typeof cruise.balancePaid !== "boolean") {
    throw new Error("Balance paid in full must be true or false.");
  }
  if (cruise.balancePaidDate !== null &&
    (typeof cruise.balancePaidDate !== "string" || !isValidDate(cruise.balancePaidDate))) {
    throw new Error("Date paid must use YYYY-MM-DD.");
  }
  if (!cruise.balancePaid) cruise.balancePaidDate = null;
  cruise.status = source.status || "upcoming";
  if (!["completed", "upcoming", "potential"].includes(cruise.status)) {
    throw new Error("Cruise status must be completed, upcoming, or potential.");
  }
  if (cruise.map_url) {
    let mapUrl;
    try {
      mapUrl = new URL(cruise.map_url);
    } catch {
      throw new Error("CruiseGlobe map URL must be a valid web address.");
    }
    if (!["https:", "http:"].includes(mapUrl.protocol)) {
      throw new Error("CruiseGlobe map URL must use HTTP or HTTPS.");
    }
    cruise.map_url = mapUrl.href;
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
  if (cruise.stateroom_category &&
    !["Q6 Queens Suite", "Q5 Queens Suite", "Q4 Penthouse", "Q3 Penthouse"].includes(cruise.stateroom_category)) {
    throw new Error("Stateroom category is not valid.");
  }
  if (!isValidDate(cruise.departure_date)) {
    throw new Error("Departure date must use YYYY-MM-DD.");
  }
  cruise.return_date = calculateReturnDate(cruise.departure_date, cruise.nights);
  const totalRoomCost = Math.round(cruise.price_per_person * 200) / 100;
  if (!Number.isFinite(totalRoomCost)) {
    throw new Error("The total stateroom cost must be a finite amount.");
  }
  const depositPaid = cruise.deposit_paid === "" ? 0 : cruise.deposit_paid;
  if (depositPaid > totalRoomCost) {
    throw new Error("Deposit paid cannot exceed the total two-person stateroom cost.");
  }
  cruise.remaining_balance = cruise.balancePaid
    ? 0
    : Math.round((totalRoomCost - depositPaid) * 100) / 100;
  cruise.balance_due_date = getBalanceDueDate(cruise.departure_date);
  cruise.days_to_go = cruise.status === "upcoming" ? getDaysToGo(cruise.departure_date) : null;
  const dateAdded = isValidTimestamp(source.date_added) ? source.date_added : new Date().toISOString();
  const priceHistory = source.priceHistory == null
    ? []
    : normalizePriceHistory(source.priceHistory);
  if (!priceHistory.length) {
    priceHistory.push({
      date: dateAdded.slice(0, 10),
      pricePerPerson: Math.round(cruise.price_per_person * 100) / 100
    });
  }
  const currentFare = Math.round(cruise.price_per_person * 100) / 100;
  if (priceHistory.at(-1).pricePerPerson !== currentFare) {
    priceHistory.push({ date: getTodayIsoDate(), pricePerPerson: currentFare });
  }
  return {
    ...cruise,
    currency: "GBP",
    priceHistory,
    id: typeof source.id === "string" && source.id ? source.id : createId(),
    date_added: dateAdded,
    updatedAt: isValidTimestamp(source.updatedAt) ? source.updatedAt : dateAdded,
    total_room_cost: totalRoomCost,
    cost_per_night_total: totalRoomCost / cruise.nights,
    cost_per_night_pp: cruise.price_per_person / cruise.nights
  };
}

function getDaysToGo(departureDate) {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const departureUtc = Date.parse(`${departureDate}T00:00:00Z`);
  return Math.round((departureUtc - todayUtc) / 86_400_000);
}

function calculateReturnDate(departureDate, nights) {
  if (!isValidDate(departureDate) || !Number.isSafeInteger(nights) || nights < 1) return "";
  const date = new Date(`${departureDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + nights);
  return date.toISOString().slice(0, 10);
}

function formatCruiseStatus(status) {
  return status === "upcoming" ? "Booked" : status[0].toUpperCase() + status.slice(1);
}

function getCruiseHistoryStats() {
  const eligibleCruises = cruises
    .filter((cruise) => cruise.status !== "potential")
    .sort((a, b) =>
      a.departure_date.localeCompare(b.departure_date) ||
      a.date_added.localeCompare(b.date_added) ||
      a.id.localeCompare(b.id)
    );
  const stats = new Map();
  let totalNights = 0;
  let totalCost = 0;

  eligibleCruises.forEach((cruise, index) => {
    totalNights += cruise.nights;
    totalCost += cruise.total_room_cost;
    stats.set(cruise.id, {
      cruiseNumber: index + 1,
      totalNights,
      averageCostPerNight: totalCost / totalNights
    });
  });
  return stats;
}

function formatOrdinal(value) {
  const remainder = value % 100;
  const suffix = remainder >= 11 && remainder <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[value % 10] ?? "th");
  return `${value}${suffix}`;
}

function getBalanceDueDate(departureDate) {
  const date = new Date(`${departureDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 120);
  return date.toISOString().slice(0, 10);
}

function getDaysUntilDate(dateValue) {
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const targetUtc = Date.parse(`${dateValue}T00:00:00Z`);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

function formatBalanceDate(value) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatPounds(value) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(value);
}

function renderBalanceDueStrip() {
  const outstandingBalances = cruises
    .filter((cruise) =>
      ["upcoming", "completed"].includes(cruise.status) &&
      !cruise.balancePaid && cruise.remaining_balance > 0
    )
    .map((cruise) => {
      const dueDate = getBalanceDueDate(cruise.departure_date);
      return { cruise, dueDate, daysUntilDue: getDaysUntilDate(dueDate) };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const nextBalance = outstandingBalances[0];
  balanceDueCruise = nextBalance?.cruise ?? null;
  if (!nextBalance) {
    elements.balanceDueStrip.hidden = true;
    return;
  }

  const { cruise, dueDate, daysUntilDue } = nextBalance;
  const amount = formatPounds(cruise.remaining_balance);
  const voyage = `${cruise.ship} (${cruise.departure_port} → ${cruise.arrival_port})`;
  let message;
  if (daysUntilDue < 0) {
    const overdueDays = Math.abs(daysUntilDue);
    message = `Balance overdue by ${overdueDays} ${overdueDays === 1 ? "day" : "days"}: ${amount} for ${voyage} — was due ${formatBalanceDate(dueDate)}`;
  } else if (daysUntilDue === 0) {
    message = `Balance due today: ${amount} for ${voyage} — due ${formatBalanceDate(dueDate)}`;
  } else {
    message = `Next balance due: ${amount} for ${voyage} in ${daysUntilDue} ${daysUntilDue === 1 ? "day" : "days"} — due ${formatBalanceDate(dueDate)}`;
  }
  elements.balanceDueMessage.textContent = message;
  elements.balanceDueStrip.dataset.urgency = daysUntilDue > 60
    ? "neutral"
    : daysUntilDue >= 30
      ? "approaching"
      : "urgent";
  elements.balanceDueStrip.hidden = false;
}

function escapeIcsText(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function foldIcsLine(line) {
  const folded = [];
  const encoder = new TextEncoder();
  let current = "";
  let byteLength = 0;
  for (const character of line) {
    const characterBytes = encoder.encode(character).length;
    if (byteLength + characterBytes > 75) {
      folded.push(current);
      current = " ";
      byteLength = 1;
    }
    current += character;
    byteLength += characterBytes;
  }
  folded.push(current);
  return folded.join("\r\n");
}

function formatIcsTimestamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function downloadBalanceReminder(cruise) {
  const dueDate = getBalanceDueDate(cruise.departure_date);
  const dueDateCompact = dueDate.replaceAll("-", "");
  const endDate = new Date(`${dueDate}T00:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() + 1);
  const endDateCompact = endDate.toISOString().slice(0, 10).replaceAll("-", "");
  const cabinDetails = [
    cruise.stateroom_category ? `Cabin category: ${cruise.stateroom_category}` : "",
    cruise.cabin_number ? `Cabin number: ${cruise.cabin_number}` : ""
  ].filter(Boolean);
  const description = [
    `Departure port: ${cruise.departure_port}`,
    `Arrival port: ${cruise.arrival_port}`,
    `Departure date: ${formatBalanceDate(cruise.departure_date)}`,
    ...cabinDetails,
    `Total fare: ${formatPounds(cruise.total_room_cost)}`,
    `Deposit paid: ${cruise.deposit_paid === "" ? "Not recorded" : formatPounds(cruise.deposit_paid)}`,
    `Remaining balance: ${formatPounds(cruise.remaining_balance)}`
  ].join("\n");
  const uid = `${globalThis.crypto?.randomUUID?.() ?? `balance-${Date.now()}-${Math.random().toString(36).slice(2)}`}@cunard-queens-grill-tracker`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cunard Queens Grill Tracker//Balance Reminder//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatIcsTimestamp()}`,
    `DTSTART;VALUE=DATE:${dueDateCompact}`,
    `DTEND;VALUE=DATE:${endDateCompact}`,
    `SUMMARY:${escapeIcsText(`Cunard Balance Due: ${formatPounds(cruise.remaining_balance)} — ${cruise.ship}`)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Balance due in 14 days",
    "TRIGGER:-P14D",
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Balance due in 3 days",
    "TRIGGER:-P3D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const calendar = `${lines.map(foldIcsLine).join("\r\n")}\r\n`;
  const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  const knownShipSlugs = {
    "Queen Mary 2": "qm2",
    "Queen Victoria": "qv",
    "Queen Elizabeth": "qe",
    "Queen Anne": "qa"
  };
  const shipSlug = Object.hasOwn(knownShipSlugs, cruise.ship)
    ? knownShipSlugs[cruise.ship]
    : cruise.ship.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ship";
  link.href = url;
  link.download = `cunard-balance-due-${shipSlug}-${dueDate}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  if (!count) return;

  const departureDay = document.createElement("div");
  departureDay.className = "itinerary-entry itinerary-embarkation";
  const departureLabel = document.createElement("span");
  departureLabel.textContent = `Day 1${isValidDate(elements.editForm.elements.namedItem("departure_date").value)
    ? ` · ${formatDate(elements.editForm.elements.namedItem("departure_date").value)}`
    : ""}`;
  const departureDestination = document.createElement("strong");
  departureDestination.textContent = elements.editForm.elements.namedItem("departure_port").value.trim() || "Departure port";
  departureDay.append(departureLabel, departureDestination);
  elements.itineraryFields.append(departureDay);

  for (let index = 0; index < count; index += 1) {
    const label = document.createElement("label");
    label.className = "itinerary-entry";
    const day = document.createElement("span");
    day.textContent = getItineraryDayLabel(index);
    const select = document.createElement("select");
    select.className = "text-input";
    select.name = "itinerary";
    select.setAttribute("aria-label", `Day ${index + 2} destination`);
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

function updateReturnDateFromDuration() {
  const departureDate = elements.editForm.elements.namedItem("departure_date").value;
  const nights = Number(elements.editForm.elements.namedItem("nights").value);
  elements.editForm.elements.namedItem("return_date").value = calculateReturnDate(departureDate, nights);
  renderItineraryFields();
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
  const day = `Day ${index + 2}`;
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

function getFilteredCruises() {
  return cruises.filter((cruise) =>
    (elements.shipFilter.value === "all" || cruise.ship === elements.shipFilter.value) &&
    (elements.statusFilter.value === "all" || cruise.status === elements.statusFilter.value)
  );
}

function renderCruiseMap() {
  if (elements.mapPanel.hidden) return;
  cruiseMap.render(getFilteredCruises(), destinationCoordinates).catch((error) => {
    console.error("Could not render the cruise map:", error);
    showStatus(`Could not render the cruise map: ${error.message}`, "error");
  });
}

function renderCruises() {
  renderBackupStatus();
  renderCruiseRecoveryNotice();
  const filtered = getFilteredCruises();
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
  const cruiseHistoryStats = getCruiseHistoryStats();
  elements.list.replaceChildren(...filtered.map((cruise) =>
    createCruiseCard(cruise, cruiseHistoryStats.get(cruise.id))
  ));
  renderBalanceDueStrip();
  renderCruiseCalendar();
  renderSettingsDestinations();
  elements.mapStatusFilter.value = elements.statusFilter.value;
  elements.mapShipFilter.value = elements.shipFilter.value;
  renderCruiseMap();
  elements.empty.hidden = cruises.length > 0;
  elements.list.hidden = filtered.length === 0;
  if (cruises.length > 0 && filtered.length === 0) {
    elements.empty.hidden = false;
    elements.empty.querySelector("h3").textContent = "No matching voyages";
    elements.empty.querySelector("p").textContent = "Choose different ship or status filters to see your saved cruises.";
    elements.empty.querySelector("#empty-manual-button").hidden = true;
  } else {
    elements.empty.querySelector("h3").textContent = "A voyage worth keeping";
    elements.empty.querySelector("p").textContent = "Enter the details of a Queens Grill voyage and compare your saved fares here.";
    elements.empty.querySelector("#empty-manual-button").hidden = false;
  }
}

function renderCruiseCalendar() {
  const sortedCruises = [...cruises].sort((a, b) =>
    a.departure_date.localeCompare(b.departure_date) || a.ship.localeCompare(b.ship)
  );
  elements.calendarCruises.replaceChildren(...sortedCruises.map(createCalendarCruise));
  elements.calendarEmpty.hidden = sortedCruises.length > 0;
  elements.calendarPrintButton.disabled = sortedCruises.length === 0;
}

function createCalendarCruise(cruise) {
  const section = document.createElement("section");
  section.className = "calendar-cruise";

  const heading = document.createElement("header");
  heading.className = "calendar-cruise-heading";
  const title = document.createElement("h3");
  title.textContent = cruise.ship;
  const duration = document.createElement("span");
  duration.className = "calendar-duration";
  duration.textContent = `${cruise.nights} ${cruise.nights === 1 ? "night" : "nights"}`;
  title.append(" ", duration);
  const dateRange = document.createElement("p");
  dateRange.className = "calendar-date-range";
  dateRange.textContent = `${formatDate(cruise.departure_date)} – ${formatDate(cruise.return_date)}`;
  heading.append(title, dateRange);

  const details = document.createElement("dl");
  details.className = "calendar-details";
  const status = formatCruiseStatus(cruise.status);
  for (const [labelText, valueText] of [
    ["Status", status],
    ["Cabin number", cruise.cabin_number || "Not recorded"],
    ["Stateroom Category", cruise.stateroom_category || "Not recorded"],
    ["Cabin position", cruise.cabin_position || "Not recorded"],
    ["Cabin location", cruise.cabin_location || "Not recorded"],
    ...(cruise.status === "upcoming" ? [["Cruise timing", formatCruiseTiming(cruise)]] : [])
  ]) {
    const item = document.createElement("div");
    const label = document.createElement("dt");
    label.textContent = labelText;
    const value = document.createElement("dd");
    value.textContent = valueText;
    item.append(label, value);
    details.append(item);
  }

  const days = document.createElement("ol");
  days.className = "calendar-days";
  days.setAttribute("aria-label", `${cruise.ship}, ${cruise.nights} nights daily destinations`);
  const date = new Date(`${cruise.departure_date}T12:00:00Z`);
  for (let dayIndex = 0; dayIndex <= cruise.nights; dayIndex += 1) {
    const dateValue = date.toISOString().slice(0, 10);
    const destination = dayIndex === 0
      ? cruise.departure_port
      : cruise.itinerary[dayIndex - 1] ?? cruise.arrival_port;
    const item = document.createElement("li");
    const day = document.createElement("span");
    day.className = "calendar-day-number";
    day.textContent = `Day ${dayIndex + 1}`;
    const time = document.createElement("time");
    time.dateTime = dateValue;
    time.textContent = formatDate(dateValue);
    const stop = document.createElement("span");
    stop.textContent = destination;
    item.append(day, time, stop);
    days.append(item);
    date.setUTCDate(date.getUTCDate() + 1);
  }

  section.append(heading, details, days);
  return section;
}

function renderPriceHistory(card, cruise) {
  const history = cruise.priceHistory;
  const first = history[0];
  const last = history.at(-1);
  const difference = cruise.price_per_person - first.pricePerPerson;
  const percentage = difference / first.pricePerPerson * 100;
  const sign = difference > 0 ? "+" : "";
  const change = `${sign}${formatMoney(difference, cruise.currency)} (${sign}${percentage.toFixed(1)}%)`;
  card.querySelector(".price-history-change").textContent =
    history.length > 1
      ? `Since ${formatMoney(first.pricePerPerson, cruise.currency)} on ${formatDate(first.date)}: ${change}`
      : `First recorded at ${formatMoney(first.pricePerPerson, cruise.currency)}`;

  const chart = card.querySelector(".price-history-chart");
  chart.setAttribute("aria-label",
    `Price per person changed from ${formatMoney(first.pricePerPerson, cruise.currency)} on ${formatDate(first.date)} ` +
    `to ${formatMoney(last.pricePerPerson, cruise.currency)} on ${formatDate(last.date)}.`);
  const width = 320;
  const height = 58;
  const padding = 8;
  const prices = history.map((entry) => entry.pricePerPerson);
  const minimumPrice = Math.min(...prices);
  const maximumPrice = Math.max(...prices);
  const firstDate = Date.parse(`${first.date}T00:00:00Z`);
  const lastDate = Date.parse(`${last.date}T00:00:00Z`);
  const dateRange = lastDate - firstDate;
  const priceRange = maximumPrice - minimumPrice;
  const points = history.map((entry, index) => {
    const timestamp = Date.parse(`${entry.date}T00:00:00Z`);
    const progress = dateRange > 0
      ? (timestamp - firstDate) / dateRange
      : history.length > 1 ? index / (history.length - 1) : 0.5;
    const x = padding + progress * (width - padding * 2);
    const y = priceRange > 0
      ? height - padding - ((entry.pricePerPerson - minimumPrice) / priceRange) * (height - padding * 2)
      : height / 2;
    return { x, y };
  });

  chart.replaceChildren();
  if (points.length > 1) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    line.setAttribute("class", "price-history-line");
    line.setAttribute("points", points.map(({ x, y }) => `${x},${y}`).join(" "));
    chart.append(line);
  }
  for (const { x, y } of points) {
    const point = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    point.setAttribute("class", "price-history-point");
    point.setAttribute("cx", String(x));
    point.setAttribute("cy", String(y));
    point.setAttribute("r", "3");
    chart.append(point);
  }

  const dates = card.querySelector(".price-history-dates");
  const firstLabel = document.createElement("span");
  firstLabel.textContent = `First · ${formatDate(first.date)}`;
  const lastLabel = document.createElement("span");
  lastLabel.textContent = history.length > 1 ? `Latest · ${formatDate(last.date)}` : "Initial fare";
  dates.replaceChildren(firstLabel, lastLabel);
}

function createCruiseCard(cruise, historyStats) {
  const card = document.createElement("article");
  card.className = "cruise-card";
  card.dataset.cruiseId = cruise.id;
  card.innerHTML = `
    <div class="card-top">
      <div>
        <img class="ship-image" alt="" loading="lazy" decoding="async">
        <span class="ship-label"></span>
        <p class="cruise-number"></p>
      </div>
      <div class="card-actions">
        <button type="button" class="map-button">Map</button>
        <button type="button" class="save-pdf-button">Save as PDF</button>
        <button type="button" class="edit-button">Edit</button>
        <button type="button" class="delete-button">Delete</button>
      </div>
    </div>
    <div class="card-body">
      <h3 class="card-destination"></h3>
      <div class="itinerary">
        <div><span class="itinerary-label">Departs</span><strong class="departure-date"></strong><small class="departure-port"></small></div>
        <div><span class="itinerary-label">Returns</span><strong class="return-date"></strong><small class="arrival-port"></small></div>
        <div class="days-to-go-field" hidden><span class="itinerary-label">Cruise timing</span><strong class="days-to-go"></strong></div>
      </div>
      <div class="itinerary-summary">
        <span class="metric-label">Itinerary</span>
        <ol class="itinerary-days"></ol>
      </div>
      <div class="cabin-details">
        <div><span class="metric-label">Cabin number</span><strong class="cabin-number"></strong></div>
        <div><span class="metric-label">Stateroom Category</span><strong class="stateroom-category"></strong></div>
        <div><span class="metric-label">Cabin location</span><strong class="cabin-location"></strong></div>
        <div><span class="metric-label">Cabin position</span><strong class="cabin-position"></strong></div>
      </div>
      <div class="card-metrics">
        <div><span class="metric-label">Status</span><span class="metric-value cruise-status"></span></div>
        <div><span class="metric-label">Duration</span><span class="metric-value nights"></span></div>
        <div><span class="metric-label">Price per person</span><span class="metric-value price-pp"></span></div>
        <div><span class="metric-label">Total suite</span><span class="metric-value total-price"></span></div>
        <div><span class="metric-label">Total onboard spend</span><span class="metric-value onboard-spend"></span></div>
        <div><span class="metric-label">Deposit paid</span><span class="metric-value deposit-paid"></span></div>
        <div><span class="metric-label">Remaining balance</span><span class="metric-value remaining-balance"></span></div>
        <div><span class="metric-label">Balance due</span><span class="metric-value balance-due-date"></span></div>
        <div class="metric-highlight"><span class="metric-label">Per night · suite</span><span class="metric-value nightly-total"></span></div>
        <div class="history-metric" hidden><span class="metric-label">Cruise number</span><span class="metric-value history-cruise-number"></span></div>
        <div class="history-metric" hidden><span class="metric-label">Nights onboard</span><span class="metric-value history-nights"></span></div>
        <div class="history-metric" hidden><span class="metric-label">Average cost per night</span><span class="metric-value history-average"></span></div>
      </div>
      <section class="price-history" aria-label="Price history">
        <div class="price-history-heading">
          <span class="metric-label">Price per person history</span>
          <strong class="price-history-change"></strong>
        </div>
        <svg class="price-history-chart" viewBox="0 0 320 58" role="img"></svg>
        <div class="price-history-dates"></div>
      </section>
      <div class="balance-payment-controls" hidden>
        <span class="balance-paid-badge"></span>
        <button type="button" class="balance-payment-undo">Undo</button>
      </div>
      <button type="button" class="mark-balance-paid-button" hidden>Mark balance paid</button>
      <button type="button" class="mark-completed-button" hidden>Mark completed</button>
      <p class="promo-notes" hidden></p>
    </div>
    <div class="card-foot"><span class="price-basis">Queens Grill · 2 guests</span><span class="added-date"></span></div>
  `;

  const putText = (selector, value) => { card.querySelector(selector).textContent = value; };
  const shipImage = card.querySelector(".ship-image");
  if (Object.hasOwn(SHIP_IMAGES, cruise.ship)) {
    shipImage.src = SHIP_IMAGES[cruise.ship];
    shipImage.alt = cruise.ship;
    card.querySelector(".ship-label").hidden = true;
  } else {
    shipImage.hidden = true;
    putText(".ship-label", cruise.ship);
  }
  putText(".cruise-number", cruise.cruise_number);
  putText(".card-destination", cruise.destination);
  putText(".departure-date", formatDate(cruise.departure_date));
  putText(".departure-port", cruise.departure_port);
  putText(".return-date", formatDate(cruise.return_date));
  putText(".arrival-port", cruise.arrival_port);
  const daysToGoField = card.querySelector(".days-to-go-field");
  if (cruise.status === "upcoming") {
    putText(".days-to-go", formatCruiseTiming(cruise));
    daysToGoField.hidden = false;
  }
  const markCompletedButton = card.querySelector(".mark-completed-button");
  markCompletedButton.hidden = cruise.status !== "upcoming" || cruise.return_date >= getTodayIsoDate();
  putText(".cruise-status", formatCruiseStatus(cruise.status));
  putText(".cabin-number", cruise.cabin_number || "Not recorded");
  putText(".stateroom-category", cruise.stateroom_category || "Not recorded");
  putText(".cabin-location", cruise.cabin_location || "Not recorded");
  putText(".cabin-position", cruise.cabin_position || "Not recorded");
  const itinerary = card.querySelector(".itinerary-days");
  const departureItem = document.createElement("li");
  const departureDay = document.createElement("span");
  departureDay.textContent = `Day 1 · ${formatDate(cruise.departure_date)}`;
  const departureStop = document.createElement("strong");
  departureStop.textContent = cruise.departure_port;
  departureItem.append(departureDay, departureStop);
  itinerary.append(departureItem);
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
  putText(".deposit-paid", cruise.deposit_paid === "" ? "Not recorded" : formatMoney(cruise.deposit_paid, cruise.currency));
  putText(".remaining-balance", cruise.remaining_balance === "" ? "Not recorded" : formatMoney(cruise.remaining_balance, cruise.currency));
  putText(".balance-due-date", formatDate(cruise.balance_due_date));
  putText(".nightly-total", formatMoney(cruise.cost_per_night_total, cruise.currency));
  renderPriceHistory(card, cruise);
  const paidControls = card.querySelector(".balance-payment-controls");
  const markPaidButton = card.querySelector(".mark-balance-paid-button");
  const balanceTrackedStatus = ["upcoming", "completed"].includes(cruise.status);
  if (balanceTrackedStatus && cruise.balancePaid) {
    putText(".balance-paid-badge", cruise.balancePaidDate
      ? `Paid in full · ${formatDate(cruise.balancePaidDate)}`
      : "Paid in full");
    paidControls.hidden = false;
  } else if (balanceTrackedStatus && cruise.remaining_balance > 0) {
    markPaidButton.hidden = false;
  }
  if (historyStats) {
    const historyMetrics = card.querySelectorAll(".history-metric");
    historyMetrics.forEach((metric) => { metric.hidden = false; });
    putText(".history-cruise-number", formatOrdinal(historyStats.cruiseNumber));
    putText(".history-nights", `${historyStats.totalNights} ${historyStats.totalNights === 1 ? "night" : "nights"}`);
    putText(".history-average", formatMoney(historyStats.averageCostPerNight, cruise.currency));
  }
  putText(".added-date", `Added ${formatDate(cruise.date_added.slice(0, 10))}`);

  const promo = card.querySelector(".promo-notes");
  if (cruise.promo_notes) {
    promo.textContent = cruise.promo_notes;
    promo.hidden = false;
  }

  card.querySelector(".edit-button").addEventListener("click", () => openEditor(cruise));
  card.querySelector(".map-button").addEventListener("click", () => {
    if (!cruise.map_url) {
      showStatus(`Add a CruiseGlobe map URL to ${cruise.cruise_number} first.`, "info");
      openEditor(cruise);
      return;
    }
    window.open(cruise.map_url, "_blank", "noopener,noreferrer");
  });
  card.querySelector(".save-pdf-button").addEventListener("click", () => downloadCruisePdf(cruise));
  card.querySelector(".delete-button").addEventListener("click", () => {
    if (window.confirm(`Delete ${cruise.cruise_number} from your saved voyages?`)) {
      if (saveCruises(cruises.filter((item) => item.id !== cruise.id))) {
        showStatus(`${cruise.cruise_number} was deleted.`, "success");
      }
    }
  });
  markPaidButton.addEventListener("click", () => markCruiseBalancePaid(cruise));
  markCompletedButton.addEventListener("click", () => markCruiseCompleted(cruise));
  card.querySelector(".balance-payment-undo").addEventListener("click", () => undoCruiseBalancePaid(cruise));
  return card;
}

elements.balanceDueView.addEventListener("click", () => {
  if (!balanceDueCruise) return;
  elements.statusFilter.value = balanceDueCruise.status;
  elements.mapStatusFilter.value = balanceDueCruise.status;
  elements.shipFilter.value = "all";
  renderCruises();
  activateCollectionTab(elements.cruisesTab);
  const card = [...elements.list.querySelectorAll(".cruise-card")]
    .find((item) => item.dataset.cruiseId === balanceDueCruise.id);
  if (!card) return;
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  card.classList.remove("balance-card-highlight");
  void card.offsetWidth;
  card.classList.add("balance-card-highlight");
  window.setTimeout(() => card.classList.remove("balance-card-highlight"), 1800);
});

elements.balanceDueReminder.addEventListener("click", () => {
  if (balanceDueCruise) downloadBalanceReminder(balanceDueCruise);
});

elements.balanceDueMarkPaid.addEventListener("click", () => {
  if (balanceDueCruise) markCruiseBalancePaid(balanceDueCruise);
});

function getTodayIsoDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function saveCruiseBalancePayment(cruise, balancePaid, balancePaidDate) {
  const updated = normalizeCruise({ ...cruise, balancePaid, balancePaidDate, updatedAt: new Date().toISOString() });
  return saveCruises(cruises.map((item) => item.id === cruise.id ? updated : item));
}

function markCruiseCompleted(cruise) {
  if (cruise.status !== "upcoming" || cruise.return_date >= getTodayIsoDate()) return;
  const outstandingNote = !cruise.balancePaid && cruise.remaining_balance > 0
    ? ` Its ${formatPounds(cruise.remaining_balance)} outstanding balance will remain on the balance strip until paid.`
    : "";
  if (!window.confirm(`Mark ${cruise.cruise_number} as Completed?${outstandingNote}`)) return;
  const updated = normalizeCruise({
    ...cruise,
    status: "completed",
    updatedAt: new Date().toISOString()
  });
  if (saveCruises(cruises.map((item) => item.id === cruise.id ? updated : item))) {
    if (elements.statusFilter.value === "upcoming") {
      elements.statusFilter.value = "completed";
      elements.mapStatusFilter.value = "completed";
      renderCruises();
    }
    showStatus(`${cruise.cruise_number} was marked Completed.`, "success");
  }
}

function markCruiseBalancePaid(cruise) {
  if (cruise.balancePaid || cruise.remaining_balance <= 0) return;
  if (!window.confirm(`Mark the remaining ${formatPounds(cruise.remaining_balance)} for ${cruise.ship} as paid in full?`)) {
    return;
  }
  saveCruiseBalancePayment(cruise, true, getTodayIsoDate());
}

function undoCruiseBalancePaid(cruise) {
  if (!cruise.balancePaid) return;
  saveCruiseBalancePayment(cruise, false, null);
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

function renderSettingsDestinations() {
  elements.settingsDestinations.replaceChildren();
  if (!destinations.length) {
    const empty = document.createElement("p");
    empty.className = "settings-empty";
    empty.textContent = "No destinations yet. Add one above to use it in an itinerary.";
    elements.settingsDestinations.append(empty);
    return;
  }
  for (const destination of destinations) {
    const row = document.createElement("div");
    row.className = "settings-destination-row";
    const name = document.createElement("span");
    const coordinates = destinationCoordinates[destination];
    name.textContent = coordinates
      ? `${destination} · ${coordinates.lat}, ${coordinates.lon}`
      : destination;
    const actions = document.createElement("div");
    actions.className = "destination-actions";
    const edit = document.createElement("button");
    edit.className = "button button-outline";
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => openDestinationEditor(destination));
    const remove = document.createElement("button");
    remove.className = "button button-outline delete-button";
    remove.type = "button";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => {
      const usedBy = cruises.filter((cruise) =>
        cruise.arrival_port.toLocaleLowerCase() === destination.toLocaleLowerCase() ||
        cruise.itinerary.some((stop) => stop.toLocaleLowerCase() === destination.toLocaleLowerCase())
      ).length;
      const usageMessage = usedBy
        ? ` It is still used by ${usedBy} saved voyage${usedBy === 1 ? "" : "s"}; saved itineraries won't change, so it will reappear in the destination list after reload.`
        : "";
      if (!window.confirm(`Remove "${destination}" from your saved destinations?${usageMessage}`)) return;
      const nextCoordinates = Object.assign(Object.create(null), destinationCoordinates);
      delete nextCoordinates[destination];
      saveDestinations(destinations.filter((item) => item !== destination), nextCoordinates);
    });
    actions.append(edit, remove);
    row.append(name, actions);
    elements.settingsDestinations.append(row);
  }
}

function saveDestinations(nextDestinations, nextCoordinates = destinationCoordinates) {
  if (cruiseStorageIssue) {
    showStatus("Cruise data could not be fully loaded. Resolve the recovery warning before saving changes.", "error");
    return false;
  }
  const sorted = collectDestinations(nextDestinations, []);
  try {
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(sorted));
    localStorage.setItem(DESTINATION_COORDINATES_STORAGE_KEY, JSON.stringify(nextCoordinates));
    destinations = sorted;
    destinationCoordinates = nextCoordinates;
    renderSettingsDestinations();
    renderCruiseMap();
    return true;
  } catch (error) {
    showStatus(`Could not save your destination list: ${error.message}`, "error");
    return false;
  }
}

function openDestinationEditor(destination) {
  document.querySelector("#destination-edit-original").value = destination;
  document.querySelector("#destination-edit-name").value = destination;
  document.querySelector("#destination-edit-lat").value = destinationCoordinates[destination]?.lat ?? "";
  document.querySelector("#destination-edit-lon").value = destinationCoordinates[destination]?.lon ?? "";
  document.querySelector("#destination-edit-error").hidden = true;
  document.querySelector("#destination-edit-dialog").showModal();
}

function createCruisePdf(cruise) {
  const lines = [
    "CUNARD QUEENS GRILL - CRUISE DETAILS",
    "",
    `${cruise.ship} · ${cruise.destination}`,
    `Cruise ${cruise.cruise_number} · ${formatCruiseStatus(cruise.status)}`,
    `${formatDate(cruise.departure_date)} – ${formatDate(cruise.return_date)} · ${cruise.nights} nights`,
    `Departure: ${cruise.departure_port} · Return: ${cruise.arrival_port}`,
    ...(cruise.status === "upcoming" ? [`Cruise timing: ${formatCruiseTiming(cruise)}`] : []),
    `Stateroom Category: ${cruise.stateroom_category || "Not recorded"}`,
    `Price per person: ${formatMoney(cruise.price_per_person, cruise.currency)}`,
    `Deposit paid: ${cruise.deposit_paid === "" ? "Not recorded" : formatMoney(cruise.deposit_paid, cruise.currency)}`,
    `Remaining balance: ${formatMoney(cruise.remaining_balance, cruise.currency)}`,
    `Balance due: ${formatDate(cruise.balance_due_date)}`,
    ...(cruise.map_url ? [`Cruise map: ${cruise.map_url}`] : []),
    "",
    "Itinerary:",
    `Day 1 · ${formatDate(cruise.departure_date)}: ${cruise.departure_port}`,
    ...cruise.itinerary.map((stop, index) =>
      `${formatItineraryDayLabel(cruise.departure_date, cruise.return_date, cruise.nights, index)}: ${stop}`
    ),
    "",
    `Cabin: ${cruise.cabin_number || "Not recorded"} · ${cruise.cabin_location || "Location not recorded"} · ${cruise.cabin_position || "Position not recorded"}`,
    `Total suite: ${formatMoney(cruise.total_room_cost, cruise.currency)}`,
    `Total onboard spend: ${cruise.total_onboard_spend === "" ? "Not recorded" : formatMoney(cruise.total_onboard_spend, "USD")}`,
    ...(cruise.promo_notes ? ["", `Notes: ${cruise.promo_notes}`] : [])
  ];
  const pages = [];
  for (let index = 0; index < lines.length; index += 42) pages.push(lines.slice(index, index + 42));
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  ];
  const pageRefs = [];
  for (const pageLines of pages) {
    const pageNumber = objects.length + 1;
    const contentNumber = pageNumber + 1;
    pageRefs.push(`${pageNumber} 0 R`);
    const commands = ["BT", "/F1 10 Tf", "50 790 Td", "14 TL"];
    for (const line of pageLines) {
      const safeLine = line.normalize("NFKD")
        .replace(/[£]/g, "GBP ")
        .replace(/[€]/g, "EUR ")
        .replace(/[–—]/g, "-")
        .replace(/·/g, "|")
        .replace(/[^\x20-\x7e]/g, "?")
        .replaceAll("\\", "\\\\")
        .replaceAll("(", "\\(")
        .replaceAll(")", "\\)");
      commands.push(`(${safeLine}) Tj`, "T*");
    }
    commands.push("ET");
    const stream = commands.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNumber} 0 R >>`);
    objects.push(`<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pageRefs.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${offsets.length - 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

function downloadCruisePdf(cruise) {
  const pdf = createCruisePdf(cruise);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(pdf);
  link.download = `cunard-cruise-${cruise.cruise_number.replace(/[^a-z0-9-]/gi, "-")}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  showStatus(`PDF saved for ${cruise.cruise_number}.`, "success");
}

function openEditor(cruise) {
  elements.editError.hidden = true;
  document.querySelector("#edit-id").value = cruise?.id ?? "";
  document.querySelector("#edit-title").textContent = cruise ? "Edit cruise" : "Add cruise";
  const defaults = { departure_port: "Southampton", arrival_port: "Southampton", status: "upcoming" };
  elements.editForm.querySelector("[data-legacy-ship]")?.remove();
  if (cruise?.ship && !Object.hasOwn(SHIP_IMAGES, cruise.ship)) {
    const legacyShip = document.createElement("option");
    legacyShip.value = cruise.ship;
    legacyShip.textContent = cruise.ship;
    legacyShip.dataset.legacyShip = "";
    elements.editForm.elements.namedItem("ship").append(legacyShip);
  }
  for (const field of CRUISE_FIELDS) {
    if (field === "itinerary") continue;
    const input = elements.editForm.elements.namedItem(field);
    if (field === "balancePaid") {
      input.checked = cruise?.balancePaid ?? false;
      continue;
    }
    input.value = cruise?.[field] ?? defaults[field] ?? "";
  }
  const balancePaidDate = elements.editForm.elements.namedItem("balancePaidDate");
  balancePaidDate.disabled = !elements.editForm.elements.namedItem("balancePaid").checked;
  elements.editForm.elements.namedItem("return_date").value =
    calculateReturnDate(elements.editForm.elements.namedItem("departure_date").value,
      Number(elements.editForm.elements.namedItem("nights").value));
  updateRemainingBalance();
  renderItineraryFields(cruise?.itinerary ?? []);
  elements.editForm.elements.namedItem("balance_due_date").value = cruise?.balance_due_date ?? "";
  elements.editDialog.showModal();
}

function updateRemainingBalance() {
  const balancePaid = elements.editForm.elements.namedItem("balancePaid").checked;
  const balanceField = elements.editForm.elements.namedItem("remaining_balance");
  const price = Number(elements.editForm.elements.namedItem("price_per_person").value);
  const depositField = elements.editForm.elements.namedItem("deposit_paid");
  const depositValue = depositField.value;
  const deposit = depositValue === "" ? 0 : Number(depositValue);
  const totalRoomCost = Number.isFinite(price) && price > 0
    ? Math.round(price * 200) / 100
    : Number.NaN;
  depositField.max = Number.isFinite(totalRoomCost) ? totalRoomCost.toFixed(2) : "";
  depositField.setCustomValidity(
    Number.isFinite(deposit) && Number.isFinite(totalRoomCost) &&
      Math.round(deposit * 100) > Math.round(totalRoomCost * 100)
      ? "Deposit cannot exceed the total two-person stateroom cost."
      : ""
  );
  if (balancePaid) {
    balanceField.value = "0.00";
    return;
  }
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(deposit) || deposit < 0) {
    balanceField.value = "";
    return;
  }
  balanceField.value = (Math.round(price * 200 - deposit * 100) / 100).toFixed(2);
}

elements.manualAddButton.addEventListener("click", () => openEditor(null));
elements.emptyManualButton.addEventListener("click", () => openEditor(null));
elements.downloadCruiseRecovery.addEventListener("click", downloadRawCruiseData);
elements.removeInvalidCruises.addEventListener("click", () => {
  if (cruiseStorageIssue?.kind !== "invalid-records") return;
  const invalidCount = cruiseStorageIssue.invalidRecords.length;
  if (!downloadRawCruiseData()) return;
  if (!window.confirm(
    `A recovery copy of the original saved data has been downloaded. Remove ${invalidCount} invalid record${invalidCount === 1 ? "" : "s"} and keep the ${cruises.length} valid voyage${cruises.length === 1 ? "" : "s"}?`
  )) return;
  if (!saveCruises(cruises, [], {}, true)) return;
  cruiseStorageIssue = null;
  rawSavedCruiseData = null;
  renderCruises();
  showStatus(
    `Removed ${invalidCount} invalid cruise record${invalidCount === 1 ? "" : "s"}. The original data is available in the downloaded recovery copy.`,
    "success"
  );
});
elements.shipFilter.addEventListener("change", renderCruises);
elements.statusFilter.addEventListener("change", () => {
  elements.mapStatusFilter.value = elements.statusFilter.value;
  renderCruises();
});
elements.sortOrder.addEventListener("change", renderCruises);
elements.mapStatusFilter.addEventListener("change", () => {
  elements.statusFilter.value = elements.mapStatusFilter.value;
  renderCruises();
});
elements.mapShipFilter.addEventListener("change", () => {
  elements.shipFilter.value = elements.mapShipFilter.value;
  renderCruises();
});
elements.printButton.addEventListener("click", () => window.print());
elements.calendarPrintButton.addEventListener("click", () => window.print());

function activateCollectionTab(activeTab) {
  const tabsAndPanels = [
    [elements.cruisesTab, elements.cruisesPanel],
    [elements.calendarTab, elements.calendarPanel],
    [elements.mapTab, elements.mapPanel],
    [elements.settingsTab, elements.settingsPanel],
    [elements.helpTab, elements.helpPanel]
  ];
  for (const [tab, panel] of tabsAndPanels) {
    const isActive = tab === activeTab;
    panel.hidden = !isActive;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  }
  document.body.dataset.activePanel = activeTab.id.replace("-tab", "");
  if (activeTab === elements.mapTab) {
    elements.mapStatusFilter.value = elements.statusFilter.value;
    elements.mapShipFilter.value = elements.shipFilter.value;
    cruiseMap.invalidateSize(getFilteredCruises(), destinationCoordinates).catch((error) => {
      console.error("Could not initialize the cruise map:", error);
      showStatus(`Could not initialize the cruise map: ${error.message}`, "error");
    });
  }
}

elements.cruisesTab.addEventListener("click", () => activateCollectionTab(elements.cruisesTab));
elements.calendarTab.addEventListener("click", () => activateCollectionTab(elements.calendarTab));
elements.mapTab.addEventListener("click", () => activateCollectionTab(elements.mapTab));
elements.settingsTab.addEventListener("click", () => {
  activateCollectionTab(elements.settingsTab);
  renderSettingsDestinations();
});
elements.helpTab.addEventListener("click", () => activateCollectionTab(elements.helpTab));

elements.editForm.addEventListener("submit", (event) => {
  event.preventDefault();
  elements.editError.hidden = true;
  const formData = new FormData(elements.editForm);
  const source = Object.fromEntries(CRUISE_FIELDS
    .filter((field) => field !== "itinerary")
    .map((field) => [field, formData.get(field)]));
  source.balancePaid = formData.has("balancePaid");
  source.balancePaidDate = formData.get("balancePaidDate") || null;
  source.itinerary = getItineraryValues();
  const existingId = document.querySelector("#edit-id").value;
  const existing = cruises.find((cruise) => cruise.id === existingId);
  try {
    const updated = normalizeCruise({
      ...source,
      priceHistory: existing?.priceHistory,
      id: existing?.id,
      date_added: existing?.date_added,
      updatedAt: new Date().toISOString()
    });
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
elements.editForm.elements.namedItem("nights").addEventListener("input", updateReturnDateFromDuration);
elements.editForm.elements.namedItem("price_per_person").addEventListener("input", updateRemainingBalance);
elements.editForm.elements.namedItem("deposit_paid").addEventListener("input", updateRemainingBalance);
elements.editForm.elements.namedItem("balancePaid").addEventListener("change", (event) => {
  const checkbox = event.currentTarget;
  const paidDate = elements.editForm.elements.namedItem("balancePaidDate");
  paidDate.disabled = !checkbox.checked;
  if (!checkbox.checked) paidDate.value = "";
  updateRemainingBalance();
});
elements.editForm.elements.namedItem("departure_date").addEventListener("change", () => {
  const departureDate = elements.editForm.elements.namedItem("departure_date").value;
  elements.editForm.elements.namedItem("balance_due_date").value = isValidDate(departureDate)
    ? getBalanceDueDate(departureDate)
    : "";
  updateReturnDateFromDuration();
});
elements.editForm.elements.namedItem("departure_port").addEventListener("input", () => renderItineraryFields());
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
  if (!saveDestinations([...destinations, destination])) {
    elements.destinationError.textContent = "Could not save your destination. Check the message above for details.";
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

elements.settingsDestinationForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = elements.settingsNewDestination.value.trim();
  if (destinations.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    showStatus(`"${name}" is already in your destination list.`, "error");
    return;
  }
  if (saveDestinations([...destinations, name])) {
    elements.settingsDestinationForm.reset();
    showStatus(`"${name}" was added to your destinations.`, "success");
  }
});

const destinationEditForm = document.querySelector("#destination-edit-form");
const closeDestinationEdit = () => document.querySelector("#destination-edit-dialog").close();
destinationEditForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (cruiseStorageIssue) {
    showStatus("Cruise data could not be fully loaded. Resolve the recovery warning before saving changes.", "error");
    return;
  }
  const original = document.querySelector("#destination-edit-original").value;
  const name = document.querySelector("#destination-edit-name").value.trim();
  const latitude = document.querySelector("#destination-edit-lat").value.trim();
  const longitude = document.querySelector("#destination-edit-lon").value.trim();
  const error = document.querySelector("#destination-edit-error");
  error.hidden = true;
  if ((latitude === "") !== (longitude === "")) {
    error.textContent = "Enter both latitude and longitude, or leave both blank.";
    error.hidden = false;
    return;
  }
  let coordinates;
  if (latitude !== "") {
    try {
      coordinates = normalizeDestinationCoordinates({ [name]: { lat: latitude, lon: longitude } })[name];
    } catch (coordinateError) {
      error.textContent = coordinateError.message;
      error.hidden = false;
      return;
    }
  }
  if (destinations.some((item) => item !== original && item.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    error.textContent = "That destination already exists.";
    error.hidden = false;
    return;
  }
  const nextDestinations = destinations.map((item) => item === original ? name : item);
  const nextCruises = cruises.map((cruise) => {
    const updated = {
      ...cruise,
      destination: cruise.destination === original ? name : cruise.destination,
      departure_port: cruise.departure_port === original ? name : cruise.departure_port,
      arrival_port: cruise.arrival_port === original ? name : cruise.arrival_port,
      itinerary: cruise.itinerary.map((stop) => stop === original ? name : stop)
    };
    const changed = updated.destination !== cruise.destination ||
      updated.departure_port !== cruise.departure_port ||
      updated.arrival_port !== cruise.arrival_port ||
      updated.itinerary.some((stop, index) => stop !== cruise.itinerary[index]);
    return changed ? { ...updated, updatedAt: new Date().toISOString() } : updated;
  });
  const nextCoordinates = Object.assign(Object.create(null), destinationCoordinates);
  delete nextCoordinates[original];
  if (coordinates) nextCoordinates[name] = coordinates;
  try {
    localStorage.setItem(DESTINATIONS_STORAGE_KEY, JSON.stringify(collectDestinations(nextDestinations, [])));
    localStorage.setItem(DESTINATION_COORDINATES_STORAGE_KEY, JSON.stringify(nextCoordinates));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCruises));
    destinations = collectDestinations(nextDestinations, []);
    destinationCoordinates = nextCoordinates;
    cruises = nextCruises;
    renderCruises();
    closeDestinationEdit();
    showStatus(original === name
      ? `Coordinates updated for "${name}".`
      : `"${original}" was renamed to "${name}" in saved cruises and itineraries.`, "success");
  } catch (saveError) {
    error.textContent = `Could not save this destination: ${saveError.message}`;
    error.hidden = false;
  }
});
document.querySelector("#cancel-destination-edit-button").addEventListener("click", closeDestinationEdit);
document.querySelector("#close-destination-edit-button").addEventListener("click", closeDestinationEdit);

function createBackupContents() {
  return JSON.stringify({
    app: "cunard-queens-grill-tracker",
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    destinations,
    destination_coordinates: destinationCoordinates,
    cruises
  }, null, 2);
}

function downloadBackupContents(contents) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = BACKUP_FILENAME;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadBackupFallback(contents, reason) {
  try {
    downloadBackupContents(contents);
  } catch (error) {
    showStatus(`${reason} The backup download also failed: ${error.message}. Use Export JSON to try again.`, "error");
    return;
  }
  if (!recordBackupExport()) return;
  showStatus(`${reason} The JSON backup was downloaded instead.`, "info");
}

document.querySelector("#export-button").addEventListener("click", () => {
  if (cruiseStorageIssue) {
    if (downloadRawCruiseData()) {
      showStatus("Exported the untouched saved cruise data for recovery.", "success");
    }
    return;
  }
  downloadBackupContents(createBackupContents());
  if (!recordBackupExport()) return;
  showStatus(`Exported ${cruises.length} cruise${cruises.length === 1 ? "" : "s"}.`, "success");
});
elements.shareBackupButton.addEventListener("click", async () => {
  if (cruiseStorageIssue) {
    if (downloadRawCruiseData()) {
      showStatus("Saved a recovery copy by download; sharing is unavailable until cruise data is repaired.", "info");
    }
    return;
  }

  const contents = createBackupContents();
  let file = null;
  let canShareFile = false;
  if (typeof File === "function" && typeof navigator.share === "function" &&
    typeof navigator.canShare === "function") {
    file = new File([contents], BACKUP_FILENAME, { type: "application/json" });
    try {
      canShareFile = navigator.canShare({ files: [file] });
    } catch (error) {
      downloadBackupFallback(contents, `File sharing could not be checked: ${error.message}.`);
      return;
    }
  }
  if (!canShareFile) {
    downloadBackupFallback(contents, "File sharing is unavailable on this device.");
    return;
  }

  try {
    await navigator.share({
      files: [file],
      title: "Cunard Queens Grill Tracker backup"
    });
  } catch (error) {
    const permissionDenied = error.name === "NotAllowedError" || /permission|denied/i.test(error.message);
    if (error.name === "AbortError" && !permissionDenied) return;
    downloadBackupFallback(contents, `Could not share the backup${error.message ? `: ${error.message}` : ""}.`);
    return;
  }
  if (!recordBackupExport()) return;
  showStatus("Backup shared. Choose a storage destination in your device's share sheet.", "success");
});
document.querySelector("#import-button").addEventListener("click", () => {
  elements.importForm.reset();
  elements.importError.hidden = true;
  elements.importMergeOption.disabled = Boolean(cruiseStorageIssue);
  if (cruiseStorageIssue) {
    elements.importForm.querySelector('input[name="import-mode"][value="replace"]').checked = true;
  }
  resetImportPreview();
  elements.importDialog.showModal();
});
document.querySelector("#cancel-import-button").addEventListener("click", () => elements.importDialog.close());
document.querySelector("#close-import-button").addEventListener("click", () => elements.importDialog.close());
elements.importFile.addEventListener("change", async () => {
  const sequence = ++importPreviewSequence;
  const file = elements.importFile.files?.[0];
  pendingImport = null;
  elements.importError.hidden = true;
  clearImportPreviewDetails();
  elements.importPreview.hidden = false;
  elements.importPreviewSummary.textContent = file ? "Checking backup…" : "";
  elements.importConfirmButton.disabled = true;
  if (!file) {
    resetImportPreview();
    return;
  }

  try {
    const preview = createImportPreview(await file.text());
    if (sequence !== importPreviewSequence) return;
    pendingImport = preview;
    renderImportPreview();
  } catch (error) {
    if (sequence !== importPreviewSequence) return;
    elements.importError.textContent = `Import preview failed: ${error.message}`;
    elements.importError.hidden = false;
    elements.importPreviewSummary.textContent = "This backup cannot be imported.";
    elements.importConfirmButton.disabled = true;
  }
});
elements.importForm.addEventListener("change", (event) => {
  if (event.target.name === "import-mode" && pendingImport) renderImportPreview();
});
elements.importForm.addEventListener("submit", (event) => {
  event.preventDefault();
  elements.importError.hidden = true;
  if (!pendingImport || !pendingImport.importable.length) {
    elements.importError.textContent = "Select a backup containing at least one valid cruise.";
    elements.importError.hidden = false;
    return;
  }
  try {
    const mode = new FormData(elements.importForm).get("import-mode");
    if (cruiseStorageIssue && mode !== "replace") {
      elements.importError.textContent = "Saved cruise data has not been fully loaded. Only Replace saved voyages is available until it is recovered.";
      elements.importError.hidden = false;
      return;
    }
    const imported = mode === "replace"
      ? pendingImport.importable
      : pendingImport.diff.added.map((entry) => pendingImport.rows[entry.index].cruise)
        .concat(pendingImport.diff.updated.map((entry) => pendingImport.rows[entry.index].cruise));
    const importedCount = mode === "replace"
      ? imported.length
      : pendingImport.diff.added.length + pendingImport.diff.updated.length;
    const next = mode === "replace" ? imported : mergeCruises(cruises, pendingImport);
    const save = cruiseStorageIssue ? saveAfterResolvingCruiseData : saveCruises;
    if (!save(next, pendingImport.backup.destinations, pendingImport.importedCoordinates)) return;
    elements.importDialog.close();
    showStatus(`${importedCount} cruise${importedCount === 1 ? "" : "s"} imported (${mode === "replace" ? "replaced" : "merged"}).`, "success");
  } catch (error) {
    elements.importError.textContent = `Import failed: ${error.message}`;
    elements.importError.hidden = false;
  }
});

function resetImportPreview() {
  importPreviewSequence += 1;
  pendingImport = null;
  elements.importPreview.hidden = true;
  elements.importPreviewSummary.textContent = "";
  clearImportPreviewDetails();
  elements.importConfirmButton.disabled = true;
}

function clearImportPreviewDetails() {
  elements.importInvalidSummary.hidden = true;
  elements.importInvalidSummary.textContent = "";
  elements.importInvalidDetails.replaceChildren();
  elements.importConflictWarning.hidden = true;
  elements.importConflictWarning.textContent = "";
  elements.importConflictDetails.replaceChildren();
  elements.importReplaceSummary.hidden = true;
  elements.importReplaceSummary.textContent = "";
}

function createImportPreview(rawText) {
  const backup = detectAndMigrateBackup(rawText);
  const importedCoordinates = normalizeDestinationCoordinates(backup.destination_coordinates);
  const invalidRows = [];
  const rows = [];

  backup.cruises.forEach((record, sourceIndex) => {
    const validation = validateCruiseRecord(record, sourceIndex);
    if (!validation.valid) {
      invalidRows.push({ index: sourceIndex, errors: validation.errors });
      return;
    }
    try {
      rows.push({
        sourceIndex,
        normalized: validation.normalized,
        cruise: normalizeCruise(validation.normalized)
      });
    } catch (error) {
      invalidRows.push({ index: sourceIndex, errors: [error.message] });
    }
  });

  const diff = computeImportDiff(cruises, rows.map((row) => row.normalized));
  const invalidCandidateIndices = new Set(diff.invalid.map((entry) => entry.index));
  const duplicateCandidateIndices = new Set(
    diff.skipped.filter((entry) => entry.reason === "duplicate").map((entry) => entry.index)
  );
  const importable = rows
    .filter((_, index) => !invalidCandidateIndices.has(index) && !duplicateCandidateIndices.has(index))
    .map((row) => row.cruise);

  return { backup, importedCoordinates, invalidRows, rows, diff, importable };
}

function renderImportPreview() {
  const preview = pendingImport;
  if (!preview) return;
  const invalidRows = [
    ...preview.invalidRows,
    ...preview.diff.invalid.map((entry) => ({
      index: preview.rows[entry.index].sourceIndex,
      errors: entry.errors
    }))
  ];
  const counts = `${preview.diff.updated.length} updated, ${preview.diff.added.length} added, ${preview.diff.skipped.length} skipped`;
  elements.importPreview.hidden = false;
  elements.importPreviewSummary.textContent = invalidRows.length
    ? `${counts}, ${invalidRows.length} invalid.`
    : `${counts}.`;

  elements.importInvalidSummary.hidden = invalidRows.length === 0;
  elements.importInvalidSummary.textContent = invalidRows.length
    ? `${invalidRows.length} invalid row${invalidRows.length === 1 ? "" : "s"} will be ignored:`
    : "";
  elements.importInvalidDetails.replaceChildren();
  for (const invalid of invalidRows.slice(0, 5)) {
    const item = document.createElement("li");
    item.textContent = `Row ${invalid.index + 1}: ${invalid.errors.join(" ")}`;
    elements.importInvalidDetails.append(item);
  }
  if (invalidRows.length > 5) {
    const item = document.createElement("li");
    item.textContent = `${invalidRows.length - 5} more invalid row${invalidRows.length - 5 === 1 ? "" : "s"}.`;
    elements.importInvalidDetails.append(item);
  }

  const conflicts = preview.diff.conflicts;
  elements.importConflictWarning.hidden = conflicts.length === 0;
  elements.importConflictWarning.textContent = conflicts.length
    ? "Some local voyages have newer timestamps and will be overwritten by this import:"
    : "";
  elements.importConflictDetails.replaceChildren();
  for (const conflict of conflicts.slice(0, 5)) {
    const item = document.createElement("li");
    item.textContent = `${conflict.incoming.ship} — ${conflict.incoming.cruise_number || conflict.incoming.departure_date}`;
    elements.importConflictDetails.append(item);
  }
  if (conflicts.length > 5) {
    const item = document.createElement("li");
    item.textContent = `${conflicts.length - 5} more voyage${conflicts.length - 5 === 1 ? "" : "s"}.`;
    elements.importConflictDetails.append(item);
  }

  const mode = new FormData(elements.importForm).get("import-mode");
  elements.importMergeOption.disabled = Boolean(cruiseStorageIssue);
  elements.importReplaceSummary.hidden = mode !== "replace";
  elements.importReplaceSummary.textContent = mode === "replace"
    ? cruiseStorageIssue
      ? `Replace will overwrite the ${cruises.length} readable voyage${cruises.length === 1 ? "" : "s"} and unreadable saved data. The original data will be downloaded first.`
      : `Replace will overwrite ${cruises.length} existing voyage${cruises.length === 1 ? "" : "s"}.`
    : "";
  elements.importConfirmButton.disabled = preview.importable.length === 0;
}

function mergeCruises(current, preview) {
  const merged = [...current];
  for (const entry of preview.diff.updated) {
    const row = preview.rows[entry.index];
    const index = merged.findIndex((item) => item.id === entry.existing.id);
    if (index < 0) continue;
    merged[index] = normalizeCruise({
      ...merged[index],
      ...row.normalized,
      id: merged[index].id,
      date_added: merged[index].date_added,
      updatedAt: row.normalized.updatedAt ?? new Date().toISOString()
    });
  }
  for (const entry of preview.diff.added) {
    merged.unshift(preview.rows[entry.index].cruise);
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

const CURRENT_SCHEMA_VERSION = 2;
const APP_ID = "cunard-queens-grill-tracker";

const FIELD_ALIASES = {
  cruise_number: ["cruise_number", "cruiseNumber"],
  departure_date: ["departure_date", "departureDate"],
  return_date: ["return_date", "returnDate"],
  departure_port: ["departure_port", "departurePort"],
  arrival_port: ["arrival_port", "arrivalPort"],
  price_per_person: ["price_per_person", "pricePerPerson"],
  deposit_paid: ["deposit_paid", "depositPaid"],
  total_onboard_spend: ["total_onboard_spend", "totalOnboardSpend"],
  stateroom_category: ["stateroom_category", "stateroomCategory"],
  cabin_number: ["cabin_number", "cabinNumber"],
  cabin_location: ["cabin_location", "cabinLocation"],
  cabin_position: ["cabin_position", "cabinPosition"],
  map_url: ["map_url", "mapUrl"],
  promo_notes: ["promo_notes", "promoNotes"],
  balancePaid: ["balancePaid"],
  balancePaidDate: ["balancePaidDate"],
  priceHistory: ["priceHistory"],
  updatedAt: ["updatedAt"],
  date_added: ["date_added", "dateAdded"],
  id: ["id"]
};

const COMPARABLE_FIELDS = [
  "ship", "departure_date", "return_date", "nights", "status", "cruise_number",
  "destination", "departure_port", "arrival_port", "price_per_person", "deposit_paid",
  "balancePaid", "balancePaidDate", "map_url", "cabin_number", "stateroom_category",
  "cabin_location", "cabin_position", "itinerary", "total_onboard_spend", "promo_notes",
  "priceHistory"
];

const ALWAYS_COMPARE_FIELDS = new Set([
  "ship", "departure_date", "nights", "status", "price_per_person",
  "balancePaid", "balancePaidDate"
]);

function readField(record, field) {
  const aliases = FIELD_ALIASES[field] ?? [field];
  for (const alias of aliases) {
    if (Object.hasOwn(record, alias)) return { present: true, value: record[alias] };
  }
  return { present: false, value: undefined };
}

function normalizeStatus(status) {
  if (status === undefined) return "upcoming";
  if (status === null || status === "") return null;
  if (typeof status !== "string") return null;
  const value = status.trim().toLocaleLowerCase();
  if (value === "booked") return "upcoming";
  return ["completed", "upcoming", "potential"].includes(value) ? value : null;
}

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function calculateReturnDate(departureDate, nights) {
  if (!isIsoDate(departureDate) || !Number.isSafeInteger(nights) || nights < 1) return "";
  const date = new Date(`${departureDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + nights);
  return date.toISOString().slice(0, 10);
}

function isTimestamp(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isNumericInput(value) {
  return typeof value === "number" ||
    (typeof value === "string" && value.trim() !== "");
}

export function normalizePriceHistory(history) {
  if (!Array.isArray(history)) {
    throw new Error("Price history must be a list of dated per-person fares.");
  }
  return history.map((entry, index) => {
    const pricePerPerson = Number(entry?.pricePerPerson);
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || !isIsoDate(entry.date) ||
      !isNumericInput(entry.pricePerPerson) || !Number.isFinite(Number(entry.pricePerPerson)) ||
      Number(entry.pricePerPerson) <= 0) {
      throw new Error(`Price history entry ${index + 1} must include a valid date and positive per-person fare.`);
    }
    const roundedPrice = Math.round(pricePerPerson * 100) / 100;
    if (!Number.isFinite(roundedPrice)) {
      throw new Error(`Price history entry ${index + 1} must include a valid date and positive per-person fare.`);
    }
    return {
      date: entry.date,
      pricePerPerson: roundedPrice
    };
  }).sort((left, right) => left.date.localeCompare(right.date));
}

function normalizeString(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLocaleLowerCase() : "";
}

function departureDateOf(record) {
  return readField(record, "departure_date").value;
}

function cruiseNumberOf(record) {
  return readField(record, "cruise_number").value;
}

function fallbackKey(record) {
  const ship = normalizeString(record.ship);
  const departureDate = departureDateOf(record);
  const identifier = normalizeString(cruiseNumberOf(record)) ||
    normalizeString(readField(record, "departure_port").value);
  return ship && departureDate && identifier
    ? `${ship}|${departureDate}|${identifier}`
    : "";
}

function recordsMatch(left, right) {
  const leftId = readField(left, "id").value;
  const rightId = readField(right, "id").value;
  if (typeof leftId === "string" && leftId && leftId === rightId) return true;
  const leftKey = fallbackKey(left);
  return Boolean(leftKey && leftKey === fallbackKey(right));
}

function valuesEqual(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && JSON.stringify(left) === JSON.stringify(right);
  }
  if (typeof left === "string" && typeof right === "string") {
    return left.trim() === right.trim();
  }
  return left === right;
}

function recordsEqual(existing, incoming) {
  return COMPARABLE_FIELDS.every((field) => {
    const incomingValue = readField(incoming, field);
    if (!incomingValue.present && !ALWAYS_COMPARE_FIELDS.has(field)) return true;
    return valuesEqual(readField(existing, field).value, incomingValue.value);
  });
}

function timestampIsNewer(localRecord, incomingRecord) {
  const localUpdatedAt = readField(localRecord, "updatedAt").value;
  const incomingUpdatedAt = readField(incomingRecord, "updatedAt").value;
  return isTimestamp(localUpdatedAt) && isTimestamp(incomingUpdatedAt) &&
    Date.parse(localUpdatedAt) > Date.parse(incomingUpdatedAt);
}

export function detectAndMigrateBackup(raw) {
  let backup = raw;
  if (typeof raw === "string") {
    try {
      backup = JSON.parse(raw);
    } catch (error) {
      throw new Error(`The selected file is not valid JSON: ${error.message}`);
    }
  }

  if (Array.isArray(backup)) {
    return {
      app: APP_ID,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      cruises: backup,
      destinations: [],
      destination_coordinates: {}
    };
  }
  if (!backup || typeof backup !== "object") {
    throw new Error("The JSON file must contain a v2 backup envelope or a legacy cruises array.");
  }
  if (backup.app !== undefined && backup.app !== APP_ID) {
    throw new Error(`This backup belongs to an unsupported app: ${String(backup.app)}.`);
  }

  if (Object.hasOwn(backup, "schemaVersion")) {
    const version = backup.schemaVersion;
    if (!Number.isInteger(version) || version < 1) {
      throw new Error("The backup schemaVersion must be a supported positive integer.");
    }
    if (version > CURRENT_SCHEMA_VERSION) {
      throw new Error(`Backup schemaVersion ${version} is newer than the supported version ${CURRENT_SCHEMA_VERSION}.`);
    }
    if (version < CURRENT_SCHEMA_VERSION && version !== 1) {
      throw new Error(`Backup schemaVersion ${version} is not supported.`);
    }
  }

  if (!Array.isArray(backup.cruises)) {
    throw new Error("The JSON file must contain a cruises array.");
  }
  if (backup.destinations !== undefined &&
    (!Array.isArray(backup.destinations) || backup.destinations.some((item) => typeof item !== "string"))) {
    throw new Error("The JSON destinations field must be a list of names.");
  }

  const destinations = [...new Set((backup.destinations ?? [])
    .map((name) => name.trim())
    .filter(Boolean))];
  const coordinates = Object.hasOwn(backup, "destination_coordinates")
    ? backup.destination_coordinates
    : Object.hasOwn(backup, "destinationCoordinates")
      ? backup.destinationCoordinates
      : {};
  return {
    app: APP_ID,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    cruises: backup.cruises,
    destinations,
    destination_coordinates: coordinates
  };
}

export function validateCruiseRecord(cruise, index = 0) {
  const errors = [];
  if (!cruise || typeof cruise !== "object" || Array.isArray(cruise)) {
    return { valid: false, errors: [`Row ${index + 1} must be a cruise object.`], normalized: null };
  }

  const normalized = { ...cruise };
  const ship = typeof cruise.ship === "string" ? cruise.ship.trim() : "";
  const departureDate = readField(cruise, "departure_date").value;
  const nightsValue = cruise.nights;
  const priceValue = readField(cruise, "price_per_person").value;
  const nights = isNumericInput(nightsValue) ? Number(nightsValue) : Number.NaN;
  const pricePerPerson = isNumericInput(priceValue) ? Number(priceValue) : Number.NaN;

  if (!ship) errors.push("Ship is required.");
  if (!isIsoDate(departureDate)) errors.push("Departure date must be a valid YYYY-MM-DD date.");
  if (nightsValue === "" || nightsValue === null || !Number.isFinite(nights) ||
    !Number.isInteger(nights) || nights < 1) {
    errors.push("Nights must be a positive whole number.");
  }
  if (priceValue === "" || priceValue === null || !Number.isFinite(pricePerPerson) || pricePerPerson <= 0) {
    errors.push("Price per person must be a positive finite number.");
  }
  const returnDateField = readField(cruise, "return_date");
  if (returnDateField.present && returnDateField.value !== null && returnDateField.value !== "") {
    if (!isIsoDate(returnDateField.value)) {
      errors.push("Return date must be a valid YYYY-MM-DD date.");
    } else if (isIsoDate(departureDate) && Number.isSafeInteger(nights) && nights > 0 &&
      returnDateField.value !== calculateReturnDate(departureDate, nights)) {
      errors.push("Return date must be departure date plus the number of nights.");
    }
  }
  for (const [field, label] of [
    ["deposit_paid", "Deposit paid"],
    ["total_onboard_spend", "Total onboard spend"]
  ]) {
    const supplied = readField(cruise, field);
    if (supplied.present && supplied.value !== "" && supplied.value !== null) {
      const value = isNumericInput(supplied.value) ? Number(supplied.value) : Number.NaN;
      if (!Number.isFinite(value) || value < 0) errors.push(`${label} must be a non-negative finite number.`);
    }
  }
  const depositField = readField(cruise, "deposit_paid");
  if (depositField.present && depositField.value !== "" && depositField.value !== null &&
    Number.isFinite(pricePerPerson)) {
    const deposit = isNumericInput(depositField.value) ? Number(depositField.value) : Number.NaN;
    const totalFare = Math.round(pricePerPerson * 200) / 100;
    if (Number.isFinite(deposit) && deposit > totalFare) {
      errors.push("Deposit paid cannot exceed the total two-person stateroom cost.");
    }
  }

  const statusField = readField(cruise, "status");
  const status = statusField.present ? normalizeStatus(statusField.value) : "upcoming";
  if (status === null) errors.push("Status must be Completed, Booked, or Potential.");

  for (const [field, value] of Object.entries(FIELD_ALIASES)) {
    const supplied = readField(cruise, field);
    if (supplied.present && field !== "id") normalized[field] = supplied.value;
  }
  const priceHistoryField = readField(cruise, "priceHistory");
  if (priceHistoryField.present && priceHistoryField.value == null) {
    delete normalized.priceHistory;
  } else if (priceHistoryField.present) {
    try {
      const priceHistory = normalizePriceHistory(priceHistoryField.value);
      if (priceHistory.length) normalized.priceHistory = priceHistory;
      else delete normalized.priceHistory;
    } catch (error) {
      errors.push(error.message);
    }
  }
  normalized.ship = ship;
  normalized.departure_date = departureDate;
  normalized.nights = nights;
  normalized.price_per_person = pricePerPerson;
  normalized.status = status ?? "upcoming";

  const balancePaid = readField(cruise, "balancePaid").value;
  const balancePaidDate = readField(cruise, "balancePaidDate").value;
  if (balancePaid !== undefined && balancePaid !== null && typeof balancePaid !== "boolean") {
    errors.push("balancePaid must be true or false.");
  }
  if (balancePaidDate !== undefined && balancePaidDate !== null && balancePaidDate !== "" &&
    !isIsoDate(balancePaidDate)) {
    errors.push("balancePaidDate must be a valid YYYY-MM-DD date or null.");
  }
  normalized.balancePaid = balancePaid === true;
  normalized.balancePaidDate = normalized.balancePaid && isIsoDate(balancePaidDate) ? balancePaidDate : null;

  const id = readField(cruise, "id").value;
  if (id !== undefined && id !== null && id !== "" && typeof id !== "string") {
    errors.push("id must be a string when provided.");
  }
  if (typeof id === "string" && id.trim()) normalized.id = id.trim();
  else delete normalized.id;

  const updatedAt = readField(cruise, "updatedAt").value;
  if (updatedAt !== undefined && updatedAt !== null && !isTimestamp(updatedAt)) {
    errors.push("updatedAt must be a valid timestamp when provided.");
  }
  return { valid: errors.length === 0, errors, normalized: errors.length ? null : normalized };
}

export function computeImportDiff(existingCruises, incomingCruises) {
  const added = [];
  const updated = [];
  const skipped = [];
  const invalid = [];
  const conflicts = [];
  const seenIncoming = [];

  incomingCruises.forEach((record, index) => {
    const validation = validateCruiseRecord(record, index);
    if (!validation.valid) {
      invalid.push({ index, record, errors: validation.errors });
      return;
    }

    const incoming = validation.normalized;
    const duplicate = seenIncoming.find((item) => recordsMatch(item.record, incoming));
    if (duplicate) {
      if (recordsEqual(duplicate.record, incoming)) {
        skipped.push({ index, incoming, existing: duplicate.record, reason: "duplicate" });
      } else {
        invalid.push({
          index,
          record,
          errors: [`Row ${index + 1} duplicates a voyage with different data in this file.`]
        });
      }
      return;
    }
    seenIncoming.push({ record: incoming, index });

    const existing = existingCruises.find((item) => recordsMatch(item, incoming));
    if (!existing) {
      added.push({ index, incoming });
      return;
    }
    if (recordsEqual(existing, incoming)) {
      skipped.push({ index, incoming, existing, reason: "unchanged" });
      return;
    }

    const change = { index, incoming, existing };
    updated.push(change);
    if (timestampIsNewer(existing, incoming)) conflicts.push(change);
  });

  return { added, updated, skipped, invalid, conflicts };
}

export const PORTS = {
  Southampton: { lat: 50.9097, lon: -1.4044, region: "Europe" },
  "New York": { lat: 40.6892, lon: -74.0445, region: "North America" },
  Boston: { lat: 42.3601, lon: -71.0589, region: "North America" },
  Halifax: { lat: 44.6488, lon: -63.5752, region: "North America" },
  Lisbon: { lat: 38.7223, lon: -9.1393, region: "Europe" },
  Funchal: { lat: 32.6669, lon: -16.9241, region: "Europe" },
  Cadiz: { lat: 36.5271, lon: -6.2886, region: "Europe" },
  Barcelona: { lat: 41.3874, lon: 2.1686, region: "Europe" },
  Civitavecchia: { lat: 42.0924, lon: 11.7954, region: "Europe" },
  Venice: { lat: 45.4408, lon: 12.3155, region: "Europe" },
  Trieste: { lat: 45.6495, lon: 13.7768, region: "Europe" },
  Hamburg: { lat: 53.5461, lon: 9.9661, region: "Europe" },
  Oslo: { lat: 59.9139, lon: 10.7522, region: "Europe" },
  Bergen: { lat: 60.3913, lon: 5.3221, region: "Europe" },
  Stavanger: { lat: 58.9700, lon: 5.7331, region: "Europe" },
  Reykjavik: { lat: 64.1466, lon: -21.9426, region: "Europe" },
  Bridgetown: { lat: 13.0969, lon: -59.6145, region: "Caribbean" },
  "Saint Lucia (Castries)": { lat: 14.0101, lon: -60.9875, region: "Caribbean" },
  "Fort Lauderdale": { lat: 26.1224, lon: -80.1373, region: "North America" },
  Sydney: { lat: -33.8688, lon: 151.2093, region: "Oceania" },
  Auckland: { lat: -36.8509, lon: 174.7645, region: "Oceania" },
  Singapore: { lat: 1.2644, lon: 103.8200, region: "Asia" },
  "Cape Town": { lat: -33.9249, lon: 18.4241, region: "Africa" }
};

const PORT_ALIASES = new Map([
  ["southampton, uk", "Southampton"],
  ["southampton, england", "Southampton"],
  ["new york city", "New York"],
  ["nyc", "New York"],
  ["new york, usa", "New York"],
  ["rome", "Civitavecchia"],
  ["rome/civitavecchia", "Civitavecchia"],
  ["venice/trieste", "Trieste"],
  ["st lucia", "Saint Lucia (Castries)"],
  ["st. lucia", "Saint Lucia (Castries)"],
  ["castries", "Saint Lucia (Castries)"],
  ["fort lauderdale, florida", "Fort Lauderdale"]
]);

export function normalizePortName(name) {
  const normalized = typeof name === "string" ? name.trim().toLocaleLowerCase() : "";
  if (!normalized) return "";
  const alias = PORT_ALIASES.get(normalized);
  if (alias) return alias.toLocaleLowerCase();
  const canonical = Object.keys(PORTS).find((port) => port.toLocaleLowerCase() === normalized);
  return (canonical ?? normalized).toLocaleLowerCase();
}

export function isSeaDay(name) {
  const normalized = typeof name === "string"
    ? name.trim().toLocaleLowerCase().replace(/[.!]/g, "")
    : "";
  return ["at sea", "sea day", "day at sea"].includes(normalized);
}

export function resolvePortCoordinates(name, customCoordinates = {}) {
  const normalized = normalizePortName(name);
  const custom = Object.entries(customCoordinates).find(([destination]) =>
    normalizePortName(destination) === normalized
  )?.[1];
  if (custom && isValidCoordinates(custom.lat, custom.lon)) {
    return { lat: Number(custom.lat), lon: Number(custom.lon), region: "Custom" };
  }

  const port = Object.entries(PORTS).find(([destination]) =>
    normalizePortName(destination) === normalized
  );
  return port ? { ...port[1], name: port[0] } : null;
}

function isValidCoordinates(lat, lon) {
  return Number.isFinite(Number(lat)) && Number(lat) >= -90 && Number(lat) <= 90 &&
    Number.isFinite(Number(lon)) && Number(lon) >= -180 && Number(lon) <= 180;
}

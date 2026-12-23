import { isSeaDay, normalizePortName, resolvePortCoordinates } from "./ports.js";

const STATUS_STYLES = {
  completed: { label: "Completed", color: "#52745f", offset: [-6, -5] },
  upcoming: { label: "Booked", color: "#b38b4c", offset: [6, -5] },
  potential: { label: "Potential", color: "#627f9f", offset: [0, 7] }
};
const DEFAULT_VIEW = { center: [32, -25], zoom: 2 };
const COUNTRIES_URL = "./data/countries-110m.geojson";

export function createCruiseMap({ container, statusMessage, notice }) {
  let map;
  let countryLayer;
  let tileLayer;
  let tileErrors = 0;
  let cruises = [];
  let customCoordinates = {};
  let fallbackActive = false;
  let fallbackPromise;

  function setMessage(message) {
    statusMessage.textContent = message;
    statusMessage.hidden = !message;
  }

  async function ensureMap() {
    if (map) return;
    if (!window.L) throw new Error("The local Leaflet map library could not be loaded.");
    map = window.L.map(container, { worldCopyJump: true }).setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution(
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    );

    try {
      const response = await fetch(COUNTRIES_URL);
      if (!response.ok) throw new Error(`Country map request failed (HTTP ${response.status}).`);
      const countries = await response.json();
      countryLayer = window.L.geoJSON(countries, {
        interactive: false,
        style: {
          color: "#b38b4c",
          weight: 0.6,
          fillColor: "#d6bd8b",
          fillOpacity: 0.14
        }
      }).addTo(map);
      map.attributionControl.addAttribution("Natural Earth 1:110m");
    } catch (error) {
      console.error("Could not load the offline country map:", error);
      setMessage("Offline country outlines could not be loaded. Check that the app has been opened online at least once.");
    }

    if (navigator.onLine) addTileLayer();
    else showOfflineFallback();
    window.addEventListener("offline", showOfflineFallback);
    window.addEventListener("online", addTileLayer);
    renderLayers();
  }

  function addTileLayer() {
    if (!map || !navigator.onLine || tileLayer) return;
    fallbackActive = false;
    tileErrors = 0;
    setMessage("Online map · OpenStreetMap");
    tileLayer = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: ""
    });
    tileLayer.on("tileerror", () => {
      tileErrors += 1;
      if (tileErrors >= 2) showOfflineFallback();
    });
    tileLayer.addTo(map);
    tileLayer.once("load", () => {
      if (tileLayer && !fallbackActive) setMessage("Online map · OpenStreetMap");
    });
    window.setTimeout(() => {
      if (tileLayer && !fallbackActive && tileErrors > 0) showOfflineFallback();
    }, 5000);
    countryLayer?.setStyle({ fillOpacity: 0.14 });
  }

  function showOfflineFallback() {
    fallbackActive = true;
    if (tileLayer) {
      map?.removeLayer(tileLayer);
      tileLayer = null;
    }
    countryLayer?.setStyle({ color: "#b38b4c", weight: 0.8, fillColor: "#d6bd8b", fillOpacity: 0.72 });
    setMessage("Offline map · Natural Earth country outlines");
    if (!countryLayer && map) {
      fallbackPromise ??= fetch(COUNTRIES_URL)
        .then((response) => {
          if (!response.ok) throw new Error(`Country map request failed (HTTP ${response.status}).`);
          return response.json();
        })
        .then((countries) => {
          countryLayer = window.L.geoJSON(countries, {
            interactive: false,
            style: { color: "#b38b4c", weight: 0.8, fillColor: "#d6bd8b", fillOpacity: 0.72 }
          }).addTo(map);
          map.attributionControl.addAttribution("Natural Earth 1:110m");
        })
        .catch((error) => {
          console.error("Could not load the offline country map:", error);
          setMessage("Offline country outlines could not be loaded. Check that the app has been opened online at least once.");
          fallbackPromise = null;
        });
    }
    renderLayers();
  }

  function buildStops(cruise) {
    const stops = [{ port: cruise.departure_port, date: cruise.departure_date }];
    const intermediateStops = (cruise.itinerary ?? []).slice(0, -1);
    intermediateStops.forEach((port, index) => {
      if (isSeaDay(port)) return;
      const date = new Date(`${cruise.departure_date}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + index + 1);
      stops.push({ port, date: date.toISOString().slice(0, 10) });
    });
    stops.push({ port: cruise.arrival_port, date: cruise.return_date });
    return stops.filter((stop) => stop.port && !isSeaDay(stop.port));
  }

  function popupContent(portName, region, visits) {
    const content = document.createElement("div");
    content.className = "map-popup";
    const heading = document.createElement("h3");
    heading.textContent = portName;
    content.append(heading);
    const regionLabel = document.createElement("p");
    regionLabel.textContent = region;
    content.append(regionLabel);

    const list = document.createElement("ul");
    for (const visit of visits) {
      const item = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = `${visit.cruise.ship} · ${visit.cruise.cruise_number}`;
      const details = document.createElement("span");
      details.textContent = `${formatDate(visit.stop.date)} port call · ${formatDate(visit.cruise.departure_date)} – ${formatDate(visit.cruise.return_date)} · ${STATUS_STYLES[visit.cruise.status]?.label ?? "Booked"} · ${visit.cruise.stateroom_category || "Cabin category not recorded"}`;
      item.append(title, details);
      if (visit.cruise.map_url) {
        const link = document.createElement("a");
        link.href = safeMapUrl(visit.cruise.map_url);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open CruiseGlobe map";
        item.append(link);
      }
      list.append(item);
    }
    content.append(list);
    return content;
  }

  function safeMapUrl(value) {
    try {
      const url = new URL(value, window.location.href);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "#";
    } catch {
      return "#";
    }
  }

  function formatDate(value) {
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.valueOf())
      ? "Date not recorded"
      : new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function splitAtAntimeridian(points) {
    if (points.length < 2) return [];
    const segments = [];
    let segment = [[points[0].lat, points[0].lon]];
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const next = points[index];
      const difference = next.lon - previous.lon;
      if (Math.abs(difference) <= 180) {
        segment.push([next.lat, next.lon]);
        continue;
      }

      const adjustedLongitude = difference > 180 ? next.lon - 360 : next.lon + 360;
      const crossingLongitude = difference > 180 ? -180 : 180;
      const fraction = (crossingLongitude - previous.lon) / (adjustedLongitude - previous.lon);
      const crossingLatitude = previous.lat + (next.lat - previous.lat) * fraction;
      segment.push([crossingLatitude, crossingLongitude]);
      segments.push(segment);
      segment = [[crossingLatitude, -crossingLongitude], [next.lat, next.lon]];
    }
    segments.push(segment);
    return segments.filter((line) => line.length > 1);
  }

  function addRoute(cruise, visitsByPort, boundsRoutes) {
    const stops = buildStops(cruise);
    const routePoints = [];
    for (const stop of stops) {
      const coordinate = resolvePortCoordinates(stop.port, customCoordinates);
      if (!coordinate) continue;
      const point = { lat: coordinate.lat, lon: coordinate.lon };
      routePoints.push(point);
      const key = normalizePortName(stop.port);
      const visits = visitsByPort.get(key) ?? [];
      visits.push({ cruise, stop, coordinate });
      visitsByPort.set(key, visits);
    }

    if (routePoints.length) boundsRoutes.push(routePoints);
    if (routePoints.length < 2) return;
    const style = STATUS_STYLES[cruise.status] ?? STATUS_STYLES.upcoming;
    for (const segment of splitAtAntimeridian(routePoints)) {
      window.L.polyline(segment, {
        color: style.color,
        weight: 3,
        opacity: 0.78,
        lineCap: "round"
      }).addTo(map);
    }
  }

  function renderLayers() {
    if (!map) return;
    map.eachLayer((layer) => {
      if (layer !== tileLayer && layer !== countryLayer) map.removeLayer(layer);
    });

    const visitsByPort = new Map();
    const boundsRoutes = [];
    const unresolved = new Set();
    for (const cruise of cruises) {
      const stops = buildStops(cruise);
      for (const { port } of stops) {
        if (!resolvePortCoordinates(port, customCoordinates)) unresolved.add(port);
      }
      addRoute(cruise, visitsByPort, boundsRoutes);
    }

    for (const [portKey, visits] of visitsByPort) {
      const statuses = [...new Set(visits.map(({ cruise }) => cruise.status))]
        .sort((a, b) => Object.keys(STATUS_STYLES).indexOf(a) - Object.keys(STATUS_STYLES).indexOf(b));
      const portName = visits[0].coordinate.name ?? visits[0].stop.port;
      statuses.forEach((status, index) => {
        const style = STATUS_STYLES[status] ?? STATUS_STYLES.upcoming;
        const coordinate = visits[0].coordinate;
        const marker = window.L.marker([coordinate.lat, coordinate.lon], {
          icon: window.L.divIcon({
            className: "",
            html: `<span class="map-marker map-marker-${status}" aria-hidden="true"></span>`,
            iconSize: [18, 18],
            iconAnchor: [9 - style.offset[0] * index, 9 - style.offset[1] * index]
          }),
          title: portName
        });
        marker.bindPopup(popupContent(portName, coordinate.region, visits));
        marker.addTo(map);
      });
      if (!visits.length) unresolved.add(portKey);
    }

    notice.replaceChildren();
    if (unresolved.size) {
      const label = document.createElement("strong");
      label.textContent = "Ports without coordinates: ";
      notice.append(label, document.createTextNode([...unresolved].sort((a, b) => a.localeCompare(b)).join(", ")));
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }

    if (!boundsRoutes.length) {
      map.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom);
      return;
    }
    const unwrapped = boundsRoutes.flatMap(unwrapLongitudes);
    const latitudes = unwrapped.map((point) => point.lat);
    const longitudes = unwrapped.map((point) => point.lon);
    const bounds = window.L.latLngBounds(
      [Math.min(...latitudes), Math.min(...longitudes)],
      [Math.max(...latitudes), Math.max(...longitudes)]
    );
    if (bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.setView(bounds.getCenter(), 4);
    } else {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 6 });
    }
  }

  function unwrapLongitudes(points) {
    const result = [];
    let previousLongitude;
    for (const point of points) {
      let longitude = point.lon;
      if (Number.isFinite(previousLongitude)) {
        while (longitude - previousLongitude > 180) longitude -= 360;
        while (longitude - previousLongitude < -180) longitude += 360;
      }
      result.push({ lat: point.lat, lon: longitude });
      previousLongitude = longitude;
    }
    return result;
  }

  return {
    async render(nextCruises, nextCustomCoordinates = customCoordinates) {
      cruises = nextCruises;
      customCoordinates = nextCustomCoordinates;
      await ensureMap();
      renderLayers();
    },
    async invalidateSize(nextCruises = cruises, nextCustomCoordinates = customCoordinates) {
      cruises = nextCruises;
      customCoordinates = nextCustomCoordinates;
      await ensureMap();
      window.requestAnimationFrame(() => map.invalidateSize({ pan: false }));
      renderLayers();
    }
  };
}

"use strict";

const MAX_REGIONS = 3;
const STORAGE_KEY = "weather-tracker.regions";
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

// WMO weather interpretation codes -> label + emoji.
// https://open-meteo.com/en/docs (WMO Weather interpretation codes)
const WEATHER_CODES = {
  0: ["Clear sky", "☀️"],
  1: ["Mainly clear", "🌤️"],
  2: ["Partly cloudy", "⛅"],
  3: ["Overcast", "☁️"],
  45: ["Fog", "🌫️"],
  48: ["Depositing rime fog", "🌫️"],
  51: ["Light drizzle", "🌦️"],
  53: ["Moderate drizzle", "🌦️"],
  55: ["Dense drizzle", "🌧️"],
  56: ["Light freezing drizzle", "🌧️"],
  57: ["Dense freezing drizzle", "🌧️"],
  61: ["Slight rain", "🌦️"],
  63: ["Moderate rain", "🌧️"],
  65: ["Heavy rain", "🌧️"],
  66: ["Light freezing rain", "🌧️"],
  67: ["Heavy freezing rain", "🌧️"],
  71: ["Slight snow", "🌨️"],
  73: ["Moderate snow", "🌨️"],
  75: ["Heavy snow", "❄️"],
  77: ["Snow grains", "🌨️"],
  80: ["Slight rain showers", "🌦️"],
  81: ["Moderate rain showers", "🌧️"],
  82: ["Violent rain showers", "⛈️"],
  85: ["Slight snow showers", "🌨️"],
  86: ["Heavy snow showers", "❄️"],
  95: ["Thunderstorm", "⛈️"],
  96: ["Thunderstorm with slight hail", "⛈️"],
  99: ["Thunderstorm with heavy hail", "⛈️"],
};

function describeWeather(code) {
  return WEATHER_CODES[code] || ["Unknown", "🌡️"];
}

// --- DOM references ---
const form = document.getElementById("search-form");
const input = document.getElementById("search-input");
const suggestionsEl = document.getElementById("suggestions");
const addBtn = document.getElementById("add-btn");
const statusEl = document.getElementById("status");
const cardsEl = document.getElementById("cards");
const cardTemplate = document.getElementById("card-template");
const refreshBtn = document.getElementById("refresh-btn");

// --- State ---
let regions = loadRegions(); // [{ id, name, region, country, latitude, longitude }]
let activeSuggestion = -1;
let currentSuggestions = [];
let searchTimer = null;

// --- Persistence ---
function loadRegions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_REGIONS) : [];
  } catch {
    return [];
  }
}

function saveRegions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(regions));
  } catch {
    /* storage unavailable — non-fatal */
  }
}

// --- Status helper ---
function setStatus(message, isError = false) {
  statusEl.textContent = message || "";
  statusEl.classList.toggle("error", Boolean(isError));
}

// --- Geocoding search ---
async function searchLocations(query) {
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const data = await res.json();
  return data.results || [];
}

function renderSuggestions(results) {
  currentSuggestions = results;
  activeSuggestion = -1;
  suggestionsEl.innerHTML = "";

  if (!results.length) {
    suggestionsEl.hidden = true;
    return;
  }

  for (const r of results) {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    const regionParts = [r.admin1, r.country].filter(Boolean).join(", ");
    const name = document.createElement("span");
    name.className = "s-name";
    name.textContent = r.name;
    const region = document.createElement("span");
    region.className = "s-region";
    region.textContent = regionParts;
    li.append(name, region);
    li.addEventListener("mousedown", (e) => {
      e.preventDefault(); // keep focus / avoid blur closing before click
      selectSuggestion(r);
    });
    suggestionsEl.appendChild(li);
  }
  suggestionsEl.hidden = false;
}

function closeSuggestions() {
  suggestionsEl.hidden = true;
  suggestionsEl.innerHTML = "";
  currentSuggestions = [];
  activeSuggestion = -1;
}

function moveActive(delta) {
  const items = Array.from(suggestionsEl.children);
  if (!items.length) return;
  if (activeSuggestion >= 0) items[activeSuggestion].classList.remove("active");
  activeSuggestion = (activeSuggestion + delta + items.length) % items.length;
  items[activeSuggestion].classList.add("active");
}

// --- Add / remove regions ---
function selectSuggestion(result) {
  closeSuggestions();
  input.value = "";

  if (regions.length >= MAX_REGIONS) {
    setStatus(`You can track up to ${MAX_REGIONS} regions. Remove one to add another.`, true);
    return;
  }

  const id = `${result.latitude.toFixed(4)},${result.longitude.toFixed(4)}`;
  if (regions.some((r) => r.id === id)) {
    setStatus(`${result.name} is already on your list.`, true);
    return;
  }

  const region = {
    id,
    name: result.name,
    region: [result.admin1, result.country].filter(Boolean).join(", "),
    latitude: result.latitude,
    longitude: result.longitude,
  };

  regions.push(region);
  saveRegions();
  setStatus("");
  render();
  fetchWeather(region);
  updateAddButton();
}

function removeRegion(id) {
  regions = regions.filter((r) => r.id !== id);
  saveRegions();
  setStatus("");
  render();
  updateAddButton();
}

function updateAddButton() {
  const full = regions.length >= MAX_REGIONS;
  addBtn.disabled = full;
  input.disabled = full;
  input.placeholder = full
    ? `Maximum of ${MAX_REGIONS} regions reached`
    : "Search for a city or region…";
}

// --- Weather fetch ---
async function fetchWeather(region) {
  const card = cardsEl.querySelector(`[data-id="${cssEscape(region.id)}"]`);
  if (card) card.classList.add("loading");

  const params = new URLSearchParams({
    latitude: region.latitude,
    longitude: region.longitude,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m",
    temperature_unit: "celsius",
    wind_speed_unit: "kmh",
    timezone: "auto",
  });

  try {
    const res = await fetch(`${FORECAST_URL}?${params.toString()}`);
    if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
    const data = await res.json();
    region.weather = data.current;
    region.error = null;
  } catch (err) {
    region.error = err.message || "Could not load weather.";
  }
  renderCard(region);
}

function refreshAll() {
  if (!regions.length) return;
  setStatus("Refreshing…");
  Promise.all(regions.map(fetchWeather)).then(() => setStatus(""));
}

// --- Rendering ---
function render() {
  cardsEl.innerHTML = "";

  if (!regions.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No regions yet. Search above to add up to three.";
    cardsEl.appendChild(empty);
    return;
  }

  for (const region of regions) renderCard(region);
}

function renderCard(region) {
  let card = cardsEl.querySelector(`[data-id="${cssEscape(region.id)}"]`);

  if (!card) {
    const frag = cardTemplate.content.cloneNode(true);
    card = frag.querySelector(".card");
    card.dataset.id = region.id;
    card.querySelector(".card-remove").addEventListener("click", () => removeRegion(region.id));
    cardsEl.appendChild(card);
  }

  card.classList.remove("loading");
  card.querySelector(".card-name").textContent = region.name;
  card.querySelector(".card-region").textContent = region.region;

  const iconEl = card.querySelector(".card-icon");
  const tempEl = card.querySelector(".card-temp");
  const descEl = card.querySelector(".card-desc");

  if (region.error) {
    card.classList.add("card-error");
    iconEl.textContent = "⚠️";
    tempEl.textContent = "--";
    descEl.textContent = region.error;
    setDetail(card, ".d-feels", "--");
    setDetail(card, ".d-humidity", "--");
    setDetail(card, ".d-wind", "--");
    setDetail(card, ".d-updated", "--");
    return;
  }

  if (!region.weather) {
    card.classList.add("loading");
    iconEl.textContent = "⏳";
    tempEl.textContent = "…";
    descEl.textContent = "Loading…";
    return;
  }

  card.classList.remove("card-error");
  const w = region.weather;
  const [label, icon] = describeWeather(w.weather_code);

  iconEl.textContent = icon;
  tempEl.textContent = `${Math.round(w.temperature_2m)}°C`;
  descEl.textContent = label;

  setDetail(card, ".d-feels", `${Math.round(w.apparent_temperature)}°C`);
  setDetail(card, ".d-humidity", `${Math.round(w.relative_humidity_2m)}%`);
  setDetail(card, ".d-wind", `${Math.round(w.wind_speed_10m)} km/h`);
  setDetail(card, ".d-updated", formatTime(w.time));
}

function setDetail(card, selector, value) {
  card.querySelector(selector).textContent = value;
}

function formatTime(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Minimal CSS.escape fallback for attribute selectors (ids contain commas/dots).
function cssEscape(value) {
  if (window.CSS && CSS.escape) return CSS.escape(value);
  return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

// --- Events ---
form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (activeSuggestion >= 0 && currentSuggestions[activeSuggestion]) {
    selectSuggestion(currentSuggestions[activeSuggestion]);
  } else if (currentSuggestions.length) {
    selectSuggestion(currentSuggestions[0]);
  }
});

input.addEventListener("input", () => {
  const query = input.value.trim();
  clearTimeout(searchTimer);
  if (query.length < 2) {
    closeSuggestions();
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchLocations(query);
      renderSuggestions(results);
      if (!results.length) setStatus(`No matches for “${query}”.`);
      else setStatus("");
    } catch (err) {
      setStatus(err.message || "Search failed.", true);
    }
  }, 250);
});

input.addEventListener("keydown", (e) => {
  if (suggestionsEl.hidden) return;
  if (e.key === "ArrowDown") { e.preventDefault(); moveActive(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(-1); }
  else if (e.key === "Escape") { closeSuggestions(); }
});

input.addEventListener("blur", () => setTimeout(closeSuggestions, 150));

refreshBtn.addEventListener("click", refreshAll);

// --- Init ---
updateAddButton();
render();
regions.forEach(fetchWeather);
